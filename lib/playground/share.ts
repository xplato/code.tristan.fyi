import { parseWorkspace, type Workspace } from "./workspace"

/** What a link carries. Settings and layout stay those of whoever opens it. */
export type SharedCode = Pick<Workspace, "code" | "language" | "libraries">

/** Someone's shared code, along with the part of the URL it came from. */
export type OpenedLink = SharedCode & { hash: string }

const PREFIX = "#code/"
/**
 * Ends every link, because base64url can end in "-" or "_" and many apps leave
 * trailing punctuation out when they turn text into a link.
 */
const SUFFIX = "z"

function pipe(data: BlobPart, transform: CompressionStream) {
  return new Response(new Blob([data]).stream().pipeThrough(transform))
}

function toBase64Url(bytes: Uint8Array) {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "")
}

function fromBase64Url(text: string) {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

/**
 * Packs code into a link. It goes after the "#", which browsers don't send to
 * the server, so only people with the link can see it.
 */
export async function createLink({ code, language, libraries }: SharedCode) {
  const json = JSON.stringify({ version: 1, code, language, libraries })
  const packed = await pipe(
    json,
    new CompressionStream("deflate-raw")
  ).arrayBuffer()
  const data = toBase64Url(new Uint8Array(packed))
  return location.origin + location.pathname + PREFIX + data + SUFFIX
}

/** Reads the link this page was opened with, or null if it's a normal visit. */
export async function readLink(): Promise<OpenedLink | "broken" | null> {
  const { hash } = location
  if (!hash.startsWith(PREFIX)) return null
  if (!hash.endsWith(SUFFIX)) return "broken"
  try {
    const packed = fromBase64Url(hash.slice(PREFIX.length, -SUFFIX.length))
    const json = await pipe(
      packed,
      new DecompressionStream("deflate-raw")
    ).text()
    const shared = parseWorkspace(json)
    if (!shared) return "broken"
    const { code, language, libraries } = shared
    return { hash, code, language, libraries }
  } catch {
    return "broken"
  }
}

/** Takes the shared code out of the address bar without reloading. */
export function clearLink() {
  history.replaceState(null, "", location.pathname + location.search)
}

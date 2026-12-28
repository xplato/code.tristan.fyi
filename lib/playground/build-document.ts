import { LIBRARIES, type LibraryId } from "./libraries"
import type {
  ColorScheme,
  RawLocation,
  RuntimeConfig,
  StorageAreas,
} from "./protocol"
import runtime from "./runtime.iframe.js"
import { originalPosition } from "./source-map"
import type { PaneId } from "./workspace"

/** The name the browser uses for the user's script in stack traces. */
const SCRIPT_NAME = "playground-script.js"

/** Import specifiers in compiled code. False positives only add unused entries. */
const IMPORTS = /\b(?:from|import)\s*\(?\s*(["'])(@?[\w][\w./@~^-]*)\1/g

export type PreviewDocument = {
  source: string
  /** The line of `source` that the HTML pane starts on. */
  htmlStartLine: number
  /** Source map for the script, when it was compiled from TypeScript. */
  mappings: string | null
}

export type SourceLocation = { pane: PaneId; line: number; column: number }

function parses(code: string, kind: "function" | "async function") {
  const Constructor = Object.getPrototypeOf(
    kind === "function" ? function () {} : async function () {}
  ).constructor
  try {
    new Constructor(code)
    return true
  } catch {
    return false
  }
}

/**
 * Scripts only run as modules when they have to, so that top-level functions
 * stay reachable from inline handlers like onclick="greet()".
 */
function needsModule(script: string) {
  if (/^\s*(?:import\b(?!\s*\()|export\b)/m.test(script)) return true
  if (/\bimport\.meta\b/.test(script)) return true
  return !parses(script, "function") && parses(script, "async function")
}

function findImports(code: string) {
  return [...new Set(Array.from(code.matchAll(IMPORTS), (match) => match[2]))]
}

/** An import map in the HTML pane wins over the esm.sh defaults. */
function readImportMap(html: string): Record<string, unknown> {
  if (!html.includes("importmap")) return {}
  const element = new DOMParser()
    .parseFromString(html, "text/html")
    .querySelector('script[type="importmap"]')
  try {
    return JSON.parse(element?.textContent ?? "{}")
  } catch {
    return {}
  }
}

function toInlineJson(value: unknown) {
  return JSON.stringify(value).replaceAll("<", "\\u003c")
}

/**
 * Settles prefers-color-scheme queries in favor of `scheme`. Browsers only
 * answer them with their own preference, not the theme picked in the playground.
 */
export function forceColorScheme(source: string, scheme: ColorScheme | null) {
  if (!scheme) return source
  return source.replace(
    /\(\s*prefers-color-scheme\s*:\s*(light|dark)\s*\)/gi,
    (_, wanted: string) =>
      wanted.toLowerCase() === scheme ? "(min-width: 0)" : "(max-width: 0)"
  )
}

const EXTERNAL_IMPORT =
  /@import\s+(?:url\((?:"[^"]*"|'[^']*'|[^)]*)\)|"https?:[^"]*"|'https?:[^']*')[^;]*;/g

/** Turns the CSS pane into what goes in the preview's stylesheet. */
export function prepareCss(
  source: string,
  scheme: ColorScheme | null,
  libraries: LibraryId[]
) {
  const css = forceColorScheme(source, scheme)
  if (!libraries.includes("tailwind")) return css

  // Browsers ignore these unless they come before all of Tailwind's own CSS.
  const external: string[] = []
  const rest = css.replace(EXTERNAL_IMPORT, (rule) => {
    external.push(rule)
    return ""
  })
  const hasImport = /@import\s+["']tailwindcss/.test(rest)
  return [
    ...external,
    hasImport ? "" : '@import "tailwindcss";',
    scheme
      ? `@custom-variant dark { @media ${scheme === "dark" ? "(min-width: 0)" : "(max-width: 0)"} { @slot; } }`
      : "",
    rest,
  ].join(" ")
}

export function buildDocument({
  html,
  css,
  script,
  mappings,
  storage,
  colorScheme,
  libraries,
}: {
  html: string
  css: string
  script: string
  mappings: string | null
  storage: StorageAreas
  /** Makes the page light or dark, or null to leave it to the browser. */
  colorScheme: ColorScheme | null
  libraries: LibraryId[]
}): PreviewDocument {
  const imports = findImports(script)

  const specifiers = new Set([...imports, ...findImports(html)])
  const userMap = readImportMap(html)
  const importMap = {
    ...userMap,
    imports: {
      ...Object.fromEntries(
        Array.from(specifiers, (name) => [name, `https://esm.sh/${name}`])
      ),
      ...(userMap.imports as Record<string, string> | undefined),
    },
  }

  const config: RuntimeConfig = {
    origin: location.origin,
    storage,
    script: `${script}\n//# sourceURL=${SCRIPT_NAME}\n`,
    scriptName: SCRIPT_NAME,
    isModule: needsModule(script),
    colorScheme,
    imports,
  }

  const head = [
    "<!doctype html>",
    specifiers.size > 0
      ? `<script type="importmap">${toInlineJson(importMap)}</script>`
      : "",
    `<script>${runtime.replace("__CONFIG__", () => toInlineJson(config))}</script>`,
    colorScheme
      ? `<style>:root { color-scheme: ${colorScheme} !important }</style>`
      : "",
    `<style data-playground${libraries.includes("tailwind") ? ' type="text/tailwindcss"' : ""}>${prepareCss(css, colorScheme, libraries).replace(/<(?=\/style)/gi, "<\\")}</style>`,
    ...libraries
      .flatMap((id) => LIBRARIES[id].getScripts(`${html}\n${script}`))
      .map((url) => `<script crossorigin src="${url}"></script>`),
    "\n",
  ].join("")

  return {
    source: head + forceColorScheme(html, colorScheme),
    htmlStartLine: head.split("\n").length,
    mappings,
  }
}

/** Works out which pane and line a console message or error came from. */
export function locate(
  { stack = "", file, line, column }: RawLocation,
  { htmlStartLine, mappings }: PreviewDocument
): SourceLocation | null {
  const frames = Array.from(
    stack.matchAll(/(playground-script\.js|about:srcdoc):(\d+):(\d+)/g),
    (match) => ({
      file: match[1],
      line: Number(match[2]),
      column: Number(match[3]),
    })
  )
  // Syntax errors have no stack, so fall back to the error event's position.
  if (file && line) frames.push({ file, line, column: column || 1 })

  for (const frame of frames) {
    if (frame.file.endsWith(SCRIPT_NAME)) {
      const position = { line: frame.line, column: frame.column }
      const original = mappings
        ? originalPosition(mappings, position)
        : position
      return original && { pane: "script", ...original }
    }
    // Lines before this belong to the runtime.
    if (frame.line >= htmlStartLine) {
      return {
        pane: "html",
        line: frame.line - htmlStartLine + 1,
        column: frame.column,
      }
    }
  }
  return null
}

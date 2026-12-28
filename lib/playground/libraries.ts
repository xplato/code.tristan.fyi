export const LIBRARY_IDS = ["tailwind", "gsap"] as const
export type LibraryId = (typeof LIBRARY_IDS)[number]

export type Library = {
  name: string
  description: string
  docs: string
  /** The scripts to load, given the code that will use them. */
  getScripts: (code: string) => string[]
  /** A declaration file for the globals it adds. */
  types?: string
}

const CDN = "https://cdn.jsdelivr.net/npm"

// Exact versions, so shared code keeps working the way it did. Tailwind's has
// to match the package in node_modules, which checks CSS and suggests classes.
const TAILWIND_VERSION = "4.3.5"
export const TAILWIND_STYLESHEET = `${CDN}/tailwindcss@${TAILWIND_VERSION}/index.css`
const GSAP = `${CDN}/gsap@3.15.1`

/** Each plugin's file, by the globals it adds. Later ones can need earlier. */
const GSAP_PLUGINS: [file: string, usedBy: RegExp][] = [
  ["CustomEase", /\bCustom(?:Ease|Bounce|Wiggle)\b/],
  ["CustomBounce", /\bCustomBounce\b/],
  ["CustomWiggle", /\bCustomWiggle\b/],
  ["EasePack", /\b(?:EasePack|RoughEase|SlowMo|ExpoScaleEase)\b/],
  ["Observer", /\bObserver\b/],
  ["ScrollTrigger", /\b(?:ScrollTrigger|ScrollSmoother)\b/],
  ["ScrollSmoother", /\bScrollSmoother\b/],
  ["ScrollToPlugin", /\bScrollToPlugin\b/],
  ["InertiaPlugin", /\bInertiaPlugin\b/],
  ["Draggable", /\bDraggable\b/],
  ["Flip", /\bFlip\b/],
  ["SplitText", /\bSplitText\b/],
  ["TextPlugin", /\bTextPlugin\b/],
  ["ScrambleTextPlugin", /\bScrambleTextPlugin\b/],
  ["DrawSVGPlugin", /\bDrawSVGPlugin\b/],
  ["MorphSVGPlugin", /\bMorphSVGPlugin\b/],
  ["MotionPathPlugin", /\bMotionPath(?:Plugin|Helper)\b/],
  ["MotionPathHelper", /\bMotionPathHelper\b/],
  ["Physics2DPlugin", /\bPhysics2DPlugin\b/],
  ["PhysicsPropsPlugin", /\bPhysicsPropsPlugin\b/],
  ["GSDevTools", /\bGSDevTools\b/],
]

export const LIBRARIES: Record<LibraryId, Library> = {
  tailwind: {
    name: "Tailwind CSS",
    description:
      "Utility classes in your HTML, plus @theme and @apply in the CSS pane.",
    docs: "https://tailwindcss.com/docs",
    getScripts: () => [
      `${CDN}/@tailwindcss/browser@${TAILWIND_VERSION}/dist/index.global.js`,
    ],
  },
  gsap: {
    name: "GSAP",
    description:
      "Animation with the gsap global. Plugins like ScrollTrigger load when you use them.",
    docs: "https://gsap.com/docs/v3/",
    getScripts: (code) => [
      `${GSAP}/dist/gsap.min.js`,
      ...GSAP_PLUGINS.filter(([, usedBy]) => usedBy.test(code)).map(
        ([file]) => `${GSAP}/dist/${file}.min.js`
      ),
    ],
    types: `${GSAP}/types/index.d.ts`,
  },
}

/** Drops anything unknown, such as libraries from a newer version of the site. */
export function parseLibraries(value: unknown): LibraryId[] {
  return Array.isArray(value)
    ? LIBRARY_IDS.filter((id) => value.includes(id))
    : []
}

export type TypeFile = { content: string; filePath: string }

const REFERENCE = /^\/\/\/\s*<reference path="([^"]+)"/gm
const typeFiles = new Map<string, Promise<TypeFile[]>>()

async function fetchTypes(url: string): Promise<TypeFile[]> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Couldn't load ${url}`)
  const content = await response.text()
  const references = Array.from(
    content.matchAll(REFERENCE),
    ([, path]) => new URL(path, url).href
  )
  const files = await Promise.all(
    references.map(async (reference) => ({
      content: await (await fetch(reference)).text(),
      filePath: toPath(reference),
    }))
  )
  return [{ content, filePath: toPath(url) }, ...files]
}

const toPath = (url: string) => url.replace(CDN, "file:///libraries")

/** Fetches a library's types once. Without them, everything else still works. */
export function loadTypes(id: LibraryId): Promise<TypeFile[]> {
  const url = LIBRARIES[id].types
  if (!url) return Promise.resolve([])
  let files = typeFiles.get(url)
  if (!files) {
    files = fetchTypes(url).catch(() => {
      typeFiles.delete(url)
      return []
    })
    typeFiles.set(url, files)
  }
  return files
}

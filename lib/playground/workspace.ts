export const PANES = ["html", "css", "script"] as const
export type PaneId = (typeof PANES)[number]
export type Code = Record<PaneId, string>
export type ScriptLanguage = "typescript" | "javascript"
/** Panel id to percentage, as produced by react-resizable-panels. */
export type PanelSizes = Record<string, number>
export type LayoutId = "main" | "editors" | "output"

export type Workspace = {
  version: 1
  code: Code
  language: ScriptLanguage
  autoRun: boolean
  /** Whether the preview follows the playground's light or dark theme. */
  matchTheme: boolean
}

export type Layouts = Partial<Record<LayoutId, PanelSizes>>

export const WORKSPACE_KEY = "code.tristan.fyi:workspace"
/**
 * Apart from the workspace, so that resizing in one tab never writes that tab's
 * copy of the code over newer code from another.
 */
const LAYOUTS_KEY = "code.tristan.fyi:layouts"
const RUNNING_KEY = "code.tristan.fyi:running"

export const STARTER_SCRIPTS: Record<ScriptLanguage, string> = {
  typescript: `const button = document.querySelector<HTMLButtonElement>("#counter")!
let clicks: number = 0

button.addEventListener("click", () => {
  clicks += 1
  button.textContent = \`Clicked \${clicks} \${clicks === 1 ? "time" : "times"}\`
  console.log({ clicks })
})
`,
  javascript: `const button = document.querySelector("#counter")
let clicks = 0

button.addEventListener("click", () => {
  clicks += 1
  button.textContent = \`Clicked \${clicks} \${clicks === 1 ? "time" : "times"}\`
  console.log({ clicks })
})
`,
}

export const STARTER_CODE: Code = {
  html: `<main>
  <h1>Hello, world</h1>
  <p>Edit any pane and this preview follows along.</p>
  <button id="counter" type="button">Clicked 0 times</button>
</main>
`,
  css: `body {
  font-family: system-ui, sans-serif;
  display: grid;
  place-items: center;
  min-height: 100vh;
  margin: 0;
}

button {
  padding: 0.5rem 1rem;
  font: inherit;
}
`,
  script: STARTER_SCRIPTS.typescript,
}

const DEFAULT_WORKSPACE: Workspace = {
  version: 1,
  code: STARTER_CODE,
  language: "typescript",
  autoRun: true,
  matchTheme: false,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function parseSizes(value: unknown): PanelSizes | undefined {
  if (!isRecord(value)) return undefined
  return Object.values(value).every((size) => Number.isFinite(size))
    ? (value as PanelSizes)
    : undefined
}

/** Returns null for anything that isn't a workspace we wrote. */
export function parseWorkspace(json: string | null): Workspace | null {
  if (!json) return null
  try {
    const data: unknown = JSON.parse(json)
    if (!isRecord(data) || data.version !== 1 || !isRecord(data.code)) {
      return null
    }
    const { code } = data
    if (!PANES.every((pane) => typeof code[pane] === "string")) return null
    return {
      version: 1,
      code: code as Code,
      language: data.language === "javascript" ? "javascript" : "typescript",
      autoRun: data.autoRun !== false,
      matchTheme: data.matchTheme === true,
    }
  } catch {
    return null
  }
}

// localStorage throws when it's blocked or full, so every access is guarded.

export function loadWorkspace(): Workspace {
  try {
    return (
      parseWorkspace(localStorage.getItem(WORKSPACE_KEY)) ?? DEFAULT_WORKSPACE
    )
  } catch {
    return DEFAULT_WORKSPACE
  }
}

export function loadLayouts(): Layouts {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(LAYOUTS_KEY) ?? "{}")
    if (!isRecord(data)) return {}
    return {
      main: parseSizes(data.main),
      editors: parseSizes(data.editors),
      output: parseSizes(data.output),
    }
  } catch {
    return {}
  }
}

/** Returns false if the browser refused to store it. */
export function saveWorkspace(workspace: Workspace): boolean {
  try {
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify(workspace))
    return true
  } catch {
    return false
  }
}

export function saveLayouts(layouts: Layouts) {
  try {
    localStorage.setItem(LAYOUTS_KEY, JSON.stringify(layouts))
  } catch {}
}

/**
 * Set while a run is starting. If it's still there on the next page load, the
 * last run hung the tab.
 */
export const runningFlag = {
  get(): boolean {
    try {
      return localStorage.getItem(RUNNING_KEY) !== null
    } catch {
      return false
    }
  },
  set(running: boolean) {
    try {
      if (running) localStorage.setItem(RUNNING_KEY, "1")
      else localStorage.removeItem(RUNNING_KEY)
    } catch {}
  },
}

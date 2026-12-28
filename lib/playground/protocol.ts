export type ConsoleLevel = "debug" | "log" | "info" | "warn" | "error"

export type ConsoleValue = {
  kind:
    | "string"
    | "number"
    | "keyword"
    | "symbol"
    | "function"
    | "object"
    | "element"
    | "error"
  text: string
  entries?: [key: string, value: ConsoleValue][]
}

export type StorageAreas = {
  local: Record<string, string>
  session: Record<string, string>
}

/** Where the browser says something happened, before mapping to a pane. */
export type RawLocation = {
  stack?: string
  file?: string
  line?: number
  column?: number
}

export type PreviewMessage =
  | { type: "boot" }
  | { type: "ready" }
  | { type: "pong" }
  | {
      type: "console"
      level: ConsoleLevel
      values: ConsoleValue[]
      location: RawLocation
    }
  | { type: "clear" }
  | { type: "storage"; area: keyof StorageAreas; data: Record<string, string> }
  | { type: "shortcut"; key: string; code: string; alt: boolean }

export type PreviewCommand = { type: "ping" } | { type: "css"; css: string }

/** Fills the config placeholder in runtime.iframe.js. */
export type RuntimeConfig = {
  origin: string
  storage: StorageAreas
  script: string
  /** What to call the script in stack traces, in place of its blob URL. */
  scriptName: string
  isModule: boolean
  imports: string[]
}

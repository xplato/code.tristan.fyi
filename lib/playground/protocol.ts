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
  /** Set when there's more to see, which an `expand` command will fetch. */
  handle?: number
}

export type ColorScheme = "light" | "dark"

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
  | { type: "expanded"; handle: number; value: ConsoleValue | null }
  | { type: "storage"; area: keyof StorageAreas; data: Record<string, string> }
  | { type: "shortcut"; keys: ShortcutKeys }

export type ShortcutKeys = Pick<
  KeyboardEvent,
  "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey"
>

export type PreviewCommand =
  | { type: "ping" }
  | { type: "css"; css: string }
  | { type: "expand"; handle: number }

/** Fills the config placeholder in runtime.iframe.js. */
export type RuntimeConfig = {
  origin: string
  storage: StorageAreas
  script: string
  /** What to call the script in stack traces, in place of its blob URL. */
  scriptName: string
  isModule: boolean
  /** Overrides the browser's preference. */
  colorScheme: ColorScheme | null
  imports: string[]
}

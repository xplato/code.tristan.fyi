import {
  buildDocument,
  locate,
  prepareCss,
  type PreviewDocument,
  type SourceLocation,
} from "./build-document"
import { compileScript, type SyntaxProblem } from "./compile"
import { downloadFiles } from "./download"
import { type LibraryId, loadTypes } from "./libraries"
import {
  autoCloseTags,
  monaco,
  setAllowUnknownAtRules,
  setLibraryTypes,
} from "./monaco"
import { PreviewFrame } from "./preview-frame"
import type {
  ColorScheme,
  ConsoleLevel,
  ConsoleValue,
  PreviewMessage,
  ShortcutKeys,
  StorageAreas,
} from "./protocol"
import { clearLink, createLink, type OpenedLink, readLink } from "./share"
import {
  type Code,
  type LayoutId,
  loadLayouts,
  loadWorkspace,
  PANES,
  type PaneId,
  type PanelSizes,
  parseWorkspace,
  runningFlag,
  saveLayouts,
  saveWorkspace,
  type ScriptLanguage,
  sharedDraft,
  STARTER_CODE,
  STARTER_SCRIPTS,
  type Workspace,
  WORKSPACE_KEY,
} from "./workspace"

export type ConsoleEntry = {
  id: number
  level: ConsoleLevel
  values: ConsoleValue[]
  location: SourceLocation | null
  /** How many times in a row this was logged. */
  count: number
}

export type SessionState = {
  language: ScriptLanguage
  libraries: LibraryId[]
  autoRun: boolean
  matchTheme: boolean
  /** Whether this is a temporary copy of someone's code, or meant to be. */
  shared: "viewing" | "broken" | null
  /** No code in any of the panes. */
  isEmpty: boolean
  entries: ConsoleEntry[]
  /** Set while an automatic run is held back by code that doesn't parse. */
  syntaxProblem: SyntaxProblem | null
  /** Nothing runs automatically until the next manual run. */
  paused: "crashed" | "stopped" | null
  isResponsive: boolean
  saveFailed: boolean
  /** Errors in each pane, as underlined by the editor. */
  problems: Record<PaneId, number>
  formatErrors: Partial<Record<PaneId, string>>
}

export type SessionCommand =
  | "run"
  | "format"
  | "share"
  | "clear"
  | "showLibraries"
  | "toggleConsole"
  | "toggleMaximized"
  | "toggleTheme"
  | "openPalette"
  | "showShortcuts"
  | { focus: PaneId }

const RUN_DELAY = 400
const SAVE_DELAY = 250
const MAX_ENTRIES = 500

const FILES: Record<Exclude<PaneId, "script">, string> = {
  html: "file:///index.html",
  css: "file:///styles.css",
}
const SCRIPT_FILES: Record<ScriptLanguage, string> = {
  typescript: "file:///script.ts",
  javascript: "file:///script.js",
}

function getModel(code: string, language: string, file: string) {
  const uri = monaco.Uri.parse(file)
  // Models are global, so they outlive this module when it hot reloads.
  const model =
    monaco.editor.getModel(uri) ??
    monaco.editor.createModel(code, language, uri)
  model.updateOptions({
    tabSize: 2,
    insertSpaces: true,
    bracketColorizationOptions: {
      enabled: false,
      independentColorPoolPerBracketType: false,
    },
  })
  return model
}

function replaceText(model: monaco.editor.ITextModel, text: string) {
  if (model.getValue() === text) return
  model.pushStackElement()
  model.pushEditOperations(
    [],
    [{ range: model.getFullModelRange(), text }],
    () => null
  )
  model.pushStackElement()
}

/**
 * The state of the playground outside of React: Monaco's models hold the code,
 * and this decides when to compile, run and save it.
 */
class PlaygroundSession {
  readonly initialLayouts = loadLayouts()

  /** Set by the UI, which owns the layout and theme. */
  onCommand: (command: SessionCommand) => void = () => {}

  /** The editor that has focus, or had it last. */
  focusedPane: PaneId = "html"

  /** Identifies the shared code being viewed, if this isn't the user's own. */
  private sharedHash: string | null
  private state: SessionState
  private readonly listeners = new Set<() => void>()

  private readonly models: Record<PaneId, monaco.editor.ITextModel>
  private readonly editors: Partial<
    Record<PaneId, monaco.editor.IStandaloneCodeEditor>
  > = {}
  private layouts = this.initialLayouts

  private frame: PreviewFrame | null = null
  private document: PreviewDocument | null = null
  /** What `document` was built from, to rebuild it when the theme changes. */
  private source: (Code & { mappings: string | null }) | null = null
  private theme: ColorScheme = "light"
  private readonly storage: StorageAreas = { local: {}, session: {} }
  private runId = 0
  private runTimer = 0
  private cssId = 0
  private cssTimer = 0
  /** The last CSS that Tailwind could compile. */
  private validCss = ""
  /** CSS whose problem is already in the console. */
  private reportedCss: string | null = null
  private hasSuggestions = false

  private saveTimer = 0
  /** What this tab last loaded or saved, to skip writes that change nothing. */
  private savedJson: string

  private entryId = 0
  private pendingEntries: ConsoleEntry[] = []
  private entriesTimer = 0
  private readonly expansions = new Map<
    number,
    (value: ConsoleValue | null) => void
  >()

  constructor(link: OpenedLink | "broken" | null) {
    const isBroken = link === "broken"
    this.sharedHash = link && !isBroken ? link.hash : null
    if (isBroken) clearLink()

    let workspace = loadWorkspace()
    if (link && !isBroken) {
      const { hash, ...shared } = link
      workspace = sharedDraft.load(hash) ?? { ...workspace, ...shared }
    }
    const { code, language, libraries, autoRun, matchTheme } = workspace
    this.models = {
      html: getModel(code.html, "html", FILES.html),
      css: getModel(code.css, "css", FILES.css),
      script: getModel(code.script, language, SCRIPT_FILES[language]),
    }
    this.state = {
      language,
      libraries,
      autoRun,
      matchTheme,
      shared: isBroken ? "broken" : link && "viewing",
      isEmpty: this.isEmpty(),
      entries: [],
      syntaxProblem: null,
      paused: runningFlag.has(this.runSource) ? "crashed" : null,
      isResponsive: true,
      saveFailed: false,
      problems: { html: 0, css: 0, script: 0 },
      formatErrors: {},
    }

    this.savedJson = JSON.stringify(this.getWorkspace())
    for (const pane of PANES) this.watchModel(pane)
    this.setUpLibraries()
    monaco.editor.onDidChangeMarkers(this.updateProblems)
    window.addEventListener("storage", this.handleStorageEvent)
    window.addEventListener("pagehide", this.handlePageHide)
    window.addEventListener("pageshow", this.handlePageShow)
    // A link pasted into this tab only changes the hash.
    window.addEventListener("hashchange", () => location.reload())
    document.addEventListener("visibilitychange", this.flushSave)
  }

  // --- State -----------------------------------------------------------------

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = () => this.state

  private setState(change: Partial<SessionState>) {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) listener()
  }

  // --- Editors ---------------------------------------------------------------

  attachEditor(pane: PaneId, container: HTMLElement) {
    const editor = monaco.editor.create(container, {
      model: this.models[pane],
      automaticLayout: true,
      ariaLabel: `${pane} editor`,
      fontFamily: getComputedStyle(container).fontFamily,
      fontSize: 13,
      lineHeight: 20,
      padding: { top: 8, bottom: 8 },
      // Panes can be short, so let suggestions and hovers extend past them.
      fixedOverflowWidgets: true,
      minimap: { enabled: false },
      stickyScroll: { enabled: false },
      scrollBeyondLastLine: false,
      glyphMargin: false,
      lineNumbersMinChars: 3,
      overviewRulerLanes: 0,
      overviewRulerBorder: false,
      hideCursorInOverviewRuler: true,
      scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
      wordWrap: pane === "html" ? "on" : "off",
      quickSuggestions: { other: true, strings: true, comments: false },
      wordBasedSuggestions: "off",
      tabCompletion: "on",
    })
    if (pane === "html") autoCloseTags(editor)
    this.addPaletteActions(editor)
    editor.onDidFocusEditorWidget(() => (this.focusedPane = pane))
    // Character widths are measured on creation, maybe before the font loads.
    void document.fonts.ready.then(() => monaco.editor.remeasureFonts())

    this.editors[pane] = editor
    return () => {
      delete this.editors[pane]
      editor.dispose()
    }
  }

  focusEditor(pane: PaneId) {
    this.editors[pane]?.focus()
  }

  reveal({ pane, line, column }: SourceLocation) {
    this.onCommand({ focus: pane })
    const editor = this.editors[pane]
    editor?.setPosition({ lineNumber: line, column })
    editor?.revealLineInCenterIfOutsideViewport(line)
  }

  /** The palette opens inside an editor, so this picks one with room for it. */
  openPalette() {
    const height = (item: monaco.editor.ICodeEditor) =>
      item.getLayoutInfo().height
    const editors = Object.values(this.editors)
    const [tallest] = editors.toSorted((a, b) => height(b) - height(a))
    const focused = editors.find((item) => item.hasTextFocus())
    const editor = focused && height(focused) >= 200 ? focused : tallest
    editor?.focus()
    editor?.trigger("playground", "editor.action.quickCommand", null)
  }

  async format() {
    const formatErrors: SessionState["formatErrors"] = {}
    for (const pane of PANES) {
      const model = this.models[pane]
      try {
        // Loads Prettier and surfaces syntax errors, which the editor's own
        // format action would swallow.
        const { formatCode } = await import("./format")
        await formatCode(model.getValue(), model.getLanguageId())
        await this.editors[pane]
          ?.getAction("editor.action.formatDocument")
          ?.run()
      } catch (error) {
        const [message] = String((error as Error).message).split("\n")
        formatErrors[pane] = message
      }
    }
    this.setState({ formatErrors })
    this.flushSave()
  }

  setLanguage(language: ScriptLanguage) {
    const previous = this.state.language
    if (language === previous) return
    const oldModel = this.models.script
    const code = oldModel.getValue()
    this.models.script = getModel(
      code === STARTER_SCRIPTS[previous] ? STARTER_SCRIPTS[language] : code,
      language,
      SCRIPT_FILES[language]
    )
    this.watchModel("script")

    const editor = this.editors.script
    const viewState = editor?.saveViewState() ?? null
    editor?.setModel(this.models.script)
    editor?.restoreViewState(viewState)
    oldModel.dispose()

    this.setState({ language, formatErrors: {} })
    this.scheduleSave()
    this.scheduleRun()
  }

  clearCode() {
    this.replaceCode({ html: "", css: "", script: "" })
  }

  /** Downloads each pane as a file, skipping empty ones. */
  download() {
    const files = PANES.map((pane) => ({
      name: this.models[pane].uri.path.slice(1),
      text: this.models[pane].getValue(),
    }))
    return downloadFiles(files.filter(({ text }) => text.trim() !== ""))
  }

  private isEmpty() {
    return PANES.every((pane) => this.models[pane].getValue().trim() === "")
  }

  private replaceCode(code: Code) {
    for (const pane of PANES) replaceText(this.models[pane], code[pane])
  }

  private watchModel(pane: PaneId) {
    this.models[pane].onDidChangeContent(() => {
      if (this.state.formatErrors[pane]) {
        const formatErrors = { ...this.state.formatErrors }
        delete formatErrors[pane]
        this.setState({ formatErrors })
      }
      const isEmpty = this.isEmpty()
      if (isEmpty !== this.state.isEmpty) this.setState({ isEmpty })
      this.scheduleSave()
      if (pane === "css") this.scheduleCss()
      else this.scheduleRun()
    })
  }

  private updateProblems = () => {
    const count = (pane: PaneId) =>
      monaco.editor
        .getModelMarkers({ resource: this.models[pane].uri })
        .filter(({ severity }) => severity === monaco.MarkerSeverity.Error)
        .length
    const problems = {
      html: count("html"),
      css: count("css"),
      script: count("script"),
    }
    if (PANES.some((pane) => problems[pane] !== this.state.problems[pane])) {
      this.setState({ problems })
    }
  }

  private addPaletteActions(editor: monaco.editor.IStandaloneCodeEditor) {
    const actions: [label: string, run: () => void][] = [
      ["Run", () => this.onCommand("run")],
      ["Format All Panes", () => this.onCommand("format")],
      ["Toggle Console", () => this.onCommand("toggleConsole")],
      ["Toggle Dark Mode", () => this.onCommand("toggleTheme")],
      ["Expand or Restore Pane", () => this.onCommand("toggleMaximized")],
      ["Toggle Auto Run", () => this.setAutoRun(!this.state.autoRun)],
      [
        "Toggle Preview Theme Matching",
        () => this.setMatchTheme(!this.state.matchTheme),
      ],
      ["Copy Share Link", () => this.onCommand("share")],
      ["Libraries", () => this.onCommand("showLibraries")],
      ["Download Files", () => void this.download()],
      ["Keyboard Shortcuts", () => this.onCommand("showShortcuts")],
      [
        "Reset to Starter Code",
        () =>
          this.replaceCode({
            ...STARTER_CODE,
            script: STARTER_SCRIPTS[this.state.language],
          }),
      ],
      ["Clear All Code", () => this.onCommand("clear")],
    ]
    for (const [label, run] of actions) {
      editor.addAction({
        id: `playground.${label.replaceAll(" ", "")}`,
        label: `Playground: ${label}`,
        run,
      })
    }
  }

  // --- Running ---------------------------------------------------------------

  attachPreview(container: HTMLElement) {
    this.frame = new PreviewFrame(
      container,
      this.handleMessage,
      (isResponsive) => this.setState({ isResponsive })
    )
    if (!this.state.paused) void this.run({ isManual: false })
    return () => {
      this.runId += 1
      this.frame?.dispose()
      this.frame = null
      this.document = null
      this.source = null
    }
  }

  setAutoRun(autoRun: boolean) {
    this.setState({ autoRun })
    this.scheduleSave()
    this.scheduleRun()
  }

  toggleLibrary(id: LibraryId, isEnabled: boolean) {
    const others = this.state.libraries.filter((other) => other !== id)
    this.setLibraries(isEnabled ? [...others, id] : others)
  }

  private setLibraries(libraries: LibraryId[]) {
    if (libraries.join() === this.state.libraries.join()) return
    this.setState({ libraries })
    this.setUpLibraries()
    this.scheduleSave()
    if (!this.state.paused) void this.run({ isManual: false })
  }

  private get usesTailwind() {
    return this.state.libraries.includes("tailwind")
  }

  /** Teaches the editors about the enabled libraries. */
  private setUpLibraries() {
    const { libraries } = this.state
    setAllowUnknownAtRules(this.usesTailwind)
    void Promise.all(libraries.map(loadTypes)).then((files) => {
      if (libraries === this.state.libraries) setLibraryTypes(files.flat())
    })
    if (!this.usesTailwind || this.hasSuggestions) return
    this.hasSuggestions = true
    import("./tailwind").then(
      ({ registerSuggestions }) =>
        registerSuggestions(() =>
          this.usesTailwind
            ? prepareCss(this.models.css.getValue(), null, this.state.libraries)
            : null
        ),
      () => (this.hasSuggestions = false)
    )
  }

  setMatchTheme(matchTheme: boolean) {
    this.setState({ matchTheme })
    this.scheduleSave()
    this.load()
  }

  setTheme(theme: ColorScheme) {
    monaco.editor.setTheme(`playground-${theme}`)
    if (theme === this.theme) return
    this.theme = theme
    if (this.state.matchTheme) this.load()
  }

  async run({ isManual = true } = {}) {
    window.clearTimeout(this.runTimer)
    const id = ++this.runId
    try {
      const { code, mappings, syntaxProblem } = await compileScript(
        this.models.script
      )
      const { css, problem } = await this.readCss()
      if (id !== this.runId || !this.frame) return
      if (syntaxProblem && !isManual && this.document) {
        this.setState({ syntaxProblem })
        return
      }

      this.source = {
        html: this.models.html.getValue(),
        css,
        script: code,
        mappings,
      }
      this.setState({ paused: null, syntaxProblem: null })
      this.load()
      this.reportedCss = null
      if (problem) this.reportCss(problem)
    } catch (error) {
      // The model is disposed mid-compile when switching between TS and JS.
      if (id !== this.runId) return
      this.addEntry("error", [
        { kind: "error", text: `Couldn't compile the script. ${error}` },
      ])
    }
  }

  /** Starts the preview over with the code from the last run. */
  private load() {
    if (!this.source || !this.frame || this.state.paused) return
    this.document = buildDocument({
      ...this.source,
      storage: this.storage,
      colorScheme: this.previewScheme,
      libraries: this.state.libraries,
    })
    this.expansions.clear()
    this.clearConsole()
    runningFlag.set(this.runSource)
    this.frame.load(this.document.source)
  }

  /** Tells the user's code from shared code, so one hanging won't pause both. */
  private get runSource() {
    return this.sharedHash ?? "own"
  }

  private get previewScheme() {
    return this.state.matchTheme ? this.theme : null
  }

  /** Discards a preview that has stopped responding. */
  stop() {
    window.clearTimeout(this.runTimer)
    this.runId += 1
    this.frame?.clear()
    runningFlag.clear()
    this.setState({ paused: "stopped" })
  }

  clearConsole() {
    this.pendingEntries = []
    this.setState({ entries: [] })
  }

  /** Fetches the rest of a logged value, or null if it's gone. */
  expand(handle: number) {
    return new Promise<ConsoleValue | null>((resolve) => {
      this.expansions.set(handle, resolve)
      this.frame?.post({ type: "expand", handle })
    })
  }

  private scheduleRun() {
    window.clearTimeout(this.runTimer)
    if (!this.state.autoRun || this.state.paused) return
    this.runTimer = window.setTimeout(
      () => void this.run({ isManual: false }),
      RUN_DELAY
    )
  }

  /**
   * Reads the CSS pane. Tailwind stops for good at the first CSS it can't
   * compile, so while that's the case, this sticks to the last that worked.
   */
  private async readCss(): Promise<{ css: string; problem: string | null }> {
    const css = this.models.css.getValue()
    if (!this.usesTailwind) return { css, problem: null }
    let problem: string | null = null
    try {
      const { findProblem } = await import("./tailwind")
      problem = await findProblem(prepareCss(css, null, this.state.libraries))
    } catch {
      // Offline, most likely. The preview will say so.
    }
    if (problem === null) this.validCss = css
    return { css: this.validCss, problem }
  }

  private reportCss(problem: string) {
    const css = this.models.css.getValue()
    if (css === this.reportedCss) return
    this.reportedCss = css
    this.addEntry("error", [{ kind: "error", text: `Tailwind: ${problem}` }], {
      pane: "css",
      line: 1,
      column: 1,
    })
  }

  private scheduleCss() {
    window.clearTimeout(this.cssTimer)
    // Tailwind rejects half-typed rules, so give it finished ones.
    if (this.usesTailwind) {
      this.cssTimer = window.setTimeout(() => void this.updateCss(), RUN_DELAY)
    } else {
      void this.updateCss()
    }
  }

  /** Applies CSS to the running page, so its state survives. */
  private async updateCss() {
    if (!this.state.autoRun || this.state.paused || !this.source) return
    const id = ++this.cssId
    const { source } = this
    const { css, problem } = await this.readCss()
    if (id !== this.cssId || source !== this.source) return
    source.css = css
    this.frame?.post({
      type: "css",
      css: prepareCss(css, this.previewScheme, this.state.libraries),
    })
    if (problem) this.reportCss(problem)
  }

  private handleMessage = (message: PreviewMessage) => {
    switch (message.type) {
      case "ready":
        runningFlag.clear()
        // Catches CSS edits made while the page was loading.
        void this.updateCss()
        break
      case "console":
        this.addEntry(
          message.level,
          message.values,
          this.document && locate(message.location, this.document)
        )
        break
      case "clear":
        this.clearConsole()
        break
      case "expanded":
        this.expansions.get(message.handle)?.(message.value)
        this.expansions.delete(message.handle)
        break
      case "storage":
        this.storage[message.area] = message.data
        break
      case "shortcut": {
        const command = getShortcut(message.keys)
        if (command) this.onCommand(command)
        break
      }
    }
  }

  private addEntry(
    level: ConsoleLevel,
    values: ConsoleValue[],
    location: SourceLocation | null = null
  ) {
    const entry = { id: ++this.entryId, level, values, location, count: 1 }
    this.pendingEntries.push(entry)
    // Batched, so a burst of logs is a single render.
    if (this.pendingEntries.length === 1) {
      window.clearTimeout(this.entriesTimer)
      this.entriesTimer = window.setTimeout(this.flushEntries, 16)
    }
  }

  private flushEntries = () => {
    const key = ({ level, values, location }: ConsoleEntry) =>
      JSON.stringify([level, values, location])
    const entries = [...this.state.entries]
    for (const entry of this.pendingEntries) {
      const last = entries.at(-1)
      if (last && key(last) === key(entry)) {
        entries[entries.length - 1] = { ...last, count: last.count + 1 }
      } else {
        entries.push(entry)
      }
    }
    this.pendingEntries = []
    this.setState({ entries: entries.slice(-MAX_ENTRIES) })
  }

  // --- Sharing ---------------------------------------------------------------

  createLink() {
    return createLink(this.getWorkspace())
  }

  /** Makes the shared code the user's own, replacing what they had saved. */
  keepShared() {
    if (!this.sharedHash) return
    window.clearTimeout(this.saveTimer)
    const workspace = this.getWorkspace()
    if (!saveWorkspace(workspace)) {
      this.setState({ saveFailed: true })
      return
    }
    this.savedJson = JSON.stringify(workspace)
    sharedDraft.remove(this.sharedHash)
    this.sharedHash = null
    clearLink()
    this.setState({ shared: null, saveFailed: false })
  }

  /** Opens the user's own code. Going back in the browser undoes this. */
  leaveShared() {
    location.assign(location.pathname + location.search)
  }

  dismissBrokenLink() {
    this.setState({ shared: null })
  }

  // --- Saving ----------------------------------------------------------------

  saveLayout(id: LayoutId, sizes: PanelSizes) {
    this.layouts = { ...this.layouts, [id]: sizes }
    saveLayouts(this.layouts)
  }

  private scheduleSave() {
    window.clearTimeout(this.saveTimer)
    this.saveTimer = window.setTimeout(this.flushSave, SAVE_DELAY)
  }

  private getWorkspace(): Workspace {
    return {
      version: 1,
      code: {
        html: this.models.html.getValue(),
        css: this.models.css.getValue(),
        script: this.models.script.getValue(),
      },
      language: this.state.language,
      libraries: this.state.libraries,
      autoRun: this.state.autoRun,
      matchTheme: this.state.matchTheme,
    }
  }

  private flushSave = () => {
    window.clearTimeout(this.saveTimer)
    const workspace = this.getWorkspace()
    const json = JSON.stringify(workspace)
    if (json === this.savedJson) return
    const saved = this.sharedHash
      ? sharedDraft.save(this.sharedHash, workspace)
      : saveWorkspace(workspace)
    if (saved) this.savedJson = json
    if (saved === this.state.saveFailed) this.setState({ saveFailed: !saved })
  }

  /** Picks up edits from another tab, so the two don't overwrite each other. */
  private handleStorageEvent = (event: StorageEvent) => {
    if (event.key !== WORKSPACE_KEY) return
    const workspace = parseWorkspace(event.newValue)
    if (workspace) this.adopt(workspace)
  }

  private adopt(workspace: Workspace) {
    if (this.sharedHash) return
    this.setLanguage(workspace.language)
    this.setLibraries(workspace.libraries)
    this.replaceCode(workspace.code)
    // Saving this back could undo whatever the other tab has typed since.
    window.clearTimeout(this.saveTimer)
    this.savedJson = JSON.stringify(this.getWorkspace())
  }

  private handlePageHide = () => {
    this.flushSave()
    runningFlag.clear()
  }

  /** Catches up when the browser brings back a page it had kept in memory. */
  private handlePageShow = (event: PageTransitionEvent) => {
    if (event.persisted && !this.state.saveFailed) this.adopt(loadWorkspace())
  }
}

/**
 * Maps a key press to a command, or null if it isn't one of ours. Callers have
 * to leave "?" alone while the user is typing.
 */
export function getShortcut(event: ShortcutKeys): SessionCommand | null {
  const mod = event.ctrlKey || event.metaKey
  if (event.key === "F1") return "openPalette"
  if (event.key === "?") return mod || event.altKey ? null : "openPalette"
  if (event.shiftKey) return null
  if (event.altKey) {
    // By position, because Option changes the character on a Mac.
    const index = ["Digit1", "Digit2", "Digit3"].indexOf(event.code)
    return !mod && index >= 0 ? { focus: PANES[index] } : null
  }
  if (!mod) return null
  switch (event.key.toLowerCase()) {
    case "enter":
      return "run"
    case "s":
      return "format"
    case "j":
      return "toggleConsole"
    case "p":
      return "toggleMaximized"
    default:
      return null
  }
}

/** Models are global in Monaco, so there can only be one session per page. */
export const session = new PlaygroundSession(await readLink())

import { emmetCSS, emmetHTML } from "emmet-monaco-es"
import * as monaco from "monaco-editor/editor"
import "monaco-editor/features/register.all"
import "monaco-editor/languages/definitions/css/register"
import "monaco-editor/languages/definitions/html/register"
import "monaco-editor/languages/definitions/javascript/register"
import "monaco-editor/languages/definitions/typescript/register"
import * as css from "monaco-editor/languages/features/css/register"
import * as html from "monaco-editor/languages/features/html/register"
import * as typescript from "monaco-editor/languages/features/typescript/register"

import { formatCode } from "./format"
import type { TypeFile } from "./libraries"

// Monaco can find its language workers under Turbopack, but not its core one.
// Setting getWorker overrides all of them, so each is listed.
self.MonacoEnvironment = {
  getWorker(_moduleId, label) {
    switch (label) {
      case "typescript":
      case "javascript":
        return new Worker(
          new URL("./workers/typescript.worker.ts", import.meta.url),
          { type: "module", name: label }
        )
      case "css":
        return new Worker(new URL("./workers/css.worker.ts", import.meta.url), {
          type: "module",
          name: label,
        })
      case "html":
        return new Worker(
          new URL("./workers/html.worker.ts", import.meta.url),
          { type: "module", name: label }
        )
      default:
        return new Worker(
          new URL("./workers/editor.worker.ts", import.meta.url),
          { type: "module", name: label }
        )
    }
  },
}

const compilerOptions: typescript.CompilerOptions = {
  allowNonTsExtensions: true,
  lib: ["lib.esnext.full.d.ts"],
  module: typescript.ModuleKind.ESNext,
  moduleResolution: typescript.ModuleResolutionKind.NodeJs,
  // ES2022, missing from Monaco's enum. Newer targets would leave decorators
  // and `using` in the output, which browsers can't all run yet.
  target: 9 as typescript.ScriptTarget,
  // "force": otherwise `const name = …` clashes with the DOM's globals.
  moduleDetection: 3,
}

typescript.typescriptDefaults.setCompilerOptions({
  ...compilerOptions,
  sourceMap: true,
  strict: true,
})
typescript.javascriptDefaults.setCompilerOptions({
  ...compilerOptions,
  allowJs: true,
})

// npm packages come from esm.sh at runtime, so their types aren't available.
const untypedModules = [
  { content: 'declare module "*"', filePath: "file:///modules.d.ts" },
]

/** Makes the globals of enabled libraries known to the script pane. */
export function setLibraryTypes(files: TypeFile[]) {
  const libs = [...untypedModules, ...files]
  typescript.typescriptDefaults.setExtraLibs(libs)
  typescript.javascriptDefaults.setExtraLibs(libs)
}
setLibraryTypes([])

/** Stops the CSS pane from warning about rules like Tailwind's @apply. */
export function setAllowUnknownAtRules(isAllowed: boolean) {
  const { options } = css.cssDefaults
  // Missing from Monaco's types, but its CSS service reads it.
  const lint = { unknownAtRules: isAllowed ? "ignore" : "warning" }
  css.cssDefaults.setOptions({
    ...options,
    lint: { ...options.lint, ...lint },
  })
}

// Prettier does the formatting, so turn off the built-in formatters.
for (const defaults of [html.htmlDefaults, css.cssDefaults]) {
  defaults.setModeConfiguration({
    ...defaults.modeConfiguration,
    documentFormattingEdits: false,
    documentRangeFormattingEdits: false,
  })
}
for (const defaults of [
  typescript.typescriptDefaults,
  typescript.javascriptDefaults,
]) {
  defaults.setModeConfiguration({
    ...defaults.modeConfiguration,
    documentRangeFormattingEdits: false,
  })
}

monaco.languages.registerDocumentFormattingEditProvider(
  ["html", "css", "typescript", "javascript"],
  {
    displayName: "Prettier",
    async provideDocumentFormattingEdits(model) {
      const text = await formatCode(model.getValue(), model.getLanguageId())
      return [{ range: model.getFullModelRange(), text }]
    },
  }
)

emmetHTML(monaco as never, ["html"])
emmetCSS(monaco as never, ["css"])

const VOID_TAGS =
  /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i

/** Adds the closing tag when `>` finishes an opening one. */
export function autoCloseTags(editor: monaco.editor.ICodeEditor) {
  return editor.onDidChangeModelContent((event) => {
    const [change] = event.changes
    const isTyping =
      event.changes.length === 1 &&
      change.text === ">" &&
      !event.isUndoing &&
      !event.isRedoing
    const model = editor.getModel()
    if (!isTyping || !model) return

    const { startLineNumber: line, startColumn } = change.range
    const column = startColumn + 1
    const before = model.getLineContent(line).slice(0, column - 1)
    const tag = /<([a-z][\w-]*)(?:\s(?:[^<>"']|"[^"]*"|'[^']*')*)?>$/i.exec(
      before
    )
    if (!tag || before.endsWith("/>") || VOID_TAGS.test(tag[1])) return

    // Monaco is still applying the keystroke, so wait for it to finish.
    queueMicrotask(() => {
      if (model.isDisposed()) return
      const position = new monaco.Position(line, column)
      editor.executeEdits(
        "auto-close-tag",
        [
          {
            range: monaco.Range.fromPositions(position),
            text: `</${tag[1]}>`,
          },
        ],
        [monaco.Selection.fromPositions(position)]
      )
    })
  })
}

function defineTheme(
  name: string,
  base: "vs" | "vs-dark",
  c: Record<
    | "background"
    | "foreground"
    | "muted"
    | "faint"
    | "border"
    | "surface"
    | "accent"
    | "selection"
    | "keyword"
    | "string"
    | "number"
    | "type"
    | "attribute",
    string
  >
) {
  const rule = (token: string, color: string, fontStyle?: string) => ({
    token,
    foreground: color.slice(1),
    fontStyle,
  })
  monaco.editor.defineTheme(name, {
    base,
    inherit: true,
    rules: [
      rule("", c.foreground),
      rule("comment", c.muted, "italic"),
      rule("keyword", c.keyword),
      rule("string", c.string),
      rule("regexp", c.string),
      rule("number", c.number),
      rule("type", c.type),
      rule("delimiter", c.muted),
      rule("tag", c.keyword),
      rule("metatag", c.muted),
      rule("attribute.name", c.attribute),
      rule("attribute.value", c.string),
      rule("attribute.value.number", c.number),
      rule("attribute.value.unit", c.number),
      // The base themes have more specific rules for these.
      rule("attribute.value.html", c.string),
      rule("delimiter.html", c.muted),
    ],
    colors: {
      "editor.background": c.background,
      "editor.foreground": c.foreground,
      "editor.lineHighlightBackground": "#00000000",
      "editor.lineHighlightBorder": "#00000000",
      "editor.selectionBackground": c.selection,
      "editorCursor.foreground": c.accent,
      "editorLineNumber.foreground": c.faint,
      "editorLineNumber.activeForeground": c.foreground,
      "editorIndentGuide.background1": c.border,
      "editorIndentGuide.activeBackground1": c.faint,
      "editorWidget.background": c.surface,
      "editorWidget.border": c.border,
      "editorSuggestWidget.background": c.surface,
      "editorSuggestWidget.border": c.border,
      "editorSuggestWidget.selectedBackground": c.selection,
      "editorSuggestWidget.selectedForeground": c.foreground,
      "editorSuggestWidget.highlightForeground": c.accent,
      "editorSuggestWidget.focusHighlightForeground": c.accent,
      "editorHoverWidget.background": c.surface,
      "editorHoverWidget.border": c.border,
      "quickInput.background": c.surface,
      "quickInputList.focusBackground": c.selection,
      "quickInputList.focusForeground": c.foreground,
      "list.highlightForeground": c.accent,
      focusBorder: c.accent,
    },
  })
}

defineTheme("playground-dark", "vs-dark", {
  background: "#0a0a0a",
  foreground: "#e5e5e5",
  muted: "#8a8a8a",
  faint: "#525252",
  border: "#262626",
  surface: "#171717",
  accent: "#9ae600",
  selection: "#3a4a1c",
  keyword: "#bbf451",
  string: "#f5d08a",
  number: "#f4a57c",
  type: "#8ccff5",
  attribute: "#b9c6d3",
})

defineTheme("playground-light", "vs", {
  background: "#ffffff",
  foreground: "#1f1f1f",
  muted: "#737373",
  faint: "#a3a3a3",
  border: "#e5e5e5",
  surface: "#ffffff",
  accent: "#497d00",
  selection: "#e3f5c0",
  keyword: "#497d00",
  string: "#965a00",
  number: "#c2410c",
  type: "#0369a1",
  attribute: "#475569",
})

export { monaco, typescript }

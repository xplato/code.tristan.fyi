import { __unstable__loadDesignSystem, compile } from "tailwindcss"

import { TAILWIND_STYLESHEET } from "./libraries"
import { monaco } from "./monaco"

let stylesheet: Promise<string> | null = null

/** Tailwind's own CSS. Rejects when offline, and tries again next time. */
function loadStylesheet() {
  stylesheet ??= fetch(TAILWIND_STYLESHEET)
    .then((response) => {
      if (!response.ok) throw new Error("Couldn't load Tailwind")
      return response.text()
    })
    .catch((error) => {
      stylesheet = null
      throw error
    })
  return stylesheet
}

async function getOptions() {
  const content = await loadStylesheet()
  return {
    async loadStylesheet(id: string, base: string) {
      if (id !== "tailwindcss") throw new Error(`Can't @import "${id}" here`)
      return { path: id, base, content }
    },
  }
}

/** Returns what's wrong with the CSS, or null if Tailwind can compile it. */
export async function findProblem(css: string): Promise<string | null> {
  const options = await getOptions()
  try {
    await compile(css, options)
    return null
  } catch (error) {
    return (error as Error).message
  }
}

type DesignSystem = Awaited<ReturnType<typeof __unstable__loadDesignSystem>>
type Suggestions = {
  system: DesignSystem
  classes: string[]
  variants: string[]
}

let loaded: { css: string; suggestions: Promise<Suggestions> } | null = null

async function createSuggestions(css: string): Promise<Suggestions> {
  const system = await __unstable__loadDesignSystem(css, await getOptions())
  return {
    system,
    classes: system.getClassList().map(([name]) => name),
    variants: system
      .getVariants()
      .flatMap(({ name, values, hasDash }) => [
        ...(values.length === 0 && /^\w/.test(name) ? [name] : []),
        ...values.map((value) => name + (hasDash ? "-" : "") + value),
      ]),
  }
}

/** Includes what the CSS pane adds to the theme, once that compiles. */
async function getSuggestions(css: string) {
  if (loaded?.css === css) return loaded.suggestions
  const previous = loaded?.suggestions
  const suggestions = createSuggestions(css).catch(
    () => previous ?? createSuggestions('@import "tailwindcss";')
  )
  loaded = { css, suggestions }
  return suggestions
}

const canvas = document.createElement("canvas")
canvas.width = canvas.height = 1
const context = canvas.getContext("2d", { willReadFrequently: true })

/** Monaco only draws swatches for older formats, so this converts oklch. */
function toHex(color: string) {
  if (!context || !CSS.supports("color", color)) return null
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
  if (a < 255) return null
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`
}

function findColor(system: DesignSystem, css: string | null) {
  const name = css && /var\((--color-[\w-]+)\)/.exec(css)?.[1]
  const value = name && system.resolveThemeValue(name)
  return value ? toHex(value) : null
}

const MAX_SUGGESTIONS = 100
/** The class list being typed, up to the cursor. */
const CLASS_LISTS: Record<string, RegExp> = {
  html: /\bclass\s*=\s*(?:"([^"]*)|'([^']*))$/,
  css: /@apply\s+([^;{}]*)$/,
}

/** Suggests classes while `getCss` returns the CSS to take the theme from. */
export function registerSuggestions(getCss: () => string | null) {
  return monaco.languages.registerCompletionItemProvider(["html", "css"], {
    triggerCharacters: ['"', "'", " ", ":", "-"],
    async provideCompletionItems(model, position) {
      const css = getCss()
      if (css === null) return null
      const before = model.getValueInRange({
        startLineNumber: Math.max(1, position.lineNumber - 20),
        startColumn: 1,
        endLineNumber: position.lineNumber,
        endColumn: position.column,
      })
      const match = CLASS_LISTS[model.getLanguageId()].exec(before)
      if (!match) return null

      // Only the part after "md:hover:" gets replaced.
      const typed = /[^\s:]*$/.exec(match[1] ?? match[2] ?? "")![0]
      const { system, classes, variants } = await getSuggestions(css)
      if (model.isDisposed()) return null

      const pick = (names: string[]) => [
        ...names.filter((name) => name.startsWith(typed)),
        ...names.filter(
          (name) => !name.startsWith(typed) && name.includes(typed)
        ),
      ]
      const range = {
        startLineNumber: position.lineNumber,
        startColumn: position.column - typed.length,
        endLineNumber: position.lineNumber,
        endColumn: position.column,
      }
      const picked = pick(classes).slice(0, MAX_SUGGESTIONS)
      const styles = system.candidatesToCss(picked)
      const { CompletionItemKind } = monaco.languages
      const suggestions: monaco.languages.CompletionItem[] = picked.map(
        (name, index) => {
          const color = findColor(system, styles[index])
          return {
            label: name,
            insertText: name,
            kind: color
              ? CompletionItemKind.Color
              : CompletionItemKind.Constant,
            detail: color ?? undefined,
            documentation: color ?? {
              value: `\`\`\`css\n${styles[index] ?? ""}\n\`\`\``,
            },
            sortText: `a${String(index).padStart(3, "0")}`,
            range,
          }
        }
      )
      for (const name of typed ? pick(variants).slice(0, 20) : []) {
        suggestions.push({
          label: `${name}:`,
          insertText: `${name}:`,
          kind: CompletionItemKind.Keyword,
          sortText: `b${name}`,
          range,
          command: { id: "editor.action.triggerSuggest", title: "Suggest" },
        })
      }
      // Incomplete, so that typing more looks past the ones left out here.
      return { suggestions, incomplete: true }
    },
  })
}

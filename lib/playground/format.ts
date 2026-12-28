import type { Plugin } from "prettier"

const loadPlugin = {
  html: () => import("prettier/plugins/html"),
  postcss: () => import("prettier/plugins/postcss"),
  babel: () => import("prettier/plugins/babel"),
  estree: () => import("prettier/plugins/estree"),
  typescript: () => import("prettier/plugins/typescript"),
}

type PluginName = keyof typeof loadPlugin

const FORMATTERS: Record<string, { parser: string; plugins: PluginName[] }> = {
  // The extra plugins format inline <style> and <script> elements.
  html: { parser: "html", plugins: ["html", "postcss", "babel", "estree"] },
  css: { parser: "css", plugins: ["postcss"] },
  javascript: { parser: "babel", plugins: ["babel", "estree"] },
  typescript: { parser: "typescript", plugins: ["typescript", "estree"] },
}

/** Formats with Prettier, loading it on first use. Throws on syntax errors. */
export async function formatCode(code: string, language: string) {
  const { parser, plugins } = FORMATTERS[language]
  const [{ format }, ...loaded] = await Promise.all([
    import("prettier/standalone"),
    ...plugins.map((name) => loadPlugin[name]()),
  ])
  return format(code, {
    parser,
    plugins: loaded as Plugin[],
    semi: false,
  })
}

import { type monaco, typescript } from "./monaco"

export type SyntaxProblem = { message: string; line: number; column: number }

export type CompiledScript = {
  code: string
  mappings: string | null
  syntaxProblem: SyntaxProblem | null
}

type DiagnosticMessage = typescript.Diagnostic["messageText"]

function toText(message: DiagnosticMessage): string {
  return typeof message === "string" ? message : message.messageText
}

/**
 * Turns the script pane into JavaScript using Monaco's TypeScript worker. Type
 * errors never stop this, and code with syntax errors compiles on a best-effort
 * basis.
 */
export async function compileScript(
  model: monaco.editor.ITextModel
): Promise<CompiledScript> {
  const isTypeScript = model.getLanguageId() === "typescript"
  const source = model.getValue()
  const file = model.uri.toString()

  const getWorker = isTypeScript
    ? await typescript.getTypeScriptWorker()
    : await typescript.getJavaScriptWorker()
  const worker = await getWorker(model.uri)
  const [problem] = await worker.getSyntacticDiagnostics(file)

  let syntaxProblem: SyntaxProblem | null = null
  if (problem && !model.isDisposed()) {
    const position = model.getPositionAt(problem.start ?? 0)
    syntaxProblem = {
      message: toText(problem.messageText),
      line: position.lineNumber,
      column: position.column,
    }
  }

  if (!isTypeScript) return { code: source, mappings: null, syntaxProblem }

  const { outputFiles } = await worker.getEmitOutput(file)
  const map = outputFiles.find(({ name }) => name.endsWith(".js.map"))
  const output = outputFiles.find(({ name }) => name.endsWith(".js"))
  return {
    code: (output?.text ?? "")
      .replace(/^\/\/# sourceMappingURL=.*$/m, "")
      // Added because of `moduleDetection`, even when nothing is exported.
      .replace(/^export \{\};\s*$/m, ""),
    mappings: map ? JSON.parse(map.text).mappings : null,
    syntaxProblem,
  }
}

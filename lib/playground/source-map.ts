const BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

export type Position = { line: number; column: number }

function decodeSegment(segment: string): number[] {
  const fields: number[] = []
  let value = 0
  let shift = 0
  for (const char of segment) {
    const digit = BASE64.indexOf(char)
    value |= (digit & 31) << shift
    if (digit & 32) {
      shift += 5
    } else {
      fields.push(value & 1 ? -(value >> 1) : value >> 1)
      value = 0
      shift = 0
    }
  }
  return fields
}

/**
 * Finds the original position for a compiled one, given the `mappings` of a
 * single-source source map. Positions are 1-based.
 */
export function originalPosition(
  mappings: string,
  { line, column }: Position
): Position | null {
  let sourceLine = 0
  let sourceColumn = 0
  let match: Position | null = null

  for (const [index, generated] of mappings.split(";").entries()) {
    if (index >= line) break
    let generatedColumn = 0
    for (const segment of generated.split(",")) {
      if (!segment) continue
      const [columnDelta, , lineDelta = 0, sourceColumnDelta = 0] =
        decodeSegment(segment)
      generatedColumn += columnDelta
      sourceLine += lineDelta
      sourceColumn += sourceColumnDelta
      const isBefore = index < line - 1 || generatedColumn < column
      if (isBefore) match = { line: sourceLine + 1, column: sourceColumn + 1 }
    }
  }
  return match
}

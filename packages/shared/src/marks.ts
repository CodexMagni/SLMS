export interface WeightedMark { obtained: number; maximum: number; weight: number }

/** Why a mark can't be saved, or null when it is fine. The database enforces the same rule. */
export function markError(value: number, maximum: number): string | null {
  if (!Number.isFinite(value)) return 'Enter a number'
  if (value < 0) return "Can't be below 0"
  if (value > maximum) return `Max ${maximum}`
  return null
}

/** Sum of (assessment % x weight) / sum of weights. Null when there is nothing valid to average. */
export function termMark(marks: WeightedMark[]): number | null {
  if (marks.some((m) => markError(m.obtained, m.maximum))) return null
  const weights = marks.reduce((n, m) => n + m.weight, 0)
  if (!weights) return null
  return marks.reduce((n, m) => n + (m.obtained / m.maximum) * 100 * m.weight, 0) / weights
}

export const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

/** One decimal, rounding halves up (72.25 -> "72.3%"). */
export const percent = (v: number | null, digits = 1) =>
  v === null ? '–' : `${(Math.round((v + 1e-9) * 10 ** digits) / 10 ** digits).toFixed(digits)}%`

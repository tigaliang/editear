import type { Change, Comparison, Side } from "./types"

export const CONTEXT_MS = 5000

// Map the selected edit and its listening context using its two actual ranges.
// At an insertion or deletion, the zero-width side is the edit's anchor.
export function correspondingTime(
  comparison: Pick<Comparison, "analysisSummary" | "acousticMapping">,
  change: Change | undefined,
  side: Side,
  ms: number,
): number | null {
  if (comparison.analysisSummary?.identical) return ms
  const from = side === "old" ? change?.oldSpan : change?.newSpan
  const to = side === "old" ? change?.newSpan : change?.oldSpan
  if (
    from?.startMs != null &&
    from.endMs != null &&
    to?.startMs != null &&
    to.endMs != null &&
    ms >= from.startMs - CONTEXT_MS &&
    ms <= from.endMs + CONTEXT_MS
  ) {
    if (ms < from.startMs) return to.startMs + ms - from.startMs
    if (ms > from.endMs) return to.endMs + ms - from.endMs
    if (from.startMs === from.endMs) return to.startMs
    return (
      to.startMs + ((ms - from.startMs) / (from.endMs - from.startMs)) * (to.endMs - to.startMs)
    )
  }

  // Elsewhere, use an actual verified acoustic interval. In an unmapped gap
  // leave the independently selected position on the other version intact.
  for (const anchor of comparison.acousticMapping ?? []) {
    const start = side === "old" ? anchor.oldStartMs : anchor.newStartMs
    const end = side === "old" ? anchor.oldEndMs : anchor.newEndMs
    if (ms >= start && ms < end) {
      return (side === "old" ? anchor.newStartMs : anchor.oldStartMs) + ms - start
    }
  }
  return null
}

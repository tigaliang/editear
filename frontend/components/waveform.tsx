import { timecode } from "../lib/locale"
import type { Change, Span } from "../lib/types"

interface Marker {
  span: Span
  kind: Change["kind"]
  uncertain: boolean
}
export function Waveform({
  peaks,
  duration,
  span,
  cursor = 0,
  onSeek,
  label,
  markers = [],
  range,
}: {
  peaks: number[]
  duration: number
  span?: Span
  cursor?: number
  onSeek?: (ms: number) => void
  label: string
  markers?: Marker[]
  range?: [number, number]
}) {
  const start = range?.[0] ?? 0,
    end = Math.max(start + 1, range?.[1] ?? duration)
  const visible = peaks.slice(
    Math.floor((start / duration) * peaks.length),
    Math.ceil((end / duration) * peaks.length),
  )
  const count = Math.min(160, visible.length)
  const bars = Array.from({ length: count }, (_, i) => {
    const a = Math.floor((i * visible.length) / count)
    const b = Math.floor(((i + 1) * visible.length) / count)
    return Math.max(...visible.slice(a, b))
  })
  const position = (ms: number) =>
    Number(Math.min(100, Math.max(0, ((ms - start) / (end - start)) * 100)).toFixed(3))
  const inRange = (value: Span) =>
    value.startMs != null && value.endMs != null && value.endMs >= start && value.startMs <= end
  const styleFor = (value: Span) => ({
    left: `${position(value.startMs!)}%`,
    width: `${Math.max(0.4, position(value.endMs!) - position(value.startMs!))}%`,
  })
  return (
    <div className="waveform-container">
      <div className="waveform" aria-hidden="true">
        {markers
          .filter((marker) => inRange(marker.span))
          .map((marker, i) => (
            <span
              key={i}
              className={`wave-marker ${marker.uncertain ? "uncertain" : (marker.kind ?? "uncertain")}`}
              style={styleFor(marker.span)}
            />
          ))}
        {span && inRange(span) && <span className="wave-selection" style={styleFor(span)} />}
        <div className="wave-bars">
          {bars.map((value, i) => (
            <i
              key={i}
              style={{ height: `${Math.max(4, Math.min(100, value * 135)).toFixed(2)}%` }}
            />
          ))}
        </div>
        {cursor >= start && cursor <= end && (
          <span className="playhead" style={{ left: `${position(cursor)}%` }} />
        )}
      </div>
      {onSeek && (
        <input
          type="range"
          min={start}
          max={end}
          step={100}
          value={Math.max(start, Math.min(cursor, end))}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label={label}
          aria-valuetext={timecode(cursor)}
          className="wave-seek"
        />
      )}
      <div className="wave-times" aria-hidden="true">
        <span>{timecode(start)}</span>
        <span>{timecode((start + end) / 2)}</span>
        <span>{timecode(end)}</span>
      </div>
    </div>
  )
}

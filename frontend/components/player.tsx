"use client"
import { useEffect, useRef, useState } from "react"
import { Play, Pause, Repeat, ArrowLeftRight } from "lucide-react"
import type { Change, Comparison, Side, Version } from "../lib/types"
import { timecode, type Messages } from "../lib/locale"
import { api } from "../lib/api"
import { Waveform } from "./waveform"
import { ActionButton, LoadingStatus, Spinner } from "./ui"
import { CONTEXT_MS, correspondingTime } from "../lib/playback"

type URLs = Record<Side, string | null>
export function Player({
  comparison,
  oldVersion,
  newVersion,
  change,
  selectionStamp,
  m,
  seekRequest,
}: {
  comparison: Comparison
  oldVersion: Version
  newVersion: Version
  change?: Change
  selectionStamp: number
  m: Messages
  seekRequest: { side: Side; ms: number; stamp: number } | null
}) {
  const oldRef = useRef<HTMLAudioElement>(null),
    newRef = useRef<HTMLAudioElement>(null)
  const [urls, setUrls] = useState<URLs>({ old: null, new: null }),
    [side, setSide] = useState<Side>("new")
  const [playing, setPlaying] = useState(false),
    [loop, setLoop] = useState(Boolean(change))
  const [positions, setPositions] = useState({ old: 0, new: 0 }),
    [error, setError] = useState(false),
    [trackErrors, setTrackErrors] = useState({ old: false, new: false }),
    [mediaLoaded, setMediaLoaded] = useState(false),
    [mediaFetching, setMediaFetching] = useState(false)
  const currentSide = useRef<Side>("new"),
    currentPositions = useRef({ old: 0, new: 0 }),
    currentUrls = useRef<URLs>({ old: null, new: null }),
    playingIntent = useRef(false),
    reloading = useRef({ old: false, new: false }),
    mediaRequest = useRef(0)
  const durations = comparison.durationMs!
  const spans = { old: change?.oldSpan, new: change?.newSpan }
  const refs = { old: oldRef, new: newRef }

  function rememberPosition(target: Side, ms: number) {
    currentPositions.current[target] = ms
    setPositions((p) => ({ ...p, [target]: ms }))
  }

  function stopPlayback() {
    playingIntent.current = false
    oldRef.current?.pause()
    newRef.current?.pause()
    setPlaying(false)
  }

  async function refreshMedia(retry = false) {
    if (retry && mediaFetching) return
    const request = ++mediaRequest.current
    setMediaFetching(true)
    try {
      const media = await api<URLs>(`/comparisons/${comparison.id}/media-url`, "POST")
      if (request !== mediaRequest.current) return
      for (const target of ["old", "new"] as Side[]) {
        if (media[target] === currentUrls.current[target] && !retry) continue
        const element = refs[target].current
        if (element && element.readyState > 0 && !reloading.current[target])
          rememberPosition(target, element.currentTime * 1000)
        reloading.current[target] = Boolean(media[target])
        element?.pause()
        if (!media[target] && currentSide.current === target) stopPlayback()
        if (retry && media[target] && media[target] === currentUrls.current[target]) element?.load()
      }
      currentUrls.current = media
      setUrls(media)
      setError(false)
      setTrackErrors({ old: false, new: false })
    } catch {
      if (request === mediaRequest.current) setError(true)
    } finally {
      if (request === mediaRequest.current) {
        setMediaLoaded(true)
        setMediaFetching(false)
      }
    }
  }
  useEffect(() => {
    void refreshMedia()
    const interval = setInterval(() => void refreshMedia(), 15 * 60 * 1000)
    return () => {
      clearInterval(interval)
      mediaRequest.current++
      playingIntent.current = false
    }
  }, [comparison.id, comparison.resultId])
  function bounds(target: Side, clip = loop): [number, number] {
    const span = spans[target]
    return clip && span?.startMs != null && span.endMs != null
      ? [
          Math.max(0, span.startMs - CONTEXT_MS),
          Math.min(durations[target], span.endMs + CONTEXT_MS),
        ]
      : [0, durations[target]]
  }
  function seek(target: Side, ms: number) {
    const element = refs[target].current
    const value = Math.max(0, Math.min(durations[target], ms))
    if (element && element.readyState > 0 && !reloading.current[target])
      element.currentTime = value / 1000
    rememberPosition(target, value)
  }
  function selectSide(target: Side) {
    currentSide.current = target
    setSide(target)
  }
  useEffect(() => {
    stopPlayback()
    setLoop(Boolean(change))
    if (change) {
      if (change.newSpan.startMs == null && change.oldSpan.startMs != null) selectSide("old")
      else if (change.oldSpan.startMs == null && change.newSpan.startMs != null) selectSide("new")
      for (const target of ["old", "new"] as Side[]) {
        const span = spans[target]
        if (span?.startMs != null) seek(target, Math.max(0, span.startMs - CONTEXT_MS))
      }
    }
  }, [change?.id, selectionStamp])
  useEffect(() => {
    if (seekRequest) {
      setLoop(false)
      switchSide(seekRequest.side, false, false)
      seek(seekRequest.side, seekRequest.ms)
    }
  }, [seekRequest?.stamp])
  function update(target: Side) {
    const element = refs[target].current
    if (!element || reloading.current[target]) return
    const position = element.currentTime * 1000
    const [start, end] = bounds(target)
    if (
      loop &&
      change &&
      target === currentSide.current &&
      playingIntent.current &&
      !element.paused &&
      position >= end
    ) {
      seek(target, start)
    } else rememberPosition(target, position)
  }
  function load(target: Side) {
    const element = refs[target].current
    if (element) {
      reloading.current[target] = false
      setTrackErrors((current) => ({ ...current, [target]: false }))
      const duration = Number.isFinite(element.duration)
        ? element.duration * 1000
        : durations[target]
      seek(target, Math.min(currentPositions.current[target], duration))
      if (currentSide.current === target && playingIntent.current) startTrack(target)
    }
  }
  function startTrack(target: Side) {
    const element = refs[target].current
    if (!element || !currentUrls.current[target]) {
      stopPlayback()
      return
    }
    playingIntent.current = true
    setPlaying(true)
    if (reloading.current[target]) return
    element.play().catch(() => {
      if (currentSide.current === target && playingIntent.current && !reloading.current[target]) {
        stopPlayback()
        setTrackErrors((current) => ({ ...current, [target]: true }))
      }
    })
  }
  function play() {
    const target = currentSide.current
    if (playingIntent.current) {
      stopPlayback()
      return
    }
    const [start, end] = bounds(target)
    const position = currentPositions.current[target]
    if (position >= end || position < start) seek(target, start)
    startTrack(target)
  }
  function switchSide(target: Side, keepPlaying = true, align = true) {
    const from = currentSide.current
    if (target === from) return
    const element = refs[from].current
    const wasPlaying = playingIntent.current && keepPlaying
    if (element && element.readyState > 0 && !reloading.current[from])
      rememberPosition(from, element.currentTime * 1000)
    selectSide(target)
    refs[from].current?.pause()
    const mapped = align
      ? correspondingTime(comparison, change, from, currentPositions.current[from])
      : null
    if (mapped != null) {
      const [start, end] = bounds(target)
      seek(target, Math.min(end, Math.max(start, mapped)))
    }
    if (wasPlaying) startTrack(target)
    else stopPlayback()
  }
  function toggleLoop() {
    if (!loop) {
      for (const target of ["old", "new"] as Side[]) {
        const [start, end] = bounds(target, true)
        const position = currentPositions.current[target]
        if (position < start || position >= end) seek(target, start)
      }
    }
    setLoop(!loop)
  }
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        (event.target instanceof HTMLElement &&
          (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(event.target.tagName) ||
            event.target.isContentEditable))
      )
        return
      if (event.code === "Space") {
        event.preventDefault()
        play()
      } else if (event.key.toLowerCase() === "a") switchSide("old")
      else if (event.key.toLowerCase() === "b") switchSide("new")
    }
    window.addEventListener("keydown", keyboard)
    return () => window.removeEventListener("keydown", keyboard)
  })
  return (
    <section className="panel player" aria-label={m.listen}>
      <div className="panel-heading">
        <h2>{m.listen}</h2>
        <span className="subtle small">A / B</span>
      </div>
      {(["old", "new"] as Side[]).map((target) => {
        const v = target === "old" ? oldVersion : newVersion
        const span = spans[target]
        const name = target === "old" ? m.original : m.revised
        return (
          <div key={target} className={`track ${side === target ? "track-active" : ""}`}>
            <button
              className={`track-label ${side === target ? "active" : ""}`}
              onClick={() => switchSide(target)}
              aria-pressed={side === target}
            >
              <span className="track-letter">{target === "old" ? "A" : "B"}</span>
              <span>
                <strong>
                  V{v.versionNo} · {name}
                </strong>
                <small>{v.fileName}</small>
              </span>
              <span className="mono">
                {timecode(positions[target])} / {timecode(durations[target])}
              </span>
            </button>
            <Waveform
              peaks={comparison.peaks![target]}
              duration={durations[target]}
              span={span}
              cursor={positions[target]}
              onSeek={(ms) => {
                switchSide(target, false, false)
                seek(target, ms)
              }}
              label={name}
              range={bounds(target)}
              markers={
                comparison.items?.map((i) => ({
                  span: target === "old" ? i.oldSpan : i.newSpan,
                  kind: i.kind,
                  uncertain: i.evidenceClass === "uncertain",
                })) ?? []
              }
            />
            <audio
              ref={refs[target]}
              src={urls[target] ?? undefined}
              preload="metadata"
              onLoadedMetadata={() => load(target)}
              onTimeUpdate={() => update(target)}
              onPlay={() => {
                if (currentSide.current !== target || !playingIntent.current) {
                  refs[target].current?.pause()
                } else {
                  setPlaying(true)
                  setTrackErrors((current) => ({ ...current, [target]: false }))
                }
              }}
              onPause={(event) => {
                if (
                  currentSide.current === target &&
                  !reloading.current[target] &&
                  !event.currentTarget.ended
                ) {
                  playingIntent.current = false
                  setPlaying(false)
                }
              }}
              onEnded={() => {
                if (currentSide.current !== target) return
                if (loop && change && playingIntent.current) {
                  seek(target, bounds(target)[0])
                  startTrack(target)
                } else stopPlayback()
              }}
              onError={(event) => {
                if (urls[target] && event.currentTarget.error) {
                  reloading.current[target] = false
                  if (currentSide.current === target) stopPlayback()
                  setTrackErrors((current) => ({ ...current, [target]: true }))
                }
              }}
            />
          </div>
        )
      })}
      <div className="player-controls">
        <button
          className="primary icon-button"
          onClick={play}
          disabled={!urls[side]}
          aria-label={playing ? m.pause : m.play}
        >
          {!urls[side] && mediaFetching ? (
            <Spinner />
          ) : playing ? (
            <Pause size={20} />
          ) : (
            <Play size={20} />
          )}
        </button>
        <button className="quiet" onClick={() => switchSide(side === "old" ? "new" : "old")}>
          <ArrowLeftRight size={17} /> {side === "old" ? "A → B" : "B → A"}
        </button>
        <button className="quiet" onClick={toggleLoop} aria-pressed={loop} disabled={!change}>
          <Repeat size={17} /> {loop ? m.loop : m.fullEpisode}
        </button>
        <span className="mono subtle">{timecode(positions[side])}</span>
        <span className="shortcut subtle">
          <kbd>Space</kbd> <kbd>A</kbd> <kbd>B</kbd>
        </span>
      </div>
      {!mediaLoaded && <LoadingStatus className="small">{m.loadingAudio}</LoadingStatus>}
      {mediaLoaded && (error || !urls.old || !urls.new || trackErrors.old || trackErrors.new) && (
        <div className="small warning">
          {m.mediaUnavailable}{" "}
          <ActionButton loading={mediaFetching} onClick={() => void refreshMedia(true)}>
            {m.retryAudio}
          </ActionButton>
        </div>
      )}
    </section>
  )
}

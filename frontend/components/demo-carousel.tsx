"use client"

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react"
import {
  ArrowLeftRight,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Repeat,
  Scissors,
} from "lucide-react"
import { track } from "../lib/analytics"
import demoAudio from "../lib/demo-audio.json"
import { timecode, type Messages } from "../lib/locale"
import type { Locale, Side, Span } from "../lib/types"
import { Waveform } from "./waveform"
import styles from "./demo-carousel.module.css"

const interval = 5000
const sides = ["old", "new"] as const

type ExampleId = "qualification" | "duplicate" | "amount"
type Track = {
  audio: string
  duration: number
  peaks: number[]
  span: Span
  before: string
  after: string
}
type Example = {
  id: ExampleId
  kind: "deleted" | "added" | "replaced"
  highRisk: boolean
  old: Track
  new: Track
}

const examples = demoAudio as Example[]
const icons = { qualification: Scissors, duplicate: Repeat, amount: ArrowLeftRight }
const copy = {
  en: {
    carousel: "carousel",
    slide: "slide",
    previous: "Previous example",
    next: "Next example",
    pause: "Pause examples",
    resume: "Resume examples",
    durationChange: "Change in duration",
    sample: "English sample audio",
    unavailable: "Sample audio is unavailable. Try playing it again.",
    anchor: "Edit point",
    cases: {
      qualification: {
        title: "Missing context",
        note: "An important qualification was removed. Check whether the cut changes the intended meaning.",
      },
      duplicate: {
        title: "Repeated sentence",
        note: "The same sentence appears twice in the revised cut. Listen and decide whether the second take should be removed.",
      },
      amount: {
        title: "Changed number",
        note: "Check whether this amount was changed intentionally.",
      },
    },
  },
  zh: {
    carousel: "轮播",
    slide: "案例",
    previous: "上一个示例",
    next: "下一个示例",
    pause: "暂停轮播",
    resume: "继续轮播",
    durationChange: "时长变化",
    sample: "英语示例音频",
    unavailable: "示例音频暂时无法播放，请重试。",
    anchor: "剪辑点",
    cases: {
      qualification: {
        title: "误删关键语句",
        note: "一段重要的限定语被删除了。请核对剪辑是否改变了原本的意思。",
      },
      duplicate: {
        title: "重复语句",
        note: "新版中同一句话出现了两次。试听后确认第二次是否需要删除。",
      },
      amount: { title: "关键数字改变", note: "核对这一数字是否为预期修改。" },
    },
  },
  es: {
    carousel: "carrusel",
    slide: "ejemplo",
    previous: "Ejemplo anterior",
    next: "Ejemplo siguiente",
    pause: "Pausar ejemplos",
    resume: "Reanudar ejemplos",
    durationChange: "Cambio de duración",
    sample: "Audio de ejemplo en inglés",
    unavailable: "El audio de ejemplo no está disponible. Intenta reproducirlo de nuevo.",
    anchor: "Punto de corte",
    cases: {
      qualification: {
        title: "Contexto eliminado",
        note: "Se ha eliminado un matiz importante. Comprueba si el corte altera el significado original.",
      },
      duplicate: {
        title: "Frase repetida",
        note: "La misma frase aparece dos veces en la versión revisada. Escucha y decide si debes eliminar la segunda toma.",
      },
      amount: {
        title: "Número cambiado",
        note: "Comprueba si este importe se modificó intencionadamente.",
      },
    },
  },
  pt: {
    carousel: "carrossel",
    slide: "exemplo",
    previous: "Exemplo anterior",
    next: "Próximo exemplo",
    pause: "Pausar exemplos",
    resume: "Retomar exemplos",
    durationChange: "Variação de duração",
    sample: "Áudio de exemplo em inglês",
    unavailable: "O áudio de exemplo está indisponível. Tente reproduzi-lo novamente.",
    anchor: "Ponto de corte",
    cases: {
      qualification: {
        title: "Contexto removido",
        note: "Uma ressalva importante foi removida. Confira se o corte altera o significado original.",
      },
      duplicate: {
        title: "Frase repetida",
        note: "A mesma frase aparece duas vezes na versão revisada. Ouça e decida se a segunda tomada deve ser removida.",
      },
      amount: {
        title: "Número alterado",
        note: "Confira se esse valor foi alterado intencionalmente.",
      },
    },
  },
}

type AudioState = { key: string | null; position: number; playing: boolean }

const timelineDuration =
  Math.ceil(
    Math.max(...examples.flatMap((example) => sides.map((side) => example[side].duration))) / 1000,
  ) * 1000

function timelinePeaks(item: Track) {
  const bins = 128
  return Array.from({ length: bins }, (_, index) => {
    const startMs = (index * timelineDuration) / bins
    if (startMs >= item.duration) return 0
    const endMs = Math.min(((index + 1) * timelineDuration) / bins, item.duration)
    const start = Math.floor((startMs * item.peaks.length) / item.duration)
    const end = Math.ceil((endMs * item.peaks.length) / item.duration)
    return Math.max(...item.peaks.slice(start, end))
  })
}

// Fixed bins let the existing waveform change shape on the same time axis.
const frames = examples.map((example) => ({
  old: timelinePeaks(example.old),
  new: timelinePeaks(example.new),
}))

export function DemoCarousel({ locale, m }: { locale: Locale; m: Messages }) {
  const t = copy[locale]
  const titleId = useId()
  const region = useRef<HTMLElement>(null)
  const player = useRef<HTMLAudioElement>(null)
  const progressBar = useRef<HTMLSpanElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const lastWheel = useRef(0)
  const elapsed = useRef(0)
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const [focused, setFocused] = useState(false)
  const [visible, setVisible] = useState(false)
  const [pageVisible, setPageVisible] = useState(false)
  const [audio, setAudio] = useState<AudioState>({ key: null, position: 0, playing: false })
  const [audioError, setAudioError] = useState(false)
  const example = examples[active]
  const difference = (example.new.duration - example.old.duration) / 1000
  const delta = new Intl.NumberFormat(locale, {
    signDisplay: "always",
    maximumFractionDigits: 2,
  }).format(difference)

  const stopAudio = useCallback(() => {
    player.current?.pause()
    setAudio({ key: null, position: 0, playing: false })
    setAudioError(false)
  }, [])

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    function preference() {
      if (query.matches) setPaused(true)
    }
    const media = player.current
    function visibility() {
      setPageVisible(document.visibilityState === "visible")
    }
    preference()
    visibility()
    query.addEventListener("change", preference)
    document.addEventListener("visibilitychange", visibility)
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting && entry.intersectionRatio >= 0.25),
      { threshold: 0.25 },
    )
    if (region.current) observer.observe(region.current)
    return () => {
      query.removeEventListener("change", preference)
      document.removeEventListener("visibilitychange", visibility)
      observer.disconnect()
      media?.pause()
    }
  }, [])

  const navigate = useCallback(
    (direction: number) => {
      stopAudio()
      setActive((index) => (index + direction + examples.length) % examples.length)
    },
    [stopAudio],
  )

  const rotating = !paused && !focused && visible && pageVisible && !audio.playing

  useEffect(() => {
    elapsed.current = 0
    if (progressBar.current) progressBar.current.style.transform = "scaleX(0)"
  }, [active])

  useEffect(() => {
    if (!rotating) return
    let previous = performance.now()
    let frame: number
    function tick(now: number) {
      if (!touchStart.current)
        elapsed.current = Math.min(interval, elapsed.current + now - previous)
      previous = now
      if (progressBar.current)
        progressBar.current.style.transform = `scaleX(${elapsed.current / interval})`
      if (elapsed.current >= interval) {
        navigate(1)
        return
      }
      frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [active, navigate, rotating])

  async function playSample(side: Side) {
    const media = player.current
    if (!media) return
    setAudioError(false)
    const source = example[side].audio
    if (audio.key === source && audio.playing) {
      media.pause()
      return
    }
    if (audio.key !== source) {
      media.src = source
      setAudio({ key: source, position: 0, playing: true })
    } else {
      setAudio((state) => ({ ...state, playing: true }))
    }
    try {
      await media.play()
    } catch (error) {
      setAudio((state) => (state.key === source ? { ...state, playing: false } : state))
      if (!(error instanceof DOMException && error.name === "AbortError")) setAudioError(true)
    }
  }

  return (
    <section
      ref={region}
      className={`demo-window ${styles.shell}`}
      aria-labelledby={titleId}
      aria-roledescription={t.carousel}
      onFocusCapture={(event) => setFocused(event.target.matches(":focus-visible"))}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
    >
      <div className={`demo-top ${styles.header}`}>
        <div className={styles.heading}>
          <h2 id={titleId}>{m.demo}</h2>
          <span className={styles.sample}>{t.sample}</span>
        </div>
        <div className={styles.controls}>
          <span className={styles.counter} aria-hidden="true">
            <strong>{String(active + 1).padStart(2, "0")}</strong>
            <span> / {String(examples.length).padStart(2, "0")}</span>
          </span>
          <button
            className="quiet icon-button"
            type="button"
            aria-label={paused ? t.resume : t.pause}
            onClick={() => setPaused(!paused)}
          >
            {paused ? (
              <Play size={15} aria-hidden="true" />
            ) : (
              <Pause size={15} aria-hidden="true" />
            )}
          </button>
          <button
            className="quiet icon-button"
            type="button"
            aria-label={t.previous}
            onClick={() => navigate(-1)}
          >
            <ChevronLeft size={19} aria-hidden="true" />
          </button>
          <button
            className="quiet icon-button"
            type="button"
            aria-label={t.next}
            onClick={() => navigate(1)}
          >
            <ChevronRight size={19} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={styles.sequence} aria-hidden="true">
        {examples.map((item, index) => (
          <span
            className={styles.segment}
            key={item.id}
            data-current={index === active}
            data-complete={index < active}
          >
            {active === index && <span ref={progressBar} className={styles.progress} />}
          </span>
        ))}
      </div>

      <div
        className={styles.stage}
        role="group"
        aria-roledescription={t.slide}
        aria-label={`${t.cases[example.id].title} (${active + 1}/${examples.length})`}
        onTouchStart={(event) => {
          const touch = event.touches[0]
          touchStart.current = { x: touch.clientX, y: touch.clientY }
        }}
        onTouchCancel={() => {
          touchStart.current = null
        }}
        onTouchEnd={(event) => {
          const start = touchStart.current
          const end = event.changedTouches[0]
          touchStart.current = null
          if (!start || !end) return
          const dx = end.clientX - start.x
          const dy = end.clientY - start.y
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) navigate(dx < 0 ? 1 : -1)
        }}
        onWheel={(event) => {
          if (
            Math.abs(event.deltaX) < 28 ||
            Math.abs(event.deltaX) <= Math.abs(event.deltaY) ||
            performance.now() - lastWheel.current < 700
          )
            return
          lastWheel.current = performance.now()
          navigate(event.deltaX > 0 ? 1 : -1)
        }}
      >
        <div className={styles.tracks}>
          <div className={styles.timelineHead}>
            <span className={styles.versions}>
              <span>V2</span>
              <ArrowRight size={13} aria-hidden="true" />
              <span>V3</span>
            </span>
            <span className={styles.delta}>
              <span>{t.durationChange}</span>
              <strong className="mono" key={example.id}>
                {delta} s
              </strong>
            </span>
          </div>
          <div className={styles.timeline}>
            <div className={styles.ruler} aria-hidden="true">
              {Array.from({ length: timelineDuration / 1000 + 1 }, (_, tick) => (
                <span key={tick}>{timecode(tick * 1000)}</span>
              ))}
            </div>
            {sides.map((side) => {
              const item = example[side]
              const current = audio.key === item.audio
              const label = side === "old" ? m.original : m.revised
              const change =
                item.span.startMs === item.span.endMs
                  ? "anchor"
                  : side === "old"
                    ? "removed"
                    : "added"
              return (
                <div
                  className={styles.track}
                  key={side}
                  data-change={change}
                  data-playing={current && audio.playing}
                >
                  <div className={styles.trackHead}>
                    <button
                      className={`icon-button ${styles.play}`}
                      type="button"
                      aria-label={`${current && audio.playing ? m.pause : m.play} · ${label} · ${t.cases[example.id].title}`}
                      onClick={() => void playSample(side)}
                    >
                      {current && audio.playing ? (
                        <Pause size={17} aria-hidden="true" />
                      ) : (
                        <Play size={17} aria-hidden="true" />
                      )}
                    </button>
                    <div className={styles.trackLabel}>
                      <strong>{label}</strong>
                      <span className="mono">{side === "old" ? "V2" : "V3"}</span>
                    </div>
                    <span className={`mono ${styles.trackDuration}`} key={example.id}>
                      {timecode(current ? audio.position : item.duration, true)}
                      {current && (
                        <span className="subtle"> / {timecode(item.duration, true)}</span>
                      )}
                    </span>
                  </div>
                  <div
                    className={styles.wave}
                    style={
                      {
                        "--clip-width": `${(item.duration / timelineDuration) * 100}%`,
                      } as CSSProperties
                    }
                  >
                    <div className={styles.audioClip} aria-hidden="true" />
                    <Waveform
                      peaks={frames[active][side]}
                      duration={timelineDuration}
                      span={item.span}
                      cursor={current ? audio.position : -1}
                      label={label}
                    />
                    <span key={example.id} className={styles.waveScan} aria-hidden="true" />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className={styles.evidence}>
          {examples.map((item, index) => {
            const Icon = icons[item.id]
            return (
              <div
                className={styles.evidenceLayer}
                data-active={index === active}
                aria-hidden={index !== active}
                key={item.id}
              >
                <div className={styles.evidenceHeading}>
                  <div className={styles.evidenceMeta}>
                    <span className={styles.kind}>
                      <Icon size={15} aria-hidden="true" />
                      {item.kind === "deleted"
                        ? m.removed
                        : item.kind === "added"
                          ? m.added
                          : m.replaced}
                    </span>
                    <span className={`${styles.risk} ${item.highRisk ? styles.highRisk : ""}`}>
                      {item.highRisk ? m.highRisk : m.pending}
                    </span>
                  </div>
                  <h3>{t.cases[item.id].title}</h3>
                </div>
                {sides.map((side) => {
                  const excerpt = item[side]
                  return (
                    <div
                      className={styles.excerpt}
                      key={side}
                      data-version={side}
                      data-changed={Boolean(excerpt.span.text)}
                    >
                      <div className={styles.excerptHeading}>
                        <span>{side === "old" ? m.original : m.revised}</span>
                        <span className="mono">
                          {excerpt.span.startMs === excerpt.span.endMs && (
                            <span className={styles.anchor}>{t.anchor} · </span>
                          )}
                          {timecode(excerpt.span.startMs, true)}
                        </span>
                      </div>
                      <p lang="en">
                        {excerpt.before}
                        {excerpt.span.text &&
                          (side === "old" ? (
                            <del>{excerpt.span.text}</del>
                          ) : (
                            <mark>{excerpt.span.text}</mark>
                          ))}
                        {excerpt.after}
                      </p>
                    </div>
                  )
                })}
                <p className={styles.note}>{t.cases[item.id].note}</p>
              </div>
            )
          })}
        </div>
      </div>
      <span
        className={styles.srOnly}
        aria-live={paused || focused ? "polite" : "off"}
        aria-atomic="true"
      >
        {t.cases[example.id].title} ({active + 1}/{examples.length})
      </span>
      {audioError && (
        <p className={styles.audioError} role="status">
          {t.unavailable}
        </p>
      )}
      <audio
        ref={player}
        preload="none"
        onTimeUpdate={(e) => {
          const position = Math.round(e.currentTarget.currentTime * 1000)
          setAudio((state) => (state.key ? { ...state, position } : state))
        }}
        onPlay={() => {
          setAudio((state) => ({ ...state, playing: true }))
          track("demo_listened")
        }}
        onPause={() => setAudio((state) => ({ ...state, playing: false }))}
        onEnded={() => setAudio((state) => ({ ...state, playing: false }))}
      />
    </section>
  )
}

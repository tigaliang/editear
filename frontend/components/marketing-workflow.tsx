import { ArrowRight, Check } from "lucide-react"
import demoAudio from "../lib/demo-audio.json"
import { timecode, type Messages } from "../lib/locale"
import type { Locale } from "../lib/types"
import { Waveform } from "./waveform"
import styles from "./marketing-home.module.css"

const sample = demoAudio[0]
const sides = ["old", "new"] as const
const previewDuration = Math.max(sample.old.duration, sample.new.duration)
const feedbackNote: Record<Locale, string> = {
  en: "Restore “but nothing is confirmed.”",
  es: "Recupera la frase «but nothing is confirmed.»",
  pt: "Restaure a frase “but nothing is confirmed.”",
  zh: "请恢复“but nothing is confirmed.”这句话。",
}

function previewPeaks(peaks: number[]) {
  const count = 56
  return Array.from({ length: count }, (_, index) => {
    const start = Math.floor((index * peaks.length) / count)
    const end = Math.floor(((index + 1) * peaks.length) / count)
    return Math.max(...peaks.slice(start, end))
  })
}

function VersionsPreview({ m }: { m: Messages }) {
  return (
    <div className={styles.previewContent}>
      <div className={styles.previewHeading}>{m.versions}</div>
      <ul className={`version-list ${styles.previewVersions}`}>
        {sides.map((side, index) => (
          <li key={side}>
            <span className="version-chip">V{index + 2}</span>
            <div className="version-name">
              <strong>launch-v{index + 2}.mp3</strong>
              <span className="small subtle">
                {side === "old" ? m.original : m.revised} · {timecode(sample[side].duration, true)}
              </span>
            </div>
            <span className={styles.ready}>
              <Check size={12} aria-hidden="true" />
              {m.ready}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ReviewPreview({ m }: { m: Messages }) {
  return (
    <div className={styles.previewContent}>
      <div className={styles.previewHeading}>
        <span>{m.evidence}</span>
        <span className={styles.previewRisk}>{m.highRisk}</span>
      </div>
      <div className={styles.previewTracks}>
        {sides.map((side) => (
          <div className={styles.previewTrack} key={side} data-side={side}>
            <div className={styles.previewTrackHead}>
              <span>{side === "old" ? m.original : m.revised}</span>
              <span className="mono">{timecode(sample[side].span.startMs, true)}</span>
            </div>
            <div className={styles.previewLane}>
              <div style={{ inlineSize: `${(sample[side].duration / previewDuration) * 100}%` }}>
                <Waveform
                  peaks={previewPeaks(sample[side].peaks)}
                  duration={sample[side].duration}
                  span={sample[side].span}
                  cursor={-1}
                  label={side === "old" ? m.original : m.revised}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function FeedbackPreview({ m, locale }: { m: Messages; locale: Locale }) {
  return (
    <div className={styles.previewContent}>
      <div className={styles.previewHeading}>{m.feedback}</div>
      <div className={styles.paper}>
        <div className={styles.paperHeading}>{m.changesRequested}</div>
        <div className={styles.paperVersion}>V2 → V3</div>
        <div className={styles.paperFinding}>
          <span className="mono">{timecode(sample.new.span.startMs, true)}</span>
          <span>{feedbackNote[locale]}</span>
        </div>
      </div>
    </div>
  )
}

export function MarketingWorkflow({ m, locale }: { m: Messages; locale: Locale }) {
  const steps = [
    { title: m.stepOne, body: m.stepOneBody, preview: <VersionsPreview m={m} /> },
    { title: m.stepTwo, body: m.stepTwoBody, preview: <ReviewPreview m={m} /> },
    {
      title: m.stepThree,
      body: m.stepThreeBody,
      preview: <FeedbackPreview m={m} locale={locale} />,
    },
  ]
  return (
    <section id="workflow" className={styles.workflow}>
      <h2>{m.workflow}</h2>
      <ol className={styles.flow} role="list">
        {steps.map((step, index) => (
          <li className={styles.step} key={step.title}>
            <div className={styles.preview}>
              {step.preview}
              {index < steps.length - 1 && (
                <span className={styles.connector} aria-hidden="true">
                  <ArrowRight size={14} />
                </span>
              )}
            </div>
            <div className={styles.stepCopy}>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

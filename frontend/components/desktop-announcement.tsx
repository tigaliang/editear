import { useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import Image from "next/image"
import { ArrowRight, CheckCircle2, Cpu, ShieldCheck } from "lucide-react"
import { ApiError, joinDesktopWaitlist } from "../lib/api"
import { publicPath } from "../lib/public-pages"
import type { Messages } from "../lib/locale"
import type { Locale } from "../lib/types"
import { ActionButton } from "./ui"
import styles from "./desktop-announcement.module.css"

export function DesktopAnnouncement({ locale, m }: { locale: Locale; m: Messages }) {
  const [email, setEmail] = useState("")
  const [status, setStatus] = useState<"idle" | "pending" | "joined" | "invalid" | "error">("idle")
  const emailInput = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status === "pending") return
    setStatus("pending")
    try {
      await joinDesktopWaitlist(email.trim(), locale)
      setStatus("joined")
      setEmail("")
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setStatus("invalid")
        emailInput.current?.focus()
      } else {
        setStatus("error")
      }
    }
  }

  return (
    <section id="desktop" className={styles.section} aria-labelledby="desktop-heading">
      <div className={styles.intro}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>{m.desktopComing}</p>
          <h2 id="desktop-heading">{m.desktopTitle}</h2>
          <p className={styles.lead}>{m.desktopIntro}</p>
          <ul className={styles.benefits}>
            <li>
              <Cpu size={20} aria-hidden="true" />
              <span>{m.desktopSpeed}</span>
            </li>
            <li>
              <ShieldCheck size={20} aria-hidden="true" />
              <span>{m.desktopPrivacy}</span>
            </li>
          </ul>
        </div>
        <figure className={styles.preview}>
          <div className={styles.artwork}>
            <Image
              src="/desktop-preview.webp"
              alt={m.desktopPreviewAlt}
              width={2880}
              height={1620}
              unoptimized
            />
          </div>
        </figure>
        <form
          className={styles.waitlist}
          method="post"
          onSubmit={submit}
          aria-labelledby="waitlist-heading"
        >
          <h3 id="waitlist-heading">{m.desktopWaitlistTitle}</h3>
          <div className={styles.signup}>
            <label htmlFor="desktop-waitlist-email">{m.email}</label>
            <div className={styles.field}>
              <input
                ref={emailInput}
                id="desktop-waitlist-email"
                name="email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                inputMode="email"
                enterKeyHint="done"
                required
                maxLength={254}
                placeholder={m.desktopEmailPlaceholder}
                value={email}
                readOnly={status === "pending"}
                aria-invalid={status === "invalid" || undefined}
                aria-describedby="desktop-waitlist-consent desktop-waitlist-feedback"
                onChange={(event) => {
                  setEmail(event.target.value)
                  setStatus("idle")
                }}
              />
              <ActionButton className="primary" type="submit" loading={status === "pending"}>
                {m.desktopJoin}
                <ArrowRight size={17} aria-hidden="true" />
              </ActionButton>
            </div>
            <p id="desktop-waitlist-consent" className={styles.consent}>
              {m.desktopConsent} <Link href={publicPath(locale, "privacy")}>{m.privacy}</Link>
            </p>
            <div
              id="desktop-waitlist-feedback"
              role="status"
              className={styles.feedback}
              data-status={status}
            >
              {status === "joined" && <CheckCircle2 size={18} aria-hidden="true" />}
              {status === "joined" && m.desktopJoined}
              {status === "invalid" && m.desktopInvalidEmail}
              {status === "error" && m.request_failed}
            </div>
          </div>
        </form>
      </div>
    </section>
  )
}

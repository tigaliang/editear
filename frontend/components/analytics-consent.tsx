"use client"
import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { api } from "../lib/api"
import { useAuthSession } from "../lib/auth-session"
import { messages } from "../lib/locale"
import { isLocale, publicPath } from "../lib/public-pages"
import {
  activateAnalytics,
  analyticsAvailable,
  analyticsClientId,
  consentChangedEvent,
  preferencesEvent,
  readConsent,
  setConsent,
  track,
  type AnalyticsConsentValue,
} from "../lib/analytics"
import type { Locale } from "../lib/types"

export function AnalyticsConsent() {
  const pathname = usePathname()
  const { user } = useAuthSession()
  const [ready, setReady] = useState(false)
  const [visible, setVisible] = useState(false)
  const [choice, setChoice] = useState<AnalyticsConsentValue | null>(null)
  const [locale, setLocale] = useState<Locale>("en")
  const viewed = useRef("")
  const banner = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!analyticsAvailable) return
    const initial = readConsent()
    setChoice(initial)
    setVisible(initial === null)
    setReady(true)
    activateAnalytics()
    const open = () => setVisible(true)
    const change = () => setChoice(readConsent())
    window.addEventListener(preferencesEvent, open)
    window.addEventListener(consentChangedEvent, change)
    return () => {
      window.removeEventListener(preferencesEvent, open)
      window.removeEventListener(consentChangedEvent, change)
    }
  }, [])
  useEffect(() => {
    const pathLocale = pathname.split("/")[1]
    const lang = document.documentElement.lang.slice(0, 2)
    setLocale(isLocale(pathLocale) ? pathLocale : isLocale(lang) ? lang : "en")
  }, [pathname, visible])
  useEffect(() => {
    if (!visible || pathname.startsWith("/workspace")) return
    const notice = banner.current
    const footer = document.querySelector(".site-footer")
    if (!notice || !footer) return

    let frame = 0
    function schedulePosition() {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const gap = window.matchMedia("(max-width: 480px)").matches ? 12 : 20
        const height = window.innerHeight
        const footerTop = footer!.getBoundingClientRect().top
        const roomAboveFooter = Math.max(gap, height - footerTop + gap)
        const highestPosition = Math.max(gap, height - notice!.getBoundingClientRect().height - gap)
        notice!.style.setProperty(
          "--public-consent-bottom",
          `${Math.min(roomAboveFooter, highestPosition)}px`,
        )
      })
    }

    // Keep the floating notice above the footer without extending the page.
    const observer = new ResizeObserver(schedulePosition)
    observer.observe(notice)
    observer.observe(footer)
    window.addEventListener("scroll", schedulePosition, { passive: true })
    window.addEventListener("resize", schedulePosition)
    schedulePosition()
    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", schedulePosition)
      window.removeEventListener("resize", schedulePosition)
      window.cancelAnimationFrame(frame)
      notice.style.removeProperty("--public-consent-bottom")
    }
  }, [pathname, visible])
  useEffect(() => {
    if (!ready || choice !== "granted") {
      viewed.current = ""
      return
    }
    if (viewed.current === pathname) return
    viewed.current = pathname
    track("page_view", {
      page_title: pathname.startsWith("/workspace") ? "EditEar Workspace" : document.title,
    })
  }, [choice, pathname, ready])
  useEffect(() => {
    if (!user || !ready || choice === null) return
    let active = true
    async function sync() {
      const clientId = choice === "granted" ? await analyticsClientId() : null
      if (active)
        await api("/account/analytics", "PUT", { consent: choice, clientId }).catch(() => {})
    }
    void sync()
    return () => {
      active = false
    }
  }, [user?.uid, ready, choice])
  if (!analyticsAvailable || !ready || !visible) return null
  const m = messages(locale)
  function choose(value: AnalyticsConsentValue) {
    setConsent(value)
    setVisible(false)
  }
  return (
    <aside
      ref={banner}
      className={`consent-banner${pathname.startsWith("/workspace") ? "" : " public-consent-banner"}`}
      aria-label={m.analyticsPreferences}
    >
      <div>
        <strong>{m.analyticsPreferences}</strong>
        <p>
          {m.analyticsConsentCopy} <Link href={publicPath(locale, "privacy")}>{m.privacy}</Link>
        </p>
      </div>
      <div className="consent-actions">
        <button onClick={() => choose("denied")}>{m.rejectAnalytics}</button>
        <button className="primary" onClick={() => choose("granted")}>
          {m.acceptAnalytics}
        </button>
      </div>
    </aside>
  )
}

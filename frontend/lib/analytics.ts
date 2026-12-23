"use client"

import { isLocale, publicPages } from "./public-pages"

export const consentKey = "editear-analytics-consent-v1"
export const preferencesEvent = "editear-analytics-preferences"
export const consentChangedEvent = "editear-analytics-consent"
export const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || ""
export const localAnalytics = process.env.NEXT_PUBLIC_LOCAL_MODE === "true"
export const analyticsAvailable = localAnalytics || /^G-[A-Z0-9]+$/.test(measurementId)
export type AnalyticsConsentValue = "granted" | "denied"

type EventName =
  | "page_view"
  | "start_review"
  | "select_item"
  | "sign_up"
  | "login"
  | "episode_created"
  | "audio_uploaded"
  | "comparison_started"
  | "comparison_completed"
  | "comparison_failed"
  | "review_exported"
  | "review_approved"
  | "comparison_canceled"
  | "begin_checkout"
  | "billing_portal_opened"
  | "demo_listened"
type EventParameters = {
  source?: "hero" | "pricing" | "guide"
  plan?: "free" | "creator" | "studio"
  method?: "google" | "email"
  language?: "en" | "es" | "pt" | "zh" | "auto"
  result?: "approved" | "changes_requested"
  page_location?: string
  page_title?: string
  currency?: "USD"
  value?: number
}

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

let initialized = false
export function readConsent(): AnalyticsConsentValue | null {
  if (typeof window === "undefined") return null
  try {
    const value = localStorage.getItem(consentKey)
    return value === "granted" || value === "denied" ? value : null
  } catch {
    return null
  }
}

function campaignParameters() {
  const query = new URLSearchParams(window.location.search)
  const params: Record<string, string> = {}
  for (const name of ["source", "medium", "campaign"] as const) {
    const value = query.get(`utm_${name}`) || ""
    if (/^[a-zA-Z0-9_-]{1,60}$/.test(value))
      params[name === "campaign" ? "campaign_name" : `campaign_${name}`] = value
  }
  try {
    const referrer = new URL(document.referrer)
    if (referrer.origin !== location.origin && /^https?:$/.test(referrer.protocol))
      params.page_referrer = referrer.origin
  } catch {
    /* direct visit */
  }
  return params
}
function safeLocation() {
  const pathname = window.location.pathname
  const parts = pathname.split("/").filter(Boolean)
  if (isLocale(parts[0] || "")) parts.shift()
  const known =
    pathname === "/workspace" ||
    parts.length === 0 ||
    (parts.length === 1 && publicPages.some((page) => page !== "home" && page === parts[0]))
  return `${window.location.origin}${known ? pathname : "/not-found"}`
}

function initTag() {
  if (initialized) return
  initialized = true
  window.dataLayer = window.dataLayer ?? []
  window.gtag =
    window.gtag ??
    function () {
      window.dataLayer!.push(arguments)
    }
  window.gtag("consent", "default", {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  })
  window.gtag("consent", "update", { analytics_storage: "granted" })
  if (localAnalytics) return
  const script = document.createElement("script")
  script.id = "editear-google-analytics"
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`
  document.head.appendChild(script)
  window.gtag("js", new Date())
  window.gtag("config", measurementId, {
    send_page_view: false,
    page_location: safeLocation(),
    page_referrer: "",
    ...campaignParameters(),
    page_title: "EditEar",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_flags: "SameSite=Lax;Secure",
  })
}

export function setConsent(value: AnalyticsConsentValue) {
  try {
    localStorage.setItem(consentKey, value)
  } catch {
    /* storage disabled */
  }
  if (analyticsAvailable && !localAnalytics)
    (window as unknown as Record<string, unknown>)[`ga-disable-${measurementId}`] =
      value !== "granted"
  if (value === "granted" && analyticsAvailable) {
    initTag()
    window.gtag?.("consent", "update", { analytics_storage: "granted" })
  } else if (initialized) {
    window.gtag?.("consent", "update", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    })
    for (const item of document.cookie.split(";")) {
      const name = item.split("=")[0].trim()
      if (name === "_ga" || name.startsWith("_ga_")) {
        document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`
        document.cookie = `${name}=; Max-Age=0; Path=/; Domain=.editear.com; SameSite=Lax; Secure`
      }
    }
  }
  window.dispatchEvent(new Event(consentChangedEvent))
}

export function activateAnalytics() {
  if (analyticsAvailable && readConsent() === "granted") initTag()
}

export function track(name: EventName, parameters: EventParameters = {}) {
  if (typeof window === "undefined" || !analyticsAvailable || readConsent() !== "granted") return
  initTag()
  // Drop all query strings, IDs, filenames, user values and raw error messages.
  const { plan, ...details } = parameters
  const items =
    plan && (name === "select_item" || name === "begin_checkout")
      ? [
          {
            item_id: plan,
            item_name: plan,
            quantity: 1,
            price: details.value ?? (plan === "creator" ? 19 : plan === "studio" ? 49 : 0),
          },
        ]
      : undefined
  window.gtag?.("event", name, {
    ...details,
    ...(plan ? { plan } : {}),
    ...(items ? { items } : {}),
    page_location: safeLocation(),
    page_referrer: "",
    ...campaignParameters(),
    page_title: parameters.page_title ?? "EditEar",
  })
}

export function openAnalyticsPreferences() {
  window.dispatchEvent(new Event(preferencesEvent))
}

export async function analyticsClientId(): Promise<string | null> {
  if (readConsent() !== "granted" || !analyticsAvailable) return null
  if (localAnalytics) return "1000000000.1000000000"
  initTag()
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 3500)
    window.gtag?.("get", measurementId, "client_id", (value: unknown) => {
      clearTimeout(timer)
      resolve(typeof value === "string" && /^\d{1,20}\.\d{1,20}$/.test(value) ? value : null)
    })
  })
}

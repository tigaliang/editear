"use client"
import Link from "next/link"
import { openAnalyticsPreferences, analyticsAvailable } from "../lib/analytics"
import { publicPath } from "../lib/public-pages"
import type { Messages } from "../lib/locale"
import type { Locale } from "../lib/types"

export function AnalyticsPreferencesLink({ m }: { m: Messages }) {
  if (!analyticsAvailable) return null
  return (
    <button
      className="text-link"
      onClick={(e) => {
        e.currentTarget.closest("dialog")?.close()
        openAnalyticsPreferences()
      }}
    >
      {m.analyticsPreferences}
    </button>
  )
}

export function LegalLinks({ locale, m }: { locale: Locale; m: Messages }) {
  return (
    <>
      <Link href={publicPath(locale, "terms")}>{m.terms}</Link>
      <Link href={publicPath(locale, "privacy")}>{m.privacy}</Link>
      <Link href={publicPath(locale, "refunds")}>{m.refunds}</Link>
      <Link href={publicPath(locale, "support")}>{m.support}</Link>
      <AnalyticsPreferencesLink m={m} />
    </>
  )
}

"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import { Brand, LocaleSelect } from "./brand"
import type { Messages } from "../lib/locale"
import { publicPath } from "../lib/public-pages"
import type { Locale } from "../lib/types"

export function AccessFrame({
  locale,
  onLocale,
  m,
  children,
  wide = false,
  showPolicyLinks = true,
}: {
  locale: Locale
  onLocale: (locale: Locale) => void
  m: Messages
  children: ReactNode
  wide?: boolean
  showPolicyLinks?: boolean
}) {
  return (
    <div className="access-page">
      <header className="access-header marketing">
        <Brand href={publicPath(locale, "home")} />
        <LocaleSelect locale={locale} onChange={onLocale} label={m.interfaceLanguage} />
      </header>
      <main className="access-content">
        <section className={`access-card${wide ? " access-card-wide" : ""}`}>{children}</section>
        <nav className="access-legal" aria-label={showPolicyLinks ? m.footerLegal : m.support}>
          {showPolicyLinks && (
            <>
              <Link href={publicPath(locale, "terms")}>{m.terms}</Link>
              <Link href={publicPath(locale, "privacy")}>{m.privacy}</Link>
            </>
          )}
          <Link href={publicPath(locale, "support")}>{m.support}</Link>
        </nav>
      </main>
    </div>
  )
}

"use client"

import Link from "next/link"
import type { User } from "firebase/auth"
import { WorkspaceLink } from "./account"
import { Brand, LocaleSelect } from "./brand"
import { AnalyticsPreferencesLink } from "./legal-links"
import { businessInfo } from "../lib/legal"
import { languages, type Messages } from "../lib/locale"
import { languageTag, publicLocales, publicPath, type PublicPage } from "../lib/public-pages"
import type { Locale } from "../lib/types"

export function SiteHeader({
  locale,
  onLocaleChange,
  m,
  user,
  ready,
}: {
  locale: Locale
  onLocaleChange: (locale: Locale) => void
  m: Messages
  user: User | null
  ready: boolean
}) {
  const home = publicPath(locale, "home")
  return (
    <header className="marketing-nav">
      <Brand href={home} />
      <nav aria-label={m.productNavigation}>
        <Link href={`${home}#workflow`}>{m.seeWorkflow}</Link>
        <Link href={`${home}#desktop`}>{m.desktopNav}</Link>
        <Link href={`${home}#pricing`}>{m.pricing}</Link>
      </nav>
      <div className="nav-actions">
        <LocaleSelect locale={locale} onChange={onLocaleChange} label={m.interfaceLanguage} />
        <WorkspaceLink user={user} ready={ready} m={m} />
      </div>
    </header>
  )
}

export function SiteFooter({
  locale,
  m,
  page = "home",
}: {
  locale: Locale
  m: Messages
  page?: PublicPage
}) {
  const home = publicPath(locale, "home")
  return (
    <footer className="site-footer">
      <div className="marketing marketing-footer">
        <div className="footer-main">
          <Brand href={home} />
          <nav aria-label={m.footerNavigation} className="footer-nav">
            <div className="footer-group">
              <h2>{m.footerProduct}</h2>
              <Link href={`${home}#workflow`}>{m.seeWorkflow}</Link>
              <Link href={`${home}#desktop`}>{m.desktopNav}</Link>
              <Link href={`${home}#pricing`}>{m.pricing}</Link>
              <Link href={publicPath(locale, "compare-audio-files")}>{m.guideAudio}</Link>
              <Link href={publicPath(locale, "podcast-review-checklist")}>{m.guidePodcast}</Link>
              <Link href="/workspace">{m.workspace}</Link>
            </div>
            <div className="footer-group">
              <h2>{m.footerLegal}</h2>
              <Link href={publicPath(locale, "terms")}>{m.terms}</Link>
              <Link href={publicPath(locale, "privacy")}>{m.privacy}</Link>
              <Link href={publicPath(locale, "refunds")}>{m.refunds}</Link>
            </div>
            <div className="footer-group footer-support">
              <h2>{m.support}</h2>
              <Link href={publicPath(locale, "support")}>{m.contactSupport}</Link>
              <a href={`mailto:${businessInfo.supportEmail}`}>{businessInfo.supportEmail}</a>
            </div>
          </nav>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} EditEar</span>
          <nav className="footer-languages" aria-label={m.pageLanguages}>
            {publicLocales.map((value) => (
              <Link
                key={value}
                href={publicPath(value, page)}
                hrefLang={languageTag(value)}
                lang={languageTag(value)}
                aria-current={value === locale ? "page" : undefined}
              >
                {languages[value]}
              </Link>
            ))}
          </nav>
          <AnalyticsPreferencesLink m={m} />
        </div>
      </div>
    </footer>
  )
}

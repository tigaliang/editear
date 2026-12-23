"use client"

import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { SiteFooter, SiteHeader } from "./site-navigation"
import { useAuthSession } from "../lib/auth-session"
import { usePublicLocale } from "../lib/public-locale"
import { publicPath, type GuidePage } from "../lib/public-pages"
import { track } from "../lib/analytics"
import type { Locale } from "../lib/types"

export function GuideFrame({
  locale,
  page,
  children,
}: {
  locale: Locale
  page: GuidePage
  children: React.ReactNode
}) {
  const [m, setLocale] = usePublicLocale(locale, page)
  const { user, ready } = useAuthSession()
  return (
    <div className="marketing-page privacy-page guide-page">
      <div className="marketing">
        <SiteHeader locale={locale} onLocaleChange={setLocale} m={m} user={user} ready={ready} />
        <main>
          {children}
          <section>
            <h2>{m.guideRelated}</h2>
            <ul className="guide-links">
              <li>
                <Link href={`${publicPath(locale, "home")}#comparison-demo`}>{m.demo}</Link>
              </li>
              <li>
                <Link
                  href={publicPath(
                    locale,
                    page === "compare-audio-files"
                      ? "podcast-review-checklist"
                      : "compare-audio-files",
                  )}
                >
                  {page === "compare-audio-files" ? m.guidePodcast : m.guideAudio}
                </Link>
              </li>
              <li>
                <Link href={publicPath(locale, "privacy")}>{m.privacy}</Link>
              </li>
              <li>
                <Link href={`${publicPath(locale, "home")}#pricing`}>{m.pricing}</Link>
              </li>
            </ul>
            <Link
              href="/workspace"
              className="button primary guide-cta"
              onClick={() => track("start_review", { source: "guide" })}
            >
              {m.openWorkspace}
              <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
          </section>
        </main>
      </div>
      <SiteFooter locale={locale} m={m} page={page} />
    </div>
  )
}

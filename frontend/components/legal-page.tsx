"use client"
import { SiteFooter, SiteHeader } from "./site-navigation"
import { useAuthSession } from "../lib/auth-session"
import { usePublicLocale } from "../lib/public-locale"
import { languageTag, type LegalPage as LegalRoute } from "../lib/public-pages"
import { businessInfo, documents, privacyVersion, termsVersion } from "../lib/legal"
import type { Locale } from "../lib/types"

export function LegalPage({ locale, page }: { locale: Locale; page: LegalRoute }) {
  const [m, setLocale] = usePublicLocale(locale, page)
  const { user, ready } = useAuthSession()
  const content = documents[locale][page]
  const effectiveDate = page === "privacy" ? privacyVersion : termsVersion
  return (
    <div className="marketing-page privacy-page legal-page" lang={languageTag(locale)}>
      <div className="marketing">
        <SiteHeader locale={locale} onLocaleChange={setLocale} m={m} user={user} ready={ready} />
        <main>
          <h1>{content.title}</h1>
          {page !== "support" && (
            <p className="legal-effective">
              {m.effectiveDate} <time dateTime={effectiveDate}>{effectiveDate}</time>
            </p>
          )}
          <p className="privacy-lead">{content.intro}</p>
          {page === "support" && (
            <a className="button primary" href={`mailto:${businessInfo.supportEmail}`}>
              {businessInfo.supportEmail}
            </a>
          )}
          {content.sections.map((section) => (
            <section key={section.heading}>
              <h2>{section.heading}</h2>
              <p>{section.text}</p>
            </section>
          ))}
          {page === "privacy" && (
            <p>
              <a
                href="https://openrouter.ai/docs/guides/features/zdr"
                target="_blank"
                rel="noreferrer"
              >
                {m.privacyProviderLink}
              </a>
            </p>
          )}
        </main>
      </div>
      <SiteFooter locale={locale} m={m} page={page} />
    </div>
  )
}

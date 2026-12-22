"use client"
import Link from "next/link"
import { ArrowUpRight, Check } from "lucide-react"
import { LanguageFlag } from "./brand"
import { DemoCarousel } from "./demo-carousel"
import { languages } from "../lib/locale"
import { usePublicLocale } from "../lib/public-locale"
import { languageTag, publicPath } from "../lib/public-pages"
import { SiteFooter, SiteHeader } from "./site-navigation"
import { track } from "../lib/analytics"
import { useAuthSession } from "../lib/auth-session"
import { api } from "../lib/api"
import { useEffect, useState } from "react"
import type { BillingStatus, PaidPlan } from "../lib/types"
import type { Locale } from "../lib/types"

export function MarketingHome({ locale }: { locale: Locale }) {
  const [m, setLocale] = usePublicLocale(locale, "home")
  const { user, ready } = useAuthSession()
  const [billing, setBilling] = useState<BillingStatus | null>(null)
  useEffect(() => {
    if (!user) {
      setBilling(null)
      return
    }
    let active = true
    api<BillingStatus>("/billing")
      .then((value) => {
        if (active) setBilling(value)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [user])
  return (
    <div className="marketing-page" lang={languageTag(locale)}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            name: "EditEar",
            url: "https://editear.com" + publicPath(locale, "home"),
            applicationCategory: "MultimediaApplication",
            operatingSystem: "Web",
            offers: [
              { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
              { "@type": "Offer", name: "Creator", price: "19", priceCurrency: "USD" },
              { "@type": "Offer", name: "Studio", price: "49", priceCurrency: "USD" },
            ],
          }),
        }}
      />
      <div className="marketing">
        <SiteHeader locale={locale} onLocaleChange={setLocale} m={m} user={user} ready={ready} />
        <main>
          <section className="hero">
            <h1>{m.hero}</h1>
            <div className="hero-copy">
              <p>{m.heroSub}</p>
              <Link
                href="/workspace"
                className="button primary"
                onClick={() => track("start_review", { source: "hero" })}
              >
                {m.openWorkspace}
                <ArrowUpRight size={18} aria-hidden="true" />
              </Link>
            </div>
          </section>
          <DemoCarousel locale={locale} m={m} />
          <div className="supported-languages">
            <span>{m.fourLanguages}</span>
            <div className="language-list">
              {Object.entries(languages).map(([language, label]) => (
                <span key={language}>
                  <LanguageFlag language={language as Locale} />
                  {label}
                </span>
              ))}
            </div>
          </div>
          <section className="workflow" id="workflow">
            <h2>{m.workflow}</h2>
            <ol className="workflow-steps">
              {[
                [m.stepOne, m.stepOneBody],
                [m.stepTwo, m.stepTwoBody],
                [m.stepThree, m.stepThreeBody],
              ].map(([title, copy], i) => (
                <li key={title}>
                  <span className="workflow-number mono">0{i + 1}</span>
                  <div>
                    <h3>{title}</h3>
                    <p>{copy}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section id="pricing" className="pricing-section">
            <div className="pricing-heading">
              <h2>{m.pricingTitle}</h2>
              <p>{m.pricingCopy}</p>
            </div>
            <div className="plan-grid">
              <article className="plan-card">
                <h3>{m.freePlan}</h3>
                <div className="plan-price">$0</div>
                <p>{m.freePlanBody}</p>
                <ul className="plan-features">
                  <li>
                    <Check size={16} aria-hidden="true" />
                    {m.freeFeature}
                  </li>
                  <li>
                    <Check size={16} aria-hidden="true" />
                    {m.sharedReviewFeatures}
                  </li>
                </ul>
                <Link
                  className="button"
                  href="/workspace"
                  onClick={() => track("select_item", { plan: "free" })}
                >
                  {m.tryFree}
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              </article>
              {(
                [
                  {
                    id: "creator",
                    name: m.creatorPlan,
                    price: 19,
                    description: m.creatorPlanBody,
                    subscribe: m.subscribeCreator,
                    change: m.switchToCreator,
                  },
                  {
                    id: "studio",
                    name: m.studioPlan,
                    price: 49,
                    description: m.studioPlanBody,
                    subscribe: m.subscribeStudio,
                    change: m.switchToStudio,
                  },
                ] satisfies {
                  id: PaidPlan
                  name: string
                  price: number
                  description: string
                  subscribe: string
                  change: string
                }[]
              ).map((plan) => (
                <article
                  key={plan.id}
                  className={`plan-card ${plan.id === "creator" ? "plan-creator" : ""}`}
                >
                  <h3>{plan.name}</h3>
                  <div className="plan-price">
                    ${plan.price}
                    <small>{m.perMonth}</small>
                  </div>
                  <p>{plan.description}</p>
                  <ul className="plan-features">
                    <li>
                      <Check size={16} aria-hidden="true" />
                      {m.creatorFeature}
                    </li>
                    <li>
                      <Check size={16} aria-hidden="true" />
                      {m.sharedReviewFeatures}
                    </li>
                  </ul>
                  <Link
                    className={`button ${plan.id === "creator" ? "primary" : ""}`}
                    href={`/workspace?billing=${plan.id}`}
                    onClick={() => track("select_item", { plan: plan.id })}
                  >
                    {billing?.enabled && billing.plan !== "free"
                      ? billing.plan === plan.id
                        ? m.manageSubscription
                        : plan.change
                      : plan.subscribe}
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                </article>
              ))}
            </div>
            <div className="plan-footnote">
              <p>{m.cachedAudioFree}</p>
              <p>{m.noOverage}</p>
            </div>
          </section>
        </main>
      </div>
      <SiteFooter locale={locale} m={m} />
    </div>
  )
}

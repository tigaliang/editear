"use client"
import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { Brand, LanguageFlag, LocaleSelect } from "../components/brand"
import { Waveform } from "../components/waveform"
import { languages, timecode, useLocale } from "../lib/locale"
import demoAudio from "../lib/demo-audio.json"
import { WorkspaceLink } from "../components/account"
import { useAuthSession } from "../lib/auth-session"
import { authRequired } from "../lib/api"
import type { Locale, Side } from "../lib/types"

export default function Home() {
  const [locale, setLocale, m] = useLocale()
  const { user, ready } = useAuthSession()
  const workspaceLabel = user ? m.workspace : !authRequired || !ready ? m.openWorkspace : m.signIn
  return (
    <div className="marketing-page">
      <div className="marketing">
        <header className="marketing-nav">
          <Brand />
          <nav aria-label={m.workspace}>
            <a href="#workflow">{m.seeWorkflow}</a>
            <a href="#pricing">{m.pricing}</a>
            <Link href="/privacy">{m.privacy}</Link>
          </nav>
          <div className="nav-actions">
            <LocaleSelect locale={locale} onChange={setLocale} label={m.interfaceLanguage} />
            <WorkspaceLink user={user} ready={ready} m={m} />
          </div>
        </header>
        <main>
          <section className="hero">
            <h1>{m.hero}</h1>
            <div className="hero-copy">
              <p>{m.heroSub}</p>
              <Link href="/workspace" className="button primary">
                {m.openWorkspace}
                <ArrowUpRight size={18} aria-hidden="true" />
              </Link>
            </div>
          </section>
          <figure className="demo-window">
            <figcaption className="demo-top">
              <h2>{m.demo}</h2>
              <span className="mono">
                V2 <span className="subtle">→</span> V3
              </span>
            </figcaption>
            <div className="demo-body">
              <div className="demo-tracks">
                {(["old", "new"] as Side[]).map((side) => {
                  const track = demoAudio[side]
                  return (
                    <div className="demo-track" key={side}>
                      <div className="demo-track-heading">
                        <div className="demo-track-title">
                          <span className="track-letter">{side === "old" ? "A" : "B"}</span>
                          <strong>{side === "old" ? m.original : m.revised}</strong>
                          <span className="mono subtle">{side === "old" ? "V2" : "V3"}</span>
                        </div>
                        <span className="mono subtle">{timecode(track.duration)}</span>
                      </div>
                      <Waveform
                        peaks={track.peaks}
                        duration={track.duration}
                        span={track.span}
                        cursor={track.span.startMs}
                        label={side === "old" ? m.original : m.revised}
                        range={[track.range[0], track.range[1]]}
                      />
                    </div>
                  )
                })}
              </div>
              <div className="demo-evidence">
                <div className="demo-evidence-heading">
                  <h3>{m.replaced}</h3>
                  <span className="warning small">{m.highRisk}</span>
                </div>
                <div className="demo-excerpt">
                  <div className="demo-excerpt-heading">
                    <span>{m.original}</span>
                    <span className="mono">{timecode(demoAudio.old.span.startMs, true)}</span>
                  </div>
                  <p>
                    <del lang="en">{demoAudio.old.span.text}</del>
                  </p>
                </div>
                <div className="demo-excerpt">
                  <div className="demo-excerpt-heading">
                    <span>{m.revised}</span>
                    <span className="mono">{timecode(demoAudio.new.span.startMs, true)}</span>
                  </div>
                  <p>
                    <mark lang="en">{demoAudio.new.span.text}</mark>
                  </p>
                </div>
                <div className="demo-note">{m.demoNote}</div>
              </div>
            </div>
          </figure>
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
              <h2>{m.pilotPricing}</h2>
              <p>{m.pilotCopy}</p>
            </div>
            <ul className="price-list">
              {[
                [m.freePlan, "$0", "", m.freePlanBody],
                [m.payPlan, "$3+", m.perComparison, m.payPlanBody],
                [m.creatorPlan, "$19", m.perMonth, m.creatorPlanBody],
                [m.studioPlan, "$49+", m.perMonth, m.studioPlanBody],
              ].map(([name, price, unit, description]) => (
                <li key={name}>
                  <h3>{name}</h3>
                  <p>{description}</p>
                  <div className="price">
                    {price}
                    {unit && <small>{unit}</small>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </main>
      </div>
      <footer className="site-footer">
        <div className="marketing marketing-footer">
          <div className="footer-brand">
            <Brand showEnvironment={false} />
            <span className="small subtle">© {new Date().getFullYear()} EditEar</span>
          </div>
          <nav aria-label={m.footerNavigation} className="footer-links">
            <a href="#workflow">{m.seeWorkflow}</a>
            <a href="#pricing">{m.pricing}</a>
            <Link href="/privacy">{m.privacy}</Link>
          </nav>
          <Link href="/workspace" className="button footer-action">
            {workspaceLabel}
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </footer>
    </div>
  )
}

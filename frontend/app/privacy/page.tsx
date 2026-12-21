"use client"
import Link from "next/link"
import { Brand, LocaleSelect } from "../../components/brand"
import { WorkspaceLink } from "../../components/account"
import { useAuthSession } from "../../lib/auth-session"
import { useLocale } from "../../lib/locale"
export default function PrivacyPage() {
  const [locale, setLocale, m] = useLocale()
  const { user, ready } = useAuthSession()
  return (
    <div className="marketing privacy-page">
      <header className="marketing-nav">
        <Brand />
        <div className="nav-actions">
          <LocaleSelect locale={locale} onChange={setLocale} label={m.interfaceLanguage} />
          <WorkspaceLink user={user} ready={ready} m={m} />
        </div>
      </header>
      <main>
        <h1>{m.privacy}</h1>
        <p className="privacy-lead">{m.privacyText}</p>
        <section>
          <h2>{m.privacyProcessing}</h2>
          <p>{m.privacyProcessingBody}</p>
        </section>
        <section>
          <h2>{m.privacyAccess}</h2>
          <p>{m.privacyAccessBody}</p>
        </section>
        <section>
          <h2>{m.privacyRetention}</h2>
          <p>{m.privacyRetentionBody}</p>
        </section>
        <section>
          <h2>{m.privacyProvider}</h2>
          <p>{m.privacyProviderBody}</p>
          <p>
            <a
              href="https://openrouter.ai/docs/guides/features/zdr"
              target="_blank"
              rel="noreferrer"
            >
              {m.privacyProviderLink}
            </a>
          </p>
        </section>
      </main>
      <footer className="marketing-footer">
        <Brand showEnvironment={false} />
        <Link href="/workspace">{m.openWorkspace}</Link>
      </footer>
    </div>
  )
}

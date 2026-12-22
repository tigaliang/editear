"use client"
import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { FileText, ArrowUpRight } from "lucide-react"
import { signOut, type User } from "firebase/auth"
import { api, auth } from "../lib/api"
import { publicPath } from "../lib/public-pages"
import { openAnalyticsPreferences, analyticsAvailable } from "../lib/analytics"
import type { Messages } from "../lib/locale"
import type { Locale } from "../lib/types"
import { ErrorMessage } from "./brand"
import { AccessFrame } from "./access-frame"
import { ActionButton, LoadingStatus } from "./ui"

type AccountStatus = {
  canManage: boolean
  termsVersion: string
  termsAccepted: boolean
  deleting: boolean
}

export function AccountSettings({
  m,
  locale,
  deleting = false,
}: {
  m: Messages
  locale: Locale
  deleting?: boolean
}) {
  const [checked, setChecked] = useState(false)
  const [pending, setPending] = useState<"export" | "delete" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deletionPending, setDeletionPending] = useState(deleting)
  async function exportData() {
    if (pending) return
    setPending("export")
    setError(null)
    try {
      const data = await api<unknown>("/account/export")
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      )
      const a = document.createElement("a")
      a.href = url
      a.download = "editear-account.json"
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPending(null)
    }
  }
  async function removeAccount() {
    if (pending || (!checked && !deletionPending)) return
    setPending("delete")
    setError(null)
    try {
      await api("/account", "DELETE", { confirmed: true })
      await signOut(auth()).catch(() => {})
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith("editear-")) sessionStorage.removeItem(key)
      location.replace(publicPath(locale, "home"))
    } catch (e) {
      const message = (e as Error).message
      if (message === "delete_account_pending") setDeletionPending(true)
      setError(message)
    } finally {
      setPending(null)
    }
  }
  return (
    <div className="account-panel">
      <ErrorMessage error={error} m={m} />
      {!deletionPending && (
        <section>
          <h3>{m.yourData}</h3>
          <p>{m.exportDataCopy}</p>
          <ActionButton
            loading={pending === "export"}
            disabled={pending !== null}
            onClick={() => void exportData()}
          >
            {m.exportData}
          </ActionButton>
        </section>
      )}
      {!deletionPending && analyticsAvailable && (
        <section>
          <button
            disabled={pending !== null}
            onClick={(e) => {
              e.currentTarget.closest("dialog")?.close()
              openAnalyticsPreferences()
            }}
          >
            {m.analyticsPreferences}
          </button>
        </section>
      )}
      <section>
        <h3>{m.deleteAccount}</h3>
        <p>{deletionPending ? m.deleteAccountPending : m.deleteAccountCopy}</p>
        <Link href={publicPath(locale, "refunds")}>{m.refunds}</Link>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void removeAccount()
          }}
        >
          {!deletionPending && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                disabled={pending !== null}
              />
              {m.deleteAccountConfirm}
            </label>
          )}
          <ActionButton
            type="submit"
            className="danger"
            loading={pending === "delete"}
            disabled={pending !== null || (!checked && !deletionPending)}
          >
            {deletionPending ? m.retry : m.confirmDeletion}
          </ActionButton>
        </form>
        {error === "recent_login_required" && (
          <button onClick={() => void signOut(auth())}>{m.signOut}</button>
        )}
      </section>
    </div>
  )
}

export function AccountGate({
  user,
  m,
  locale,
  onLocale,
  children,
}: {
  user: User
  m: Messages
  locale: Locale
  onLocale: (locale: Locale) => void
  children: ReactNode
}) {
  const [status, setStatus] = useState<AccountStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [agreed, setAgreed] = useState(false)
  async function refresh() {
    setError(null)
    try {
      setStatus(await api<AccountStatus>("/account"))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  useEffect(() => {
    void refresh()
  }, [user.uid])
  if (status && (!status.canManage || (status.termsAccepted && !status.deleting))) return children
  return (
    <AccessFrame
      locale={locale}
      onLocale={onLocale}
      m={m}
      wide
      showPolicyLinks={!status || status.deleting}
    >
      <div className="access-heading">
        <FileText className="access-icon" size={20} aria-hidden="true" />
        <h1>{status?.deleting ? m.deleteAccount : status ? m.termsAcceptance : m.account}</h1>
        {status && !status.deleting && <p>{m.termsAcceptanceCopy}</p>}
      </div>
      <ErrorMessage error={error} m={m} />
      {!status ? (
        error ? (
          <button onClick={() => void refresh()}>{m.retry}</button>
        ) : (
          <LoadingStatus>{m.loading}</LoadingStatus>
        )
      ) : status.deleting ? (
        <AccountSettings m={m} locale={locale} deleting />
      ) : (
        <>
          <div className="policy-actions">
            {(
              [
                ["terms", m.terms],
                ["privacy", m.privacy],
                ["refunds", m.refunds],
              ] as const
            ).map(([page, label]) => (
              <Link key={page} href={publicPath(locale, page)} target="_blank" rel="noreferrer">
                {label}
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            ))}
          </div>
          <label className="checkbox-label terms-checkbox">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              disabled={busy}
            />
            {m.termsAgreement}
          </label>
          <ActionButton
            className="primary"
            disabled={!agreed || busy}
            loading={busy}
            onClick={async () => {
              setBusy(true)
              setError(null)
              try {
                setStatus(
                  await api<AccountStatus>("/account/terms", "POST", {
                    version: status.termsVersion,
                  }),
                )
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            {m.termsAccept}
          </ActionButton>
        </>
      )}
      <button
        className="text-link access-back"
        disabled={busy}
        onClick={() => void signOut(auth())}
      >
        {m.signOut}
      </button>
    </AccessFrame>
  )
}

"use client"
import { useRef, useState } from "react"
import Link from "next/link"
import { ArrowUpRight, LogOut, UserRound, Settings, X } from "lucide-react"
import { signOut, type User } from "firebase/auth"
import { auth, authRequired } from "../lib/api"
import type { Locale } from "../lib/types"
import { AccountSettings } from "./account-settings"
import type { Messages } from "../lib/locale"
import { ActionButton, Spinner } from "./ui"
import { ErrorMessage } from "./brand"

function AccountAvatar({ user }: { user: User }) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null)
  const name = user.displayName?.trim() || user.email || ""
  return (
    <span className="account-avatar" aria-hidden="true">
      {user.photoURL && user.photoURL !== failedPhoto ? (
        <img
          src={user.photoURL}
          alt=""
          width={32}
          height={32}
          referrerPolicy="no-referrer"
          onError={() => setFailedPhoto(user.photoURL)}
        />
      ) : name ? (
        Array.from(name)[0]?.toLocaleUpperCase()
      ) : (
        <UserRound size={17} />
      )}
    </span>
  )
}

export function WorkspaceLink({
  user,
  ready,
  m,
}: {
  user: User | null
  ready: boolean
  m: Messages
}) {
  if (!ready)
    return (
      <button className="nav-signin" disabled aria-busy="true">
        <Spinner />
        {m.loading}
      </button>
    )
  if (user)
    return (
      <Link
        href="/workspace"
        className="button nav-account"
        title={user.email ?? user.displayName ?? m.workspace}
      >
        <AccountAvatar user={user} />
        <span className="nav-account-copy">
          <strong>{m.workspace}</strong>
          <small>{user.displayName?.trim() || user.email || m.account}</small>
        </span>
        <ArrowUpRight size={15} aria-hidden="true" />
      </Link>
    )
  return (
    <Link href="/workspace" className="button nav-signin">
      {authRequired ? m.signIn : m.workspace}
      <ArrowUpRight size={15} aria-hidden="true" />
    </Link>
  )
}

export function AccountProfile({ user, m, locale }: { user: User; m: Messages; locale: Locale }) {
  const settings = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function logout() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await signOut(auth())
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith("editear-upload:")) sessionStorage.removeItem(key)
      }
      history.replaceState(null, "", "/workspace")
    } catch {
      setError("request_failed")
    } finally {
      setBusy(false)
    }
  }
  const name = user.displayName?.trim() || user.email || m.account
  return (
    <div className="account-profile">
      <div className="account-identity" title={user.email ?? name}>
        <AccountAvatar user={user} />
        <div className="account-details">
          <strong>{name}</strong>
          {user.email && user.email !== name && <span>{user.email}</span>}
        </div>
      </div>
      <button
        className="quiet account-signout"
        aria-label={m.accountSettings}
        title={m.accountSettings}
        onClick={() => settings.current?.showModal()}
      >
        <Settings size={16} />
      </button>
      <ActionButton
        className="quiet account-signout"
        icon={<LogOut size={16} aria-hidden="true" />}
        loading={busy}
        onClick={() => void logout()}
        aria-label={m.signOut}
        title={m.signOut}
      />
      <ErrorMessage error={error} m={m} />
      <dialog ref={settings} aria-label={m.accountSettings}>
        <div className="dialog-heading">
          <h2>{m.accountSettings}</h2>
          <button
            className="icon-button quiet"
            aria-label={m.close}
            onClick={() => settings.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <AccountSettings m={m} locale={locale} />
      </dialog>
    </div>
  )
}

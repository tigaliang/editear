"use client"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, Mail, MailCheck } from "lucide-react"
import {
  GoogleAuthProvider,
  getAdditionalUserInfo,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
} from "firebase/auth"
import { track } from "../lib/analytics"
import { auth, authEmulator, configured } from "../lib/api"
import type { Messages } from "../lib/locale"
import type { Locale } from "../lib/types"
import { ErrorMessage } from "./brand"
import { AccessFrame } from "./access-frame"
import { ActionButton } from "./ui"

const emailKey = "editear-signin-email"
function authError(error: unknown) {
  const code = (error as { code?: string })?.code
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return null
  if (code === "auth/popup-blocked") return "signInPopupBlocked"
  if (code === "auth/too-many-requests") return "signInRateLimit"
  if (code === "auth/invalid-action-code" || code === "auth/expired-action-code")
    return "emailLinkInvalid"
  if (
    code === "auth/invalid-email" ||
    code === "auth/invalid-credential" ||
    code === "auth/user-mismatch"
  )
    return "emailLinkMismatch"
  return "request_failed"
}
function workspaceUrl() {
  const url = new URL("/workspace", location.origin)
  const current = new URLSearchParams(location.search)
  for (const key of ["episode", "comparison", "billing"]) {
    const value = current.get(key)
    if (value) url.searchParams.set(key, value)
  }
  return url
}

export function Login({
  m,
  locale,
  onLocale,
  emailLink,
  onLinkComplete,
  authError: sessionError,
}: {
  m: Messages
  locale: Locale
  onLocale: (locale: Locale) => void
  emailLink: string | null
  onLinkComplete: () => void
  authError: string | null
}) {
  const [email, setEmail] = useState("")
  const [sentTo, setSentTo] = useState("")
  const [testLink, setTestLink] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<"google" | "email" | null>(null)
  const active = useRef(false)
  const autoAttempted = useRef(false)

  function cleanLink() {
    history.replaceState(null, "", workspaceUrl())
    onLinkComplete()
  }
  async function submit(method: "google" | "email", address = email) {
    if (active.current || !configured) return
    const recipient = address.trim()
    active.current = true
    setPending(method)
    setError(null)
    setTestLink(null)
    try {
      const instance = auth()
      instance.languageCode = locale === "zh" ? "zh-CN" : locale
      if (method === "google") {
        const credential = await signInWithPopup(instance, new GoogleAuthProvider())
        track(getAdditionalUserInfo(credential)?.isNewUser ? "sign_up" : "login", {
          method: "google",
        })
        localStorage.removeItem(emailKey)
      } else if (emailLink) {
        const credential = await signInWithEmailLink(instance, recipient, emailLink)
        track(getAdditionalUserInfo(credential)?.isNewUser ? "sign_up" : "login", {
          method: "email",
        })
        localStorage.removeItem(emailKey)
        cleanLink()
      } else {
        await sendSignInLinkToEmail(instance, recipient, {
          url: workspaceUrl().href,
          handleCodeInApp: true,
        })
        localStorage.setItem(emailKey, recipient)
        setSentTo(recipient)
        if (authEmulator) {
          const response = await fetch(`${authEmulator}/emulator/v1/projects/demo-editear/oobCodes`)
          if (response.ok) {
            const { oobCodes } = (await response.json()) as {
              oobCodes: { email: string; oobLink: string; requestType: string }[]
            }
            const code = oobCodes.findLast(
              (item) =>
                item.email.toLowerCase() === recipient.toLowerCase() &&
                item.requestType === "EMAIL_SIGNIN",
            )
            if (code) setTestLink(code.oobLink)
          }
        }
      }
    } catch (e) {
      const message = authError(e)
      setError(message)
      if (emailLink) localStorage.removeItem(emailKey)
    } finally {
      active.current = false
      setPending(null)
    }
  }
  useEffect(() => {
    if (!emailLink || autoAttempted.current) return
    autoAttempted.current = true
    const saved = localStorage.getItem(emailKey)
    if (saved) {
      setEmail(saved)
      void submit("email", saved)
    }
  }, [emailLink])

  if (sentTo && !emailLink) {
    return (
      <AccessFrame m={m} locale={locale} onLocale={onLocale}>
        <div className="access-heading">
          <MailCheck className="access-icon" size={20} aria-hidden="true" />
          <h1>{m.checkInbox}</h1>
          <p role="status">
            {m.emailLinkSentCopy} <strong className="sent-address">{sentTo}</strong>
          </p>
        </div>
        <ErrorMessage error={error} m={m} />
        {testLink && (
          <a className="button primary" href={testLink}>
            {m.openTestLink}
          </a>
        )}
        <ActionButton
          loading={pending === "email"}
          disabled={pending !== null}
          onClick={() => void submit("email", sentTo)}
        >
          {m.resendSignInLink}
        </ActionButton>
        <button
          className="text-link access-back"
          disabled={pending !== null}
          onClick={() => {
            setSentTo("")
            setTestLink(null)
            setError(null)
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {m.useDifferentEmail}
        </button>
      </AccessFrame>
    )
  }

  return (
    <AccessFrame m={m} locale={locale} onLocale={onLocale}>
      <div className="access-heading">
        {emailLink && <Mail className="access-icon" size={20} aria-hidden="true" />}
        <h1>{emailLink ? m.confirmEmail : m.privateWorkspace}</h1>
        {emailLink && <p>{m.emailConfirmationCopy}</p>}
      </div>
      <ErrorMessage
        error={error || sessionError || (!configured ? "auth_unconfigured" : null)}
        m={m}
      />
      {!emailLink && (
        <>
          <ActionButton
            loading={pending === "google"}
            disabled={pending !== null || !configured}
            className="google-button"
            icon={<img className="google-icon" src="/google-g.png" width={18} height={18} alt="" />}
            onClick={() => void submit("google")}
          >
            {m.googleSignIn}
          </ActionButton>
          <div className="login-divider">
            <span>{m.or}</span>
          </div>
        </>
      )}
      <form
        className="access-form"
        onSubmit={(event) => {
          event.preventDefault()
          void submit("email")
        }}
      >
        <label className="field">
          {m.email}
          <input
            type="email"
            name="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            disabled={pending !== null}
            onChange={(event) => {
              setEmail(event.target.value)
              setSentTo("")
              setTestLink(null)
              setError(null)
            }}
          />
        </label>
        <ActionButton
          type="submit"
          loading={pending === "email"}
          disabled={pending !== null || !configured || !email.trim()}
          icon={emailLink ? undefined : <Mail size={17} aria-hidden="true" />}
          className={emailLink ? "primary" : ""}
        >
          {emailLink ? m.completeSignIn : m.sendLink}
        </ActionButton>
      </form>
      {emailLink && (
        <button
          className="text-link access-back"
          disabled={pending !== null}
          onClick={() => {
            localStorage.removeItem(emailKey)
            setError(null)
            cleanLink()
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {m.newSignInLink}
        </button>
      )}
    </AccessFrame>
  )
}

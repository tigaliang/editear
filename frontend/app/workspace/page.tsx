"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  ArrowLeftRight,
  FileAudio,
  CreditCard,
  ChevronRight,
  Plus,
  Upload,
  Trash2,
  Shield,
  X,
  Download,
} from "lucide-react"
import { isSignInWithEmailLink } from "firebase/auth"
import type { User } from "firebase/auth"
import {
  ApiError,
  api,
  auth,
  authRequired,
  configured,
  isLocal,
  subscribeComparison,
  uploadVersion,
} from "../../lib/api"
import { Brand, ErrorMessage, LanguageSelect, LocaleSelect } from "../../components/brand"
import { AccountGate } from "../../components/account-settings"
import { LegalLinks } from "../../components/legal-links"
import { AccountProfile } from "../../components/account"
import { BillingPanel } from "../../components/billing"
import { Login } from "../../components/login"
import { ActionButton, LoadingStatus, Spinner } from "../../components/ui"
import { useAuthSession } from "../../lib/auth-session"
import { Review } from "../../components/review"
import { timecode, useLocale, type Messages } from "../../lib/locale"
import type { Comparison, Episode, EpisodeDetail, Language, Locale, Version } from "../../lib/types"

function VersionList({
  episode,
  m,
  locale,
  onRefresh,
  onDelete,
}: {
  episode: EpisodeDetail
  m: Messages
  locale: Locale
  onRefresh: () => Promise<void>
  onDelete: (v: Version) => void
}) {
  const [progress, setProgress] = useState<number | null>(null),
    [error, setError] = useState<string | null>(null),
    [name, setName] = useState(""),
    [canceling, setCanceling] = useState(false),
    [downloading, setDownloading] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  async function download(version: Version) {
    setDownloading(version.id)
    setError(null)
    try {
      const { url } = await api<{ url: string }>(
        `/episodes/${episode.id}/versions/${version.id}/download`,
      )
      const link = document.createElement("a")
      link.href = url
      link.download = version.fileName
      link.rel = "noreferrer"
      link.click()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setDownloading(null)
    }
  }
  async function upload(file: File) {
    if (abort.current) return
    setError(null)
    setName(file.name)
    setProgress(0)
    abort.current = new AbortController()
    try {
      await uploadVersion(episode.id, file, setProgress, abort.current.signal)
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "upload_failed")
    } finally {
      try {
        await onRefresh()
      } catch (e) {
        setError((e as Error).message)
      }
      if (input.current) input.current.value = ""
      abort.current = null
      setProgress(null)
      setCanceling(false)
    }
  }
  return (
    <section className="panel version-panel">
      <div className="panel-heading">
        <h2>{m.versions}</h2>
        <ActionButton
          loading={progress !== null}
          icon={<Plus size={16} />}
          onClick={() => input.current?.click()}
        >
          {m.upload}
        </ActionButton>
        <input
          hidden
          ref={input}
          type="file"
          disabled={progress !== null}
          accept=".mp3,.wav,.m4a,.flac"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void upload(file)
          }}
        />
      </div>
      <div
        className="upload-area"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          if (progress === null && e.dataTransfer.files[0]) void upload(e.dataTransfer.files[0])
        }}
      >
        {progress === null ? (
          <>
            <button className="upload-target" onClick={() => input.current?.click()}>
              <Upload size={20} />
              {m.upload}
            </button>
            <span className="small subtle">{m.uploadHint}</span>
            <span className="small subtle">{m.uploadPrivacy}</span>
          </>
        ) : (
          <div className="upload-progress">
            <div className="row-between">
              <span>
                <LoadingStatus>{name}</LoadingStatus>
              </span>
              <span>{progress}%</span>
            </div>
            <progress max={100} value={progress} aria-label={m.uploading} />
            <ActionButton
              className="small"
              loading={canceling}
              onClick={() => {
                setCanceling(true)
                abort.current?.abort()
              }}
            >
              {m.cancel}
            </ActionButton>
          </div>
        )}
      </div>
      <ErrorMessage error={error} m={m} />
      <ul className="version-list">
        {episode.versions.map((version) => (
          <li key={version.id}>
            <span className="version-chip">V{version.versionNo}</span>
            <div className="version-name">
              <strong>{version.fileName || m.deleted}</strong>
              <span className="small subtle">
                {new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
                  new Date(version.createdAt),
                )}{" "}
                · {timecode(version.durationMs)}
                {version.error && (
                  <>
                    <br />
                    <span className="danger">
                      {m[version.error as keyof Messages] ?? m.request_failed}
                    </span>
                  </>
                )}
                {version.mediaStatus === "available" && (
                  <>
                    <br />
                    {m.retainedUntil}{" "}
                    {new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
                      new Date(version.expiresAt),
                    )}
                  </>
                )}
              </span>
            </div>
            <span
              className={`badge ${version.uploadStatus === "ready" && version.mediaStatus === "available" ? "success" : ""}`}
            >
              {m[version.mediaStatus === "available" ? version.uploadStatus : version.mediaStatus]}
            </span>
            {version.mediaStatus === "available" && version.uploadStatus === "ready" && (
              <ActionButton
                className="icon-button quiet"
                loading={downloading === version.id}
                disabled={downloading !== null || progress !== null}
                icon={<Download size={16} />}
                onClick={() => void download(version)}
                aria-label={`${m.downloadAudio} V${version.versionNo}`}
                title={m.downloadAudio}
              />
            )}
            <button
              className="icon-button quiet"
              disabled={progress !== null}
              onClick={() => onDelete(version)}
              aria-label={`${m.delete} V${version.versionNo}`}
            >
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
function ComparisonForm({
  episode,
  m,
  onStart,
  onBilling,
}: {
  episode: EpisodeDetail
  m: Messages
  onBilling: () => void
  onStart: (
    old: string,
    newer: string,
    lang: Language,
    requests: string[],
    ids?: string[],
  ) => Promise<void>
}) {
  const ready = episode.versions.filter(
    (v) =>
      v.uploadStatus === "ready" &&
      v.mediaStatus === "available" &&
      new Date(v.expiresAt) > new Date(),
  )
  const [old, setOld] = useState(ready[1]?.id ?? ""),
    [newer, setNewer] = useState(ready[0]?.id ?? ""),
    [language, setLanguage] = useState<Language>("auto"),
    [requests, setRequests] = useState(""),
    [pending, setPending] = useState<"start" | "carry" | null>(null)
  const busy = pending !== null
  const latestReady = useRef(ready[0]?.id)
  const [carried, setCarried] = useState<{ id: string; text: string }[]>([])
  const [quote, setQuote] = useState<{
    estimatedMinutes: number
    cachedVersionIds: string[]
    allowanceExceeded?: boolean
    key: string
  } | null>(null)
  const quoteKey = `${old}:${newer}:${language}`
  const quoteReady = quote?.key === quoteKey
  const [carryError, setCarryError] = useState<string | null>(null)
  const [quoteError, setQuoteError] = useState<string | null>(null)
  const [quoteRetry, setQuoteRetry] = useState(0)
  useEffect(() => {
    const latest = ready[0]?.id
    if (
      latest !== latestReady.current ||
      !ready.some((v) => v.id === old) ||
      !ready.some((v) => v.id === newer) ||
      old === newer
    ) {
      setOld(ready[1]?.id ?? "")
      setNewer(ready[0]?.id ?? "")
    }
    latestReady.current = latest
  }, [episode.versions])
  useEffect(() => {
    setQuote(null)
    setQuoteError(null)
    if (!old || !newer || old === newer) return
    let live = true
    api<{ estimatedMinutes: number; cachedVersionIds: string[]; allowanceExceeded?: boolean }>(
      "/comparisons/quote",
      "POST",
      {
        episodeId: episode.id,
        oldVersionId: old,
        newVersionId: newer,
        language,
      },
    )
      .then((value) => {
        if (live) setQuote({ ...value, key: quoteKey })
      })
      .catch((e) => {
        if (live) setQuoteError(e.message)
      })
    return () => {
      live = false
    }
  }, [episode.id, old, newer, language, quoteRetry])
  async function submit() {
    if (busy || !quoteReady || quote?.allowanceExceeded || !old || !newer || old === newer) return
    setPending("start")
    try {
      const lines = requests
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
      const ids = carried.filter((r) => lines.includes(r.text)).map((r) => r.id)
      const fresh = lines.filter((text) => !carried.some((r) => r.text === text))
      await onStart(old, newer, language, fresh, ids)
    } finally {
      setPending(null)
    }
  }
  async function carry() {
    const previous = episode.comparisons.find((c) => c.processingStatus === "done")
    if (!previous || busy) return
    setPending("carry")
    setCarryError(null)
    try {
      const data = await api<Comparison>(`/comparisons/${previous.id}`)
      const definitions = await api<{ id: string; text: string }[]>(
        `/episodes/${episode.id}/revision-requests`,
      )
      const outstanding = (data.requests ?? []).filter((r) => r.reviewStatus !== "completed")
      setCarried(
        definitions.filter((r) => outstanding.some((o) => o.id === r.id && o.text === r.text)),
      )
      setRequests((current) =>
        Array.from(
          new Set([...current.split("\n"), ...outstanding.map((r) => r.text)].filter(Boolean)),
        ).join("\n"),
      )
    } catch (e) {
      setCarryError((e as Error).message)
    } finally {
      setPending(null)
    }
  }
  return (
    <section className="panel comparison-form">
      <div className="panel-heading">
        <h2>{m.newComparison}</h2>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="version-selects">
          <label className="field">
            {m.original} (A)
            <select required disabled={busy} value={old} onChange={(e) => setOld(e.target.value)}>
              <option value="">—</option>
              {ready.map((v) => (
                <option key={v.id} value={v.id}>
                  V{v.versionNo} · {v.fileName}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="icon-button swap"
            disabled={busy}
            onClick={() => {
              setOld(newer)
              setNewer(old)
            }}
            aria-label={m.swap}
          >
            <ArrowLeftRight size={18} />
          </button>
          <label className="field">
            {m.revised} (B)
            <select
              required
              disabled={busy}
              value={newer}
              onChange={(e) => setNewer(e.target.value)}
            >
              <option value="">—</option>
              {ready.map((v) => (
                <option key={v.id} value={v.id}>
                  V{v.versionNo} · {v.fileName}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          {m.contentLanguage}
          <LanguageSelect
            value={language}
            onChange={setLanguage}
            label={m.contentLanguage}
            autoLabel={m.auto}
            disabled={busy}
          />
        </label>
        <label className="field">
          {m.revisionRequests}
          <textarea
            value={requests}
            disabled={busy}
            onChange={(e) => setRequests(e.target.value)}
            rows={4}
            placeholder={m.requestHint}
          />
        </label>
        {episode.comparisons.some((c) => c.processingStatus === "done") && (
          <ActionButton
            className="quiet small"
            loading={pending === "carry"}
            disabled={busy}
            onClick={() => void carry()}
          >
            {m.revisionRequests} · {m.pending} +
          </ActionButton>
        )}
        <ErrorMessage error={quoteError || carryError} m={m} />
        {quoteError && (
          <button type="button" disabled={busy} onClick={() => setQuoteRetry((n) => n + 1)}>
            {m.retry}
          </button>
        )}
        {old && newer && old !== newer && !quoteReady && !quoteError && (
          <LoadingStatus className="small">{m.loading}</LoadingStatus>
        )}
        {quoteReady && quote && (
          <p className="small subtle">
            {m.estimatedMinutes} {quote.estimatedMinutes} · {m.cachedVersions}{" "}
            {quote.cachedVersionIds.length}
          </p>
        )}
        {quoteReady && quote?.allowanceExceeded && (
          <div className="quota-warning">
            <ErrorMessage m={m} error="subscription_limit" />
            <button type="button" onClick={onBilling}>
              {m.planUsage}
            </button>
          </div>
        )}
        <ActionButton
          className="primary"
          type="submit"
          loading={pending === "start"}
          disabled={
            busy ||
            !quoteReady ||
            !!quote?.allowanceExceeded ||
            !old ||
            !newer ||
            old === newer ||
            !!quoteError
          }
          icon={<ChevronRight size={16} />}
        >
          {m.startComparison}
        </ActionButton>
      </form>
    </section>
  )
}
function AnalysisStatus({
  comparison: c,
  m,
  onRefresh,
  onReanalyze,
}: {
  comparison: Comparison
  m: Messages
  onRefresh: () => Promise<void>
  onReanalyze: (lang: Language) => Promise<void>
}) {
  const [language, setLanguage] = useState<Language>(c.requestedLanguage),
    [error, setError] = useState<string | null>(null),
    [pending, setPending] = useState<string | null>(null)
  const busy = pending !== null
  async function change(action: string) {
    if (busy) return
    setPending(action)
    setError(null)
    try {
      if (action === "reanalyze") await onReanalyze(language)
      else {
        await api(`/comparisons/${c.id}/${action}`, "POST")
        await onRefresh()
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPending(null)
    }
  }
  const active = c.processingStatus === "queued" || c.processingStatus === "running"
  return (
    <section className="panel analysis-status">
      <h1 className="analysis-heading">
        {active && <Spinner />}
        {m[c.processingStatus]}
      </h1>
      {active ? (
        <>
          <p>
            {m[c.stage as keyof Messages] ?? m.running} · {c.progress}%
          </p>
          <progress
            max={100}
            value={c.progress}
            aria-label={m[c.stage as keyof Messages] ?? m.running}
          />
          <ErrorMessage error={error} m={m} />
          <ActionButton
            loading={pending === "cancel"}
            disabled={busy}
            onClick={() => void change("cancel")}
          >
            {m.cancel}
          </ActionButton>
        </>
      ) : (
        <>
          <ErrorMessage error={error || c.error} m={m} />
          <ActionButton
            className="primary"
            loading={pending === "retry"}
            disabled={busy}
            onClick={() => void change("retry")}
          >
            {m.retry}
          </ActionButton>
          <div className="reanalyze">
            <label className="field">
              {m.contentLanguage}
              <LanguageSelect
                value={language}
                onChange={setLanguage}
                label={m.contentLanguage}
                autoLabel={m.auto}
                disabled={busy}
              />
            </label>
            <ActionButton
              loading={pending === "reanalyze"}
              disabled={busy}
              onClick={() => void change("reanalyze")}
            >
              {m.reanalyze}
            </ActionButton>
          </div>
        </>
      )}
    </section>
  )
}
export default function Workspace() {
  const [locale, setLocale, m] = useLocale()
  const { user, ready, error } = useAuthSession()
  const [emailLink, setEmailLink] = useState<string | null | undefined>(
    authRequired && configured ? undefined : null,
  )
  useEffect(() => {
    if (!authRequired || !configured) return
    const href = window.location.href
    try {
      setEmailLink(isSignInWithEmailLink(auth(), href) ? href : null)
    } catch {
      setEmailLink(null)
    }
  }, [])
  if (!ready || emailLink === undefined)
    return (
      <div className="page-loading">
        <LoadingStatus>{m.loading}</LoadingStatus>
      </div>
    )
  if (authRequired && (!user || emailLink))
    return (
      <Login
        m={m}
        locale={locale}
        onLocale={setLocale}
        emailLink={emailLink}
        onLinkComplete={() => setEmailLink(null)}
        authError={error}
      />
    )
  const content = (
    <WorkspaceContent
      key={user?.uid ?? "local"}
      user={user}
      m={m}
      locale={locale}
      setLocale={setLocale}
    />
  )
  return user ? (
    <AccountGate key={user.uid} user={user} m={m} locale={locale} onLocale={setLocale}>
      {content}
    </AccountGate>
  ) : (
    content
  )
}
function WorkspaceContent({
  user,
  m,
  locale,
  setLocale,
}: {
  user: User | null
  m: Messages
  locale: Locale
  setLocale: (l: Locale) => void
}) {
  const [episodes, setEpisodes] = useState<Episode[]>([]),
    [episodeId, setEpisodeId] = useState<string | null>(null),
    [detail, setDetail] = useState<EpisodeDetail | null>(null),
    [comparisonId, setComparisonId] = useState<string | null>(null),
    [comparison, setComparison] = useState<Comparison | null>(null)
  const [name, setName] = useState(""),
    [error, setError] = useState<string | null>(null),
    [listLoading, setListLoading] = useState(true),
    [detailLoading, setDetailLoading] = useState(false),
    [comparisonLoading, setComparisonLoading] = useState(false),
    [pending, setPending] = useState<"create" | "delete" | "start" | null>(null),
    [live, setLive] = useState(false)
  const operation = useRef(false)
  const selectedEpisode = useRef(episodeId)
  const selectedComparison = useRef(comparisonId)
  selectedEpisode.current = episodeId
  selectedComparison.current = comparisonId
  const episodeRequest = useRef(0)
  const comparisonRequest = useRef(0)
  const [confirm, setConfirm] = useState<{ message: string; action: () => Promise<void> } | null>(
      null,
    ),
    [language, setLanguage] = useState<Language>("auto")
  const [billingOpen, setBillingOpen] = useState(false)
  const [billingReturn, setBillingReturn] = useState<string | null>(null)
  const billingDialog = useRef<HTMLDialogElement>(null)
  const createDialog = useRef<HTMLDialogElement>(null),
    privacyDialog = useRef<HTMLDialogElement>(null),
    confirmDialog = useRef<HTMLDialogElement>(null)
  const idempotency = useRef<{ signature: string; id: string } | null>(null)
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    setEpisodeId(params.get("episode"))
    setComparisonId(params.get("comparison"))
    if (params.has("billing")) {
      setBillingReturn(params.get("billing"))
      setBillingOpen(true)
    }
  }, [])
  useEffect(() => {
    if (billingOpen && !billingDialog.current?.open) billingDialog.current?.showModal()
  }, [billingOpen])
  function openBilling() {
    setBillingReturn(null)
    setBillingOpen(true)
  }
  function closeBilling() {
    billingDialog.current?.close()
  }
  function billingClosed() {
    setBillingOpen(false)
    setBillingReturn(null)
    const url = new URL(location.href)
    if (url.searchParams.has("billing")) {
      url.searchParams.delete("billing")
      history.replaceState(null, "", url)
    }
  }
  const list = useCallback(async () => {
    const rows = await api<Episode[]>("/episodes")
    setEpisodes(rows)
  }, [])
  const refresh = useCallback(async () => {
    if (!episodeId) return
    const request = ++episodeRequest.current
    const value = await api<EpisodeDetail>(`/episodes/${episodeId}`)
    if (selectedEpisode.current === episodeId && request === episodeRequest.current)
      setDetail(value)
  }, [episodeId])
  const refreshComparison = useCallback(async () => {
    if (!comparisonId) return
    const request = ++comparisonRequest.current
    const value = await api<Comparison>(`/comparisons/${comparisonId}`)
    if (selectedComparison.current === comparisonId && request === comparisonRequest.current)
      setComparison(value)
  }, [comparisonId])
  useEffect(() => {
    list()
      .catch((e) => setError(e.message))
      .finally(() => setListLoading(false))
  }, [list])
  useEffect(() => {
    let active = true
    setDetail(null)
    setDetailLoading(Boolean(episodeId))
    if (episodeId)
      refresh()
        .catch((e) => {
          if (active) setError(e.message)
        })
        .finally(() => {
          if (active) setDetailLoading(false)
        })
    return () => {
      active = false
    }
  }, [refresh, episodeId])
  useEffect(() => {
    let active = true
    setComparison(null)
    setComparisonLoading(Boolean(comparisonId))
    if (comparisonId)
      refreshComparison()
        .catch((e) => {
          if (active) setError(e.message)
        })
        .finally(() => {
          if (active) setComparisonLoading(false)
        })
    return () => {
      active = false
    }
  }, [refreshComparison, comparisonId])
  useEffect(() => {
    setLive(false)
    if (isLocal || !comparisonId) return
    let active = true,
      unsubscribe: () => void = () => {}
    subscribeComparison(
      comparisonId,
      () => {
        if (active) {
          setLive(true)
          void refreshComparison().catch(() => {})
        }
      },
      () => {
        if (active) setLive(false)
      },
    )
      .then((stop) => {
        if (active) unsubscribe = stop
        else stop()
      })
      .catch(() => {
        if (active) setLive(false)
      })
    return () => {
      active = false
      unsubscribe()
    }
  }, [comparisonId, refreshComparison])
  useEffect(() => {
    if (
      live ||
      !comparisonId ||
      !comparison ||
      !["queued", "running"].includes(comparison.processingStatus)
    )
      return
    const timer = setInterval(() => refreshComparison().catch(() => {}), 2500)
    return () => clearInterval(timer)
  }, [refreshComparison, comparisonId, comparison?.processingStatus, live])
  useEffect(() => {
    if (!comparisonId) return
    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") void refreshComparison().catch(() => {})
    }
    document.addEventListener("visibilitychange", refreshOnFocus)
    return () => document.removeEventListener("visibilitychange", refreshOnFocus)
  }, [refreshComparison, comparisonId])
  useEffect(() => {
    if (comparison) setLanguage(comparison.requestedLanguage)
  }, [comparison?.id, comparison?.requestedLanguage])
  function navigate(id: string | null, cmp: string | null = null) {
    setEpisodeId(id)
    setComparisonId(cmp)
    setError(null)
    const params = new URLSearchParams()
    if (id) params.set("episode", id)
    if (cmp) params.set("comparison", cmp)
    history.pushState(null, "", `/workspace${params.size ? "?" + params.toString() : ""}`)
  }
  useEffect(() => {
    function pop() {
      const params = new URLSearchParams(location.search)
      setEpisodeId(params.get("episode"))
      setComparisonId(params.get("comparison"))
    }
    window.addEventListener("popstate", pop)
    return () => window.removeEventListener("popstate", pop)
  }, [])
  async function create() {
    if (!name.trim() || operation.current) return
    operation.current = true
    setPending("create")
    setError(null)
    try {
      const value = await api<Episode>("/episodes", "POST", { name: name.trim() })
      setName("")
      createDialog.current?.close()
      setEpisodes((rows) => [value, ...rows.filter((row) => row.id !== value.id)])
      navigate(value.id)
      await list()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      operation.current = false
      setPending(null)
    }
  }
  async function start(
    old: string,
    newer: string,
    lang: Language,
    requests: string[],
    ids: string[] = [],
    supersedes?: string,
  ) {
    if (!episodeId || operation.current) return
    operation.current = true
    setPending("start")
    setError(null)
    const input = {
      episodeId,
      oldVersionId: old,
      newVersionId: newer,
      language: lang,
      revisionRequests: requests,
      revisionRequestIds: ids,
      supersedesComparisonId: supersedes ?? null,
    }
    const signature = JSON.stringify(input)
    if (idempotency.current?.signature !== signature)
      idempotency.current = { signature, id: crypto.randomUUID().replaceAll("-", "") }
    try {
      const result = await api<Comparison>("/comparisons", "POST", {
        ...input,
        idempotencyKey: idempotency.current.id,
      })
      idempotency.current = null
      navigate(episodeId, result.id)
      await refresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      operation.current = false
      setPending(null)
    }
  }
  function ask(message: string, action: () => Promise<void>) {
    if (operation.current) return
    setError(null)
    setConfirm({ message, action })
    confirmDialog.current?.showModal()
  }
  async function remove() {
    if (!confirm || operation.current) return
    operation.current = true
    setPending("delete")
    setError(null)
    try {
      await confirm.action()
      confirmDialog.current?.close()
      setConfirm(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      operation.current = false
      setPending(null)
    }
  }
  return (
    <div className="workspace-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Brand />
          {isLocal && <span className="badge">{m.localMode}</span>}
        </div>
        <div className="sidebar-label">
          <span>{m.episodes}</span>
          <button
            className="icon-button quiet"
            disabled={pending !== null}
            onClick={() => createDialog.current?.showModal()}
            aria-label={m.newEpisode}
          >
            <Plus size={18} />
          </button>
        </div>
        <nav aria-label={m.episodes} className="episode-nav">
          {episodes.map((ep) => (
            <button
              key={ep.id}
              className={episodeId === ep.id ? "selected" : ""}
              disabled={pending !== null}
              onClick={() => navigate(ep.id)}
              aria-current={episodeId === ep.id ? "page" : undefined}
            >
              <FileAudio size={16} />
              <span>{ep.name}</span>
            </button>
          ))}
        </nav>
        <button
          className="sidebar-new"
          disabled={pending !== null}
          onClick={() => createDialog.current?.showModal()}
        >
          <Plus size={16} />
          {m.newEpisode}
        </button>
        <div className="sidebar-footer">
          <button className="quiet sidebar-billing" aria-label={m.planUsage} onClick={openBilling}>
            <CreditCard size={16} />
            <span>{m.planUsage}</span>
          </button>
          <button
            className="quiet"
            aria-label={m.privacy}
            onClick={() => privacyDialog.current?.showModal()}
          >
            <Shield size={16} />
            <span className="sidebar-privacy-label">{m.privacy}</span>
          </button>
          <LocaleSelect locale={locale} label={m.interfaceLanguage} onChange={setLocale} />
        </div>
        {user && <AccountProfile user={user} m={m} locale={locale} />}
      </aside>
      <main className="workspace-main">
        <header className="workspace-header">
          <span>{m.workspace}</span>
          {detail && (
            <>
              <ChevronRight size={14} />
              <span>{detail.name}</span>
            </>
          )}
          {comparisonId && (
            <>
              <ChevronRight size={14} />
              <span>{m.changes}</span>
            </>
          )}
        </header>
        <div className="workspace-content">
          <ErrorMessage error={error} m={m} />
          {(detailLoading || listLoading) && !detail ? (
            <LoadingStatus>{m.loading}</LoadingStatus>
          ) : !detail ? (
            <section className="panel empty start-empty">
              <h1>{m.selectEpisode}</h1>
              <p>{m.emptyEpisodes}</p>
              <button
                className="primary"
                disabled={pending !== null}
                onClick={() => createDialog.current?.showModal()}
              >
                <Plus size={17} />
                {m.newEpisode}
              </button>
            </section>
          ) : comparisonId ? (
            <>
              <div className="row-between">
                <button
                  className="quiet"
                  disabled={pending !== null}
                  onClick={() => navigate(detail.id)}
                >
                  <ArrowLeft size={16} />
                  {m.back}
                </button>
                {comparison?.processingStatus === "done" && (
                  <div className="inline-controls">
                    <LanguageSelect
                      value={language}
                      onChange={setLanguage}
                      label={m.contentLanguage}
                      autoLabel={m.auto}
                      disabled={pending !== null}
                    />
                    <ActionButton
                      loading={pending === "start"}
                      disabled={pending !== null}
                      onClick={() =>
                        void start(
                          comparison.oldVersionId,
                          comparison.newVersionId,
                          language,
                          comparison.requestSnapshots.map((r) => r.text),
                          [],
                          comparison.id,
                        )
                      }
                    >
                      {m.reanalyze}
                    </ActionButton>
                  </div>
                )}
              </div>
              {comparison ? (
                comparison.processingStatus === "done" ? (
                  <Review
                    key={comparison.id}
                    comparison={comparison}
                    episode={detail}
                    m={m}
                    locale={locale}
                    onRefresh={refreshComparison}
                  />
                ) : (
                  <AnalysisStatus
                    comparison={comparison}
                    m={m}
                    onRefresh={refreshComparison}
                    onReanalyze={(lang) =>
                      start(
                        comparison.oldVersionId,
                        comparison.newVersionId,
                        lang,
                        comparison.requestSnapshots.map((r) => r.text),
                        [],
                        comparison.id,
                      )
                    }
                  />
                )
              ) : comparisonLoading ? (
                <LoadingStatus>{m.loading}</LoadingStatus>
              ) : (
                <button
                  onClick={() => {
                    setComparisonLoading(true)
                    void refreshComparison()
                      .catch((e) => setError(e.message))
                      .finally(() => setComparisonLoading(false))
                  }}
                >
                  {m.retry}
                </button>
              )}
            </>
          ) : (
            <>
              <div className="review-heading">
                <div>
                  <div className="subtle small">{m.episodes}</div>
                  <h1>{detail.name}</h1>
                </div>
                <button
                  className="quiet"
                  disabled={pending !== null}
                  onClick={() =>
                    ask(m.deleteEpisode, async () => {
                      await api(`/episodes/${detail.id}`, "DELETE")
                      await list()
                      navigate(null)
                    })
                  }
                >
                  <Trash2 size={16} />
                  {m.delete}
                </button>
              </div>
              <div className="episode-grid">
                <VersionList
                  key={`versions-${detail.id}`}
                  episode={detail}
                  m={m}
                  locale={locale}
                  onRefresh={refresh}
                  onDelete={(version) =>
                    ask(m.deleteVersion, async () => {
                      await api(`/episodes/${detail.id}/versions/${version.id}`, "DELETE")
                      await refresh()
                    })
                  }
                />
                <ComparisonForm
                  key={`compare-${detail.id}`}
                  episode={detail}
                  m={m}
                  onStart={start}
                  onBilling={openBilling}
                />
              </div>
              <section className="panel history">
                <div className="panel-heading">
                  <h2>{m.comparisons}</h2>
                </div>
                <ul>
                  {detail.comparisons.map((c) => {
                    const old = detail.versions.find((v) => v.id === c.oldVersionId),
                      newer = detail.versions.find((v) => v.id === c.newVersionId)
                    return (
                      <li key={c.id}>
                        <button className="history-row" onClick={() => navigate(detail.id, c.id)}>
                          <span className="version-chip">
                            V{old?.versionNo} → V{newer?.versionNo}
                          </span>
                          <span>
                            {new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
                              new Date(c.createdAt),
                            )}
                          </span>
                          <span className={`badge ${c.approval ? "success" : ""}`}>
                            {c.approval
                              ? m.approved
                              : c.reviewOutcome?.outcome === "changes_requested"
                                ? m.changesRequested
                                : m[c.processingStatus]}
                          </span>
                          <ChevronRight size={16} />
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {!detail.comparisons.length && <p className="subtle">{m.newComparison}</p>}
              </section>
            </>
          )}
        </div>
      </main>
      <dialog
        ref={createDialog}
        onCancel={(e) => {
          if (pending === "create") e.preventDefault()
        }}
      >
        <div className="dialog-heading">
          <h2>{m.newEpisode}</h2>
          <button
            className="icon-button"
            disabled={pending === "create"}
            onClick={() => createDialog.current?.close()}
            aria-label={m.close}
          >
            <X size={18} />
          </button>
        </div>
        <ErrorMessage error={error} m={m} />
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void create()
          }}
        >
          <label className="field">
            {m.episodeName}
            <input
              required
              maxLength={180}
              value={name}
              disabled={pending === "create"}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </label>
          <ActionButton
            type="submit"
            className="primary"
            loading={pending === "create"}
            disabled={pending !== null}
          >
            {m.create}
          </ActionButton>
        </form>
      </dialog>
      <dialog
        ref={billingDialog}
        className="billing-dialog"
        aria-labelledby="billing-heading"
        onClose={billingClosed}
      >
        {billingOpen && (
          <BillingPanel m={m} locale={locale} returned={billingReturn} onClose={closeBilling} />
        )}
      </dialog>
      <dialog ref={privacyDialog}>
        <div className="dialog-heading">
          <h2>{m.privacy}</h2>
          <button
            className="icon-button"
            onClick={() => privacyDialog.current?.close()}
            aria-label={m.close}
          >
            <X size={18} />
          </button>
        </div>
        <p>{m.privacyText}</p>
        <div className="policy-actions">
          <LegalLinks locale={locale} m={m} />
        </div>
      </dialog>
      <dialog
        ref={confirmDialog}
        onCancel={(e) => {
          if (pending === "delete") e.preventDefault()
        }}
      >
        <div className="dialog-heading">
          <h2>{m.delete}</h2>
          <button
            className="icon-button"
            disabled={pending === "delete"}
            onClick={() => confirmDialog.current?.close()}
            aria-label={m.close}
          >
            <X size={18} />
          </button>
        </div>
        <p>{confirm?.message}</p>
        <ErrorMessage error={error} m={m} />
        <div className="heading-actions">
          <button disabled={pending === "delete"} onClick={() => confirmDialog.current?.close()}>
            {m.cancel}
          </button>
          <ActionButton
            className="danger-action"
            loading={pending === "delete"}
            onClick={() => void remove()}
          >
            {m.delete}
          </ActionButton>
        </div>
      </dialog>
    </div>
  )
}

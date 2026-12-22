"use client"
import { useEffect, useRef, useState } from "react"
import {
  AlertTriangle,
  Check,
  ChevronRight,
  ClipboardList,
  Copy,
  FileText,
  Flag,
  ShieldCheck,
  X,
} from "lucide-react"
import type {
  Change,
  Comparison,
  EpisodeDetail,
  Locale,
  RevisionRequest,
  Side,
  Span,
  TranscriptToken,
} from "../lib/types"
import { languages, timecode, type Messages } from "../lib/locale"
import { api } from "../lib/api"
import { Player } from "./player"
import { ErrorMessage, LanguageFlag, LocaleSelect } from "./brand"
import { ActionButton, LoadingStatus, Spinner } from "./ui"

const kindName = (change: Change, m: Messages) =>
  change.kind === "deleted" ? m.removed : change.kind ? m[change.kind] : m.uncertain
function spanTime(span: Span, m: Messages) {
  if (span.startMs == null) return m.unknownTime
  if (span.startMs === span.endMs)
    return `${timecode(span.startMs, span.startMs % 1000 !== 0)} · ${m.anchor}`
  const precise = Math.floor(span.startMs / 1000) === Math.floor((span.endMs ?? 0) / 1000)
  return `${timecode(span.startMs, precise)}–${timecode(span.endMs, precise)}`
}
function statusClass(status: string) {
  return ["confirmed", "completed"].includes(status)
    ? "success"
    : ["issue", "incomplete"].includes(status)
      ? "danger"
      : status === "uncertain"
        ? "warning"
        : "muted"
}

function ChangeEvidence({
  change,
  m,
  onPatch,
  busy,
  pending,
}: {
  change: Change
  m: Messages
  onPatch: (status: Change["reviewStatus"], note: string, key: string) => void
  busy: boolean
  pending: string | null
}) {
  const [note, setNote] = useState(change.note)
  const [status, setStatus] = useState(change.reviewStatus)
  useEffect(() => {
    setNote(change.note)
    setStatus(change.reviewStatus)
  }, [change.id, change.note, change.reviewStatus])
  return (
    <section className="panel evidence-panel">
      <div className="panel-heading">
        <h2>{m.evidence}</h2>
        <span className="badge">{m[change.evidenceClass]}</span>
      </div>
      <div className="evidence-title">
        <h3>{kindName(change, m)}</h3>
        {change.severity === "high" && (
          <span className="badge warning">
            <AlertTriangle size={13} />
            {m.highRisk}
          </span>
        )}
      </div>
      <div className="evidence-pair">
        {(
          [
            ["old", change.oldSpan, m.original],
            ["new", change.newSpan, m.revised],
          ] as const
        ).map(([side, span, label]) => (
          <div key={side} className="transcript-snippet">
            <div className="snippet-header">
              <strong>{label}</strong>
              <span className="mono">{spanTime(span, m)}</span>
            </div>
            <p>
              <span className="subtle">
                {span.contextBefore}
                {span.contextBefore ? " " : ""}
              </span>
              {span.text ? (
                side === "old" && change.kind === "deleted" ? (
                  <del>{span.text}</del>
                ) : side === "new" && change.kind === "added" ? (
                  <mark>{span.text}</mark>
                ) : (
                  <strong>{span.text}</strong>
                )
              ) : (
                "—"
              )}
              <span className="subtle">
                {span.contextAfter ? " " : ""}
                {span.contextAfter}
              </span>
            </p>
            {span.precision === "segment" && <small className="subtle">{m.segment}</small>}
          </div>
        ))}
      </div>
      <div className="evidence-reasons">
        {Array.from(
          new Set(change.evidence.map((reason) => m[reason as keyof Messages] ?? reason)),
        ).map((label) => (
          <span className="badge" key={label}>
            {label}
          </span>
        ))}
      </div>
      <label className="field">
        {m.note}
        <textarea
          rows={3}
          value={note}
          disabled={busy}
          maxLength={3000}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="review-actions">
        <ActionButton
          className={status === "confirmed" ? "success-action" : ""}
          disabled={busy}
          loading={pending === "confirm"}
          icon={<Check size={16} />}
          onClick={() => onPatch("confirmed", note, "confirm")}
        >
          {m.confirmChange}
        </ActionButton>
        <ActionButton
          className={status === "issue" ? "danger-action" : ""}
          disabled={busy}
          loading={pending === "flag"}
          icon={<Flag size={16} />}
          onClick={() => onPatch("issue", note, "flag")}
        >
          {m.flagIssue}
        </ActionButton>
        <ActionButton
          className="quiet"
          disabled={busy}
          loading={pending === "reset"}
          onClick={() => onPatch("pending", note, "reset")}
        >
          {m.pending}
        </ActionButton>
        <ActionButton
          className={note === change.note ? "quiet" : "primary"}
          disabled={busy}
          loading={pending === "save"}
          onClick={() => onPatch(status, note, "save")}
        >
          {m.save}
        </ActionButton>
      </div>
    </section>
  )
}
function RequestCard({
  request,
  items,
  m,
  onPatch,
  busy,
  saving,
}: {
  request: RevisionRequest
  items: Change[]
  m: Messages
  onPatch: (status: RevisionRequest["reviewStatus"], note: string, ids: string[]) => void
  busy: boolean
  saving: boolean
}) {
  const [status, setStatus] = useState(request.reviewStatus),
    [note, setNote] = useState(request.note),
    [ids, setIds] = useState(request.matchedItemIds)
  const edited =
    status !== request.reviewStatus ||
    note !== request.note ||
    ids.length !== request.matchedItemIds.length ||
    ids.some((id) => !request.matchedItemIds.includes(id))
  useEffect(() => {
    setStatus(request.reviewStatus)
    setNote(request.note)
    setIds(request.matchedItemIds)
  }, [request.id, request.note, request.reviewStatus, request.matchedItemIds.join(",")])
  return (
    <article className="request-card">
      <div className="row-between">
        <strong>{request.text}</strong>
        <span className={`badge ${statusClass(request.reviewStatus)}`}>
          {request.reviewStatus === "pending" ? m.requestPending : m[request.reviewStatus]}
        </span>
      </div>
      <label className="field">
        {m.candidateChanges}
        <select
          multiple
          disabled={busy}
          value={ids}
          onChange={(e) => setIds(Array.from(e.target.selectedOptions, (o) => o.value))}
        >
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {timecode(item.newSpan.startMs ?? item.oldSpan.startMs)} · {kindName(item, m)} ·{" "}
              {(item.newSpan.text ?? item.oldSpan.text ?? "").slice(0, 80)}
            </option>
          ))}
        </select>
      </label>
      <div className="request-fields">
        <label className="field">
          {m.requestStatus}
          <select
            value={status}
            disabled={busy}
            onChange={(e) => setStatus(e.target.value as RevisionRequest["reviewStatus"])}
          >
            {(["pending", "completed", "incomplete", "uncertain"] as const).map((s) => (
              <option key={s} value={s}>
                {s === "pending" ? m.requestPending : m[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {m.note}
          <input
            disabled={busy}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={3000}
          />
        </label>
        <ActionButton
          className={edited ? "primary" : ""}
          disabled={busy}
          loading={saving}
          onClick={() => onPatch(status, note, ids)}
        >
          {m.save}
        </ActionButton>
      </div>
    </article>
  )
}
function Transcript({
  comparison,
  m,
  onSeek,
}: {
  comparison: Comparison
  m: Messages
  onSeek: (side: Side, ms: number) => void
}) {
  const [side, setSide] = useState<Side>("old"),
    [tokens, setTokens] = useState<TranscriptToken[]>([]),
    [total, setTotal] = useState(0),
    [open, setOpen] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState<string | null>(null)
  const requestSequence = useRef(0),
    requestPending = useRef(false)
  useEffect(
    () => () => {
      requestSequence.current++
    },
    [],
  )
  async function load(reset: boolean, target = side) {
    if (!reset && requestPending.current) return
    const sequence = ++requestSequence.current
    requestPending.current = true
    setLoading(true)
    setError(null)
    if (reset) {
      setSide(target)
      setTokens([])
      setTotal(0)
    }
    try {
      const result = await api<{ tokens: TranscriptToken[]; total: number }>(
        `/comparisons/${comparison.id}/transcript?side=${target}&offset=${reset ? 0 : tokens.length}&limit=100`,
      )
      if (requestSequence.current !== sequence) return
      setTokens((existing) => (reset ? result.tokens : [...existing, ...result.tokens]))
      setTotal(result.total)
    } catch (e) {
      if (requestSequence.current === sequence) setError((e as Error).message)
    } finally {
      if (requestSequence.current === sequence) {
        requestPending.current = false
        setLoading(false)
      }
    }
  }
  return (
    <section className="panel">
      <button
        className="section-toggle"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          if (!open) void load(true)
          else {
            requestSequence.current++
            requestPending.current = false
            setLoading(false)
          }
        }}
      >
        <FileText size={18} />
        {m.transcript}
        <ChevronRight className={open ? "rotated" : ""} size={16} />
      </button>
      {open && (
        <div className="transcript-browser">
          <div className="segmented">
            <ActionButton
              aria-pressed={side === "old"}
              disabled={loading && side === "old"}
              onClick={() => void load(true, "old")}
            >
              {m.original}
            </ActionButton>
            <ActionButton
              aria-pressed={side === "new"}
              disabled={loading && side === "new"}
              onClick={() => void load(true, "new")}
            >
              {m.revised}
            </ActionButton>
          </div>
          <ErrorMessage error={error} m={m} />
          <div className="token-wrap">
            {tokens.map((token, i) => (
              <button
                className="token"
                key={i}
                title={timecode(token.startMs)}
                onClick={() => onSeek(side, token.startMs)}
              >
                {token.text}
              </button>
            ))}
          </div>
          {loading && <LoadingStatus className="small">{m.loading}</LoadingStatus>}
          {tokens.length < total && (
            <ActionButton loading={loading} onClick={() => void load(false)}>
              {m.loadMore}
            </ActionButton>
          )}
        </div>
      )}
    </section>
  )
}
export function Review({
  comparison: c,
  episode,
  m,
  locale,
  onRefresh,
}: {
  comparison: Comparison
  episode: EpisodeDetail
  m: Messages
  locale: Locale
  onRefresh: () => Promise<void>
}) {
  const items = c.items ?? [],
    requests = c.requests ?? [],
    old = episode.versions.find((v) => v.id === c.oldVersionId)!,
    newer = episode.versions.find((v) => v.id === c.newVersionId)!
  const [filter, setFilter] = useState("all"),
    [selected, setSelected] = useState<string | null>(items[0]?.id ?? null),
    [selectionStamp, setSelectionStamp] = useState(0),
    [pendingAction, setPendingAction] = useState<string | null>(null),
    [error, setError] = useState<string | null>(null)
  const [reportLocale, setReportLocale] = useState<Locale>(locale),
    [report, setReport] = useState(""),
    [copied, setCopied] = useState(false),
    [historical, setHistorical] = useState(false),
    [copying, setCopying] = useState(false)
  const busy = pendingAction !== null
  const actionLock = useRef(false)
  const [history, setHistory] = useState<
    { id: string; reviewedAt: string; locale: Locale; outcome: "approved" | "changes_requested" }[]
  >([])
  useEffect(() => {
    api<typeof history>(`/comparisons/${c.id}/approvals`)
      .then(setHistory)
      .catch(() => {})
  }, [c.id, c.reviewOutcome?.reviewedAt, c.approval?.reviewedAt])
  const [seekRequest, setSeekRequest] = useState<{ side: Side; ms: number; stamp: number } | null>(
    null,
  )
  const dialog = useRef<HTMLDialogElement>(null)
  const filtered = items.filter(
    (i) =>
      filter === "all" ||
      filter === i.kind ||
      filter === i.reviewStatus ||
      (filter === "highRisk" && i.severity === "high") ||
      (filter === "uncertain" && i.evidenceClass === "uncertain"),
  )
  const active = filtered.find((i) => i.id === selected) ?? filtered[0]
  const pending = items.filter((i) => i.reviewStatus === "pending").length
  const confirmed = items.filter((i) => i.reviewStatus === "confirmed").length
  const completed = requests.filter((i) => i.reviewStatus === "completed").length
  const canApprove = confirmed === items.length && completed === requests.length
  const hasIssue =
    items.some((i) => i.reviewStatus === "issue") ||
    requests.some((r) => r.reviewStatus === "incomplete")
  async function action(key: string, path: string, method: string, body: object) {
    if (actionLock.current) return
    actionLock.current = true
    setPendingAction(key)
    setError(null)
    try {
      await api(path, method, { ...body, resultId: c.resultId, expectedRevision: c.reviewRevision })
      await onRefresh()
    } catch (e) {
      setError((e as Error).message)
      await onRefresh().catch(() => {})
    } finally {
      actionLock.current = false
      setPendingAction(null)
    }
  }
  async function openRecord(id: string) {
    if (actionLock.current) return
    actionLock.current = true
    setPendingAction(`record:${id}`)
    setError(null)
    try {
      const snapshot = await api<{ text: string; locale: Locale }>(
        `/comparisons/${c.id}/feedback/${id}`,
      )
      setReport(snapshot.text)
      setReportLocale(snapshot.locale)
      setCopied(false)
      setHistorical(true)
      if (!dialog.current?.open) dialog.current?.showModal()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      actionLock.current = false
      setPendingAction(null)
    }
  }
  async function generate(
    outcome: "approved" | "changes_requested" | null = null,
    language = reportLocale,
  ) {
    if (actionLock.current) return
    actionLock.current = true
    setPendingAction(outcome ?? "feedback")
    setError(null)
    setCopied(false)
    try {
      const result = await api<{ text: string }>(
        `/comparisons/${c.id}/${outcome ? "approvals" : "feedback"}`,
        "POST",
        {
          resultId: c.resultId,
          expectedRevision: c.reviewRevision,
          locale: language,
          ...(outcome ? { outcome } : {}),
        },
      )
      setReport(result.text)
      setReportLocale(language)
      setHistorical(false)
      if (!dialog.current?.open) dialog.current?.showModal()
      if (outcome) await onRefresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      actionLock.current = false
      setPendingAction(null)
    }
  }
  return (
    <>
      <div className="review-heading">
        <div>
          <span className="subtle small">{episode.name}</span>
          <h1>
            V{old.versionNo} <span className="subtle">→</span> V{newer.versionNo}
          </h1>
          <span className="small subtle comparison-language">
            <LanguageFlag language={c.contentLanguage ?? "en"} />{" "}
            {languages[c.contentLanguage ?? "en"]} · {timecode(c.durationMs?.old)} →{" "}
            {timecode(c.durationMs?.new)}
          </span>
        </div>
        <div className="heading-actions">
          {c.approval ? (
            <span className="badge success">
              <ShieldCheck size={15} />
              {m.approved}
            </span>
          ) : (
            <ActionButton
              className={canApprove ? "primary" : ""}
              loading={pendingAction === "approved"}
              disabled={!canApprove || busy}
              title={!canApprove ? m.reviewIncomplete : undefined}
              icon={<ShieldCheck size={16} />}
              onClick={() => void generate("approved")}
            >
              {m.approve}
            </ActionButton>
          )}
          {hasIssue &&
            (c.reviewOutcome?.outcome === "changes_requested" ? (
              <span className="badge danger">{m.changesRequested}</span>
            ) : (
              <ActionButton
                className="primary"
                loading={pendingAction === "changes_requested"}
                disabled={busy}
                icon={<Flag size={16} />}
                onClick={() => void generate("changes_requested")}
              >
                {m.recordChanges}
              </ActionButton>
            ))}
          <ActionButton
            className={
              (!c.approval && canApprove) ||
              (hasIssue && c.reviewOutcome?.outcome !== "changes_requested")
                ? "quiet"
                : ""
            }
            loading={pendingAction === "feedback"}
            disabled={busy}
            icon={<ClipboardList size={16} />}
            onClick={() => void generate()}
          >
            {m.feedback}
          </ActionButton>
        </div>
      </div>
      <ErrorMessage error={error} m={m} />
      <div className="metrics review-metrics">
        <div>
          <span>{m.changes}</span>
          <b>{c.analysisSummary?.changes ?? 0}</b>
        </div>
        <div>
          <span>{m.pending}</span>
          <b>{pending}</b>
        </div>
        <div>
          <span>{m.highRisk}</span>
          <b className={c.analysisSummary?.highRisk ? "warning" : undefined}>
            {c.analysisSummary?.highRisk ?? 0}
          </b>
        </div>
        <div>
          <span>{m.uncertain}</span>
          <b>{c.analysisSummary?.uncertainRegions ?? 0}</b>
        </div>
        <div>
          <span>{m.revisionRequests}</span>
          <b>
            {completed}
            <small> / {requests.length}</small>
          </b>
        </div>
      </div>
      <p className="scope-note">
        {c.analysisSummary?.identical ? (
          <Check className="success" size={15} />
        ) : (
          <AlertTriangle className="warning" size={15} />
        )}
        {c.analysisSummary?.identical ? m.identical : `${m.scope} ${m.coverageUnknown}`}
      </p>
      <Player
        comparison={c}
        oldVersion={old}
        newVersion={newer}
        change={active}
        selectionStamp={selectionStamp}
        m={m}
        seekRequest={seekRequest}
      />
      {items.length > 0 ? (
        <div className="review-grid">
          <section className="panel change-list">
            <div className="panel-heading">
              <h2>
                {m.changes} <span className="subtle">{items.length}</span>
              </h2>
              <select
                aria-label={m.filter}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {(
                  [
                    "all",
                    "added",
                    "deleted",
                    "replaced",
                    "moved",
                    "pending",
                    "confirmed",
                    "issue",
                    "highRisk",
                    "uncertain",
                  ] as const
                ).map((f) => (
                  <option key={f} value={f}>
                    {f === "deleted" ? m.removed : m[f]}
                  </option>
                ))}
              </select>
            </div>
            <ul>
              {filtered.map((item) => (
                <li key={item.id}>
                  <button
                    disabled={busy}
                    className={`change-row ${active?.id === item.id ? "selected" : ""}`}
                    onClick={() => {
                      setSelected(item.id)
                      setSelectionStamp((value) => value + 1)
                    }}
                    aria-pressed={active?.id === item.id}
                  >
                    <span
                      className={`type-indicator ${item.kind === "added" ? "success" : item.kind === "deleted" ? "danger" : item.kind === "moved" ? "moved" : item.kind === "replaced" ? "info" : "warning"}`}
                    />
                    <span className="change-info">
                      <strong>{kindName(item, m)}</strong>
                      <span className="small subtle">
                        {(item.newSpan.text ?? item.oldSpan.text ?? m.uncertain).slice(0, 80)}
                      </span>
                    </span>
                    <span className="change-meta">
                      <span className="mono">
                        {timecode(item.newSpan.startMs ?? item.oldSpan.startMs)}
                      </span>
                      <span className={`small ${statusClass(item.reviewStatus)}`}>
                        {m[item.reviewStatus]} {item.severity === "high" && "⚠"}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!filtered.length && <p className="empty">{m.noMatch}</p>}
          </section>
          {active && (
            <ChangeEvidence
              change={active}
              m={m}
              busy={busy}
              pending={
                pendingAction?.startsWith(`${active.id}:`)
                  ? pendingAction.slice(active.id.length + 1)
                  : null
              }
              onPatch={(status, note, key) =>
                void action(
                  `${active.id}:${key}`,
                  `/comparisons/${c.id}/items/${active.id}`,
                  "PATCH",
                  {
                    reviewStatus: status,
                    note,
                  },
                )
              }
            />
          )}
        </div>
      ) : (
        <section className="panel empty">
          <Check size={24} />
          <h2>{m.noChanges}</h2>
        </section>
      )}
      <section className="panel requests">
        <div className="panel-heading">
          <h2>{m.revisionRequests}</h2>
          <span className="badge">
            {completed}/{requests.length}
          </span>
        </div>
        {requests.length ? (
          requests.map((request) => (
            <RequestCard
              key={request.id}
              request={request}
              items={items}
              m={m}
              busy={busy}
              saving={pendingAction === `request:${request.id}`}
              onPatch={(status, note, ids) =>
                void action(
                  `request:${request.id}`,
                  `/comparisons/${c.id}/requests/${request.id}`,
                  "PATCH",
                  {
                    reviewStatus: status,
                    note,
                    matchedItemIds: ids,
                  },
                )
              }
            />
          ))
        ) : (
          <p className="subtle">{m.noRequests}</p>
        )}
      </section>
      {history.length > 0 && (
        <section className="panel">
          <div className="panel-heading">
            <h2>{m.reviewRecords}</h2>
          </div>
          <ul>
            {history.map((record) => (
              <li key={record.id}>
                <button
                  className="history-row"
                  disabled={busy}
                  aria-busy={pendingAction === `record:${record.id}`}
                  onClick={() => void openRecord(record.id)}
                >
                  <span className={`badge ${record.outcome === "approved" ? "success" : "danger"}`}>
                    {record.outcome === "approved" ? m.approved : m.changesRequested}
                  </span>
                  <span>
                    {new Intl.DateTimeFormat(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(record.reviewedAt))}{" "}
                    · {languages[record.locale]}
                  </span>
                  {pendingAction === `record:${record.id}` ? (
                    <Spinner />
                  ) : (
                    <ChevronRight size={16} />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Transcript
        comparison={c}
        m={m}
        onSeek={(side, ms) => setSeekRequest({ side, ms, stamp: Date.now() })}
      />
      {!canApprove && <p className="subtle small">{m.reviewIncomplete}</p>}
      <dialog
        ref={dialog}
        className="report-dialog"
        aria-labelledby="report-title"
        onCancel={(e) => {
          if (busy || copying) e.preventDefault()
        }}
      >
        <div className="dialog-heading">
          <h2 id="report-title">{m.feedback}</h2>
          <button
            className="icon-button quiet"
            aria-label={m.close}
            disabled={busy || copying}
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </div>
        <div className="report-toolbar">
          {historical ? (
            <span className="badge">
              <LanguageFlag language={reportLocale} />
              {languages[reportLocale]}
            </span>
          ) : (
            <LocaleSelect
              locale={reportLocale}
              label={m.feedbackLanguage}
              disabled={busy || copying}
              onChange={(lang) => void generate(null, lang)}
            />
          )}
          <ActionButton
            className="primary"
            loading={copying}
            disabled={busy}
            icon={<Copy size={16} />}
            onClick={async () => {
              if (copying || busy) return
              setCopying(true)
              setError(null)
              try {
                await navigator.clipboard.writeText(report)
                setCopied(true)
              } catch {
                setError("request_failed")
              } finally {
                setCopying(false)
              }
            }}
          >
            {copied ? m.copied : m.copyFeedback}
          </ActionButton>
        </div>
        <ErrorMessage error={error} m={m} />
        {busy && <LoadingStatus>{m.loading}</LoadingStatus>}
        <pre className="report" aria-busy={busy}>
          {report}
        </pre>
      </dialog>
    </>
  )
}

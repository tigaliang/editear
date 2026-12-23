import { getApp, getApps, initializeApp } from "firebase/app"
import { connectAuthEmulator, getAuth } from "firebase/auth"
import { track } from "./analytics"
import type { Locale, Version } from "./types"

export const isLocal = process.env.NEXT_PUBLIC_LOCAL_MODE === "true"
export const authEmulator = isLocal ? process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL : undefined
export const authRequired = !isLocal || Boolean(authEmulator)
export const apiBase =
  process.env.NEXT_PUBLIC_API_BASE_URL || (isLocal ? "http://127.0.0.1:8000" : "")
const config = {
  apiKey: authEmulator ? "demo-editear-key" : process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: authEmulator
    ? "demo-editear.firebaseapp.com"
    : process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: authEmulator ? "demo-editear" : process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: authEmulator ? "demo-editear" : process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
}
export const configured = Boolean(apiBase) && Object.values(config).every(Boolean)
export function auth() {
  if (!configured) throw new Error("auth_unconfigured")
  const instance = getAuth(getApps().length ? getApp() : initializeApp(config))
  if (authEmulator && !instance.emulatorConfig)
    connectAuthEmulator(instance, authEmulator, { disableWarnings: true })
  return instance
}

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code)
  }
}
async function headers() {
  if (!authRequired) return {}
  const token = await auth().currentUser?.getIdToken()
  if (!token) throw new ApiError("auth_required", 401)
  return { Authorization: `Bearer ${token}` }
}
async function requestJson(path: string, method: string, body?: unknown, authenticated = true) {
  if (!apiBase) throw new ApiError("api_unconfigured", 503)
  const response = await fetch(`${apiBase}/v1${path}`, {
    method,
    headers: {
      ...(authenticated ? await headers() : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    } as HeadersInit,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}))
    throw new ApiError(detail.detail?.code ?? "request_failed", response.status)
  }
  return response.json()
}

export async function joinDesktopWaitlist(email: string, locale: Locale) {
  await requestJson("/desktop-waitlist", "POST", { email, locale }, false)
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const result = await requestJson(path, method, body)
  if (method === "POST") {
    if (path === "/episodes") track("episode_created")
    if (/^\/episodes\/[^/]+\/versions\/[^/]+\/complete$/.test(path)) track("audio_uploaded")
    if (path === "/comparisons") track("comparison_started")
    if (/^\/comparisons\/[^/]+\/feedback$/.test(path)) track("review_exported")
    if (/^\/comparisons\/[^/]+\/approvals$/.test(path)) track("review_approved")
    if (/^\/comparisons\/[^/]+\/cancel$/.test(path)) track("comparison_canceled")
  }
  if (
    method === "GET" &&
    /^\/comparisons\/[^/]+$/.test(path) &&
    typeof window !== "undefined" &&
    (result.processingStatus === "done" || result.processingStatus === "failed")
  ) {
    const key = `editear-analysis:${result.id}:${result.attemptId ?? result.processingStatus}`
    try {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1")
        track(result.processingStatus === "done" ? "comparison_completed" : "comparison_failed", {
          language: ["en", "es", "pt", "zh", "auto"].includes(
            result.contentLanguage ?? result.requestedLanguage,
          )
            ? (result.contentLanguage ?? result.requestedLanguage)
            : undefined,
        })
      }
    } catch {
      /* browsing storage may be disabled */
    }
  }
  return result
}

type Session = Version & { uploadUrl: string | null; uploadedBytes: number }
const UPLOAD_BLOCK_BYTES = 4 * 1024 * 1024

async function uploadDigest(file: File, signal?: AbortSignal) {
  const digests = new Uint8Array(Math.ceil(file.size / UPLOAD_BLOCK_BYTES) * 32)
  for (let offset = 0; offset < file.size; offset += UPLOAD_BLOCK_BYTES) {
    signal?.throwIfAborted()
    const block = await file.slice(offset, offset + UPLOAD_BLOCK_BYTES).arrayBuffer()
    const digest = await crypto.subtle.digest("SHA-256", block)
    digests.set(new Uint8Array(digest), (offset / UPLOAD_BLOCK_BYTES) * 32)
  }
  signal?.throwIfAborted()
  const digest = await crypto.subtle.digest("SHA-256", digests)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

export async function uploadVersion(
  episode: string,
  file: File,
  progress: (percent: number) => void,
  signal?: AbortSignal,
) {
  if (!file.size) throw new ApiError("invalid_audio", 422)
  if (file.size > 1024 ** 3) throw new ApiError("file_size_limit", 422)
  const digest = await uploadDigest(file, signal)
  const key = `editear-upload:${authRequired ? auth().currentUser?.uid : "local"}:${episode}:${file.name}:${digest}`
  let session: Session | null = null
  let idempotencyKey: string | null = null
  const previous = sessionStorage.getItem(key)
  if (previous) {
    try {
      const saved: { id?: string } = JSON.parse(previous)
      if (saved.id && /^[a-f0-9]{32}$/.test(saved.id)) idempotencyKey = saved.id
    } catch {
      sessionStorage.removeItem(key)
    }
  }
  if (idempotencyKey) {
    try {
      const path = `/episodes/${episode}/versions/${idempotencyKey}`
      const existing = await api<Version>(path)
      if (
        existing.uploadStatus === "ready" &&
        existing.mediaStatus === "available" &&
        existing.uploadDigest === digest &&
        Date.parse(existing.expiresAt) > Date.now()
      ) {
        sessionStorage.removeItem(key)
        progress(100)
        return existing
      }
      if (
        existing.uploadStatus === "uploading" &&
        existing.mediaStatus === "available" &&
        existing.uploadDigest === digest
      )
        session = await api<Session>(`${path}/upload-session`, "POST")
      else idempotencyKey = null
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (![404, 409, 410].includes(error.status)) throw error
      // A lost response or concurrent completion may race with this request.
      if (error.status !== 404 && error.code !== "version_frozen") idempotencyKey = null
    }
  }
  if (!session && !idempotencyKey) {
    // A new tab can recover a partial upload from the episode's versions.
    const versions = await api<Version[]>(`/episodes/${episode}/versions`)
    const pending = versions.find(
      (v) =>
        v.uploadStatus === "uploading" &&
        v.mediaStatus === "available" &&
        Date.parse(v.expiresAt) > Date.now() &&
        v.fileName === file.name &&
        v.size === file.size &&
        v.uploadDigest === digest,
    )
    idempotencyKey = pending?.id ?? crypto.randomUUID().replaceAll("-", "")
  }
  signal?.throwIfAborted()
  if (!session) {
    sessionStorage.setItem(key, JSON.stringify({ id: idempotencyKey }))
    session = await api<Session>(`/episodes/${episode}/versions`, "POST", {
      fileName: file.name,
      size: file.size,
      idempotencyKey,
      uploadDigest: digest,
    })
  }
  const path = `/episodes/${episode}/versions/${session.id}`
  const size = file.size
  let offset = session.uploadedBytes
  const authHeaders = isLocal ? await headers() : {}
  progress(Math.round((offset / size) * 100))
  try {
    while (offset < size && session.uploadUrl) {
      const end = Math.min(size, offset + UPLOAD_BLOCK_BYTES)
      const result = await fetch(session.uploadUrl, {
        method: "PUT",
        headers: {
          ...authHeaders,
          "Content-Type": "application/octet-stream",
          "Content-Range": `bytes ${offset}-${end - 1}/${size}`,
        } as HeadersInit,
        body: file.slice(offset, end),
        signal,
      })
      if (!result.ok && result.status !== 308) throw new ApiError("upload_failed", result.status)
      const next =
        result.status === 308 ? Number(result.headers.get("Range")?.split("-")[1] ?? -1) + 1 : size
      if (next <= offset || next > size) throw new ApiError("upload_failed", result.status)
      offset = next
      progress(Math.round((offset / size) * 100))
    }
    signal?.throwIfAborted()
    const version = await api<Version>(`${path}/complete`, "POST")
    sessionStorage.removeItem(key)
    return version
  } catch (error) {
    if (
      error instanceof ApiError &&
      ["invalid_audio", "duration_limit", "unsupported_format", "upload_mismatch"].includes(
        error.code,
      )
    )
      sessionStorage.removeItem(key)
    throw error
  }
}

export async function subscribeComparison(id: string, refresh: () => void, fallback: () => void) {
  const user = auth().currentUser
  if (!user) {
    fallback()
    return () => {}
  }
  const { doc, getFirestore, onSnapshot } = await import("firebase/firestore")
  let signature = ""
  return onSnapshot(
    doc(getFirestore(), "users", user.uid, "comparisons", id),
    (snapshot) => {
      const row = snapshot.data()
      if (!row) {
        fallback()
        return
      }
      const next = JSON.stringify([
        row.processingStatus,
        row.stage,
        row.progress,
        row.resultId,
        row.reviewRevision,
        row.reviewOutcome?.reviewedAt,
        row.approval?.reviewedAt,
      ])
      if (signature !== next) {
        signature = next
        refresh()
      }
    },
    fallback,
  )
}

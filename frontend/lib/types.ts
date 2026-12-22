export type Locale = "en" | "es" | "pt" | "zh"
export type Language = Locale | "auto"
export type Side = "old" | "new"
export interface Version {
  id: string
  versionNo: number
  fileName: string
  size: number
  createdAt: string
  expiresAt: string
  durationMs: number | null
  uploadDigest?: string | null
  error?: string
  uploadStatus: "uploading" | "ready" | "failed"
  mediaStatus: "available" | "expired" | "deleted"
}
export interface Episode {
  id: string
  name: string
  createdAt: string
}
export interface EpisodeDetail extends Episode {
  versions: Version[]
  comparisons: Comparison[]
}
export interface Span {
  startMs: number | null
  endMs: number | null
  text: string | null
  precision: string
  contextBefore?: string
  contextAfter?: string
}
export interface Change {
  id: string
  kind: "added" | "deleted" | "replaced" | "moved" | null
  evidenceClass: "suspected" | "uncertain" | "high_confidence" | "acoustic_only"
  severity: "high" | "normal"
  oldSpan: Span
  newSpan: Span
  evidence: string[]
  reviewStatus: "pending" | "confirmed" | "issue"
  note: string
}
export interface RevisionRequest {
  id: string
  text: string
  matchedItemIds: string[]
  reviewStatus: "pending" | "completed" | "incomplete" | "uncertain"
  note: string
}
export interface AcousticAnchor {
  oldStartMs: number
  oldEndMs: number
  newStartMs: number
  newEndMs: number
}
export interface Comparison {
  id: string
  episodeId: string
  oldVersionId: string
  newVersionId: string
  requestedLanguage: Language
  contentLanguage: Locale | null
  processingStatus: "queued" | "running" | "done" | "failed" | "canceled"
  stage: string
  progress: number
  resultId: string | null
  error: string | null
  createdAt: string
  reviewRevision: number
  durationMs?: Record<Side, number>
  peaks?: Record<Side, number[]>
  acousticMapping?: AcousticAnchor[]
  items?: Change[]
  requests?: RevisionRequest[]
  requestSnapshots: { id: string; text: string }[]
  analysisSummary?: {
    changes: number
    uncertainRegions: number
    highRisk: number
    identical: boolean
    reliableSpeechCoverage: number | null
  }
  approval?: { reviewedAt: string; reviewRevision: number } | null
  reviewOutcome?: {
    reviewedAt: string
    reviewRevision: number
    outcome: "approved" | "changes_requested"
  } | null
}
export interface TranscriptToken {
  startMs: number
  endMs: number
  text: string
  precision: string
}

export type PaidPlan = "creator" | "studio"

export type BillingStatus =
  | { enabled: false; configured: boolean }
  | {
      enabled: true
      configured: boolean
      plan: "free" | PaidPlan
      status: string
      limitMinutes: number
      usedMinutes: number
      reservedMinutes: number
      remainingMinutes: number
      remainingMs: number
      periodEnd: number | null
      cancelAtPeriodEnd: boolean
      hasCustomer: boolean
    }

import asyncio
import hashlib
import hmac
import logging
import os
import re
import secrets
import time
import stripe
import tempfile
import threading
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Literal
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .audio import AudioError, probe, upload_digest
from .account import (
    TERMS_VERSION, accept_terms, account_status, begin_delete, check_account_active,
    export_records, finish_account_deletion, save_analytics_consent,
)
from .billing import BillingService
from .cleanup import delete_episode_data, delete_version_data
from .contracts import (
    ApprovalCreate,
    ComparisonCreate,
    ComparisonQuote,
    EpisodeCreate,
    Id,
    ReportCreate,
    RequestPatch,
    ReviewPatch,
    RevisionRequestCreate,
    RevisionRequestUpdate,
    VersionCreate,
)
from .reports import feedback
from .quota import (
    apply_billing_reservation,
    billing_enabled,
    billing_summary,
    reserve_billing,
    settle,
)
from .settings import API_ORIGINS, CONFIG_VERSION, MODE, RETENTION_DAYS
from .store import (
    ObjectUnavailable,
    adapters,
    comparison_key,
    comparison_path,
    episode_path,
    now,
    user_path,
    version_key,
    version_path,
)
from .worker import local_loop
from .transcription import config_key, model_versions
from .dispatch import router as dispatch_router

logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
store, objects = adapters()
secret = secrets.token_bytes(32)
local_upload_lock = asyncio.Lock()


def fail(status, code):
    raise HTTPException(status_code=status, detail={"code": code})


def found(value):
    if value is None:
        fail(404, "not_found")
    return value


def check_local_request(request: Request):
    if MODE == "local":
        if (
            request.headers.get("origin")
            and request.headers["origin"] not in API_ORIGINS
        ):
            fail(403, "local_only")
        if request.client and request.client.host not in {
            "127.0.0.1",
            "::1",
            "testclient",
        }:
            fail(403, "local_only")


def verified_identity(request: Request, authorization: str = Header(default="")):
    check_local_request(request)
    if MODE == "local":
        if not billing_enabled():
            return {"uid": "local"}
        if not re.fullmatch(
            r"(?:127\.0\.0\.1|localhost):[0-9]+",
            os.getenv("FIREBASE_AUTH_EMULATOR_HOST", ""),
        ):
            fail(503, "auth_unconfigured")
    if not authorization.startswith("Bearer "):
        fail(401, "auth_required")
    try:
        from firebase_admin import auth

        claims = auth.verify_id_token(authorization[7:], check_revoked=True)
        uid = claims["uid"]
        if not claims.get("email_verified"):
            fail(403, "account_unverified")
        allowlist = [
            value.strip()
            for value in os.getenv("EDIT_EAR_ALLOWED_UIDS", "").split(",")
            if value.strip()
        ]
        allowed_emails = {
            value.strip().casefold()
            for value in os.getenv("EDIT_EAR_ALLOWED_EMAILS", "").split(",")
            if value.strip()
        }
        if (allowlist or allowed_emails) and (
            uid not in allowlist
            and str(claims.get("email", "")).casefold() not in allowed_emails
        ):
            fail(403, "account_unavailable")
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", uid):
            fail(401, "auth_required")
        return claims
    except HTTPException:
        raise
    except Exception:
        fail(401, "auth_required")


def current_user(request: Request, authorization: str = Header(default="")):
    identity = verified_identity(request, authorization)
    uid = identity["uid"]
    if uid != "local":
        row = store.get(user_path(uid)) or {}
        if row.get("deleting"):
            fail(409, "account_deleting")
        if os.getenv("EDIT_EAR_REQUIRE_TERMS", "1") == "1" and row.get("termsVersion") != TERMS_VERSION:
            fail(403, "terms_required")
    return uid


@asynccontextmanager
async def lifespan(app):
    if MODE == "cloud" or (MODE == "local" and billing_enabled()):
        import firebase_admin

        try:
            firebase_admin.get_app()
        except ValueError:
            if MODE == "local":
                firebase_admin.initialize_app(options={"projectId": "demo-editear"})
            else:
                firebase_admin.initialize_app()
    stop = threading.Event()
    worker = None
    if MODE == "local" and os.getenv("EDIT_EAR_LOCAL_WORKER", "1") == "1":
        worker = threading.Thread(
            target=local_loop, args=(stop, store, objects), daemon=True
        )
        worker.start()
    yield
    stop.set()


app = FastAPI(title="EditEar API", version="1.0", lifespan=lifespan)
app.include_router(dispatch_router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=API_ORIGINS,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Content-Range"],
    expose_headers=["Range", "Location"],
)


@app.get("/health")
def health():
    return {"status": "ok"}


class DesktopWaitlistSignup(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    locale: Literal["en", "es", "pt", "zh"]


@app.post("/v1/desktop-waitlist")
def join_desktop_waitlist(body: DesktopWaitlistSignup, request: Request):
    check_local_request(request)
    if request.headers.get("origin") and request.headers["origin"] not in API_ORIGINS:
        fail(403, "invalid_origin")
    email = body.email.strip().lower()
    local_part, _, domain = email.rpartition("@")
    if (
        len(local_part) > 64
        or not re.fullmatch(
            r"[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*",
            local_part,
        )
        or not re.fullmatch(
            r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+"
            r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?",
            domain,
        )
    ):
        fail(422, "invalid_email")
    path = f"desktopWaitlist/{hashlib.sha256(email.encode()).hexdigest()}"

    def register(transaction):
        if transaction.get(path) is None:
            transaction.set(
                path,
                {
                    "email": email,
                    "locale": body.locale,
                    "createdAt": now(),
                    "consentVersion": "desktop-waitlist-v1",
                    "launchOfferEligible": True,
                },
            )

    store.transact(register)
    return {"status": "joined"}


class TermsAcceptance(BaseModel):
    version: str = Field(max_length=32)


class AnalyticsPreference(BaseModel):
    consent: Literal["granted", "denied"]
    clientId: str | None = Field(default=None, pattern=r"^\d{1,20}\.\d{1,20}$")


class DeleteAccountConfirmation(BaseModel):
    confirmed: Literal[True]


@app.get("/v1/account")
def get_account(identity=Depends(verified_identity)):
    return account_status(store, identity["uid"])


@app.post("/v1/account/terms")
def accept_account_terms(body: TermsAcceptance, identity=Depends(verified_identity)):
    return accept_terms(store, identity["uid"], body.version)


@app.put("/v1/account/analytics")
def account_analytics(body: AnalyticsPreference, identity=Depends(verified_identity)):
    return save_analytics_consent(store, identity["uid"], body.consent, body.clientId)


@app.get("/v1/account/export")
def account_export(identity=Depends(verified_identity)):
    uid = identity["uid"]
    if uid == "local":
        fail(403, "account_unavailable")
    payload = export_records(store, objects, uid, identity.get("email"))
    from fastapi.responses import JSONResponse
    return JSONResponse(payload, headers={"Content-Disposition": 'attachment; filename="editear-account.json"', "Cache-Control": "no-store"})


@app.delete("/v1/account")
def delete_account(body: DeleteAccountConfirmation, identity=Depends(verified_identity)):
    uid = identity["uid"]
    if uid == "local":
        fail(403, "account_unavailable")
    row = store.get(user_path(uid)) or {}
    if not row.get("deleting") and time.time() - identity.get("auth_time", 0) > 900:
        fail(403, "recent_login_required")
    begin_delete(store, uid)
    if not finish_account_deletion(store, objects, uid):
        fail(503, "delete_account_pending")
    return {"status": "deleted"}


@app.get("/v1/analysis-config")
def analysis_config(uid=Depends(current_user)):
    return {
        "buildRevision": os.getenv("EDIT_EAR_BUILD_REVISION"),
        "pipelineVersion": CONFIG_VERSION,
        "modelVersions": model_versions(),
    }


@app.get("/v1/billing")
def billing_status(uid=Depends(current_user)):
    return BillingService(store).status(uid)


@app.post("/v1/billing/checkout")
def billing_checkout(
    plan: Literal["creator", "studio"] = "creator", uid=Depends(current_user)
):
    try:
        return BillingService(store).checkout(uid, plan)
    except stripe.StripeError:
        fail(502, "billing_unavailable")


@app.post("/v1/billing/portal")
def billing_portal(
    plan: Literal["creator", "studio"] | None = None, uid=Depends(current_user)
):
    try:
        return BillingService(store).portal(uid, plan)
    except stripe.StripeError:
        fail(502, "billing_unavailable")


@app.post("/v1/billing/sync")
def billing_sync(uid=Depends(current_user)):
    try:
        return BillingService(store).sync(uid)
    except stripe.StripeError:
        fail(502, "billing_unavailable")


@app.post("/v1/billing/webhook")
async def billing_webhook(request: Request, stripe_signature: str = Header(default="")):
    payload = await request.body()
    try:
        return await asyncio.to_thread(
            BillingService(store).webhook, payload, stripe_signature
        )
    except stripe.StripeError:
        fail(502, "billing_unavailable")


@app.get("/v1/episodes")
def episodes(uid=Depends(current_user)):
    return sorted(
        store.list(f"{user_path(uid)}/episodes"),
        key=lambda item: item["createdAt"],
        reverse=True,
    )


@app.post("/v1/episodes", status_code=201)
def create_episode(body: EpisodeCreate, uid=Depends(current_user)):
    name = body.name.strip()
    if not name:
        fail(422, "invalid_name")
    row = {"id": uuid4().hex, "name": name, "createdAt": now(), "nextVersion": 1}

    def create(transaction):
        account = check_account_active(transaction, uid)
        transaction.set(user_path(uid), {**account, "id": uid})
        transaction.set(episode_path(uid, row["id"]), row)

    store.transact(create)
    return row


@app.get("/v1/episodes/{episode_id}")
def episode(episode_id: Id, uid=Depends(current_user)):
    result = found(store.get(episode_path(uid, episode_id)))
    versions = store.list(f"{episode_path(uid, episode_id)}/versions")
    comparisons = store.list(f"{user_path(uid)}/comparisons")
    return {
        **result,
        "versions": sorted(versions, key=lambda row: row["versionNo"], reverse=True),
        "comparisons": sorted(
            [
                row
                for row in comparisons
                if row["episodeId"] == episode_id and not row.get("deleting")
            ],
            key=lambda row: row["createdAt"],
            reverse=True,
        ),
    }


@app.get("/v1/episodes/{episode_id}/versions")
def versions(episode_id: Id, uid=Depends(current_user)):
    return episode(episode_id, uid)["versions"]


@app.post("/v1/episodes/{episode_id}/versions", status_code=201)
def create_version(
    episode_id: Id, body: VersionCreate, request: Request, uid=Depends(current_user)
):
    if Path(body.fileName).suffix.lower() not in {".mp3", ".wav", ".m4a", ".flac"}:
        fail(422, "unsupported_format")
    version_id = body.idempotencyKey or uuid4().hex
    path = episode_path(uid, episode_id)
    created = now()
    ledger_path = f"{user_path(uid)}/usage/{now()[:10]}"
    row = {
        "id": version_id,
        "fileName": Path(body.fileName).name,
        "size": body.size,
        "uploadStatus": "uploading",
        "mediaStatus": "available",
        "createdAt": created,
        "expiresAt": (datetime.now(UTC) + timedelta(days=RETENTION_DAYS)).isoformat(),
        "durationMs": None,
        "uploadDigest": body.uploadDigest,
    }

    def create(transaction):
        check_account_active(transaction, uid)
        parent = found(transaction.get(path))
        if parent.get("deleting"):
            fail(409, "media_unavailable")
        existing = transaction.get(version_path(uid, episode_id, version_id))
        if existing:
            if existing["mediaStatus"] != "available" or existing["expiresAt"] <= now():
                fail(409, "media_unavailable")
            if any(
                existing.get(field) != row[field]
                for field in ("fileName", "size", "uploadDigest")
            ):
                fail(409, "idempotency_conflict")
            if existing["uploadStatus"] == "failed":
                fail(409, existing.get("error") or "version_frozen")
            return existing
        ledger = transaction.get(ledger_path) or {}
        uploaded_bytes = ledger.get("uploadedBytes", 0)
        limit = int(os.getenv("EDIT_EAR_DAILY_UPLOAD_BYTES", str(4 * 1024**3)))
        if uploaded_bytes + body.size > limit:
            fail(429, "upload_limit")
        row["versionNo"] = parent["nextVersion"]
        parent["nextVersion"] += 1
        transaction.set(
            ledger_path, {**ledger, "uploadedBytes": uploaded_bytes + body.size}
        )
        transaction.set(path, parent)
        transaction.set(version_path(uid, episode_id, version_id), row)
        return row

    created = store.transact(create)
    if created["uploadStatus"] == "ready":
        return {**created, "uploadUrl": None, "uploadedBytes": created["size"]}
    return upload_session(episode_id, version_id, request, uid)


@app.post("/v1/episodes/{episode_id}/versions/{version_id}/upload-session")
def upload_session(
    episode_id: Id, version_id: Id, request: Request, uid=Depends(current_user)
):
    row = found(store.get(version_path(uid, episode_id, version_id)))
    if row["mediaStatus"] != "available" or row["expiresAt"] <= now():
        fail(409, "media_unavailable")
    if row["uploadStatus"] == "ready":
        return {**row, "uploadUrl": None, "uploadedBytes": row["size"]}
    if row["uploadStatus"] != "uploading":
        fail(409, "version_frozen")
    key = f"{version_key(uid, episode_id, version_id)}/original"
    if MODE == "cloud":
        if objects.exists(key):
            return {**row, "uploadUrl": None, "uploadedBytes": objects.size(key)}
        return cloud_upload_session(row, request, uid, episode_id, version_id, key)
    uploaded = objects.size(key) if objects.exists(key) else 0
    return {
        **row,
        "uploadUrl": str(
            request.url_for(
                "upload_bytes", episode_id=episode_id, version_id=version_id
            )
        ),
        "uploadedBytes": uploaded,
    }


def cloud_upload_session(row, request, uid, episode_id, version_id, key):
    path = version_path(uid, episode_id, version_id)
    session_path = f"{path}/uploadSessions/current"
    origin = request.headers.get("origin")
    previous = store.get(session_path)
    if previous:
        offset = objects.resumable_offset(previous["uri"], row["size"])
        if offset == row["size"]:
            return {**row, "uploadUrl": None, "uploadedBytes": offset}
        if offset is not None and previous["origin"] == origin:
            return {**row, "uploadUrl": previous["uri"], "uploadedBytes": offset}
        if offset is not None:
            objects.cancel_resumable(previous["uri"])

        def clear(transaction):
            record = transaction.get(session_path)
            if record and record["id"] == previous["id"]:
                transaction.delete(session_path)

        store.transact(clear)
    record = {
        "id": uuid4().hex,
        "uri": objects.resumable(key, row["size"], origin),
        "origin": origin,
    }

    def register(transaction):
        check_account_active(transaction, uid)
        version = found(transaction.get(path))
        winner = transaction.get(session_path)
        if (
            version["uploadStatus"] != "uploading"
            or version["mediaStatus"] != "available"
            or version["expiresAt"] <= now()
        ):
            fail(409, "version_frozen")
        if winner:
            return winner
        transaction.set(session_path, record)
        return record

    try:
        winner = store.transact(register)
    except Exception:
        objects.cancel_resumable(record["uri"])
        raise
    if winner["id"] != record["id"]:
        objects.cancel_resumable(record["uri"])
    return {
        **row,
        "uploadUrl": winner["uri"],
        "uploadedBytes": objects.resumable_offset(winner["uri"], row["size"]) or 0,
    }


@app.put("/v1/episodes/{episode_id}/versions/{version_id}/upload")
async def upload_bytes(
    episode_id: Id,
    version_id: Id,
    request: Request,
    content_range: str = Header(),
    uid=Depends(current_user),
):
    if MODE != "local":
        fail(404, "not_found")
    async with local_upload_lock:
        row = found(store.get(version_path(uid, episode_id, version_id)))
        if row["mediaStatus"] != "available" or row["expiresAt"] <= now():
            fail(409, "media_unavailable")
        if row["uploadStatus"] != "uploading":
            fail(409, "version_frozen")
        path = objects.path(f"{version_key(uid, episode_id, version_id)}/original")
        path.parent.mkdir(parents=True, exist_ok=True)
        offset = path.stat().st_size if path.exists() else 0
        if content_range == f"bytes */{row['size']}":
            return Response(
                status_code=308 if offset < row["size"] else 200,
                headers={"Range": f"bytes=0-{offset-1}"} if offset else {},
            )
        match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", content_range)
        if not match:
            fail(400, "invalid_range")
        start, end, total = map(int, match.groups())
        if (
            start != offset
            or total != row["size"]
            or end >= total
            or end < start
            or end - start + 1 > 8 * 1024**2
        ):
            fail(409, "invalid_range")
        received = 0
        try:
            with path.open("ab") as stream:
                async for block in request.stream():
                    received += len(block)
                    if received > end - start + 1:
                        fail(400, "invalid_range")
                    stream.write(block)
                if received != end - start + 1:
                    fail(400, "invalid_range")
        except BaseException:
            with path.open("r+b") as stream:
                stream.truncate(offset)
            raise
        return Response(
            status_code=200 if end + 1 == total else 308,
            headers={"Range": f"bytes=0-{end}"},
        )


@app.get("/v1/episodes/{episode_id}/versions/{version_id}")
def version_detail(episode_id: Id, version_id: Id, uid=Depends(current_user)):
    return found(store.get(version_path(uid, episode_id, version_id)))


@app.get("/v1/episodes/{episode_id}/versions/{version_id}/download")
def download_version(episode_id: Id, version_id: Id, request: Request, uid=Depends(current_user)):
    version = found(store.get(version_path(uid, episode_id, version_id)))
    key = version_key(uid, episode_id, version_id) + "/original"
    if version["mediaStatus"] != "available" or version["uploadStatus"] != "ready" or version["expiresAt"] <= now() or not objects.exists(key):
        fail(410, "media_unavailable")
    return {"url": signed_media(request, key, version["fileName"])}


@app.post("/v1/episodes/{episode_id}/versions/{version_id}/complete")
async def complete(episode_id: Id, version_id: Id, uid=Depends(current_user)):
    if MODE == "local":
        async with local_upload_lock:
            return await asyncio.to_thread(freeze_upload, episode_id, version_id, uid)
    return await asyncio.to_thread(freeze_upload, episode_id, version_id, uid)


def freeze_upload(episode_id, version_id, uid):
    path = version_path(uid, episode_id, version_id)
    row = found(store.get(path))
    if row["mediaStatus"] != "available" or row["expiresAt"] <= now():
        fail(409, "media_unavailable")
    if row["uploadStatus"] == "ready":
        return row
    if row["uploadStatus"] != "uploading":
        fail(409, row.get("error") or "version_frozen")
    key = f"{version_key(uid, episode_id, version_id)}/original"
    generation = None
    if MODE == "cloud":
        metadata = objects.metadata(key)
        if metadata is None or metadata["size"] != row["size"]:
            fail(409, "upload_incomplete")
        generation = metadata["generation"]
    elif not objects.exists(key) or objects.size(key) != row["size"]:
        fail(409, "upload_incomplete")
    try:

        def verify(source):
            if row.get("uploadDigest") and upload_digest(source) != row["uploadDigest"]:
                raise AudioError("upload_mismatch")
            return probe(source)

        if MODE == "local":
            duration = verify(objects.path(key))
        else:
            with tempfile.TemporaryDirectory() as tmp:
                source = Path(tmp) / "audio"
                objects.download(key, source, generation=generation)
                duration = verify(source)
    except ObjectUnavailable:
        fail(409, "media_unavailable")
    except AudioError as exc:
        error_code = str(exc)

        def mark_failure(transaction):
            current = transaction.get(path)
            if current and current["uploadStatus"] == "uploading":
                transaction.set(
                    path, {**current, "uploadStatus": "failed", "error": error_code}
                )

        store.transact(mark_failure)
        fail(422, error_code)

    def freeze(transaction):
        check_account_active(transaction, uid)
        current = found(transaction.get(path))
        if current["mediaStatus"] != "available" or current["expiresAt"] <= now():
            fail(409, "media_unavailable")
        if current["uploadStatus"] == "ready":
            return current
        if current["uploadStatus"] != "uploading":
            fail(409, current.get("error") or "version_frozen")
        current.update(
            uploadStatus="ready", durationMs=duration, objectGeneration=generation
        )
        transaction.set(path, current)
        if MODE == "cloud":
            transaction.delete(f"{path}/uploadSessions/current")
        return current

    return store.transact(freeze)


@app.get("/v1/episodes/{episode_id}/revision-requests")
def revision_requests(episode_id: Id, uid=Depends(current_user)):
    path = episode_path(uid, episode_id)
    found(store.get(path))
    return store.list(f"{path}/revisionRequests")


@app.post("/v1/episodes/{episode_id}/revision-requests", status_code=201)
def create_revision_request(
    episode_id: Id, body: RevisionRequestCreate, uid=Depends(current_user)
):
    path = episode_path(uid, episode_id)
    text = body.text.strip()
    if not text:
        fail(422, "invalid_request")
    created = now()
    row = {
        "id": uuid4().hex,
        "text": text,
        "createdAt": created,
        "updatedAt": created,
        "sourceComparisonId": None,
    }

    def create(transaction):
        check_account_active(transaction, uid)
        parent = found(transaction.get(path))
        if parent.get("deleting"):
            fail(409, "media_unavailable")
        transaction.set(f"{path}/revisionRequests/{row['id']}", row)

    store.transact(create)
    return row


@app.patch("/v1/episodes/{episode_id}/revision-requests/{request_id}")
def update_revision_request(
    episode_id: Id,
    request_id: Id,
    body: RevisionRequestUpdate,
    uid=Depends(current_user),
):
    path = f"{episode_path(uid, episode_id)}/revisionRequests/{request_id}"
    text = body.text.strip()
    if not text:
        fail(422, "invalid_request")

    def update(transaction):
        check_account_active(transaction, uid)
        row = found(transaction.get(path))
        if row["updatedAt"] != body.expectedUpdatedAt:
            fail(409, "revision_conflict")
        row.update(text=text, updatedAt=now())
        transaction.set(path, row)
        return row

    return store.transact(update)


def estimate(uid, body):
    if body.oldVersionId == body.newVersionId:
        fail(422, "same_version")
    estimated_ms = 0
    cached = []
    for version_id in [body.oldVersionId, body.newVersionId]:
        version = found(store.get(version_path(uid, body.episodeId, version_id)))
        if (
            version["uploadStatus"] != "ready"
            or version["mediaStatus"] != "available"
            or version["expiresAt"] < now()
        ):
            fail(409, "media_unavailable")
        base = version_key(uid, body.episodeId, version_id)
        if objects.exists(f"{base}/assets/{config_key(body.language)}/manifest.json"):
            cached.append(version_id)
        else:
            estimated_ms += version["durationMs"]
    return {
        "estimatedMinutes": round(estimated_ms / 60000, 2),
        "estimatedMs": estimated_ms,
        "cachedVersionIds": cached,
    }


@app.post("/v1/comparisons/quote")
def quote(body: ComparisonQuote, uid=Depends(current_user)):
    result = estimate(uid, body)
    if billing_enabled():
        summary = billing_summary(store, uid)
        result["allowanceExceeded"] = result["estimatedMs"] > summary["remainingMs"]
    return result


def check_active_limit(transaction, uid):
    comparisons = transaction.list(f"{user_path(uid)}/comparisons")
    if sum(c["processingStatus"] in {"queued", "running"} for c in comparisons) >= int(
        os.getenv("EDIT_EAR_MAX_ACTIVE", "2")
    ):
        fail(429, "active_limit")


@app.post("/v1/comparisons", status_code=201)
def create_comparison(body: ComparisonCreate, uid=Depends(current_user)):
    path = comparison_path(uid, body.idempotencyKey)
    if len(body.revisionRequestIds) + len(body.revisionRequests) > 100 or len(
        set(body.revisionRequestIds)
    ) != len(body.revisionRequestIds):
        fail(422, "invalid_request")
    existing = store.get(path)
    if existing and existing.get("submission") == body.model_dump():
        enqueue(uid, existing)
        return existing
    estimation = estimate(uid, body)
    reservation_day = now()[:10]
    ledger_path = f"{user_path(uid)}/usage/{reservation_day}"

    def create(transaction):
        check_account_active(transaction, uid)
        existing = transaction.get(path)
        if existing:
            if existing.get("submission") != body.model_dump():
                fail(409, "idempotency_conflict")
            return existing
        parent = found(transaction.get(episode_path(uid, body.episodeId)))
        if parent.get("deleting"):
            fail(409, "media_unavailable")
        check_active_limit(transaction, uid)
        ledger = transaction.get(ledger_path) or {}
        ledger = {"comparisons": 0, "reservedMinutes": 0, **ledger}
        if ledger["comparisons"] >= int(os.getenv("EDIT_EAR_DAILY_COMPARISONS", "10")):
            fail(429, "daily_limit")
        if ledger["reservedMinutes"] + estimation["estimatedMinutes"] > int(
            os.getenv("EDIT_EAR_DAILY_MINUTES", "360")
        ):
            fail(429, "minute_limit")
        for version_id in [body.oldVersionId, body.newVersionId]:
            version = found(
                transaction.get(version_path(uid, body.episodeId, version_id))
            )
            if (
                version["uploadStatus"] != "ready"
                or version["mediaStatus"] != "available"
                or version["expiresAt"] < now()
            ):
                fail(409, "media_unavailable")
        request_definitions = []
        request_path = f"{episode_path(uid, body.episodeId)}/revisionRequests"
        for request_id in body.revisionRequestIds:
            request_definitions.append(
                found(transaction.get(f"{request_path}/{request_id}"))
            )
        new_definitions = [
            {
                "id": uuid4().hex,
                "text": text.strip(),
                "createdAt": now(),
                "updatedAt": now(),
                "sourceComparisonId": body.idempotencyKey,
            }
            for text in body.revisionRequests
            if text.strip()
        ]
        source = None
        if body.supersedesComparisonId:
            source = found(
                transaction.get(comparison_path(uid, body.supersedesComparisonId))
            )
            if source["episodeId"] != body.episodeId:
                fail(422, "invalid_comparison")
        allocation = reserve_billing(transaction, uid, estimation["estimatedMs"])
        row = {
            "id": body.idempotencyKey,
            "episodeId": body.episodeId,
            "oldVersionId": body.oldVersionId,
            "newVersionId": body.newVersionId,
            "requestedLanguage": body.language,
            "processingStatus": "queued",
            "stage": "queued",
            "progress": 0,
            "attemptId": uuid4().hex,
            "createdAt": now(),
            "reviewRevision": 0,
            "resultId": None,
            "contentLanguage": None,
            "error": None,
            "retryCount": 0,
            "quotaReservation": {
                "day": reservation_day,
                "minutes": estimation["estimatedMinutes"],
                "active": True,
            },
            "supersedesComparisonId": body.supersedesComparisonId,
            "submission": body.model_dump(),
            **estimation,
            "requestSnapshots": [
                {"id": definition["id"], "text": definition["text"]}
                for definition in [*request_definitions, *new_definitions]
            ],
        }
        apply_billing_reservation(transaction, row, allocation)
        for definition in new_definitions:
            transaction.set(f"{request_path}/{definition['id']}", definition)
        transaction.set(path, row)
        transaction.set(
            ledger_path,
            {
                **ledger,
                "comparisons": ledger["comparisons"] + 1,
                "reservedMinutes": ledger["reservedMinutes"]
                + estimation["estimatedMinutes"],
            },
        )
        return row

    row = store.transact(create)
    enqueue(uid, row)
    return row


def enqueue(uid, row):
    if MODE != "cloud" or row["processingStatus"] != "queued":
        return
    from .dispatch import enqueue_comparison

    # A scheduler also replays persisted queued rows when queue creation fails.
    try:
        enqueue_comparison(uid, row)
    except Exception:
        import logging

        logging.getLogger(__name__).exception("task enqueue failed")


def comparison(uid, comparison_id):
    row = found(store.get(comparison_path(uid, comparison_id)))
    if row.get("deleting"):
        fail(404, "not_found")
    return row


def result_for(uid, row):
    if row["processingStatus"] != "done" or not row["resultId"]:
        fail(409, "analysis_not_ready")
    return found(
        objects.get_json(
            f"{comparison_key(uid, row['id'])}/results/{row['resultId']}/result.json"
        )
    )


def review_rows(uid, row, result):
    path = comparison_path(uid, row["id"])
    overrides = {
        entry["id"]: entry
        for entry in store.list(f"{path}/reviewItems")
        if entry["resultId"] == row["resultId"]
    }
    request_overrides = {
        entry["id"]: entry
        for entry in store.list(f"{path}/requestReviews")
        if entry["resultId"] == row["resultId"]
    }
    return (
        [{**item, **overrides.get(item["id"], {})} for item in result["items"]],
        [
            {**item, **request_overrides.get(item["id"], {})}
            for item in result["requests"]
        ],
    )


@app.get("/v1/comparisons/{comparison_id}")
def get_comparison(comparison_id: Id, uid=Depends(current_user)):
    row = comparison(uid, comparison_id)
    if row["processingStatus"] == "done":
        result = result_for(uid, row)
        items, requests = review_rows(uid, row, result)
        # Retry if approval or another review write raced with this read.
        latest = comparison(uid, comparison_id)
        if (
            latest["reviewRevision"] != row["reviewRevision"]
            or latest["processingStatus"] != "done"
        ):
            fail(409, "revision_conflict")
        return {
            **row,
            "durationMs": result["durationMs"],
            "peaks": result["peaks"],
            "acousticMapping": result.get("acousticMapping", []),
            "items": items,
            "requests": requests,
        }
    return row


@app.get("/v1/comparisons/{comparison_id}/items")
def get_items(
    comparison_id: Id, offset: int = 0, limit: int = 100, uid=Depends(current_user)
):
    row = get_comparison(comparison_id, uid)
    if offset < 0 or not 1 <= limit <= 200:
        fail(422, "invalid_range")
    items = row.get("items", [])
    return {"items": items[offset : offset + limit], "total": len(items)}


@app.get("/v1/comparisons/{comparison_id}/transcript")
def get_transcript(
    comparison_id: Id,
    side: str,
    offset: int = 0,
    limit: int = 100,
    uid=Depends(current_user),
):
    row = comparison(uid, comparison_id)
    if side not in {"old", "new"} or offset < 0 or not 1 <= limit <= 500:
        fail(422, "invalid_range")
    result = result_for(uid, row)
    asset = found(objects.get_json(result["transcriptKeys"][side]))
    tokens = asset.get("transcript", asset)["tokens"]
    return {"tokens": tokens[offset : offset + limit], "total": len(tokens)}


def signed_media(request, key, filename=None):
    if MODE == "cloud":
        return objects.signed_url(key, filename=filename) if filename else objects.signed_url(key)
    from urllib.parse import urlencode
    expiry = int(datetime.now(UTC).timestamp()) + 1200
    message = f"{key}:{expiry}" + (f":{filename}" if filename else "")
    signature = hmac.new(secret, message.encode(), hashlib.sha256).hexdigest()
    query = {"key": key, "expires": expiry, "signature": signature}
    if filename:
        query["filename"] = filename
    return str(request.url_for("local_media")) + "?" + urlencode(query)


@app.get("/v1/media")
def local_media(key: str, expires: int, signature: str, filename: str | None = None):
    if MODE != "local" or expires < datetime.now(UTC).timestamp():
        fail(403, "media_unavailable")
    message = f"{key}:{expires}" + (f":{filename}" if filename else "")
    expected = hmac.new(secret, message.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, expected) or not key.endswith(("/playback.m4a", "/original")):
        fail(403, "media_unavailable")
    path = objects.path(key)
    if not path.is_file():
        fail(404, "media_unavailable")
    return FileResponse(path, media_type="audio/mp4" if key.endswith("/playback.m4a") else "application/octet-stream", filename=Path(filename).name if filename else None)


@app.post("/v1/comparisons/{comparison_id}/media-url")
def media_urls(comparison_id: Id, request: Request, uid=Depends(current_user)):
    row = comparison(uid, comparison_id)
    result = result_for(uid, row)
    urls = {}
    for side in ["old", "new"]:
        version = store.get(
            version_path(uid, row["episodeId"], row[f"{side}VersionId"])
        )
        urls[side] = (
            signed_media(request, result["playbackKeys"][side])
            if version
            and version["mediaStatus"] == "available"
            and version["expiresAt"] > now()
            else None
        )
    return urls


def verify_revision(row, body):
    if (
        row["processingStatus"] != "done"
        or row["resultId"] != body.resultId
        or row["reviewRevision"] != body.expectedRevision
    ):
        fail(409, "revision_conflict")


def patch_review(uid, comparison_id, item_id, body, requests=False):
    row = comparison(uid, comparison_id)
    result = result_for(uid, row)
    source = next(
        (
            item
            for item in result["requests" if requests else "items"]
            if item["id"] == item_id
        ),
        None,
    )
    found(source)
    values = body.model_dump(exclude={"expectedRevision"})
    if requests and not set(body.matchedItemIds).issubset(
        {item["id"] for item in result["items"]}
    ):
        fail(422, "invalid_evidence")
    path = comparison_path(uid, comparison_id)

    def update(transaction):
        check_account_active(transaction, uid)
        current = found(transaction.get(path))
        verify_revision(current, body)
        updated = {
            "id": item_id,
            **values,
            "updatedAt": now(),
            "reviewRevision": current["reviewRevision"] + 1,
        }
        current.update(
            reviewRevision=current["reviewRevision"] + 1,
            approval=None,
            reviewOutcome=None,
        )
        transaction.set(
            f"{path}/{'requestReviews' if requests else 'reviewItems'}/{item_id}",
            updated,
        )
        transaction.set(path, current)
        return {**source, **updated}

    return store.transact(update)


@app.patch("/v1/comparisons/{comparison_id}/items/{item_id}")
def patch_item(
    comparison_id: Id, item_id: str, body: ReviewPatch, uid=Depends(current_user)
):
    return patch_review(uid, comparison_id, item_id, body)


@app.patch("/v1/comparisons/{comparison_id}/requests/{request_id}")
def patch_request(
    comparison_id: Id, request_id: Id, body: RequestPatch, uid=Depends(current_user)
):
    return patch_review(uid, comparison_id, request_id, body, True)


@app.post("/v1/comparisons/{comparison_id}/retry")
def retry(comparison_id: Id, uid=Depends(current_user)):
    path = comparison_path(uid, comparison_id)
    existing = comparison(uid, comparison_id)
    estimate_input = ComparisonQuote(
        episodeId=existing["episodeId"],
        oldVersionId=existing["oldVersionId"],
        newVersionId=existing["newVersionId"],
        language=existing["requestedLanguage"],
    )
    estimation = estimate(uid, estimate_input)
    day = now()[:10]
    ledger_path = f"{user_path(uid)}/usage/{day}"

    def reset(transaction):
        check_account_active(transaction, uid)
        row = found(transaction.get(path))
        if row.get("deleting") or row["processingStatus"] not in {"failed", "canceled"}:
            fail(409, "invalid_state")
        parent = found(transaction.get(episode_path(uid, row["episodeId"])))
        if parent.get("deleting"):
            fail(409, "media_unavailable")
        check_active_limit(transaction, uid)
        for version_id in [row["oldVersionId"], row["newVersionId"]]:
            version = found(
                transaction.get(version_path(uid, row["episodeId"], version_id))
            )
            if (
                version["uploadStatus"] != "ready"
                or version["mediaStatus"] != "available"
                or version["expiresAt"] < now()
            ):
                fail(409, "media_unavailable")
        if row.get("retryCount", 0) >= int(
            os.getenv("EDIT_EAR_MAX_MANUAL_RETRIES", "5")
        ):
            fail(429, "retry_limit")
        ledger = transaction.get(ledger_path) or {
            "comparisons": 0,
            "reservedMinutes": 0,
        }
        estimate_minutes = estimation["estimatedMinutes"]
        if ledger.get("reservedMinutes", 0) + estimate_minutes > int(
            os.getenv("EDIT_EAR_DAILY_MINUTES", "360")
        ):
            fail(429, "minute_limit")
        allocation = reserve_billing(transaction, uid, estimation["estimatedMs"])
        row.update(
            processingStatus="queued",
            stage="queued",
            progress=0,
            error=None,
            attemptId=uuid4().hex,
            leaseExpiresAt="",
            dispatchCount=0,
            dispatchUntil="",
            retryCount=row.get("retryCount", 0) + 1,
            operationName=None,
            executionName=None,
            executionCancelRecorded=False,
            quotaReservation={"day": day, "minutes": estimate_minutes, "active": True},
            **estimation,
        )
        apply_billing_reservation(transaction, row, allocation)
        transaction.set(
            ledger_path,
            {
                **ledger,
                "reservedMinutes": round(
                    ledger.get("reservedMinutes", 0) + estimate_minutes, 2
                ),
            },
        )
        transaction.set(path, row)
        return row

    row = store.transact(reset)
    enqueue(uid, row)
    return row


@app.post("/v1/comparisons/{comparison_id}/cancel")
def cancel(comparison_id: Id, uid=Depends(current_user)):
    path = comparison_path(uid, comparison_id)

    def update(transaction):
        row = found(transaction.get(path))
        if row["processingStatus"] not in {"queued", "running"}:
            fail(409, "invalid_state")
        row.update(processingStatus="canceled", stage="canceled", attemptId=uuid4().hex)
        settle(transaction, uid, row)
        transaction.set(path, row)
        return row

    return store.transact(update)


def create_report(uid, comparison_id, body, outcome=None):
    row = comparison(uid, comparison_id)
    verify_revision(row, body)
    result = result_for(uid, row)
    items, requests = review_rows(uid, row, result)
    if outcome == "approved" and (
        any(i["reviewStatus"] != "confirmed" for i in items)
        or any(r["reviewStatus"] != "completed" for r in requests)
    ):
        fail(409, "review_incomplete")
    if outcome == "changes_requested" and not (
        any(i["reviewStatus"] == "issue" for i in items)
        or any(r["reviewStatus"] == "incomplete" for r in requests)
    ):
        fail(409, "review_incomplete")
    episode_row = found(store.get(episode_path(uid, row["episodeId"])))
    old = found(store.get(version_path(uid, row["episodeId"], row["oldVersionId"])))
    new = found(store.get(version_path(uid, row["episodeId"], row["newVersionId"])))
    created = now()
    prior_outcome = row.get("reviewOutcome") or row.get("approval") or {}
    reviewed_at = created if outcome else prior_outcome.get("reviewedAt")
    review_outcome = outcome or prior_outcome.get("outcome")
    text = feedback(
        episode_row,
        old,
        new,
        row,
        items,
        requests,
        body.locale,
        reviewed_at,
        review_outcome,
    )
    snapshot_id = uuid4().hex
    snapshot = {
        "id": snapshot_id,
        "resultId": row["resultId"],
        "reviewRevision": row["reviewRevision"],
        "locale": body.locale,
        "createdAt": created,
        "text": text,
    }
    objects.put_json(
        f"{comparison_key(uid, comparison_id)}/feedback/{snapshot_id}.json", snapshot
    )
    path = comparison_path(uid, comparison_id)

    def save(transaction):
        check_account_active(transaction, uid)
        current = found(transaction.get(path))
        verify_revision(current, body)
        metadata = {key: value for key, value in snapshot.items() if key != "text"}
        if outcome:
            metadata.update(
                reviewedAt=created,
                reviewerUid=uid,
                oldVersionId=old["id"],
                newVersionId=new["id"],
                outcome=outcome,
            )
            current["reviewOutcome"] = metadata
            current["approval"] = metadata if outcome == "approved" else None
            transaction.set(path, current)
        transaction.set(
            f"{path}/{'approvals' if outcome else 'feedbacks'}/{snapshot_id}", metadata
        )

    store.transact(save)
    return snapshot


@app.get("/v1/comparisons/{comparison_id}/approvals")
def approval_history(comparison_id: Id, uid=Depends(current_user)):
    comparison(uid, comparison_id)
    records = store.list(f"{comparison_path(uid, comparison_id)}/approvals")
    return sorted(records, key=lambda item: item["createdAt"], reverse=True)


@app.get("/v1/comparisons/{comparison_id}/feedback/{snapshot_id}")
def get_feedback_snapshot(
    comparison_id: Id, snapshot_id: Id, uid=Depends(current_user)
):
    comparison(uid, comparison_id)
    path = comparison_path(uid, comparison_id)
    found(
        store.get(f"{path}/feedbacks/{snapshot_id}")
        or store.get(f"{path}/approvals/{snapshot_id}")
    )
    return found(
        objects.get_json(
            f"{comparison_key(uid, comparison_id)}/feedback/{snapshot_id}.json"
        )
    )


@app.post("/v1/comparisons/{comparison_id}/feedback")
def create_feedback(comparison_id: Id, body: ReportCreate, uid=Depends(current_user)):
    return create_report(uid, comparison_id, body)


@app.post("/v1/comparisons/{comparison_id}/approvals")
def approve(comparison_id: Id, body: ApprovalCreate, uid=Depends(current_user)):
    return create_report(uid, comparison_id, body, body.outcome)


@app.delete("/v1/episodes/{episode_id}/versions/{version_id}")
def delete_version(episode_id: Id, version_id: Id, uid=Depends(current_user)):
    found(store.get(version_path(uid, episode_id, version_id)))
    try:
        delete_version_data(store, objects, uid, episode_id, version_id)
    except Exception:
        fail(503, "delete_pending")
    return {"status": "deleted"}


@app.delete("/v1/episodes/{episode_id}")
def delete_episode(episode_id: Id, uid=Depends(current_user)):
    found(store.get(episode_path(uid, episode_id)))
    try:
        delete_episode_data(store, objects, uid, episode_id)
    except Exception:
        fail(503, "delete_pending")
    return {"status": "deleted"}

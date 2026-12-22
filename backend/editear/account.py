"""Account terms, export and account deletion, including deferred media cleanup."""
import logging
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi import HTTPException
from .billing import BillingService
from .cleanup import delete_comparison_data, delete_episode_data
from .store import comparison_key, comparison_path, episode_path, now, user_path

log = logging.getLogger(__name__)
TERMS_VERSION = "2026-12-22"


def check_account_active(transaction, uid):
    row = transaction.get(user_path(uid)) or {}
    if row.get("deleting"):
        raise HTTPException(409, detail={"code": "account_deleting"})
    return row


def account_status(store, uid):
    row = store.get(user_path(uid)) or {}
    managed = uid != "local"
    return {
        "canManage": managed,
        "termsVersion": TERMS_VERSION,
        "termsAccepted": not managed or (row.get("termsVersion") == TERMS_VERSION),
        "deleting": bool(row.get("deleting")),
    }


def accept_terms(store, uid, version):
    if version != TERMS_VERSION:
        raise HTTPException(409, detail={"code": "terms_version_changed"})
    def accept(tx):
        row = check_account_active(tx, uid)
        if row.get("termsVersion") != version:
            tx.set(user_path(uid), {**row, "id": uid, "termsVersion": version, "termsAcceptedAt": now()})
    store.transact(accept)
    return account_status(store, uid)


def save_analytics_consent(store, uid, consent, client_id):
    def save(tx):
        row = check_account_active(tx, uid)
        existing = row.get("analytics") or {}
        client = client_id or existing.get("clientId") if consent == "granted" else None
        updated = {"consent": consent, "clientId": client, "updatedAt": now()}
        if existing.get("consent") != consent or existing.get("clientId") != client:
            tx.set(user_path(uid), {**row, "id": uid, "analytics": updated})
    if uid != "local":
        store.transact(save)
    return {"status": "saved"}


def export_records(store, objects, uid, email):
    row = store.get(user_path(uid)) or {}
    if row.get("deleting"):
        raise HTTPException(409, detail={"code": "account_deleting"})
    root = user_path(uid)
    episodes = []
    for episode in store.list(f"{root}/episodes"):
        path = episode_path(uid, episode["id"])
        versions = []
        for version in store.list(f"{path}/versions"):
            keys = ("id", "versionNo", "fileName", "size", "durationMs", "createdAt", "expiresAt", "uploadStatus", "mediaStatus")
            versions.append({key: version.get(key) for key in keys})
        episodes.append({"id": episode["id"], "name": episode["name"], "createdAt": episode["createdAt"], "versions": versions,
                         "revisionRequests": store.list(f"{path}/revisionRequests")})
    reviews = []
    transcripts = {}
    exported_keys = set()
    for comparison in store.list(f"{root}/comparisons"):
        cid = comparison["id"]
        path = comparison_path(uid, cid)
        record = {key: comparison.get(key) for key in ("id", "episodeId", "oldVersionId", "newVersionId", "createdAt", "finishedAt", "processingStatus", "requestedLanguage", "requestSnapshots", "reviewOutcome")}
        record["reviewItems"] = store.list(f"{path}/reviewItems")
        record["requestReviews"] = store.list(f"{path}/requestReviews")
        record["reports"] = []
        for collection in ("approvals", "feedbacks"):
            for snapshot in store.list(f"{path}/{collection}"):
                report = objects.get_json(f"{comparison_key(uid,cid)}/feedback/{snapshot['id']}.json")
                record["reports"].append(report or snapshot)
        if comparison.get("resultId"):
            result = objects.get_json(f"{comparison_key(uid,cid)}/results/{comparison['resultId']}/result.json")
            if result:
                record["changes"] = result.get("items", [])
                record["analysisSummary"] = result.get("analysisSummary")
                for side, key in result.get("transcriptKeys", {}).items():
                    ref = f"{comparison['episodeId']}:{comparison[f'{side}VersionId']}:{result.get('configKey', '')}"
                    if ref not in transcripts:
                        transcripts[ref] = objects.get_json(key)
                        exported_keys.add(key)
        reviews.append(record)
    for key in objects.transcript_keys(f"{uid}/episodes/"):
        if key not in exported_keys:
            parts = key.split("/")
            ref = f"{parts[2]}:{parts[4]}:{parts[6]}"
            transcripts[ref] = objects.get_json(key)
    return {"exportedAt": now(), "account": {"email": email, "termsVersion": row.get("termsVersion"), "termsAcceptedAt": row.get("termsAcceptedAt"), "analyticsConsent": (row.get("analytics") or {}).get("consent")},
            "episodes": episodes, "reviews": reviews, "transcripts": transcripts, "billing": BillingService(store).status(uid)}


def begin_delete(store, uid):
    def mark(tx):
        row = tx.get(user_path(uid)) or {}
        if not row.get("deleting"):
            tx.set(user_path(uid), {**row, "id": uid, "deleting": True, "deleteRequestedAt": now(), "deleteState": "pending", "analytics": {"consent": "denied", "clientId": None}})
    store.transact(mark)


def finish_account_deletion(store, objects, uid):
    """Retryable cleanup; leave a minimal tombstone for the late-worker recheck."""
    path = user_path(uid)
    lease = uuid4().hex
    def claim(tx):
        row = tx.get(path) or {}
        if not row.get("deleting") or row.get("deleteState") == "done" or row.get("deleteLeaseUntil", "") > now():
            return False
        tx.set(path, {**row, "deleteLease": lease, "deleteLeaseUntil": (datetime.now(UTC) + timedelta(minutes=6)).isoformat()})
        return True
    if not store.transact(claim):
        return (store.get(path) or {}).get("deleteState") == "done"
    try:
        BillingService(store).close_account(uid)
        for episode in store.list(f"{path}/episodes"):
            delete_episode_data(store, objects, uid, episode["id"])
        for comparison in store.list(f"{path}/comparisons"):
            delete_comparison_data(store, objects, uid, comparison["id"])
        objects.delete_prefix(uid + "/")
        # Keep billing metadata until Auth removal succeeds, so cleaning can resume safely.
        from firebase_admin import auth
        try:
            auth.delete_user(uid)
        except auth.UserNotFoundError:
            pass
        store.purge_children(path)
        store.set(path, {"id": uid, "deleting": True, "deleteState": "done", "deleteRecheckAt": (datetime.now(UTC) + timedelta(hours=2)).isoformat()})
        return True
    except Exception:
        log.exception("account cleanup will be retried")
        def release(tx):
            row = tx.get(path) or {}
            if row.get("deleteLease") == lease:
                tx.set(path, {**row, "deleteLeaseUntil": ""})
        store.transact(release)
        return False


def recover_account_deletion(store, objects, user):
    uid = user["id"]
    if user.get("deleteState") != "done":
        finish_account_deletion(store, objects, uid)
    elif user.get("deleteRecheckAt", "") <= now():
        objects.delete_prefix(uid + "/")
        store.purge_children(user_path(uid))
        store.transact(lambda tx: tx.delete(user_path(uid)))

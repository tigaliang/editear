"""Idempotent private-data cleanup shared by API mutations and recovery."""
import logging
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from .settings import MODE
from .quota import settle
from .store import (
    comparison_key,
    comparison_path,
    episode_path,
    now,
    user_path,
    version_key,
    version_path,
)

log = logging.getLogger(__name__)


def revoke_upload(store, objects, version_document):
    if MODE != "cloud":
        return
    path = f"{version_document}/uploadSessions/current"
    record = store.get(path)
    if not record:
        return
    objects.cancel_resumable(record["uri"])

    def clear(transaction):
        latest = transaction.get(path)
        if latest and latest["id"] == record["id"]:
            transaction.delete(path)

    store.transact(clear)


def delete_comparison_data(store, objects, uid, comparison_id):
    path = comparison_path(uid, comparison_id)

    def mark(transaction):
        row = transaction.get(path)
        if row:
            settle(transaction, uid, row)
            transaction.set(
                path,
                {
                    **row,
                    "deleting": True,
                    "processingStatus": "canceled",
                    "resultId": None,
                    "attemptId": uuid4().hex,
                },
            )

    store.transact(mark)
    for collection in ["reviewItems", "requestReviews", "approvals", "feedbacks"]:
        for doc in store.list(f"{path}/{collection}"):
            store.transact(lambda tx: tx.delete(f"{path}/{collection}/{doc['id']}"))
    objects.delete_prefix(comparison_key(uid, comparison_id) + "/")
    store.transact(lambda tx: tx.delete(path))


def delete_version_data(store, objects, uid, episode_id, version_id):
    path = version_path(uid, episode_id, version_id)

    def mark(transaction):
        row = transaction.get(path)
        if not row:
            return False
        transaction.set(
            path,
            {
                **row,
                "mediaStatus": "deleted",
                "uploadStatus": "failed",
                "fileName": "",
                "uploadDigest": None,
                "chargedAnalysisConfigs": [],
                "cleanupState": "pending",
            },
        )
        return True

    if not store.transact(mark):
        return
    revoke_upload(store, objects, path)
    for lease in store.list(f"{path}/assetLeases"):
        store.transact(lambda tx: tx.delete(f"{path}/assetLeases/{lease['id']}"))
    comparisons = [
        c
        for c in store.list(f"{user_path(uid)}/comparisons")
        if c["episodeId"] == episode_id
    ]
    affected = [
        c for c in comparisons if version_id in {c["oldVersionId"], c["newVersionId"]}
    ]
    affected_ids = {c["id"] for c in affected}

    def remember(transaction):
        row = transaction.get(path)
        if row:
            ids = sorted(set(row.get("cleanupComparisonIds", [])) | affected_ids)
            transaction.set(path, {**row, "cleanupComparisonIds": ids})
            return set(ids)
        return affected_ids

    affected_ids = store.transact(remember)
    remaining = [
        c for c in comparisons if c["id"] not in affected_ids and not c.get("deleting")
    ]
    definition_path = f"{episode_path(uid, episode_id)}/revisionRequests"
    for comparison_id in affected_ids:
        delete_comparison_data(store, objects, uid, comparison_id)
    for definition in store.list(definition_path):
        if definition.get("sourceComparisonId") in affected_ids:
            survivor = next(
                (
                    comp
                    for comp in remaining
                    if any(
                        r["id"] == definition["id"] for r in comp["requestSnapshots"]
                    )
                ),
                None,
            )
            if survivor:
                store.set(
                    f"{definition_path}/{definition['id']}",
                    {**definition, "sourceComparisonId": survivor["id"]},
                )
            else:
                store.transact(
                    lambda tx: tx.delete(f"{definition_path}/{definition['id']}")
                )
    version_prefix = version_key(uid, episode_id, version_id) + "/"
    objects.delete_prefix(version_prefix)
    remember_cleanup(
        store,
        uid,
        [version_prefix, *[comparison_key(uid, c) + "/" for c in affected_ids]],
    )

    def finish(transaction):
        row = transaction.get(path)
        if row and row["mediaStatus"] == "deleted":
            transaction.set(
                path, {**row, "cleanupState": "done", "cleanupComparisonIds": []}
            )

    store.transact(finish)


def delete_episode_data(store, objects, uid, episode_id):
    path = episode_path(uid, episode_id)

    def mark(transaction):
        row = transaction.get(path)
        if not row:
            return False
        transaction.set(path, {**row, "deleting": True})
        return True

    if not store.transact(mark):
        return
    # Version cleanup fences workers and cancels outstanding upload sessions.
    for version in store.list(f"{path}/versions"):
        delete_version_data(store, objects, uid, episode_id, version["id"])
        store.transact(
            lambda tx: tx.delete(version_path(uid, episode_id, version["id"]))
        )
    for comparison in store.list(f"{user_path(uid)}/comparisons"):
        if comparison["episodeId"] == episode_id:
            delete_comparison_data(store, objects, uid, comparison["id"])
    for definition in store.list(f"{path}/revisionRequests"):
        store.transact(
            lambda tx: tx.delete(f"{path}/revisionRequests/{definition['id']}")
        )
    store.transact(lambda tx: tx.delete(path))


def expire_version(store, objects, uid, episode_id, version_id):
    path = version_path(uid, episode_id, version_id)

    def mark(transaction):
        row = transaction.get(path)
        if not row or row["mediaStatus"] == "deleted":
            return False
        if row["mediaStatus"] == "available" and row["expiresAt"] >= now():
            return False
        if row["mediaStatus"] == "expired" and row.get("cleanupState") == "done":
            return False
        transaction.set(
            path, {**row, "mediaStatus": "expired", "cleanupState": "pending"}
        )
        return True

    if not store.transact(mark):
        return
    revoke_upload(store, objects, path)
    base = version_key(uid, episode_id, version_id)
    objects.delete_prefix(base + "/original")
    objects.delete_media_assets(base + "/assets/")
    remember_cleanup(store, uid, [base + "/original"], [base + "/assets/"])

    def finish(transaction):
        row = transaction.get(path)
        if row and row["mediaStatus"] == "expired":
            transaction.set(path, {**row, "cleanupState": "done"})

    store.transact(finish)


def remember_cleanup(store, uid, prefixes, media_prefixes=None):
    if not prefixes and not media_prefixes:
        return
    record = {
        "id": uuid4().hex,
        "prefixes": prefixes,
        "mediaPrefixes": media_prefixes or [],
        "recheckAt": (datetime.now(UTC) + timedelta(hours=2)).isoformat(),
    }
    store.set(f"{user_path(uid)}/deletions/{record['id']}", record)


def recover_cleanup(store, objects):
    for user in store.list("users"):
        if user.get("deleting"):
            try:
                from .account import recover_account_deletion
                recover_account_deletion(store, objects, user)
            except Exception:
                log.warning("account deletion recheck pending", exc_info=True)
            continue
        uid = user["id"]
        for record in store.list(f"{user_path(uid)}/deletions"):
            if record["recheckAt"] <= now():
                try:
                    for prefix in record["prefixes"]:
                        objects.delete_prefix(prefix)
                    for prefix in record.get("mediaPrefixes", []):
                        objects.delete_media_assets(prefix)
                    store.transact(
                        lambda tx: tx.delete(
                            f"{user_path(uid)}/deletions/{record['id']}"
                        )
                    )
                except Exception:
                    log.warning("deletion recheck pending")
        for episode in store.list(f"{user_path(uid)}/episodes"):
            episode_id = episode["id"]
            if episode.get("deleting"):
                try:
                    delete_episode_data(store, objects, uid, episode_id)
                except Exception:
                    log.warning("episode cleanup pending")
                continue
            for version in store.list(f"{episode_path(uid,episode_id)}/versions"):
                try:
                    if (
                        version["mediaStatus"] == "deleted"
                        and version.get("cleanupState") != "done"
                    ):
                        delete_version_data(
                            store, objects, uid, episode_id, version["id"]
                        )
                    elif (
                        version["expiresAt"] < now()
                        or version["mediaStatus"] == "expired"
                    ):
                        expire_version(store, objects, uid, episode_id, version["id"])
                except Exception:
                    log.warning("version cleanup pending")

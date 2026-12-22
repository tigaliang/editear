"""Durable comparison execution, checkpointed STT, and attempt-fenced publishing."""
import logging
import os
import tempfile
import threading
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import numpy as np

from .audio import AudioError, decode, digest, peaks
from .alignment import AlignmentError, LocalCTC, configuration
from .acoustic import activity_regions, fine_acoustic_map, fine_signatures, signatures
from .diff import compare, match_requests
from .settings import LANGUAGES, MODEL, CONFIG_VERSION, MODE
from .quota import settle
from .slots import release_slot
from .store import (
    ObjectUnavailable,
    adapters,
    comparison_key,
    comparison_path,
    now,
    user_path,
    version_key,
    version_path,
)
from .transcription import (
    OpenRouter,
    TranscriptionError,
    config_key,
    model_versions,
    transcribe,
)
from .verification import verification_candidates, verify_items

log = logging.getLogger(__name__)
LEASE_SECONDS = 300


class Stopped(Exception):
    pass


def claim(store, uid, comparison_id, attempt):
    path = comparison_path(uid, comparison_id)
    execution = uuid4().hex

    def update(transaction):
        if (transaction.get(user_path(uid)) or {}).get("deleting"):
            return None
        row = transaction.get(path)
        if (
            not row
            or row["attemptId"] != attempt
            or row["processingStatus"] not in {"queued", "running"}
        ):
            return None
        if (
            row["processingStatus"] == "running"
            and row.get("leaseExpiresAt", "") > now()
        ):
            return None
        row.update(
            processingStatus="running",
            executionId=execution,
            stage="preparing",
            leaseExpiresAt=(
                datetime.now(UTC) + timedelta(seconds=LEASE_SECONDS)
            ).isoformat(),
        )
        transaction.set(path, row)
        return row

    return store.transact(update)


def process(uid, comparison_id, attempt, store=None, objects=None):
    if store is None:
        store, objects = adapters()
    row = claim(store, uid, comparison_id, attempt)
    if not row:
        return
    path = comparison_path(uid, comparison_id)
    execution = row["executionId"]
    engine = None
    active_asset = None
    finished = threading.Event()
    mutation_lock = threading.RLock()

    def mutate(*, completed_asset=None, **values):
        def change(transaction):
            if (transaction.get(user_path(uid)) or {}).get("deleting"):
                return False
            lease_path = active_asset
            current = transaction.get(path)
            if (
                not current
                or current["attemptId"] != attempt
                or current.get("executionId") != execution
                or current["processingStatus"] != "running"
            ):
                raise Stopped()
            version_ids = (row["oldVersionId"], row["newVersionId"])
            version_rows = {
                version_id: transaction.get(
                    version_path(uid, row["episodeId"], version_id)
                )
                for version_id in version_ids
            }
            if any(
                not v or v["mediaStatus"] != "available" or v["expiresAt"] < now()
                for v in version_rows.values()
            ):
                current.update(
                    processingStatus="failed",
                    stage="failed",
                    error="media_unavailable",
                    finishedAt=now(),
                )
                settle(transaction, uid, current)
                transaction.set(path, current)
                return False
            expiry = (datetime.now(UTC) + timedelta(seconds=LEASE_SECONDS)).isoformat()
            lease = transaction.get(lease_path) if lease_path else None
            if lease_path and (not lease or lease.get("owner") != execution):
                raise Stopped()
            if completed_asset:
                version_id, configuration_key, minutes = completed_asset
                version = version_rows[version_id]
                charged = version.get("chargedAnalysisConfigs", [])
                if configuration_key not in charged:
                    reservation = current["quotaReservation"]
                    reservation["processedMinutes"] = (
                        reservation.get("processedMinutes", 0) + minutes
                    )
                    if "billing" in reservation:
                        reservation["billing"]["processedMs"] += round(minutes * 60_000)
                    version["chargedAnalysisConfigs"] = [*charged, configuration_key]
                    transaction.set(
                        version_path(uid, row["episodeId"], version_id), version
                    )
            current.update(values, leaseExpiresAt=expiry)
            if values.get("processingStatus") in {"done", "failed"}:
                settle(transaction, uid, current)
            transaction.set(path, current)
            if lease_path:
                transaction.set(lease_path, {**lease, "expiresAt": expiry})
            return True

        with mutation_lock:
            if not store.transact(change):
                raise Stopped()

    def heartbeat():
        while not finished.wait(30):
            try:
                mutate()
            except Stopped:
                return
            except Exception:
                log.warning("lease heartbeat failed", exc_info=True)

    heartbeat_thread = threading.Thread(target=heartbeat, daemon=True)
    heartbeat_thread.start()

    def get_assets(version_id, language, offset):
        nonlocal engine, active_asset
        episode_id = row["episodeId"]
        version = store.get(version_path(uid, episode_id, version_id))
        if (
            not version
            or version["uploadStatus"] != "ready"
            or version["mediaStatus"] != "available"
        ):
            raise AudioError("media_unavailable")
        base = version_key(uid, episode_id, version_id)
        cache = f"{base}/assets/{config_key(language)}"
        lease_path = f"{version_path(uid, episode_id, version_id)}/assetLeases/{config_key(language)}"

        def acquire(transaction):
            lease = transaction.get(lease_path)
            if lease and lease["expiresAt"] > now() and lease["owner"] != execution:
                return False
            transaction.set(
                lease_path,
                {
                    "id": config_key(language),
                    "owner": execution,
                    "expiresAt": (
                        datetime.now(UTC) + timedelta(seconds=LEASE_SECONDS)
                    ).isoformat(),
                },
            )
            return True

        def release(transaction):
            lease = transaction.get(lease_path)
            if lease and lease["owner"] == execution:
                transaction.delete(lease_path)

        while True:
            mutate(stage="preparing", progress=offset)
            cached = objects.get_json(f"{cache}/manifest.json")
            if cached:
                mutate(stage="transcribing", progress=offset + 42)
                return cached
            with mutation_lock:
                if store.transact(acquire):
                    active_asset = lease_path
                    break
            time.sleep(2)

        try:
            return build_assets(version, base, cache, language, offset)
        finally:
            with mutation_lock:
                active_asset = None
                store.transact(release)
            latest = store.get(version_path(uid, episode_id, version_id))
            if not latest or latest["mediaStatus"] == "deleted":
                objects.delete_prefix(base + "/")
            elif latest["mediaStatus"] == "expired":
                objects.delete_media_assets(base + "/assets/")
                objects.delete_prefix(base + "/original")

    def build_assets(version, base, cache, language, offset):
        nonlocal engine
        cached = objects.get_json(f"{cache}/manifest.json")
        if cached:
            return cached
        mutate(stage="preparing", progress=offset)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source, pcm, playback = (
                root / "original",
                root / "analysis.pcm",
                root / "playback.m4a",
            )
            generation = version.get("objectGeneration")
            try:
                if generation:
                    objects.download(f"{base}/original", source, generation=generation)
                else:
                    objects.download(f"{base}/original", source)
            except ObjectUnavailable:
                raise AudioError("media_unavailable") from None
            duration = decode(source, pcm, playback)
            sha256 = digest(source)
            samples = np.memmap(pcm, dtype="<i2", mode="r")
            waveform = peaks(samples, min(43200, max(160, (duration + 249) // 250)))
            acoustic_features = signatures(samples)
            fine_path = root / "fine-acoustic.npz"
            np.savez_compressed(fine_path, features=fine_signatures(samples))
            activity = activity_regions(samples)
            mutate(stage="transcribing", progress=offset + 5)
            if engine is None:
                engine = OpenRouter()

            def save_chunk(number, chunk):
                mutate()
                objects.put_json(f"{cache}/chunks/{number}.json", chunk)

            transcript = transcribe(
                samples,
                language,
                engine,
                lambda number: objects.get_json(f"{cache}/chunks/{number}.json"),
                save_chunk,
                lambda fraction: mutate(
                    stage="transcribing", progress=round(offset + 5 + 33 * fraction)
                ),
            )
            mutate(stage="preparing", progress=offset + 40)
            objects.upload(f"{cache}/playback.m4a", playback)
            objects.upload(f"{cache}/fine-acoustic.npz", fine_path)
            mutate()
            asset = {
                "durationMs": duration,
                "sha256": sha256,
                "peaks": waveform,
                "signatures": acoustic_features,
                "fineAcousticKey": f"{cache}/fine-acoustic.npz",
                "activity": activity,
                "transcript": transcript,
                "playbackKey": f"{cache}/playback.m4a",
            }
            objects.put_json(f"{cache}/transcript.json", transcript)
            mutate(
                completed_asset=(version["id"], config_key(language), duration / 60000)
            )
            objects.put_json(f"{cache}/manifest.json", asset)
            return asset

    def previous_result(language):
        for previous in store.list(f"{user_path(uid)}/comparisons"):
            if (
                previous["id"] != comparison_id
                and previous["processingStatus"] == "done"
                and previous["oldVersionId"] == row["oldVersionId"]
                and previous["newVersionId"] == row["newVersionId"]
                and previous["requestedLanguage"] == language
            ):
                result = objects.get_json(
                    f"{comparison_key(uid, previous['id'])}/results/{previous['resultId']}/result.json"
                )
                if (
                    result
                    and result.get("configKey") == config_key(language)
                    and result.get("buildRevision")
                    == os.getenv("EDIT_EAR_BUILD_REVISION")
                ):
                    return result, previous["id"]
        return None, None

    try:
        requested = row["requestedLanguage"]
        result, reused_from = previous_result(requested)
        if result:
            mutate(stage="comparing", progress=91)
            result["requests"] = match_requests(
                row["requestSnapshots"], result["items"]
            )
            language = result["contentLanguage"]
            summary = result["analysisSummary"]
        else:
            old = get_assets(row["oldVersionId"], requested, 2)
            language = old["transcript"]["language"]
            new = get_assets(row["newVersionId"], requested, 46)
            if language not in LANGUAGES or (
                requested == "auto" and language != new["transcript"]["language"]
            ):
                raise TranscriptionError("language_unresolved")
            mutate(stage="comparing", progress=91)
            with tempfile.TemporaryDirectory() as temp:

                def fine_features(asset, name):
                    path = Path(temp) / name
                    objects.download(asset["fineAcousticKey"], path)
                    with np.load(path, allow_pickle=False) as compressed:
                        return compressed["features"]

                mapping = fine_acoustic_map(
                    fine_features(old, "old.npz"), fine_features(new, "new.npz")
                )
            items = compare(
                old["transcript"],
                new["transcript"],
                old["durationMs"],
                new["durationMs"],
                language,
                old["signatures"],
                new["signatures"],
                old["sha256"] == new["sha256"],
                old.get("activity"),
                new.get("activity"),
                mapping,
            )
            durations = {"old": old["durationMs"], "new": new["durationMs"]}
            playback = {"old": old["playbackKey"], "new": new["playbackKey"]}
            limit = int(os.getenv("EDIT_EAR_MAX_VERIFICATION_REGIONS", "12"))
            verification = []
            candidates, _ = verification_candidates(items, limit)
            if candidates:
                mutate(stage="verifying", progress=93)
                try:
                    if engine is None:
                        engine = OpenRouter()
                    with tempfile.TemporaryDirectory() as temp:
                        paths = {}
                        for side in ("old", "new"):
                            target = Path(temp) / f"{side}.m4a"
                            objects.download(playback[side], target)
                            paths[side] = target
                        aligner = None
                        try:
                            if configuration(objects).get(language):
                                aligner = LocalCTC(language, objects)
                        except AlignmentError:
                            for candidate in candidates:
                                if any(
                                    candidate[side]["precision"] == "segment"
                                    for side in ("oldSpan", "newSpan")
                                ):
                                    candidate["evidence"].append(
                                        "ctc_alignment_uncertain"
                                    )
                        try:
                            verification = verify_items(
                                items,
                                engine,
                                paths,
                                durations,
                                language,
                                lambda: mutate(stage="verifying", progress=94),
                                limit,
                                aligner,
                            )
                        finally:
                            if aligner:
                                aligner.close()
                except (TranscriptionError, AudioError):
                    for candidate in candidates:
                        candidate["evidence"].append("local_verification_unavailable")
                        candidate["confidence"] = "low"
            requests = match_requests(row["requestSnapshots"], items)
            summary = {
                "changes": sum(i["kind"] is not None for i in items),
                "uncertainRegions": sum(
                    i["evidenceClass"] == "uncertain" for i in items
                ),
                "highRisk": sum(i["severity"] == "high" for i in items),
                "reliableSpeechCoverage": 1.0
                if old["sha256"] == new["sha256"]
                else None,
                "identical": old["sha256"] == new["sha256"],
            }
            result = {
                "schemaVersion": 2,
                "contentLanguage": language,
                "configVersion": CONFIG_VERSION,
                "configKey": config_key(requested),
                "buildRevision": os.getenv("EDIT_EAR_BUILD_REVISION"),
                "model": MODEL,
                "durationMs": durations,
                "peaks": {"old": old["peaks"], "new": new["peaks"]},
                "playbackKeys": playback,
                "transcriptKeys": {
                    side: key.replace("playback.m4a", "transcript.json")
                    for side, key in playback.items()
                },
                "items": items,
                "requests": requests,
                "analysisSummary": summary,
                "acousticMapping": mapping,
                "verification": verification,
            }
        usage = getattr(engine, "usage", []) if engine else []
        costs = [(entry.get("usage") or {}).get("cost") for entry in usage]
        attempts = getattr(engine, "attempts", 0) if engine else 0
        unreconciled = max(0, attempts - len(usage))
        known_cost = sum(cost for cost in costs if isinstance(cost, (int, float)))
        usage_summary = {
            "calls": len(usage),
            "attempts": attempts,
            "unreconciledAttempts": unreconciled,
            "audioSeconds": sum(entry["audioSeconds"] for entry in usage),
            "knownCost": known_cost,
            "cost": known_cost
            if not unreconciled
            and all(isinstance(cost, (int, float)) for cost in costs)
            else None,
        }
        result["modelUsageSummary"] = usage_summary
        result["reusedFromComparisonId"] = reused_from
        result_id = execution
        result_key = f"{comparison_key(uid, comparison_id)}/results/{result_id}"
        objects.put_json(f"{result_key}/result.json", result)
        objects.put_json(f"{result_key}/model-usage.json", usage)
        mutate(stage="publishing", progress=97)
        mutate(
            processingStatus="done",
            stage="done",
            progress=100,
            resultId=result_id,
            reusedFromComparisonId=reused_from,
            contentLanguage=language,
            analysisSummary=summary,
            modelUsageSummary=usage_summary,
            analysisConfigVersion=CONFIG_VERSION,
            modelVersions=model_versions(),
            buildRevision=os.getenv("EDIT_EAR_BUILD_REVISION"),
            finishedAt=now(),
            error=None,
        )
    except Stopped:
        return
    except (AudioError, TranscriptionError) as exc:
        try:
            mutate(
                processingStatus="failed",
                stage="failed",
                error=str(exc),
                finishedAt=now(),
            )
        except Stopped:
            pass
    except Exception:
        log.exception("comparison execution failed")
        try:
            mutate(
                processingStatus="failed",
                stage="failed",
                error="analysis_failed",
                finishedAt=now(),
            )
        except Stopped:
            pass
    finally:
        finished.set()
        heartbeat_thread.join(timeout=2)
        if engine:
            engine.close()
        latest = store.get(path)
        try:
            if not latest or latest.get("resultId") != execution:
                objects.delete_prefix(
                    f"{comparison_key(uid, comparison_id)}/results/{execution}/"
                )
                if latest and not latest.get("deleting") and engine:
                    objects.put_json(
                        f"{comparison_key(uid, comparison_id)}/attempts/{attempt}/usage.json",
                        {
                            "calls": getattr(engine, "usage", []),
                            "attempts": getattr(engine, "attempts", 0),
                        },
                    )
        finally:
            if MODE == "cloud":
                release_slot(store, uid, comparison_id, attempt)


def pending(store):
    for user in store.list("users"):
        if user.get("deleting"):
            continue
        uid = user["id"]
        for row in store.list(f"{user_path(uid)}/comparisons"):
            if row["processingStatus"] == "queued" or (
                row["processingStatus"] == "running"
                and row.get("leaseExpiresAt", "") < now()
            ):
                yield uid, row


def local_loop(stop, store, objects):
    last_cleanup = 0
    while not stop.is_set():
        try:
            if time.monotonic() - last_cleanup > 60:
                from .dispatch import expire_media

                expire_media(store, objects)
                last_cleanup = time.monotonic()
            for uid, row in pending(store):
                if stop.is_set():
                    return
                process(uid, row["id"], row["attemptId"], store, objects)
        except Exception:
            log.exception("local recovery iteration failed")
        stop.wait(1)


if __name__ == "__main__":
    process(
        os.environ["COMPARISON_UID"],
        os.environ["COMPARISON_ID"],
        os.environ["ATTEMPT_ID"],
    )

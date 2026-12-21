#!/usr/bin/env python3
"""Run authorized sample pairs through the actual EditEar API and save evidence for manual grading."""
import argparse
import hashlib
import json
import os
import tempfile
import time
from pathlib import Path
from uuid import uuid4

import httpx


def upload(client, episode, path):
    size = path.stat().st_size
    digest = hashlib.sha256()
    content_hash = hashlib.sha256()
    with path.open("rb") as source:
        while block := source.read(4 * 1024 * 1024):
            digest.update(hashlib.sha256(block).digest())
            content_hash.update(block)
    session = client.post(
        f"/episodes/{episode}/versions",
        json={
            "fileName": path.name,
            "size": size,
            "idempotencyKey": uuid4().hex,
            "uploadDigest": digest.hexdigest(),
        },
    )
    session.raise_for_status()
    version = session.json()
    offset = version["uploadedBytes"]
    with path.open("rb") as file:
        while offset < size:
            file.seek(offset)
            block = file.read(4 * 1024 * 1024)
            end = offset + len(block)
            response = httpx.put(
                version["uploadUrl"],
                content=block,
                headers={"Content-Range": f"bytes {offset}-{end-1}/{size}"},
                timeout=90,
            )
            if response.status_code not in {200, 201, 308}:
                raise RuntimeError(f"upload status {response.status_code}")
            range_value = response.headers.get("Range")
            received = (
                (int(range_value.rsplit("-", 1)[-1]) + 1 if range_value else 0)
                if response.status_code == 308
                else size
            )
            if received <= offset or received > size:
                raise RuntimeError("invalid upload progress")
            offset = received
    response = client.post(f"/episodes/{episode}/versions/{version['id']}/complete")
    response.raise_for_status()
    return version["id"], content_hash.hexdigest()


def compare(client, episode, old, new, language):
    comparison = uuid4().hex
    response = client.post(
        "/comparisons",
        json={
            "episodeId": episode,
            "oldVersionId": old,
            "newVersionId": new,
            "language": language,
            "revisionRequests": [],
            "idempotencyKey": comparison,
        },
    )
    response.raise_for_status()
    started = time.monotonic()
    while time.monotonic() - started < 7200:
        response = client.get(f"/comparisons/{comparison}")
        response.raise_for_status()
        result = response.json()
        if result["processingStatus"] in {"done", "failed", "canceled"}:
            return result
        time.sleep(3)
    raise TimeoutError("comparison processing timeout")


def run_sample(client, sample, root):
    episode = client.post("/episodes", json={"name": f"Evaluation {sample['id']}"})
    episode.raise_for_status()
    episode_id = episode.json()["id"]
    old, old_hash = upload(client, episode_id, root / sample["oldAudio"])
    new, new_hash = upload(client, episode_id, root / sample["newAudio"])
    started = time.monotonic()
    data = compare(client, episode_id, old, new, "auto")
    automatic = (
        data.get("contentLanguage") if data["processingStatus"] == "done" else None
    )
    auto_error = data.get("error")
    if automatic != sample["language"] and (
        automatic or auto_error == "language_unresolved"
    ):
        # Independently assess the documented manual-language recovery path.
        data = compare(client, episode_id, old, new, sample["language"])
    return {
        **sample,
        "comparisonId": data["id"],
        "audioSha256": {"old": old_hash, "new": new_hash},
        "detections": data.get("items", []),
        "autoDetectedLanguage": automatic,
        "autoError": auto_error,
        "analysisError": data.get("error")
        or (None if data["processingStatus"] == "done" else data["processingStatus"]),
        "oldDurationMs": data.get("durationMs", {}).get("old"),
        "newDurationMs": data.get("durationMs", {}).get("new"),
        "analysisSeconds": round(time.monotonic() - started, 2),
        "analysisConfigVersion": data.get("analysisConfigVersion"),
        "modelVersions": data.get("modelVersions"),
        "buildRevision": data.get("buildRevision"),
    }


def audio_hashes(sample, root):
    hashes = {}
    for side in ("old", "new"):
        with (root / sample[f"{side}Audio"]).open("rb") as source:
            hashes[side] = hashlib.file_digest(source, "sha256").hexdigest()
    return hashes


def matches_config(sample, config):
    return (
        sample.get("buildRevision") == config["buildRevision"]
        and sample.get("analysisConfigVersion") == config["pipelineVersion"]
        and sample.get("modelVersions") == config["modelVersions"]
    )


def save_results(path, data):
    # A partial write must never destroy completed samples that consumed model usage.
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as output:
        temporary = Path(output.name)
        try:
            json.dump(data, output, ensure_ascii=False, indent=2)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
        except BaseException:
            temporary.unlink(missing_ok=True)
            raise
    temporary.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--api", default="http://127.0.0.1:8000/v1")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--language", choices=["en", "es", "pt", "zh"])
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    data = json.loads(args.manifest.read_text())
    previous = {}
    if args.resume and args.output.exists():
        previous = {
            sample["id"]: sample
            for sample in json.loads(args.output.read_text())["samples"]
        }
    token = os.getenv("EDIT_EAR_EVAL_ID_TOKEN")
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    with httpx.Client(
        base_url=args.api.rstrip("/"), headers=headers, timeout=120
    ) as client:
        response = client.get("/analysis-config")
        response.raise_for_status()
        config = response.json()
        samples = list(data["samples"])
        pending = []
        for index, sample in enumerate(samples):
            cached = previous.get(sample["id"])
            selected = not args.language or sample["language"] == args.language
            if not selected and not cached:
                continue
            hashes = audio_hashes(sample, args.manifest.parent)
            if (
                cached
                and cached.get("comparisonId")
                and not cached.get("analysisError")
                and cached.get("audioSha256") == hashes
                and matches_config(cached, config)
                and all(
                    cached.get(key) == sample.get(key)
                    for key in (
                        "oldAudio",
                        "newAudio",
                        "language",
                        "group",
                        "groundTruth",
                    )
                )
            ):
                samples[index] = cached
            elif selected:
                pending.append((index, sample, hashes))
        data["samples"] = samples
        for index, sample, hashes in pending:
            samples[index] = run_sample(client, sample, args.manifest.parent)
            if (
                not samples[index]["analysisError"]
                and samples[index]["audioSha256"] != hashes
            ):
                samples[index]["analysisError"] = "audio_changed_during_evaluation"
            if not samples[index]["analysisError"] and not matches_config(
                samples[index], config
            ):
                samples[index]["analysisError"] = "worker_configuration_mismatch"
            save_results(args.output, data)
        if not pending:
            save_results(args.output, data)


if __name__ == "__main__":
    main()

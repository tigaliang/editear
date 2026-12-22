import tempfile
import os

os.environ["EDIT_EAR_LOCAL_WORKER"] = "0"
os.environ["EDIT_EAR_MODE"] = "local"
os.environ["EDIT_EAR_DATA"] = tempfile.mkdtemp(prefix="editear-tests-")

import io
import wave
from uuid import uuid4

from fastapi.testclient import TestClient
import numpy as np
import pytest

from editear import api, worker
from editear.diff import compare
from editear.transcription import timestamped


def transcript(text, language="en"):
    words = text.split()
    return {
        "tokens": [
            {
                "text": word,
                "startMs": i * 500,
                "endMs": (i + 1) * 500,
                "precision": "word",
            }
            for i, word in enumerate(words)
        ],
        "chunks": [],
        "language": language,
    }


@pytest.mark.parametrize(
    "language,old,new",
    [
        ("en", "Revenue was two million", "Revenue was twenty million"),
        ("es", "Los ingresos eran dos millones", "Los ingresos eran veinte millones"),
        ("pt", "A receita foi dois milhões", "A receita foi vinte milhões"),
        ("zh", "收入为两百万", "收入为两千万"),
    ],
)
def test_replacement_four_languages(language, old, new):
    result = compare(
        transcript(old, language), transcript(new, language), 3000, 3000, language
    )
    assert len(result) == 1
    assert result[0]["kind"] == "replaced"
    assert result[0]["oldSpan"]["text"]
    assert result[0]["newSpan"]["text"]
    assert result[0]["reviewStatus"] == "pending"


def test_add_delete_anchor_and_move():
    addition = compare(
        transcript("one three"), transcript("one two three"), 1000, 1500, "en"
    )[0]
    assert addition["kind"] == "added"
    assert addition["oldSpan"]["startMs"] == addition["oldSpan"]["endMs"] == 500
    deletion = compare(
        transcript("one two three"), transcript("one three"), 1500, 1000, "en"
    )[0]
    assert deletion["kind"] == "deleted"
    assert deletion["newSpan"]["startMs"] == deletion["newSpan"]["endMs"] == 500
    moved = compare(
        transcript("red green blue four five six seven eight"),
        transcript("four five six seven eight red green blue"),
        4000,
        4000,
        "en",
    )
    assert [item["kind"] for item in moved] == ["moved"]


def test_missing_timestamps_preserved_as_unknown():
    chunk = timestamped({"text": "hello", "language": "en"}, 30000, 2000)
    assert chunk["uncertain"]
    assert not chunk["tokens"]
    missing = {"tokens": [], "chunks": [chunk]}
    result = compare(missing, transcript("hello"), 32000, 1000, "en")
    uncertainty = next(item for item in result if item["evidenceClass"] == "uncertain")
    assert uncertainty["oldSpan"]["startMs"] == 30000
    assert uncertainty["newSpan"]["startMs"] is None


def test_timestamp_precision_and_offset():
    chunk = timestamped(
        {
            "text": "hello",
            "language": "en",
            "segments": [{"text": "hello", "start": 0.2, "end": 0.9}],
        },
        30000,
        1000,
    )
    assert chunk["tokens"] == [
        {"text": "hello", "startMs": 30200, "endMs": 30900, "precision": "segment"}
    ]
    assert not chunk["uncertain"]


def wave_bytes(frequency):
    output = io.BytesIO()
    with wave.open(output, "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(16000)
        time = np.arange(32000) / 16000
        file.writeframes(
            (np.sin(2 * np.pi * frequency * time) * 12000).astype("<i2").tobytes()
        )
    return output.getvalue()


class MockSTT:
    calls = 0

    def __init__(self):
        pass

    def chunk(self, samples, language):
        MockSTT.calls += 1
        frequency = np.argmax(np.abs(np.fft.rfft(samples))) * 16000 / len(samples)
        text = "two million" if frequency < 350 else "twenty million"
        words = [
            {"word": word, "start": i * 0.4, "end": (i + 1) * 0.4}
            for i, word in enumerate(text.split())
        ]
        return {"text": text, "language": "en", "words": words}, {
            "generationId": "test"
        }

    def close(self):
        pass


def upload(client, episode, frequency):
    data = wave_bytes(frequency)
    result = client.post(
        f"/v1/episodes/{episode}/versions",
        json={"fileName": f"cut-{frequency}.wav", "size": len(data)},
    )
    assert result.status_code == 201, result.text
    version = result.json()["id"]
    path = f"/v1/episodes/{episode}/versions/{version}"
    middle = len(data) // 2
    part = client.put(
        path + "/upload",
        content=data[:middle],
        headers={"Content-Range": f"bytes 0-{middle-1}/{len(data)}"},
    )
    assert part.status_code == 308
    status = client.put(
        path + "/upload", headers={"Content-Range": f"bytes */{len(data)}"}
    )
    assert status.headers["Range"] == f"bytes=0-{middle-1}"
    final = client.put(
        path + "/upload",
        content=data[middle:],
        headers={"Content-Range": f"bytes {middle}-{len(data)-1}/{len(data)}"},
    )
    assert final.status_code == 200
    ready = client.post(path + "/complete")
    assert ready.status_code == 200, ready.text
    return version


@pytest.mark.parametrize("metadata", ["local", "firestore"])
def test_end_to_end_version_reuse_review_approval_and_delete(monkeypatch, metadata):
    monkeypatch.setattr(worker, "OpenRouter", MockSTT)
    uid = "local"
    if metadata == "firestore":
        if not os.getenv("FIRESTORE_EMULATOR_HOST"):
            pytest.skip("Firestore emulator not running")
        from editear.store import FirestoreStore

        monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "demo-editear")
        monkeypatch.setattr(api, "store", FirestoreStore())
        uid = "emulator_" + uuid4().hex
        monkeypatch.setitem(api.app.dependency_overrides, api.current_user, lambda: uid)
    with TestClient(api.app) as client:
        episode = client.post("/v1/episodes", json={"name": "Pilot episode"}).json()[
            "id"
        ]
        old = upload(client, episode, 200)
        new = upload(client, episode, 500)
        comparison_id = uuid4().hex
        input = {
            "episodeId": episode,
            "oldVersionId": old,
            "newVersionId": new,
            "language": "en",
            "revisionRequests": ["Check the million figure"],
            "idempotencyKey": comparison_id,
        }
        response = client.post("/v1/comparisons", json=input)
        assert response.status_code == 201, response.text
        row = response.json()
        assert client.post("/v1/comparisons", json=input).json()["id"] == comparison_id
        worker.process(uid, comparison_id, row["attemptId"], api.store, api.objects)
        path = f"/v1/comparisons/{comparison_id}"
        result = client.get(path).json()
        assert result["processingStatus"] == "done", result
        assert isinstance(result["acousticMapping"], list)
        assert result["items"][0]["kind"] == "replaced"
        report_input = {
            "resultId": result["resultId"],
            "expectedRevision": 0,
            "locale": "zh",
        }
        assert client.post(path + "/approvals", json=report_input).status_code == 409
        media = client.post(path + "/media-url").json()
        response = client.get(media["old"], headers={"Range": "bytes=0-127"})
        assert response.status_code == 206
        assert len(response.content) == 128
        change = result["items"][0]
        patch = {
            "resultId": result["resultId"],
            "expectedRevision": 0,
            "reviewStatus": "issue",
            "note": "Verify the amount",
        }
        assert (
            client.patch(path + "/items/" + change["id"], json=patch).status_code == 200
        )
        assert (
            client.patch(path + "/items/" + change["id"], json=patch).status_code == 409
        )
        changes_requested = client.post(
            path + "/approvals",
            json={
                **report_input,
                "expectedRevision": 1,
                "outcome": "changes_requested",
            },
        )
        assert changes_requested.status_code == 200, changes_requested.text
        assert "待修改" in changes_requested.json()["text"]
        assert (
            client.patch(
                path + "/items/" + change["id"],
                json={**patch, "expectedRevision": 1, "reviewStatus": "confirmed"},
            ).status_code
            == 200
        )
        request = result["requests"][0]
        patch_request = {
            "resultId": result["resultId"],
            "expectedRevision": 2,
            "reviewStatus": "completed",
            "matchedItemIds": [change["id"]],
            "note": "",
        }
        assert (
            client.patch(
                path + "/requests/" + request["id"], json=patch_request
            ).status_code
            == 200
        )
        approval = client.post(
            path + "/approvals", json={**report_input, "expectedRevision": 3}
        )
        assert approval.status_code == 200, approval.text
        assert "已完成人工验收" in approval.json()["text"]
        records = client.get(path + "/approvals").json()
        assert {record["outcome"] for record in records} == {
            "approved",
            "changes_requested",
        }
        assert (
            client.get(path + "/feedback/" + changes_requested.json()["id"]).json()[
                "text"
            ]
            == changes_requested.json()["text"]
        )
        assert client.get(path).json()["quotaReservation"]["active"] is False
        quote = client.post("/v1/comparisons/quote", json=input).json()
        assert quote["estimatedMinutes"] == 0 and len(quote["cachedVersionIds"]) == 2
        # Reanalysis retains old approval and reuses both previously transcribed versions.
        second_id = uuid4().hex
        second = client.post(
            "/v1/comparisons",
            json={
                **input,
                "revisionRequests": [],
                "revisionRequestIds": [request["id"]],
                "idempotencyKey": second_id,
            },
        ).json()
        calls = MockSTT.calls
        worker.process(uid, second_id, second["attemptId"], api.store, api.objects)
        assert MockSTT.calls == calls
        second_result = client.get(f"/v1/comparisons/{second_id}").json()
        assert second_result["items"][0]["reviewStatus"] == "pending"
        assert second_result["requests"][0]["id"] == request["id"]
        assert second_result["requests"][0]["reviewStatus"] == "pending"
        assert client.get(path).json()["approval"]["outcome"] == "approved"
        assert (
            client.delete(f"/v1/episodes/{episode}/versions/{new}").status_code == 200
        )
        assert client.get(path).status_code == 404
        assert client.get(media["new"]).status_code == 404
        assert client.delete(f"/v1/episodes/{episode}").status_code == 200


@pytest.mark.parametrize(
    "language,old,new",
    [
        ("en", "two million", "2,000,000"),
        ("es", "dos millones", "2.000.000"),
        ("pt", "dois milhões", "2.000.000"),
        ("zh", "两百万", "2000000"),
    ],
)
def test_equivalent_number_representations(language, old, new):
    assert (
        compare(
            transcript(old, language), transcript(new, language), 3000, 3000, language
        )
        == []
    )


def test_local_acoustic_mapping_and_unknown_ranges():
    from editear.acoustic import acoustic_map, uncovered_audio

    rng = np.random.default_rng(3)
    old = rng.normal(size=(20, 24))
    old /= np.linalg.norm(old, axis=1)[:, None]
    new = np.concatenate([old[12:], old[:12]], axis=0)
    result = acoustic_map(old.tolist(), new.tolist())
    assert any(r["oldStartMs"] == 0 and r["newStartMs"] == 2000 for r in result)
    assert uncovered_audio(
        [{"startMs": 0, "endMs": 6000}], [{"startMs": 0, "endMs": 1000}], []
    ) == [(1000, 6000)]


def test_fine_acoustic_mapping_tracks_subsecond_offset_and_gain_change():
    from editear.acoustic import fine_acoustic_map, fine_signatures

    rng = np.random.default_rng(21)
    times = np.arange(1600) / 16000
    parts = []
    for _ in range(120):
        frequencies = rng.uniform(150, 4200, 3)
        parts.append(
            np.sin(2 * np.pi * frequencies[:, None] * times).sum(axis=0) * 1000
        )
    old = np.concatenate(parts).astype(np.int16)
    new = np.concatenate([old[:48000], np.zeros(6000, np.int16), old[48000:]]) // 2
    old_features = fine_signatures(old)
    anchors = fine_acoustic_map(old_features, fine_signatures(new))
    assert len(anchors) >= 16
    assert any(a["oldEndMs"] < 3000 for a in anchors)
    assert any(a["oldStartMs"] > 3000 for a in anchors)
    for anchor in anchors:
        expected = 375 if anchor["oldStartMs"] >= 3000 else 0
        assert abs(anchor["newStartMs"] - anchor["oldStartMs"] - expected) <= 25
    assert fine_acoustic_map(old_features, fine_signatures(np.zeros_like(old))) == []


def test_text_anchors_require_consistent_word_timing():
    from editear.diff import _text_anchors, tokens

    old = tokens(transcript("one apple orange plum pear fruit"), "en")
    new = [dict(t, startMs=t["startMs"] + 375, endMs=t["endMs"] + 375) for t in old]
    anchor = {"oldStartMs": 500, "oldEndMs": 1000, "newStartMs": 875, "newEndMs": 1375}
    assert _text_anchors(old, new, [anchor]) == [(1, 1)]
    assert (
        _text_anchors(old, new, [{**anchor, "newStartMs": 1375, "newEndMs": 1875}])
        == []
    )


def test_analysis_config_exposes_worker_version_without_credentials():
    from editear.settings import CONFIG_VERSION
    from editear.transcription import model_versions

    with TestClient(api.app) as client:
        assert client.get("/v1/analysis-config").json() == {
            "buildRevision": os.getenv("EDIT_EAR_BUILD_REVISION"),
            "pipelineVersion": CONFIG_VERSION,
            "modelVersions": model_versions(),
        }


def test_api_ownership_and_cancel_retry(monkeypatch):
    from editear.store import LocalStore

    monkeypatch.setattr(api, "store", LocalStore())
    alice = "alice_" + uuid4().hex
    bob = "bob_" + uuid4().hex
    monkeypatch.setitem(api.app.dependency_overrides, api.current_user, lambda: alice)
    with TestClient(api.app) as client:
        episode = client.post("/v1/episodes", json={"name": "Private episode"}).json()[
            "id"
        ]
        old = upload(client, episode, 250)
        new = upload(client, episode, 550)
        cid = uuid4().hex
        payload = {
            "episodeId": episode,
            "oldVersionId": old,
            "newVersionId": new,
            "language": "en",
            "idempotencyKey": cid,
        }
        created = client.post("/v1/comparisons", json=payload).json()
        assert created["quotaReservation"]["active"]
        path = f"/v1/comparisons/{cid}"
        monkeypatch.setitem(api.app.dependency_overrides, api.current_user, lambda: bob)
        assert client.get(f"/v1/episodes/{episode}").status_code == 404
        assert client.get(path).status_code == 404
        assert client.post(path + "/cancel").status_code == 404
        assert client.delete(f"/v1/episodes/{episode}").status_code == 404
        monkeypatch.setitem(
            api.app.dependency_overrides, api.current_user, lambda: alice
        )
        canceled = client.post(path + "/cancel").json()
        assert not canceled["quotaReservation"]["active"]
        retry = client.post(path + "/retry").json()
        assert retry["quotaReservation"]["active"] and retry["retryCount"] == 1
        # A duplicate execution with the obsolete attempt cannot claim the retry.
        assert worker.claim(api.store, alice, cid, created["attemptId"]) is None
        assert client.delete(f"/v1/episodes/{episode}").status_code == 200


def test_cloud_session_reuse_and_revocation(monkeypatch):
    from types import SimpleNamespace
    from editear import cleanup
    from editear.store import version_path

    uid = "testuser_" + uuid4().hex
    episode, version = uuid4().hex, uuid4().hex
    path = version_path(uid, episode, version)
    row = {
        "id": version,
        "size": 100,
        "uploadStatus": "uploading",
        "mediaStatus": "available",
        "expiresAt": "9999-12-31T23:59:59+00:00",
    }
    api.store.set(path, row)

    class Fake:
        created = 0
        canceled = []

        def resumable(self, key, size, origin):
            self.created += 1
            return "https://storage.example/session"

        def resumable_offset(self, uri, size):
            return 20

        def cancel_resumable(self, uri):
            self.canceled.append(uri)

    fake = Fake()
    monkeypatch.setattr(api, "objects", fake)
    monkeypatch.setattr(cleanup, "MODE", "cloud")
    req = SimpleNamespace(headers={"origin": "https://editear.example"})
    first = api.cloud_upload_session(row, req, uid, episode, version, "private/key")
    second = api.cloud_upload_session(row, req, uid, episode, version, "private/key")
    assert fake.created == 1
    assert first["uploadUrl"] == second["uploadUrl"]
    assert second["uploadedBytes"] == 20
    assert "uri" not in api.store.get(path)
    cleanup.revoke_upload(api.store, fake, path)
    assert fake.canceled == [first["uploadUrl"]]
    assert api.store.get(f"{path}/uploadSessions/current") is None


@pytest.mark.parametrize("metadata", ["local", "firestore"])
def test_upload_creation_is_idempotent_and_verifies_resumed_content(
    monkeypatch, metadata
):
    import hashlib
    from editear.store import user_path, now

    uid = "upload_" + uuid4().hex
    if metadata == "firestore":
        if not os.getenv("FIRESTORE_EMULATOR_HOST"):
            pytest.skip("Firestore emulator not running")
        from editear.store import FirestoreStore

        monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "demo-editear")
        monkeypatch.setattr(api, "store", FirestoreStore())
    monkeypatch.setitem(api.app.dependency_overrides, api.current_user, lambda: uid)
    data, other = wave_bytes(250), wave_bytes(550)
    monkeypatch.setenv("EDIT_EAR_DAILY_UPLOAD_BYTES", str(2 * len(data)))
    with TestClient(api.app) as client:
        episode = client.post("/v1/episodes", json={"name": "Resume"}).json()["id"]
        path = f"/v1/episodes/{episode}/versions"
        body = {
            "fileName": "cut.wav",
            "size": len(data),
            "idempotencyKey": uuid4().hex,
            "uploadDigest": hashlib.sha256(hashlib.sha256(data).digest()).hexdigest(),
        }
        version = client.post(path, json=body).json()
        version_path = f"{path}/{version['id']}"
        midpoint = len(data) // 2
        assert (
            client.put(
                version_path + "/upload",
                content=data[:midpoint],
                headers={"Content-Range": f"bytes 0-{midpoint-1}/{len(data)}"},
            ).status_code
            == 308
        )
        duplicate = client.post(path, json=body).json()
        assert duplicate["id"] == version["id"]
        assert duplicate["uploadedBytes"] == midpoint
        assert (
            client.post(path, json={**body, "fileName": "different.wav"}).status_code
            == 409
        )
        assert (
            client.put(
                version_path + "/upload",
                content=other[midpoint:],
                headers={
                    "Content-Range": f"bytes {midpoint}-{len(data)-1}/{len(data)}"
                },
            ).status_code
            == 200
        )
        response = client.post(version_path + "/complete")
        assert response.status_code == 422
        assert response.json()["detail"]["code"] == "upload_mismatch"

        retry_body = {**body, "idempotencyKey": uuid4().hex}
        ready = client.post(path, json=retry_body).json()
        retry_path = f"{path}/{ready['id']}"
        assert (
            client.put(
                retry_path + "/upload",
                content=data,
                headers={"Content-Range": f"bytes 0-{len(data)-1}/{len(data)}"},
            ).status_code
            == 200
        )
        assert client.post(retry_path + "/complete").status_code == 200
        repeated_ready = client.post(path, json=retry_body).json()
        assert repeated_ready["id"] == ready["id"]
        assert repeated_ready["uploadStatus"] == "ready"
        assert repeated_ready["uploadUrl"] is None
        ready_session = client.post(retry_path + "/upload-session").json()
        assert ready_session["uploadedBytes"] == len(data)
        assert ready_session["uploadUrl"] is None
        assert len(client.get(path).json()) == 2
        ledger = api.store.get(f"{user_path(uid)}/usage/{now()[:10]}")
        assert ledger["uploadedBytes"] == 2 * len(data)


def test_cloud_upload_freezes_the_validated_generation(monkeypatch):
    from editear.store import ObjectUnavailable, version_path

    uid, episode, version = "cloud", uuid4().hex, uuid4().hex
    path = version_path(uid, episode, version)
    data = wave_bytes(250)
    api.store.set(
        path,
        {
            "id": version,
            "size": len(data),
            "uploadStatus": "uploading",
            "mediaStatus": "available",
            "expiresAt": "9999-12-31T23:59:59+00:00",
        },
    )

    class Fake:
        replaced = True

        def metadata(self, key):
            return {"size": len(data), "generation": "123"}

        def download(self, key, target, *, generation):
            assert generation == "123"
            if self.replaced:
                raise ObjectUnavailable()
            target.write_bytes(data)

    fake = Fake()
    monkeypatch.setattr(api, "MODE", "cloud")
    monkeypatch.setattr(api, "objects", fake)
    with pytest.raises(api.HTTPException) as failure:
        api.freeze_upload(episode, version, uid)
    assert failure.value.status_code == 409
    assert api.store.get(path)["uploadStatus"] == "uploading"
    fake.replaced = False
    ready = api.freeze_upload(episode, version, uid)
    assert ready["objectGeneration"] == "123"
    assert ready["uploadStatus"] == "ready"


def test_retry_respects_active_comparison_limit(monkeypatch):
    uid = "retry_" + uuid4().hex
    monkeypatch.setitem(api.app.dependency_overrides, api.current_user, lambda: uid)
    monkeypatch.setenv("EDIT_EAR_MAX_ACTIVE", "1")
    with TestClient(api.app) as client:
        episode = client.post("/v1/episodes", json={"name": "Retry"}).json()["id"]
        old, new = upload(client, episode, 250), upload(client, episode, 550)
        base = {
            "episodeId": episode,
            "oldVersionId": old,
            "newVersionId": new,
            "language": "en",
        }
        first = client.post(
            "/v1/comparisons", json={**base, "idempotencyKey": uuid4().hex}
        ).json()
        first_path = f"/v1/comparisons/{first['id']}"
        assert client.post(first_path + "/cancel").status_code == 200
        second = client.post(
            "/v1/comparisons", json={**base, "idempotencyKey": uuid4().hex}
        ).json()
        rejected = client.post(first_path + "/retry")
        assert rejected.status_code == 429
        assert rejected.json()["detail"]["code"] == "active_limit"
        assert client.post(f"/v1/comparisons/{second['id']}/cancel").status_code == 200
        assert client.post(first_path + "/retry").status_code == 200


def test_failed_comparison_settles_completed_asset_once(monkeypatch):
    from editear.transcription import TranscriptionError
    from editear.store import now, user_path

    uid = "usage_" + uuid4().hex
    monkeypatch.setitem(api.app.dependency_overrides, api.current_user, lambda: uid)

    class FailSecondSTT(MockSTT):
        def chunk(self, samples, language):
            frequency = np.argmax(np.abs(np.fft.rfft(samples))) * 16000 / len(samples)
            if frequency > 350:
                raise TranscriptionError("transcription_unavailable")
            return super().chunk(samples, language)

    monkeypatch.setattr(worker, "OpenRouter", FailSecondSTT)
    with TestClient(api.app) as client:
        episode = client.post(
            "/v1/episodes", json={"name": "Partial completion"}
        ).json()["id"]
        old, new = upload(client, episode, 250), upload(client, episode, 550)
        comparison = uuid4().hex
        row = client.post(
            "/v1/comparisons",
            json={
                "episodeId": episode,
                "oldVersionId": old,
                "newVersionId": new,
                "idempotencyKey": comparison,
                "language": "en",
            },
        ).json()
        worker.process(uid, comparison, row["attemptId"], api.store, api.objects)
        path = f"/v1/comparisons/{comparison}"
        failed = client.get(path).json()
        assert failed["processingStatus"] == "failed"
        assert failed["quotaReservation"]["settledMinutes"] == 0.03
        ledger_path = f"{user_path(uid)}/usage/{now()[:10]}"
        assert api.store.get(ledger_path)["reservedMinutes"] == 0.03

        monkeypatch.setattr(worker, "OpenRouter", MockSTT)
        retry = client.post(path + "/retry").json()
        assert retry["cachedVersionIds"] == [old]
        worker.process(uid, comparison, retry["attemptId"], api.store, api.objects)
        done = client.get(path).json()
        assert done["processingStatus"] == "done"
        assert done["quotaReservation"]["settledMinutes"] == 0.03
        assert api.store.get(ledger_path)["reservedMinutes"] == 0.06


@pytest.mark.parametrize("extension", ["mp3", "wav", "m4a", "flac"])
def test_supported_audio_formats_decode(extension, tmp_path):
    import subprocess
    from editear.audio import decode, probe

    source = tmp_path / "source.wav"
    source.write_bytes(wave_bytes(440))
    target = tmp_path / f"cut.{extension}"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(source), str(target)], check=True
    )
    assert 1800 <= probe(target) <= 2200
    assert (
        1800
        <= decode(target, tmp_path / "analysis.pcm", tmp_path / "playback.m4a")
        <= 2200
    )


def test_fails_closed_on_invalid_audio():
    with TestClient(api.app) as client:
        episode = client.post("/v1/episodes", json={"name": "Invalid audio"}).json()[
            "id"
        ]
        data = b"not audio"
        row = client.post(
            f"/v1/episodes/{episode}/versions",
            json={"fileName": "invalid.wav", "size": len(data)},
        ).json()
        path = f"/v1/episodes/{episode}/versions/{row['id']}"
        assert (
            client.put(
                path + "/upload",
                content=data,
                headers={"Content-Range": f"bytes 0-{len(data)-1}/{len(data)}"},
            ).status_code
            == 200
        )
        response = client.post(path + "/complete")
        assert response.status_code == 422
        assert client.get(path).json()["uploadStatus"] == "failed"
        assert client.delete(f"/v1/episodes/{episode}").status_code == 200


@pytest.mark.parametrize(
    "locale,anchor,date,linked,unlinked",
    [
        ("en", "Anchor", "12/21/2026", "Linked evidence", "No linked evidence yet."),
        (
            "es",
            "Anclaje",
            "21/12/2026",
            "Evidencia vinculada",
            "Aún no hay evidencia vinculada.",
        ),
        (
            "pt",
            "Âncora",
            "21/12/2026",
            "Evidência vinculada",
            "Ainda não há evidência vinculada.",
        ),
        ("zh", "定位锚点", "2026年12月21日", "关联证据", "尚未关联证据。"),
    ],
)
def test_feedback_retains_linked_evidence_and_localized_anchor(
    locale, anchor, date, linked, unlinked
):
    from editear.reports import feedback

    # A confirmed change can still be the relevant evidence for an unresolved request.
    item = {
        "id": "change-1",
        "kind": "deleted",
        "reviewStatus": "confirmed",
        "oldSpan": {"startMs": 7000, "endMs": 9000, "text": "remove this"},
        "newSpan": {"startMs": 10500, "endMs": 10500, "text": None},
        "note": "",
    }
    requests = [
        {
            "reviewStatus": "incomplete",
            "text": "Check edit",
            "note": "Keep the name",
            "matchedItemIds": [item["id"]],
        },
        {
            "reviewStatus": "pending",
            "text": "Check outro",
            "note": "",
            "matchedItemIds": [],
        },
    ]
    text = feedback(
        {"name": "Episode"},
        {"versionNo": 1},
        {"versionNo": 2},
        {},
        [item],
        requests,
        locale,
        "2026-12-21T07:08:09+00:00",
        "changes_requested",
    )
    assert f"{date} 07:08:09 UTC" in text
    assert "00:07–00:09: remove this" in text
    assert f"00:10.500 · {anchor}: —" in text
    assert linked in text and unlinked in text
    assert "Keep the name" in text and "Check outro" in text


def test_ctc_alignment_repeated_characters_need_blank():
    from editear.alignment import ctc_align, AlignmentError

    logits = np.full((5, 3), -10.0)
    for frame, label in enumerate([0, 1, 0, 1, 0]):
        logits[frame, label] = 10.0
    assert ctc_align(logits, [1, 1], 0, -0.1) == [(1, 2), (3, 4)]
    with pytest.raises(AlignmentError):
        ctc_align(logits[:2], [1, 1], 0, -0.1)


@pytest.mark.parametrize(
    "uid,email,verified,expected",
    [
        ("owner", "OWNER@example.com", True, None),
        ("legacy", "other@example.com", True, None),
        ("other", "other@example.com", True, "account_unavailable"),
        ("owner", "owner@example.com", False, "account_unverified"),
    ],
)
def test_cloud_account_allowlist(monkeypatch, uid, email, verified, expected):
    from firebase_admin import auth

    monkeypatch.setattr(api, "MODE", "cloud")
    monkeypatch.setenv("EDIT_EAR_ALLOWED_EMAILS", "owner@example.com")
    monkeypatch.setenv("EDIT_EAR_ALLOWED_UIDS", "legacy")
    monkeypatch.setattr(
        auth,
        "verify_id_token",
        lambda token, check_revoked: {
            "uid": uid,
            "email": email,
            "email_verified": verified,
        },
    )
    if expected is None:
        assert api.verified_identity(None, "Bearer test-token")["uid"] == uid
    else:
        with pytest.raises(api.HTTPException) as exc:
            api.current_user(None, "Bearer test-token")
        assert exc.value.status_code == 403
        assert exc.value.detail == {"code": expected}


@pytest.fixture
def task_identity(monkeypatch):
    """Replace only Google's certificate response; verify actual signed JWTs."""
    import json
    import time
    from types import SimpleNamespace

    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from google.auth import crypt, jwt

    from editear import dispatch

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )
    public = key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    signer = crypt.RSASigner.from_string(private, key_id="test-key")
    audience = "https://editear-api-123456789.us-central1.run.app"
    subject = "123456789012345678901"
    monkeypatch.setattr(dispatch, "MODE", "cloud")
    monkeypatch.setenv("EDIT_EAR_API_URL", audience)
    monkeypatch.setenv("EDIT_EAR_INVOKER_SUB", subject)
    monkeypatch.setattr(
        dispatch,
        "certificate_request",
        lambda *args, **kwargs: SimpleNamespace(
            status=200, data=json.dumps({"test-key": public.decode()}).encode()
        ),
    )

    def token(**overrides):
        claims = {
            "iss": "https://accounts.google.com",
            "aud": audience,
            "sub": subject,
            "iat": int(time.time()) - 10,
            "exp": int(time.time()) + 600,
            **overrides,
        }
        return jwt.encode(signer, claims).decode()

    return token


def test_merged_internal_endpoints_reject_unauthorized_requests(
    monkeypatch, task_identity
):
    import time
    from editear import dispatch

    def unexpected_adapters():
        pytest.fail("Unauthorized callers must never reach dispatch or recovery")

    monkeypatch.setattr(dispatch, "adapters", unexpected_adapters)
    body = {"uid": "user", "comparisonId": "a" * 32, "attemptId": "b" * 32}
    valid = task_identity()
    forged_signature = valid.rsplit(".", 1)[0] + "." + "a" * 32
    requests = [
        ({"X-CloudTasks-TaskName": "spoof", "X-CloudScheduler": "true"}, 401),
        ({"Authorization": "Bearer malformed"}, 401),
        ({"Authorization": f"Bearer {forged_signature}"}, 401),
        ({"Authorization": f"Bearer {task_identity(aud='wrong-service')}"}, 401),
        (
            {
                "Authorization": f"Bearer {task_identity(iss='https://securetoken.google.com/demo-editear')}"
            },
            401,
        ),
        ({"Authorization": f"Bearer {task_identity(exp=int(time.time()) - 1)}"}, 401),
        ({"Authorization": f"Bearer {task_identity(sub='other-service')}"}, 403),
        ({"Authorization": f"Bearer {task_identity(sub='ordinary-user')}"}, 403),
    ]
    with TestClient(api.app) as client:
        for headers, status in requests:
            assert (
                client.post(
                    "/internal/dispatch", headers=headers, json=body
                ).status_code
                == status
            )
            assert (
                client.post("/internal/recover", headers=headers).status_code == status
            )
        monkeypatch.delenv("EDIT_EAR_INVOKER_SUB")
        assert (
            client.post(
                "/internal/recover", headers={"Authorization": f"Bearer {valid}"}
            ).status_code
            == 503
        )
        monkeypatch.setattr(dispatch, "MODE", "local")
        assert client.post("/internal/dispatch", json=body).status_code == 404
        assert client.post("/internal/recover").status_code == 404
        assert client.get("/health").json() == {"status": "ok"}
        assert "/internal/dispatch" not in client.get("/openapi.json").json()["paths"]


@pytest.mark.parametrize("metadata_kind", ["local", "firestore"])
def test_merged_dispatch_and_recovery_launch_independent_worker_once(
    monkeypatch, tmp_path, task_identity, metadata_kind
):
    from types import SimpleNamespace
    from google.cloud import run_v2
    from editear import dispatch, store as store_module
    from editear.slots import SLOT_PATH

    monkeypatch.setattr(store_module, "DATA", tmp_path)
    objects = store_module.LocalObjects()
    if metadata_kind == "firestore":
        if not os.getenv("FIRESTORE_EMULATOR_HOST"):
            pytest.skip("Firestore emulator not running")
        # Recovery scans every user; isolate this test's rows and execution slots.
        monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", f"demo-dispatch-{uuid4().hex[:12]}")
        metadata = store_module.FirestoreStore()
    else:
        metadata = store_module.LocalStore()
    monkeypatch.setattr(dispatch, "adapters", lambda: (metadata, objects))
    job = "projects/demo-editear/locations/us-central1/jobs/editear-worker"
    monkeypatch.setenv("EDIT_EAR_JOB", job)
    launches, cancellations = [], []

    def run_job(request):
        launches.append(request)
        execution = f"{job}/executions/execution-{len(launches)}"
        return SimpleNamespace(
            operation=SimpleNamespace(name=f"operations/{len(launches)}"),
            metadata=SimpleNamespace(name=execution),
        )

    monkeypatch.setattr(run_v2, "JobsClient", lambda: SimpleNamespace(run_job=run_job))
    monkeypatch.setattr(
        run_v2,
        "ExecutionsClient",
        lambda: SimpleNamespace(
            cancel_execution=lambda name: cancellations.append(name)
        ),
    )
    uid, first, second, attempt = "test-user", "a" * 32, "c" * 32, "b" * 32
    metadata.set(store_module.user_path(uid), {"id": uid})
    for comparison in (first, second):
        metadata.set(
            store_module.comparison_path(uid, comparison),
            {"id": comparison, "attemptId": attempt, "processingStatus": "queued"},
        )
    first_path = store_module.comparison_path(uid, first)
    second_path = store_module.comparison_path(uid, second)
    headers = {"Authorization": f"Bearer {task_identity()}"}
    body = {"uid": uid, "comparisonId": first, "attemptId": attempt}
    with TestClient(api.app) as client:
        assert (
            client.post("/internal/dispatch", headers=headers, json=body).status_code
            == 200
        )
        assert (
            client.post("/internal/dispatch", headers=headers, json=body).status_code
            == 200
        )
        stale = {**body, "attemptId": "d" * 32}
        assert (
            client.post("/internal/dispatch", headers=headers, json=stale).status_code
            == 200
        )
        assert len(launches) == 1
        assert launches[0]["name"] == job
        override = launches[0]["overrides"]["container_overrides"][0]
        assert override["name"] == "worker"
        assert {entry["name"]: entry["value"] for entry in override["env"]} == {
            "COMPARISON_UID": uid,
            "COMPARISON_ID": first,
            "ATTEMPT_ID": attempt,
        }
        row = metadata.get(first_path)
        assert row["dispatchCount"] == 1 and row["executionName"].endswith(
            "execution-1"
        )
        metadata.set(first_path, {**row, "processingStatus": "canceled"})
        assert client.post("/internal/recover", headers=headers).status_code == 200
        assert client.post("/internal/recover", headers=headers).status_code == 200
        assert len(launches) == 2
        assert metadata.get(second_path)["dispatchCount"] == 1
        assert cancellations == [row["executionName"]]
        assert metadata.get(first_path)["executionCancelRecorded"]
        assert len(metadata.get(SLOT_PATH)["slots"]) == 2


def test_cloud_tasks_target_merged_api(monkeypatch):
    import json
    from google.cloud import tasks_v2
    from types import SimpleNamespace
    from editear import dispatch

    captured = []
    base = "https://editear-api-123456789.us-central1.run.app"
    monkeypatch.setenv("EDIT_EAR_API_URL", base)
    monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "demo-editear")
    monkeypatch.setenv("EDIT_EAR_REGION", "us-central1")
    monkeypatch.setenv("EDIT_EAR_QUEUE", "editear")
    monkeypatch.setenv(
        "EDIT_EAR_TASKS_EMAIL", "invoker@demo-editear.iam.gserviceaccount.com"
    )
    monkeypatch.setattr(
        tasks_v2,
        "CloudTasksClient",
        lambda: SimpleNamespace(
            queue_path=lambda project, region, queue: f"projects/{project}/locations/{region}/queues/{queue}",
            create_task=lambda **kwargs: captured.append(kwargs),
        ),
    )
    comparison = {"id": "a" * 32, "attemptId": "b" * 32}
    dispatch.enqueue_comparison("user", comparison)
    dispatch.enqueue_comparison("user", comparison)
    assert captured[0]["task"]["name"] == captured[1]["task"]["name"]
    task = captured[0]["task"]["http_request"]
    assert task["url"] == base + "/internal/dispatch"
    assert task["oidc_token"] == {
        "service_account_email": "invoker@demo-editear.iam.gserviceaccount.com",
        "audience": base,
    }
    assert json.loads(task["body"]) == {
        "uid": "user",
        "comparisonId": comparison["id"],
        "attemptId": comparison["attemptId"],
    }

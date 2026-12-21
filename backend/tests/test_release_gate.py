import importlib.util
import json
import sys
from pathlib import Path

import pytest

path = Path(__file__).resolve().parents[2] / "evaluation" / "gate.py"
spec = importlib.util.spec_from_file_location("release_gate", path)
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


def test_gate_requires_all_languages_and_operational_evidence():
    result = gate.evaluate({"samples": []})
    assert not result["releaseReady"]
    assert len(result["languages"]) == 4
    assert all(not language["passed"] for language in result["languages"])
    assert not result["sampleEvidencePassed"]


def test_gate_rejects_duplicate_audio_pairs_and_prediction_ids():
    sample = {
        "id": "first",
        "language": "en",
        "group": "real",
        "audioSha256": {"old": "1" * 64, "new": "2" * 64},
        "comparisonId": "first-comparison",
        "groundTruth": [],
        "detections": [],
    }
    distinct = {
        **sample,
        "id": "second",
        "comparisonId": "second-comparison",
        "audioSha256": {"old": "2" * 64, "new": "3" * 64},
    }
    assert gate.sample_evidence([sample, distinct]) == []
    reversed_pair = {**distinct, "audioSha256": {"old": "2" * 64, "new": "1" * 64}}
    assert gate.sample_evidence([sample, reversed_pair]) == [
        {"sampleId": "second", "reason": "duplicate_audio_pair"}
    ]
    incomplete = {**sample, "audioSha256": None}
    assert gate.sample_evidence([incomplete])[0]["reason"] == "missing_audio_hashes"
    duplicated = {**sample, "detections": [{"id": "one"}, {"id": "one"}]}
    assert (
        gate.sample_evidence([duplicated])[0]["reason"]
        == "duplicate_or_missing_detection_id"
    )


def test_one_prediction_cannot_match_two_true_events():
    truth = {
        "kind": "replaced",
        "oldSpan": {"startMs": 1000, "endMs": 2000, "text": "old"},
        "newSpan": {"startMs": 1000, "endMs": 2000, "text": "new"},
    }
    predicted = {**truth, "id": "single", "evidenceClass": "suspected"}
    assert len(gate.match_events([truth, truth], [predicted])) == 1
    assert (
        gate.match_events([truth], [{**predicted, "evidenceClass": "uncertain"}]) == {}
    )


def test_numeric_and_name_evidence_requires_complete_tokens():
    for text, candidate, term in (
        ("2 million", "20 million", "2"),
        ("2万", "20万", "2"),
        ("二万", "三十二万", "二"),
        ("Sam", "Samuel", "Sam"),
    ):
        expected = {
            "startMs": 1000,
            "endMs": 2000,
            "text": text,
            "requiredTerms": [term],
        }
        actual = {**expected, "text": candidate}
        assert not gate.span_matches(expected, actual, critical=True)
        assert gate.span_matches(expected, expected, critical=True)
    assert not gate.span_matches(
        {"startMs": 1000, "endMs": 1000}, {"startMs": 500, "endMs": 1500}
    )


def test_gate_requires_timing_evidence_on_every_real_review():
    event = {
        "kind": "replaced",
        "critical": True,
        "oldSpan": {"startMs": 1000, "endMs": 2000, "text": "old"},
        "newSpan": {"startMs": 1000, "endMs": 2000, "text": "new"},
    }
    sample = {
        "language": "en",
        "group": "real",
        "groundTruth": [event],
        "detections": [{**event, "id": "1", "evidenceClass": "suspected"}],
        "newDurationMs": 200000,
        "speechCoverage": {
            "old": {"speechMs": 100, "reliableMs": 100},
            "new": {"speechMs": 100, "reliableMs": 100},
        },
        "listenVerifiedItemIds": ["1"],
        "autoDetectedLanguage": "en",
        "baselineReviewSeconds": 100,
        "assistedReviewSeconds": 40,
        "assistedQualityPassed": True,
    }
    samples = [dict(sample, id=str(i)) for i in range(20)]
    challenges = [
        dict(sample, id=f"challenge-{i}", group="challenge") for i in range(100)
    ]
    assert gate.metrics(samples + challenges, "en")["passed"]
    del samples[0]["assistedReviewSeconds"]
    assert not gate.metrics(samples + challenges, "en")["passed"]


def test_interrupted_evaluation_preserves_previously_completed_samples(
    tmp_path, monkeypatch
):
    run_spec = importlib.util.spec_from_file_location(
        "release_run", path.with_name("run.py")
    )
    runner = importlib.util.module_from_spec(run_spec)
    run_spec.loader.exec_module(runner)
    import httpx

    config = {
        "buildRevision": "revision",
        "pipelineVersion": "test",
        "modelVersions": {"asr": "test-model"},
    }
    (tmp_path / "old.wav").write_bytes(b"old")
    (tmp_path / "new.wav").write_bytes(b"new")
    samples = [
        {
            "id": str(i),
            "group": "real",
            "language": "en",
            "oldAudio": "old.wav",
            "newAudio": "new.wav",
            "groundTruth": [],
        }
        for i in range(3)
    ]
    manifest, output = tmp_path / "manifest.json", tmp_path / "results.json"
    manifest.write_text(json.dumps({"samples": samples}))

    def completed(sample):
        return {
            **sample,
            "comparisonId": sample["id"],
            "analysisConfigVersion": config["pipelineVersion"],
            "buildRevision": config["buildRevision"],
            "modelVersions": config["modelVersions"],
            "analysisError": None,
            "audioSha256": runner.audio_hashes(sample, tmp_path),
        }

    output.write_text(json.dumps({"samples": [completed(samples[1])]}))

    def fake_run(client, sample, root):
        if sample["id"] == "2":
            raise RuntimeError("simulated interruption")
        return completed(sample)

    transport = httpx.MockTransport(lambda request: httpx.Response(200, json=config))
    client = httpx.Client(transport=transport, base_url="http://test/v1")
    monkeypatch.setattr(runner.httpx, "Client", lambda **kwargs: client)
    monkeypatch.setattr(runner, "run_sample", fake_run)
    monkeypatch.setattr(
        sys, "argv", ["run.py", str(manifest), "--output", str(output), "--resume"]
    )
    with pytest.raises(RuntimeError, match="simulated interruption"):
        runner.main()
    persisted = json.loads(output.read_text())["samples"]
    assert [sample.get("comparisonId") for sample in persisted] == ["0", "1", None]

#!/usr/bin/env python3
"""Independent four-language release gates defined in PRD §9.2 and §9.3."""
import argparse
import hashlib
import json
import math
import re
import statistics
import sys
import unicodedata
from pathlib import Path

LANGUAGES = ("en", "es", "pt", "zh")
REQUIRED_OPERATIONS = (
    "staging_e2e",
    "security",
    "recovery",
    "retention",
    "provider_privacy",
    "costs",
)


def normalized(value):
    return re.findall(
        r"\d+(?:[.,]\d+)*|[零〇一二两三四五六七八九十百千]+|[\u3400-\u9fff]|"
        r"[^\W\d_\u3400-\u9fff]+|[%$€£¥]",
        unicodedata.normalize("NFKC", value or "").casefold(),
    )


def contains(sequence, phrase):
    return bool(phrase) and any(
        sequence[i : i + len(phrase)] == phrase
        for i in range(len(sequence) - len(phrase) + 1)
    )


def span_matches(truth, candidate, critical=False):
    a, b = truth["startMs"], truth["endMs"]
    x, y = candidate["startMs"], candidate["endMs"]
    if x is None or y is None:
        return False
    if a == b:
        return x == y and abs(x - a) <= 2000
    if x == y:
        return False
    overlap = max(0, min(b, y) - max(a, x))
    union = max(b, y) - min(a, x)
    if not union or overlap / union < 0.25:
        return False
    expected = normalized(truth.get("text"))
    actual = normalized(candidate.get("text"))
    alternatives = [
        expected,
        *[normalized(value) for value in truth.get("alternatives", [])],
    ]
    if not expected:
        return True
    if not actual:
        return False
    terms = [normalized(value) for value in truth.get("requiredTerms", [])]
    if critical and terms and not any(contains(actual, term) for term in terms):
        return False
    if critical and not terms:
        return any(contains(actual, value) for value in alternatives)
    return any(
        contains(actual, value) or contains(value, actual) for value in alternatives
    )


def event_matches(truth, candidate):
    return (
        truth["kind"] == candidate.get("kind")
        and candidate.get("evidenceClass") != "uncertain"
        and span_matches(
            truth["oldSpan"], candidate["oldSpan"], truth.get("critical", False)
        )
        and span_matches(
            truth["newSpan"], candidate["newSpan"], truth.get("critical", False)
        )
    )


def match_events(truth, detections):
    """Maximum one-to-one event matching. A wide detection cannot satisfy multiple annotations."""
    edges = [
        [j for j, candidate in enumerate(detections) if event_matches(event, candidate)]
        for event in truth
    ]
    matches = {}

    def augment(index, visited):
        for candidate in edges[index]:
            if candidate in visited:
                continue
            visited.add(candidate)
            if candidate not in matches or augment(matches[candidate], visited):
                matches[candidate] = index
                return True
        return False

    for index in sorted(
        range(len(truth)), key=lambda i: (not truth[i].get("critical"), len(edges[i]))
    ):
        augment(index, set())
    return {index: candidate for candidate, index in matches.items()}


def ratio(numerator, denominator):
    return numerator / denominator if denominator else None


def threshold(value, minimum):
    return value is not None and value >= minimum


def finite_number(value):
    return type(value) in (int, float) and math.isfinite(value)


def metrics(samples, language):
    real = [s for s in samples if s["language"] == language and s["group"] == "real"]
    challenge = [
        s for s in samples if s["language"] == language and s["group"] == "challenge"
    ]
    actual = critical = found = critical_found = challenge_count = challenge_found = 0
    challenge_evaluated = real_evaluated = unprocessed_pairs = failed_pairs = 0
    fp = []
    coverage = {side: [0, 0] for side in ("old", "new")}
    metrics_complete = True
    listens = listened = languages = 0
    time_savings = []
    for sample in real + challenge:
        truth = sample["groundTruth"]
        critical_events = sum(bool(event.get("critical")) for event in truth)
        if sample["group"] == "challenge":
            challenge_count += critical_events
        if sample.get("analysisError"):
            failed_pairs += 1
            metrics_complete = False
            continue
        if "detections" not in sample:
            unprocessed_pairs += 1
            metrics_complete = False
            continue
        detections = sample["detections"]
        matches = match_events(truth, detections)
        if sample["group"] == "challenge":
            challenge_evaluated += critical_events
            challenge_found += sum(bool(truth[i].get("critical")) for i in matches)
            continue
        real_evaluated += 1
        actual += len(truth)
        found += len(matches)
        critical += sum(bool(e.get("critical")) for e in truth)
        critical_found += sum(bool(truth[i].get("critical")) for i in matches)
        duration = sample.get("newDurationMs", 0)
        if finite_number(duration) and duration > 0:
            fp.append((len(detections) - len(matches)) * 3600000 / duration)
        else:
            metrics_complete = False
        assessment = sample.get("speechCoverage")
        if isinstance(assessment, dict):
            for side in ("old", "new"):
                counts = assessment.get(side, {})
                reliable, speech = counts.get("reliableMs"), counts.get("speechMs")
                if not (
                    finite_number(reliable)
                    and finite_number(speech)
                    and 0 <= reliable <= speech
                    and speech > 0
                ):
                    metrics_complete = False
                    continue
                coverage[side][0] += reliable
                coverage[side][1] += speech
        else:
            metrics_complete = False
        verified = set(sample.get("listenVerifiedItemIds", []))
        if "listenVerifiedItemIds" not in sample:
            metrics_complete = False
        listens += len(matches)
        listened += sum(detections[j]["id"] in verified for j in matches.values())
        languages += sample.get("autoDetectedLanguage") == language
        baseline = sample.get("baselineReviewSeconds")
        assisted = sample.get("assistedReviewSeconds")
        if (
            finite_number(baseline)
            and finite_number(assisted)
            and baseline > 0
            and assisted > 0
            and sample.get("assistedQualityPassed") is True
        ):
            time_savings.append(1 - assisted / baseline)
        else:
            metrics_complete = False
    recalled, key_recalled = ratio(found, actual), ratio(critical_found, critical)
    speech = {side: ratio(*counts) for side, counts in coverage.items()}
    speech_min = (
        min(speech.values())
        if all(value is not None for value in speech.values())
        else None
    )
    false_average = statistics.mean(fp) if fp else None
    savings = statistics.median(time_savings) if time_savings else None
    evidence = ratio(listened, listens)
    language_accuracy = ratio(languages, len(real))
    return {
        "language": language,
        "realPairs": len(real),
        "evaluatedRealPairs": real_evaluated,
        "unprocessedPairs": unprocessed_pairs,
        "failedAnalysisPairs": failed_pairs,
        "challengeCriticalEvents": challenge_count,
        "evaluatedChallengeCriticalEvents": challenge_evaluated,
        "contentRecall": recalled,
        "criticalRecall": key_recalled,
        "challengeCriticalMisses": challenge_evaluated - challenge_found
        if challenge_evaluated
        else None,
        "meanFalsePositivesPerHour": false_average,
        "medianFalsePositivesPerHour": statistics.median(fp) if fp else None,
        "p90FalsePositivesPerHour": sorted(fp)[math.ceil(0.9 * len(fp)) - 1]
        if fp
        else None,
        "speechCoverage": speech,
        "listenLocationPassRate": evidence,
        "languageAccuracy": language_accuracy,
        "medianReviewTimeSavings": savings,
        "timedReviews": len(time_savings),
        "passed": len(real) >= 20
        and challenge_count >= 100
        and threshold(recalled, 0.95)
        and threshold(key_recalled, 0.98)
        and challenge_count == challenge_evaluated == challenge_found
        and false_average is not None
        and false_average <= 3
        and threshold(speech_min, 0.95)
        and threshold(evidence, 0.95)
        and threshold(language_accuracy, 0.95)
        and threshold(savings, 0.5)
        and metrics_complete,
    }


def sample_evidence(samples):
    """A renamed or reversed recording pair cannot increase the corpus count."""
    hashes_seen = set()
    comparisons_seen = set()
    issues = []
    for sample in samples:
        sample_id = sample["id"]
        hashes = sample.get("audioSha256")
        if not isinstance(hashes, dict) or any(
            not isinstance(hashes.get(side), str)
            or not re.fullmatch(r"[a-f0-9]{64}", hashes[side])
            for side in ("old", "new")
        ):
            issues.append({"sampleId": sample_id, "reason": "missing_audio_hashes"})
        else:
            pair = tuple(sorted((hashes["old"], hashes["new"])))
            if pair in hashes_seen:
                issues.append({"sampleId": sample_id, "reason": "duplicate_audio_pair"})
            hashes_seen.add(pair)
        comparison = sample.get("comparisonId")
        if not isinstance(comparison, str) or not comparison:
            issues.append({"sampleId": sample_id, "reason": "missing_comparison"})
        elif comparison in comparisons_seen:
            issues.append({"sampleId": sample_id, "reason": "duplicate_comparison"})
        else:
            comparisons_seen.add(comparison)
        detections = sample.get("detections", [])
        ids = [item.get("id") for item in detections]
        if any(not isinstance(value, str) or not value for value in ids) or len(
            set(ids)
        ) != len(ids):
            issues.append(
                {"sampleId": sample_id, "reason": "duplicate_or_missing_detection_id"}
            )
        events = [
            json.dumps(event, sort_keys=True, ensure_ascii=False)
            for event in sample["groundTruth"]
        ]
        if len(set(events)) != len(events):
            issues.append({"sampleId": sample_id, "reason": "duplicate_annotation"})
    return issues


def evaluate(manifest):
    samples = manifest.get("samples", [])
    ids = [sample["id"] for sample in samples]
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate sample IDs")
    if any(
        s["language"] not in LANGUAGES or s["group"] not in {"real", "challenge"}
        for s in samples
    ):
        raise ValueError("Invalid sample group or language")
    evidence_issues = sample_evidence(samples)
    evidence_pass = bool(samples) and not evidence_issues
    languages = [metrics(samples, language) for language in LANGUAGES]
    operations = manifest.get("operations", {})
    operation_pass = all(operations.get(name) is True for name in REQUIRED_OPERATIONS)
    pilot = manifest.get("pilot", {})
    commercial_pass = (
        pilot.get("seedAccounts", 0) >= 10
        and pilot.get("repeatAccounts", 0) >= 5
        and pilot.get("repeatAccounts", 0) >= 0.5 * pilot.get("seedAccounts", 0)
        and (pilot.get("paidIndividuals", 0) >= 3 or pilot.get("paidStudios", 0) >= 1)
    )
    release = manifest.get("releaseConfig", {})
    configured_model = release.get("modelVersions") or {}
    config_pass = bool(
        release.get("buildRevision")
        and release.get("pipelineVersion")
        and configured_model.get("asr")
        and configured_model.get("providers")
    )
    config_pass = (
        config_pass
        and bool(samples)
        and all(
            sample.get("buildRevision") == release["buildRevision"]
            and sample.get("analysisConfigVersion") == release["pipelineVersion"]
            and sample.get("modelVersions") == release["modelVersions"]
            for sample in samples
        )
    )
    return {
        "languages": languages,
        "operationsPassed": operation_pass,
        "pilotPassed": commercial_pass,
        "configurationPassed": config_pass,
        "sampleEvidencePassed": evidence_pass,
        "sampleEvidenceIssues": evidence_issues,
        "releaseReady": operation_pass
        and commercial_pass
        and config_pass
        and evidence_pass
        and all(language["passed"] for language in languages),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--expect-build")
    parser.add_argument("--expect-pipeline")
    parser.add_argument("--expect-model")
    parser.add_argument("--expect-providers")
    parser.add_argument("--alignment-config-key", default="")
    parser.add_argument("--alignment-config-sha", default="")
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text())
    result = evaluate(manifest)
    if args.expect_build:
        align = (
            hashlib.sha256(
                json.dumps(
                    ["", args.alignment_config_key, args.alignment_config_sha]
                ).encode()
            ).hexdigest()
            if args.alignment_config_key
            else None
        )
        expected = {
            "buildRevision": args.expect_build,
            "pipelineVersion": args.expect_pipeline,
            "modelVersions": {
                "asr": args.expect_model,
                "providers": [
                    p.strip()
                    for p in (args.expect_providers or "").split(",")
                    if p.strip()
                ],
                "alignmentFingerprint": align,
            },
        }
        result["deploymentConfigurationMatches"] = (
            manifest.get("releaseConfig") == expected
        )
        result["releaseReady"] = (
            result["releaseReady"] and result["deploymentConfigurationMatches"]
        )
    output = json.dumps(result, ensure_ascii=False, indent=2)
    if args.output:
        args.output.write_text(output + "\n")
    print(output)
    return 0 if result["releaseReady"] else 1


if __name__ == "__main__":
    sys.exit(main())

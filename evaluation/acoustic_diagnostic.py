#!/usr/bin/env python3
"""Compare alignment anchors to known unchanged PCM ranges in the synthetic corpus."""
import argparse
import json
import wave
from collections import defaultdict
from pathlib import Path

import numpy as np
from editear.acoustic import (
    acoustic_map,
    fine_acoustic_map,
    fine_signatures,
    signatures,
)


def load_wave(path):
    with wave.open(str(path)) as source:
        if (source.getframerate(), source.getnchannels(), source.getsampwidth()) != (
            16000,
            1,
            2,
        ):
            raise ValueError(f"Expected 16 kHz mono PCM: {path}")
        return np.frombuffer(source.readframes(source.getnframes()), dtype="<i2")


def shared_ranges(sample):
    old_start = new_start = 0
    ranges = []
    for event in sample["groundTruth"]:
        old, new = event["oldSpan"], event["newSpan"]
        ranges.append((old_start, old["startMs"], new_start, new["startMs"]))
        old_start, new_start = old["endMs"], new["endMs"]
    ranges.append(
        (old_start, sample["oldDurationMs"], new_start, sample["newDurationMs"])
    )
    if any(abs((b - a) - (y - x)) > 1 or b < a for a, b, x, y in ranges):
        raise ValueError(f"Non-identical shared durations: {sample['id']}")
    return ranges


def measure(anchors, ranges, tolerance):
    correct = total = centers = 0
    for anchor in anchors:
        start, end = anchor["oldStartMs"], anchor["oldEndMs"]
        offset = anchor["newStartMs"] - start
        for a, b, x, _ in ranges:
            if abs(x - a - offset) <= tolerance:
                correct += max(0, min(b, end) - max(a, start))
                centers += int(a <= (start + end) / 2 < b)
        total += end - start
    return np.array(
        [correct, total, sum(b - a for a, b, _, _ in ranges), centers, len(anchors)]
    )


def evaluate(manifest_path, tolerance):
    manifest = json.loads(manifest_path.read_text())
    stats = defaultdict(lambda: np.zeros(5, dtype=np.int64))
    for sample in manifest["samples"]:
        if sample["group"] != "challenge":
            continue
        audio = [
            load_wave(manifest_path.parent / sample[key])
            for key in ("oldAudio", "newAudio")
        ]
        ranges = shared_ranges(sample)
        for name, feature, match in (
            ("coarse", signatures, acoustic_map),
            ("fine", fine_signatures, fine_acoustic_map),
        ):
            stats[(sample["language"], name)] += measure(
                match(*(feature(waveform) for waveform in audio)), ranges, tolerance
            )
    return [
        {
            "language": language,
            "method": method,
            "sharedCoverage": float(correct / shared) if shared else None,
            "offTargetFraction": float((total - correct) / total) if total else None,
            "centerAccuracy": float(centers / count) if count else None,
            "anchors": int(count),
        }
        for (language, method), (correct, total, shared, centers, count) in sorted(
            stats.items()
        )
    ]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--tolerance-ms", type=int, default=100)
    args = parser.parse_args()
    print(
        json.dumps(
            {
                "offsetToleranceMs": args.tolerance_ms,
                "results": evaluate(args.manifest, args.tolerance_ms),
            },
            indent=2,
        )
    )

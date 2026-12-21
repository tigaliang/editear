#!/usr/bin/env python3
"""Exercise near-limit audio decoding and acoustic processing without provider requests."""
import argparse
import json
import resource
import sys
import tempfile
import time
import wave
from pathlib import Path

import numpy as np
from editear.acoustic import (
    activity_regions,
    fine_acoustic_map,
    fine_signatures,
    signatures,
)
from editear.audio import decode, peaks

SAMPLE_RATE = 16000
DELAY_SAMPLES = 6000


def write_recording(path, excerpts, samples, delay):
    with wave.open(str(path), "wb") as output:
        output.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
        output.writeframesraw(bytes(delay * 2))
        index = 0
        while samples:
            block = excerpts[index % len(excerpts)][: samples * 2]
            output.writeframesraw(block)
            samples -= len(block) // 2
            index += 1


def run(manifest, minutes):
    excerpts = []
    for sample in json.loads(manifest.read_text())["samples"]:
        if sample["group"] != "challenge":
            continue
        with wave.open(str(manifest.parent / sample["oldAudio"])) as audio:
            if (audio.getframerate(), audio.getnchannels(), audio.getsampwidth()) != (
                16000,
                1,
                2,
            ):
                raise ValueError("Expected 16 kHz mono PCM in challenge corpus")
            excerpts.append(audio.readframes(audio.getnframes()))
    if not excerpts or not all(excerpts):
        raise ValueError("A nonempty challenge corpus is required")
    target = minutes * 60 * SAMPLE_RATE
    started = time.monotonic()
    stages = []
    features = []
    with tempfile.TemporaryDirectory(prefix="editear-long-audio-") as temporary:
        root = Path(temporary)
        for side, delay in (("old", 0), ("new", DELAY_SAMPLES)):
            write_recording(root / f"{side}.wav", excerpts, target, delay)
        for side, delay in (("old", 0), ("new", DELAY_SAMPLES)):
            stage = time.monotonic()
            pcm = root / f"{side}.pcm"
            duration = decode(root / f"{side}.wav", pcm, root / f"{side}.m4a")
            if duration != round((target + delay) / 16):
                raise ValueError(f"Decoded duration differs on {side}")
            data = np.memmap(pcm, dtype="<i2", mode="r")
            waveform = peaks(data, min(43200, max(160, (duration + 249) // 250)))
            coarse = signatures(data)
            activity = activity_regions(data)
            features.append(fine_signatures(data))
            stages.append(
                {
                    "side": side,
                    "durationMs": duration,
                    "waveformPeaks": len(waveform),
                    "coarseFrames": len(coarse),
                    "fineFrames": len(features[-1]),
                    "activityRegions": len(activity),
                    "seconds": round(time.monotonic() - stage, 2),
                }
            )
        anchors = fine_acoustic_map(*features)
        peak_rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return {
            "stages": stages,
            "anchors": len(anchors),
            "totalSeconds": round(time.monotonic() - started, 2),
            "pythonPeakRssBytes": peak_rss
            if sys.platform == "darwin"
            else peak_rss * 1024,
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument(
        "--minutes", type=int, default=179, choices=range(1, 180), metavar="1-179"
    )
    args = parser.parse_args()
    print(json.dumps(run(args.manifest, args.minutes), indent=2))

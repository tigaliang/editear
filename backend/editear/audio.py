"""Decode untrusted media with bounded duration and extract real playback evidence."""
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

from .settings import MAX_DURATION_MS

INPUT_FORMATS = "mp3,wav,mov,flac"
UPLOAD_BLOCK_BYTES = 4 * 1024**2


class AudioError(Exception):
    pass


def run(args: list[str], timeout: int = 300) -> bytes:
    try:
        return subprocess.run(
            args,
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout,
        ).stdout
    except (subprocess.SubprocessError, OSError) as exc:
        raise AudioError("invalid_audio") from exc


def probe(path: Path) -> int:
    data = json.loads(
        run(
            [
                "ffprobe",
                "-v",
                "error",
                "-protocol_whitelist",
                "file,pipe",
                "-format_whitelist",
                INPUT_FORMATS,
                "-show_format",
                "-show_streams",
                "-of",
                "json",
                str(path),
            ],
            30,
        )
    )
    formats = set(data.get("format", {}).get("format_name", "").split(","))
    if not formats.intersection({"mp3", "wav", "mov", "mp4", "m4a", "flac"}):
        raise AudioError("unsupported_format")
    if not any(
        stream.get("codec_type") == "audio" for stream in data.get("streams", [])
    ):
        raise AudioError("invalid_audio")
    try:
        duration = round(float(data["format"]["duration"]) * 1000)
    except (KeyError, ValueError, OverflowError):
        raise AudioError("invalid_audio") from None
    if not 0 < duration <= MAX_DURATION_MS:
        raise AudioError("duration_limit")
    return duration


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def upload_digest(path: Path) -> str:
    """Hash the concatenated SHA-256 digests of fixed 4 MiB file blocks."""
    result = hashlib.sha256()
    with path.open("rb") as source:
        while block := source.read(UPLOAD_BLOCK_BYTES):
            result.update(hashlib.sha256(block).digest())
    return result.hexdigest()


def decode(path: Path, pcm: Path, playback: Path) -> int:
    probe(path)
    run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-protocol_whitelist",
            "file,pipe",
            "-format_whitelist",
            INPUT_FORMATS,
            "-i",
            str(path),
            "-map",
            "0:a:0",
            "-t",
            str(MAX_DURATION_MS / 1000 + 1),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "s16le",
            "-y",
            str(pcm),
        ],
        600,
    )
    duration = round(pcm.stat().st_size / 32)
    if not 0 < duration <= MAX_DURATION_MS:
        raise AudioError("duration_limit")
    run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-protocol_whitelist",
            "file,pipe",
            "-format_whitelist",
            INPUT_FORMATS,
            "-i",
            str(path),
            "-map",
            "0:a:0",
            "-t",
            str(MAX_DURATION_MS / 1000 + 1),
            "-c:a",
            "aac",
            "-b:a",
            "96k",
            "-movflags",
            "+faststart",
            "-y",
            str(playback),
        ],
        600,
    )
    return duration


def peaks(samples: np.ndarray, count: int = 800) -> list[float]:
    count = min(count, len(samples))
    if not count:
        return []
    boundaries = np.linspace(0, len(samples), count + 1, dtype=int)
    return [
        round(float(np.max(np.abs(samples[a:b].astype(np.float32)))) / 32768, 4)
        for a, b in zip(boundaries, boundaries[1:])
    ]


def clip_pcm(path: Path, start_ms: int, end_ms: int) -> np.ndarray:
    data = run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-protocol_whitelist",
            "file,pipe",
            "-format_whitelist",
            INPUT_FORMATS,
            "-ss",
            str(start_ms / 1000),
            "-i",
            str(path),
            "-t",
            str((end_ms - start_ms) / 1000),
            "-map",
            "0:a:0",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "s16le",
            "pipe:1",
        ],
        60,
    )
    samples = np.frombuffer(data, dtype="<i2")
    if not len(samples):
        raise AudioError("invalid_audio")
    return samples

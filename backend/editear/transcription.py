import base64
import hashlib
import io
import json
import os
import time
import wave
import re
import unicodedata
from collections import Counter
from typing import Callable

import httpx
import numpy as np

from .alignment import config_fingerprint
from .settings import CHUNK_SECONDS, CONFIG_VERSION, LANGUAGES, MODE, MODEL, PROVIDERS


class TranscriptionError(Exception):
    pass


def model_versions():
    return {
        "asr": MODEL,
        "providers": PROVIDERS,
        "alignmentFingerprint": config_fingerprint(),
    }


def config_key(language: str) -> str:
    settings = [
        CONFIG_VERSION,
        MODEL,
        PROVIDERS,
        language,
        CHUNK_SECONDS,
        "zdr",
        config_fingerprint(),
    ]
    return hashlib.sha256(json.dumps(settings).encode()).hexdigest()[:24]


def wav_payload(samples: np.ndarray) -> str:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(samples.astype("<i2").tobytes())
    return base64.b64encode(buffer.getvalue()).decode()


def normalize_language(value: str) -> str | None:
    return {
        "english": "en",
        "spanish": "es",
        "portuguese": "pt",
        "chinese": "zh",
        "mandarin": "zh",
        "zh-cn": "zh",
        **{x: x for x in LANGUAGES},
    }.get(value.lower())


def timestamped(response: dict, start_ms: int, duration_ms: int) -> dict:
    """Reject unusable timestamps instead of interpolating unsupported word precision."""
    source = response.get("words")
    granularity = "word"
    if not source:
        source = response.get("segments")
        granularity = "segment"
    tokens = []
    invalid = False
    for part in source or []:
        try:
            text = str(
                part.get("word" if granularity == "word" else "text", "")
            ).strip()
            begin, end = round(float(part["start"]) * 1000), round(
                float(part["end"]) * 1000
            )
            if (
                not text
                or begin < 0
                or begin >= duration_ms
                or end <= begin
                or end > duration_ms + 500
            ):
                invalid = True
                continue
            tokens.append(
                {
                    "text": text,
                    "startMs": start_ms + min(begin, duration_ms),
                    "endMs": start_ms + min(end, duration_ms),
                    "precision": granularity,
                }
            )
        except (KeyError, TypeError, ValueError, OverflowError):
            invalid = True
    tokens.sort(key=lambda token: token["startMs"])
    text = response.get("text", "")
    if not isinstance(text, str):
        raise TranscriptionError("invalid_transcription")

    # A successful blank transcript has insufficient evidence to assert absent speech.
    def compact(value):
        return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", value).casefold())

    displayed = "".join(token["text"] for token in tokens)
    uncertain = invalid or not tokens or compact(text) != compact(displayed)
    return {
        "tokens": tokens,
        "text": text,
        "language": normalize_language(str(response.get("language", ""))),
        "startMs": start_ms,
        "endMs": start_ms + duration_ms,
        "uncertain": uncertain,
    }


class OpenRouter:
    def __init__(self):
        self.key = os.getenv("OPENROUTER_API_KEY")
        if not self.key or (MODE == "cloud" and not PROVIDERS):
            raise TranscriptionError("transcription_unconfigured")
        self.client = httpx.Client(timeout=httpx.Timeout(75, connect=10))
        self.usage = []
        self.attempts = 0

    def close(self):
        self.client.close()

    def chunk(self, samples: np.ndarray, language: str) -> tuple[dict, dict]:
        provider = {"data_collection": "deny", "zdr": True, "allow_fallbacks": False}
        if PROVIDERS:
            provider["only"] = PROVIDERS
        payload = {
            "model": MODEL,
            "input_audio": {"data": wav_payload(samples), "format": "wav"},
            "response_format": "verbose_json",
            "timestamp_granularities": ["word", "segment"],
            "provider": provider,
        }
        if language != "auto":
            payload["language"] = language
        for attempt in range(3):
            try:
                self.attempts += 1
                response = self.client.post(
                    "https://openrouter.ai/api/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {self.key}"},
                    json=payload,
                )
                if response.status_code in {408, 429, 500, 502, 503, 504}:
                    if attempt == 2:
                        raise TranscriptionError("transcription_unavailable")
                    retry_after = response.headers.get("Retry-After", "")
                    delay = int(retry_after) if retry_after.isdigit() else 2**attempt
                    time.sleep(min(15, max(1, delay)))
                    continue
                if response.status_code in {401, 402, 403}:
                    raise TranscriptionError("transcription_access")
                if response.is_error:
                    raise TranscriptionError("transcription_rejected")
                result = response.json()
                if not isinstance(result, dict) or not isinstance(
                    result.get("text"), str
                ):
                    raise TranscriptionError("invalid_transcription")
                usage = {
                    "generationId": response.headers.get("X-Generation-Id"),
                    "usage": result.get("usage"),
                    "provider": result.get("provider"),
                    "model": result.get("model", MODEL),
                    "audioSeconds": len(samples) / 16000,
                }
                self.usage.append(usage)
                return result, usage
            except (httpx.TimeoutException, httpx.NetworkError) as exc:
                if attempt == 2:
                    raise TranscriptionError("transcription_unavailable") from exc
                time.sleep(2**attempt)
        raise TranscriptionError("transcription_unavailable")


def transcribe(
    samples: np.ndarray,
    language: str,
    engine: OpenRouter,
    load_chunk: Callable,
    save_chunk: Callable,
    progress: Callable,
) -> dict:
    chunk_size = CHUNK_SECONDS * 16000
    chunks = []
    for index, start in enumerate(range(0, len(samples), chunk_size)):
        progress(start / len(samples))
        chunk = load_chunk(index)
        if chunk is None:
            # Include context on both sides of the core window. Keep each timestamped
            # token in exactly one core window using its actual midpoint.
            core_end = min(len(samples), start + chunk_size)
            context_start = max(0, start - 16000)
            context_end = min(len(samples), core_end + 16000)
            block = samples[context_start:context_end]
            silent = not np.any(block)
            if silent:
                chunk = {"text": "", "tokens": [], "language": None, "uncertain": False}
                usage = None
            else:
                response, usage = engine.chunk(block, language)
                chunk = timestamped(
                    response, round(context_start / 16), round(len(block) / 16)
                )
            core_start_ms, core_end_ms = round(start / 16), round(core_end / 16)
            chunk["tokens"] = [
                token
                for token in chunk["tokens"]
                if core_start_ms
                <= (token["startMs"] + token["endMs"]) / 2
                < core_end_ms
            ]
            chunk["startMs"], chunk["endMs"] = core_start_ms, core_end_ms
            chunk["uncertain"] = chunk["uncertain"] or (
                not silent and not chunk["tokens"]
            )
            if language != "auto" and chunk["language"] not in {None, language}:
                chunk["uncertain"] = True
            chunk["usage"] = usage
            save_chunk(index, chunk)
        chunks.append(chunk)
    languages = Counter()
    for chunk in chunks:
        if chunk["language"] and chunk["tokens"]:
            languages[chunk["language"]] += chunk["endMs"] - chunk["startMs"]
    detected, duration = languages.most_common(1)[0] if languages else (None, 0)
    if language == "auto":
        if not detected or duration / sum(languages.values()) < 0.8:
            raise TranscriptionError("language_unresolved")
        for chunk in chunks:
            if chunk["language"] and chunk["language"] != detected:
                chunk["uncertain"] = True
    return {
        "language": detected if language == "auto" else language,
        "detectedLanguage": detected,
        "chunks": chunks,
        "tokens": [token for chunk in chunks for token in chunk["tokens"]],
    }

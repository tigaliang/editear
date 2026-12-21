"""Optional local grapheme CTC forced alignment for pinned language models.

The model provides per-frame logits. Viterbi alignment uses those frame scores
to locate the supplied version's own transcription. Unsupported labels, poor
scores, and ambiguous repeated excerpts retain the original timestamp precision.
"""
import hashlib
import json
import os
import tempfile
import unicodedata
from pathlib import Path

import numpy as np


class AlignmentError(Exception):
    pass


def configuration(objects=None):
    value = os.getenv("EDIT_EAR_ALIGNMENT_CONFIG_JSON")
    key = os.getenv("EDIT_EAR_ALIGNMENT_CONFIG_KEY")
    expected = os.getenv("EDIT_EAR_ALIGNMENT_CONFIG_SHA256")
    if not value and key:
        if not objects or not expected or not key.startswith("_models/"):
            raise AlignmentError("invalid_alignment_config")
        try:
            with tempfile.TemporaryDirectory() as temp:
                path = Path(temp) / "config.json"
                objects.download(key, path)
                content = path.read_bytes()
            if hashlib.sha256(content).hexdigest() != expected:
                raise AlignmentError("alignment_config_checksum")
            value = content.decode("utf8")
        except AlignmentError:
            raise
        except Exception:
            raise AlignmentError("alignment_unavailable") from None
    if not value:
        return {}
    try:
        config = json.loads(value)
        if not isinstance(config, dict):
            raise ValueError
        return config
    except ValueError:
        raise AlignmentError("invalid_alignment_config") from None


def config_fingerprint():
    inline = os.getenv("EDIT_EAR_ALIGNMENT_CONFIG_JSON", "")
    key = os.getenv("EDIT_EAR_ALIGNMENT_CONFIG_KEY", "")
    checksum = os.getenv("EDIT_EAR_ALIGNMENT_CONFIG_SHA256", "")
    return (
        hashlib.sha256(json.dumps([inline, key, checksum]).encode()).hexdigest()
        if inline or key
        else None
    )


def ctc_align(
    logits: np.ndarray, labels: list[int], blank: int, minimum_mean_log_probability: float
):
    if (
        logits.ndim != 2
        or not labels
        or len(labels) > 1024
        or not len(logits)
        or len(logits) > 6000
    ):
        raise AlignmentError("invalid_alignment_input")
    if (
        not np.isfinite(logits).all()
        or not 0 <= blank < logits.shape[1]
        or any(not 0 <= label < logits.shape[1] for label in labels)
    ):
        raise AlignmentError("invalid_alignment_input")
    shifted = logits - np.max(logits, axis=1, keepdims=True)
    probs = shifted - np.log(np.exp(shifted).sum(axis=1, keepdims=True))
    states = np.full(2 * len(labels) + 1, blank, dtype=np.int32)
    states[1::2] = labels
    scores = np.full(len(states), -np.inf, dtype=np.float64)
    scores[0] = probs[0, blank]
    scores[1] = probs[0, states[1]]
    parents = np.zeros((len(logits), len(states)), dtype=np.uint8)
    can_skip = np.zeros(len(states), dtype=bool)
    can_skip[2:] = (states[2:] != blank) & (states[2:] != states[:-2])
    for frame in range(1, len(logits)):
        step_one = np.concatenate(([-np.inf], scores[:-1]))
        step_two = np.concatenate(([-np.inf, -np.inf], scores[:-2]))
        step_two[~can_skip] = -np.inf
        options = np.stack((scores, step_one, step_two))
        best = np.argmax(options, axis=0)
        scores = np.max(options, axis=0) + probs[frame, states]
        parents[frame] = best
    state = len(states) - 1 if scores[-1] >= scores[-2] else len(states) - 2
    if not np.isfinite(scores[state]):
        raise AlignmentError("alignment_unreachable")
    path = np.zeros(len(logits), dtype=np.int32)
    for frame in range(len(logits) - 1, -1, -1):
        path[frame] = state
        state -= int(parents[frame, state])
    spans = []
    for index, label in enumerate(labels):
        frames = np.flatnonzero(path == 2 * index + 1)
        if not len(frames) or float(np.mean(probs[frames, label])) < minimum_mean_log_probability:
            raise AlignmentError("alignment_low_score")
        spans.append((int(frames[0]), int(frames[-1]) + 1))
    return spans


class LocalCTC:
    def __init__(self, language, objects):
        model = configuration(objects).get(language)
        if not isinstance(model, dict):
            raise AlignmentError("alignment_unconfigured")
        self.config = model
        self.temp = tempfile.TemporaryDirectory()
        try:
            import onnxruntime as ort

            ort.disable_telemetry_events()

            object_key = model["objectKey"]
            if not object_key.startswith("_models/"):
                raise AlignmentError("invalid_alignment_config")
            target = Path(self.temp.name) / "model.onnx"
            objects.download(object_key, target)
            with target.open("rb") as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != model["sha256"]:
                    raise AlignmentError("alignment_model_checksum")
            self.session = ort.InferenceSession(str(target), providers=["CPUExecutionProvider"])
            self.vocab = {key: int(value) for key, value in model["vocabulary"].items()}
            self.blank = int(model["blankId"])
            self.min_score = float(model["minimumMeanLogProbability"])
            if not -20 <= self.min_score <= 0:
                raise AlignmentError("invalid_alignment_config")
        except AlignmentError:
            self.temp.cleanup()
            raise
        except Exception:
            self.temp.cleanup()
            raise AlignmentError("alignment_unavailable") from None

    def close(self):
        del self.session
        self.temp.cleanup()

    def encode(self, text):
        text = unicodedata.normalize("NFKC", text).strip()
        case = self.config.get("case", "preserve")
        if case == "upper":
            text = text.upper()
        elif case == "lower":
            text = text.lower()
        labels = []
        for character in text:
            if character.isspace():
                character = self.config.get("wordDelimiter", "")
                if not character:
                    continue
                if labels and labels[-1] == self.vocab.get(character):
                    continue
            if character not in self.vocab:
                if unicodedata.category(character).startswith("P"):
                    continue
                raise AlignmentError("alignment_unsupported_label")
            labels.append(self.vocab[character])
        return labels

    def phrase_span(self, samples, text, phrase, absolute_start_ms):
        labels = self.encode(text)
        expected = self.encode(phrase)
        matches = [
            index
            for index in range(len(labels) - len(expected) + 1)
            if labels[index : index + len(expected)] == expected
        ]
        if not expected or len(matches) != 1:
            raise AlignmentError("alignment_ambiguous_phrase")
        audio = samples.astype(np.float32) / 32768
        audio = (audio - audio.mean()) / max(float(audio.std()), 1e-5)
        inputs = {self.config.get("inputName", "input_values"): audio[None, :]}
        if self.config.get("attentionMaskName"):
            inputs[self.config["attentionMaskName"]] = np.ones((1, len(audio)), dtype=np.int64)
        try:
            output = self.session.run([self.config.get("outputName", "logits")], inputs)[0]
        except Exception:
            raise AlignmentError("alignment_unavailable") from None
        logits = np.asarray(output)
        if logits.ndim == 3 and logits.shape[0] == 1:
            logits = logits[0]
        spans = ctc_align(logits, labels, self.blank, self.min_score)
        first = matches[0]
        frame_ms = len(samples) / 16 / len(logits)
        return (
            absolute_start_ms + round(spans[first][0] * frame_ms),
            absolute_start_ms + round(spans[first + len(expected) - 1][1] * frame_ms),
        )

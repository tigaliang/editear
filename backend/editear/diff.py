"""Conservative timestamped comparison baseline.

Machine detections remain suspected until independent evidence and real-corpus
calibration support stronger confidence.
"""
import re
import unicodedata
from bisect import bisect_left, bisect_right

import numpy as np
from difflib import SequenceMatcher

from .acoustic import mismatch_ranges, uncovered_audio
from .numbers import grouped_number, normalize_numbers

FILLERS = {
    "en": {"um", "uh", "erm"},
    "es": {"eh", "em"},
    "pt": {"ã", "hum", "ahn"},
    "zh": {"呃", "嗯"},
}
CRITICAL = re.compile(
    r"\d|[$€£¥%]|\b(no|not|never|nunca|não|sin|million|millions|billion|billions|"
    r"millón|millones|milhão|milhões|thousand|mil|hundred|cien|cem|zero|cero|"
    r"one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|"
    r"uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|veinte|treinta|"
    r"um|uma|dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|vinte|trinta)\b|[零一二三四五六七八九十百千万亿两不没无]",
    re.I,
)


def normalize(text: str) -> str:
    return unicodedata.normalize("NFKC", text).casefold()


def tokens(transcript: dict, language: str) -> list[dict]:
    result = []
    for token in transcript["tokens"]:
        parts = (
            re.findall(
                r"[\u3400-\u9fff]|\d+(?:[.,]\d+)*|[^\W_]+(?:['’][^\W_]+)*|[%$€£¥]",
                token["text"],
                flags=re.UNICODE,
            )
            if language == "zh"
            else re.findall(
                r"\d+(?:[.,]\d+)*|[^\W_]+(?:['’][^\W_]+)*|[%$€£¥]",
                token["text"],
                flags=re.UNICODE,
            )
        )
        for part in parts:
            value = grouped_number(normalize(part), language)
            if value not in FILLERS.get(language, set()):
                result.append(
                    {
                        **token,
                        "text": part,
                        "normalized": value,
                        "precision": "segment"
                        if len(parts) > 1
                        else token["precision"],
                    }
                )
    return normalize_numbers(result, language)


def span(
    sequence: list[dict], start: int, end: int, duration: int, language: str
) -> dict:
    joiner = "" if language == "zh" else " "
    if start == end:
        anchor = sequence[start]["startMs"] if start < len(sequence) else duration
        begin, finish = anchor, anchor
        text = None
        precision = "anchor"
    else:
        parts = sequence[start:end]
        begin = min(p["startMs"] for p in parts)
        finish = max(p["endMs"] for p in parts)
        text = joiner.join(p["text"] for p in parts)
        precision = (
            "segment" if any(p["precision"] == "segment" for p in parts) else "word"
        )
    before = [
        p["text"]
        for p in sequence[max(0, start - 24) : start]
        if p["endMs"] >= begin - 5000
    ]
    after = [
        p["text"] for p in sequence[end : end + 24] if p["startMs"] <= finish + 5000
    ]
    return {
        "startMs": begin,
        "endMs": finish,
        "text": text,
        "precision": precision,
        "contextBefore": joiner.join(before),
        "contextAfter": joiner.join(after),
    }


def region(start: int, end: int) -> dict:
    return {"startMs": start, "endMs": end, "text": None, "precision": "region"}


def item(
    kind: str | None, old: dict, new: dict, evidence: list[str], uncertain: bool = False
) -> dict:
    text = " ".join([old["text"] or "", new["text"] or ""])
    risk = bool(CRITICAL.search(text) or re.search(r"\b[A-Z][a-z]+", text))
    return {
        "kind": kind,
        "oldSpan": old,
        "newSpan": new,
        "evidence": evidence,
        "evidenceClass": "uncertain" if uncertain else "suspected",
        "confidence": "low" if uncertain else "medium",
        "severity": "high" if risk else "normal",
        "reviewStatus": "pending",
        "note": "",
    }


def _acoustic_regions(
    old_sig: list, new_sig: list, equal: list, old: list, new: list
) -> list[dict]:
    result = []
    old_array, new_array = np.asarray(old_sig), np.asarray(new_sig)
    for a, b, x, y in equal:
        if a == b or x == y:
            continue
        for old_start, old_end, new_start, new_end in mismatch_ranges(
            old_array,
            new_array,
            old[a]["startMs"],
            old[b - 1]["endMs"],
            new[x]["startMs"],
            new[y - 1]["endMs"],
        ):
            result.append(
                item(
                    None,
                    region(old_start, old_end),
                    region(new_start, new_end),
                    ["acoustic_mismatch"],
                    True,
                )
            )
    return result


def _text_anchors(old: list, new: list, mapping: list[dict]) -> list[tuple[int, int]]:
    """Select a monotonic sequence of independently mapped, exact word anchors."""
    old_times = sorted(
        ((token["startMs"] + token["endMs"]) // 2, i) for i, token in enumerate(old)
    )
    new_times = sorted(
        ((token["startMs"] + token["endMs"]) // 2, i) for i, token in enumerate(new)
    )
    candidates = {}
    for anchor in mapping:
        old_center = (anchor["oldStartMs"] + anchor["oldEndMs"]) // 2
        new_center = (anchor["newStartMs"] + anchor["newEndMs"]) // 2
        old_range = old_times[
            bisect_left(old_times, (anchor["oldStartMs"], -1)) : bisect_right(
                old_times, (anchor["oldEndMs"], len(old))
            )
        ]
        new_range = new_times[
            bisect_left(new_times, (anchor["newStartMs"], -1)) : bisect_right(
                new_times, (anchor["newEndMs"], len(new))
            )
        ]
        matches = []
        for old_time, a in old_range:
            if not 1 <= a < len(old) - 1:
                continue
            left = old[a - 1 : a + 2]
            if any(t["precision"] != "word" for t in left):
                continue
            for new_time, b in new_range:
                if (
                    not 1 <= b < len(new) - 1
                    or abs((old_time - old_center) - (new_time - new_center)) > 250
                ):
                    continue
                right = new[b - 1 : b + 2]
                if any(t["precision"] != "word" for t in right):
                    continue
                if [t["normalized"] for t in left] == [t["normalized"] for t in right]:
                    matches.append(
                        (abs(old_time - old_center) + abs(new_time - new_center), a, b)
                    )
        if matches:
            score, a, b = min(matches)
            if a not in candidates or score < candidates[a][0]:
                candidates[a] = (score, b)
    # Longest increasing subsequence excludes reordered anchors from the main alignment.
    ordered = sorted((a, b) for a, (_, b) in candidates.items())
    tails = []
    indices = []
    previous = [-1] * len(ordered)
    for index, (_, target) in enumerate(ordered):
        pos = bisect_left(tails, target)
        if pos:
            previous[index] = indices[pos - 1]
        if pos == len(tails):
            tails.append(target)
            indices.append(index)
        else:
            tails[pos] = target
            indices[pos] = index
    if not indices:
        return []
    cursor = indices[-1]
    result = []
    while cursor != -1:
        result.append(ordered[cursor])
        cursor = previous[cursor]
    return list(reversed(result))


def _opcodes(old_values, new_values, anchors):
    old_start = new_start = 0
    for a, x in [*anchors, (len(old_values), len(new_values))]:
        if a < old_start or x < new_start:
            continue
        left, right = old_values[old_start:a], new_values[new_start:x]
        matcher = SequenceMatcher(
            None, left, right, autojunk=len(left) + len(right) > 10000
        )
        for operation, b, c, y, z in matcher.get_opcodes():
            yield operation, b + old_start, c + old_start, y + new_start, z + new_start
        if a < len(old_values):
            yield "equal", a, a + 1, x, x + 1
        old_start, new_start = a + 1, x + 1


def compare(
    old_transcript: dict,
    new_transcript: dict,
    old_duration: int,
    new_duration: int,
    language: str,
    old_signatures: list | None = None,
    new_signatures: list | None = None,
    identical: bool = False,
    old_activity: list | None = None,
    new_activity: list | None = None,
    mapping: list[dict] | None = None,
) -> list[dict]:
    if identical:
        return []
    old, new = tokens(old_transcript, language), tokens(new_transcript, language)
    old_values = [token["normalized"] for token in old]
    new_values = [token["normalized"] for token in new]
    # Limit quadratic matching on very long inputs while still avoiding the popular-token heuristic
    # for ordinary conversations.
    anchors = _text_anchors(old, new, mapping or [])
    result = []
    edits = []
    equal = []
    for operation, a, b, x, y in _opcodes(old_values, new_values, anchors):
        if operation == "equal":
            equal.append((a, b, x, y))
        else:
            edits.append((operation, a, b, x, y))
    # Pair unambiguous exact moved excerpts, preserving both actual locations.
    paired = set()
    for i, (operation, a, b, x, y) in enumerate(edits):
        if operation != "delete" or b - a < 3:
            continue
        candidates = [
            j
            for j, (op, _, _, nx, ny) in enumerate(edits)
            if op == "insert" and old_values[a:b] == new_values[nx:ny]
        ]
        if len(candidates) == 1 and candidates[0] not in paired:
            j = candidates[0]
            _, _, _, nx, ny = edits[j]
            result.append(
                item(
                    "moved",
                    span(old, a, b, old_duration, language),
                    span(new, nx, ny, new_duration, language),
                    ["text_move"],
                )
            )
            paired.update([i, j])
    for i, (op, a, b, x, y) in enumerate(edits):
        if i in paired:
            continue
        result.append(
            item(
                {"insert": "added", "delete": "deleted", "replace": "replaced"}[op],
                span(old, a, b, old_duration, language),
                span(new, x, y, new_duration, language),
                ["text_difference"],
            )
        )
    for side, transcript, activity in [
        ("old", old_transcript, old_activity),
        ("new", new_transcript, new_activity),
    ]:
        chunks = [chunk for chunk in transcript["chunks"] if chunk["uncertain"]]
        gaps = [(chunk["startMs"], chunk["endMs"]) for chunk in chunks]
        if activity is not None:
            gaps += uncovered_audio(activity, transcript["tokens"], chunks)
        for start, end in gaps:
            original = region(start, end)
            # Unknown counterpart uses a null span; there is no validated mapping.
            counterpart = {
                "startMs": None,
                "endMs": None,
                "text": None,
                "precision": "unknown",
            }
            left, right = (
                (original, counterpart) if side == "old" else (counterpart, original)
            )
            result.append(
                item(None, left, right, ["missing_transcript_evidence"], True)
            )
    if old_signatures is not None and new_signatures is not None:
        result.extend(
            _acoustic_regions(old_signatures, new_signatures, equal, old, new)
        )
    result.sort(
        key=lambda row: (
            row["newSpan"]["startMs"]
            if row["newSpan"]["startMs"] is not None
            else (row["oldSpan"]["startMs"] or 0),
            row["oldSpan"]["startMs"] or 0,
        )
    )
    for index, row in enumerate(result):
        row["id"] = f"change-{index+1:05}"
    return result


REQUEST_STOPWORDS = {
    "the",
    "to",
    "a",
    "an",
    "and",
    "of",
    "for",
    "please",
    "check",
    "change",
    "remove",
    "add",
    "el",
    "la",
    "los",
    "las",
    "de",
    "del",
    "y",
    "por",
    "para",
    "favor",
    "revisar",
    "o",
    "os",
    "as",
    "da",
    "do",
    "e",
    "verificar",
    "por",
    "favor",
}


def request_words(text):
    return (
        set(re.findall(r"[\u3400-\u9fff]|[^\W_]+", normalize(text))) - REQUEST_STOPWORDS
    )


def request_timecodes(text):
    result = []
    for match in re.finditer(r"(?<!\d)(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?!\d)", text):
        hours, minutes, seconds = match.groups()
        if int(seconds) < 60:
            result.append(
                (int(hours or 0) * 3600 + int(minutes) * 60 + int(seconds)) * 1000
            )
    return result


def match_requests(requests: list[dict], items: list[dict]) -> list[dict]:
    for request in requests:
        words = request_words(request["text"])
        times = request_timecodes(request["text"])
        candidates = []
        for change in items:
            old, new = change["oldSpan"], change["newSpan"]
            evidence = request_words(" ".join([old["text"] or "", new["text"] or ""]))
            overlap = len(words.intersection(evidence))
            distances = [
                abs(time - span["startMs"])
                for time in times
                for span in (old, new)
                if span["startMs"] is not None
            ]
            time_score = 3 if distances and min(distances) <= 15000 else 0
            if overlap or time_score:
                score = overlap / max(1, len(words)) + time_score
                candidates.append((score, change["id"]))
        candidates.sort(reverse=True)
        request["matchedItemIds"] = [candidate[1] for candidate in candidates[:3]]
        request["reviewStatus"] = "pending"
        request["note"] = ""
    return requests

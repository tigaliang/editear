"""Independent local re-recognition of prioritized evidence, with bounded model calls."""
from .audio import AudioError, clip_pcm
from .alignment import AlignmentError
from .diff import tokens
from .transcription import TranscriptionError, timestamped


def normalized(text, language):
    raw = {"tokens": [{"text": text or "", "startMs": 0, "endMs": 1, "precision": "segment"}]}
    return [token["normalized"] for token in tokens(raw, language)]


def contains(phrase, sequence):
    return bool(phrase) and any(
        sequence[index : index + len(phrase)] == phrase
        for index in range(len(sequence) - len(phrase) + 1)
    )


def refine(span, chunk, language):
    if span["precision"] != "segment" or span["text"] is None:
        return False
    phrase = normalized(span["text"], language)
    timed = tokens({"tokens": chunk["tokens"]}, language)
    values = [token["normalized"] for token in timed]
    matches = []
    for index in range(len(values) - len(phrase) + 1):
        if phrase and values[index : index + len(phrase)] == phrase:
            excerpt = timed[index : index + len(phrase)]
            if all(token["precision"] == "word" for token in excerpt):
                start, end = excerpt[0]["startMs"], excerpt[-1]["endMs"]
                if start < span["endMs"] and end > span["startMs"]:
                    matches.append((start, end))
    if len(matches) != 1:
        return False
    span.update(startMs=matches[0][0], endMs=matches[0][1], precision="word")
    return True


def verification_candidates(items, limit):
    eligible = [
        item
        for item in items
        if item["kind"] is not None
        and (
            item["severity"] == "high"
            or any(item[side]["precision"] == "segment" for side in ("oldSpan", "newSpan"))
        )
        and all(
            item[side]["startMs"] is not None
            and item[side]["endMs"] is not None
            and item[side]["endMs"] - item[side]["startMs"] <= 24000
            for side in ("oldSpan", "newSpan")
        )
    ]
    eligible.sort(key=lambda item: item["severity"] != "high")
    return eligible[:limit], eligible[limit:]


def verify_candidate(item, engine, paths, durations, language, aligner=None):
    chunks = {}
    refined = False
    for side in ("old", "new"):
        span = item[f"{side}Span"]
        start = max(0, span["startMs"] - 3000)
        end = min(durations[side], span["endMs"] + 3000)
        samples = clip_pcm(paths[side], start, end)
        response, usage = engine.chunk(samples, language)
        chunk = timestamped(response, start, round(len(samples) / 16))
        chunks[side] = {
            "text": chunk["text"],
            "startMs": chunk["startMs"],
            "endMs": chunk["endMs"],
            "usage": usage,
        }
        refined = refine(span, chunk, language) or refined
        if aligner and span["precision"] == "segment" and span["text"]:
            try:
                a, b = aligner.phrase_span(samples, chunk["text"], span["text"], start)
                if a < span["endMs"] and b > span["startMs"]:
                    span.update(
                        startMs=a, endMs=b, precision="character" if language == "zh" else "word"
                    )
                    if "ctc_alignment_refined" not in item["evidence"]:
                        item["evidence"].append("ctc_alignment_refined")
            except AlignmentError:
                if "ctc_alignment_uncertain" not in item["evidence"]:
                    item["evidence"].append("ctc_alignment_uncertain")
    old_text, new_text = normalized(item["oldSpan"]["text"], language), normalized(
        item["newSpan"]["text"], language
    )
    old_local, new_local = normalized(chunks["old"]["text"], language), normalized(
        chunks["new"]["text"], language
    )
    kind = item["kind"]
    if kind == "added":
        supported = contains(new_text, new_local) and not contains(new_text, old_local)
    elif kind == "deleted":
        supported = contains(old_text, old_local) and not contains(old_text, new_local)
    else:
        supported = contains(old_text, old_local) and contains(new_text, new_local)
        if kind == "replaced":
            supported = (
                supported
                and not contains(old_text, new_local)
                and not contains(new_text, old_local)
            )
    item["evidence"].append(
        "local_transcription_consistent" if supported else "local_transcription_conflict"
    )
    if refined:
        item["evidence"].append("local_timestamp_refined")
    if not supported:
        item["confidence"] = "low"
    return {"itemId": item["id"], "consistent": supported, "chunks": chunks}


def verify_items(items, engine, paths, durations, language, progress, limit=12, aligner=None):
    candidates, skipped = verification_candidates(items, limit)
    for item in skipped:
        item["evidence"].append("local_verification_deferred")
    results = []
    for item in candidates:
        progress()
        try:
            results.append(verify_candidate(item, engine, paths, durations, language, aligner))
        except (TranscriptionError, AudioError):
            item["evidence"].append("local_verification_unavailable")
            item["confidence"] = "low"
    return results

"""Uncalibrated, independent spectral anchors and local acoustic comparison.

Each feature represents 250 ms on the original timeline. Anchors establish local
correspondence; they never assert semantic equality or expose a confidence score.
"""
from collections import defaultdict

import numpy as np

HOP_MS = 250
HOP_SAMPLES = 4000


def signatures(samples: np.ndarray) -> list[list[float]]:
    output = []
    window = np.hanning(400)
    for start in range(0, len(samples), HOP_SAMPLES):
        block = samples[start : start + HOP_SAMPLES].astype(np.float32)
        frame_count = len(block) // 400
        if not frame_count or np.max(np.abs(block)) == 0:
            output.append([0.0] * 24)
            continue
        spectra = np.abs(
            np.fft.rfft(
                block[: frame_count * 400].reshape(frame_count, 400) * window, axis=1
            )
        )
        # Center log-energy to reduce the effect of overall recording gain.
        bands = np.array(
            [
                np.log1p(spectra[:, i : i + 8].mean(axis=1)).mean()
                for i in range(1, 193, 8)
            ]
        )
        bands -= bands.mean()
        norm = np.linalg.norm(bands)
        if norm:
            bands /= norm
        output.append(bands.round(5).tolist())
    return output


def activity_regions(samples: np.ndarray) -> list[dict]:
    """Conservative possible-audio regions; energy is not a speech classifier."""
    energy = np.array(
        [
            float(
                np.sqrt(np.mean(samples[i : i + HOP_SAMPLES].astype(np.float32) ** 2))
            )
            for i in range(0, len(samples), HOP_SAMPLES)
        ]
    )
    if not len(energy):
        return []
    # A low absolute floor prevents obvious digital silence from adding review work.
    threshold = max(
        12.0, min(float(np.percentile(energy, 20)) * 2.0, float(energy.max()) * 0.05)
    )
    output = []
    start = None
    for i, value in enumerate(np.append(energy, 0)):
        if value >= threshold and start is None:
            start = i
        if value < threshold and start is not None:
            output.append(
                {
                    "startMs": start * HOP_MS,
                    "endMs": min(i * HOP_MS, round(len(samples) / 16)),
                }
            )
            start = None
    return output


def _fingerprint(features: np.ndarray, start: int) -> tuple | None:
    window = features[start : start + 4]
    if len(window) < 4 or np.any(np.linalg.norm(window, axis=1) < 0.1):
        return None
    # A rank-based signature is insensitive to gain and small coefficient shifts.
    strongest = np.argsort(window, axis=1)[:, -2:]
    return tuple(int(i) for i in strongest.flatten())


def acoustic_map(old: list, new: list) -> list[dict]:
    """Identify unambiguous local anchors, including non-monotonic correspondences."""
    old_array, new_array = np.asarray(old), np.asarray(new)
    if len(old_array) < 4 or len(new_array) < 4:
        return []
    old_index = defaultdict(list)
    new_index = defaultdict(list)
    for i in range(0, len(old_array) - 3, 4):
        key = _fingerprint(old_array, i)
        if key is not None:
            old_index[key].append(i)
    for i in range(len(new_array) - 3):
        key = _fingerprint(new_array, i)
        if key is not None:
            new_index[key].append(i)
    anchors = []
    for key, old_positions in old_index.items():
        new_positions = new_index.get(key, [])
        if len(old_positions) != 1 or len(new_positions) != 1:
            continue
        a, b = old_positions[0], new_positions[0]
        distances = np.linalg.norm(old_array[a : a + 4] - new_array[b : b + 4], axis=1)
        if float(np.max(distances)) < 0.35:
            anchors.append((a, b))
    anchors.sort()
    merged = []
    for old_start, new_start in anchors:
        if merged and merged[-1][1] == old_start and merged[-1][3] == new_start:
            merged[-1][1] += 4
            merged[-1][3] += 4
        else:
            merged.append([old_start, old_start + 4, new_start, new_start + 4])
    return [
        {
            "oldStartMs": a * HOP_MS,
            "oldEndMs": b * HOP_MS,
            "newStartMs": x * HOP_MS,
            "newEndMs": y * HOP_MS,
        }
        for a, b, x, y in merged
    ]


def mismatch_ranges(
    old: list, new: list, old_start: int, old_end: int, new_start: int, new_end: int
):
    """Flag sustained feature disagreements around a text-aligned local time mapping."""
    if old_end - old_start < 500 or new_end - new_start < 500:
        return []
    old_array, new_array = np.asarray(old), np.asarray(new)
    first = max(0, old_start // HOP_MS)
    last = min(len(old_array), (old_end + HOP_MS - 1) // HOP_MS)
    if first >= last or not len(new_array):
        return []
    result = []
    mismatch_start = None
    ratio = (new_end - new_start) / (old_end - old_start)
    for index in range(first, last + 1):
        mismatch = False
        if index < last:
            position = new_start + (index * HOP_MS - old_start) * ratio
            center = round(position / HOP_MS)
            left = max(0, center - 2)
            right = min(len(new_array), center + 3)
            if left < right:
                distances = np.linalg.norm(
                    new_array[left:right] - old_array[index], axis=1
                )
                mismatch = float(np.min(distances)) > 0.55
        if mismatch and mismatch_start is None:
            mismatch_start = index
        if not mismatch and mismatch_start is not None:
            if index - mismatch_start >= 4:
                a = max(old_start, mismatch_start * HOP_MS)
                b = min(old_end, index * HOP_MS)
                x = max(new_start, round(new_start + (a - old_start) * ratio))
                y = min(new_end, round(new_start + (b - old_start) * ratio))
                if b > a and y > x:
                    result.append((a, b, x, y))
            mismatch_start = None
    return result


def uncovered_audio(
    activity: list[dict], tokens: list[dict], skipped: list[dict]
) -> list[tuple[int, int]]:
    """Return possibly audible ranges lacking transcript evidence, avoiding duplicate failed chunks."""
    covered = sorted(
        [(t["startMs"], t["endMs"]) for t in tokens]
        + [(r["startMs"], r["endMs"]) for r in skipped]
    )
    merged = []
    for start, end in covered:
        if merged and start <= merged[-1][1] + 250:
            merged[-1][1] = max(end, merged[-1][1])
        else:
            merged.append([start, end])
    result = []
    index = 0
    for r in activity:
        start, end = r["startMs"], r["endMs"]
        while index < len(merged) and merged[index][1] <= start:
            index += 1
        current = start
        for position in range(index, len(merged)):
            a, b = merged[position]
            if a >= end:
                break
            if a - current >= 2000:
                result.append((current, min(a, end)))
            current = max(current, b)
            if current >= end:
                break
        if end - current >= 2000:
            result.append((current, end))
    return result


# A separate finer index supplies alignment anchors. The coarse feature stream
# remains suitable for the existing sustained-mismatch diagnostic.
FINE_HOP_MS = 25
FINE_HOP_SAMPLES = 400
FINE_WINDOW = 40
FINE_STEP = 20
SPECTRAL_BANDS = 24
_INDEX_FRAMES = np.arange(2, FINE_WINDOW, 5)
# Fixed projections are part of the versioned analysis configuration.
_PROJECTIONS = (
    np.random.default_rng(42)
    .standard_normal((len(_INDEX_FRAMES) * SPECTRAL_BANDS, 48))
    .astype(np.float32)
)
_HASH_WEIGHTS = 1 << np.arange(12, dtype=np.uint16)


def fine_signatures(samples: np.ndarray) -> np.ndarray:
    """Gain-normalized 100 ms spectral envelopes sampled every 25 ms.

    Bounded FFT batches avoid materializing an episode-length FFT array. The
    finer hop lets the index distinguish offsets smaller than a spoken word.
    """
    count = len(samples) // FINE_HOP_SAMPLES
    if not count:
        return np.empty((0, SPECTRAL_BANDS), dtype=np.float16)
    frames = np.asarray(samples[: count * FINE_HOP_SAMPLES]).reshape(
        -1, FINE_HOP_SAMPLES
    )
    result = np.zeros((count, SPECTRAL_BANDS), dtype=np.float32)
    audible = np.zeros(count, dtype=bool)
    window = np.hanning(FINE_HOP_SAMPLES).astype(np.float32)
    for start in range(0, count, 2048):
        block = frames[start : start + 2048].astype(np.float32)
        audible[start : start + len(block)] = np.max(np.abs(block), axis=1) >= 12
        spectrum = np.abs(np.fft.rfft(block * window, axis=1))
        bands = spectrum[:, 1:193].reshape(-1, SPECTRAL_BANDS, 8).mean(axis=2)
        result[start : start + len(block)] = np.log1p(bands)

    padded = np.pad(result, ((1, 2), (0, 0)), mode="edge")
    smoothed = sum(padded[i : i + count] for i in range(4)) / 4
    smoothed -= smoothed.mean(axis=1, keepdims=True)
    norms = np.linalg.norm(smoothed, axis=1, keepdims=True)
    smoothed /= np.maximum(norms, 1e-6)
    smoothed[~audible] = 0
    return smoothed.astype(np.float16)


def _index_keys(features: np.ndarray, starts: np.ndarray) -> np.ndarray:
    """Four independent 12-bit projection hashes propose approximate 1s matches."""
    result = np.empty((len(starts), 4), dtype=np.uint16)
    for index in range(0, len(starts), 2048):
        batch = starts[index : index + 2048]
        vectors = features[batch[:, None] + _INDEX_FRAMES].reshape(len(batch), -1)
        projected = vectors @ _PROJECTIONS > 0
        result[index : index + len(batch)] = np.sum(
            projected.reshape(-1, 4, 12) * _HASH_WEIGHTS, axis=2
        )
    return result


def _verified_candidates(
    old: np.ndarray, new: np.ndarray
) -> list[tuple[int, list[tuple[int, float]]]]:
    old_starts = np.arange(0, len(old) - FINE_WINDOW + 1, FINE_STEP)
    new_starts = np.arange(0, len(new) - FINE_WINDOW + 1)
    old_keys, new_keys = _index_keys(old, old_starts), _index_keys(new, new_starts)
    orders = [np.argsort(new_keys[:, i]) for i in range(4)]
    sorted_keys = [new_keys[orders[i], i] for i in range(4)]
    output = []
    frame_offsets = np.arange(FINE_WINDOW)
    for start, keys in zip(old_starts, old_keys):
        reference = old[start : start + FINE_WINDOW]
        if np.count_nonzero(np.linalg.norm(reference, axis=1) > 0.1) < FINE_WINDOW / 2:
            continue
        buckets = []
        for i, key in enumerate(keys):
            left, right = np.searchsorted(
                sorted_keys[i], key, side="left"
            ), np.searchsorted(sorted_keys[i], key, side="right")
            # Highly repetitive buckets give no useful independent evidence and
            # bounding them also protects long uniform recordings from quadratic work.
            if 0 < right - left <= 1000:
                buckets.append(orders[i][left:right])
        if not buckets:
            continue
        candidates = np.unique(np.concatenate(buckets))
        coarse = np.linalg.norm(
            new[candidates[:, None] + _INDEX_FRAMES] - reference[_INDEX_FRAMES], axis=2
        ).mean(axis=1)
        finalists = candidates[np.argsort(coarse)[:60]]
        distances = np.linalg.norm(
            new[finalists[:, None] + frame_offsets] - reference, axis=2
        )
        scores = distances.mean(axis=1)
        p90 = np.quantile(distances, 0.9, axis=1)
        accepted = []
        for j in np.argsort(scores):
            if scores[j] > 0.20 or p90[j] > 0.38:
                continue
            position = int(finalists[j])
            # Adjacent candidates are alternative offsets for the same excerpt.
            if any(abs(position - other) < 10 for other, _ in accepted):
                continue
            accepted.append((position, float(scores[j])))
        if accepted:
            output.append((int(start), accepted))
    return output


def _offset_penalty(previous: int, current: int) -> float:
    # Resynchronization is allowed after substantial inserts/deletes. Competing
    # placements of repeated material are biased toward locally consistent offsets.
    return min(5.0, 1.2 * abs(current - previous) / FINE_WINDOW)


def _monotonic_chain(
    candidates: list[tuple[int, list[tuple[int, float]]]], old_size: int, new_size: int
) -> dict[int, int]:
    # A bounded beam retains plausible alignment paths without a quadratic search
    # over all pairs from a long episode. Backpointers store only selected anchors.
    nodes = []
    beam = [(0.0, -FINE_WINDOW, -FINE_WINDOW, -1)]
    for old_start, alternatives in candidates:
        pool = beam[:]
        for new_start, distance in alternatives:
            options = [
                (
                    score
                    - _offset_penalty(
                        previous_new - previous_old, new_start - old_start
                    ),
                    node,
                )
                for score, previous_old, previous_new, node in beam
                if previous_new + FINE_STEP <= new_start
            ]
            if not options:
                continue
            score, parent = max(options)
            score += 1.0 - 2.0 * distance
            index = len(nodes)
            nodes.append((old_start, new_start, parent))
            pool.append((score, old_start, new_start, index))
        pool.sort(reverse=True)
        seen = set()
        beam = []
        for state in pool:
            position = (state[1], state[2])
            if position in seen:
                continue
            seen.add(position)
            beam.append(state)
            if len(beam) == 128:
                break
    _, _, _, cursor = max(
        beam,
        key=lambda state: state[0]
        - _offset_penalty(state[2] - state[1], new_size - old_size),
    )
    result = {}
    while cursor != -1:
        old_start, new_start, cursor = nodes[cursor]
        result[old_start] = new_start
    return dict(sorted(result.items()))


def fine_acoustic_map(old: np.ndarray, new: np.ndarray) -> list[dict]:
    """Locally verified, ordered anchors for constraining text comparison.

    The approximate search and beam propose an alignment only. An anchor also
    needs a distinctive candidate or nearby independently distinctive support,
    and a matching audible inner window. Ambiguous repetitions are omitted.
    """
    from bisect import bisect_left, bisect_right

    old_array, new_array = np.asarray(old, dtype=np.float32), np.asarray(
        new, dtype=np.float32
    )
    if min(len(old_array), len(new_array)) < FINE_WINDOW:
        return []
    candidates = _verified_candidates(old_array, new_array)
    chosen = _monotonic_chain(candidates, len(old_array), len(new_array))
    distinctive = {}
    for start, matches in candidates:
        if start not in chosen:
            continue
        best_position, best_score = matches[0]
        distinct = len(matches) == 1 or matches[1][1] - best_score > 0.065
        if distinct and abs(chosen[start] - best_position) <= 3:
            distinctive[start] = chosen[start]
    distinctive_starts = sorted(distinctive)

    anchors = []
    for old_start, new_start in chosen.items():
        if old_start not in distinctive:
            left = bisect_left(distinctive_starts, old_start - 160)
            right = bisect_right(distinctive_starts, old_start + 160)
            if not any(
                abs((new_start - old_start) - (distinctive[t] - t)) <= 4
                for t in distinctive_starts[left:right]
            ):
                continue
        # Return the inner 500ms: the broader 1s context was used for search,
        # and a cut close to a window edge must not imply a mapped interval.
        begin, end = 10, 30
        a, b = old_start + begin, new_start + begin
        left, right = old_array[a : old_start + end], new_array[b : new_start + end]
        distances = np.linalg.norm(left - right, axis=1)
        if np.mean(distances) > 0.16 or np.max(distances) > 0.40:
            continue
        if not np.all(np.linalg.norm(left, axis=1) > 0.1):
            continue
        anchors.append(
            {
                "oldStartMs": a * FINE_HOP_MS,
                "oldEndMs": (old_start + end) * FINE_HOP_MS,
                "newStartMs": b * FINE_HOP_MS,
                "newEndMs": (new_start + end) * FINE_HOP_MS,
            }
        )
    # A handful of ambiguous placements on a largely unmatched recording is
    # insufficient for imposing hard transcript partitions. Text diff proceeds
    # independently when the local acoustic support is too sparse.
    verified_ms = sum(a["oldEndMs"] - a["oldStartMs"] for a in anchors)
    if verified_ms < min(len(old_array), len(new_array)) * FINE_HOP_MS * 0.10:
        return []
    return anchors

#!/usr/bin/env python3
"""Generate accurately cut, synthetic four-language critical-edit fixtures using macOS speech."""
import argparse
import json
import subprocess
import tempfile
import wave
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

LANGUAGES = {
    "en": {
        "voices": ["Samantha", "Daniel"],
        "before": [
            "The final reported figure is",
            "Our guest confirmed",
            "The production note lists",
            "The correct amount is",
            "The report specifies",
        ],
        "after": ["according to our records.", "Please verify this before publishing."],
        "scale": "million",
        "units": ["euros", "dollars"],
        "negative": ["The payment is", "not", "approved."],
        "nameContext": ["Our producer contacted", "about the final edit."],
        "names": [
            ("Marta", "Maria"),
            ("Daniel", "David"),
            ("Anna", "Emma"),
            ("Laura", "Lara"),
            ("Michael", "Matthew"),
            ("Robin", "Ruben"),
            ("Helen", "Ellen"),
            ("Alex", "Alice"),
            ("Sam", "Samuel"),
            ("Maya", "Mia"),
        ],
    },
    "es": {
        "voices": ["Mónica", "Paulina"],
        "before": [
            "La cifra final es",
            "La invitada confirmó",
            "La nota de producción indica",
            "El importe correcto es",
            "El informe especifica",
        ],
        "after": ["según nuestros registros.", "Confírmalo antes de publicar."],
        "scale": "millones",
        "units": ["euros", "dólares"],
        "negative": ["El importe", "no", "figura en el informe."],
        "nameContext": ["La productora contactó a", "sobre la edición final."],
        "names": [
            ("Marta", "María"),
            ("Daniel", "David"),
            ("Ana", "Emma"),
            ("Laura", "Lara"),
            ("Miguel", "Manuel"),
            ("Elena", "Helena"),
            ("Álex", "Alicia"),
            ("Sara", "Sonia"),
            ("Lucía", "Luisa"),
            ("Clara", "Carla"),
        ],
    },
    "pt": {
        "voices": ["Luciana", "Joana"],
        "before": [
            "O valor final é",
            "A convidada confirmou",
            "A nota de produção indica",
            "O valor correto é",
            "O relatório especifica",
        ],
        "after": ["de acordo com nossos registros.", "Confirme antes de publicar."],
        "scale": "milhões",
        "units": ["euros", "dólares"],
        "negative": ["O valor", "não", "foi aprovado."],
        "nameContext": ["A produtora entrou em contato com", "sobre a edição final."],
        "names": [
            ("Marta", "Maria"),
            ("Daniel", "David"),
            ("Ana", "Emma"),
            ("Laura", "Lara"),
            ("Miguel", "Manuel"),
            ("João", "José"),
            ("Elena", "Helena"),
            ("Sara", "Sônia"),
            ("Luísa", "Lúcia"),
            ("Clara", "Carla"),
        ],
    },
    "zh": {
        "voices": ["Tingting", "Meijia"],
        "before": ["最终报告的数字为", "嘉宾确认数字为", "制作记录中的金额是", "正确的数值是", "报告明确列出了"],
        "after": ["请在发布前核对。", "以上内容来自本期记录。"],
        "scale": "万",
        "units": ["美元", "欧元"],
        "negative": ["这笔款项", "不", "需要核对。"],
        "nameContext": ["我们的制作人联系了", "沟通最终剪辑。"],
        "names": [
            ("陈明", "陈鸣"),
            ("李晨", "李成"),
            ("王宁", "王凝"),
            ("周林", "周琳"),
            ("张晓", "张小"),
            ("刘洋", "刘扬"),
            ("何静", "何靖"),
            ("林悦", "林月"),
            ("赵新", "赵欣"),
            ("孙雨", "孙宇"),
        ],
    },
}
SAMPLE_RATE = 16000
SILENCE = b"\0" * (SAMPLE_RATE // 5 * 2)


def number_words(value, language):
    if language == "en":
        small = [
            "zero",
            "one",
            "two",
            "three",
            "four",
            "five",
            "six",
            "seven",
            "eight",
            "nine",
            "ten",
            "eleven",
            "twelve",
            "thirteen",
            "fourteen",
            "fifteen",
            "sixteen",
            "seventeen",
            "eighteen",
            "nineteen",
        ]
        tens = [
            "",
            "",
            "twenty",
            "thirty",
            "forty",
            "fifty",
            "sixty",
            "seventy",
            "eighty",
            "ninety",
        ]
        if value < 20:
            return small[value]
        if value < 100:
            return tens[value // 10] + (" " + small[value % 10] if value % 10 else "")
        return (
            small[value // 100]
            + " hundred"
            + (" " + number_words(value % 100, language) if value % 100 else "")
        )
    if language == "es":
        small = [
            "cero",
            "uno",
            "dos",
            "tres",
            "cuatro",
            "cinco",
            "seis",
            "siete",
            "ocho",
            "nueve",
            "diez",
            "once",
            "doce",
            "trece",
            "catorce",
            "quince",
            "dieciséis",
            "diecisiete",
            "dieciocho",
            "diecinueve",
            "veinte",
        ]
        tens = [
            "",
            "",
            "veinte",
            "treinta",
            "cuarenta",
            "cincuenta",
            "sesenta",
            "setenta",
            "ochenta",
            "noventa",
        ]
        if value <= 20:
            return small[value]
        if value < 30:
            return "veinti" + small[value % 10]
        if value < 100:
            return tens[value // 10] + (" y " + small[value % 10] if value % 10 else "")
        if value == 100:
            return "cien"
        hundred = ["", "ciento", "doscientos", "trescientos", "cuatrocientos"]
        return hundred[value // 100] + (
            " " + number_words(value % 100, language) if value % 100 else ""
        )
    if language == "pt":
        small = [
            "zero",
            "um",
            "dois",
            "três",
            "quatro",
            "cinco",
            "seis",
            "sete",
            "oito",
            "nove",
            "dez",
            "onze",
            "doze",
            "treze",
            "quatorze",
            "quinze",
            "dezesseis",
            "dezessete",
            "dezoito",
            "dezenove",
        ]
        tens = [
            "",
            "",
            "vinte",
            "trinta",
            "quarenta",
            "cinquenta",
            "sessenta",
            "setenta",
            "oitenta",
            "noventa",
        ]
        if value < 20:
            return small[value]
        if value < 100:
            return tens[value // 10] + (" e " + small[value % 10] if value % 10 else "")
        if value == 100:
            return "cem"
        hundred = ["", "cento", "duzentos", "trezentos", "quatrocentos"]
        return hundred[value // 100] + (
            " e " + number_words(value % 100, language) if value % 100 else ""
        )
    digits = "零一二三四五六七八九"
    if value < 10:
        return digits[value]
    if value < 100:
        return (
            (digits[value // 10] if value // 10 > 1 else "")
            + "十"
            + (digits[value % 10] if value % 10 else "")
        )
    return (
        digits[value // 100]
        + "百"
        + (
            "零" + digits[value % 100]
            if 0 < value % 100 < 10
            else number_words(value % 100, "zh")
            if value % 100
            else ""
        )
    )


def amount(value, language):
    pack = LANGUAGES[language]
    space = "" if language == "zh" else " "
    word = number_words(value, language)
    return f"{value}{space}{pack['scale']}", [f"{word}{space}{pack['scale']}"], [str(value), word]


def event_cases(language):
    pack = LANGUAGES[language]
    for index in range(40):
        old, old_alias, old_terms = amount(index + 2, language)
        new, new_alias, new_terms = amount((index + 2) * 10, language)
        yield {
            "kind": "replaced",
            "category": "number",
            "before": pack["before"][index % 5],
            "after": pack["after"][index % 2],
            "old": old,
            "new": new,
            "oldAliases": old_alias,
            "newAliases": new_alias,
            "oldTerms": old_terms,
            "newTerms": new_terms,
        }
    for index in range(20):
        value = index + 2
        sep = "" if language == "zh" else " "
        old, new = (f"{value}{sep}{unit}" for unit in pack["units"])
        yield {
            "kind": "replaced",
            "category": "unit",
            "before": pack["before"][index % 5],
            "after": pack["after"][index % 2],
            "old": old,
            "new": new,
            "oldTerms": [pack["units"][0]],
            "newTerms": [pack["units"][1]],
        }
    for index in range(20):
        old, new = pack["names"][index % 10]
        if index >= 10:
            old, new = new, old
        yield {
            "kind": "replaced",
            "category": "name",
            "before": pack["nameContext"][0],
            "after": pack["nameContext"][1],
            "old": old,
            "new": new,
            "oldTerms": [old],
            "newTerms": [new],
        }
    before, word, after = pack["negative"]
    for index in range(10):
        yield {
            "kind": "added" if index % 2 == 0 else "deleted",
            "category": "negation",
            "before": before,
            "after": after,
            "old": "" if index % 2 == 0 else word,
            "new": word if index % 2 == 0 else "",
            "oldTerms": [word] if index % 2 else [],
            "newTerms": [word] if index % 2 == 0 else [],
        }
    for index, pair in enumerate(pack["names"]):
        name = pair[0]
        yield {
            "kind": "added" if index % 2 == 0 else "deleted",
            "category": "name",
            "before": pack["nameContext"][0],
            "after": pack["nameContext"][1],
            "old": "" if index % 2 == 0 else name,
            "new": name if index % 2 == 0 else "",
            "oldTerms": [name] if index % 2 else [],
            "newTerms": [name] if index % 2 == 0 else [],
        }


@lru_cache(maxsize=2048)
def speech(text, voice, rate):
    if not text:
        return b""
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "clip.aiff"
        subprocess.run(
            ["say", "-v", voice, "-r", str(rate), "-o", str(path), text],
            check=True,
            timeout=60,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        result = subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-i",
                str(path),
                "-ac",
                "1",
                "-ar",
                str(SAMPLE_RATE),
                "-f",
                "s16le",
                "pipe:1",
            ],
            check=True,
            timeout=60,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        ).stdout
        if len(result) < 320 or not any(result):
            raise RuntimeError(f"Speech synthesis produced no audio for {voice}")
        return result


def wave_file(path, parts):
    with wave.open(str(path), "wb") as stream:
        stream.setnchannels(1)
        stream.setsampwidth(2)
        stream.setframerate(SAMPLE_RATE)
        stream.writeframes(b"".join(parts))


def milliseconds(byte_count):
    return round(byte_count / (SAMPLE_RATE * 2) * 1000)


def build_sample(output, language, index, cases, workers=4):
    pack = LANGUAGES[language]
    voice = pack["voices"][index % len(pack["voices"])]
    rate = [145, 165, 185][index % 3]
    # Synthesize independent source clips ahead of time and reuse exact PCM for both cuts.
    phrases = {
        case[key] for case in cases for key in ("before", "after", "old", "new") if case[key]
    }
    if workers > 1:
        try:
            with ThreadPoolExecutor(max_workers=workers) as pool:
                list(pool.map(lambda text: speech(text, voice, rate), phrases))
        except (RuntimeError, subprocess.SubprocessError):
            # Some native voice engines serialize requests; use the same voice sequentially.
            for text in phrases:
                speech(text, voice, rate)
    # Identical before/after PCM is reused in both versions, so edited clips have exact anchors.
    old_parts = []
    new_parts = []
    lengths = {"old": 0, "new": 0}
    truth = []
    for case in cases:
        before = speech(case["before"], voice, rate)
        after = speech(case["after"], voice, rate)
        spans = {}
        for side, parts in [("old", old_parts), ("new", new_parts)]:
            parts.extend([before, SILENCE])
            lengths[side] += len(before) + len(SILENCE)
            start = milliseconds(lengths[side])
            content = speech(case[side], voice, rate)
            parts.append(content)
            lengths[side] += len(content)
            end = milliseconds(lengths[side])
            spans[side + "Span"] = {
                "startMs": start,
                "endMs": end,
                "text": case[side] or None,
                "alternatives": case.get(side + "Aliases", []),
                "requiredTerms": case.get(side + "Terms", []),
            }
            parts.extend([SILENCE, after, SILENCE])
            lengths[side] += len(SILENCE) * 2 + len(after)
        truth.append(
            {"kind": case["kind"], "critical": True, "criticalCategory": case["category"], **spans}
        )
    name = f"challenge-{language}-{index+1:02}"
    old_path = output / f"{name}-old.wav"
    new_path = output / f"{name}-new.wav"
    wave_file(old_path, old_parts)
    wave_file(new_path, new_parts)
    return {
        "id": name,
        "language": language,
        "group": "challenge",
        "synthetic": True,
        "voice": voice,
        "speechRate": rate,
        "oldAudio": old_path.name,
        "newAudio": new_path.name,
        "oldDurationMs": milliseconds(lengths["old"]),
        "newDurationMs": milliseconds(lengths["new"]),
        "groundTruth": truth,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--language", choices=list(LANGUAGES))
    parser.add_argument("--events-per-language", type=int, default=100)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    if not 1 <= args.workers <= 8:
        parser.error("workers must be between 1 and 8")
    if not 1 <= args.events_per_language <= 100:
        parser.error("events-per-language must be between 1 and 100")
    args.output.mkdir(parents=True, exist_ok=True)
    path = args.output / "manifest.json"
    manifest = (
        json.loads(path.read_text())
        if path.exists()
        else {"samples": [], "operations": {}, "pilot": {}}
    )
    for language in LANGUAGES:
        if args.language and args.language != language:
            continue
        cases = list(event_cases(language))[: args.events_per_language]
        for index, start in enumerate(range(0, len(cases), 10)):
            sample_id = f"challenge-{language}-{index+1:02}"
            existing = next(
                (
                    s
                    for s in manifest["samples"]
                    if s["id"] == sample_id
                    and len(s["groundTruth"]) == len(cases[start : start + 10])
                ),
                None,
            )
            if existing and all(
                (args.output / existing[side]).is_file() for side in ("oldAudio", "newAudio")
            ):
                continue
            sample = build_sample(
                args.output, language, index, cases[start : start + 10], args.workers
            )
            manifest["samples"] = [s for s in manifest["samples"] if s["id"] != sample_id] + [
                sample
            ]
            temporary = path.with_suffix(".tmp")
            temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
            temporary.replace(path)
            print(f"{sample_id}: {len(sample['groundTruth'])} critical events", flush=True)


if __name__ == "__main__":
    main()

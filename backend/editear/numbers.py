"""Normalize explicitly equivalent number representations, preserving original text.

Ambiguous colloquial amounts and unsupported expressions are kept as text.
"""
import re

CARDINALS = {
    "en": {
        word: value
        for value, word in enumerate(
            (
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
                "twenty",
            )
        )
    },
    "es": {
        word: value
        for value, word in enumerate(
            (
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
            )
        )
    },
    "pt": {
        word: value
        for value, word in enumerate(
            (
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
                "vinte",
            )
        )
    },
}
CARDINALS["es"].update(
    {
        "un": 1,
        "treinta": 30,
        "cuarenta": 40,
        "cincuenta": 50,
        "sesenta": 60,
        "setenta": 70,
        "ochenta": 80,
        "noventa": 90,
    }
)
CARDINALS["en"].update(
    {"thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}
)
CARDINALS["pt"].update(
    {
        "uma": 1,
        "trinta": 30,
        "quarenta": 40,
        "cinquenta": 50,
        "sessenta": 60,
        "setenta": 70,
        "oitenta": 80,
        "noventa": 90,
    }
)
SCALES = {
    "en": {
        "thousand": 1000,
        "million": 1000000,
        "millions": 1000000,
        "billion": 1000000000,
        "billions": 1000000000,
    },
    "es": {"mil": 1000, "millón": 1000000, "millones": 1000000},
    "pt": {
        "mil": 1000,
        "milhão": 1000000,
        "milhões": 1000000,
        "bilhão": 1000000000,
        "bilhões": 1000000000,
    },
}
CHINESE_DIGITS = dict(zip("零一二三四五六七八九", range(10))) | {"两": 2}
CHINESE_SCALES = {
    "十": 10,
    "百": 100,
    "千": 1000,
    "万": 10000,
    "十万": 100000,
    "百万": 1000000,
    "千万": 10000000,
    "亿": 100000000,
}


def grouped_number(value: str, language: str) -> str:
    if value.isascii() and value.isdigit():
        return "#" + str(int(value[:100])) if len(value) <= 100 else value
    separator = "," if language in {"en", "zh"} else "."
    pattern = rf"\d{{1,3}}(?:{re.escape(separator)}\d{{3}})+"
    if re.fullmatch(pattern, value) and len(value) <= 100 and value.count(separator) >= 2:
        return "#" + str(int(value.replace(separator, "")))
    return value


def merge_number(parts, value, language):
    return {
        **parts[0],
        "normalized": f"#{value}",
        "text": ("" if language == "zh" else " ").join(part["text"] for part in parts),
        "startMs": min(part["startMs"] for part in parts),
        "endMs": max(part["endMs"] for part in parts),
        "precision": "segment" if any(part["precision"] == "segment" for part in parts) else "word",
    }


def normalize_numbers(tokens: list[dict], language: str) -> list[dict]:
    output = []
    index = 0
    while index < len(tokens):
        token = tokens[index]
        value = token["normalized"]
        if language == "zh" and value in CHINESE_DIGITS:
            # Prefer the longest explicitly supported single-digit unit expression.
            found = None
            for count in (3, 2):
                suffix = "".join(t["normalized"] for t in tokens[index + 1 : index + count])
                if len(tokens[index : index + count]) == count and suffix in CHINESE_SCALES:
                    after = (
                        tokens[index + count]["normalized"] if index + count < len(tokens) else ""
                    )
                    if after not in CHINESE_DIGITS and after not in CHINESE_SCALES:
                        found = (count, CHINESE_DIGITS[value] * CHINESE_SCALES[suffix])
                        break
            if found:
                count, amount = found
                output.append(merge_number(tokens[index : index + count], amount, language))
                index += count
                continue
        elif language in CARDINALS and index + 1 < len(tokens):
            next_value = tokens[index + 1]["normalized"]
            number = CARDINALS[language].get(value)
            if value.startswith("#") and value[1:].isdigit():
                number = int(value[1:])
            scale = SCALES[language].get(next_value)
            if number is not None and scale is not None:
                output.append(merge_number(tokens[index : index + 2], number * scale, language))
                index += 2
                continue
        output.append(token)
        index += 1
    return output

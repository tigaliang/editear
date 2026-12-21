"""Isolated Playwright fixture API. Never imported by production entry points."""
import os
import tempfile

os.environ["EDIT_EAR_MODE"] = "local"
os.environ["EDIT_EAR_DATA"] = tempfile.mkdtemp(prefix="editear-browser-tests-")
os.environ["EDIT_EAR_LOCAL_WORKER"] = "1"
os.environ["EDIT_EAR_ORIGINS"] = "http://127.0.0.1:3100"

import numpy as np
import uvicorn

from editear import api, worker


class FixtureSTT:
    def chunk(self, samples, language):
        frequency = np.argmax(np.abs(np.fft.rfft(samples))) * 16000 / len(samples)
        language = language if language != "auto" else "en"
        if language == "en" and len(samples) > 16000 * 12:
            words = (
                [("intro", 5, 6), ("remove", 7, 8), ("this", 8, 9), ("outro", 9, 10)]
                if frequency < 350
                else [("intro", 8, 9), ("outro", 10, 11)]
            )
            return {
                "text": " ".join(word for word, _, _ in words),
                "language": language,
                "words": [
                    {"word": word, "start": start, "end": end}
                    for word, start, end in words
                ],
            }, {"generationId": "fixture"}
        text = {
            "en": ("two million", "twenty million"),
            "es": ("dos millones", "veinte millones"),
            "pt": ("dois milhões", "vinte milhões"),
            "zh": ("两百万", "两千万"),
        }[language][int(frequency >= 350)]
        words = text.split() if language != "zh" else list(text)
        timestamps = [
            {"word": word, "start": index * 0.3, "end": (index + 1) * 0.3}
            for index, word in enumerate(words)
        ]
        return {"text": text, "language": language, "words": timestamps}, {
            "generationId": "fixture"
        }

    def close(self):
        pass


if __name__ == "__main__":
    worker.OpenRouter = FixtureSTT
    uvicorn.run(api.app, host="127.0.0.1", port=8100)

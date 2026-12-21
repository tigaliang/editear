import os
from pathlib import Path

LANGUAGES = ("en", "es", "pt", "zh")
MAX_BYTES = 1024**3
MAX_DURATION_MS = 180 * 60 * 1000
CHUNK_SECONDS = 30
RETENTION_DAYS = 90
MODE = os.getenv("EDIT_EAR_MODE", "local")
DATA = Path(os.getenv("EDIT_EAR_DATA", ".data")).resolve()
MODEL = os.getenv("OPENROUTER_STT_MODEL", "openai/whisper-large-v3")
PROVIDERS = [
    value.strip() for value in os.getenv("OPENROUTER_STT_PROVIDERS", "").split(",") if value.strip()
]
CONFIG_VERSION = "baseline-011"
API_ORIGINS = [
    value.strip()
    for value in os.getenv("EDIT_EAR_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(
        ","
    )
    if value.strip()
]

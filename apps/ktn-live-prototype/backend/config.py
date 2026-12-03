"""Level 0 configuration for KTN Live Prototype Backend."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
TTS_CACHE_DIR = BASE_DIR / ".cache" / "tts"
MODELS_DIR = BASE_DIR / "models"


@dataclass(frozen=True)
class Settings:
    version: str = "0.1.0"
    host: str = os.getenv("KTN_LIVE_HOST", "127.0.0.1")
    port: int = int(os.getenv("KTN_LIVE_PORT", "8000"))
    cors_origins: tuple[str, ...] = (
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    )
    ollama_base_url: str = os.getenv("KTN_OLLAMA_URL", "http://127.0.0.1:11434")
    ollama_model: str = os.getenv("KTN_OLLAMA_MODEL", "qwen2.5:1.5b")
    ollama_probe_timeout_sec: float = float(os.getenv("KTN_OLLAMA_PROBE_TIMEOUT", "0.4"))
    ollama_probe_ttl_sec: float = 15.0
    ollama_chat_timeout_sec: float = float(os.getenv("KTN_OLLAMA_CHAT_TIMEOUT", "4.0"))

    kokoro_model_path: str = os.getenv(
        "KTN_KOKORO_MODEL", str(MODELS_DIR / "kokoro-v1.0.onnx")
    )
    kokoro_voices_path: str = os.getenv(
        "KTN_KOKORO_VOICES", str(MODELS_DIR / "voices-v1.0.bin")
    )
    edge_tts_timeout_sec: float = float(os.getenv("KTN_EDGE_TTS_TIMEOUT", "6.0"))
    tts_cache_dir: Path = TTS_CACHE_DIR

    global_reply_cooldown_sec: float = float(os.getenv("KTN_GLOBAL_COOLDOWN_SEC", "1.5"))
    per_user_reply_cooldown_sec: float = float(os.getenv("KTN_USER_COOLDOWN_SEC", "5.0"))
    duplicate_comment_window_sec: float = 30.0
    user_flood_window_sec: float = 10.0
    user_flood_max_comments: int = 3

    max_moderation_queue: int = 50
    max_recent_events: int = 100
    max_ai_replies: int = 50
    max_lead_previews: int = 100

    gift_diamonds: dict[str, int] = field(
        default_factory=lambda: {
            "rose": 1,
            "hoa hồng": 1,
            "tiktok": 1,
            "heart": 5,
            "tim": 5,
            "perfume": 20,
            "nước hoa": 20,
            "doughnut": 30,
            "bánh donut": 30,
            "galaxy": 1000,
        }
    )


settings = Settings()

"""Opaque-box REST & WebSocket pydantic v2 contracts derived from PROJECT.md."""

from __future__ import annotations

import json
import os
import re
import time
from typing import Any, Callable, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

VN_PHONE_REGEX = re.compile(r"^(0|\+84)(3|5|7|8|9)[0-9]{8}$")
AI_COOLDOWN_SPACING_SEC = float(os.environ.get("KTN_E2E_COOLDOWN_SPACING_SEC", "1.6"))


class ContractModel(BaseModel):
    model_config = ConfigDict(extra="allow")


class HealthContract(ContractModel):
    ok: bool
    ai_engine: str = Field(min_length=1)
    ollama_available: bool
    tts_engine: str = Field(min_length=1)
    tiktok_adapter_available: bool
    version: str = Field(min_length=1)


class ConfigContract(ContractModel):
    host_mode: Literal["semi_ai", "full_ai"]
    audience_mode: Literal["parent", "adult"]
    source_mode: Literal["simulator", "tiktok_live"]
    auto_moderate: bool
    tts_mode: Literal["offline", "edge"]


class MetricsContract(ContractModel):
    viewers: int = Field(ge=0)
    peak_viewers: int = Field(ge=0)
    comments_total: int = Field(ge=0)
    comments_per_min: float = Field(ge=0.0)
    likes: int = Field(ge=0)
    gifts: int = Field(ge=0)
    gift_diamonds: int = Field(ge=0)
    leads_captured: int = Field(ge=0)
    kids_screened: int = Field(ge=0)
    blocked_count: int = Field(ge=0)
    ai_replies_count: int = Field(ge=0)

    @model_validator(mode="after")
    def _check_peak_ge_viewers(self) -> "MetricsContract":
        if self.peak_viewers < self.viewers:
            raise ValueError(
                f"peak_viewers ({self.peak_viewers}) must be >= viewers ({self.viewers})"
            )
        return self


class ActiveCardContract(ContractModel):
    type: str = Field(min_length=1)
    title: str = Field(min_length=1)
    hanzi: Optional[str] = None
    pinyin: Optional[str] = None
    meaning: Optional[str] = None
    tip: Optional[str] = None


class StateContract(ContractModel):
    config: ConfigContract
    metrics: MetricsContract
    moderation_queue: list[dict[str, Any]]
    recent_events: list[dict[str, Any]]
    ai_replies: list[dict[str, Any]]
    active_card: Optional[ActiveCardContract] = None


class LeadPreviewResponse(ContractModel):
    ok: Literal[True]
    lead: dict[str, Any]
    target_endpoint: Literal["/api/ktn/leads"]
    mode: Literal["local_preview"]


class LiveEventPayload(ContractModel):
    id: str = Field(min_length=1)
    ts: Any
    type: str = Field(min_length=1)
    user: str = Field(min_length=1)
    text: Optional[str] = None
    gift_name: Optional[str] = None
    gift_count: Optional[int] = None
    badge: Optional[str] = None
    safety_status: Literal["clean", "kid_screened", "blocked"]
    reason: Optional[str] = None


class ModerationItemPayload(ContractModel):
    id: str = Field(min_length=1)
    ts: Any
    user: str = Field(min_length=1)
    text: str
    proposed_reply: str = Field(min_length=1)
    pinyin_card: Optional[dict[str, Any]] = None
    audience_match: Any = None


class AIReplyPayload(ContractModel):
    id: str = Field(min_length=1)
    ts: Any
    trigger_event_id: str = Field(min_length=1)
    user: str = Field(min_length=1)
    text: str = Field(min_length=1)
    hanzi: Optional[str] = None
    pinyin: Optional[str] = None
    card: Optional[dict[str, Any]] = None
    audio_url: Optional[str] = None
    envelope: Optional[list[float]] = None
    engine_used: str = Field(min_length=1)
    latency_ms: float = Field(ge=0.0)
    host_mode: Literal["semi_ai", "full_ai"]
    aigc_badge: bool


class WSSnapshotFrame(ContractModel):
    type: Literal["snapshot"]
    data: StateContract


class WSEventFrame(ContractModel):
    type: Literal["event"]
    event: LiveEventPayload


class WSModerationFrame(ContractModel):
    type: Literal["moderation_pending"]
    item: ModerationItemPayload


class WSAIReplyFrame(ContractModel):
    type: Literal["ai_reply"]
    reply: AIReplyPayload


class WSMetricsFrame(ContractModel):
    type: Literal["metrics"]
    metrics: MetricsContract


class WSModeChangedFrame(ContractModel):
    type: Literal["mode_changed"]
    config: ConfigContract


def validate_audio_bytes(content: bytes, content_type: str) -> None:
    """Validate audio payload has valid MIME type, size > 100B, and WAV/MP3 magic bytes."""
    ct_lower = (content_type or "").lower()
    if not (ct_lower.startswith("audio/") or "application/octet-stream" in ct_lower):
        raise AssertionError(f"Unexpected TTS audio content-type: {content_type!r}")
    if len(content) <= 100:
        raise AssertionError(f"Audio payload too small ({len(content)} bytes)")
    is_wav = content[:4] == b"RIFF" and content[8:12] == b"WAVE"
    is_mp3 = (
        content[:3] == b"ID3"
        or (len(content) >= 2 and content[0] == 0xFF and (content[1] & 0xE0) == 0xE0)
    )
    if not (is_wav or is_mp3):
        raise AssertionError(f"Invalid audio magic bytes: {content[:12]!r}")


def ws_recv_until(
    ws: Any,
    predicate: Callable[[dict[str, Any]], bool],
    timeout: float = 8.0,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Synchronously read JSON WS frames until predicate matches or timeout expires."""
    deadline = time.monotonic() + timeout
    seen: list[dict[str, Any]] = []
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError(
                f"Timed out after {timeout}s waiting for WS frame. Seen types={[f.get('type') for f in seen]}"
            )
        raw = ws.recv(timeout=remaining)
        frame = json.loads(raw) if isinstance(raw, (str, bytes)) else raw
        seen.append(frame)
        if predicate(frame):
            return frame, seen


def ws_collect_for(ws: Any, duration: float = 1.2) -> list[dict[str, Any]]:
    """Collect any WS frames arriving within a short window (used for negative assertions)."""
    deadline = time.monotonic() + duration
    frames: list[dict[str, Any]] = []
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return frames
        try:
            raw = ws.recv(timeout=min(remaining, 0.25))
        except TimeoutError:
            continue
        frame = json.loads(raw) if isinstance(raw, (str, bytes)) else raw
        frames.append(frame)

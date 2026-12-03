"""Level 0 Pydantic v2 schemas matching PROJECT.md Interface Contracts (M3 <-> M4)."""

from __future__ import annotations

import unicodedata
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

EXTRA_INVISIBLE_CHARS = frozenset(
    ("\u034F", "\u00AD", "\u2800", "\u180E", "\u3164", "\u115F", "\u1160", "\uFFA0")
)


def _is_invisible_or_space(ch: str) -> bool:
    return (
        ch.isspace()
        or unicodedata.category(ch) in ("Cf", "Cc")
        or ch in EXTRA_INVISIBLE_CHARS
        or "\uFE00" <= ch <= "\uFE0F"
        or "\U000E0100" <= ch <= "\U000E01EF"
    )


def strip_invisible_edges(text: str) -> str:
    if not text:
        return ""
    start = 0
    end = len(text)
    while start < end and _is_invisible_or_space(text[start]):
        start += 1
    while end > start and _is_invisible_or_space(text[end - 1]):
        end -= 1
    return text[start:end]


def normalize_input_text(text: str) -> str:
    nfkc = unicodedata.normalize("NFKC", text or "")
    cleaned = "".join(
        (" " if ch in ("\n", "\r", "\t") else ch)
        for ch in nfkc
        if (ch in ("\n", "\r", "\t") or unicodedata.category(ch) not in ("Cf", "Cc"))
        and ch not in EXTRA_INVISIBLE_CHARS
        and not ("\uFE00" <= ch <= "\uFE0F" or "\U000E0100" <= ch <= "\U000E01EF")
    ).strip()
    if not cleaned or not any(not unicodedata.category(ch).startswith("M") for ch in cleaned):
        return ""
    return cleaned

HostMode = Literal["semi_ai", "full_ai"]
AudienceMode = Literal["parent", "adult"]
SourceMode = Literal["simulator", "tiktok_live"]
TtsMode = Literal["offline", "edge"]
TikTokStatus = Literal["idle", "connecting", "connected", "unavailable", "error"]
SafetyStatus = Literal["clean", "kid_screened", "blocked"]
EventType = Literal["comment", "gift", "like", "follow", "join"]
SimulateType = Literal["comment", "gift", "like", "follow", "join", "scenario"]
CardType = Literal["radical", "pinyin", "greeting", "trial", "course"]


class ConfigState(BaseModel):
    host_mode: HostMode = "semi_ai"
    audience_mode: AudienceMode = "parent"
    source_mode: SourceMode = "simulator"
    auto_moderate: bool = False
    tts_mode: TtsMode = "offline"
    tiktok_username: str | None = None
    tiktok_status: TikTokStatus = "idle"


class MetricsState(BaseModel):
    viewers: int = 24
    peak_viewers: int = 24
    comments_total: int = 0
    comments_per_min: float = 0.0
    likes: int = 0
    gifts: int = 0
    gift_diamonds: int = 0
    leads_captured: int = 0
    kids_screened: int = 0
    blocked_count: int = 0
    ai_replies_count: int = 0


class PinyinCard(BaseModel):
    type: CardType
    title: str
    hanzi: str = ""
    pinyin: str = ""
    meaning: str = ""
    tip: str = ""


class LiveEvent(BaseModel):
    id: str
    ts: str
    type: EventType
    user: str
    text: str | None = None
    gift_name: str | None = None
    gift_count: int | None = None
    badge: str | None = None
    safety_status: SafetyStatus = "clean"
    reason: str | None = None


class ModerationItem(BaseModel):
    id: str
    ts: str
    trigger_event_id: str
    user: str
    text: str
    proposed_reply: str
    hanzi: str | None = None
    pinyin: str | None = None
    pinyin_card: PinyinCard | None = None
    audience_match: AudienceMode
    engine_used: str = "offline_ktn"
    latency_ms: int = 0


class AiReply(BaseModel):
    id: str
    ts: str
    trigger_event_id: str
    user: str
    text: str
    hanzi: str | None = None
    pinyin: str | None = None
    card: PinyinCard | None = None
    audio_url: str | None = None
    envelope: list[float] | None = None
    engine_used: str = "offline_ktn"
    latency_ms: int = 0
    host_mode: HostMode = "semi_ai"
    aigc_badge: bool = False


class LeadPreviewRecord(BaseModel):
    id: str
    name: str
    phone: str
    childAge: str
    courseLabel: str
    source: str
    summary: str
    createdAt: str


class FullState(BaseModel):
    config: ConfigState
    metrics: MetricsState
    moderation_queue: list[ModerationItem]
    recent_events: list[LiveEvent]
    ai_replies: list[AiReply]
    active_card: PinyinCard | None = None


class ModeUpdateRequest(BaseModel):
    host_mode: HostMode | None = None
    audience_mode: AudienceMode | None = None
    auto_moderate: bool | None = None
    tts_mode: TtsMode | None = None
    source_mode: SourceMode | None = None
    tiktok_username: str | None = None


class SimulateRequest(BaseModel):
    type: SimulateType
    user: str = Field(default="Khách xem live", min_length=1, max_length=64)
    text: str | None = Field(default=None, max_length=1000)
    gift_name: str | None = Field(default=None, max_length=64)
    gift_count: int | None = Field(default=None, ge=1, le=1000)
    scenario_id: str | None = Field(default=None, max_length=64)
    step_delay_ms: int | None = Field(default=None, ge=0, le=5000)

    @field_validator("user", mode="before")
    @classmethod
    def _strip_user(cls, value: Any) -> Any:
        if isinstance(value, str):
            stripped = strip_invisible_edges(value)
            return stripped if normalize_input_text(stripped) else ""
        return value

    @model_validator(mode="after")
    def _require_non_blank_comment_text(self) -> SimulateRequest:
        if isinstance(self.text, str):
            self.text = strip_invisible_edges(self.text)
        if self.type == "comment" and (
            self.text is None or not normalize_input_text(self.text)
        ):
            raise ValueError("Nội dung bình luận không được để trống.")
        return self


class ModerationDecisionRequest(BaseModel):
    action: Literal["approve", "reject"]


class AiDraft(BaseModel):
    text: str
    hanzi: str | None = None
    pinyin: str | None = None
    card: PinyinCard | None = None
    engine_used: str = "offline_ktn"
    latency_ms: int = 0


class TtsResult(BaseModel):
    filename: str
    audio_url: str
    tts_engine: str
    envelope: list[float]
    cached: bool = False
    meta: dict[str, Any] = Field(default_factory=dict)

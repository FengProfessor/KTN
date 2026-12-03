"""Level 1 Self-Hosted Bilingual KTN AI Teacher Engine (Ollama + Offline CPU)."""

from __future__ import annotations

import time
from typing import Any

import httpx

from .config import settings
from .ktn_knowledge import (
    COMMERCIAL_CUES,
    HANZI_CHAR_RE,
    SAFE_FALLBACK_ADULT,
    SAFE_FALLBACK_PARENT,
    KtnKnowledgeBase,
    _has_vi_diacritics,
    _normalize_vi_orthography,
    _strip_accents,
    get_knowledge_base,
)
from .models import AiDraft, AudienceMode, PinyinCard
from .safety import sanitize_ai_reply

_COMMERCIAL_INTENT_KEYWORDS = tuple(
    dict.fromkeys(
        COMMERCIAL_CUES
        + (
            "giá",
            "khóa",
            "gói",
            "bao lâu",
            "công sở",
            "văn phòng",
            "buổi tối",
            "sau 20h",
        )
    )
)


class AiTeacherEngine:
    """Pluggable Ollama client + out-of-the-box offline CPU KTN Teacher Engine."""

    def __init__(self, kb: KtnKnowledgeBase | None = None) -> None:
        self.kb = kb or get_knowledge_base()
        self._ollama_cached_ok: bool | None = None
        self._ollama_cached_model: str | None = None
        self._ollama_last_probe: float = 0.0

    def reset_probe_cache(self) -> None:
        self._ollama_cached_ok = None
        self._ollama_cached_model = None
        self._ollama_last_probe = 0.0

    async def probe_ollama(self, force: bool = False) -> bool:
        now = time.monotonic()
        if (
            not force
            and self._ollama_cached_ok is not None
            and (now - self._ollama_last_probe) < settings.ollama_probe_ttl_sec
        ):
            return self._ollama_cached_ok

        ok = False
        chosen_model: str | None = None
        try:
            async with httpx.AsyncClient(timeout=settings.ollama_probe_timeout_sec) as client:
                resp = await client.get(f"{settings.ollama_base_url}/api/tags")
                if resp.status_code == 200:
                    data = resp.json()
                    models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
                    if models:
                        ok = True
                        chosen_model = (
                            settings.ollama_model
                            if settings.ollama_model in models
                            else models[0]
                        )
        except Exception:
            ok = False

        self._ollama_cached_ok = ok
        self._ollama_cached_model = chosen_model
        self._ollama_last_probe = now
        return ok

    def _generate_offline_draft(self, text: str, audience_mode: AudienceMode) -> AiDraft:
        has_diacritics = _has_vi_diacritics(text)
        query_norm = _normalize_vi_orthography(text) if has_diacritics else _strip_accents(text)
        has_hanzi = bool(HANZI_CHAR_RE.search(text))

        # 1. Hanzi Decomposition (only when explicit radical cue or single Hanzi without reading/commercial intent)
        decomp_res = self.kb.build_hanzi_decomposition_reply(text, audience_mode)
        if decomp_res:
            reply_text, hanzi, py, card = decomp_res
            return AiDraft(
                text=sanitize_ai_reply(reply_text, audience_mode),
                hanzi=hanzi,
                pinyin=py,
                card=card,
                engine_used="offline_ktn",
            )

        # 2. Specific Radical Lookup (214 Bộ thủ; general "214 bộ thủ" / "bộ thủ là gì" returns None)
        rad_res = self.kb.build_specific_radical_reply(text, audience_mode)
        if rad_res:
            reply_text, hanzi, py, card = rad_res
            return AiDraft(
                text=sanitize_ai_reply(reply_text, audience_mode),
                hanzi=hanzi,
                pinyin=py,
                card=card,
                engine_used="offline_ktn",
            )

        # 3. Greetings
        greet_res = self.kb.build_greeting_reply(text, audience_mode)
        if greet_res:
            reply_text, hanzi, py, card = greet_res
            return AiDraft(
                text=sanitize_ai_reply(reply_text, audience_mode),
                hanzi=hanzi,
                pinyin=py,
                card=card,
                engine_used="offline_ktn",
            )

        # 4. Commercial intent override -> FAQ before Pinyin when no Hanzi
        has_commercial = any(
            (_normalize_vi_orthography(kw) if has_diacritics else _strip_accents(kw)) in query_norm
            for kw in _COMMERCIAL_INTENT_KEYWORDS
        )
        if has_commercial and not has_hanzi:
            faq_res = self.kb.match_faq_reply(text, audience_mode)
            if faq_res:
                reply_text, hanzi, py, card = faq_res
                return AiDraft(
                    text=sanitize_ai_reply(reply_text, audience_mode),
                    hanzi=hanzi,
                    pinyin=py,
                    card=card,
                    engine_used="offline_ktn",
                )

        # 5. Pinyin & 4 tones
        pinyin_res = self.kb.build_pinyin_reply(text, audience_mode)
        if pinyin_res:
            reply_text, hanzi, py, card = pinyin_res
            return AiDraft(
                text=sanitize_ai_reply(reply_text, audience_mode),
                hanzi=hanzi,
                pinyin=py,
                card=card,
                engine_used="offline_ktn",
            )

        # 6. KTN FAQ (incl. radicals_curriculum, age 4 deferral, 5-18 tracks, Adult 1:1, 7-day trial, Webinar)
        faq_res = self.kb.match_faq_reply(text, audience_mode)
        if faq_res:
            reply_text, hanzi, py, card = faq_res
            return AiDraft(
                text=sanitize_ai_reply(reply_text, audience_mode),
                hanzi=hanzi,
                pinyin=py,
                card=card,
                engine_used="offline_ktn",
            )

        # 5. Grounded fallback
        fallback = SAFE_FALLBACK_PARENT if audience_mode == "parent" else SAFE_FALLBACK_ADULT
        card = (
            PinyinCard(
                type="trial",
                title="Trải nghiệm Web 7 ngày · Khổng Tử Nhí",
                hanzi="学中文",
                pinyin="xué Zhōngwén",
                meaning="Pinyin · 214 Bộ thủ · 2–3 lần giáo viên chấm chữa",
                tip="Hỗ trợ tư vấn qua web trong 5–15 phút (giờ làm việc)",
            )
            if audience_mode == "parent"
            else PinyinCard(
                type="course",
                title="Tiếng Trung 1 kèm 1 Người đi làm",
                hanzi="加油",
                pinyin="jiāyóu",
                meaning="Cơ bản 963.000đ/tháng · Chuyên sâu 1.500.000đ/tháng",
                tip="Xếp lịch tối linh hoạt · Hỗ trợ trong 5–15 phút (giờ làm việc)",
            )
        )
        return AiDraft(
            text=sanitize_ai_reply(fallback, audience_mode),
            hanzi=card.hanzi,
            pinyin=card.pinyin,
            card=card,
            engine_used="offline_ktn",
        )

    async def _call_ollama(
        self,
        user_text: str,
        audience_mode: AudienceMode,
        grounded_draft: AiDraft,
    ) -> str | None:
        model = self._ollama_cached_model or settings.ollama_model
        audience_label = (
            "phụ huynh tìm hiểu cho con (5–18 tuổi)"
            if audience_mode == "parent"
            else "người lớn đi làm (giao tiếp công sở hoặc nhập hàng)"
        )
        system_prompt = (
            "Bạn là cô giáo trợ giảng tiếng Trung thân thiện của Học Viện Khổng Tử Nhí đang livestream. "
            f"Đối tượng hiện tại: {audience_label}. "
            "Trả lời tự nhiên bằng tiếng Việt đời thường trong 2–3 câu ngắn gọn, dễ đọc thành tiếng. "
            "TUYỆT ĐỐI KHÔNG dùng thuật ngữ kỹ thuật, không nhắc Zalo hay số điện thoại, không hứa 100% hay 1 phút. "
            "Bám sát thông tin chuẩn sau đây:\n"
            f"{grounded_draft.text}"
        )
        payload: dict[str, Any] = {
            "model": model,
            "stream": False,
            "options": {"temperature": 0.3},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_text},
            ],
        }
        try:
            async with httpx.AsyncClient(timeout=settings.ollama_chat_timeout_sec) as client:
                resp = await client.post(
                    f"{settings.ollama_base_url}/api/chat", json=payload
                )
                if resp.status_code != 200:
                    return None
                data = resp.json()
                content = (data.get("message") or {}).get("content", "").strip()
                return content or None
        except Exception:
            return None

    async def generate_reply(
        self, text: str, audience_mode: AudienceMode
    ) -> AiDraft:
        start = time.perf_counter()
        draft = self._generate_offline_draft(text, audience_mode)

        if await self.probe_ollama():
            llm_raw = await self._call_ollama(text, audience_mode, draft)
            if llm_raw:
                draft.text = sanitize_ai_reply(llm_raw, audience_mode)
                draft.engine_used = "ollama"

        draft.latency_ms = max(1, int((time.perf_counter() - start) * 1000))
        return draft

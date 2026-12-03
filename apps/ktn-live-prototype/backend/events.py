"""Level 2 Event Ingestion Pipeline, 5 Simulator Scenarios & Optional TikTokLiveAdapter."""

from __future__ import annotations

import asyncio
from typing import Any, Awaitable, Callable, Literal
from uuid import uuid4

from .ai_engine import AiTeacherEngine
from .models import AiReply, EventType, LiveEvent, ModerationItem
from .safety import CooldownTracker, SafetyFilter
from .state import ConnectionManager, StateStore, utc_iso
from .tts_engine import TtsEngine

try:
    import TikTokLive as _TikTokLiveModule  # type: ignore[import-not-found]

    TIKTOK_LIB_AVAILABLE = True
except ImportError:
    _TikTokLiveModule = None
    TIKTOK_LIB_AVAILABLE = False


SCENARIOS: dict[str, list[dict[str, Any]]] = {
    "parent_qa": [
        {"type": "join", "user": "Phụ huynh Minh Anh"},
        {"type": "like", "user": "Phụ huynh Minh Anh", "gift_count": 3},
        {
            "type": "comment",
            "user": "Phụ huynh Minh Anh",
            "text": "Bé nhà mình 7 tuổi mới bắt đầu có học được không, học phí sao ạ?",
        },
        {
            "type": "gift",
            "user": "Phụ huynh Minh Anh",
            "gift_name": "Hoa hồng",
            "gift_count": 1,
        },
        {
            "type": "comment",
            "user": "Mẹ Bé Bo",
            "text": "Cho mình xem chữ 好 gồm bộ thủ gì và lộ trình trải nghiệm 7 ngày cho bé nhé",
        },
    ],
    "adult_office": [
        {"type": "join", "user": "Anh Tuấn · Văn phòng"},
        {
            "type": "comment",
            "user": "Anh Tuấn · Văn phòng",
            "text": "Mình đi làm công sở, tối rảnh sau 20h muốn học giao tiếp 1 kèm 1",
        },
        {
            "type": "comment",
            "user": "Chị Hương · Nhập hàng",
            "text": "Gói 963k với 1.500k khác nhau thế nào, có lịch tối không?",
        },
        {
            "type": "comment",
            "user": "Anh Tuấn · Văn phòng",
            "text": "Đọc giúp mình câu Chào buổi sáng và chữ 你好 bằng tiếng Trung nhé",
        },
    ],
    "kid_screen": [
        {
            "type": "comment",
            "user": "Minh Khang",
            "text": "Em học lớp 5, năm nay 10 tuổi muốn tự mua khóa học không cần ba mẹ",
        },
        {
            "type": "comment",
            "user": "Bé Na",
            "text": "Cháu mới 12 tuổi cho cháu xin học miễn phí luôn đi cô",
        },
        {
            "type": "gift",
            "user": "Học sinh lớp 4",
            "gift_name": "Hoa hồng",
            "gift_count": 1,
        },
        {
            "type": "comment",
            "user": "Phụ huynh Lan",
            "text": "Bé nhà chị 6 tuổi muốn hỏi lớp Lộ Mini cho bé ạ",
        },
    ],
    "toxic_spam": [
        {
            "type": "comment",
            "user": "user_troll_01",
            "text": "Vcl dạy chán thế lừa đảo à",
        },
        {
            "type": "comment",
            "user": "spam_zalo",
            "text": "Nhắn Zalo 0912345678 tư vấn nhanh nhé",
        },
        {
            "type": "comment",
            "user": "link_bot",
            "text": "Vào https://bit.ly/spam-link quét mã QR nhận quà",
        },
        {
            "type": "comment",
            "user": "flood_99",
            "text": "111111111111",
        },
    ],
    "gift_wave": [
        {"type": "join", "user": "Phụ huynh Thảo"},
        {"type": "like", "user": "Phụ huynh Thảo", "gift_count": 5},
        {"type": "follow", "user": "Phụ huynh Thảo"},
        {
            "type": "gift",
            "user": "Phụ huynh Thảo",
            "gift_name": "Hoa hồng",
            "gift_count": 5,
        },
        {
            "type": "gift",
            "user": "Anh Dũng",
            "gift_name": "Doughnut",
            "gift_count": 1,
        },
    ],
}


class EventPipeline:
    """Ingests live/simulated events, applies R1 safety, routes to Semi-AI or Full-AI."""

    def __init__(
        self,
        store: StateStore,
        ws_manager: ConnectionManager,
        safety: SafetyFilter,
        cooldown: CooldownTracker,
        ai_engine: AiTeacherEngine,
        tts_engine: TtsEngine,
        game_engine: Any = None,
        game_ws_manager: ConnectionManager | None = None,
    ) -> None:
        self.store = store
        self.ws_manager = ws_manager
        self.safety = safety
        self.cooldown = cooldown
        self.ai_engine = ai_engine
        self.tts_engine = tts_engine
        self.game_engine = game_engine
        self.game_ws_manager = game_ws_manager

    async def ingest_event(
        self,
        event_type: EventType,
        user: str,
        text: str | None = None,
        gift_name: str | None = None,
        gift_count: int | None = None,
        badge: str | None = None,
    ) -> LiveEvent:
        safety_status, reason = self.safety.classify_event(user, text, event_type)
        effective_badge = badge or ("follow" if event_type == "follow" else None)

        event = LiveEvent(
            id=f"evt_{uuid4().hex[:10]}",
            ts=utc_iso(),
            type=event_type,
            user=user,
            text=text,
            gift_name=gift_name,
            gift_count=gift_count,
            badge=effective_badge,
            safety_status=safety_status,
            reason=reason,
        )

        metrics = await self.store.record_event(event)
        await self.ws_manager.broadcast({"type": "event", "event": event.model_dump()})
        await self.ws_manager.broadcast({"type": "metrics", "metrics": metrics})

        if self.game_engine is not None and event.safety_status == "clean":
            game_changed = await self.game_engine.on_clean_event(event)
            if game_changed and self.game_ws_manager is not None:
                game_snap = await self.game_engine.get_snapshot()
                await self.game_ws_manager.broadcast(
                    {"type": "game_state", "game": game_snap}
                )

        # R1 Guard: blocked & kid_screened comments NEVER reach AI or TTS
        if event.type == "comment" and event.safety_status == "clean":
            config = await self.store.get_config()
            draft = await self.ai_engine.generate_reply(
                event.text or "", config.audience_mode
            )

            if config.host_mode == "semi_ai" and not config.auto_moderate:
                item = ModerationItem(
                    id=f"mod_{uuid4().hex[:10]}",
                    ts=utc_iso(),
                    trigger_event_id=event.id,
                    user=event.user,
                    text=event.text or "",
                    proposed_reply=draft.text,
                    hanzi=draft.hanzi,
                    pinyin=draft.pinyin,
                    pinyin_card=draft.card,
                    audience_match=config.audience_mode,
                    engine_used=draft.engine_used,
                    latency_ms=draft.latency_ms,
                )
                await self.store.enqueue_moderation(item)
                await self.ws_manager.broadcast(
                    {"type": "moderation_pending", "item": item.model_dump()}
                )
            else:
                if self.cooldown.can_auto_reply(event.user):
                    self.cooldown.record_reply(event.user)
                    tts_res = await self.tts_engine.synthesize(
                        draft.text, config.tts_mode
                    )
                    reply = AiReply(
                        id=f"rep_{uuid4().hex[:10]}",
                        ts=utc_iso(),
                        trigger_event_id=event.id,
                        user=event.user,
                        text=draft.text,
                        hanzi=draft.hanzi,
                        pinyin=draft.pinyin,
                        card=draft.card,
                        audio_url=tts_res.audio_url,
                        envelope=tts_res.envelope,
                        engine_used=draft.engine_used,
                        latency_ms=draft.latency_ms,
                        host_mode=config.host_mode,
                        aigc_badge=(config.host_mode == "full_ai"),
                    )
                    metrics = await self.store.record_ai_reply(reply)
                    await self.ws_manager.broadcast(
                        {"type": "ai_reply", "reply": reply.model_dump()}
                    )
                    await self.ws_manager.broadcast(
                        {"type": "metrics", "metrics": metrics}
                    )

        return event

    async def handle_moderation_decision(
        self, item_id: str, action: Literal["approve", "reject"]
    ) -> tuple[int, dict[str, Any]]:
        item = await self.store.pop_moderation(item_id)
        if item is None:
            return 404, {"ok": False, "message": "Không tìm thấy mục chờ duyệt."}

        if action == "reject":
            metrics = await self.store.get_metrics()
            snapshot = await self.store.get_snapshot()
            await self.ws_manager.broadcast({"type": "metrics", "metrics": metrics})
            await self.ws_manager.broadcast({"type": "snapshot", "data": snapshot})
            return 200, {"ok": True, "id": item_id, "action": "reject"}

        config = await self.store.get_config()
        tts_res = await self.tts_engine.synthesize(item.proposed_reply, config.tts_mode)
        reply = AiReply(
            id=f"rep_{uuid4().hex[:10]}",
            ts=utc_iso(),
            trigger_event_id=item.trigger_event_id,
            user=item.user,
            text=item.proposed_reply,
            hanzi=item.hanzi,
            pinyin=item.pinyin,
            card=item.pinyin_card,
            audio_url=tts_res.audio_url,
            envelope=tts_res.envelope,
            engine_used=item.engine_used,
            latency_ms=item.latency_ms,
            host_mode="semi_ai",
            aigc_badge=False,
        )
        metrics = await self.store.record_ai_reply(reply)
        await self.ws_manager.broadcast({"type": "ai_reply", "reply": reply.model_dump()})
        await self.ws_manager.broadcast({"type": "metrics", "metrics": metrics})
        return 200, {
            "ok": True,
            "id": item_id,
            "action": "approve",
            "reply": reply.model_dump(),
        }


class SimulatorEngine:
    """Built-in multi-scenario simulator with clean task lifecycle management."""

    def __init__(self, pipeline: EventPipeline) -> None:
        self.pipeline = pipeline
        self._tasks: set[asyncio.Task[Any]] = set()

    async def shutdown(self) -> None:
        tasks = list(self._tasks)
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        self._tasks.clear()

    async def run_scenario(
        self, scenario_id: str, step_delay_ms: int = 250
    ) -> list[LiveEvent]:
        steps = SCENARIOS[scenario_id]
        emitted: list[LiveEvent] = []

        if step_delay_ms <= 0:
            for step in steps:
                evt = await self.pipeline.ingest_event(
                    event_type=step["type"],
                    user=step["user"],
                    text=step.get("text"),
                    gift_name=step.get("gift_name"),
                    gift_count=step.get("gift_count"),
                )
                emitted.append(evt)
            return emitted

        # Run step 1 immediately so caller gets immediate feedback, pace rest asynchronously
        first = steps[0]
        emitted.append(
            await self.pipeline.ingest_event(
                event_type=first["type"],
                user=first["user"],
                text=first.get("text"),
                gift_name=first.get("gift_name"),
                gift_count=first.get("gift_count"),
            )
        )

        remaining = steps[1:]
        if remaining:
            delay_sec = step_delay_ms / 1000.0

            async def _runner() -> None:
                for step in remaining:
                    await asyncio.sleep(delay_sec)
                    await self.pipeline.ingest_event(
                        event_type=step["type"],
                        user=step["user"],
                        text=step.get("text"),
                        gift_name=step.get("gift_name"),
                        gift_count=step.get("gift_count"),
                    )

            task = asyncio.create_task(_runner())
            self._tasks.add(task)
            task.add_done_callback(self._tasks.discard)

        return emitted


class TikTokLiveAdapter:
    """Optional TikTokLive room listener with safe unavailable fallback."""

    def __init__(self, store: StateStore) -> None:
        self.store = store
        self._client_task: asyncio.Task[Any] | None = None

    @staticmethod
    def is_available() -> bool:
        return TIKTOK_LIB_AVAILABLE

    async def start(
        self,
        username: str | None,
        on_event: Callable[..., Awaitable[LiveEvent]],
    ) -> None:
        await self.stop()
        if not TIKTOK_LIB_AVAILABLE or _TikTokLiveModule is None:
            await self.store.update_config(tiktok_status="unavailable")
            return
        clean_user = (username or "").strip().lstrip("@")
        if not clean_user:
            await self.store.update_config(tiktok_status="idle")
            return

        await self.store.update_config(tiktok_status="connecting")

        async def _connect_loop() -> None:
            try:
                client = _TikTokLiveModule.TikTokLiveClient(unique_id=clean_user)

                @client.on("comment")
                async def _on_comment(evt: Any) -> None:
                    nickname = getattr(getattr(evt, "user", None), "nickname", "TikTok")
                    await on_event("comment", str(nickname), text=str(getattr(evt, "comment", "")))

                await self.store.update_config(tiktok_status="connected")
                await client.connect()
            except asyncio.CancelledError:
                raise
            except Exception:
                await self.store.update_config(tiktok_status="error")

        self._client_task = asyncio.create_task(_connect_loop())

    async def stop(self) -> None:
        if self._client_task is not None:
            self._client_task.cancel()
            try:
                await self._client_task
            except asyncio.CancelledError:
                pass
            except Exception:
                pass
            self._client_task = None
        cfg = await self.store.get_config()
        if cfg.source_mode == "simulator" and cfg.tiktok_status != "idle":
            await self.store.update_config(tiktok_status="idle")

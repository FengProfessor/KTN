"""Level 1 Thread/Async-safe Room StateStore and WebSocket ConnectionManager."""

from __future__ import annotations

import asyncio
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any

from starlette.websockets import WebSocket

from .config import settings
from .models import (
    AiReply,
    ConfigState,
    FullState,
    LeadPreviewRecord,
    LiveEvent,
    MetricsState,
    ModerationItem,
    PinyinCard,
)


def utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ConnectionManager:
    """Manages active /ws/live clients and broadcasts exact 6 contract frames."""

    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        async with self._lock:
            self._connections.add(ws)

    async def disconnect(self, ws: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(ws)

    async def send_json(self, ws: WebSocket, payload: dict[str, Any]) -> None:
        await ws.send_json(payload)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._connections)
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._connections.discard(ws)


class StateStore:
    """In-memory live session state protected by asyncio.Lock."""

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self.config = ConfigState()
        self.metrics = MetricsState()
        self.moderation_queue: list[ModerationItem] = []
        self.recent_events: deque[LiveEvent] = deque(maxlen=settings.max_recent_events)
        self.ai_replies: deque[AiReply] = deque(maxlen=settings.max_ai_replies)
        self.active_card: PinyinCard | None = None
        self.lead_previews: deque[LeadPreviewRecord] = deque(
            maxlen=settings.max_lead_previews
        )
        self._comment_timestamps: deque[float] = deque()

    def _recompute_cpm_locked(self, now: float | None = None) -> None:
        ts = time.monotonic() if now is None else now
        while self._comment_timestamps and (ts - self._comment_timestamps[0]) > 60.0:
            self._comment_timestamps.popleft()
        self.metrics.comments_per_min = round(float(len(self._comment_timestamps)), 1)

    async def get_snapshot(self) -> dict[str, Any]:
        async with self._lock:
            self._recompute_cpm_locked()
            state = FullState(
                config=self.config.model_copy(),
                metrics=self.metrics.model_copy(),
                moderation_queue=list(self.moderation_queue),
                recent_events=list(self.recent_events),
                ai_replies=list(self.ai_replies),
                active_card=self.active_card.model_copy() if self.active_card else None,
            )
            return state.model_dump()

    async def get_config(self) -> ConfigState:
        async with self._lock:
            return self.config.model_copy()

    async def get_metrics(self) -> dict[str, Any]:
        async with self._lock:
            self._recompute_cpm_locked()
            return self.metrics.model_copy().model_dump()

    async def update_config(self, **changes: Any) -> ConfigState:
        async with self._lock:
            updated = self.config.model_copy(update=changes)
            self.config = updated
            return updated.model_copy()

    async def record_event(self, event: LiveEvent) -> dict[str, Any]:
        async with self._lock:
            self.recent_events.append(event)
            if event.type == "join":
                self.metrics.viewers += 1
                self.metrics.peak_viewers = max(
                    self.metrics.peak_viewers, self.metrics.viewers
                )
            elif event.type == "like":
                self.metrics.likes += max(1, event.gift_count or 1)
            elif event.type == "gift":
                cnt = max(1, event.gift_count or 1)
                self.metrics.gifts += cnt
                gift_key = (event.gift_name or "rose").strip().lower()
                diamonds_each = settings.gift_diamonds.get(gift_key, 1)
                self.metrics.gift_diamonds += cnt * diamonds_each
            elif event.type == "comment":
                self.metrics.comments_total += 1
                self._comment_timestamps.append(time.monotonic())

            if event.safety_status == "blocked":
                self.metrics.blocked_count += 1
            elif event.safety_status == "kid_screened":
                self.metrics.kids_screened += 1

            self._recompute_cpm_locked()
            return self.metrics.model_copy().model_dump()

    async def enqueue_moderation(self, item: ModerationItem) -> None:
        async with self._lock:
            if len(self.moderation_queue) >= settings.max_moderation_queue:
                self.moderation_queue.pop(0)
            self.moderation_queue.append(item)

    async def pop_moderation(self, item_id: str) -> ModerationItem | None:
        async with self._lock:
            for idx, item in enumerate(self.moderation_queue):
                if item.id == item_id:
                    return self.moderation_queue.pop(idx)
            return None

    async def record_ai_reply(self, reply: AiReply) -> dict[str, Any]:
        async with self._lock:
            self.ai_replies.append(reply)
            if reply.card is not None:
                self.active_card = reply.card
            self.metrics.ai_replies_count += 1
            self._recompute_cpm_locked()
            return self.metrics.model_copy().model_dump()

    async def record_lead_preview(
        self, lead: LeadPreviewRecord
    ) -> tuple[LeadPreviewRecord, dict[str, Any]]:
        async with self._lock:
            self.lead_previews.append(lead)
            self.metrics.leads_captured += 1
            self._recompute_cpm_locked()
            return lead, self.metrics.model_copy().model_dump()

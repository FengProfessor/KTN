"""Level 3 Starlette + Uvicorn ASGI Application matching PROJECT.md Interface Contracts."""

from __future__ import annotations

import json
import re
from contextlib import asynccontextmanager
from typing import Any
from uuid import uuid4

from pydantic import ValidationError
from starlette.applications import Starlette
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse
from starlette.routing import Route, WebSocketRoute
from starlette.websockets import WebSocket, WebSocketDisconnect

from . import __version__
from .ai_engine import AiTeacherEngine
from .config import settings
from .events import SCENARIOS, EventPipeline, SimulatorEngine, TikTokLiveAdapter
from .game_engine import RadicalGameEngine
from .models import (
    LeadPreviewRecord,
    ModeUpdateRequest,
    ModerationDecisionRequest,
    SimulateRequest,
    normalize_input_text,
    strip_invisible_edges,
)
from .safety import CooldownTracker, SafetyFilter
from .state import ConnectionManager, StateStore, utc_iso
from .tts_engine import TtsEngine

VN_PHONE_RE = re.compile(r"^(0|\+84)(3|5|7|8|9)[0-9]{8}$")
SAFE_AUDIO_FILENAME_RE = re.compile(r"^[a-zA-Z0-9_-]+\.(wav|mp3)$")


class BackendRuntime:
    def __init__(self) -> None:
        self.store = StateStore()
        self.ws_manager = ConnectionManager()
        self.game_ws_manager = ConnectionManager()
        self.safety = SafetyFilter()
        self.cooldown = CooldownTracker()
        self.ai_engine = AiTeacherEngine()
        self.tts_engine = TtsEngine()
        self.game_engine = RadicalGameEngine()
        self.pipeline = EventPipeline(
            store=self.store,
            ws_manager=self.ws_manager,
            safety=self.safety,
            cooldown=self.cooldown,
            ai_engine=self.ai_engine,
            tts_engine=self.tts_engine,
            game_engine=self.game_engine,
            game_ws_manager=self.game_ws_manager,
        )
        self.simulator = SimulatorEngine(self.pipeline)
        self.tiktok_adapter = TikTokLiveAdapter(self.store)


def _get_runtime(request_or_ws: Request | WebSocket) -> BackendRuntime:
    return request_or_ws.app.state.runtime


async def _parse_json_body(request: Request) -> dict[str, Any] | None:
    try:
        data = await request.json()
        return data if isinstance(data, dict) else None
    except (json.JSONDecodeError, ValueError, Exception):
        return None


async def health_endpoint(request: Request) -> JSONResponse:
    rt = _get_runtime(request)
    ollama_ok = await rt.ai_engine.probe_ollama()
    cfg = await rt.store.get_config()
    return JSONResponse(
        {
            "ok": True,
            "ai_engine": "ollama" if ollama_ok else "offline_ktn",
            "ollama_available": ollama_ok,
            "tts_engine": rt.tts_engine.detect_active_engine(cfg.tts_mode),
            "tiktok_adapter_available": rt.tiktok_adapter.is_available(),
            "version": __version__,
        }
    )


async def state_endpoint(request: Request) -> JSONResponse:
    rt = _get_runtime(request)
    snapshot = await rt.store.get_snapshot()
    return JSONResponse(snapshot)


async def mode_endpoint(request: Request) -> JSONResponse:
    rt = _get_runtime(request)
    body = await _parse_json_body(request)
    if body is None:
        return JSONResponse(
            {"ok": False, "message": "Dữ liệu cấu hình không hợp lệ."},
            status_code=400,
        )
    try:
        payload = ModeUpdateRequest.model_validate(body)
    except ValidationError as exc:
        return JSONResponse(
            {"ok": False, "message": f"Giá trị chế độ không hợp lệ: {exc.errors()[0]['loc']}"},
            status_code=400,
        )

    updates = payload.model_dump(exclude_none=True)
    updated_cfg = await rt.store.update_config(**updates)

    if updated_cfg.source_mode == "tiktok_live":
        await rt.tiktok_adapter.start(
            updated_cfg.tiktok_username, rt.pipeline.ingest_event
        )
        updated_cfg = await rt.store.get_config()
    else:
        await rt.tiktok_adapter.stop()
        updated_cfg = await rt.store.get_config()

    cfg_dict = updated_cfg.model_dump()
    await rt.ws_manager.broadcast({"type": "mode_changed", "config": cfg_dict})
    return JSONResponse({"ok": True, "config": cfg_dict})


async def simulate_endpoint(request: Request) -> JSONResponse:
    rt = _get_runtime(request)
    body = await _parse_json_body(request)
    if body is None:
        return JSONResponse(
            {"ok": False, "message": "Dữ liệu sự kiện không hợp lệ."},
            status_code=400,
        )
    try:
        req = SimulateRequest.model_validate(body)
    except ValidationError as exc:
        return JSONResponse(
            {"ok": False, "message": f"Tham số giả lập không hợp lệ: {exc.errors()[0]['loc']}"},
            status_code=400,
        )

    if req.type == "scenario":
        if not req.scenario_id or req.scenario_id not in SCENARIOS:
            return JSONResponse(
                {
                    "ok": False,
                    "message": f"Kịch bản '{req.scenario_id}' không tồn tại.",
                },
                status_code=400,
            )
        delay_ms = 250 if req.step_delay_ms is None else req.step_delay_ms
        emitted = await rt.simulator.run_scenario(req.scenario_id, step_delay_ms=delay_ms)
        return JSONResponse(
            {
                "ok": True,
                "accepted": len(emitted),
                "scenario_id": req.scenario_id,
                "events": [e.model_dump() for e in emitted],
            }
        )

    evt = await rt.pipeline.ingest_event(
        event_type=req.type,
        user=req.user,
        text=req.text,
        gift_name=req.gift_name,
        gift_count=req.gift_count,
    )
    return JSONResponse(
        {
            "ok": True,
            "accepted": 1,
            "events": [evt.model_dump()],
        }
    )


async def moderation_decision_endpoint(request: Request) -> JSONResponse:
    rt = _get_runtime(request)
    item_id = request.path_params.get("id", "")
    body = await _parse_json_body(request)
    if body is None:
        return JSONResponse(
            {"ok": False, "message": "Dữ liệu quyết định duyệt không hợp lệ."},
            status_code=400,
        )
    try:
        req = ModerationDecisionRequest.model_validate(body)
    except ValidationError:
        return JSONResponse(
            {"ok": False, "message": "Hành động phải là 'approve' hoặc 'reject'."},
            status_code=400,
        )

    status_code, payload = await rt.pipeline.handle_moderation_decision(
        item_id=item_id, action=req.action
    )
    return JSONResponse(payload, status_code=status_code)


async def lead_preview_endpoint(request: Request) -> JSONResponse:
    rt = _get_runtime(request)
    body = await _parse_json_body(request)
    if body is None:
        return JSONResponse(
            {
                "ok": False,
                "message": "Vui lòng nhập đầy đủ Họ tên và Số điện thoại hợp lệ.",
            },
            status_code=400,
        )

    raw_name = body.get("name")
    if raw_name is None or raw_name == "":
        raw_name = body.get("parentName")
    raw_phone = body.get("phone")
    if not isinstance(raw_name, str) or not isinstance(raw_phone, str):
        return JSONResponse(
            {
                "ok": False,
                "message": "Vui lòng nhập đầy đủ Họ tên và Số điện thoại hợp lệ.",
            },
            status_code=400,
        )

    name_trim = strip_invisible_edges(raw_name)
    phone_trim = re.sub(r"[\s.()\u2010-\u2015\u2212\u2043-]", "", raw_phone.strip())
    raw_course = body.get("childAge") or body.get("courseLabel")
    course_label = (
        strip_invisible_edges(raw_course) if isinstance(raw_course, str) else ""
    ) or "Tiểu học (7–11t)"
    raw_source_val = body.get("source")
    raw_source = raw_source_val.strip() if isinstance(raw_source_val, str) else ""
    source_val = "k12-giasu" if raw_source == "k12-giasu" else (raw_source or "live_prototype")
    raw_summary = body.get("summary")
    summary_val = strip_invisible_edges(raw_summary)[:500] if isinstance(raw_summary, str) else ""

    if (
        not name_trim
        or not normalize_input_text(name_trim)
        or not VN_PHONE_RE.match(phone_trim)
    ):
        return JSONResponse(
            {
                "ok": False,
                "message": "Vui lòng nhập đầy đủ Họ tên và Số điện thoại hợp lệ.",
            },
            status_code=400,
        )

    record = LeadPreviewRecord(
        id=f"lead_{uuid4().hex[:10]}",
        name=name_trim,
        phone=phone_trim,
        childAge=course_label,
        courseLabel=course_label,
        source=source_val,
        summary=summary_val,
        createdAt=utc_iso(),
    )
    saved, metrics = await rt.store.record_lead_preview(record)
    await rt.ws_manager.broadcast({"type": "metrics", "metrics": metrics})

    return JSONResponse(
        {
            "ok": True,
            "lead": saved.model_dump(),
            "target_endpoint": "/api/ktn/leads",
            "mode": "local_preview",
        }
    )


async def tts_audio_endpoint(request: Request) -> JSONResponse | FileResponse:
    rt = _get_runtime(request)
    filename = request.path_params.get("filename", "")
    if not SAFE_AUDIO_FILENAME_RE.match(filename):
        return JSONResponse(
            {"ok": False, "message": "Tên tệp âm thanh không hợp lệ."},
            status_code=400,
        )
    cache_root = rt.tts_engine.cache_dir.resolve()
    target = (cache_root / filename).resolve()
    if target.parent != cache_root or not target.is_file():
        return JSONResponse(
            {"ok": False, "message": "Không tìm thấy tệp âm thanh."},
            status_code=404,
        )
    media_type = "audio/mpeg" if filename.lower().endswith(".mp3") else "audio/wav"
    return FileResponse(str(target), media_type=media_type)


async def ws_live_endpoint(websocket: WebSocket) -> None:
    rt = _get_runtime(websocket)
    await rt.ws_manager.connect(websocket)
    try:
        snapshot = await rt.store.get_snapshot()
        await rt.ws_manager.send_json(
            websocket, {"type": "snapshot", "data": snapshot}
        )
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        await rt.ws_manager.disconnect(websocket)


async def game_state_endpoint(request: Request) -> JSONResponse:
    rt = _get_runtime(request)
    snap = await rt.game_engine.get_snapshot()
    return JSONResponse(snap)


async def game_action_endpoint(request: Request) -> JSONResponse:
    rt = _get_runtime(request)
    body = await _parse_json_body(request)
    if body is None or not isinstance(body.get("action"), str):
        return JSONResponse(
            {"ok": False, "message": "Thiếu thao tác trò chơi hợp lệ."},
            status_code=400,
        )

    action = body["action"].strip()
    if action == "reveal":
        snap = await rt.game_engine.reveal()
    elif action == "next":
        snap = await rt.game_engine.next_round()
    elif action == "reset":
        snap = await rt.game_engine.reset()
    elif action == "set_goal":
        raw_goal = body.get("heart_goal")
        raw_min = body.get("min_user_hearts")
        try:
            goal_val = int(raw_goal) if raw_goal is not None else None
            min_val = int(raw_min) if raw_min is not None else None
        except (TypeError, ValueError):
            return JSONResponse(
                {"ok": False, "message": "Giá trị mốc tim không hợp lệ."},
                status_code=400,
            )
        snap = await rt.game_engine.set_goal(goal_val, min_val)
    elif action == "sim_game_wave":
        cur_snap = await rt.game_engine.get_snapshot()
        ans = cur_snap["puzzle"]["answer_key"]
        wrong_keys = [k for k in ("A", "B", "C", "D") if k != ans]
        wave_events = [
            ("like", "Mẹ Bé An", None, 480),
            ("comment", "Mẹ Bé An", f"Đáp án {ans} cô ơi!", None),
            ("like", "Ba Bé Minh", None, 650),
            ("comment", "Ba Bé Minh", ans, None),
            ("like", "Chị Hương · Nhập hàng", None, 390),
            ("comment", "Chị Hương · Nhập hàng", f"Chọn {ans}", None),
            ("like", "Anh Tuấn · Văn phòng", None, 220),
            ("comment", "Anh Tuấn · Văn phòng", wrong_keys[0], None),
            ("comment", "Mẹ Bé Bo", f"Theo mình là {wrong_keys[1]}", None),
            # Guard verification: kid_screened & spam_zalo must NOT enter votes/leaderboard
            ("comment", "Bé Na", "Cháu 11 tuổi chọn A cho cháu học miễn phí", None),
            ("comment", "spam_zalo", f"Chọn {ans} nhắn Zalo 0912345678", None),
        ]
        for ev_type, user_name, txt, g_cnt in wave_events:
            await rt.pipeline.ingest_event(
                event_type=ev_type,  # type: ignore[arg-type]
                user=user_name,
                text=txt,
                gift_count=g_cnt,
            )
        snap = await rt.game_engine.get_snapshot()
    elif action == "sim_heart_burst":
        burst_events = [
            ("like", "Mẹ Bé An", 450),
            ("like", "Ba Bé Minh", 420),
            ("like", "Chị Hương · Nhập hàng", 380),
        ]
        for ev_type, user_name, g_cnt in burst_events:
            await rt.pipeline.ingest_event(
                event_type=ev_type,  # type: ignore[arg-type]
                user=user_name,
                gift_count=g_cnt,
            )
        snap = await rt.game_engine.get_snapshot()
    else:
        return JSONResponse(
            {"ok": False, "message": f"Không hỗ trợ thao tác '{action}'."},
            status_code=400,
        )

    await rt.game_ws_manager.broadcast({"type": "game_state", "game": snap})
    return JSONResponse({"ok": True, "game": snap})


async def ws_game_endpoint(websocket: WebSocket) -> None:
    rt = _get_runtime(websocket)
    await rt.game_ws_manager.connect(websocket)
    try:
        snap = await rt.game_engine.get_snapshot()
        await rt.game_ws_manager.send_json(
            websocket, {"type": "game_state", "game": snap}
        )
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        await rt.game_ws_manager.disconnect(websocket)


def create_app() -> Starlette:
    @asynccontextmanager
    async def lifespan(application: Starlette):
        runtime = BackendRuntime()
        application.state.runtime = runtime
        yield
        await runtime.simulator.shutdown()
        await runtime.tiktok_adapter.stop()
        runtime.tts_engine.shutdown()

    routes = [
        Route("/api/health", health_endpoint, methods=["GET"]),
        Route("/api/state", state_endpoint, methods=["GET"]),
        Route("/api/mode", mode_endpoint, methods=["POST"]),
        Route("/api/simulate", simulate_endpoint, methods=["POST"]),
        Route(
            "/api/moderation/{id}/decision",
            moderation_decision_endpoint,
            methods=["POST"],
        ),
        Route("/api/lead-preview", lead_preview_endpoint, methods=["POST"]),
        Route("/api/tts/audio/{filename:path}", tts_audio_endpoint, methods=["GET"]),
        Route("/api/game/state", game_state_endpoint, methods=["GET"]),
        Route("/api/game/action", game_action_endpoint, methods=["POST"]),
        WebSocketRoute("/ws/live", ws_live_endpoint),
        WebSocketRoute("/ws/game", ws_game_endpoint),
    ]

    application = Starlette(debug=False, routes=routes, lifespan=lifespan)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )
    return application


app = create_app()

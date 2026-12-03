"""Tier 3: Pairwise cross-feature interaction tests (20 tests: P1-P20 across R1-R4)."""

from __future__ import annotations

import re
import time
from pathlib import Path
from typing import Any

import httpx
import pytest
from websockets.sync.client import connect

from helpers.contracts import (
    AI_COOLDOWN_SPACING_SEC,
    LeadPreviewResponse,
    StateContract,
    WSAIReplyFrame,
    WSMetricsFrame,
    WSModeChangedFrame,
    WSModerationFrame,
    validate_audio_bytes,
    ws_collect_for,
    ws_recv_until,
)
from helpers.doc_parser import (
    extract_markdown_tables,
    extract_section,
    extract_viewer_dialogue_lines,
    read_doc_text,
    resolve_doc_file,
    scan_positive_redirect_ctas,
)
from helpers.layout_gates import (
    assert_lg01_stage_aspect_and_bounds,
    assert_lg02_no_horizontal_overflow,
    assert_lg03_overlay_and_safe_zones,
    assert_lg04_zero_runtime_errors,
    assert_lg05_zero_viewer_jargon_and_web_only,
)

pytestmark = [pytest.mark.tier3]


def _doc01(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "01", ("chinh-sach", "phap-ly")))


def _doc02(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "02", ("ky-thuat", "ma-nguon-mo")))


def _doc03(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "03", ("ke-hoach", "pheu-lead")))


def _doc04(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "04", ("kich-ban", "livestream")))


# P1 (F1 x F3): TikTok Policy clauses linked directly to Do/Don't table
@pytest.mark.r1
def test_p01_f1_x_f3_policy_clauses_linked_to_do_dont_table(docs_dir: Path) -> None:
    d1 = _doc01(docs_dir)
    tables = extract_markdown_tables(d1)
    do_tbl = next(t for t in tables if any("ĐƯỢC LÀM" in c.upper() or "NÊN LÀM" in c.upper() for c in t[0]))
    flat = "\n".join(" | ".join(r) for r in do_tbl)
    required_clauses = (
        r"18\s*\+",
        r"50\s*%",
        r"Redirecting\s*Traffic|điều\s*hướng",
        r"3rd[- ]party|bên\s*thứ\s*(?:3|ba)|kiểm\s*duyệt.*(?:AI|TTS|bot)",
        r"AIGC",
    )
    for pat in required_clauses:
        assert re.search(pat, flat, re.IGNORECASE), f"Do/Don't table missing F1 clause: {pat}"


# P2 (F1/F2 x F6): Redirecting Traffic + Law 91/2025 + ND 147 reflected in R3 Rollout
@pytest.mark.r1
@pytest.mark.r3
def test_p02_f1_f2_x_f6_policy_and_law_enforced_in_rollout_plan(docs_dir: Path) -> None:
    d3 = _doc03(docs_dir)
    assert "147/2024" in d3 and "CCCD" in d3 and "18+" in d3
    assert "91/2025/QH15" in d3
    assert not scan_positive_redirect_ctas([ln for ln in d3.splitlines() if ln.strip()])


# P3 (F1 x F9): 3rd-party tool liability maps to R4 safety filter & moderation
@pytest.mark.r1
@pytest.mark.r4
def test_p03_f1_x_f9_third_party_liability_blocks_redirect_and_toxic_in_r4(
    docs_dir: Path, api_client: httpx.Client, clean_r4_mode: None
) -> None:
    d1 = _doc01(docs_dir)
    assert "3rd-party" in d1 or "bên thứ ba" in d1.lower()
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    b = StateContract.model_validate(api_client.get("/api/state").json()).metrics.blocked_count
    api_client.post("/api/simulate", json={"type": "comment", "user": "U", "text": "Quét mã QR Zalo 0912345678"})
    a = StateContract.model_validate(api_client.get("/api/state").json()).metrics.blocked_count
    assert a == b + 1


# P4 (F2 x F7): TT 29/2024 & Advertising Law respected in R3 scripts (no false 100% claims)
@pytest.mark.r1
@pytest.mark.r3
def test_p04_f2_x_f7_legal_advertising_rules_respected_in_scripts(docs_dir: Path) -> None:
    d1 = _doc01(docs_dir)
    d4 = _doc04(docs_dir)
    assert re.search(r"29/2024|Quảng\s*cáo", d1, re.IGNORECASE)
    promise_re = re.compile(
        r"(?:\b1\s*phút\b|100\s*%\s*(?:thành\s*thạo|giao\s*tiếp|đỗ|lưu\s*loát|cam\s*kết|hiệu\s*quả|đảm\s*bảo)|(?:cam\s*kết|đảm\s*bảo|hứa)\s*100\s*%)",
        re.IGNORECASE,
    )
    for ln in extract_viewer_dialogue_lines(d4):
        assert not promise_re.search(ln)


# P5 (F3 x F5): Classroom Do/Don't enforces Semi-AI architecture in R2
@pytest.mark.r1
@pytest.mark.r2
def test_p05_f3_x_f5_classroom_do_dont_aligns_with_semi_ai_blueprint(docs_dir: Path) -> None:
    d1 = _doc01(docs_dir)
    d2 = _doc02(docs_dir)
    assert re.search(r">\s*50\s*%", d1) and re.search(r">\s*50\s*%", d2)
    assert re.search(r"Bán\s*AI|Semi-AI", d2, re.IGNORECASE)


# P6 (F3 x F12): >50% teacher stage & <50% overlay + HUD safe-zones enforced in R4 UI
@pytest.mark.r1
@pytest.mark.r4
def test_p06_f3_x_f12_r1_stage_ratio_and_hud_safe_zones_in_r4_ui(
    docs_dir: Path, frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    d1 = _doc01(docs_dir)
    assert re.search(r"50\s*%", d1)
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    assert_lg03_overlay_and_safe_zones(page, check_semi_ai_ratio=True)
    assert_lg04_zero_runtime_errors(collector)


# P7 (F4 x F8): R2 TikTokLive + Simulator architecture matches R4 ingestion
@pytest.mark.r2
@pytest.mark.r4
def test_p07_f4_x_f8_r2_capture_plus_simulator_matches_r4_ingestion(
    docs_dir: Path, api_client: httpx.Client, clean_r4_mode: None
) -> None:
    d2 = _doc02(docs_dir)
    assert "TikTokLive" in d2 and "Simulator" in d2
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.config.source_mode == "simulator"
    h = api_client.get("/api/health").json()
    assert isinstance(h["tiktok_adapter_available"], bool)


# P8 (F4 x F10): R2 Ollama + offline TTS caveats align with R4 offline CPU engine
@pytest.mark.r2
@pytest.mark.r4
def test_p08_f4_x_f10_r2_cpu_and_tts_caveats_align_with_r4_offline_engine(
    docs_dir: Path, api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    d2 = _doc02(docs_dir)
    assert "Ollama" in d2 and "CPU" in d2
    api_client.post("/api/mode", json={"host_mode": "full_ai", "tts_mode": "offline"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post("/api/simulate", json={"type": "comment", "user": "U", "text": "Chữ 你好 đọc sao?"})
        rep, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        parsed = WSAIReplyFrame.model_validate(rep)
        assert parsed.reply.audio_url
        r = api_client.get(parsed.reply.audio_url)
        validate_audio_bytes(r.content, r.headers.get("content-type", ""))


# P9 (F5 x F9): Semi-AI queue vs 100% AI auto-reply + AIGC badge contract
@pytest.mark.r2
@pytest.mark.r4
def test_p09_f5_x_f9_semi_ai_queue_vs_full_ai_aigc_contract(
    docs_dir: Path, api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    d2 = _doc02(docs_dir)
    assert "AIGC" in d2
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post("/api/simulate", json={"type": "comment", "user": "Mẹ A", "text": "Chữ 好 nghĩa là gì?"})
        ws_recv_until(ws, lambda f: f.get("type") == "moderation_pending")
        api_client.post("/api/mode", json={"host_mode": "full_ai"})
        api_client.post("/api/simulate", json={"type": "comment", "user": "Mẹ B", "text": "Chữ 你好 đọc sao?"})
        rep, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        assert WSAIReplyFrame.model_validate(rep).reply.aigc_badge is True


# P10 (F6 x F7): Rollout SKUs, 7-day trial & webinar match both scripts
@pytest.mark.r3
def test_p10_f6_x_f7_rollout_pricing_and_funnel_consistent_with_scripts(docs_dir: Path) -> None:
    d3 = _doc03(docs_dir)
    d4 = _doc04(docs_dir)
    for price in ("360.000", "1.080.000", "2.990.000", "2.500.000", "2.900.000", "963.000", "1.500.000"):
        assert price in d3 and price in d4, f"Price {price} inconsistent between 03-*.md and 04-*.md"
    assert "5–15 phút" in d3 or "5-15 phút" in d3
    assert re.search(r"5\s*(?:đến|[–-])\s*15\s*phút", d4)


# P11 (F6 x F11): KTN /api/ktn/leads schema & Web-only funnel match R4 lead-preview
@pytest.mark.r3
@pytest.mark.r4
def test_p11_f6_x_f11_rollout_web_lead_funnel_matches_r4_lead_preview(
    docs_dir: Path, api_client: httpx.Client, clean_r4_mode: None
) -> None:
    d3 = _doc03(docs_dir)
    assert "/tu-van" in d3 or "khongtunhi.com" in d3
    r = api_client.post(
        "/api/lead-preview",
        json={
            "name": "Phụ huynh Hòa",
            "phone": "0912345678",
            "childAge": "7 tuổi",
            "source": "tiktok-live-parent",
            "summary": "KIDS-01 + Trải nghiệm 7 ngày + Webinar",
        },
    )
    assert r.status_code == 200
    LeadPreviewResponse.model_validate(r.json())


# P12 (F7 x F10): Script Q&A topics (Pinyin, Bộ thủ, 7-day trial) align with R4 AI teacher
@pytest.mark.r3
@pytest.mark.r4
def test_p12_f7_x_f10_script_topics_answered_accurately_by_r4_ai(
    docs_dir: Path, api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    d4 = _doc04(docs_dir)
    assert "好" in d4 and "Pinyin" in d4
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Mẹ Hân", "text": "Chữ 好 gồm bộ thủ nào và học thử 7 ngày có gì?"},
        )
        rep, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        txt = WSAIReplyFrame.model_validate(rep).reply.text
        assert re.search(r"女|子|nữ|tử|7\s*ngày", txt, re.IGNORECASE)


# P13 (F8 x F11): Mixed event burst updates metrics & recent_events consistently
@pytest.mark.r4
def test_p13_f8_x_f11_burst_scenario_updates_metrics_and_blocks_without_ai_leak(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    b = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    burst_events = (
        {"type": "join", "user": "Wave Mẹ Na"},
        {"type": "like", "user": "Wave Mẹ Na"},
        {"type": "gift", "user": "Wave Ba Tôm", "gift_name": "Hoa hồng", "gift_count": 2},
        {"type": "comment", "user": "Wave Mẹ Na", "text": "Cô ơi chữ 你好 đọc thanh 3 thế nào ạ?"},
        {"type": "comment", "user": "Wave Nick Ẩn", "text": "Nhắn Zalo 0912345678 mua ngoài"},
        {"type": "comment", "user": "Wave Bé 11", "text": "Em 11 tuổi vào học miễn phí được không ạ?"},
    )
    for ev in burst_events:
        r = api_client.post("/api/simulate", json=ev)
        assert r.status_code in (200, 201), f"Burst event failed for {ev}: {r.status_code} {r.text}"
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.metrics.viewers >= b.viewers + 1
    assert st.metrics.likes >= b.likes + 1
    assert st.metrics.gifts >= b.gifts + 1
    assert st.metrics.blocked_count >= b.blocked_count + 1
    assert st.metrics.kids_screened >= b.kids_screened + 1
    assert st.metrics.ai_replies_count >= b.ai_replies_count + 1


# P14 (F8 x F13): Operator simulator buttons drive WS stage events
@pytest.mark.r4
def test_p14_f8_x_f13_operator_gift_and_comment_drive_viewer_stage(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="sim-gift-btn"]').first.click()
    page.get_by_text(re.compile(r"Hoa hồng", re.I)).first.wait_for(state="visible", timeout=5000)
    page.locator('[data-testid="sim-comment-input"]').first.fill("Cho em hỏi lớp KIDS-01 cho bé 8 tuổi")
    page.locator('[data-testid="sim-send-btn"]').first.click()
    page.get_by_text("Cho em hỏi lớp KIDS-01 cho bé 8 tuổi").first.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


# P15 (F9 x F12): Semi-AI approve -> stage card & AI reply + full_ai AIGC badge across WS & UI
@pytest.mark.r4
def test_p15_f9_x_f12_semi_ai_approve_and_full_ai_aigc_sync_on_stage(
    frontend_url: str, api_client: httpx.Client, ws_backend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    api_client.post(
        "/api/simulate",
        json={"type": "comment", "user": "Mẹ Chi", "text": "Chữ 休 gồm bộ gì?"},
    )
    approve_btn = page.locator('[data-testid^="mod-approve-"]').first
    approve_btn.wait_for(state="visible", timeout=5000)
    approve_btn.click()
    page.locator('[data-testid="active-card"]').get_by_text("休").first.wait_for(
        state="visible", timeout=5000
    )
    page.locator('[data-testid="ai-reply-bubble"]').get_by_text(
        re.compile(r"Nhân.*Mộc|Mộc.*Nhân", re.I)
    ).first.wait_for(state="visible", timeout=5000)

    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post("/api/mode", json={"host_mode": "full_ai"})
        ws_recv_until(ws, lambda f: f.get("type") == "mode_changed")
    page.locator('[data-testid="aigc-badge"]').first.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


# P16 (F10 x F12): AI reply updates active flashcard, reply bubble & reachable audio URL
@pytest.mark.r4
def test_p16_f10_x_f12_ai_reply_updates_card_bubble_and_audio_url(
    frontend_url: str, api_client: httpx.Client, ws_backend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post("/api/simulate", json={"type": "comment", "user": "Mẹ Linh", "text": "Chữ 休 gồm bộ gì?"})
        rep, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        audio_url = WSAIReplyFrame.model_validate(rep).reply.audio_url
        assert audio_url
        r = api_client.get(audio_url)
        validate_audio_bytes(r.content, r.headers.get("content-type", ""))
    page.locator('[data-testid="active-card"]').get_by_text("休").first.wait_for(
        state="visible", timeout=5000
    )
    page.locator('[data-testid="ai-reply-bubble"]').get_by_text(
        re.compile(r"Nhân.*Mộc|Mộc.*Nhân", re.I)
    ).first.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


# P17 (F11 x F12): Lead drawer submit -> /api/lead-preview -> WS metrics -> UI lead counter sync
@pytest.mark.r4
def test_p17_f11_x_f12_lead_submit_syncs_ws_metrics_and_ui_counter(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics.leads_captured
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="lead-drawer-trigger"]').first.click()
    page.get_by_label(re.compile(r"Họ tên", re.I)).fill("Đỗ Minh Tâm")
    page.get_by_label(re.compile(r"Số điện thoại|SĐT", re.I)).fill("+84912345678")
    page.locator('[data-testid="lead-submit-btn"]').first.click()
    page.get_by_text(re.compile(r"Đã ghi nhận|5\s*[–-]\s*15", re.I)).first.wait_for(state="visible", timeout=5000)
    page.locator('[data-testid="lead-drawer-close"]').first.click()
    page.locator('[data-testid="leads-captured-count"]').get_by_text(
        re.compile(rf"^\s*{re.escape(str(before + 1))}\s*$")
    ).first.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


# P18 (F12 x F13): Semi-AI stage geometry & active card & chat HUD non-collision at 390x844
@pytest.mark.r4
def test_p18_f12_x_f13_mobile_stage_geometry_and_jargon_clean_during_live_flow(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "semi_ai", "auto_moderate": True})
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="mascot-cohost"]').first.wait_for(state="visible", timeout=5000)
    api_client.post("/api/simulate", json={"type": "comment", "user": "Mẹ Thảo", "text": "Trải nghiệm 7 ngày học gì?"})
    page.locator('[data-testid="bottom-chat-hud"]').get_by_text("Trải nghiệm 7 ngày học gì?").first.wait_for(
        state="visible", timeout=5000
    )
    page.locator('[data-testid="ai-reply-bubble"]').get_by_text(
        re.compile(r"7\s*ngày|Pinyin", re.I)
    ).first.wait_for(state="visible", timeout=5000)
    assert_lg01_stage_aspect_and_bounds(page)
    assert_lg02_no_horizontal_overflow(page)
    assert_lg03_overlay_and_safe_zones(page, check_semi_ai_ratio=True)
    assert_lg05_zero_viewer_jargon_and_web_only(page)
    assert_lg04_zero_runtime_errors(collector)


# P19 (F13 x F11): Full-AI Lead Drawer open/submit/close cycle at 390x844 + AIGC badge
@pytest.mark.r4
def test_p19_f13_x_f11_full_ai_lead_drawer_lifecycle_at_390x844(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="aigc-badge"]').first.wait_for(state="visible", timeout=5000)
    page.locator('[data-testid="lead-drawer-trigger"]').first.click()
    assert_lg02_no_horizontal_overflow(page)
    assert_lg05_zero_viewer_jargon_and_web_only(page)
    page.get_by_label(re.compile(r"Họ tên", re.I)).fill("Hoàng Lan")
    page.get_by_label(re.compile(r"Số điện thoại|SĐT", re.I)).fill("0977112233")
    page.locator('[data-testid="lead-submit-btn"]').first.click()
    page.get_by_text(re.compile(r"Đã ghi nhận|5\s*[–-]\s*15", re.I)).first.wait_for(state="visible", timeout=5000)
    page.locator('[data-testid="lead-drawer-close"]').first.click()
    assert_lg01_stage_aspect_and_bounds(page)
    assert_lg04_zero_runtime_errors(collector)


# P20 (F13 x F9): Parent <-> Adult audience switch adapts AI reply across WS & UI
@pytest.mark.r4
def test_p20_f13_x_f9_audience_switch_adapts_ai_reply_for_parent_vs_adult(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai", "audience_mode": "parent"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post("/api/simulate", json={"type": "comment", "user": "Mẹ Bình", "text": "Khóa học phí sao ạ?"})
        r_parent, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        assert re.search(r"MINI-01|KIDS-01|Lộ\s*Mini|Lộ\s*1|7\s*ngày|2\.500\.000|webinar", r_parent["reply"]["text"], re.IGNORECASE)
        api_client.post("/api/mode", json={"audience_mode": "adult"})
        ws_recv_until(ws, lambda f: f.get("type") == "mode_changed")
        time.sleep(AI_COOLDOWN_SPACING_SEC)
        api_client.post("/api/simulate", json={"type": "comment", "user": "Anh Khoa", "text": "Học phí đi làm văn phòng nhập hàng sao ạ?"})
        r_adult, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        assert re.search(r"963\.000|1\.500\.000|văn\s*phòng|nhập\s*hàng", r_adult["reply"]["text"], re.IGNORECASE)

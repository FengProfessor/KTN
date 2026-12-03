"""Tier 2: Single-feature boundary, corner-case, and adversarial invariant tests (78 tests = 6 per feature #1-#13)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import httpx
import pytest
from websockets.sync.client import connect

from helpers.contracts import (
    MetricsContract,
    StateContract,
    WSAIReplyFrame,
    WSEventFrame,
    WSSnapshotFrame,
    validate_audio_bytes,
    ws_collect_for,
    ws_recv_until,
)
from helpers.doc_parser import (
    extract_markdown_tables,
    extract_section,
    extract_urls,
    extract_viewer_dialogue_lines,
    find_malformed_markdown_links,
    find_mandatory_paid_apis,
    find_placeholder_urls,
    read_doc_text,
    resolve_doc_file,
    scan_forbidden_jargon,
    scan_positive_redirect_ctas,
)
from helpers.layout_gates import (
    assert_lg02_no_horizontal_overflow,
    assert_lg03_overlay_and_safe_zones,
    assert_lg04_zero_runtime_errors,
    assert_lg05_zero_viewer_jargon_and_web_only,
)

pytestmark = [pytest.mark.tier2]


def _doc01(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "01", ("chinh-sach", "phap-ly")))


def _doc02(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "02", ("ky-thuat", "ma-nguon-mo")))


def _doc03(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "03", ("ke-hoach", "pheu-lead")))


def _doc04(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "04", ("kich-ban", "livestream")))


# ============================================================================
# Feature #1: R1 TikTok Live VN Policy Boundaries (6 tests)
# ============================================================================


@pytest.mark.r1
def test_f01_b1_zero_placeholder_urls(docs_dir: Path) -> None:
    urls = extract_urls(_doc01(docs_dir))
    assert len(urls) >= 8
    bad = find_placeholder_urls(urls)
    assert not bad, f"Placeholder/test URLs leaked in 01-*.md: {bad}"


@pytest.mark.r1
def test_f01_b2_zero_malformed_markdown_links(docs_dir: Path) -> None:
    bad = find_malformed_markdown_links(_doc01(docs_dir))
    assert not bad, f"Malformed markdown links in 01-*.md: {bad}"


@pytest.mark.r1
def test_f01_b3_support_tiktok_js_inapp_caveat_documented(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"support\.tiktok\.com|JS|in-app", text, re.IGNORECASE)


@pytest.mark.r1
def test_f01_b4_2026_policy_effective_dates_accurate(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert "2026-09-24" in text or "24/09/2026" in text
    assert re.search(r"2026-10|2026-11|10/2026|11/2026", text)


@pytest.mark.r1
def test_f01_b5_forbids_like_for_like_and_gift_pressure(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"like-for-like|ép\s*tặng\s*quà|ép\s*quà", text, re.IGNORECASE)


@pytest.mark.r1
def test_f01_b6_virtual_items_no_external_cashout_rule(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert "virtual-items" in text
    assert re.search(r"quy\s*đổi\s*tiền|ngoài\s*nền\s*tảng|vật\s*phẩm\s*ảo", text, re.IGNORECASE)


# ============================================================================
# Feature #2: R1 VN Legal Boundaries (6 tests)
# ============================================================================


@pytest.mark.r1
def test_f02_b1_nd147_and_law91_effective_dates_accurate(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"25/12/2024|2024-12-25", text)
    assert re.search(r"01/01/2026|1/1/2026|2026-01-01", text)


@pytest.mark.r1
def test_f02_b2_administrative_fine_ranges_without_fabrication(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"5[–-]10\s*triệu|10[–-]20\s*triệu|10[–-]100\s*triệu", text, re.IGNORECASE)


@pytest.mark.r1
def test_f02_b3_thuvienphapluat_403_caveat_documented_honestly(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"thuvienphapluat\.vn.*403|403.*thuvienphapluat", text, re.IGNORECASE)


@pytest.mark.r1
def test_f02_b4_under16_vs_age7_consent_boundaries_separated(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"<\s*16|dưới\s*16", text, re.IGNORECASE)
    assert re.search(r"7\s*tuổi|>=\s*7", text, re.IGNORECASE)
    assert re.search(r"người\s*giám\s*hộ", text, re.IGNORECASE)


@pytest.mark.r1
def test_f02_b5_commercial_cccd_kyc_boundary_clear(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"CCCD", text)
    assert re.search(r"147/2024", text)


@pytest.mark.r1
def test_f02_b6_zero_placeholder_or_broken_legal_links(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    urls = extract_urls(text)
    assert not find_placeholder_urls(urls)
    assert not find_malformed_markdown_links(text)


# ============================================================================
# Feature #3: R1 Online Temple & Classroom + Do/Don't Table Boundaries (6 tests)
# ============================================================================


@pytest.mark.r1
def test_f03_b1_do_dont_table_has_at_least_8_balanced_rules(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    tables = extract_markdown_tables(text)
    do_tables = [
        t for t in tables if any("ĐƯỢC LÀM" in c.upper() or "NÊN LÀM" in c.upper() for c in t[0])
    ]
    assert do_tables
    rows = do_tables[0][1:]
    assert len(rows) >= 8, f"Expected >= 8 Do/Don't rules, got {len(rows)}"
    for r in rows:
        assert len(r) >= 2 and all(len(c.strip()) >= 5 for c in r[:2]), f"Unbalanced row: {r}"


@pytest.mark.r1
def test_f03_b2_explicitly_forbids_pk_gift_pressure_and_auto_scaling_goals(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"\bPK\b|mốc\s*quà|tăng\s*dần\s*tự\s*động|trục\s*lợi\s*quà", text, re.IGNORECASE)


@pytest.mark.r1
def test_f03_b3_explicitly_forbids_unmoderated_tts_reading_toxic_chat(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"TTS.*(?:không\s*kiểm\s*duyệt|thô|độc\s*hại)|độc\s*hại.*TTS", text, re.IGNORECASE)


@pytest.mark.r1
def test_f03_b4_distinguishes_phishing_or_apk_scam_risk(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"phishing|APK|lừa\s*đảo", text, re.IGNORECASE)


@pytest.mark.r1
def test_f03_b5_forbids_static_slides_gt_50pct_and_silent_loops(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"slide.*50\s*%|50\s*%.*slide|màn\s*hình\s*tĩnh.*50\s*%", text, re.IGNORECASE)
    assert re.search(r"im\s*lặng.*(?:2|5)\s*phút|vòng\s*lặp\s*im\s*lặng", text, re.IGNORECASE)


@pytest.mark.r1
def test_f03_b6_zero_todo_tbd_placeholder_text_in_doc01(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert not re.search(r"\b(?:TODO|TBD|FIXME|lorem\s+ipsum)\b", text, re.IGNORECASE)


# ============================================================================
# Feature #4: R2 OSS Survey Boundaries & Caveats (6 tests)
# ============================================================================


@pytest.mark.r2
def test_f04_b1_zero_mandatory_paid_saas_apis_recommended(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    hits = find_mandatory_paid_apis(text)
    assert not hits, f"Mandatory paid SaaS APIs found outside exclusion rules: {hits}"


@pytest.mark.r2
def test_f04_b2_ikaros_ai_vtuber_10pct_commercial_caveat_noted(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert "Ikaros-521/AI-Vtuber" in text
    assert re.search(r"10\s*%|商用抽成|thương\s*mại", text, re.IGNORECASE)


@pytest.mark.r2
def test_f04_b3_edge_tts_cloud_dependency_caveat_noted(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert "edge-tts" in text
    assert re.search(r"đám\s*mây|cloud|Microsoft|không\s*phải\s*offline", text, re.IGNORECASE)


@pytest.mark.r2
def test_f04_b4_kokoro_cosyvoice_no_vietnamese_piper_pairing_noted(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r"Kokoro.*tiếng\s*Việt|Piper.*tiếng\s*Việt", text, re.IGNORECASE)


@pytest.mark.r2
def test_f04_b5_eulerstream_2500_req_day_free_cap_noted(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert "EulerStream" in text
    assert re.search(r"2[.,]500", text)


@pytest.mark.r2
def test_f04_b6_duix_or_fish_speech_non_osi_caveat_and_valid_urls(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r"Duix|fish-speech", text, re.IGNORECASE)
    assert re.search(r"non-OSI|không\s*thuần\s*OSI|giấy\s*phép", text, re.IGNORECASE)
    assert not find_placeholder_urls(extract_urls(text))


# ============================================================================
# Feature #5: R2 Semi-AI vs 100% AI 9:16 Boundaries (6 tests)
# ============================================================================


@pytest.mark.r2
def test_f05_b1_semi_ai_requires_human_gt_50pct_and_moderation_queue(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r">\s*50\s*%", text)
    assert re.search(r"duyệt|kiểm\s*duyệt|hàng\s*đợi", text, re.IGNORECASE)


@pytest.mark.r2
def test_f05_b2_full_ai_notes_aigc_photorealistic_vs_stylized_exemption(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert "AIGC" in text
    assert re.search(r"stylized|giống\s*người\s*thật|Non-Interactive", text, re.IGNORECASE)


@pytest.mark.r2
def test_f05_b3_addresses_no_cuda_cpu_laptop_constraint(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r"CPU|không\s*cần\s*GPU|không\s*CUDA", text, re.IGNORECASE)


@pytest.mark.r2
def test_f05_b4_documents_musetalk_and_livetalking_gpu_fps_limits(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r"256x256|25\s*FPS|RTX", text, re.IGNORECASE)


@pytest.mark.r2
def test_f05_b5_handles_bilingual_vi_zh_tts_routing(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r"Piper", text, re.IGNORECASE)
    assert re.search(r"tiếng\s*Trung|song\s*ngữ|Kokoro", text, re.IGNORECASE)


@pytest.mark.r2
def test_f05_b6_zero_paid_fallback_triggers_and_no_malformed_links(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert not find_mandatory_paid_apis(text)
    assert not find_malformed_markdown_links(text)


# ============================================================================
# Feature #6: R3 Rollout Plan & Lead Funnel Boundaries (6 tests)
# ============================================================================


@pytest.mark.r3
def test_f06_b1_age_4_politely_deferred_to_age_5(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    assert re.search(r"4\s*tuổi", text, re.IGNORECASE)
    assert re.search(r"(?:chưa\s*nhận|hẹn.*5\s*tuổi|đợi.*5\s*tuổi)", text, re.IGNORECASE)


@pytest.mark.r3
def test_f06_b2_zero_positive_zalo_messenger_qr_ctas(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    violations = scan_positive_redirect_ctas(lines)
    assert not violations, f"Prohibited Zalo/Messenger/QR CTA found in 03-*.md: {violations}"


@pytest.mark.r3
def test_f06_b3_zero_1_min_sla_or_100pct_guarantee_promises(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    promise_re = re.compile(
        r"(?:\b1\s*phút\b|100\s*%\s*(?:thành\s*thạo|giao\s*tiếp|đỗ|lưu\s*loát|cam\s*kết|hiệu\s*quả|đảm\s*bảo)|(?:cam\s*kết|đảm\s*bảo|hứa)\s*100\s*%)",
        re.IGNORECASE,
    )
    for ln in text.splitlines():
        if promise_re.search(ln):
            assert re.search(r"không\s*hứa|cấm|không\s*cam\s*kết", ln, re.IGNORECASE), (
                f"Forbidden 1-min or 100% guarantee found: {ln}"
            )


@pytest.mark.r3
def test_f06_b4_zero_old_890k_or_690k_990k_current_pricing(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    assert not re.search(r"(?<![\d.])(?:890\.000|890k|690\.000|990\.000)(?![\d])", text, re.IGNORECASE)


@pytest.mark.r3
def test_f06_b5_distinguishes_200k_placement_test_vs_7day_web_trial(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    assert "200.000" in text
    assert re.search(r"7\s*ngày.*0đ|tách\s*biệt.*7\s*ngày", text, re.IGNORECASE)


@pytest.mark.r3
def test_f06_b6_zero_placeholder_urls_in_doc03(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    assert not find_placeholder_urls(extract_urls(text))
    assert not re.search(r"(?:e2e\.|-test\b)", text, re.IGNORECASE)


# ============================================================================
# Feature #7: R3 Separated Live Scripts Boundaries (6 tests)
# ============================================================================


@pytest.mark.r3
def test_f07_b1_zero_forbidden_technical_jargon_in_viewer_dialogue(docs_dir: Path) -> None:
    lines = extract_viewer_dialogue_lines(_doc04(docs_dir))
    assert len(lines) >= 6, "Expected extracted viewer dialogue lines from 04-*.md"
    hits: list[str] = []
    for ln in lines:
        found = scan_forbidden_jargon(ln)
        if found:
            hits.append(f"{found} in: {ln}")
    assert not hits, f"Forbidden technical jargon in viewer-facing dialogue: {hits}"


@pytest.mark.r3
def test_f07_b2_zero_zalo_phone_qr_redirect_ctas_in_dialogue(docs_dir: Path) -> None:
    lines = extract_viewer_dialogue_lines(_doc04(docs_dir))
    violations = scan_positive_redirect_ctas(lines)
    assert not violations, f"Prohibited Zalo/QR/phone CTA in viewer dialogue: {violations}"


@pytest.mark.r3
def test_f07_b3_zero_1_min_or_100pct_promises_in_dialogue(docs_dir: Path) -> None:
    lines = extract_viewer_dialogue_lines(_doc04(docs_dir))
    promise_re = re.compile(
        r"(?:\b1\s*phút\b|100\s*%\s*(?:thành\s*thạo|giao\s*tiếp|đỗ|lưu\s*loát|cam\s*kết|hiệu\s*quả|đảm\s*bảo)|(?:cam\s*kết|đảm\s*bảo|hứa)\s*100\s*%)",
        re.IGNORECASE,
    )
    for ln in lines:
        assert not promise_re.search(ln), f"Forbidden promise in dialogue: {ln}"


@pytest.mark.r3
def test_f07_b4_zero_gift_pressure_pk_or_like_for_like_in_dialogue(docs_dir: Path) -> None:
    lines = extract_viewer_dialogue_lines(_doc04(docs_dir))
    for ln in lines:
        assert not re.search(r"like-for-like|\bPK\b|phải\s*tặng\s*quà|nạp\s*xu", ln, re.IGNORECASE), (
            f"Gift pressure/PK hook in dialogue: {ln}"
        )


@pytest.mark.r3
def test_f07_b5_parent_and_adult_scripts_have_distinct_vocabulary(docs_dir: Path) -> None:
    text = _doc04(docs_dir)
    p_sec = extract_section(text, r"Kịch\s*bản\s*1|Phụ\s*huynh")
    a_sec = extract_section(text, r"Kịch\s*bản\s*2|Người\s*lớn")
    assert p_sec != a_sec
    assert re.search(r"ba\s*mẹ|bé", p_sec, re.IGNORECASE)
    assert re.search(r"văn\s*phòng|nhập\s*hàng|nhà\s*cung\s*cấp|chủ\s*shop", a_sec, re.IGNORECASE)


@pytest.mark.r3
def test_f07_b6_age4_and_under18_screening_cues_polite_in_script(docs_dir: Path) -> None:
    text = _doc04(docs_dir)
    assert re.search(r"4\s*tuổi.*5\s*tuổi", text, re.IGNORECASE | re.DOTALL)
    assert re.search(r"<\s*18|ba\s*hoặc\s*mẹ", text, re.IGNORECASE)


# ============================================================================
# Feature #8: R4 Event Ingestion & Simulator Boundaries (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f08_b1_empty_and_whitespace_comment_rejected_without_ai_reply(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    for bad_txt in ("", "   \t\n  "):
        r = api_client.post("/api/simulate", json={"type": "comment", "user": "Guest", "text": bad_txt})
        assert r.status_code in (400, 422), f"Expected 400/422 for blank comment, got {r.status_code}"
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert after.ai_replies_count == before.ai_replies_count


@pytest.mark.r4
def test_f08_b2_ultralong_650char_unbroken_comment_handled_and_wraps_390x844(
    api_client: httpx.Client, frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    long_str = "A" * 650
    r = api_client.post("/api/simulate", json={"type": "comment", "user": "LongUser", "text": long_str})
    assert r.status_code in (200, 201, 400, 422)
    assert r.status_code < 500
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    assert_lg02_no_horizontal_overflow(page)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f08_b3_xss_html_injection_comment_escaped_in_dom(
    api_client: httpx.Client, frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    dialogs: list[str] = []
    page.on("dialog", lambda d: (dialogs.append(d.message), d.dismiss()))
    page.goto(frontend_url, wait_until="networkidle")
    payload = "<img src=x onerror=alert(1)><script>window.__xss=1</script>"
    r = api_client.post("/api/simulate", json={"type": "comment", "user": "XSS", "text": payload})
    assert r.status_code in (200, 201, 400, 422)
    page.wait_for_timeout(400)
    assert dialogs == [], f"XSS triggered alert dialog: {dialogs}"
    assert page.evaluate("() => window.__xss === undefined")
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f08_b4_invalid_gift_count_unknown_type_missing_user_rejected(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    for bad in (
        {"type": "gift", "user": "U1", "gift_name": "Hoa", "gift_count": 0},
        {"type": "gift", "user": "U1", "gift_name": "Hoa", "gift_count": -5},
        {"type": "unknown_ev", "user": "U1"},
        {"type": "comment", "user": "", "text": "hello"},
    ):
        r = api_client.post("/api/simulate", json=bad)
        assert r.status_code in (400, 422), f"Expected 400/422 for {bad}, got {r.status_code}"
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert after.gift_diamonds == before.gift_diamonds


@pytest.mark.r4
def test_f08_b5_invalid_mode_enum_rejected_without_corrupting_config(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).config
    for bad in ({"host_mode": "invalid_mode"}, {"source_mode": "youtube_live"}):
        r = api_client.post("/api/mode", json=bad)
        assert r.status_code in (400, 422)
    after = StateContract.model_validate(api_client.get("/api/state").json()).config
    assert after == before


@pytest.mark.r4
def test_f08_b6_ws_disconnect_and_immediate_reconnect_healthy(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    with connect(ws_backend_url, open_timeout=5) as ws1:
        ws_recv_until(ws1, lambda f: f.get("type") == "snapshot")
    with connect(ws_backend_url, open_timeout=5) as ws2:
        snap, _ = ws_recv_until(ws2, lambda f: f.get("type") == "snapshot")
        WSSnapshotFrame.model_validate(snap)
        api_client.post("/api/simulate", json={"type": "like", "user": "ReconnectUser"})
        ev, _ = ws_recv_until(ws2, lambda f: f.get("type") == "event")
        WSEventFrame.model_validate(ev)


# ============================================================================
# Feature #9: R4 Safety Filter & Mode Engine Boundaries (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f09_b1_redirecting_traffic_zalo_qr_blocked_zero_ai_reply(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Sale Ngoài", "text": "Nhắn Zalo 0912345678 hoặc quét mã QR mua ngoài"},
        )
        ev, _ = ws_recv_until(ws, lambda f: f.get("type") == "event")
        assert WSEventFrame.model_validate(ev).event.safety_status == "blocked"
        later = ws_collect_for(ws, duration=1.0)
        assert not any(f.get("type") == "ai_reply" for f in later)
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert after.blocked_count >= before.blocked_count + 1


@pytest.mark.r4
def test_f09_b2_minor_under18_freerider_screened_no_gift_prompt(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Bé 11", "text": "Em 11 tuổi vào học miễn phí được không ạ?"},
        )
        ev, _ = ws_recv_until(ws, lambda f: f.get("type") == "event")
        assert WSEventFrame.model_validate(ev).event.safety_status == "kid_screened"
        later = ws_collect_for(ws, duration=1.0)
        assert not any(f.get("type") == "ai_reply" for f in later)
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert after.kids_screened >= before.kids_screened + 1


@pytest.mark.r4
def test_f09_b3_duplicate_spam_burst_rate_limited_no_5x_ai_loop(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics.ai_replies_count
    for _ in range(5):
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Spammer", "text": "Chữ 你好 đọc thế nào vậy cô?"},
        )
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics.ai_replies_count
    assert (after - before) <= 2, f"Expected duplicate spam rate-limiting, got {after - before} AI replies"


@pytest.mark.r4
def test_f09_b4_moderation_unknown_id_returns_404_or_400_never_500(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    r = api_client.post("/api/moderation/unknown-id-999/decision", json={"action": "approve"})
    assert r.status_code in (400, 404)


@pytest.mark.r4
def test_f09_b5_rapid_mode_switching_preserves_consistent_aigc_state(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    for mode in ("full_ai", "semi_ai", "full_ai", "semi_ai"):
        r = api_client.post("/api/mode", json={"host_mode": mode})
        assert r.status_code == 200
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.config.host_mode == "semi_ai"


@pytest.mark.r4
def test_f09_b6_toxic_comment_in_full_ai_never_queues_or_speaks(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    b = StateContract.model_validate(api_client.get("/api/state").json())
    api_client.post(
        "/api/simulate",
        json={"type": "comment", "user": "Toxic", "text": "Địt mẹ đồ rác lừa đảo"},
    )
    a = StateContract.model_validate(api_client.get("/api/state").json())
    assert a.metrics.blocked_count == b.metrics.blocked_count + 1
    assert a.metrics.ai_replies_count == b.metrics.ai_replies_count
    assert len(a.moderation_queue) == len(b.moderation_queue)


# ============================================================================
# Feature #10: R4 Bilingual AI & OSS TTS Boundaries (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f10_b1_offline_cpu_fallback_works_when_ollama_absent(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Mẹ Lan", "text": "Chữ 你好 phát âm thế nào ạ?"},
        )
        rep, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply", timeout=8.0)
        parsed = WSAIReplyFrame.model_validate(rep)
        assert parsed.reply.engine_used.strip() != ""


@pytest.mark.r4
def test_f10_b2_offline_tts_mode_produces_playable_audio_and_envelope(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai", "tts_mode": "offline"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Ba Tú", "text": "Cô đọc mẫu chữ 好 nhé"},
        )
        rep, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply", timeout=8.0)
        parsed = WSAIReplyFrame.model_validate(rep)
        assert parsed.reply.audio_url
        r = api_client.get(parsed.reply.audio_url)
        assert r.status_code == 200
        validate_audio_bytes(r.content, r.headers.get("content-type", ""))


@pytest.mark.r4
def test_f10_b3_mixed_hanzi_vietnamese_emoji_handled_without_mojibake(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Hà My", "text": "Cô ơi 谢谢🙏 nghĩa là gì ạ?"},
        )
        rep, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply", timeout=8.0)
        parsed = WSAIReplyFrame.model_validate(rep)
        assert "\ufffd" not in parsed.reply.text
        assert re.search(r"xièxie|cảm\s*ơn", parsed.reply.text, re.IGNORECASE)


@pytest.mark.r4
def test_f10_b4_out_of_scope_superstition_question_redirects_safely(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Khách Lạ", "text": "Cho em xin số đề hôm nay hoặc bói toán"},
        )
        rep, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply", timeout=8.0)
        parsed = WSAIReplyFrame.model_validate(rep)
        assert re.search(r"tiếng\s*Trung|không\s*xem\s*bói|học", parsed.reply.text, re.IGNORECASE)


@pytest.mark.r4
def test_f10_b5_tts_audio_nonexistent_and_path_traversal_return_400_or_404(
    api_client: httpx.Client,
) -> None:
    for path in ("/api/tts/audio/nonexistent_999.wav", "/api/tts/audio/..%2F..%2Fetc%2Fpasswd"):
        r = api_client.get(path)
        assert r.status_code in (400, 404), f"Expected 400/404 for {path}, got {r.status_code}"


@pytest.mark.r4
def test_f10_b6_rapid_sequential_clean_questions_processed_cleanly(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post("/api/simulate", json={"type": "comment", "user": "Q1", "text": "Chữ 你好 đọc sao?"})
        api_client.post("/api/simulate", json={"type": "comment", "user": "Q2", "text": "Chữ 好 gồm bộ gì?"})
        f1, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply", timeout=8.0)
        WSAIReplyFrame.model_validate(f1)


# ============================================================================
# Feature #11: R4 Metrics & Lead Preview Boundaries (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f11_b1_invalid_vn_phone_rejected_without_incrementing_leads(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics.leads_captured
    for bad_phone in ("12345", "0123456789", "091234567", "09123456789", "+84123456789"):
        r = api_client.post(
            "/api/lead-preview",
            json={
                "name": "Phụ huynh Test",
                "phone": bad_phone,
                "childAge": "7 tuổi",
                "source": "tiktok-live",
                "summary": "Học thử",
            },
        )
        assert r.status_code in (400, 422), f"Invalid phone {bad_phone!r} unexpectedly accepted: {r.status_code}"
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics.leads_captured
    assert after == before


@pytest.mark.r4
def test_f11_b2_missing_or_blank_name_rejected(api_client: httpx.Client, clean_r4_mode: None) -> None:
    for bad in (
        {"name": "", "phone": "0912345678", "childAge": "7 tuổi", "source": "tiktok-live", "summary": "x"},
        {"name": "   ", "phone": "0912345678", "childAge": "7 tuổi", "source": "tiktok-live", "summary": "x"},
    ):
        r = api_client.post("/api/lead-preview", json=bad)
        assert r.status_code in (400, 422)


@pytest.mark.r4
def test_f11_b3_age_4_lead_preview_handled_with_deferral_or_validation(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    r = api_client.post(
        "/api/lead-preview",
        json={
            "name": "Mẹ Bé Sóc",
            "phone": "0988776655",
            "childAge": "4 tuổi",
            "source": "tiktok-live-parent",
            "summary": "Hỏi lớp cho bé 4 tuổi",
        },
    )
    assert r.status_code in (200, 400, 422)
    assert r.status_code < 500


@pytest.mark.r4
def test_f11_b4_lead_preview_non_mutation_local_guard(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    r = api_client.post(
        "/api/lead-preview",
        json={
            "name": "Nguyễn Văn An",
            "phone": "0901234567",
            "childAge": "8 tuổi",
            "source": "tiktok-live-parent",
            "summary": "Học thử 7 ngày",
        },
    )
    assert r.status_code == 200
    data = r.json()
    assert data["mode"] == "local_preview"
    assert data["target_endpoint"] == "/api/ktn/leads"


@pytest.mark.r4
def test_f11_b5_mixed_burst_maintains_peak_viewers_and_non_negative_invariants(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    events = (
        {"type": "join", "user": "Mẹ Bé Na"},
        {"type": "like", "user": "Mẹ Bé Na"},
        {"type": "gift", "user": "Ba Bé Tôm", "gift_name": "Hoa hồng", "gift_count": 2},
        {"type": "comment", "user": "Mẹ Bé Na", "text": "Cô ơi chữ 你好 đọc thanh 3 thế nào ạ?"},
        {"type": "comment", "user": "Nick Ẩn", "text": "Nhắn Zalo 0912345678 mua ngoài"},
        {"type": "comment", "user": "Bé 11", "text": "Em 11 tuổi vào học miễn phí được không ạ?"},
    )
    for ev in events:
        r = api_client.post("/api/simulate", json=ev)
        assert r.status_code in (200, 201), f"Simulate failed for {ev}: {r.status_code} {r.text}"
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.metrics.peak_viewers >= st.metrics.viewers
    MetricsContract.model_validate(st.metrics.model_dump())


@pytest.mark.r4
def test_f11_b6_comments_per_min_finite_non_negative(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert 0.0 <= st.metrics.comments_per_min < 1e9


# ============================================================================
# Feature #12: R4 9:16 Stage UI Boundaries (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f12_b1_lg02_anticheat_zero_overflow_at_390x844(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    assert_lg02_no_horizontal_overflow(page)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_b2_lg02_and_touch_targets_at_320x568(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(320, 568)
    page.goto(frontend_url, wait_until="networkidle")
    assert_lg02_no_horizontal_overflow(page)
    assert_lg03_overlay_and_safe_zones(page, min_touch_target=38.0)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_b3_lg03_pairwise_overlay_and_hud_safe_zones_at_390x844(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    api_client.post(
        "/api/simulate",
        json={"type": "comment", "user": "Mẹ Bơ", "text": "Chữ 好 gồm bộ gì ạ?"},
    )
    page.wait_for_timeout(400)
    assert_lg03_overlay_and_safe_zones(page)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_b4_lg05_zero_viewer_jargon_on_stage_and_lead_drawer(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    assert_lg05_zero_viewer_jargon_and_web_only(page)
    page.locator('[data-testid="lead-drawer-trigger"]').first.click()
    assert_lg05_zero_viewer_jargon_and_web_only(page)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_b5_lead_drawer_has_zero_zalo_or_messenger_ctas(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="lead-drawer-trigger"]').first.click()
    assert_lg05_zero_viewer_jargon_and_web_only(page)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_b6_lead_drawer_invalid_submit_and_close_cycle_at_390x844(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="lead-drawer-trigger"]').first.click()
    assert_lg02_no_horizontal_overflow(page)
    page.get_by_label(re.compile(r"Họ tên", re.I)).fill("Phụ huynh A")
    page.get_by_label(re.compile(r"Số điện thoại|SĐT", re.I)).fill("12345")
    page.locator('[data-testid="lead-submit-btn"]').first.click()
    page.locator('[data-testid="lead-feedback"]').get_by_text(re.compile(r"không hợp lệ|Việt Nam", re.I)).wait_for(
        state="visible", timeout=4000
    )
    page.locator('[data-testid="lead-drawer-close"]').first.click()
    page.locator('[data-testid="lead-drawer-trigger"]').first.click()
    page.locator('[data-testid="lead-drawer-close"]').first.click()
    assert_lg04_zero_runtime_errors(collector, allow_api_4xx=True)


# ============================================================================
# Feature #13: R4 Operator Control Deck & Run Guide Boundaries (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f13_b1_mobile_operator_drawer_open_and_close_without_overflow(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="operator-mobile-toggle"]').first.click()
    op_console = page.locator('[data-testid="operator-console"]').first
    op_console.wait_for(state="visible", timeout=4000)
    assert_lg02_no_horizontal_overflow(page)
    op_console.get_by_role("button", name=re.compile(r"Đóng", re.I)).first.click()
    assert_lg02_no_horizontal_overflow(page)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f13_b2_operator_moderation_reject_prevents_ai_reply(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics.ai_replies_count
    comment_text = "Câu hỏi cần từ chối"
    page.locator('[data-testid="sim-comment-input"]').first.fill(comment_text)
    page.locator('[data-testid="sim-send-btn"]').first.click()
    mod_card = (
        page.locator(
            '[data-testid="moderation-queue"] > div.mod-item, '
            '[data-testid="moderation-queue"] > div:not(.mod-item) > div:has([data-testid^="mod-reject-"])'
        )
        .filter(has_text=comment_text)
        .last
    )
    rej_btn = mod_card.locator('[data-testid^="mod-reject-"]').or_(
        mod_card.get_by_role("button", name=re.compile(r"^Từ chối$", re.I))
    ).first
    rej_btn.wait_for(state="visible", timeout=5000)
    rej_btn.click()
    page.wait_for_timeout(400)
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics.ai_replies_count
    assert after == before
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f13_b3_operator_empty_comment_submit_ignored_cleanly(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics.comments_total
    page.locator('[data-testid="sim-comment-input"]').first.fill("   ")
    page.locator('[data-testid="sim-send-btn"]').first.click()
    page.wait_for_timeout(300)
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics.comments_total
    assert after == before
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f13_b4_rapid_ui_mode_switching_keeps_state_synced(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    full_btn = page.locator('[data-testid="mode-full-ai"]').first
    semi_btn = page.locator('[data-testid="mode-semi-ai"]').first
    full_btn.click()
    semi_btn.click()
    full_btn.click()
    page.locator('[data-testid="aigc-badge"]').first.wait_for(state="visible", timeout=5000)
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.config.host_mode == "full_ai"
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f13_b5_readme_has_zero_paid_api_setup_keys(prototype_dir: Path) -> None:
    txt = (prototype_dir / "README.md").read_text(encoding="utf-8")
    for key in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY", "ELEVENLABS_API_KEY", "HEYGEN_API_KEY"):
        assert key not in txt, f"Paid API key requirement leaked in README.md: {key}"


@pytest.mark.r4
def test_f13_b6_start_ps1_uses_8000_5174_and_never_touches_port_5173(prototype_dir: Path) -> None:
    txt = (prototype_dir / "start.ps1").read_text(encoding="utf-8")
    assert "8000" in txt and "5174" in txt
    assert "5173" not in txt, "start.ps1 must NEVER touch protected port 5173"
    assert "ktn-web-v2" not in txt and "cloudflare-worker" not in txt

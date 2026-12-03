"""Tier 1: Isolated feature coverage tests (78 tests = 6 per feature #1-#13 across R1-R4)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import httpx
import pytest
from websockets.sync.client import connect

from helpers.contracts import (
    ActiveCardContract,
    ConfigContract,
    HealthContract,
    LeadPreviewResponse,
    MetricsContract,
    StateContract,
    WSAIReplyFrame,
    WSEventFrame,
    WSMetricsFrame,
    WSModeChangedFrame,
    WSModerationFrame,
    WSSnapshotFrame,
    validate_audio_bytes,
    ws_collect_for,
    ws_recv_until,
)
from helpers.doc_parser import (
    extract_markdown_tables,
    extract_section,
    read_doc_text,
    resolve_doc_file,
)
from helpers.layout_gates import (
    assert_lg01_stage_aspect_and_bounds,
    assert_lg02_no_horizontal_overflow,
    assert_lg03_overlay_and_safe_zones,
    assert_lg04_zero_runtime_errors,
)

pytestmark = [pytest.mark.tier1]


def _doc01(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "01", ("chinh-sach", "phap-ly")))


def _doc02(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "02", ("ky-thuat", "ma-nguon-mo")))


def _doc03(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "03", ("ke-hoach", "pheu-lead")))


def _doc04(docs_dir: Path) -> str:
    return read_doc_text(resolve_doc_file(docs_dir, "04", ("kich-ban", "livestream")))


# ============================================================================
# Feature #1: R1 TikTok Live VN Policy Audit (6 tests)
# ============================================================================


@pytest.mark.r1
def test_f01_verified_tiktok_safety_and_seller_urls_present(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    for required in (
        "tiktok.com/safety/",
        "integrity-authenticity",
        "accounts-features",
        "youth-safety",
        "live-safety-guide",
        "6837787798488834",
        "6837791128880898",
        "6837787798587138",
    ):
        assert required in text, f"Missing verified TikTok primary reference: {required}"


@pytest.mark.r1
def test_f01_live_and_gifts_18_plus_rule_documented(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"18\s*\+|18\s*tuổi", text, re.IGNORECASE)
    assert re.search(r"(?:quà\s*tặng|gift|virtual\s*items)", text, re.IGNORECASE)


@pytest.mark.r1
def test_f01_third_party_tool_liability_documented(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"3rd[- ]party|bên\s*thứ\s*ba|chủ\s*kênh\s*chịu\s*trách\s*nhiệm", text, re.IGNORECASE)


@pytest.mark.r1
def test_f01_non_interactive_content_rules_documented(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"Non-Interactive", text, re.IGNORECASE)
    assert re.search(r"50\s*%|màn\s*hình\s*tĩnh|im\s*lặng", text, re.IGNORECASE)


@pytest.mark.r1
def test_f01_unoriginal_and_redirecting_traffic_rules_documented(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"Unoriginal", text, re.IGNORECASE)
    assert re.search(r"Redirecting\s*Traffic|điều\s*hướng", text, re.IGNORECASE)


@pytest.mark.r1
def test_f01_aigc_disclosure_and_exemptions_documented(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"\bAIGC\b", text)
    assert re.search(r"(?:miễn\s*trừ|stylized|hoạt\s*hình|nhãn)", text, re.IGNORECASE)


# ============================================================================
# Feature #2: R1 VN Legal Framework Audit (6 tests)
# ============================================================================


@pytest.mark.r1
def test_f02_verified_vn_legal_urls_present(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert any(d in text for d in ("vanban.chinhphu.vn", "vksndtc.gov.vn")), "Missing NĐ 147 primary domain"
    assert "xaydungchinhsach.chinhphu.vn" in text, "Missing Law 91/2025/QH15 primary domain"
    assert "congly.vn" in text, "Missing NĐ 15/2020 / BLHS 320 citation domain"
    assert "datafiles.chinhphu.vn" in text, "Missing Luật Trẻ em / An ninh mạng PDF domain"


@pytest.mark.r1
def test_f02_nd147_2024_art23_kyc_and_under16_guardian(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert "147/2024" in text
    assert re.search(r"Điều\s*23|23\.3\.e", text, re.IGNORECASE)
    assert re.search(r"CCCD", text)
    assert re.search(r"<\s*16|dưới\s*16", text, re.IGNORECASE)


@pytest.mark.r1
def test_f02_law_91_2025_qh15_age7_dual_consent(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert "91/2025/QH15" in text
    assert re.search(r"7\s*tuổi|>=\s*7", text, re.IGNORECASE)
    assert re.search(r"đồng\s*thuận|đồng\s*ý", text, re.IGNORECASE)


@pytest.mark.r1
def test_f02_nd15_2020_art101_and_blhs_art320(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert "15/2020" in text
    assert re.search(r"Điều\s*101", text, re.IGNORECASE)
    assert re.search(r"320", text)


@pytest.mark.r1
def test_f02_religion_law_art5_5_documented(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"Tín\s*ngưỡng.*tôn\s*giáo", text, re.IGNORECASE)
    assert re.search(r"Điều\s*5|5\.5", text, re.IGNORECASE)


@pytest.mark.r1
def test_f02_child_law_and_tt29_advertising_rules(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"Luật\s*Trẻ\s*em", text, re.IGNORECASE)
    assert re.search(r"29/2024|Luật\s*Quảng\s*cáo", text, re.IGNORECASE)


# ============================================================================
# Feature #3: R1 Online Temple & Classroom Breakdown + Do/Don't Table (6 tests)
# ============================================================================


@pytest.mark.r1
def test_f03_online_temple_forensic_breakdown(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    sec = extract_section(text, r"Đi\s*chùa\s*online")
    assert len(sec) > 80, "Missing dedicated 'Đi chùa online' breakdown section"
    assert re.search(r"Non-Interactive|quà\s*tặng|tâm\s*linh|mê\s*tín", sec, re.IGNORECASE)


@pytest.mark.r1
def test_f03_online_classroom_forensic_breakdown(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    sec = extract_section(text, r"Lớp\s*học\s*online")
    assert len(sec) > 80, "Missing dedicated 'Lớp học online' breakdown section"
    assert re.search(r"TTS|slide|bình\s*luận|Redirecting|3rd-party", sec, re.IGNORECASE)


@pytest.mark.r1
def test_f03_verified_vn_press_and_case_citations(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    for domain in ("vietnamnet.vn", "thanhnien.vn", "dantri.com.vn", "livebridge.vn"):
        assert domain in text, f"Missing verified VN press/case domain: {domain}"


@pytest.mark.r1
def test_f03_structured_do_dont_table_present(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    tables = extract_markdown_tables(text)
    assert any(
        len(tbl) >= 5 and any("ĐƯỢC LÀM" in c.upper() or "NÊN LÀM" in c.upper() for c in tbl[0])
        for tbl in tables
    ), "Missing structured Do/Don't markdown table"


@pytest.mark.r1
def test_f03_education_human_presence_and_speech_rules(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r">\s*50\s*%|trên\s*50\s*%", text, re.IGNORECASE)
    assert re.search(r"nói.*liên\s*tục|giảng.*liên\s*tục|thoại\s*liên\s*tục", text, re.IGNORECASE)


@pytest.mark.r1
def test_f03_ai_moderation_before_tts_and_aigc_rules(docs_dir: Path) -> None:
    text = _doc01(docs_dir)
    assert re.search(r"kiểm\s*duyệt.*TTS|lọc.*trước\s*khi.*TTS|lọc.*bình\s*luận", text, re.IGNORECASE)
    assert "AIGC" in text


# ============================================================================
# Feature #4: R2 OSS Live Capture & AI Digital Human Survey (6 tests)
# ============================================================================


@pytest.mark.r2
def test_f04_verified_live_capture_repos_present(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert "https://github.com/isaackogan/TikTokLive" in text
    assert "https://github.com/zerodytrash/TikTok-Live-Connector" in text


@pytest.mark.r2
def test_f04_verified_vtuber_and_digital_human_repos_present(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    for repo in (
        "https://github.com/Open-LLM-VTuber/Open-LLM-VTuber",
        "https://github.com/xszyou/Fay",
        "https://github.com/lipku/LiveTalking",
        "https://github.com/met4citizen/TalkingHead",
    ):
        assert repo in text, f"Missing verified Digital Human repo: {repo}"


@pytest.mark.r2
def test_f04_verified_local_llm_and_asr_repos_present(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    for repo in (
        "https://github.com/ollama/ollama",
        "https://github.com/ggml-org/llama.cpp",
        "https://github.com/SYSTRAN/faster-whisper",
    ):
        assert repo in text, f"Missing verified local LLM/ASR repo: {repo}"


@pytest.mark.r2
def test_f04_verified_oss_tts_repos_present(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert "https://github.com/OHF-Voice/piper1-gpl" in text
    assert "https://github.com/hexgrad/kokoro" in text
    assert re.search(r"CosyVoice|GPT-SoVITS", text, re.IGNORECASE)


@pytest.mark.r2
def test_f04_chinese_community_solutions_documented(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r"DouyinBarrageGrab|Fay|LiveTalking", text)
    assert re.search(r"Trung\s*Quốc|cộng\s*đồng\s*TQ|Douyin", text, re.IGNORECASE)


@pytest.mark.r2
def test_f04_hardware_license_and_limitations_documented(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    tables = extract_markdown_tables(text)
    assert any(
        any("giấy phép" in h.lower() or "license" in h.lower() for h in tbl[0])
        and any("hạn chế" in h.lower() or "nhược" in h.lower() or "lưu ý" in h.lower() for h in tbl[0])
        for tbl in tables
    ), "Missing license & technical limitations columns in R2 repo survey table"


# ============================================================================
# Feature #5: R2 Semi-AI vs 100% AI 9:16 Comparison & Blueprint (6 tests)
# ============================================================================


@pytest.mark.r2
def test_f05_semi_ai_model_defined(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r"Bán\s*AI|Semi-AI", text, re.IGNORECASE)
    assert re.search(r"giáo\s*viên\s*thật", text, re.IGNORECASE)


@pytest.mark.r2
def test_f05_full_ai_model_defined(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r"AI\s*100%|100%\s*AI", text, re.IGNORECASE)
    assert re.search(r"stylized|AIGC", text, re.IGNORECASE)


@pytest.mark.r2
def test_f05_comparison_table_covers_risk_trust_ergonomics_hardware(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    tables = extract_markdown_tables(text)
    comp = [
        t for t in tables if any("Bán AI" in c or "Semi-AI" in c for c in t[0])
    ]
    assert comp, "Missing Semi-AI vs 100% AI comparison table"
    flat = "\n".join(" | ".join(r) for r in comp[0])
    for kw in ("chính sách", "phụ huynh", "9:16", "phần cứng"):
        assert re.search(kw, flat, re.IGNORECASE), f"Comparison table missing dimension: {kw}"


@pytest.mark.r2
def test_f05_9x16_tiktok_hud_safe_zones_mapped(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(r"9:16", text)
    assert re.search(r"vùng\s*an\s*toàn|safe\s*zone|HUD", text, re.IGNORECASE)


@pytest.mark.r2
def test_f05_recommends_semi_ai_primary_plus_optional_full_ai(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    assert re.search(
        r"Khuyến\s*nghị\s*(?:chính|Ưu\s*tiên)|ưu\s*tiên.*Bán\s*AI|Bán\s*AI.*(?:chính|Khuyến\s*nghị|Ưu\s*tiên)",
        text,
        re.IGNORECASE,
    )
    assert re.search(
        r"(?:AI\s*100%|100%\s*AI).*(?:tùy\s*chọn|demo|trình\s*diễn|kiểm\s*soát|ban\s*đêm)",
        text,
        re.IGNORECASE,
    )


@pytest.mark.r2
def test_f05_realtime_pipeline_architecture_documented(docs_dir: Path) -> None:
    text = _doc02(docs_dir)
    for stage in ("Simulator", "lọc", "TTS", "9:16"):
        assert re.search(stage, text, re.IGNORECASE), f"Pipeline architecture missing stage: {stage}"


# ============================================================================
# Feature #6: R3 KTN Rollout Plan & Lead Funnel (6 tests)
# ============================================================================


@pytest.mark.r3
def test_f06_phased_rollout_plan_present(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    assert re.search(r"Giai\s*đoạn\s*1|Tuần\s*1", text, re.IGNORECASE)
    assert re.search(r"Giai\s*đoạn\s*2|Tuần\s*3", text, re.IGNORECASE)


@pytest.mark.r3
def test_f06_host_18_plus_cccd_and_minor_screening_mechanism(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    assert "18+" in text and "CCCD" in text
    assert re.search(r"sàng\s*lọc.*<\s*18|sàng\s*lọc\s*trẻ\s*em|<\s*18\s*tuổi", text, re.IGNORECASE)


@pytest.mark.r3
def test_f06_age_5_plus_routing_mini01_kids01_hsk_mini(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    for token in ("MINI-01", "KIDS-01", "HSK-MINI"):
        assert token in text, f"Missing KTN age track code: {token}"


@pytest.mark.r3
def test_f06_complete_gift_web_7day_trial_webinar_funnel(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    for pat in (
        r"tặng\s*quà|quà\s*tặng",
        r"7\s*ngày",
        r"Pinyin",
        r"214\s*Bộ\s*thủ|Bộ\s*thủ",
        r"chào\s*hỏi",
        r"2\s*[–-]\s*3\s*lần",
        r"webinar",
    ):
        assert re.search(pat, text, re.IGNORECASE), f"Funnel missing required step/content: {pat}"


@pytest.mark.r3
def test_f06_exact_ktn_skus_and_prices_present(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    for price in ("360.000", "1.080.000", "2.990.000", "2.500.000", "2.900.000", "963.000", "1.500.000"):
        assert price in text, f"Missing exact KTN pricing: {price}"


@pytest.mark.r3
def test_f06_web_only_consultation_and_5_15_min_sla(docs_dir: Path) -> None:
    text = _doc03(docs_dir)
    assert re.search(r"khongtunhi\.com|/tu-van", text, re.IGNORECASE)
    assert re.search(r"5\s*[–-]\s*15\s*phút", text, re.IGNORECASE)


# ============================================================================
# Feature #7: R3 Separated Live Scripts — Parents vs Working Adults (6 tests)
# ============================================================================


@pytest.mark.r3
def test_f07_two_clearly_separated_scripts_parent_and_adult(docs_dir: Path) -> None:
    text = _doc04(docs_dir)
    parent_sec = extract_section(text, r"Kịch\s*bản\s*1|Phụ\s*huynh")
    adult_sec = extract_section(text, r"Kịch\s*bản\s*2|Người\s*lớn")
    assert len(parent_sec) > 200, "Missing separated Parent live script section"
    assert len(adult_sec) > 200, "Missing separated Working Adult live script section"


@pytest.mark.r3
def test_f07_parent_script_covers_5_18_gift_7day_webinar(docs_dir: Path) -> None:
    sec = extract_section(_doc04(docs_dir), r"Kịch\s*bản\s*1|Phụ\s*huynh")
    for pat in (r"5\s*[–-]\s*18|5\s*đến\s*6", r"tặng", r"7\s*ngày", r"webinar", r"2\.500\.000|2\.900\.000"):
        assert re.search(pat, sec, re.IGNORECASE), f"Parent script missing: {pat}"


@pytest.mark.r3
def test_f07_adult_script_covers_office_sourcing_963k_1500k(docs_dir: Path) -> None:
    sec = extract_section(_doc04(docs_dir), r"Kịch\s*bản\s*2|Người\s*lớn")
    for pat in (r"văn\s*phòng|công\s*sở", r"nhập\s*hàng|đàm\s*phán", r"963\.000", r"1\.500\.000"):
        assert re.search(pat, sec, re.IGNORECASE), f"Adult script missing: {pat}"


@pytest.mark.r3
def test_f07_both_scripts_integrate_pinyin_radicals_greetings_reviews(docs_dir: Path) -> None:
    text = _doc04(docs_dir)
    for sec_pat in (r"Kịch\s*bản\s*1|Phụ\s*huynh", r"Kịch\s*bản\s*2|Người\s*lớn"):
        sec = extract_section(text, sec_pat)
        for item in (r"Pinyin", r"bộ\s*thủ", r"chào\s*hỏi", r"2\s*(?:đến|[–-])\s*3\s*lần"):
            assert re.search(item, sec, re.IGNORECASE), f"Script {sec_pat} missing {item}"


@pytest.mark.r3
def test_f07_semi_ai_and_full_ai_dialogue_cues_included(docs_dir: Path) -> None:
    text = _doc04(docs_dir)
    assert re.search(r"Bán\s*AI|Trợ\s*lý\s*AI", text, re.IGNORECASE)
    assert re.search(r"AI\s*100%|AIGC", text, re.IGNORECASE)


@pytest.mark.r3
def test_f07_minor_under18_and_troll_moderation_script_cues(docs_dir: Path) -> None:
    text = _doc04(docs_dir)
    assert re.search(r"<\s*18|trẻ.*học\s*miễn\s*phí|ba\s*hoặc\s*mẹ", text, re.IGNORECASE)
    assert re.search(r"Zalo|mã\s*ngoài|điều\s*hướng", text, re.IGNORECASE)


# ============================================================================
# Feature #8: R4 Live Event Ingestion & Simulator Adapter (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f08_health_endpoint_contract(api_client: httpx.Client) -> None:
    resp = api_client.get("/api/health")
    assert resp.status_code == 200
    parsed = HealthContract.model_validate(resp.json())
    assert parsed.ok is True


@pytest.mark.r4
def test_f08_state_endpoint_contract(api_client: httpx.Client, clean_r4_mode: None) -> None:
    resp = api_client.get("/api/state")
    assert resp.status_code == 200
    StateContract.model_validate(resp.json())


@pytest.mark.r4
def test_f08_ws_live_snapshot_on_direct_and_proxy_urls(
    ws_backend_url: str, ws_frontend_url: str, clean_r4_mode: None
) -> None:
    urls = [ws_backend_url]
    if ws_frontend_url != ws_backend_url:
        urls.append(ws_frontend_url)
    for url in urls:
        with connect(url, open_timeout=5) as ws:
            frame, _ = ws_recv_until(ws, lambda f: f.get("type") == "snapshot", timeout=5.0)
            WSSnapshotFrame.model_validate(frame)


@pytest.mark.r4
def test_f08_simulate_comment_broadcasts_event_and_metrics(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        resp = api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Mẹ Bé Bo", "text": "Cô ơi dạy phát âm chữ 你好 ạ"},
        )
        assert resp.status_code in (200, 201)
        ev_frame, seen = ws_recv_until(
            ws,
            lambda f: f.get("type") == "event" and f.get("event", {}).get("type") == "comment",
        )
        parsed = WSEventFrame.model_validate(ev_frame)
        assert parsed.event.safety_status == "clean"
        if not any(f.get("type") == "metrics" for f in seen):
            m_frame, _ = ws_recv_until(ws, lambda f: f.get("type") == "metrics")
            WSMetricsFrame.model_validate(m_frame)


@pytest.mark.r4
def test_f08_simulate_gift_broadcasts_event_and_diamonds(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        resp = api_client.post(
            "/api/simulate",
            json={"type": "gift", "user": "Ba Bé Na", "gift_name": "Hoa hồng", "gift_count": 3},
        )
        assert resp.status_code in (200, 201)
        ev_frame, _ = ws_recv_until(
            ws,
            lambda f: f.get("type") == "event" and f.get("event", {}).get("type") == "gift",
        )
        WSEventFrame.model_validate(ev_frame)
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert after.gifts >= before.gifts + 1
    assert after.gift_diamonds > before.gift_diamonds


@pytest.mark.r4
def test_f08_simulate_like_follow_join_updates_events_and_viewers(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        for payload in (
            {"type": "like", "user": "Khán giả 1"},
            {"type": "follow", "user": "Khán giả 2"},
            {"type": "join", "user": "Khán giả 3"},
        ):
            r = api_client.post("/api/simulate", json=payload)
            assert r.status_code in (200, 201)
        ws_recv_until(
            ws, lambda f: f.get("type") == "event" and f.get("event", {}).get("type") == "join"
        )
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert after.likes >= before.likes + 1
    assert after.viewers >= before.viewers + 1
    assert after.peak_viewers >= after.viewers


# ============================================================================
# Feature #9: R4 R1 Safety Filter & Semi-AI / 100% AI Mode Engine (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f09_mode_switch_semi_ai_and_full_ai_broadcasts_ws(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        r1 = api_client.post("/api/mode", json={"host_mode": "full_ai"})
        assert r1.status_code == 200
        f1, _ = ws_recv_until(
            ws,
            lambda f: f.get("type") == "mode_changed" and f.get("config", {}).get("host_mode") == "full_ai",
        )
        WSModeChangedFrame.model_validate(f1)
        r2 = api_client.post("/api/mode", json={"host_mode": "semi_ai"})
        assert r2.status_code == 200
        f2, _ = ws_recv_until(
            ws,
            lambda f: f.get("type") == "mode_changed" and f.get("config", {}).get("host_mode") == "semi_ai",
        )
        WSModeChangedFrame.model_validate(f2)


@pytest.mark.r4
def test_f09_semi_ai_clean_comment_queues_moderation_pending(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Mẹ Bống", "text": "Chữ 你好 phát âm sao ạ?"},
        )
        mod_frame, _ = ws_recv_until(ws, lambda f: f.get("type") == "moderation_pending")
        parsed = WSModerationFrame.model_validate(mod_frame)
        assert parsed.item.user == "Mẹ Bống"


@pytest.mark.r4
def test_f09_semi_ai_approve_emits_ai_reply_and_increments_count(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Ba Bi", "text": "Dạy bé Pinyin chữ 你好 giúp em"},
        )
        mod_frame, _ = ws_recv_until(ws, lambda f: f.get("type") == "moderation_pending")
        mod_id = mod_frame["item"]["id"]
        dec = api_client.post(f"/api/moderation/{mod_id}/decision", json={"action": "approve"})
        assert dec.status_code == 200
        rep_frame, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        parsed = WSAIReplyFrame.model_validate(rep_frame)
        assert parsed.reply.host_mode == "semi_ai"
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert after.ai_replies_count >= before.ai_replies_count + 1


@pytest.mark.r4
def test_f09_semi_ai_reject_removes_item_without_ai_reply(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Khách Test", "text": "Từ chối câu hỏi này nhé"},
        )
        mod_frame, _ = ws_recv_until(ws, lambda f: f.get("type") == "moderation_pending")
        mod_id = mod_frame["item"]["id"]
        dec = api_client.post(f"/api/moderation/{mod_id}/decision", json={"action": "reject"})
        assert dec.status_code == 200
        frames = ws_collect_for(ws, duration=1.0)
        assert not any(f.get("type") == "ai_reply" for f in frames), "Rejected moderation item must not emit ai_reply"
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.metrics.ai_replies_count == before.ai_replies_count
    assert not any(it.get("id") == mod_id for it in st.moderation_queue)


@pytest.mark.r4
def test_f09_full_ai_clean_comment_auto_emits_reply_with_aigc_badge(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    assert api_client.post("/api/mode", json={"host_mode": "full_ai"}).status_code == 200
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Chị Hoa", "text": "Thanh 3 chữ 你好 đọc sao ạ?"},
        )
        rep_frame, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        parsed = WSAIReplyFrame.model_validate(rep_frame)
        assert parsed.reply.host_mode == "full_ai"
        assert parsed.reply.aigc_badge is True


@pytest.mark.r4
def test_f09_profanity_comment_blocked_without_ai_reply(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    assert api_client.post("/api/mode", json={"host_mode": "full_ai"}).status_code == 200
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Nick Xấu", "text": "Đồ rác óc chó lừa đảo"},
        )
        ev_frame, _ = ws_recv_until(ws, lambda f: f.get("type") == "event")
        assert WSEventFrame.model_validate(ev_frame).event.safety_status == "blocked"
        later = ws_collect_for(ws, duration=1.0)
        assert not any(f.get("type") in ("ai_reply", "moderation_pending") for f in later)
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert after.blocked_count >= before.blocked_count + 1


# ============================================================================
# Feature #10: R4 Self-Hosted Bilingual AI & OSS TTS Engine (6 tests)
# ============================================================================


def _trigger_full_ai_reply(api_client: httpx.Client, ws_backend_url: str, user: str, text: str) -> dict[str, Any]:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        r = api_client.post("/api/simulate", json={"type": "comment", "user": user, "text": text})
        assert r.status_code in (200, 201)
        frame, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply", timeout=8.0)
        return frame


@pytest.mark.r4
def test_f10_health_reports_ai_and_tts_engines(api_client: httpx.Client) -> None:
    health = HealthContract.model_validate(api_client.get("/api/health").json())
    assert health.ai_engine.strip() != ""
    assert health.tts_engine.strip() != ""
    assert isinstance(health.ollama_available, bool)


@pytest.mark.r4
def test_f10_pinyin_question_returns_bilingual_reply_and_card(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    frame = _trigger_full_ai_reply(api_client, ws_backend_url, "Mẹ An", "Thanh 3 chữ 你好 đọc thế nào?")
    parsed = WSAIReplyFrame.model_validate(frame)
    assert re.search(r"nǐ\s*hǎo|thanh\s*3|pinyin", parsed.reply.text, re.IGNORECASE)
    assert parsed.reply.pinyin or (parsed.reply.card and parsed.reply.card.get("pinyin"))


@pytest.mark.r4
def test_f10_radical_question_returns_nu_zi_breakdown(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    frame = _trigger_full_ai_reply(api_client, ws_backend_url, "Mẹ Chi", "Chữ 好 gồm những bộ thủ nào?")
    parsed = WSAIReplyFrame.model_validate(frame)
    combined = parsed.reply.text + " " + str(parsed.reply.card or "")
    assert re.search(r"女|子|nữ|tử|bộ\s*thủ", combined, re.IGNORECASE)


@pytest.mark.r4
def test_f10_seven_day_trial_and_webinar_question_grounded(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    frame = _trigger_full_ai_reply(
        api_client, ws_backend_url, "Ba Nam", "Khóa trải nghiệm 7 ngày học gì và đăng ký webinar sao ạ?"
    )
    parsed = WSAIReplyFrame.model_validate(frame)
    assert re.search(r"7\s*ngày", parsed.reply.text, re.IGNORECASE)
    assert re.search(r"webinar|chấm\s*chữa|pinyin|bộ\s*thủ", parsed.reply.text, re.IGNORECASE)


@pytest.mark.r4
def test_f10_tts_audio_url_and_lipsync_envelope_valid(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    frame = _trigger_full_ai_reply(api_client, ws_backend_url, "Mẹ Vy", "Cô ơi giải thích chữ 你好 giúp em")
    parsed = WSAIReplyFrame.model_validate(frame)
    assert parsed.reply.audio_url, "Expected non-empty audio_url on ai_reply"
    assert parsed.reply.envelope and len(parsed.reply.envelope) > 0
    audio_resp = api_client.get(parsed.reply.audio_url)
    assert audio_resp.status_code == 200
    validate_audio_bytes(audio_resp.content, audio_resp.headers.get("content-type", ""))


@pytest.mark.r4
def test_f10_adult_audience_mode_adapts_reply_pricing_and_tone(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    assert api_client.post("/api/mode", json={"audience_mode": "adult", "host_mode": "full_ai"}).status_code == 200
    frame = _trigger_full_ai_reply(
        api_client, ws_backend_url, "Anh Tuấn", "Em đi làm văn phòng muốn học nhập hàng thì có khóa nào?"
    )
    parsed = WSAIReplyFrame.model_validate(frame)
    assert re.search(r"963\.000|1\.500\.000|văn\s*phòng|nhập\s*hàng|360\.000", parsed.reply.text, re.IGNORECASE)


# ============================================================================
# Feature #11: R4 Real-Time Engagement Metrics & Lead Preview Store (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f11_initial_metrics_satisfy_contract_invariants(api_client: httpx.Client, clean_r4_mode: None) -> None:
    st = StateContract.model_validate(api_client.get("/api/state").json())
    MetricsContract.model_validate(st.metrics.model_dump())


@pytest.mark.r4
def test_f11_event_counters_increment_accurately(api_client: httpx.Client, clean_r4_mode: None) -> None:
    b = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    api_client.post("/api/simulate", json={"type": "comment", "user": "U1", "text": "Xin chào cô"})
    api_client.post("/api/simulate", json={"type": "like", "user": "U2"})
    api_client.post("/api/simulate", json={"type": "gift", "user": "U3", "gift_name": "Tim", "gift_count": 2})
    api_client.post("/api/simulate", json={"type": "join", "user": "U4"})
    a = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert a.comments_total >= b.comments_total + 1
    assert a.likes >= b.likes + 1
    assert a.gifts >= b.gifts + 1
    assert a.viewers >= b.viewers + 1


@pytest.mark.r4
def test_f11_lead_preview_valid_09_phone_accepted(api_client: httpx.Client, clean_r4_mode: None) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics.leads_captured
    resp = api_client.post(
        "/api/lead-preview",
        json={
            "name": "Nguyễn Thị Mai",
            "phone": "0912345678",
            "childAge": "7 tuổi",
            "source": "tiktok-live-parent",
            "summary": "Đăng ký học thử 7 ngày & Webinar",
        },
    )
    assert resp.status_code == 200
    LeadPreviewResponse.model_validate(resp.json())
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics.leads_captured
    assert after == before + 1


@pytest.mark.r4
def test_f11_lead_preview_valid_plus84_phone_accepted(api_client: httpx.Client, clean_r4_mode: None) -> None:
    before = StateContract.model_validate(api_client.get("/api/state").json()).metrics.leads_captured
    resp = api_client.post(
        "/api/lead-preview",
        json={
            "name": "Trần Văn Hùng",
            "phone": "+84987654321",
            "childAge": "Người đi làm",
            "source": "tiktok-live-adult",
            "summary": "Tư vấn tiếng Trung nhập hàng",
        },
    )
    assert resp.status_code == 200
    LeadPreviewResponse.model_validate(resp.json())
    after = StateContract.model_validate(api_client.get("/api/state").json()).metrics.leads_captured
    assert after == before + 1


@pytest.mark.r4
def test_f11_kids_screened_and_blocked_count_increment_independently(
    api_client: httpx.Client, clean_r4_mode: None
) -> None:
    b = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    api_client.post(
        "/api/simulate",
        json={"type": "comment", "user": "Bé 10", "text": "Em 10 tuổi vào học miễn phí được không ạ?"},
    )
    api_client.post(
        "/api/simulate",
        json={"type": "comment", "user": "Spam", "text": "Nhắn Zalo 0912345678 mua rẻ"},
    )
    a = StateContract.model_validate(api_client.get("/api/state").json()).metrics
    assert a.kids_screened >= b.kids_screened + 1
    assert a.blocked_count >= b.blocked_count + 1


@pytest.mark.r4
def test_f11_ws_metrics_broadcast_pushes_updated_lead_and_event_counts(
    api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    with connect(ws_backend_url, open_timeout=5) as ws:
        snap, _ = ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        base_leads = snap["data"]["metrics"]["leads_captured"]
        api_client.post(
            "/api/lead-preview",
            json={
                "name": "Lê Thu Hà",
                "phone": "0934567890",
                "childAge": "6 tuổi",
                "source": "tiktok-live-parent",
                "summary": "Học thử 7 ngày",
            },
        )
        m_frame, _ = ws_recv_until(
            ws,
            lambda f: f.get("type") == "metrics" and f.get("metrics", {}).get("leads_captured", 0) > base_leads,
        )
        WSMetricsFrame.model_validate(m_frame)


# ============================================================================
# Feature #12: R4 9:16 Vertical Mobile Live Stage UI (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f12_mobile_390x844_stage_renders_lg01_and_lg04(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    assert_lg01_stage_aspect_and_bounds(page)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_ktn_dao_nho_palette_applied_on_stage(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    colors = page.evaluate(
        """() => {
            const stage = document.querySelector('[data-testid="live-stage"], main');
            const btn = document.querySelector('[data-testid="lead-drawer-trigger"]');
            return {
                stageBg: stage ? getComputedStyle(stage).backgroundImage + ' ' + getComputedStyle(stage).backgroundColor : '',
                btnBg: btn ? getComputedStyle(btn).backgroundColor : '',
                bodyBg: getComputedStyle(document.body).backgroundColor
            };
        }"""
    )
    # #CB3D30 -> rgb(203, 61, 48), #D97706 -> rgb(217, 119, 6), #FDFBF7 -> rgb(253, 251, 247)
    combined = f"{colors['stageBg']} {colors['btnBg']} {colors['bodyBg']}"
    assert any(rgb in combined for rgb in ("203, 61, 48", "217, 119, 6", "253, 251, 247")), (
        f"Expected KTN Dao Nho palette RGB tokens, got: {colors}"
    )
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_semi_ai_stage_shows_teacher_gt_50pct_and_compact_mascot(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    assert_lg03_overlay_and_safe_zones(page, check_semi_ai_ratio=True)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_full_ai_stage_displays_aigc_badge(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    badge = page.locator('[data-testid="aigc-badge"]').or_(page.get_by_text(re.compile(r"AIGC", re.I)))
    badge.first.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_live_chat_active_card_and_ai_reply_render_on_stage(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    api_client.post(
        "/api/simulate",
        json={"type": "comment", "user": "Phụ huynh Lan", "text": "Chữ 好 gồm những bộ thủ nào ạ?"},
    )
    page.get_by_text("Phụ huynh Lan").first.wait_for(state="visible", timeout=5000)
    page.locator('[data-testid="active-card"]').first.wait_for(state="visible", timeout=5000)
    page.locator('[data-testid="ai-reply-bubble"]').first.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f12_web_lead_drawer_opens_submits_and_updates_count(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="lead-drawer-trigger"]').or_(
        page.get_by_role("button", name=re.compile(r"Đăng ký|7 ngày", re.I))
    ).first.click()
    page.get_by_label(re.compile(r"Họ tên", re.I)).fill("Phạm Ngọc Anh")
    page.get_by_label(re.compile(r"Số điện thoại|SĐT", re.I)).fill("0912345678")
    page.locator('[data-testid="lead-submit-btn"]').or_(
        page.get_by_role("button", name=re.compile(r"Xác nhận", re.I))
    ).first.click()
    page.get_by_text(re.compile(r"5\s*[–-]\s*15\s*phút|Đã ghi nhận", re.I)).first.wait_for(
        state="visible", timeout=5000
    )
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.metrics.leads_captured >= 1
    assert_lg04_zero_runtime_errors(collector)


# ============================================================================
# Feature #13: R4 Operator / Simulator Control Deck & Run Guide (6 tests)
# ============================================================================


@pytest.mark.r4
def test_f13_desktop_1366x860_stage_and_operator_console_side_by_side(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    assert_lg01_stage_aspect_and_bounds(page)
    assert_lg02_no_horizontal_overflow(page)
    console = page.locator('[data-testid="operator-console"]').or_(
        page.get_by_role("complementary")
    ).first
    console.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f13_operator_ui_toggles_semi_ai_and_full_ai(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="mode-full-ai"]').or_(
        page.get_by_role("button", name=re.compile(r"100%\s*AI", re.I))
    ).first.click()
    page.locator('[data-testid="aigc-badge"]').first.wait_for(state="visible", timeout=5000)
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.config.host_mode == "full_ai"
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f13_operator_ui_toggles_parent_and_adult_audience(
    frontend_url: str, api_client: httpx.Client, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="aud-adult"]').or_(
        page.get_by_role("button", name=re.compile(r"Người lớn", re.I))
    ).first.click()
    page.wait_for_timeout(300)
    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.config.audience_mode == "adult"
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f13_operator_simulator_submits_comment_to_viewer_chat(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    inp = page.locator('[data-testid="sim-comment-input"]').or_(
        page.get_by_label(re.compile(r"Bình luận giả lập", re.I))
    ).first
    inp.fill("Bé 7 tuổi học khóa nào cô ơi?")
    page.locator('[data-testid="sim-send-btn"]').or_(
        page.get_by_role("button", name=re.compile(r"Gửi bình luận", re.I))
    ).first.click()
    page.get_by_text("Bé 7 tuổi học khóa nào cô ơi?").first.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f13_operator_moderation_approve_delivers_ai_reply_to_stage(
    frontend_url: str, make_page: Any, clean_r4_mode: None
) -> None:
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    comment_text = "Chữ 好 gồm bộ thủ nào ạ?"
    inp = page.locator('[data-testid="sim-comment-input"]').first
    inp.fill(comment_text)
    page.locator('[data-testid="sim-send-btn"]').first.click()
    mod_card = (
        page.locator(
            '[data-testid="moderation-queue"] > div.mod-item, '
            '[data-testid="moderation-queue"] > div:not(.mod-item) > div:has([data-testid^="mod-approve-"])'
        )
        .filter(has_text=comment_text)
        .last
    )
    approve_btn = mod_card.locator('[data-testid^="mod-approve-"]').or_(
        mod_card.get_by_role("button", name=re.compile(r"^Duyệt$", re.I))
    ).first
    approve_btn.wait_for(state="visible", timeout=5000)
    approve_btn.click()
    page.locator('[data-testid="ai-reply-bubble"]').get_by_text(re.compile(r"好|Nữ|Tử", re.I)).wait_for(
        state="visible", timeout=5000
    )
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_f13_start_ps1_and_readme_exist_with_local_run_guide(prototype_dir: Path) -> None:
    start_ps1 = prototype_dir / "start.ps1"
    readme = prototype_dir / "README.md"
    assert start_ps1.exists(), f"Missing launcher: {start_ps1}"
    assert readme.exists(), f"Missing setup/run guide: {readme}"
    readme_txt = readme.read_text(encoding="utf-8")
    assert "8000" in readme_txt and "5174" in readme_txt
    assert re.search(r"start\.ps1|uvicorn|npm", readme_txt, re.IGNORECASE)

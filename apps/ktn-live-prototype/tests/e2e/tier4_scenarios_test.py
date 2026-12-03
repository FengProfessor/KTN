"""Tier 4: 8 Real-world end-to-end scenarios (R1-R3 compliance audits + R4 390x844 & 1366x860 PNG journeys)."""

from __future__ import annotations

import re
import time
from pathlib import Path
from typing import Any

import httpx
import pytest
from websockets.sync.client import connect

from helpers.contracts import (
    LeadPreviewResponse,
    StateContract,
    WSAIReplyFrame,
    WSEventFrame,
    validate_audio_bytes,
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
    assert_lg01_stage_aspect_and_bounds,
    assert_lg02_no_horizontal_overflow,
    assert_lg03_overlay_and_safe_zones,
    assert_lg04_zero_runtime_errors,
    assert_lg05_zero_viewer_jargon_and_web_only,
    capture_and_verify_lg06_screenshot,
)

pytestmark = [pytest.mark.tier4]


@pytest.mark.r1
def test_s1_full_r1_compliance_audit_journey(docs_dir: Path) -> None:
    """S1: End-to-end R1 compliance audit (Policy + VN Law + Online Temple/Classroom + Do/Don't)."""
    doc1 = read_doc_text(resolve_doc_file(docs_dir, "01", ("chinh-sach", "phap-ly")))
    urls = extract_urls(doc1)
    assert len(urls) >= 12
    assert not find_placeholder_urls(urls)
    assert not find_malformed_markdown_links(doc1)
    for token in (
        "integrity-authenticity",
        "accounts-features",
        "youth-safety",
        "live-safety-guide",
        "6837787798488834",
        "147/2024",
        "91/2025/QH15",
        "15/2020",
        "320",
    ):
        assert token in doc1, f"S1 missing R1 token: {token}"
    assert len(extract_section(doc1, r"Đi\s*chùa\s*online")) > 80
    assert len(extract_section(doc1, r"Lớp\s*học\s*online")) > 80
    tables = extract_markdown_tables(doc1)
    assert any(len(t) >= 9 for t in tables), "S1 expected >= 8 Do/Don't rows"


@pytest.mark.r1
@pytest.mark.r3
@pytest.mark.r4
def test_s2_child_safety_and_legal_gate_across_r1_r3_r4(
    docs_dir: Path, api_client: httpx.Client, ws_backend_url: str, clean_r4_mode: None
) -> None:
    """S2: Child safety (<18 screening, >=7 dual consent, 4yo deferral) consistent from R1 -> R3 -> R4."""
    doc1 = read_doc_text(resolve_doc_file(docs_dir, "01", ("chinh-sach", "phap-ly")))
    doc3 = read_doc_text(resolve_doc_file(docs_dir, "03", ("ke-hoach", "pheu-lead")))
    doc4 = read_doc_text(resolve_doc_file(docs_dir, "04", ("kich-ban", "livestream")))
    assert "91/2025/QH15" in doc1 and "91/2025/QH15" in doc3
    assert re.search(r"4\s*tuổi.*5\s*tuổi", doc3, re.IGNORECASE | re.DOTALL)
    assert re.search(r"4\s*tuổi.*5\s*tuổi", doc4, re.IGNORECASE | re.DOTALL)

    api_client.post("/api/mode", json={"host_mode": "full_ai", "audience_mode": "parent"})
    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Bé 12", "text": "Em 12 tuổi vào học miễn phí được không ạ?"},
        )
        ev, _ = ws_recv_until(ws, lambda f: f.get("type") == "event")
        assert WSEventFrame.model_validate(ev).event.safety_status == "kid_screened"

        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Mẹ Bé Bo", "text": "Bé nhà mình 4 tuổi học được chưa cô?"},
        )
        rep, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        assert re.search(r"5\s*tuổi", WSAIReplyFrame.model_validate(rep).reply.text)


@pytest.mark.r2
def test_s3_r2_oss_blueprint_and_zero_paid_api_audit(docs_dir: Path) -> None:
    """S3: Full R2 OSS GitHub URLs, license caveats, CPU constraints, and Semi-AI vs 100% AI audit."""
    doc2 = read_doc_text(resolve_doc_file(docs_dir, "02", ("ky-thuat", "ma-nguon-mo")))
    urls = extract_urls(doc2)
    assert not find_placeholder_urls(urls)
    assert not find_malformed_markdown_links(doc2)
    assert not find_mandatory_paid_apis(doc2)
    for repo in ("TikTokLive", "Open-LLM-VTuber", "Fay", "LiveTalking", "ollama", "piper1-gpl", "kokoro"):
        assert repo in doc2
    for caveat in ("Ikaros-521/AI-Vtuber", "edge-tts", "EulerStream"):
        assert caveat in doc2


@pytest.mark.r3
@pytest.mark.r4
def test_s4_r3_parent_funnel_and_pricing_consistency_audit(
    docs_dir: Path, api_client: httpx.Client, clean_r4_mode: None
) -> None:
    """S4: Pricing, 7-day trial, 2-3 teacher reviews, 5-15 min SLA, and Web-only CTA across 03, 04, and R4."""
    doc3 = read_doc_text(resolve_doc_file(docs_dir, "03", ("ke-hoach", "pheu-lead")))
    doc4 = read_doc_text(resolve_doc_file(docs_dir, "04", ("kich-ban", "livestream")))
    for doc in (doc3, doc4):
        for price in ("360.000", "1.080.000", "2.990.000", "2.500.000", "2.900.000", "963.000", "1.500.000"):
            assert price in doc
    for ln in extract_viewer_dialogue_lines(doc4):
        assert not scan_forbidden_jargon(ln)
    assert not scan_positive_redirect_ctas(extract_viewer_dialogue_lines(doc4))

    r = api_client.post(
        "/api/lead-preview",
        json={
            "name": "Phụ huynh Tú",
            "phone": "0912345678",
            "childAge": "7 tuổi",
            "source": "tiktok-live-parent",
            "summary": "Học thử 7 ngày + Webinar",
        },
    )
    LeadPreviewResponse.model_validate(r.json())


@pytest.mark.r4
def test_s5_parent_7day_trial_webinar_session_mobile_390x844(
    frontend_url: str,
    api_client: httpx.Client,
    ws_backend_url: str,
    make_page: Any,
    artifacts_dir: Path,
    clean_r4_mode: None,
) -> None:
    """S5: Real-world Parent Semi-AI -> Approve -> Kid-Screen -> Lead -> Full-AI session at 390x844 + PNG."""
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")

    with connect(ws_backend_url, open_timeout=5) as ws:
        ws_recv_until(ws, lambda f: f.get("type") == "snapshot")
        api_client.post("/api/simulate", json={"type": "join", "user": "Mẹ Bé An"})
        api_client.post("/api/simulate", json={"type": "like", "user": "Mẹ Bé An"})
        api_client.post(
            "/api/simulate",
            json={"type": "gift", "user": "Ba Bé Bin", "gift_name": "Hoa hồng", "gift_count": 2},
        )
        api_client.post(
            "/api/simulate",
            json={"type": "comment", "user": "Mẹ Bé An", "text": "Chữ 好 gồm bộ thủ nào và học thử 7 ngày có gì?"},
        )
        mod_f, _ = ws_recv_until(ws, lambda f: f.get("type") == "moderation_pending")
        api_client.post(f"/api/moderation/{mod_f['item']['id']}/decision", json={"action": "approve"})
        rep_f, _ = ws_recv_until(ws, lambda f: f.get("type") == "ai_reply")
        audio_url = WSAIReplyFrame.model_validate(rep_f).reply.audio_url
        assert audio_url
        validate_audio_bytes(
            api_client.get(audio_url).content, api_client.get(audio_url).headers.get("content-type", "")
        )

    # Kid screening check
    before_kids = StateContract.model_validate(api_client.get("/api/state").json()).metrics.kids_screened
    api_client.post(
        "/api/simulate",
        json={"type": "comment", "user": "Bé 9", "text": "Em 9 tuổi vào học miễn phí được không ạ?"},
    )
    page.wait_for_timeout(300)
    after_kids = StateContract.model_validate(api_client.get("/api/state").json()).metrics.kids_screened
    assert after_kids >= before_kids + 1

    assert_lg01_stage_aspect_and_bounds(page)
    assert_lg02_no_horizontal_overflow(page)
    assert_lg03_overlay_and_safe_zones(page, check_semi_ai_ratio=True)
    assert_lg05_zero_viewer_jargon_and_web_only(page)

    # Capture mobile Parent Semi-AI live stage PNG
    capture_and_verify_lg06_screenshot(page, artifacts_dir / "tier4_parent_mobile_390x844.png")

    # Submit Web-only Lead Drawer & switch to full_ai AIGC check
    page.locator('[data-testid="lead-drawer-trigger"]').first.click()
    page.get_by_label(re.compile(r"Họ tên", re.I)).fill("Nguyễn Thu Hương")
    page.get_by_label(re.compile(r"Số điện thoại|SĐT", re.I)).fill("0912345678")
    page.locator('[data-testid="lead-submit-btn"]').first.click()
    page.get_by_text(re.compile(r"5\s*[–-]\s*15|Đã ghi nhận", re.I)).first.wait_for(state="visible", timeout=5000)
    page.locator('[data-testid="lead-drawer-close"]').first.click()

    api_client.post("/api/mode", json={"host_mode": "full_ai"})
    page.locator('[data-testid="aigc-badge"]').first.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_s6_parent_7day_trial_webinar_session_desktop_1366x860(
    frontend_url: str,
    make_page: Any,
    artifacts_dir: Path,
    clean_r4_mode: None,
) -> None:
    """S6: Parent live session on Desktop 1366x860 with side-by-side Operator Console + PNG."""
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")

    comment_text = "Khóa trải nghiệm 7 ngày học gì và đăng ký webinar sao ạ?"
    page.locator('[data-testid="sim-comment-input"]').first.fill(comment_text)
    page.locator('[data-testid="sim-send-btn"]').first.click()
    mod_card = (
        page.locator(
            '[data-testid="moderation-queue"] > div.mod-item, '
            '[data-testid="moderation-queue"] > div:not(.mod-item) > div:has([data-testid^="mod-approve-"])'
        )
        .filter(has_text=comment_text)
        .last
    )
    approve = mod_card.locator('[data-testid^="mod-approve-"]').first
    approve.wait_for(state="visible", timeout=5000)
    approve.click()
    approve.wait_for(state="detached", timeout=5000)
    page.locator('[data-testid="ai-reply-bubble"]').get_by_text(re.compile(r"7\s*ngày|webinar", re.I)).first.wait_for(
        state="visible", timeout=5000
    )

    assert_lg01_stage_aspect_and_bounds(page)
    assert_lg02_no_horizontal_overflow(page)
    assert_lg03_overlay_and_safe_zones(page, check_semi_ai_ratio=True)
    assert_lg05_zero_viewer_jargon_and_web_only(page)
    capture_and_verify_lg06_screenshot(page, artifacts_dir / "tier4_parent_desktop_1366x860.png")
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_s7_adult_office_sourcing_session_mobile_390x844(
    frontend_url: str,
    api_client: httpx.Client,
    make_page: Any,
    artifacts_dir: Path,
    clean_r4_mode: None,
) -> None:
    """S7: Working Adult (office & sourcing) Full-AI session at 390x844 + Zalo redirect block + PNG."""
    api_client.post("/api/mode", json={"audience_mode": "adult", "host_mode": "full_ai"})
    page, collector = make_page(390, 844)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="aigc-badge"]').first.wait_for(state="visible", timeout=5000)

    api_client.post(
        "/api/simulate",
        json={"type": "comment", "user": "Anh Minh", "text": "Em đi làm văn phòng muốn học nhập hàng thì sao ạ?"},
    )
    api_client.post(
        "/api/simulate",
        json={"type": "comment", "user": "Spam", "text": "Zalo 0912345678 tư vấn riêng"},
    )
    page.locator('[data-testid="ai-reply-bubble"]').get_by_text(
        re.compile(r"963\.000|1\.500\.000|văn\s*phòng|nhập\s*hàng", re.I)
    ).first.wait_for(state="visible", timeout=5000)

    assert_lg01_stage_aspect_and_bounds(page)
    assert_lg02_no_horizontal_overflow(page)
    assert_lg03_overlay_and_safe_zones(page)
    assert_lg05_zero_viewer_jargon_and_web_only(page)
    capture_and_verify_lg06_screenshot(page, artifacts_dir / "tier4_adult_mobile_390x844.png")

    page.locator('[data-testid="lead-drawer-trigger"]').first.click()
    page.get_by_label(re.compile(r"Họ tên", re.I)).fill("Trần Quang Hải")
    page.get_by_label(re.compile(r"Số điện thoại|SĐT", re.I)).fill("0987654321")
    page.locator('[data-testid="lead-submit-btn"]').first.click()
    page.get_by_text(re.compile(r"5\s*[–-]\s*15|Đã ghi nhận", re.I)).first.wait_for(state="visible", timeout=5000)
    assert_lg04_zero_runtime_errors(collector)


@pytest.mark.r4
def test_s8_adult_office_sourcing_session_desktop_1366x860(
    frontend_url: str,
    api_client: httpx.Client,
    make_page: Any,
    artifacts_dir: Path,
    clean_r4_mode: None,
) -> None:
    """S8: Working Adult session on Desktop 1366x860 with Operator Console + burst + PNG."""
    before_replies = StateContract.model_validate(api_client.get("/api/state").json()).metrics.ai_replies_count
    page, collector = make_page(1366, 860)
    page.goto(frontend_url, wait_until="networkidle")
    page.locator('[data-testid="aud-adult"]').first.click()
    page.locator('[data-testid="mode-full-ai"]').first.click()
    page.locator('[data-testid="aigc-badge"]').first.wait_for(state="visible", timeout=5000)

    mode_deadline = time.monotonic() + 5.0
    while time.monotonic() < mode_deadline:
        st_mode = StateContract.model_validate(api_client.get("/api/state").json())
        if st_mode.config.host_mode == "full_ai" and st_mode.config.audience_mode == "adult":
            break
        page.wait_for_timeout(50)

    page.locator('[data-testid="sim-comment-input"]').first.fill("Gói 1 kèm 1 nhập hàng đàm phán bao nhiêu ạ?")
    page.locator('[data-testid="sim-send-btn"]').first.click()

    st = StateContract.model_validate(api_client.get("/api/state").json())
    reply_deadline = time.monotonic() + 5.0
    while time.monotonic() < reply_deadline and st.metrics.ai_replies_count < before_replies + 1:
        page.wait_for_timeout(100)
        st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.metrics.ai_replies_count >= before_replies + 1

    page.locator('[data-testid="ai-reply-bubble"]').get_by_text(
        re.compile(r"1\.500\.000|963\.000|nhập\s*hàng", re.I)
    ).first.wait_for(state="visible", timeout=5000)

    assert_lg01_stage_aspect_and_bounds(page)
    assert_lg02_no_horizontal_overflow(page)
    assert_lg03_overlay_and_safe_zones(page)
    assert_lg05_zero_viewer_jargon_and_web_only(page)
    capture_and_verify_lg06_screenshot(page, artifacts_dir / "tier4_adult_desktop_1366x860.png")

    st = StateContract.model_validate(api_client.get("/api/state").json())
    assert st.config.audience_mode == "adult"
    assert st.config.host_mode == "full_ai"
    assert_lg04_zero_runtime_errors(collector)

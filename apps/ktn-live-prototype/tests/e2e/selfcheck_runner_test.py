"""Self-check meta & negative-mutation tests (Feature #14): proves gates fail loudly on real defects."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import ValidationError

from helpers.contracts import HealthContract
from helpers.doc_parser import (
    extract_urls,
    extract_viewer_dialogue_lines,
    find_mandatory_paid_apis,
    find_placeholder_urls,
    scan_forbidden_jargon,
    scan_positive_redirect_ctas,
)
from helpers.layout_gates import (
    assert_lg02_no_horizontal_overflow,
    assert_lg03_overlay_and_safe_zones,
    assert_lg05_zero_viewer_jargon_and_web_only,
)
from helpers.mock_fixtures import (
    mutate_inject_jargon_in_script,
    mutate_inject_paid_api,
    mutate_inject_placeholder_url,
    mutate_inject_zalo_cta,
    write_compliant_mock_docs,
)

pytestmark = [pytest.mark.selfcheck]

E2E_DIR = Path(__file__).resolve().parent


def test_selfcheck_collects_exact_184_deliverable_tests() -> None:
    counts = {"tier1": 0, "tier2": 0, "tier3": 0, "tier4": 0}
    for tier, key in (("1", "tier1"), ("2", "tier2"), ("3", "tier3"), ("4", "tier4")):
        proc = subprocess.run(
            [sys.executable, "-m", "pytest", str(E2E_DIR), "--tier", tier, "--collect-only", "-q"],
            capture_output=True,
            text=True,
        )
        assert proc.returncode == 0, proc.stdout + proc.stderr
        test_lines = [ln for ln in proc.stdout.splitlines() if "::test_" in ln]
        counts[key] = len(test_lines)
    assert counts["tier1"] == 78, f"Expected 78 tier1 tests, got {counts['tier1']}"
    assert counts["tier2"] == 78, f"Expected 78 tier2 tests, got {counts['tier2']}"
    assert counts["tier3"] == 20, f"Expected 20 tier3 tests, got {counts['tier3']}"
    assert counts["tier4"] == 8, f"Expected 8 tier4 tests, got {counts['tier4']}"
    assert sum(counts.values()) == 184


def test_selfcheck_live_default_fails_loudly_when_docs_missing(tmp_path: Path) -> None:
    missing_docs = tmp_path / "nonexistent_docs"
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "pytest",
            str(E2E_DIR),
            "--tier",
            "1",
            "-k",
            "test_f01_verified_tiktok_safety_and_seller_urls_present",
            "--docs-dir",
            str(missing_docs),
            "--basetemp",
            str(tmp_path / "bt"),
        ],
        capture_output=True,
        text=True,
    )
    assert proc.returncode != 0, "Live default must fail loudly when docs_dir is missing!"
    assert "LIVE TARGET MISSING" in (proc.stdout + proc.stderr)


def test_selfcheck_run_e2e_writes_e2e_report_json(tmp_path: Path) -> None:
    report_path = tmp_path / "e2e_report.json"
    proc = subprocess.run(
        [
            sys.executable,
            str(E2E_DIR / "run_e2e.py"),
            "--tier",
            "1",
            "--mock",
            "-k",
            "test_f01_verified_tiktok_safety_and_seller_urls_present",
            "--report",
            str(report_path),
            "--basetemp",
            str(tmp_path / "bt"),
        ],
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert report_path.exists()
    data = json.loads(report_path.read_text(encoding="utf-8"))
    assert data["target"] == "mock"
    assert data["passed"] == 1 and data["failed"] == 0


def test_selfcheck_negative_mutation_jargon_in_script_fails(tmp_path: Path) -> None:
    docs = write_compliant_mock_docs(tmp_path / "docs")
    mutate_inject_jargon_in_script(docs)
    txt = (docs / "04-bo-kich-ban-livestream-ktn.md").read_text(encoding="utf-8")
    hits = [scan_forbidden_jargon(ln) for ln in extract_viewer_dialogue_lines(txt)]
    assert any(hits), "Negative mutation: jargon scanner failed to catch injected CTA/LMS/SKU"


def test_selfcheck_negative_mutation_placeholder_url_fails(tmp_path: Path) -> None:
    docs = write_compliant_mock_docs(tmp_path / "docs")
    mutate_inject_placeholder_url(docs)
    txt = (docs / "01-chinh-sach-tiktok-live-va-phap-ly-vn.md").read_text(encoding="utf-8")
    bad = find_placeholder_urls(extract_urls(txt))
    assert bad, "Negative mutation: placeholder URL scanner failed to catch e2e.example.com"


def test_selfcheck_negative_mutation_zalo_cta_and_paid_api_fail(tmp_path: Path) -> None:
    docs = write_compliant_mock_docs(tmp_path / "docs")
    mutate_inject_zalo_cta(docs)
    mutate_inject_paid_api(docs)
    d3 = (docs / "03-ke-hoach-trien-khai-va-pheu-lead-ktn.md").read_text(encoding="utf-8")
    d2 = (docs / "02-giai-phap-ky-thuat-va-ai-ma-nguon-mo.md").read_text(encoding="utf-8")
    assert scan_positive_redirect_ctas(d3.splitlines())
    assert find_mandatory_paid_apis(d2)


def test_selfcheck_negative_fault_overflow_and_hidden_cheat_fail(
    frontend_url: str, make_page: Any, e2e_target: str
) -> None:
    if e2e_target != "mock":
        pytest.skip("Fault injection query flags apply to mock contract server only")
    for fault in ("overflow", "overflow_hidden_cheat"):
        page, _ = make_page(390, 844)
        page.goto(f"{frontend_url}/?fault={fault}", wait_until="networkidle")
        with pytest.raises(AssertionError):
            assert_lg02_no_horizontal_overflow(page)


def test_selfcheck_negative_fault_overlap_fails_lg03(
    frontend_url: str, make_page: Any, e2e_target: str
) -> None:
    if e2e_target != "mock":
        pytest.skip("Fault injection query flags apply to mock contract server only")
    page, _ = make_page(390, 844)
    page.goto(f"{frontend_url}/?fault=overlap", wait_until="networkidle")
    with pytest.raises(AssertionError):
        assert_lg03_overlay_and_safe_zones(page)


def test_selfcheck_negative_fault_jargon_and_zalo_ui_fail_lg05(
    frontend_url: str, make_page: Any, e2e_target: str
) -> None:
    if e2e_target != "mock":
        pytest.skip("Fault injection query flags apply to mock contract server only")
    page_j, _ = make_page(390, 844)
    page_j.goto(f"{frontend_url}/?fault=jargon", wait_until="networkidle")
    with pytest.raises(AssertionError):
        assert_lg05_zero_viewer_jargon_and_web_only(page_j)

    page_z, _ = make_page(390, 844)
    page_z.goto(f"{frontend_url}/?fault=zalo_cta", wait_until="networkidle")
    page_z.locator('[data-testid="lead-drawer-trigger"]').first.click()
    with pytest.raises(AssertionError):
        assert_lg05_zero_viewer_jargon_and_web_only(page_z)


def test_selfcheck_negative_fault_broken_schema_fails_pydantic(
    backend_url: str, e2e_target: str
) -> None:
    if e2e_target != "mock":
        pytest.skip("Fault injection query flags apply to mock contract server only")
    r = httpx.get(f"{backend_url}/api/health?fault=broken_schema", timeout=5.0)
    with pytest.raises(ValidationError):
        HealthContract.model_validate(r.json())


def test_selfcheck_negative_mutation_numbered_custom_speaker_leaks_caught(tmp_path: Path) -> None:
    docs = write_compliant_mock_docs(tmp_path / "docs")
    script_path = docs / "04-bo-kich-ban-livestream-ktn.md"
    txt = script_path.read_text(encoding="utf-8")
    txt += (
        "\n1. **Cô Minh:** Chị chọn SKU này và nhắn Zalo 0912345678 nhé.\n"
        "- **Thầy An:** Hôm nay thầy gửi LMS cho phụ huynh nhé.\n"
    )
    script_path.write_text(txt, encoding="utf-8")
    extracted = extract_viewer_dialogue_lines(script_path.read_text(encoding="utf-8"))
    jargon_hits = [hit for ln in extracted for hit in scan_forbidden_jargon(ln)]
    redirect_hits = scan_positive_redirect_ctas(extracted)
    assert "SKU" in jargon_hits and "LMS" in jargon_hits, f"Expected SKU & LMS hits, got {jargon_hits}"
    assert redirect_hits, "Expected Zalo redirect CTA hit on numbered unquoted speaker line"

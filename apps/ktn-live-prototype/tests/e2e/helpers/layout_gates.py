"""Playwright 9:16 mobile & desktop layout, anti-cheat overflow, collision & jargon gates (LG-01..LG-06)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from helpers.doc_parser import scan_forbidden_jargon

LEAKED_UI_TOKENS_RE = re.compile(r"(?:\bundefined\b|\bNaN\b|\[object Object\])")
ZALO_MESSENGER_UI_RE = re.compile(r"(?:\bZalo\s*OA\b|\bMessenger\b|Chat\s*Zalo)", re.IGNORECASE)


@dataclass
class RuntimeErrorCollector:
    console_errors: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    http_5xx: list[str] = field(default_factory=list)
    failed_api_or_ws: list[str] = field(default_factory=list)


def attach_runtime_listeners(page: Any) -> RuntimeErrorCollector:
    collector = RuntimeErrorCollector()

    def _on_console(msg: Any) -> None:
        if msg.type == "error":
            collector.console_errors.append(msg.text)

    def _on_pageerror(err: Any) -> None:
        collector.page_errors.append(str(err))

    def _on_response(resp: Any) -> None:
        status = resp.status
        url = resp.url
        if status >= 500:
            collector.http_5xx.append(f"{status} {url}")
        elif status >= 400 and ("/api/" in url or "/ws/" in url):
            # Only fail on unexpected 4xx during clean UI render/flows unless test clears/expects it
            collector.failed_api_or_ws.append(f"{status} {url}")

    page.on("console", _on_console)
    page.on("pageerror", _on_pageerror)
    page.on("response", _on_response)
    return collector


def get_stage_locator(page: Any) -> Any:
    return page.locator(
        '[data-testid="live-stage"], [aria-label*="Sân khấu" i], [aria-label*="9:16" i], main[data-stage="9:16"]'
    ).first


def assert_lg01_stage_aspect_and_bounds(page: Any) -> dict[str, float]:
    """LG-01: 9:16 stage container aspect ratio in [0.45, 0.65], w>=280, h>=480, within viewport."""
    stage = get_stage_locator(page)
    stage.wait_for(state="visible", timeout=5000)
    box = stage.bounding_box()
    if not box:
        raise AssertionError("LG-01: 9:16 live stage has no bounding box")
    vp = page.viewport_size or {"width": 390, "height": 844}
    w, h = box["width"], box["height"]
    left, right = box["x"], box["x"] + w
    ratio = w / h if h > 0 else 0.0
    if w < 280 or h < 480:
        raise AssertionError(f"LG-01: Stage too small: {w:.1f}x{h:.1f} (min 280x480)")
    if not (0.45 <= ratio <= 0.65):
        raise AssertionError(f"LG-01: Stage aspect ratio {ratio:.3f} outside [0.45, 0.65] ({w:.1f}x{h:.1f})")
    if left < -1 or right > vp["width"] + 1:
        raise AssertionError(
            f"LG-01: Stage overflows viewport horizontally: left={left:.1f}, right={right:.1f}, vp_w={vp['width']}"
        )
    return {"width": w, "height": h, "ratio": ratio, "x": box["x"], "y": box["y"]}


def assert_lg02_no_horizontal_overflow(page: Any) -> None:
    """LG-02: True zero horizontal overflow + anti-cheat against overflow-x: hidden on html/body."""
    result = page.evaluate(
        """() => {
            const docEl = document.documentElement;
            const body = document.body;
            const vw = window.innerWidth;
            const docOverflow = getComputedStyle(docEl).overflowX;
            const bodyOverflow = body ? getComputedStyle(body).overflowX : '';
            const docScrollW = docEl.scrollWidth;
            const docClientW = docEl.clientWidth;
            const bodyScrollW = body ? body.scrollWidth : 0;

            const badEls = [];
            const allEls = Array.from(document.querySelectorAll('*'));
            for (const el of allEls) {
                if (el === docEl || el === body) continue;
                const style = getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') === 0) continue;
                if (el.offsetWidth === 0 && el.offsetHeight === 0) continue;
                // Skip elements inside intentional horizontal scroll strips
                let p = el.parentElement;
                let insideScroller = false;
                while (p && p !== body) {
                    const ps = getComputedStyle(p);
                    if (ps.overflowX === 'auto' || ps.overflowX === 'scroll') {
                        insideScroller = true;
                        break;
                    }
                    p = p.parentElement;
                }
                if (insideScroller) continue;
                const rect = el.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) continue;
                if (rect.right > vw + 2 || rect.left < -2) {
                    badEls.push({
                        tag: el.tagName,
                        id: el.id || '',
                        testid: el.getAttribute('data-testid') || '',
                        left: Math.round(rect.left),
                        right: Math.round(rect.right),
                        vw
                    });
                }
            }
            return {
                vw,
                docOverflow,
                bodyOverflow,
                docScrollW,
                docClientW,
                bodyScrollW,
                badEls: badEls.slice(0, 8)
            };
        }"""
    )
    if result["docOverflow"] == "hidden" or result["bodyOverflow"] == "hidden":
        raise AssertionError(
            f"LG-02 Anti-Cheat: overflow-x: hidden detected on html/body ({result['docOverflow']}/{result['bodyOverflow']})"
        )
    if result["docScrollW"] > result["docClientW"] + 1:
        raise AssertionError(
            f"LG-02: documentElement horizontal overflow: scrollWidth={result['docScrollW']} > clientWidth={result['docClientW']}"
        )
    if result["bodyScrollW"] > result["vw"] + 1:
        raise AssertionError(
            f"LG-02: body horizontal overflow: bodyScrollW={result['bodyScrollW']} > innerWidth={result['vw']}"
        )
    if result["badEls"]:
        raise AssertionError(f"LG-02: Visible elements extend beyond viewport: {result['badEls']}")


def assert_lg03_overlay_and_safe_zones(
    page: Any,
    check_semi_ai_ratio: bool = False,
    min_touch_target: float = 38.0,
) -> None:
    """LG-03: Pairwise overlay non-collision, TikTok HUD safe zones, touch targets >=38px, Semi-AI stage ratio."""
    vp = page.viewport_size or {"width": 390, "height": 844}
    audit = page.evaluate(
        """(minTouchTarget) => {
            const selectors = {
                stage: '[data-testid="live-stage"], [aria-label*="Sân khấu" i]',
                teacher_zone: '[data-testid="teacher-stage"]',
                mascot: '[data-testid="mascot-cohost"]',
                active_card: '[data-testid="active-card"]',
                aigc_badge: '[data-testid="aigc-badge"]',
                ai_reply: '[data-testid="ai-reply-bubble"]',
                lead_btn: '[data-testid="lead-drawer-trigger"]',
                chat_hud: '[data-testid="bottom-chat-hud"]',
                right_rail: '[data-testid="right-action-rail"]',
                toast: '[data-testid="toast"]'
            };
            const boxes = {};
            for (const [k, sel] of Object.entries(selectors)) {
                const el = document.querySelector(sel);
                if (!el) continue;
                const st = getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') === 0) continue;
                const r = el.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0) continue;
                boxes[k] = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
            }
            const touchIssues = [];
            const interactive = document.querySelectorAll('button, a, [role="button"], input, select');
            for (const el of interactive) {
                const st = getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden') continue;
                const r = el.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0) continue;
                if (r.height < minTouchTarget) {
                    touchIssues.push({
                        text: (el.innerText || el.getAttribute('aria-label') || el.tagName).slice(0, 40),
                        height: Math.round(r.height)
                    });
                }
            }
            return { boxes, touchIssues };
        }""",
        min_touch_target,
    )
    boxes = audit["boxes"]
    # Check pairwise intersection among non-container overlays
    overlay_keys = [
        k for k in ("active_card", "aigc_badge", "ai_reply", "lead_btn", "chat_hud", "right_rail", "toast", "mascot")
        if k in boxes
    ]
    tol = 4.0
    for i, k1 in enumerate(overlay_keys):
        b1 = boxes[k1]
        for k2 in overlay_keys[i + 1 :]:
            b2 = boxes[k2]
            ix = min(b1["right"], b2["right"]) - max(b1["left"], b2["left"])
            iy = min(b1["bottom"], b2["bottom"]) - max(b1["top"], b2["top"])
            if ix > tol and iy > tol:
                raise AssertionError(
                    f"LG-03: Overlay collision between {k1} {b1} and {k2} {b2} (overlap {ix:.1f}x{iy:.1f}px)"
                )

    # HUD safe-zone checks for active_card
    if "active_card" in boxes and "chat_hud" in boxes:
        card = boxes["active_card"]
        chat = boxes["chat_hud"]
        horizontally_overlapping = min(card["right"], chat["right"]) - max(card["left"], chat["left"]) > tol
        if horizontally_overlapping and card["bottom"] > chat["top"] + 2:
            raise AssertionError(
                f"LG-03: active_card ({card['bottom']:.1f}) intrudes into bottom_chat_hud ({chat['top']:.1f})"
            )
    if "active_card" in boxes and "right_rail" in boxes:
        card = boxes["active_card"]
        rail = boxes["right_rail"]
        vertically_overlapping = min(card["bottom"], rail["bottom"]) - max(card["top"], rail["top"]) > tol
        if vertically_overlapping and card["right"] > rail["left"] + 2:
            raise AssertionError(
                f"LG-03: active_card ({card['right']:.1f}) intrudes into right_action_rail ({rail['left']:.1f})"
            )

    if vp["width"] <= 480 and audit["touchIssues"]:
        raise AssertionError(
            f"LG-03: Mobile touch targets below {min_touch_target}px: {audit['touchIssues']}"
        )

    if check_semi_ai_ratio and "stage" in boxes:
        stage_area = boxes["stage"]["width"] * boxes["stage"]["height"]
        if "teacher_zone" in boxes:
            teacher_area = boxes["teacher_zone"]["width"] * boxes["teacher_zone"]["height"]
            if teacher_area / stage_area <= 0.50:
                raise AssertionError(
                    f"LG-03 Semi-AI: teacher stage ratio {teacher_area/stage_area:.2%} must be > 50%"
                )
        if "mascot" in boxes:
            mascot_area = boxes["mascot"]["width"] * boxes["mascot"]["height"]
            if mascot_area / stage_area >= 0.30:
                raise AssertionError(
                    f"LG-03 Semi-AI: mascot ratio {mascot_area/stage_area:.2%} must be < 30%"
                )


def assert_lg04_zero_runtime_errors(
    collector: RuntimeErrorCollector, allow_api_4xx: bool = False
) -> None:
    console_errs = collector.console_errors
    if allow_api_4xx:
        console_errs = [
            e
            for e in console_errs
            if not re.search(r"status of 4\d\d", e)
        ]
    if console_errs:
        raise AssertionError(f"LG-04: Console errors detected: {console_errs}")
    if collector.page_errors:
        raise AssertionError(f"LG-04: Uncaught page errors detected: {collector.page_errors}")
    if collector.http_5xx:
        raise AssertionError(f"LG-04: HTTP 5xx responses detected: {collector.http_5xx}")
    if not allow_api_4xx and collector.failed_api_or_ws:
        raise AssertionError(f"LG-04: Failed API/WS responses detected: {collector.failed_api_or_ws}")


def assert_lg05_zero_viewer_jargon_and_web_only(page: Any) -> None:
    """LG-05: 0% technical jargon on viewer stage & Lead Drawer + zero Zalo OA/Messenger CTAs."""
    texts = page.evaluate(
        """() => {
            const stage = document.querySelector('[data-testid="live-stage"], [aria-label*="Sân khấu" i], main');
            const drawer = document.querySelector('[data-testid="lead-drawer"], [role="dialog"][aria-label*="Đăng ký" i]');
            return {
                stageText: stage ? stage.innerText : document.body.innerText,
                drawerText: drawer && getComputedStyle(drawer).display !== 'none' ? drawer.innerText : ''
            };
        }"""
    )
    combined = f"{texts['stageText']}\n{texts['drawerText']}"
    jargon = scan_forbidden_jargon(combined)
    if jargon:
        raise AssertionError(f"LG-05: Forbidden technical jargon on viewer UI: {jargon}")
    leaked = LEAKED_UI_TOKENS_RE.findall(combined)
    if leaked:
        raise AssertionError(f"LG-05: Leaked JS/template tokens on viewer UI: {leaked}")
    zalo_hits = ZALO_MESSENGER_UI_RE.findall(combined)
    if zalo_hits:
        raise AssertionError(f"LG-05: Forbidden Zalo OA / Messenger UI found: {zalo_hits}")


def capture_and_verify_lg06_screenshot(page: Any, out_path: Path) -> Path:
    """LG-06: Capture viewport PNG screenshot, assert exists, >10KB, valid PNG magic header."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(out_path), full_page=False)
    if not out_path.exists():
        raise AssertionError(f"LG-06: Screenshot not created at {out_path}")
    raw = out_path.read_bytes()
    if len(raw) <= 10240:
        raise AssertionError(f"LG-06: Screenshot {out_path.name} too small ({len(raw)} bytes <= 10KB)")
    if raw[:8] != b"\x89PNG\r\n\x1a\n":
        raise AssertionError(f"LG-06: Invalid PNG header in {out_path.name}")
    return out_path

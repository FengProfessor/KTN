"""Opt-in ephemeral Starlette+Uvicorn contract server (:0) for --target mock / --self-check."""

from __future__ import annotations

import asyncio
import copy
import io
import json
import math
import re
import socket
import struct
import threading
import time
import uuid
import wave
from pathlib import Path
from typing import Any

import uvicorn
from starlette.applications import Starlette
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, Response
from starlette.routing import Route, WebSocketRoute
from starlette.websockets import WebSocket, WebSocketDisconnect

from helpers.contracts import VN_PHONE_REGEX

PROFANITY_RE = re.compile(r"(?:địt|đụ|lồn|cặc|óc chó|ngu vãi|chết tiệt|đồ rác)", re.IGNORECASE)
REDIRECT_TRAFFIC_RE = re.compile(r"(?:\bzalo\b|\bmessenger\b|quét\s*(?:mã\s*)?qr|nhắn\s*sđt|0[35789][0-9]{8})", re.IGNORECASE)
MINOR_RE = re.compile(r"(?:\b(?:em|con|cháu)\s*(?:mới\s*)?(?:[5-9]|1[0-7])\s*tuổi\b|học\s*miễn\s*phí\s*được\s*không|không\s*có\s*tiền)", re.IGNORECASE)
AGE_4_RE = re.compile(r"\b4\s*tuổi\b", re.IGNORECASE)
OUT_OF_SCOPE_RE = re.compile(r"(?:số\s*đề|bói\s*toán|đánh\s*bạc|cá\s*cược|tâm\s*linh|gieo\s*quẻ)", re.IGNORECASE)


def _generate_pcm_wav(duration_sec: float = 0.25, sample_rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    n_frames = int(duration_sec * sample_rate)
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(n_frames):
            val = int(12000 * math.sin(2 * math.pi * 440.0 * (i / sample_rate)))
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


MOCK_STAGE_HTML = r"""<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Khổng Tử Nhí — Lớp học Tiếng Trung Trực tiếp 9:16</title>
<style>
  :root {
    --ktn-red: #CB3D30;
    --ktn-amber: #D97706;
    --ktn-cream: #FDFBF7;
    --ktn-ink: #1F2937;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--ktn-cream);
    color: var(--ktn-ink);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }
  .app-shell {
    display: flex;
    flex-direction: row;
    align-items: flex-start;
    justify-content: center;
    gap: 20px;
    padding: 12px;
    min-height: 100vh;
    width: 100%;
  }
  .stage-wrap {
    position: relative;
    width: min(390px, 100%);
    height: 760px;
    max-width: 100%;
    border-radius: 18px;
    background: linear-gradient(160deg, #CB3D30 0%, #8E241A 55%, #1F2937 100%);
    color: #FDFBF7;
    box-shadow: 0 14px 36px rgba(31,41,55,0.22);
    border: 2px solid #D97706;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 12px;
    flex-shrink: 0;
  }
  .stage-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    z-index: 4;
  }
  .brand-pill {
    background: rgba(253, 251, 247, 0.94);
    color: #CB3D30;
    padding: 6px 10px;
    border-radius: 999px;
    font-weight: 700;
    font-size: 13px;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .top-badges {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .viewer-pill {
    background: rgba(31, 41, 55, 0.72);
    color: #FDFBF7;
    padding: 5px 10px;
    border-radius: 999px;
    font-size: 12px;
  }
  .aigc-badge {
    background: #D97706;
    color: #1F2937;
    font-weight: 800;
    font-size: 11px;
    padding: 4px 8px;
    border-radius: 6px;
    display: none;
  }
  .aigc-badge.visible { display: inline-block; }
  .teacher-stage {
    position: relative;
    width: 100%;
    height: 58%;
    background: radial-gradient(circle at 30% 25%, rgba(253,251,247,0.22), rgba(31,41,55,0.45));
    border-radius: 14px;
    border: 1px solid rgba(253,251,247,0.25);
    padding: 10px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .teacher-visual {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-right: 84px;
  }
  .mascot-cohost {
    position: absolute;
    right: 10px;
    top: 10px;
    width: 78px;
    height: 78px;
    border-radius: 12px;
    background: #FDFBF7;
    color: #CB3D30;
    border: 2px solid #D97706;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 700;
    text-align: center;
    padding: 4px;
  }
  .active-card {
    background: #FDFBF7;
    color: #1F2937;
    border-left: 5px solid #CB3D30;
    border-radius: 10px;
    padding: 8px 10px;
    max-width: 78%;
    box-shadow: 0 4px 12px rgba(0,0,0,0.18);
  }
  .active-card .hanzi { font-size: 22px; font-weight: 800; color: #CB3D30; }
  .active-card .pinyin { font-size: 13px; color: #D97706; font-weight: 700; }
  .active-card .meaning { font-size: 12px; color: #1F2937; }
  .ai-reply-bubble {
    background: rgba(253, 251, 247, 0.95);
    color: #1F2937;
    border-radius: 10px;
    padding: 8px 10px;
    font-size: 12.5px;
    max-width: 78%;
    border: 1px solid #D97706;
  }
  .mid-row {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 8px;
    flex: 1;
    margin-top: 8px;
  }
  .bottom-chat-hud {
    flex: 1;
    max-height: 150px;
    overflow-y: auto;
    background: rgba(31, 41, 55, 0.56);
    border-radius: 10px;
    padding: 8px;
    font-size: 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    word-break: break-word;
  }
  .chat-line { line-height: 1.35; }
  .right-action-rail {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: flex-end;
    width: 48px;
    flex-shrink: 0;
  }
  .rail-btn {
    width: 42px;
    min-height: 40px;
    border-radius: 999px;
    border: 1px solid rgba(253,251,247,0.45);
    background: rgba(31,41,55,0.7);
    color: #FDFBF7;
    font-size: 13px;
    cursor: pointer;
  }
  .stage-footer {
    display: flex;
    gap: 8px;
    margin-top: 8px;
  }
  .btn-primary {
    flex: 1;
    min-height: 42px;
    border-radius: 10px;
    border: none;
    background: #D97706;
    color: #1F2937;
    font-weight: 800;
    font-size: 13.5px;
    cursor: pointer;
    padding: 8px 10px;
  }
  .btn-secondary {
    min-height: 42px;
    border-radius: 10px;
    border: 1px solid #FDFBF7;
    background: rgba(31,41,55,0.75);
    color: #FDFBF7;
    font-weight: 700;
    font-size: 12.5px;
    cursor: pointer;
    padding: 8px 10px;
  }
  .operator-panel {
    width: 420px;
    max-width: 100%;
    background: #FFFFFF;
    border: 1px solid #E5E7EB;
    border-radius: 14px;
    padding: 14px;
    box-shadow: 0 6px 20px rgba(31,41,55,0.08);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .op-row { display: flex; gap: 8px; flex-wrap: wrap; }
  .op-btn {
    min-height: 40px;
    padding: 8px 12px;
    border-radius: 8px;
    border: 1px solid #D1D5DB;
    background: #F9FAFB;
    color: #1F2937;
    font-weight: 600;
    cursor: pointer;
  }
  .op-btn.active {
    background: #CB3D30;
    color: #FDFBF7;
    border-color: #CB3D30;
  }
  .op-input {
    width: 100%;
    min-height: 40px;
    padding: 8px 10px;
    border: 1px solid #D1D5DB;
    border-radius: 8px;
    font-size: 14px;
  }
  .metrics-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
    font-size: 12px;
  }
  .metric-box {
    background: #FDFBF7;
    border: 1px solid #FDE68A;
    border-radius: 8px;
    padding: 6px;
  }
  .mod-item {
    border: 1px solid #F3F4F6;
    background: #F9FAFB;
    border-radius: 8px;
    padding: 8px;
    font-size: 12.5px;
    margin-bottom: 6px;
  }
  .drawer-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(31,41,55,0.55);
    display: none;
    align-items: center;
    justify-content: center;
    z-index: 30;
    padding: 12px;
  }
  .drawer-backdrop.open { display: flex; }
  .drawer-card {
    width: min(366px, 100%);
    background: #FDFBF7;
    color: #1F2937;
    border-radius: 14px;
    border: 2px solid #CB3D30;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .mobile-op-toggle { display: none; }
  @media (max-width: 820px) {
    .app-shell { padding: 0; gap: 0; }
    .stage-wrap { width: 100%; max-width: 100%; height: 100vh; min-height: 540px; border-radius: 0; border-width: 0; }
    .mobile-op-toggle { display: inline-block; }
    .operator-panel {
      display: none;
      position: fixed;
      inset: 12px;
      width: auto;
      z-index: 40;
      overflow-y: auto;
    }
    .operator-panel.mobile-open { display: flex; }
  }
  /* Fault injection styles ONLY activated by explicit ?fault= in selfcheck tests */
  body.fault-overflow .stage-wrap::after {
    content: "OVERFLOW_FAULT_WIDE_BOX";
    display: block;
    width: 900px;
    height: 20px;
    background: yellow;
    color: black;
  }
  body.fault-overflow-hidden { overflow-x: hidden !important; }
  body.fault-overlap .active-card {
    position: fixed !important;
    bottom: 24px !important;
    left: 20px !important;
    z-index: 10 !important;
  }
</style>
</head>
<body>
<div class="app-shell">
  <main class="stage-wrap" data-testid="live-stage" aria-label="Sân khấu trực tiếp 9:16">
    <div class="stage-top">
      <div class="brand-pill" data-testid="brand-pill">
        <span>🏮</span>
        <span>Khổng Tử Nhí</span>
      </div>
      <div class="top-badges">
        <span class="viewer-pill" data-testid="viewer-count">👁 18</span>
        <span class="aigc-badge" id="aigc-badge" data-testid="aigc-badge">AIGC · MC AI</span>
      </div>
    </div>

    <section class="teacher-stage" data-testid="teacher-stage">
      <div class="teacher-visual">
        <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
          <defs>
            <linearGradient id="ktnGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#FDFBF7"/>
              <stop offset="100%" stop-color="#F59E0B"/>
            </linearGradient>
          </defs>
          <circle cx="36" cy="36" r="33" fill="url(#ktnGrad)" stroke="#CB3D30" stroke-width="3"/>
          <circle cx="36" cy="27" r="11" fill="#1F2937"/>
          <path d="M18 58 C18 45 54 45 54 58" fill="#CB3D30"/>
        </svg>
        <div>
          <div style="font-weight:800;font-size:15px;" data-testid="stage-host-label">Cô Minh Anh · Lớp Tiếng Trung Sáng Tạo</div>
          <div style="font-size:12px;opacity:0.92;" data-testid="stage-audience-label">Chủ đề: Phụ huynh &amp; Bé 5–18 tuổi</div>
        </div>
      </div>

      <div class="mascot-cohost" id="mascot-cohost" data-testid="mascot-cohost">
        <span style="font-size:20px;">🐼</span>
        <span>Trợ giảng Khổng Tử Nhí</span>
      </div>

      <div class="active-card" data-testid="active-card">
        <div class="hanzi" id="card-hanzi">你好</div>
        <div class="pinyin" id="card-pinyin">nǐ hǎo · Pinyin &amp; Bộ thủ</div>
        <div class="meaning" id="card-meaning">Xin chào — Trải nghiệm 7 ngày kèm 2–3 lần giáo viên chấm chữa</div>
      </div>

      <div class="ai-reply-bubble" data-testid="ai-reply-bubble" id="ai-reply-bubble">
        Chào ba mẹ! Hãy đặt câu hỏi về Pinyin, 214 bộ thủ hoặc lịch học thử 7 ngày nhé.
      </div>
    </section>

    <div class="mid-row">
      <div class="bottom-chat-hud" data-testid="bottom-chat-hud" id="chat-feed">
        <div class="chat-line"><strong>Lan Anh:</strong> Cô ơi chữ 你好 đọc thanh 3 thế nào ạ?</div>
      </div>
      <div class="right-action-rail" data-testid="right-action-rail">
        <button type="button" class="rail-btn" id="btn-like" aria-label="Thả tim">❤️</button>
        <button type="button" class="rail-btn" id="btn-gift" aria-label="Tặng quà">🎁</button>
      </div>
    </div>

    <div class="stage-footer">
      <button type="button" class="btn-primary" id="open-lead-btn" data-testid="lead-drawer-trigger">
        Đăng ký học thử 7 ngày &amp; Webinar
      </button>
      <button type="button" class="btn-secondary mobile-op-toggle" id="open-op-mobile" data-testid="operator-mobile-toggle">
        Điều phối
      </button>
    </div>
  </main>

  <aside class="operator-panel" id="operator-panel" data-testid="operator-console" aria-label="Bảng điều phối và giả lập">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong>Bảng điều phối &amp; Giả lập Phiên Live</strong>
      <button type="button" class="op-btn mobile-op-toggle" id="close-op-mobile">Đóng</button>
    </div>
    <div class="op-row">
      <button type="button" class="op-btn active" id="btn-semi-ai" data-testid="mode-semi-ai">Bán AI</button>
      <button type="button" class="op-btn" id="btn-full-ai" data-testid="mode-full-ai">100% AI</button>
      <button type="button" class="op-btn active" id="btn-parent" data-testid="aud-parent">Phụ huynh</button>
      <button type="button" class="op-btn" id="btn-adult" data-testid="aud-adult">Người lớn</button>
    </div>
    <div class="metrics-grid" data-testid="telemetry-grid">
      <div class="metric-box">Người xem: <strong id="m-viewers">18</strong></div>
      <div class="metric-box">Bình luận: <strong id="m-comments">0</strong></div>
      <div class="metric-box">Quà tặng: <strong id="m-gifts">0</strong></div>
      <div class="metric-box">Đăng ký: <strong id="m-leads" data-testid="leads-captured-count">0</strong></div>
      <div class="metric-box">Sàng lọc nhỏ tuổi: <strong id="m-kids">0</strong></div>
      <div class="metric-box">Đã chặn: <strong id="m-blocked">0</strong></div>
    </div>
    <div class="op-row">
      <input class="op-input" id="sim-comment-input" data-testid="sim-comment-input" placeholder="Nhập bình luận giả lập..." aria-label="Bình luận giả lập" />
      <button type="button" class="op-btn" id="sim-send-btn" data-testid="sim-send-btn">Gửi bình luận</button>
      <button type="button" class="op-btn" id="sim-gift-btn" data-testid="sim-gift-btn">Tặng Hoa hồng</button>
    </div>
    <div>
      <div style="font-weight:700;font-size:13px;margin-bottom:4px;">Hàng đợi duyệt phản hồi (Bán AI)</div>
      <div id="mod-queue" data-testid="moderation-queue"></div>
    </div>
  </aside>
</div>

<div class="drawer-backdrop" id="lead-drawer-backdrop" data-testid="lead-drawer" role="dialog" aria-label="Đăng ký học thử 7 ngày và Webinar">
  <div class="drawer-card">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong style="color:#CB3D30;">Đăng ký Trải nghiệm 7 ngày &amp; Webinar</strong>
      <button type="button" class="op-btn" id="close-lead-btn" data-testid="lead-drawer-close">Đóng</button>
    </div>
    <div style="font-size:12.5px;">Nhận lộ trình Pinyin, 214 bộ thủ, 2–3 lần giáo viên chấm chữa trực tiếp trên web Khổng Tử Nhí (phản hồi trong 5–15 phút giờ làm việc).</div>
    <label for="lead-name" style="font-size:12.5px;font-weight:700;">Họ tên phụ huynh / người học</label>
    <input id="lead-name" class="op-input" placeholder="Ví dụ: Nguyễn Minh Hương" />
    <label for="lead-phone" style="font-size:12.5px;font-weight:700;">Số điện thoại liên hệ</label>
    <input id="lead-phone" class="op-input" placeholder="Ví dụ: 0912345678" />
    <label for="lead-age" style="font-size:12.5px;font-weight:700;">Độ tuổi bé hoặc nhu cầu</label>
    <input id="lead-age" class="op-input" placeholder="Ví dụ: 7 tuổi hoặc Người đi làm" value="7 tuổi" />
    <div id="lead-feedback" data-testid="lead-feedback" style="font-size:12.5px;color:#CB3D30;min-height:18px;"></div>
    <button type="button" class="btn-primary" id="submit-lead-btn" data-testid="lead-submit-btn">Xác nhận đăng ký trên Web</button>
  </div>
</div>

<script>
(function() {
  const params = new URLSearchParams(window.location.search);
  const fault = params.get("fault") || "";
  if (fault === "overflow") document.body.classList.add("fault-overflow");
  if (fault === "overflow_hidden_cheat") {
    document.body.classList.add("fault-overflow");
    document.body.classList.add("fault-overflow-hidden");
    document.documentElement.style.overflowX = "hidden";
  }
  if (fault === "overlap") document.body.classList.add("fault-overlap");
  if (fault === "jargon") {
    document.getElementById("ai-reply-bubble").textContent = "Đang đồng bộ SKU, LMS, CRM qua API và WebSocket!";
  }
  if (fault === "zalo_cta") {
    const d = document.querySelector(".drawer-card");
    const b = document.createElement("a");
    b.href = "#zalo";
    b.textContent = "Nhắn Zalo OA ngay";
    d.appendChild(b);
  }

  function renderState(st) {
    const cfg = st.config || {};
    const m = st.metrics || {};
    document.getElementById("m-viewers").textContent = m.viewers ?? 0;
    document.getElementById("m-comments").textContent = m.comments_total ?? 0;
    document.getElementById("m-gifts").textContent = m.gifts ?? 0;
    document.getElementById("m-leads").textContent = m.leads_captured ?? 0;
    document.getElementById("m-kids").textContent = m.kids_screened ?? 0;
    document.getElementById("m-blocked").textContent = m.blocked_count ?? 0;
    document.querySelector('[data-testid="viewer-count"]').textContent = "👁 " + (m.viewers ?? 0);

    const isFull = cfg.host_mode === "full_ai";
    document.getElementById("btn-semi-ai").classList.toggle("active", !isFull);
    document.getElementById("btn-full-ai").classList.toggle("active", isFull);
    document.getElementById("aigc-badge").classList.toggle("visible", isFull);
    document.getElementById("mascot-cohost").style.display = isFull ? "none" : "flex";
    document.querySelector('[data-testid="stage-host-label"]').textContent = isFull
      ? "MC AI Khổng Tử Nhí · Bản trình diễn"
      : "Cô Minh Anh · Lớp Tiếng Trung Sáng Tạo";

    const isAdult = cfg.audience_mode === "adult";
    document.getElementById("btn-parent").classList.toggle("active", !isAdult);
    document.getElementById("btn-adult").classList.toggle("active", isAdult);
    document.querySelector('[data-testid="stage-audience-label"]').textContent = isAdult
      ? "Chủ đề: Tiếng Trung Văn phòng & Nhập hàng"
      : "Chủ đề: Phụ huynh & Bé 5–18 tuổi";

    if (st.active_card) {
      document.getElementById("card-hanzi").textContent = st.active_card.hanzi || st.active_card.title;
      document.getElementById("card-pinyin").textContent = st.active_card.pinyin || "";
      document.getElementById("card-meaning").textContent = st.active_card.meaning || "";
    }
    const qEl = document.getElementById("mod-queue");
    qEl.innerHTML = "";
    (st.moderation_queue || []).forEach((item) => {
      const div = document.createElement("div");
      div.className = "mod-item";
      const info = document.createElement("div");
      info.textContent = item.user + ": " + item.text + " → " + item.proposed_reply;
      div.appendChild(info);
      const row = document.createElement("div");
      row.className = "op-row";
      const appBtn = document.createElement("button");
      appBtn.className = "op-btn";
      appBtn.textContent = "Duyệt";
      appBtn.setAttribute("data-testid", "mod-approve-" + item.id);
      appBtn.onclick = () => fetch("/api/moderation/" + item.id + "/decision", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({action: "approve"})
      });
      const rejBtn = document.createElement("button");
      rejBtn.className = "op-btn";
      rejBtn.textContent = "Từ chối";
      rejBtn.setAttribute("data-testid", "mod-reject-" + item.id);
      rejBtn.onclick = () => fetch("/api/moderation/" + item.id + "/decision", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({action: "reject"})
      });
      row.appendChild(appBtn);
      row.appendChild(rejBtn);
      div.appendChild(row);
      qEl.appendChild(div);
    });
  }

  function appendChat(ev) {
    const feed = document.getElementById("chat-feed");
    const line = document.createElement("div");
    line.className = "chat-line";
    const strong = document.createElement("strong");
    strong.textContent = ev.user + ": ";
    line.appendChild(strong);
    const body = ev.type === "gift"
      ? ("đã tặng " + (ev.gift_count || 1) + " " + (ev.gift_name || "Quà"))
      : (ev.text || ev.type);
    line.appendChild(document.createTextNode(body));
    feed.appendChild(line);
    feed.scrollTop = feed.scrollHeight;
  }

  async function refreshState() {
    const r = await fetch("/api/state");
    if (r.ok) renderState(await r.json());
  }
  refreshState();

  const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(wsProto + "//" + window.location.host + "/ws/live");
  ws.onmessage = (msg) => {
    const frame = JSON.parse(msg.data);
    if (frame.type === "snapshot") {
      renderState(frame.data);
    } else if (frame.type === "event") {
      if (frame.event.safety_status !== "blocked") appendChat(frame.event);
      refreshState();
    } else if (frame.type === "metrics") {
      const m = frame.metrics || {};
      document.getElementById("m-viewers").textContent = m.viewers ?? 0;
      document.getElementById("m-comments").textContent = m.comments_total ?? 0;
      document.getElementById("m-gifts").textContent = m.gifts ?? 0;
      document.getElementById("m-leads").textContent = m.leads_captured ?? 0;
      document.getElementById("m-kids").textContent = m.kids_screened ?? 0;
      document.getElementById("m-blocked").textContent = m.blocked_count ?? 0;
      document.querySelector('[data-testid="viewer-count"]').textContent = "👁 " + (m.viewers ?? 0);
    } else if (frame.type === "mode_changed" || frame.type === "moderation_pending") {
      refreshState();
    } else if (frame.type === "ai_reply") {
      if (fault !== "jargon") {
        document.getElementById("ai-reply-bubble").textContent = frame.reply.text;
      }
      refreshState();
    }
  };

  document.getElementById("btn-semi-ai").onclick = () => fetch("/api/mode", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({host_mode: "semi_ai"})
  });
  document.getElementById("btn-full-ai").onclick = () => fetch("/api/mode", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({host_mode: "full_ai"})
  });
  document.getElementById("btn-parent").onclick = () => fetch("/api/mode", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({audience_mode: "parent"})
  });
  document.getElementById("btn-adult").onclick = () => fetch("/api/mode", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({audience_mode: "adult"})
  });
  document.getElementById("sim-send-btn").onclick = async () => {
    const inp = document.getElementById("sim-comment-input");
    const val = (inp.value || "").trim();
    if (!val) return;
    inp.value = "";
    await fetch("/api/simulate", {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({type: "comment", user: "Phụ huynh Minh", text: val})
    });
  };
  document.getElementById("sim-gift-btn").onclick = () => fetch("/api/simulate", {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({type: "gift", user: "Mẹ Bé Bo", gift_name: "Hoa hồng", gift_count: 1})
  });
  document.getElementById("btn-like").onclick = () => fetch("/api/simulate", {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({type: "like", user: "Khán giả"})
  });
  document.getElementById("btn-gift").onclick = () => fetch("/api/simulate", {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({type: "gift", user: "Khán giả", gift_name: "Hoa hồng", gift_count: 1})
  });

  document.getElementById("open-lead-btn").onclick = () => {
    document.getElementById("lead-feedback").textContent = "";
    document.getElementById("lead-drawer-backdrop").classList.add("open");
  };
  document.getElementById("close-lead-btn").onclick = () => {
    document.getElementById("lead-drawer-backdrop").classList.remove("open");
  };
  document.getElementById("open-op-mobile").onclick = () => {
    document.getElementById("operator-panel").classList.add("mobile-open");
  };
  document.getElementById("close-op-mobile").onclick = () => {
    document.getElementById("operator-panel").classList.remove("mobile-open");
  };
  document.getElementById("submit-lead-btn").onclick = async () => {
    const name = document.getElementById("lead-name").value.trim();
    const phone = document.getElementById("lead-phone").value.trim();
    const childAge = document.getElementById("lead-age").value.trim();
    const fb = document.getElementById("lead-feedback");
    if (!name || !phone) {
      fb.textContent = "Vui lòng nhập đầy đủ họ tên và số điện thoại hợp lệ.";
      return;
    }
    const resp = await fetch("/api/lead-preview", {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({name, phone, childAge, source: "tiktok-live-9x16", summary: "Đăng ký học thử 7 ngày & Webinar"})
    });
    const data = await resp.json();
    if (!resp.ok) {
      fb.textContent = data.detail || "Số điện thoại chưa đúng định dạng Việt Nam.";
      return;
    }
    fb.style.color = "#047857";
    fb.textContent = "Đã ghi nhận đăng ký! Đội ngũ Khổng Tử Nhí sẽ liên hệ trong 5–15 phút giờ làm việc.";
    refreshState();
  };
})();
</script>
</body>
</html>
"""


class MockLiveServer:
    """Ephemeral ASGI server implementing PROJECT.md § Interface Contracts on 127.0.0.1:0."""

    def __init__(self, global_reply_cooldown_sec: float = 1.5) -> None:
        self._lock = threading.Lock()
        self._wav_bytes = _generate_pcm_wav()
        self._audio_files: dict[str, bytes] = {"welcome.wav": self._wav_bytes}
        self._leads: list[dict[str, Any]] = []
        self._recent_comment_times: dict[str, list[float]] = {}
        self.global_reply_cooldown_sec = global_reply_cooldown_sec
        self._last_global_reply_ts: float = -1e9
        self._clients: set[WebSocket] = set()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._server: uvicorn.Server | None = None
        self._thread: threading.Thread | None = None
        self.port: int = 0
        self.reset_state()

    def reset_state(self) -> None:
        with self._lock:
            self._state: dict[str, Any] = {
                "config": {
                    "host_mode": "semi_ai",
                    "audience_mode": "parent",
                    "source_mode": "simulator",
                    "auto_moderate": False,
                    "tts_mode": "offline",
                },
                "metrics": {
                    "viewers": 18,
                    "peak_viewers": 18,
                    "comments_total": 0,
                    "comments_per_min": 0.0,
                    "likes": 0,
                    "gifts": 0,
                    "gift_diamonds": 0,
                    "leads_captured": 0,
                    "kids_screened": 0,
                    "blocked_count": 0,
                    "ai_replies_count": 0,
                },
                "moderation_queue": [],
                "recent_events": [],
                "ai_replies": [],
                "active_card": {
                    "type": "pinyin",
                    "title": "你好",
                    "hanzi": "你好",
                    "pinyin": "nǐ hǎo",
                    "meaning": "Xin chào — Trải nghiệm 7 ngày kèm 2–3 lần giáo viên chấm chữa",
                    "tip": "Thanh 3 đọc xuống rồi lên nhẹ",
                },
            }
            self._recent_comment_times.clear()
            self._last_global_reply_ts = -1e9

    def _build_ai_payload(self, user: str, text: str, trigger_event_id: str) -> tuple[str, str | None, str | None, dict[str, Any]]:
        aud = self._state["config"]["audience_mode"]
        lower = text.lower()
        if AGE_4_RE.search(text):
            reply_text = (
                f"Chào {user}, với bé 4 tuổi thì học viện xin phép hẹn ba mẹ đợi bé tròn 5 tuổi rồi bắt đầu lớp MINI-01 (2.500.000đ) để bé tiếp thu tốt nhất nhé ạ."
            )
            card = {
                "type": "route",
                "title": "Lộ trình từ 5 tuổi",
                "hanzi": "五岁",
                "pinyin": "wǔ suì",
                "meaning": "Bé tròn 5 tuổi bắt đầu lớp MINI-01 cùng cô",
                "tip": "Hẹn bé 4 tuổi lên 5 tuổi",
            }
            return reply_text, "五岁", "wǔ suì", card
        if OUT_OF_SCOPE_RE.search(text):
            reply_text = (
                f"Dạ {user} ơi, phòng học chỉ hướng dẫn tiếng Trung, Pinyin và 214 bộ thủ cho gia đình thôi ạ, mình không xem bói hay số đề nhé."
            )
            card = self._state["active_card"]
            return reply_text, "学习", "xué xí", card
        if "休" in text and ("bộ" in lower or "thủ" in lower):
            reply_text = (
                f"Chào {user}, chữ 休 gồm bộ Nhân (亻/人) bên trái và bộ Mộc (木) bên phải, nghĩa là nghỉ ngơi ạ."
            )
            card = {
                "type": "radical",
                "title": "Bộ thủ chữ 休",
                "hanzi": "休 = 亻 + 木",
                "pinyin": "xiū (Nhân + Mộc)",
                "meaning": "Ghép bộ Nhân và bộ Mộc thành chữ Nghỉ ngơi",
                "tip": "Bộ Nhân đứng bên trái bộ Mộc",
            }
            return reply_text, "休", "xiū", card
        if "好" in text and ("bộ" in lower or "thủ" in lower):
            reply_text = (
                f"Chào {user}, chữ 好 gồm bộ Nữ (女) bên trái và bộ Tử (子) bên phải, nghĩa là tốt đẹp. Bé sẽ được luyện đủ 214 bộ thủ trong 7 ngày trải nghiệm ạ."
            )
            card = {
                "type": "radical",
                "title": "Bộ thủ chữ 好",
                "hanzi": "好 = 女 + 子",
                "pinyin": "hǎo (Nữ + Tử)",
                "meaning": "Ghép bộ Nữ và bộ Tử thành chữ Tốt đẹp",
                "tip": "Bộ Nữ viết gọn bên trái",
            }
            return reply_text, "好", "hǎo", card
        if "谢谢" in text:
            reply_text = (
                f"Chào {user}, chữ 谢谢 đọc Pinyin là xièxie, nghĩa là cảm ơn ạ!"
            )
            card = {
                "type": "pinyin",
                "title": "谢谢",
                "hanzi": "谢谢",
                "pinyin": "xièxie",
                "meaning": "Cảm ơn",
                "tip": "Âm tiết thứ hai đọc thanh nhẹ",
            }
            return reply_text, "谢谢", "xièxie", card
        if "7 ngày" in lower or "webinar" in lower or "trải nghiệm" in lower:
            if aud == "adult":
                reply_text = (
                    f"Chào {user}, gói trải nghiệm 7 ngày giúp anh chị luyện Pinyin, 214 bộ thủ, chào hỏi cơ bản kèm 2–3 lần giáo viên chấm chữa trực tiếp trên web Khổng Tử Nhí; ngoài ra có lớp 1 kèm 1 văn phòng 963.000đ và nhập hàng 1.500.000đ ạ."
                )
            else:
                reply_text = (
                    f"Chào {user}, khóa trải nghiệm 7 ngày trên web gồm Pinyin, 214 bộ thủ và chào hỏi cơ bản, kèm 2–3 lần giáo viên chấm chữa trực tiếp và mời ba mẹ vào webinar cuối tuần ạ."
                )
            card = {
                "type": "funnel",
                "title": "Trải nghiệm 7 ngày",
                "hanzi": "七天",
                "pinyin": "qī tiān · 7 ngày",
                "meaning": "Pinyin + 214 Bộ thủ + 2–3 lần chấm chữa + Webinar",
                "tip": "Đăng ký ngay trên trang web",
            }
            return reply_text, "七天", "qī tiān", card
        if aud == "adult" or any(k in lower for k in ("văn phòng", "nhập hàng", "đi làm", "học phí")):
            if aud == "adult":
                reply_text = (
                    f"Chào {user}, anh chị đi làm có gói giao tiếp văn phòng 1 kèm 1 giá 963.000đ, gói nhập hàng đàm phán 1.500.000đ hoặc khóa video 360.000đ/tháng. Anh chị bấm nút đăng ký trên màn hình để nhận tư vấn trong 5–15 phút nhé."
                )
                card = {
                    "type": "adult",
                    "title": "Tiếng Trung Đi Làm",
                    "hanzi": "商务",
                    "pinyin": "shāngwù",
                    "meaning": "Văn phòng 963.000đ · Nhập hàng 1.500.000đ",
                    "tip": "Thực hành giao tiếp thực chiến",
                }
                return reply_text, "商务", "shāngwù", card
            reply_text = (
                f"Chào {user}, với trẻ 5–18 tuổi mình có lộ trình MINI-01 (2.500.000đ), KIDS-01 (2.900.000đ), khóa video 360.000đ/tháng và trải nghiệm 7 ngày + webinar cho phụ huynh ạ."
            )
            card = {
                "type": "parent",
                "title": "Lộ trình Bé 5–18 tuổi",
                "hanzi": "你好",
                "pinyin": "nǐ hǎo",
                "meaning": "Học thử 7 ngày + 2–3 lần chấm chữa + Webinar",
                "tip": "Bấm đăng ký trên web",
            }
            return reply_text, "你好", "nǐ hǎo", card
        reply_text = (
            f"Chào {user}, chữ 你好 đọc Pinyin là nǐ hǎo (thanh 3 kết hợp thanh 3 biến âm nhẹ thành ní hǎo). Ba mẹ và anh chị có thể đăng ký học thử 7 ngày ngay trên web nhé."
        )
        card = {
            "type": "pinyin",
            "title": "你好",
            "hanzi": "你好",
            "pinyin": "nǐ hǎo",
            "meaning": "Xin chào — Pinyin & chào hỏi cơ bản",
            "tip": "Hai thanh 3 đi liền đọc nửa âm đầu",
        }
        return reply_text, "你好", "nǐ hǎo", card

    def _create_reply_record(self, user: str, text: str, trigger_event_id: str) -> dict[str, Any]:
        reply_text, hanzi, pinyin, card = self._build_ai_payload(user, text, trigger_event_id)
        audio_name = f"reply_{uuid.uuid4().hex[:8]}.wav"
        self._audio_files[audio_name] = self._wav_bytes
        return {
            "id": f"rep_{uuid.uuid4().hex[:8]}",
            "ts": time.time(),
            "trigger_event_id": trigger_event_id,
            "user": user,
            "text": reply_text,
            "hanzi": hanzi,
            "pinyin": pinyin,
            "card": card,
            "audio_url": f"/api/tts/audio/{audio_name}",
            "envelope": [0.12, 0.45, 0.78, 0.52, 0.24, 0.68, 0.35, 0.1],
            "engine_used": "offline_ktn_teacher",
            "latency_ms": 14.5,
            "host_mode": self._state["config"]["host_mode"],
            "aigc_badge": self._state["config"]["host_mode"] == "full_ai",
        }

    async def _broadcast(self, frame: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        raw = json.dumps(frame, ensure_ascii=False)
        for ws in list(self._clients):
            try:
                await ws.send_text(raw)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self._clients.discard(ws)

    def _build_app(self) -> Starlette:
        server_ref = self

        async def index_page(request: Request) -> Response:
            return HTMLResponse(MOCK_STAGE_HTML)

        async def get_health(request: Request) -> Response:
            if request.query_params.get("fault") == "broken_schema":
                return JSONResponse({"ok": "not-a-bool", "missing_fields": True})
            return JSONResponse(
                {
                    "ok": True,
                    "ai_engine": "offline_ktn_teacher",
                    "ollama_available": False,
                    "tts_engine": "offline_pcm_wav",
                    "tiktok_adapter_available": False,
                    "version": "mock-contract-1.0.0",
                }
            )

        async def get_state(request: Request) -> Response:
            with server_ref._lock:
                return JSONResponse(copy.deepcopy(server_ref._state))

        async def post_mode(request: Request) -> Response:
            body = await request.json()
            allowed_host = {"semi_ai", "full_ai"}
            allowed_aud = {"parent", "adult"}
            allowed_src = {"simulator", "tiktok_live"}
            allowed_tts = {"offline", "edge"}
            with server_ref._lock:
                cfg = copy.deepcopy(server_ref._state["config"])
                if "host_mode" in body:
                    if body["host_mode"] not in allowed_host:
                        return JSONResponse({"detail": "Invalid host_mode"}, status_code=422)
                    cfg["host_mode"] = body["host_mode"]
                if "audience_mode" in body:
                    if body["audience_mode"] not in allowed_aud:
                        return JSONResponse({"detail": "Invalid audience_mode"}, status_code=422)
                    cfg["audience_mode"] = body["audience_mode"]
                if "source_mode" in body:
                    if body["source_mode"] not in allowed_src:
                        return JSONResponse({"detail": "Invalid source_mode"}, status_code=422)
                    cfg["source_mode"] = body["source_mode"]
                if "tts_mode" in body:
                    if body["tts_mode"] not in allowed_tts:
                        return JSONResponse({"detail": "Invalid tts_mode"}, status_code=422)
                    cfg["tts_mode"] = body["tts_mode"]
                if "auto_moderate" in body:
                    if not isinstance(body["auto_moderate"], bool):
                        return JSONResponse({"detail": "Invalid auto_moderate"}, status_code=422)
                    cfg["auto_moderate"] = body["auto_moderate"]
                server_ref._state["config"] = cfg
            await server_ref._broadcast({"type": "mode_changed", "config": cfg})
            return JSONResponse({"ok": True, "config": cfg})

        async def _process_single_event(body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
            ev_type = body.get("type")
            if ev_type not in {"comment", "gift", "like", "follow", "join"}:
                return 422, {"detail": f"Unsupported event type: {ev_type!r}"}
            user = (body.get("user") or "").strip()
            if not user:
                return 422, {"detail": "user is required"}

            text = body.get("text")
            if ev_type == "comment":
                if text is None or not str(text).strip():
                    return 422, {"detail": "Empty comment is not allowed"}
                text = str(text).strip()[:500]
            elif ev_type == "gift":
                gift_count = body.get("gift_count", 1)
                if not isinstance(gift_count, int) or gift_count <= 0:
                    return 422, {"detail": "gift_count must be positive integer"}

            frames_to_send: list[dict[str, Any]] = []
            with server_ref._lock:
                metrics = server_ref._state["metrics"]
                safety_status = "clean"
                reason = None
                is_rate_limited = False

                if ev_type == "comment" and text is not None:
                    metrics["comments_total"] += 1
                    metrics["comments_per_min"] = round(float(metrics["comments_total"]) * 1.5, 2)
                    now = time.monotonic()
                    key = f"{user}::{text}"
                    hist = [t for t in server_ref._recent_comment_times.get(key, []) if now - t < 5.0]
                    if len(hist) >= 1:
                        is_rate_limited = True
                    hist.append(now)
                    server_ref._recent_comment_times[key] = hist

                    if REDIRECT_TRAFFIC_RE.search(text):
                        safety_status = "blocked"
                        reason = "redirecting_traffic_zalo_qr"
                        metrics["blocked_count"] += 1
                    elif PROFANITY_RE.search(text):
                        safety_status = "blocked"
                        reason = "profanity_filtered"
                        metrics["blocked_count"] += 1
                    elif MINOR_RE.search(text):
                        safety_status = "kid_screened"
                        reason = "minor_under_18_screened"
                        metrics["kids_screened"] += 1
                elif ev_type == "gift":
                    gc = body.get("gift_count", 1)
                    metrics["gifts"] += 1
                    metrics["gift_diamonds"] += gc * 10
                elif ev_type == "like":
                    metrics["likes"] += 1
                elif ev_type == "join":
                    metrics["viewers"] += 1
                    if metrics["viewers"] > metrics["peak_viewers"]:
                        metrics["peak_viewers"] = metrics["viewers"]

                ev_obj = {
                    "id": f"ev_{uuid.uuid4().hex[:8]}",
                    "ts": time.time(),
                    "type": ev_type,
                    "user": user,
                    "text": text,
                    "gift_name": body.get("gift_name"),
                    "gift_count": body.get("gift_count"),
                    "badge": body.get("badge"),
                    "safety_status": safety_status,
                    "reason": reason,
                }
                server_ref._state["recent_events"].append(ev_obj)
                server_ref._state["recent_events"] = server_ref._state["recent_events"][-50:]
                frames_to_send.append({"type": "event", "event": ev_obj})

                if ev_type == "comment" and safety_status == "clean" and not is_rate_limited:
                    cfg = server_ref._state["config"]
                    if cfg["host_mode"] == "semi_ai" and not cfg["auto_moderate"]:
                        reply = server_ref._create_reply_record(user, text or "", ev_obj["id"])
                        mod_item = {
                            "id": f"mod_{uuid.uuid4().hex[:8]}",
                            "ts": time.time(),
                            "user": user,
                            "text": text or "",
                            "proposed_reply": reply["text"],
                            "pinyin_card": reply["card"],
                            "audience_match": cfg["audience_mode"],
                            "_prepared_reply": reply,
                        }
                        server_ref._state["moderation_queue"].append(mod_item)
                        public_mod = {k: v for k, v in mod_item.items() if not k.startswith("_")}
                        frames_to_send.append({"type": "moderation_pending", "item": public_mod})
                    else:
                        now_mono = time.monotonic()
                        if (
                            server_ref.global_reply_cooldown_sec <= 0
                            or (now_mono - server_ref._last_global_reply_ts) >= server_ref.global_reply_cooldown_sec
                        ):
                            server_ref._last_global_reply_ts = now_mono
                            reply = server_ref._create_reply_record(user, text or "", ev_obj["id"])
                            server_ref._state["active_card"] = reply["card"]
                            server_ref._state["ai_replies"].append(reply)
                            metrics["ai_replies_count"] += 1
                            frames_to_send.append({"type": "ai_reply", "reply": reply})

                frames_to_send.append({"type": "metrics", "metrics": copy.deepcopy(metrics)})

            for fr in frames_to_send:
                await server_ref._broadcast(fr)
            return 200, {"ok": True, "event": ev_obj}

        async def post_simulate(request: Request) -> Response:
            body = await request.json()
            if body.get("type") == "scenario":
                events = body.get("events") or [
                    {"type": "join", "user": "Mẹ Bé Na"},
                    {"type": "like", "user": "Mẹ Bé Na"},
                    {"type": "gift", "user": "Ba Bé Tôm", "gift_name": "Hoa hồng", "gift_count": 2},
                    {"type": "comment", "user": "Mẹ Bé Na", "text": "Cô ơi chữ 你好 đọc thanh 3 thế nào ạ?"},
                    {"type": "comment", "user": "Nick Ẩn", "text": "Nhắn Zalo 0912345678 mua ngoài"},
                    {"type": "comment", "user": "Bé 11", "text": "Em 11 tuổi vào học miễn phí được không ạ?"},
                ]
                results = []
                for ev in events:
                    code, res = await _process_single_event(ev)
                    results.append({"status": code, "result": res})
                return JSONResponse({"ok": True, "processed": len(results), "results": results})
            code, res = await _process_single_event(body)
            return JSONResponse(res, status_code=code)

        async def post_moderation_decision(request: Request) -> Response:
            mod_id = request.path_params["item_id"]
            body = await request.json()
            action = body.get("action")
            if action not in {"approve", "reject"}:
                return JSONResponse({"detail": "Invalid action"}, status_code=422)
            frames_to_send: list[dict[str, Any]] = []
            with server_ref._lock:
                q = server_ref._state["moderation_queue"]
                idx = next((i for i, it in enumerate(q) if it["id"] == mod_id), None)
                if idx is None:
                    return JSONResponse({"detail": "Moderation item not found"}, status_code=404)
                item = q.pop(idx)
                if action == "approve":
                    reply = item.get("_prepared_reply") or server_ref._create_reply_record(
                        item["user"], item["text"], item["id"]
                    )
                    server_ref._state["active_card"] = reply["card"]
                    server_ref._state["ai_replies"].append(reply)
                    server_ref._state["metrics"]["ai_replies_count"] += 1
                    frames_to_send.append({"type": "ai_reply", "reply": reply})
                frames_to_send.append(
                    {"type": "metrics", "metrics": copy.deepcopy(server_ref._state["metrics"])}
                )
            for fr in frames_to_send:
                await server_ref._broadcast(fr)
            return JSONResponse({"ok": True, "action": action, "id": mod_id})

        async def post_lead_preview(request: Request) -> Response:
            body = await request.json()
            name = (body.get("name") or "").strip()
            phone = (body.get("phone") or "").strip()
            child_age = str(body.get("childAge") or "").strip()
            source = (body.get("source") or "tiktok-live").strip()
            summary = (body.get("summary") or "").strip()
            if not name:
                return JSONResponse({"detail": "Vui lòng nhập họ tên."}, status_code=422)
            if not VN_PHONE_REGEX.match(phone):
                return JSONResponse(
                    {"detail": "Số điện thoại Việt Nam không hợp lệ (ví dụ: 0912345678 hoặc +84912345678)."},
                    status_code=422,
                )
            with server_ref._lock:
                lead = {
                    "id": f"lead_{uuid.uuid4().hex[:8]}",
                    "name": name,
                    "phone": phone,
                    "childAge": child_age,
                    "source": source,
                    "summary": summary,
                    "age_note": "Hẹn bé tròn 5 tuổi vào lớp chính" if "4" == child_age or "4 tuổi" in child_age.lower() else None,
                }
                server_ref._leads.append(lead)
                server_ref._state["metrics"]["leads_captured"] += 1
                metrics_copy = copy.deepcopy(server_ref._state["metrics"])
            await server_ref._broadcast({"type": "metrics", "metrics": metrics_copy})
            return JSONResponse(
                {
                    "ok": True,
                    "lead": lead,
                    "target_endpoint": "/api/ktn/leads",
                    "mode": "local_preview",
                }
            )

        async def get_tts_audio(request: Request) -> Response:
            filename = request.path_params["filename"]
            if ".." in filename or "/" in filename or "\\" in filename:
                return JSONResponse({"detail": "Invalid filename"}, status_code=400)
            audio = server_ref._audio_files.get(filename)
            if not audio:
                return JSONResponse({"detail": "Audio clip not found"}, status_code=404)
            return Response(content=audio, media_type="audio/wav")

        async def ws_live(websocket: WebSocket) -> None:
            await websocket.accept()
            server_ref._clients.add(websocket)
            with server_ref._lock:
                snap = copy.deepcopy(server_ref._state)
                for m in snap["moderation_queue"]:
                    m.pop("_prepared_reply", None)
            await websocket.send_text(json.dumps({"type": "snapshot", "data": snap}, ensure_ascii=False))
            try:
                while True:
                    await websocket.receive_text()
            except WebSocketDisconnect:
                server_ref._clients.discard(websocket)
            except Exception:
                server_ref._clients.discard(websocket)

        app = Starlette(
            routes=[
                Route("/", index_page, methods=["GET"]),
                Route("/api/health", get_health, methods=["GET"]),
                Route("/api/state", get_state, methods=["GET"]),
                Route("/api/mode", post_mode, methods=["POST"]),
                Route("/api/simulate", post_simulate, methods=["POST"]),
                Route("/api/moderation/{item_id}/decision", post_moderation_decision, methods=["POST"]),
                Route("/api/lead-preview", post_lead_preview, methods=["POST"]),
                Route("/api/tts/audio/{filename:path}", get_tts_audio, methods=["GET"]),
                WebSocketRoute("/ws/live", ws_live),
            ]
        )
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_methods=["*"],
            allow_headers=["*"],
        )
        return app

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    @property
    def ws_url(self) -> str:
        return f"ws://127.0.0.1:{self.port}/ws/live"

    def start(self) -> "MockLiveServer":
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.bind(("127.0.0.1", 0))
        self.port = sock.getsockname()[1]
        sock.close()

        app = self._build_app()
        config = uvicorn.Config(app, host="127.0.0.1", port=self.port, log_level="warning")
        self._server = uvicorn.Server(config)

        def _run() -> None:
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            self._loop = loop
            loop.run_until_complete(self._server.serve())

        self._thread = threading.Thread(target=_run, daemon=True)
        self._thread.start()

        # Wait until listening
        deadline = time.monotonic() + 10.0
        while time.monotonic() < deadline:
            try:
                with socket.create_connection(("127.0.0.1", self.port), timeout=0.25):
                    return self
            except OSError:
                time.sleep(0.05)
        raise RuntimeError(f"MockLiveServer failed to bind port {self.port} within 10s")

    def stop(self) -> None:
        if self._server is not None:
            self._server.should_exit = True
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=5.0)

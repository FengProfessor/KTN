import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type { FullState, HealthStatus } from "../types/live";

function createInitialState(): FullState {
  return {
    config: {
      host_mode: "semi_ai",
      audience_mode: "parent",
      source_mode: "simulator",
      auto_moderate: false,
      tts_mode: "offline",
      tiktok_username: null,
      tiktok_status: "idle",
    },
    metrics: {
      viewers: 24,
      peak_viewers: 24,
      comments_total: 0,
      comments_per_min: 0,
      likes: 0,
      gifts: 0,
      gift_diamonds: 0,
      leads_captured: 0,
      kids_screened: 0,
      blocked_count: 0,
      ai_replies_count: 0,
    },
    moderation_queue: [
      {
        id: "mod-1",
        ts: "2026-11-28T10:00:00Z",
        trigger_event_id: "ev-1",
        user: "Mẹ Lan",
        text: "Chữ 好 gồm bộ gì ạ?",
        proposed_reply: "Chữ 好 gồm bộ Nữ (女) và bộ Tử (子), đọc là hǎo ạ.",
        hanzi: "好",
        pinyin: "hǎo",
        pinyin_card: {
          type: "radical",
          title: "Chiết tự",
          hanzi: "好",
          pinyin: "hǎo",
          meaning: "Bộ Nữ + Bộ Tử",
          tip: "Học thử 7 ngày",
        },
        audience_match: "parent",
        engine_used: "offline_ktn",
        latency_ms: 12,
      },
    ],
    recent_events: [
      {
        id: "ev-1",
        ts: "2026-11-28T10:00:00Z",
        type: "comment",
        user: "Mẹ Lan",
        text: "Chữ 好 gồm bộ gì ạ?",
        safety_status: "clean",
      },
      {
        id: "ev-blocked",
        ts: "2026-11-28T10:00:01Z",
        type: "comment",
        user: "Spam",
        text: "Nhắn Zalo 0912345678",
        safety_status: "blocked",
        reason: "contact_or_traffic_redirect",
      },
    ],
    ai_replies: [],
    active_card: null,
  };
}

const HEALTH: HealthStatus = {
  ok: true,
  ai_engine: "offline_ktn",
  ollama_available: false,
  tts_engine: "synthetic_fallback",
  tiktok_adapter_available: false,
  version: "0.1.0",
};

describe("KTN 9:16 Live Stage & Operator Deck", () => {
  beforeEach(() => {
    const state = createInitialState();

    vi.stubGlobal(
      "WebSocket",
      class MockWebSocket {
        onopen: (() => void) | null = null;
        onmessage: ((ev: { data: string }) => void) | null = null;
        onclose: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor() {
          setTimeout(() => {
            this.onopen?.();
            this.onmessage?.({ data: JSON.stringify({ type: "snapshot", data: state }) });
          }, 0);
        }
        close() {}
      }
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/state")) {
          return new Response(JSON.stringify(state), { status: 200 });
        }
        if (url.endsWith("/api/health")) {
          return new Response(JSON.stringify(HEALTH), { status: 200 });
        }
        if (url.endsWith("/api/mode") && init?.method === "POST") {
          const patch = JSON.parse(String(init.body || "{}"));
          state.config = { ...state.config, ...patch };
          return new Response(JSON.stringify({ ok: true, config: state.config }), { status: 200 });
        }
        if (url.endsWith("/api/moderation/mod-1/decision") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              ok: true,
              id: "mod-1",
              action: "approve",
              reply: {
                id: "rep-1",
                ts: "2026-11-28T10:00:02Z",
                trigger_event_id: "ev-1",
                user: "Mẹ Lan",
                text: "Chữ 好 gồm bộ Nữ (女) và bộ Tử (子), đọc là hǎo ạ.",
                hanzi: "好",
                pinyin: "hǎo",
                card: state.moderation_queue[0].pinyin_card,
                audio_url: null,
                envelope: [0.3, 0.7, 0.2],
                engine_used: "offline_ktn",
                latency_ms: 10,
                host_mode: "semi_ai",
                aigc_badge: false,
              },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith("/api/lead-preview") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              ok: true,
              target_endpoint: "/api/ktn/leads",
              mode: "local_preview",
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders 9:16 stage with zero viewer jargon and hides blocked events on viewer chat", async () => {
    render(<App />);
    const stage = await screen.findByTestId("live-stage");
    expect(stage).toHaveAttribute("aria-label", "Sân khấu trực tiếp 9:16");
    expect(screen.getByTestId("mascot-cohost")).toBeInTheDocument();
    expect(screen.queryByTestId("aigc-badge")).not.toBeInTheDocument();

    const chatHud = screen.getByTestId("bottom-chat-hud");
    expect(chatHud.textContent).toContain("Chữ 好 gồm bộ gì ạ?");
    expect(chatHud.textContent).not.toContain("Zalo");
    expect(stage.textContent).not.toMatch(/\b(SKU|LMS|CRM|API|CTA|KPI|CSV|WebSocket)\b/i);
  });

  it("toggles between Semi-AI (AIGC hidden) and Full-AI (AIGC badge visible) and switches audience", async () => {
    render(<App />);
    fireEvent.click(await screen.findByTestId("mode-full-ai"));
    await waitFor(() => {
      expect(screen.getByTestId("aigc-badge")).toBeInTheDocument();
      expect(screen.queryByTestId("mascot-cohost")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("aud-adult"));
    await waitFor(() => {
      expect(screen.getByTestId("stage-audience-label")).toHaveTextContent("Người lớn 1 kèm 1");
    });
  });

  it("validates VN phone and submits lead via Web-only drawer", async () => {
    render(<App />);
    fireEvent.click(await screen.findByTestId("lead-drawer-trigger"));
    const drawer = screen.getByTestId("lead-drawer");
    expect(drawer.textContent).not.toMatch(/Zalo\s*OA|Messenger/i);

    fireEvent.change(screen.getByLabelText(/Họ tên/i), { target: { value: "Nguyễn Thu Hương" } });
    fireEvent.change(screen.getByLabelText(/Số điện thoại/i), { target: { value: "12345" } });
    fireEvent.click(screen.getByTestId("lead-submit-btn"));

    expect(screen.getByTestId("lead-feedback")).toHaveTextContent(/không hợp lệ|Việt Nam/i);

    fireEvent.change(screen.getByLabelText(/Số điện thoại/i), { target: { value: "0912345678" } });
    fireEvent.click(screen.getByTestId("lead-submit-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("lead-feedback")).toHaveTextContent(/5–15 phút/i);
    });
  });

  it("approves a Semi-AI moderation item and renders reply on stage", async () => {
    render(<App />);
    const approveBtn = await screen.findByTestId("mod-approve-mod-1");
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("mod-approve-mod-1")).not.toBeInTheDocument();
      expect(screen.getByTestId("ai-reply-bubble")).toHaveTextContent(/Nữ.*Tử/);
    });
  });

  it("deduplicates rapid double-clicks on moderation buttons and disables them while in-flight", async () => {
    const state = createInitialState();
    let decisionCalls = 0;
    let resolveDecision!: (res: Response) => void;
    const pendingDecision = new Promise<Response>((resolve) => {
      resolveDecision = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/state")) {
          return new Response(JSON.stringify(state), { status: 200 });
        }
        if (url.endsWith("/api/health")) {
          return new Response(JSON.stringify(HEALTH), { status: 200 });
        }
        if (url.endsWith("/api/moderation/mod-1/decision") && init?.method === "POST") {
          decisionCalls += 1;
          return pendingDecision;
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    const approveBtn = await screen.findByTestId("mod-approve-mod-1");
    const rejectBtn = screen.getByTestId("mod-reject-mod-1");

    // Rapid synchronous double-click + cross-click while in-flight
    fireEvent.click(approveBtn);
    fireEvent.click(approveBtn);
    fireEvent.click(rejectBtn);

    expect(decisionCalls).toBe(1);
    await waitFor(() => {
      expect(screen.getByTestId("mod-approve-mod-1")).toBeDisabled();
      expect(screen.getByTestId("mod-reject-mod-1")).toBeDisabled();
    });

    resolveDecision(
      new Response(
        JSON.stringify({
          ok: true,
          id: "mod-1",
          action: "approve",
          reply: {
            id: "rep-1",
            ts: "2026-11-28T10:00:02Z",
            trigger_event_id: "ev-1",
            user: "Mẹ Lan",
            text: "Chữ 好 gồm bộ Nữ (女) và bộ Tử (子), đọc là hǎo ạ.",
            hanzi: "好",
            pinyin: "hǎo",
            card: state.moderation_queue[0].pinyin_card,
            audio_url: null,
            envelope: [0.3, 0.7, 0.2],
            engine_used: "offline_ktn",
            latency_ms: 10,
            host_mode: "semi_ai",
            aigc_badge: false,
          },
        }),
        { status: 200 }
      )
    );

    await waitFor(() => {
      expect(screen.queryByTestId("mod-approve-mod-1")).not.toBeInTheDocument();
      expect(screen.getByTestId("ai-reply-bubble")).toHaveTextContent(/Nữ.*Tử/);
    });
    expect(decisionCalls).toBe(1);
  });

  it("evicts stale moderation item when backend returns 404 and deduplicates reject double-clicks", async () => {
    const state = createInitialState();
    let rejectCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/state")) {
          return new Response(JSON.stringify(state), { status: 200 });
        }
        if (url.endsWith("/api/health")) {
          return new Response(JSON.stringify(HEALTH), { status: 200 });
        }
        if (url.endsWith("/api/moderation/mod-1/decision") && init?.method === "POST") {
          rejectCalls += 1;
          return new Response(JSON.stringify({ ok: false, message: "Not found" }), { status: 404 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    const rejectBtn = await screen.findByTestId("mod-reject-mod-1");
    fireEvent.click(rejectBtn);
    fireEvent.click(rejectBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("mod-reject-mod-1")).not.toBeInTheDocument();
    });
    expect(rejectCalls).toBe(1);
  });

  it("syncs LeadDrawer childAge with audienceMode until user manually changes selection", async () => {
    render(<App />);
    fireEvent.click(await screen.findByTestId("lead-drawer-trigger"));
    const ageSelect = screen.getByLabelText(/Nhóm học viên/i) as HTMLSelectElement;
    expect(ageSelect.value).toBe("Tiểu học (7–11 tuổi)");

    fireEvent.click(screen.getByTestId("aud-adult"));
    await waitFor(() => {
      expect(ageSelect.value).toBe("Người đi làm (1 kèm 1)");
    });

    fireEvent.change(ageSelect, { target: { value: "Mầm non (5–6 tuổi)" } });
    expect(ageSelect.value).toBe("Mầm non (5–6 tuổi)");

    fireEvent.click(screen.getByTestId("aud-parent"));
    await waitFor(() => {
      expect(screen.getByTestId("stage-audience-label")).toHaveTextContent(/Phụ huynh/);
    });
    expect(ageSelect.value).toBe("Mầm non (5–6 tuổi)");
  });

  it("serializes /api/simulate behind in-flight /api/mode updates", async () => {
    const state = createInitialState();
    const callOrder: string[] = [];
    let resolveMode!: (res: Response) => void;
    const pendingMode = new Promise<Response>((resolve) => {
      resolveMode = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/state")) {
          return new Response(JSON.stringify(state), { status: 200 });
        }
        if (url.endsWith("/api/health")) {
          return new Response(JSON.stringify(HEALTH), { status: 200 });
        }
        if (url.endsWith("/api/mode") && init?.method === "POST") {
          callOrder.push("mode:start");
          const res = await pendingMode;
          callOrder.push("mode:end");
          return res;
        }
        if (url.endsWith("/api/simulate") && init?.method === "POST") {
          callOrder.push("simulate");
          return new Response(JSON.stringify({ ok: true, accepted: 1, events: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    const fullAiBtn = await screen.findByTestId("mode-full-ai");
    fireEvent.click(fullAiBtn);

    fireEvent.change(screen.getByTestId("sim-comment-input"), {
      target: { value: "Gói 1 kèm 1 giá bao nhiêu?" },
    });
    fireEvent.click(screen.getByTestId("sim-send-btn"));

    // /api/simulate must not fire before /api/mode resolves
    await waitFor(() => {
      expect(callOrder).toEqual(["mode:start"]);
    });

    state.config.host_mode = "full_ai";
    resolveMode(new Response(JSON.stringify({ ok: true, config: state.config }), { status: 200 }));

    await waitFor(() => {
      expect(callOrder).toEqual(["mode:start", "mode:end", "simulate"]);
    });
  });

  it("LeadDrawer accepts VN phones with Unicode dashes, strips dashes, and sends clean digits to /api/lead-preview", async () => {
    const state = createInitialState();
    const submittedPhones: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/state")) {
          return new Response(JSON.stringify(state), { status: 200 });
        }
        if (url.endsWith("/api/health")) {
          return new Response(JSON.stringify(HEALTH), { status: 200 });
        }
        if (url.endsWith("/api/lead-preview") && init?.method === "POST") {
          const body = JSON.parse(String(init.body || "{}")) as { phone: string };
          submittedPhones.push(body.phone);
          return new Response(
            JSON.stringify({ ok: true, target_endpoint: "/api/ktn/leads", mode: "local_preview" }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    fireEvent.click(await screen.findByTestId("lead-drawer-trigger"));

    for (const [rawPhone, expectedClean] of [
      ["0912\u2013345\u2014678", "0912345678"],
      ["+84\u2212351\u2011234\u2010567", "+84351234567"],
    ]) {
      fireEvent.change(screen.getByLabelText(/Họ tên/i), { target: { value: "Nguyễn Thu Hương" } });
      fireEvent.change(screen.getByLabelText(/Số điện thoại/i), { target: { value: rawPhone } });
      fireEvent.click(screen.getByTestId("lead-submit-btn"));
      await waitFor(() => {
        expect(submittedPhones).toContain(expectedClean);
      });
    }
    expect(submittedPhones).toEqual(["0912345678", "+84351234567"]);
  });

  it("deduplicates playReplyWithEnvelope by reply.id across REST approve and WS ai_reply broadcast", async () => {
    const state = createInitialState();
    type WsHandle = { onmessage: ((ev: { data: string }) => void) | null };
    const wsHandles: WsHandle[] = [];
    const audioSpy = vi.fn();

    class MockAudio {
      paused = false;
      ended = false;
      currentTime = 0;
      src: string;
      constructor(src: string) {
        this.src = src;
        audioSpy(src);
      }
      play() {
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
      }
    }

    vi.stubGlobal("Audio", MockAudio);
    vi.stubGlobal(
      "WebSocket",
      class MockWebSocket {
        onopen: (() => void) | null = null;
        onmessage: ((ev: { data: string }) => void) | null = null;
        onclose: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor() {
          wsHandles.push(this);
          setTimeout(() => {
            this.onopen?.();
            this.onmessage?.({ data: JSON.stringify({ type: "snapshot", data: state }) });
          }, 0);
        }
        close() {}
      }
    );

    const sharedReply = {
      id: "rep-dedup-1",
      ts: "2026-11-28T10:00:02Z",
      trigger_event_id: "ev-1",
      user: "Mẹ Lan",
      text: "Chữ 好 gồm bộ Nữ (女) và bộ Tử (子), đọc là hǎo ạ.",
      hanzi: "好",
      pinyin: "hǎo",
      card: state.moderation_queue[0].pinyin_card,
      audio_url: "/api/tts/audio/dedup-test.wav",
      envelope: [0.3, 0.7, 0.2],
      engine_used: "offline_ktn",
      latency_ms: 10,
      host_mode: "semi_ai" as const,
      aigc_badge: false,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/state")) {
          return new Response(JSON.stringify(state), { status: 200 });
        }
        if (url.endsWith("/api/health")) {
          return new Response(JSON.stringify(HEALTH), { status: 200 });
        }
        if (url.endsWith("/api/moderation/mod-1/decision") && init?.method === "POST") {
          return new Response(
            JSON.stringify({ ok: true, id: "mod-1", action: "approve", reply: sharedReply }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    const approveBtn = await screen.findByTestId("mod-approve-mod-1");
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(audioSpy).toHaveBeenCalledTimes(1);
    });

    // Simulate WS ai_reply broadcast arriving with the exact same reply.id
    wsHandles[0]?.onmessage?.({
      data: JSON.stringify({ type: "ai_reply", reply: sharedReply }),
    });

    await waitFor(() => {
      expect(screen.getByTestId("ai-reply-bubble")).toHaveTextContent(/Nữ.*Tử/);
    });
    expect(audioSpy).toHaveBeenCalledTimes(1);
  });

  it("rolls back optimistic config and hides aigc-badge when /api/mode fails with HTTP 500 or network error", async () => {
    const state = createInitialState();
    let failWithNetwork = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/state")) {
          return new Response(JSON.stringify(state), { status: 200 });
        }
        if (url.endsWith("/api/health")) {
          return new Response(JSON.stringify(HEALTH), { status: 200 });
        }
        if (url.endsWith("/api/mode") && init?.method === "POST") {
          if (failWithNetwork) {
            throw new Error("Network failure");
          }
          return new Response(JSON.stringify({ ok: false, message: "Server error" }), {
            status: 500,
          });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    const fullAiBtn = await screen.findByTestId("mode-full-ai");
    expect(screen.queryByTestId("aigc-badge")).not.toBeInTheDocument();

    // HTTP 500 failure rolls back
    fireEvent.click(fullAiBtn);
    await waitFor(() => {
      expect(screen.queryByTestId("aigc-badge")).not.toBeInTheDocument();
      expect(screen.getByTestId("mascot-cohost")).toBeInTheDocument();
    });

    // Network rejection failure rolls back
    failWithNetwork = true;
    fireEvent.click(fullAiBtn);
    await waitFor(() => {
      expect(screen.queryByTestId("aigc-badge")).not.toBeInTheDocument();
      expect(screen.getByTestId("mascot-cohost")).toBeInTheDocument();
    });
  });

  it("blocks invisible-only comment and lead name submissions and syncs tiktokUsername from snapshot", async () => {
    const state = createInitialState();
    state.config.source_mode = "tiktok_live";
    state.config.tiktok_username = "@khongtunhi_live";
    let simulateCalls = 0;
    let leadCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/state")) {
          return new Response(JSON.stringify(state), { status: 200 });
        }
        if (url.endsWith("/api/health")) {
          return new Response(JSON.stringify(HEALTH), { status: 200 });
        }
        if (url.endsWith("/api/simulate") && init?.method === "POST") {
          simulateCalls += 1;
          return new Response(JSON.stringify({ ok: true, accepted: 1, events: [] }), { status: 200 });
        }
        if (url.endsWith("/api/lead-preview") && init?.method === "POST") {
          leadCalls += 1;
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    const tiktokInput = await screen.findByLabelText("TikTok username");
    await waitFor(() => {
      expect(tiktokInput).toHaveValue("@khongtunhi_live");
    });

    const commentInput = screen.getByTestId("sim-comment-input");
    for (const inv of ["\u200b\ufeff", "\u3164", "\u00ad\u034f\u2800", "\x00", "\x07", "\u0301", "\u0336"]) {
      fireEvent.change(commentInput, { target: { value: inv } });
      fireEvent.click(screen.getByTestId("sim-send-btn"));
    }
    expect(simulateCalls).toBe(0);

    // Valid Vietnamese precomposed & NFD accented comments ARE accepted
    for (const validText of ["Bé nhà mình 7 tuổi", "Nguye\u0302\u0303n Thu Hu\u031Bo\u031Bng"]) {
      fireEvent.change(commentInput, { target: { value: validText } });
      fireEvent.click(screen.getByTestId("sim-send-btn"));
    }
    await waitFor(() => {
      expect(simulateCalls).toBe(2);
    });

    fireEvent.click(screen.getByTestId("lead-drawer-trigger"));
    for (const badName of ["\u200b\ufeff", "\x00", "\u0301", "\u0336"]) {
      fireEvent.change(screen.getByLabelText(/Họ tên/i), { target: { value: badName } });
      fireEvent.change(screen.getByLabelText(/Số điện thoại/i), { target: { value: "0912345678" } });
      fireEvent.click(screen.getByTestId("lead-submit-btn"));
      expect(leadCalls).toBe(0);
      expect(screen.getByTestId("lead-feedback")).toHaveTextContent(/không hợp lệ|thiếu họ tên/i);
    }

    fireEvent.change(screen.getByLabelText(/Họ tên/i), {
      target: { value: "Nguye\u0302\u0303n Thu Hu\u031Bo\u031Bng" },
    });
    fireEvent.change(screen.getByLabelText(/Số điện thoại/i), { target: { value: "0912345678" } });
    fireEvent.click(screen.getByTestId("lead-submit-btn"));
    await waitFor(() => {
      expect(leadCalls).toBe(1);
    });
  });

  it("switches to Radical Game Arena mode, shows A/B/C/D options, heart leaderboard, and reveal card", async () => {
    const state = createInitialState();
    const mockGame = {
      active: true,
      phase: "open",
      round_number: 1,
      round_index: 0,
      total_puzzles: 12,
      puzzle: {
        id: "rad_hao",
        left_radical: "女",
        left_label: "Người mẹ",
        right_radical: "子",
        right_label: "Em bé",
        answer_key: "A",
        options: [
          { key: "A", hanzi: "好", pinyin: "hǎo", meaning: "Tốt đẹp" },
          { key: "B", hanzi: "安", pinyin: "ān", meaning: "Bình an" },
          { key: "C", hanzi: "明", pinyin: "míng", meaning: "Sáng sủa" },
          { key: "D", hanzi: "字", pinyin: "zì", meaning: "Chữ viết" },
        ],
        result_hanzi: "好",
        result_pinyin: "hǎo",
        result_meaning: "Tốt đẹp · Hay",
        mechanism_story: "Người mẹ (女) ôm em bé (子) ghép thành chữ 好.",
        audience: "parent",
      },
      vote_counts: { A: 3, B: 1, C: 0, D: 0 },
      vote_percents: { A: 75, B: 25, C: 0, D: 0 },
      total_votes: 4,
      room_hearts: 3100,
      heart_goal: 3000,
      heart_progress_pct: 100,
      min_user_hearts_for_reward: 100,
      reward_unlocked: true,
      leaderboard: [
        { user: "Mẹ Bé An", hearts: 1200, correct_count: 1, score: 1300, qualified_reward: true },
      ],
      recent_winners: [
        { user: "Mẹ Bé An", hearts: 1200, correct_count: 1, qualified_reward: true },
      ],
      last_heart_burst: null,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/state")) {
          return new Response(JSON.stringify(state), { status: 200 });
        }
        if (url.endsWith("/api/health")) {
          return new Response(JSON.stringify(HEALTH), { status: 200 });
        }
        if (url.endsWith("/api/game/state")) {
          return new Response(JSON.stringify(mockGame), { status: 200 });
        }
        if (url.endsWith("/api/game/action") && init?.method === "POST") {
          const body = JSON.parse(String(init.body || "{}"));
          if (body.action === "reveal") {
            mockGame.phase = "revealed";
          }
          return new Response(JSON.stringify({ ok: true, game: { ...mockGame } }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    fireEvent.click(await screen.findByTestId("tab-game-mode"));
    const gameStage = await screen.findByTestId("game-stage");
    expect(gameStage).toBeInTheDocument();
    expect(await screen.findByTestId("abcd-vote-grid")).toBeInTheDocument();
    expect(screen.getByTestId("heart-leaderboard")).toHaveTextContent("Mẹ Bé An");

    fireEvent.click(screen.getByTestId("game-reveal-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("reveal-card")).toHaveTextContent(/hǎo/);
    });
  });
});

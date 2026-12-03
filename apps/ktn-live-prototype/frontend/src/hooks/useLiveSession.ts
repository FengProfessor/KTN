import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AiReply,
  ConfigState,
  FullState,
  HealthStatus,
  LeadPreviewPayload,
  LiveEvent,
  MetricsState,
  ModeUpdatePayload,
  ModerationItem,
  PinyinCard,
  SimulatePayload,
  WsFrame,
} from "../types/live";

const DEFAULT_CONFIG: ConfigState = {
  host_mode: "semi_ai",
  audience_mode: "parent",
  source_mode: "simulator",
  auto_moderate: false,
  tts_mode: "offline",
  tiktok_username: null,
  tiktok_status: "idle",
};

const DEFAULT_METRICS: MetricsState = {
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
};

function appendDedup<T extends { id: string }>(list: T[], item: T, cap: number): T[] {
  if (list.some((existing) => existing.id === item.id)) {
    return list;
  }
  const next = [...list, item];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

export interface LeadSubmitResult {
  ok: boolean;
  message: string;
}

export function useLiveSession() {
  const [config, setConfig] = useState<ConfigState>(DEFAULT_CONFIG);
  const [metrics, setMetrics] = useState<MetricsState>(DEFAULT_METRICS);
  const [moderationQueue, setModerationQueue] = useState<ModerationItem[]>([]);
  const [recentEvents, setRecentEvents] = useState<LiveEvent[]>([]);
  const [aiReplies, setAiReplies] = useState<AiReply[]>([]);
  const [activeCard, setActiveCard] = useState<PinyinCard | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mouthLevel, setMouthLevel] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [pendingModIds, setPendingModIds] = useState<Record<string, boolean>>({});

  const modeSeqRef = useRef(0);
  const activeModeSeqRef = useRef(0);
  const confirmedConfigRef = useRef<ConfigState>(DEFAULT_CONFIG);
  const modeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingModIdsRef = useRef<Set<string>>(new Set());
  const playedReplyIdsRef = useRef<Set<string>>(new Set());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const envelopeTimerRef = useRef<number | null>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const wsConnectedRef = useRef(wsConnected);
  wsConnectedRef.current = wsConnected;

  const stopSpeechAnimation = useCallback(() => {
    if (envelopeTimerRef.current !== null) {
      window.clearInterval(envelopeTimerRef.current);
      envelopeTimerRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
      } catch {
        // Ignore audio pause errors
      }
      audioRef.current = null;
    }
    setMouthLevel(0);
    setIsSpeaking(false);
  }, []);

  const playReplyWithEnvelope = useCallback(
    (reply: AiReply) => {
      if (reply.id) {
        if (playedReplyIdsRef.current.has(reply.id)) {
          return;
        }
        playedReplyIdsRef.current.add(reply.id);
        if (playedReplyIdsRef.current.size > 200) {
          const oldest = playedReplyIdsRef.current.values().next().value;
          if (oldest !== undefined) {
            playedReplyIdsRef.current.delete(oldest);
          }
        }
      }
      stopSpeechAnimation();
      const env = reply.envelope && reply.envelope.length > 0 ? reply.envelope : [0.2, 0.7, 0.9, 0.5, 0.2, 0];
      let audioPlaying = false;

      if (!mutedRef.current && reply.audio_url && typeof Audio !== "undefined") {
        try {
          const audio = new Audio(reply.audio_url);
          audioRef.current = audio;
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.then === "function") {
            playPromise
              .then(() => {
                audioPlaying = true;
              })
              .catch(() => {
                // Autoplay blocked before user gesture — silently fall back to timer envelope
                audioPlaying = false;
              });
          }
        } catch {
          audioPlaying = false;
        }
      }

      setIsSpeaking(true);
      let frameIdx = 0;
      envelopeTimerRef.current = window.setInterval(() => {
        const audio = audioRef.current;
        if (audio && audioPlaying && !audio.paused && !audio.ended) {
          const syncedIdx = Math.floor((audio.currentTime * 1000) / 40);
          if (syncedIdx >= env.length) {
            stopSpeechAnimation();
            return;
          }
          setMouthLevel(Math.max(0, Math.min(1, env[syncedIdx] ?? 0)));
          frameIdx = syncedIdx + 1;
          return;
        }

        if (frameIdx >= env.length) {
          stopSpeechAnimation();
          return;
        }
        setMouthLevel(Math.max(0, Math.min(1, env[frameIdx] ?? 0)));
        frameIdx += 1;
      }, 40);
    },
    [stopSpeechAnimation]
  );

  const applySnapshot = useCallback((data: FullState) => {
    if (modeSeqRef.current === activeModeSeqRef.current) {
      confirmedConfigRef.current = data.config;
      setConfig(data.config);
    }
    setMetrics(data.metrics);
    setModerationQueue(data.moderation_queue ?? []);
    setRecentEvents(data.recent_events ?? []);
    setAiReplies(data.ai_replies ?? []);
    setActiveCard(data.active_card ?? null);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      try {
        const [stateRes, healthRes] = await Promise.all([fetch("/api/state"), fetch("/api/health")]);
        if (!cancelled && stateRes.ok) {
          const st = (await stateRes.json()) as FullState;
          applySnapshot(st);
        }
        if (!cancelled && healthRes.ok) {
          const h = (await healthRes.json()) as HealthStatus;
          setHealth(h);
        }
      } catch {
        // Initial fetch failure will recover on WS connect / retry
      }
    };

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [applySnapshot]);

  useEffect(() => {
    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connectWs = () => {
      if (disposed || typeof WebSocket === "undefined") return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/ws/live`;

      try {
        ws = new WebSocket(wsUrl);
      } catch {
        return;
      }

      ws.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setWsConnected(true);
      };

      ws.onmessage = (msg) => {
        if (disposed) return;
        try {
          const frame = JSON.parse(msg.data) as WsFrame;
          if (frame.type === "snapshot") {
            applySnapshot(frame.data);
          } else if (frame.type === "event") {
            setRecentEvents((prev) => appendDedup(prev, frame.event, 100));
          } else if (frame.type === "moderation_pending") {
            setModerationQueue((prev) => appendDedup(prev, frame.item, 50));
          } else if (frame.type === "ai_reply") {
            setAiReplies((prev) => appendDedup(prev, frame.reply, 50));
            if (frame.reply.card) {
              setActiveCard(frame.reply.card);
            }
            setModerationQueue((prev) =>
              prev.filter((item) => item.trigger_event_id !== frame.reply.trigger_event_id)
            );
            playReplyWithEnvelope(frame.reply);
          } else if (frame.type === "metrics") {
            setMetrics(frame.metrics);
          } else if (frame.type === "mode_changed") {
            if (modeSeqRef.current === activeModeSeqRef.current) {
              confirmedConfigRef.current = frame.config;
              setConfig(frame.config);
            }
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsConnected(false);
        const delay = Math.min(3000, 700 + attempt * 600);
        attempt += 1;
        reconnectTimer = window.setTimeout(connectWs, delay);
      };

      ws.onerror = () => {
        // Close triggers reconnect without emitting console.error
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    };

    let initialTimer: number | null = window.setTimeout(connectWs, 50);

    return () => {
      disposed = true;
      if (initialTimer !== null) {
        window.clearTimeout(initialTimer);
        initialTimer = null;
      }
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws) {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.close();
          }
        } catch {
          // ignore
        }
      }
      stopSpeechAnimation();
    };
  }, [applySnapshot, playReplyWithEnvelope, stopSpeechAnimation]);

  const updateMode = useCallback((patch: ModeUpdatePayload) => {
    modeSeqRef.current += 1;
    const seq = modeSeqRef.current;
    setConfig((prev) => ({ ...prev, ...patch }));

    modeQueueRef.current = modeQueueRef.current.then(async () => {
      try {
        const res = await fetch("/api/mode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const payload = (await res.json()) as { ok: boolean; config: ConfigState };
          confirmedConfigRef.current = payload.config;
          if (seq === modeSeqRef.current) {
            activeModeSeqRef.current = seq;
            setConfig(payload.config);
          }
        } else if (seq === modeSeqRef.current) {
          activeModeSeqRef.current = seq;
          setConfig(confirmedConfigRef.current);
        }
      } catch {
        if (seq === modeSeqRef.current) {
          activeModeSeqRef.current = seq;
          setConfig(confirmedConfigRef.current);
        }
      }
    });
  }, []);

  const simulateEvent = useCallback(async (payload: SimulatePayload) => {
    try {
      await modeQueueRef.current;
      await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      // ignore transient network errors
    }
  }, []);

  const decideModeration = useCallback(
    async (id: string, action: "approve" | "reject") => {
      if (pendingModIdsRef.current.has(id)) {
        return;
      }
      pendingModIdsRef.current.add(id);
      setPendingModIds((prev) => ({ ...prev, [id]: true }));
      try {
        const res = await fetch(`/api/moderation/${encodeURIComponent(id)}/decision`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        if (res.ok) {
          setModerationQueue((prev) => prev.filter((item) => item.id !== id));
          const data = (await res.json()) as { ok: boolean; reply?: AiReply };
          if (action === "approve" && data.reply) {
            const reply = data.reply;
            setAiReplies((prev) => appendDedup(prev, reply, 50));
            if (reply.card) {
              setActiveCard(reply.card);
            }
            playReplyWithEnvelope(reply);
          }
        } else if (res.status === 404) {
          setModerationQueue((prev) => prev.filter((item) => item.id !== id));
        }
      } catch {
        // ignore
      } finally {
        pendingModIdsRef.current.delete(id);
        setPendingModIds((prev) => {
          if (!prev[id]) {
            return prev;
          }
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    },
    [playReplyWithEnvelope]
  );

  const submitLeadPreview = useCallback(async (payload: LeadPreviewPayload): Promise<LeadSubmitResult> => {
    try {
      const res = await fetch("/api/lead-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          message:
            data.message ||
            "Số điện thoại Việt Nam không hợp lệ. Vui lòng nhập lại (VD: 0912345678).",
        };
      }
      if (!wsConnectedRef.current) {
        try {
          const stRes = await fetch("/api/state");
          if (stRes.ok) {
            const st = (await stRes.json()) as FullState;
            setMetrics(st.metrics);
          }
        } catch {
          // ignore
        }
      }
      return {
        ok: true,
        message:
          "Đã ghi nhận đăng ký! Tư vấn viên sẽ liên hệ qua trang web trong 5–15 phút (giờ làm việc).",
      };
    } catch {
      return {
        ok: false,
        message: "Chưa gửi được thông tin lúc này. Vui lòng thử lại sau vài giây.",
      };
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (next && audioRef.current) {
        try {
          audioRef.current.pause();
        } catch {
          // ignore
        }
      }
      return next;
    });
  }, []);

  return {
    config,
    metrics,
    moderationQueue,
    recentEvents,
    aiReplies,
    activeCard,
    health,
    wsConnected,
    muted,
    mouthLevel,
    isSpeaking,
    pendingModIds,
    updateMode,
    simulateEvent,
    decideModeration,
    submitLeadPreview,
    toggleMute,
  };
}

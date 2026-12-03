import { useCallback, useEffect, useRef, useState } from "react";
import type { GameActionType, GameState } from "../types/live";

export interface FloatingHeartItem {
  id: string;
  user: string;
  count: number;
  leftPct: number;
}

export function useGameSession(enabled: boolean) {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeartItem[]>([]);
  const lastBurstIdRef = useRef<string | null>(null);
  const cleanupTimersRef = useRef<number[]>([]);

  const handleGameSnapshot = useCallback((next: GameState | null | undefined) => {
    if (!next || !next.puzzle || !Array.isArray(next.leaderboard)) {
      return;
    }
    setGameState(next);
    const burst = next.last_heart_burst;
    if (burst && burst.id && burst.id !== lastBurstIdRef.current) {
      lastBurstIdRef.current = burst.id;
      const newItems: FloatingHeartItem[] = [0, 1, 2].map((idx) => ({
        id: `${burst.id}_${idx}`,
        user: idx === 0 ? burst.user : "",
        count: idx === 0 ? burst.count : 0,
        leftPct: 16 + Math.round(Math.random() * 68),
      }));
      setFloatingHearts((prev) => [...prev.slice(-15), ...newItems]);
      const timerId = window.setTimeout(() => {
        const ids = new Set(newItems.map((i) => i.id));
        setFloatingHearts((prev) => prev.filter((item) => !ids.has(item.id)));
      }, 2200);
      cleanupTimersRef.current.push(timerId);
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const loadInitial = async () => {
      try {
        const res = await fetch("/api/game/state");
        if (!disposed && res.ok) {
          const data = (await res.json()) as GameState;
          handleGameSnapshot(data);
        }
      } catch {
        // Recover on WS
      }
    };
    void loadInitial();

    const connectWs = () => {
      if (disposed || typeof WebSocket === "undefined") return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/ws/game`;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        return;
      }

      ws.onopen = () => {
        if (!disposed) {
          attempt = 0;
        }
      };

      ws.onmessage = (msg) => {
        if (disposed) return;
        try {
          const frame = JSON.parse(msg.data) as { type?: string; game?: GameState };
          if (frame.type === "game_state" && frame.game) {
            handleGameSnapshot(frame.game);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        const delay = Math.min(3000, 700 + attempt * 600);
        attempt += 1;
        reconnectTimer = window.setTimeout(connectWs, delay);
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    };

    const initialTimer = window.setTimeout(connectWs, 60);

    return () => {
      disposed = true;
      window.clearTimeout(initialTimer);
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
    };
  }, [enabled, handleGameSnapshot]);

  useEffect(() => {
    return () => {
      for (const t of cleanupTimersRef.current) {
        window.clearTimeout(t);
      }
      cleanupTimersRef.current = [];
    };
  }, []);

  const triggerGameAction = useCallback(
    async (
      action: GameActionType,
      extra?: { heart_goal?: number; min_user_hearts?: number }
    ) => {
      try {
        const res = await fetch("/api/game/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...(extra ?? {}) }),
        });
        if (res.ok) {
          const payload = (await res.json()) as { ok?: boolean; game?: GameState };
          if (payload.game) {
            handleGameSnapshot(payload.game);
          }
        }
      } catch {
        // ignore transient network errors
      }
    },
    [handleGameSnapshot]
  );

  return {
    gameState,
    floatingHearts,
    triggerGameAction,
  };
}

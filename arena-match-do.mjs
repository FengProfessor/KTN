// ============================================================================
// KHỔNG TỬ NHÍ — CLOUDFLARE DURABLE OBJECT FOR <50MS LIVE PVP & CLASSROOM ARENA
// Uses WebSocket Hibernation API: $0 idle billing, up to 32,768 sockets/DO,
// single-threaded consistent room state, and final flush-once settlement to DB.
// ============================================================================
import { DurableObject } from 'cloudflare:workers';

const MAX_TIMELINE_EVENTS = 180;
const SABOTAGE_DURATION_MS = 3200;
export const ROOM_ACTIVE_TTL_MS = 30 * 60 * 1000;
export const ROOM_FINISHED_TTL_MS = 10 * 60 * 1000;

export class KtnArenaMatchDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.roomState = null;
  }

  async loadRoom() {
    if (!this.roomState) {
      this.roomState = (await this.ctx.storage.get('room')) || null;
    }
    return this.roomState;
  }

  async saveRoom(nextRoom, ttlMs = ROOM_ACTIVE_TTL_MS) {
    this.roomState = nextRoom;
    await this.ctx.storage.put('room', nextRoom);
    if (typeof this.ctx?.storage?.setAlarm === 'function') {
      await this.ctx.storage.setAlarm(Date.now() + ttlMs);
    }
    return nextRoom;
  }

  async alarm() {
    const activeSockets = typeof this.ctx?.getWebSockets === 'function' ? this.ctx.getWebSockets() : [];
    const room = await this.loadRoom();
    const isFinished =
      room &&
      (room.status === 'finished' ||
        (room.player1?.done && (!room.player2 || room.player2.done)));
    const startedMs = room?.startedAt ? Date.parse(room.startedAt) : 0;
    const isStale = !startedMs || Date.now() - startedMs >= ROOM_ACTIVE_TTL_MS;

    if (activeSockets.length === 0 || isFinished || isStale) {
      if (
        room &&
        room.matchId &&
        !isFinished &&
        room.status === 'active' &&
        this.env?.SUPABASE_URL &&
        this.env?.SUPABASE_SERVICE_ROLE_KEY
      ) {
        try {
          const baseUrl = String(this.env.SUPABASE_URL).replace(/\/$/, '');
          await fetch(
            `${baseUrl}/rest/v1/ktn_arena_matches?id=eq.${encodeURIComponent(room.matchId)}&status=eq.active`,
            {
              method: 'PATCH',
              headers: {
                apikey: String(this.env.SUPABASE_SERVICE_ROLE_KEY),
                Authorization: `Bearer ${this.env.SUPABASE_SERVICE_ROLE_KEY}`,
                'Content-Type': 'application/json',
                Prefer: 'return=minimal',
              },
              body: JSON.stringify({
                status: 'cancelled',
                ends_at: new Date().toISOString(),
              }),
            }
          );
        } catch {
          // best-effort DB cleanup on DO alarm
        }
      }
      for (const sock of activeSockets) {
        try {
          sock.close(1000, 'Room expired');
        } catch {
          // ignore close errors
        }
      }
      if (typeof this.ctx?.storage?.deleteAll === 'function') {
        await this.ctx.storage.deleteAll();
      }
      this.roomState = null;
      return;
    }

    if (typeof this.ctx?.storage?.setAlarm === 'function') {
      await this.ctx.storage.setAlarm(Date.now() + 5 * 60 * 1000);
    }
  }

  broadcastJson(payload, excludeWs = null) {
    const raw = JSON.stringify(payload);
    for (const sock of this.ctx.getWebSockets()) {
      if (excludeWs && sock === excludeWs) continue;
      try {
        sock.send(raw);
      } catch {
        // Ignore broken peer sockets; webSocketClose handles cleanup
      }
    }
  }

  sanitizeRoomSnapshot(room) {
    if (!room) return null;
    const elapsedSec = Math.max(0, (Date.now() - Date.parse(room.startedAt || new Date().toISOString())) / 1000);
    const remainingSec =
      room.status === 'active'
        ? Math.max(0, Math.ceil(Number(room.durationSec || 90) - elapsedSec))
        : 0;
    return {
      id: room.matchId,
      roomCode: room.roomCode || null,
      status: room.status || 'waiting',
      difficulty: room.difficulty || 2,
      levelId: room.levelId || 'lo1',
      boardSeed: Number(room.boardSeed || 100000),
      durationSec: Number(room.durationSec || 90),
      startedAt: room.startedAt,
      remainingSec,
      isBot: Boolean(room.isBot),
      isGhost: Boolean(room.isGhost),
      player1: room.player1,
      player2: room.player2,
    };
  }

  async fetch(request) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname === '/init' && request.method === 'POST') {
      const payload = await request.json().catch(() => ({}));
      const existing = await this.loadRoom();
      const nextRoom = {
        matchId: String(payload.matchId || existing?.matchId || ''),
        roomCode: payload.roomCode || existing?.roomCode || null,
        difficulty: Number(payload.difficulty || existing?.difficulty || 2),
        levelId: String(payload.levelId || existing?.levelId || 'lo1'),
        boardSeed: Number(payload.boardSeed || existing?.boardSeed || 100000),
        durationSec: Number(payload.durationSec || existing?.durationSec || 90),
        status: String(payload.status || existing?.status || 'active'),
        startedAt: payload.startedAt || existing?.startedAt || new Date().toISOString(),
        isBot: Boolean(payload.isBot),
        isGhost: Boolean(payload.isGhost),
        player1: payload.player1 || existing?.player1 || {
          email: '',
          name: 'Học viên 1',
          mmr: 1000,
          score: 0,
          wordsCrushed: 0,
          bestCombo: 0,
          accuracy: 100,
          done: false,
          forfeited: false,
        },
        player2: payload.player2 || existing?.player2 || null,
        timeline: existing?.timeline || [],
      };
      await this.saveRoom(nextRoom);
      return new Response(JSON.stringify({ ok: true, room: this.sanitizeRoomSnapshot(nextRoom) }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (pathname === '/join' && request.method === 'POST') {
      const payload = await request.json().catch(() => ({}));
      const room = await this.loadRoom();
      if (!room) {
        return new Response(JSON.stringify({ ok: false, error: 'ROOM_NOT_FOUND' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (room.player2 || room.status !== 'waiting') {
        return new Response(JSON.stringify({ ok: false, error: 'ROOM_ALREADY_FULL' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      room.player2 = payload.player2;
      room.status = 'active';
      room.startedAt = payload.startedAt || new Date().toISOString();
      const bothDone = Boolean(
        room.player1?.done && (!room.player2 || room.player2.done)
      );
      await this.saveRoom(
        room,
        bothDone ? ROOM_FINISHED_TTL_MS : ROOM_ACTIVE_TTL_MS
      );
      this.broadcastJson({ type: 'match_started', match: this.sanitizeRoomSnapshot(room) });
      return new Response(JSON.stringify({ ok: true, room: this.sanitizeRoomSnapshot(room) }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (pathname === '/state' && (request.method === 'GET' || request.method === 'POST')) {
      const room = await this.loadRoom();
      if (!room) {
        return new Response(JSON.stringify({ ok: false, error: 'ROOM_NOT_FOUND' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ ok: true, room: this.sanitizeRoomSnapshot(room), timeline: room.timeline || [] }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (pathname === '/sync' && request.method === 'POST') {
      const payload = await request.json().catch(() => ({}));
      const room = await this.loadRoom();
      if (!room) {
        return new Response(JSON.stringify({ ok: false, error: 'ROOM_NOT_FOUND' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const side = payload.side === 'p2' ? 'p2' : 'p1';
      const targetSide = side === 'p2' ? room.player2 : room.player1;
      if (targetSide) {
        const nextScore = Number.isFinite(Number(payload.score))
          ? Math.max(0, Math.min(25000, Math.round(Number(payload.score))))
          : 0;
        const nextWords = Number.isFinite(Number(payload.wordsCrushed))
          ? Math.max(0, Math.min(90, Math.round(Number(payload.wordsCrushed))))
          : 0;
        const nextCombo = Number.isFinite(Number(payload.bestCombo))
          ? Math.max(0, Math.min(90, Math.round(Number(payload.bestCombo))))
          : 0;
        const nextAcc = Number.isFinite(Number(payload.accuracy))
          ? Math.max(0, Math.min(100, Math.round(Number(payload.accuracy))))
          : 100;
        targetSide.score = Math.max(Number(targetSide.score || 0), nextScore);
        targetSide.wordsCrushed = Math.max(Number(targetSide.wordsCrushed || 0), nextWords);
        targetSide.bestCombo = Math.max(Number(targetSide.bestCombo || 0), nextCombo);
        targetSide.accuracy = nextAcc;
        if (payload.done || payload.forfeited) {
          targetSide.done = true;
        }
        if (payload.forfeited) {
          targetSide.forfeited = true;
        }
      }
      if (payload.status === 'finished' || payload.status === 'abandoned') {
        room.status = payload.status;
      }
      const bothDone = Boolean(
        room.status === 'finished' ||
          room.status === 'abandoned' ||
          (room.player1?.done && (!room.player2 || room.player2.done))
      );
      await this.saveRoom(room, bothDone ? ROOM_FINISHED_TTL_MS : ROOM_ACTIVE_TTL_MS);
      const snapshot = this.sanitizeRoomSnapshot(room);
      this.broadcastJson({
        type: bothDone || payload.done || payload.forfeited ? 'match_settle_ready' : 'state_sync',
        match: snapshot,
      });
      return new Response(
        JSON.stringify({ ok: true, room: snapshot, timeline: room.timeline || [] }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket Upgrade', { status: 426 });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
      const side = url.searchParams.get('side') === 'p2' ? 'p2' : 'p1';
      const name = String(url.searchParams.get('name') || '').trim() || 'Học viên KTN';

      server.serializeAttachment({ email, side, name });
      this.ctx.acceptWebSocket(server);

      const room = await this.loadRoom();
      if (room) {
        server.send(JSON.stringify({ type: 'state_sync', match: this.sanitizeRoomSnapshot(room) }));
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not Found', { status: 404 });
  }

  async webSocketMessage(ws, rawMessage) {
    if (typeof rawMessage !== 'string' || rawMessage.length > 4096) return;
    let msg;
    try {
      msg = JSON.parse(rawMessage);
    } catch {
      return;
    }

    const attachment = ws.deserializeAttachment() || { side: 'p1', email: '', name: 'Học viên' };
    const side = attachment.side === 'p2' ? 'p2' : 'p1';

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', serverMs: Date.now() }));
      return;
    }

    if (msg.type === 'cursor') {
      const row = Number(msg.row);
      const col = Number(msg.col);
      if (Number.isInteger(row) && Number.isInteger(col) && row >= 0 && row < 12 && col >= 0 && col < 12) {
        this.broadcastJson({ type: 'opp_cursor', side, row, col }, ws);
      }
      return;
    }

    const room = await this.loadRoom();
    if (!room) return;

    const targetSide = side === 'p2' ? room.player2 : room.player1;
    if (!targetSide) return;

    if (msg.type === 'word_crushed') {
      const rawScoreNum = Number(msg.score);
      const rawWordsNum = Number(msg.wordsCrushed);
      const rawComboNum = Number(msg.bestCombo);
      const rawAccNum = Number(msg.accuracy);
      const nextScore = Number.isFinite(rawScoreNum) ? Math.max(0, Math.min(25000, Math.round(rawScoreNum))) : 0;
      const nextWords = Number.isFinite(rawWordsNum) ? Math.max(0, Math.min(90, Math.round(rawWordsNum))) : 0;
      const nextCombo = Number.isFinite(rawComboNum) ? Math.max(0, Math.min(90, Math.round(rawComboNum))) : 0;
      const nextAcc = Number.isFinite(rawAccNum) ? Math.max(0, Math.min(100, Math.round(rawAccNum))) : 100;

      const prevScore = Number(targetSide.score || 0);
      const prevWords = Number(targetSide.wordsCrushed || 0);
      targetSide.score = Math.max(prevScore, nextScore);
      targetSide.wordsCrushed = Math.max(prevWords, nextWords);
      targetSide.bestCombo = Math.max(Number(targetSide.bestCombo || 0), nextCombo);
      targetSide.accuracy = nextAcc;
      const hasProgressIncrement = targetSide.wordsCrushed > prevWords || targetSide.score > prevScore;

      const atMs = Math.max(0, Date.now() - Date.parse(room.startedAt || new Date().toISOString()));
      if (!Array.isArray(room.timeline)) room.timeline = [];
      if (room.timeline.length < MAX_TIMELINE_EVENTS) {
        room.timeline.push({
          side,
          atMs,
          score: targetSide.score,
          wordsCrushed: targetSide.wordsCrushed,
          combo: nextCombo,
          wordId: String(msg.wordId || '').slice(0, 64),
        });
      }

      const nowMs = Date.now();
      if (!room.lastSabotageAt) room.lastSabotageAt = {};
      const lastSabMs = Number(room.lastSabotageAt[side] || 0);
      const minSabCooldownMs = Math.max(3500, SABOTAGE_DURATION_MS + 1500);
      if (hasProgressIncrement && Number(msg.combo || 0) >= 3 && nowMs - lastSabMs >= minSabCooldownMs) {
        room.lastSabotageAt[side] = nowMs;
        const sabKind = Number(msg.combo || 0) >= 5 ? 'freeze' : 'mist';
        this.broadcastJson(
          {
            type: 'sabotage',
            kind: sabKind,
            fromName: targetSide.name || attachment.name,
            durationMs: SABOTAGE_DURATION_MS,
          },
          ws
        );
      }

      const bothDone = Boolean(
        room.player1?.done && (!room.player2 || room.player2.done)
      );
      await this.saveRoom(
        room,
        bothDone ? ROOM_FINISHED_TTL_MS : ROOM_ACTIVE_TTL_MS
      );
      this.broadcastJson({ type: 'state_sync', match: this.sanitizeRoomSnapshot(room) });
      return;
    }

    if (msg.type === 'finish' || msg.type === 'forfeit') {
      targetSide.done = true;
      if (msg.type === 'forfeit') {
        targetSide.forfeited = true;
      }
      const finScoreRaw = Number(msg.score);
      const finWordsRaw = Number(msg.wordsCrushed);
      const finScore = Number.isFinite(finScoreRaw) ? Math.max(0, Math.min(25000, Math.round(finScoreRaw))) : 0;
      const finWords = Number.isFinite(finWordsRaw) ? Math.max(0, Math.min(90, Math.round(finWordsRaw))) : 0;
      targetSide.score = Math.max(Number(targetSide.score || 0), finScore);
      targetSide.wordsCrushed = Math.max(Number(targetSide.wordsCrushed || 0), finWords);
      const bothDone = Boolean(
        room.player1?.done && (!room.player2 || room.player2.done)
      );
      await this.saveRoom(
        room,
        bothDone ? ROOM_FINISHED_TTL_MS : ROOM_ACTIVE_TTL_MS
      );
      if (bothDone || msg.type === 'forfeit') {
        this.broadcastJson({
          type: 'match_settle_ready',
          match: this.sanitizeRoomSnapshot(room),
        });
      } else {
        this.broadcastJson({
          type: 'match_state',
          match: this.sanitizeRoomSnapshot(room),
        });
      }
    }
  }

  async webSocketClose(ws) {
    try {
      ws.close(1000, 'Closed');
    } catch {
      // ignore close errors
    }
    const remaining = typeof this.ctx?.getWebSockets === 'function' ? this.ctx.getWebSockets() : [];
    if (remaining.length === 0 && typeof this.ctx?.storage?.setAlarm === 'function') {
      await this.ctx.storage.setAlarm(Date.now() + ROOM_FINISHED_TTL_MS).catch(() => null);
    }
  }
}

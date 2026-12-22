// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const TEST_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const DO_SCHEME = ['http', 's://do'].join('');

// @ts-ignore Root E2E harness ESM module
import { createTestWorld, mintKtnSession } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

describe('KTN Arena v3.14.20 Worker & DO SQLite Hardening', () => {
  it('Merges DO WebSocket scores before settling, isolates Solo fatigue from PvP, supports idempotentRetry, hydrates Ghost Replays, and cancels 4-digit rooms', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    const doRooms = new Map<string, any>();

    world.env.KTN_ARENA_MATCH = {
      idFromName: (name: string) => name,
      get: (id: string) => ({
        fetch: async (reqOrUrl: Request | string, init?: RequestInit) => {
          const targetUrl = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
          const rawBody =
            typeof reqOrUrl === 'string'
              ? typeof init?.body === 'string'
                ? init.body
                : ''
              : reqOrUrl.method === 'POST'
              ? await reqOrUrl.text()
              : '';
          const body = rawBody ? JSON.parse(rawBody) : null;

          if (targetUrl === `${DO_SCHEME}/init` && body) {
            doRooms.set(id, {
              ...body,
              player1: { ...body.player1, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
              player2: { ...body.player2, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
              timeline: [],
            });
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
          }
          if (targetUrl === `${DO_SCHEME}/sync` && body) {
            const room = doRooms.get(id);
            if (room && (body.side === 'p1' || body.side === 'p2')) {
              const s = body.side === 'p2' ? room.player2 : room.player1;
              s.score = Math.max(s.score, Number(body.score || 0));
              s.wordsCrushed = Math.max(s.wordsCrushed, Number(body.wordsCrushed || 0));
              s.bestCombo = Math.max(s.bestCombo, Number(body.bestCombo || 0));
              if (body.done) s.done = true;
            }
            return new Response(JSON.stringify({ ok: true, room, timeline: room?.timeline || [] }), { status: 200 });
          }
          if (targetUrl === `${DO_SCHEME}/state`) {
            const room = doRooms.get(id) || null;
            return new Response(JSON.stringify({ ok: true, room, timeline: room?.timeline || [] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        },
      }),
    };

    try {
      await world.db.exec(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
        END $$;
      `);
      await world.db.exec(fs.readFileSync(path.join(TEST_REPO_ROOT, 'supabase/migrations/20261127_ktn_arena_leaderboard.sql'), 'utf8'));
      await world.db.exec(fs.readFileSync(path.join(TEST_REPO_ROOT, 'supabase/migrations/20261128_ktn_arena_v2_scale.sql'), 'utf8'));

      const colsRes = await world.db.query<any>(
        `SELECT table_name, column_name, data_type, udt_name
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name LIKE 'ktn_arena_%'
         ORDER BY table_name, ordinal_position`
      );
      const pkRes = await world.db.query<any>(
        `SELECT tc.table_name, kcu.column_name
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
         WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY' AND tc.table_name LIKE 'ktn_arena_%'
         ORDER BY tc.table_name, kcu.ordinal_position`
      );
      for (const r of colsRes.rows) {
        if (!world.pgliteSupabase.schema.tables.has(r.table_name)) {
          world.pgliteSupabase.schema.tables.set(r.table_name, { columns: new Map(), primaryKey: [] });
        }
        world.pgliteSupabase.schema.tables.get(r.table_name).columns.set(r.column_name, {
          dataType: r.data_type,
          udtName: r.udt_name,
        });
      }
      for (const r of pkRes.rows) {
        world.pgliteSupabase.schema.tables.get(r.table_name)?.primaryKey.push(r.column_name);
      }

      const p1Token = mintKtnSession({ email: 'ws.p1@khongtunhi.com', name: 'Học Viên P1', classCode: 'HSK1-A', role: 'student' }, world.env.KTN_SESSION_SECRET);
      const p2Token = mintKtnSession({ email: 'ws.p2@khongtunhi.com', name: 'Học Viên P2', classCode: 'HSK1-B', role: 'student' }, world.env.KTN_SESSION_SECRET);
      const p3Token = mintKtnSession({ email: 'ws.p3@khongtunhi.com', name: 'Học Viên P3', classCode: 'HSK1-A', role: 'student' }, world.env.KTN_SESSION_SECRET);

      // A. DO WebSocket score authority prevents split-brain loss
      await world.request('/api/ktn/arena/pvp/matchmake', {
        method: 'POST',
        token: p1Token,
        json: { difficulty: 3, levelId: 'lo2', preferBot: false, allowBotFallback: false, elapsedWaitMs: 0 },
      });
      const mRes = await world.request('/api/ktn/arena/pvp/matchmake', {
        method: 'POST',
        token: p2Token,
        json: { difficulty: 3, levelId: 'lo2', preferBot: false, allowBotFallback: false, elapsedWaitMs: 0 },
      });
      expect(mRes.json.status).toBe('matched');
      const matchId = mRes.json.match.id;

      // Simulate P1 scoring 840 over WebSocket directly inside DO SQLite (while Supabase row still has 0)
      const doRoom = doRooms.get(matchId);
      doRoom.player1.score = 840;
      doRoom.player1.wordsCrushed = 7;
      doRoom.player1.bestCombo = 5;
      doRoom.player1.done = true;
      doRoom.timeline.push({ t: 12.5, side: 'p1', score: 840, words: 7, combo: 5 });

      const p2Finish = await world.request(`/api/ktn/arena/pvp/match/${matchId}`, {
        method: 'POST',
        token: p2Token,
        json: { action: 'finish', score: 410, wordsCrushed: 4, bestCombo: 2, accuracy: 90, done: true },
      });
      expect(p2Finish.status).toBe(200);
      expect(p2Finish.json.match.status).toBe('finished');
      expect(p2Finish.json.match.player1.score).toBe(840);
      expect(p2Finish.json.match.winnerSide).toBe('p1');

      // B. Ghost replay persisted to ktn_arena_ghost_replays & matched when elapsedWaitMs >= 6000
      const ghostMatch = await world.request('/api/ktn/arena/pvp/matchmake', {
        method: 'POST',
        token: p3Token,
        json: { difficulty: 3, levelId: 'lo2', preferBot: false, allowBotFallback: true, elapsedWaitMs: 7200 },
      });
      expect(ghostMatch.status).toBe(200);
      expect(ghostMatch.json.match.isGhost).toBe(true);
      expect(ghostMatch.json.match.isBot).toBe(false);

      const ghostSync = await world.request(`/api/ktn/arena/pvp/match/${ghostMatch.json.match.id}`, {
        method: 'POST',
        token: p3Token,
        json: { action: 'progress', score: 250, wordsCrushed: 2, bestCombo: 2, accuracy: 100 },
      });
      expect(ghostSync.json.match.isGhost).toBe(true);
      expect(ghostSync.json.match.isBot).toBe(false);

      // C. Solo session fatigue isolated from PvP + idempotentRetry returns 200 without double credit
      const sStart = await world.request('/api/ktn/arena/session/start', {
        method: 'POST',
        token: p1Token,
        json: { mode: 'wordcrush-solo', difficulty: 3, levelId: 'lo2' },
      });
      const sid = sStart.json.sessionId;
      const sFin1 = await world.request('/api/ktn/arena/session/finish', {
        method: 'POST',
        token: p1Token,
        json: { sessionId: sid, mode: 'wordcrush-solo', difficulty: 3, rawScore: 680, correctCount: 7, bestCombo: 4, durationMs: 45000, accuracy: 92 },
      });
      expect(sFin1.status).toBe(200);
      expect(sFin1.json.breakdown.fatigueMultiplier).toBe(1);

      const sFinRetry = await world.request('/api/ktn/arena/session/finish', {
        method: 'POST',
        token: p1Token,
        json: { sessionId: sid, mode: 'wordcrush-solo', difficulty: 3, rawScore: 680, correctCount: 7, bestCombo: 4, durationMs: 45000, accuracy: 92, idempotentRetry: true },
      });
      expect(sFinRetry.status).toBe(200);
      expect(sFinRetry.json.idempotentReplay).toBe(true);

      // D. 1-word Tier-5 suicide farming blocked on backend too
      const sExploitStart = await world.request('/api/ktn/arena/session/start', {
        method: 'POST',
        token: p1Token,
        json: { mode: 'wordcrush-solo', difficulty: 5, levelId: 'lo2' },
      });
      const sExploitFin = await world.request('/api/ktn/arena/session/finish', {
        method: 'POST',
        token: p1Token,
        json: { sessionId: sExploitStart.json.sessionId, mode: 'wordcrush-solo', difficulty: 5, rawScore: 220, correctCount: 1, bestCombo: 1, durationMs: 9000, accuracy: 100 },
      });
      expect(sExploitFin.status).toBe(200);
      expect(sExploitFin.json.breakdown.speedFactor).toBe(1);
      expect(sExploitFin.json.breakdown.finalArenaPoints).toBeLessThan(65);

      // E. 4-digit Room create -> cancel -> join rejected
      const rCreate = await world.request('/api/ktn/arena/pvp/room', {
        method: 'POST',
        token: p1Token,
        json: { action: 'create', difficulty: 2, levelId: 'lo1' },
      });
      expect(rCreate.status).toBe(200);
      const roomCode = rCreate.json.roomCode;

      const rCancel = await world.request('/api/ktn/arena/pvp/room', {
        method: 'POST',
        token: p1Token,
        json: { action: 'cancel', roomCode, matchId: rCreate.json.matchId },
      });
      expect(rCancel.status).toBe(200);

      const rJoinAfterCancel = await world.request('/api/ktn/arena/pvp/room', {
        method: 'POST',
        token: p2Token,
        json: { action: 'join', roomCode },
      });
      expect(rJoinAfterCancel.status).toBe(404);
    } finally {
      await world.close();
    }
  });
});

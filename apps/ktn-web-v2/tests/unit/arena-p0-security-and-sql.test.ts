// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';

const TEST_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

// @ts-ignore Root E2E harness ESM module
import { createTestWorld, mintKtnSession } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

describe('Arena V2 P0 Security, Runtime Fixes & SQL Hardening Suite', () => {
  it('1. Applies both Arena SQL migrations idempotently with RLS enabled and anon/authenticated locked out', async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
        END $$;
      `);

      const sql1 = fs.readFileSync(path.join(TEST_REPO_ROOT, 'supabase/migrations/20261127_ktn_arena_leaderboard.sql'), 'utf8');
      const sql2 = fs.readFileSync(path.join(TEST_REPO_ROOT, 'supabase/migrations/20261128_ktn_arena_v2_scale.sql'), 'utf8');
      await db.exec(sql1);
      await db.exec(sql1);
      await db.exec(sql2);
      await db.exec(sql2);

      const rlsRes = await db.query<any>(
        `SELECT relname, relrowsecurity
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND relname LIKE 'ktn_arena_%' AND relkind = 'r'
         ORDER BY relname`
      );
      expect(rlsRes.rows).toHaveLength(7);
      for (const row of rlsRes.rows) {
        expect(row.relrowsecurity).toBe(true);
        const privRes = await db.query<any>(
          `SELECT
             has_table_privilege('anon', $1, 'SELECT') AS anon_sel,
             has_table_privilege('anon', $1, 'INSERT') AS anon_ins,
             has_table_privilege('authenticated', $1, 'SELECT') AS auth_sel,
             has_table_privilege('service_role', $1, 'SELECT') AS srv_sel`,
          [`public.${row.relname}`]
        );
        expect(privRes.rows[0].anon_sel).toBe(false);
        expect(privRes.rows[0].anon_ins).toBe(false);
        expect(privRes.rows[0].auth_sel).toBe(false);
        expect(privRes.rows[0].srv_sel).toBe(true);
      }

      const fnPriv = await db.query<any>(
        `SELECT
           has_function_privilege('anon', 'public.get_ktn_arena_leaderboard(text, text, text, text, integer)', 'EXECUTE') AS anon_lb,
           has_function_privilege('authenticated', 'public.get_ktn_arena_leaderboard(text, text, text, text, integer)', 'EXECUTE') AS auth_lb,
           has_function_privilege('service_role', 'public.get_ktn_arena_leaderboard(text, text, text, text, integer)', 'EXECUTE') AS srv_lb,
           has_function_privilege('anon', 'public.upsert_ktn_arena_period_standing(text, text, text, text, integer, boolean, smallint, integer)', 'EXECUTE') AS anon_up,
           has_function_privilege('service_role', 'public.upsert_ktn_arena_period_standing(text, text, text, text, integer, boolean, smallint, integer)', 'EXECUTE') AS srv_up`
      );
      expect(fnPriv.rows[0].anon_lb).toBe(false);
      expect(fnPriv.rows[0].auth_lb).toBe(false);
      expect(fnPriv.rows[0].srv_lb).toBe(true);
      expect(fnPriv.rows[0].anon_up).toBe(false);
      expect(fnPriv.rows[0].srv_up).toBe(true);
    } finally {
      await db.close();
    }
  });

  it('2. Blocks WS ?email= spoof, masks public leaderboard emails, prevents solo replay, initializes DO on PvP matchmake, settles both P1+P2 once, and settles Ghost without ReferenceError', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    const doCalls: Array<{ id: string; url: string; body: any }> = [];
    world.env.KTN_ARENA_MATCH = {
      idFromName: (name: string) => name,
      get: (id: string) => ({
        fetch: async (reqOrUrl: Request | string, init?: RequestInit) => {
          const targetUrl = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
          const rawBody = typeof reqOrUrl === 'string'
            ? (typeof init?.body === 'string' ? init.body : '')
            : (reqOrUrl.method === 'POST' ? await reqOrUrl.text() : '');
          let body: any = null;
          try { body = rawBody ? JSON.parse(rawBody) : null; } catch {}
          doCalls.push({ id, url: targetUrl, body });
          return new Response(JSON.stringify({ ok: true, forwardedUrl: targetUrl }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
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

      const stu1Token = mintKtnSession({ email: 'p1.arena@khongtunhi.com', name: 'Bé P1', classCode: 'YCT2-TEST', role: 'student' }, world.env.KTN_SESSION_SECRET);
      const stu2Token = mintKtnSession({ email: 'p2.arena@khongtunhi.com', name: 'Bé P2', classCode: 'YCT2-TEST', role: 'student' }, world.env.KTN_SESSION_SECRET);

      // A. Solo replay protection
      const startRes = await world.request('/api/ktn/arena/session/start', {
        method: 'POST',
        token: stu1Token,
        json: { mode: 'speed-blitz', difficulty: 2, levelId: 'hsk1' },
      });
      expect(startRes.status).toBe(200);
      const sessionId = startRes.json.sessionId;

      const fin1 = await world.request('/api/ktn/arena/session/finish', {
        method: 'POST',
        token: stu1Token,
        json: { sessionId, mode: 'speed-blitz', difficulty: 2, rawScore: 1200, wordsCrushed: 12, bestCombo: 4, durationMs: 25000, accuracy: 92 },
      });
      expect(fin1.status).toBe(200);

      const finReplay = await world.request('/api/ktn/arena/session/finish', {
        method: 'POST',
        token: stu1Token,
        json: { sessionId, mode: 'speed-blitz', difficulty: 2, rawScore: 1200, wordsCrushed: 12, bestCombo: 4, durationMs: 25000, accuracy: 92 },
      });
      expect(finReplay.status).toBe(409);
      expect(finReplay.json.error).toBe('SESSION_ALREADY_COMPLETED');

      // B. Public leaderboard masks raw email PII while preserving isMe on authenticated viewer
      const publicLb = await world.request('/api/ktn/arena/leaderboard?period=week');
      expect(publicLb.status).toBe(200);
      expect(publicLb.json.entries.length).toBeGreaterThanOrEqual(1);
      for (const entry of publicLb.json.entries) {
        expect(entry.studentEmail).not.toContain('@');
        expect(entry.studentEmail).toMatch(/^player_[0-9a-f]{16}$/);
        expect(entry._rawEmail).toBeUndefined();
      }

      const selfLb = await world.request('/api/ktn/arena/leaderboard?period=week', { token: stu1Token });
      expect(selfLb.status).toBe(200);
      expect(selfLb.json.me?.studentEmail).toBe('p1.arena@khongtunhi.com');

      // C. Human-vs-human matchmake initializes DO /init and settles BOTH P1 + P2 without double-settlement
      const q1 = await world.request('/api/ktn/arena/pvp/matchmake', {
        method: 'POST',
        token: stu1Token,
        json: { difficulty: 2, levelId: 'hsk1', preferBot: false, elapsedWaitMs: 0 },
      });
      expect(q1.status).toBe(200);
      expect(q1.json.status).toBe('queued');

      const q2 = await world.request('/api/ktn/arena/pvp/matchmake', {
        method: 'POST',
        token: stu2Token,
        json: { difficulty: 2, levelId: 'hsk1', preferBot: false, elapsedWaitMs: 0 },
      });
      expect(q2.status).toBe(200);
      expect(q2.json.status).toBe('matched');
      const matchId = q2.json.match.id;
      expect(doCalls.some((c) => c.id === matchId && c.url === 'https://do/init')).toBe(true);

      // D. WebSocket endpoint MUST reject unauthenticated ?email= spoof and accept valid ?token=
      const spoofWs = await world.request(`/api/ktn/arena/pvp/ws/${matchId}?email=p1.arena@khongtunhi.com`);
      expect(spoofWs.status).toBe(401);

      const validWs = await world.request(`/api/ktn/arena/pvp/ws/${matchId}?token=${encodeURIComponent(stu1Token)}`);
      expect(validWs.status).toBe(200);
      expect(doCalls.some((c) => c.id === matchId && c.url.startsWith('https://do/ws'))).toBe(true);

      // E. Both P1 & P2 finish -> both receive score events and double-finish does not duplicate events
      await world.request(`/api/ktn/arena/pvp/match/${matchId}`, {
        method: 'POST',
        token: stu1Token,
        json: { done: true, score: 1500, wordsCrushed: 10, bestCombo: 4, accuracy: 95 },
      });
      const p2Finish = await world.request(`/api/ktn/arena/pvp/match/${matchId}`, {
        method: 'POST',
        token: stu2Token,
        json: { done: true, score: 900, wordsCrushed: 6, bestCombo: 2, accuracy: 85 },
      });
      expect(p2Finish.status).toBe(200);
      expect(p2Finish.json.match.status).toBe('finished');
      expect(p2Finish.json.match.player2.apDelta).not.toBe(0);

      // Duplicate finish after settled
      await world.request(`/api/ktn/arena/pvp/match/${matchId}`, {
        method: 'POST',
        token: stu1Token,
        json: { done: true, score: 1500, wordsCrushed: 10, bestCombo: 4, accuracy: 95 },
      });

      const matchEvents = await world.db.query(
        `SELECT student_email, session_id FROM public.ktn_arena_score_events WHERE session_id LIKE $1 ORDER BY student_email`,
        [`PVP_${matchId}_%`]
      );
      expect(matchEvents.rows).toHaveLength(2);

      // F. Ghost match (P1 finished -> ghost pool seeded) runs & settles cleanly with zero ReferenceError
      const ghostMatch = await world.request('/api/ktn/arena/pvp/matchmake', {
        method: 'POST',
        token: stu2Token,
        json: { difficulty: 2, levelId: 'hsk1', preferBot: false, elapsedWaitMs: 8000 },
      });
      expect(ghostMatch.status).toBe(200);
      expect(ghostMatch.json.match.isGhost).toBe(true);
      const ghostSettle = await world.request(`/api/ktn/arena/pvp/match/${ghostMatch.json.match.id}`, {
        method: 'POST',
        token: stu2Token,
        json: { done: true, score: 1600, wordsCrushed: 11, bestCombo: 4, accuracy: 95 },
      });
      expect(ghostSettle.status).toBe(200);
      expect(ghostSettle.json.match.status).toBe('finished');
    } finally {
      await world.close();
    }
  });
});

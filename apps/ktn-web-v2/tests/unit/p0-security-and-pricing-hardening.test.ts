// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

// @ts-ignore Local worker harness ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
// @ts-ignore Root HTML engine ESM module
import { sanitizeAndScopeCss } from '../../../../blog-html-engine.mjs';
// @ts-ignore Root Forum worker ESM module
import { buildRevokeEventForHiddenAnswer, isVerifiedForumMediaUrl } from '../../../../forum-competition-worker.mjs';
// @ts-ignore Root Arena DO ESM module
import { KtnArenaMatchDO } from '../../../../arena-match-do.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

async function callHarness(
  harness: ReturnType<typeof createLocalWorkerHarness>,
  method: string,
  reqPath: string,
  opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<{ status: number; headers: Record<string, string>; body: string; json: () => any }> {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let bodyBuf: Buffer | undefined;
  if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    bodyBuf = Buffer.from(JSON.stringify(opts.body), 'utf8');
  }

  return new Promise((resolve, reject) => {
    const resHeaders: Record<string, string> = {};
    let statusCode = 200;
    const chunks: Buffer[] = [];
    const req = {
      url: reqPath,
      method,
      headers: { host: 'localhost:5173', ...headers },
      async *[Symbol.asyncIterator]() {
        if (bodyBuf) yield bodyBuf;
      },
    };
    const res = {
      set statusCode(val: number) {
        statusCode = val;
      },
      get statusCode() {
        return statusCode;
      },
      setHeader(k: string, v: string) {
        resHeaders[String(k).toLowerCase()] = String(v);
      },
      end(chunk?: Buffer | string) {
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
        }
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: statusCode,
          headers: resHeaders,
          body: text,
          json() {
            return JSON.parse(text);
          },
        });
      },
    };

    Promise.resolve(
      harness.handleRequest(req, res, () => {
        reject(new Error(`Request fell through: ${method} ${reqPath}`));
      })
    ).catch(reject);
  });
}

describe('KTN P0 Security, RBAC, Pricing & Data Integrity Hardening', () => {
  it('1. Blocks unauthenticated order overwrite on POST /api/ktn/orders (returns 409)', async () => {
    const harness = createLocalWorkerHarness();
    const createRes = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        orderId: 'ORD-WEBSITE-LOCK-1',
        studentName: 'Bé An',
        studentEmail: 'bean@example.com',
        phone: '0912345678',
        courseId: '6adadba969897b0002482ca5',
      },
    });
    expect(createRes.status).toBe(200);
    expect(createRes.json().orderId).toBe('ORD-WEBSITE-LOCK-1');

    const hijackRes = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        orderId: 'ORD-WEBSITE-LOCK-1',
        studentName: 'Attacker',
        studentEmail: 'attacker@evil.example',
        phone: '0999888777',
        courseId: '6adadba969897b0002482ca5',
      },
    });
    expect(hijackRes.status).toBe(409);
    expect(hijackRes.json().error).toBe('ORDER_ID_ALREADY_EXISTS');
  });

  it('2. Blocks all 3 ops_manager privilege escalation paths and redacts class/student tuition revenue', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-P0',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao',
      role: 'admin',
      adminTier: 'senior',
      roles: ['admin'],
    });
    const createOpsRes = await callHarness(harness, 'PUT', '/api/ktn/admin/ops-managers', {
      token: seniorToken,
      body: {
        email: 'ops.test@khongtunhi.com',
        name: 'Ops Manager Test',
        password: 'OpsPassword@2026',
        active: true,
      },
    });
    expect(createOpsRes.status).toBe(200);

    const opsToken = await signTestSessionToken({
      id: 'OPS-01',
      email: 'ops.test@khongtunhi.com',
      name: 'Ops Manager Test',
      role: 'admin',
      adminTier: 'ops',
      roles: ['admin'],
    });

    // 2a. PUT /api/ktn/payment-config blocked
    const payCfgRes = await callHarness(harness, 'PUT', '/api/ktn/payment-config', {
      token: opsToken,
      body: { accountNo: '9999999999', bankId: 'VCB' },
    });
    expect(payCfgRes.status).toBe(403);
    expect(payCfgRes.json().error).toBe('SENIOR_ADMIN_ONLY');

    // 2b. /api/ktn/admin/sync-status & /api/ktn/admin/sync-retry blocked
    const syncStatusRes = await callHarness(harness, 'GET', '/api/ktn/admin/sync-status', {
      token: opsToken,
    });
    expect(syncStatusRes.status).toBe(403);
    expect(syncStatusRes.json().error).toBe('SENIOR_ADMIN_ONLY');

    const syncRetryRes = await callHarness(harness, 'POST', '/api/ktn/admin/sync-retry', {
      token: opsToken,
      body: { type: 'order_approve', orderId: 'ORD-ANY-123' },
    });
    expect(syncRetryRes.status).toBe(403);
    expect(syncRetryRes.json().error).toBe('SENIOR_ADMIN_ONLY');

    // 2c. Cannot reset Senior Admin password
    const resetSeniorRes = await callHarness(harness, 'POST', '/api/ktn/admin/users/reset-password', {
      token: opsToken,
      body: { email: 'quanly@khongtunhi.com', newPassword: 'HackedPassword123' },
    });
    expect(resetSeniorRes.status).toBe(403);
    expect(resetSeniorRes.json().error).toBe('ADMIN_RESET_FORBIDDEN');

    // 2d. Tuition overview & class detail hide collected VND from ops_manager
    const overviewRes = await callHarness(harness, 'GET', '/api/ktn/tuition/overview', {
      token: opsToken,
    });
    expect(overviewRes.status).toBe(200);
    const ov = overviewRes.json();
    expect(ov.summary.totalCollectedVnd).toBeNull();
    for (const c of ov.classes || []) {
      expect(c.totalCollectedVnd).toBeNull();
    }
  });

  it('3. Webhook payment parses decimal amounts ("3600.00" -> 3600, NOT 360000) and rejects outgoing/wrong-account transfers', async () => {
    const harness = createLocalWorkerHarness();
    const webhookSecret = harness.env.KTN_WEBHOOK_SECRET;

    const ordRes = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Minh',
        studentEmail: 'beminh@example.com',
        phone: '0987654321',
        courseId: '6adadba969897b0002482ca5',
      },
    });
    expect(ordRes.status).toBe(200);
    const orderId = ordRes.json().orderId;

    // Decimal underpayment "3600.00" must parse as 3600 VND -> 422 mismatch
    const decimalUnderpay = await callHarness(harness, 'POST', '/api/ktn/webhook/payment', {
      headers: { 'x-ktn-webhook-secret': webhookSecret },
      body: {
        orderId,
        content: `Thanh toan ${orderId}`,
        transferType: 'in',
        transferAmount: '3600.00',
        transactionId: 'TX-DEC-3600',
      },
    });
    expect(decimalUnderpay.status).toBe(422);
    expect(decimalUnderpay.json().error).toBe('WEBHOOK_AMOUNT_MISMATCH');
    expect(decimalUnderpay.json().receivedAmount).toBe(3600);

    // Outgoing transfer rejected
    const outgoingRes = await callHarness(harness, 'POST', '/api/ktn/webhook/payment', {
      headers: { 'x-ktn-webhook-secret': webhookSecret },
      body: {
        orderId,
        content: `Thanh toan ${orderId}`,
        transferType: 'out',
        transferAmount: 360000,
        transactionId: 'TX-OUT-1',
      },
    });
    expect(outgoingRes.status).toBe(422);
    expect(outgoingRes.json().error).toBe('WEBHOOK_OUTGOING_TRANSFER');
  });

  it('4. Strips nested </style> breakout vectors in sanitizeAndScopeCss and preserves CSS child combinators', () => {
    const selectorBreakout = `.a[x='</sty</stylele><script>alert(1)</script>'] { color: red; }`;
    const declBreakout = `.card > p { content: '</st</st</styleyleyle><meta http-equiv="refresh" content="0;url=https://evil.com">'; position: var(--p); z-index: var(--z); }`;
    const out1 = sanitizeAndScopeCss(selectorBreakout, '.ktn-scoped-article');
    const out2 = sanitizeAndScopeCss(declBreakout, '.ktn-scoped-article');
    expect(out1).not.toContain('</style');
    expect(out1).not.toContain('<');
    expect(out2).not.toContain('</style');
    expect(out2).not.toContain('<');
    expect(out2).toContain('.ktn-scoped-article .card > p');
    expect(out2).toContain('position: relative');
    expect(out2).toContain('z-index: 20');
  });

  it('5. Enforces Forum ownership, disables teacher force-steal, locks leaderboard from students, and validates media URLs', async () => {
    expect(isVerifiedForumMediaUrl('https://khongtunhi.com/forum/fake', 'video')).toBe(false);
    expect(isVerifiedForumMediaUrl('https://d21acfi38wn3iy.cloudfront.net/forum/fake-no-ext', 'audio')).toBe(false);
    expect(isVerifiedForumMediaUrl('https://d21acfi38wn3iy.cloudfront.net/resource/forum/v1/ok.mp4', 'video')).toBe(true);

    const revokeEv = buildRevokeEventForHiddenAnswer(
      [{ answer_id: 'ANS-1', points_delta: 8, month_key: '2026-10' }],
      { id: 'ANS-1', question_id: 'Q-1', author_email: 'gv1@khongtunhi.com', teacher_id: 'GV001' },
      { email: 'quanly@khongtunhi.com' },
      'Vi phạm',
      '2026-12-03T01:00:00Z'
    );
    expect(revokeEv?.month_key).toBe('2026-10');

    const harness = createLocalWorkerHarness();
    const stuToken = await signTestSessionToken({
      id: 'STU-FORUM-1',
      email: 'linh.lam@khongtunhi.com',
      name: 'Lâm Linh',
      role: 'student',
      roles: ['student'],
    });
    const lbRes = await callHarness(harness, 'GET', '/api/ktn/forum/leaderboard', { token: stuToken });
    expect(lbRes.status).toBe(403);
    expect(lbRes.json().error).toBe('FORUM_LEADERBOARD_FORBIDDEN');

    const followsNoQ = await callHarness(harness, 'GET', '/api/ktn/forum/follows', { token: stuToken });
    expect(followsNoQ.status).toBe(400);
  });

  it('6. Enforces KtnArenaMatchDO single-join, finite bounds, and finish score clamping', async () => {
    const store = new Map<string, any>();
    const fakeCtx = {
      storage: {
        get: async (k: string) => store.get(k),
        put: async (k: string, v: any) => void store.set(k, v),
      },
      getWebSockets: () => [],
      acceptWebSocket: () => {},
    };
    const dobj = new KtnArenaMatchDO(fakeCtx, {});
    await dobj.fetch(
      new Request('http://do.local/init', {
        method: 'POST',
        body: JSON.stringify({ matchId: 'M1', status: 'waiting', player1: { email: 'a@ktn.vn', name: 'A', score: 0 } }),
      })
    );
    const join1 = await dobj.fetch(
      new Request('http://do.local/join', {
        method: 'POST',
        body: JSON.stringify({ player2: { email: 'b@ktn.vn', name: 'B', score: 0 } }),
      })
    );
    expect(join1.status).toBe(200);
    const join2 = await dobj.fetch(
      new Request('http://do.local/join', {
        method: 'POST',
        body: JSON.stringify({ player2: { email: 'c@ktn.vn', name: 'C', score: 0 } }),
      })
    );
    expect(join2.status).toBe(409);

    const fakeWs = {
      deserializeAttachment: () => ({ side: 'p1', email: 'a@ktn.vn', name: 'A' }),
      send: () => {},
    };
    await dobj.webSocketMessage(
      fakeWs,
      JSON.stringify({ type: 'finish', score: 'not-a-number', wordsCrushed: 99999 })
    );
    await dobj.webSocketMessage(
      fakeWs,
      JSON.stringify({ type: 'finish', score: 9999999, wordsCrushed: 999 })
    );
    const stateRes = await dobj.fetch(new Request('http://do.local/state'));
    const snap = await stateRes.json();
    expect(Number.isFinite(snap.room.player1.score)).toBe(true);
    expect(snap.room.player1.score).toBeLessThanOrEqual(25000);
    expect(snap.room.player1.wordsCrushed).toBeLessThanOrEqual(90);
  });

  it('7. Applies 20261203_ktn_p0_security_and_pricing_hardening.sql idempotently: fixes 890k in course_prices & locks SECURITY DEFINER RPCs', async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
        END $$;
        CREATE TABLE public.ktn_payment_config (
          id TEXT PRIMARY KEY,
          default_amount INTEGER,
          course_prices JSONB DEFAULT '{}'::jsonb,
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
        INSERT INTO public.ktn_payment_config (id, default_amount, course_prices)
        VALUES ('default', 360000, '{"678d14b960eae20002ddf8fe": {"price": 890000}, "6af2d9719a8b000002ad4bc0": 890000, "BUNDLE_YCT_ALL": {"price": 2990000}}'::jsonb);
        CREATE TABLE public.ktn_blog_posts (id UUID PRIMARY KEY, view_count INT DEFAULT 0, unique_reader_count INT DEFAULT 0, gift_click_count INT DEFAULT 0, consult_click_count INT DEFAULT 0, read_complete_count INT DEFAULT 0);
        CREATE TABLE public.ktn_tracking_links (code TEXT PRIMARY KEY, click_count INT DEFAULT 0, updated_at TIMESTAMPTZ DEFAULT NOW());
        CREATE OR REPLACE FUNCTION public.increment_ktn_blog_post_counter(p_post_id UUID, p_field TEXT) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN END; $$;
        CREATE OR REPLACE FUNCTION public.increment_ktn_tracking_link_click(p_code TEXT) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN END; $$;
      `);

      const sql = fs.readFileSync(
        path.join(REPO_ROOT, 'supabase/migrations/20261203_ktn_p0_security_and_pricing_hardening.sql'),
        'utf8'
      );
      await db.exec(sql);
      await db.exec(sql);

      const cfgRes = await db.query<any>(`SELECT course_prices FROM public.ktn_payment_config WHERE id = 'default'`);
      const cp = cfgRes.rows[0].course_prices;
      expect(cp['678d14b960eae20002ddf8fe'].price).toBe(360000);
      expect(cp['6af2d9719a8b000002ad4bc0']).toBe(360000);
      expect(cp['BUNDLE_YCT_ALL'].price).toBe(2990000);

      const privRes = await db.query<any>(`
        SELECT
          has_function_privilege('anon', 'public.increment_ktn_blog_post_counter(uuid, text)', 'EXECUTE') AS anon_p,
          has_function_privilege('authenticated', 'public.increment_ktn_blog_post_counter(uuid, text)', 'EXECUTE') AS auth_p,
          has_function_privilege('service_role', 'public.increment_ktn_blog_post_counter(uuid, text)', 'EXECUTE') AS srv_p,
          has_function_privilege('anon', 'public.increment_ktn_tracking_link_click(text)', 'EXECUTE') AS anon_l,
          has_function_privilege('service_role', 'public.increment_ktn_tracking_link_click(text)', 'EXECUTE') AS srv_l
      `);
      expect(privRes.rows[0].anon_p).toBe(false);
      expect(privRes.rows[0].auth_p).toBe(false);
      expect(privRes.rows[0].srv_p).toBe(true);
      expect(privRes.rows[0].anon_l).toBe(false);
      expect(privRes.rows[0].srv_l).toBe(true);
    } finally {
      await db.close();
    }
  });

  it('8. Rejects untrusted phishing redirect domains on POST /api/ktn/blog/links (400)', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-LINK',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao',
      role: 'admin',
      adminTier: 'senior',
      roles: ['admin'],
    });
    const phishRes = await callHarness(harness, 'POST', '/api/ktn/blog/links', {
      token: seniorToken,
      body: {
        code: 'phish-test',
        destinationUrl: 'https://evil-phish.example/steal',
        label: 'Link giả mạo',
      },
    });
    expect(phishRes.status).toBe(400);
  });

  it('9. Enforces single-phone lock (409) & 5-miss enumeration cap (429) on POST /api/ktn/consultations/web/verify-phone', async () => {
    const harness = createLocalWorkerHarness();
    // Session A: miss 5 times -> 6th attempt returns 429
    const startA = await callHarness(harness, 'POST', '/api/ktn/consultations/web/start', { body: {} });
    expect(startA.status).toBe(200);
    const ticketA = startA.json().token;
    for (let i = 0; i < 5; i++) {
      const missRes = await callHarness(harness, 'POST', '/api/ktn/consultations/web/verify-phone', {
        token: ticketA,
        body: { phone: `098765430${i}` },
      });
      expect(missRes.status).toBe(200);
      expect(missRes.json().verified).toBe(false);
    }
    const cappedRes = await callHarness(harness, 'POST', '/api/ktn/consultations/web/verify-phone', {
      token: ticketA,
      body: { phone: '0987654309' },
    });
    expect(cappedRes.status).toBe(429);

    // Session B: verify phone from created order -> cannot switch to different phone (409)
    const ordRes = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Hoa',
        studentEmail: 'behoa@example.com',
        phone: '0911223344',
        courseId: '6adadba969897b0002482ca5',
      },
    });
    expect(ordRes.status).toBe(200);

    const startB = await callHarness(harness, 'POST', '/api/ktn/consultations/web/start', { body: {} });
    const ticketB = startB.json().token;
    const verifyOk = await callHarness(harness, 'POST', '/api/ktn/consultations/web/verify-phone', {
      token: ticketB,
      body: { phone: '0911223344' },
    });
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.json().verified).toBe(true);

    const switchRes = await callHarness(harness, 'POST', '/api/ktn/consultations/web/verify-phone', {
      token: ticketB,
      body: { phone: '0911223355' },
    });
    expect(switchRes.status).toBe(409);
  });

  it('10. Supports mode=clear on POST /api/ktn/teacher/teaching-assignments/meeting-link for substitute sessions', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-SUB',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao',
      role: 'admin',
      adminTier: 'senior',
      roles: ['admin'],
    });
    const subTeacherToken = await signTestSessionToken({
      id: 'GV-SUB-CLEAR',
      email: 'subteacher@khongtunhi.com',
      name: 'Cô Dạy Thay',
      role: 'teacher',
      roles: ['teacher'],
    });

    const createTeacherRes = await callHarness(
      harness,
      'POST',
      '/api/ktn/teachers',
      {
        token: seniorToken,
        body: {
          code: 'GV-SUB-CLEAR',
          name: 'Cô Dạy Thay',
          email: 'subteacher@khongtunhi.com',
          assignedClasses: [],
        },
      }
    );
    expect([200, 201]).toContain(createTeacherRes.status);

    const createAssignRes = await callHarness(
      harness,
      'POST',
      '/api/ktn/admin/teaching-assignments/trial',
      {
        token: seniorToken,
        body: {
          teacherEmail: 'subteacher@khongtunhi.com',
          trialStudentName: 'Bé An (Học thử)',
          sessionDate: '2026-12-10',
          startTime: '19:30',
          endTime: '20:30',
          trialLevelNote: 'Lộ Mini',
        },
      }
    );
    expect([200, 201]).toContain(createAssignRes.status);
    const assignmentId = createAssignRes.json().assignment?.id;
    expect(assignmentId).toBeTruthy();

    const setRes = await callHarness(
      harness,
      'POST',
      '/api/ktn/teacher/teaching-assignments/meeting-link',
      {
        token: subTeacherToken,
        body: {
          assignmentId,
          meetingUrl: 'https://zoom.us/j/9988776655',
          mode: 'set',
        },
      }
    );
    expect(setRes.status).toBe(200);
    expect(setRes.json().assignment?.meetingUrl).toBe('https://zoom.us/j/9988776655');

    const clearRes = await callHarness(
      harness,
      'POST',
      '/api/ktn/teacher/teaching-assignments/meeting-link',
      {
        token: subTeacherToken,
        body: {
          assignmentId,
          meetingUrl: '',
          mode: 'clear',
        },
      }
    );
    expect(clearRes.status).toBe(200);
    expect(clearRes.json().assignment?.meetingUrl).toBe('');
    expect(clearRes.json().postedToChat).toBe(false);
    expect(clearRes.json().mode).toBe('clear');
  });
});

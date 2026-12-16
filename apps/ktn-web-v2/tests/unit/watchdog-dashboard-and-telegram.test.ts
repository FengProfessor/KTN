// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  buildAiFixPrompt,
  handleWatchdogRequest,
  recordWatchdogEvent,
  runWatchdogPatrol,
  runWatchdogScheduledJobs,
  signWatchdogOwnerToken,
  translateToPlainVietnamese,
// @ts-ignore Watchdog worker ESM module
} from '../../../../watchdog-worker.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
import {
  createTestWorld,
  loadWorkerInstance,
// @ts-ignore Root E2E harness ESM module
} from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const JARGON_FORBIDDEN_RE = /\b(?:webhook|crm|lms|sku|json|http|web\s*push|api)\b|-test\b/i;

function extractVisibleHtmlText(html: string): string {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function createInMemoryDlpDeps(overrides: {
  nowRef?: { ms: number };
  tgCalls?: Array<{ url: string; body: any }>;
  probeStatusMap?: Record<string, number>;
  dbState?: {
    provisioningJobs?: any[];
    orders?: any[];
    payments?: any[];
    consultMsgs?: any[];
  };
  verifyOwner?: (env: any, pass: string) => Promise<boolean>;
  reconcile?: (env: any) => Promise<{ ok: boolean; fixedCount: number; message: string }>;
} = {}) {
  const rows = new Map<string, any>();
  const nowRef = overrides.nowRef || { ms: Date.UTC(2026, 11, 16, 0, 30, 0) }; // 07:30 VN
  const tgCalls = overrides.tgCalls || [];

  const jsonResponse = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
    });

  const supabaseRequest = async (_env: any, path: string, opts: any = {}) => {
    const cleanPath = String(path || '');
    const method = String(opts?.method || 'GET').toUpperCase();

    if (cleanPath.startsWith('ktn_dlp_alerts')) {
      if (method === 'POST') {
        const row = opts.body;
        rows.set(row.id, { ...row });
        return { ok: true, status: 201, data: [row] };
      }
      if (method === 'PATCH') {
        const idMatch = cleanPath.match(/[?&]id=eq\.([^&]+)/);
        const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
        const existing = rows.get(targetId);
        if (existing) {
          Object.assign(existing, opts.body || {});
          rows.set(targetId, existing);
        }
        return { ok: true, status: 200, data: [] };
      }
      if (method === 'DELETE') {
        const roomMatch = cleanPath.match(/room_id=eq\.([^&]+)/);
        const ltMatch = cleanPath.match(/created_at=lt\.([^&]+)/);
        const roomTarget = roomMatch ? decodeURIComponent(roomMatch[1]) : '';
        const cutoff = ltMatch ? Date.parse(decodeURIComponent(ltMatch[1])) : Infinity;
        for (const [k, v] of rows.entries()) {
          if ((!roomTarget || v.room_id === roomTarget) && Date.parse(v.created_at) < cutoff) {
            rows.delete(k);
          }
        }
        return { ok: true, status: 200, data: [] };
      }
      // GET
      const idMatch = cleanPath.match(/[?&]id=eq\.([^&]+)/);
      const roomMatch = cleanPath.match(/[?&]room_id=eq\.([^&]+)/);
      const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null;
      const targetRoom = roomMatch ? decodeURIComponent(roomMatch[1]) : null;
      const out = Array.from(rows.values()).filter((r) => {
        if (targetId && r.id !== targetId) return false;
        if (targetRoom && r.room_id !== targetRoom) return false;
        return true;
      });
      return { ok: true, status: 200, data: out };
    }

    if (cleanPath.startsWith('ktn_payment_config')) {
      return { ok: true, status: 200, data: [{ id: 'default' }] };
    }
    if (cleanPath.startsWith('ktn_provisioning_jobs')) {
      return { ok: true, status: 200, data: overrides.dbState?.provisioningJobs || [] };
    }
    if (cleanPath.startsWith('ktn_orders')) {
      return { ok: true, status: 200, data: overrides.dbState?.orders || [] };
    }
    if (cleanPath.startsWith('ktn_consultation_payments')) {
      return { ok: true, status: 200, data: overrides.dbState?.payments || [] };
    }
    if (cleanPath.startsWith('ktn_consultation_messages')) {
      return { ok: true, status: 200, data: overrides.dbState?.consultMsgs || [] };
    }
    if (cleanPath.startsWith('ktn_push_delivery_logs')) {
      return { ok: true, status: 200, data: [] };
    }
    return { ok: true, status: 200, data: [] };
  };

  const mockFetch = async (url: string, init: any = {}) => {
    const rawBody = init?.body ? String(init.body) : '';
    let body: any = {};
    if (rawBody) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = Object.fromEntries(new URLSearchParams(rawBody).entries());
      }
    }
    tgCalls.push({ url: String(url), body });
    if (String(url).endsWith('/getMe')) {
      return jsonResponse({ ok: true, result: { id: 999, username: 'ktn_watchdog_test_bot' } });
    }
    if (String(url) === 'https://oauth2.googleapis.com/token') {
      return jsonResponse({
        access_token: 'mock-google-access-token',
        refresh_token: 'mock-google-refresh-token',
        expires_in: 3600,
        token_type: 'Bearer',
      });
    }
    if (String(url) === 'https://www.googleapis.com/oauth2/v2/userinfo') {
      return jsonResponse({ email: 'quota.owner@gmail.com' });
    }
    return jsonResponse({ ok: true, result: { message_id: tgCalls.length } });
  };

  const probeFetch = async (url: string) => {
    const p = new URL(url).pathname;
    const status = overrides.probeStatusMap?.[p] ?? 200;
    return new Response('ok', { status });
  };

  const env = {
    KTN_SESSION_SECRET: 'test-watchdog-hmac-secret-2026',
    KTN_WATCHDOG_PASSCODE: 'OwnerSecret#2026',
    KTN_CONSULTATION_PUBLIC_URL: 'https://khongtunhi.com',
    GEMINI_API_KEY: 'test-gemini',
  };

  const deps: any = {
    supabaseRequest,
    jsonResponse,
    fetch: mockFetch,
    probeFetch,
    nowMs: () => nowRef.ms,
    verifyOwnerInitialPasscode:
      overrides.verifyOwner ||
      (async (e: any, pass: string) => pass === e.KTN_WATCHDOG_PASSCODE),
    reconcileFailedProvisioning:
      overrides.reconcile ||
      (async () => {
        if (overrides.dbState?.provisioningJobs) overrides.dbState.provisioningJobs = [];
        return { ok: true, fixedCount: 1, message: 'Đã đồng bộ lại thành công 1 hồ sơ bị kẹt.' };
      }),
  };

  return { env, deps, rows, nowRef, tgCalls };
}

describe('Watchdog 7-Role Error Dashboard & 1-Tap Telegram Bot', () => {
  it('translates all 7 roles into 0%-jargon Vietnamese while keeping full technical prompt for AI', () => {
    const scenarios = [
      { kind: 'client_error', role: 'guest', screenPath: '/tu-van', lastActionLabel: 'Gửi câu hỏi' },
      { kind: 'upload_failed', role: 'student', screenPath: '/learning', actorEmail: 'be@khongtunhi.com' },
      { kind: 'server_500', role: 'teacher', endpoint: '/api/ktn/attendance', method: 'POST', statusCode: 500 },
      { kind: 'consultation_delivery_failed', role: 'advisor', screenPath: '/admin/consultations' },
      { kind: 'server_500', role: 'writer', endpoint: '/api/ktn/blog/posts', method: 'POST', statusCode: 500 },
      { kind: 'provisioning_failed', role: 'ops', screenPath: '/admin/students', errorCode: 'PROVISIONING_FAILED' },
      { kind: 'paid_order_stuck', role: 'admin', adminTier: 'senior', screenPath: '/admin/orders' },
    ];

    const buckets = new Set<string>();
    for (const s of scenarios) {
      const tr = translateToPlainVietnamese(s);
      buckets.add(tr.roleBucket);
      expect(tr.plainTitle.length).toBeGreaterThan(8);
      expect(tr.plainReason.length).toBeGreaterThan(8);
      expect(JARGON_FORBIDDEN_RE.test(tr.plainTitle)).toBe(false);
      expect(JARGON_FORBIDDEN_RE.test(tr.plainReason)).toBe(false);
      expect(JARGON_FORBIDDEN_RE.test(tr.plainScreen)).toBe(false);

      const prompt = buildAiFixPrompt({
        fingerprint: 'abcdef1234567890',
        ...tr,
        count: 3,
        affectedUsersCount: 2,
        technicalContext: {
          screenPath: s.screenPath,
          endpoint: s.endpoint,
          method: s.method,
          statusCode: s.statusCode,
          errorCode: s.errorCode,
          lastActionLabel: s.lastActionLabel,
        },
      });
      expect(prompt).toContain(tr.roleBucket);
      expect(prompt).toContain(tr.plainTitle);
    }

    expect(Array.from(buckets).sort()).toEqual([
      'advisor',
      'guest',
      'ops',
      'senior',
      'student',
      'teacher',
      'writer',
    ]);
  });

  it('enforces owner-only auth on /suc-khoe-web and personal passcode lockout', async () => {
    const { env, deps } = createInMemoryDlpDeps();

    // Unauthenticated HTML shows login gate + noindex
    const gateRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/suc-khoe-web'),
      env,
      null,
      deps
    );
    expect(gateRes.status).toBe(200);
    expect(gateRes.headers.get('X-Robots-Tag')).toContain('noindex');
    const gateHtml = await gateRes.text();
    expect(gateHtml).toContain('Mở Bảng Sức Khỏe Web');
    expect(JARGON_FORBIDDEN_RE.test(extractVisibleHtmlText(gateHtml))).toBe(false);

    // Unauthenticated overview API returns 401
    const unauthApi = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/overview'),
      env,
      null,
      deps
    );
    expect(unauthApi.status).toBe(401);

    // Wrong passcode rejected
    const badLogin = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'wrong-ops-pass' }),
      }),
      env,
      null,
      deps
    );
    expect(badLogin.status).toBe(401);

    // Initial owner login succeeds & returns HttpOnly cookie
    const goodLogin = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'OwnerSecret#2026' }),
      }),
      env,
      null,
      deps
    );
    expect(goodLogin.status).toBe(200);
    const { token } = await goodLogin.json();
    expect(token).toBeTruthy();

    // Set personal passcode -> initial shared passcode must no longer unlock
    const setPassRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/passcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ newPasscode: 'MyPrivatePass#999' }),
      }),
      env,
      null,
      deps
    );
    expect(setPassRes.status).toBe(200);

    const oldPassRetry = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'OwnerSecret#2026' }),
      }),
      env,
      null,
      deps
    );
    expect(oldPassRetry.status).toBe(401);

    const newPassLogin = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'MyPrivatePass#999' }),
      }),
      env,
      null,
      deps
    );
    expect(newPassLogin.status).toBe(200);

    // Magic link from Telegram sets cookie & renders unlocked dashboard
    const magicToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    const dashRes = await handleWatchdogRequest(
      new Request(`https://khongtunhi.com/suc-khoe-web?t=${encodeURIComponent(magicToken)}`),
      env,
      null,
      deps
    );
    expect(dashRes.status).toBe(200);
    expect(dashRes.headers.get('Set-Cookie')).toContain('ktn_wd_auth=');
    const dashHtml = await dashRes.text();
    expect(dashHtml).toContain('Bảng đèn 7 vai trò');
    expect(JARGON_FORBIDDEN_RE.test(extractVisibleHtmlText(dashHtml))).toBe(false);
  });

  it('supports 1-tap Telegram pairing, webhook actions, 20m anti-spam cooldown, morning digest, and patrol/repair', async () => {
    const tgCalls: Array<{ url: string; body: any }> = [];
    const nowRef = { ms: Date.UTC(2026, 11, 16, 0, 30, 0) }; // 07:30 VN
    const probeStatusMap: Record<string, number> = { '/tu-van': 502 };
    const dbState = {
      provisioningJobs: [
        { operation_id: 'OP-1', target_email: 'stuck@khongtunhi.com', error_message: 'Timeout' },
      ],
      orders: [],
      payments: [],
      consultMsgs: [],
    };
    const { env, deps } = createInMemoryDlpDeps({ nowRef, tgCalls, probeStatusMap, dbState });

    const ownerToken = await signWatchdogOwnerToken(env, 3600, nowRef.ms);
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };

    // 1. Configure BotFather token -> sets webhook & creates 1-tap start link
    const cfgRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram/configure', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ botToken: '123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO' }),
      }),
      env,
      null,
      deps
    );
    expect(cfgRes.status).toBe(200);
    const cfgData = await cfgRes.json();
    expect(cfgData.botUsername).toBe('ktn_watchdog_test_bot');
    expect(cfgData.startLink).toContain('https://t.me/ktn_watchdog_test_bot?start=');

    const setWhCall = tgCalls.find((c) => c.url.endsWith('/setWebhook'));
    expect(setWhCall?.body?.secret_token).toBeTruthy();
    const webhookSecret = setWhCall!.body.secret_token;

    // Wrong webhook secret rejected
    const badWh = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'bad' },
        body: JSON.stringify({ message: { chat: { id: 777 }, text: `/start ${cfgData.pairingCode}` } }),
      }),
      env,
      null,
      deps
    );
    expect(badWh.status).toBe(403);

    // 2. Owner taps Start in Telegram -> locks chatId 555001
    const pairRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': webhookSecret },
        body: JSON.stringify({
          message: {
            chat: { id: 555001 },
            from: { first_name: 'Phong' },
            text: `/start ${cfgData.pairingCode}`,
          },
        }),
      }),
      env,
      null,
      deps
    );
    expect(pairRes.status).toBe(200);
    expect((await pairRes.json()).paired).toBe(true);

    // Stranger chat cannot trigger commands
    const msgCountBeforeStranger = tgCalls.length;
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': webhookSecret },
        body: JSON.stringify({ message: { chat: { id: 999999 }, text: '/trangthai' } }),
      }),
      env,
      null,
      deps
    );
    expect(tgCalls.length).toBe(msgCountBeforeStranger);

    // 3. Real teacher error fires immediately once; repeat in 5 mins does NOT spam; warning does NOT ping
    const beforeAlerts = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).length;
    await recordWatchdogEvent(env, deps, {
      kind: 'server_500',
      role: 'teacher',
      actorEmail: 'gv1@khongtunhi.com',
      endpoint: '/api/ktn/attendance',
      statusCode: 500,
    });
    const afterFirst = tgCalls.filter((c) => c.url.endsWith('/sendMessage'));
    expect(afterFirst.length).toBe(beforeAlerts + 1);
    expect(afterFirst[afterFirst.length - 1].body.text).toContain('Giáo viên');
    expect(JARGON_FORBIDDEN_RE.test(afterFirst[afterFirst.length - 1].body.text)).toBe(false);

    nowRef.ms += 5 * 60 * 1000;
    await recordWatchdogEvent(env, deps, {
      kind: 'server_500',
      role: 'teacher',
      actorEmail: 'gv2@khongtunhi.com',
      endpoint: '/api/ktn/attendance',
      statusCode: 500,
    });
    await recordWatchdogEvent(env, deps, {
      kind: 'network_timeout',
      role: 'student',
      endpoint: '/api/ktn/learning-progress',
      lastActionLabel: 'Đánh dấu hoàn thành',
    });
    expect(tgCalls.filter((c) => c.url.endsWith('/sendMessage')).length).toBe(beforeAlerts + 1);

    // 4. Advance to 08:15 VN (45m >= 20m cooldown, minute % 15 === 0) -> patrol picks up /tu-van 502 + stuck job, flushes repeat teacher error, sends morning digest
    nowRef.ms = Date.UTC(2026, 11, 16, 1, 15, 0); // 08:15 VN
    const schedOut = await runWatchdogScheduledJobs(env, null, deps, { nowMs: nowRef.ms, cronExpr: '*/5 * * * *' });
    const allMsgs = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).map((c) => c.body.text);
    const flushedMsg = allMsgs.find((t) => t.includes('BÁO LẠI LỖI ĐANG LẶP') && t.includes('+1 lần'));
    expect(flushedMsg, `schedOut=${JSON.stringify(schedOut)} | allMsgs=${JSON.stringify(allMsgs)}`).toBeTruthy();
    expect(allMsgs.some((t) => t.includes('ĐIỂM DANH SỨC KHỎE WEB SÁNG'))).toBe(true);

    // 5. Inspect overview: verify /tu-van down, stuck job, teacher error, student warning
    const ovRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/overview', { headers: authHeaders }),
      env,
      null,
      deps
    );
    const ov = await ovRes.json();
    const provGroup = ov.groups.find((g: any) => g.repairKind === 'reconcile_sync');
    expect(provGroup).toBeTruthy();

    // Verify 4 quotaMeters and 4 systemLimits with 0% technical jargon
    expect(Array.isArray(ov.quotaMeters)).toBe(true);
    expect(ov.quotaMeters.map((m: any) => m.key)).toEqual([
      'db_capacity',
      'server_requests',
      'ai_replies',
      'watchdog_storage',
    ]);
    for (const m of ov.quotaMeters) {
      expect(JARGON_FORBIDDEN_RE.test(`${m.label} ${m.usedLabel} ${m.limitLabel} ${m.detail}`)).toBe(false);
    }
    expect(Array.isArray(ov.systemLimits)).toBe(true);
    expect(ov.systemLimits.length).toBe(4);
    for (const grp of ov.systemLimits) {
      expect(JARGON_FORBIDDEN_RE.test(grp.title)).toBe(false);
      for (const item of grp.items) {
        expect(JARGON_FORBIDDEN_RE.test(`${item.label} ${item.limit}`)).toBe(false);
      }
    }

    // 6. Trigger 1-tap repair on stuck job -> resolves cleanly
    const repairRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/action', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ action: 'repair', fingerprint: provGroup.fingerprint }),
      }),
      env,
      null,
      deps
    );
    expect(repairRes.status).toBe(200);
    expect((await repairRes.json()).group.status).toBe('resolved');

    // Fix /tu-van & re-patrol -> auto-resolves probe_down
    probeStatusMap['/tu-van'] = 200;
    await runWatchdogPatrol(env, deps);
    const ovAfter = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', { headers: authHeaders }),
        env,
        null,
        deps
      )
    ).json();
    const tuVanProbe = ovAfter.groups.find((g: any) => g.technicalContext?.screenPath === '/tu-van');
    expect(tuVanProbe?.status).toBe('resolved');

    // Callback wd:ai:<fp> replies with <pre> technical AI prompt
    const teacherGroup = ovAfter.groups.find((g: any) => g.roleBucket === 'teacher');
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': webhookSecret },
        body: JSON.stringify({
          callback_query: {
            id: 'cb-1',
            data: `wd:ai:${teacherGroup.fingerprint}`,
            message: { chat: { id: 555001 } },
          },
        }),
      }),
      env,
      null,
      deps
    );
    const aiCopyMsg = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).slice(-1)[0];
    expect(aiCopyMsg.body.text).toContain('<pre>');
    expect(aiCopyMsg.body.text).toContain('/api/ktn/attendance');
  });

  it('pairs first owner on bare /start when deep-link param is stripped and rejects subsequent strangers', async () => {
    const tgCalls: Array<{ url: string; body: any }> = [];
    const { env, deps } = createInMemoryDlpDeps({ tgCalls });
    const ownerToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ botToken: '123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO' }),
      }),
      env,
      null,
      deps
    );
    const whSecret = tgCalls.find((c) => c.url.endsWith('/setWebhook'))!.body.secret_token;

    // Bare /start from owner pairs immediately
    const bareRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({ message: { chat: { id: 888001 }, from: { first_name: 'ChuWeb' }, text: '/start' } }),
      }),
      env,
      null,
      deps
    );
    expect(bareRes.status).toBe(200);
    expect((await bareRes.json()).paired).toBe(true);

    // Subsequent message from stranger is blocked
    const beforeStranger = tgCalls.length;
    const strangerRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({ message: { chat: { id: 888999 }, text: 'ok' } }),
      }),
      env,
      null,
      deps
    );
    expect(strangerRes.status).toBe(200);
    expect((await strangerRes.json()).ignored).toBe('UNAUTHORIZED_CHAT');
    expect(tgCalls.length).toBe(beforeStranger);
  });

  it('alerts Telegram when a free-tier quota meter crosses 80% threshold', async () => {
    const tgCalls: Array<{ url: string; body: any }> = [];
    const { env, deps, rows } = createInMemoryDlpDeps({ tgCalls });
    const ownerToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ botToken: '123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO' }),
      }),
      env,
      null,
      deps
    );
    const whSecret = tgCalls.find((c) => c.url.endsWith('/setWebhook'))!.body.secret_token;
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({ message: { chat: { id: 888001 }, from: { first_name: 'ChuWeb' }, text: '/start' } }),
      }),
      env,
      null,
      deps
    );

    // Seed 85,000/100,000 traffic today (85% >= 80%) via getAndFlushTrafficCount
    deps.getAndFlushTrafficCount = async () => 85000;
    const beforeMsgs = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).length;
    const patrol = await runWatchdogPatrol(env, deps);
    const reqMeter = patrol.quotaMeters.find((m: any) => m.key === 'server_requests');
    expect(reqMeter.percent).toBe(85);
    expect(reqMeter.status).toBe('danger');

    const sentAfter = tgCalls.filter((c) => c.url.endsWith('/sendMessage'));
    expect(sentAfter.length).toBe(beforeMsgs + 1);
    expect(sentAfter[sentAfter.length - 1].body.text).toContain('85%');
    expect(JARGON_FORBIDDEN_RE.test(sentAfter[sentAfter.length - 1].body.text)).toBe(false);
    expect(Array.from(rows.keys()).some((k) => k.startsWith('WD_ERR_'))).toBe(true);
  });

  it('supports 2-step remote Gemini autofix via Telegram /sua, 1-tap approve/deploy, and blocks unapproved deploy', async () => {
    const tgCalls: Array<{ url: string; body: any }> = [];
    const { env, deps } = createInMemoryDlpDeps({ tgCalls });
    const ownerToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };

    // 1. Pair Telegram owner & configure GitHub autofix runner secret
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram/configure', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ botToken: '123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO' }),
      }),
      env,
      null,
      deps
    );
    const whSecret = tgCalls.find((c) => c.url.endsWith('/setWebhook'))!.body.secret_token;
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({ message: { chat: { id: 888001 }, from: { first_name: 'ChuWeb' }, text: '/start' } }),
      }),
      env,
      null,
      deps
    );
    const cfgGhRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'configure_github',
          githubPat: 'ghp_test_token_1234567890',
          githubRepo: 'FengProfessor/KTN',
          autofixSecret: 'af_secret_9876543210',
        }),
      }),
      env,
      null,
      deps
    );
    expect(cfgGhRes.status).toBe(200);

    // 2. Owner sends /sua command on Telegram -> dispatches GitHub workflow propose mode
    const suaRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({
          message: { chat: { id: 888001 }, text: '/sua Đổi dòng chào trang Tư vấn cho thân thiện hơn' },
        }),
      }),
      env,
      null,
      deps
    );
    expect(suaRes.status).toBe(200);
    expect((await suaRes.json()).started).toBe(true);

    const proposeDispatch = tgCalls.find((c) => c.url.includes('/actions/workflows/') && c.body?.inputs?.mode === 'propose');
    expect(proposeDispatch).toBeTruthy();
    const jobId = proposeDispatch!.body.inputs.job_id;
    expect(jobId).toMatch(/^fx_/);

    // Unapproved deploy job fetch MUST be rejected with 403
    const prematureDeploy = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix-job', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Watchdog-Autofix-Secret': 'af_secret_9876543210' },
        body: JSON.stringify({ jobId, mode: 'deploy' }),
      }),
      env,
      null,
      deps
    );
    expect(prematureDeploy.status).toBe(403);

    // 3. Runner fetches prompt cleanly via secret header -> posts proposed callback
    const jobFetchRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix-job', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Watchdog-Autofix-Secret': 'af_secret_9876543210' },
        body: JSON.stringify({ jobId, mode: 'propose' }),
      }),
      env,
      null,
      deps
    );
    expect(jobFetchRes.status).toBe(200);
    expect((await jobFetchRes.json()).job.prompt).toContain('Đổi dòng chào');

    const proposedCb = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix-callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Watchdog-Autofix-Secret': 'af_secret_9876543210' },
        body: JSON.stringify({
          jobId,
          event: 'proposed',
          proposedSha: 'deadbeef1234567890',
          changedFiles: ['consultation-page.mjs'],
          summaryVi: 'Đã cập nhật câu chào ở màn hình Tư vấn gọn gàng và dễ hiểu hơn.',
        }),
      }),
      env,
      null,
      deps
    );
    expect(proposedCb.status).toBe(200);

    const approvalMsg = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).slice(-1)[0];
    expect(approvalMsg.body.text).toContain('CHỜ BẠN DUYỆT');
    expect(JARGON_FORBIDDEN_RE.test(approvalMsg.body.text)).toBe(false);
    expect(JSON.stringify(approvalMsg.body.reply_markup)).toContain(`wd:af_ok:${jobId}`);

    // 4. Owner taps Approve button in Telegram -> dispatches deploy workflow & unlocks autofix-job deploy fetch
    const approveRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({
          callback_query: { id: 'cb-af-1', data: `wd:af_ok:${jobId}`, message: { chat: { id: 888001 } } },
        }),
      }),
      env,
      null,
      deps
    );
    expect(approveRes.status).toBe(200);
    expect((await approveRes.json()).approved).toBe(true);

    const approvedFetch = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix-job', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Watchdog-Autofix-Secret': 'af_secret_9876543210' },
        body: JSON.stringify({ jobId, mode: 'deploy' }),
      }),
      env,
      null,
      deps
    );
    expect(approvedFetch.status).toBe(200);
    expect((await approvedFetch.json()).job.proposedSha).toBe('deadbeef1234567890');

    // 5. Deployed callback notifies Telegram cleanly
    const depCb = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix-callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Watchdog-Autofix-Secret': 'af_secret_9876543210' },
        body: JSON.stringify({ jobId, event: 'deployed', deployedCommit: 'deadbeef1234567890' }),
      }),
      env,
      null,
      deps
    );
    expect(depCb.status).toBe(200);
    const doneMsg = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).slice(-1)[0];
    expect(doneMsg.body.text).toContain('ĐÃ CẬP NHẬT THÀNH CÔNG LÊN WEB THẬT');
    expect(JARGON_FORBIDDEN_RE.test(doneMsg.body.text)).toBe(false);
  });

  it('supports pure Google OAuth quota login/switching via Web dashboard and Telegram /dangnhap', async () => {
    const tgCalls: Array<{ url: string; body: any }> = [];
    const { env, deps } = createInMemoryDlpDeps({ tgCalls });
    const ownerToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };

    // Pair Telegram & configure autofix OAuth client settings
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram/configure', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ botToken: '123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO' }),
      }),
      env,
      null,
      deps
    );
    const whSecret = tgCalls.find((c) => c.url.endsWith('/setWebhook'))!.body.secret_token;
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({ message: { chat: { id: 888001 }, from: { first_name: 'ChuWeb' }, text: '/start' } }),
      }),
      env,
      null,
      deps
    );
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'configure_github',
          githubPat: 'ghp_test_token_1234567890',
          autofixSecret: 'af_sec_oauth_test',
          geminiOauthClientId: 'mock-client-id.apps.googleusercontent.com',
          geminiOauthClientSecret: 'mock-client-secret',
        }),
      }),
      env,
      null,
      deps
    );

    // 1. Start OAuth from Telegram /dangnhap -> sends link button cleanly without jargon
    const dnStartRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({ message: { chat: { id: 888001 }, text: '/dangnhap' } }),
      }),
      env,
      null,
      deps
    );
    expect(dnStartRes.status).toBe(200);
    expect((await dnStartRes.json()).oauthStarted).toBe(true);
    const oauthMsg = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).slice(-1)[0];
    expect(JARGON_FORBIDDEN_RE.test(oauthMsg.body.text)).toBe(false);
    const linkBtnUrl = oauthMsg.body.reply_markup.inline_keyboard[0][0].url;
    expect(linkBtnUrl).toContain('accounts.google.com/o/oauth2/v2/auth');
    expect(linkBtnUrl).toContain('code_challenge_method=S256');

    // 2. Paste Google authorization code directly in Telegram -> switches quota account & passes creds to runner
    const dnDoneRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({ message: { chat: { id: 888001 }, text: '4/0AfTestGoogleAuthCodeXYZ' } }),
      }),
      env,
      null,
      deps
    );
    expect(dnDoneRes.status).toBe(200);
    expect((await dnDoneRes.json()).googleEmail).toBe('quota.owner@gmail.com');

    // 3. Overview displays googleEmail and dispatches fresh geminiOauthCreds to runner propose job
    const ov = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', { headers: authHeaders }),
        env,
        null,
        deps
      )
    ).json();
    expect(ov.autofix.googleEmail).toBe('quota.owner@gmail.com');
    expect(ov.autofix.hasGoogleQuota).toBe(true);

    const startJob = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ action: 'start', instruction: 'Kiểm tra câu chào Tư vấn' }),
        }),
        env,
        null,
        deps
      )
    ).json();
    const runnerPayload = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/autofix-job', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Watchdog-Autofix-Secret': 'af_sec_oauth_test' },
          body: JSON.stringify({ jobId: startJob.job.jobId, mode: 'propose' }),
        }),
        env,
        null,
        deps
      )
    ).json();
    expect(JSON.parse(runnerPayload.job.geminiOauthCreds).refresh_token).toBe('mock-google-refresh-token');
  });

  it('allows robots.txt Disallow: /suc-khoe-web and auto-captures /api/ktn/* HTTP 500 in worker runtime', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    try {
      const worker = loadWorkerInstance({
        fetchImpl: async (input: any, init?: any) => world.pgliteSupabase.fetch(input, init),
      });
      const pending: Promise<unknown>[] = [];
      const ctx = {
        waitUntil(p: Promise<unknown>) {
          pending.push(p);
        },
        passThroughOnException() {},
      };

      const robotsRes = await worker.fetch(new Request('https://khongtunhi.com/robots.txt'), world.env, ctx);
      expect(robotsRes.status).toBe(200);
      expect(await robotsRes.text()).toContain('Disallow: /suc-khoe-web');

      const dashGate = await worker.fetch(new Request('https://khongtunhi.com/suc-khoe-web'), world.env, ctx);
      expect(dashGate.status).toBe(200);
      expect(dashGate.headers.get('X-Robots-Tag')).toContain('noindex');

      // Trigger real HTTP 500 on an authenticated teacher API call (e.g. POST /api/ktn/attendance DB failure) and verify Watchdog captures it
      const teacherToken = await signTestSessionToken({
        id: 'GV-WD-500',
        email: 'giaovien.wd@khongtunhi.com',
        name: 'Cô Giáo Test',
        role: 'teacher',
        roles: ['teacher'],
      });
      await worker.fetch(
        new Request('https://khongtunhi.com/api/ktn/classes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${await signTestSessionToken({
              id: 'ADM-WD-500',
              email: 'quanly@khongtunhi.com',
              name: 'Senior Admin',
              role: 'admin',
              adminTier: 'senior',
              roles: ['admin'],
            })}`,
          },
          body: JSON.stringify({ id: 'WD500', name: 'Lớp Test 500', teacherEmail: 'giaovien.wd@khongtunhi.com' }),
        }),
        world.env,
        ctx
      );
      await Promise.all(pending);
      pending.length = 0;

      // Force Supabase 500 when teacher saves a course order via POST /api/ktn/orders or teacher saves attendance
      const workerWith500 = loadWorkerInstance({
        fetchImpl: async (input: any, init?: any) => {
          const u = typeof input === 'string' ? input : input.url;
          if (u.includes('/rest/v1/ktn_orders')) {
            return new Response(JSON.stringify({ message: 'Simulated orders table outage' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return world.pgliteSupabase.fetch(input, init);
        },
      });
      const failRes = await workerWith500.fetch(
        new Request('https://khongtunhi.com/api/ktn/orders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teacherToken}`,
          },
          body: JSON.stringify({
            courseId: '6adadba969897b0002482ca5',
            studentName: 'Học Viên Test 500',
            studentEmail: 'hv500@example.com',
            phone: '0901234567',
          }),
        }),
        world.env
      );
      expect(failRes.status).toBeGreaterThanOrEqual(500);

      const ownerToken = await signWatchdogOwnerToken(world.env, 3600, Date.now());
      const ovRes = await workerWith500.fetch(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', {
          headers: { Authorization: `Bearer ${ownerToken}` },
        }),
        world.env
      );
      expect(ovRes.status).toBe(200);
      const ovData = await ovRes.json();
      const captured = (ovData.groups || []).find(
        (g: any) => g.technicalContext?.endpoint === '/api/ktn/orders' && Number(g.technicalContext?.statusCode || 0) >= 500
      );
      const dbAlerts = await world.pgliteSupabase.db.query('SELECT id, room_id, reason FROM public.ktn_dlp_alerts');
      expect(
        captured,
        `ovData=${JSON.stringify(ovData)} | dbAlerts=${JSON.stringify(dbAlerts.rows)}`
      ).toBeTruthy();
      expect(captured.roleBucket).toBe('teacher');
    } finally {
      await world.close();
    }
  });
});

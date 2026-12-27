// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  buildAiFixPrompt,
  buildRemoteOwnerTaskPrompt,
  handleWatchdogRequest,
  prepareLatestRepoDeployJob,
  recordWatchdogEvent,
  recordWatchdogServerError,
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
    botMsgCount?: number;
    stuckPush?: any[];
  };
  githubMock?: {
    mainSha?: string;
    mainMessage?: string;
    mainDate?: string;
    pulls?: any[];
    events?: any[];
    compare?: { ahead_by: number; commits: any[] };
    branchCommits?: Record<string, { sha: string; message: string }>;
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
      if (cleanPath.includes('sender=eq.bot')) {
        const cnt = Number(overrides.dbState?.botMsgCount ?? 0);
        return {
          ok: true,
          status: 200,
          data: overrides.dbState?.consultMsgs || [],
          totalCount: cnt,
        };
      }
      return { ok: true, status: 200, data: overrides.dbState?.consultMsgs || [] };
    }
    if (cleanPath.startsWith('ktn_push_delivery_logs')) {
      if (method === 'PATCH') {
        if (overrides.dbState?.stuckPush) overrides.dbState.stuckPush = [];
        return { ok: true, status: 200, data: [], totalCount: 0 };
      }
      const rowsOut = overrides.dbState?.stuckPush || [];
      return { ok: true, status: 200, data: rowsOut, totalCount: rowsOut.length };
    }
    return { ok: true, status: 200, data: [] };
  };

  const mockFetch = async (url: string, init: any = {}) => {
    const rawBody = init?.body ? String(init.body) : '';
    const method = String(init?.method || 'GET').toUpperCase();
    let body: any = {};
    if (rawBody) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = Object.fromEntries(new URLSearchParams(rawBody).entries());
      }
    }
    tgCalls.push({ url: String(url), body: { ...body, _method: method } });
    if (String(url).endsWith('/getMe')) {
      return jsonResponse({ ok: true, result: { id: 999, username: 'ktn_watchdog_test_bot' } });
    }
    const gh = overrides.githubMock || {};
    if (String(url).includes('/commits/main')) {
      return jsonResponse({
        sha: gh.mainSha || 'aaaa111122223333444455556666777788889999',
        commit: {
          message: gh.mainMessage || 'fix: cập nhật lời chào tư vấn',
          committer: { date: gh.mainDate || '2026-12-16T00:00:00.000Z' },
        },
      });
    }
    if (String(url).includes('/commits/')) {
      const br = decodeURIComponent(String(url).split('/commits/')[1].split('?')[0]);
      const match = gh.branchCommits?.[br];
      if (!match) return jsonResponse({ message: 'Not Found' }, 404);
      return jsonResponse({ sha: match.sha, commit: { message: match.message } });
    }
    if (String(url).includes('/pulls?')) {
      return jsonResponse(gh.pulls || []);
    }
    if (String(url).includes('/events?')) {
      return jsonResponse(gh.events || []);
    }
    if (String(url).includes('/compare/')) {
      return jsonResponse(gh.compare || { ahead_by: 0, commits: [] });
    }
    if (String(url).includes('/actions/workflows/')) {
      return new Response(null, { status: 204 });
    }
    if (String(url).includes('/git/refs/heads/') && method === 'DELETE') {
      return new Response(null, { status: 204 });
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
    const { env, deps, rows } = createInMemoryDlpDeps();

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
    const savedCfg = JSON.parse(rows.get('WD_CFG_DEFAULT')?.blocked_content || '{}');
    const magicToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs(), {
      passcodeHash: savedCfg.ownerPasscodeHash || '',
    });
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

  it('supports Antigravity Cloud /debai handoff, 1-tap /phathanh branch/main discovery, jargon scrubbing, and main branch safety', async () => {
    const tgCalls: Array<{ url: string; body: any }> = [];
    const { env, deps } = createInMemoryDlpDeps({
      tgCalls,
      githubMock: {
        mainSha: '1111222233334444555566667777888899990000',
        mainMessage: 'fix: sửa trang tư vấn',
        mainDate: '2026-12-16T00:00:00.000Z',
        compare: { ahead_by: 1, commits: [] },
        pulls: [
          {
            title: 'fix: sửa web push json api lms sku-test ở màn hình tư vấn',
            updated_at: '2026-12-16T00:25:00.000Z',
            head: {
              ref: 'autofix/fix-tu-van-api',
              sha: 'deadbeef1234567890abcdef1234567890abcdef',
            },
          },
        ],
      },
    });
    const ownerToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };

    // 1. Pair Telegram owner & configure GitHub 1-tap release secret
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
          geminiAccountEmail: 'taphong2002vip@gmail.com',
        }),
      }),
      env,
      null,
      deps
    );
    expect(cfgGhRes.status).toBe(200);

    // 2. Owner sends /debai (and alias /sua) on Telegram -> returns clean prompt + Antigravity Cloud link
    const debaiRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({
          message: { chat: { id: 888001 }, text: '/debai Đổi dòng chào trang Tư vấn cho thân thiện hơn' },
        }),
      }),
      env,
      null,
      deps
    );
    expect(debaiRes.status).toBe(200);
    expect((await debaiRes.json()).promptBuilt).toBe(true);
    const debaiMsg = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).slice(-1)[0];
    expect(debaiMsg.body.text).toContain('<pre>');
    expect(debaiMsg.body.text).toContain('Đổi dòng chào trang Tư vấn');
    expect(JSON.stringify(debaiMsg.body.reply_markup)).toContain('https://antigravity.google.com');
    const promptBuildApi = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ action: 'build_prompt', instruction: 'Kiểm tra nút nộp bài' }),
        }),
        env,
        null,
        deps
      )
    ).json();
    expect(promptBuildApi.prompt).toContain('Kiểm tra nút nộp bài');
    expect(promptBuildApi.prompt).toEqual(buildRemoteOwnerTaskPrompt('Kiểm tra nút nộp bài'));

    // 3. Seed an open error group & trigger /phathanh -> auto-detects open PR branch, scrubs jargon, waits for approval
    const errRec = await recordWatchdogEvent(env, deps, {
      kind: 'server_500',
      role: 'advisor',
      endpoint: '/api/ktn/consultations',
      statusCode: 500,
    });
    const prepBtnRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({
          callback_query: {
            id: 'cb-prep-1',
            data: `wd:prep_dep:${errRec.group.fingerprint}`,
            message: { chat: { id: 888001 } },
          },
        }),
      }),
      env,
      null,
      deps
    );
    expect(prepBtnRes.status).toBe(200);
    const prepJson = await prepBtnRes.json();
    expect(prepJson.prepared).toBe(true);
    const jobId = prepJson.jobId;
    expect(jobId).toMatch(/^fx_/);

    const prepMsg = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).slice(-1)[0];
    expect(prepMsg.body.text).toContain('CHỜ BẠN DUYỆT');
    expect(JARGON_FORBIDDEN_RE.test(prepMsg.body.text)).toBe(false);
    expect(JSON.stringify(prepMsg.body.reply_markup)).toContain(`wd:af_ok:${jobId}`);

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
    const deployDispatch = tgCalls.find((c) => c.url.includes('/actions/workflows/') && c.body?.inputs?.mode === 'deploy');
    expect(deployDispatch?.body?.inputs?.job_id).toBe(jobId);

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
    const approvedJob = (await approvedFetch.json()).job;
    expect(approvedJob.branch).toBe('autofix/fix-tu-van-api');
    expect(approvedJob.proposedSha).toBe('deadbeef1234567890abcdef1234567890abcdef');

    // 5. Deployed callback notifies Telegram cleanly, resolves error group & saves lastDeployedSha
    const depCb = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix-callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Watchdog-Autofix-Secret': 'af_secret_9876543210' },
        body: JSON.stringify({ jobId, event: 'deployed', deployedCommit: 'feedface1234567890' }),
      }),
      env,
      null,
      deps
    );
    expect(depCb.status).toBe(200);
    const doneMsg = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).slice(-1)[0];
    expect(doneMsg.body.text).toContain('ĐÃ CẬP NHẬT THÀNH CÔNG LÊN WEB THẬT');
    expect(JARGON_FORBIDDEN_RE.test(doneMsg.body.text)).toBe(false);

    const ovCheck = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', { headers: authHeaders }),
        env,
        null,
        deps
      )
    ).json();
    expect(ovCheck.autofix.lastDeployedSha).toBe('feedfac');
    const resolvedGrp = ovCheck.groups.find((g: any) => g.fingerprint === errRec.group.fingerprint);
    expect(resolvedGrp?.status).toBe('resolved');

    // 6. Direct main prepare & discard NEVER calls GitHub branch DELETE on main
    const mainPrep = await prepareLatestRepoDeployJob(env, deps, { source: 'dashboard', requestedBranch: 'main' });
    expect(mainPrep.ok).toBe(true);
    expect(mainPrep.job.branch).toBe('main');
    const delCallsBefore = tgCalls.filter((c) => c.url.includes('/git/refs/heads/main') && c.body?._method === 'DELETE').length;
    const discardMainRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ action: 'discard', jobId: mainPrep.job.jobId }),
      }),
      env,
      null,
      deps
    );
    expect(discardMainRes.status).toBe(200);
    const delCallsAfter = tgCalls.filter((c) => c.url.includes('/git/refs/heads/main') && c.body?._method === 'DELETE').length;
    expect(delCallsAfter).toBe(delCallsBefore);
  });

  it('ignores stale open PRs in prepareLatestRepoDeployJob and keeps 08:10 morning cron well within Cloudflare subrequest limits', async () => {
    const tgCalls: Array<{ url: string; body: any }> = [];
    const nowRef = { ms: Date.UTC(2026, 11, 17, 1, 10, 0) }; // 08:10 VN
    const { env, deps } = createInMemoryDlpDeps({
      nowRef,
      tgCalls,
      githubMock: {
        mainSha: '6e4c3c08def4ac5039e17668b6f9f066cf915580',
        mainMessage: 'docs(agents): đóng gói đủ 4 skill KTN',
        mainDate: '2026-12-17T00:00:00.000Z',
        pulls: [
          {
            number: 2,
            title: 'feat(flashcards): Web Flashcard & Luyen viet chu Han',
            updated_at: '2026-11-08T19:09:25.000Z',
            head: { ref: 'feat/flashcards-review', sha: '996e456000000000000000000000000000000000' },
          },
        ],
      },
    });
    const ownerToken = await signWatchdogOwnerToken(env, 3600, nowRef.ms);
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };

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
          githubRepo: 'FengProfessor/KTN',
          autofixSecret: 'af_secret_9876543210',
        }),
      }),
      env,
      null,
      deps
    );

    // 1. Auto-detect /phathanh ignores stale Nov-08 PR #2 and selects current main
    const prepMain = await prepareLatestRepoDeployJob(env, deps, { source: 'telegram_command' });
    expect(prepMain.ok).toBe(true);
    expect(prepMain.job.branch).toBe('main');
    expect(prepMain.job.proposedSha).toBe('6e4c3c08def4ac5039e17668b6f9f066cf915580');

    // 2. Count exact external/DB subrequests in split 08:10 VN morning cron phase
    let subreqCount = 0;
    const origSupa = deps.supabaseRequest;
    const origFetch = deps.fetch;
    const origProbe = deps.probeFetch;
    const countingDeps = {
      ...deps,
      supabaseRequest: (...a: any[]) => {
        subreqCount++;
        return origSupa(...a);
      },
      fetch: (...a: any[]) => {
        subreqCount++;
        return origFetch(...a);
      },
      probeFetch: (...a: any[]) => {
        subreqCount++;
        return origProbe(...a);
      },
    };
    const beforeDigests = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).length;
    const res810 = await runWatchdogScheduledJobs(env, null, countingDeps, {
      nowMs: nowRef.ms,
      cronExpr: '*/5 * * * *',
      fromCron: true,
      forcePatrol: true,
      probePublicPages: true,
      checkDrift: true,
      refreshQuotaMeters: false,
    });
    expect(res810.ok).toBe(true);
    expect(res810.patrol).toBe(true);
    expect(res810.morningDigestSent).toBe(true);
    expect(subreqCount).toBeLessThanOrEqual(22);

    const msgsAfter810 = tgCalls.filter((c) => c.url.endsWith('/sendMessage'));
    expect(msgsAfter810.length).toBe(beforeDigests + 1);
    expect(msgsAfter810[msgsAfter810.length - 1].body.text).toContain('ĐIỂM DANH SỨC KHỎE WEB SÁNG 2026-12-17');

    // 3. Running next phase at 08:25 VN with quota refresh does NOT resend duplicate morning digest
    nowRef.ms = Date.UTC(2026, 11, 17, 1, 25, 0);
    const res825 = await runWatchdogScheduledJobs(env, null, countingDeps, {
      nowMs: nowRef.ms,
      cronExpr: '*/5 * * * *',
      fromCron: true,
      forcePatrol: true,
      probePublicPages: false,
      checkDrift: true,
      refreshQuotaMeters: true,
    });
    expect(res825.ok).toBe(true);
    expect(res825.morningDigestSent).toBe(false);
    expect(tgCalls.filter((c) => c.url.endsWith('/sendMessage')).length).toBe(beforeDigests + 1);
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

  it('filters zaloJSV2 / WebView bridge noise, merges dynamic endpoint IDs/queries, and retains deploy_failed reason up to 480 chars', async () => {
    const { env, deps } = createInMemoryDlpDeps();
    const ownerToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };

    for (const rawMessage of [
      "ReferenceError: Can't find variable: zaloJSV2",
      'Uncaught ReferenceError: zaloJSV2 is not defined',
    ]) {
      const ingestRes = await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'client_error',
            role: 'student',
            screenPath: '/radicals',
            errorCode: 'WINDOW_ERROR',
            rawMessage,
            stack: 'ReferenceError: zaloJSV2 is not defined\n at <anonymous>:1:2',
          }),
        }),
        env,
        null,
        deps
      );
      expect(ingestRes.status).toBe(200);
      const ingestJson = await ingestRes.json();
      expect(ingestJson.ignored).toBe(true);
    }

    const searchA = await recordWatchdogEvent(env, deps, {
      kind: 'server_500',
      role: 'admin',
      adminTier: 'senior',
      endpoint: '/api/ktn/admin/teachers/search?limit=20&offset=0',
      statusCode: 503,
    });
    const searchB = await recordWatchdogEvent(env, deps, {
      kind: 'server_500',
      role: 'admin',
      adminTier: 'senior',
      endpoint: '/api/ktn/admin/teachers/search?limit=100&offset=0',
      statusCode: 503,
    });
    expect(searchA.group?.fingerprint).toBe(searchB.group?.fingerprint);
    expect(searchB.group?.count).toBe(2);

    const matchA = await recordWatchdogEvent(env, deps, {
      kind: 'network_timeout',
      role: 'student',
      endpoint: '/api/ktn/arena/pvp/match/KTNMATCH-111',
      method: 'POST',
      errorCode: 'NETWORK_ERROR',
    });
    const matchB = await recordWatchdogEvent(env, deps, {
      kind: 'network_timeout',
      role: 'student',
      endpoint: '/api/ktn/arena/pvp/match/KTNMATCH-222',
      method: 'POST',
      errorCode: 'NETWORK_ERROR',
    });
    expect(matchA.group?.fingerprint).toBe(matchB.group?.fingerprint);
    expect(matchB.group?.count).toBe(2);

    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'configure_github',
          githubPat: 'ghp_1234567890abcdef1234567890abcdef',
          autofixSecret: 'af_secret_9876543210',
        }),
      }),
      env,
      null,
      deps
    );
    const prepRes = await prepareLatestRepoDeployJob(env, deps, { source: 'dashboard', requestedBranch: 'main' });
    const longReason = 'A'.repeat(320) + ' END_MARKER';
    const failCb = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix-callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Watchdog-Autofix-Secret': 'af_secret_9876543210' },
        body: JSON.stringify({
          jobId: prepRes.job.jobId,
          event: 'deploy_failed',
          errorReason: longReason,
        }),
      }),
      env,
      null,
      deps
    );
    expect(failCb.status).toBe(200);
    const ovJson = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', { headers: authHeaders }),
        env,
        null,
        deps
      )
    ).json();
    const failedJob = ovJson.autofix.jobs.find((j: any) => j.jobId === prepRes.job.jobId);
    expect(failedJob.errorReason.length).toBeGreaterThan(240);
    expect(failedJob.errorReason).toContain('END_MARKER');
  });

  it('captures pre-read 500 body & redacted internalErr after bodyUsed, deduplicates server+client 500 within 15s, and unifies HTTP_503 vs 503', async () => {
    const nowRef = { ms: Date.parse('2026-12-17T12:31:35.000Z') };
    const tgCalls: Array<{ url: string; body: any }> = [];
    const { env, deps } = createInMemoryDlpDeps({ nowRef, tgCalls });
    const ownerToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };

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
    const sentBefore = tgCalls.filter((c) => c.url.endsWith('/sendMessage')).length;

    // 1. Simulate streamed response (bodyUsed === true) with preReadBodyText and internalErr containing secrets
    const streamedRes = new Response(
      JSON.stringify({ ok: false, error: 'INTERNAL_WORKER_ERROR', message: 'Lỗi máy chủ tạm thời. Vui lòng thử lại sau giây lát.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
    const preReadBodyText = await streamedRes.text();
    expect(streamedRes.bodyUsed).toBe(true);

    const serverRec = await recordWatchdogServerError(
      env,
      null,
      deps,
      new Request('https://khongtunhi.com/api/ktn/notifications/summary', { method: 'GET' }),
      streamedRes,
      { role: 'student', email: '20260246@khongtunhi.com', name: 'Trọng Nghĩa' },
      {
        preReadBodyText,
        internalErr: {
          errorCode: 'INTERNAL_WORKER_ERROR',
          message: 'TypeError: bad row Bearer secretToken123 for 0901234567 test@example.com',
          stack: 'TypeError: bad row\n at computeNotifResult (cloudflare-worker-sw-proxy.js:45000:10)',
        },
      }
    );
    expect(serverRec?.ok).toBe(true);
    expect(serverRec?.group?.technicalContext?.errorCode).toBe('INTERNAL_WORKER_ERROR');
    expect(serverRec?.group?.technicalContext?.rawMessage).not.toContain('secretToken123');
    expect(serverRec?.group?.technicalContext?.rawMessage).not.toContain('0901234567');
    expect(serverRec?.group?.technicalContext?.rawMessage).not.toContain('test@example.com');
    expect(serverRec?.group?.technicalContext?.rawMessage).toContain('Bearer [redacted]');
    expect(serverRec?.group?.technicalContext?.stack).toContain('computeNotifResult');

    // 2. Client reports the same 500 500ms later with generic message & UI screen/action
    nowRef.ms += 500;
    const clientRec = await recordWatchdogEvent(env, deps, {
      kind: 'server_500',
      source: 'client',
      role: 'student',
      actorEmail: '20260246@khongtunhi.com',
      actorName: 'Trọng Nghĩa',
      screenPath: '/classrooms',
      endpoint: '/api/ktn/notifications/summary',
      method: 'GET',
      statusCode: 500,
      errorCode: 'INTERNAL_WORKER_ERROR',
      lastActionLabel: 'Xem ảnh',
      rawMessage: 'Lỗi máy chủ tạm thời. Vui lòng thử lại sau giây lát.',
      stack: '',
    });

    expect(clientRec.group?.fingerprint).toBe(serverRec?.group?.fingerprint);
    expect(clientRec.group?.count).toBe(1);
    expect(clientRec.group?.technicalContext?.source).toBe('merged');
    expect(clientRec.group?.technicalContext?.rawMessage).toContain('TypeError: bad row');
    expect(clientRec.group?.technicalContext?.stack).toContain('computeNotifResult');
    expect(clientRec.group?.technicalContext?.screenPath).toBe('/classrooms');
    expect(clientRec.group?.technicalContext?.lastActionLabel).toBe('Xem ảnh');
    expect(tgCalls.filter((c) => c.url.endsWith('/sendMessage')).length).toBe(sentBefore + 1);

    // 3. Server 503 without errorCode and Client 503 with HTTP_503 share the same fingerprint
    const srv503 = await recordWatchdogEvent(env, deps, {
      kind: 'server_500',
      source: 'server',
      role: 'admin',
      adminTier: 'senior',
      endpoint: '/api/ktn/messages/rooms',
      statusCode: 503,
      errorCode: '',
      rawMessage: 'HTTP 503',
    });
    const cli503 = await recordWatchdogEvent(env, deps, {
      kind: 'server_500',
      source: 'client',
      role: 'admin',
      adminTier: 'senior',
      screenPath: '/admin/classes',
      endpoint: '/api/ktn/messages/rooms',
      statusCode: 503,
      errorCode: 'HTTP_503',
      rawMessage: 'Thao tác chưa thành công. Vui lòng thử lại.',
    });
    expect(cli503.group?.fingerprint).toBe(srv503.group?.fingerprint);
    expect(cli503.group?.count).toBe(1);
  });

  it('filters izTeach Next.js _app Firebase Messaging noise, counts sender=eq.bot for ai_replies, and detects+resolves push_queue_stuck', async () => {
    const queryUrls: string[] = [];
    const { env, deps } = createInMemoryDlpDeps({
      dbState: {
        botMsgCount: 17,
        stuckPush: [
          {
            id: 'NOTIF_1::abc',
            event_type: 'teaching_completion_reminder',
            queued_at: '2026-12-16T00:00:00.000Z',
          },
        ],
      },
    });
    const origSupa = deps.supabaseRequest;
    deps.supabaseRequest = (e: any, p: string, o?: any) => {
      queryUrls.push(String(p || ''));
      return origSupa(e, p, o);
    };

    // 1. izTeach host shell Firebase Messaging errors must be ignored on ingest
    for (const payload of [
      {
        rawMessage: "Messaging: This browser doesn't support the API's required to use the Firebase SDK. (messaging/unsupported-browser).",
        stack: 'FirebaseError@https://khongtunhi.com/_next/static/chunks/pages/_app-d0f132822afe9653.js:313:819',
      },
      {
        rawMessage: "Messaging: This browser doesn't support the API's required to use the Firebase SDK. (messaging/unsupported-browser).",
        stack: '',
      },
      {
        rawMessage: "undefined is not an object (evaluating 'navigator.serviceWorker.addEventListener')",
        stack: '@https://khongtunhi.com/_next/static/chunks/pages/_app-d0f132822afe9653.js:853:767\ngetOrInitializeService@https://khongtunhi.com/_next/static/chunks/pages/_app-d0f132822afe9653.js:358:2846',
      },
    ]) {
      const res = await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'client_error',
            role: 'guest',
            screenPath: '/login',
            errorCode: 'UNHANDLED_REJECTION',
            ...payload,
          }),
        }),
        env,
        null,
        deps
      );
      expect(res.status).toBe(200);
      expect((await res.json()).ignored).toBe(true);
    }

    // 1b. Safari/WebKit stackless or izTeach _next host-shell NotSupportedError ("The operation is not supported.") after "Đóng" on /teacher must be ignored
    for (const unsupportedPayload of [
      {
        rawMessage: 'The operation is not supported.',
        stack: '',
      },
      {
        rawMessage: 'NotSupportedError: The operation is not supported.',
        stack: '@[native code]',
      },
      {
        rawMessage: 'The operation is not supported.',
        stack: 'a@https://khongtunhi.com/_next/static/chunks/pages/_app-d0f132822afe9653.js:853:912',
      },
    ]) {
      const unsupportedRes = await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'client_error',
            role: 'teacher',
            screenPath: '/teacher',
            errorCode: 'UNHANDLED_REJECTION',
            lastActionLabel: 'Đóng',
            ...unsupportedPayload,
          }),
        }),
        env,
        null,
        deps
      );
      expect(unsupportedRes.status).toBe(200);
      expect((await unsupportedRes.json()).ignored).toBe(true);
    }

    // 1c. Real KTN CloudFront bundle NotSupportedError on /teacher must NOT be filtered
    const realKtnNotSupportedRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'client_error',
          role: 'teacher',
          screenPath: '/teacher',
          errorCode: 'UNHANDLED_REJECTION',
          lastActionLabel: 'Đóng',
          rawMessage: 'The operation is not supported.',
          stack: 'onClose@https://d21acfi38wn3iy.cloudfront.net/ktn-web-v2/assets/TeacherWorkspace-xyz.js:44:18',
        }),
      }),
      env,
      null,
      deps
    );
    expect(realKtnNotSupportedRes.status).toBe(200);
    expect((await realKtnNotSupportedRes.json()).ignored).toBe(false);

    // 2. Real KTN CloudFront bundle navigator.serviceWorker errors must NOT be filtered
    const realKtnRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'client_error',
          role: 'student',
          screenPath: '/chat',
          errorCode: 'UNHANDLED_REJECTION',
          rawMessage: "undefined is not an object (evaluating 'navigator.serviceWorker.addEventListener')",
          stack: 'registerSw@https://d123.cloudfront.net/ktn-web-v2/assets/index-abc.js:12:34',
        }),
      }),
      env,
      null,
      deps
    );
    expect(realKtnRes.status).toBe(200);
    expect((await realKtnRes.json()).ignored).toBe(false);

    // 3. Patrol queries sender=eq.bot (never sender=eq.ai) and detects stale QUEUED push rows
    const patrol1 = await runWatchdogPatrol(env, deps, {
      probePublicPages: false,
      checkDrift: true,
      refreshQuotaMeters: true,
    });
    expect(queryUrls.some((u) => u.includes('ktn_consultation_messages?sender=eq.bot'))).toBe(true);
    expect(queryUrls.some((u) => u.includes('sender=eq.ai'))).toBe(false);
    const aiMeter = patrol1.quotaMeters.find((m: any) => m.key === 'ai_replies');
    expect(aiMeter?.used).toBe(17);

    const ownerToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    const ovRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/overview', {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env,
      null,
      deps
    );
    const ov = await ovRes.json();
    const pushStuckGroup = ov.groups.find((g: any) => g.repairKind === 'clear_stale_push');
    expect(pushStuckGroup).toBeTruthy();
    expect(pushStuckGroup.status).toBe('open');
    expect(JARGON_FORBIDDEN_RE.test(`${pushStuckGroup.plainTitle} ${pushStuckGroup.plainReason}`)).toBe(false);

    // 4. Triggering clear_stale_push resolves the group cleanly
    const clearRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({
          action: 'repair',
          fingerprint: pushStuckGroup.fingerprint,
          repairKind: 'clear_stale_push',
        }),
      }),
      env,
      null,
      deps
    );
    expect(clearRes.status).toBe(200);
    const clearJson = await clearRes.json();
    expect(clearJson.ok).toBe(true);
    expect(clearJson.group?.status).toBe('resolved');
  });

  it('patrols /flashcards/ and /flashcards/sw.js with zero technical jargon and auto-resolves on recovery', async () => {
    const origin = 'https://khongtunhi.com/';
    const probeStatusMap: Record<string, number> = {
      '/flashcards/': 200,
      '/flashcards/sw.js': 403,
    };
    const { env, deps } = createInMemoryDlpDeps({ probeStatusMap });

    const patrolDown = await runWatchdogPatrol(env, deps);
    const publicLightDown = patrolDown.infraLights.find((x: any) => x.key === 'public_pages');
    expect(publicLightDown?.status).toBe('down');
    expect(publicLightDown?.summary).toContain('Tệp học thẻ không cần mạng');
    expect(JARGON_FORBIDDEN_RE.test(publicLightDown?.summary || '')).toBe(false);

    const ownerToken = await signWatchdogOwnerToken(env, 3600, deps.nowMs());
    const ovDown = await (
      await handleWatchdogRequest(
        new Request(new URL('/api/ktn/watchdog/overview', origin), {
          headers: { Authorization: `Bearer ${ownerToken}` },
        }),
        env,
        null,
        deps
      )
    ).json();
    const fcSwGroup = ovDown.groups.find((g: any) => g.technicalContext?.screenPath === '/flashcards/sw.js');
    expect(fcSwGroup).toBeTruthy();
    expect(fcSwGroup.status).toBe('open');
    expect(JARGON_FORBIDDEN_RE.test(`${fcSwGroup.plainTitle} ${fcSwGroup.plainReason} ${fcSwGroup.plainScreen}`)).toBe(false);

    // Recover /flashcards/sw.js -> 200 and re-run patrol
    probeStatusMap['/flashcards/sw.js'] = 200;
    const patrolUp = await runWatchdogPatrol(env, deps);
    const publicLightUp = patrolUp.infraLights.find((x: any) => x.key === 'public_pages');
    expect(publicLightUp?.status).toBe('ok');
    expect(publicLightUp?.summary).toContain('9/9 trang mở bình thường');

    const ovUp = await (
      await handleWatchdogRequest(
        new Request(new URL('/api/ktn/watchdog/overview', origin), {
          headers: { Authorization: `Bearer ${ownerToken}` },
        }),
        env,
        null,
        deps
      )
    ).json();
    const fcSwResolved = ovUp.groups.find((g: any) => g.technicalContext?.screenPath === '/flashcards/sw.js');
    expect(fcSwResolved?.status).toBe('resolved');
  });

  it('falls back from flashcards/v7/sw.js 403 to flashcards/sw.js 200 and fast-paths /gia-su with warm Edge cache', async () => {
    const origin = 'https://khongtunhi.com/';
    const world = await createTestWorld();
    try {
      const upstreamHits: string[] = [];
      let giaSuBanner = 'Gia sư K12 phiên bản 1';
      const worker = loadWorkerInstance({
        fetchImpl: async (input: any, init?: any) => {
          const u = typeof input === 'string' ? input : input.url;
          upstreamHits.push(u);
          if (u.includes('/flashcards/v7/sw.js')) {
            return new Response('AccessDenied', { status: 403 });
          }
          if (u.includes('/flashcards/sw.js')) {
            return new Response("const CACHE='ktn-flashcards-shell-v3';", {
              status: 200,
              headers: { 'Content-Type': 'application/javascript' },
            });
          }
          if (u.includes('/vendor-setting/')) {
            return new Response(
              JSON.stringify({
                learn: { themeConfig: { 'gia-su': '6ad579c91a3ec70002251efb', seo: { name: 'KTN' } } },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (u.includes('/custom-page?vendorId=')) {
            return new Response(JSON.stringify([{ id: '6ad579c91a3ec70002251efb', url: 'gia-su' }]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          if (u.includes('/custom-page-data?')) {
            return new Response(
              JSON.stringify([
                {
                  id: 'sec-giasu-1',
                  index: 0,
                  element: 'SectionHtml',
                  props: { html: `<section class="k12-hero">${giaSuBanner}</section>`, css: '.k12-hero{color:#ff6b35}', js: '' },
                },
              ]),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (u.startsWith('https://khongtunhi.com/gia-su')) {
            throw new Error('Should NOT probe vercel-origin for /gia-su!');
          }
          return world.pgliteSupabase.fetch(input, init);
        },
      });

      // 1. Verify /flashcards/sw.js falls back cleanly from v7 403 -> base flashcards/sw.js 200
      const swRes = await worker.fetch(new Request(new URL('/flashcards/sw.js', origin)), world.env);
      expect(swRes.status).toBe(200);
      expect(swRes.headers.get('Service-Worker-Allowed')).toBe('/flashcards/');
      expect(swRes.headers.get('Content-Type')).toContain('application/javascript');
      expect(await swRes.text()).toContain('ktn-flashcards-shell-v3');
      expect(upstreamHits.some((u) => u.includes('/flashcards/v7/sw.js'))).toBe(true);
      expect(upstreamHits.some((u) => u.endsWith('/flashcards/sw.js'))).toBe(true);

      // 2. Verify /gia-su skips vercel-origin 404 probe (MISS on cold, HIT on warm, BYPASS+refresh on __ktn_nocache=1)
      const coldRes = await worker.fetch(new Request(new URL('/gia-su', origin)), world.env);
      expect(coldRes.status).toBe(200);
      expect(coldRes.headers.get('X-KTN-Edge-Mode')).toBe('custom-page-renderer');
      expect(coldRes.headers.get('X-KTN-Edge-Cache')).toBe('MISS');
      expect(await coldRes.text()).toContain('Gia sư K12 phiên bản 1');

      giaSuBanner = 'Gia sư K12 phiên bản 2';
      const warmRes = await worker.fetch(new Request(new URL('/gia-su', origin)), world.env);
      expect(warmRes.status).toBe(200);
      expect(warmRes.headers.get('X-KTN-Edge-Cache')).toBe('HIT');
      expect(await warmRes.text()).toContain('Gia sư K12 phiên bản 1');

      const bypassRes = await worker.fetch(new Request(new URL('/gia-su?__ktn_nocache=1', origin)), world.env);
      expect(bypassRes.status).toBe(200);
      expect(bypassRes.headers.get('X-KTN-Edge-Cache')).toBe('BYPASS');
      expect(await bypassRes.text()).toContain('Gia sư K12 phiên bản 2');

      const refreshedWarmRes = await worker.fetch(new Request(new URL('/gia-su', origin)), world.env);
      expect(refreshedWarmRes.headers.get('X-KTN-Edge-Cache')).toBe('HIT');
      expect(await refreshedWarmRes.text()).toContain('Gia sư K12 phiên bản 2');
    } finally {
      await world.close();
    }
  });

  it('hardens POST /api/ktn/consultations/web/start against control-char webSessionToken, aborted body streams, rate-limiter faults, empty insert rows, and records internalErr stack on unexpected 502', async () => {
    const origin = 'https://khongtunhi.com/';
    const webStartUrl = new URL('/api/ktn/consultations/web/start', origin);
    const overviewUrl = new URL('/api/ktn/watchdog/overview', origin);
    const world = await createTestWorld({ mode: 'web' });
    try {
      const worker = loadWorkerInstance({
        fetchImpl: async (input: any, init?: any) => world.pgliteSupabase.fetch(input, init),
      });

      // 1. Control characters (\n, \r, \0) in webSessionToken must NOT crash Request header construction with 502
      for (const dirtyToken of ['abc\ndef', 'tok\r\nheader-inject', 'bad\u0000null']) {
        const res = await worker.fetch(
          new Request(webStartUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ webSessionToken: dirtyToken, sourceTag: 'tu-van' }),
          }),
          world.env
        );
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.token).toMatch(/^web\./);
        expect(data.verifiedCustomer).toBeNull();
      }

      // 2. Aborted / disconnected client POST body stream returns 400 CLIENT_BODY_ABORTED instead of 502 Watchdog alert
      const abortedStream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"sourceTag":'));
        },
        pull() {
          const err = new Error('The user aborted a request / client disconnected');
          err.name = 'AbortError';
          return Promise.reject(err);
        },
      });
      const abortReq = new Request(webStartUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: abortedStream,
        // @ts-ignore Node Undici duplex stream option
        duplex: 'half',
      });
      const abortRes = await worker.fetch(abortReq, world.env);
      expect(abortRes.status).toBe(400);
      const abortJson = await abortRes.json();
      expect(abortJson.error).toBe('CLIENT_BODY_ABORTED');

      // 3. Degraded rate-limiter binding throwing runtime exception fails open (200) while explicit success:false still returns 429
      const envBrokenLimiter = {
        ...world.env,
        KTN_CONSULTATION_LIMIT: {
          async limit() {
            throw new Error('Rate limit binding transient RPC error');
          },
        },
      };
      const failOpenRes = await worker.fetch(
        new Request(webStartUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceTag: 'limiter-degraded' }),
        }),
        envBrokenLimiter
      );
      expect(failOpenRes.status).toBe(200);

      const envBlockedLimiter = {
        ...world.env,
        KTN_CONSULTATION_LIMIT: {
          async limit() {
            return { success: false };
          },
        },
      };
      const rateLimitedRes = await worker.fetch(
        new Request(webStartUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceTag: 'limiter-blocked' }),
        }),
        envBlockedLimiter
      );
      expect(rateLimitedRes.status).toBe(429);

      // 4. Empty PostgREST representation row on ktn_consultations POST returns clean 503 CONSULTATION_INIT_EMPTY (not TypeError 502)
      const workerEmptyInsert = loadWorkerInstance({
        fetchImpl: async (input: any, init?: any) => {
          const u = typeof input === 'string' ? input : input.url;
          const m = String(init?.method || (typeof input === 'object' ? input.method : 'GET') || 'GET').toUpperCase();
          if (m === 'POST' && u.includes('/rest/v1/ktn_consultations')) {
            return new Response('[]', { status: 201, headers: { 'Content-Type': 'application/json' } });
          }
          return world.pgliteSupabase.fetch(input, init);
        },
      });
      const emptyInsRes = await workerEmptyInsert.fetch(
        new Request(webStartUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }),
        world.env
      );
      expect(emptyInsRes.status).toBe(503);
      expect((await emptyInsRes.json()).error).toBe('CONSULTATION_INIT_EMPTY');

      // 5. Unexpected runtime exception inside handleConsultation attaches internalErr so Watchdog captures errorCode + stack
      const badSecretEnv = { ...world.env };
      Object.defineProperty(badSecretEnv, 'KTN_CONSULTATION_SECRET', {
        get() {
          throw new TypeError('Synthetic consultation secret getter crash');
        },
      });
      const pending: Promise<unknown>[] = [];
      const ctx = {
        waitUntil(p: Promise<unknown>) {
          pending.push(p);
        },
        passThroughOnException() {},
      };
      const crashRes = await worker.fetch(
        new Request(webStartUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }),
        badSecretEnv,
        ctx
      );
      expect(crashRes.status).toBe(502);
      await Promise.all(pending);

      const ownerToken = await signWatchdogOwnerToken(world.env, 3600, Date.now());
      const ovRes = await worker.fetch(
        new Request(overviewUrl, {
          headers: { Authorization: `Bearer ${ownerToken}` },
        }),
        world.env
      );
      const ov = await ovRes.json();
      const consult502Grp = (ov.groups || []).find(
        (g: any) =>
          g.technicalContext?.endpoint === '/api/ktn/consultations/web/start' &&
          g.technicalContext?.statusCode === 502
      );
      expect(consult502Grp).toBeTruthy();
      expect(consult502Grp.technicalContext.errorCode).toBe('CONSULTATION_UNHANDLED_ERROR');
      expect(consult502Grp.technicalContext.rawMessage).toContain('Synthetic consultation secret getter crash');
      expect(consult502Grp.technicalContext.stack).toBeTruthy();
    } finally {
      await world.close();
    }
  });

  it('bounds parallel S3/CDN upload concurrency in deploy_ktn_react_v2_izteach.cjs and keeps >=600s Web V2 deploy timeout in run-watchdog-autofix.mjs (v3.14.18)', async () => {
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const modMod = await import('node:module');
    const req = modMod.createRequire(import.meta.url);
    const repoRoot = pathMod.resolve(__dirname, '../../../..');
    const deployTool = req(pathMod.join(repoRoot, 'deploy_ktn_react_v2_izteach.cjs'));

    expect(deployTool.UPLOAD_CONCURRENCY).toBeGreaterThanOrEqual(4);
    expect(deployTool.UPLOAD_CONCURRENCY).toBeLessThanOrEqual(12);

    // 1. Order preservation & bounded in-flight cap across 25 out-of-order tasks
    let active = 0;
    let peakActive = 0;
    const items = Array.from({ length: 25 }, (_, idx) => idx);
    const mapped = await deployTool.mapWithConcurrency(items, 6, async (val: number) => {
      active += 1;
      if (active > peakActive) peakActive = active;
      await new Promise((r) => setTimeout(r, (val % 4) * 3 + 1));
      active -= 1;
      return `asset-${val}`;
    });
    expect(peakActive).toBeLessThanOrEqual(6);
    expect(peakActive).toBeGreaterThan(1);
    expect(mapped).toEqual(items.map((idx) => `asset-${idx}`));

    // 2. Fail-fast abort on error without silently succeeding
    let startedAfterFailure = 0;
    await expect(
      deployTool.mapWithConcurrency(items, 4, async (val: number) => {
        if (val === 5) throw new Error('S3 PUT failed: HTTP 503');
        if (val > 10) startedAfterFailure += 1;
        await new Promise((r) => setTimeout(r, 10));
        return val;
      })
    ).rejects.toThrow('S3 PUT failed: HTTP 503');
    expect(startedAfterFailure).toBeLessThan(items.length - 10);

    // 3. Static guard on run-watchdog-autofix.mjs Web V2 deploy timeout (>= 600_000 ms)
    const runnerSrc = fsMod.readFileSync(
      pathMod.join(repoRoot, 'scripts', 'run-watchdog-autofix.mjs'),
      'utf8'
    );
    const deployBlockMatch = runnerSrc.match(
      /deploy_ktn_react_v2_izteach\.cjs[\s\S]{0,260}?timeoutMs:\s*([0-9_]+)/
    );
    expect(deployBlockMatch).toBeTruthy();
    const configuredTimeoutMs = Number(String(deployBlockMatch?.[1] || '0').replace(/_/g, ''));
    expect(configuredTimeoutMs).toBeGreaterThanOrEqual(600_000);
  });

  it('self-heals teacher & parent S3 HTTP 403 uploads via /api/ktn/upload-media HMAC relay, nested signedUrl parsing, and adminToken auto-refresh', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    try {
      let signinCount = 0;
      const s3PutAttempts: Array<{ url: string; contentType: string | null }> = [];

      const worker = loadWorkerInstance({
        fetchImpl: async (input: any, init?: any) => {
          const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();

          if (urlStr.includes('/prod/signin') && method === 'POST') {
            signinCount += 1;
            return new Response(
              JSON.stringify({ accessToken: signinCount === 1 ? 'stale-admin-token' : 'fresh-admin-token' }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }

          if (urlStr.includes('/prod/resource/signed-url')) {
            const hdrs = new Headers(init?.headers || {});
            if (hdrs.get('Authorization') === 'stale-admin-token') {
              return new Response(JSON.stringify({ message: 'Forbidden stale token' }), { status: 403 });
            }
            const parsed = new URL(urlStr);
            const key = parsed.searchParams.get('key') || '';
            // Return nested { data: { url } } shape to verify extractSignedUrlFromIzTeachResponse
            return new Response(
              JSON.stringify({
                ok: true,
                data: {
                  url: `https://online-learning-izteach-6-aws-source-bucket.s3.ap-southeast-1.amazonaws.com/${key}?X-Amz-Signature=sig`,
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }

          if (urlStr.includes('s3.ap-southeast-1.amazonaws.com') && method === 'PUT') {
            const hdrs = new Headers(init?.headers || {});
            s3PutAttempts.push({ url: urlStr, contentType: hdrs.get('Content-Type') });
            // Simulate bucket policy rejecting resource/chat/* & resource/homeworks/* with 403, allowing resource/documents/<vendor>/ktn-uploads/*
            if (urlStr.includes('/resource/documents/')) {
              return new Response('', { status: 200 });
            }
            return new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 });
          }

          return world.pgliteSupabase.fetch(input, init);
        },
      });

      const ctx = {
        waitUntil() {},
        passThroughOnException() {},
      };
      const envWithIzTeach = {
        ...world.env,
        IZTEACH_ADMIN_EMAIL: 'admin@khongtunhi.com',
        IZTEACH_ADMIN_PASSWORD: 'unit-test-secret-password',
      };

      await world.pgliteSupabase.db.query(
        `INSERT INTO public.ktn_teachers (code, name, email, active)
         VALUES ('GV-PROOF-1', 'Cô Giáo Minh Chứng', 'giaovien.proof@khongtunhi.com', true)
         ON CONFLICT (email) DO UPDATE SET active = true`
      );

      const teacherJwt = await signTestSessionToken({
        id: 'GV-UPLOAD-403',
        email: 'giaovien.proof@khongtunhi.com',
        name: 'Cô Giáo Minh Chứng',
        role: 'teacher',
        roles: ['teacher'],
      });

      // 1. Presign request auto-refreshes 403 stale adminToken, parses nested { data: { url } }, and returns signed relayUrl
      const presignRes = await worker.fetch(
        new Request('https://khongtunhi.com/api/ktn/upload-url', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teacherJwt}`,
          },
          body: JSON.stringify({
            fileName: 'minh-chung-buoi-5.jpg',
            fileType: 'image/jpeg',
            fileSize: 128,
            folder: 'teaching-proofs',
            scope: 'teaching_proof',
          }),
        }),
        envWithIzTeach,
        ctx
      );
      const presignJson = (await presignRes.json()) as Record<string, any>;
      if (presignRes.status !== 200) throw new Error('PRESIGN_ERR_' + presignRes.status + ': ' + JSON.stringify(presignJson));
      expect(presignRes.status).toBe(200);
      expect(presignJson.ok).toBe(true);
      expect(signinCount).toBe(2);
      expect(String(presignJson.signedUrl)).toContain('https://online-learning-izteach-6-aws-source-bucket.s3.ap-southeast-1.amazonaws.com/');
      expect(String(presignJson.relayUrl)).toContain('/api/ktn/upload-media?mt=');
      expect(presignJson.signedContentType).toBe('image/jpeg');

      // 2. Forged relay token is strictly rejected with HTTP 403
      const forgedRes = await worker.fetch(
        new Request('https://khongtunhi.com/api/ktn/upload-media?mt=forged.token', {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: new Uint8Array([1, 2, 3, 4]),
        }),
        envWithIzTeach,
        ctx
      );
      expect(forgedRes.status).toBe(403);

      // 3. Valid relayUrl automatically retries across fallback S3 prefixes when primary prefix returns 403, succeeding on resource/documents/<vendor>/ktn-uploads/*
      const relayRes = await worker.fetch(
        new Request(String(presignJson.relayUrl), {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
        }),
        envWithIzTeach,
        ctx
      );
      expect(relayRes.status).toBe(200);
      const relayJson = (await relayRes.json()) as Record<string, any>;
      expect(relayJson.ok).toBe(true);
      expect(relayJson.storage).toBe('s3_relay');
      expect(String(relayJson.fileUrl)).toContain('https://d21acfi38wn3iy.cloudfront.net/resource/documents/');
      expect(String(relayJson.fileUrl)).toContain('/ktn-uploads/chat/');
      expect(s3PutAttempts.length).toBe(3);
    } finally {
      if (typeof (world as any).close === 'function') await (world as any).close(); else if (typeof (world as any).pgliteSupabase?.close === 'function') await (world as any).pgliteSupabase.close();
    }
  });

  it('uses 1-hop Supabase Storage for teaching_proof (session-proofs/), handles 413 cleanly, avoids validS3Prefix crash on POST /api/ktn/homeworks, and short-circuits InvalidAccessKeyId', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    let globalFetchSpy: { mockRestore: () => void } | null = null;
    try {
      let izTeachSigninCalls = 0;
      let s3PutCalls = 0;
      const supabaseStoragePuts: string[] = [];
      const supabaseStorageHeads: string[] = [];
      let forceSupabase413 = false;

      const sbUrl = 'https://ktn-unit-storage.supabase.co';
      const storageFetchMock = async (input: any, init?: any) => {
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
        if (urlStr.startsWith(`${sbUrl}/storage/v1/object/ktn-media/`)) {
          if (method === 'POST') {
            if (forceSupabase413) {
              return new Response(
                JSON.stringify({ statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' }),
                { status: 413, headers: { 'Content-Type': 'application/json' } }
              );
            }
            supabaseStoragePuts.push(urlStr);
            return new Response(JSON.stringify({ Key: 'ktn-media/ok' }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          if (method === 'HEAD') {
            supabaseStorageHeads.push(urlStr);
            return new Response(null, {
              status: 200,
              headers: { 'Content-Length': '2048', 'Content-Type': 'image/jpeg' },
            });
          }
        }
        return null;
      };
      const origGlobalFetch = globalThis.fetch;
      globalFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
        const handled = await storageFetchMock(input, init);
        if (handled) return handled;
        return origGlobalFetch(input, init);
      });
      const worker = loadWorkerInstance({
        fetchImpl: async (input: any, init?: any) => {
          const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();

          if (urlStr.includes('/prod/signin')) {
            izTeachSigninCalls += 1;
            return new Response(JSON.stringify({ accessToken: 'iz-tok' }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          if (urlStr.includes('/prod/resource/signed-url')) {
            const parsed = new URL(urlStr);
            const key = parsed.searchParams.get('key') || '';
            return new Response(
              JSON.stringify({
                ok: true,
                url: `https://online-learning-izteach-6-aws-source-bucket.s3.ap-southeast-1.amazonaws.com/${key}?X-Amz-Signature=sig`,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (urlStr.includes('s3.ap-southeast-1.amazonaws.com') && method === 'PUT') {
            s3PutCalls += 1;
            return new Response(
              '<Error><Code>InvalidAccessKeyId</Code><Message>The AWS Access Key Id you provided does not exist in our records.</Message></Error>',
              { status: 403, headers: { 'Content-Type': 'application/xml' } }
            );
          }
          const handled = await storageFetchMock(input, init);
          if (handled) return handled;
          if (urlStr.startsWith(`${sbUrl}/rest/v1/`)) {
            const rewritten = urlStr.replace(sbUrl, String(world.env.SUPABASE_URL || 'https://mock-supabase.ktn.local'));
            if (input instanceof Request) {
              return world.pgliteSupabase.fetch(new Request(rewritten, input), init);
            }
            return world.pgliteSupabase.fetch(rewritten, init);
          }

          return world.pgliteSupabase.fetch(input, init);
        },
      });

      const ctx = { waitUntil() {}, passThroughOnException() {} };
      const envWithSupabaseStorage = {
        ...world.env,
        SUPABASE_URL: sbUrl,
        SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
        IZTEACH_ADMIN_EMAIL: 'admin@khongtunhi.com',
        IZTEACH_ADMIN_PASSWORD: 'unit-test-secret-password',
      };

      await world.pgliteSupabase.db.query(
        `INSERT INTO public.ktn_teachers (code, name, email, active)
         VALUES ('GV-SB-1', 'Cô Giáo Supabase', 'gv.sb@khongtunhi.com', true)
         ON CONFLICT (email) DO UPDATE SET active = true`
      );
      await world.pgliteSupabase.db.query(
        `INSERT INTO public.ktn_classes (id, name)
         VALUES ('YCT1-SB', 'Lớp YCT1 Supabase Test')
         ON CONFLICT (id) DO NOTHING`
      );
      await world.pgliteSupabase.db.query(
        `INSERT INTO public.ktn_students (code, name, email, class_code, account_status)
         VALUES ('20269901', 'Bé Test BTVN', 'hv.sb@khongtunhi.com', 'YCT1-SB', 'active')
         ON CONFLICT (email) DO UPDATE SET class_code = 'YCT1-SB', account_status = 'active'`
      );

      const teacherJwt = await signTestSessionToken({
        id: 'GV-SB-1',
        email: 'gv.sb@khongtunhi.com',
        name: 'Cô Giáo Supabase',
        role: 'teacher',
        roles: ['teacher'],
      });
      const studentJwt = await signTestSessionToken({
        id: '20269901',
        email: 'hv.sb@khongtunhi.com',
        name: 'Bé Test BTVN',
        role: 'student',
        roles: ['student'],
        classCode: 'YCT1-SB',
      });

      // 1. Direct 1-hop Supabase Storage presign routes teaching_proof -> session-proofs/ with zero IzTeach/S3 calls
      const presignRes = await worker.fetch(
        new Request('https://khongtunhi.com/api/ktn/upload-url', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teacherJwt}`,
          },
          body: JSON.stringify({
            fileName: 'minh-chung-checkin.jpg',
            fileType: 'image/jpeg',
            fileSize: 2048,
            folder: 'teaching-proofs',
            scope: 'teaching_proof',
          }),
        }),
        envWithSupabaseStorage,
        ctx
      );
      const presignJson = (await presignRes.json()) as Record<string, any>;
      expect(presignRes.status).toBe(200);
      expect(presignJson.storage).toBe('supabase');
      expect(String(presignJson.s3Key)).toMatch(/^session-proofs\//);
      expect(presignJson.signedUrl).toBe(presignJson.relayUrl);
      expect(String(presignJson.fileUrl)).toContain('/api/ktn/media/r2/session-proofs/');
      expect(izTeachSigninCalls).toBe(0);
      expect(s3PutCalls).toBe(0);

      // 2. Direct PUT to signedUrl writes directly to Supabase Storage ktn-media/session-proofs/...
      const putRes = await worker.fetch(
        new Request(String(presignJson.signedUrl), {
          method: 'PUT',
          headers: { 'Content-Type': 'image/jpeg' },
          body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
        }),
        envWithSupabaseStorage,
        ctx
      );
      const putJson = (await putRes.json()) as Record<string, any>;
      expect(putRes.status).toBe(200);
      expect(putJson.ok).toBe(true);
      expect(putJson.storage).toBe('supabase');
      expect(String(putJson.fileUrl)).toContain('/api/ktn/media/r2/session-proofs/');
      expect(supabaseStoragePuts.length).toBe(1);
      expect(supabaseStoragePuts[0]).toContain('/storage/v1/object/ktn-media/session-proofs/');
      expect(s3PutCalls).toBe(0);

      // 3. Supabase Storage 413 maps cleanly to HTTP 413 FILE_TOO_LARGE
      forceSupabase413 = true;
      const oversizeRes = await worker.fetch(
        new Request(String(presignJson.signedUrl), {
          method: 'PUT',
          headers: { 'Content-Type': 'image/jpeg' },
          body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
        }),
        envWithSupabaseStorage,
        ctx
      );
      const oversizeJson = (await oversizeRes.json()) as Record<string, any>;
      expect(oversizeRes.status).toBe(413);
      expect(oversizeJson.error).toBe('FILE_TOO_LARGE');
      forceSupabase413 = false;

      // 4. POST /api/ktn/homeworks validates Supabase-stored URL via direct HEAD without ReferenceError
      const vendorId = String(envWithSupabaseStorage.IZTEACH_VENDOR_ID || '3529cd2b-7af6-4fda-887c-392a79393d6a');
      const hwUrl = `https://khongtunhi.com/api/ktn/media/r2/homeworks/${vendorId}/hv_sb_khongtunhi_com/bai-tap.jpg`;
      const submitRes = await worker.fetch(
        new Request('https://khongtunhi.com/api/ktn/homeworks', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${studentJwt}`,
          },
          body: JSON.stringify({
            courseId: 'CLASS_YCT1-SB',
            classCode: 'YCT1-SB',
            lessonNum: 1,
            lessonTitle: 'Bài 1',
            fileUrl: hwUrl,
            fileType: 'image/jpeg',
          }),
        }),
        envWithSupabaseStorage,
        ctx
      );
      expect([200, 201]).toContain(submitRes.status);
      expect(supabaseStorageHeads.some((u) => u.includes('/storage/v1/object/ktn-media/homeworks/'))).toBe(true);

      // 5. Legacy S3 relay short-circuits immediately on 403 InvalidAccessKeyId (1 S3 attempt, not 3)
      const s3PreferEnv = { ...envWithSupabaseStorage, KTN_PREFER_IZTEACH_S3: 'true' };
      const s3PresignRes = await worker.fetch(
        new Request('https://khongtunhi.com/api/ktn/upload-url', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teacherJwt}`,
          },
          body: JSON.stringify({
            fileName: 'fallback-check.jpg',
            fileType: 'image/jpeg',
            fileSize: 512,
            folder: 'chat',
          }),
        }),
        s3PreferEnv,
        ctx
      );
      const s3PresignJson = (await s3PresignRes.json()) as Record<string, any>;
      expect(s3PresignRes.status).toBe(200);
      expect(s3PresignJson.storage).toBe('s3');
      s3PutCalls = 0;
      const relayFallbackRes = await worker.fetch(
        new Request(String(s3PresignJson.relayUrl), {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
        }),
        s3PreferEnv,
        ctx
      );
      const relayFallbackJson = (await relayFallbackRes.json()) as Record<string, any>;
      expect(relayFallbackRes.status).toBe(200);
      expect(relayFallbackJson.storage).toBe('supabase');
      expect(s3PutCalls).toBe(1);
    } finally {
      globalFetchSpy?.mockRestore();
      if (typeof (world as any).close === 'function') await (world as any).close(); else if (typeof (world as any).pgliteSupabase?.close === 'function') await (world as any).pgliteSupabase.close();
    }
  });
});

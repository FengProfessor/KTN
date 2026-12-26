// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  WATCHDOG_MAX_CRON_ALERT_FLUSH,
  WATCHDOG_REQUIRED_CI_CMD,
  buildAiFixPrompt,
  buildRemoteOwnerTaskPrompt,
  handleWatchdogRequest,
  prepareLatestRepoDeployJob,
  recordWatchdogEvent,
  redactWatchdogDiagnostics,
  resolvePlainScreenName,
  runWatchdogScheduledJobs,
  signWatchdogOwnerToken,
  translateToPlainVietnamese,
  // @ts-ignore Watchdog worker ESM module
} from '../../../../watchdog-worker.mjs';
// @ts-ignore Dashboard HTML renderer
import { renderWatchdogDashboardHtml } from '../../../../watchdog-dashboard-page.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
import {
  createTestWorld,
  loadWorkerInstance,
  // @ts-ignore Root E2E harness ESM module
} from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const JARGON_FORBIDDEN_RE = /\b(?:webhook|crm|lms|sku|json|http|web\s*push|api)\b|-test\b/i;

function createWave1Harness(overrides: {
  nowMs?: number;
  checkRuns?: Array<{ name: string; status: string; conclusion: string | null }>;
} = {}) {
  const rows = new Map<string, any>();
  const nowRef = { ms: overrides.nowMs ?? Date.UTC(2026, 11, 26, 5, 0, 0) };
  const tgCalls: Array<{ url: string; body: any }> = [];
  const ghUrls: string[] = [];
  let liveCheckRuns = overrides.checkRuns;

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
    return { ok: true, status: 200, data: [] };
  };

  const mockFetch = async (url: string, init: any = {}) => {
    const u = String(url);
    const rawBody = init?.body ? String(init.body) : '';
    let body: any = {};
    if (rawBody) {
      try {
        body = JSON.parse(rawBody);
      } catch {}
    }
    if (u.includes('api.telegram.org')) {
      tgCalls.push({ url: u, body });
      if (u.endsWith('/getMe')) {
        return jsonResponse({ ok: true, result: { id: 777, username: 'KTNhi_bot' } });
      }
      return jsonResponse({ ok: true, result: { message_id: tgCalls.length } });
    }
    if (u.includes('api.github.com')) {
      ghUrls.push(u);
      if (u.includes('/commits?sha=main&per_page=1')) {
        return jsonResponse([
          {
            sha: '05d570e36cb1e453184484cfb3c131a9061f1a8b',
            commit: {
              message: 'fix(upload-media): chong doc lap request.body',
              committer: { date: '2026-12-26T05:00:00.000Z' },
            },
          },
        ]);
      }
      if (u.includes('/check-runs')) {
        return jsonResponse({
          total_count: Array.isArray(liveCheckRuns) ? liveCheckRuns.length : 0,
          check_runs: liveCheckRuns ?? [],
        });
      }
      if (u.includes('/pulls?') || u.includes('/events?')) {
        return jsonResponse([]);
      }
      if (u.includes('/actions/workflows/')) {
        return new Response(null, { status: 204 });
      }
    }
    return jsonResponse({ ok: true });
  };

  const env = {
    KTN_SESSION_SECRET: 'wave1-watchdog-hmac-secret-2026',
    KTN_WATCHDOG_PASSCODE: 'RealOwnerOnly#2026',
    KTN_STAFF_AND_TEST_PASSWORD: 'SharedStaffPassword#99',
    KTN_CONSULTATION_PUBLIC_URL: 'https://khongtunhi.com',
    GEMINI_API_KEY: 'test-gemini-key',
  };

  const deps: any = {
    supabaseRequest,
    jsonResponse,
    fetch: mockFetch,
    probeFetch: async () => new Response('ok', { status: 200 }),
    nowMs: () => nowRef.ms,
  };

  return {
    env,
    deps,
    rows,
    nowRef,
    tgCalls,
    ghUrls,
    setCheckRuns: (next: Array<{ name: string; status: string; conclusion: string | null }>) => {
      liveCheckRuns = next;
    },
  };
}

describe('Watchdog Wave 1 P0 Security, Correlation, CI-Green Gate & 6-Gate AI Prompt Hardening', () => {
  it('P0-1: blocks shared KTN_STAFF_AND_TEST_PASSWORD on live Worker /api/ktn/watchdog/login, rate-limits brute force, revokes tokens on passcode change/logout, and rejects ?t= on POST endpoints', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    try {
      const workerEnv = {
        ...world.env,
        KTN_WATCHDOG_PASSCODE: 'SeniorOwnerExclusive#2026',
        KTN_STAFF_AND_TEST_PASSWORD: 'SharedTeacherAdvisorPass#2026',
      };

      // 1. Shared staff password MUST NOT unlock /suc-khoe-web owner login
      const staffAttempt = await world.worker.fetch(
        new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': '203.113.10.55',
          },
          body: JSON.stringify({ passcode: 'SharedTeacherAdvisorPass#2026' }),
        }),
        workerEnv
      );
      expect(staffAttempt.status).toBe(401);

      // 2. Real owner passcode unlocks cleanly
      const ownerLogin = await world.worker.fetch(
        new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': '203.113.10.1',
          },
          body: JSON.stringify({ passcode: 'SeniorOwnerExclusive#2026' }),
        }),
        workerEnv
      );
      expect(ownerLogin.status).toBe(200);
      const { token: initialToken } = await ownerLogin.json();
      expect(initialToken).toContain('.v1_init0000_');

      // 3. ?t= query token MUST NOT authorize mutating POST /api/ktn/watchdog/* endpoints
      const queryTokenPost = await handleWatchdogRequest(
        new Request(`https://khongtunhi.com/api/ktn/watchdog/patrol?t=${encodeURIComponent(initialToken)}`, {
          method: 'POST',
        }),
        workerEnv,
        null,
        createWave1Harness().deps
      );
      expect(queryTokenPost.status).toBe(401);

      // 4. Setting a new personal passcode revokes the old session token immediately & rotates a fresh token
      const h = createWave1Harness();
      const loginH = await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.1' },
          body: JSON.stringify({ passcode: 'RealOwnerOnly#2026' }),
        }),
        h.env,
        null,
        h.deps
      );
      const preRotateToken = (await loginH.json()).token;

      const rotateRes = await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/passcode', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${preRotateToken}`,
          },
          body: JSON.stringify({ newPasscode: 'RotatedVault#8888' }),
        }),
        h.env,
        null,
        h.deps
      );
      expect(rotateRes.status).toBe(200);
      const rotatedToken = (await rotateRes.json()).token;
      expect(rotatedToken).toBeTruthy();

      const oldTokenOverview = await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', {
          headers: { Authorization: `Bearer ${preRotateToken}` },
        }),
        h.env,
        null,
        h.deps
      );
      expect(oldTokenOverview.status).toBe(401);

      // 5. Explicit logout revokes the rotated token nonce too
      const logoutRes = await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${rotatedToken}` },
        }),
        h.env,
        null,
        h.deps
      );
      expect(logoutRes.status).toBe(200);

      const afterLogoutOverview = await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', {
          headers: { Authorization: `Bearer ${rotatedToken}` },
        }),
        h.env,
        null,
        h.deps
      );
      expect(afterLogoutOverview.status).toBe(401);

      // 6. Brute-force login rate limit locks attacker IP at 8 failures -> 429
      for (let i = 0; i < 8; i++) {
        const failRes = await handleWatchdogRequest(
          new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.77' },
            body: JSON.stringify({ passcode: `bad-guess-${i}` }),
          }),
          h.env,
          null,
          h.deps
        );
        expect(failRes.status).toBe(401);
      }
      const blocked9th = await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.77' },
          body: JSON.stringify({ passcode: 'RotatedVault#8888' }),
        }),
        h.env,
        null,
        h.deps
      );
      expect(blocked9th.status).toBe(429);
    } finally {
      await world.close();
    }
  });

  it('P0-2: blocks Telegram pairing hijack from non-/start messages, group chats, and bare /start after 90s while allowing exact CSPRNG pairingCode for 30m', async () => {
    const h = createWave1Harness();
    const ownerToken = await signWatchdogOwnerToken(h.env, 3600, h.nowRef.ms);
    const cfgRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ botToken: '123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO' }),
      }),
      h.env,
      null,
      h.deps
    );
    expect(cfgRes.status).toBe(200);
    const { pairingCode } = await cfgRes.json();
    expect(pairingCode).toMatch(/^ktn_[a-z0-9]{12}$/);
    const whSecret = h.tgCalls.find((c) => c.url.endsWith('/setWebhook'))!.body.secret_token;

    // 1. Random message (not /start) during pairing window MUST NOT claim ownerChatId
    const randomMsgRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({
          message: { chat: { id: 999111, type: 'private' }, from: { first_name: 'Scanner' }, text: 'hello' },
        }),
      }),
      h.env,
      null,
      h.deps
    );
    expect((await randomMsgRes.json()).ignored).toBe('UNAUTHORIZED_CHAT');

    // 2. Group chat /start MUST NOT claim ownerChatId even with exact code
    const groupRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({
          message: { chat: { id: -100555666, type: 'supergroup' }, text: `/start ${pairingCode}` },
        }),
      }),
      h.env,
      null,
      h.deps
    );
    expect((await groupRes.json()).paired).toBeUndefined();

    // 3. After 91 seconds, bare /start without code is rejected, while /start@KTNhi_bot <code> succeeds!
    h.nowRef.ms += 91_000;
    const lateBareStart = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({
          message: { chat: { id: 999222, type: 'private' }, text: '/start' },
        }),
      }),
      h.env,
      null,
      h.deps
    );
    expect((await lateBareStart.json()).paired).toBeUndefined();

    const exactCodeStart = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({
          message: {
            chat: { id: 888777, type: 'private' },
            from: { first_name: 'Phong' },
            text: `/start@KTNhi_bot ${pairingCode}`,
          },
        }),
      }),
      h.env,
      null,
      h.deps
    );
    expect((await exactCodeStart.json()).paired).toBe(true);

    // 4. Huge 5,000-char /debai instruction is clamped safely below Telegram's 4,096-char limit
    const hugeInstruction = 'Kiểm tra giao diện & <script>alert(1)</script> '.repeat(130);
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({
          message: { chat: { id: 888777, type: 'private' }, text: `/debai ${hugeInstruction}` },
        }),
      }),
      h.env,
      null,
      h.deps
    );
    const lastTgMsg = h.tgCalls.filter((c) => c.url.endsWith('/sendMessage')).slice(-1)[0];
    expect(lastTgMsg.body.text.length).toBeLessThanOrEqual(3980);
  });

  it('P0-3: enforces CI-green check-runs gate before 1-Tap deploy, queries lightweight /commits?sha=main&per_page=1, and reaps stuck >30m deploy jobs', async () => {
    const h = createWave1Harness({
      checkRuns: [{ name: 'Unit Tests & Build Gate', status: 'completed', conclusion: 'failure' }],
    });
    const ownerToken = await signWatchdogOwnerToken(h.env, 3600, h.nowRef.ms);
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };

    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'configure_github',
          githubPat: 'ghp_wave1_test_pat_123456',
          githubRepo: 'FengProfessor/KTN',
          autofixSecret: 'af_wave1_secret_987654',
        }),
      }),
      h.env,
      null,
      h.deps
    );

    const prepRed = await prepareLatestRepoDeployJob(h.env, h.deps, { source: 'dashboard' });
    expect(prepRed.ok).toBe(true);
    expect(h.ghUrls.some((u) => u.includes('/commits?sha=main&per_page=1'))).toBe(true);
    expect(prepRed.job.ciStatus).toBe('failed');
    expect(JARGON_FORBIDDEN_RE.test(prepRed.job.summaryVi)).toBe(false);

    // Approving when CI check-runs failed MUST be blocked with 409
    const blockedApprove = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ action: 'approve', jobId: prepRed.job.jobId }),
      }),
      h.env,
      null,
      h.deps
    );
    expect(blockedApprove.status).toBe(409);
    expect((await blockedApprove.json()).error).toBe('CI_GATE_FAILED');

    // Once CI turns green on the same SHA, tapping Approve re-checks live check-runs and dispatches cleanly!
    h.setCheckRuns([{ name: 'KTN Three-Way Sync & Security Quality Gate', status: 'completed', conclusion: 'success' }]);
    const greenApprove = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ action: 'approve', jobId: prepRed.job.jobId }),
      }),
      h.env,
      null,
      h.deps
    );
    expect(greenApprove.status).toBe(200);

    // Simulate GitHub runner vanishing for 31 minutes -> overview reaper transitions stuck job to deploy_failed
    h.nowRef.ms += 31 * 60_000;
    const ovRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/overview', { headers: authHeaders }),
      h.env,
      null,
      h.deps
    );
    const ovJson = await ovRes.json();
    const reapedJob = ovJson.autofix.jobs.find((j: any) => j.jobId === prepRed.job.jobId);
    expect(reapedJob.status).toBe('deploy_failed');
    expect(reapedJob.errorReason).toContain('30 phút');
  });

  it('P0-4: caps overdue cron Telegram flushes to WATCHDOG_MAX_CRON_ALERT_FLUSH (critical first) and serializes concurrent same-fingerprint events without losing counts', async () => {
    const h = createWave1Harness();
    const ownerToken = await signWatchdogOwnerToken(h.env, 3600, h.nowRef.ms);
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };

    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram/configure', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ botToken: '123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOO' }),
      }),
      h.env,
      null,
      h.deps
    );
    const whSecret = h.tgCalls.find((c) => c.url.endsWith('/setWebhook'))!.body.secret_token;
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': whSecret },
        body: JSON.stringify({ message: { chat: { id: 888001, type: 'private' }, text: '/start' } }),
      }),
      h.env,
      null,
      h.deps
    );

    // 1. Fire 6 concurrent crashes with the EXACT same fingerprint in parallel -> count must equal 6 & only 1 initial Telegram alert
    const beforeBurstTg = h.tgCalls.filter((c) => c.url.endsWith('/sendMessage')).length;
    await Promise.all(
      Array.from({ length: 6 }, (_, idx) =>
        recordWatchdogEvent(h.env, h.deps, {
          kind: 'server_500',
          source: 'server',
          role: 'student',
          actorEmail: `hv${idx}@khongtunhi.com`,
          endpoint: '/api/ktn/upload-media',
          method: 'POST',
          statusCode: 500,
          errorCode: 'INTERNAL_WORKER_ERROR',
          rawMessage: 'Body has already been used',
        })
      )
    );
    const afterBurstTg = h.tgCalls.filter((c) => c.url.endsWith('/sendMessage')).length;
    expect(afterBurstTg - beforeBurstTg).toBe(1);

    const ovAfterBurst = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', { headers: authHeaders }),
        h.env,
        null,
        h.deps
      )
    ).json();
    expect(ovAfterBurst.groups[0].count).toBe(6);
    expect(ovAfterBurst.groups[0].affectedUsersCount).toBe(6);

    // 2. Seed 10 distinct overdue groups & run cron -> flushes at most WATCHDOG_MAX_CRON_ALERT_FLUSH (4)
    for (let i = 0; i < 10; i++) {
      await recordWatchdogEvent(h.env, h.deps, {
        explicitFingerprint: `flood_fp_${i}`,
        kind: i < 2 ? 'ui_crash' : 'server_500',
        role: 'student',
        endpoint: `/api/ktn/homework/${i}`,
        statusCode: 500,
      });
      // Second hit within cooldown builds sinceLastAlertCount > 0
      await recordWatchdogEvent(h.env, h.deps, {
        explicitFingerprint: `flood_fp_${i}`,
        kind: i < 2 ? 'ui_crash' : 'server_500',
        role: 'student',
        endpoint: `/api/ktn/homework/${i}`,
        statusCode: 500,
      });
    }
    h.nowRef.ms += 25 * 60_000;
    const cronRes = await runWatchdogScheduledJobs(h.env, null, h.deps, {
      nowMs: h.nowRef.ms,
      cronExpr: '*/5 * * * *',
      fromCron: true,
      forcePatrol: true,
      probePublicPages: false,
      checkDrift: false,
      refreshQuotaMeters: false,
    });
    expect(cronRes.flushedCount).toBe(WATCHDOG_MAX_CRON_ALERT_FLUSH);
  });

  it('P0-5: correlates server+client 500s 1:1 via X-KTN-Request-Id, resolves ?mt= owner identity, redacts ingest PII, blocks stale appVersion reopen, and generates 6-gate module-mapped AI prompts', async () => {
    const h = createWave1Harness();

    // 1. Redaction covers ?mt=, sb_publishable_, sbp_, JSON secrets, and +84 formatted phones
    const dirty =
      'POST /api/ktn/upload-media?mt=eyJhbGciOi.secretSig&token=abc123 {"passcode":"MyPass99"} sb_publishable_1234567890 sbp_abcdefgh1234 +84 912-345-678';
    const cleaned = redactWatchdogDiagnostics(dirty, 500);
    expect(cleaned).not.toContain('secretSig');
    expect(cleaned).not.toContain('abc123');
    expect(cleaned).not.toContain('MyPass99');
    expect(cleaned).not.toContain('sb_publishable_1234567890');
    expect(cleaned).not.toContain('sbp_abcdefgh1234');
    expect(cleaned).not.toContain('912-345-678');
    expect(cleaned).toContain('?mt=[redacted]');
    expect(cleaned).toContain('[SĐT]');

    // 2. Client /ingest redacts PII and merges 1:1 with server 500 via X-KTN-Request-Id even when server saw guest & INTERNAL_WORKER_ERROR vs client student & HTTP_500!
    await recordWatchdogEvent(h.env, h.deps, {
      kind: 'server_500',
      source: 'server',
      role: 'guest',
      endpoint: '/api/ktn/upload-media',
      screenPath: '/api/ktn/upload-media',
      queryKeys: 'mt',
      requestId: 'req_upload_merge_01',
      method: 'POST',
      statusCode: 500,
      errorCode: 'INTERNAL_WORKER_ERROR',
      rawMessage: 'Body has already been used. It can only be used once.',
      stack: 'TypeError: Body has already been used\n    at handleS3UploadMediaRelay (consultation-worker-entry.js:45070:33)',
    });

    const ingestRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.113.1.9' },
        body: JSON.stringify({
          kind: 'server_500',
          role: 'student',
          screenPath: '/learning',
          endpoint: '/api/ktn/upload-media',
          method: 'POST',
          statusCode: 500,
          errorCode: 'HTTP_500',
          requestId: 'req_upload_merge_01',
          appVersion: '3.14.30',
          lastActionLabel: 'Nộp bài tập',
          rawMessage: 'HTTP 500 at /api/ktn/upload-media?mt=TOP_SECRET_MT_VALUE for 0912345678',
        }),
      }),
      h.env,
      null,
      {
        ...h.deps,
        extractSessionFromRequest: async () => ({
          email: 'hocvien@khongtunhi.com',
          name: 'Bé Minh',
          role: 'student',
        }),
      }
    );
    expect(ingestRes.status).toBe(200);

    const ownerToken = await signWatchdogOwnerToken(h.env, 3600, h.nowRef.ms);
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` };
    const ov = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', { headers: authHeaders }),
        h.env,
        null,
        h.deps
      )
    ).json();

    // Must be 1 single merged card, NOT 2 separate cards!
    expect(ov.groups.length).toBe(1);
    const merged = ov.groups[0];
    expect(merged.count).toBe(1);
    expect(merged.technicalContext.source).toBe('merged');
    expect(merged.technicalContext.screenPath).toBe('/learning');
    expect(merged.technicalContext.rawMessage).toContain('Body has already been used');
    expect(merged.technicalContext.rawMessage).not.toContain('TOP_SECRET_MT_VALUE');
    expect(merged.aiPrompt).toContain('handleS3UploadMediaRelay');
    expect(merged.aiPrompt).toContain('r2-media-worker.mjs');
    expect(merged.aiPrompt).toContain('?mt');
    expect(merged.aiPrompt).toContain('req_upload_merge_01');
    expect(merged.aiPrompt).toContain(WATCHDOG_REQUIRED_CI_CMD);
    expect(buildRemoteOwnerTaskPrompt('Thêm kiểm tra nút lưu')).toContain(WATCHDOG_REQUIRED_CI_CMD);

    // 3. Resolve group at v3.14.30 -> stale cached tab on v3.14.28 MUST NOT reopen it!
    await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/action', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ action: 'resolve', fingerprint: merged.fingerprint }),
      }),
      h.env,
      null,
      h.deps
    );

    await recordWatchdogEvent(h.env, h.deps, {
      explicitFingerprint: merged.fingerprint,
      kind: 'server_500',
      source: 'client',
      role: 'student',
      endpoint: '/api/ktn/upload-media',
      statusCode: 500,
      errorCode: 'INTERNAL_WORKER_ERROR',
      appVersion: '3.14.28',
      rawMessage: 'Old cached bundle hit',
    });

    const ovAfterStale = await (
      await handleWatchdogRequest(
        new Request('https://khongtunhi.com/api/ktn/watchdog/overview', { headers: authHeaders }),
        h.env,
        null,
        h.deps
      )
    ).json();
    expect(ovAfterStale.groups[0].status).toBe('resolved');

    // 4. Plain-Vietnamese screen & 500 titles stay 100% jargon-free & mobile dashboard CSS prevents iOS auto-zoom
    const uploadTr = translateToPlainVietnamese({
      kind: 'server_500',
      role: 'student',
      screenPath: '/learning',
      endpoint: '/api/ktn/upload-media',
      method: 'POST',
      statusCode: 500,
    });
    expect(uploadTr.plainTitle).toContain('tải tệp lên kho lưu trữ');
    expect(JARGON_FORBIDDEN_RE.test(uploadTr.plainTitle)).toBe(false);
    expect(resolvePlainScreenName('/sbt/hsk1')).toBe('Màn hình Sách bài tập điện tử');

    const dashHtml = renderWatchdogDashboardHtml({ unlocked: true, nonce: 'testnonce1' });
    expect(dashHtml).toContain('font-size: 16px;');
    expect(dashHtml).toContain('--green: #047857;');
  });

  it('attaches X-KTN-Request-Id header on live Worker /api/ktn/* responses and resolves ?mt= student identity on 5xx', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    let globalFetchSpy: { mockRestore: () => void } | null = null;
    try {
      const origGlobalFetch = globalThis.fetch;
      globalFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (urlStr.includes('/storage/v1/object/')) {
          return new Response('Upstream storage outage', { status: 502 });
        }
        return origGlobalFetch(input, init);
      });

      const worker = loadWorkerInstance({
        fetchImpl: async (input: any, init?: any) => {
          const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          if (urlStr.includes('/prod/signin')) {
            return new Response(JSON.stringify({ accessToken: 'iz-tok' }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          if (urlStr.includes('/prod/resource/signed-url')) {
            const parsed = new URL(urlStr);
            const key = parsed.searchParams.get('key') || 'homeworks/test.mp4';
            return new Response(
              JSON.stringify({
                ok: true,
                url: `https://online-learning-izteach-6-aws-source-bucket.s3.ap-southeast-1.amazonaws.com/${key}?X-Amz-Signature=sig`,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (urlStr.includes('s3.ap-southeast-1.amazonaws.com') || urlStr.includes('/storage/v1/object/')) {
            return new Response('Upstream storage 502 outage', { status: 502 });
          }
          return world.pgliteSupabase.fetch(input, init);
        },
      });

      const testEnv = {
        ...world.env,
        IZTEACH_ADMIN_EMAIL: 'admin@khongtunhi.com',
        IZTEACH_ADMIN_PASSWORD: 'StrongAdminPass#2026',
      };

      const studentJwt = await signTestSessionToken(
        { email: 'be.mt@khongtunhi.com', role: 'student', name: 'Bé Tải Tệp', classCode: 'K15' },
        testEnv.KTN_SESSION_SECRET
      );
      const presignRes = await worker.fetch(
        new Request('https://khongtunhi.com/api/ktn/upload-url', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${studentJwt}`,
            'X-KTN-Client-Screen': '/learning',
          },
          body: JSON.stringify({
            fileName: 'bai-tap.mp4',
            fileType: 'video/mp4',
            fileSize: 1024 * 1024,
            scope: 'homework',
          }),
        }),
        testEnv
      );
      expect(presignRes.status).toBe(200);
      expect(presignRes.headers.get('X-KTN-Request-Id')).toBeTruthy();
      const presignJson = await presignRes.json();
      const relayUrl = String(presignJson.relayUrl || presignJson.uploadUrl || presignJson.signedUrl || '');
      expect(relayUrl).toContain('/api/ktn/upload-media?mt=');

      const waitTasks: Promise<unknown>[] = [];
      // ZERO Cookie & ZERO Authorization header (credentials: 'omit') — only ?mt= + X-KTN-Client-Screen!
      const failUploadRes = await worker.fetch(
        new Request(relayUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'video/mp4',
            'X-KTN-Client-Screen': '/learning',
          },
          body: new Uint8Array([1, 2, 3, 4]),
        }),
        testEnv,
        {
          waitUntil(p: Promise<unknown>) {
            waitTasks.push(p);
          },
          passThroughOnException() {},
        }
      );
      expect(failUploadRes.status).toBeGreaterThanOrEqual(500);
      const uploadReqId = failUploadRes.headers.get('X-KTN-Request-Id') || '';
      expect(uploadReqId).toBeTruthy();
      await Promise.allSettled(waitTasks);

      const dbRows = await world.pgliteSupabase.db.query(
        "SELECT blocked_content FROM public.ktn_dlp_alerts WHERE room_id = 'WATCHDOG_ERROR_GROUP'"
      );
      const parsedGroups = dbRows.rows.map((r: any) => JSON.parse(r.blocked_content));
      const mtGroup = parsedGroups.find((g: any) => g.technicalContext?.endpoint === '/api/ktn/upload-media');
      expect(mtGroup).toBeTruthy();
      expect(mtGroup.roleBucket).toBe('student');
      expect(mtGroup.lastActorEmail).toBe('be.mt@khongtunhi.com');
      expect(mtGroup.technicalContext.screenPath).toBe('/learning');
      expect(mtGroup.technicalContext.requestId).toBe(uploadReqId);
      expect(mtGroup.technicalContext.queryKeys).toContain('mt');
    } finally {
      globalFetchSpy?.mockRestore();
      await world.close();
    }
  });
});

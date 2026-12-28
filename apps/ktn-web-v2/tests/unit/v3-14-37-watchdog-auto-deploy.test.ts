// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  handleWatchdogRequest,
  loadWatchdogConfig,
  saveWatchdogConfig,
  signWatchdogOwnerToken,
  // @ts-ignore Watchdog worker ESM module
} from '../../../../watchdog-worker.mjs';
import {
  renderWatchdogDashboardHtml,
  // @ts-ignore Watchdog dashboard HTML ESM module
} from '../../../../watchdog-dashboard-page.mjs';

const JARGON_FORBIDDEN_RE = /\b(?:webhook|crm|lms|sku|json|http|web\s*push|api)\b|-test\b/i;

function stripHtmlTags(raw: string): string {
  return String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function createWatchdogTestHarness(options: {
  checkRuns?: Array<{ name: string; status: string; conclusion: string | null }>;
  dispatchStatus?: number;
} = {}) {
  const rows = new Map<string, any>();
  const tgCalls: Array<{ url: string; body: any }> = [];
  const githubDispatches: Array<{ url: string; body: any }> = [];
  let nowMs = Date.UTC(2026, 11, 28, 15, 30, 0);

  const env = {
    KTN_SESSION_SECRET: 'test-watchdog-secret-key-2026-abcdef123456',
    KTN_CONSULTATION_PUBLIC_URL: 'https://khongtunhi.com',
  };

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
      if (method === 'GET') {
        const idMatch = cleanPath.match(/[?&]id=eq\.([^&]+)/);
        const roomMatch = cleanPath.match(/[?&]room_id=eq\.([^&]+)/);
        let list = Array.from(rows.values());
        if (idMatch) {
          const targetId = decodeURIComponent(idMatch[1]);
          list = list.filter((r) => r.id === targetId);
        }
        if (roomMatch) {
          const targetRoom = decodeURIComponent(roomMatch[1]);
          list = list.filter((r) => r.room_id === targetRoom);
        }
        list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        return { ok: true, status: 200, data: list };
      }
    }
    return { ok: true, status: 200, data: [] };
  };

  const fetchImpl = async (input: any, init?: any) => {
    const urlStr = typeof input === 'string' ? input : String(input?.url || input);
    const bodyObj = init?.body ? JSON.parse(String(init.body)) : {};

    if (urlStr.includes('api.telegram.org')) {
      tgCalls.push({ url: urlStr, body: bodyObj });
      return new Response(JSON.stringify({ ok: true, result: { message_id: tgCalls.length } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (urlStr.includes('/check-runs')) {
      const checkRuns = options.checkRuns ?? [
        { name: 'Worker Syntax, SW Parity & PII/Secret Gate', status: 'completed', conclusion: 'success' },
        { name: 'Web V2 Typecheck, Unit CI, Bundle Budget (<500 KiB) & Dry-Run', status: 'completed', conclusion: 'success' },
        { name: 'Flashcards & Offline PGlite Migration Gate', status: 'completed', conclusion: 'success' },
        { name: 'Watchdog 1-Tap & Auto-Release Trigger', status: 'in_progress', conclusion: null },
      ];
      return new Response(JSON.stringify({ total_count: checkRuns.length, check_runs: checkRuns }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (urlStr.includes('/actions/workflows/') && urlStr.endsWith('/dispatches')) {
      githubDispatches.push({ url: urlStr, body: bodyObj });
      const status = options.dispatchStatus ?? 204;
      return new Response(status === 204 ? null : JSON.stringify({ message: 'dispatch error' }), { status });
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const deps = {
    nowMs: () => nowMs,
    fetch: fetchImpl,
    jsonResponse,
    supabaseRequest,
    verifyOwnerInitialPasscode: async () => true,
  };

  const ctx = {
    waitUntil() {},
    passThroughOnException() {},
  };

  return {
    env,
    deps,
    ctx,
    rows,
    tgCalls,
    githubDispatches,
    advanceClock(deltaMs: number) {
      nowMs += deltaMs;
    },
  };
}

describe('v3.14.37 Watchdog Zero-Touch Auto-Telegram & Auto-Deploy', () => {
  it('1. rejects unauthorized /api/ktn/watchdog/ci-release-ready requests with 403 INVALID_AUTOFIX_SECRET', async () => {
    const h = createWatchdogTestHarness();
    await saveWatchdogConfig(h.env, h.deps, {
      autofixSecret: 'top-secret-autofix-2026',
      githubPat: 'ghp_mockPatToken123456',
      botToken: '123456:MOCK_BOT',
      ownerChatId: '99887766',
    });

    const res = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/ci-release-ready', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Watchdog-Autofix-Secret': 'wrong-secret',
        },
        body: JSON.stringify({
          branch: 'main',
          sha: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
          commitTitle: 'fix(chat): cap nhat giao dien v3.14.37',
          changedFiles: ['apps/ktn-web-v2/src/features/chat/components/ChatLayout.tsx'],
          ciPassed: true,
        }),
      }),
      h.env,
      h.ctx,
      h.deps
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('INVALID_AUTOFIX_SECRET');
    expect(h.githubDispatches.length).toBe(0);
    expect(h.tgCalls.length).toBe(0);
  });

  it('2. auto-deploys green main CI by default, ignores self in-progress check-run, sends plain-Vietnamese Telegram notice, and deduplicates retries', async () => {
    const h = createWatchdogTestHarness();
    const cfg = await saveWatchdogConfig(h.env, h.deps, {
      autofixSecret: 'top-secret-autofix-2026',
      githubPat: 'ghp_mockPatToken123456',
      githubRepo: 'FengProfessor/KTN',
      githubWorkflow: 'watchdog-autofix.yml',
      botToken: '123456:MOCK_BOT',
      ownerChatId: '99887766',
      lastDeployedSha: '0000111122223333444455556666777788889999',
    });
    expect(cfg.autoDeployOnMainCi).toBe(true);

    const targetSha = 'abcdef1234567890abcdef1234567890abcdef12';
    const makeReq = () =>
      new Request('https://khongtunhi.com/api/ktn/watchdog/ci-release-ready', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Watchdog-Autofix-Secret': 'top-secret-autofix-2026',
        },
        body: JSON.stringify({
          branch: 'main',
          sha: targetSha,
          commitTitle: 'fix(payroll): hoan tra cong giao vien chinh v3.14.37',
          changedFiles: ['cloudflare-worker-sw-proxy.js', 'CHANGELOG.md'],
          ciPassed: true,
        }),
      });

    const res1 = await handleWatchdogRequest(makeReq(), h.env, h.ctx, h.deps);
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.ok).toBe(true);
    expect(json1.mode).toBe('auto_deploy_dispatched');
    expect(json1.job?.status).toBe('approved_for_deploy');
    expect(h.githubDispatches.length).toBe(1);
    expect(h.githubDispatches[0].body).toEqual({
      ref: 'main',
      inputs: { mode: 'deploy', job_id: json1.jobId },
    });

    expect(h.tgCalls.length).toBe(1);
    const tgTextVisible = stripHtmlTags(h.tgCalls[0].body.text);
    expect(tgTextVisible).toContain('ĐANG TỰ ĐỘNG PHÁT HÀNH');
    expect(tgTextVisible).not.toMatch(JARGON_FORBIDDEN_RE);

    // Duplicate callback for same SHA is cleanly skipped
    const res2 = await handleWatchdogRequest(makeReq(), h.env, h.ctx, h.deps);
    const json2 = await res2.json();
    expect(res2.status).toBe(200);
    expect(json2.skipped).toBe('ALREADY_IN_FLIGHT_OR_DEPLOYED');
    expect(h.githubDispatches.length).toBe(1);
    expect(h.tgCalls.length).toBe(1);
  });

  it('3. skips ALREADY_DEPLOYED commits and manifest-only release chore commits to prevent infinite deploy loops', async () => {
    const h = createWatchdogTestHarness();
    const deployedSha = '1111222233334444555566667777888899990000';
    await saveWatchdogConfig(h.env, h.deps, {
      autofixSecret: 'top-secret-autofix-2026',
      githubPat: 'ghp_mockPatToken123456',
      botToken: '123456:MOCK_BOT',
      ownerChatId: '99887766',
      lastDeployedSha: deployedSha,
    });

    const sameShaRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/ci-release-ready', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Watchdog-Autofix-Secret': 'top-secret-autofix-2026',
        },
        body: JSON.stringify({
          branch: 'main',
          sha: deployedSha,
          commitTitle: 'fix(chat): da phat hanh',
          changedFiles: ['cloudflare-worker-sw-proxy.js'],
          ciPassed: true,
        }),
      }),
      h.env,
      h.ctx,
      h.deps
    );
    expect((await sameShaRes.json()).skipped).toBe('ALREADY_DEPLOYED');

    const manifestRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/ci-release-ready', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Watchdog-Autofix-Secret': 'top-secret-autofix-2026',
        },
        body: JSON.stringify({
          branch: 'main',
          sha: '9999888877776666555544443333222211110000',
          commitTitle: 'chore(release): cap nhat manifest phat hanh live v3.14.37',
          changedFiles: [
            'reports/ktn-three-way-reliability/v3-release-manifest.json',
            'reports/v3-14-readiness/v3-release-manifest.json',
          ],
          ciPassed: true,
        }),
      }),
      h.env,
      h.ctx,
      h.deps
    );
    expect((await manifestRes.json()).skipped).toBe('MANIFEST_OR_RELEASE_CHORE_ONLY');
    expect(h.githubDispatches.length).toBe(0);
    expect(h.tgCalls.length).toBe(0);
  });

  it('4. brakes auto-deploy when supabase/migrations/*.sql is present and falls back to 1-Tap manual approval card', async () => {
    const h = createWatchdogTestHarness();
    await saveWatchdogConfig(h.env, h.deps, {
      autofixSecret: 'top-secret-autofix-2026',
      githubPat: 'ghp_mockPatToken123456',
      botToken: '123456:MOCK_BOT',
      ownerChatId: '99887766',
      autoDeployOnMainCi: true,
    });

    const migRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/ci-release-ready', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Watchdog-Autofix-Secret': 'top-secret-autofix-2026',
        },
        body: JSON.stringify({
          branch: 'main',
          sha: 'feedface12345678feedface12345678feedface',
          commitTitle: 'feat(tuition): them bang hoc phi moi',
          changedFiles: [
            'supabase/migrations/20261229_tuition_audit.sql',
            'cloudflare-worker-sw-proxy.js',
          ],
          ciPassed: true,
        }),
      }),
      h.env,
      h.ctx,
      h.deps
    );

    const migJson = await migRes.json();
    expect(migRes.status).toBe(200);
    expect(migJson.mode).toBe('paused_for_sql_migration');
    expect(migJson.job?.status).toBe('awaiting_approval');
    expect(h.githubDispatches.length).toBe(0);
    expect(h.tgCalls.length).toBe(1);
    const tgText = stripHtmlTags(h.tgCalls[0].body.text);
    expect(tgText).toContain('CHỜ BẠN DUYỆT');
    expect(tgText).not.toMatch(JARGON_FORBIDDEN_RE);
    const flatButtons = JSON.stringify(h.tgCalls[0].body.reply_markup?.inline_keyboard || []);
    expect(flatButtons).toContain(`wd:af_ok:${migJson.jobId}`);
  });

  it('5. toggles autoDeployOnMainCi via Telegram /autodeploy command, inline button wd:autodep, and owner dashboard endpoint', async () => {
    const h = createWatchdogTestHarness();
    await saveWatchdogConfig(h.env, h.deps, {
      autofixSecret: 'top-secret-autofix-2026',
      githubPat: 'ghp_mockPatToken123456',
      botToken: '123456:MOCK_BOT',
      webhookSecret: 'telegram-secret-token-2026',
      ownerChatId: '99887766',
      autoDeployOnMainCi: true,
    });

    // 1) Telegram /autodeploy off
    const offCmdRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': 'telegram-secret-token-2026',
        },
        body: JSON.stringify({
          message: {
            chat: { id: 99887766, type: 'private' },
            from: { first_name: 'Phong' },
            text: '/autodeploy off',
          },
        }),
      }),
      h.env,
      h.ctx,
      h.deps
    );
    expect(offCmdRes.status).toBe(200);
    expect((await loadWatchdogConfig(h.env, h.deps)).autoDeployOnMainCi).toBe(false);

    // While OFF, ci-release-ready sends 1-Tap notification without auto-dispatching
    const manualRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/ci-release-ready', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Watchdog-Autofix-Secret': 'top-secret-autofix-2026',
        },
        body: JSON.stringify({
          branch: 'main',
          sha: '1234abcd5678ef901234abcd5678ef901234abcd',
          commitTitle: 'fix(ui): tinh chinh nut bam',
          changedFiles: ['apps/ktn-web-v2/src/features/chat/components/MessageComposer.tsx'],
          ciPassed: true,
        }),
      }),
      h.env,
      h.ctx,
      h.deps
    );
    expect((await manualRes.json()).mode).toBe('manual_approval_notified');
    expect(h.githubDispatches.length).toBe(0);

    // 2) Telegram inline button wd:autodep:on turns it back ON
    const cbRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/telegram-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': 'telegram-secret-token-2026',
        },
        body: JSON.stringify({
          callback_query: {
            id: 'cb_1',
            data: 'wd:autodep:on',
            message: { chat: { id: 99887766 } },
          },
        }),
      }),
      h.env,
      h.ctx,
      h.deps
    );
    expect(cbRes.status).toBe(200);
    expect((await loadWatchdogConfig(h.env, h.deps)).autoDeployOnMainCi).toBe(true);

    // 3) Dashboard action set_auto_deploy
    const ownerToken = await signWatchdogOwnerToken(h.env, 3600, h.deps.nowMs());
    const dashToggleRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/autofix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `ktn_wd_auth=${ownerToken}`,
        },
        body: JSON.stringify({ action: 'set_auto_deploy', enabled: false }),
      }),
      h.env,
      h.ctx,
      h.deps
    );
    expect(dashToggleRes.status).toBe(200);
    const dashJson = await dashToggleRes.json();
    expect(dashJson.autoDeployOnMainCi).toBe(false);
    expect(dashJson.message).not.toMatch(JARGON_FORBIDDEN_RE);

    // Verify rendered dashboard HTML remains jargon-free
    const html = renderWatchdogDashboardHtml({ unlocked: true, nonce: 'nonce31437' });
    expect(html).toContain('wd-autodeploy-toggle-btn');
    expect(stripHtmlTags(html)).not.toMatch(JARGON_FORBIDDEN_RE);
  });
});

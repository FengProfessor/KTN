#!/usr/bin/env node
/**
 * Remote Watchdog Autofix Runner (GitHub Actions Cloud VM)
 * - mode=propose: runs Gemini CLI using owner's OAuth personal quota (fallback API key),
 *   verifies 5 local quality gates, pushes draft branch, and pings Telegram for 1-tap approval.
 * - mode=deploy: verifies worker approval & proposedSha, merges to main, and deploys [LIVE].
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const BASE_URL = (process.env.KTN_WATCHDOG_BASE_URL || 'https://khongtunhi.com').replace(/\/+$/, '');
const AUTOFIX_SECRET = String(process.env.KTN_AUTOFIX_SECRET || '').trim();
const SUMMARY_FILE = path.join(ROOT_DIR, '.autofix-summary.json');

function parseArgs(argv) {
  const out = { mode: '', jobId: '' };
  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--mode=')) out.mode = arg.slice('--mode='.length).trim();
    else if (arg.startsWith('--job-id=')) out.jobId = arg.slice('--job-id='.length).trim();
  }
  return out;
}

function redactSecrets(text) {
  return String(text || '')
    .replace(/AIza[0-9A-Za-z_-]{8,}/g, '[redacted-key]')
    .replace(/ya29\.[0-9A-Za-z_.-]{8,}/g, '[redacted-oauth]')
    .replace(/1\/\/[0-9A-Za-z_.-]{8,}/g, '[redacted-refresh]')
    .replace(/gh[pousr]_[0-9A-Za-z_]{8,}/g, '[redacted-gh]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .slice(0, 1200);
}

function runCmd(cmd, args, opts = {}) {
  const res = execFileSync(cmd, args, {
    cwd: opts.cwd || ROOT_DIR,
    env: opts.env || process.env,
    encoding: 'utf8',
    timeout: opts.timeoutMs || 180_000,
    maxBuffer: 20 * 1024 * 1024,
    stdio: opts.stdio || ['ignore', 'pipe', 'pipe'],
  });
  return String(res || '');
}

function runCmdCapture(cmd, args, opts = {}) {
  try {
    const out = runCmd(cmd, args, opts);
    return { ok: true, output: out };
  } catch (err) {
    const combined = `${err?.stdout || ''}\n${err?.stderr || ''}\n${err?.message || ''}`;
    return { ok: false, status: err?.status || 1, output: redactSecrets(combined) };
  }
}

async function callWatchdogApi(endpoint, payload) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Watchdog-Autofix-Secret': AUTOFIX_SECRET,
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {}
  return { ok: res.ok, status: res.status, data: json, text };
}

function writeGeminiCredentials(useApiKeyFallback = false) {
  const geminiDir = path.join(os.homedir(), '.gemini');
  fs.mkdirSync(geminiDir, { recursive: true, mode: 0o700 });

  const oauthRaw = String(process.env.GEMINI_CLI_OAUTH_CREDS || '').trim();
  if (!useApiKeyFallback && oauthRaw) {
    fs.writeFileSync(path.join(geminiDir, 'oauth_creds.json'), oauthRaw, { mode: 0o600 });
    fs.writeFileSync(
      path.join(geminiDir, 'settings.json'),
      JSON.stringify({ security: { auth: { selectedType: 'oauth-personal' } } }, null, 2),
      { mode: 0o600 }
    );
    return 'oauth-personal';
  }

  fs.writeFileSync(
    path.join(geminiDir, 'settings.json'),
    JSON.stringify({ security: { auth: { selectedType: 'gemini-api-key' } } }, null, 2),
    { mode: 0o600 }
  );
  return 'gemini-api-key';
}

function cleanupProtectedPaths() {
  const protectedPaths = ['.github', 'scripts/run-watchdog-autofix.mjs', '.env', '.env.example'];
  for (const p of protectedPaths) {
    runCmdCapture('git', ['checkout', '--', p]);
  }
  runCmdCapture('git', ['clean', '-fd', '.github']);
  if (fs.existsSync(SUMMARY_FILE)) {
    fs.unlinkSync(SUMMARY_FILE);
  }
}

function readSummaryFile() {
  if (!fs.existsSync(SUMMARY_FILE)) return null;
  try {
    const raw = fs.readFileSync(SUMMARY_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function runQualityGates() {
  const gates = [
    { name: 'Kiểm tra cú pháp máy chủ', cmd: 'npm', args: ['run', 'check:worker'] },
    { name: 'Kiểm tra an toàn bảo mật & dữ liệu', cmd: 'npm', args: ['run', 'check:security'] },
    { name: 'Kiểm tra kiểu dữ liệu giao diện', cmd: 'npm', args: ['run', 'typecheck'] },
    { name: 'Chạy toàn bộ bài kiểm thử tự động', cmd: 'npm', args: ['run', 'test:unit:ci'] },
    { name: 'Đóng gói bản dựng giao diện', cmd: 'npm', args: ['run', 'build'] },
  ];
  for (const g of gates) {
    console.log(`[Autofix] Running gate: ${g.name}`);
    const res = runCmdCapture(g.cmd, g.args, { timeoutMs: 300_000 });
    if (!res.ok) {
      const tail = res.output.split(/\r?\n/).slice(-55).join('\n');
      return { ok: false, failedGate: g.name, tail };
    }
  }
  return { ok: true };
}

function buildGeminiPrompt(jobPrompt, retryFeedback = '') {
  const base = [
    'Bạn là kỹ sư AI phụ trách tự sửa dự án Học Viện Khổng Tử Nhí (KTN) trong workspace hiện tại.',
    'YÊU CẦU CẦN XỬ LÝ:',
    jobPrompt,
    '',
    'QUY TẮC BẮT BUỘC:',
    '1. Chỉ sửa gọn đúng phần liên quan, giữ nguyên phân quyền hiện hành và không hardcode bí mật hay SĐT thật.',
    '2. Giao diện hiển thị cho người dùng Việt Nam phải dùng 100% tiếng Việt đời thường, KHÔNG chứa thuật ngữ kỹ thuật (API, Webhook, CRM, LMS, SKU, JSON, HTTP).',
    '3. TUYỆT ĐỐI KHÔNG sửa các tệp trong `.github/`, `scripts/run-watchdog-autofix.mjs`, `.env*`, hay xóa migration SQL cũ.',
    '4. Sau khi sửa xong, hãy tự chạy các kiểm tra nhanh và viết tệp `.autofix-summary.json` ở thư mục gốc với đúng cấu trúc JSON:',
    '   {"summaryVi": "<1-2 câu tiếng Việt dễ hiểu mô tả đã sửa gì cho chủ web đọc>", "canFix": true}',
    '   Nếu yêu cầu mơ hồ hoặc không thể sửa an toàn bằng mã nguồn, đặt `"canFix": false` và giải thích ngắn gọn trong `"summaryVi"`.',
  ];
  if (retryFeedback) {
    base.push(
      '',
      'LƯỢT KIỂM THỬ TRƯỚC BỊ LỖI — HÃY SỬA TRIỆT ĐỂ LỖI DƯỚI ĐÂY RỒI CẬP NHẬT LẠI `.autofix-summary.json`:',
      retryFeedback
    );
  }
  return base.join('\n');
}

function invokeGemini(promptText) {
  const authMode = writeGeminiCredentials(false);
  const baseEnv = { ...process.env };
  if (authMode === 'oauth-personal') {
    delete baseEnv.GEMINI_API_KEY;
  } else if (process.env.GEMINI_API_KEY_FALLBACK) {
    baseEnv.GEMINI_API_KEY = process.env.GEMINI_API_KEY_FALLBACK;
  }

  let res = runCmdCapture('gemini', ['--skip-trust', '-y', '-p', promptText], {
    env: baseEnv,
    timeoutMs: 420_000,
  });

  if (!res.ok && authMode === 'oauth-personal' && process.env.GEMINI_API_KEY_FALLBACK) {
    const authErr = /oauth|unauthenticated|credential|login|refresh|token|quota|429/i.test(res.output);
    if (authErr) {
      console.log('[Autofix] OAuth mode unavailable or exhausted, retrying with GEMINI_API_KEY_FALLBACK...');
      const fbMode = writeGeminiCredentials(true);
      const fbEnv = { ...process.env, GEMINI_API_KEY: process.env.GEMINI_API_KEY_FALLBACK };
      res = runCmdCapture('gemini', ['--skip-trust', '-y', '-p', promptText], {
        env: fbEnv,
        timeoutMs: 420_000,
      });
      return { ...res, authUsed: fbMode };
    }
  }
  return { ...res, authUsed: authMode };
}

async function handlePropose(jobId) {
  const jobRes = await callWatchdogApi('/api/ktn/watchdog/autofix-job', { jobId, mode: 'propose' });
  if (!jobRes.ok || !jobRes.data?.job) {
    throw new Error(`Không lấy được thông tin phiếu sửa (${jobRes.status})`);
  }
  const { job } = jobRes.data;

  runCmd('git', ['config', 'user.name', 'KTN Autofix Bot']);
  runCmd('git', ['config', 'user.email', 'watchdog@khongtunhi.com']);
  runCmd('git', ['checkout', '-B', job.branch]);

  const gRes = invokeGemini(buildGeminiPrompt(job.prompt));
  const summaryData = readSummaryFile();
  cleanupProtectedPaths();

  if (!gRes.ok && !summaryData) {
    await callWatchdogApi('/api/ktn/watchdog/autofix-callback', {
      jobId,
      event: 'failed',
      authUsed: gRes.authUsed,
      errorReason: `Trợ lý Gemini chưa hoàn tất lượt sửa: ${redactSecrets(gRes.output).slice(-220)}`,
    });
    return;
  }

  const changedStatus = runCmd('git', ['status', '--porcelain']).trim();
  if (!changedStatus) {
    await callWatchdogApi('/api/ktn/watchdog/autofix-callback', {
      jobId,
      event: 'no_change',
      authUsed: gRes.authUsed,
      summaryVi: summaryData?.summaryVi || 'Bot đã kiểm tra nhưng chưa thấy thay đổi mã nào an toàn để đề xuất.',
    });
    return;
  }

  // Run all 5 verification gates (with 1 auto-heal retry if a gate fails)
  let gateCheck = runQualityGates();
  if (!gateCheck.ok) {
    console.log(`[Autofix] Gate failed (${gateCheck.failedGate}), giving Gemini 1 repair pass...`);
    const retryRes = invokeGemini(
      buildGeminiPrompt(job.prompt, `[${gateCheck.failedGate}]\n${gateCheck.tail}`)
    );
    const retrySummary = readSummaryFile();
    cleanupProtectedPaths();
    if (retrySummary?.summaryVi && (!summaryData || retryRes.ok)) {
      summaryData && (summaryData.summaryVi = retrySummary.summaryVi);
    }
    gateCheck = runQualityGates();
  }

  cleanupProtectedPaths();

  if (!gateCheck.ok) {
    await callWatchdogApi('/api/ktn/watchdog/autofix-callback', {
      jobId,
      event: 'failed',
      authUsed: gRes.authUsed,
      errorReason: `Không qua được bước "${gateCheck.failedGate}". Web thật vẫn giữ nguyên an toàn.`,
    });
    return;
  }

  const finalSummary =
    (summaryData?.summaryVi && String(summaryData.summaryVi).trim()) ||
    'Đã sửa xong theo yêu cầu và vượt qua đầy đủ 5 vòng kiểm thử tự động.';

  runCmd('git', ['add', '-A']);
  const staged = runCmd('git', ['status', '--porcelain']).trim();
  if (!staged) {
    await callWatchdogApi('/api/ktn/watchdog/autofix-callback', {
      jobId,
      event: 'no_change',
      authUsed: gRes.authUsed,
      summaryVi: finalSummary,
    });
    return;
  }

  runCmd('git', ['commit', '-m', `chore(autofix): ${jobId}`]);
  const proposedSha = runCmd('git', ['rev-parse', 'HEAD']).trim();
  const changedFiles = runCmd('git', ['diff', '--name-only', 'HEAD~1', 'HEAD'])
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  runCmd('git', ['push', '-u', 'origin', job.branch, '--force']);

  await callWatchdogApi('/api/ktn/watchdog/autofix-callback', {
    jobId,
    event: 'proposed',
    proposedSha,
    changedFiles,
    summaryVi: finalSummary,
    authUsed: gRes.authUsed,
  });
  console.log(`[Autofix] Proposed commit ${proposedSha} on ${job.branch}`);
}

async function handleDeploy(jobId) {
  const jobRes = await callWatchdogApi('/api/ktn/watchdog/autofix-job', { jobId, mode: 'deploy' });
  if (!jobRes.ok || !jobRes.data?.job) {
    throw new Error(`Phiếu sửa chưa được chủ web duyệt hoặc không hợp lệ (${jobRes.status})`);
  }
  const { job } = jobRes.data;

  try {
    runCmd('git', ['config', 'user.name', 'KTN Autofix Bot']);
    runCmd('git', ['config', 'user.email', 'watchdog@khongtunhi.com']);
    runCmd('git', ['fetch', 'origin', 'main', job.branch]);

    const branchHeadSha = runCmd('git', ['rev-parse', `origin/${job.branch}`]).trim();
    if (branchHeadSha !== job.proposedSha) {
      throw new Error('Mã bản nháp đã thay đổi so với bản bạn vừa duyệt — dừng cập nhật để bảo vệ web.');
    }

    runCmd('git', ['checkout', 'main']);
    runCmd('git', ['reset', '--hard', 'origin/main']);
    runCmd('git', ['cherry-pick', job.proposedSha]);

    const workerCheck = runCmdCapture('npm', ['run', 'check:worker']);
    if (!workerCheck.ok) throw new Error('Lỗi kiểm tra cú pháp trước khi đưa lên web');
    const secCheck = runCmdCapture('npm', ['run', 'check:security']);
    if (!secCheck.ok) throw new Error('Lỗi cổng an toàn bảo mật trước khi đưa lên web');

    const headSha = runCmd('git', ['rev-parse', 'HEAD']).trim();
    const changedFiles = runCmd('git', ['diff', '--name-only', 'HEAD~1', 'HEAD'])
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    runCmd('git', ['push', 'origin', 'main']);
    runCmdCapture('git', ['push', 'origin', '--delete', job.branch]);

    const needsWebBuild = changedFiles.some((f) => f.startsWith('apps/ktn-web-v2/'));
    const needsWorkerDeploy =
      changedFiles.some(
        (f) => /^[^/]+\.mjs$/.test(f) || f === 'cloudflare-worker-sw-proxy.js' || f === 'wrangler.toml'
      ) || changedFiles.length === 0;

    if (needsWebBuild) {
      console.log('[Autofix] Installing Web V2 deps & deploying static bundle to izTeach...');
      runCmd('npm', ['--prefix', 'apps/ktn-web-v2', 'ci'], { timeoutMs: 300_000 });
      runCmd('npm', ['run', 'build'], { timeoutMs: 300_000 });
      runCmd(
        'node',
        ['deploy_ktn_react_v2_izteach.cjs', '--live', '--allow-prod-page-overwrite', `--tag=autofix-${jobId}`],
        { timeoutMs: 300_000 }
      );
    }

    if (needsWorkerDeploy) {
      console.log('[Autofix] Deploying Cloudflare Worker [LIVE]...');
      runCmd('npx', ['--yes', 'wrangler', 'deploy'], { timeoutMs: 240_000 });
    }

    await callWatchdogApi('/api/ktn/watchdog/autofix-callback', {
      jobId,
      event: 'deployed',
      deployedCommit: headSha,
      changedFiles,
    });
    console.log(`[Autofix] Deployed commit ${headSha} live!`);
  } catch (err) {
    await callWatchdogApi('/api/ktn/watchdog/autofix-callback', {
      jobId,
      event: 'deploy_failed',
      errorReason: redactSecrets(err?.message || 'Không thể đưa bản sửa lên web thật.'),
    });
    throw err;
  }
}

async function main() {
  const { mode, jobId } = parseArgs(process.argv);
  if (!jobId || !['propose', 'deploy'].includes(mode)) {
    throw new Error('Usage: run-watchdog-autofix.mjs --mode=propose|deploy --job-id=<id>');
  }
  if (!AUTOFIX_SECRET) {
    throw new Error('Missing KTN_AUTOFIX_SECRET');
  }
  if (mode === 'propose') {
    await handlePropose(jobId);
  } else {
    await handleDeploy(jobId);
  }
}

main().catch((err) => {
  console.error('[Autofix Fatal]', redactSecrets(err?.message || String(err)));
  process.exit(1);
});

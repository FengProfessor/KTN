#!/usr/bin/env node
/**
 * Watchdog 1-Tap Production Deploy Runner (GitHub Actions Cloud VM)
 * - Triggered ONLY after the owner approves a release in @KTNhi_bot or /suc-khoe-web.
 * - Supports both feature/autofix branches (merge -> main -> delete branch) and direct main commits.
 * - Runs mandatory safety & build gates before deploying Web V2 (izTeach) and/or Cloudflare Worker [LIVE].
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT_DIR = process.cwd();
const BASE_URL = (process.env.KTN_WATCHDOG_BASE_URL || 'https://khongtunhi.com').replace(/\/+$/, '');
const AUTOFIX_SECRET = String(process.env.KTN_AUTOFIX_SECRET || '').trim();

function parseArgs(argv) {
  const out = { mode: '', jobId: '' };
  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--mode=')) out.mode = arg.slice('--mode='.length).trim();
    else if (arg.startsWith('--job-id=')) out.jobId = arg.slice('--job-id='.length).trim();
  }
  return out;
}

function redactSecrets(text) {
  let out = String(text || '')
    .replace(/AIza[0-9A-Za-z_-]{8,}/g, '[redacted-key]')
    .replace(/ya29\.[0-9A-Za-z_.-]{8,}/g, '[redacted-oauth]')
    .replace(/1\/\/[0-9A-Za-z_.-]{8,}/g, '[redacted-refresh]')
    .replace(/gh[pousr]_[0-9A-Za-z_]{8,}/g, '[redacted-gh]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]');
  for (const envName of [
    'KTN_AUTOFIX_SECRET',
    'CLOUDFLARE_API_TOKEN',
    'IZTEACH_ADMIN_PASSWORD',
    'SUPABASE_SERVICE_ROLE_KEY',
  ]) {
    const val = String(process.env[envName] || '').trim();
    if (val && val.length >= 6) {
      out = out.split(val).join(`[redacted-${envName.toLowerCase()}]`);
    }
  }
  return out.slice(0, 1200);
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

async function handleDeploy(jobId) {
  const jobRes = await callWatchdogApi('/api/ktn/watchdog/autofix-job', { jobId, mode: 'deploy' });
  if (!jobRes.ok || !jobRes.data?.job) {
    throw new Error(`Phiếu phát hành chưa được chủ web duyệt hoặc không hợp lệ (${jobRes.status})`);
  }
  const { job } = jobRes.data;
  const branch = String(job.branch || 'main').trim() || 'main';
  const proposedSha = String(job.proposedSha || '').trim();
  const baseSha = String(job.baseSha || '').trim();

  if (!proposedSha) {
    throw new Error('Thiếu mã phiên bản đã duyệt.');
  }

  try {
    runCmd('git', ['config', 'user.name', 'KTN Release Bot']);
    runCmd('git', ['config', 'user.email', 'watchdog@khongtunhi.com']);

    let deploySha = proposedSha;
    let changedFiles = [];

    if (branch !== 'main' && branch !== 'master') {
      runCmd('git', ['fetch', 'origin', 'main', branch]);
      const branchHeadSha = runCmd('git', ['rev-parse', `origin/${branch}`]).trim();
      if (branchHeadSha !== proposedSha) {
        throw new Error('Mã bản nháp trên nhánh đã thay đổi so với bản bạn vừa duyệt — dừng cập nhật để bảo vệ web.');
      }
      const preMainSha = runCmd('git', ['rev-parse', 'origin/main']).trim();
      runCmd('git', ['checkout', 'main']);
      runCmd('git', ['reset', '--hard', 'origin/main']);
      runCmd('git', ['merge', '--no-edit', proposedSha]);
      deploySha = runCmd('git', ['rev-parse', 'HEAD']).trim();
      changedFiles = runCmd('git', ['diff', '--name-only', preMainSha, deploySha])
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    } else {
      runCmd('git', ['fetch', 'origin', 'main']);
      const isAncestor = runCmdCapture('git', ['merge-base', '--is-ancestor', proposedSha, 'origin/main']);
      if (!isAncestor.ok) {
        throw new Error('Phiên bản đã duyệt không còn nằm trên nhánh chính — dừng phát hành để kiểm tra lại.');
      }
      runCmd('git', ['checkout', proposedSha]);
      if (baseSha && baseSha !== proposedSha && !runCmdCapture('git', ['cat-file', '-e', `${baseSha}^{commit}`]).ok) {
        runCmdCapture('git', ['fetch', '--depth=200', 'origin', baseSha]);
      }
      const hasValidBase =
        Boolean(baseSha) &&
        baseSha !== proposedSha &&
        runCmdCapture('git', ['cat-file', '-e', `${baseSha}^{commit}`]).ok;
      const diffRange = hasValidBase ? `${baseSha}..${proposedSha}` : `${proposedSha}~1..${proposedSha}`;
      const diffRes = runCmdCapture('git', ['diff', '--name-only', diffRange]);
      changedFiles = diffRes.ok
        ? diffRes.output
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    }

    const workerCheck = runCmdCapture('npm', ['run', 'check:worker']);
    if (!workerCheck.ok) {
      throw new Error('Lỗi kiểm tra cú pháp máy chủ trước khi đưa lên web');
    }
    const secCheck = runCmdCapture('npm', ['run', 'check:security']);
    if (!secCheck.ok) {
      throw new Error('Lỗi cổng an toàn bảo mật trước khi đưa lên web');
    }

    const needsWebBuild = changedFiles.some((f) => f.startsWith('apps/ktn-web-v2/'));
    const needsWorkerDeploy =
      changedFiles.some(
        (f) =>
          /^[^/]+\.mjs$/.test(f) ||
          f.startsWith('scripts/') ||
          f === 'cloudflare-worker-sw-proxy.js' ||
          f === 'wrangler.toml' ||
          f === 'sw.js'
      ) || !needsWebBuild;

    if (needsWorkerDeploy && !String(process.env.CLOUDFLARE_API_TOKEN || '').trim()) {
      throw new Error('Thiếu khóa triển khai Cloudflare Worker trên máy phát hành từ xa — dừng trước khi gộp nhánh.');
    }
    if (needsWebBuild && !String(process.env.IZTEACH_ADMIN_PASSWORD || '').trim()) {
      throw new Error('Thiếu khóa quản trị trang giao diện trên máy phát hành từ xa — dừng trước khi gộp nhánh.');
    }

    const fcRes = runCmdCapture('npm', ['run', 'verify:flashcards']);
    if (!fcRes.ok) {
      throw new Error('Lỗi kiểm tra toàn vẹn bộ 605 thẻ từ trước khi đưa lên web');
    }

    if (needsWebBuild) {
      console.log('[Release] Installing Web V2 deps, typechecking & building...');
      runCmd('npm', ['--prefix', 'apps/ktn-web-v2', 'ci'], { timeoutMs: 300_000 });
      const tcRes = runCmdCapture('npm', ['run', 'typecheck'], { timeoutMs: 240_000 });
      if (!tcRes.ok) {
        throw new Error('Lỗi kiểm tra kiểu dữ liệu giao diện trước khi đưa lên web');
      }
      runCmd('npm', ['run', 'build'], { timeoutMs: 300_000 });
    }

    if (branch !== 'main' && branch !== 'master') {
      runCmd('git', ['push', 'origin', 'main']);
      runCmdCapture('git', ['push', 'origin', '--delete', branch]);
    }

    const wranglerTomlText = fs.existsSync(path.join(ROOT_DIR, 'wrangler.toml'))
      ? fs.readFileSync(path.join(ROOT_DIR, 'wrangler.toml'), 'utf8')
      : '';
    const hasActiveR2Binding = /^\s*\[\[r2_buckets\]\]/m.test(wranglerTomlText);
    if (hasActiveR2Binding && process.env.CLOUDFLARE_API_TOKEN && (needsWorkerDeploy || needsWebBuild)) {
      console.log('[Release] Ensuring Cloudflare R2 bucket ktn-media & lifecycle rules (7d/45d/180d)...');
      runCmd('node', ['scripts/setup-ktn-r2-bucket.mjs', '--live'], { timeoutMs: 120_000 });
    }

    if (needsWorkerDeploy) {
      console.log('[Release] Deploying Cloudflare Worker [LIVE] (activates media & release-asset routes before Web V2 deploy)...');
      runCmd('npx', ['--yes', 'wrangler', 'deploy'], { timeoutMs: 240_000 });
      if (needsWebBuild) {
        console.log('[Release] Waiting 6s for Cloudflare Edge Worker propagation...');
        await new Promise((r) => setTimeout(r, 6000));
      }
    }

    if (needsWebBuild) {
      console.log('[Release] Deploying Web V2 static bundle (izTeach S3 with automatic Worker/Supabase/R2 fallback) [LIVE]...');
      runCmd(
        'node',
        ['deploy_ktn_react_v2_izteach.cjs', '--live', '--allow-prod-page-overwrite', `--tag=release-${jobId}`],
        {
          timeoutMs: 600_000,
          env: { ...process.env, KTN_ALLOW_PROD_CUSTOM_PAGE_OVERWRITE: 'true' },
        }
      );
    }

    await callWatchdogApi('/api/ktn/watchdog/autofix-callback', {
      jobId,
      event: 'deployed',
      deployedCommit: deploySha,
      changedFiles,
    });
    console.log(`[Release] Deployed commit ${deploySha} live!`);
  } catch (err) {
    const detail =
      (err?.stderr ? String(err.stderr).trim() : '') ||
      err?.message ||
      'Không thể đưa bản cập nhật lên web thật.';
    await callWatchdogApi('/api/ktn/watchdog/autofix-callback', {
      jobId,
      event: 'deploy_failed',
      errorReason: redactSecrets(detail),
    });
    throw err;
  }
}

async function main() {
  const { mode, jobId } = parseArgs(process.argv);
  if (!jobId || mode !== 'deploy') {
    throw new Error('Usage: run-watchdog-autofix.mjs --mode=deploy --job-id=<id>');
  }
  if (!AUTOFIX_SECRET) {
    throw new Error('Missing KTN_AUTOFIX_SECRET');
  }
  await handleDeploy(jobId);
}

main().catch((err) => {
  console.error('[Release Fatal]', redactSecrets(err?.message || String(err)));
  process.exit(1);
});

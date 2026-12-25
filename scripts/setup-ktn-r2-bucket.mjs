#!/usr/bin/env node
/**
 * scripts/setup-ktn-r2-bucket.mjs
 *
 * Provision Cloudflare R2 bucket `ktn-media` and configure 3 automatic lifecycle expiration rules:
 *   - chat/           -> delete objects after 7 days
 *   - session-proofs/ -> delete objects after 45 days (minimum for academic audit)
 *   - forum/          -> delete objects after 180 days
 *   - homeworks/      -> delete objects after 180 days
 *
 * Safe by default: runs in --dry-run mode unless --live is explicitly passed.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const IS_LIVE = process.argv.includes('--live');
const BUCKET_NAME = 'ktn-media';
const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || '34da2da794b0aa136ff14eee2bb4d6c9';

const LIFECYCLE_RULES = [
  {
    id: 'expire-chat-media-7d',
    enabled: true,
    conditions: { prefix: 'chat/' },
    deleteObjectsTransition: {
      condition: { maxAge: 7 * 86400, type: 'Age' },
    },
  },
  {
    id: 'expire-session-proofs-365d',
    enabled: true,
    conditions: { prefix: 'session-proofs/' },
    deleteObjectsTransition: {
      condition: { maxAge: 365 * 86400, type: 'Age' },
    },
  },
  {
    id: 'expire-forum-media-180d',
    enabled: true,
    conditions: { prefix: 'forum/' },
    deleteObjectsTransition: {
      condition: { maxAge: 180 * 86400, type: 'Age' },
    },
  },
  {
    id: 'expire-homework-media-180d',
    enabled: true,
    conditions: { prefix: 'homeworks/' },
    deleteObjectsTransition: {
      condition: { maxAge: 180 * 86400, type: 'Age' },
    },
  },
];

function loadCfToken() {
  const envPath = path.join(ROOT, '.env');
  const vars = {};
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/);
      if (m) vars[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  return process.env.CLOUDFLARE_API_TOKEN || vars.CLOUDFLARE_API_TOKEN || '';
}

async function main() {
  console.log(`[R2 Setup] Mode: ${IS_LIVE ? 'LIVE PROVISIONING' : 'DRY-RUN (pass --live to execute)'}`);
  console.log(`[R2 Setup] Target bucket: ${BUCKET_NAME} (account: ${ACCOUNT_ID})`);
  console.log('[R2 Setup] Planned Lifecycle Rules:', JSON.stringify(LIFECYCLE_RULES, null, 2));

  if (!IS_LIVE) {
    return;
  }

  const cfToken = loadCfToken();
  if (!cfToken) {
    throw new Error('Missing CLOUDFLARE_API_TOKEN in environment or .env');
  }

  // 1. Check bucket list / create bucket idempotently via Cloudflare API
  const listRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/r2/buckets`, {
    headers: { Authorization: `Bearer ${cfToken}` },
  });
  const listJson = await listRes.json();
  if (!listRes.ok || !listJson.success) {
    const errMsg = listJson?.errors?.map((e) => `[${e.code}] ${e.message}`).join('; ') || `HTTP ${listRes.status}`;
    throw new Error(`Cloudflare R2 API unavailable (${errMsg}). Enable R2 on Cloudflare Dashboard first.`);
  }

  const buckets = Array.isArray(listJson.result?.buckets) ? listJson.result.buckets : [];
  const exists = buckets.some((b) => b?.name === BUCKET_NAME);
  if (!exists) {
    const createRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/r2/buckets`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: BUCKET_NAME }),
    });
    const createJson = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !createJson.success) {
      const errMsg = createJson?.errors?.map((e) => `[${e.code}] ${e.message}`).join('; ') || `HTTP ${createRes.status}`;
      throw new Error(`Failed to create R2 bucket ${BUCKET_NAME}: ${errMsg}`);
    }
    console.log(`[R2 Setup] Created bucket ${BUCKET_NAME}`);
  } else {
    console.log(`[R2 Setup] Bucket ${BUCKET_NAME} already exists`);
  }

  // 2. Apply lifecycle rules via Cloudflare R2 API
  const lcRes = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/r2/buckets/${BUCKET_NAME}/lifecycle`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${cfToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ rules: LIFECYCLE_RULES }),
    }
  );
  const lcJson = await lcRes.json();
  if (!lcRes.ok || !lcJson.success) {
    throw new Error(`Failed to set R2 lifecycle rules: ${JSON.stringify(lcJson.errors || lcJson)}`);
  }
  console.log(`[R2 Setup] Configured ${LIFECYCLE_RULES.length} lifecycle rules on ${BUCKET_NAME} successfully!`);
}

main().catch((err) => {
  console.error('[R2 Setup] Error:', err.message || err);
  process.exit(1);
});

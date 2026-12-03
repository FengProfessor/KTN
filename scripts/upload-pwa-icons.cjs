#!/usr/bin/env node
/**
 * Upload 5 KTN PWA PNG icons to izTeach S3 / CloudFront CDN and verify HTTP 200,
 * `image/png` Content-Type, byte size, and SHA-256 readback.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');

try {
  const envFile = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.+)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  }
} catch (_) {}

const VENDOR_ID = (process.env.IZTEACH_VENDOR_ID || '3529cd2b-7af6-4fda-887c-392a79393d6a').trim();
const CLOUDFRONT_ORIGIN = (process.env.IZTEACH_CLOUDFRONT_ORIGIN || 'https://d21acfi38wn3iy.cloudfront.net').replace(/\/+$/, '');
const IZTEACH_API_BASE = (process.env.IZTEACH_API_BASE || 'https://xx7swzlhyl.execute-api.ap-southeast-1.amazonaws.com/prod').replace(/\/+$/, '');
const IZTEACH_AUTH_API_BASE = (process.env.IZTEACH_AUTH_API_BASE || 'https://gcnj5paf1j.execute-api.ap-southeast-1.amazonaws.com/prod').replace(/\/+$/, '');
const ICONS_DIR = path.join(ROOT_DIR, 'apps', 'ktn-web-v2', 'public', 'icons');

const ICON_FILES = [
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon-180.png',
  'badge-96-mono.png',
];

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function fetchWithRetry(url, init = {}, maxAttempts = 4) {
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, init);
      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastError || new Error('fetchWithRetry failed');
}

async function resolveIzTeachAdminToken() {
  const existing = String(process.env.IZTEACH_ADMIN_TOKEN || '').trim();
  if (existing && existing.split('.').length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(existing.split('.')[1], 'base64url').toString('utf8'));
      if (!payload.exp || payload.exp * 1000 > Date.now() + 60000) {
        return existing;
      }
    } catch (_) {}
  }
  const email = String(process.env.IZTEACH_ADMIN_EMAIL || 'hocvienkhongtunhi123@gmail.com').trim();
  const password = String(process.env.IZTEACH_ADMIN_PASSWORD || '').trim();
  if (!password) {
    if (existing) return existing;
    throw new Error('Missing IZTEACH_ADMIN_TOKEN and IZTEACH_ADMIN_PASSWORD in environment.');
  }
  const res = await fetchWithRetry(`${IZTEACH_AUTH_API_BASE}/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: Buffer.from(password).toString('base64'),
      vendorId: VENDOR_ID,
    }),
  });
  const data = await res.json().catch(() => null);
  const token = data?.accessToken || data?.token || '';
  if (!res.ok || !token) {
    throw new Error(`Failed to mint izTeach Admin token via /signin (HTTP ${res.status}).`);
  }
  return token;
}

async function getSignedUrl(token, s3Key, mimeType) {
  const signEndpoint = `${IZTEACH_API_BASE}/resource/signed-url?key=${encodeURIComponent(
    s3Key
  )}&contentType=${encodeURIComponent(mimeType)}`;
  const res = await fetchWithRetry(signEndpoint, { headers: { Authorization: token } });
  if (!res.ok) throw new Error(`Signed URL request failed for ${s3Key}: HTTP ${res.status}`);
  const data = await res.json();
  return typeof data === 'string'
    ? data
    : data.url || data.signedUrl || data.data?.url || data.data;
}

async function main() {
  const token = await resolveIzTeachAdminToken();
  const results = [];

  for (const fileName of ICON_FILES) {
    const filePath = path.join(ICONS_DIR, fileName);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing local icon file: ${filePath}`);
    }
    const buf = fs.readFileSync(filePath);
    const localSha256 = sha256Hex(buf);
    const s3Key = `resource/documents/${VENDOR_ID}/ktn-pwa-icons/${fileName}`;
    const cdnUrl = `${CLOUDFRONT_ORIGIN}/${s3Key}`;
    const mimeType = 'image/png';

    const signedUrl = await getSignedUrl(token, s3Key, mimeType);
    const putRes = await fetchWithRetry(signedUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
        'Content-Length': String(buf.length),
      },
      body: buf,
    });
    if (!putRes.ok) {
      throw new Error(`S3 PUT failed for ${fileName}: HTTP ${putRes.status}`);
    }

    const readRes = await fetchWithRetry(cdnUrl, {
      method: 'GET',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!readRes.ok) {
      throw new Error(`CDN readback failed for ${cdnUrl}: HTTP ${readRes.status}`);
    }
    const contentType = String(readRes.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('image/png')) {
      throw new Error(`CDN MIME mismatch for ${fileName}: got ${contentType}`);
    }
    const remoteBuf = Buffer.from(await readRes.arrayBuffer());
    const remoteSha256 = sha256Hex(remoteBuf);
    if (remoteBuf.length !== buf.length || remoteSha256 !== localSha256) {
      throw new Error(
        `CDN verify mismatch for ${fileName}: bytes ${remoteBuf.length}/${buf.length}, sha ${remoteSha256}/${localSha256}`
      );
    }

    results.push({
      fileName,
      bytes: buf.length,
      sha256: localSha256,
      cdnUrl,
      status: readRes.status,
      contentType,
    });
  }

  console.log(JSON.stringify({ ok: true, count: results.length, icons: results }, null, 2));
}

main().catch((err) => {
  console.error('[upload-pwa-icons] FAILED:', err?.message || err);
  process.exit(1);
});

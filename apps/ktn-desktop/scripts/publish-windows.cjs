const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(ROOT, '../..');
const ENV_PATH = path.join(REPO_ROOT, '.env');
const PKG_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const APP_VERSION = String(PKG_JSON.version || '1.0.1').trim();
const INSTALLER_FILENAME = `KhongTuNhi-Setup-${APP_VERSION}.exe`;
const SETUP_EXE_PATH = path.join(ROOT, 'dist', INSTALLER_FILENAME);

const DEFAULT_VENDOR_ID = '3529cd2b-7af6-4fda-887c-392a79393d6a';
const DEFAULT_ADMIN_EMAIL = 'hocvienkhongtunhi123@gmail.com';
const IZTEACH_AUTH_API_BASE = 'https://gcnj5paf1j.execute-api.ap-southeast-1.amazonaws.com/prod';
const IZTEACH_API_BASE = 'https://xx7swzlhyl.execute-api.ap-southeast-1.amazonaws.com/prod';
const CLOUDFRONT_ORIGIN = 'https://d21acfi38wn3iy.cloudfront.net';

function loadDotEnv() {
  if (!fs.existsSync(ENV_PATH)) return;
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.+)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].trim();
    }
  }
}

async function main() {
  loadDotEnv();
  const vendorId = String(process.env.IZTEACH_VENDOR_ID || DEFAULT_VENDOR_ID).trim();
  const adminEmail = String(process.env.IZTEACH_ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim();
  const adminPassword = String(process.env.IZTEACH_ADMIN_PASSWORD || '').trim();
  if (!adminPassword) {
    throw new Error('Missing IZTEACH_ADMIN_PASSWORD in .env or environment.');
  }
  if (!fs.existsSync(SETUP_EXE_PATH)) {
    throw new Error(`Missing installer file: ${SETUP_EXE_PATH}. Run 'npm run dist:win' first.`);
  }

  const stat = fs.statSync(SETUP_EXE_PATH);
  const s3Key = `resource/documents/${vendorId}/ktn-desktop/${INSTALLER_FILENAME}`;
  const cdnUrl = `${CLOUDFRONT_ORIGIN}/${s3Key}`;
  const contentType = 'application/octet-stream';

  console.log(`[KTN-DESKTOP-PUBLISH] Authenticating with izTeach (${adminEmail})...`);
  const signInRes = await fetch(`${IZTEACH_AUTH_API_BASE}/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: adminEmail,
      password: Buffer.from(adminPassword).toString('base64'),
      vendorId
    })
  });
  const signInData = await signInRes.json().catch(() => null);
  const token = signInData?.accessToken || signInData?.token || '';
  if (!signInRes.ok || !token) {
    throw new Error(`izTeach signin failed: HTTP ${signInRes.status}`);
  }

  console.log(`[KTN-DESKTOP-PUBLISH] Requesting signed PUT URL for ${s3Key} (${stat.size} bytes)...`);
  const signUrlRes = await fetch(
    `${IZTEACH_API_BASE}/resource/signed-url?key=${encodeURIComponent(s3Key)}&contentType=${encodeURIComponent(contentType)}`,
    { headers: { Authorization: token } }
  );
  if (!signUrlRes.ok) {
    const errText = await signUrlRes.text().catch(() => '');
    throw new Error(`Signed URL failed: HTTP ${signUrlRes.status} ${errText}`);
  }
  const signUrlData = await signUrlRes.json();
  const presignedUrl =
    typeof signUrlData === 'string'
      ? signUrlData
      : signUrlData?.url || signUrlData?.signedUrl || signUrlData?.data?.url || signUrlData?.data || '';
  if (!presignedUrl) {
    throw new Error('Signed URL response did not contain a presigned URL.');
  }

  console.log('[KTN-DESKTOP-PUBLISH] Uploading installer binary to S3...');
  const stream = fs.createReadStream(SETUP_EXE_PATH);
  const putRes = await fetch(presignedUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(stat.size)
    },
    body: stream,
    duplex: 'half'
  });
  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => '');
    throw new Error(`S3 PUT failed: HTTP ${putRes.status} ${errText}`);
  }

  console.log(`[KTN-DESKTOP-PUBLISH] Verifying HEAD ${cdnUrl}...`);
  const headRes = await fetch(cdnUrl, {
    method: 'HEAD',
    headers: { 'Cache-Control': 'no-cache' }
  });
  const remoteSize = Number(headRes.headers.get('content-length') || '0');
  if (!headRes.ok || remoteSize !== stat.size) {
    throw new Error(
      `CloudFront verification failed: status=${headRes.status}, expectedSize=${stat.size}, actualSize=${remoteSize}`
    );
  }

  console.log(`[KTN-DESKTOP-PUBLISH] ✅ Uploaded & verified: ${cdnUrl} (${remoteSize} bytes)`);
}

main().catch((err) => {
  console.error('[KTN-DESKTOP-PUBLISH] ❌ ERROR:', err.message);
  process.exit(1);
});

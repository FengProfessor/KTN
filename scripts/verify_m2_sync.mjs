import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  const env = {};
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx > 0) {
        env[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
      }
    }
  }
  return env;
}

const env = loadEnv();
const API_BASE = 'https://khongtunhi.com';
const sbUrl = env.SUPABASE_URL;
const sbKey = env.SUPABASE_SERVICE_ROLE_KEY;

async function runVerification() {
  console.log('='.repeat(70));
  console.log('=== MILESTONE 2 (R2) VERIFICATION SUITE ===');
  console.log('='.repeat(70));

  // 1. API sync-status
  console.log('\n--- 1. API sync-status Verification ---');
  const adminPassword = process.env.KTN_ADMIN_PASSWORD || env.KTN_STAFF_AND_TEST_PASSWORD;
  if (!adminPassword) {
    throw new Error('Missing KTN_ADMIN_PASSWORD or KTN_STAFF_AND_TEST_PASSWORD in env/.env');
  }
  const loginRes = await fetch(`${API_BASE}/api/ktn/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'quanly@khongtunhi.com', password: adminPassword })
  });
  const login = await loginRes.json();
  const token = login.token || login.accessToken;
  const statusRes = await fetch(`${API_BASE}/api/ktn/admin/sync-status`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const status = await statusRes.json();
  console.log('Summary:', JSON.stringify(status.summary, null, 2));
  console.log(`Drift items count: ${status.driftItems?.length || 0}`);

  const c1 = status.summary.totalStudents === 1364;
  const c2 = status.summary.healthyCount === 1364;
  const c3 = status.summary.needsResyncCount === 0;
  const c4 = status.summary.manualReviewCount === 0;
  const c5 = (status.driftItems?.length || 0) === 0;
  console.log(`Check 1 (totalStudents === 1364): ${c1 ? 'PASS' : 'FAIL'}`);
  console.log(`Check 2 (healthyCount === 1364): ${c2 ? 'PASS' : 'FAIL'}`);
  console.log(`Check 3 (needsResyncCount === 0): ${c3 ? 'PASS' : 'FAIL'}`);
  console.log(`Check 4 (manualReviewCount === 0): ${c4 ? 'PASS' : 'FAIL'}`);
  console.log(`Check 5 (driftItems.length === 0): ${c5 ? 'PASS' : 'FAIL'}`);

  // 2. Supabase DB Direct Check
  console.log('\n--- 2. Supabase DB Direct Check ---');
  const nullCogRes = await fetch(`${sbUrl}/rest/v1/ktn_students?cognito_user_id=is.null&select=code,email,name`, {
    headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` }
  });
  const nullCog = await nullCogRes.json();
  console.log(`Students with cognito_user_id IS NULL: ${nullCog.length}`);
  const c6 = nullCog.length === 0;
  console.log(`Check 6 (0 records with cognito_user_id IS NULL): ${c6 ? 'PASS' : 'FAIL'}`);

  // 3. Profile Preservation Check
  console.log('\n--- 3. Profile Preservation Spot Check (10 Students) ---');
  const sampleCodes = ['20260001', '20260010', '20260050', '20260094', '20260100', '20260150', '20260200', '20260250', '20260300', '20260303'];
  let allProfilesPreserved = true;
  for (const c of sampleCodes) {
    const sRes = await fetch(`${sbUrl}/rest/v1/ktn_students?code=eq.${c}&select=code,email,name,phone,parent_name,class_code,cognito_user_id,izteach_student_id,has_live_class,updated_at`, {
      headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` }
    });
    const sData = await sRes.json();
    if (!Array.isArray(sData)) {
      console.error(`Error querying ${c}: HTTP ${sRes.status}`, sData);
      allProfilesPreserved = false;
      continue;
    }
    const st = sData[0];
    const valid = st && st.name && st.class_code && st.cognito_user_id && st.izteach_student_id;
    if (!valid) allProfilesPreserved = false;
    console.log(`  [${st?.code}] ${st?.name} | Phone: ${st?.phone} | Parent: ${st?.parent_name} | Class: ${st?.class_code} | Cognito: ${st?.cognito_user_id} | izTeach ID: ${st?.izteach_student_id}`);
  }
  console.log(`Check 7 (100% Profile Preservation & Valid IDs): ${allProfilesPreserved ? 'PASS' : 'FAIL'}`);

  // 4. Student Login Smoke Test
  console.log('\n--- 4. Student Login Smoke Test (5 Randomized Students) ---');
  const testEmails = [
    '20260001@khongtunhi.com',
    '20260055@khongtunhi.com',
    '20260111@khongtunhi.com',
    '20260222@khongtunhi.com',
    '20260303@khongtunhi.com'
  ];
  let allLoginsPassed = true;
  for (const email of testEmails) {
    const lRes = await fetch(`${API_BASE}/api/ktn/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: '12345678' })
    });
    const lData = await lRes.json();
    const ok = lRes.status === 200 && lData.ok === true && lData.user?.email === email && lData.token;
    if (!ok) allLoginsPassed = false;
    console.log(`  Login ${email} -> HTTP ${lRes.status} | OK: ${lData.ok} | Name: ${lData.user?.name} | Cognito UUID: ${lData.user?.id} | Token: ${lData.token ? 'YES' : 'NO'}`);
  }
  console.log(`Check 8 (Login Smoke Tests all pass): ${allLoginsPassed ? 'PASS' : 'FAIL'}`);

  console.log('\n' + '='.repeat(70));
  const overallPass = c1 && c2 && c3 && c4 && c5 && c6 && allProfilesPreserved && allLoginsPassed;
  console.log(`OVERALL VERIFICATION RESULT: ${overallPass ? 'ALL CHECKS PASSED (100% SUCCESS)' : 'FAILED'}`);
  console.log('='.repeat(70));
}

runVerification().catch(console.error);

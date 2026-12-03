/**
 * Batch Provision Runner: 16 Cultural Students (20260304 - 20260319)
 * Milestone 4 Phase 2 Hardening
 *
 * Requirements:
 * - Pool concurrency: 3-4 workers
 * - Inter-request delay: 150ms
 * - Retry on transient errors: 3 attempts with exponential backoff
 * - Endpoint: POST /api/ktn/admin/sync-retry
 * - Target: 16 cultural students with cognito_user_id IS NULL
 * - Post-condition: GET /api/ktn/admin/sync-status returns 0 drift across all 1,380 students
 */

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
        const k = trimmed.slice(0, eqIdx).trim();
        const v = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
        env[k] = v;
      }
    }
  }
  return env;
}

const env = loadEnv();
const API_BASE = process.env.KTN_API_BASE || 'https://khongtunhi.com';
const ADMIN_EMAIL = process.env.KTN_ADMIN_EMAIL || 'quanly@khongtunhi.com';
const ADMIN_PASSWORD = process.env.KTN_ADMIN_PASSWORD || env.KTN_STAFF_AND_TEST_PASSWORD;
if (!ADMIN_PASSWORD) {
  throw new Error('Missing KTN_ADMIN_PASSWORD or KTN_STAFF_AND_TEST_PASSWORD in env/.env');
}
const CONCURRENCY = 3;
const INTER_REQUEST_DELAY_MS = 150;
const MAX_RETRIES = 3;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getAdminToken() {
  console.log(`[CulturalSync] Đăng nhập quản trị viên (${ADMIN_EMAIL}) tại ${API_BASE}...`);
  const res = await fetch(`${API_BASE}/api/ktn/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
  });

  if (!res.ok) {
    throw new Error(`Đăng nhập quản trị thất bại: HTTP ${res.status}`);
  }

  const data = await res.json();
  const token = data.token || data.accessToken;
  if (!token) {
    throw new Error('Không nhận được token xác thực từ KTN auth endpoint');
  }
  console.log(`[CulturalSync] Xác thực thành công. Token acquired.`);
  return token;
}

async function fetchSyncStatus(token) {
  const res = await fetch(`${API_BASE}/api/ktn/admin/sync-status`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    throw new Error(`Tra cứu trạng thái đối soát thất bại: HTTP ${res.status}`);
  }
  return res.json();
}

async function syncSingleStudent(token, item, attempt = 1) {
  const email = item.studentEmail || item.email || item.entityKey;
  const classCode = item.classCode || item.class_code || null;
  const initialPassword = '12345678';

  try {
    const res = await fetch(`${API_BASE}/api/ktn/admin/sync-retry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        type: 'student_provision',
        email,
        classCode,
        courseIds: [],
        initialPassword
      })
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.ok) {
      const errorMsg = data.message || data.error || `HTTP ${res.status}`;
      if (attempt < MAX_RETRIES && (res.status === 429 || res.status >= 500 || data.retryable)) {
        const backoffMs = attempt * 1000;
        console.warn(`[CulturalSync] [Retry ${attempt}/${MAX_RETRIES}] ${email} thất bại (${errorMsg}), thử lại sau ${backoffMs}ms...`);
        await sleep(backoffMs);
        return syncSingleStudent(token, item, attempt + 1);
      }
      return {
        ok: false,
        email,
        error: errorMsg,
        httpStatus: res.status
      };
    }

    return {
      ok: true,
      email,
      cognitoUserId: data.cognitoUserId || data.student?.cognito_user_id,
      izteachStudentId: data.izteachStudentId || data.student?.izteach_student_id,
      classCode: data.classCode || data.student?.class_code,
      name: data.student?.name,
      phone: data.student?.phone,
      initialPassword: data.initialPassword
    };
  } catch (err) {
    if (attempt < MAX_RETRIES) {
      const backoffMs = attempt * 1000;
      console.warn(`[CulturalSync] [Retry ${attempt}/${MAX_RETRIES}] ${email} lỗi mạng (${err.message}), thử lại sau ${backoffMs}ms...`);
      await sleep(backoffMs);
      return syncSingleStudent(token, item, attempt + 1);
    }
    return {
      ok: false,
      email,
      error: err.message
    };
  }
}

async function runCulturalBatchSync() {
  const startTime = Date.now();
  console.log('='.repeat(70));
  console.log('=== KTN BATCH PROVISION RUNNER: 16 HỌC SINH MÔN VĂN HÓA ===');
  console.log('='.repeat(70));

  let token = await getAdminToken();

  console.log('[CulturalSync] Tra cứu danh sách học sinh cần đồng bộ...');
  const initialStatus = await fetchSyncStatus(token);
  console.log('[CulturalSync] Trạng thái ban đầu:');
  console.log(`  - Tổng số học sinh: ${initialStatus.summary.totalStudents}`);
  console.log(`  - Đã đồng bộ (healthy): ${initialStatus.summary.healthyCount}`);
  console.log(`  - Chờ đồng bộ (needsResync): ${initialStatus.summary.needsResyncCount}`);
  console.log(`  - Cần kiểm tra (manualReview): ${initialStatus.summary.manualReviewCount}`);

  const pendingItems = (initialStatus.driftItems || []).filter(
    (d) => d.driftCode === 'A01_SUPABASE_WITHOUT_COGNITO' || d.severity === 'needs_resync'
  );

  console.log(`[CulturalSync] Số lượng học sinh cần cấp tài khoản: ${pendingItems.length}`);
  if (pendingItems.length === 0) {
    console.log('[CulturalSync] Không có học sinh nào ở trạng thái chờ đồng bộ. Tất cả đã hoàn tất!');
    return;
  }

  const results = {
    success: [],
    failed: []
  };

  let currentIndex = 0;
  const total = pendingItems.length;

  async function worker(workerId) {
    while (currentIndex < total) {
      const index = currentIndex++;
      const item = pendingItems[index];
      const email = item.studentEmail || item.email || item.entityKey;

      await sleep(INTER_REQUEST_DELAY_MS);

      const res = await syncSingleStudent(token, item);
      if (res.ok) {
        results.success.push(res);
        console.log(`[Worker ${workerId}] [${results.success.length + results.failed.length}/${total}] SUCCESS: ${email} -> Cognito: ${res.cognitoUserId}`);
      } else {
        results.failed.push(res);
        console.error(`[Worker ${workerId}] [${results.success.length + results.failed.length}/${total}] FAILED: ${email} -> ${res.error}`);
      }
    }
  }

  console.log(`[CulturalSync] Bắt đầu xử lý với Concurrency Pool = ${CONCURRENCY}, Rate Limit Delay = ${INTER_REQUEST_DELAY_MS}ms...`);
  const workers = Array.from({ length: CONCURRENCY }, (_, i) => worker(i + 1));
  await Promise.all(workers);

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('='.repeat(70));
  console.log(`[CulturalSync] Hoàn thành đợt xử lý sau ${durationSec}s`);
  console.log(`  - Thành công: ${results.success.length}/${total}`);
  console.log(`  - Thất bại: ${results.failed.length}/${total}`);

  // Re-check sync status
  console.log('\n[CulturalSync] Kiểm tra lại đối soát sau đồng bộ...');
  const finalStatus = await fetchSyncStatus(token);
  console.log('[CulturalSync] Trạng thái sau đồng bộ:');
  console.log(`  - Tổng số học sinh: ${finalStatus.summary.totalStudents}`);
  console.log(`  - Đã đồng bộ (healthy): ${finalStatus.summary.healthyCount}`);
  console.log(`  - Chờ đồng bộ (needsResync): ${finalStatus.summary.needsResyncCount}`);
  console.log(`  - Cần kiểm tra (manualReview): ${finalStatus.summary.manualReviewCount}`);
  console.log(`  - Tổng độ lệch (driftTotal): ${finalStatus.summary.driftTotal}`);
  console.log(`  - Số lượng drift còn lại: ${finalStatus.driftItems?.length || 0}`);

  // Save report log
  const logDir = path.join(ROOT_DIR, 'reports');
  if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, 'sync_16_cultural_students_execution_log.json');
  fs.writeFileSync(
    logFile,
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        durationSeconds: durationSec,
        initialSummary: initialStatus.summary,
        finalSummary: finalStatus.summary,
        successCount: results.success.length,
        failedCount: results.failed.length,
        results
      },
      null,
      2
    )
  );
  console.log(`[CulturalSync] Đã lưu log chi tiết vào: ${logFile}`);

  if (finalStatus.summary.healthyCount === 1380 && finalStatus.summary.needsResyncCount === 0 && finalStatus.summary.driftTotal === 0) {
    console.log('\n🎉 ZERO DRIFT ACHIEVED: 1,380/1,380 students healthy with active Cognito IDs!');
  } else {
    console.warn('\n⚠️ WARNING: Drift remaining, check logs.');
  }

  return { results, finalStatus };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCulturalBatchSync().catch((err) => {
    console.error('[CulturalSync] FATAL ERROR:', err);
    process.exit(1);
  });
}

export { runCulturalBatchSync };

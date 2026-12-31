// ============================================================================
// KTN PRIVATE 7-ROLE ERROR WATCHDOG & 1-TAP TELEGRAM BOT WORKER
// Storage: public.ktn_dlp_alerts (service_role RLS locked, zero extra migration)
//   - room_id = 'WATCHDOG_CONFIG' (id = 'WD_CFG_DEFAULT')
//   - room_id = 'WATCHDOG_ERROR_GROUP' (id = 'WD_ERR_<16-hex-fingerprint>')
// ============================================================================

import { renderWatchdogDashboardHtml } from './watchdog-dashboard-page.mjs';

export const WATCHDOG_CONFIG_ID = 'WD_CFG_DEFAULT';
export const WATCHDOG_CONFIG_ROOM = 'WATCHDOG_CONFIG';
export const WATCHDOG_ERROR_ROOM = 'WATCHDOG_ERROR_GROUP';
export const WATCHDOG_AUTOFIX_ROOM = 'WATCHDOG_AUTOFIX';
export const WATCHDOG_PATROL_SNAPSHOT_ID = 'WD_PATROL_SNAPSHOT';
export const WATCHDOG_COOLDOWN_MS = 20 * 60 * 1000;
export const WATCHDOG_MAX_GROUPS = 200;
export const WATCHDOG_MAX_CRON_ALERT_FLUSH = 4;
export const WATCHDOG_STUCK_DEPLOY_TIMEOUT_MS = 30 * 60 * 1000;
export const WATCHDOG_BARE_START_WINDOW_MS = 90 * 1000;
export const WATCHDOG_LOGIN_MAX_FAILURES = 8;
export const WATCHDOG_LOGIN_WINDOW_MS = 10 * 60 * 1000;
export const WATCHDOG_REQUIRED_CI_CMD =
  'npm run check:worker && npm run check:security && npm run typecheck && npm run test:unit:ci && npm run build && npm run verify:flashcards && npm run verify:migrations && npm run deploy:web:dry';
const ANTIGRAVITY_CLOUD_URL = 'https://antigravity.google.com';

export const WATCHDOG_ROLES = [
  { key: 'guest', label: 'Khách ngoài web' },
  { key: 'student', label: 'Học viên' },
  { key: 'teacher', label: 'Giáo viên' },
  { key: 'advisor', label: 'Tư vấn viên' },
  { key: 'writer', label: 'Biên tập bài viết' },
  { key: 'ops', label: 'Quản lý vận hành' },
  { key: 'senior', label: 'Quản lý cấp cao' },
];

const ROLE_LABEL_MAP = Object.fromEntries(WATCHDOG_ROLES.map((r) => [r.key, r.label]));

const INFRA_LABELS = {
  public_pages: 'Các trang công khai',
  database: 'Cơ sở dữ liệu',
  media_storage: 'Hệ thống bài giảng & Kho tệp',
  ai_payments: 'Trợ lý Tư vấn & Thanh toán',
};

const BOT_UA_RE =
  /Googlebot|bingbot|AhrefsBot|SemrushBot|Bytespider|PetalBot|MJ12bot|DotBot|YandexBot|Applebot|Baiduspider|DuckDuckBot/i;
const NOISE_MSG_RE =
  /ResizeObserver loop|Script error\.?$|chrome-extension:\/\/|moz-extension:\/\/|safari-extension:\/\/|safari-web-extension:\/\/|AbortError|The user aborted a request|Load failed|cancelled|zaloJSV2|WeixinJSBridge|__gCrWeb|__crWeb|webkit\.messageHandlers|instantSearchSDKJSBridge|Java object is gone|messaging\/unsupported-browser|doesn't support the API'?s required to use the Firebase SDK|messaging\/permission-blocked/i;
const HOST_NEXT_SHELL_STACK_RE =
  /\/_next\/static\/chunks\/(?:pages\/_app|framework|main|webpack)-/i;
const KTN_BUNDLE_STACK_RE =
  /cloudfront\.net|ktn-web-v2|ktn-sll|\/api\/ktn\//i;
const HOST_FIREBASE_SW_RE =
  /navigator\.serviceWorker|serviceWorker\.(?:addEventListener|register|ready)|getOrInitializeService|FirebaseError|messaging\//i;
const HOST_UNSUPPORTED_OP_RE =
  /NotSupportedError|The operation is not supported/i;
const WEBKIT_STACKLESS_UNSUPPORTED_OP_RE =
  /^(?:NotSupportedError:\s*)?The operation is not supported\.?(?:\s*\([^)]*\))?$/i;

function isWatchdogNoiseEvent(rawMessage = '', stack = '', context = '') {
  const msg = String(rawMessage || '');
  const stk = String(stack || '');
  const ctx = String(context || '');
  if (/\/api\/ktn\//i.test(`${msg}\n${stk}\n${ctx}`) && /\b(?:TypeError:\s*)?Load failed\b/i.test(msg)) {
    return false;
  }
  if (NOISE_MSG_RE.test(msg) || NOISE_MSG_RE.test(stk)) return true;
  if (
    HOST_NEXT_SHELL_STACK_RE.test(stk) &&
    !KTN_BUNDLE_STACK_RE.test(stk) &&
    (HOST_FIREBASE_SW_RE.test(`${msg}\n${stk}`) || HOST_UNSUPPORTED_OP_RE.test(`${msg}\n${stk}`))
  ) {
    return true;
  }
  if (WEBKIT_STACKLESS_UNSUPPORTED_OP_RE.test(msg.trim()) && !KTN_BUNDLE_STACK_RE.test(stk)) {
    return true;
  }
  return false;
}

export function redactWatchdogDiagnostics(text, maxLen = 500) {
  return String(text || '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/AIza[0-9A-Za-z_-]{8,}/g, '[redacted]')
    .replace(/ya29\.[0-9A-Za-z_.-]{8,}/g, '[redacted]')
    .replace(/1\/\/[0-9A-Za-z_.-]{8,}/g, '[redacted]')
    .replace(/gh[pousr]_[0-9A-Za-z_]{8,}/g, '[redacted]')
    .replace(/sb_(?:secret|publishable)_[0-9A-Za-z_-]{8,}/g, '[redacted]')
    .replace(/\bsbp_[0-9A-Za-z_-]{8,}/g, '[redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, '[redacted]')
    .replace(
      /([?&](?:mt|token|access_token|refresh_token|api_key|apikey|key|secret|sig|signature|password|passcode)=)[^&\s"'#]+/gi,
      '$1[redacted]'
    )
    .replace(
      /("(?:password|passcode|newPasscode|botToken|githubPat|autofixSecret|webhookSecret|secret_token)"\s*:\s*)"[^"]*"/gi,
      '$1"[redacted]"'
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/(?:\+84[\s.-]?|0)[35789]\d(?:[\s.-]?\d){7,8}\b/g, '[SĐT]')
    .replace(/\b0\d{8,10}\b/g, '[SĐT]')
    .trim()
    .slice(0, maxLen);
}

export function normalizeWatchdogEndpointForFingerprint(raw = '') {
  const pathOnly = String(raw || '').trim().split('?')[0];
  if (!pathOnly) return '';
  const trimmed = pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') : pathOnly;
  return trimmed
    .replace(/\/KTNMATCH-[A-Za-z0-9_-]+/gi, '/:id')
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, '/:id')
    .replace(/\/[0-9a-f]{24}(?=\/|$)/gi, '/:id')
    .replace(/\/\d{6,}(?=\/|$)/g, '/:id');
}

const ingestRateBuckets = new Map();
const loginFailureBuckets = new Map();
const isolateFingerprintLocks = new Map();
const recentRequestIdFingerprints = new Map();

function getNowMs(deps) {
  const fn = deps && (typeof deps.nowMs === 'function' ? deps.nowMs : typeof deps.getNowMs === 'function' ? deps.getNowMs : null);
  if (fn) {
    const v = Number(fn());
    if (Number.isFinite(v)) return v;
  }
  return Date.now();
}

function getFetchImpl(deps) {
  if (deps && typeof deps.fetch === 'function') return deps.fetch;
  return globalThis.fetch;
}

function getWatchdogSecret(env) {
  const s =
    String(env?.KTN_SESSION_SECRET || '').trim() ||
    String(env?.IZTEACH_ADMIN_PASSWORD || '').trim() ||
    String(env?.KTN_WATCHDOG_PASSCODE || '').trim();
  return s;
}

function constantTimeEqual(a, b) {
  const s1 = String(a ?? '');
  const s2 = String(b ?? '');
  const len = Math.max(s1.length, s2.length);
  let diff = s1.length ^ s2.length;
  for (let i = 0; i < len; i++) {
    diff |= (i < s1.length ? s1.charCodeAt(i) : 0) ^ (i < s2.length ? s2.charCodeAt(i) : 0);
  }
  return diff === 0;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text || '')));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(secret || '')),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(message || '')));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomAlphaNum(len = 10) {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  const bytes = new Uint8Array(Math.max(4, len));
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % 36];
  }
  return out;
}

function randomSafeNonce(nowMs = Date.now()) {
  return (randomAlphaNum(12) + Number(nowMs).toString(36)).slice(0, 18);
}

function parseCookies(request) {
  const raw = String(request?.headers?.get?.('Cookie') || '');
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function computePasscodeBindingTag(ownerPasscodeHash = '') {
  const h = String(ownerPasscodeHash || '').trim();
  return h ? h.slice(0, 8) : 'init0000';
}

function parseWatchdogTokenMeta(token = '') {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 3) return null;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || !nonce || !sig) return null;
  const v1Match = nonce.match(/^v1_([a-z0-9]{4,12})_([a-z0-9]+)$/i);
  return {
    exp,
    nonce,
    sig,
    passcodeTag: v1Match ? v1Match[1] : '',
  };
}

export async function signWatchdogOwnerToken(env, ttlSeconds = 86400 * 7, nowMs = Date.now(), options = {}) {
  const secret = getWatchdogSecret(env);
  if (!secret) return '';
  const exp = Math.floor(nowMs / 1000) + Math.max(60, Number(ttlSeconds || 3600));
  const bindPasscode = Boolean(options && (options.bindPasscode || typeof options.passcodeHash === 'string'));
  const nonceCore = randomAlphaNum(10);
  const nonce = bindPasscode
    ? `v1_${computePasscodeBindingTag(options.passcodeHash)}_${nonceCore}`
    : nonceCore;
  const body = `${exp}.${nonce}`;
  const sig = await hmacHex(secret, `wd_owner:${body}`);
  return `${body}.${sig.slice(0, 32)}`;
}

export async function verifyWatchdogOwnerToken(env, token, nowMs = Date.now()) {
  const secret = getWatchdogSecret(env);
  const raw = String(token || '').trim();
  if (!secret || !raw) return false;
  const parts = raw.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || !nonce || !sig || exp < Math.floor(nowMs / 1000)) {
    return false;
  }
  const expected = (await hmacHex(secret, `wd_owner:${expStr}.${nonce}`)).slice(0, 32);
  return constantTimeEqual(sig, expected);
}

async function validateWatchdogTokenAgainstConfig(token, config) {
  const meta = parseWatchdogTokenMeta(token);
  if (!meta) return false;
  const revoked = Array.isArray(config?.revokedNonces) ? config.revokedNonces : [];
  if (revoked.includes(meta.nonce)) {
    return false;
  }
  if (config?.ownerPasscodeHash) {
    const expectedTag = computePasscodeBindingTag(config.ownerPasscodeHash);
    if (!meta.passcodeTag || !constantTimeEqual(meta.passcodeTag, expectedTag)) {
      return false;
    }
  } else if (meta.passcodeTag) {
    const expectedTag = computePasscodeBindingTag('');
    if (!constantTimeEqual(meta.passcodeTag, expectedTag)) {
      return false;
    }
  }
  return true;
}

async function isWatchdogAuthorized(request, url, env, deps, options = {}) {
  const nowMs = getNowMs(deps);
  const allowQueryToken = options.allowQueryToken === true;
  let cachedCfg = options.preloadedConfig || null;
  const ensureCfg = async () => {
    if (!cachedCfg) {
      cachedCfg = await loadWatchdogConfig(env, deps).catch(() => ({}));
    }
    return cachedCfg;
  };

  if (allowQueryToken) {
    const queryToken = url?.searchParams?.get('t') || '';
    if (queryToken && (await verifyWatchdogOwnerToken(env, queryToken, nowMs))) {
      const cfg = await ensureCfg();
      if (await validateWatchdogTokenAgainstConfig(queryToken, cfg)) {
        return { authorized: true, via: 'magic_link', token: queryToken, config: cfg };
      }
    }
  }
  const cookies = parseCookies(request);
  if (cookies.ktn_wd_auth && (await verifyWatchdogOwnerToken(env, cookies.ktn_wd_auth, nowMs))) {
    const cfg = await ensureCfg();
    if (await validateWatchdogTokenAgainstConfig(cookies.ktn_wd_auth, cfg)) {
      return { authorized: true, via: 'cookie', token: cookies.ktn_wd_auth, config: cfg };
    }
  }
  const authHeader = String(request?.headers?.get?.('Authorization') || '');
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (await verifyWatchdogOwnerToken(env, bearer, nowMs)) {
      const cfg = await ensureCfg();
      if (await validateWatchdogTokenAgainstConfig(bearer, cfg)) {
        return { authorized: true, via: 'bearer', token: bearer, config: cfg };
      }
    }
  }
  return { authorized: false, via: null, token: '', config: cachedCfg };
}

function getVnTimeParts(nowMs = Date.now()) {
  const d = new Date(nowMs + 7 * 3600 * 1000);
  return {
    dateStr: d.toISOString().slice(0, 10),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    display: `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} ${String(
      d.getUTCDate()
    ).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
  };
}

function sanitizeUiText(text, maxLen = 180) {
  return String(text || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b(?:https?:\/\/\S+|\/api\/\S+)\b/gi, '')
    .replace(/\b0\d{8,10}\b/g, '[SĐT]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function scrubVisibleJargon(text) {
  return String(text || '')
    .replace(/-test\b/gi, '')
    .replace(/\bweb\s*push\b/gi, 'thông báo')
    .replace(/\bwebhook\b/gi, 'cổng nhận tin')
    .replace(/\bcrm\b/gi, 'chăm sóc khách')
    .replace(/\blms\b/gi, 'bài giảng')
    .replace(/\bsku\b/gi, 'mã khóa')
    .replace(/\bjson\b/gi, 'dữ liệu')
    .replace(/\bhttps?\b/gi, 'mạng')
    .replace(/\bapi\b/gi, 'máy chủ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveRoleBucket(input = {}) {
  const rawRole = String(input.role || '').trim().toLowerCase();
  const tier = String(input.adminTier || '').trim().toLowerCase();
  const path = String(input.screenPath || input.endpoint || '').toLowerCase();
  if (rawRole === 'admin') {
    return tier === 'ops' ? 'ops' : 'senior';
  }
  if (['student', 'teacher', 'advisor', 'writer', 'ops', 'senior', 'guest'].includes(rawRole)) {
    return rawRole;
  }
  if (path.includes('/teacher')) return 'teacher';
  if (path.includes('/dang-bai') || path.includes('/viet-bai') || path.includes('/admin/blog')) return 'writer';
  if (path.includes('/admin/consultations') || path.includes('/consultations')) return 'advisor';
  if (path.includes('/admin/')) return 'ops';
  if (path.includes('/learning') || path.includes('/classrooms') || path.includes('/arena')) return 'student';
  return 'guest';
}

export function resolvePlainScreenName(rawPath = '', customLabel = '') {
  const p = String(rawPath || '').split('?')[0].toLowerCase();
  if (customLabel && !/[\/_{}]/.test(customLabel) && customLabel.length <= 60) {
    return scrubVisibleJargon(sanitizeUiText(customLabel, 60)) || 'Trang web Khổng Tử Nhí';
  }
  if (p === '/' || p === '/home' || p === '/en') return 'Trang chủ';
  if (p.includes('/tu-van') || p.includes('/consultations') || p.includes('/leads')) return 'Trang Tư vấn';
  if (p.includes('/gia-su') || p.includes('/recruitment')) return 'Trang Gia sư & Tuyển dụng';
  if (p.includes('/blog') || p.includes('/cam-nang') || p.includes('/admin/blog')) return 'Trang Cẩm nang';
  if (p.includes('/dang-bai') || p.includes('/viet-bai')) return 'Màn hình Viết bài';
  if (p.includes('/sbt') || p.includes('/workbook')) return 'Màn hình Sách bài tập điện tử';
  if (p.includes('/book-list') || p.includes('/ebook-detail')) return 'Kho Sách & Học liệu';
  if (p.includes('/course-online')) return 'Trang Khóa học trực tuyến';
  if (p.includes('/bo-thu') || p.includes('/radical')) return 'Màn hình 214 Bộ thủ';
  if (p.includes('/tu-dien') || p.includes('/dictionary')) return 'Màn hình Từ điển';
  if (p.includes('/flashcard')) return 'Màn hình Thẻ ghi nhớ & Bộ thủ';
  if (p.includes('/arena') || p.includes('/games')) return 'Đấu trường trò chơi';
  if (p.includes('/upload-media') || p.includes('/r2/put') || p.includes('/homework/presign')) {
    return 'Kho tải tệp & Bài tập';
  }
  if (p.includes('/homework')) return 'Màn hình Bài tập về nhà';
  if (p.includes('/learning') || p === '/hoc' || p.startsWith('/hoc/') || p.includes('/hls')) {
    return 'Màn hình Bài học video';
  }
  if (p.includes('/lich-hoc') || p.includes('/schedule')) return 'Màn hình Lịch học';
  if (p.includes('/hoc-phi') || p.includes('/tuition')) return 'Màn hình Học phí';
  if (p.includes('/classrooms') || p.includes('/class-sheet')) return 'Màn hình Lớp học';
  if (p.includes('/teacher') || p.includes('/payroll') || p.includes('/attendance')) return 'Màn hình Giáo viên';
  if (p.includes('/admin/students') || p.includes('/students')) return 'Màn hình Quản lý Học viên';
  if (p.includes('/admin/classes') || p.includes('/classes')) return 'Màn hình Quản lý Lớp học';
  if (p.includes('/admin/teachers')) return 'Màn hình Quản lý Giáo viên';
  if (p.includes('/admin/orders') || p.includes('/orders') || p.includes('/sepay')) {
    return 'Màn hình Đơn đăng ký & Học phí';
  }
  if (p.includes('/admin/forum') || p.includes('/forum')) return 'Màn hình Diễn đàn hỏi đáp';
  if (p.includes('/admin')) return 'Màn hình Quản trị Học viện';
  if (p.includes('/chat') || p.includes('/messages')) return 'Màn hình Nhắn tin';
  if (p.includes('/notifications') || p.includes('/push/')) return 'Màn hình Thông báo';
  if (p.includes('/login') || p.includes('/auth/')) return 'Màn hình Đăng nhập';
  if (p.includes('/profile')) return 'Màn hình Hồ sơ cá nhân';
  return 'Trang web Khổng Tử Nhí';
}

function summarizeDeviceLabel(ua = '') {
  const s = String(ua || '');
  if (!s) return '';
  if (/iPhone/i.test(s)) return 'iPhone';
  if (/iPad/i.test(s)) return 'iPad';
  if (/Android/i.test(s)) return 'Android';
  if (/Windows/i.test(s)) return 'Máy tính Windows';
  if (/Macintosh|Mac OS/i.test(s)) return 'Máy tính Mac';
  return '';
}

export function translateToPlainVietnamese(event = {}) {
  const kind = String(event.kind || 'client_error').toLowerCase();
  const roleBucket = resolveRoleBucket(event);
  const roleLabel = ROLE_LABEL_MAP[roleBucket] || 'Người dùng';
  const plainScreen = resolvePlainScreenName(event.screenPath || event.endpoint || '', event.screenLabel || '');
  const actionHint = scrubVisibleJargon(sanitizeUiText(event.lastActionLabel || '', 70));
  const statusCode = Number(event.statusCode || 0);
  const errCode = String(event.errorCode || '').trim().toUpperCase();
  const endpoint = String(event.endpoint || event.screenPath || '').toLowerCase();
  const method = String(event.method || '').trim().toUpperCase();

  let severity = event.severity && ['critical', 'error', 'warning'].includes(event.severity)
    ? event.severity
    : 'error';
  let plainTitle = `Gặp sự cố khi sử dụng ${plainScreen}`;
  let plainReason = `Một thao tác ở ${plainScreen} không hoàn tất đúng như bình thường.`;
  let repairKind = event.repairKind || '';
  let repairLabel = '';

  if (kind === 'probe_down') {
    severity = 'critical';
    plainTitle = `Trang "${plainScreen}" đang không mở được`;
    plainReason = 'Hệ thống kiểm tra tự động phát hiện người truy cập không tải được trang này.';
    repairKind = 'run_patrol';
    repairLabel = 'Quét kiểm tra lại ngay';
  } else if (kind === 'provisioning_failed') {
    severity = 'critical';
    plainTitle = 'Thêm tài khoản hoặc cấp khóa học bị kẹt đồng bộ';
    plainReason = 'Tài khoản hoặc khóa học đã lưu nhưng chưa đồng bộ sang hệ thống bài giảng cho học viên.';
    repairKind = 'reconcile_sync';
    repairLabel = 'Tự đồng bộ lại';
  } else if (kind === 'paid_order_stuck') {
    severity = 'critical';
    plainTitle = 'Có đơn đã chuyển khoản nhưng chưa mở khóa học';
    plainReason = 'Khách đã thanh toán xong nhưng đơn đang nằm chờ duyệt quá 2 giờ chưa cấp khóa.';
  } else if (kind === 'payment_mismatch') {
    severity = 'error';
    plainTitle = 'Có giao dịch chuyển khoản lệch số tiền cần đối soát';
    plainReason = 'Tiền khách chuyển chưa khớp với giá trị đơn đăng ký nên hệ thống tạm giữ chờ kiểm tra.';
  } else if (kind === 'consultation_delivery_failed') {
    severity = 'error';
    plainTitle = 'Tin nhắn tư vấn chưa gửi đi được';
    plainReason = 'Có tin nhắn trả lời khách trong phòng tư vấn bị rớt khi gửi ra ngoài.';
  } else if (kind === 'push_queue_stuck') {
    severity = 'warning';
    plainTitle = 'Chuông thông báo đang bị dồn hàng chờ';
    plainReason = 'Một số thông báo gửi chậm quá 15 phút và cần dọn hàng chờ.';
    repairKind = 'clear_stale_push';
    repairLabel = 'Dọn hàng chờ thông báo';
  } else if (kind === 'quota_high') {
    severity = event.severity === 'critical' ? 'critical' : 'error';
    plainTitle = sanitizeUiText(event.overridePlainTitle || 'Hạn mức gói miễn phí sắp đạt giới hạn an toàn', 140);
    plainReason = sanitizeUiText(
      event.overridePlainReason || 'Mức sử dụng đã chạm ngưỡng 80% trần miễn phí — cần dọn bớt hoặc nâng cấp.',
      180
    );
  } else if (kind === 'chunk_load') {
    severity = 'warning';
    plainTitle = `${roleLabel} gặp trang cũ chưa kịp tải bản mới`;
    plainReason = `Trình duyệt của ${roleLabel.toLowerCase()} giữ bản cũ sau khi web vừa cập nhật nên tải thiếu màn hình.`;
  } else if (kind === 'upload_failed') {
    severity = 'error';
    plainTitle = `${roleLabel} không tải được ảnh/tệp ở ${plainScreen}`;
    plainReason = `Quá trình gửi ảnh hoặc tài liệu lên kho lưu trữ bị gián đoạn.`;
  } else if (kind === 'network_timeout') {
    severity = 'warning';
    plainTitle = `${roleLabel} bị mất kết nối mạng khi lưu thao tác`;
    plainReason = actionHint
      ? `Mạng bị chậm hoặc đứt quãng ngay lúc ${roleLabel.toLowerCase()} bấm "${actionHint}".`
      : `Kết nối mạng từ máy của ${roleLabel.toLowerCase()} tới máy chủ bị gián đoạn.`;
  } else if (kind === 'server_500' || statusCode >= 500) {
    severity = statusCode === 503 && endpoint.includes('/auth/') ? 'critical' : 'error';
    if (endpoint.includes('/auth/login')) {
      severity = 'critical';
      plainTitle = `${roleLabel} không đăng nhập được vào hệ thống`;
      plainReason = 'Máy chủ xử lý đăng nhập gặp lỗi đột ngột khiến người dùng bị chặn ở cổng vào.';
    } else if (endpoint.includes('/tuition') && (method === 'GET' || method === 'HEAD')) {
      severity = 'error';
      plainTitle = `${roleLabel} không tải được thông tin học phí`;
      plainReason = 'Máy chủ không phản hồi kịp khi tải bảng theo dõi học phí (dữ liệu học phí không bị ảnh hưởng).';
    } else if (endpoint.includes('/orders') || endpoint.includes('/sepay') || endpoint.includes('/tuition')) {
      severity = 'critical';
      plainTitle = `${roleLabel} gặp lỗi khi tạo đơn hoặc xử lý học phí`;
      plainReason = 'Thao tác lưu đơn hoặc xác nhận học phí trên máy chủ bị lỗi đột ngột.';
    } else if (endpoint.includes('/attendance') || endpoint.includes('/payroll')) {
      plainTitle = `${roleLabel} gặp lỗi khi lưu điểm danh / bảng công`;
      plainReason = 'Dữ liệu điểm danh hoặc chấm công chưa lưu được xuống máy chủ.';
    } else if (endpoint.includes('/blog')) {
      plainTitle = `${roleLabel} gặp lỗi khi lưu hoặc mở Cẩm nang`;
      plainReason = 'Hệ thống quản lý bài viết gặp trục trặc khi xử lý yêu cầu.';
    } else if (endpoint.includes('/consultations') || endpoint.includes('/leads')) {
      severity = 'critical';
      plainTitle = `Màn hình Tư vấn gặp lỗi xử lý trên máy chủ`;
      plainReason = 'Yêu cầu ở mục Tư vấn bị gián đoạn đột ngột, cần kiểm tra ngay.';
    } else if (
      endpoint.includes('/upload-media') ||
      endpoint.includes('/r2/') ||
      endpoint.includes('/homework/presign')
    ) {
      plainTitle = `${roleLabel} gặp lỗi trên máy chủ khi tải tệp lên kho lưu trữ`;
      plainReason = 'Tệp bài tập, ghi âm hoặc minh chứng gửi lên kho lưu trữ bị gián đoạn giữa chừng.';
    } else if (endpoint.includes('/homework')) {
      plainTitle = `${roleLabel} gặp lỗi khi nộp hoặc chấm bài tập về nhà`;
      plainReason = 'Máy chủ chưa lưu trọn vẹn bài làm hoặc nhận xét bài tập về nhà.';
    } else if (endpoint.includes('/forum')) {
      plainTitle = `${roleLabel} gặp lỗi ở Diễn đàn hỏi đáp`;
      plainReason = 'Thao tác gửi câu hỏi hoặc trả lời trên diễn đàn chưa lưu được xuống máy chủ.';
    } else if (endpoint.includes('/chat') || endpoint.includes('/messages')) {
      plainTitle = `${roleLabel} gặp lỗi khi gửi hoặc tải tin nhắn`;
      plainReason = 'Máy chủ xử lý phòng trò chuyện gặp trục trặc tạm thời.';
    } else if (
      endpoint.includes('/classes') ||
      endpoint.includes('/class-sheet') ||
      endpoint.includes('/teaching-assignments')
    ) {
      plainTitle = `${roleLabel} gặp lỗi khi tải hoặc cập nhật sổ lớp học`;
      plainReason = 'Máy chủ chưa xử lý xong dữ liệu lịch lớp hoặc phân công giảng dạy.';
    } else if (endpoint.includes('/hls') || endpoint.includes('/media/')) {
      plainTitle = `${roleLabel} gặp lỗi khi mở video bài giảng hoặc học liệu`;
      plainReason = 'Máy chủ cấp luồng phát bài giảng hoặc tệp đính kèm phản hồi lỗi.';
    } else if (endpoint.includes('/auth/')) {
      plainTitle = `${roleLabel} gặp lỗi xác thực phiên đăng nhập`;
      plainReason = 'Máy chủ kiểm tra tài khoản gặp trục trặc tạm thời.';
    } else {
      plainTitle = `Chức năng ở ${plainScreen} bị lỗi trên máy chủ`;
      plainReason = actionHint
        ? `Khi ${roleLabel.toLowerCase()} bấm "${actionHint}", máy chủ không hoàn tất được thao tác.`
        : `Thao tác của ${roleLabel.toLowerCase()} tại ${plainScreen} bị máy chủ trả lỗi.`;
    }
  } else if (kind === 'ui_crash') {
    severity = 'critical';
    plainTitle = `${roleLabel} bị văng màn hình tại ${plainScreen}`;
    plainReason = `Giao diện tại ${plainScreen} tự dừng đột ngột khi ${roleLabel.toLowerCase()} đang thao tác.`;
  } else if (kind === 'client_error') {
    severity = 'error';
    plainTitle = `${roleLabel} gặp lỗi nút bấm tại ${plainScreen}`;
    plainReason = actionHint
      ? `Sau khi bấm "${actionHint}" ở ${plainScreen}, trang web gặp trục trặc và không chạy tiếp được.`
      : `Một đoạn xử lý trên trình duyệt của ${roleLabel.toLowerCase()} tại ${plainScreen} bị lỗi.`;
  }

  const normErrCode = /^HTTP_\d{3}$/.test(errCode) ? errCode.slice(5) : errCode;

  return {
    roleBucket,
    roleLabel,
    severity,
    plainTitle,
    plainReason,
    plainScreen,
    repairKind,
    repairLabel,
    normalizedKey: `${normErrCode || statusCode || kind}`,
  };
}

function extractTopStackSymbol(stack = '') {
  const lines = String(stack || '').split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/\bat\s+(?:async\s+)?([A-Za-z0-9_$.<>]+)\s*\(/);
    if (m && m[1] && !/^Object\.fetch$|^Array\.|^Promise\./.test(m[1])) {
      return m[1];
    }
  }
  return '';
}

function resolveSuspectedSourceModules(ctx = {}, topSymbol = '') {
  const ep = String(ctx.endpoint || ctx.screenPath || '').toLowerCase();
  const stk = String(ctx.stack || '');
  const hints = [];
  if (
    ep.includes('/upload-media') ||
    ep.includes('/media/r2') ||
    ep.includes('/r2/') ||
    /UploadMedia|R2|SupabaseStorage/i.test(topSymbol)
  ) {
    hints.push('cloudflare-worker-sw-proxy.js', 'r2-media-worker.mjs');
  } else if (ep.includes('/attendance') || ep.includes('/payroll') || ep.includes('/teaching-assignments')) {
    hints.push('attendance-worker.mjs', 'teacher-attendance-worker.mjs', 'cloudflare-worker-sw-proxy.js');
  } else if (ep.includes('/consultations') || ep.includes('/leads') || ep.includes('/sepay')) {
    hints.push('consultation-worker.mjs', 'cloudflare-worker-sw-proxy.js');
  } else if (ep.includes('/blog')) {
    hints.push('blog-worker.mjs', 'blog-public-page.mjs');
  } else if (ep.includes('/arena')) {
    hints.push('arena-match-do.mjs', 'cloudflare-worker-sw-proxy.js');
  } else if (ep.includes('/forum')) {
    hints.push('forum-worker.mjs', 'cloudflare-worker-sw-proxy.js');
  } else if (ep.includes('/tuition') || ep.includes('/orders')) {
    hints.push('tuition-worker.mjs', 'orders-worker.mjs', 'cloudflare-worker-sw-proxy.js');
  } else if (ep.startsWith('/api/ktn/')) {
    hints.push('cloudflare-worker-sw-proxy.js');
  }
  const chunkMatch = stk.match(/assets\/([A-Za-z0-9_-]+)-[A-Za-z0-9_-]{6,}\.js/);
  if (chunkMatch && chunkMatch[1]) {
    hints.push(`apps/ktn-web-v2/src/ (bundle chunk: ${chunkMatch[1]})`);
  } else if (!ep.startsWith('/api/') && ctx.screenPath) {
    hints.push('apps/ktn-web-v2/src/');
  }
  return Array.from(new Set(hints)).join(', ');
}

export function buildAiFixPrompt(group) {
  const ctx = group?.technicalContext || {};
  const topSymbol = extractTopStackSymbol(ctx.stack || '');
  const moduleHints = resolveSuspectedSourceModules(ctx, topSymbol);
  const symbolAndModule = [topSymbol ? `fn ${topSymbol}` : '', moduleHints ? `module ${moduleHints}` : '']
    .filter(Boolean)
    .join(' · ');
  const lines = [
    'Hãy kiểm tra và sửa lỗi sau trong dự án Học Viện Khổng Tử Nhí (FengProfessor/KTN):',
    `- Tóm tắt: ${group.plainTitle || ''}`,
    `- Vai trò bị ảnh hưởng: ${group.roleLabel || group.roleBucket} (${group.roleBucket})`,
    `- Màn hình: ${group.plainScreen || ''} (${ctx.screenPath || 'không rõ route'})`,
    `- Số lần lặp / người gặp: ${group.count || 1} lần · ${group.affectedUsersCount || 0} người`,
    ctx.endpoint ? `- Endpoint / Target: ${ctx.method || 'GET'} ${ctx.endpoint}` : '',
    ctx.queryKeys ? `- Tham số URL (đã ẩn giá trị): ?${ctx.queryKeys}` : '',
    ctx.statusCode ? `- HTTP Status: ${ctx.statusCode}` : '',
    ctx.errorCode ? `- Error Code: ${ctx.errorCode}` : '',
    symbolAndModule ? `- Hàm / Tệp nguồn nghi vấn: ${symbolAndModule}` : '',
    ctx.requestId ? `- Request ID đối chiếu: ${ctx.requestId}` : '',
    ctx.appVersion ? `- Phiên bản giao diện: ${ctx.appVersion}` : '',
    ctx.lastActionLabel ? `- Thao tác cuối trước lỗi: "${ctx.lastActionLabel}"` : '',
    ctx.rawMessage ? `- Raw Error Message: ${String(ctx.rawMessage).slice(0, 400)}` : '',
    ctx.stack ? `- Stack / Component Trace:\n${String(ctx.stack).slice(0, 800)}` : '',
    `- Yêu cầu: giữ nguyên logic nghiệp vụ và phân quyền 6 vai trò hiện tại, bổ sung kiểm thử hồi quy trong apps/ktn-web-v2/tests/unit/, chạy đủ 6 cổng kiểm tra (${WATCHDOG_REQUIRED_CI_CMD}), commit với mô tả ngắn tiếng Việt và push lên nhánh autofix/<slug> hoặc main trên FengProfessor/KTN rồi báo để tôi bấm Phát hành bản mới.`,
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildRemoteOwnerTaskPrompt(userInstruction = '') {
  const cleanInst = String(userInstruction || '').trim().slice(0, 2600);
  return [
    'Hãy thực hiện yêu cầu sau trong dự án Học Viện Khổng Tử Nhí (FengProfessor/KTN):',
    `- Yêu cầu: ${cleanInst}`,
    '- Giữ nguyên phân quyền 6 vai trò hiện hành và không lưu mật khẩu hay mã bí mật vào mã nguồn.',
    '- Giao diện hiển thị cho người dùng Việt Nam phải dùng 100% tiếng Việt đời thường, KHÔNG chứa thuật ngữ kỹ thuật.',
    '- Trước khi commit, chạy đủ 6 cổng kiểm tra tại gốc repo:',
    `  ${WATCHDOG_REQUIRED_CI_CMD}`,
    '- Commit với mô tả ngắn tiếng Việt, push lên nhánh autofix/<slug> hoặc main trên FengProfessor/KTN rồi báo để tôi bấm Phát hành bản mới.',
  ].join('\n');
}

async function upsertWatchdogRow(env, deps, { id, roomId, senderEmail, senderName, senderRole, payload, reason, resolved = false }) {
  const row = {
    id,
    room_id: roomId,
    sender_email: String(senderEmail || 'watchdog@khongtunhi.com').slice(0, 254),
    sender_name: String(senderName || 'KTN Watchdog').slice(0, 120),
    sender_role: String(senderRole || 'system').slice(0, 40),
    blocked_content: JSON.stringify(payload || {}),
    reason: String(reason || roomId).slice(0, 240),
    resolved: Boolean(resolved),
    created_at: new Date(getNowMs(deps)).toISOString(),
  };
  const postRes = await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: row,
  });
  if (postRes && postRes.ok) return { ok: true };
  // Fallback PATCH if merge-duplicates conflicted in custom storage
  const patchRes = await deps.supabaseRequest(
    env,
    `ktn_dlp_alerts?id=eq.${encodeURIComponent(id)}&room_id=eq.${encodeURIComponent(roomId)}`,
    {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: {
        sender_email: row.sender_email,
        sender_name: row.sender_name,
        sender_role: row.sender_role,
        blocked_content: row.blocked_content,
        reason: row.reason,
        resolved: row.resolved,
      },
    }
  );
  return { ok: Boolean(patchRes && patchRes.ok), status: patchRes?.status || postRes?.status || 500 };
}

export async function loadWatchdogConfig(env, deps) {
  const res = await deps
    .supabaseRequest(
      env,
      `ktn_dlp_alerts?id=eq.${encodeURIComponent(WATCHDOG_CONFIG_ID)}&room_id=eq.${encodeURIComponent(
        WATCHDOG_CONFIG_ROOM
      )}&limit=1`
    )
    .catch(() => ({ ok: false, data: [] }));
  const row = res?.ok && Array.isArray(res.data) && res.data[0] ? res.data[0] : null;
  let parsed = {};
  if (row?.blocked_content) {
    try {
      parsed = JSON.parse(row.blocked_content);
    } catch {
      parsed = {};
    }
  }
  return {
    botToken: String(parsed.botToken || env?.KTN_TELEGRAM_BOT_TOKEN || '').trim(),
    botUsername: String(parsed.botUsername || '').trim(),
    webhookSecret: String(parsed.webhookSecret || '').trim(),
    pairingCode: String(parsed.pairingCode || '').trim(),
    pairingExpiresAt: parsed.pairingExpiresAt || null,
    pairingBareStartExpiresAt: parsed.pairingBareStartExpiresAt || null,
    ownerChatId: parsed.ownerChatId ? String(parsed.ownerChatId) : '',
    ownerLabel: String(parsed.ownerLabel || '').trim(),
    ownerPasscodeHash: String(parsed.ownerPasscodeHash || '').trim(),
    revokedNonces: Array.isArray(parsed.revokedNonces) ? parsed.revokedNonces.slice(-32) : [],
    lastMorningDigestDate: String(parsed.lastMorningDigestDate || '').trim(),
    cooldownMs: Number(parsed.cooldownMs || WATCHDOG_COOLDOWN_MS),
    githubPat: String(parsed.githubPat || '').trim(),
    githubRepo: String(parsed.githubRepo || 'FengProfessor/KTN').trim(),
    githubWorkflow: String(parsed.githubWorkflow || 'watchdog-autofix.yml').trim(),
    autofixSecret: String(parsed.autofixSecret || '').trim(),
    lastDeployedSha: String(parsed.lastDeployedSha || '').trim(),
    autoDeployOnMainCi: parsed.autoDeployOnMainCi !== false,
    geminiAccountEmail: String(parsed.geminiAccountEmail || '').trim(),
    updatedAt: parsed.updatedAt || null,
  };
}

export async function saveWatchdogConfig(env, deps, patch, existingConfig = null) {
  const current = existingConfig || (await loadWatchdogConfig(env, deps));
  const next = {
    ...current,
    ...patch,
    updatedAt: new Date(getNowMs(deps)).toISOString(),
  };
  await upsertWatchdogRow(env, deps, {
    id: WATCHDOG_CONFIG_ID,
    roomId: WATCHDOG_CONFIG_ROOM,
    senderEmail: 'watchdog@khongtunhi.com',
    senderName: 'KTN Watchdog Config',
    senderRole: 'system',
    payload: next,
    reason: 'WATCHDOG_CONFIG',
    resolved: false,
  });
  return next;
}

async function loadPatrolSnapshot(env, deps) {
  const res = await deps
    .supabaseRequest(
      env,
      `ktn_dlp_alerts?id=eq.${encodeURIComponent(WATCHDOG_PATROL_SNAPSHOT_ID)}&room_id=eq.${encodeURIComponent(
        WATCHDOG_CONFIG_ROOM
      )}&limit=1`
    )
    .catch(() => ({ ok: false, data: [] }));
  const row = res?.ok && Array.isArray(res.data) && res.data[0] ? res.data[0] : null;
  if (!row?.blocked_content) return { lastPatrolAt: null, infraLights: [] };
  try {
    return JSON.parse(row.blocked_content);
  } catch {
    return { lastPatrolAt: null, infraLights: [] };
  }
}

async function savePatrolSnapshot(env, deps, snapshot) {
  await upsertWatchdogRow(env, deps, {
    id: WATCHDOG_PATROL_SNAPSHOT_ID,
    roomId: WATCHDOG_CONFIG_ROOM,
    senderEmail: 'watchdog@khongtunhi.com',
    senderName: 'KTN Watchdog Patrol',
    senderRole: 'system',
    payload: snapshot,
    reason: 'WATCHDOG_PATROL_SNAPSHOT',
    resolved: false,
  });
}

async function loadAllWatchdogGroups(env, deps) {
  const res = await deps
    .supabaseRequest(
      env,
      `ktn_dlp_alerts?room_id=eq.${encodeURIComponent(WATCHDOG_ERROR_ROOM)}&order=created_at.desc&limit=${WATCHDOG_MAX_GROUPS}`
    )
    .catch(() => ({ ok: false, data: [] }));
  const rows = res?.ok && Array.isArray(res.data) ? res.data : [];
  const groups = [];
  for (const r of rows) {
    try {
      const parsed = JSON.parse(r.blocked_content || '{}');
      if (!parsed.fingerprint) parsed.fingerprint = String(r.id || '').replace(/^WD_ERR_/, '');
      if (r.resolved && parsed.status !== 'resolved') parsed.status = 'resolved';
      groups.push(parsed);
    } catch {
      // skip malformed row
    }
  }
  groups.sort((a, b) => Date.parse(b.lastSeenAt || 0) - Date.parse(a.lastSeenAt || 0));
  return groups;
}

async function loadWatchdogGroupByFingerprint(env, deps, fingerprint) {
  const cleanFp = String(fingerprint || '').replace(/[^a-f0-9]/gi, '').slice(0, 32);
  if (!cleanFp) return null;
  const id = `WD_ERR_${cleanFp}`;
  const res = await deps
    .supabaseRequest(
      env,
      `ktn_dlp_alerts?id=eq.${encodeURIComponent(id)}&room_id=eq.${encodeURIComponent(WATCHDOG_ERROR_ROOM)}&limit=1`
    )
    .catch(() => ({ ok: false, data: [] }));
  const row = res?.ok && Array.isArray(res.data) && res.data[0] ? res.data[0] : null;
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.blocked_content || '{}');
    if (row.resolved && parsed.status !== 'resolved') parsed.status = 'resolved';
    return parsed;
  } catch {
    return null;
  }
}

async function saveWatchdogGroup(env, deps, group) {
  return upsertWatchdogRow(env, deps, {
    id: `WD_ERR_${group.fingerprint}`,
    roomId: WATCHDOG_ERROR_ROOM,
    senderEmail: group.lastActorEmail || 'guest@khongtunhi.com',
    senderName: group.lastActorLabel || group.roleLabel || 'Người dùng',
    senderRole: group.roleBucket || 'guest',
    payload: group,
    reason: String(group.plainTitle || 'WATCHDOG_ERROR').slice(0, 200),
    resolved: group.status === 'resolved',
  });
}

async function loadAutofixJob(env, deps, jobId) {
  const cleanId = String(jobId || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 48);
  if (!cleanId) return null;
  const res = await deps
    .supabaseRequest(
      env,
      `ktn_dlp_alerts?id=eq.${encodeURIComponent(`WD_FIX_${cleanId}`)}&room_id=eq.${encodeURIComponent(
        WATCHDOG_AUTOFIX_ROOM
      )}&limit=1`
    )
    .catch(() => ({ ok: false, data: [] }));
  const row = res?.ok && Array.isArray(res.data) && res.data[0] ? res.data[0] : null;
  if (!row?.blocked_content) return null;
  try {
    return JSON.parse(row.blocked_content);
  } catch {
    return null;
  }
}

async function loadRecentAutofixJobs(env, deps, limit = 10) {
  const res = await deps
    .supabaseRequest(
      env,
      `ktn_dlp_alerts?room_id=eq.${encodeURIComponent(WATCHDOG_AUTOFIX_ROOM)}&order=created_at.desc&limit=${limit}`
    )
    .catch(() => ({ ok: false, data: [] }));
  const rows = res?.ok && Array.isArray(res.data) ? res.data : [];
  const jobs = [];
  for (const r of rows) {
    try {
      const parsed = JSON.parse(r.blocked_content || '{}');
      if (parsed && parsed.jobId) jobs.push(parsed);
    } catch {}
  }
  jobs.sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0));
  return jobs;
}

async function saveAutofixJob(env, deps, job) {
  return upsertWatchdogRow(env, deps, {
    id: `WD_FIX_${job.jobId}`,
    roomId: WATCHDOG_AUTOFIX_ROOM,
    senderEmail: 'watchdog@khongtunhi.com',
    senderName: 'KTN Watchdog Autofix',
    senderRole: 'system',
    payload: job,
    reason: sanitizeUiText(job.plainSummary || 'WATCHDOG_AUTOFIX', 180) || 'WATCHDOG_AUTOFIX',
    resolved: job.status === 'deployed' || job.status === 'cancelled',
  });
}

async function dispatchGithubAutofixWorkflow(deps, config, mode, jobId) {
  const fetchFn = getFetchImpl(deps);
  if (!config?.githubPat || !config?.githubRepo || typeof fetchFn !== 'function') {
    return { ok: false, status: 400, message: 'Chưa gắn khóa kết nối máy ảo từ xa.' };
  }
  const repo = config.githubRepo;
  const wf = config.githubWorkflow || 'watchdog-autofix.yml';
  const url = `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(wf)}/dispatches`;
  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.githubPat}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'KTN-Watchdog-Worker/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ref: 'main',
      inputs: {
        mode: String(mode),
        job_id: String(jobId),
      },
    }),
  });
  if (res.status === 204 || res.ok) {
    return { ok: true, status: res.status };
  }
  const errText = await res.text().catch(() => '');
  return {
    ok: false,
    status: res.status,
    message: `Máy ảo từ xa phản hồi chưa nhận việc (${res.status}): ${errText.slice(0, 140)}`,
  };
}

async function deleteGithubBranch(deps, config, branchName) {
  const fetchFn = getFetchImpl(deps);
  if (
    !config?.githubPat ||
    !config?.githubRepo ||
    !branchName ||
    branchName === 'main' ||
    branchName === 'master' ||
    typeof fetchFn !== 'function'
  ) {
    return false;
  }
  const url = `https://api.github.com/repos/${config.githubRepo}/git/refs/heads/${branchName
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
  const res = await fetchFn(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${config.githubPat}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'KTN-Watchdog-Worker/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  }).catch(() => null);
  return Boolean(res && (res.ok || res.status === 204 || res.status === 422 || res.status === 404));
}

function githubHeaders(config) {
  return {
    Authorization: `Bearer ${config.githubPat}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'KTN-Watchdog-Worker/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function fetchLatestBranchCommitMeta(fetchFn, repo, branch, hdrs) {
  const listUrl = `https://api.github.com/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=1`;
  const listRes = await fetchFn(listUrl, { headers: hdrs }).catch(() => null);
  if (listRes && listRes.ok) {
    const listData = await listRes.json().catch(() => null);
    if (Array.isArray(listData) && listData[0]?.sha) {
      return { ok: true, status: 200, commitObj: listData[0] };
    }
    if (listData && typeof listData === 'object' && listData.sha) {
      return { ok: true, status: 200, commitObj: listData };
    }
  } else if (listRes && listRes.status === 404) {
    return { ok: false, status: 404, commitObj: null };
  }
  const singleRes = await fetchFn(
    `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`,
    { headers: hdrs }
  ).catch(() => null);
  if (!singleRes || !singleRes.ok) {
    return { ok: false, status: singleRes?.status || 502, commitObj: null };
  }
  const singleData = await singleRes.json().catch(() => ({}));
  return { ok: Boolean(singleData?.sha), status: singleRes.status, commitObj: singleData };
}

async function inspectGithubCommitCiGate(fetchFn, repo, sha, hdrs) {
  if (!sha || typeof fetchFn !== 'function') {
    return { ciStatus: 'unknown', ciLabelVi: '' };
  }
  const url = `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(sha)}/check-runs?per_page=50`;
  const res = await fetchFn(url, { headers: hdrs }).catch(() => null);
  if (!res || !res.ok) {
    return { ciStatus: 'unknown', ciLabelVi: '' };
  }
  const data = await res.json().catch(() => null);
  if (!data || !Array.isArray(data.check_runs)) {
    return { ciStatus: 'unknown', ciLabelVi: '' };
  }
  const relevantRuns = data.check_runs.filter((r) => {
    const nm = String(r?.name || '').toLowerCase();
    return !nm.includes('watchdog-autofix') && !nm.includes('1-tap') && !nm.includes('auto-release');
  });
  if (relevantRuns.length === 0) {
    return { ciStatus: 'unknown', ciLabelVi: '' };
  }
  const failedConclusions = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure']);
  const failedRun = relevantRuns.find((r) => failedConclusions.has(String(r?.conclusion || '').toLowerCase()));
  if (failedRun) {
    return {
      ciStatus: 'failed',
      ciLabelVi: 'chưa đạt kiểm tra tự động',
      failedCheckName: sanitizeUiText(scrubVisibleJargon(String(failedRun.name || '')), 80),
    };
  }
  const pendingRun = relevantRuns.find((r) => String(r?.status || '').toLowerCase() !== 'completed');
  if (pendingRun) {
    return {
      ciStatus: 'pending',
      ciLabelVi: 'đang chạy kiểm tra tự động',
    };
  }
  return {
    ciStatus: 'success',
    ciLabelVi: 'đã vượt kiểm tra tự động',
  };
}

async function reapStuckAutofixDeployJobs(env, deps, jobs, config, nowMs) {
  if (!Array.isArray(jobs) || jobs.length === 0) return 0;
  let reaped = 0;
  const nowIso = new Date(nowMs).toISOString();
  for (const job of jobs) {
    if (!job || job.status !== 'approved_for_deploy') continue;
    const approvedMs = Date.parse(job.approvedAt || job.updatedAt || job.createdAt || '') || 0;
    if (!approvedMs || nowMs - approvedMs < WATCHDOG_STUCK_DEPLOY_TIMEOUT_MS) continue;
    job.status = 'deploy_failed';
    job.errorReason =
      'Quá 30 phút máy phát hành từ xa chưa phản hồi hoàn tất — hệ thống đã tự đóng phiếu treo để bạn bấm kiểm tra và duyệt lại.';
    job.updatedAt = nowIso;
    await saveAutofixJob(env, deps, job).catch(() => null);
    reaped++;
    if (config?.botToken && config?.ownerChatId) {
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: config.ownerChatId,
        text: `⚠️ <b>Phiếu phát hành bị quá hạn 30 phút</b>\n\n<b>Lý do:</b> ${escapeTelegramHtml(job.errorReason)}`,
        parse_mode: 'HTML',
      }).catch(() => null);
    }
  }
  return reaped;
}

export async function prepareLatestRepoDeployJob(
  env,
  deps,
  { source = 'dashboard', requestedBranch = '', fingerprint = '' } = {}
) {
  const config = await loadWatchdogConfig(env, deps);
  const fetchFn = getFetchImpl(deps);
  if (!config.githubPat || !config.autofixSecret || typeof fetchFn !== 'function') {
    return {
      ok: false,
      status: 400,
      message: 'Chưa gắn khóa kết nối kho mã từ xa.',
    };
  }

  const repo = config.githubRepo || 'FengProfessor/KTN';
  const hdrs = githubHeaders(config);
  const mainLookup = await fetchLatestBranchCommitMeta(fetchFn, repo, 'main', hdrs);
  if (!mainLookup.ok || !mainLookup.commitObj) {
    return { ok: false, status: 502, message: 'Không đọc được thông tin mới nhất từ kho mã GitHub.' };
  }
  const mainData = mainLookup.commitObj;
  const mainSha = String(mainData?.sha || '').trim();
  const mainMsg = String(mainData?.commit?.message || '').split(/\r?\n/)[0].trim();
  const mainCommitMs = Date.parse(mainData?.commit?.committer?.date || mainData?.commit?.author?.date || '') || 0;
  const nowCheckMs = getNowMs(deps);
  const staleCutoffMs = nowCheckMs - 7 * 86400 * 1000;
  if (!mainSha) {
    return { ok: false, status: 502, message: 'Kho mã chưa trả về mã phiên bản hợp lệ.' };
  }

  const cleanRequested = String(requestedBranch || '').trim().replace(/^refs\/heads\//, '');
  let targetBranch = 'main';
  let targetSha = mainSha;
  let commitTitle = mainMsg;

  if (cleanRequested && cleanRequested !== 'main') {
    const brLookup = await fetchLatestBranchCommitMeta(fetchFn, repo, cleanRequested, hdrs);
    if (!brLookup.ok || !brLookup.commitObj) {
      return {
        ok: false,
        status: brLookup.status === 404 ? 404 : 502,
        message:
          brLookup.status === 404
            ? 'Không tìm thấy nhánh này trên kho mã. Hãy kiểm tra lại tên nhánh.'
            : 'Không lấy được mã bản sửa trên nhánh này.',
      };
    }
    const brData = brLookup.commitObj;
    targetBranch = cleanRequested;
    targetSha = String(brData?.sha || '').trim();
    commitTitle = String(brData?.commit?.message || '').split(/\r?\n/)[0].trim();
    if (!targetSha) {
      return { ok: false, status: 502, message: 'Không lấy được mã bản sửa trên nhánh này.' };
    }
  } else if (!cleanRequested) {
    let picked = false;
    const prRes = await fetchFn(
      `https://api.github.com/repos/${repo}/pulls?state=open&sort=updated&direction=desc&per_page=3`,
      { headers: hdrs }
    ).catch(() => null);
    if (prRes && prRes.ok) {
      const prs = await prRes.json().catch(() => []);
      if (Array.isArray(prs) && prs.length > 0) {
        for (const topPr of prs) {
          const headRef = String(topPr?.head?.ref || '').trim();
          const headSha = String(topPr?.head?.sha || '').trim();
          if (!headRef || !headSha || headSha === mainSha) continue;
          const prUpdatedMs = Date.parse(topPr?.updated_at || '') || 0;
          if (prUpdatedMs > 0 && prUpdatedMs < staleCutoffMs) continue;
          if (mainCommitMs > 0 && prUpdatedMs > 0 && prUpdatedMs < mainCommitMs) continue;
          const cmpPrRes = await fetchFn(
            `https://api.github.com/repos/${repo}/compare/main...${encodeURIComponent(headRef)}`,
            { headers: hdrs }
          ).catch(() => null);
          if (cmpPrRes && cmpPrRes.ok) {
            const cmpPrData = await cmpPrRes.json().catch(() => ({}));
            if (Number(cmpPrData?.ahead_by || 0) <= 0) continue;
          }
          targetBranch = headRef;
          targetSha = headSha;
          commitTitle = String(topPr?.title || '').trim() || mainMsg;
          picked = true;
          break;
        }
      }
    }

    if (!picked) {
      const evRes = await fetchFn(`https://api.github.com/repos/${repo}/events?per_page=12`, { headers: hdrs }).catch(
        () => null
      );
      if (evRes && evRes.ok) {
        const events = await evRes.json().catch(() => []);
        if (Array.isArray(events)) {
          const pushEv = events.find((e) => {
            if (
              e?.type !== 'PushEvent' ||
              !String(e?.payload?.ref || '').startsWith('refs/heads/') ||
              String(e.payload.ref).slice('refs/heads/'.length) === 'main'
            ) {
              return false;
            }
            const evMs = Date.parse(e?.created_at || '') || 0;
            if (evMs > 0 && evMs < staleCutoffMs) return false;
            if (mainCommitMs > 0 && evMs > 0 && evMs < mainCommitMs) return false;
            return true;
          });
          if (pushEv) {
            const evBranch = String(pushEv.payload.ref).slice('refs/heads/'.length);
            const cmpRes = await fetchFn(
              `https://api.github.com/repos/${repo}/compare/main...${encodeURIComponent(evBranch)}`,
              { headers: hdrs }
            ).catch(() => null);
            if (cmpRes && cmpRes.ok) {
              const cmpData = await cmpRes.json().catch(() => ({}));
              const ahead = Number(cmpData?.ahead_by || 0);
              const commits = Array.isArray(cmpData?.commits) ? cmpData.commits : [];
              if (ahead > 0 && commits.length > 0) {
                const lastC = commits[commits.length - 1];
                const lastSha = String(lastC?.sha || '').trim();
                if (lastSha) {
                  targetBranch = evBranch;
                  targetSha = lastSha;
                  commitTitle = String(lastC?.commit?.message || '').split(/\r?\n/)[0].trim() || mainMsg;
                }
              }
            }
          }
        }
      }
    }
  }

  const nowMs = getNowMs(deps);
  const nowIso = new Date(nowMs).toISOString();
  const ciGate = await inspectGithubCommitCiGate(fetchFn, repo, targetSha, hdrs);
  const cleanTitle = sanitizeUiText(scrubVisibleJargon(commitTitle || 'Bản cập nhật từ kho mã'), 160);
  const cleanBranchLabel = sanitizeUiText(scrubVisibleJargon(targetBranch), 60) || 'bản nháp';
  const sameAsLast = targetBranch === 'main' && Boolean(config.lastDeployedSha && config.lastDeployedSha === targetSha);
  const ciTail = ciGate.ciLabelVi ? ` · ${ciGate.ciLabelVi}` : '';
  const summaryVi = `${cleanTitle || 'Bản cập nhật mới'} (mã ${targetSha.slice(0, 7)}${
    sameAsLast ? ' · trùng bản vừa phát hành' : ''
  }${ciTail})`;
  const plainSummary =
    targetBranch === 'main' ? 'Phát hành bản mới nhất từ nhánh chính' : `Phát hành nhánh bản nháp ${cleanBranchLabel}`;

  const recent = await loadRecentAutofixJobs(env, deps, 10);
  await reapStuckAutofixDeployJobs(env, deps, recent, config, nowMs);
  const dup = recent.find(
    (j) => j.status === 'awaiting_approval' && j.branch === targetBranch && j.proposedSha === targetSha
  );
  if (dup) {
    let dirty = false;
    if (fingerprint && !dup.fingerprint) {
      dup.fingerprint = fingerprint;
      dirty = true;
    }
    if (ciGate.ciStatus !== 'unknown' && dup.ciStatus !== ciGate.ciStatus) {
      dup.ciStatus = ciGate.ciStatus;
      dup.ciLabelVi = ciGate.ciLabelVi;
      dup.summaryVi = summaryVi;
      dirty = true;
    }
    if (dirty) {
      dup.updatedAt = nowIso;
      await saveAutofixJob(env, deps, dup);
    }
    return {
      ok: true,
      reused: true,
      job: dup,
      message: `Đã tìm thấy bản cập nhật (${targetSha.slice(0, 7)}) — hãy bấm Duyệt đưa lên web thật.`,
    };
  }

  const jobId = `fx_${nowMs.toString(36)}_${randomAlphaNum(4)}`;
  const job = {
    jobId,
    source,
    fingerprint: fingerprint || '',
    branch: targetBranch,
    status: 'awaiting_approval',
    plainSummary,
    summaryVi,
    proposedSha: targetSha,
    baseSha: targetBranch === 'main' ? config.lastDeployedSha || '' : mainSha,
    ciStatus: ciGate.ciStatus,
    ciLabelVi: ciGate.ciLabelVi,
    changedFiles: [],
    errorReason: '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await saveAutofixJob(env, deps, job);

  return {
    ok: true,
    job,
    message:
      ciGate.ciStatus === 'failed'
        ? `Bản mới nhất (${targetSha.slice(0, 7)}) đang chưa vượt qua vòng kiểm tra tự động — cần sửa xanh trước khi duyệt.`
        : ciGate.ciStatus === 'pending'
          ? `Đã tìm thấy bản mới nhất (${targetSha.slice(0, 7)}) đang chạy kiểm tra tự động — đợi xong rồi bấm Duyệt.`
          : `Đã kiểm tra bản mới nhất (${targetSha.slice(0, 7)}). Hãy bấm Duyệt đưa lên web thật để phát hành.`,
  };
}

async function approveAndDeployAutofixJob(env, deps, jobId, options = {}) {
  const config = await loadWatchdogConfig(env, deps);
  const job = await loadAutofixJob(env, deps, jobId);
  if (!job) {
    return { ok: false, status: 404, message: 'Không tìm thấy bản nháp sửa web này.' };
  }
  if (job.status === 'deployed') {
    return { ok: true, alreadyDone: true, message: 'Bản sửa này đã được đưa lên web thật rồi.', job };
  }
  if (job.status !== 'awaiting_approval' || !job.proposedSha) {
    return { ok: false, status: 400, message: 'Bản nháp này chưa sẵn sàng hoặc đã bị hủy.' };
  }
  if (!options.force && config.githubPat) {
    const fetchFn = getFetchImpl(deps);
    const repo = config.githubRepo || 'FengProfessor/KTN';
    const liveCi =
      !options.verifyRemoteCi && job.ciStatus === 'success'
        ? { ciStatus: 'success', ciLabelVi: job.ciLabelVi || 'đã vượt kiểm tra tự động' }
        : await inspectGithubCommitCiGate(fetchFn, repo, job.proposedSha, githubHeaders(config));
    if (liveCi.ciStatus !== 'unknown' && liveCi.ciStatus !== job.ciStatus) {
      job.ciStatus = liveCi.ciStatus;
      job.ciLabelVi = liveCi.ciLabelVi;
      job.updatedAt = new Date(getNowMs(deps)).toISOString();
      await saveAutofixJob(env, deps, job);
    }
    if (liveCi.ciStatus === 'failed') {
      return {
        ok: false,
        status: 409,
        error: 'CI_GATE_FAILED',
        message:
          'Bản sửa này chưa vượt qua vòng kiểm tra an toàn tự động trên kho mã nên hệ thống đã chặn phát hành để bảo vệ web thật.',
        job,
      };
    }
    if (liveCi.ciStatus === 'pending') {
      return {
        ok: false,
        status: 409,
        error: 'CI_GATE_PENDING',
        message:
          'Kho mã đang chạy dở vòng kiểm tra an toàn tự động cho bản sửa này — bạn đợi khoảng 1 phút cho kiểm tra hoàn tất rồi bấm Duyệt lại nhé.',
        job,
      };
    }
  }
  job.status = 'approved_for_deploy';
  job.approvedAt = new Date(getNowMs(deps)).toISOString();
  job.updatedAt = job.approvedAt;
  await saveAutofixJob(env, deps, job);

  const disp = await dispatchGithubAutofixWorkflow(deps, config, 'deploy', jobId);
  if (!disp.ok) {
    job.status = 'awaiting_approval';
    job.updatedAt = new Date(getNowMs(deps)).toISOString();
    await saveAutofixJob(env, deps, job);
    return { ok: false, status: disp.status || 502, message: disp.message || 'Chưa kích hoạt được bước đưa lên web thật.' };
  }
  return {
    ok: true,
    job,
    message: 'Đã nhận lệnh duyệt! Máy chủ đang kiểm tra an toàn và cập nhật lên khongtunhi.com (~1–2 phút), xong sẽ báo tin mừng ngay.',
  };
}

async function discardAutofixJob(env, deps, jobId) {
  const config = await loadWatchdogConfig(env, deps);
  const job = await loadAutofixJob(env, deps, jobId);
  if (!job) {
    return { ok: false, status: 404, message: 'Không tìm thấy bản nháp sửa web này.' };
  }
  if (job.branch && job.branch !== 'main' && job.branch !== 'master') {
    await deleteGithubBranch(deps, config, job.branch);
  }
  job.status = 'cancelled';
  job.updatedAt = new Date(getNowMs(deps)).toISOString();
  await saveAutofixJob(env, deps, job);
  return { ok: true, job, message: 'Đã bỏ qua bản phát hành này — web thật khongtunhi.com giữ nguyên không thay đổi.' };
}

function buildAutoDeployToggleMessage(enabled) {
  if (enabled) {
    return (
      '🟢 <b>ĐÃ BẬT TỰ ĐỘNG PHÁT HÀNH</b>\n\n' +
      'Mỗi khi nhánh chính vượt qua trọn vẹn các cổng kiểm tra an toàn (và không có tệp nâng cấp cấu trúc bảng dữ liệu thủ công), hệ thống sẽ tự báo tin vào đây và tự đưa bản mới lên khongtunhi.com.'
    );
  }
  return (
    '⏸️ <b>ĐÃ TẠM TẮT TỰ ĐỘNG PHÁT HÀNH</b>\n\n' +
    'Khi có bản mới vượt kiểm tra trên nhánh chính, hệ thống vẫn tự báo tin vào đây nhưng sẽ chờ bạn bấm nút <b>🚀 Duyệt đưa lên web thật</b>.'
  );
}

function stripDiacriticsForMatch(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd');
}

function isDocsOrSkillOnlyFiles(changedFiles) {
  if (!Array.isArray(changedFiles) || changedFiles.length === 0) return false;
  return changedFiles.every(
    (f) =>
      /^docs\//i.test(f) ||
      /^\.agents\//i.test(f) ||
      /^(?:AGENTS|GEMINI|CHANGELOG|README|CONTRIBUTING)\.md$/i.test(f) ||
      /^\.github\/pull_request_template\.md$/i.test(f) ||
      /^reports\//i.test(f) ||
      /(?:^|\/)v3-release-manifest\.json$/i.test(f)
  );
}

async function handleCiReleaseReady(env, deps, config, body = {}) {
  const branch = String(body?.branch || '').trim().replace(/^refs\/heads\//, '');
  const sha = String(body?.sha || '').trim().toLowerCase();
  const commitTitle = String(body?.commitTitle || '').split(/\r?\n/)[0].trim();
  const changedFiles = Array.isArray(body?.changedFiles)
    ? body.changedFiles.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 60)
    : [];

  if (branch !== 'main' || !/^[0-9a-f]{7,40}$/.test(sha) || body?.ciPassed === false) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_CI_RELEASE_PAYLOAD',
      message: 'Thông tin bản kiểm tra tự động gửi sang chưa hợp lệ.',
    };
  }

  if (config.lastDeployedSha && config.lastDeployedSha.toLowerCase() === sha) {
    return { ok: true, skipped: 'ALREADY_DEPLOYED', sha };
  }

  const isManifestChoreTitle = /^chore\(release\):\s*cap nhat manifest/i.test(
    stripDiacriticsForMatch(commitTitle)
  );
  const isOnlyManifestFiles =
    changedFiles.length > 0 &&
    changedFiles.every(
      (f) => f.startsWith('reports/') || f.endsWith('v3-release-manifest.json')
    );
  if (isManifestChoreTitle || isOnlyManifestFiles) {
    return { ok: true, skipped: 'MANIFEST_OR_RELEASE_CHORE_ONLY', sha };
  }
  if (isDocsOrSkillOnlyFiles(changedFiles)) {
    return { ok: true, skipped: 'DOCS_OR_SKILL_ONLY', sha };
  }

  const nowMs = getNowMs(deps);
  const nowIso = new Date(nowMs).toISOString();
  const recent = await loadRecentAutofixJobs(env, deps, 15);
  await reapStuckAutofixDeployJobs(env, deps, recent, config, nowMs);

  const inFlightOrDeployed = recent.find(
    (j) =>
      String(j?.proposedSha || '').toLowerCase() === sha &&
      (j.status === 'approved_for_deploy' || j.status === 'deployed')
  );
  if (inFlightOrDeployed) {
    return {
      ok: true,
      skipped: 'ALREADY_IN_FLIGHT_OR_DEPLOYED',
      jobId: inFlightOrDeployed.jobId,
    };
  }

  const hasSqlMigration = changedFiles.some(
    (f) => /^supabase\/migrations\/.*\.sql$/i.test(f) || f === 'supabase_schema.sql'
  );
  const hasConcurrentDeploy = recent.some(
    (j) => j.status === 'approved_for_deploy' && String(j?.proposedSha || '').toLowerCase() !== sha
  );

  const cleanTitle = sanitizeUiText(scrubVisibleJargon(commitTitle || 'Bản cập nhật từ nhánh chính'), 160);
  const summaryVi = `${cleanTitle || 'Bản cập nhật mới'} (mã ${sha.slice(0, 7)} · đã vượt kiểm tra tự động)`;
  const plainSummary = 'Phát hành tự động từ nhánh chính';

  let job = recent.find(
    (j) => j.status === 'awaiting_approval' && j.branch === 'main' && String(j?.proposedSha || '').toLowerCase() === sha
  );
  if (!job) {
    job = {
      jobId: `fx_${nowMs.toString(36)}_${randomAlphaNum(4)}`,
      source: 'github_ci_main',
      fingerprint: '',
      branch: 'main',
      status: 'awaiting_approval',
      plainSummary,
      summaryVi,
      proposedSha: sha,
      baseSha: config.lastDeployedSha || '',
      ciStatus: 'success',
      ciLabelVi: 'đã vượt kiểm tra tự động',
      changedFiles: changedFiles.slice(0, 30),
      errorReason: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await saveAutofixJob(env, deps, job);
  } else {
    job.ciStatus = 'success';
    job.ciLabelVi = 'đã vượt kiểm tra tự động';
    job.summaryVi = summaryVi;
    if (changedFiles.length > 0) job.changedFiles = changedFiles.slice(0, 30);
    job.updatedAt = nowIso;
    await saveAutofixJob(env, deps, job);
  }

  const autoEnabled = config.autoDeployOnMainCi !== false;
  const shouldQueueAutoDeploy = Boolean(autoEnabled && !hasSqlMigration && hasConcurrentDeploy);
  if (autoEnabled && !hasSqlMigration && !hasConcurrentDeploy) {
    const appRes = await approveAndDeployAutofixJob(env, deps, job.jobId, { verifyRemoteCi: true });
    if (appRes.ok) {
      if (config.botToken && config.ownerChatId) {
        const magicToken = await signWatchdogOwnerToken(env, 86400 * 3, nowMs, {
          passcodeHash: config?.ownerPasscodeHash || '',
        });
        await telegramCall(deps, config.botToken, 'sendMessage', {
          chat_id: config.ownerChatId,
          text:
            `🚀 <b>BẢN MỚI ĐÃ VƯỢT KIỂM TRA — ĐANG TỰ ĐỘNG PHÁT HÀNH</b>\n\n` +
            `<b>Nội dung:</b> ${escapeTelegramHtml(job.summaryVi)}\n` +
            `<b>Trạng thái:</b> Máy chủ đang tự động cập nhật lên khongtunhi.com (~1–2 phút), hoàn tất sẽ báo tin mừng ngay.`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [{ text: '📊 Mở Bảng Sức Khỏe Web', url: buildPublicDashboardUrl(env, magicToken) }],
              [{ text: '⏸️ Tạm tắt tự động phát hành', callback_data: 'wd:autodep:off' }],
            ],
          },
        }).catch(() => null);
      }
      return {
        ok: true,
        mode: 'auto_deploy_dispatched',
        jobId: job.jobId,
        job: appRes.job,
      };
    }

    if (config.botToken && config.ownerChatId && !job.autoNotifiedAt) {
      job.autoNotifiedAt = nowIso;
      await saveAutofixJob(env, deps, job);
      await sendDeployApprovalCard(env, deps, config, config.ownerChatId, { ok: true, job });
    }
    return {
      ok: true,
      mode: 'fallback_manual_approval',
      jobId: job.jobId,
      reason: appRes.message || '',
      job,
    };
  }

  if (job.queuedForAutoDeploy !== shouldQueueAutoDeploy) {
    job.queuedForAutoDeploy = shouldQueueAutoDeploy;
    job.updatedAt = nowIso;
    await saveAutofixJob(env, deps, job);
  }

  if (job.autoNotifiedAt) {
    return {
      ok: true,
      skipped: 'ALREADY_NOTIFIED_AWAITING_APPROVAL',
      jobId: job.jobId,
    };
  }
  job.autoNotifiedAt = nowIso;
  job.queuedForAutoDeploy = shouldQueueAutoDeploy;
  await saveAutofixJob(env, deps, job);

  if (config.botToken && config.ownerChatId) {
    if (hasSqlMigration) {
      const magicToken = await signWatchdogOwnerToken(env, 86400 * 3, nowMs, {
        passcodeHash: config?.ownerPasscodeHash || '',
      });
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: config.ownerChatId,
        text:
          `⚠️ <b>BẢN MỚI CÓ NÂNG CẤP BẢNG DỮ LIỆU — CHỜ BẠN DUYỆT</b>\n\n` +
          `<b>Nội dung:</b> ${escapeTelegramHtml(job.summaryVi)}\n` +
          `<b>Lưu ý an toàn:</b> Bản này có tệp nâng cấp cấu trúc bảng dữ liệu nên hệ thống tạm dừng tự phát hành. Hãy chạy nâng cấp bảng dữ liệu trước rồi bấm nút duyệt bên dưới.`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              { text: '🚀 Duyệt đưa lên web thật', callback_data: `wd:af_ok:${job.jobId}` },
              { text: '❌ Bỏ qua', callback_data: `wd:af_no:${job.jobId}` },
            ],
            [{ text: '📊 Mở Bảng Sức Khỏe Web', url: buildPublicDashboardUrl(env, magicToken) }],
          ],
        },
      }).catch(() => null);
    } else {
      await sendDeployApprovalCard(env, deps, config, config.ownerChatId, { ok: true, job });
    }
  }

  return {
    ok: true,
    mode: hasSqlMigration
      ? 'paused_for_sql_migration'
      : !autoEnabled
        ? 'manual_approval_notified'
        : 'queued_behind_active_deploy',
    jobId: job.jobId,
    job,
  };
}

function clampTelegramHtmlMessage(rawText, maxChars = 3950) {
  const s = String(rawText || '');
  if (s.length <= maxChars) return s;
  const hasPre = s.includes('<pre>') && s.includes('</pre>');
  if (hasPre) {
    const preEndIdx = s.lastIndexOf('</pre>');
    const bodyBeforeEnd = s.slice(0, Math.min(preEndIdx, maxChars - 24));
    const safeCut = bodyBeforeEnd.replace(/&[a-zA-Z0-9#]*$/, '');
    return `${safeCut}\n...[đã rút gọn]</pre>`;
  }
  return `${s.slice(0, maxChars - 20).replace(/<[^>]*$/, '').replace(/&[a-zA-Z0-9#]*$/, '')}...`;
}

async function telegramCall(deps, botToken, method, payload = null) {
  const fetchFn = getFetchImpl(deps);
  if (!botToken || typeof fetchFn !== 'function') {
    return { ok: false, description: 'MISSING_BOT_OR_FETCH' };
  }
  let safePayload = payload;
  if (
    payload &&
    typeof payload === 'object' &&
    typeof payload.text === 'string' &&
    (method === 'sendMessage' || method === 'editMessageText') &&
    payload.text.length > 3950
  ) {
    safePayload = { ...payload, text: clampTelegramHtmlMessage(payload.text, 3950) };
  }
  const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/${method}`;
  const timeoutSignal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(8000)
      : undefined;
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: safePayload ? JSON.stringify(safePayload) : '{}',
    ...(timeoutSignal ? { signal: timeoutSignal } : {}),
  });
  const data = await res.json().catch(() => ({ ok: false, description: `HTTP_${res.status}` }));
  return data;
}

function escapeTelegramHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildPublicDashboardUrl(env, token) {
  const base = String(env?.KTN_CONSULTATION_PUBLIC_URL || 'https://khongtunhi.com').replace(/\/+$/, '');
  return `${base}/suc-khoe-web?t=${encodeURIComponent(token)}`;
}

async function buildGroupKeyboard(env, group, nowMs, config = null) {
  const magicToken = await signWatchdogOwnerToken(env, 86400 * 3, nowMs, {
    passcodeHash: config?.ownerPasscodeHash || '',
  });
  const dashUrl = buildPublicDashboardUrl(env, magicToken);
  const rows = [[{ text: '📊 Mở Bảng Sức Khỏe Web', url: dashUrl }]];
  const aiRow = [];
  if (group.repairKind) {
    aiRow.push({ text: '🔧 Tự chạy sửa lại', callback_data: `wd:fix:${group.fingerprint}` });
  }
  aiRow.push({ text: '📋 Lấy đề bài AI', callback_data: `wd:ai:${group.fingerprint}` });
  aiRow.push({ text: '☁️ Antigravity Cloud', url: ANTIGRAVITY_CLOUD_URL });
  rows.push(aiRow);
  rows.push([
    { text: '🚀 Phát hành bản sửa', callback_data: `wd:prep_dep:${group.fingerprint}` },
    { text: '✅ Đã xong', callback_data: `wd:done:${group.fingerprint}` },
    { text: '🔕 Ẩn 24h', callback_data: `wd:mute:${group.fingerprint}` },
  ]);
  return { inline_keyboard: rows };
}

function formatTelegramAlertHtml(group, isFlushSummary = false) {
  const sevIcon = group.severity === 'critical' ? '🚨' : '⚠️';
  const header = isFlushSummary
    ? `${sevIcon} <b>BÁO LẠI LỖI ĐANG LẶP · ${escapeTelegramHtml(group.roleLabel)}</b>`
    : `${sevIcon} <b>LỖI MỚI · ${escapeTelegramHtml(group.roleLabel)}</b>`;
  const lines = [
    header,
    '',
    `<b>Vấn đề:</b> ${escapeTelegramHtml(group.plainTitle)}`,
    `<b>Nguyên nhân:</b> ${escapeTelegramHtml(group.plainReason)}`,
    `<b>Ai gặp:</b> ${escapeTelegramHtml(group.lastActorLabel || 'Khách ngoài web')}`,
    `<b>Màn hình:</b> ${escapeTelegramHtml(group.plainScreen || 'Trang web')}`,
  ];
  if (isFlushSummary && Number(group.sinceLastAlertCount || 0) > 0) {
    lines.push(`<b>Lặp thêm vừa rồi:</b> +${group.sinceLastAlertCount} lần (Tổng ${group.count || 1} lần · ${group.affectedUsersCount || 1} người)`);
  } else {
    lines.push(`<b>Số lần:</b> ${group.count || 1} lần · ${group.affectedUsersCount || 1} người gặp`);
  }
  return lines.join('\n');
}

async function sendTelegramAlertForGroup(env, deps, config, group, { isFlushSummary = false } = {}) {
  if (!config?.botToken || !config?.ownerChatId) return { ok: false, skipped: true };
  const nowMs = getNowMs(deps);
  const replyMarkup = await buildGroupKeyboard(env, group, nowMs, config);
  const res = await telegramCall(deps, config.botToken, 'sendMessage', {
    chat_id: config.ownerChatId,
    text: formatTelegramAlertHtml(group, isFlushSummary),
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: replyMarkup,
  });
  return res;
}

function compareAppVersionStrings(a = '', b = '') {
  const pa = String(a || '').trim().replace(/^v/i, '').split('.').map((n) => parseInt(n, 10));
  const pb = String(b || '').trim().replace(/^v/i, '').split('.').map((n) => parseInt(n, 10));
  if (pa.some((n) => !Number.isFinite(n)) || pb.some((n) => !Number.isFinite(n))) return 0;
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
}

export async function recordWatchdogEvent(env, deps, rawEvent = {}, options = {}) {
  const endpointRaw = String(rawEvent.endpoint || rawEvent.screenPath || '');
  const endpointLower = endpointRaw.toLowerCase();
  if (
    endpointLower.includes('/api/ktn/watchdog') ||
    endpointLower.includes('/suc-khoe-web')
  ) {
    return { ok: true, ignored: true, reason: 'SELF_LOOP_GUARD' };
  }

  if (isWatchdogNoiseEvent(rawEvent.rawMessage, rawEvent.stack, endpointRaw)) {
    return { ok: true, ignored: true, reason: 'NOISE_FILTERED' };
  }

  const eventKind = String(rawEvent.kind || '').toLowerCase();
  const methodUpper = String(rawEvent.method || '').toUpperCase();
  if (
    eventKind === 'network_timeout' &&
    (endpointLower.includes('/api/ktn/push/subscribe') ||
      endpointLower.includes('/api/ktn/notifications/read') ||
      endpointLower.includes('/api/ktn/teacher/session-action') ||
      (methodUpper === 'DELETE' && endpointLower.includes('/api/ktn/arena/pvp/matchmake')))
  ) {
    return { ok: true, ignored: true, reason: 'BACKGROUND_ABORT_NOISE' };
  }

  const nowMs = getNowMs(deps);
  const nowIso = new Date(nowMs).toISOString();
  const incomingRequestId = String(rawEvent.requestId || '')
    .replace(/[^A-Za-z0-9._:-]/g, '')
    .slice(0, 64);
  const incomingAppVersion = String(rawEvent.appVersion || '')
    .replace(/[^A-Za-z0-9._+-]/g, '')
    .slice(0, 32);
  const incomingQueryKeys = String(rawEvent.queryKeys || '')
    .replace(/[^A-Za-z0-9_, -]/g, '')
    .slice(0, 120);
  const translated = translateToPlainVietnamese(rawEvent);
  const normalizedEndpoint = normalizeWatchdogEndpointForFingerprint(
    rawEvent.endpoint || rawEvent.screenPath || ''
  );
  const fpSeed =
    rawEvent.explicitFingerprint ||
    `${translated.roleBucket}|${rawEvent.kind || 'client_error'}|${normalizedEndpoint}|${translated.normalizedKey}`;
  let fingerprint = (await sha256Hex(fpSeed)).slice(0, 16);

  for (const [rk, rv] of recentRequestIdFingerprints.entries()) {
    if (nowMs - rv.atMs > 30_000) recentRequestIdFingerprints.delete(rk);
  }
  const correlatedByReqId =
    incomingRequestId && eventKind === 'server_500' ? recentRequestIdFingerprints.get(incomingRequestId) : null;
  if (correlatedByReqId && nowMs - correlatedByReqId.atMs <= 30_000) {
    fingerprint = correlatedByReqId.fingerprint;
  } else if (incomingRequestId && eventKind === 'server_500') {
    recentRequestIdFingerprints.set(incomingRequestId, {
      fingerprint,
      source: String(rawEvent.source || ''),
      atMs: nowMs,
    });
    while (recentRequestIdFingerprints.size > 300) {
      const oldestReqId = recentRequestIdFingerprints.keys().next().value;
      if (oldestReqId === undefined) break;
      recentRequestIdFingerprints.delete(oldestReqId);
    }
  }

  const prevLock = isolateFingerprintLocks.get(fingerprint) || Promise.resolve();
  let releaseLock;
  const currentLock = new Promise((resolve) => {
    releaseLock = resolve;
  });
  isolateFingerprintLocks.set(fingerprint, currentLock);
  try {
    await prevLock;
  } catch {}
  try {
  const existing = await loadWatchdogGroupByFingerprint(env, deps, fingerprint);
  const actorEmail = String(rawEvent.actorEmail || '').trim().toLowerCase();
  const actorName = sanitizeUiText(rawEvent.actorName || '', 60);
  const actorLabel = actorName || (actorEmail ? actorEmail : `${translated.roleLabel} (khách)`);
  const actorKey = actorEmail || String(rawEvent.sessionHint || rawEvent.clientIpHash || 'anon');

  const actors = new Set(Array.isArray(existing?.actorKeys) ? existing.actorKeys : []);
  if (actorKey) actors.add(actorKey);
  const actorKeys = Array.from(actors).slice(-100);

  const mutedUntilMs = existing?.mutedUntil ? Date.parse(existing.mutedUntil) : 0;
  const stillMuted = existing?.status === 'muted' && Number.isFinite(mutedUntilMs) && mutedUntilMs > nowMs;
  const isStaleVersionOnResolved = Boolean(
    existing?.status === 'resolved' &&
      existing?.resolvedAppVersion &&
      incomingAppVersion &&
      compareAppVersionStrings(incomingAppVersion, existing.resolvedAppVersion) < 0
  );
  const nextStatus = stillMuted ? 'muted' : isStaleVersionOnResolved ? 'resolved' : 'open';

  const prevCtx = existing && existing.status !== 'resolved' ? (existing.technicalContext || {}) : {};
  const prevSource = String(prevCtx.source || '');
  const curSource = String(rawEvent.source || '');
  const prevLastMs = existing?.lastSeenAt ? Date.parse(existing.lastSeenAt) : 0;
  const isOppositeSource =
    (prevSource === 'server' && curSource === 'client') ||
    (prevSource === 'client' && curSource === 'server');
  const matchedByRequestId = Boolean(
    incomingRequestId &&
      prevCtx.requestId &&
      incomingRequestId === prevCtx.requestId &&
      isOppositeSource
  );
  const isCrossSourceDup = Boolean(
    existing &&
    existing.status !== 'resolved' &&
    eventKind === 'server_500' &&
    isOppositeSource &&
    prevLastMs > 0 &&
    (matchedByRequestId ||
      (Math.abs(nowMs - prevLastMs) <= 15_000 &&
        (String(existing.lastActorEmail || '') === actorEmail ||
          !existing.lastActorEmail ||
          !actorEmail)))
  );

  const isGenericServerMsg = (m) =>
    !m ||
    /^HTTP \d{3}\b|^(?:Homework\s+)?[Ss]torage upload HTTP \d{3}|^Lỗi máy chủ tạm thời|^Thao tác chưa thành công|^Request failed/i.test(
      String(m).trim()
    );
  const incomingMsg = redactWatchdogDiagnostics(rawEvent.rawMessage || '', 500);
  const prevMsg = String(prevCtx.rawMessage || '').slice(0, 500);
  const preferPrevServerMsg = Boolean(
    isCrossSourceDup && prevSource === 'server' && !isGenericServerMsg(prevMsg)
  );
  const mergedRawMessage = preferPrevServerMsg
    ? prevMsg
    : !isGenericServerMsg(incomingMsg)
      ? incomingMsg
      : !isGenericServerMsg(prevMsg)
        ? prevMsg
        : incomingMsg || prevMsg || undefined;

  const incomingStack = redactWatchdogDiagnostics(rawEvent.stack || '', 1000);
  const mergedStack = incomingStack || String(prevCtx.stack || '').slice(0, 1000) || undefined;

  const isUiScreen = (s) => Boolean(s && !s.startsWith('/api/'));
  const incomingScreen = String(rawEvent.screenPath || '').slice(0, 200);
  const prevScreen = String(prevCtx.screenPath || '').slice(0, 200);
  const mergedScreenPath = isUiScreen(incomingScreen)
    ? incomingScreen
    : isUiScreen(prevScreen)
      ? prevScreen
      : incomingScreen || prevScreen;

  const incomingAction = sanitizeUiText(rawEvent.lastActionLabel || '', 80);
  const mergedActionLabel = incomingAction || prevCtx.lastActionLabel || undefined;
  const mergedSource = isCrossSourceDup ? 'merged' : curSource || undefined;

  const keepPrevPlainText = Boolean(
    isCrossSourceDup && curSource === 'server' && isUiScreen(prevScreen)
  );

  const mergedRequestId = incomingRequestId || prevCtx.requestId || undefined;
  const mergedAppVersion = incomingAppVersion || prevCtx.appVersion || undefined;
  const mergedQueryKeys = incomingQueryKeys || prevCtx.queryKeys || undefined;
  const preferPrevRole = Boolean(
    isCrossSourceDup &&
      translated.roleBucket === 'guest' &&
      existing?.roleBucket &&
      existing.roleBucket !== 'guest'
  );
  const effectiveRoleBucket = preferPrevRole ? existing.roleBucket : translated.roleBucket;
  const effectiveRoleLabel = preferPrevRole ? (existing.roleLabel || ROLE_LABEL_MAP[effectiveRoleBucket]) : translated.roleLabel;

  const techCtx = {
    screenPath: mergedScreenPath,
    endpoint: String(rawEvent.endpoint || prevCtx.endpoint || '').slice(0, 200),
    method: String(rawEvent.method || prevCtx.method || '').slice(0, 12),
    statusCode: Number(rawEvent.statusCode || prevCtx.statusCode || 0) || undefined,
    errorCode: String(rawEvent.errorCode || prevCtx.errorCode || '').slice(0, 80) || undefined,
    lastActionLabel: mergedActionLabel,
    rawMessage: mergedRawMessage,
    stack: mergedStack,
    ...(mergedRequestId ? { requestId: mergedRequestId } : {}),
    ...(mergedAppVersion ? { appVersion: mergedAppVersion } : {}),
    ...(mergedQueryKeys ? { queryKeys: mergedQueryKeys } : {}),
    ...(mergedSource ? { source: mergedSource } : {}),
  };

  const group = {
    fingerprint,
    roleBucket: effectiveRoleBucket,
    roleLabel: effectiveRoleLabel,
    severity: translated.severity,
    plainTitle:
      (rawEvent.overridePlainTitle ? scrubVisibleJargon(sanitizeUiText(rawEvent.overridePlainTitle, 160)) : '') ||
      (keepPrevPlainText && existing.plainTitle ? existing.plainTitle : translated.plainTitle),
    plainReason:
      (rawEvent.overridePlainReason ? scrubVisibleJargon(sanitizeUiText(rawEvent.overridePlainReason, 200)) : '') ||
      (keepPrevPlainText && existing.plainReason ? existing.plainReason : translated.plainReason),
    plainScreen:
      keepPrevPlainText && existing.plainScreen ? existing.plainScreen : translated.plainScreen,
    repairKind: translated.repairKind || '',
    repairLabel: translated.repairLabel || '',
    status: nextStatus,
    mutedUntil: stillMuted ? existing.mutedUntil : null,
    count: isCrossSourceDup ? Math.max(1, Number(existing?.count || 1)) : Number(existing?.count || 0) + 1,
    sinceLastAlertCount: isCrossSourceDup
      ? Number(existing?.sinceLastAlertCount || 0)
      : Number(existing?.sinceLastAlertCount || 0) + 1,
    affectedUsersCount: Math.max(1, actorKeys.length),
    actorKeys,
    lastActorEmail: actorEmail || existing?.lastActorEmail || '',
    lastActorLabel: actorEmail ? actorLabel : (isCrossSourceDup && existing?.lastActorLabel ? existing.lastActorLabel : actorLabel),
    deviceLabel: summarizeDeviceLabel(rawEvent.userAgent || '') || existing?.deviceLabel || '',
    firstSeenAt: existing?.firstSeenAt || nowIso,
    lastSeenAt: nowIso,
    lastAlertedAt: existing?.lastAlertedAt || null,
    ...(isStaleVersionOnResolved && existing?.resolvedAt ? { resolvedAt: existing.resolvedAt } : {}),
    ...(isStaleVersionOnResolved && existing?.resolvedAppVersion ? { resolvedAppVersion: existing.resolvedAppVersion } : {}),
    technicalContext: techCtx,
  };
  group.aiPrompt = buildAiFixPrompt(group);

  let telegramSent = false;
  const config = options.existingConfig || (await loadWatchdogConfig(env, deps).catch(() => null));
  const canAlertNow =
    !isCrossSourceDup &&
    options.skipTelegram !== true &&
    group.status === 'open' &&
    (group.severity === 'critical' || group.severity === 'error') &&
    Boolean(config?.botToken && config?.ownerChatId);

  if (canAlertNow) {
    const isUnauthGuestClient =
      curSource === 'client' &&
      (rawEvent?.verifiedSession === false || ((!group.roleBucket || group.roleBucket === 'guest') && !actorEmail));
    if (!globalThis.__ktnGuestTelegramAlertTimestamps) {
      globalThis.__ktnGuestTelegramAlertTimestamps = [];
    }
    globalThis.__ktnGuestTelegramAlertTimestamps = globalThis.__ktnGuestTelegramAlertTimestamps.filter(
      (ts) => ts > nowMs - 10 * 60_000
    );
    const guestBudgetAllowed =
      !isUnauthGuestClient ||
      group.severity === 'critical' ||
      globalThis.__ktnGuestTelegramAlertTimestamps.length < 5;
    const lastAlertMs = group.lastAlertedAt ? Date.parse(group.lastAlertedAt) : 0;
    const cooldownMs = Number(config.cooldownMs || WATCHDOG_COOLDOWN_MS);
    const reopenedAfterResolve = existing?.status === 'resolved';
    if (guestBudgetAllowed && (!lastAlertMs || reopenedAfterResolve || nowMs - lastAlertMs >= cooldownMs)) {
      if (isUnauthGuestClient) {
        globalThis.__ktnGuestTelegramAlertTimestamps.push(nowMs);
      }
      const sendRes = await sendTelegramAlertForGroup(env, deps, config, group, {
        isFlushSummary: Boolean(!reopenedAfterResolve && lastAlertMs && group.sinceLastAlertCount > 1),
      }).catch(() => ({ ok: false }));
      if (sendRes?.ok) {
        telegramSent = true;
        group.lastAlertedAt = nowIso;
        group.sinceLastAlertCount = 0;
      }
    }
  }

  await saveWatchdogGroup(env, deps, group);
  return { ok: true, group, telegramSent };
  } finally {
    if (typeof releaseLock === 'function') releaseLock();
    if (isolateFingerprintLocks.get(fingerprint) === currentLock) {
      isolateFingerprintLocks.delete(fingerprint);
    }
  }
}

export async function recordWatchdogServerError(
  env,
  ctx,
  deps,
  request,
  response,
  session = null,
  options = {}
) {
  try {
    if (!request || !response || Number(response.status) < 500) return null;
    const url = new URL(request.url);
    const p = url.pathname;
    if (p.startsWith('/api/ktn/watchdog') || p.startsWith('/suc-khoe-web')) return null;
    if (!p.startsWith('/api/ktn/') && !p.startsWith('/api/consultations')) return null;

    let bodyJson = null;
    if (typeof options?.preReadBodyText === 'string') {
      if (options.preReadBodyText.trim()) {
        try {
          bodyJson = JSON.parse(options.preReadBodyText);
        } catch {}
      }
    } else {
      try {
        const cloned = response.clone();
        bodyJson = await cloned.json().catch(() => null);
      } catch {
        // ignore clone read failure
      }
    }

    let effectiveRole = session?.role || '';
    let effectiveEmail = session?.email || '';
    const effectiveName = session?.name || '';
    if (!effectiveEmail && url.searchParams.has('mt') && deps && typeof deps.resolveMediaTokenIdentity === 'function') {
      const mtIdentity = await deps.resolveMediaTokenIdentity(request, env).catch(() => null);
      if (mtIdentity) {
        if (mtIdentity.email) effectiveEmail = mtIdentity.email;
        if (!effectiveRole && mtIdentity.role) effectiveRole = mtIdentity.role;
      }
    }
    if (!effectiveRole) {
      effectiveRole = p.includes('/consultations/staff') ? 'advisor' : 'guest';
    }

    let resolvedScreenPath = p;
    const rawClientScreen = String(request.headers.get('X-KTN-Client-Screen') || '').trim();
    if (
      rawClientScreen &&
      rawClientScreen.startsWith('/') &&
      !rawClientScreen.startsWith('/api/') &&
      !rawClientScreen.startsWith('/suc-khoe-web')
    ) {
      resolvedScreenPath = rawClientScreen.split('?')[0].slice(0, 160);
    } else {
      const refHeader = String(request.headers.get('Referer') || '').trim();
      if (refHeader) {
        try {
          const refUrl = new URL(refHeader);
          const refHash = String(refUrl.hash || '');
          const candidate = refHash.startsWith('#/')
            ? refHash.slice(1).split('?')[0]
            : refUrl.pathname.split('?')[0];
          if (candidate && !candidate.startsWith('/api/') && !candidate.startsWith('/suc-khoe-web')) {
            resolvedScreenPath = candidate.slice(0, 160);
          }
        } catch {}
      }
    }

    const queryKeys = Array.from(new Set(Array.from(url.searchParams.keys()).map((k) => k.slice(0, 24))))
      .slice(0, 8)
      .join(', ');
    const requestId = String(
      options?.requestId || request.headers.get('X-KTN-Request-Id') || request.headers.get('cf-ray') || ''
    ).slice(0, 64);
    const clientIp = String(request.headers.get('CF-Connecting-IP') || '').trim();
    const clientIpHash = clientIp ? (await sha256Hex(clientIp)).slice(0, 12) : '';

    const internalErr = options?.internalErr || null;
    const errorCode = String(internalErr?.errorCode || bodyJson?.error || bodyJson?.code || '').trim();
    const rawErrMsg = redactWatchdogDiagnostics(
      internalErr?.message || bodyJson?.message || `HTTP ${response.status}`,
      500
    );
    const stack = redactWatchdogDiagnostics(internalErr?.stack || '', 1000);

    return await recordWatchdogEvent(
      env,
      deps,
      {
        kind: 'server_500',
        source: 'server',
        role: effectiveRole,
        adminTier: session?.adminTier,
        actorEmail: effectiveEmail,
        actorName: effectiveName,
        screenPath: resolvedScreenPath,
        endpoint: p,
        queryKeys,
        requestId,
        clientIpHash,
        method: request.method,
        statusCode: response.status,
        errorCode,
        rawMessage: rawErrMsg,
        stack,
        userAgent: request.headers.get('User-Agent') || '',
      },
      options
    );
  } catch {
    return null;
  }
}

async function resolveSyntheticGroupIfCleared(env, deps, explicitFingerprint, activeFpMap = null) {
  const fp = (await sha256Hex(explicitFingerprint)).slice(0, 16);
  if (activeFpMap && !activeFpMap.has(fp)) {
    return false;
  }
  const existing = activeFpMap ? activeFpMap.get(fp) : await loadWatchdogGroupByFingerprint(env, deps, fp);
  if (existing && existing.status !== 'resolved') {
    existing.status = 'resolved';
    existing.resolvedAt = new Date(getNowMs(deps)).toISOString();
    existing.sinceLastAlertCount = 0;
    await saveWatchdogGroup(env, deps, existing);
    return true;
  }
  return false;
}

const QUOTA_CORE_TABLES = [
  { key: 'ktn_students', label: 'Học viên' },
  { key: 'ktn_classes', label: 'Lớp học' },
  { key: 'ktn_attendance', label: 'Điểm danh' },
  { key: 'ktn_messages', label: 'Tin nhắn lớp' },
  { key: 'ktn_consultations', label: 'Tư vấn' },
  { key: 'ktn_consultation_messages', label: 'Tin tư vấn' },
  { key: 'ktn_notifications', label: 'Thông báo' },
  { key: 'ktn_dlp_alerts', label: 'Nhật ký' },
];

export const WATCHDOG_SYSTEM_LIMITS = [
  {
    key: 'upload_sizes',
    title: 'Dung lượng tệp tải lên tối đa',
    items: [
      { label: 'Ảnh chụp bài & ảnh minh chứng', limit: 'Tối đa 25 MB / ảnh (tự nén gọn)' },
      { label: 'Ảnh minh họa Cẩm nang', limit: 'Tối đa 10 MB / ảnh' },
      { label: 'Quà tặng đính kèm Cẩm nang', limit: 'Tối đa 25 MB / tệp' },
      { label: 'Ghi âm, bài tập, tài liệu & video', limit: 'Tối đa 50 MB / tệp trên kho miễn phí (trần hệ thống 500 MB)' },
    ],
  },
  {
    key: 'rate_limits',
    title: 'Giới hạn tốc độ chống nghẽn (mỗi người)',
    items: [
      { label: 'Nhắn & tra cứu phòng Tư vấn', limit: '30 lượt / phút' },
      { label: 'Tải ảnh, ghi âm & tài liệu lên web', limit: '25 lượt / phút' },
      { label: 'Đăng câu hỏi & trả lời Diễn đàn', limit: '20 lượt / phút' },
      { label: 'Trần điểm tự luyện Đấu trường', limit: '1.200 điểm / ngày' },
    ],
  },
  {
    key: 'retention_rules',
    title: 'Lịch tự dọn dữ liệu cũ (10:00 sáng mỗi ngày)',
    items: [
      { label: 'Bảng lỗi web & hàng chờ chuông báo', limit: 'Tự xóa sau 30 ngày' },
      { label: 'Tệp video gửi trong nhắn tin lớp', limit: 'Tự xóa sau 7 ngày (chữ giữ nguyên)' },
      { label: 'Ảnh minh chứng buổi dạy của giáo viên', limit: 'Lưu đối soát lương 365 ngày' },
      { label: 'Thông báo đã đọc / chưa đọc', limit: '90 ngày (đã đọc) · 180 ngày (chưa đọc)' },
      { label: 'Hồ sơ học viên, điểm danh & học phí', limit: 'Giữ vĩnh viễn (không tự xóa)' },
    ],
  },
  {
    key: 'watchdog_scope',
    title: 'Phạm vi bắt lỗi của Bảng Sức Khỏe Web',
    items: [
      {
        label: 'Tự động phát hiện 24/7',
        limit: 'Lỗi 7 vai trò, sập trang công khai, kẹt đồng bộ bài giảng, đơn thu tiền > 2 giờ, lệch tiền, rớt tin tư vấn & đầy hạn mức >= 80%',
      },
      {
        label: 'Giới hạn ngoài tầm theo dõi',
        limit: 'Không đọc được tin nhắn ngoài Zalo cá nhân hoặc lỗi gõ nhầm chữ/giá tiền do người nhập hợp lệ',
      },
    ],
  },
];

function formatViCount(n) {
  const num = Math.max(0, Math.round(Number(n || 0)));
  try {
    return new Intl.NumberFormat('vi-VN').format(num);
  } catch {
    return String(num);
  }
}

function getConfiguredAiKeyCounts(env = {}) {
  const geminiRaw = String(env?.KTN_GEMINI_KEYS || env?.GEMINI_API_KEY || '').trim();
  const geminiKeys = geminiRaw ? geminiRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const groqKey = String(env?.GROQ_API_KEY || '').trim();
  const geminiCount = geminiKeys.length;
  const groqCount = groqKey ? 1 : 0;
  return { geminiCount, groqCount, totalSources: geminiCount + groqCount };
}

export async function collectWatchdogQuotaMeters(env, deps, options = {}) {
  const nowMs = getNowMs(deps);
  const vnNow = getVnTimeParts(nowMs);
  const [vnYear, vnMonth, vnDay] = vnNow.dateStr.split('-').map(Number);
  const vnStartUtcIso = new Date(Date.UTC(vnYear, vnMonth - 1, vnDay) - 7 * 3600 * 1000).toISOString();

  // 1. Core DB table row counts via HEAD count=exact
  const countResults = await Promise.all(
    QUOTA_CORE_TABLES.map((tbl) =>
      deps
        .supabaseRequest(env, `${tbl.key}?select=*&limit=1`, {
          method: 'HEAD',
          prefer: 'count=exact',
        })
        .catch(() => ({ ok: false, data: [] }))
    )
  );
  const perTable = {};
  let totalRows = 0;
  for (let i = 0; i < QUOTA_CORE_TABLES.length; i++) {
    const tbl = QUOTA_CORE_TABLES[i];
    const r = countResults[i];
    const cnt =
      typeof r?.totalCount === 'number'
        ? r.totalCount
        : r?.ok && Array.isArray(r.data)
          ? r.data.length
          : 0;
    perTable[tbl.key] = cnt;
    totalRows += cnt;
  }
  const dbRowsLimit = 250000;
  const estimatedMb = Math.max(0.5, Math.round(((totalRows * 2.1) / 1024) * 10) / 10);
  const dbPercent = Math.min(100, Math.round((totalRows / dbRowsLimit) * 1000) / 10);

  // 2. Daily Worker traffic requests vs 100,000/day free ceiling
  let reqToday = 0;
  if (deps && typeof deps.getAndFlushTrafficCount === 'function') {
    reqToday = Number(await deps.getAndFlushTrafficCount(env).catch(() => 0)) || 0;
  } else {
    const trRes = await deps
      .supabaseRequest(
        env,
        `ktn_dlp_alerts?id=eq.WD_TRAFFIC_DAILY&room_id=eq.${encodeURIComponent(WATCHDOG_CONFIG_ROOM)}&limit=1`
      )
      .catch(() => ({ ok: false, data: [] }));
    const trRow = trRes?.ok && Array.isArray(trRes.data) && trRes.data[0] ? trRes.data[0] : null;
    if (trRow?.blocked_content) {
      try {
        const parsed = JSON.parse(trRow.blocked_content);
        if (parsed.dateStr === vnNow.dateStr) reqToday = Number(parsed.count || 0);
      } catch {}
    }
  }
  const reqDailyLimit = 100000;
  const reqPercent = Math.min(100, Math.round((reqToday / reqDailyLimit) * 1000) / 10);

  // 3. Consultation AI replies today vs configured sources
  const aiTodayRes = await deps
    .supabaseRequest(
      env,
      `ktn_consultation_messages?sender=eq.bot&created_at=gte.${encodeURIComponent(vnStartUtcIso)}&select=*&limit=1`,
      { method: 'HEAD', prefer: 'count=exact' }
    )
    .catch(() => ({ ok: false, data: [] }));
  const aiToday =
    typeof aiTodayRes?.totalCount === 'number'
      ? aiTodayRes.totalCount
      : aiTodayRes?.ok && Array.isArray(aiTodayRes.data)
        ? aiTodayRes.data.length
        : 0;
  const aiCounts = getConfiguredAiKeyCounts(env);
  const aiDailyLimit =
    aiCounts.totalSources > 0
      ? aiCounts.geminiCount * 1500 + aiCounts.groqCount * 1000
      : env?.KTN_AI_SANDBOX === 'true'
        ? 1000
        : 0;
  const aiPercent = aiDailyLimit > 0 ? Math.min(100, Math.round((aiToday / aiDailyLimit) * 1000) / 10) : 0;

  // 4. Watchdog stored groups vs WATCHDOG_MAX_GROUPS (200)
  let groupsCount = Number.isFinite(Number(options.existingGroupsCount)) ? Number(options.existingGroupsCount) : null;
  if (groupsCount === null) {
    const grpHead = await deps
      .supabaseRequest(
        env,
        `ktn_dlp_alerts?room_id=eq.${encodeURIComponent(WATCHDOG_ERROR_ROOM)}&select=*&limit=1`,
        { method: 'HEAD', prefer: 'count=exact' }
      )
      .catch(() => ({ ok: false, data: [] }));
    if (typeof grpHead?.totalCount === 'number') {
      groupsCount = grpHead.totalCount;
    } else {
      const allG = await loadAllWatchdogGroups(env, deps).catch(() => []);
      groupsCount = allG.length;
    }
  }
  const wdPercent = Math.min(100, Math.round((groupsCount / WATCHDOG_MAX_GROUPS) * 1000) / 10);

  const meterStatus = (pct) => (pct >= 80 ? 'danger' : pct >= 60 ? 'warn' : 'ok');

  return [
    {
      key: 'db_capacity',
      label: 'Kho dữ liệu trung tâm',
      used: totalRows,
      limit: dbRowsLimit,
      percent: dbPercent,
      status: meterStatus(dbPercent),
      usedLabel: `${formatViCount(totalRows)} bản ghi (~${estimatedMb} MB)`,
      limitLabel: '500 MB (~250.000 bản ghi)',
      detail: `Học viên: ${formatViCount(perTable.ktn_students)} · Tin nhắn lớp: ${formatViCount(
        perTable.ktn_messages
      )} · Điểm danh: ${formatViCount(perTable.ktn_attendance)} · Nhật ký: ${formatViCount(perTable.ktn_dlp_alerts)}`,
    },
    {
      key: 'server_requests',
      label: 'Lượt truy cập máy chủ hôm nay',
      used: reqToday,
      limit: reqDailyLimit,
      percent: reqPercent,
      status: meterStatus(reqPercent),
      usedLabel: `${formatViCount(reqToday)} lượt hôm nay`,
      limitLabel: '100.000 lượt / ngày',
      detail: 'Tự đặt lại về 0 lúc 00:00 mỗi ngày (cảnh báo trước khi chạm 80.000 lượt)',
    },
    {
      key: 'ai_replies',
      label: 'Trợ lý tự động Tư vấn hôm nay',
      used: aiToday,
      limit: aiDailyLimit,
      percent: aiPercent,
      status: meterStatus(aiPercent),
      usedLabel: `${formatViCount(aiToday)} câu trả lời hôm nay`,
      limitLabel: aiDailyLimit > 0 ? `${formatViCount(aiDailyLimit)} lượt / ngày` : 'Chưa gắn nguồn dự phòng',
      detail:
        aiCounts.totalSources > 0
          ? `Đang gắn ${aiCounts.totalSources} nguồn dự phòng tự động đổi chiều khi bận`
          : 'Đang chạy ở chế độ thử nghiệm nội bộ',
    },
    {
      key: 'watchdog_storage',
      label: 'Bộ nhớ Bảng Sức Khỏe Web',
      used: groupsCount,
      limit: WATCHDOG_MAX_GROUPS,
      percent: wdPercent,
      status: meterStatus(wdPercent),
      usedLabel: `${formatViCount(groupsCount)} nhóm sự cố`,
      limitLabel: `${WATCHDOG_MAX_GROUPS} nhóm tối đa`,
      detail: 'Tự động xóa các mục cũ quá 30 ngày vào 10:00 sáng để không tốn chỗ',
    },
  ];
}

export async function runWatchdogPatrol(env, deps, options = {}) {
  const nowMs = getNowMs(deps);
  const nowIso = new Date(nowMs).toISOString();
  const baseUrl = String(env?.KTN_CONSULTATION_PUBLIC_URL || 'https://khongtunhi.com').replace(/\/+$/, '');
  const existingGroups = Array.isArray(options.existingGroups)
    ? options.existingGroups
    : await loadAllWatchdogGroups(env, deps).catch(() => []);
  const existingSnapshot =
    options.existingSnapshot !== undefined
      ? options.existingSnapshot
      : options.probePublicPages === false || options.refreshQuotaMeters === false || options.checkDrift === false
        ? await loadPatrolSnapshot(env, deps).catch(() => null)
        : null;
  const activeFpMap = new Map(
    existingGroups.filter((g) => g && g.fingerprint && g.status !== 'resolved').map((g) => [g.fingerprint, g])
  );
  const infraLights = [];

  // 1. Public pages check (run when probePublicPages !== false and deps.probeFetch or real URL)
  const shouldProbePublicPages = options.probePublicPages !== false;
  const canProbeHttp =
    shouldProbePublicPages &&
    (typeof deps?.probeFetch === 'function' ||
      (!String(env?.SUPABASE_URL || '').includes('mock-supabase.local') && /^https:\/\//.test(baseUrl)));
  const probeRoutes = [
    { path: '/', label: 'Trang chủ' },
    { path: '/tu-van', label: 'Trang Tư vấn' },
    { path: '/hoc', label: 'Cổng Sổ Liên Lạc' },
    { path: '/blog', label: 'Trang Cẩm nang' },
    { path: '/gia-su', label: 'Trang Gia sư' },
    { path: '/course-online', label: 'Trang Khóa học' },
    { path: '/book-list', label: 'Kho Sách' },
    { path: '/flashcards/', label: 'Trang Thẻ từ vựng' },
    { path: '/flashcards/sw.js', label: 'Tệp học thẻ không cần mạng' },
  ];

  if (!shouldProbePublicPages) {
    const prevPublicLight = Array.isArray(existingSnapshot?.infraLights)
      ? existingSnapshot.infraLights.find((x) => x && x.key === 'public_pages')
      : null;
    infraLights.push(
      prevPublicLight || {
        key: 'public_pages',
        label: INFRA_LABELS.public_pages,
        status: 'ok',
        summary: 'Các trang công khai sẵn sàng',
      }
    );
  } else if (canProbeHttp) {
    const pFetch = typeof deps?.probeFetch === 'function' ? deps.probeFetch : getFetchImpl(deps);
    let okCount = 0;
    let totalMs = 0;
    const downRoutes = [];
    for (const r of probeRoutes) {
      const t0 = Date.now();
      let st = 0;
      let errStr = '';
      try {
        const res = await pFetch(`${baseUrl}${r.path}`, {
          method: 'GET',
          redirect: 'manual',
          headers: { 'User-Agent': 'KTN-Watchdog-Patrol/1.0', 'X-KTN-Watchdog-Probe': '1' },
        }, env);
        st = Number(res?.status || 0);
        try { await res?.body?.cancel?.(); } catch {}
      } catch (err) {
        errStr = err?.message || 'FETCH_ERROR';
      }
      totalMs += Math.max(1, Date.now() - t0);
      const healthy = st >= 200 && st < 400;
      const fpKey = `patrol|probe_down|${r.path}`;
      if (healthy) {
        okCount++;
        await resolveSyntheticGroupIfCleared(env, deps, fpKey, activeFpMap).catch(() => null);
      } else {
        downRoutes.push(r.label);
        await recordWatchdogEvent(
          env,
          deps,
          {
            explicitFingerprint: fpKey,
            kind: 'probe_down',
            role: 'guest',
            screenPath: r.path,
            screenLabel: r.label,
            endpoint: r.path,
            statusCode: st || 503,
            errorCode: errStr || `HTTP_${st || 0}`,
            rawMessage: errStr || `Public route ${r.path} returned HTTP ${st}`,
          },
          { existingConfig: options.existingConfig }
        ).catch(() => null);
      }
    }
    const avgMs = Math.round(totalMs / probeRoutes.length);
    infraLights.push({
      key: 'public_pages',
      label: INFRA_LABELS.public_pages,
      status: downRoutes.length > 0 ? 'down' : 'ok',
      summary:
        downRoutes.length > 0
          ? `Đang trục trặc ở: ${downRoutes.join(', ')}`
          : `${okCount}/${probeRoutes.length} trang mở bình thường (${avgMs} ms)`,
    });
  } else {
    infraLights.push({
      key: 'public_pages',
      label: INFRA_LABELS.public_pages,
      status: 'ok',
      summary: 'Chế độ kiểm thử cục bộ — các tuyến chính sẵn sàng',
    });
  }

  // 2. Database check
  const dbT0 = Date.now();
  const dbRes = await deps
    .supabaseRequest(env, 'ktn_payment_config?select=id&limit=1')
    .catch((err) => ({ ok: false, status: 500, error: err?.message }));
  const dbMs = Math.max(1, Date.now() - dbT0);
  const dbFp = 'patrol|database|ping';
  if (dbRes?.ok) {
    await resolveSyntheticGroupIfCleared(env, deps, dbFp, activeFpMap).catch(() => null);
    infraLights.push({
      key: 'database',
      label: INFRA_LABELS.database,
      status: 'ok',
      summary: `Kết nối ổn định (${dbMs} ms)`,
    });
  } else {
    await recordWatchdogEvent(env, deps, {
      explicitFingerprint: dbFp,
      kind: 'server_500',
      role: 'senior',
      screenPath: '/admin/overview',
      endpoint: 'database/health',
      statusCode: dbRes?.status || 500,
      errorCode: 'DATABASE_UNREACHABLE',
      rawMessage: dbRes?.error || 'Supabase health query failed',
      overridePlainTitle: 'Cơ sở dữ liệu phản hồi chậm hoặc mất kết nối',
      overridePlainReason: 'Hệ thống kiểm tra không đọc được dữ liệu từ kho lưu trữ trung tâm.',
    }, { existingConfig: options.existingConfig }).catch(() => null);
    infraLights.push({
      key: 'database',
      label: INFRA_LABELS.database,
      status: 'down',
      summary: 'Không phản hồi — cần kiểm tra ngay',
    });
  }

  // 3. Cross-role silent operational drift checks
  const driftSummary = { stuckProvisioning: 0, paidOrdersStuck: 0, paymentMismatch: 0, consultFailed: 0, stuckPush: 0 };

  // 3a. Failed provisioning jobs (last 7d) -> ops role
  const cutoff7d = new Date(nowMs - 7 * 86400 * 1000).toISOString();
  const provRes = await deps
    .supabaseRequest(
      env,
      `ktn_provisioning_jobs?status=eq.failed&created_at=gte.${encodeURIComponent(cutoff7d)}&select=operation_id,target_email,error_message&limit=10`
    )
    .catch(() => ({ ok: false, data: [] }));
  const failedJobs = provRes?.ok && Array.isArray(provRes.data) ? provRes.data : [];
  const provFp = 'patrol|drift|provisioning_failed';
  if (failedJobs.length > 0) {
    driftSummary.stuckProvisioning = failedJobs.length;
    await recordWatchdogEvent(env, deps, {
      explicitFingerprint: provFp,
      kind: 'provisioning_failed',
      role: 'ops',
      actorEmail: failedJobs[0]?.target_email || '',
      screenPath: '/admin/students',
      endpoint: '/api/ktn/sync/reconcile',
      errorCode: 'PROVISIONING_FAILED',
      rawMessage: `${failedJobs.length} failed provisioning job(s): ${failedJobs[0]?.error_message || failedJobs[0]?.operation_id}`,
      overridePlainTitle: `Có ${failedJobs.length} học viên bị kẹt đồng bộ tài khoản / khóa học`,
      overridePlainReason: 'Tạo hoặc cấp khóa học chưa đồng bộ trọn vẹn sang hệ thống bài giảng.',
    }, { existingConfig: options.existingConfig }).catch(() => null);
  } else if (provRes?.ok) {
    await resolveSyntheticGroupIfCleared(env, deps, provFp, activeFpMap).catch(() => null);
  }

  // 3b. Paid orders still pending approval > 2 hours -> senior role
  const cutoff2h = new Date(nowMs - 2 * 3600 * 1000).toISOString();
  const paidRes = await deps
    .supabaseRequest(
      env,
      `ktn_orders?payment_status=eq.paid&approval_status=eq.pending&updated_at=lt.${encodeURIComponent(cutoff2h)}&select=order_id,student_email,course_name&limit=10`
    )
    .catch(() => ({ ok: false, data: [] }));
  const stuckPaidOrders = paidRes?.ok && Array.isArray(paidRes.data) ? paidRes.data : [];
  const paidFp = 'patrol|drift|paid_orders_stuck';
  if (stuckPaidOrders.length > 0) {
    driftSummary.paidOrdersStuck = stuckPaidOrders.length;
    await recordWatchdogEvent(env, deps, {
      explicitFingerprint: paidFp,
      kind: 'paid_order_stuck',
      role: 'senior',
      actorEmail: stuckPaidOrders[0]?.student_email || '',
      screenPath: '/admin/orders',
      endpoint: '/api/ktn/orders',
      errorCode: 'PAID_ORDER_PENDING_OVER_2H',
      rawMessage: `${stuckPaidOrders.length} paid order(s) stuck pending approval: ${stuckPaidOrders[0]?.order_id}`,
      overridePlainTitle: `Có ${stuckPaidOrders.length} đơn đã thanh toán chưa duyệt mở khóa quá 2 giờ`,
      overridePlainReason: 'Khách đã chuyển khoản thành công nhưng tài khoản học vẫn đang chờ duyệt cấp khóa.',
    }, { existingConfig: options.existingConfig }).catch(() => null);
  } else if (paidRes?.ok) {
    await resolveSyntheticGroupIfCleared(env, deps, paidFp, activeFpMap).catch(() => null);
  }

  // 3c. Consultation payment mismatches (last 7d) -> advisor role
  const payMismatchRes = await deps
    .supabaseRequest(
      env,
      `ktn_consultation_payments?status=in.(mismatch,needs_review)&updated_at=gte.${encodeURIComponent(cutoff7d)}&select=transaction_id,order_id,status&limit=10`
    )
    .catch(() => ({ ok: false, data: [] }));
  const mismatches = payMismatchRes?.ok && Array.isArray(payMismatchRes.data) ? payMismatchRes.data : [];
  const mismatchFp = 'patrol|drift|payment_mismatch';
  if (mismatches.length > 0) {
    driftSummary.paymentMismatch = mismatches.length;
    await recordWatchdogEvent(env, deps, {
      explicitFingerprint: mismatchFp,
      kind: 'payment_mismatch',
      role: 'advisor',
      screenPath: '/admin/orders',
      endpoint: '/api/ktn/consultations/sepay',
      errorCode: 'PAYMENT_MISMATCH',
      rawMessage: `${mismatches.length} payment(s) flagged mismatch/needs_review (${mismatches[0]?.order_id})`,
      overridePlainTitle: `Có ${mismatches.length} giao dịch chuyển khoản lệch số tiền cần đối soát`,
      overridePlainReason: 'Tiền khách chuyển khác với giá trị đơn nên hệ thống chưa tự động mở khóa.',
    }, { existingConfig: options.existingConfig }).catch(() => null);
  } else if (payMismatchRes?.ok) {
    await resolveSyntheticGroupIfCleared(env, deps, mismatchFp, activeFpMap).catch(() => null);
  }

  // 3d. Failed consultation outbox messages (last 24h) -> advisor role
  const cutoff24h = new Date(nowMs - 86400 * 1000).toISOString();
  const msgFailRes = await deps
    .supabaseRequest(
      env,
      `ktn_consultation_messages?delivery=eq.failed&sender=in.(advisor,manager)&created_at=gte.${encodeURIComponent(cutoff24h)}&select=id,consultation_id&limit=10`
    )
    .catch(() => ({ ok: false, data: [] }));
  const failedMsgs = msgFailRes?.ok && Array.isArray(msgFailRes.data) ? msgFailRes.data : [];
  const msgFp = 'patrol|drift|consult_delivery_failed';
  if (failedMsgs.length > 0) {
    driftSummary.consultFailed = failedMsgs.length;
    await recordWatchdogEvent(env, deps, {
      explicitFingerprint: msgFp,
      kind: 'consultation_delivery_failed',
      role: 'advisor',
      screenPath: '/admin/consultations',
      endpoint: '/api/ktn/consultations',
      errorCode: 'CONSULTATION_DELIVERY_FAILED',
      rawMessage: `${failedMsgs.length} advisor/manager consultation message(s) failed delivery`,
    }, { existingConfig: options.existingConfig }).catch(() => null);
  } else if (msgFailRes?.ok) {
    await resolveSyntheticGroupIfCleared(env, deps, msgFp, activeFpMap).catch(() => null);
  }

  // 3e. Push delivery rows stuck QUEUED > 35 min (past the 15-min cleanup window) -> ops role
  const cutoff35m = new Date(nowMs - 35 * 60 * 1000).toISOString();
  const stuckPushRes = await deps
    .supabaseRequest(
      env,
      `ktn_push_delivery_logs?status=eq.QUEUED&queued_at=lt.${encodeURIComponent(cutoff35m)}&select=id,event_type,queued_at&limit=10`,
      { prefer: 'count=exact' }
    )
    .catch(() => ({ ok: false, data: [] }));
  const stuckPushRows = stuckPushRes?.ok && Array.isArray(stuckPushRes.data) ? stuckPushRes.data : [];
  const stuckPushCount =
    typeof stuckPushRes?.totalCount === 'number' ? stuckPushRes.totalCount : stuckPushRows.length;
  const pushFp = 'patrol|drift|push_queue_stuck';
  if (stuckPushCount > 0) {
    driftSummary.stuckPush = stuckPushCount;
    await recordWatchdogEvent(
      env,
      deps,
      {
        explicitFingerprint: pushFp,
        kind: 'push_queue_stuck',
        role: 'ops',
        screenPath: '/admin/overview',
        endpoint: 'cron/push-cleanup',
        errorCode: 'PUSH_QUEUE_STUCK',
        rawMessage: `${stuckPushCount} push delivery row(s) stuck QUEUED > 35m (sample: ${stuckPushRows[0]?.event_type || 'unknown'})`,
      },
      { existingConfig: options.existingConfig }
    ).catch(() => null);
  } else if (stuckPushRes?.ok) {
    await resolveSyntheticGroupIfCleared(env, deps, pushFp, activeFpMap).catch(() => null);
  }

  // 4. Media storage & AI/Payments infra lights
  infraLights.push({
    key: 'media_storage',
    label: INFRA_LABELS.media_storage,
    status: failedJobs.length > 0 ? 'degraded' : 'ok',
    summary:
      failedJobs.length > 0
        ? `Có ${failedJobs.length} lượt cấp khóa bị kẹt cần bấm đồng bộ lại`
        : 'Kho bài giảng & tệp đính kèm sẵn sàng',
  });

  const hasAiKeys = Boolean(
    String(env?.GEMINI_API_KEY || env?.KTN_GEMINI_KEYS || env?.GROQ_API_KEY || '').trim() ||
      env?.KTN_AI_SANDBOX === 'true'
  );
  const aiStatus =
    !hasAiKeys || stuckPaidOrders.length > 0 || mismatches.length > 0 ? 'degraded' : 'ok';
  infraLights.push({
    key: 'ai_payments',
    label: INFRA_LABELS.ai_payments,
    status: aiStatus,
    summary:
      stuckPaidOrders.length > 0
        ? `Có ${stuckPaidOrders.length} đơn đã thu tiền chờ duyệt mở khóa`
        : mismatches.length > 0
          ? `Có ${mismatches.length} giao dịch lệch tiền cần kiểm tra`
          : hasAiKeys
            ? 'Trợ lý tư vấn & luồng thanh toán sẵn sàng'
            : 'Chưa gắn khóa AI trực tuyến',
  });

  const shouldRefreshQuotaMeters = options.refreshQuotaMeters !== false;
  const quotaMeters = shouldRefreshQuotaMeters
    ? await collectWatchdogQuotaMeters(env, deps, { existingGroupsCount: existingGroups.length }).catch(() => [])
    : Array.isArray(existingSnapshot?.quotaMeters)
      ? existingSnapshot.quotaMeters
      : [];

  const snapshot = {
    lastPatrolAt: nowIso,
    infraLights,
    driftSummary,
    quotaMeters,
  };

  if (shouldRefreshQuotaMeters) {
    for (const m of snapshot.quotaMeters) {
      const quotaFp = `patrol|quota_high|${m.key}`;
      if (Number(m.percent || 0) >= 80) {
        await recordWatchdogEvent(
          env,
          deps,
          {
            explicitFingerprint: quotaFp,
            kind: 'quota_high',
            role: 'senior',
            severity: Number(m.percent) >= 95 ? 'critical' : 'error',
            screenPath: '/suc-khoe-web',
            endpoint: `quota/${m.key}`,
            errorCode: `QUOTA_${m.key.toUpperCase()}_HIGH`,
            rawMessage: `${m.label}: ${m.usedLabel} / ${m.limitLabel} (${m.percent}%)`,
            overridePlainTitle: `Hạn mức "${m.label}" đã dùng tới ${m.percent}%`,
            overridePlainReason: `Đang ở mức ${m.usedLabel} trên trần miễn phí ${m.limitLabel} — cần dọn bớt hoặc nâng gói trước khi đầy.`,
          },
          { existingConfig: options.existingConfig }
        ).catch(() => null);
      } else {
        await resolveSyntheticGroupIfCleared(env, deps, quotaFp, activeFpMap).catch(() => null);
      }
    }
  }

  await savePatrolSnapshot(env, deps, snapshot).catch((err) => {
    console.warn('[Watchdog] savePatrolSnapshot failed:', err?.message || err);
    return null;
  });
  return { ok: true, ...snapshot, groups: existingGroups };
}

export async function executeWatchdogRepair(env, deps, fingerprint) {
  const group = await loadWatchdogGroupByFingerprint(env, deps, fingerprint);
  if (!group) return { ok: false, message: 'Không tìm thấy thẻ lỗi này.' };

  const repairKind = group.repairKind || '';
  if (!repairKind) {
    return {
      ok: false,
      message: 'Lỗi này thuộc loại cần sửa mã hoặc kiểm tra thủ công — bạn bấm Chép gửi AI sửa nhé.',
    };
  }

  const nowIso = new Date(getNowMs(deps)).toISOString();
  if (repairKind === 'reconcile_sync') {
    const recRes =
      deps && typeof deps.reconcileFailedProvisioning === 'function'
        ? await deps.reconcileFailedProvisioning(env).catch((e) => ({ ok: false, message: e?.message }))
        : { ok: false, message: 'Chưa gắn bộ đồng bộ lại.' };
    if (!recRes?.ok) {
      return { ok: false, message: recRes?.message || 'Chưa đồng bộ lại được lúc này.' };
    }
    group.status = 'resolved';
    group.resolvedAt = nowIso;
    group.sinceLastAlertCount = 0;
    await saveWatchdogGroup(env, deps, group);
    return { ok: true, message: recRes.message || 'Đã chạy đồng bộ lại và xử lý xong mục kẹt.', group };
  }

  if (repairKind === 'run_patrol') {
    await runWatchdogPatrol(env, deps, { fromAction: true });
    const refreshed = await loadWatchdogGroupByFingerprint(env, deps, fingerprint);
    if (refreshed?.status === 'resolved') {
      return { ok: true, message: 'Đã quét kiểm tra lại: trang đã hoạt động bình thường trở lại!', group: refreshed };
    }
    return { ok: true, message: 'Đã quét kiểm tra lại, nhưng trang vẫn đang báo trục trặc.', group: refreshed || group };
  }

  if (repairKind === 'clear_stale_push') {
    const cutoff15m = new Date(getNowMs(deps) - 15 * 60 * 1000).toISOString();
    await deps
      .supabaseRequest(env, `ktn_push_delivery_logs?status=eq.QUEUED&queued_at=lt.${encodeURIComponent(cutoff15m)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { status: 'FAILED', gateway_error: 'WATCHDOG_MANUAL_CLEAR', updated_at: nowIso },
      })
      .catch(() => null);
    group.status = 'resolved';
    group.resolvedAt = nowIso;
    group.sinceLastAlertCount = 0;
    await saveWatchdogGroup(env, deps, group);
    return { ok: true, message: 'Đã dọn sạch hàng chờ thông báo bị kẹt.', group };
  }

  return { ok: false, message: 'Không hỗ trợ tự sửa cho loại lỗi này.' };
}

function buildSummaryOverviewFromState(snapshot, rawGroups = [], nowMs = Date.now()) {
  const groups = [];
  for (const g of rawGroups) {
    if (g.status === 'muted' && g.mutedUntil && Date.parse(g.mutedUntil) <= nowMs) {
      g.status = 'open';
      g.mutedUntil = null;
    }
    g.aiPrompt = buildAiFixPrompt(g);
    groups.push(g);
  }

  const roleLights = WATCHDOG_ROLES.map((r) => {
    const active = groups.filter((g) => g.roleBucket === r.key && g.status === 'open');
    const actionable = active.filter((g) => g.severity === 'critical' || g.severity === 'error');
    const warnings = active.filter((g) => g.severity === 'warning');
    return {
      key: r.key,
      label: r.label,
      actionableCount: actionable.length,
      warningCount: warnings.length,
      totalCount: active.length,
      status: actionable.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'ok',
    };
  });

  const openCriticalAndError = groups.filter(
    (g) => g.status === 'open' && (g.severity === 'critical' || g.severity === 'error')
  ).length;
  const openWarning = groups.filter((g) => g.status === 'open' && g.severity === 'warning').length;
  const resolvedCount = groups.filter((g) => g.status === 'resolved' || g.status === 'muted').length;
  const quotaMeters = Array.isArray(snapshot?.quotaMeters) ? snapshot.quotaMeters : [];

  return {
    counts: { openCriticalAndError, openWarning, resolvedCount },
    roleLights,
    groups,
    quotaMeters,
  };
}

async function buildOverviewPayload(env, deps) {
  const [config, snapshot, rawGroups, rawAutofixJobs] = await Promise.all([
    loadWatchdogConfig(env, deps),
    loadPatrolSnapshot(env, deps),
    loadAllWatchdogGroups(env, deps),
    loadRecentAutofixJobs(env, deps, 8),
  ]);

  const nowMs = getNowMs(deps);
  await reapStuckAutofixDeployJobs(env, deps, rawAutofixJobs, config, nowMs);
  const { counts, roleLights, groups } = buildSummaryOverviewFromState(snapshot, rawGroups, nowMs);
  const { openCriticalAndError, openWarning, resolvedCount } = counts;

  const infraLights =
    Array.isArray(snapshot?.infraLights) && snapshot.infraLights.length > 0
      ? snapshot.infraLights
      : [
          { key: 'public_pages', label: INFRA_LABELS.public_pages, status: 'ok', summary: 'Bấm Quét kiểm tra để đo phản hồi trực tiếp' },
          { key: 'database', label: INFRA_LABELS.database, status: 'ok', summary: 'Sẵn sàng' },
          { key: 'media_storage', label: INFRA_LABELS.media_storage, status: 'ok', summary: 'Sẵn sàng' },
          { key: 'ai_payments', label: INFRA_LABELS.ai_payments, status: 'ok', summary: 'Sẵn sàng' },
        ];

  const startLink =
    config.botUsername && config.pairingCode
      ? `https://t.me/${encodeURIComponent(config.botUsername)}?start=${encodeURIComponent(config.pairingCode)}`
      : '';

  let quotaMeters =
    Array.isArray(snapshot?.quotaMeters) && snapshot.quotaMeters.length > 0 ? snapshot.quotaMeters : null;
  if (!quotaMeters) {
    quotaMeters = await collectWatchdogQuotaMeters(env, deps, { existingGroupsCount: groups.length }).catch(() => []);
    if (quotaMeters.length > 0) {
      await savePatrolSnapshot(env, deps, {
        ...(snapshot || {}),
        infraLights,
        quotaMeters,
      }).catch(() => null);
    }
  } else {
    // Update live today counters quickly for request traffic & group storage count
    const liveGroupsIdx = quotaMeters.findIndex((m) => m.key === 'watchdog_storage');
    if (liveGroupsIdx >= 0) {
      const wdPct = Math.min(100, Math.round((groups.length / WATCHDOG_MAX_GROUPS) * 1000) / 10);
      quotaMeters[liveGroupsIdx] = {
        ...quotaMeters[liveGroupsIdx],
        used: groups.length,
        percent: wdPct,
        status: wdPct >= 80 ? 'danger' : wdPct >= 60 ? 'warn' : 'ok',
        usedLabel: `${formatViCount(groups.length)} nhóm sự cố`,
      };
    }
    if (deps && typeof deps.getAndFlushTrafficCount === 'function') {
      const freshReq = Number(await deps.getAndFlushTrafficCount(env).catch(() => -1));
      const reqIdx = quotaMeters.findIndex((m) => m.key === 'server_requests');
      if (freshReq >= 0 && reqIdx >= 0) {
        const reqLim = Number(quotaMeters[reqIdx].limit || 100000);
        const reqPct = Math.min(100, Math.round((freshReq / reqLim) * 1000) / 10);
        quotaMeters[reqIdx] = {
          ...quotaMeters[reqIdx],
          used: freshReq,
          percent: reqPct,
          status: reqPct >= 80 ? 'danger' : reqPct >= 60 ? 'warn' : 'ok',
          usedLabel: `${formatViCount(freshReq)} lượt hôm nay`,
        };
      }
    }
  }

  return {
    ok: true,
    lastPatrolAt: snapshot?.lastPatrolAt || null,
    counts: { openCriticalAndError, openWarning, resolvedCount },
    roleLights,
    infraLights,
    quotaMeters,
    systemLimits: WATCHDOG_SYSTEM_LIMITS,
    autofix: {
      configured: Boolean(config.githubPat && config.autofixSecret),
      autoDeployOnMainCi: config.autoDeployOnMainCi !== false,
      cloudUrl: ANTIGRAVITY_CLOUD_URL,
      googleEmail: config.geminiAccountEmail || '',
      lastDeployedSha: config.lastDeployedSha ? config.lastDeployedSha.slice(0, 7) : '',
      jobs: (rawAutofixJobs || []).map((j) => ({
        jobId: j.jobId,
        branch: j.branch || 'main',
        shortSha: (j.proposedSha || j.deployedCommit || '').slice(0, 7),
        status: j.status,
        ciStatus: j.ciStatus || 'unknown',
        ciLabelVi: sanitizeUiText(scrubVisibleJargon(j.ciLabelVi || ''), 80),
        plainSummary: sanitizeUiText(scrubVisibleJargon(j.plainSummary || ''), 140),
        summaryVi: sanitizeUiText(scrubVisibleJargon(j.summaryVi || ''), 300),
        errorReason: sanitizeUiText(scrubVisibleJargon(j.errorReason || ''), 480),
        changedFilesCount: Array.isArray(j.changedFiles) ? j.changedFiles.length : 0,
        fingerprint: j.fingerprint || '',
        createdAt: j.createdAt,
        updatedAt: j.updatedAt,
      })),
    },
    groups,
    telegram: {
      paired: Boolean(config.botToken && config.ownerChatId),
      botTokenConfigured: Boolean(config.botToken),
      botUsername: config.botUsername || '',
      ownerLabel: config.ownerLabel || '',
      startLink,
    },
  };
}

function buildTelegramSummaryHtml(overview, titlePrefix = '🛡️ TỔNG QUAN SỨC KHỎE WEB KTN') {
  const c = overview.counts || {};
  const lines = [`<b>${escapeTelegramHtml(titlePrefix)}</b>`, ''];
  if ((c.openCriticalAndError || 0) === 0 && (c.openWarning || 0) === 0) {
    lines.push('🟢 Toàn bộ 7 vai trò và hệ thống đang chạy êm.');
  } else {
    lines.push(`🔴 Lỗi cần sửa: <b>${c.openCriticalAndError || 0}</b> · 🟡 Lỗi nhẹ: <b>${c.openWarning || 0}</b>`);
  }
  lines.push('');
  lines.push('<b>7 Vai trò:</b>');
  for (const r of overview.roleLights || []) {
    const icon = r.actionableCount > 0 ? '🔴' : r.warningCount > 0 ? '🟡' : '🟢';
    const tail = r.actionableCount > 0 ? `${r.actionableCount} lỗi` : r.warningCount > 0 ? `${r.warningCount} nhẹ` : 'Êm';
    lines.push(`${icon} ${escapeTelegramHtml(r.label)}: <b>${tail}</b>`);
  }
  const openList = (overview.groups || [])
    .filter((g) => g.status === 'open' && (g.severity === 'critical' || g.severity === 'error'))
    .slice(0, 5);
  if (openList.length > 0) {
    lines.push('');
    lines.push('<b>Việc cần ưu tiên:</b>');
    for (const g of openList) {
      lines.push(`• [${escapeTelegramHtml(g.roleLabel)}] ${escapeTelegramHtml(g.plainTitle)} (${g.count} lần)`);
    }
  }
  const qList = Array.isArray(overview.quotaMeters) ? overview.quotaMeters : [];
  const dbMeter = qList.find((m) => m.key === 'db_capacity');
  const reqMeter = qList.find((m) => m.key === 'server_requests');
  if (dbMeter || reqMeter) {
    lines.push('');
    const parts = [];
    if (dbMeter) parts.push(`Kho dữ liệu: <b>${dbMeter.percent}%</b>`);
    if (reqMeter) parts.push(`Truy cập hôm nay: <b>${escapeTelegramHtml(reqMeter.usedLabel)}</b>`);
    lines.push(`📊 ${parts.join(' · ')}`);
  }
  return lines.join('\n');
}

async function buildBotMenuKeyboard(env, nowMs, config = null) {
  const magicToken = await signWatchdogOwnerToken(env, 86400 * 3, nowMs, {
    passcodeHash: config?.ownerPasscodeHash || '',
  });
  return {
    inline_keyboard: [
      [{ text: '📊 Mở Bảng Sức Khỏe Web', url: buildPublicDashboardUrl(env, magicToken) }],
      [
        { text: '☁️ Mở Antigravity Cloud', url: ANTIGRAVITY_CLOUD_URL },
        { text: '🚀 Phát hành bản mới', callback_data: 'wd:prep_dep:' },
      ],
      [
        { text: '🔄 Xem tổng quan', callback_data: 'wd:menu:overview' },
        { text: '🔍 Quét kiểm tra ngay', callback_data: 'wd:menu:patrol' },
      ],
    ],
  };
}

async function sendDeployApprovalCard(env, deps, config, chatId, prepRes) {
  if (!prepRes?.ok || !prepRes?.job) {
    await telegramCall(deps, config.botToken, 'sendMessage', {
      chat_id: chatId,
      text: `⚠️ ${escapeTelegramHtml(prepRes?.message || 'Chưa tìm thấy bản sửa mới trên kho mã.')}`,
      parse_mode: 'HTML',
    });
    return;
  }
  const job = prepRes.job;
  const magicToken = await signWatchdogOwnerToken(env, 86400 * 3, getNowMs(deps), {
    passcodeHash: config?.ownerPasscodeHash || '',
  });
  await telegramCall(deps, config.botToken, 'sendMessage', {
    chat_id: chatId,
    text:
      `🚀 <b>SẴN SÀNG PHÁT HÀNH LÊN WEB THẬT — CHỜ BẠN DUYỆT</b>\n\n` +
      `<b>Nguồn:</b> ${escapeTelegramHtml(job.plainSummary || 'Bản cập nhật mới')}\n` +
      `<b>Nội dung:</b> ${escapeTelegramHtml(job.summaryVi || 'Sẵn sàng đưa lên web')}\n\n` +
      `<i>Bấm nút xanh bên dưới để máy chủ tự chạy kiểm tra an toàn và cập nhật ra khongtunhi.com (~1–2 phút).</i>`,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '🚀 Duyệt đưa lên web thật', callback_data: `wd:af_ok:${job.jobId}` },
          { text: '❌ Bỏ qua', callback_data: `wd:af_no:${job.jobId}` },
        ],
        [{ text: '📊 Mở Bảng Sức Khỏe Web', url: buildPublicDashboardUrl(env, magicToken) }],
      ],
    },
  });
}

async function handleTelegramWebhook(request, env, deps) {
  const config = await loadWatchdogConfig(env, deps);
  if (!config.botToken) {
    return deps.jsonResponse({ ok: false, error: 'BOT_NOT_CONFIGURED' }, 404);
  }
  if (!config.webhookSecret || String(config.webhookSecret).trim().length < 12) {
    return deps.jsonResponse({ ok: false, error: 'TELEGRAM_WEBHOOK_SECRET_REQUIRED' }, 503);
  }
  const incomingSecret = String(request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '');
  if (!constantTimeEqual(incomingSecret, config.webhookSecret)) {
    return deps.jsonResponse({ ok: false, error: 'INVALID_TELEGRAM_SECRET' }, 403);
  }

  const update = await request.json().catch(() => null);
  if (!update || typeof update !== 'object') {
    return deps.jsonResponse({ ok: true });
  }
  const nowMs = getNowMs(deps);

  // 1. Handle messages (/start <pairingCode>, /trangthai, /kiemtra)
  const msg = update.message;
  if (msg && msg.chat && msg.chat.id !== undefined) {
    const chatId = String(msg.chat.id);
    const text = String(msg.text || '').trim();
    const senderLabel = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ').trim() ||
      (msg.from?.username ? `@${msg.from.username}` : `Chat ${chatId}`);

    const isStartCmd = /^\/start(?:@\S+)?(?:\s|$)/i.test(text);
    const isBareStartCmd = /^\/start(?:@\S+)?$/i.test(text);
    const arg = isStartCmd ? text.replace(/^\/start(?:@\S+)?\s*/i, '').trim() : '';
    const isPrivateChat =
      (!msg.chat.type || msg.chat.type === 'private') && !String(chatId).startsWith('-');
    const pairNotExpired = !config.pairingExpiresAt || Date.parse(config.pairingExpiresAt) > nowMs;
    const bareStartNotExpired =
      !config.pairingBareStartExpiresAt || Date.parse(config.pairingBareStartExpiresAt) > nowMs;
    const hasExactCode =
      isPrivateChat &&
      isStartCmd &&
      Boolean(arg) &&
      Boolean(config.pairingCode) &&
      constantTimeEqual(arg, config.pairingCode) &&
      pairNotExpired;
    const isFirstOwnerClaim =
      isPrivateChat &&
      isBareStartCmd &&
      !config.ownerChatId &&
      Boolean(config.pairingCode) &&
      pairNotExpired &&
      bareStartNotExpired;

    if (hasExactCode || isFirstOwnerClaim) {
      const nextCfg = await saveWatchdogConfig(env, deps, {
        ownerChatId: chatId,
        ownerLabel: senderLabel,
        pairingCode: '',
        pairingExpiresAt: null,
        pairingBareStartExpiresAt: null,
      });
      await telegramCall(deps, nextCfg.botToken, 'setMyCommands', {
        commands: [
          { command: 'trangthai', description: 'Xem tình hình sức khỏe web & 7 vai trò' },
          { command: 'kiemtra', description: 'Quét kiểm tra toàn bộ web ngay' },
          { command: 'phathanh', description: 'Kiểm tra bản sửa mới trên kho mã & duyệt lên web thật' },
          { command: 'autodeploy', description: 'Bật hoặc tắt tự động phát hành khi kiểm tra xanh' },
          { command: 'debai', description: 'Tạo đề bài chuẩn để dán vào Antigravity Cloud' },
        ],
      }).catch(() => null);
      const ov = await buildOverviewPayload(env, deps);
      await telegramCall(deps, nextCfg.botToken, 'sendMessage', {
        chat_id: chatId,
        text:
          `✅ <b>Đã khóa thành công về Telegram của bạn (${escapeTelegramHtml(senderLabel)})!</b>\n` +
          `Từ giờ mọi lỗi phát sinh ở bất kỳ vai trò nào sẽ được báo về đây.\n\n` +
          buildTelegramSummaryHtml(ov, '📋 Tình hình hiện tại'),
        parse_mode: 'HTML',
        reply_markup: await buildBotMenuKeyboard(env, nowMs, nextCfg),
      });
      return deps.jsonResponse({ ok: true, paired: true });
    }

    if (text.startsWith('/start')) {
      if (config.ownerChatId && constantTimeEqual(chatId, config.ownerChatId)) {
        const ov = await buildOverviewPayload(env, deps);
        await telegramCall(deps, config.botToken, 'sendMessage', {
          chat_id: chatId,
          text: buildTelegramSummaryHtml(ov),
          parse_mode: 'HTML',
          reply_markup: await buildBotMenuKeyboard(env, nowMs, config),
        });
      }
      return deps.jsonResponse({ ok: true });
    }

    // Reject anyone other than paired owner
    if (!config.ownerChatId || !constantTimeEqual(chatId, config.ownerChatId)) {
      return deps.jsonResponse({ ok: true, ignored: 'UNAUTHORIZED_CHAT' });
    }

    if (text.startsWith('/kiemtra') || text.toLowerCase().includes('kiểm tra')) {
      await runWatchdogPatrol(env, deps, { fromTelegram: true });
      const ov = await buildOverviewPayload(env, deps);
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: chatId,
        text: buildTelegramSummaryHtml(ov, '🔍 KẾT QUẢ VỪA QUÉT KIỂM TRA'),
        parse_mode: 'HTML',
        reply_markup: await buildBotMenuKeyboard(env, nowMs, config),
      });
      return deps.jsonResponse({ ok: true });
    }

    if (/^\/phathanh(?:@\S+)?\b/i.test(text)) {
      const requestedBranch = text.replace(/^\/phathanh(?:@\S+)?\s*/i, '').trim();
      const prepRes = await prepareLatestRepoDeployJob(env, deps, {
        source: 'telegram_command',
        requestedBranch,
      });
      await sendDeployApprovalCard(env, deps, config, chatId, prepRes);
      return deps.jsonResponse({ ok: true, prepared: Boolean(prepRes.ok), jobId: prepRes.job?.jobId || '' });
    }

    if (/^\/autodeploy(?:@\S+)?\b/i.test(text)) {
      const rawArg = text.replace(/^\/autodeploy(?:@\S+)?\s*/i, '').trim().toLowerCase();
      if (/^(?:on|bat|bật|1|true)$/.test(rawArg) || /^(?:off|tat|tắt|0|false)$/.test(rawArg)) {
        const nextEnabled = /^(?:on|bat|bật|1|true)$/.test(rawArg);
        await saveWatchdogConfig(env, deps, { autoDeployOnMainCi: nextEnabled }, config);
        await telegramCall(deps, config.botToken, 'sendMessage', {
          chat_id: chatId,
          text: buildAutoDeployToggleMessage(nextEnabled),
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: nextEnabled ? '⏸️ Tạm tắt tự động phát hành' : '🟢 Bật tự động phát hành',
                  callback_data: nextEnabled ? 'wd:autodep:off' : 'wd:autodep:on',
                },
              ],
            ],
          },
        });
        return deps.jsonResponse({ ok: true, autoDeployOnMainCi: nextEnabled });
      }
      const curEnabled = config.autoDeployOnMainCi !== false;
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: chatId,
        text:
          `⚙️ <b>CHẾ ĐỘ TỰ ĐỘNG PHÁT HÀNH: ${curEnabled ? 'ĐANG BẬT 🟢' : 'ĐANG TẮT ⏸️'}</b>\n\n` +
          `Gõ <code>/autodeploy on</code> để tự động đưa bản mới trên nhánh chính lên web ngay khi vượt kiểm tra, hoặc <code>/autodeploy off</code> để chuyển về duyệt tay 1 chạm.`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: curEnabled ? '⏸️ Tạm tắt tự động phát hành' : '🟢 Bật tự động phát hành',
                callback_data: curEnabled ? 'wd:autodep:off' : 'wd:autodep:on',
              },
            ],
          ],
        },
      });
      return deps.jsonResponse({ ok: true, autoDeployOnMainCi: curEnabled });
    }

    if (/^\/(?:debai|sua)(?:@\S+)?\b/i.test(text)) {
      const instruction = text.replace(/^\/(?:debai|sua)(?:@\S+)?\s*/i, '').trim();
      if (instruction.length < 4) {
        await telegramCall(deps, config.botToken, 'sendMessage', {
          chat_id: chatId,
          text:
            '📋 Hãy gõ lệnh kèm mô tả ngắn việc cần làm, ví dụ:\n<code>/debai Đổi lời chào ở trang Tư vấn cho thân thiện hơn</code>\n\nBot sẽ tạo sẵn đề bài chuẩn để bạn mở <b>Antigravity Cloud</b> trên điện thoại dán vào và sửa ngay cả khi tắt máy ở nhà.',
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[{ text: '☁️ Mở Antigravity Cloud', url: ANTIGRAVITY_CLOUD_URL }]],
          },
        });
        return deps.jsonResponse({ ok: true });
      }
      const promptText = buildRemoteOwnerTaskPrompt(instruction);
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: chatId,
        text: `<b>📋 Chạm giữ đoạn dưới để chép &amp; dán vào Antigravity Cloud:</b>\n\n<pre>${escapeTelegramHtml(promptText)}</pre>`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '☁️ Mở Antigravity Cloud (dán đề bài)', url: ANTIGRAVITY_CLOUD_URL }],
            [{ text: '🚀 Kiểm tra & Phát hành lên web thật', callback_data: 'wd:prep_dep:' }],
          ],
        },
      });
      return deps.jsonResponse({ ok: true, promptBuilt: true });
    }

    const ov = await buildOverviewPayload(env, deps);
    await telegramCall(deps, config.botToken, 'sendMessage', {
      chat_id: chatId,
      text: buildTelegramSummaryHtml(ov),
      parse_mode: 'HTML',
      reply_markup: await buildBotMenuKeyboard(env, nowMs, config),
    });
    return deps.jsonResponse({ ok: true });
  }

  // 2. Handle inline keyboard callbacks
  const cb = update.callback_query;
  if (cb && cb.message?.chat?.id !== undefined) {
    const chatId = String(cb.message.chat.id);
    if (!config.ownerChatId || !constantTimeEqual(chatId, config.ownerChatId)) {
      await telegramCall(deps, config.botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Chỉ chủ sở hữu đã khóa mới dùng được nút này.',
        show_alert: true,
      }).catch(() => null);
      return deps.jsonResponse({ ok: true, ignored: 'UNAUTHORIZED_CALLBACK' });
    }

    const data = String(cb.data || '');
    const parts = data.split(':');
    const kind = parts[1] || '';
    const arg = parts[2] || '';

    if (kind === 'menu') {
      if (arg === 'patrol') {
        await runWatchdogPatrol(env, deps, { fromTelegram: true });
      }
      const ov = await buildOverviewPayload(env, deps);
      await telegramCall(deps, config.botToken, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Đã cập nhật!' }).catch(() => null);
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: chatId,
        text: buildTelegramSummaryHtml(ov, arg === 'patrol' ? '🔍 KẾT QUẢ VỪA QUÉT KIỂM TRA' : '🛡️ TỔNG QUAN SỨC KHỎE WEB'),
        parse_mode: 'HTML',
        reply_markup: await buildBotMenuKeyboard(env, nowMs, config),
      });
      return deps.jsonResponse({ ok: true });
    }

    if (kind === 'ai') {
      const grp = await loadWatchdogGroupByFingerprint(env, deps, arg);
      await telegramCall(deps, config.botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: grp ? 'Đã gửi đề bài chuẩn cho AI!' : 'Không còn thẻ lỗi này.',
      }).catch(() => null);
      if (grp) {
        await telegramCall(deps, config.botToken, 'sendMessage', {
          chat_id: chatId,
          text: `<b>📋 Chạm giữ đoạn dưới để chép &amp; dán vào Antigravity Cloud:</b>\n\n<pre>${escapeTelegramHtml(buildAiFixPrompt(grp))}</pre>`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [{ text: '☁️ Mở Antigravity Cloud (dán đề bài)', url: ANTIGRAVITY_CLOUD_URL }],
              [{ text: '🚀 Kiểm tra & Phát hành lên web thật', callback_data: `wd:prep_dep:${arg}` }],
            ],
          },
        });
      }
      return deps.jsonResponse({ ok: true });
    }

    if (kind === 'done' || kind === 'mute') {
      const grp = await loadWatchdogGroupByFingerprint(env, deps, arg);
      if (grp) {
        grp.status = kind === 'done' ? 'resolved' : 'muted';
        grp.mutedUntil = kind === 'mute' ? new Date(nowMs + 86400 * 1000).toISOString() : null;
        grp.resolvedAt = kind === 'done' ? new Date(nowMs).toISOString() : null;
        if (kind === 'done' && grp.technicalContext?.appVersion) {
          grp.resolvedAppVersion = grp.technicalContext.appVersion;
        }
        grp.sinceLastAlertCount = 0;
        await saveWatchdogGroup(env, deps, grp);
      }
      await telegramCall(deps, config.botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: kind === 'done' ? 'Đã đánh dấu xong!' : 'Đã tạm ẩn 24 giờ!',
      }).catch(() => null);
      return deps.jsonResponse({ ok: true });
    }

    if (kind === 'fix') {
      const rep = await executeWatchdogRepair(env, deps, arg);
      await telegramCall(deps, config.botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: rep.message.slice(0, 180),
        show_alert: !rep.ok,
      }).catch(() => null);
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: chatId,
        text: `${rep.ok ? '✅' : '⚠️'} ${escapeTelegramHtml(rep.message)}`,
        parse_mode: 'HTML',
      });
      return deps.jsonResponse({ ok: true });
    }

    if (kind === 'prep_dep') {
      const prepRes = await prepareLatestRepoDeployJob(env, deps, {
        source: 'telegram_button',
        fingerprint: arg,
      });
      await telegramCall(deps, config.botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: (prepRes.message || '').slice(0, 180),
        show_alert: !prepRes.ok,
      }).catch(() => null);
      await sendDeployApprovalCard(env, deps, config, chatId, prepRes);
      return deps.jsonResponse({ ok: true, prepared: Boolean(prepRes.ok), jobId: prepRes.job?.jobId || '' });
    }

    if (kind === 'af_ok') {
      const appRes = await approveAndDeployAutofixJob(env, deps, arg);
      await telegramCall(deps, config.botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: (appRes.message || '').slice(0, 180),
        show_alert: !appRes.ok,
      }).catch(() => null);
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: chatId,
        text: `${appRes.ok ? '🚀' : '⚠️'} ${escapeTelegramHtml(appRes.message)}`,
        parse_mode: 'HTML',
      });
      return deps.jsonResponse({ ok: true, approved: Boolean(appRes.ok) });
    }

    if (kind === 'af_no') {
      const disRes = await discardAutofixJob(env, deps, arg);
      await telegramCall(deps, config.botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: (disRes.message || '').slice(0, 180),
        show_alert: !disRes.ok,
      }).catch(() => null);
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: chatId,
        text: `${disRes.ok ? '🗑️' : '⚠️'} ${escapeTelegramHtml(disRes.message)}`,
        parse_mode: 'HTML',
      });
      return deps.jsonResponse({ ok: true, discarded: Boolean(disRes.ok) });
    }

    if (kind === 'autodep') {
      const nextEnabled = arg !== 'off';
      await saveWatchdogConfig(env, deps, { autoDeployOnMainCi: nextEnabled }, config);
      await telegramCall(deps, config.botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: nextEnabled ? 'Đã bật tự động phát hành!' : 'Đã tạm tắt tự động phát hành!',
      }).catch(() => null);
      await telegramCall(deps, config.botToken, 'sendMessage', {
        chat_id: chatId,
        text: buildAutoDeployToggleMessage(nextEnabled),
        parse_mode: 'HTML',
      });
      return deps.jsonResponse({ ok: true, autoDeployOnMainCi: nextEnabled });
    }
  }

  return deps.jsonResponse({ ok: true });
}

export async function runWatchdogScheduledJobs(env, ctx, deps, opts = {}) {
  const nowMs = opts.nowMs && Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : getNowMs(deps);
  const cronExpr = String(opts.cronExpr || '').trim();
  const vnNow = getVnTimeParts(nowMs);
  const effectiveDeps = { ...deps, nowMs: () => nowMs };

  // Daily 30-day retention cleanup (0 3 * * *)
  if (!cronExpr || cronExpr === '0 3 * * *') {
    const cutoff30dIso = new Date(nowMs - 30 * 86400 * 1000).toISOString();
    await Promise.all([
      effectiveDeps
        .supabaseRequest(
          env,
          `ktn_dlp_alerts?room_id=eq.${encodeURIComponent(WATCHDOG_ERROR_ROOM)}&created_at=lt.${encodeURIComponent(cutoff30dIso)}`,
          { method: 'DELETE', prefer: 'return=minimal' }
        )
        .catch(() => null),
      effectiveDeps
        .supabaseRequest(
          env,
          `ktn_dlp_alerts?room_id=eq.${encodeURIComponent(WATCHDOG_AUTOFIX_ROOM)}&created_at=lt.${encodeURIComponent(cutoff30dIso)}`,
          { method: 'DELETE', prefer: 'return=minimal' }
        )
        .catch(() => null),
    ]);
  }

  if (opts.skipPatrol === true) {
    return { ok: true, cleanupOnly: true, patrol: false, flushedCount: 0, morningDigestSent: false };
  }

  // Run active patrol & anti-spam cooldown flush
  const shouldPatrol =
    opts.forcePatrol === true ||
    !cronExpr ||
    cronExpr === '0 3 * * *' ||
    new Date(nowMs).getUTCMinutes() % 15 === 0 ||
    new Date(nowMs).getUTCMinutes() % 15 === 10;
  if (!shouldPatrol) {
    return { ok: true, skipped: true };
  }

  const [config, existingSnapshot, existingGroups] = await Promise.all([
    loadWatchdogConfig(env, effectiveDeps).catch(() => null),
    loadPatrolSnapshot(env, effectiveDeps).catch(() => null),
    loadAllWatchdogGroups(env, effectiveDeps).catch(() => []),
  ]);

  const patrol = await runWatchdogPatrol(env, effectiveDeps, {
    fromCron: true,
    existingGroups,
    existingSnapshot,
    existingConfig: config,
    probePublicPages: opts.probePublicPages !== false,
    checkDrift: opts.checkDrift !== false,
    refreshQuotaMeters: opts.refreshQuotaMeters ?? opts.fromCron !== true,
  }).catch((err) => {
    console.warn('[Watchdog] scheduled patrol failed:', err?.message || err);
    return null;
  });

  if (opts.probePublicPages === false) {
    const recentJobs = await loadRecentAutofixJobs(env, effectiveDeps, 6).catch(() => []);
    await reapStuckAutofixDeployJobs(env, effectiveDeps, recentJobs, config, nowMs);
  }

  const groups = Array.isArray(patrol?.groups) ? patrol.groups : existingGroups;
  let flushedCount = 0;
  let morningDigestSent = false;
  if (config?.botToken && config?.ownerChatId) {
    const flushCandidates = [...groups].sort((a, b) => {
      const sa = a.severity === 'critical' ? 2 : 1;
      const sb = b.severity === 'critical' ? 2 : 1;
      if (sb !== sa) return sb - sa;
      return Number(b.sinceLastAlertCount || 0) - Number(a.sinceLastAlertCount || 0);
    });
    for (const g of flushCandidates) {
      if (flushedCount >= WATCHDOG_MAX_CRON_ALERT_FLUSH) break;
      if (g.status !== 'open' || (g.severity !== 'critical' && g.severity !== 'error')) continue;
      if (Number(g.sinceLastAlertCount || 0) <= 0) continue;
      const lastAlertMs = g.lastAlertedAt ? Date.parse(g.lastAlertedAt) : 0;
      const cooldownMs = Number(config.cooldownMs || WATCHDOG_COOLDOWN_MS);
      if (!lastAlertMs || nowMs - lastAlertMs >= cooldownMs) {
        const res = await sendTelegramAlertForGroup(env, effectiveDeps, config, g, { isFlushSummary: true }).catch(() => null);
        if (res?.ok) {
          g.lastAlertedAt = new Date(nowMs).toISOString();
          g.sinceLastAlertCount = 0;
          await saveWatchdogGroup(env, effectiveDeps, g).catch(() => null);
          flushedCount++;
        }
      }
    }

    // Daily morning health check at 08:00-08:44 VN time (deduplicated once per date)
    const inMorningWindow = vnNow.hour === 8 && vnNow.minute < 45;
    if ((opts.forceMorningDigest === true || inMorningWindow) && config.lastMorningDigestDate !== vnNow.dateStr) {
      const ovSummary = buildSummaryOverviewFromState(patrol || existingSnapshot, groups, nowMs);
      const sendDigest = await telegramCall(effectiveDeps, config.botToken, 'sendMessage', {
        chat_id: config.ownerChatId,
        text: buildTelegramSummaryHtml(ovSummary, `☀️ ĐIỂM DANH SỨC KHỎE WEB SÁNG ${vnNow.dateStr}`),
        parse_mode: 'HTML',
        reply_markup: await buildBotMenuKeyboard(env, nowMs, config),
      }).catch(() => null);
      if (sendDigest?.ok) {
        morningDigestSent = true;
        await saveWatchdogConfig(env, effectiveDeps, { lastMorningDigestDate: vnNow.dateStr }, config).catch(() => null);
      }
    }
  }

  return { ok: true, patrol: Boolean(patrol?.ok), flushedCount, morningDigestSent };
}

export async function handleWatchdogRequest(request, env, ctx, deps) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const nowMs = getNowMs(deps);

  // 1. Standalone private HTML dashboard: GET /suc-khoe-web
  if ((path === '/suc-khoe-web' || path === '/suc-khoe-web/') && (method === 'GET' || method === 'HEAD')) {
    const auth = await isWatchdogAuthorized(request, url, env, deps, { allowQueryToken: true });
    const config = auth.authorized
      ? auth.config || (await loadWatchdogConfig(env, deps).catch(() => null))
      : null;
    const nonce = randomSafeNonce(nowMs);
    const html = renderWatchdogDashboardHtml({
      unlocked: auth.authorized,
      needsPersonalPasscode: Boolean(auth.authorized && !config?.ownerPasscodeHash),
      nonce,
    });
    const headers = {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': `default-src 'self'; script-src 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
    };
    if (auth.via === 'magic_link') {
      const sessionCookieToken = await signWatchdogOwnerToken(env, 86400 * 7, nowMs, {
        passcodeHash: config?.ownerPasscodeHash || '',
      });
      if (sessionCookieToken) {
        headers['Set-Cookie'] = `ktn_wd_auth=${encodeURIComponent(
          sessionCookieToken
        )}; Path=/; Max-Age=${86400 * 7}; HttpOnly; Secure; SameSite=Lax`;
      }
    }
    return new Response(method === 'HEAD' ? null : html, { status: 200, headers });
  }

  // 2. Public passive client error beacon: POST /api/ktn/watchdog/ingest
  if (path === '/api/ktn/watchdog/ingest' && method === 'POST') {
    const ua = String(request.headers.get('User-Agent') || '');
    if (BOT_UA_RE.test(ua)) {
      return deps.jsonResponse({ ok: true, ignored: true, reason: 'BOT_UA' });
    }
    const clientIp = String(request.headers.get('CF-Connecting-IP') || 'local').trim();
    const bucket = (ingestRateBuckets.get(clientIp) || []).filter((ts) => ts > nowMs - 60_000);
    if (bucket.length >= 30) {
      return deps.jsonResponse({ ok: true, ignored: true, reason: 'RATE_LIMITED' }, 202);
    }
    bucket.push(nowMs);
    if (ingestRateBuckets.has(clientIp)) ingestRateBuckets.delete(clientIp);
    ingestRateBuckets.set(clientIp, bucket);
    while (ingestRateBuckets.size > 2000) {
      const oldestIp = ingestRateBuckets.keys().next().value;
      if (oldestIp === undefined) break;
      ingestRateBuckets.delete(oldestIp);
    }

    const rawText = await request.text().catch(() => '');
    if (!rawText || rawText.length > 12_288) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_BODY' }, 400);
    }
    let body;
    try {
      body = JSON.parse(rawText);
    } catch {
      return deps.jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400);
    }
    const rawMsg = String(body?.rawMessage || body?.message || '');
    const noiseCtx = `${body?.endpoint || ''}\n${body?.screenPath || ''}\n${body?.url || ''}`;
    if (isWatchdogNoiseEvent(rawMsg, body?.stack, noiseCtx)) {
      return deps.jsonResponse({ ok: true, ignored: true, reason: 'NOISE_FILTERED' });
    }

    // Prefer authenticated Worker session identity if user is logged in
    let session = null;
    if (deps && typeof deps.extractSessionFromRequest === 'function') {
      session = await deps.extractSessionFromRequest(request, env).catch(() => null);
    }

    const res = await recordWatchdogEvent(env, deps, {
      kind: String(body?.kind || 'client_error'),
      source: 'client',
      verifiedSession: Boolean(session?.email),
      role: session?.role || body?.role || 'guest',
      adminTier: session?.adminTier || (session?.role ? body?.adminTier : undefined),
      actorEmail: session?.email || '',
      actorName: session?.name || '',
      screenPath: String(body?.screenPath || ''),
      screenLabel: String(body?.screenLabel || ''),
      endpoint: String(body?.endpoint || ''),
      method: String(body?.method || ''),
      statusCode: Number(body?.statusCode || 0),
      errorCode: String(body?.errorCode || ''),
      lastActionLabel: String(body?.lastActionLabel || ''),
      requestId: String(body?.requestId || request.headers.get('X-KTN-Request-Id') || ''),
      appVersion: String(body?.appVersion || ''),
      rawMessage: redactWatchdogDiagnostics(rawMsg, 500),
      stack: redactWatchdogDiagnostics(String(body?.stack || ''), 1000),
      userAgent: ua,
      clientIpHash: (await sha256Hex(clientIp)).slice(0, 12),
    });

    return deps.jsonResponse({ ok: true, fingerprint: res.group?.fingerprint || null, ignored: Boolean(res.ignored) });
  }

  // 3. Telegram webhook endpoint
  if (path === '/api/ktn/watchdog/telegram-webhook' && method === 'POST') {
    return handleTelegramWebhook(request, env, deps);
  }

  // 3a. Internal Web V2 release asset upload endpoint (authenticated by X-Watchdog-Autofix-Secret)
  // Stores static release assets into R2 if bound, otherwise Supabase Storage `ktn-media`.
  if (path === '/api/ktn/watchdog/release-asset' && (method === 'PUT' || method === 'POST')) {
    const config = await loadWatchdogConfig(env, deps);
    const incomingSecret = String(request.headers.get('X-Watchdog-Autofix-Secret') || '').trim();
    if (!config.autofixSecret || !constantTimeEqual(incomingSecret, config.autofixSecret)) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_AUTOFIX_SECRET' }, 403);
    }
    const rawKey = String(url.searchParams.get('key') || '').replace(/^\/+/, '').trim();
    if (
      !rawKey ||
      rawKey.includes('..') ||
      rawKey.includes('\\') ||
      !/^releases\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._/-]+$/.test(rawKey)
    ) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_RELEASE_ASSET_KEY' }, 400);
    }
    const bodyBuf = await request.arrayBuffer();
    if (!bodyBuf || bodyBuf.byteLength <= 0 || bodyBuf.byteLength > 20 * 1024 * 1024) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_RELEASE_ASSET_SIZE' }, 400);
    }
    const contentType =
      String(request.headers.get('content-type') || 'application/octet-stream')
        .split(';')[0]
        .trim() || 'application/octet-stream';

    if (env?.KTN_MEDIA_R2 && typeof env.KTN_MEDIA_R2.put === 'function') {
      await env.KTN_MEDIA_R2.put(rawKey, bodyBuf, { httpMetadata: { contentType } });
      return deps.jsonResponse({
        ok: true,
        storage: 'r2',
        key: rawKey,
        size: bodyBuf.byteLength,
        url: `${url.origin}/api/ktn/media/r2/${rawKey}`,
      });
    }
    const { gzipCompressBuffer, putObjectToSupabaseStorage } = await import('./r2-media-worker.mjs');
    const compressedBuf = await gzipCompressBuffer(bodyBuf);
    const sbPut = await putObjectToSupabaseStorage(env, rawKey, compressedBuf, 'application/octet-stream');
    if (!sbPut.ok) {
      return deps.jsonResponse(
        { ok: false, error: 'RELEASE_ASSET_UPLOAD_FAILED', detail: sbPut.error || 'STORAGE_ERROR' },
        sbPut.status || 502
      );
    }
    return deps.jsonResponse({
      ok: true,
      storage: 'supabase',
      encoding: 'gzip-stored',
      key: rawKey,
      size: bodyBuf.byteLength,
      storedSize: compressedBuf.byteLength,
      url: `${url.origin}/api/ktn/media/r2/${rawKey}`,
    });
  }

  // 3b. Remote autofix runner endpoints (authenticated by X-Watchdog-Autofix-Secret)
  if ((path === '/api/ktn/watchdog/autofix-job' || path === '/api/ktn/watchdog/autofix-callback') && method === 'POST') {
    const config = await loadWatchdogConfig(env, deps);
    const incomingSecret = String(request.headers.get('X-Watchdog-Autofix-Secret') || '').trim();
    if (!config.autofixSecret || !constantTimeEqual(incomingSecret, config.autofixSecret)) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_AUTOFIX_SECRET' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const jobId = String(body?.jobId || '').trim();
    const job = await loadAutofixJob(env, deps, jobId);
    if (!job) {
      return deps.jsonResponse({ ok: false, error: 'AUTOFIX_JOB_NOT_FOUND' }, 404);
    }

    if (path === '/api/ktn/watchdog/autofix-job') {
      const reqMode = String(body?.mode || 'deploy').trim();
      if (reqMode === 'deploy') {
        if (job.status !== 'approved_for_deploy' || !job.proposedSha) {
          return deps.jsonResponse({ ok: false, error: 'AUTOFIX_NOT_APPROVED' }, 403);
        }
        return deps.jsonResponse({
          ok: true,
          job: {
            jobId: job.jobId,
            branch: job.branch || 'main',
            proposedSha: job.proposedSha,
            baseSha: job.baseSha || '',
            fingerprint: job.fingerprint || '',
            plainSummary: job.plainSummary || '',
          },
        });
      }
      return deps.jsonResponse({
        ok: true,
        job: {
          jobId: job.jobId,
          branch: job.branch || 'main',
          proposedSha: job.proposedSha || '',
          baseSha: job.baseSha || '',
          plainSummary: job.plainSummary || '',
          fingerprint: job.fingerprint || '',
        },
      });
    }

    // Callback from GitHub runner
    const event = String(body?.event || '').trim();
    const nowIso = new Date(nowMs).toISOString();
    job.updatedAt = nowIso;
    if (body?.authUsed) job.authUsed = String(body.authUsed).slice(0, 40);

    if (event === 'proposed') {
      job.status = 'awaiting_approval';
      job.proposedSha = String(body?.proposedSha || '').trim();
      job.changedFiles = Array.isArray(body?.changedFiles) ? body.changedFiles.slice(0, 30) : [];
      job.summaryVi = sanitizeUiText(body?.summaryVi || 'Đã sửa xong theo yêu cầu và vượt qua đủ 5 vòng kiểm thử.', 400);
      await saveAutofixJob(env, deps, job);

      if (config.botToken && config.ownerChatId) {
        const magicToken = await signWatchdogOwnerToken(env, 86400 * 3, nowMs, {
          passcodeHash: config?.ownerPasscodeHash || '',
        });
        const filesCount = job.changedFiles.length;
        const msgText =
          `🤖 <b>ĐÃ SỬA XONG BẢN NHÁP — CHỜ BẠN DUYỆT</b>\n\n` +
          `<b>Yêu cầu:</b> ${escapeTelegramHtml(job.plainSummary || 'Sửa web từ xa')}\n` +
          `<b>Tóm tắt việc đã làm:</b> ${escapeTelegramHtml(job.summaryVi)}\n` +
          `<b>Kiểm thử tự động:</b> Đạt 5/5 vòng (${filesCount} tệp đổi)\n\n` +
          `<i>Web thật vẫn an toàn nguyên vẹn, chỉ cập nhật khi bạn bấm nút duyệt bên dưới.</i>`;
        await telegramCall(deps, config.botToken, 'sendMessage', {
          chat_id: config.ownerChatId,
          text: msgText,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🚀 Duyệt đưa lên web thật', callback_data: `wd:af_ok:${job.jobId}` },
                { text: '❌ Hủy bỏ bản nháp', callback_data: `wd:af_no:${job.jobId}` },
              ],
              [{ text: '📊 Mở Bảng Sức Khỏe Web', url: buildPublicDashboardUrl(env, magicToken) }],
            ],
          },
        }).catch(() => null);
      }
      return deps.jsonResponse({ ok: true, status: job.status });
    }

    if (event === 'no_change' || event === 'failed') {
      job.status = event;
      job.errorReason = sanitizeUiText(
        body?.errorReason || body?.summaryVi || (event === 'no_change' ? 'Bot kiểm tra xong nhưng chưa thấy điểm cần sửa.' : 'Chạy kiểm thử chưa đạt nên đã giữ nguyên web thật.'),
        280
      );
      await saveAutofixJob(env, deps, job);
      if (config.botToken && config.ownerChatId) {
        await telegramCall(deps, config.botToken, 'sendMessage', {
          chat_id: config.ownerChatId,
          text: `⚠️ <b>Chưa tạo được bản nháp lên web</b>\n\n<b>Yêu cầu:</b> ${escapeTelegramHtml(
            job.plainSummary
          )}\n<b>Lý do:</b> ${escapeTelegramHtml(job.errorReason)}\n\nWeb thật không có gì thay đổi.`,
          parse_mode: 'HTML',
        }).catch(() => null);
      }
      return deps.jsonResponse({ ok: true, status: job.status });
    }

    if (event === 'deployed') {
      job.status = 'deployed';
      job.deployedCommit = String(body?.deployedCommit || job.proposedSha || '').slice(0, 40);
      await saveAutofixJob(env, deps, job);
      if (job.deployedCommit) {
        await saveWatchdogConfig(env, deps, { lastDeployedSha: job.deployedCommit }).catch(() => null);
      }
      if (job.fingerprint) {
        const grp = await loadWatchdogGroupByFingerprint(env, deps, job.fingerprint);
        if (grp) {
          grp.status = 'resolved';
          grp.resolvedAt = nowIso;
          if (grp.technicalContext?.appVersion) {
            grp.resolvedAppVersion = grp.technicalContext.appVersion;
          }
          grp.sinceLastAlertCount = 0;
          await saveWatchdogGroup(env, deps, grp);
        }
      }
      if (config.botToken && config.ownerChatId) {
        const magicToken = await signWatchdogOwnerToken(env, 86400 * 3, nowMs, {
          passcodeHash: config?.ownerPasscodeHash || '',
        });
        await telegramCall(deps, config.botToken, 'sendMessage', {
          chat_id: config.ownerChatId,
          text:
            `🎉 <b>ĐÃ CẬP NHẬT THÀNH CÔNG LÊN WEB THẬT!</b>\n\n` +
            `<b>Nội dung:</b> ${escapeTelegramHtml(scrubVisibleJargon(job.summaryVi || job.plainSummary || 'Bản cập nhật mới'))}\n` +
            `<b>Trang kiểm tra:</b> khongtunhi.com đã chạy bản mới nhất.`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[{ text: '📊 Mở Bảng Sức Khỏe Web', url: buildPublicDashboardUrl(env, magicToken) }]],
          },
        }).catch(() => null);
      }

      let drainedNextJobId = '';
      if (config.autoDeployOnMainCi !== false) {
        const deployedShaLower = String(job.deployedCommit || job.proposedSha || '').toLowerCase();
        const recentJobs = await loadRecentAutofixJobs(env, deps, 15).catch(() => []);
        const queuedCandidates = recentJobs
          .filter((j) => {
            if (!j || j.jobId === job.jobId) return false;
            if (j.status !== 'awaiting_approval') return false;
            if (j.source !== 'github_ci_main' || j.branch !== 'main') return false;
            if (j.queuedForAutoDeploy !== true) return false;
            if (String(j.proposedSha || '').toLowerCase() === deployedShaLower) return false;
            const jFiles = Array.isArray(j.changedFiles) ? j.changedFiles : [];
            const hasSql = jFiles.some(
              (f) => /^supabase\/migrations\/.*\.sql$/i.test(f) || f === 'supabase_schema.sql'
            );
            return !hasSql;
          })
          .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

        if (queuedCandidates.length > 0) {
          const nextQueuedJob = queuedCandidates[0];
          const olderQueuedJobs = queuedCandidates.slice(1);
          for (const oldJob of olderQueuedJobs) {
            oldJob.status = 'superseded';
            oldJob.queuedForAutoDeploy = false;
            oldJob.updatedAt = nowIso;
            await saveAutofixJob(env, deps, oldJob).catch(() => null);
          }
          nextQueuedJob.queuedForAutoDeploy = false;
          nextQueuedJob.updatedAt = nowIso;
          await saveAutofixJob(env, deps, nextQueuedJob).catch(() => null);

          const drainRes = await approveAndDeployAutofixJob(env, deps, nextQueuedJob.jobId, {
            verifyRemoteCi: true,
          }).catch(() => ({ ok: false }));
          if (drainRes && drainRes.ok) {
            drainedNextJobId = nextQueuedJob.jobId;
            if (config.botToken && config.ownerChatId) {
              const magicToken2 = await signWatchdogOwnerToken(env, 86400 * 3, nowMs, {
                passcodeHash: config?.ownerPasscodeHash || '',
              });
              await telegramCall(deps, config.botToken, 'sendMessage', {
                chat_id: config.ownerChatId,
                text:
                  `🚀 <b>ĐÃ TỰ ĐỘNG NỐI TIẾP BẢN ĐANG CHỜ</b>\n\n` +
                  `<b>Nội dung:</b> ${escapeTelegramHtml(scrubVisibleJargon(nextQueuedJob.summaryVi || nextQueuedJob.plainSummary || 'Bản cập nhật tiếp theo'))}\n` +
                  `<b>Trạng thái:</b> Lượt trước đã xong nên máy chủ tự động cập nhật tiếp bản này lên khongtunhi.com (~1–2 phút).`,
                parse_mode: 'HTML',
                reply_markup: {
                  inline_keyboard: [
                    [{ text: '📊 Mở Bảng Sức Khỏe Web', url: buildPublicDashboardUrl(env, magicToken2) }],
                    [{ text: '⏸️ Tạm tắt tự động phát hành', callback_data: 'wd:autodep:off' }],
                  ],
                },
              }).catch(() => null);
            }
          }
        }
      }

      return deps.jsonResponse({
        ok: true,
        status: job.status,
        ...(drainedNextJobId ? { drainedNextJobId } : {}),
      });
    }

    if (event === 'deploy_failed') {
      job.status = 'deploy_failed';
      job.errorReason = sanitizeUiText(scrubVisibleJargon(body?.errorReason || 'Bước cập nhật ra web thật gặp trục trặc.'), 480);
      await saveAutofixJob(env, deps, job);
      if (config.botToken && config.ownerChatId) {
        await telegramCall(deps, config.botToken, 'sendMessage', {
          chat_id: config.ownerChatId,
          text: `🚨 <b>Cập nhật lên web thật chưa hoàn tất</b>\n\n<b>Lý do:</b> ${escapeTelegramHtml(job.errorReason)}`,
          parse_mode: 'HTML',
        }).catch(() => null);
      }
      return deps.jsonResponse({ ok: true, status: job.status });
    }

    return deps.jsonResponse({ ok: false, error: 'UNKNOWN_AUTOFIX_EVENT' }, 400);
  }

  if (path === '/api/ktn/watchdog/ci-release-ready' && method === 'POST') {
    const config = await loadWatchdogConfig(env, deps);
    const incomingSecret = String(request.headers.get('X-Watchdog-Autofix-Secret') || '').trim();
    if (!config.autofixSecret || !constantTimeEqual(incomingSecret, config.autofixSecret)) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_AUTOFIX_SECRET' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const res = await handleCiReleaseReady(env, deps, config, body);
    return deps.jsonResponse(res, res.ok ? 200 : res.status || 400);
  }

  // 4. Owner Unlock / Logout
  if (path === '/api/ktn/watchdog/login' && method === 'POST') {
    const loginIp = String(request.headers.get('CF-Connecting-IP') || 'local').trim();
    const prevFails = (loginFailureBuckets.get(loginIp) || []).filter(
      (ts) => ts > nowMs - WATCHDOG_LOGIN_WINDOW_MS
    );
    if (prevFails.length >= WATCHDOG_LOGIN_MAX_FAILURES) {
      return deps.jsonResponse(
        {
          ok: false,
          error: 'TOO_MANY_LOGIN_ATTEMPTS',
          message: 'Bạn đã nhập sai mã mở khóa quá nhiều lần. Vui lòng đợi 10 phút rồi thử lại.',
        },
        429
      );
    }

    const body = await request.json().catch(() => ({}));
    const passcode = String(body?.passcode || '').trim();
    if (!passcode) {
      return deps.jsonResponse({ ok: false, message: 'Vui lòng nhập mã mở khóa.' }, 400);
    }
    const config = await loadWatchdogConfig(env, deps);
    let verified = false;
    if (config.ownerPasscodeHash) {
      const secret = getWatchdogSecret(env);
      if (secret) {
        const candHash = await hmacHex(secret, `wd_passcode:${passcode}`);
        verified = constantTimeEqual(candHash, config.ownerPasscodeHash);
      }
    } else if (deps && typeof deps.verifyOwnerInitialPasscode === 'function') {
      verified = await deps.verifyOwnerInitialPasscode(env, passcode);
    } else {
      const fallback = String(env?.KTN_WATCHDOG_PASSCODE || env?.IZTEACH_ADMIN_PASSWORD || '').trim();
      verified = Boolean(fallback && fallback !== '123456' && constantTimeEqual(passcode, fallback));
    }

    if (!verified) {
      prevFails.push(nowMs);
      if (loginFailureBuckets.has(loginIp)) loginFailureBuckets.delete(loginIp);
      loginFailureBuckets.set(loginIp, prevFails);
      while (loginFailureBuckets.size > 2000) {
        const oldestKey = loginFailureBuckets.keys().next().value;
        if (oldestKey === undefined) break;
        loginFailureBuckets.delete(oldestKey);
      }
      return deps.jsonResponse(
        { ok: false, error: 'INVALID_PASSCODE', message: 'Mã mở khóa chưa đúng, vui lòng thử lại.' },
        401
      );
    }

    loginFailureBuckets.delete(loginIp);
    const token = await signWatchdogOwnerToken(env, 86400 * 7, nowMs, {
      passcodeHash: config.ownerPasscodeHash || '',
    });
    return deps.jsonResponse(
      { ok: true, token },
      200,
      {
        'Set-Cookie': `ktn_wd_auth=${encodeURIComponent(
          token
        )}; Path=/; Max-Age=${86400 * 7}; HttpOnly; Secure; SameSite=Lax`,
      }
    );
  }

  if (path === '/api/ktn/watchdog/logout' && method === 'POST') {
    const logoutAuth = await isWatchdogAuthorized(request, url, env, deps, { allowQueryToken: false });
    if (logoutAuth.authorized && logoutAuth.token) {
      const meta = parseWatchdogTokenMeta(logoutAuth.token);
      if (meta?.nonce) {
        const curCfg = logoutAuth.config || (await loadWatchdogConfig(env, deps).catch(() => null));
        const nextRevoked = Array.from(new Set([...(curCfg?.revokedNonces || []), meta.nonce])).slice(-32);
        await saveWatchdogConfig(env, deps, { revokedNonces: nextRevoked }, curCfg).catch(() => null);
      }
    }
    return deps.jsonResponse(
      { ok: true },
      200,
      { 'Set-Cookie': 'ktn_wd_auth=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' }
    );
  }

  // --- AUTHENTICATED OWNER ENDPOINTS BELOW ---
  const auth = await isWatchdogAuthorized(request, url, env, deps);
  if (!auth.authorized) {
    return deps.jsonResponse({ ok: false, error: 'WATCHDOG_UNAUTHORIZED', message: 'Bạn cần mở khóa để xem bảng này.' }, 401);
  }

  if (path === '/api/ktn/watchdog/overview' && method === 'GET') {
    const overview = await buildOverviewPayload(env, deps);
    return deps.jsonResponse(overview);
  }

  if (path === '/api/ktn/watchdog/patrol' && method === 'POST') {
    const patrol = await runWatchdogPatrol(env, deps, { fromDashboard: true });
    return deps.jsonResponse({
      ok: true,
      message: 'Đã quét kiểm tra xong toàn bộ trang công khai và dữ liệu các vai trò.',
      patrol,
    });
  }

  if (path === '/api/ktn/watchdog/passcode' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const newPasscode = String(body?.newPasscode || '').trim();
    if (newPasscode.length < 6 || newPasscode.length > 128 || newPasscode === '123456') {
      return deps.jsonResponse(
        { ok: false, message: 'Mã khóa riêng phải có từ 6 ký tự trở lên và không dùng dãy số dễ đoán.' },
        400
      );
    }
    const secret = getWatchdogSecret(env);
    if (!secret) {
      return deps.jsonResponse({ ok: false, message: 'Máy chủ chưa cấu hình khóa bảo mật phiên.' }, 503);
    }
    const hash = await hmacHex(secret, `wd_passcode:${newPasscode}`);
    await saveWatchdogConfig(env, deps, { ownerPasscodeHash: hash, revokedNonces: [] });
    const rotatedToken = await signWatchdogOwnerToken(env, 86400 * 7, nowMs, { passcodeHash: hash });
    return deps.jsonResponse(
      {
        ok: true,
        token: rotatedToken,
        message: 'Đã lưu mã khóa riêng và thu hồi toàn bộ phiên mở khóa cũ trên các thiết bị khác.',
      },
      200,
      rotatedToken
        ? {
            'Set-Cookie': `ktn_wd_auth=${encodeURIComponent(
              rotatedToken
            )}; Path=/; Max-Age=${86400 * 7}; HttpOnly; Secure; SameSite=Lax`,
          }
        : {}
    );
  }

  if (path === '/api/ktn/watchdog/action' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || '').trim();
    const fingerprint = String(body?.fingerprint || '').trim();
    if (!fingerprint) {
      return deps.jsonResponse({ ok: false, message: 'Thiếu mã thẻ lỗi.' }, 400);
    }
    if (action === 'repair') {
      const rep = await executeWatchdogRepair(env, deps, fingerprint);
      return deps.jsonResponse(rep, rep.ok ? 200 : 400);
    }
    const group = await loadWatchdogGroupByFingerprint(env, deps, fingerprint);
    if (!group) {
      return deps.jsonResponse({ ok: false, message: 'Không tìm thấy thẻ lỗi này.' }, 404);
    }
    if (action === 'resolve') {
      group.status = 'resolved';
      group.mutedUntil = null;
      group.resolvedAt = new Date(nowMs).toISOString();
      if (group.technicalContext?.appVersion) {
        group.resolvedAppVersion = group.technicalContext.appVersion;
      }
      group.sinceLastAlertCount = 0;
      await saveWatchdogGroup(env, deps, group);
      return deps.jsonResponse({ ok: true, message: 'Đã đánh dấu hoàn tất vấn đề này.', group });
    }
    if (action === 'mute') {
      group.status = 'muted';
      group.mutedUntil = new Date(nowMs + 86400 * 1000).toISOString();
      group.sinceLastAlertCount = 0;
      await saveWatchdogGroup(env, deps, group);
      return deps.jsonResponse({ ok: true, message: 'Đã tạm ẩn thông báo cho lỗi này trong 24 giờ.', group });
    }
    if (action === 'reopen') {
      group.status = 'open';
      group.mutedUntil = null;
      group.resolvedAt = null;
      await saveWatchdogGroup(env, deps, group);
      return deps.jsonResponse({ ok: true, message: 'Đã mở lại theo dõi cho lỗi này.', group });
    }
    return deps.jsonResponse({ ok: false, message: 'Thao tác không hợp lệ.' }, 400);
  }

  if (path === '/api/ktn/watchdog/telegram/configure' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const botToken = String(body?.botToken || '').trim();
    if (!/^\d{6,15}:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
      return deps.jsonResponse(
        { ok: false, message: 'Mã Bot không đúng định dạng. Hãy copy trọn vẹn mã Token mà @BotFather cấp.' },
        400
      );
    }
    const me = await telegramCall(deps, botToken, 'getMe');
    if (!me?.ok || !me?.result?.username) {
      return deps.jsonResponse(
        { ok: false, message: 'Không xác thực được Bot với Telegram. Vui lòng kiểm tra lại mã Bot.' },
        400
      );
    }
    const secret = getWatchdogSecret(env);
    const webhookSecret = (await hmacHex(secret, `wd_tg_webhook:${botToken}`)).slice(0, 48);
    const publicBase = String(env?.KTN_CONSULTATION_PUBLIC_URL || 'https://khongtunhi.com').replace(/\/+$/, '');
    const webhookUrl = `${publicBase}/api/ktn/watchdog/telegram-webhook`;
    const wh = await telegramCall(deps, botToken, 'setWebhook', {
      url: webhookUrl,
      secret_token: webhookSecret,
      allowed_updates: ['message', 'callback_query'],
    });
    if (!wh?.ok) {
      return deps.jsonResponse(
        { ok: false, message: 'Đã nhận diện Bot nhưng chưa gắn được đường nhận tin tự động từ Telegram.' },
        502
      );
    }
    const pairingCode = `ktn_${randomAlphaNum(12)}`;
    const pairingExpiresAt = new Date(nowMs + 30 * 60 * 1000).toISOString();
    const pairingBareStartExpiresAt = new Date(nowMs + WATCHDOG_BARE_START_WINDOW_MS).toISOString();
    await saveWatchdogConfig(env, deps, {
      botToken,
      botUsername: me.result.username,
      webhookSecret,
      pairingCode,
      pairingExpiresAt,
      pairingBareStartExpiresAt,
      ownerChatId: '',
      ownerLabel: '',
    });
    const startLink = `https://t.me/${encodeURIComponent(me.result.username)}?start=${encodeURIComponent(pairingCode)}`;
    return deps.jsonResponse({
      ok: true,
      botUsername: me.result.username,
      pairingCode,
      startLink,
      message: `Đã nhận diện Bot @${me.result.username}! Giờ bạn chỉ cần bấm nút Mở Telegram bên trên rồi nhấn Start.`,
    });
  }

  if (path === '/api/ktn/watchdog/telegram/test' && method === 'POST') {
    const config = await loadWatchdogConfig(env, deps);
    if (!config.botToken || !config.ownerChatId) {
      return deps.jsonResponse({ ok: false, message: 'Bạn chưa kết nối xong Telegram.' }, 400);
    }
    const ov = await buildOverviewPayload(env, deps);
    const sent = await telegramCall(deps, config.botToken, 'sendMessage', {
      chat_id: config.ownerChatId,
      text: `🔔 <b>Tin kiểm tra kết nối thành công!</b>\n\n${buildTelegramSummaryHtml(ov)}`,
      parse_mode: 'HTML',
      reply_markup: await buildBotMenuKeyboard(env, nowMs, config),
    });
    if (!sent?.ok) {
      return deps.jsonResponse({ ok: false, message: 'Telegram không nhận được tin thử, hãy kiểm tra lại Bot.' }, 502);
    }
    return deps.jsonResponse({ ok: true, message: 'Đã gửi tin thử về Telegram của bạn!' });
  }

  if (path === '/api/ktn/watchdog/telegram/unpair' && method === 'POST') {
    const config = await loadWatchdogConfig(env, deps);
    if (config.botToken) {
      await telegramCall(deps, config.botToken, 'deleteWebhook', { drop_pending_updates: false }).catch(() => null);
    }
    await saveWatchdogConfig(env, deps, {
      botToken: '',
      botUsername: '',
      webhookSecret: '',
      pairingCode: '',
      pairingExpiresAt: null,
      ownerChatId: '',
      ownerLabel: '',
    });
    return deps.jsonResponse({ ok: true, message: 'Đã ngắt kết nối Telegram.' });
  }

  if (path === '/api/ktn/watchdog/autofix' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || '').trim();
    if (action === 'configure_github') {
      const patch = {};
      if (typeof body?.githubPat === 'string' && body.githubPat.trim()) patch.githubPat = body.githubPat.trim();
      if (typeof body?.githubRepo === 'string' && body.githubRepo.trim()) patch.githubRepo = body.githubRepo.trim();
      if (typeof body?.githubWorkflow === 'string' && body.githubWorkflow.trim()) {
        patch.githubWorkflow = body.githubWorkflow.trim();
      }
      if (typeof body?.autofixSecret === 'string' && body.autofixSecret.trim()) {
        patch.autofixSecret = body.autofixSecret.trim();
      }
      if (typeof body?.geminiAccountEmail === 'string' && body.geminiAccountEmail.trim()) {
        patch.geminiAccountEmail = body.geminiAccountEmail.trim();
      }
      if (typeof body?.lastDeployedSha === 'string' && body.lastDeployedSha.trim()) {
        patch.lastDeployedSha = body.lastDeployedSha.trim();
      }
      const nextCfg = await saveWatchdogConfig(env, deps, patch);
      if (nextCfg.botToken) {
        await telegramCall(deps, nextCfg.botToken, 'setMyCommands', {
          commands: [
            { command: 'trangthai', description: 'Xem tình hình sức khỏe web & 7 vai trò' },
            { command: 'kiemtra', description: 'Quét kiểm tra toàn bộ web ngay' },
            { command: 'phathanh', description: 'Kiểm tra bản sửa mới trên kho mã & duyệt lên web thật' },
          { command: 'autodeploy', description: 'Bật hoặc tắt tự động phát hành khi kiểm tra xanh' },
            { command: 'debai', description: 'Tạo đề bài chuẩn để dán vào Antigravity Cloud' },
          ],
        }).catch(() => null);
      }
      return deps.jsonResponse({
        ok: true,
        configured: Boolean(nextCfg.githubPat && nextCfg.autofixSecret),
        googleEmail: nextCfg.geminiAccountEmail || '',
        message: 'Đã lưu kết nối phát hành 1 chạm từ xa.',
      });
    }
    if (action === 'set_auto_deploy') {
      const nextEnabled = Boolean(body?.enabled);
      const nextCfg = await saveWatchdogConfig(env, deps, { autoDeployOnMainCi: nextEnabled });
      return deps.jsonResponse({
        ok: true,
        autoDeployOnMainCi: nextCfg.autoDeployOnMainCi !== false,
        message: nextEnabled
          ? 'Đã bật tự động phát hành khi nhánh chính vượt kiểm tra an toàn.'
          : 'Đã chuyển về chế độ báo tin và chờ bạn bấm duyệt thủ công.',
      });
    }
    if (action === 'prepare_deploy') {
      const prepRes = await prepareLatestRepoDeployJob(env, deps, {
        source: 'dashboard',
        requestedBranch: String(body?.branch || '').trim(),
        fingerprint: String(body?.fingerprint || '').trim(),
      });
      return deps.jsonResponse(prepRes, prepRes.ok ? 200 : prepRes.status || 400);
    }
    if (action === 'build_prompt') {
      const cleanInst = String(body?.instruction || '').trim();
      if (cleanInst.length < 4) {
        return deps.jsonResponse(
          { ok: false, message: 'Hãy mô tả ngắn gọn việc cần làm (từ 4 ký tự).' },
          400
        );
      }
      return deps.jsonResponse({
        ok: true,
        prompt: buildRemoteOwnerTaskPrompt(cleanInst),
        cloudUrl: ANTIGRAVITY_CLOUD_URL,
        message: 'Đã tạo & sẵn sàng chép đề bài chuẩn để dán vào Antigravity Cloud!',
      });
    }
    if (action === 'approve') {
      const appRes = await approveAndDeployAutofixJob(env, deps, String(body?.jobId || '').trim(), {
        force: body?.force === true,
      });
      return deps.jsonResponse(appRes, appRes.ok ? 200 : appRes.status || 400);
    }
    if (action === 'discard') {
      const disRes = await discardAutofixJob(env, deps, String(body?.jobId || '').trim());
      return deps.jsonResponse(disRes, disRes.ok ? 200 : disRes.status || 400);
    }
    return deps.jsonResponse({ ok: false, message: 'Thao tác tự sửa không hợp lệ.' }, 400);
  }

  return deps.jsonResponse({ ok: false, error: 'NOT_FOUND', message: 'Không tìm thấy đường dẫn.' }, 404);
}

import type {
  ClassScheduleConfig,
  ClassScheduleException,
  ConsultationActor,
  ConsultationActiveTicket,
  ConsultationAdvisor,
  ConsultationAdvisorRole,
  ConsultationBotFlow,
  ConsultationCatalogCourse,
  ConsultationChannel,
  ConsultationExample,
  ConsultationEvent,
  ConsultationFlag,
  ConsultationGuidanceConfig,
  ConsultationInboxItem,
  ConsultationLeadMeta,
  ConsultationMessage,
  ConsultationQuickReply,
  ConsultationReportResponse,
  ConsultationStaffAlertsResponse,
  ConsultationStatus,
  ConsultationSupportCategory,
  ConsultationThread,
  ConsultationThreadOrderLink,
  ConsultationVerifiedCustomer,
  CourseDurationMode,
  CourseDurationPreset,
  CustomClassSession,
  KtnAttendanceResponse,
  KtnClassCloseRequest,
  KtnClassItem,
  KtnClassSession,
  KtnCourse,
  KtnCourseGrantRequest,
  KtnDrmPlaybackInfo,
  KtnDrmPolicy,
  KtnDrmPolicyConfigResponse,
  KtnExerciseAttachment,
  KtnForumAnswer,
  KtnForumAttachment,
  KtnForumLeaderboardEntry,
  KtnForumLeaderboardResponse,
  KtnForumQuestion,
  KtnHomework,
  KtnHomeworkAssignment,
  KtnLectureDeckItem,
  KtnLectureLaunchResponse,
  KtnLectureListResponse,
  KtnLessonUnit,
  KtnMonthlyAttendanceSummaryResponse,
  KtnNotification,
  KtnOrder,
  KtnPendingCompletionsResponse,
  KtnProvisionStudentResponse,
  KtnSessionExercise,
  KtnStudentRecord,
  KtnStudentSearchResult,
  KtnSyncStatusResponse,
  KtnTeacherClassSheetResponse,
  KtnTeacherColleague,
  KtnTeacherContributionEvent,
  KtnTeacherRecord,
  KtnTeacherSearchResult,
  KtnTeachingAssignment,
  KtnUserSession,
  KtnVietQrPaymentInfo,
  OnlineCourseEntitlement,
  OrderContactStatus,
  OrderPaymentDetailedStatus,
  SepayReconciliationKind,
  SepayReconciliationLog,
  SepayReconciliationResolutionStatus,
  UpcomingClassSession,
  UserNotificationSettings
} from '@/types/ktn.types';

import { normalizeViSearchText, normalizeVietnameseText } from '@/lib/utils';
import { compressImageIfNeeded } from '@/lib/mediaCompression';
import {
  getActiveClientScreenPath,
  reportClientApiError,
  reportClientError,
} from '@/lib/clientErrorReporter';
import { trStatic } from '@/i18n';

export type { KtnExerciseAttachment, KtnSessionExercise, KtnTeacherSearchResult };
export { normalizeViSearchText, normalizeVietnameseText };

export interface KtnTeacherDeleteResult {
  ok: boolean;
  deleted: boolean;
  teacherId?: string;
  teacherEmail?: string;
  teacherName?: string;
  unassignedClassesCount?: number;
  unassignedClasses?: string[];
  unassignedCoursesCount?: number;
  unassignedCourses?: string[];
  sessionRevoked?: boolean;
  syncStatus?: string;
  message?: string;
}

export const MAX_HOMEWORK_ATTACHMENT_BYTES = 500 * 1024 * 1024;

export const ALLOWED_HOMEWORK_ATTACHMENT_EXTENSIONS: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm'
};

export function formatBytes(bytes?: number | null): string {
  const num = Number(bytes || 0);
  if (!Number.isFinite(num) || num <= 0) return '0 KB';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

export function filterAndPaginateTeachersClientSide(
  teachers: KtnTeacherRecord[],
  params?: {
    q?: string;
    status?: string;
    classCode?: string;
    courseId?: string;
    limit?: number;
    offset?: number;
  }
): KtnTeacherSearchResult {
  const qNorm = normalizeViSearchText(params?.q || '');
  const qCompact = qNorm.replace(/\s+/g, '');
  const qDigits = String(params?.q || '').replace(/\D+/g, '');
  const statusFilter = String(params?.status || 'ALL').toUpperCase();
  const classCodeFilter = String(params?.classCode || '').trim().toUpperCase();
  const courseIdFilter = String(params?.courseId || '').trim().toUpperCase();
  const limit = Math.max(1, Math.min(100, Number(params?.limit) || 20));
  const offset = Math.max(0, Number(params?.offset) || 0);

  const filtered = (Array.isArray(teachers) ? teachers : []).filter((t) => {
    const tAny = t as { aliases?: string[]; deleted?: boolean };
    if (
      t.active === false &&
      (tAny.aliases?.includes('__status:deleted') || tAny.deleted)
    ) {
      return false;
    }
    const isActive = t.active !== false && t.status !== 'locked' && t.status !== 'inactive';
    const assignedClasses = Array.isArray(t.assigned_classes) ? t.assigned_classes : [];
    const assignedCourses = Array.isArray(t.assigned_courses) ? t.assigned_courses : [];

    if (statusFilter === 'ACTIVE' && !isActive) return false;
    if ((statusFilter === 'INACTIVE' || statusFilter === 'LOCKED') && isActive) return false;
    if (statusFilter === 'UNASSIGNED' && assignedClasses.length > 0) return false;

    if (
      classCodeFilter &&
      classCodeFilter !== 'ALL' &&
      !assignedClasses.some((c) => String(c || '').trim().toUpperCase() === classCodeFilter)
    ) {
      return false;
    }

    if (
      courseIdFilter &&
      courseIdFilter !== 'ALL' &&
      !assignedCourses.some((c) => String(c || '').trim().toUpperCase() === courseIdFilter)
    ) {
      return false;
    }

    if (!qNorm) return true;

    const rawHaystack = [
      t.name,
      t.email,
      t.code,
      t.phone,
      t.specialty,
      t.specialization,
      assignedClasses.join(' '),
      assignedCourses.join(' ')
    ]
      .filter(Boolean)
      .join(' ');
    const normHaystack = normalizeViSearchText(rawHaystack);
    const compactHaystack = normHaystack.replace(/\s+/g, '');
    const phoneDigits = String(t.phone || '').replace(/\D+/g, '');
    return (
      normHaystack.includes(qNorm) ||
      (Boolean(qCompact) && compactHaystack.includes(qCompact)) ||
      (qDigits.length >= 3 && phoneDigits.includes(qDigits)) ||
      rawHaystack.toLowerCase().includes(String(params?.q || '').trim().toLowerCase())
    );
  });

  const totalCount = filtered.length;
  const items = filtered.slice(offset, offset + limit);
  const hasMore = offset + items.length < totalCount;

  return {
    ok: true,
    items,
    totalCount,
    hasMore,
    limit,
    offset
  };
}

const SESSION_STORAGE_KEY = 'ktn_sll_persistent_auth_v2';
const CONSULT_STAFF_TOKEN_KEY = 'ktn_consult_staff';
let inMemoryConsultStaffToken = '';

export function getConsultationStaffToken(): string {
  try {
    const stored = sessionStorage.getItem(CONSULT_STAFF_TOKEN_KEY);
    if (stored && stored !== 'DEMO-MODE-ONLY') {
      inMemoryConsultStaffToken = stored;
      return stored;
    }
  } catch {
    // Ignore sessionStorage access error
  }
  return inMemoryConsultStaffToken;
}

export function setConsultationStaffToken(token?: string | null): void {
  const clean = String(token || '').trim();
  if (!clean || clean === 'DEMO-MODE-ONLY') return;
  inMemoryConsultStaffToken = clean;
  try {
    sessionStorage.setItem(CONSULT_STAFF_TOKEN_KEY, clean);
  } catch {
    // Ignore sessionStorage quota/privacy error
  }
}

export function clearConsultationStaffToken(): void {
  inMemoryConsultStaffToken = '';
  try {
    sessionStorage.removeItem(CONSULT_STAFF_TOKEN_KEY);
  } catch {
    // Ignore sessionStorage error
  }
}

const MAX_LOCAL_BLOB_PREVIEWS = 20;
const localUploadedBlobUrls = new Map<string, string>();
const localBlobToRemoteUrls = new Map<string, string>();

export function registerLocalUploadedMediaPreview(remoteUrl: string, file: Blob): void {
  if (!remoteUrl || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  try {
    const prevUrl = localUploadedBlobUrls.get(remoteUrl);
    if (prevUrl) {
      localUploadedBlobUrls.delete(remoteUrl);
      localBlobToRemoteUrls.delete(prevUrl);
      try {
        URL.revokeObjectURL(prevUrl);
      } catch {
        // ignore revoke error
      }
    }
    while (localUploadedBlobUrls.size >= MAX_LOCAL_BLOB_PREVIEWS) {
      const oldestKey = localUploadedBlobUrls.keys().next().value;
      if (!oldestKey) break;
      const oldestUrl = localUploadedBlobUrls.get(oldestKey);
      localUploadedBlobUrls.delete(oldestKey);
      if (oldestUrl) {
        localBlobToRemoteUrls.delete(oldestUrl);
        try {
          URL.revokeObjectURL(oldestUrl);
        } catch {
          // ignore revoke error
        }
      }
    }
    const objectUrl = URL.createObjectURL(file);
    localUploadedBlobUrls.set(remoteUrl, objectUrl);
    localBlobToRemoteUrls.set(objectUrl, remoteUrl);
  } catch {
    // Ignore blob URL creation errors in non-browser runtimes
  }
}

export function resolveUploadedMediaUrl(url?: string | null): string {
  const clean = String(url || '').trim();
  if (!clean) return '';
  // Strip control characters and whitespace before protocol check to prevent bypasses
  // eslint-disable-next-line no-control-regex
  const normalizedProto = clean.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (
    normalizedProto.startsWith('javascript:') ||
    normalizedProto.startsWith('vbscript:') ||
    normalizedProto.startsWith('data:text/html') ||
    normalizedProto.startsWith('data:application/')
  ) {
    return '';
  }
  const localPreview = localUploadedBlobUrls.get(clean);
  if (localPreview) return localPreview;
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    Boolean(window.location.port) &&
    import.meta.env.MODE !== 'test'
  ) {
    const cdnPrefix = 'https://d21acfi38wn3iy.cloudfront.net/';
    if (
      clean.startsWith(`${cdnPrefix}resource/homeworks/`) ||
      clean.startsWith(`${cdnPrefix}resource/forum/`) ||
      clean.startsWith(`${cdnPrefix}resource/chat/`)
    ) {
      return `/api/ktn/media/${clean.slice(cdnPrefix.length)}`;
    }
  }
  return clean;
}

export function restoreRemoteUploadedMediaUrl(url?: string | null): string {
  const clean = String(url || '').trim();
  if (!clean) return '';
  return localBlobToRemoteUrls.get(clean) || clean;
}

export function restoreRemoteMediaUrlsInHtml(html: string): string {
  if (!html || localBlobToRemoteUrls.size === 0 || !html.includes('blob:')) {
    return html;
  }
  return html.replace(/blob:[^\s"'<>)]+/g, (match) => localBlobToRemoteUrls.get(match) || match);
}

export class KtnApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly requestId?: string;
  public readonly syncStatus?: string;
  public readonly isNetworkError: boolean;
  public readonly dlpBlocked: boolean;
  public readonly existingStudent?: Record<string, unknown>;
  public readonly data?: Record<string, unknown> | null;

  constructor(options: {
    message: string;
    status: number;
    code?: string;
    requestId?: string;
    syncStatus?: string;
    isNetworkError?: boolean;
    dlpBlocked?: boolean;
    existingStudent?: Record<string, unknown>;
    data?: Record<string, unknown> | null;
  }) {
    super(options.message);
    this.name = 'KtnApiError';
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.syncStatus = options.syncStatus;
    this.isNetworkError = Boolean(options.isNetworkError);
    this.dlpBlocked = Boolean(options.dlpBlocked);
    this.existingStudent = options.existingStudent;
    this.data = options.data;
  }
}

let inMemorySession: KtnUserSession | null = null;
let serverClockOffsetMs = 0;
let simulatedServerNowOffsetMs: number | null = null;

export function updateServerClockFromIso(serverNowIso?: string | null): void {
  if (!serverNowIso || typeof serverNowIso !== 'string') return;
  const parsed = Date.parse(serverNowIso);
  if (Number.isFinite(parsed)) {
    serverClockOffsetMs = parsed - Date.now();
  }
}

export function setSimulatedServerNowForTest(isoOrEpochMs: string | number | null): void {
  if (isoOrEpochMs === null || isoOrEpochMs === undefined || isoOrEpochMs === '') {
    simulatedServerNowOffsetMs = null;
    if (typeof window !== 'undefined') {
      delete (window as unknown as { __KTN_QA_SIMULATED_NOW__?: string }).__KTN_QA_SIMULATED_NOW__;
    }
    return;
  }
  const parsed =
    typeof isoOrEpochMs === 'number'
      ? isoOrEpochMs
      : /^\d{10,15}$/.test(String(isoOrEpochMs).trim())
      ? Number(isoOrEpochMs)
      : Date.parse(String(isoOrEpochMs));
  if (Number.isFinite(parsed)) {
    simulatedServerNowOffsetMs = parsed - Date.now();
    if (typeof window !== 'undefined') {
      (window as unknown as { __KTN_QA_SIMULATED_NOW__?: string }).__KTN_QA_SIMULATED_NOW__ =
        new Date(parsed).toISOString();
    }
  }
}

export function getServerNowMs(): number {
  if (typeof window !== 'undefined') {
    const winSim = (window as unknown as { __KTN_QA_SIMULATED_NOW__?: string }).__KTN_QA_SIMULATED_NOW__;
    if (typeof winSim === 'string' && winSim.trim()) {
      const parsed = Date.parse(winSim.trim());
      if (Number.isFinite(parsed) && simulatedServerNowOffsetMs === null) {
        return parsed;
      }
    }
  }
  if (simulatedServerNowOffsetMs !== null) {
    return Date.now() + simulatedServerNowOffsetMs;
  }
  return Date.now() + serverClockOffsetMs;
}

export function getStoredSession(): KtnUserSession | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore localStorage access error (e.g. Safari Private Browsing / restricted WebView)
  }
  if (!raw) {
    try {
      raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore sessionStorage access error
    }
  }
  if (!raw) {
    return inMemorySession;
  }
  try {
    const parsed = JSON.parse(raw) as KtnUserSession & {
      accessToken?: string;
      roles?: string[];
      type?: string;
    };
    if (!parsed || !parsed.email || parsed.token === 'DEMO-MODE-ONLY') {
      return inMemorySession;
    }
    if (!parsed.token && parsed.accessToken) {
      parsed.token = parsed.accessToken;
    }
    if (!parsed.role) {
      const roles = Array.isArray(parsed.roles) ? parsed.roles : [];
      if (roles.includes('admin') || roles.includes('root') || parsed.type === 'admin') {
        parsed.role = 'admin';
      } else if (roles.includes('advisor') || parsed.type === 'advisor') {
        parsed.role = 'advisor';
      } else if (roles.includes('writer') || parsed.type === 'writer') {
        parsed.role = 'writer';
      } else if (roles.includes('teacher') || parsed.type === 'teacher') {
        parsed.role = 'teacher';
      } else {
        parsed.role = 'student';
      }
    }
    inMemorySession = parsed;
    return parsed;
  } catch {
    return inMemorySession;
  }
}

export function saveStoredSession(session: KtnUserSession, token?: string): KtnUserSession {
  const effectiveToken = token || session.token || '';
  if (effectiveToken === 'DEMO-MODE-ONLY') {
    return session;
  }
  const merged: KtnUserSession = {
    ...session,
    token: effectiveToken
  };
  inMemorySession = merged;
  const serialized = JSON.stringify(merged);
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, serialized);
    localStorage.removeItem('ol-credentials-auth-user');
  } catch {
    // Ignore localStorage quota/privacy error
  }
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
    sessionStorage.removeItem('ol-credentials-auth-user');
  } catch {
    // Ignore sessionStorage quota/privacy error
  }
  return merged;
}

export function clearStoredSession(): void {
  inMemorySession = null;
  clearConsultationStaffToken();
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    localStorage.removeItem('ol-credentials-auth-user');
  } catch {
    // Ignore
  }
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    sessionStorage.removeItem('ol-credentials-auth-user');
  } catch {
    // Ignore
  }
}

function getApiBase(): string {
  const envBase = import.meta.env.VITE_KTN_API_BASE;
  if (typeof envBase === 'string' && envBase.trim()) {
    return envBase.trim().replace(/\/$/, '');
  }
  return '';
}

export function resolveMediaUrl(rawUrl?: string | null): string {
  const s = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!s) return '';
  if (s.startsWith('/api/ktn/')) {
    return `${getApiBase()}${s}`;
  }
  return s;
}

export function toHttpHeaderSafeValue(raw: string): string {
  return String(raw ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .replace(/[^\x20-\x7E]/g, (ch) => encodeURIComponent(ch));
}

async function readJsonResponseSafely(
  res: Response
): Promise<{ data: Record<string, unknown> | null; rawText: string }> {
  if (typeof res.text === 'function') {
    let rawText = '';
    try {
      rawText = await res.text();
    } catch {
      rawText = '';
    }
    if (!rawText) return { data: null, rawText: '' };
    try {
      const parsed = JSON.parse(rawText) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { data: parsed as Record<string, unknown>, rawText };
      }
    } catch {
      // non-JSON response
    }
    return { data: null, rawText };
  }
  try {
    const parsed = (await res.json()) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { data: parsed as Record<string, unknown>, rawText: '' };
    }
  } catch {
    // non-JSON response
  }
  return { data: null, rawText: '' };
}

function buildNonJsonTelemetryMessage(res: Response, rawText: string): string {
  const contentType = (res.headers?.get?.('content-type') || '').split(';')[0].trim();
  const cfRay = (res.headers?.get?.('cf-ray') || '').trim();
  const cleaned = String(rawText || '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\b0\d{8,10}\b/g, '[SĐT]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  return `HTTP ${res.status} [${contentType || 'unknown'}]${cfRay ? ` ray=${cfRay}` : ''}: ${cleaned || 'empty body'}`;
}

export async function ktnRequest<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number; silentBackgroundSync?: boolean } = {}
): Promise<T> {
  const { silentBackgroundSync = false } = options;
  const session = getStoredSession();
  const headers = new Headers();
  if (options.headers) {
    if (options.headers instanceof Headers) {
      options.headers.forEach((value, key) => {
        headers.set(key, toHttpHeaderSafeValue(value));
      });
    } else if (Array.isArray(options.headers)) {
      for (const [key, value] of options.headers) {
        if (key && value !== undefined) {
          headers.set(key, toHttpHeaderSafeValue(String(value)));
        }
      }
    } else {
      for (const [key, value] of Object.entries(options.headers)) {
        if (key && value !== undefined) {
          headers.set(key, toHttpHeaderSafeValue(String(value)));
        }
      }
    }
  }
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (
    session?.token &&
    session.token !== 'DEMO-MODE-ONLY' &&
    !session.token.startsWith('KTN-')
  ) {
    headers.set('Authorization', toHttpHeaderSafeValue(`Bearer ${session.token}`));
  }
  if (typeof window !== 'undefined') {
    const hn = (window.location?.hostname || '').toLowerCase();
    const isProdSite = hn === 'khongtunhi.com' || hn.endsWith('.khongtunhi.com');
    const winSim = !isProdSite
      ? (window as unknown as { __KTN_QA_SIMULATED_NOW__?: string }).__KTN_QA_SIMULATED_NOW__
      : undefined;
    if (typeof winSim === 'string' && winSim.trim() && !headers.has('X-KTN-QA-Simulated-Now')) {
      headers.set('X-KTN-QA-Simulated-Now', toHttpHeaderSafeValue(winSim));
    }
    if (path.startsWith('/api/ktn/') && !headers.has('X-KTN-Client-Screen')) {
      headers.set('X-KTN-Client-Screen', toHttpHeaderSafeValue(getActiveClientScreenPath()));
    }
  }

  const requestMethod = String(options.method || 'GET').toUpperCase();
  const maxTransientGet503Retries = requestMethod === 'GET' ? 2 : 0;
  const timeoutMs = options.timeoutMs ?? 12000;

  let res!: Response;
  let data: Record<string, unknown> | null = null;
  let rawText = '';

  for (let attempt = 0; attempt <= maxTransientGet503Retries; attempt++) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onCallerAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener('abort', onCallerAbort, { once: true });
      }
    }

    try {
      res = await fetch(`${getApiBase()}${path}`, {
        ...options,
        headers,
        credentials: options.credentials ?? 'same-origin',
        signal: controller.signal
      });
    } catch (err) {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onCallerAbort);
      if (options.signal?.aborted) {
        throw err instanceof Error && err.name === 'AbortError'
          ? err
          : new DOMException(trStatic('Yêu cầu đã bị hủy.', 'Request was cancelled.'), 'AbortError');
      }
      const networkMsg = trStatic(
        'Mất kết nối mạng hoặc máy chủ không phản hồi.',
        'Network connection lost or server is unreachable.'
      );
      reportClientApiError({
        path,
        method: requestMethod,
        status: 0,
        code: timedOut ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
        message: timedOut ? `Timeout after ${timeoutMs}ms` : networkMsg,
        isNetworkError: true,
        silentBackgroundSync,
      });
      throw new KtnApiError({
        message: networkMsg,
        status: 0,
        code: timedOut ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
        isNetworkError: true
      });
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onCallerAbort);
    }

    const parsedBody = await readJsonResponseSafely(res);
    data = parsedBody.data;
    rawText = parsedBody.rawText;

    const isTransientEdge503 = res.status === 503 && data === null;
    if (isTransientEdge503 && attempt < maxTransientGet503Retries && !options.signal?.aborted) {
      const retryDelayMs = [250, 600][attempt] ?? 600;
      await new Promise<void>((resolve) => {
        const retryTimer = setTimeout(() => {
          options.signal?.removeEventListener('abort', onWaitAbort);
          resolve();
        }, retryDelayMs);
        const onWaitAbort = () => {
          clearTimeout(retryTimer);
          resolve();
        };
        if (options.signal) {
          if (options.signal.aborted) {
            clearTimeout(retryTimer);
            resolve();
          } else {
            options.signal.addEventListener('abort', onWaitAbort, { once: true });
          }
        }
      });
      if (options.signal?.aborted) {
        throw new DOMException(trStatic('Yêu cầu đã bị hủy.', 'Request was cancelled.'), 'AbortError');
      }
      continue;
    }
    break;
  }

  if (data) {
    if (typeof data.serverNow === 'string') {
      updateServerClockFromIso(data.serverNow);
    } else if (
      data.session &&
      typeof data.session === 'object' &&
      typeof (data.session as Record<string, unknown>).serverNow === 'string'
    ) {
      updateServerClockFromIso((data.session as Record<string, unknown>).serverNow as string);
    }
  }

  if (!res.ok || (data && data.ok === false)) {
    const errCode =
      (typeof data?.code === 'string' && data.code) ||
      (typeof data?.error === 'string' && data.error) ||
      undefined;
    const isPasswordVerifyError =
      path.startsWith('/api/ktn/auth/change-password') &&
      errCode === 'INVALID_CURRENT_PASSWORD';
    const ACCOUNT_LOCK_CODES = new Set([
      'ADVISOR_ACCOUNT_LOCKED',
      'ADVISOR_INACTIVE',
      'ACCOUNT_SUSPENDED',
      'ACCOUNT_ARCHIVED',
      'ACCOUNT_DELETED',
      'TEACHER_ACCOUNT_LOCKED',
      'TEACHER_INACTIVE',
      'OPS_MANAGER_INACTIVE',
      'WRITER_ACCOUNT_LOCKED',
      'WRITER_INACTIVE',
    ]);
    const isAccountLockedError =
      res.status === 403 && Boolean(errCode && ACCOUNT_LOCK_CODES.has(errCode));
    if (
      ((res.status === 401 && !isPasswordVerifyError) || isAccountLockedError) &&
      typeof window !== 'undefined' &&
      !path.startsWith('/api/ktn/auth/login') &&
      !path.startsWith('/api/ktn/auth/session')
    ) {
      try {
        window.dispatchEvent(new CustomEvent('ktn:session-expired', { detail: { path, code: errCode } }));
      } catch {
        // ignore event dispatch errors
      }
    }
    if (errCode === 'COURSE_EXPIRED' && typeof data?.courseId === 'string') {
      const currentSession = getStoredSession();
      if (currentSession && Array.isArray(currentSession.onlineCourses)) {
        const expCourseId = data.courseId.trim().toLowerCase();
        const idx = currentSession.onlineCourses.findIndex(
          (c) => String(c.id || '').trim().toLowerCase() === expCourseId
        );
        if (idx >= 0) {
          const nextOnlineCourses = [...currentSession.onlineCourses];
          nextOnlineCourses[idx] = {
            ...nextOnlineCourses[idx],
            limitTime:
              typeof data.limitTime === 'string'
                ? data.limitTime
                : nextOnlineCourses[idx].limitTime ?? null,
            expiresAt:
              typeof data.expiresAt === 'string'
                ? data.expiresAt
                : nextOnlineCourses[idx].expiresAt ?? null,
            isExpired: true
          };
          saveStoredSession({
            ...currentSession,
            onlineCourses: nextOnlineCourses
          });
        }
      }
    }
    const errMessage =
      (typeof data?.message === 'string' && data.message) ||
      trStatic('Thao tác chưa thành công. Vui lòng thử lại.', 'Request failed. Please try again.');
    const telemetryMessage =
      typeof data?.message === 'string' && data.message
        ? data.message
        : buildNonJsonTelemetryMessage(res, rawText);
    reportClientApiError({
      path,
      method: options.method || 'GET',
      status: res.status || 500,
      code: errCode,
      requestId: res.headers.get('X-KTN-Request-Id') || undefined,
      message: telemetryMessage
    });
    throw new KtnApiError({
      message: errMessage,
      status: res.status || 500,
      code: errCode,
      syncStatus: typeof data?.syncStatus === 'string' ? data.syncStatus : undefined,
      dlpBlocked: Boolean(data?.dlpBlocked),
      existingStudent:
        data?.existingStudent && typeof data.existingStudent === 'object'
          ? (data.existingStudent as Record<string, unknown>)
          : undefined,
      data,
    });
  }

  return (data ?? {}) as T;
}

function resolveConsultationStaffBearer(): string {
  const session = getStoredSession();
  if (session) {
    if (
      session.token &&
      session.token !== 'DEMO-MODE-ONLY' &&
      !session.token.startsWith('KTN-') &&
      (session.role === 'admin' || session.role === 'advisor')
    ) {
      return session.token;
    }
    return '';
  }
  const staffToken = getConsultationStaffToken();
  if (staffToken && staffToken !== 'DEMO-MODE-ONLY') {
    return staffToken;
  }
  return '';
}

export async function consultationStaffRequest<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const headers = new Headers();
  if (options.headers) {
    if (options.headers instanceof Headers) {
      options.headers.forEach((value, key) => {
        headers.set(key, toHttpHeaderSafeValue(value));
      });
    } else if (Array.isArray(options.headers)) {
      for (const [key, value] of options.headers) {
        if (key && value !== undefined) {
          headers.set(key, toHttpHeaderSafeValue(String(value)));
        }
      }
    } else {
      for (const [key, value] of Object.entries(options.headers)) {
        if (key && value !== undefined) {
          headers.set(key, toHttpHeaderSafeValue(String(value)));
        }
      }
    }
  }
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  const bearer = resolveConsultationStaffBearer();
  if (bearer && !headers.has('Authorization')) {
    headers.set('Authorization', toHttpHeaderSafeValue(`Bearer ${bearer}`));
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 12000;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  let res: Response;
  try {
    res = await fetch(`${getApiBase()}${path}`, {
      ...options,
      headers,
      credentials: 'same-origin',
      signal: controller.signal
    });
  } catch (err) {
    clearTimeout(timer);
    if (options.signal?.aborted) {
      throw err instanceof Error && err.name === 'AbortError'
        ? err
        : new DOMException(trStatic('Yêu cầu đã bị hủy.', 'Request was cancelled.'), 'AbortError');
    }
    const staffNetMsg = trStatic(
      'Mất kết nối mạng hoặc máy chủ không phản hồi.',
      'Network connection lost or server is unreachable.'
    );
    reportClientApiError({
      path,
      method: options.method || 'GET',
      status: 0,
      code: timedOut ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      message: timedOut ? `Timeout after ${timeoutMs}ms` : staffNetMsg,
      isNetworkError: true
    });
    throw new KtnApiError({
      message: staffNetMsg,
      status: 0,
      code: 'NETWORK_ERROR',
      isNetworkError: true
    });
  } finally {
    clearTimeout(timer);
  }

  const parsedStaffBody = await readJsonResponseSafely(res);
  const data = parsedStaffBody.data;
  const staffRawText = parsedStaffBody.rawText;

  if (!res.ok || (data && data.ok === false)) {
    const errCode =
      (typeof data?.code === 'string' && data.code) ||
      (typeof data?.error === 'string' && data.error) ||
      undefined;
    const isStaffLoginPath = path.startsWith('/api/ktn/consultations/staff/login');
    const isAdvisorLockedError =
      res.status === 403 && errCode === 'ADVISOR_ACCOUNT_LOCKED';
    const hasStoredStandardSession = Boolean(getStoredSession());
    const hasStandaloneStaffToken =
      !hasStoredStandardSession && Boolean(getConsultationStaffToken());
    const isStandardSessionExpired =
      res.status === 401 &&
      !isStaffLoginPath &&
      !hasStandaloneStaffToken &&
      (hasStoredStandardSession || errCode === 'SESSION_EXPIRED' || errCode === 'SESSION_REVOKED');
    if (
      (isAdvisorLockedError || isStandardSessionExpired) &&
      typeof window !== 'undefined'
    ) {
      try {
        window.dispatchEvent(new CustomEvent('ktn:session-expired', { detail: { path, code: errCode } }));
      } catch {
        // ignore event dispatch errors
      }
    }
    const staffErrMessage =
      (typeof data?.message === 'string' && data.message) ||
      trStatic('Thao tác chưa thành công. Vui lòng thử lại.', 'Request failed. Please try again.');
    const staffTelemetryMsg =
      typeof data?.message === 'string' && data.message
        ? data.message
        : buildNonJsonTelemetryMessage(res, staffRawText);
    reportClientApiError({
      path,
      method: options.method || 'GET',
      status: res.status || 500,
      code: errCode,
      requestId: res.headers.get('X-KTN-Request-Id') || undefined,
      message: staffTelemetryMsg
    });
    throw new KtnApiError({
      message: staffErrMessage,
      status: res.status || 500,
      code: errCode
    });
  }

  return (data ?? {}) as T;
}

export async function consultationWebRequest<T>(
  path: string,
  webToken?: string | null,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const headers = new Headers();
  if (options.headers) {
    if (options.headers instanceof Headers) {
      options.headers.forEach((value, key) => {
        headers.set(key, toHttpHeaderSafeValue(value));
      });
    } else if (Array.isArray(options.headers)) {
      for (const [key, value] of options.headers) {
        if (key && value !== undefined) {
          headers.set(key, toHttpHeaderSafeValue(String(value)));
        }
      }
    } else {
      for (const [key, value] of Object.entries(options.headers)) {
        if (key && value !== undefined) {
          headers.set(key, toHttpHeaderSafeValue(String(value)));
        }
      }
    }
  }
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  let resolvedWebToken = String(webToken || '').trim();
  if (!resolvedWebToken) {
    try {
      resolvedWebToken = String(localStorage.getItem('ktn_consult_web') || '').trim();
    } catch {
      resolvedWebToken = '';
    }
  }
  if (resolvedWebToken && !headers.has('Authorization')) {
    headers.set('Authorization', toHttpHeaderSafeValue(`Bearer ${resolvedWebToken}`));
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 12000;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  let res: Response;
  try {
    res = await fetch(`${getApiBase()}${path}`, {
      ...options,
      headers,
      credentials: options.credentials ?? 'omit',
      signal: controller.signal
    });
  } catch (err) {
    clearTimeout(timer);
    if (options.signal?.aborted) {
      throw err instanceof Error && err.name === 'AbortError'
        ? err
        : new DOMException(trStatic('Yêu cầu đã bị hủy.', 'Request was cancelled.'), 'AbortError');
    }
    const staffNetMsg = trStatic(
      'Mất kết nối mạng hoặc máy chủ không phản hồi.',
      'Network connection lost or server is unreachable.'
    );
    reportClientApiError({
      path,
      method: options.method || 'GET',
      status: 0,
      code: timedOut ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      message: timedOut ? `Timeout after ${timeoutMs}ms` : staffNetMsg,
      isNetworkError: true
    });
    throw new KtnApiError({
      message: staffNetMsg,
      status: 0,
      code: 'NETWORK_ERROR',
      isNetworkError: true
    });
  } finally {
    clearTimeout(timer);
  }

  const parsedWebBody = await readJsonResponseSafely(res);
  const data = parsedWebBody.data;
  const webRawText = parsedWebBody.rawText;

  if (!res.ok || (data && data.ok === false)) {
    const errCode =
      (typeof data?.code === 'string' && data.code) ||
      (typeof data?.error === 'string' && data.error) ||
      undefined;
    const staffErrMessage =
      (typeof data?.message === 'string' && data.message) ||
      trStatic('Thao tác chưa thành công. Vui lòng thử lại.', 'Request failed. Please try again.');
    const webTelemetryMsg =
      typeof data?.message === 'string' && data.message
        ? data.message
        : buildNonJsonTelemetryMessage(res, webRawText);
    reportClientApiError({
      path,
      method: options.method || 'GET',
      status: res.status || 500,
      code: errCode,
      requestId: res.headers.get('X-KTN-Request-Id') || undefined,
      message: webTelemetryMsg
    });
    throw new KtnApiError({
      message: staffErrMessage,
      status: res.status || 500,
      code: errCode
    });
  }

  return (data ?? {}) as T;
}

function normalizeTeachingAssignment(raw: any): KtnTeachingAssignment {
  const rawType = String(raw?.assignmentType || raw?.type || '').trim().toLowerCase();
  const assignmentType: KtnTeachingAssignment['assignmentType'] =
    rawType === 'trial'
      ? 'trial'
      : rawType === 'native_teacher' || rawType === 'native'
      ? 'native_teacher'
      : rawType === 'assistant' || rawType === 'ta'
      ? 'assistant'
      : 'substitute';
  const rawStatus = String(raw?.status || 'pending_assign').trim().toLowerCase();
  const status: KtnTeachingAssignment['status'] =
    rawStatus === 'pending' || rawStatus === 'pending_assign'
      ? 'pending_assign'
      : rawStatus === 'assigned'
      ? 'assigned'
      : rawStatus === 'pending_approval'
      ? 'pending_approval'
      : rawStatus === 'completed'
      ? 'completed'
      : rawStatus === 'rejected'
      ? 'rejected'
      : 'cancelled';
  return {
    id: String(raw?.id || ''),
    assignmentType,
    status,
    classCode: String(raw?.classCode || ''),
    className: String(raw?.className || raw?.classCode || ''),
    sessionNum:
      raw?.sessionNum !== null && raw?.sessionNum !== undefined && Number(raw.sessionNum) >= 1
        ? Number(raw.sessionNum)
        : null,
    sessionDate: String(raw?.sessionDate || ''),
    startTime: String(raw?.startTime || '19:30'),
    endTime: String(raw?.endTime || '20:30'),
    originalTeacherCode: String(raw?.originalTeacherCode || ''),
    originalTeacherEmail: String(raw?.originalTeacherEmail || ''),
    originalTeacherName: String(raw?.originalTeacherName || ''),
    assignedTeacherCode: String(raw?.assignedTeacherCode || ''),
    assignedTeacherEmail: String(raw?.assignedTeacherEmail || ''),
    assignedTeacherName: String(raw?.assignedTeacherName || ''),
    replacesPrimaryCredit: Boolean(raw?.replacesPrimaryCredit),
    reviewedBy: String(raw?.reviewedBy || ''),
    reviewedByName: String(raw?.reviewedByName || ''),
    reviewedAt: raw?.reviewedAt || null,
    rejectionReason: String(raw?.rejectionReason || ''),
    requestReason: String(raw?.requestReason || ''),
    requestedByEmail: String(raw?.requestedByEmail || raw?.createdBy || ''),
    requestedAt: raw?.requestedAt || raw?.createdAt || null,
    assignedByEmail: String(raw?.assignedByEmail || raw?.assignedBy || ''),
    assignedAt: raw?.assignedAt || null,
    meetingUrl: String(raw?.meetingUrl || ''),
    proofImageUrl: String(raw?.proofImageUrl || ''),
    recordingUrl: String(raw?.recordingUrl || ''),
    completedAt: raw?.completedAt || raw?.taughtAt || null,
    trialStudentName: String(raw?.trialStudentName || ''),
    trialLevelNote: String(raw?.trialLevelNote || ''),
    notes: String(raw?.notes || raw?.completionNotes || ''),
    updatedAt: raw?.updatedAt || null
  };
}

interface PresignedUploadTarget {
  ok?: boolean;
  signedUrl: string;
  fileUrl: string;
  relayUrl?: string;
  signedContentType?: string;
  s3Key?: string;
}

function inferBlogClientMime(fileName: string, rawType: string, isGiftFile = false): string {
  const cleaned = String(rawType || '').split(';')[0].trim().toLowerCase();
  if (cleaned && cleaned !== 'application/octet-stream') {
    return cleaned;
  }
  const lowerName = String(fileName || '').trim().toLowerCase();
  if (isGiftFile) {
    if (lowerName.endsWith('.pdf')) return 'application/pdf';
    if (lowerName.endsWith('.docx')) {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    if (lowerName.endsWith('.doc')) return 'application/msword';
    if (lowerName.endsWith('.zip')) return 'application/zip';
    return 'application/pdf';
  }
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.gif')) return 'image/gif';
  if (lowerName.endsWith('.avif')) return 'image/avif';
  if (lowerName.endsWith('.heic')) return 'image/heic';
  if (lowerName.endsWith('.heif')) return 'image/heif';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/webp';
}

function canonicalizeClientUploadMime(rawMime: string): string {
  const clean = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (!clean) return '';
  if (clean === 'image/jpg') return 'image/jpeg';
  if (clean === 'audio/mp3' || clean === 'audio/x-mp3') return 'audio/mpeg';
  if (clean === 'audio/m4a' || clean === 'audio/x-m4a') return 'audio/mp4';
  if (clean === 'audio/x-wav' || clean === 'audio/wave') return 'audio/wav';
  if (clean === 'video/x-m4v') return 'video/mp4';
  return clean;
}

async function uploadBinaryWithRelayFallback(params: {
  presign: PresignedUploadTarget;
  body: File | Blob;
  contentType: string;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  status: number;
  fileUrl: string;
  errorCode?: string;
  errorMessage?: string;
  requestId?: string;
}> {
  const { presign, body, signal, onProgress } = params;
  const effectiveContentType =
    canonicalizeClientUploadMime(presign.signedContentType || params.contentType || '') ||
    'application/octet-stream';
  const sizeBytes = Number(body.size || 0);
  const dynamicTimeoutMs =
    params.timeoutMs ||
    Math.min(600_000, Math.max(90_000, Math.ceil(sizeBytes / (1024 * 1024)) * 6_000 + 60_000));

  const trySinglePut = async (
    targetUrl: string,
    method: 'PUT' | 'POST',
    preferFetch = false
  ): Promise<{
    ok: boolean;
    status: number;
    jsonData: Record<string, unknown> | null;
    errorCode?: string;
    requestId?: string;
  }> => {
    const isSignedTokenUrl = /[?&]mt=[^&]+/.test(targetUrl);
    const isKtnRelayEndpoint = /\/api\/ktn\/(?:upload-media|r2\/put)\b/.test(targetUrl);
    const clientScreen = isKtnRelayEndpoint ? toHttpHeaderSafeValue(getActiveClientScreenPath()) : '';
    if (!preferFetch && onProgress && typeof XMLHttpRequest !== 'undefined' && !signal) {
      return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, targetUrl, true);
        if (isSignedTokenUrl) {
          xhr.withCredentials = false;
        }
        xhr.timeout = dynamicTimeoutMs;
        xhr.setRequestHeader('Content-Type', effectiveContentType);
        if (clientScreen) {
          xhr.setRequestHeader('X-KTN-Client-Screen', clientScreen);
        }
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            onProgress(Math.min(99, Math.max(5, Math.round((evt.loaded / evt.total) * 100))));
          }
        };
        xhr.onload = () => {
          let parsed: Record<string, unknown> | null = null;
          if (xhr.responseText) {
            try {
              const maybeObj = JSON.parse(xhr.responseText);
              if (maybeObj && typeof maybeObj === 'object') {
                parsed = maybeObj as Record<string, unknown>;
              }
            } catch {
              // non-JSON response (e.g. raw S3 XML)
            }
          }
          let xhrReqId = '';
          try {
            xhrReqId = isKtnRelayEndpoint ? String(xhr.getResponseHeader('X-KTN-Request-Id') || '').trim() : '';
          } catch {}
          const xhrErrCode =
            typeof parsed?.error === 'string' && parsed.error.trim()
              ? parsed.error.trim()
              : undefined;
          resolve({
            ok: xhr.status >= 200 && xhr.status < 300,
            status: xhr.status || 502,
            jsonData: parsed,
            errorCode: xhrErrCode,
            requestId: xhrReqId || undefined
          });
        };
        xhr.onerror = () => resolve({ ok: false, status: 0, jsonData: null });
        xhr.ontimeout = () => resolve({ ok: false, status: 408, jsonData: null });
        xhr.send(body);
      });
    }

    try {
      const uploadHeaders: Record<string, string> = { 'Content-Type': effectiveContentType };
      if (clientScreen) {
        uploadHeaders['X-KTN-Client-Screen'] = clientScreen;
      }
      const res = await fetch(targetUrl, {
        method,
        headers: uploadHeaders,
        body,
        signal,
        referrerPolicy: 'no-referrer',
        ...(isSignedTokenUrl ? { credentials: 'omit' as const } : {})
      });
      let parsed: Record<string, unknown> | null = null;
      const respCt = String(res.headers.get('content-type') || '').toLowerCase();
      if (method === 'POST' || respCt.includes('json') || !res.ok) {
        parsed = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      }
      const fetchErrCode =
        typeof parsed?.error === 'string' && parsed.error.trim()
          ? parsed.error.trim()
          : undefined;
      const fetchReqId = isKtnRelayEndpoint ? String(res.headers.get('X-KTN-Request-Id') || '').trim() : '';
      return {
        ok: res.ok,
        status: res.status || 502,
        jsonData: parsed,
        errorCode: fetchErrCode,
        requestId: fetchReqId || undefined
      };
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      return { ok: false, status: 0, jsonData: null };
    }
  };

  const directRes = await trySinglePut(presign.signedUrl, 'PUT');
  if (directRes.ok) {
    const directFileUrl =
      typeof directRes.jsonData?.fileUrl === 'string' && directRes.jsonData.fileUrl.trim()
        ? directRes.jsonData.fileUrl.trim()
        : presign.fileUrl;
    return { ok: true, status: directRes.status, fileUrl: directFileUrl };
  }

  const relayUrl = String(presign.relayUrl || '').trim();
  const hasSeparateRelay = Boolean(relayUrl) && relayUrl !== presign.signedUrl;
  const isSameSignedEndpoint =
    (Boolean(relayUrl) && relayUrl === presign.signedUrl) ||
    /\/api\/ktn\/(upload-media|r2\/put)\b/.test(presign.signedUrl);
  const PERMANENT_UPLOAD_REJECT_CODES = new Set([
    'DANGEROUS_FILE_TYPE',
    'UNSUPPORTED_FILE_TYPE',
    'FILE_TOO_LARGE',
    'FILE_SIZE_LIMIT_EXCEEDED',
    'INVALID_UPLOAD_RELAY_TOKEN',
    'INVALID_R2_UPLOAD_TOKEN'
  ]);
  const isRecoverableSameEndpoint400 =
    directRes.status === 400 &&
    sizeBytes > 0 &&
    !PERMANENT_UPLOAD_REJECT_CODES.has(String(directRes.errorCode || ''));

  const shouldFallbackToRelay =
    (hasSeparateRelay &&
      (directRes.status === 403 ||
        directRes.status === 400 ||
        directRes.status === 405 ||
        directRes.status === 408 ||
        directRes.status === 0 ||
        directRes.status >= 500)) ||
    (isSameSignedEndpoint &&
      (isRecoverableSameEndpoint400 ||
        directRes.status === 405 ||
        directRes.status === 408 ||
        directRes.status === 0 ||
        directRes.status >= 500));
  const fallbackPostUrl = relayUrl || presign.signedUrl;

  if (shouldFallbackToRelay && fallbackPostUrl) {
    if (
      isSameSignedEndpoint &&
      (directRes.status === 0 || directRes.status === 408 || directRes.status >= 500)
    ) {
      const backoffMs =
        typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test' ? 10 : 350;
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
    const relayRes = await trySinglePut(
      fallbackPostUrl,
      'POST',
      isSameSignedEndpoint && isRecoverableSameEndpoint400
    );
    if (relayRes.ok) {
      onProgress?.(99);
      const relayFileUrl =
        typeof relayRes.jsonData?.fileUrl === 'string' && relayRes.jsonData.fileUrl.trim()
          ? relayRes.jsonData.fileUrl.trim()
          : presign.fileUrl;
      return { ok: true, status: relayRes.status, fileUrl: relayFileUrl };
    }
    const relayMsg =
      typeof relayRes.jsonData?.message === 'string' && relayRes.jsonData.message.trim()
        ? relayRes.jsonData.message.trim()
        : typeof directRes.jsonData?.message === 'string' && directRes.jsonData.message.trim()
          ? directRes.jsonData.message.trim()
          : undefined;
    return {
      ok: false,
      status: relayRes.status > 0 ? relayRes.status : directRes.status > 0 ? directRes.status : 0,
      fileUrl: presign.fileUrl,
      errorCode: relayRes.errorCode || directRes.errorCode,
      errorMessage: relayMsg,
      requestId: relayRes.requestId || directRes.requestId
    };
  }

  const directMsg =
    typeof directRes.jsonData?.message === 'string' && directRes.jsonData.message.trim()
      ? directRes.jsonData.message.trim()
      : undefined;
  return {
    ok: false,
    status: directRes.status,
    fileUrl: presign.fileUrl,
    errorCode: directRes.errorCode,
    errorMessage: directMsg,
    requestId: directRes.requestId
  };
}

let explicitLogoutInTab = false;

export function markExplicitLogoutInTab(): void {
  explicitLogoutInTab = true;
}

export function clearExplicitLogoutInTab(): void {
  explicitLogoutInTab = false;
}

export const ktnApi = {
  async login(email: string, password: string): Promise<{ session: KtnUserSession; token: string }> {
    const res = await ktnRequest<{
      ok: boolean;
      session: KtnUserSession;
      token: string;
    }>('/api/ktn/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    explicitLogoutInTab = false;
    clearConsultationStaffToken();
    const saved = saveStoredSession(res.session, res.token);
    return { session: saved, token: res.token };
  },

  async verifySession(): Promise<KtnUserSession | null> {
    const stored = getStoredSession();
    if (!stored?.token) {
      if (typeof window === 'undefined' || explicitLogoutInTab) return null;
      try {
        const res = await ktnRequest<{
          ok: boolean;
          authenticated: boolean;
          session: KtnUserSession;
          token: string;
        }>('/api/ktn/auth/session', {
          credentials: 'include'
        });
        if (res.authenticated && res.session) {
          return saveStoredSession(res.session, res.token || '');
        }
        return null;
      } catch {
        return null;
      }
    }
    const tokenAtStart = stored.token;
    try {
      const res = await ktnRequest<{
        ok: boolean;
        authenticated: boolean;
        session: KtnUserSession;
        token: string;
      }>('/api/ktn/auth/session', {
        credentials: 'include'
      });
      const latest = getStoredSession();
      if (latest?.token && latest.token !== tokenAtStart) {
        return latest;
      }
      if (res.authenticated && res.session) {
        return saveStoredSession(res.session, res.token || tokenAtStart);
      }
      clearStoredSession();
      return null;
    } catch (err) {
      const latest = getStoredSession();
      if (latest?.token && latest.token !== tokenAtStart) {
        return latest;
      }
      if (
        err instanceof KtnApiError &&
        (err.status === 401 ||
          err.status === 403 ||
          (err.status === 503 &&
            (err.code === 'ADVISOR_LOOKUP_FAILED' || err.code === 'WRITER_LOOKUP_FAILED')))
      ) {
        clearStoredSession();
        return null;
      }
      return stored;
    }
  },

  async logout(tokenOverride?: string): Promise<void> {
    const tokenToRevoke = String(tokenOverride || getStoredSession()?.token || '').trim();
    clearStoredSession();
    clearConsultationStaffToken();
    const collectedSubs: PushSubscription[] = [];
    try {
      let unsubscribeEndpoint = '';
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const regs =
            typeof navigator.serviceWorker.getRegistrations === 'function'
              ? await navigator.serviceWorker.getRegistrations()
              : [];
          const rootReg = await navigator.serviceWorker.getRegistration('/').catch(() => null);
          const allRegs = [...regs, ...(rootReg ? [rootReg] : [])];
          const seenEndpoints = new Set<string>();
          for (const reg of allRegs) {
            const sub = await reg?.pushManager?.getSubscription().catch(() => null);
            if (sub?.endpoint && !seenEndpoints.has(sub.endpoint)) {
              seenEndpoints.add(sub.endpoint);
              collectedSubs.push(sub);
              if (!unsubscribeEndpoint) {
                unsubscribeEndpoint = String(sub.endpoint).trim();
              }
            }
          }
        } catch {
          // ignore
        }
      }
      const headers: Record<string, string> = {};
      if (
        tokenToRevoke &&
        tokenToRevoke !== 'DEMO-MODE-ONLY' &&
        !tokenToRevoke.startsWith('KTN-')
      ) {
        headers.Authorization = `Bearer ${tokenToRevoke}`;
      }
      await ktnRequest('/api/ktn/auth/logout', {
        method: 'POST',
        headers,
        body: JSON.stringify(
          collectedSubs.length > 0
            ? {
                unsubscribeEndpoint,
                unsubscribeEndpoints: collectedSubs.map((s) => String(s.endpoint).trim()),
              }
            : {}
        )
      });
    } catch {
      // Best-effort server revoke, always clear client state
    } finally {
      for (const sub of collectedSubs) {
        await sub.unsubscribe().catch(() => false);
      }
      const currentToken = getStoredSession()?.token;
      if (!currentToken || currentToken === tokenToRevoke) {
        clearStoredSession();
        clearConsultationStaffToken();
      }
    }
  },

  async getStudentMe(sync = false): Promise<KtnStudentRecord> {
    const res = await ktnRequest<{ ok: boolean; student: KtnStudentRecord }>(
      `/api/ktn/students/me${sync ? '?sync=1' : ''}`
    );
    return res.student;
  },

  async getCourses(): Promise<KtnCourse[]> {
    const res = await ktnRequest<{ ok: boolean; courses: KtnCourse[] }>('/api/ktn/courses');
    return Array.isArray(res.courses)
      ? res.courses.map((c) => ({
          ...c,
          demoVideoUrl: c.demoVideoUrl ? resolveMediaUrl(c.demoVideoUrl) : c.demoVideoUrl ?? null,
        }))
      : [];
  },

  async getCourseUnits(courseId: string): Promise<KtnLessonUnit[]> {
    const res = await ktnRequest<{
      ok: boolean;
      units: Array<Record<string, unknown>>;
      courseEntitlement?: OnlineCourseEntitlement | null;
    }>(
      `/api/ktn/courses/units?courseId=${encodeURIComponent(courseId)}`
    );
    if (res.courseEntitlement && res.courseEntitlement.id) {
      const currentSession = getStoredSession();
      if (currentSession && Array.isArray(currentSession.onlineCourses)) {
        const idx = currentSession.onlineCourses.findIndex(
          (c) => String(c.id) === String(res.courseEntitlement!.id)
        );
        if (idx >= 0) {
          const nextOnlineCourses = [...currentSession.onlineCourses];
          nextOnlineCourses[idx] = {
            ...nextOnlineCourses[idx],
            ...res.courseEntitlement,
          };
          saveStoredSession({
            ...currentSession,
            onlineCourses: nextOnlineCourses,
          });
        }
      }
    }
    const rawUnits = Array.isArray(res.units) ? res.units : [];
    const sorted = [...rawUnits].sort(
      (a, b) => Number(a?.index ?? a?.num ?? 0) - Number(b?.index ?? b?.num ?? 0)
    );
    return sorted.map((u, idx) => {
      const unitId = String(u.unitId || u._id || u.id || `unit-${idx + 1}`).trim();
      const resources = Array.isArray(u.resources) ? (u.resources as Array<Record<string, unknown>>) : [];
      const rawVid = String(
        u.videoId ||
          resources[0]?._id ||
          resources[0]?.id ||
          ''
      ).trim();
      const streamUrl = resolveMediaUrl(
        typeof u.streamUrl === 'string' && u.streamUrl
          ? u.streamUrl
          : typeof u.video === 'string' && u.video.startsWith('/api/ktn/')
          ? u.video
          : ''
      );
      const posterUrl = resolveMediaUrl(typeof u.posterUrl === 'string' ? u.posterUrl : '');
      const durMs = Number(u.durationMs || resources[0]?.duration || 0);
      const duration = String(
        u.duration ||
          (durMs > 0
            ? `${Math.floor(durMs / 60000)}:${String(Math.floor((durMs % 60000) / 1000)).padStart(2, '0')}`
            : '15:00')
      );
      const num = Number(u.lessonNumber ?? u.num) > 0 ? Number(u.lessonNumber ?? u.num) : idx + 1;
      const materials = Array.isArray(u.materials)
        ? (u.materials as KtnLessonUnit['materials'])!.map((m) => ({
            ...m,
            url: resolveMediaUrl(m.url),
            fileUrl: m.fileUrl ? resolveMediaUrl(m.fileUrl) : m.fileUrl,
            baseUrl: m.baseUrl ? resolveMediaUrl(m.baseUrl) : m.baseUrl,
          }))
        : [];
      const audioTracks = Array.isArray(u.audioTracks)
        ? (u.audioTracks as KtnLessonUnit['audioTracks'])!.map((a) => ({
            ...a,
            url: resolveMediaUrl(a.url),
          }))
        : [];
      const parts = Array.isArray(u.parts)
        ? (u.parts as KtnLessonUnit['parts'])!.map((p) => ({
            ...p,
            url: p.url ? resolveMediaUrl(p.url) : p.url ?? null,
            streamUrl: p.streamUrl ? resolveMediaUrl(p.streamUrl) : p.streamUrl ?? null,
            posterUrl: p.posterUrl ? resolveMediaUrl(p.posterUrl) : p.posterUrl,
            drmPlaybackUrl: p.drmPlaybackUrl ? resolveMediaUrl(p.drmPlaybackUrl) : p.drmPlaybackUrl ?? null,
          }))
        : [];
      const drmPlaybackUrl =
        typeof u.drmPlaybackUrl === 'string' && u.drmPlaybackUrl
          ? resolveMediaUrl(u.drmPlaybackUrl)
          : null;
      return {
        ...(u as unknown as KtnLessonUnit),
        id: unitId,
        _id: unitId,
        unitId,
        num,
        lessonNumber: typeof u.lessonNumber === 'number' ? u.lessonNumber : num,
        partNumber:
          typeof u.partNumber === 'string' || typeof u.partNumber === 'number'
            ? (u.partNumber as string | number)
            : null,
        partLabel: typeof u.partLabel === 'string' || u.partLabel === null ? (u.partLabel as string | null) : null,
        unitType: (u.unitType as KtnLessonUnit['unitType']) || 'lesson',
        rawTitle: typeof u.rawTitle === 'string' ? u.rawTitle : String(u.title || `Bài ${num}`),
        title: String(u.title || `Bài ${num}`),
        titleZh: typeof u.titleZh === 'string' ? u.titleZh : '',
        titleVi: typeof u.titleVi === 'string' ? u.titleVi : '',
        grammar: typeof u.grammar === 'string' ? u.grammar : '',
        sgkPage: typeof u.sgkPage === 'number' ? u.sgkPage : null,
        sbtPage: typeof u.sbtPage === 'number' ? u.sbtPage : null,
        voVietPage: typeof u.voVietPage === 'number' ? u.voVietPage : null,
        audioTracks,
        materials,
        homeworkAssignment: (u.homeworkAssignment as KtnHomeworkAssignment | null) || null,
        parts,
        video: streamUrl,
        videoId: rawVid || undefined,
        streamUrl: streamUrl || null,
        posterUrl,
        drmEnabled: Boolean(u.drmEnabled),
        drmPolicy: (typeof u.drmPolicy === 'string' ? u.drmPolicy : 'drmDisabled') as KtnDrmPolicy,
        drmPlaybackUrl,
        drmFallbackAllowed: u.drmFallbackAllowed !== false,
        drmCaptureProtectionGuaranteed: Boolean(u.drmCaptureProtectionGuaranteed),
        duration
      };
    });
  },

  async getDrmPlayback(unitId: string, courseId?: string | null): Promise<KtnDrmPlaybackInfo> {
    const qs = new URLSearchParams({ unitId });
    if (courseId) qs.set('courseId', courseId);
    const res = await ktnRequest<KtnDrmPlaybackInfo>(`/api/ktn/drm/playback?${qs.toString()}`);
    return {
      ...res,
      licenseEndpoints: {
        widevine: resolveMediaUrl(res.licenseEndpoints?.widevine || '/api/ktn/drm/license/widevine'),
        playready: resolveMediaUrl(res.licenseEndpoints?.playready || '/api/ktn/drm/license/playready'),
        fairplay: resolveMediaUrl(res.licenseEndpoints?.fairplay || '/api/ktn/drm/license/fairplay'),
      },
      fairplayCertificateUrl: resolveMediaUrl(res.fairplayCertificateUrl || '/api/ktn/drm/fairplay-cert'),
      manifests: {
        ...res.manifests,
        dashUrl: res.manifests?.dashUrl ? resolveMediaUrl(res.manifests.dashUrl) : null,
        hlsFairPlayUrl: res.manifests?.hlsFairPlayUrl ? resolveMediaUrl(res.manifests.hlsFairPlayUrl) : null,
      },
      fallbackStreamUrl: res.fallbackStreamUrl ? resolveMediaUrl(res.fallbackStreamUrl) : null,
    };
  },

  async getDrmPolicy(courseId: string): Promise<KtnDrmPolicyConfigResponse> {
    return ktnRequest<KtnDrmPolicyConfigResponse>(
      `/api/ktn/drm/policy?courseId=${encodeURIComponent(courseId)}`
    );
  },

  async updateDrmPolicy(payload: {
    courseId: string;
    policy: KtnDrmPolicy;
    pilotEmails?: string[];
    pilotUnitIds?: string[];
    pilotVideoIds?: string[];
    packagedAssets?: Record<string, {
      dashUrl?: string | null;
      hlsFairPlayUrl?: string | null;
      encryptionScheme?: 'cbcs' | 'cenc';
      keyId?: string;
    }>;
  }): Promise<KtnDrmPolicyConfigResponse> {
    return ktnRequest<KtnDrmPolicyConfigResponse>('/api/ktn/drm/policy', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getCourseHomeworkConfigs(courseId: string): Promise<Record<string, KtnHomeworkAssignment>> {
    const res = await ktnRequest<{ ok: boolean; configs: Record<string, KtnHomeworkAssignment> }>(
      `/api/ktn/courses/homework-configs?courseId=${encodeURIComponent(courseId)}`
    );
    return res.configs || {};
  },

  async saveCourseHomeworkConfig(payload: {
    courseId: string;
    lessonNumber?: number | null;
    unitId?: string | null;
    assigned: boolean;
    mandatory?: boolean;
    title: string;
    instructions: string;
    relatedPages?: string | null;
    allowedTypes?: Array<'audio' | 'image' | 'pdf' | 'video' | 'text'>;
    maxFiles?: number;
    deadline?: string | null;
    completionCriteria?: string | null;
    sampleMaterialUrl?: string | null;
    sampleAttachmentUrl?: string | null;
  }): Promise<{ ok: boolean; config: KtnHomeworkAssignment }> {
    const sampleUrl = payload.sampleAttachmentUrl ?? payload.sampleMaterialUrl;
    return ktnRequest('/api/ktn/courses/homework-configs', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        ...(sampleUrl !== undefined
          ? { sampleMaterialUrl: sampleUrl, sampleAttachmentUrl: sampleUrl }
          : {})
      })
    });
  },

  async getClasses(options?: { lite?: boolean; scope?: 'active' | 'closed' }): Promise<KtnClassItem[]> {
    const params = new URLSearchParams();
    if (options?.lite) params.set('lite', '1');
    if (options?.scope === 'closed') params.set('scope', 'closed');
    const qs = params.toString();
    const res = await ktnRequest<{ ok: boolean; classes: KtnClassItem[] }>(
      `/api/ktn/classes${qs ? `?${qs}` : ''}`
    );
    const list = Array.isArray(res.classes) ? res.classes : [];
    if (options?.scope === 'closed') {
      return list;
    }
    return list.filter((c) => c.active !== false);
  },

  async saveClass(payload: {
    id: string;
    classCode?: string;
    name: string;
    mode?: 'create' | 'update';
    isNew?: boolean;
    clientRequestId?: string;
    teacher_code?: string;
    teacherCode?: string;
    teacher_email?: string;
    teacherEmail?: string;
    schedule?: string;
    total_lessons?: number;
    totalLessons?: number;
    current_lesson?: number;
    currentLesson?: number;
    active?: boolean;
    scheduleConfig?: Partial<ClassScheduleConfig> & {
      daysOfWeek?: number[];
      startTime?: string;
      endTime?: string;
      timezone?: string;
      effectiveFrom?: string;
      effectiveUntil?: string | null;
      mode?: 'weekly' | 'custom_sessions';
      scheduleMode?: 'weekly' | 'custom_sessions';
      customSessions?: CustomClassSession[];
      exceptions?: ClassScheduleException[];
      meetingUrl?: string;
      status?: 'confirmed' | 'unconfirmed' | 'paused';
      notifyMembers?: boolean;
    };
  }): Promise<{
    ok: boolean;
    classItem: KtnClassItem;
    roomId?: string;
    chatRoom?: Record<string, unknown>;
    scheduleConfig?: ClassScheduleConfig | null;
    idempotentReplay?: boolean;
    message?: string;
  }> {
    const cleanCode = String(payload.id || payload.classCode || '')
      .trim()
      .toUpperCase();
    return ktnRequest('/api/ktn/classes', {
      method: 'POST',
      headers: payload.clientRequestId
        ? { 'Idempotency-Key': payload.clientRequestId }
        : undefined,
      body: JSON.stringify({
        ...payload,
        id: cleanCode,
        classCode: cleanCode,
      })
    });
  },

  async createClass(payload: {
    id?: string;
    classCode?: string;
    name: string;
    clientRequestId?: string;
    teacher_code?: string;
    teacherCode?: string;
    teacher_email?: string;
    teacherEmail?: string;
    schedule?: string;
    total_lessons?: number;
    totalLessons?: number;
    scheduleConfig?: Partial<ClassScheduleConfig> & {
      daysOfWeek?: number[];
      startTime?: string;
      endTime?: string;
      timezone?: string;
      effectiveFrom?: string;
      effectiveUntil?: string | null;
      mode?: 'weekly' | 'custom_sessions';
      scheduleMode?: 'weekly' | 'custom_sessions';
      customSessions?: CustomClassSession[];
      exceptions?: ClassScheduleException[];
      meetingUrl?: string;
      status?: 'confirmed' | 'unconfirmed' | 'paused';
      notifyMembers?: boolean;
    };
  }) {
    const cleanCode = String(payload.id || payload.classCode || '')
      .trim()
      .toUpperCase();
    return this.saveClass({
      ...payload,
      id: cleanCode,
      classCode: cleanCode,
      mode: 'create',
      isNew: true,
    });
  },

  async deleteClass(
    classCodeOrPayload:
      | string
      | {
          id?: string;
          classCode?: string;
          confirmClassCode?: string;
          reason?: string;
        }
  ): Promise<{
    ok: boolean;
    deletedClassId?: string;
    classCode?: string;
    active?: boolean;
    studentCount?: number;
    unassignedStudentCount?: number;
    cancelledProposalCount?: number;
    message?: string;
  }> {
    const rawCode =
      typeof classCodeOrPayload === 'string'
        ? classCodeOrPayload
        : classCodeOrPayload.classCode || classCodeOrPayload.id || '';
    const cleanCode = String(rawCode || '').trim().toUpperCase();
    if (!cleanCode) {
      throw new KtnApiError({
        message: trStatic('Thiếu mã lớp cần xóa.', 'Missing class code to delete.'),
        status: 400,
        code: 'MISSING_CLASS_CODE',
      });
    }
    const confirmCode =
      typeof classCodeOrPayload === 'object' && classCodeOrPayload.confirmClassCode
        ? String(classCodeOrPayload.confirmClassCode).trim().toUpperCase()
        : cleanCode;
    const reason =
      typeof classCodeOrPayload === 'object' && classCodeOrPayload.reason
        ? String(classCodeOrPayload.reason).trim()
        : undefined;
    return ktnRequest(
      `/api/ktn/classes?classCode=${encodeURIComponent(cleanCode)}&id=${encodeURIComponent(cleanCode)}`,
      {
        method: 'DELETE',
        body: JSON.stringify({
          id: cleanCode,
          classCode: cleanCode,
          confirmClassCode: confirmCode,
          confirmDelete: true,
          ...(reason ? { reason } : {}),
        }),
      }
    );
  },

  async closeClass(payload: {
    classCode: string;
    reason?: string;
    notifyTeacher?: boolean;
  }): Promise<{
    ok: boolean;
    closed?: boolean;
    classCode: string;
    unassignedStudentCount?: number;
    cancelledProposalCount?: number;
    historyPreserved?: boolean;
    payrollPreserved?: boolean;
    message?: string;
  }> {
    const cleanCode = String(payload.classCode || '').trim().toUpperCase();
    return ktnRequest('/api/ktn/classes/close', {
      method: 'POST',
      body: JSON.stringify({
        classCode: cleanCode,
        ...(payload.reason ? { reason: payload.reason.trim() } : {}),
        notifyTeacher: payload.notifyTeacher !== false,
      }),
    });
  },

  async reopenClass(payload: {
    classCode: string;
    restoreTeacher?: boolean;
    restoreSchedule?: boolean;
  }): Promise<{
    ok: boolean;
    reopened?: boolean;
    classCode: string;
    teacherRestored?: boolean;
    message?: string;
  }> {
    const cleanCode = String(payload.classCode || '').trim().toUpperCase();
    return ktnRequest('/api/ktn/classes/reopen', {
      method: 'POST',
      body: JSON.stringify({
        classCode: cleanCode,
        restoreTeacher: payload.restoreTeacher !== false,
        restoreSchedule: payload.restoreSchedule !== false,
      }),
    });
  },

  async getClassCloseRequests(params?: {
    status?: 'pending' | 'all';
    classCode?: string;
  }): Promise<{
    ok: boolean;
    requests: KtnClassCloseRequest[];
    pendingCount: number;
  }> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.classCode) qs.set('classCode', params.classCode.trim().toUpperCase());
    const q = qs.toString();
    return ktnRequest(`/api/ktn/classes/close-requests${q ? `?${q}` : ''}`);
  },

  async requestCloseClass(payload: {
    classCode: string;
    reason?: string;
    requestType?: 'close' | 'advance_level';
    suggestedNextCode?: string;
  }): Promise<{
    ok: boolean;
    request: KtnClassCloseRequest;
    notifiedAdminCount?: number;
    message?: string;
  }> {
    const cleanCode = String(payload.classCode || '').trim().toUpperCase();
    return ktnRequest('/api/ktn/classes/close-request', {
      method: 'POST',
      body: JSON.stringify({
        classCode: cleanCode,
        ...(payload.reason ? { reason: payload.reason.trim() } : {}),
        ...(payload.requestType ? { requestType: payload.requestType } : {}),
        ...(payload.suggestedNextCode ? { suggestedNextCode: payload.suggestedNextCode.trim().toUpperCase() } : {}),
      }),
    });
  },

  async renameClassCode(payload: {
    oldClassCode: string;
    newClassCode: string;
    newName?: string;
  }): Promise<{
    ok: boolean;
    oldClassCode: string;
    newClassCode: string;
    classCode: string;
    migratedStudentCount?: number;
    payrollPreserved?: boolean;
    classItem?: KtnClassItem;
    message?: string;
  }> {
    return ktnRequest('/api/ktn/classes/rename-code', {
      method: 'POST',
      body: JSON.stringify({
        oldClassCode: String(payload.oldClassCode || '').trim().toUpperCase(),
        newClassCode: String(payload.newClassCode || '').trim().toUpperCase(),
        ...(payload.newName?.trim() ? { newName: payload.newName.trim() } : {}),
      }),
    });
  },

  async advanceClassLevel(payload: {
    sourceClassCode: string;
    newClassCode: string;
    newClassName: string;
    startDate?: string;
    totalLessons?: number;
    requestId?: string;
    reason?: string;
  }): Promise<{
    ok: boolean;
    sourceClassCode: string;
    newClassCode: string;
    newClassName: string;
    startDate: string;
    transferredStudentCount?: number;
    payrollPreserved?: boolean;
    classItem?: KtnClassItem;
    message?: string;
  }> {
    return ktnRequest('/api/ktn/classes/advance-level', {
      method: 'POST',
      body: JSON.stringify({
        sourceClassCode: String(payload.sourceClassCode || '').trim().toUpperCase(),
        newClassCode: String(payload.newClassCode || '').trim().toUpperCase(),
        newClassName: String(payload.newClassName || '').trim(),
        ...(payload.startDate ? { startDate: payload.startDate.trim().slice(0, 10) } : {}),
        ...(payload.totalLessons ? { totalLessons: payload.totalLessons } : {}),
        ...(payload.requestId ? { requestId: payload.requestId } : {}),
        ...(payload.reason ? { reason: payload.reason.trim() } : {}),
      }),
    });
  },

  async cancelClassCloseRequest(payload: {
    requestId?: string;
    classCode?: string;
  }): Promise<{
    ok: boolean;
    request: KtnClassCloseRequest;
    message?: string;
  }> {
    return ktnRequest('/api/ktn/classes/close-request/cancel', {
      method: 'POST',
      body: JSON.stringify({
        ...(payload.requestId ? { requestId: payload.requestId } : {}),
        ...(payload.classCode ? { classCode: payload.classCode.trim().toUpperCase() } : {}),
      }),
    });
  },

  async reviewClassCloseRequest(payload: {
    requestId: string;
    decision: 'approve' | 'reject';
    reviewNote?: string;
  }): Promise<{
    ok: boolean;
    decision: 'approve' | 'reject';
    classCode: string;
    request: KtnClassCloseRequest;
    message?: string;
  }> {
    return ktnRequest('/api/ktn/classes/close-requests/review', {
      method: 'POST',
      body: JSON.stringify({
        requestId: payload.requestId,
        decision: payload.decision,
        ...(payload.reviewNote ? { reviewNote: payload.reviewNote.trim() } : {}),
      }),
    });
  },

  async getClassSchedule(classCode: string): Promise<{
    ok: boolean;
    classCode: string;
    className: string;
    scheduleStatus: 'confirmed' | 'legacy_unconfirmed' | 'unconfirmed' | 'paused';
    officialScheduleText: string;
    legacyScheduleText: string;
    scheduleConfig: ClassScheduleConfig | null;
    suggestedFromLegacyText?: {
      daysOfWeek?: number[];
      startTime?: string;
      endTime?: string;
      legacyText?: string;
    } | null;
    upcomingSessions: UpcomingClassSession[];
    nextSession: UpcomingClassSession | null;
  }> {
    return ktnRequest(
      `/api/ktn/classes/schedule?classCode=${encodeURIComponent(classCode)}`
    );
  },

  async saveClassSchedule(payload: {
    classCode: string;
    daysOfWeek?: number[];
    dayOfWeek?: string | number | number[];
    startTime: string;
    endTime: string;
    timezone?: string;
    effectiveFrom?: string;
    effectiveUntil?: string | null;
    mode?: 'weekly' | 'custom_sessions';
    scheduleSlots?: ClassScheduleConfig['scheduleSlots'];
    customSessions?: CustomClassSession[];
    exceptions?: ClassScheduleException[];
    meetingUrl?: string;
    status?: 'confirmed' | 'unconfirmed' | 'paused';
    notifyMembers?: boolean;
    teacherWeeklyUpdate?: boolean;
    resetTeacherWeeklyLock?: boolean;
  }): Promise<{
    ok: boolean;
    classCode: string;
    scheduleStatus: 'confirmed' | 'unconfirmed' | 'paused';
    officialScheduleText: string;
    scheduleConfig: ClassScheduleConfig;
    upcomingSessions: UpcomingClassSession[];
    nextSession: UpcomingClassSession | null;
    message: string;
  }> {
    return ktnRequest('/api/ktn/classes/schedule', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async runScheduleReminders(payload?: {
    nowMs?: number;
    dryRun?: boolean;
    classCode?: string;
  }): Promise<{
    ok: boolean;
    checkedAt: string;
    vnNow: string;
    remindedSessionsCount: number;
    dispatchedCount: number;
    skippedDuplicatesCount: number;
    details: Array<Record<string, unknown>>;
  }> {
    return ktnRequest('/api/ktn/schedule/run-reminders', {
      method: 'POST',
      body: JSON.stringify(payload || {})
    });
  },

  async getClassSessions(classCode: string): Promise<KtnClassSession[]> {
    const res = await ktnRequest<{ ok: boolean; sessions: KtnClassSession[] }>(
      `/api/ktn/class-sessions?classCode=${encodeURIComponent(classCode)}`
    );
    return Array.isArray(res.sessions) ? res.sessions : [];
  },

  async saveClassSession(payload: {
    classCode: string;
    sessionNum: number;
    title: string;
    sessionDate?: string;
    summary?: string;
    recordingUrl?: string;
    postToClassChat?: boolean;
    postRecordingToChat?: boolean;
    mode?: 'append_exercise' | 'update_exercise' | 'upsert' | 'replace_all';
    replaceAllExercises?: boolean;
    exercise?: KtnSessionExercise;
    preserveExistingExercises?: boolean;
    preserveDefaultExercises?: boolean;
    status?: 'draft' | 'published';
    suppressDuplicateNotification?: boolean;
    forceNotify?: boolean;
    expectedUpdatedAt?: string | null;
    exercises: Array<{
      id?: string;
      num: number;
      title: string;
      prompt: string;
      type: string;
      submissionType?: string;
      dueDate?: string;
      status?: 'draft' | 'published';
      attachments?: KtnExerciseAttachment[];
    }>;
  }): Promise<KtnClassSession> {
    const res = await ktnRequest<{ ok: boolean; sessionItem: KtnClassSession }>(
      '/api/ktn/class-sessions',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return res.sessionItem;
  },

  async presignUpload(payload: {
    fileName: string;
    fileType: string;
    fileSize: number;
    folder?: string;
    classCode?: string;
    sessionNum?: number;
    scope?: string;
    scopeHint?: string;
  }): Promise<{
    ok: boolean;
    signedUrl: string;
    fileUrl: string;
    relayUrl?: string;
    signedContentType?: string;
    s3Key?: string;
  }> {
    const folder = payload.folder || 'homework-assignments';
    const resolvedScope =
      payload.scope ||
      payload.scopeHint ||
      (folder === 'teaching-proofs' ? 'teaching_proof' : undefined);
    const isSessionAssignmentUpload =
      Boolean(payload.classCode) &&
      folder !== 'chat' &&
      folder !== 'forum' &&
      folder !== 'teaching-proofs' &&
      payload.scopeHint !== 'teaching_proof' &&
      resolvedScope !== 'teaching_proof';
    const primaryPath = isSessionAssignmentUpload
      ? '/api/ktn/class-sessions/upload-url'
      : '/api/ktn/upload-url';
    const bodyPayload = {
      ...payload,
      folder,
      ...(resolvedScope ? { scope: resolvedScope } : {}),
      ...(payload.scopeHint ? { scopeHint: payload.scopeHint } : {})
    };

    try {
      return await ktnRequest<{
        ok: boolean;
        signedUrl: string;
        fileUrl: string;
        s3Key?: string;
      }>(primaryPath, {
        method: 'POST',
        body: JSON.stringify(bodyPayload)
      });
    } catch (err) {
      if (err instanceof KtnApiError && (err.status === 404 || err.status === 405)) {
        if (primaryPath !== '/api/ktn/upload-url') {
          try {
            return await ktnRequest<{
              ok: boolean;
              signedUrl: string;
              fileUrl: string;
            }>('/api/ktn/upload-url', {
              method: 'POST',
              body: JSON.stringify(bodyPayload)
            });
          } catch (fallbackErr) {
            if (
              !(
                fallbackErr instanceof KtnApiError &&
                (fallbackErr.status === 404 || fallbackErr.status === 405)
              )
            ) {
              throw fallbackErr;
            }
          }
        }
        return ktnRequest<{
          ok: boolean;
          signedUrl: string;
          fileUrl: string;
        }>('/api/ktn/homeworks/upload-url', {
          method: 'POST',
          body: JSON.stringify({
            fileName: payload.fileName,
            fileType: payload.fileType,
            fileSize: payload.fileSize,
            classCode: payload.classCode,
            sessionNum: payload.sessionNum
          })
        });
      }
      throw err;
    }
  },

  async uploadHomeworkAttachment(params: {
    file: File | Blob;
    fileName?: string;
    classCode: string;
    sessionNum: number;
    allowedClassCodes?: string[];
    isDemoMode?: boolean;
    signal?: AbortSignal;
    onProgress?: (percent: number) => void;
  }): Promise<KtnExerciseAttachment> {
    const rawFile = params.file;
    const fileName = String(
      params.fileName || (rawFile as File).name || `tai-lieu-buoi-${params.sessionNum}.pdf`
    ).trim();
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    const mappedMime = ALLOWED_HOMEWORK_ATTACHMENT_EXTENSIONS[ext];
    if (!mappedMime) {
      throw new KtnApiError({
        message: trStatic(
          `Định dạng tệp ".${ext || 'unknown'}" không được hỗ trợ. Chỉ chấp nhận PDF, DOC/DOCX, PPT/PPTX, JPG/PNG, MP3/M4A, MP4.`,
          `File format ".${ext || 'unknown'}" is not supported. Allowed types: PDF, DOC/DOCX, PPT/PPTX, JPG/PNG, MP3/M4A, MP4.`
        ),
        status: 415,
        code: 'UNSUPPORTED_FILE_TYPE'
      });
    }

    const sizeBytes = Number(rawFile.size || 0);
    if (sizeBytes > MAX_HOMEWORK_ATTACHMENT_BYTES) {
      const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(1);
      throw new KtnApiError({
        message: trStatic(
          `Tệp "${fileName}" có dung lượng ${sizeMb}MB, vượt quá giới hạn tối đa 500MB/tệp cho luồng giao bài tập.`,
          `File "${fileName}" (${sizeMb}MB) exceeds the 500MB limit per homework attachment.`
        ),
        status: 413,
        code: 'FILE_TOO_LARGE'
      });
    }

    const cleanClassCode = String(params.classCode || '').trim().toUpperCase();
    if (!cleanClassCode) {
      throw new KtnApiError({
        message: trStatic(
          'Vui lòng chọn lớp học trước khi tải tài liệu đính kèm.',
          'Please select a class before uploading attachments.'
        ),
        status: 400,
        code: 'MISSING_CLASS_CODE'
      });
    }

    const session = getStoredSession();
    const allowedList =
      params.allowedClassCodes ||
      (session?.role === 'teacher' && Array.isArray(session.assignedClasses)
        ? session.assignedClasses
        : undefined);
    if (
      Array.isArray(allowedList) &&
      session?.role !== 'admin' &&
      !allowedList.some((c) => String(c || '').trim().toUpperCase() === cleanClassCode)
    ) {
      throw new KtnApiError({
        message: trStatic(
          `Giáo viên không có quyền tải tài liệu giao bài cho lớp ${cleanClassCode} không thuộc phạm vi phụ trách.`,
          `Teacher is not authorized to upload assignment materials for class ${cleanClassCode}.`
        ),
        status: 403,
        code: 'FORBIDDEN_CLASS'
      });
    }

    const mimeType =
      (rawFile.type && rawFile.type.split(';')[0].trim()) || mappedMime || 'application/octet-stream';
    if (sizeBytes <= 0) {
      throw new KtnApiError({
        message: trStatic(
          `Tệp "${fileName}" bị rỗng (0 byte). Vui lòng chọn tệp hợp lệ.`,
          `File "${fileName}" is empty (0 bytes). Please choose a valid file.`
        ),
        status: 400,
        code: 'EMPTY_FILE'
      });
    }
    const effectiveSize = sizeBytes;

    params.onProgress?.(10);

    if (params.isDemoMode || session?.token === 'DEMO-MODE-ONLY') {
      if (params.signal?.aborted) {
        throw new DOMException(trStatic('Đã hủy tải tệp.', 'File upload cancelled.'), 'AbortError');
      }
      params.onProgress?.(60);
      const demoUrl = `https://cdn.khongtunhi.com/homework-assignments/${encodeURIComponent(
        cleanClassCode
      )}/s${params.sessionNum}-${Date.now()}-${encodeURIComponent(fileName)}`;
      registerLocalUploadedMediaPreview(demoUrl, rawFile);
      params.onProgress?.(100);
      return {
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: fileName,
        url: demoUrl,
        mimeType,
        sizeBytes: effectiveSize
      };
    }

    const presign = await this.presignUpload({
      fileName,
      fileType: mimeType,
      fileSize: effectiveSize,
      folder: `homework-assignments/${cleanClassCode}/session-${params.sessionNum}`,
      classCode: cleanClassCode,
      sessionNum: params.sessionNum
    });

    if (params.signal?.aborted) {
      throw new DOMException(trStatic('Đã hủy tải tệp.', 'File upload cancelled.'), 'AbortError');
    }

    params.onProgress?.(45);

    const uploadRes = await uploadBinaryWithRelayFallback({
      presign,
      body: rawFile,
      contentType: mimeType,
      signal: params.signal
    });

    if (!uploadRes.ok) {
      if (uploadRes.status === 413) {
        throw new KtnApiError({
          message:
            uploadRes.errorMessage ||
            trStatic(
              'Dung lượng tệp vượt quá giới hạn cho phép của kho lưu trữ.',
              'File size exceeds storage limit.'
            ),
          status: 413,
          code: 'FILE_TOO_LARGE'
        });
      }
      const isNetworkDrop = uploadRes.status === 0 || uploadRes.status === 408;
      if (isNetworkDrop) {
        reportClientError({
          kind: 'network_timeout',
          endpoint: '/api/ktn/upload-media',
          method: 'PUT',
          statusCode: uploadRes.status,
          errorCode: 'NETWORK_ERROR',
          requestId: uploadRes.requestId,
          rawMessage: uploadRes.errorMessage || `Storage upload network drop (status ${uploadRes.status})`
        });
        throw new KtnApiError({
          message: trStatic(
            `Mất kết nối mạng khi tải tệp "${fileName}" lên. Vui lòng kiểm tra kết nối và thử lại.`,
            `Network connection lost while uploading "${fileName}". Please check your connection and try again.`
          ),
          status: uploadRes.status,
          code: 'NETWORK_ERROR',
          isNetworkError: true
        });
      }
      reportClientError({
        kind: 'upload_failed',
        endpoint: '/api/ktn/upload-media',
        method: 'PUT',
        statusCode: uploadRes.status || 502,
        errorCode: 'STORAGE_UPLOAD_FAILED',
        requestId: uploadRes.requestId,
        rawMessage: uploadRes.errorMessage || `Storage upload HTTP ${uploadRes.status}`
      });
      throw new KtnApiError({
        message: trStatic(
          `Không thể tải tệp "${fileName}" lên. Vui lòng thử lại.`,
          `Unable to upload "${fileName}". Please try again.`
        ),
        status: uploadRes.status || 502,
        code: 'STORAGE_UPLOAD_FAILED'
      });
    }

    params.onProgress?.(100);
    registerLocalUploadedMediaPreview(uploadRes.fileUrl, rawFile);

    return {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: fileName,
      url: uploadRes.fileUrl,
      mimeType,
      sizeBytes: effectiveSize
    };
  },

  async getHomeworks(
    classCodeOrParams?:
      | string
      | { classCode?: string; status?: string; limit?: number; offset?: number }
  ): Promise<KtnHomework[]> {
    const sp = new URLSearchParams();
    if (typeof classCodeOrParams === 'string') {
      if (classCodeOrParams.trim()) sp.set('classCode', classCodeOrParams.trim());
    } else if (classCodeOrParams && typeof classCodeOrParams === 'object') {
      if (classCodeOrParams.classCode?.trim()) sp.set('classCode', classCodeOrParams.classCode.trim());
      if (classCodeOrParams.status?.trim()) sp.set('status', classCodeOrParams.status.trim());
      if (typeof classCodeOrParams.limit === 'number' && Number.isFinite(classCodeOrParams.limit)) {
        sp.set('limit', String(classCodeOrParams.limit));
      }
      if (typeof classCodeOrParams.offset === 'number' && Number.isFinite(classCodeOrParams.offset)) {
        sp.set('offset', String(classCodeOrParams.offset));
      }
    }
    const qs = sp.toString();
    const res = await ktnRequest<{ ok: boolean; homeworks: KtnHomework[] }>(
      `/api/ktn/homeworks${qs ? `?${qs}` : ''}`
    );
    return Array.isArray(res.homeworks) ? res.homeworks : [];
  },

  async uploadHomeworkFile(
    file: File | Blob,
    fileName: string,
    onProgress?: (percent: number) => void
  ): Promise<{ fileUrl: string; fileType: string; size: number }> {
    const safeFileName =
      String(fileName || 'btvn')
        .replace(/\.{2,}/g, '.')
        .trim() || 'btvn';
    const ext = (safeFileName.split('.').pop() || '').toLowerCase();
    const extMimeMap: Record<string, string> = {
      wav: 'audio/wav',
      webm: 'audio/webm',
      mp3: 'audio/mpeg',
      m4a: 'audio/mp4',
      ogg: 'audio/ogg',
      aac: 'audio/aac',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      avif: 'image/avif',
      heic: 'image/heic',
      heif: 'image/heif',
      bmp: 'image/bmp',
      pdf: 'application/pdf',
      doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ppt: 'application/vnd.ms-powerpoint',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      mp4: 'video/mp4',
      m4v: 'video/mp4',
      mov: 'video/quicktime'
    };
    const rawMime = canonicalizeClientUploadMime(file.type || '');
    const fileType = rawMime || extMimeMap[ext] || 'application/octet-stream';
    const fileSize = Number(file.size || 0);
    if (fileSize <= 0) {
      throw new KtnApiError({
        message: trStatic(
          `Tệp "${safeFileName}" bị rỗng (0 byte). Vui lòng chọn tệp hợp lệ.`,
          `File "${safeFileName}" is empty (0 bytes). Please choose a valid file.`
        ),
        status: 400,
        code: 'EMPTY_FILE'
      });
    }
    const cacheKeyObj = typeof file === 'object' && file !== null ? file : null;
    const hwCacheStore: WeakMap<object, { fileUrl: string; fileType: string; size: number }> =
      ((globalThis as Record<string, unknown>).__ktnHwUploadCache as WeakMap<object, { fileUrl: string; fileType: string; size: number }>) ||
      (() => {
        const m = new WeakMap<object, { fileUrl: string; fileType: string; size: number }>();
        (globalThis as Record<string, unknown>).__ktnHwUploadCache = m;
        return m;
      })();
    if (cacheKeyObj) {
      const cachedUpload = hwCacheStore.get(cacheKeyObj);
      if (cachedUpload && cachedUpload.fileUrl) {
        onProgress?.(100);
        return cachedUpload;
      }
    }

    const runSingleUpload = async (): Promise<{ fileUrl: string; fileType: string; size: number }> => {
      const presign = await ktnRequest<{
        ok: boolean;
        signedUrl: string;
        fileUrl: string;
        relayUrl?: string;
        signedContentType?: string;
      }>('/api/ktn/homeworks/upload-url', {
        method: 'POST',
        body: JSON.stringify({ fileName: safeFileName, fileType, fileSize }),
        timeoutMs: 20000
      });

      onProgress?.(5);
      const uploadRes = await uploadBinaryWithRelayFallback({
        presign,
        body: file,
        contentType: fileType,
        onProgress
      });
      if (!uploadRes.ok) {
        if (uploadRes.status === 413) {
          throw new KtnApiError({
            message:
              uploadRes.errorMessage ||
              trStatic(
                'Dung lượng tệp vượt quá giới hạn cho phép của kho lưu trữ.',
                'File size exceeds storage limit.'
              ),
            status: 413,
            code: 'FILE_TOO_LARGE'
          });
        }
        if (uploadRes.status === 0 || uploadRes.status === 408) {
          throw new KtnApiError({
            message:
              uploadRes.errorMessage ||
              trStatic(
                uploadRes.status === 408
                  ? 'Hết thời gian chờ khi tải tệp bài làm lên kho lưu trữ.'
                  : 'Lỗi kết nối mạng khi tải tệp bài làm lên kho lưu trữ.',
                uploadRes.status === 408
                  ? 'Upload timed out while uploading homework file.'
                  : 'Network error while uploading your homework file.'
              ),
            status: uploadRes.status,
            code: 'HOMEWORK_UPLOAD_NETWORK_ERROR',
            requestId: uploadRes.requestId,
            isNetworkError: true
          });
        }
        throw new KtnApiError({
          message:
            uploadRes.errorMessage ||
            trStatic(
              'Không thể tải tệp bài làm lên kho lưu trữ. Em vui lòng thử lại.',
              'Unable to upload your homework file. Please try again.'
            ),
          status: uploadRes.status || 502,
          code: uploadRes.errorCode || 'HOMEWORK_UPLOAD_FAILED',
          requestId: uploadRes.requestId
        });
      }
      onProgress?.(100);
      registerLocalUploadedMediaPreview(uploadRes.fileUrl, file);
      return {
        fileUrl: uploadRes.fileUrl,
        fileType,
        size: fileSize
      };
    };

    const retryDelaysMs = [800, 1600];
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
      try {
        const result = await runSingleUpload();
        if (cacheKeyObj) hwCacheStore.set(cacheKeyObj, result);
        return result;
      } catch (err) {
        lastErr = err;
        const isTransient =
          !(err instanceof KtnApiError) ||
          err.isNetworkError ||
          err.status === 0 ||
          err.status === 408 ||
          err.status === 429 ||
          err.status >= 500;
        if (!isTransient || attempt >= retryDelaysMs.length) {
          if (err instanceof KtnApiError && err.code !== 'FILE_TOO_LARGE') {
            if (err.isNetworkError || err.status === 0 || err.status === 408) {
              reportClientError({
                kind: 'network_timeout',
                endpoint: '/api/ktn/homework/presign',
                method: 'PUT',
                statusCode: err.status,
                errorCode: 'HOMEWORK_UPLOAD_NETWORK_ERROR',
                requestId: err.requestId,
                rawMessage: err.message || `Homework storage network drop (status ${err.status})`
              });
            } else {
              const diagSuffix =
                err.code && err.code !== 'HOMEWORK_UPLOAD_FAILED'
                  ? ` (${err.code}): ${err.message}`
                  : err.message
                    ? `: ${err.message}`
                    : '';
              reportClientError({
                kind: 'upload_failed',
                endpoint: '/api/ktn/homework/presign',
                method: 'PUT',
                statusCode: err.status || 502,
                errorCode: 'HOMEWORK_UPLOAD_FAILED',
                requestId: err.requestId,
                rawMessage: `Homework storage upload HTTP ${err.status}${diagSuffix}`
              });
            }
          }
          throw err;
        }
        await new Promise((r) => setTimeout(r, retryDelaysMs[attempt]));
      }
    }
    throw lastErr;
  },

  async uploadChatFile(
    file: File | Blob,
    fileName: string,
    onProgress?: (percent: number) => void,
    options?: { scope?: 'forum' | 'chat' | 'homework' }
  ): Promise<{ fileUrl: string; fileType: string; size: number }> {
    let uploadFileObj: File | Blob = file;
    let effectiveFileName = fileName;
    if (file instanceof File && file.type.startsWith('image/') && file.type !== 'image/gif') {
      try {
        const comp = await compressImageIfNeeded(file, {
          maxDim: 1600,
          quality: 0.82,
          minBytes: 400 * 1024,
        });
        if (comp.compressed && comp.file) {
          uploadFileObj = comp.file;
          effectiveFileName = comp.file.name || effectiveFileName;
        }
      } catch {
        // Fallback to original image if browser canvas compression is unavailable
      }
    }

    const ext = (effectiveFileName.split('.').pop() || '').toLowerCase();
    const extMimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      bmp: 'image/bmp',
      heic: 'image/heic',
      heif: 'image/heif',
      pdf: 'application/pdf',
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      m4a: 'audio/mp4',
      aac: 'audio/aac',
      ogg: 'audio/ogg',
      mp4: 'video/mp4',
      mov: 'video/quicktime',
      m4v: 'video/x-m4v',
      webm: 'video/webm',
      zip: 'application/zip',
      rar: 'application/vnd.rar',
      txt: 'text/plain',
      doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xls: 'application/vnd.ms-excel',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ppt: 'application/vnd.ms-powerpoint',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    };
    const fileType = (uploadFileObj.type || extMimeMap[ext] || 'application/octet-stream').split(';')[0].trim() || 'application/octet-stream';
    const fileSize = Number(uploadFileObj.size || 0);
    if (fileSize <= 0) {
      throw new KtnApiError({
        message: trStatic(
          `Tệp "${effectiveFileName}" bị rỗng (0 byte). Vui lòng chọn tệp hợp lệ.`,
          `File "${effectiveFileName}" is empty (0 bytes). Please choose a valid file.`
        ),
        status: 400,
        code: 'EMPTY_FILE'
      });
    }

    if (fileSize > 500 * 1024 * 1024) {
      throw new KtnApiError({
        message: trStatic(
          'Tệp đính kèm vượt quá giới hạn 500MB.',
          'Attachment exceeds the 500MB limit.'
        ),
        status: 400
      });
    }

    const presignPath = options?.scope === 'forum' ? '/api/ktn/forum/upload-url' : '/api/ktn/upload-url';
    let presign: {
      ok: boolean;
      signedUrl: string;
      fileUrl: string;
      relayUrl?: string;
      signedContentType?: string;
    };
    try {
      presign = await ktnRequest<{
        ok: boolean;
        signedUrl: string;
        fileUrl: string;
        relayUrl?: string;
        signedContentType?: string;
      }>(presignPath, {
        method: 'POST',
        body: JSON.stringify({
          fileName: effectiveFileName,
          fileType,
          fileSize,
          ...(options?.scope ? { scope: options.scope } : {}),
        }),
        timeoutMs: 20000
      });
    } catch (err) {
      if (err instanceof KtnApiError && err.status === 404) {
        presign = await ktnRequest<{
          ok: boolean;
          signedUrl: string;
          fileUrl: string;
          relayUrl?: string;
          signedContentType?: string;
        }>('/api/ktn/homeworks/upload-url', {
          method: 'POST',
          body: JSON.stringify({ fileName: effectiveFileName, fileType, fileSize }),
          timeoutMs: 20000
        });
      } else {
        throw err;
      }
    }

    if (!presign?.signedUrl || !presign?.fileUrl) {
      throw new KtnApiError({
        message: trStatic(
          'Không thể chuẩn bị tải tệp lên. Vui lòng thử lại.',
          'Could not prepare file upload. Please try again.'
        ),
        status: 502
      });
    }

    onProgress?.(5);
    let resolvedFileUrl = presign.fileUrl;

    const putOnce = async (): Promise<void> => {
      const uploadRes = await uploadBinaryWithRelayFallback({
        presign,
        body: uploadFileObj,
        contentType: fileType,
        onProgress
      });
      if (!uploadRes.ok) {
        if (uploadRes.status === 0 || uploadRes.status === 408) {
          throw new KtnApiError({
            message: trStatic(
              'Mất kết nối mạng khi tải tệp lên.',
              'Network error while uploading file.'
            ),
            status: 0,
            isNetworkError: true
          });
        }
        throw new KtnApiError({
          message: trStatic(
            'Không thể tải tệp đính kèm lên kho lưu trữ. Vui lòng thử lại.',
            'Unable to upload attachment to storage. Please try again.'
          ),
          status: uploadRes.status || 502
        });
      }
      resolvedFileUrl = uploadRes.fileUrl;
      onProgress?.(100);
    };

    try {
      await putOnce();
    } catch (err) {
      const shouldRetry =
        !(err instanceof KtnApiError) || err.isNetworkError || err.status >= 500 || err.status === 0;
      if (!shouldRetry) throw err;
      await putOnce();
    }

    registerLocalUploadedMediaPreview(resolvedFileUrl, file);

    return {
      fileUrl: resolvedFileUrl,
      fileType,
      size: fileSize
    };
  },

  async submitHomework(payload: {
    courseId: string;
    classCode?: string | null;
    lessonNum: number;
    lessonTitle: string;
    unitId?: string | null;
    fileUrl?: string;
    fileType?: string;
    submissionMode?: 'file' | 'text';
    textAnswer?: string;
    studentNote?: string;
    workbookAnswers?: Record<string, unknown>;
    attachments?: Array<{ title: string; fileUrl: string; mediaType: string; size: number }>;
  }): Promise<{ homework: KtnHomework; syncStatus: string; forumQuestionId?: string | null }> {
    const res = await ktnRequest<{
      ok: boolean;
      homework: KtnHomework;
      syncStatus: string;
      forumQuestionId?: string | null;
    }>('/api/ktn/homeworks', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return res;
  },

  async gradeHomework(payload: {
    id: string;
    score?: number | null;
    status: 'graded' | 'revision_requested';
    teacherFeedback: string;
    teacherAudioUrl?: string;
    classCode?: string | null;
    courseId?: string;
    lessonNum?: number;
    lessonTitle?: string;
    studentEmail?: string;
    studentName?: string;
    studentCode?: string;
    submissionMode?: 'offline_graded' | string;
    allowOfflineUpsert?: boolean;
    expectedFileUrl?: string | null;
  }): Promise<{
    homework: KtnHomework;
    syncStatus: string;
    pointsAwarded?: number;
    awardedEvents?: Array<Record<string, unknown>>;
  }> {
    const res = await ktnRequest<{
      ok: boolean;
      homework: KtnHomework;
      syncStatus: string;
      pointsAwarded?: number;
      awardedEvents?: Array<Record<string, unknown>>;
    }>('/api/ktn/homeworks/grade', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    return res;
  },

  async remindHomework(payload: {
    classCode: string;
    sessionNum: number;
    studentEmail?: string;
    studentEmails?: string[];
    homeworkTitle?: string;
    eventId?: string;
  }): Promise<{ ok: boolean; remindedCount: number }> {
    return ktnRequest<{ ok: boolean; remindedCount: number }>('/api/ktn/homeworks/remind', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getTeacherClassSheet(
    classCode: string,
    opts?: { sessionDate?: string | null; sessionNum?: number | null }
  ): Promise<KtnTeacherClassSheetResponse> {
    const params = new URLSearchParams({ classCode });
    if (opts?.sessionDate) {
      params.set('sessionDate', String(opts.sessionDate).trim().slice(0, 10));
    }
    if (opts?.sessionNum && Number(opts.sessionNum) >= 1) {
      params.set('sessionNum', String(Math.floor(Number(opts.sessionNum))));
    }
    return ktnRequest<KtnTeacherClassSheetResponse>(
      `/api/ktn/teacher/class-sheet?${params.toString()}`
    );
  },

  async uploadSessionProofImage(
    file: File,
    meta?: {
      classCode?: string;
      sessionNum?: number;
      assignmentId?: string;
      scopeHint?: string;
    }
  ): Promise<{
    proofImageUrl: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  }> {
    const alreadyCompressed = Boolean(
      (file as File & { __ktnCompressed?: boolean }).__ktnCompressed ||
      (file.size > 0 && file.size <= 250 * 1024 && /^image\/(jpeg|webp)$/i.test(file.type || ''))
    );
    const comp = alreadyCompressed
      ? { file, compressed: false, originalBytes: file.size, finalBytes: file.size }
      : await compressImageIfNeeded(file, {
          minBytes: 250 * 1024,
          maxDim: 1280,
          quality: 0.78,
          preferWebp: true
        }).catch(() => ({
          file,
          compressed: false,
          originalBytes: file.size,
          finalBytes: file.size
        }));
    const finalFile = comp.file || file;
    const mimeType =
      (finalFile.type && finalFile.type.split(';')[0].trim()) || 'image/jpeg';
    const fileName = finalFile.name || `minh-chung-${Date.now()}.jpg`;
    const sizeBytes = Number(finalFile.size || 0);
    if (sizeBytes <= 0) {
      throw new KtnApiError({
        message: trStatic(
          'Ảnh minh chứng bị rỗng (0 byte). Vui lòng chọn lại ảnh hợp lệ.',
          'Proof photo is empty (0 bytes). Please select a valid image.'
        ),
        status: 400,
        code: 'EMPTY_FILE'
      });
    }
    const session = getStoredSession();

    if (session?.token === 'DEMO-MODE-ONLY') {
      const demoUrl = `https://cdn.khongtunhi.com/teaching-proofs/${Date.now()}-${encodeURIComponent(fileName)}`;
      registerLocalUploadedMediaPreview(demoUrl, finalFile);
      return { proofImageUrl: demoUrl, fileName, mimeType, sizeBytes };
    }

    const proofScope = meta?.scopeHint || 'teaching_proof';
    const presign = await this.presignUpload({
      fileName,
      fileType: mimeType,
      fileSize: sizeBytes,
      folder: 'teaching-proofs',
      classCode: meta?.classCode,
      sessionNum: meta?.sessionNum,
      scope: proofScope,
      scopeHint: proofScope
    });

    let uploadRes = await uploadBinaryWithRelayFallback({
      presign,
      body: finalFile,
      contentType: mimeType
    });

    if (
      !uploadRes.ok &&
      (uploadRes.status === 0 || uploadRes.status === 408 || uploadRes.status >= 500)
    ) {
      const outerRetryDelayMs =
        typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test' ? 10 : 600;
      await new Promise((resolve) => setTimeout(resolve, outerRetryDelayMs));
      uploadRes = await uploadBinaryWithRelayFallback({
        presign,
        body: finalFile,
        contentType: mimeType
      });
    }

    if (!uploadRes.ok) {
      if (uploadRes.status === 413) {
        throw new KtnApiError({
          message:
            uploadRes.errorMessage ||
            trStatic(
              'Dung lượng tệp vượt quá giới hạn cho phép của kho lưu trữ.',
              'File size exceeds storage limit.'
            ),
          status: 413,
          code: 'FILE_TOO_LARGE'
        });
      }
      const isNetworkDrop = uploadRes.status === 0 || uploadRes.status === 408;
      if (isNetworkDrop) {
        reportClientError({
          kind: 'network_timeout',
          endpoint: '/api/ktn/upload-media',
          method: 'PUT',
          statusCode: uploadRes.status,
          errorCode: 'PROOF_UPLOAD_NETWORK_ERROR',
          requestId: uploadRes.requestId,
          rawMessage: uploadRes.errorMessage || `Proof storage network drop (status ${uploadRes.status})`
        });
        throw new KtnApiError({
          message: trStatic(
            'Mất kết nối mạng khi tải ảnh minh chứng lên. Vui lòng kiểm tra kết nối và thử lại.',
            'Network connection lost while uploading session proof photo. Please check your connection and try again.'
          ),
          status: uploadRes.status,
          code: 'PROOF_UPLOAD_NETWORK_ERROR',
          isNetworkError: true
        });
      }
      reportClientError({
        kind: 'upload_failed',
        endpoint: '/api/ktn/upload-media',
        method: 'PUT',
        statusCode: uploadRes.status || 502,
        errorCode: 'PROOF_UPLOAD_FAILED',
        requestId: uploadRes.requestId,
        rawMessage: uploadRes.errorMessage || `Proof storage upload HTTP ${uploadRes.status}`
      });
      throw new KtnApiError({
        message: trStatic(
          'Không thể tải ảnh minh chứng buổi học lên. Vui lòng thử lại.',
          'Unable to upload session proof photo. Please try again.'
        ),
        status: uploadRes.status || 502,
        code: 'PROOF_UPLOAD_FAILED'
      });
    }

    let proofImageUrl = uploadRes.fileUrl;
    if (String(presign.signedUrl || '').startsWith('/__local_s3_upload')) {
      const localKey =
        new URL(presign.signedUrl, 'http://localhost').searchParams.get('key') ||
        presign.s3Key ||
        `teaching-proofs/${fileName}`;
      proofImageUrl = `/api/ktn/local-media?key=${encodeURIComponent(localKey)}`;
    }
    registerLocalUploadedMediaPreview(proofImageUrl, finalFile);

    return {
      proofImageUrl,
      fileName,
      mimeType,
      sizeBytes
    };
  },

  async recordTeacherSessionAction(payload: {
    classCode: string;
    sessionNum: number;
    action:
      | 'taught'
      | 'postponed'
      | 'unpostpone'
      | 'scheduled'
      | 'set_current_lesson'
      | 'set_web_start_anchor'
      | 'update_session'
      | 'unconfirm'
      | 'delete_session'
      | 'compact_postponed'
      | 'transfer_shift'
      | 'switch_to_postponed';
    sessionDate?: string;
    startTime?: string;
    slotStartTime?: string;
    targetStartTime?: string;
    fromStartTime?: string;
    originalStartTime?: string;
    webStartDate?: string;
    newSessionNum?: number;
    allowOverwriteDate?: boolean;
    confirmAdditionalShift?: boolean;
    source?: 'sheet' | 'calendar_or_banner';
    postponeReason?: string;
    makeupDate?: string;
    makeupTime?: string;
    notes?: string;
    summary?: string;
    proofImageUrl?: string;
    recordingUrl?: string;
  }): Promise<{
    ok: boolean;
    classCode: string;
    action: string;
    sessionNum: number;
    oldSessionNum?: number;
    sessionDate?: string;
    currentLesson?: number;
    compactedCount?: number;
    webStartDate?: string;
    webStartSessionNum?: number;
    deleted?: boolean;
    scheduleConfig?: ClassScheduleConfig | null;
    sessionItem?: KtnClassSession;
    notifiedCount?: number;
  }> {
    return ktnRequest('/api/ktn/teacher/session-action', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getTeacherMonthlyAttendanceSummary(params?: {
    month?: string;
    teacherEmail?: string;
  }): Promise<KtnMonthlyAttendanceSummaryResponse> {
    const sp = new URLSearchParams();
    if (params?.month && params.month.trim()) {
      sp.set('month', params.month.trim());
    }
    if (params?.teacherEmail && params.teacherEmail.trim()) {
      sp.set('teacherEmail', params.teacherEmail.trim().toLowerCase());
    }
    const qs = sp.toString();
    return ktnRequest<KtnMonthlyAttendanceSummaryResponse>(
      `/api/ktn/teacher/monthly-attendance-summary${qs ? `?${qs}` : ''}`
    );
  },

  async getTeacherPendingCompletions(params?: {
    teacherEmail?: string;
    month?: string;
  }): Promise<KtnPendingCompletionsResponse> {
    const sp = new URLSearchParams();
    if (params?.teacherEmail && params.teacherEmail.trim()) {
      sp.set('teacherEmail', params.teacherEmail.trim().toLowerCase());
    }
    if (params?.month && params.month.trim()) {
      sp.set('month', params.month.trim());
    }
    const qs = sp.toString();
    return ktnRequest<KtnPendingCompletionsResponse>(
      `/api/ktn/teacher/pending-completions${qs ? `?${qs}` : ''}`
    );
  },

  async getAdminTeacherAttendanceSummary(params: {
    month?: string;
    fromDate?: string;
    toDate?: string;
    teacherEmail?: string;
    reconciliationStatus?: 'all' | 'incomplete' | 'complete';
  }): Promise<KtnMonthlyAttendanceSummaryResponse> {
    const sp = new URLSearchParams();
    if (params?.month && params.month.trim()) {
      sp.set('month', params.month.trim());
    }
    if (params?.fromDate && params.fromDate.trim()) {
      sp.set('fromDate', params.fromDate.trim());
    }
    if (params?.toDate && params.toDate.trim()) {
      sp.set('toDate', params.toDate.trim());
    }
    if (params?.teacherEmail && params.teacherEmail.trim()) {
      sp.set('teacherEmail', params.teacherEmail.trim().toLowerCase());
    }
    if (params?.reconciliationStatus && params.reconciliationStatus !== 'all') {
      sp.set('reconciliationStatus', params.reconciliationStatus);
    }
    return ktnRequest<KtnMonthlyAttendanceSummaryResponse>(
      `/api/ktn/admin/teacher-attendance-summary?${sp.toString()}`
    );
  },

  async requestSubstituteSession(payload: {
    classCode: string;
    sessionDate: string;
    startTime?: string;
    endTime?: string;
    sessionNum?: number;
    reason: string;
  }): Promise<{ ok: boolean; assignment: KtnTeachingAssignment }> {
    const res = await ktnRequest<{ ok: boolean; assignment: any }>(
      '/api/ktn/teacher/substitute-request',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return { ...res, assignment: normalizeTeachingAssignment(res?.assignment) };
  },

  async getTeacherTeachingAssignments(): Promise<{
    ok: boolean;
    incoming: KtnTeachingAssignment[];
    outgoing: KtnTeachingAssignment[];
  }> {
    const res = await ktnRequest<{
      ok: boolean;
      incoming: any[];
      outgoing: any[];
    }>('/api/ktn/teacher/teaching-assignments');
    return {
      ok: Boolean(res?.ok),
      incoming: Array.isArray(res?.incoming) ? res.incoming.map(normalizeTeachingAssignment) : [],
      outgoing: Array.isArray(res?.outgoing) ? res.outgoing.map(normalizeTeachingAssignment) : []
    };
  },

  async setTeachingAssignmentMeetingLink(payload: {
    assignmentId: string;
    meetingUrl?: string;
    mode?: 'set' | 'clear';
  }): Promise<{
    ok: boolean;
    assignment: KtnTeachingAssignment;
    postedToChat?: boolean;
    mode?: 'set' | 'clear';
  }> {
    const res = await ktnRequest<{ ok: boolean; assignment: any; postedToChat?: boolean; mode?: 'set' | 'clear' }>(
      '/api/ktn/teacher/teaching-assignments/meeting-link',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return { ...res, assignment: normalizeTeachingAssignment(res?.assignment) };
  },

  async completeTeachingAssignment(payload: {
    assignmentId: string;
    proofImageUrl?: string;
    recordingUrl?: string;
    notes?: string;
  }): Promise<{ ok: boolean; assignment: KtnTeachingAssignment }> {
    const res = await ktnRequest<{ ok: boolean; assignment: any }>(
      '/api/ktn/teacher/teaching-assignments/complete',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return { ...res, assignment: normalizeTeachingAssignment(res?.assignment) };
  },

  async getAdminTeachingAssignments(): Promise<{
    ok: boolean;
    items: KtnTeachingAssignment[];
    pendingSubstituteCount: number;
  }> {
    const res = await ktnRequest<{
      ok: boolean;
      items: any[];
      pendingSubstituteCount: number;
    }>('/api/ktn/admin/teaching-assignments');
    const items = Array.isArray(res?.items) ? res.items.map(normalizeTeachingAssignment) : [];
    const pendingSubstituteCount =
      Number(res?.pendingSubstituteCount) ||
      items.filter((it) => it.assignmentType === 'substitute' && it.status === 'pending_assign').length;
    return { ok: Boolean(res?.ok), items, pendingSubstituteCount };
  },

  async assignSubstituteTeacher(payload: {
    assignmentId: string;
    teacherEmail: string;
  }): Promise<{ ok: boolean; assignment: KtnTeachingAssignment }> {
    const res = await ktnRequest<{ ok: boolean; assignment: any }>(
      '/api/ktn/admin/teaching-assignments/assign',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return { ...res, assignment: normalizeTeachingAssignment(res?.assignment) };
  },

  async createTrialAssignment(payload: {
    teacherEmail: string;
    trialStudentName: string;
    trialLevelNote?: string;
    sessionDate: string;
    startTime: string;
    endTime?: string;
    meetingUrl?: string;
  }): Promise<{ ok: boolean; assignment: KtnTeachingAssignment }> {
    const res = await ktnRequest<{ ok: boolean; assignment: any }>(
      '/api/ktn/admin/teaching-assignments/trial',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return { ...res, assignment: normalizeTeachingAssignment(res?.assignment) };
  },

  async cancelTeachingAssignment(payload: {
    assignmentId: string;
  }): Promise<{ ok: boolean; assignment: KtnTeachingAssignment }> {
    const res = await ktnRequest<{ ok: boolean; assignment: any }>(
      '/api/ktn/admin/teaching-assignments/cancel',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return { ...res, assignment: normalizeTeachingAssignment(res?.assignment) };
  },

  async getTeacherColleagues(): Promise<KtnTeacherColleague[]> {
    const res = await ktnRequest<{ ok: boolean; colleagues: KtnTeacherColleague[] }>(
      '/api/ktn/teacher/colleagues'
    );
    return Array.isArray(res?.colleagues) ? res.colleagues : [];
  },

  async addSessionCoTeachers(payload: {
    classCode: string;
    sessionNum?: number | null;
    sessionDate: string;
    startTime?: string;
    endTime?: string;
    participants: Array<{ teacherEmail: string; role: 'native_teacher' | 'assistant' }>;
    replacesPrimaryCredit?: boolean;
    proofImageUrl?: string;
    recordingUrl?: string;
    notes?: string;
  }): Promise<{ ok: boolean; assignments: KtnTeachingAssignment[] }> {
    const res = await ktnRequest<{ ok: boolean; assignments: any[] }>(
      '/api/ktn/teacher/session-co-teachers',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return {
      ok: Boolean(res?.ok),
      assignments: Array.isArray(res?.assignments) ? res.assignments.map(normalizeTeachingAssignment) : []
    };
  },

  async cancelSessionCoTeacher(payload: {
    assignmentId: string;
  }): Promise<{ ok: boolean; assignment: KtnTeachingAssignment }> {
    const res = await ktnRequest<{ ok: boolean; assignment: any }>(
      '/api/ktn/teacher/session-co-teachers/cancel',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return { ok: Boolean(res?.ok), assignment: normalizeTeachingAssignment(res?.assignment) };
  },

  async reviewTeachingAssignment(payload: {
    assignmentId: string;
    decision: 'approve' | 'reject';
    rejectionReason?: string;
  }): Promise<{ ok: boolean; assignment: KtnTeachingAssignment }> {
    const res = await ktnRequest<{ ok: boolean; assignment: any }>(
      '/api/ktn/admin/teaching-assignments/review',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
    return { ...res, assignment: normalizeTeachingAssignment(res?.assignment) };
  },

  async setTeacherSessionMeetingLink(payload: {
    classCode: string;
    dateStr?: string;
    startTime?: string;
    meetingUrl?: string;
    scope: 'session' | 'class_default';
    mode?: 'set' | 'clear';
    postToClassChat?: boolean;
  }): Promise<{
    ok: boolean;
    classCode: string;
    meetingUrl: string;
    scope: 'session' | 'class_default';
    mode: 'set' | 'clear';
    postedToChat?: boolean;
    scheduleConfig?: ClassScheduleConfig;
    upcomingSessions?: UpcomingClassSession[];
    nextSession?: UpcomingClassSession | null;
  }> {
    return ktnRequest('/api/ktn/teacher/session-meeting-link', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getLearningProgress(): Promise<{
    ok: boolean;
    email?: string;
    completedLessons: string[];
    watchStats?: Record<
      string,
      {
        watchedSeconds: number;
        durationSeconds: number;
        unitId?: string;
        completed: boolean;
        updatedAt?: string | null;
      }
    >;
  }> {
    const res = await ktnRequest<{
      ok: boolean;
      email?: string;
      completedLessons: string[];
      watchStats?: Record<
        string,
        {
          watchedSeconds: number;
          durationSeconds: number;
          unitId?: string;
          completed: boolean;
          updatedAt?: string | null;
        }
      >;
    }>('/api/ktn/learning-progress');
    return {
      ok: Boolean(res?.ok),
      email: res?.email,
      completedLessons: Array.isArray(res?.completedLessons) ? res.completedLessons : [],
      watchStats: res?.watchStats && typeof res.watchStats === 'object' ? res.watchStats : {},
    };
  },

  async saveLearningProgress(payload: {
    lessonKey?: string;
    completedLessons?: string[];
    courseId?: string;
    unitId?: string | null;
    lessonNum?: number;
    watchedSeconds?: number;
    durationSeconds?: number;
    watchOnly?: boolean;
    silentBackgroundSync?: boolean;
    completed?: boolean;
  }): Promise<{
    ok: boolean;
    email?: string;
    completedLessons: string[];
    watchStats?: Record<
      string,
      {
        watchedSeconds: number;
        durationSeconds: number;
        unitId?: string;
        completed: boolean;
        updatedAt?: string | null;
      }
    >;
  }> {
    const { silentBackgroundSync, ...bodyPayload } = payload;
    const res = await ktnRequest<{
      ok: boolean;
      email?: string;
      completedLessons: string[];
      watchStats?: Record<
        string,
        {
          watchedSeconds: number;
          durationSeconds: number;
          unitId?: string;
          completed: boolean;
          updatedAt?: string | null;
        }
      >;
    }>('/api/ktn/learning-progress', {
      method: 'POST',
      silentBackgroundSync: Boolean(silentBackgroundSync || payload.watchOnly),
      body: JSON.stringify(bodyPayload),
    });
    return {
      ok: Boolean(res?.ok),
      email: res?.email,
      completedLessons: Array.isArray(res?.completedLessons) ? res.completedLessons : [],
      watchStats: res?.watchStats && typeof res.watchStats === 'object' ? res.watchStats : {},
    };
  },

  async getNotifications(params?: { limit?: number; offset?: number }): Promise<{
    notifications: KtnNotification[];
    readIds: string[];
    unreadCount?: number;
    totalCount?: number;
    settings?: UserNotificationSettings;
  }> {
    const sp = new URLSearchParams();
    if (typeof params?.limit === 'number' && params.limit > 0) {
      sp.set('limit', String(params.limit));
    }
    if (typeof params?.offset === 'number' && params.offset >= 0) {
      sp.set('offset', String(params.offset));
    }
    const qs = sp.toString();
    const res = await ktnRequest<{
      ok: boolean;
      notifications: KtnNotification[];
      readIds: string[];
      unreadCount?: number;
      totalCount?: number;
      settings?: UserNotificationSettings;
    }>(`/api/ktn/notifications${qs ? `?${qs}` : ''}`);
    return {
      notifications: Array.isArray(res.notifications) ? res.notifications : [],
      readIds: Array.isArray(res.readIds) ? res.readIds : [],
      unreadCount: typeof res.unreadCount === 'number' ? res.unreadCount : undefined,
      totalCount: typeof res.totalCount === 'number' ? res.totalCount : undefined,
      settings: res.settings
    };
  },

  async getNotificationsSummary(options?: { bust?: boolean }): Promise<{
    unreadCount: number;
    totalCount: number;
    latestAt?: string | null;
    settings?: UserNotificationSettings;
  }> {
    const endpoint = options?.bust
      ? '/api/ktn/notifications/summary?bust=1'
      : '/api/ktn/notifications/summary';
    const res = await ktnRequest<{
      ok: boolean;
      unreadCount?: number;
      totalCount?: number;
      latestAt?: string | null;
      settings?: UserNotificationSettings;
    }>(endpoint);
    return {
      unreadCount: Number(res.unreadCount || 0),
      totalCount: Number(res.totalCount || 0),
      latestAt: res.latestAt ?? null,
      settings: res.settings
    };
  },

  async getNotificationSettings(): Promise<UserNotificationSettings> {
    const res = await ktnRequest<{ ok: boolean; settings: UserNotificationSettings }>(
      '/api/ktn/notifications/settings'
    );
    return (
      res.settings || {
        chat: true,
        homework: true,
        schedule: true,
        important: true,
        reminder10Min: false
      }
    );
  },

  async updateNotificationSettings(
    settings: Partial<UserNotificationSettings>
  ): Promise<UserNotificationSettings> {
    const res = await ktnRequest<{ ok: boolean; settings: UserNotificationSettings }>(
      '/api/ktn/notifications/settings',
      {
        method: 'PUT',
        body: JSON.stringify(settings)
      }
    );
    return res.settings;
  },

  async markNotificationsRead(ids: string[]): Promise<{ markedCount: number }> {
    const res = await ktnRequest<{ ok: boolean; markedCount: number }>(
      '/api/ktn/notifications/read',
      {
        method: 'PATCH',
        body: JSON.stringify({ ids })
      }
    );
    return { markedCount: res.markedCount || 0 };
  },

  async getVapidPublicKey(): Promise<{ publicKey: string; serverDeliveryConfigured?: boolean }> {
    const res = await ktnRequest<{
      ok: boolean;
      publicKey: string;
      serverDeliveryConfigured?: boolean;
    }>('/api/ktn/push/vapid-public-key');
    return {
      publicKey: String(res?.publicKey || ''),
      serverDeliveryConfigured: res?.serverDeliveryConfigured
    };
  },

  async subscribePush(
    subscription: Record<string, unknown>,
    previousEndpoint?: string
  ): Promise<{ ok: boolean; endpoint?: string; serverDeliveryConfigured?: boolean }> {
    const prev = String(previousEndpoint || subscription.previousEndpoint || '').trim();
    const res = await ktnRequest<{
      ok: boolean;
      endpoint?: string;
      serverDeliveryConfigured?: boolean;
    }>('/api/ktn/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({
        subscription,
        ...(prev ? { previousEndpoint: prev } : {})
      })
    });
    return {
      ok: Boolean(res?.ok),
      endpoint: res?.endpoint,
      serverDeliveryConfigured: res?.serverDeliveryConfigured
    };
  },

  async sendSelfTestPush(
    targetEndpoint?: string,
    overrides?: { title?: string; body?: string; actionUrl?: string }
  ): Promise<{
    ok: boolean;
    eventId?: string;
    delivered?: number;
    pushAccepted?: number;
    pushFailed?: number;
    expiredRemoved?: number;
    deviceDisplayConfirmed?: boolean;
    reason?: string;
    message?: string;
    deliveryItems?: Array<{
      userEmail?: string;
      endpointHash?: string;
      endpointOrigin?: string;
      status: string;
      httpStatus?: number;
      reason?: string;
    }>;
  }> {
    const session = getStoredSession();
    const headers = new Headers();
    headers.set('Content-Type', 'application/json');
    if (
      session?.token &&
      session.token !== 'DEMO-MODE-ONLY' &&
      !session.token.startsWith('KTN-')
    ) {
      headers.set('Authorization', toHttpHeaderSafeValue(`Bearer ${session.token}`));
    }
    const eventId = `ktn-self-test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let res: Response;
    try {
      res = await fetch(`${getApiBase()}/api/ktn/push/send`, {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        signal: controller.signal,
        body: JSON.stringify({
          eventId,
          eventType: 'self_test_push',
          title: overrides?.title || trStatic('Thông báo đã sẵn sàng', 'Notifications ready'),
          body:
            overrides?.body ||
            trStatic(
              'Sẽ báo ngay khi có tin lớp và bài tập mới.',
              'Instant alerts for class chat and homework are active.'
            ),
          actionUrl: overrides?.actionUrl || '/custom-page/so-lien-lac-test#/notifications',
          ...(targetEndpoint ? { targetEndpoint } : {})
        })
      });
    } catch {
      clearTimeout(timer);
      return {
        ok: false,
        eventId,
        reason: 'NETWORK_ERROR',
        message: trStatic(
          'Mất kết nối mạng khi gửi thử thông báo.',
          'Network error while sending test alert.'
        )
      };
    } finally {
      clearTimeout(timer);
    }

    let data: Record<string, unknown> | null = null;
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      data = null;
    }
    if (!res.ok) {
      return {
        ok: false,
        eventId: typeof data?.eventId === 'string' ? data.eventId : eventId,
        reason:
          (typeof data?.error === 'string' && data.error) ||
          (typeof data?.reason === 'string' && data.reason) ||
          `HTTP_${res.status}`,
        message:
          (typeof data?.message === 'string' && data.message) ||
          trStatic('Không gửi được thông báo thử. Vui lòng thử lại.', 'Could not send test alert. Please try again.'),
        deliveryItems: Array.isArray(data?.deliveryItems) ? (data.deliveryItems as never[]) : []
      };
    }
    return {
      ok: Boolean(data?.ok),
      eventId: typeof data?.eventId === 'string' ? data.eventId : eventId,
      delivered: typeof data?.delivered === 'number' ? data.delivered : 0,
      pushAccepted: typeof data?.pushAccepted === 'number' ? data.pushAccepted : 0,
      pushFailed: typeof data?.pushFailed === 'number' ? data.pushFailed : 0,
      expiredRemoved: typeof data?.expiredRemoved === 'number' ? data.expiredRemoved : 0,
      deviceDisplayConfirmed: Boolean(data?.deviceDisplayConfirmed),
      reason: typeof data?.reason === 'string' ? data.reason : undefined,
      message: typeof data?.message === 'string' ? data.message : undefined,
      deliveryItems: Array.isArray(data?.deliveryItems) ? (data.deliveryItems as never[]) : []
    };
  },

  async getSelfPushDeliveryStatus(eventId: string): Promise<{
    ok: boolean;
    self?: boolean;
    eventId?: string | null;
    deviceDisplayConfirmed?: boolean;
    ackedAt?: string | null;
    activeSubscriptionCount?: number;
    selfDevices?: Array<{
      endpointHash: string;
      endpointOrigin: string;
      classCode?: string | null;
      updatedAt?: string | null;
      isMobileUa?: boolean;
    }>;
    deliveryLogs?: Array<{
      id: string;
      event_id: string;
      status: string;
      http_status: number;
      gateway_error?: string;
      endpoint_hash?: string;
      endpoint_origin?: string;
      acked_at?: string | null;
      sent_at?: string | null;
    }>;
  }> {
    return ktnRequest(
      `/api/ktn/push/diagnostics?self=1&eventId=${encodeURIComponent(eventId)}`
    );
  },

  async getStudents(classCode?: string): Promise<KtnStudentRecord[]> {
    const q = classCode ? `?classCode=${encodeURIComponent(classCode)}` : '';
    const res = await ktnRequest<{ ok: boolean; students: KtnStudentRecord[] }>(
      `/api/ktn/students${q}`
    );
    return Array.isArray(res.students) ? res.students : [];
  },

  async searchStudents(
    params: {
      q?: string;
      classCode?: string;
      courseId?: string;
      accountStatus?: string;
      syncStatus?: string;
      includeArchived?: boolean;
      limit?: number;
      offset?: number;
    },
    signal?: AbortSignal
  ): Promise<KtnStudentSearchResult> {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.classCode) sp.set('classCode', params.classCode);
    if (params.courseId) sp.set('courseId', params.courseId);
    if (params.accountStatus) sp.set('accountStatus', params.accountStatus);
    if (params.syncStatus) sp.set('syncStatus', params.syncStatus);
    if (params.includeArchived) sp.set('includeArchived', '1');
    sp.set('limit', String(params.limit ?? 25));
    sp.set('offset', String(params.offset ?? 0));
    return ktnRequest<KtnStudentSearchResult>(
      `/api/ktn/admin/students/search?${sp.toString()}`,
      { signal }
    );
  },

  async provisionStudent(payload: {
    name: string;
    email: string;
    phone?: string;
    parentName?: string;
    classCode?: string | null;
    preserveExistingClasses?: boolean;
    courseIds?: string[];
    durationPreset?: CourseDurationPreset;
    durationMode?: CourseDurationMode;
    note?: string;
    idempotencyKey?: string;
    operationId?: string;
  }): Promise<KtnProvisionStudentResponse> {
    return ktnRequest<KtnProvisionStudentResponse>(
      '/api/ktn/admin/students/provision',
      {
        method: 'POST',
        timeoutMs: 45000,
        headers: payload.idempotencyKey
          ? { 'Idempotency-Key': payload.idempotencyKey }
          : undefined,
        body: JSON.stringify(payload)
      }
    );
  },

  async setStudentCourseDuration(payload: {
    studentEmail: string;
    courseId: string;
    preset: CourseDurationPreset;
    mode?: CourseDurationMode;
    clientRequestId?: string;
  }): Promise<{
    ok: boolean;
    operationId: string;
    idempotentReplay?: boolean;
    studentEmail: string;
    courseId: string;
    userPermissionId?: string | null;
    preset: CourseDurationPreset;
    mode: CourseDurationMode;
    limitTime: string | null;
    expiresAt: string | null;
    isExpired: boolean;
    syncStatus: string;
    courseEntitlement?: OnlineCourseEntitlement;
    student?: KtnStudentRecord;
    serverNow?: string;
    message: string;
  }> {
    return ktnRequest('/api/ktn/admin/students/course-duration', {
      method: 'POST',
      timeoutMs: 45000,
      headers: payload.clientRequestId
        ? { 'Idempotency-Key': payload.clientRequestId }
        : undefined,
      body: JSON.stringify(payload)
    });
  },

  async manageStudentCourses(payload: {
    action: 'grant' | 'revoke' | 'set' | 'assign_class' | 'update_profile';
    email: string;
    code?: string;
    name?: string;
    phone?: string;
    parentName?: string;
    leadSource?: string;
    zaloUserId?: string;
    consultationId?: string;
    courseIds?: string[];
    classCode?: string | null;
    enrolledClasses?: string[];
    durationPreset?: CourseDurationPreset;
    durationMode?: CourseDurationMode;
  }): Promise<{
    student: KtnStudentRecord;
    message: string;
    syncStatus?: string;
    accountStatus?: string;
    accountCreated?: boolean;
    existingAccount?: boolean;
    initialPassword?: string | null;
  }> {
    const res = await ktnRequest<{
      ok: boolean;
      student: KtnStudentRecord;
      message: string;
      syncStatus?: string;
      accountStatus?: string;
      accountCreated?: boolean;
      existingAccount?: boolean;
      initialPassword?: string | null;
    }>(
      '/api/ktn/students/courses',
      {
        method: 'POST',
        timeoutMs: 45000,
        body: JSON.stringify(payload)
      }
    );
    return res;
  },

  async grantStudentCourses(params: {
    email: string;
    courseIds: string[];
    durationPreset?: CourseDurationPreset;
    durationMode?: CourseDurationMode;
  }) {
    const cleanIds = Array.from(
      new Set((params.courseIds || []).map((id) => String(id || '').trim()).filter(Boolean))
    );
    if (cleanIds.length === 0) {
      throw new KtnApiError({
        message: trStatic(
          'Vui lòng chọn ít nhất 1 khóa học cần cấp.',
          'Please select at least 1 course to grant.'
        ),
        status: 400,
        code: 'EMPTY_COURSE_SELECTION'
      });
    }
    return this.manageStudentCourses({
      action: 'grant',
      email: params.email.trim(),
      courseIds: cleanIds,
      ...(params.durationPreset ? { durationPreset: params.durationPreset } : {}),
      ...(params.durationMode ? { durationMode: params.durationMode } : {})
    });
  },

  async revokeStudentCourse(params: {
    email: string;
    courseId: string;
  }) {
    const cleanId = String(params.courseId || '').trim();
    if (!cleanId) {
      throw new KtnApiError({
        message: trStatic(
          'Vui lòng chọn khóa học cần thu hồi.',
          'Please select a course to revoke.'
        ),
        status: 400,
        code: 'EMPTY_COURSE_REVOKE'
      });
    }
    return this.manageStudentCourses({
      action: 'revoke',
      email: params.email.trim(),
      courseIds: [cleanId]
    });
  },

  async assignStudentClass(params: {
    email: string;
    classCode: string | null;
    enrolledClasses?: string[];
  }) {
    const normalizedClass =
      params.classCode && String(params.classCode).trim()
        ? String(params.classCode).trim().toUpperCase()
        : null;
    const cleanEnrolled = Array.isArray(params.enrolledClasses)
      ? Array.from(
          new Set(
            params.enrolledClasses
              .map((c) => String(c || '').trim().toUpperCase())
              .filter(Boolean)
          )
        )
      : undefined;
    return this.manageStudentCourses({
      action: 'assign_class',
      email: params.email.trim(),
      classCode: normalizedClass,
      ...(cleanEnrolled ? { enrolledClasses: cleanEnrolled } : {})
    });
  },

  async replaceAllStudentCourses(params: {
    email: string;
    courseIds: string[];
  }) {
    const cleanIds = Array.from(
      new Set((params.courseIds || []).map((id) => String(id || '').trim()).filter(Boolean))
    );
    return this.manageStudentCourses({
      action: 'set',
      email: params.email.trim(),
      courseIds: cleanIds
    });
  },

  async updateStudentProfile(params: {
    email: string;
    name: string;
    phone?: string;
    parentName?: string;
    code?: string;
    leadSource?: string;
    zaloUserId?: string;
    consultationId?: string;
  }) {
    return this.manageStudentCourses({
      action: 'update_profile',
      email: params.email.trim(),
      name: params.name.trim(),
      phone: params.phone !== undefined ? params.phone.trim() : undefined,
      parentName: params.parentName !== undefined ? params.parentName.trim() : undefined,
      ...(params.code !== undefined ? { code: params.code.trim() } : {}),
      ...(params.leadSource !== undefined ? { leadSource: params.leadSource.trim() } : {}),
      ...(params.zaloUserId !== undefined ? { zaloUserId: params.zaloUserId.trim() } : {}),
      ...(params.consultationId !== undefined
        ? { consultationId: params.consultationId.trim() }
        : {})
    });
  },

  async getTeachers(q?: string): Promise<KtnTeacherRecord[]> {
    const cleanQ = String(q || '').trim();
    const sp = new URLSearchParams();
    if (cleanQ) {
      sp.set('q', cleanQ);
      if (cleanQ.includes('@') && !cleanQ.includes(' ')) {
        sp.set('teacherEmail', cleanQ.toLowerCase());
      }
    }
    const qs = sp.toString();
    const res = await ktnRequest<{ ok: boolean; teachers: KtnTeacherRecord[] }>(
      `/api/ktn/teachers${qs ? `?${qs}` : ''}`
    );
    return Array.isArray(res.teachers) ? res.teachers : [];
  },

  async searchAdminTeachers(
    params?: {
      q?: string;
      status?: string;
      classCode?: string;
      courseId?: string;
      limit?: number;
      offset?: number;
    },
    options?: { signal?: AbortSignal }
  ): Promise<KtnTeacherSearchResult> {
    const limit = Math.max(1, Math.min(100, Number(params?.limit) || 20));
    const offset = Math.max(0, Number(params?.offset) || 0);
    const sp = new URLSearchParams();
    if (params?.q && params.q.trim()) sp.set('q', params.q.trim());
    if (params?.status && params.status !== 'ALL') sp.set('status', params.status);
    if (params?.classCode && params.classCode !== 'ALL') sp.set('classCode', params.classCode);
    if (params?.courseId && params.courseId !== 'ALL') sp.set('courseId', params.courseId);
    sp.set('limit', String(limit));
    sp.set('offset', String(offset));

    try {
      const res = await ktnRequest<{
        ok?: boolean;
        items?: KtnTeacherRecord[];
        teachers?: KtnTeacherRecord[];
        totalCount?: number;
        total?: number;
        hasMore?: boolean;
        limit?: number;
        offset?: number;
      }>(`/api/ktn/admin/teachers/search?${sp.toString()}`, {
        signal: options?.signal
      });
      const items = Array.isArray(res.items)
        ? res.items
        : Array.isArray(res.teachers)
          ? res.teachers
          : [];
      const totalCount =
        typeof res.totalCount === 'number'
          ? res.totalCount
          : typeof res.total === 'number'
            ? res.total
            : offset + items.length;
      const effectiveLimit = typeof res.limit === 'number' ? res.limit : limit;
      const effectiveOffset = typeof res.offset === 'number' ? res.offset : offset;
      const hasMore =
        typeof res.hasMore === 'boolean'
          ? res.hasMore
          : effectiveOffset + items.length < totalCount;

      return {
        ok: true,
        items,
        totalCount,
        hasMore,
        limit: effectiveLimit,
        offset: effectiveOffset
      };
    } catch (err) {
      if (options?.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw err;
      }
      if (err instanceof KtnApiError && (err.status === 401 || err.status === 403)) {
        throw err;
      }
      // Graceful fallback to legacy /api/ktn/teachers if backend endpoint is not yet deployed or returns 404
      const allTeachers = await this.getTeachers(undefined);
      return filterAndPaginateTeachersClientSide(allTeachers, {
        ...params,
        limit,
        offset
      });
    }
  },

  async searchTeachers(
    params?: {
      q?: string;
      status?: string;
      classCode?: string;
      courseId?: string;
      limit?: number;
      offset?: number;
    },
    options?: { signal?: AbortSignal }
  ): Promise<KtnTeacherSearchResult> {
    return this.searchAdminTeachers(params, options);
  },

  async getTeacher(emailOrCode: string): Promise<KtnTeacherRecord | null> {
    const list = await this.getTeachers(emailOrCode);
    const normalized = (emailOrCode || '').trim().toLowerCase();
    return (
      list.find(
        (t) =>
          (t.email && t.email.toLowerCase() === normalized) ||
          (t.code && t.code.toLowerCase() === normalized)
      ) || null
    );
  },

  async saveTeacher(payload: {
    code?: string;
    name: string;
    email: string;
    phone?: string;
    specialty?: string;
    assignedClasses?: string[];
    assignedCourses?: string[];
    active?: boolean;
    initialPassword?: string;
    provisionOnIzTeach?: boolean;
  }): Promise<{
    ok: boolean;
    teacher: KtnTeacherRecord;
    provisioningStatus: string;
    readyToLogin: boolean;
    accountCreated?: boolean;
    existingAccount?: boolean;
    initialPassword?: string | null;
    message: string;
  }> {
    return ktnRequest('/api/ktn/teachers', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async deleteTeacher(params: {
    teacherId?: string;
    code?: string;
    email?: string;
  }): Promise<KtnTeacherDeleteResult> {
    const rawTarget = String(params.teacherId || params.code || params.email || '').trim();
    if (!rawTarget) {
      throw new KtnApiError({
        message: trStatic(
          'Vui lòng cung cấp mã giáo viên (code) hoặc email hợp lệ để xóa.',
          'Please enter a valid teacher code or email to delete.'
        ),
        status: 400,
        code: 'MISSING_TEACHER_IDENTIFIER'
      });
    }
    const sp = new URLSearchParams();
    if (params.teacherId) sp.set('teacherId', params.teacherId.trim());
    if (params.code) sp.set('code', params.code.trim());
    if (params.email) sp.set('email', params.email.trim());
    const qs = sp.toString();

    return ktnRequest<KtnTeacherDeleteResult>(
      `/api/ktn/teachers${qs ? `?${qs}` : ''}`,
      {
        method: 'DELETE',
        body: JSON.stringify(params)
      }
    );
  },

  async uploadFileWithProgress(
    file: File | Blob,
    onProgress?: (percent: number) => void,
    options?: { scope?: 'forum' | 'chat' | 'homework' }
  ): Promise<{ fileUrl: string; fileType: string; size: number }> {
    const fileName = (file as File).name || `upload-${Date.now()}.bin`;
    return this.uploadChatFile(file, fileName, onProgress, options);
  },

  async getHomeworkPendingCount(): Promise<number> {
    const res = await ktnRequest<{
      ok?: boolean;
      pendingCount?: number;
      homeworks?: Array<{ status?: string }>;
    }>('/api/ktn/homeworks?status=pending&summaryOnly=1');
    if (typeof res.pendingCount === 'number') {
      return res.pendingCount;
    }
    return Array.isArray(res.homeworks)
      ? res.homeworks.filter((h) => h.status === 'pending').length
      : 0;
  },

  async teacherCreateStudent(payload: {
    name: string;
    email: string;
    phone?: string;
    parentName?: string;
    parentPhone?: string;
    classCode: string;
    note?: string;
    initialPassword?: string;
  }): Promise<{
    ok: boolean;
    operationId: string;
    student: KtnStudentRecord;
    classCode: string;
    onlineCourses: Array<{ id: string; title: string }>;
    cognitoUserId?: string | null;
    izteachStudentId?: string | null;
    accountCreated?: boolean;
    initialPassword?: string | null;
    message: string;
  }> {
    return ktnRequest('/api/ktn/teacher/students/create', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getCourseGrantRequests(params?: {
    status?: string;
    studentEmail?: string;
  }): Promise<{
    ok: boolean;
    requests: KtnCourseGrantRequest[];
    pendingCount: number;
  }> {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.studentEmail) sp.set('studentEmail', params.studentEmail);
    const qs = sp.toString();
    const res = await ktnRequest<{
      ok: boolean;
      requests: KtnCourseGrantRequest[];
      pendingCount?: number;
    }>(`/api/ktn/course-requests${qs ? `?${qs}` : ''}`);
    const list = Array.isArray(res.requests) ? res.requests : [];
    return {
      ok: true,
      requests: list,
      pendingCount: res.pendingCount ?? list.filter((r) => r.status === 'pending').length
    };
  },

  async createCourseGrantRequest(payload: {
    studentEmail: string;
    studentName?: string;
    studentId?: string;
    classCode?: string;
    courseId?: string;
    requestedCourseId?: string;
    courseTitle?: string;
    requestedCourseTitle?: string;
    reason: string;
  }): Promise<{
    ok: boolean;
    request: KtnCourseGrantRequest;
    message: string;
  }> {
    const normalizedPayload = {
      ...payload,
      courseId: payload.courseId || payload.requestedCourseId || '',
      courseTitle: payload.courseTitle || payload.requestedCourseTitle
    };
    return ktnRequest('/api/ktn/course-requests', {
      method: 'POST',
      body: JSON.stringify(normalizedPayload)
    });
  },

  async cancelCourseGrantRequest(requestId: string, reason?: string): Promise<{
    ok: boolean;
    request: KtnCourseGrantRequest;
    message: string;
  }> {
    return ktnRequest('/api/ktn/course-requests', {
      method: 'POST',
      body: JSON.stringify({ action: 'cancel', requestId, reason })
    });
  },

  async reviewCourseGrantRequest(payload: {
    requestId: string;
    decision: 'approve' | 'reject';
    reviewNote?: string;
    durationPreset?: CourseDurationPreset;
    durationMode?: CourseDurationMode;
  }): Promise<{
    ok: boolean;
    request: KtnCourseGrantRequest;
    student?: KtnStudentRecord | null;
    message: string;
  }> {
    return ktnRequest('/api/ktn/course-requests/review', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async manageStudentLifecycle(payload: {
    email: string;
    action: 'suspend' | 'archive' | 'restore' | 'delete';
    reason?: string;
    confirmDelete?: boolean;
    enforceRetentionGate?: boolean;
  }): Promise<{
    ok: boolean;
    email: string;
    action: string;
    status: 'active' | 'suspended' | 'archived' | 'deleted';
    student?: KtnStudentRecord | null;
    reverseSyncBlocked?: boolean;
    preservedOrders?: boolean;
    message: string;
  }> {
    return ktnRequest('/api/ktn/admin/students/lifecycle', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        reason: payload.reason || ''
      })
    });
  },

  async getForumQuestions(params?: {
    courseId?: string;
    unitId?: string;
    lessonNum?: number;
    status?: string;
    entryType?: 'all' | 'homework' | 'qa';
    includeHidden?: boolean;
    q?: string;
    search?: string;
    mine?: boolean;
    limit?: number;
    offset?: number;
    summaryOnly?: boolean;
  }): Promise<{
    ok: boolean;
    questions: KtnForumQuestion[];
    totalCount: number;
    openCount: number;
    courseAccessMode?: 'active' | 'expired_readonly' | string;
    courseExpiresAt?: string | null;
    summary: {
      total: number;
      openCount: number;
      unansweredCount?: number;
      overdueCount?: number;
      claimedCount: number;
      answeredCount: number;
      resolvedCount: number;
      homeworkTotalCount?: number;
      homeworkPendingCount?: number;
      qaTotalCount?: number;
      hiddenCount?: number;
    };
    pagination?: {
      limit: number;
      offset: number;
      total: number;
      hasMore: boolean;
    };
  }> {
    const sp = new URLSearchParams();
    if (params?.courseId) sp.set('courseId', params.courseId);
    if (params?.unitId) sp.set('unitId', params.unitId);
    if (typeof params?.lessonNum === 'number' && Number.isFinite(params.lessonNum)) {
      sp.set('lessonNum', String(params.lessonNum));
    }
    if (params?.status && params.status !== 'all') sp.set('status', params.status);
    if (params?.entryType && params.entryType !== 'all') sp.set('entryType', params.entryType);
    if (params?.includeHidden) sp.set('includeHidden', '1');
    if (params?.mine) sp.set('mine', '1');
    if (params?.summaryOnly) sp.set('summaryOnly', '1');
    if (typeof params?.limit === 'number' && Number.isFinite(params.limit) && params.limit > 0) {
      sp.set('limit', String(Math.floor(params.limit)));
    }
    if (typeof params?.offset === 'number' && Number.isFinite(params.offset) && params.offset > 0) {
      sp.set('offset', String(Math.floor(params.offset)));
    }
    const searchVal = params?.q || params?.search;
    if (searchVal) sp.set('q', searchVal);
    const qs = sp.toString();
    const res = await ktnRequest<{
      ok: boolean;
      questions: KtnForumQuestion[];
      totalCount?: number;
      openCount?: number;
      courseAccessMode?: 'active' | 'expired_readonly' | string;
      courseExpiresAt?: string | null;
      summary?: {
        total: number;
        openCount: number;
        unansweredCount?: number;
        overdueCount?: number;
        claimedCount: number;
        answeredCount: number;
        resolvedCount: number;
        homeworkTotalCount?: number;
        homeworkPendingCount?: number;
        qaTotalCount?: number;
        hiddenCount?: number;
      };
      pagination?: {
        limit: number;
        offset: number;
        total: number;
        hasMore: boolean;
      };
    }>(`/api/ktn/forum/questions${qs ? `?${qs}` : ''}`);
    const list = Array.isArray(res.questions) ? res.questions : [];
    const openCount = res.openCount ?? list.filter((item) => item.status === 'open').length;
    const claimedCount = list.filter((item) => item.status === 'claimed' || Boolean(item.claimed_by_email)).length;
    const answeredCount = list.filter((item) => item.status === 'answered').length;
    const resolvedCount = list.filter((item) => item.status === 'resolved').length;
    return {
      ok: true,
      questions: list,
      totalCount: res.totalCount ?? list.length,
      openCount,
      courseAccessMode: res.courseAccessMode,
      courseExpiresAt: res.courseExpiresAt,
      summary: res.summary || {
        total: res.totalCount ?? list.length,
        openCount,
        claimedCount,
        answeredCount,
        resolvedCount
      },
      pagination: res.pagination || {
        limit: params?.limit ?? list.length,
        offset: params?.offset ?? 0,
        total: res.totalCount ?? list.length,
        hasMore: false
      }
    };
  },

  async createForumQuestion(payload: {
    courseId: string;
    unitId: string;
    lessonNumber?: number;
    lessonTitle?: string;
    title: string;
    content: string;
    videoTimestampSeconds?: number | null;
    attachments?: KtnForumAttachment[];
  }): Promise<{
    ok: boolean;
    question: KtnForumQuestion;
  }> {
    return ktnRequest('/api/ktn/forum/questions', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async claimForumQuestion(questionId: string, action: 'claim' | 'unclaim' = 'claim'): Promise<{
    ok: boolean;
    question: KtnForumQuestion;
  }> {
    return ktnRequest('/api/ktn/forum/questions/claim', {
      method: 'POST',
      body: JSON.stringify({ questionId, action })
    });
  },

  async createForumAnswer(payload: {
    questionId: string;
    content: string;
    attachments?: KtnForumAttachment[];
    videoUrl?: string | null;
    audioUrl?: string | null;
    videoDurationSeconds?: number | null;
    videoFileSize?: number | null;
    homeworkScore?: number | null;
    homeworkStatus?: 'graded' | 'revision_requested';
  }): Promise<{
    ok: boolean;
    answer: KtnForumAnswer;
    question: KtnForumQuestion;
    gradedHomework?: KtnHomework | null;
    pointsAwarded: number;
    dailyCapReached?: boolean;
    dailyDirectPointsUsed?: number;
    dailyDirectPointsCap?: number;
    awardedEvents: KtnTeacherContributionEvent[];
  }> {
    return ktnRequest('/api/ktn/forum/answers', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async voteForumAnswerHelpful(payload: {
    answerId: string;
    questionId?: string;
    markAccepted?: boolean;
  }): Promise<{
    ok: boolean;
    alreadyVoted: boolean;
    pointsAwarded: number;
    question: KtnForumQuestion;
  }> {
    return ktnRequest('/api/ktn/forum/answers/helpful', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async toggleForumFollow(payload: {
    questionId: string;
    following: boolean;
    notifyMode?: 'immediate' | 'digest' | 'off';
  }): Promise<{
    ok: boolean;
    questionId: string;
    isFollowing: boolean;
    notifyMode: string;
  }> {
    return ktnRequest('/api/ktn/forum/follows', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async moderateForumItem(payload: {
    targetType: 'question' | 'answer';
    targetId: string;
    action: 'resolve' | 'reopen' | 'hide' | 'unhide' | 'delete' | 'release_claim';
    reason?: string;
  }): Promise<{
    ok: boolean;
    question?: KtnForumQuestion;
    answer?: KtnForumAnswer;
    revokedPoints?: number;
  }> {
    return ktnRequest('/api/ktn/forum/moderate', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async adjustTeacherForumPoints(payload: {
    teacherEmail?: string;
    teacherId?: string;
    pointsDelta: number;
    reason: string;
    month?: string;
    questionId?: string;
    answerId?: string;
  }): Promise<{
    ok: boolean;
    event: KtnTeacherContributionEvent;
    message: string;
  }> {
    return ktnRequest('/api/ktn/forum/points/adjust', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        teacherEmail: payload.teacherEmail || payload.teacherId || ''
      })
    });
  },

  async getForumLeaderboard(
    monthOrParams?:
      | string
      | {
          month?: string;
          period?: 'week' | 'month' | 'all' | string;
        }
  ): Promise<KtnForumLeaderboardResponse> {
    const sp = new URLSearchParams();
    if (typeof monthOrParams === 'string') {
      if (monthOrParams) sp.set('month', monthOrParams);
    } else if (monthOrParams) {
      if (monthOrParams.month) sp.set('month', monthOrParams.month);
      if (monthOrParams.period) sp.set('period', monthOrParams.period);
    }
    const qs = sp.toString();
    return ktnRequest<KtnForumLeaderboardResponse>(`/api/ktn/forum/leaderboard${qs ? `?${qs}` : ''}`);
  },

  async lockForumCompetitionPeriod(payload: {
    month: string;
    action: 'lock' | 'unlock';
    lockNote?: string;
    reason?: string;
    notifyTopTeachers?: boolean;
  }): Promise<{
    ok: boolean;
    message: string;
    periodLock: {
      monthKey: string;
      status: 'open' | 'locked';
      locked: boolean;
      lockedAt?: string | null;
      lockedByEmail?: string | null;
      lockedByName?: string | null;
      lockNote?: string;
      unlockedAt?: string | null;
      unlockedByEmail?: string | null;
      unlockReason?: string;
    };
  }> {
    return ktnRequest('/api/ktn/forum/competition/lock', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getOrders(params?: {
    q?: string;
    filterPreset?: string;
    paymentStatus?: string;
    approvalStatus?: string;
  }): Promise<KtnOrder[]> {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.filterPreset && params.filterPreset !== 'ALL') {
      sp.set('filterPreset', params.filterPreset);
    }
    if (params?.paymentStatus && params.paymentStatus !== 'ALL') {
      sp.set('paymentStatus', params.paymentStatus);
    }
    if (params?.approvalStatus && params.approvalStatus !== 'ALL') {
      sp.set('approvalStatus', params.approvalStatus);
    }
    const qs = sp.toString();
    const res = await ktnRequest<{ ok: boolean; orders: KtnOrder[] }>(
      `/api/ktn/orders${qs ? `?${qs}` : ''}`
    );
    return Array.isArray(res.orders) ? res.orders : [];
  },

  async updateOrder(payload: {
    orderId: string;
    studentName?: string;
    parentName?: string;
    studentEmail?: string;
    phone?: string;
    parentPhone?: string;
    courseId?: string;
    customerNote?: string;
    contactStatus?: OrderContactStatus;
    contactNote?: string;
    consultationNote?: string;
    paymentDetailedStatus?: OrderPaymentDetailedStatus;
    paymentTxRef?: string;
    paymentReceivedAmount?: number;
    credentialHandedOff?: boolean;
    cancelOrder?: boolean;
    restoreOrder?: boolean;
    assignedAdvisor?: string | null;
    durationPreset?: CourseDurationPreset;
    durationMode?: CourseDurationMode;
  }): Promise<{ ok: boolean; order: KtnOrder; message: string }> {
    return ktnRequest('/api/ktn/orders/update', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async approveOrder(
    orderId: string,
    classCode?: string,
    options?: {
      confirmActivation?: boolean;
      studentEmail?: string;
      durationPreset?: CourseDurationPreset;
      durationMode?: CourseDurationMode;
    }
  ): Promise<{
    message: string;
    studentEmail: string;
    syncStatus?: string;
    accountCreated?: boolean;
    existingAccount?: boolean;
    initialPassword?: string | null;
    order?: KtnOrder;
  }> {
    const res = await ktnRequest<{
      ok: boolean;
      message: string;
      studentEmail: string;
      syncStatus?: string;
      accountCreated?: boolean;
      existingAccount?: boolean;
      initialPassword?: string | null;
      order?: KtnOrder;
    }>('/api/ktn/orders/approve', {
      method: 'POST',
      timeoutMs: 45000,
      body: JSON.stringify({
        orderId,
        classCode,
        confirmActivation: options?.confirmActivation ?? true,
        ...(options?.studentEmail ? { studentEmail: options.studentEmail } : {}),
        ...(options?.durationPreset ? { durationPreset: options.durationPreset } : {}),
        ...(options?.durationMode ? { durationMode: options.durationMode } : {})
      })
    });
    return res;
  },

  async createStudentOrder(payload: {
    courseId: string;
    durationPreset?: '1m' | '3m' | 'unlimited';
    isRenewal?: boolean;
    phone?: string;
    parentPhone?: string;
    studentName?: string;
    parentName?: string;
    note?: string;
    updateProfilePhone?: boolean;
    idempotencyKey?: string;
  }): Promise<{
    ok: boolean;
    orderId?: string;
    duplicatePrevented?: boolean;
    order: KtnOrder;
    paymentInfo?: KtnVietQrPaymentInfo;
    message: string;
  }> {
    return ktnRequest('/api/ktn/orders', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        source: 'authenticated_student'
      })
    });
  },

  async getMyOrders(): Promise<KtnOrder[]> {
    const res = await ktnRequest<{ ok: boolean; orders: KtnOrder[] }>('/api/ktn/orders/my');
    return Array.isArray(res.orders) ? res.orders : [];
  },

  async reportOrderPayment(payload: {
    orderId: string;
    transactionRef?: string;
    paymentTxRef?: string;
    phone?: string;
  }): Promise<{ ok: boolean; order: KtnOrder; message: string }> {
    return ktnRequest('/api/ktn/orders/report-payment', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getPaymentConfig(): Promise<import('@/types/ktn.types').KtnPaymentConfigRecord | null> {
    const res = await ktnRequest<{
      ok: boolean;
      config: import('@/types/ktn.types').KtnPaymentConfigRecord | null;
    }>('/api/ktn/payment-config');
    return res.config || null;
  },

  async updatePaymentConfig(payload: {
    bankId?: string;
    bankName?: string;
    accountNo?: string;
    accountName?: string;
    defaultAmount?: number;
    autoApproveWebhook?: boolean;
    coursePrices?: Record<
      string,
      | number
      | null
      | {
          title?: string;
          price?: number | null;
          price_3m?: number | null;
          three_months?: number | null;
          short_term_mode?: 'full_month' | 'prorate_daily' | null;
        }
    >;
  }): Promise<{
    ok: boolean;
    config: import('@/types/ktn.types').KtnPaymentConfigRecord;
    message?: string;
  }> {
    return ktnRequest('/api/ktn/payment-config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async getCourseCatalog(): Promise<{
    ok: boolean;
    courses: import('@/types/ktn.types').KtnAdminCourseCatalogItem[];
    paymentConfig: import('@/types/ktn.types').KtnPaymentConfigRecord | null;
    plans: import('@/types/ktn.types').KtnStandardPlanPrices;
  }> {
    return ktnRequest('/api/ktn/admin/course-catalog');
  },

  async updateCourseCatalogItem(
    courseId: string,
    payload: {
      title?: string;
      shortTitle?: string;
      badge?: string;
      ageGroup?: string;
      lessonsCount?: number;
      oldPrice?: number;
      thumbUrl?: string;
      active?: boolean;
      sortOrder?: number;
      customPrice?: number | null;
      customPrice3m?: number | null;
    }
  ): Promise<{
    ok: boolean;
    course: import('@/types/ktn.types').KtnAdminCourseCatalogItem;
    message?: string;
  }> {
    return ktnRequest(`/api/ktn/admin/course-catalog/${encodeURIComponent(courseId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async addCourseCatalogItem(payload: {
    courseId: string;
    title?: string;
    shortTitle?: string;
    ageGroup?: string;
    thumbUrl?: string;
    badge?: string;
    lessonsCount?: number;
  }): Promise<{
    ok: boolean;
    course: Record<string, unknown>;
    message?: string;
  }> {
    return ktnRequest('/api/ktn/admin/course-catalog', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getSyncStatus(): Promise<KtnSyncStatusResponse> {
    return ktnRequest<KtnSyncStatusResponse>('/api/ktn/admin/sync-status');
  },

  async retrySyncItem(payload: {
    type:
      | 'student_provision'
      | 'student_sync'
      | 'teacher_provision'
      | 'order_approve'
      | 'homework_sync'
      | 'course_duration'
      | 'bulk_sync';
    email?: string;
    orderId?: string;
    homeworkId?: string;
    courseId?: string;
    preset?: CourseDurationPreset;
    mode?: CourseDurationMode;
  }): Promise<{ ok: boolean; syncStatus?: string; message?: string }> {
    return ktnRequest('/api/ktn/admin/sync-retry', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getAttendance(params: {
    classCode: string;
    sessionNum?: number;
  }): Promise<KtnAttendanceResponse> {
    const sp = new URLSearchParams();
    sp.set('classCode', params.classCode);
    if (params.sessionNum && params.sessionNum > 0) {
      sp.set('sessionNum', String(params.sessionNum));
    }
    return ktnRequest<KtnAttendanceResponse>(`/api/ktn/attendance?${sp.toString()}`);
  },

  async saveAttendance(payload: {
    classCode: string;
    sessionNum: number;
    date?: string;
    records: Array<{
      studentEmail: string;
      studentName?: string;
      status: 'present' | 'absent' | 'excused' | 'absent_excused' | 'absent_unexcused' | 'late';
      note?: string;
    }>;
  }): Promise<KtnAttendanceResponse> {
    return ktnRequest<KtnAttendanceResponse>('/api/ktn/attendance', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{
    ok: boolean;
    email?: string;
    role?: string;
    customPassword?: boolean;
    sessionRevoked?: boolean;
    requireRelogin?: boolean;
    updatedAt?: string;
    message: string;
  }> {
    return ktnRequest('/api/ktn/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async resetUserPassword(payload: {
    email: string;
    role?: 'student' | 'teacher';
    newPassword?: string;
  }): Promise<{
    ok: boolean;
    email: string;
    role: 'student' | 'teacher';
    newPassword?: string;
    customPassword?: boolean;
    updatedAt?: string;
    message: string;
  }> {
    return ktnRequest('/api/ktn/admin/users/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async bulkImportCenterData(payload: {
    csvText: string;
    dryRun?: boolean;
    defaultPassword?: string;
  }): Promise<{
    ok: boolean;
    dryRun: boolean;
    defaultPassword: string;
    summary: {
      classCount: number;
      activeClassCount: number;
      archivedClassCount: number;
      teacherCount: number;
      studentCount: number;
      activeStudentCount: number;
      archivedStudentCount: number;
      warningCount: number;
      defaultPassword: string;
    };
    classes: Array<{
      code: string;
      title: string;
      schedule: string;
      teacherKey: string;
      teacherDisplayName: string;
      teacherCode: string;
      teacherEmail: string;
      isArchived: boolean;
      studentCount: number;
    }>;
    teachers: Array<{
      key: string;
      code: string;
      email: string;
      name: string;
      assignedClasses: string[];
      defaultPassword: string;
      isExisting: boolean;
    }>;
    students: Array<{
      code: string;
      email: string;
      name: string;
      phone: string;
      parentName: string;
      classCode: string;
      classTitle: string;
      schedule: string;
      teacherCode: string;
      teacherEmail: string;
      teacherName: string;
      status: 'active' | 'archived';
      defaultPassword: string;
      rowIndex: number;
    }>;
    warnings: string[];
    message: string;
  }> {
    return ktnRequest('/api/ktn/admin/bulk-import', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 30000
    });
  },

  // --- Customer Web Consultation Chatbot (/api/ktn/consultations/web/*) ---

  async startWebConsultation(opts?: {
    sourceTag?: string;
    webSessionToken?: string;
  }): Promise<{ token: string; verifiedCustomer?: ConsultationVerifiedCustomer | null }> {
    const stored = getStoredSession();
    const rawSessionToken = String(opts?.webSessionToken || stored?.token || '').trim();
    const webSessionToken = rawSessionToken && rawSessionToken !== 'DEMO-MODE-ONLY' ? rawSessionToken : '';
    const bodyPayload: Record<string, string> = {};
    if (webSessionToken) bodyPayload.webSessionToken = webSessionToken;
    if (opts?.sourceTag) bodyPayload.sourceTag = opts.sourceTag;
    const res = await consultationWebRequest<{
      token: string;
      verifiedCustomer?: ConsultationVerifiedCustomer | null;
    }>('/api/ktn/consultations/web/start', null, {
      method: 'POST',
      credentials: 'same-origin',
      body: JSON.stringify(bodyPayload)
    });
    return {
      token: res.token,
      verifiedCustomer: res.verifiedCustomer ?? null
    };
  },

  async verifyWebConsultationPhone(
    webToken: string,
    payload: { phone: string; studentCode?: string }
  ): Promise<{
    ok: boolean;
    verified: boolean;
    customer: ConsultationVerifiedCustomer | null;
    message?: string;
  }> {
    return consultationWebRequest('/api/ktn/consultations/web/verify-phone', webToken, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getWebConsultationCustomerContext(webToken: string): Promise<{
    ok: boolean;
    verified: boolean;
    customer: ConsultationVerifiedCustomer | null;
  }> {
    return consultationWebRequest('/api/ktn/consultations/web/customer-context', webToken);
  },

  async createWebConsultationTicket(
    webToken: string,
    payload: {
      category: ConsultationSupportCategory;
      summary: string;
      details?: string;
      preferredDate?: string;
      classCode?: string;
      phone?: string;
    }
  ): Promise<{ ok: boolean; ticket: ConsultationActiveTicket }> {
    return consultationWebRequest('/api/ktn/consultations/web/ticket', webToken, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getWebConsultationCatalog(): Promise<{
    courses: ConsultationCatalogCourse[];
    checkoutEnabled: boolean;
    botFlow?: ConsultationBotFlow;
  }> {
    const res = await consultationWebRequest<{
      courses?: ConsultationCatalogCourse[];
      checkoutEnabled?: boolean;
      botFlow?: ConsultationBotFlow;
    }>('/api/ktn/consultations/web/catalog');
    return {
      courses: Array.isArray(res.courses) ? res.courses : [],
      checkoutEnabled: Boolean(res.checkoutEnabled),
      ...(res.botFlow ? { botFlow: res.botFlow } : {})
    };
  },

  async getWebConsultationThread(webToken: string): Promise<{
    status: ConsultationStatus;
    messages: ConsultationMessage[];
    lead_meta?: ConsultationLeadMeta;
    menu?: ConsultationQuickReply[];
    advisorAssigned?: boolean;
    queuedAt?: string | null;
    verifiedCustomer?: ConsultationVerifiedCustomer | null;
    activeTicket?: ConsultationActiveTicket | null;
    orders?: Array<{
      id: string;
      orderId: string;
      courseId?: string | null;
      courseName: string;
      amount: number;
      durationPreset?: string;
      paymentStatus: string;
      paymentSubStatus?: string;
      approvalStatus: string;
      payment: KtnVietQrPaymentInfo | null;
    }>;
  }> {
    const res = await consultationWebRequest<{
      status?: ConsultationStatus;
      messages?: ConsultationMessage[];
      lead_meta?: ConsultationLeadMeta;
      leadMeta?: ConsultationLeadMeta;
      menu?: ConsultationQuickReply[];
      quickReplies?: ConsultationQuickReply[];
      advisorAssigned?: boolean;
      queuedAt?: string | null;
      verifiedCustomer?: ConsultationVerifiedCustomer | null;
      activeTicket?: ConsultationActiveTicket | null;
      orders?: Array<{
        id: string;
        orderId: string;
        courseId?: string | null;
        courseName: string;
        amount: number;
        durationPreset?: string;
        paymentStatus: string;
        paymentSubStatus?: string;
        approvalStatus: string;
        payment: KtnVietQrPaymentInfo | null;
      }>;
    }>('/api/ktn/consultations/web/thread', webToken);
    const normalizedMenu = Array.isArray(res.menu)
      ? res.menu
      : Array.isArray(res.quickReplies)
      ? res.quickReplies
      : undefined;
    return {
      status: res.status || 'bot',
      messages: Array.isArray(res.messages) ? res.messages : [],
      lead_meta: res.lead_meta || res.leadMeta,
      menu: normalizedMenu,
      ...(typeof res.advisorAssigned === 'boolean' ? { advisorAssigned: res.advisorAssigned } : {}),
      ...(res.queuedAt !== undefined ? { queuedAt: res.queuedAt } : {}),
      verifiedCustomer: res.verifiedCustomer ?? null,
      activeTicket: res.activeTicket ?? null,
      ...(Array.isArray(res.orders) ? { orders: res.orders } : {})
    };
  },

  async sendWebConsultationMessage(
    webToken: string,
    payload: {
      body: string;
      requestId: string;
      menuAction?: string;
      lang?: string;
      lead?: {
        targetGroup?: string;
        phone?: string;
        goal?: string;
        timeslot?: string;
        name?: string;
      };
      payload?: Record<string, unknown>;
    }
  ): Promise<{
    accepted: boolean;
    reply?: ConsultationMessage;
    menu?: ConsultationQuickReply[];
    quickReplies?: ConsultationQuickReply[];
    status?: ConsultationStatus;
  }> {
    const leadObj =
      payload.lead ||
      (payload.payload
        ? {
            targetGroup:
              typeof payload.payload.targetGroup === 'string'
                ? payload.payload.targetGroup
                : typeof payload.payload.target_learner === 'string'
                ? payload.payload.target_learner
                : undefined,
            phone:
              typeof payload.payload.phone === 'string' ? payload.payload.phone : undefined,
            goal:
              typeof payload.payload.goal === 'string'
                ? payload.payload.goal
                : typeof payload.payload.note === 'string'
                ? payload.payload.note
                : undefined,
            timeslot:
              typeof payload.payload.timeslot === 'string'
                ? payload.payload.timeslot
                : undefined,
            name: typeof payload.payload.name === 'string' ? payload.payload.name : undefined,
          }
        : undefined);
    const requestBody: Record<string, unknown> = {
      body: payload.body,
      requestId: payload.requestId,
      ...(payload.menuAction ? { menuAction: payload.menuAction } : {}),
      ...(payload.lang ? { lang: payload.lang } : {}),
      ...(leadObj ? { lead: leadObj } : {}),
    };
    const res = await consultationWebRequest<{
      accepted: boolean;
      reply?: ConsultationMessage;
      menu?: ConsultationQuickReply[];
      quickReplies?: ConsultationQuickReply[];
      status?: ConsultationStatus;
    }>('/api/ktn/consultations/web/message', webToken, {
      method: 'POST',
      body: JSON.stringify(requestBody)
    });
    return {
      ...res,
      menu: Array.isArray(res.menu)
        ? res.menu
        : Array.isArray(res.quickReplies)
        ? res.quickReplies
        : undefined,
    };
  },

  async createWebConsultationOrder(
    webToken: string,
    payload: {
      courseId: string;
      durationPreset?: CourseDurationPreset;
      name: string;
      email: string;
      phone: string;
      requestId: string;
    }
  ): Promise<{
    id: string;
    amount: number;
    payment: KtnVietQrPaymentInfo | null;
  }> {
    const res = await consultationWebRequest<{
      id?: string;
      order_id?: string;
      amount?: number;
      payment?: KtnVietQrPaymentInfo | null;
      paymentInfo?: KtnVietQrPaymentInfo | null;
      payment_info?: KtnVietQrPaymentInfo | null;
    }>('/api/ktn/consultations/web/order', webToken, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return {
      id: String(res.id || res.order_id || ''),
      amount: Number(res.amount || 0),
      payment: res.payment || res.paymentInfo || res.payment_info || null
    };
  },

  async getWebConsultationOrderStatus(
    webToken: string,
    orderId: string
  ): Promise<{
    id: string;
    amount: number;
    paymentStatus: string;
    accessStatus: string;
    payment: KtnVietQrPaymentInfo | null;
  }> {
    const sp = new URLSearchParams({ id: orderId });
    const res = await consultationWebRequest<{
      id?: string;
      order_id?: string;
      amount?: number;
      paymentStatus?: string;
      payment_status?: string;
      accessStatus?: string;
      approval_status?: string;
      payment?: KtnVietQrPaymentInfo | null;
      paymentInfo?: KtnVietQrPaymentInfo | null;
      payment_info?: KtnVietQrPaymentInfo | null;
    }>(`/api/ktn/consultations/web/status?${sp.toString()}`, webToken);
    return {
      id: String(res.id || res.order_id || orderId),
      amount: Number(res.amount || 0),
      paymentStatus: String(res.paymentStatus || res.payment_status || 'pending_verification'),
      accessStatus: String(res.accessStatus || res.approval_status || 'pending'),
      payment: res.payment || res.paymentInfo || res.payment_info || null
    };
  },

  async confirmWebConsultationTransfer(
    webToken: string,
    orderId: string
  ): Promise<{
    ok: boolean;
    orderId: string;
    paymentSubStatus: string;
    message?: string;
  }> {
    return consultationWebRequest('/api/ktn/consultations/web/confirm-transfer', webToken, {
      method: 'POST',
      body: JSON.stringify({ orderId })
    });
  },

  async reportConsultationOrderTransfer(
    consultationId: string,
    payload: { orderId: string; note?: string }
  ): Promise<{ ok: boolean; orderId: string; paymentSubStatus?: string; alreadyApproved?: boolean }> {
    return consultationStaffRequest(
      `/api/ktn/consultations/staff/thread/${encodeURIComponent(consultationId)}/report_transfer`,
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
  },

  // --- Consultation Staff & Zalo OA CRM (/api/ktn/consultations/staff/*) ---

  async staffConsultationLogin(
    email: string,
    password: string
  ): Promise<{ token: string; actor: ConsultationActor }> {
    const res = await consultationStaffRequest<{ token: string; actor: ConsultationActor }>(
      '/api/ktn/consultations/staff/login',
      {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password })
      }
    );
    if (res.token) {
      setConsultationStaffToken(res.token);
    }
    return res;
  },

  async getConsultationStaffProfile(): Promise<{ actor: ConsultationActor }> {
    return consultationStaffRequest<{ actor: ConsultationActor }>(
      '/api/ktn/consultations/staff/profile'
    );
  },

  async getConsultationAlerts(params?: {
    channel?: ConsultationChannel | '';
  }): Promise<ConsultationStaffAlertsResponse> {
    const sp = new URLSearchParams();
    if (params?.channel) sp.set('channel', params.channel);
    const qs = sp.toString();
    const res = await consultationStaffRequest<Partial<ConsultationStaffAlertsResponse>>(
      `/api/ktn/consultations/staff/alerts${qs ? `?${qs}` : ''}`
    );
    return {
      ok: Boolean(res.ok ?? true),
      unreadCount: Number(res.unreadCount || 0),
      overdueCount: Number(res.overdueCount || 0),
      waitingCount: Number(res.waitingCount || 0),
      staleAnonymousCount: Number(res.staleAnonymousCount || 0),
      alerts: Array.isArray(res.alerts) ? res.alerts : []
    };
  },

  async getConsultationFlags(): Promise<{ ok: boolean; flags: ConsultationFlag[] }> {
    const res = await consultationStaffRequest<{ ok?: boolean; flags?: ConsultationFlag[] }>(
      '/api/ktn/consultations/staff/flags'
    );
    return {
      ok: Boolean(res.ok ?? true),
      flags: Array.isArray(res.flags) ? res.flags : []
    };
  },

  async cleanupStaleAnonymousConsultations(params?: {
    minAgeDays?: number;
    dryRun?: boolean;
  }): Promise<{
    ok: boolean;
    dryRun?: boolean;
    eligibleCount: number;
    archivedCount: number;
  }> {
    return consultationStaffRequest('/api/ktn/consultations/staff/cleanup-stale', {
      method: 'POST',
      body: JSON.stringify(params ?? { minAgeDays: 7 })
    });
  },

  async getConsultationInbox(params?: {
    status?: string;
    channel?: ConsultationChannel | '';
    category?: ConsultationSupportCategory | '';
    owner?: string;
    search?: string;
    hasPhone?: boolean;
    offset?: number;
  }): Promise<{ conversations: ConsultationInboxItem[]; hasMore: boolean }> {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.channel) sp.set('channel', params.channel);
    if (params?.category) sp.set('category', params.category);
    if (params?.owner) sp.set('owner', params.owner);
    if (params?.search) sp.set('search', params.search);
    if (params?.hasPhone) sp.set('hasPhone', '1');
    if (typeof params?.offset === 'number' && params.offset > 0) {
      sp.set('offset', String(params.offset));
    }
    const qs = sp.toString();
    const res = await consultationStaffRequest<{
      conversations?: ConsultationInboxItem[];
      hasMore?: boolean;
    }>(`/api/ktn/consultations/staff/inbox${qs ? `?${qs}` : ''}`);
    return {
      conversations: Array.isArray(res.conversations) ? res.conversations : [],
      hasMore: Boolean(res.hasMore)
    };
  },

  async getConsultationThread(
    id: string,
    offset?: number
  ): Promise<{
    conversation: ConsultationThread;
    verifiedCustomer?: ConsultationVerifiedCustomer | null;
    messages: ConsultationMessage[];
    hasEarlier: boolean;
    events: ConsultationEvent[];
    flags: ConsultationFlag[];
    orders: ConsultationThreadOrderLink[];
  }> {
    const sp = new URLSearchParams();
    if (typeof offset === 'number' && offset > 0) {
      sp.set('offset', String(offset));
    }
    const qs = sp.toString();
    const res = await consultationStaffRequest<{
      conversation: ConsultationThread;
      verifiedCustomer?: ConsultationVerifiedCustomer | null;
      messages?: ConsultationMessage[];
      hasEarlier?: boolean;
      events?: ConsultationEvent[];
      flags?: ConsultationFlag[];
      orders?: ConsultationThreadOrderLink[];
    }>(`/api/ktn/consultations/staff/thread/${encodeURIComponent(id)}${qs ? `?${qs}` : ''}`);
    return {
      conversation: res.conversation,
      verifiedCustomer: res.verifiedCustomer ?? null,
      messages: Array.isArray(res.messages) ? res.messages : [],
      hasEarlier: Boolean(res.hasEarlier),
      events: Array.isArray(res.events) ? res.events : [],
      flags: Array.isArray(res.flags) ? res.flags : [],
      orders: Array.isArray(res.orders) ? res.orders : []
    };
  },

  async operateConsultationThread(
    id: string,
    op: 'claim' | 'assign' | 'reply' | 'note' | 'follow_up' | 'close' | 'reopen',
    payload?: Record<string, unknown>
  ): Promise<{
    updated?: boolean;
    conversation?: ConsultationThread;
    message?: ConsultationMessage;
  }> {
    return consultationStaffRequest(
      `/api/ktn/consultations/staff/thread/${encodeURIComponent(id)}/${op}`,
      {
        method: 'POST',
        body: JSON.stringify(payload ?? {})
      }
    );
  },

  async sendConsultationThreadReply(payload: {
    consultationId: string;
    requestId: string;
    body: string;
  }): Promise<{
    updated?: boolean;
    conversation?: ConsultationThread;
    message?: ConsultationMessage;
  }> {
    return this.operateConsultationThread(payload.consultationId, 'reply', {
      request_id: payload.requestId,
      body: payload.body
    });
  },

  async createConsultationCheckoutLink(id: string): Promise<{ url: string }> {
    return consultationStaffRequest<{ url: string }>(
      `/api/ktn/consultations/staff/thread/${encodeURIComponent(id)}/checkout_link`,
      { method: 'POST', body: JSON.stringify({}) }
    );
  },

  async createConsultationOrder(
    id: string,
    payload: {
      courseId: string;
      name: string;
      email: string;
      phone: string;
      requestId: string;
      note?: string;
      durationPreset?: CourseDurationPreset;
    }
  ): Promise<{
    ok?: boolean;
    id: string;
    order_id?: string;
    amount: number;
    payment: KtnVietQrPaymentInfo | null;
    order?: KtnOrder;
  }> {
    const res = await consultationStaffRequest<{
      ok?: boolean;
      id?: string;
      order_id?: string;
      amount?: number;
      payment?: KtnVietQrPaymentInfo | null;
      paymentInfo?: KtnVietQrPaymentInfo | null;
      payment_info?: KtnVietQrPaymentInfo | null;
      order?: KtnOrder;
    }>(`/api/ktn/consultations/staff/thread/${encodeURIComponent(id)}/create_order`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const orderId = String(res.id || res.order_id || res.order?.order_id || '');
    return {
      ok: res.ok ?? true,
      id: orderId,
      order_id: orderId,
      amount: Number(res.amount || res.order?.amount || 0),
      payment:
        res.payment ||
        res.paymentInfo ||
        res.payment_info ||
        res.order?.paymentInfo ||
        res.order?.payment_info ||
        null,
      order: res.order
    };
  },

  async linkConsultationStudent(
    id: string,
    studentCode: string
  ): Promise<{
    ok: boolean;
    conversation?: ConsultationThread;
    student_code: string;
  }> {
    const res = await consultationStaffRequest<{
      ok?: boolean;
      conversation?: ConsultationThread;
      student_code?: string;
    }>(`/api/ktn/consultations/staff/thread/${encodeURIComponent(id)}/link_student`, {
      method: 'POST',
      body: JSON.stringify({ student_code: studentCode.trim() })
    });
    return {
      ok: res.ok ?? true,
      conversation: res.conversation,
      student_code: String(res.student_code || studentCode.trim())
    };
  },

  async linkStudentConsultation(payload: {
    consultationId: string;
    studentCode: string;
  }): Promise<{
    ok: boolean;
    conversation?: ConsultationThread;
    student_code: string;
  }> {
    return this.linkConsultationStudent(payload.consultationId, payload.studentCode);
  },

  async reviewConsultationFlag(
    id: string,
    payload: {
      message_id: string;
      status: 'confirmed' | 'dismissed';
      note?: string;
    }
  ): Promise<{ updated: boolean }> {
    return consultationStaffRequest<{ updated: boolean }>(
      `/api/ktn/consultations/staff/thread/${encodeURIComponent(id)}/review`,
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
  },

  async retryConsultationPayment(
    idOrPayload:
      | string
      | {
          consultationId: string;
          orderId: string;
          transactionId: string;
        },
    maybePayload?: { order_id: string; transaction_id: string }
  ): Promise<{ updated: boolean }> {
    const consultationId =
      typeof idOrPayload === 'string' ? idOrPayload : idOrPayload.consultationId;
    const bodyPayload =
      typeof idOrPayload === 'string'
        ? maybePayload || { order_id: '', transaction_id: '' }
        : {
            order_id: idOrPayload.orderId,
            transaction_id: idOrPayload.transactionId
          };
    return consultationStaffRequest<{ updated: boolean }>(
      `/api/ktn/consultations/staff/thread/${encodeURIComponent(consultationId)}/retry_payment`,
      {
        method: 'POST',
        body: JSON.stringify(bodyPayload)
      }
    );
  },

  async getConsultationAdvisors(): Promise<{ advisors: ConsultationAdvisor[] }> {
    const res = await consultationStaffRequest<{ advisors?: ConsultationAdvisor[] }>(
      '/api/ktn/consultations/staff/advisors'
    );
    return { advisors: Array.isArray(res.advisors) ? res.advisors : [] };
  },

  async saveConsultationAdvisor(payload: {
    email: string;
    name: string;
    active?: boolean;
    role?: ConsultationAdvisorRole;
    password?: string;
  }): Promise<{ advisor: ConsultationAdvisor }> {
    return consultationStaffRequest<{ advisor: ConsultationAdvisor }>(
      '/api/ktn/consultations/staff/advisors',
      {
        method: 'PUT',
        body: JSON.stringify(payload)
      }
    );
  },

  async getConsultationGuidance(): Promise<{ config: ConsultationGuidanceConfig }> {
    return consultationStaffRequest<{ config: ConsultationGuidanceConfig }>(
      '/api/ktn/consultations/staff/guidance'
    );
  },

  async getConsultationGuidanceDraft(): Promise<{
    policy: string;
    examples: ConsultationExample[];
    maxExamples: number;
    bot_flow?: ConsultationBotFlow;
  }> {
    return consultationStaffRequest<{
      policy: string;
      examples: ConsultationExample[];
      maxExamples: number;
      bot_flow?: ConsultationBotFlow;
    }>('/api/ktn/consultations/staff/guidance/draft');
  },

  async saveConsultationGuidance(payload: {
    policy: string;
    examples: ConsultationExample[];
    course_ids: string[];
    duration_presets: Record<string, CourseDurationPreset>;
    bot_enabled: boolean;
    checkout_enabled: boolean;
    bot_flow?: ConsultationBotFlow;
  }): Promise<{ config: ConsultationGuidanceConfig }> {
    return consultationStaffRequest<{ config: ConsultationGuidanceConfig }>(
      '/api/ktn/consultations/staff/guidance',
      {
        method: 'PUT',
        body: JSON.stringify(payload)
      }
    );
  },

  async learnConsultationExample(payload: {
    question: string;
    answer: string;
    hints?: string[];
  }): Promise<{
    ok: boolean;
    added: boolean;
    total: number;
    maxExamples: number;
    example: ConsultationExample;
  }> {
    return consultationStaffRequest(
      '/api/ktn/consultations/staff/guidance/learn',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
  },

  async getConsultationReport(params?: {
    from?: string;
    to?: string;
    channel?: string;
    owner?: string;
  }): Promise<ConsultationReportResponse> {
    const sp = new URLSearchParams();
    if (params?.from) sp.set('from', params.from);
    if (params?.to) sp.set('to', params.to);
    if (params?.channel) sp.set('channel', params.channel);
    if (params?.owner) sp.set('owner', params.owner);
    const qs = sp.toString();
    return consultationStaffRequest<ConsultationReportResponse>(
      `/api/ktn/consultations/staff/report${qs ? `?${qs}` : ''}`
    );
  },

  async downloadConsultationReportCsv(params?: {
    from?: string;
    to?: string;
    channel?: string;
    owner?: string;
  }): Promise<Blob> {
    const sp = new URLSearchParams();
    if (params?.from) sp.set('from', params.from);
    if (params?.to) sp.set('to', params.to);
    if (params?.channel) sp.set('channel', params.channel);
    if (params?.owner) sp.set('owner', params.owner);
    const qs = sp.toString();
    const headers = new Headers();
    const bearer = resolveConsultationStaffBearer();
    if (bearer) {
      headers.set('Authorization', toHttpHeaderSafeValue(`Bearer ${bearer}`));
    }
    const res = await fetch(
      `${getApiBase()}/api/ktn/consultations/staff/report.csv${qs ? `?${qs}` : ''}`,
      {
        method: 'GET',
        headers,
        credentials: 'same-origin'
      }
    );
    if (!res.ok) {
      throw new KtnApiError({
        message: trStatic(
          'Không tải được báo cáo. Vui lòng thử lại.',
          'Could not download report. Please try again.'
        ),
        status: res.status
      });
    }
    return res.blob();
  },

  // --- SePay Reconciliation & Sandbox Simulators ---

  async listSepayReconciliation(params?: {
    resolutionStatus?: SepayReconciliationResolutionStatus | '';
    resolution_status?: SepayReconciliationResolutionStatus | '';
    kind?: SepayReconciliationKind | '';
    limit?: number;
    offset?: number;
  }): Promise<{
    ok: boolean;
    items: SepayReconciliationLog[];
    total: number;
    limit: number;
    offset: number;
  }> {
    const sp = new URLSearchParams();
    const resStatus = params?.resolutionStatus ?? params?.resolution_status;
    if (resStatus) sp.set('resolution_status', resStatus);
    if (params?.kind) sp.set('kind', params.kind);
    if (typeof params?.limit === 'number') sp.set('limit', String(params.limit));
    if (typeof params?.offset === 'number') sp.set('offset', String(params.offset));
    const qs = sp.toString();
    const res = await consultationStaffRequest<{
      ok?: boolean;
      items?: SepayReconciliationLog[];
      logs?: SepayReconciliationLog[];
      total?: number;
      limit?: number;
      offset?: number;
    }>(`/api/ktn/consultations/staff/reconciliation${qs ? `?${qs}` : ''}`);
    const items = Array.isArray(res.items)
      ? res.items
      : Array.isArray(res.logs)
      ? res.logs
      : [];
    return {
      ok: res.ok ?? true,
      items,
      total: Number(res.total ?? items.length),
      limit: Number(res.limit ?? params?.limit ?? 50),
      offset: Number(res.offset ?? params?.offset ?? 0)
    };
  },

  async getSepayReconciliationLogs(params?: {
    resolution_status?: SepayReconciliationResolutionStatus | '';
    resolutionStatus?: SepayReconciliationResolutionStatus | '';
    kind?: SepayReconciliationKind | '';
    limit?: number;
    offset?: number;
  }) {
    return this.listSepayReconciliation(params);
  },

  async resolveSepayReconciliation(
    txIdOrPayload:
      | string
      | {
          transactionId: string;
          resolutionStatus: SepayReconciliationResolutionStatus;
          note?: string;
          orderId?: string;
        },
    maybePayload?: {
      resolution_status: SepayReconciliationResolutionStatus;
      note?: string;
      order_id?: string;
    }
  ): Promise<{ ok: boolean; log: SepayReconciliationLog }> {
    const txId =
      typeof txIdOrPayload === 'string' ? txIdOrPayload : txIdOrPayload.transactionId;
    const bodyPayload =
      typeof txIdOrPayload === 'string'
        ? maybePayload || { resolution_status: 'resolved' }
        : {
            resolution_status: txIdOrPayload.resolutionStatus,
            note: txIdOrPayload.note,
            order_id: txIdOrPayload.orderId
          };
    const res = await consultationStaffRequest<{ ok?: boolean; log: SepayReconciliationLog }>(
      `/api/ktn/consultations/staff/reconciliation/${encodeURIComponent(txId)}/resolve`,
      {
        method: 'POST',
        body: JSON.stringify(bodyPayload)
      }
    );
    return { ok: res.ok ?? true, log: res.log };
  },

  async triggerSepaySandbox(payload: {
    order_id?: string;
    transferAmount: number;
    transferContent?: string;
    accountNumber?: string;
    transaction_id?: string;
    transferType?: 'in' | 'out';
    kind?: string;
  }): Promise<{
    ok?: boolean;
    success?: boolean;
    status?: string;
    reconciliation?: SepayReconciliationLog;
  }> {
    return consultationStaffRequest('/api/ktn/consultations/staff/sepay/sandbox', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async simulateSepaySandboxEvent(payload: {
    orderId?: string;
    transferContent?: string;
    transferAmount: number;
    transactionId?: string;
    accountNumber?: string;
    kind?: string;
  }) {
    return this.triggerSepaySandbox({
      order_id: payload.orderId,
      transferContent: payload.transferContent,
      transferAmount: payload.transferAmount,
      transaction_id: payload.transactionId,
      accountNumber: payload.accountNumber,
      kind: payload.kind
    });
  },

  async triggerZaloSandboxEvent(payload: {
    event_name: string;
    zalo_user_id: string;
    customer_name?: string;
    customer_phone?: string;
    body?: string;
    source_tag?: string;
    event_id?: string;
  }): Promise<{
    ok: boolean;
    duplicate?: boolean;
    conversation?: ConsultationThread;
  }> {
    return consultationStaffRequest('/api/ktn/consultations/staff/zalo/sandbox', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getTuitionOverview(opts?: { summary?: boolean }): Promise<import('@/types/ktn.types').KtnTuitionOverviewResponse> {
    return ktnRequest(opts?.summary ? '/api/ktn/tuition/overview?summary=1' : '/api/ktn/tuition/overview');
  },

  async getClassTuition(classCode: string): Promise<{
    ok: boolean;
    todayYmd: string;
    paymentConfig: import('@/types/ktn.types').KtnTuitionPaymentInfo;
    tuition: import('@/types/ktn.types').KtnClassTuitionRollup;
  }> {
    return ktnRequest(`/api/ktn/tuition/class/${encodeURIComponent(classCode.trim().toUpperCase())}`);
  },

  async saveClassTuition(
    classCode: string,
    payload: {
      cycleLabel?: string;
      defaultAmount?: number;
      dueDate?: string | null;
      warnDaysBefore?: number;
      overlayMode?: import('@/types/ktn.types').KtnTuitionOverlayMode;
      strictLock?: boolean;
      markedFullyPaid?: boolean;
      bankNote?: string;
      rollNewCycle?: boolean;
    }
  ): Promise<{
    ok: boolean;
    todayYmd: string;
    tuition: import('@/types/ktn.types').KtnClassTuitionRollup;
  }> {
    return ktnRequest(`/api/ktn/tuition/class/${encodeURIComponent(classCode.trim().toUpperCase())}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async updateStudentTuition(
    classCode: string,
    payload: {
      studentEmail: string;
      status?: import('@/types/ktn.types').KtnTuitionRecordStatus;
      amountDue?: number;
      amountPaid?: number;
      dueDate?: string | null;
      paidMethod?: string;
      note?: string;
    }
  ): Promise<{
    ok: boolean;
    todayYmd: string;
    tuition: import('@/types/ktn.types').KtnClassTuitionRollup;
  }> {
    return ktnRequest(`/api/ktn/tuition/class/${encodeURIComponent(classCode.trim().toUpperCase())}/student`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },

  async markClassTuitionFull(
    classCode: string,
    payload: { markedFullyPaid: boolean; markAllStudentsPaid?: boolean }
  ): Promise<{
    ok: boolean;
    todayYmd: string;
    tuition: import('@/types/ktn.types').KtnClassTuitionRollup;
  }> {
    return ktnRequest(`/api/ktn/tuition/class/${encodeURIComponent(classCode.trim().toUpperCase())}/mark-full`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async sendTuitionReminders(payload: {
    classCode: string;
    studentEmail?: string;
    customMessage?: string;
    notifyTeacher?: boolean;
  }): Promise<{
    ok: boolean;
    classCode: string;
    sentCount: number;
    teacherNotified: boolean;
    message?: string;
    tuition?: import('@/types/ktn.types').KtnClassTuitionRollup;
  }> {
    return ktnRequest('/api/ktn/tuition/remind', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getMyTuition(): Promise<import('@/types/ktn.types').KtnStudentSelfTuitionResponse> {
    return ktnRequest('/api/ktn/tuition/me');
  },

  async claimMyTuitionTransfer(payload: {
    classCode: string;
    note?: string;
  }): Promise<{ ok: boolean; classCode: string; transferClaimedAt?: string; message?: string }> {
    return ktnRequest('/api/ktn/tuition/me/confirm-transfer', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async teacherReportTuitionTransfer(payload: {
    classCode: string;
    studentEmail: string;
    note?: string;
  }): Promise<{ ok: boolean; classCode: string; studentEmail: string; teacherReportedAt?: string }> {
    return ktnRequest('/api/ktn/tuition/teacher-report', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async proposeTuitionPaid(payload: {
    classCode: string;
    studentEmail: string;
    amountPaid?: number;
    note?: string;
  }): Promise<{
    ok: boolean;
    proposalId?: string;
    classCode: string;
    studentEmail: string;
    teacherReportedAt?: string;
    message?: string;
  }> {
    return ktnRequest('/api/ktn/tuition/propose-paid', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getExecutiveOverview(): Promise<import('@/types/ktn.types').KtnExecutiveOverviewResponse> {
    return ktnRequest('/api/ktn/admin/executive-overview');
  },

  async getAdminAuditLogs(): Promise<{
    ok: boolean;
    logs: import('@/types/ktn.types').KtnAdminAuditLogEntry[];
  }> {
    return ktnRequest('/api/ktn/admin/audit-logs');
  },

  async listOpsManagers(): Promise<{
    ok: boolean;
    managers: import('@/types/ktn.types').KtnOpsManagerRecord[];
  }> {
    return ktnRequest('/api/ktn/admin/ops-managers');
  },

  async saveOpsManager(payload: {
    email: string;
    name: string;
    active?: boolean;
    password?: string;
  }): Promise<{
    ok: boolean;
    manager?: import('@/types/ktn.types').KtnOpsManagerRecord;
    managers?: import('@/types/ktn.types').KtnOpsManagerRecord[];
    message?: string;
  }> {
    return ktnRequest('/api/ktn/admin/ops-managers', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async reviewAdminApproval(payload: {
    id: string;
    decision: 'approve' | 'reject';
    amountPaid?: number;
    reviewNote?: string;
  }): Promise<{ ok: boolean; id: string; status: string; message?: string }> {
    return ktnRequest('/api/ktn/admin/approvals/review', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  // --------------------------------------------------------------------------
  // BLOG SEO & WRITER ACCOUNTS APIs
  // --------------------------------------------------------------------------
  async listPublicBlogPosts(params?: {
    category?: string;
    limit?: number;
  }): Promise<{ ok: boolean; posts: import('@/types/ktn.types').KtnBlogPost[] }> {
    const sp = new URLSearchParams();
    if (params?.category) sp.set('category', params.category);
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return ktnRequest(`/api/ktn/blog/public${qs ? `?${qs}` : ''}`);
  },

  async listBlogPosts(params?: {
    status?: string;
    category?: string;
    source?: string;
    q?: string;
  }): Promise<import('@/types/ktn.types').KtnBlogListResponse> {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.category) sp.set('category', params.category);
    if (params?.source) sp.set('source', params.source);
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return ktnRequest(`/api/ktn/blog/posts${qs ? `?${qs}` : ''}`);
  },

  async getBlogPost(id: string): Promise<{
    ok: boolean;
    post: import('@/types/ktn.types').KtnBlogPost;
  }> {
    return ktnRequest(`/api/ktn/blog/posts/${encodeURIComponent(id)}`);
  },

  async createBlogPost(
    payload: Partial<import('@/types/ktn.types').KtnBlogPost> & { title: string }
  ): Promise<{ ok: boolean; post: import('@/types/ktn.types').KtnBlogPost }> {
    return ktnRequest('/api/ktn/blog/posts', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async updateBlogPost(
    id: string,
    payload: Partial<import('@/types/ktn.types').KtnBlogPost>
  ): Promise<{ ok: boolean; post: import('@/types/ktn.types').KtnBlogPost }> {
    return ktnRequest(`/api/ktn/blog/posts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async reviewBlogPost(
    id: string,
    payload: {
      action: 'approve' | 'request_revision' | 'archive' | 'restore_draft';
      reviewNote?: string;
      featured?: boolean;
    }
  ): Promise<{ ok: boolean; post: import('@/types/ktn.types').KtnBlogPost }> {
    return ktnRequest(`/api/ktn/blog/posts/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async togglePinBlogPost(
    id: string,
    featured?: boolean
  ): Promise<{ ok: boolean; post: import('@/types/ktn.types').KtnBlogPost }> {
    return ktnRequest(`/api/ktn/blog/posts/${encodeURIComponent(id)}/pin`, {
      method: 'PATCH',
      body: JSON.stringify(typeof featured === 'boolean' ? { featured } : {})
    });
  },

  async reorderBlogPosts(orderedIds: string[]): Promise<{ ok: boolean; updatedCount: number }> {
    return ktnRequest('/api/ktn/blog/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds })
    });
  },

  async importLegacyBlogPosts(): Promise<{
    ok: boolean;
    importedCount: number;
    skippedCount: number;
    totalRemote: number;
    importedSlugs?: string[];
  }> {
    return ktnRequest('/api/ktn/blog/import-legacy', {
      method: 'POST',
      body: JSON.stringify({})
    });
  },

  async deleteBlogPost(id: string): Promise<{ ok: boolean; deletedId: string }> {
    return ktnRequest(`/api/ktn/blog/posts/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },

  async getBlogAnalytics(
    days: '7' | '30' | '90' | 'all' = '30'
  ): Promise<import('@/types/ktn.types').KtnBlogAnalyticsResponse> {
    return ktnRequest(`/api/ktn/blog/analytics?days=${encodeURIComponent(days)}`);
  },

  async getBlogAnalyticsSettings(): Promise<{
    ok: boolean;
    settings: import('@/types/ktn.types').KtnBlogAnalyticsSettings;
    canEdit: boolean;
  }> {
    return ktnRequest('/api/ktn/blog/analytics/settings');
  },

  async updateBlogAnalyticsSettings(
    payload: Partial<import('@/types/ktn.types').KtnBlogAnalyticsSettings>
  ): Promise<{
    ok: boolean;
    settings: import('@/types/ktn.types').KtnBlogAnalyticsSettings;
  }> {
    return ktnRequest('/api/ktn/blog/analytics/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async checkBlogSlug(
    slug: string,
    excludeId?: string
  ): Promise<{ ok: boolean; slug: string; available: boolean; suggestedSlug: string }> {
    const sp = new URLSearchParams({ slug });
    if (excludeId) sp.set('excludeId', excludeId);
    return ktnRequest(`/api/ktn/blog/check-slug?${sp.toString()}`);
  },

  async uploadBlogImage(
    file: File,
    altText?: string
  ): Promise<{
    fileUrl: string;
    compressed: boolean;
    originalBytes: number;
    finalBytes: number;
    width?: number;
    height?: number;
  }> {
    const comp = await compressImageIfNeeded(file, {
      minBytes: 250 * 1024,
      maxDim: 1600,
      quality: 0.84,
      preferWebp: true,
    }).catch(() => ({
      file,
      compressed: false,
      originalBytes: file.size,
      finalBytes: file.size,
      width: undefined,
      height: undefined,
    }));
    const finalFile = comp.file;
    const fileType = inferBlogClientMime(
      finalFile.name || 'blog-image.webp',
      finalFile.type,
      false
    );
    const presign = await ktnRequest<{
      ok: boolean;
      signedUrl: string;
      fileUrl: string;
      relayUrl?: string;
      signedContentType?: string;
    }>('/api/ktn/blog/upload-url', {
      method: 'POST',
      body: JSON.stringify({
        fileName: finalFile.name || 'blog-image.webp',
        fileType,
        fileSize: finalFile.size
      })
    });
    const uploadRes = await uploadBinaryWithRelayFallback({
      presign,
      body: finalFile,
      contentType: fileType
    });
    if (!uploadRes.ok) {
      throw new Error(
        uploadRes.errorMessage || 'Không thể tải ảnh lên kho lưu trữ. Vui lòng thử lại.'
      );
    }
    registerLocalUploadedMediaPreview(uploadRes.fileUrl, finalFile);
    // Ghi nhận vào Kho Ảnh trung tâm (best-effort, không chặn luồng đăng bài nếu chưa chạy SQL)
    ktnRequest('/api/ktn/blog/media', {
      method: 'POST',
      body: JSON.stringify({
        fileUrl: uploadRes.fileUrl,
        fileName: finalFile.name || 'blog-image.webp',
        altText: altText || '',
        mimeType: fileType,
        fileSize: finalFile.size,
        width: comp.width ?? null,
        height: comp.height ?? null,
      })
    }).catch(() => null);
    return {
      fileUrl: uploadRes.fileUrl,
      compressed: comp.compressed,
      originalBytes: comp.originalBytes,
      finalBytes: comp.finalBytes,
      width: comp.width,
      height: comp.height,
    };
  },

  async mirrorBlogImage(
    imageUrl: string,
    alt?: string
  ): Promise<{ ok: boolean; fileUrl: string; mimeType?: string; fileSize?: number; message?: string }> {
    return ktnRequest('/api/ktn/blog/mirror-image', {
      method: 'POST',
      body: JSON.stringify({ imageUrl, alt: alt || '' })
    });
  },

  async listBlogMedia(q?: string): Promise<{
    ok: boolean;
    media: import('@/types/ktn.types').KtnBlogMediaItem[];
  }> {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return ktnRequest(`/api/ktn/blog/media${qs}`);
  },

  async registerBlogMedia(payload: {
    fileUrl: string;
    fileName?: string;
    altText?: string;
    mimeType?: string;
    fileSize?: number;
    width?: number | null;
    height?: number | null;
  }): Promise<{ ok: boolean; item: import('@/types/ktn.types').KtnBlogMediaItem | null }> {
    return ktnRequest('/api/ktn/blog/media', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async updateBlogMedia(
    id: string,
    payload: { altText?: string; fileName?: string }
  ): Promise<{ ok: boolean; item: import('@/types/ktn.types').KtnBlogMediaItem | null }> {
    return ktnRequest(`/api/ktn/blog/media/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },

  async deleteBlogMedia(id: string): Promise<{ ok: boolean; deletedId: string }> {
    return ktnRequest(`/api/ktn/blog/media/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },

  async listTrackingLinks(postId?: string): Promise<{
    ok: boolean;
    links: import('@/types/ktn.types').KtnTrackingLink[];
  }> {
    const qs = postId ? `?postId=${encodeURIComponent(postId)}` : '';
    return ktnRequest(`/api/ktn/blog/links${qs}`);
  },

  async saveTrackingLink(payload: {
    code?: string;
    postId?: string | null;
    destinationUrl: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    refCode?: string;
    label?: string;
    ogTitle?: string;
    ogDescription?: string;
    ogImage?: string;
    active?: boolean;
    expiresAt?: string | null;
  }): Promise<{ ok: boolean; link: import('@/types/ktn.types').KtnTrackingLink }> {
    return ktnRequest('/api/ktn/blog/links', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async deleteTrackingLink(code: string): Promise<{ ok: boolean; deletedCode: string }> {
    return ktnRequest(`/api/ktn/blog/links/${encodeURIComponent(code)}`, {
      method: 'DELETE'
    });
  },

  async createQuickLinkPack(payload: {
    postId?: string;
    slug: string;
    title?: string;
    destinationUrl?: string;
    campaign?: string;
    channels?: string[];
  }): Promise<{ ok: boolean; links: import('@/types/ktn.types').KtnQuickPackLink[] }> {
    return ktnRequest('/api/ktn/blog/links/quick-pack', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async listBlogRedirects(): Promise<{
    ok: boolean;
    redirects: import('@/types/ktn.types').KtnBlogRedirectItem[];
  }> {
    return ktnRequest('/api/ktn/blog/redirects');
  },

  async saveBlogRedirect(payload: {
    oldSlug: string;
    postId: string;
  }): Promise<{ ok: boolean; oldSlug: string; postId: string }> {
    return ktnRequest('/api/ktn/blog/redirects', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async deleteBlogRedirect(oldSlug: string): Promise<{ ok: boolean; deletedOldSlug: string }> {
    return ktnRequest(`/api/ktn/blog/redirects/${encodeURIComponent(oldSlug)}`, {
      method: 'DELETE'
    });
  },

  async listBlogRevisions(postId: string): Promise<{
    ok: boolean;
    revisions: import('@/types/ktn.types').KtnBlogRevisionItem[];
  }> {
    return ktnRequest(`/api/ktn/blog/posts/${encodeURIComponent(postId)}/revisions`);
  },

  async restoreBlogRevision(
    postId: string,
    revId: string
  ): Promise<{ ok: boolean; post: import('@/types/ktn.types').KtnBlogPost }> {
    return ktnRequest(
      `/api/ktn/blog/posts/${encodeURIComponent(postId)}/revisions/${encodeURIComponent(revId)}/restore`,
      { method: 'POST', body: JSON.stringify({}) }
    );
  },

  async duplicateBlogPost(postId: string): Promise<{
    ok: boolean;
    post: import('@/types/ktn.types').KtnBlogPost;
  }> {
    return ktnRequest(`/api/ktn/blog/posts/${encodeURIComponent(postId)}/duplicate`, {
      method: 'POST',
      body: JSON.stringify({})
    });
  },

  async createBlogPreviewToken(postId: string): Promise<{
    ok: boolean;
    token: string;
    previewUrl: string;
  }> {
    return ktnRequest(`/api/ktn/blog/posts/${encodeURIComponent(postId)}/preview-token`, {
      method: 'POST',
      body: JSON.stringify({})
    });
  },

  async uploadBlogGiftFile(file: File): Promise<{ fileUrl: string; fileName: string; fileSize: number }> {
    const fileType = inferBlogClientMime(file.name || 'tai-lieu-ktn.pdf', file.type, true);
    const presign = await ktnRequest<{
      ok: boolean;
      signedUrl: string;
      fileUrl: string;
      relayUrl?: string;
      signedContentType?: string;
    }>('/api/ktn/blog/upload-url', {
      method: 'POST',
      body: JSON.stringify({
        kind: 'gift_file',
        fileName: file.name || 'tai-lieu-ktn.pdf',
        fileType,
        fileSize: file.size
      })
    });
    const uploadRes = await uploadBinaryWithRelayFallback({
      presign,
      body: file,
      contentType: fileType
    });
    if (!uploadRes.ok) {
      throw new Error(
        uploadRes.errorMessage || 'Không thể tải tệp tài liệu lên kho lưu trữ. Vui lòng thử lại.'
      );
    }
    return {
      fileUrl: uploadRes.fileUrl,
      fileName: file.name || 'tai-lieu-ktn.pdf',
      fileSize: file.size
    };
  },

  async listBlogWriters(): Promise<{
    ok: boolean;
    writers: import('@/types/ktn.types').KtnBlogWriterRecord[];
  }> {
    return ktnRequest('/api/ktn/admin/writers');
  },

  async saveBlogWriter(payload: {
    email: string;
    name: string;
    displayAuthorName?: string;
    authorTitle?: string;
    active?: boolean;
    password?: string;
  }): Promise<{
    ok: boolean;
    writers?: import('@/types/ktn.types').KtnBlogWriterRecord[];
    message?: string;
  }> {
    return ktnRequest('/api/ktn/admin/writers', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async getParentMeetingsOverview(): Promise<
    import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingOverviewResponse
  > {
    return ktnRequest('/api/ktn/parent-meetings/overview');
  },

  async saveParentMeetingSettings(
    payload: Partial<import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingSettings>
  ): Promise<{
    ok: boolean;
    settings: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingSettings;
  }> {
    return ktnRequest('/api/ktn/parent-meetings/settings', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async saveParentMeetingClassConfig(
    classCode: string,
    payload: {
      enabled?: boolean;
      milestones?: number[];
      repeatEvery?: number | null;
      repeatOffset?: number | null;
      reviewStatus?: 'pending' | 'approved';
      sendNowForCurrentMilestone?: boolean;
      className?: string;
      totalLessons?: number | null;
      currentLesson?: number;
    }
  ): Promise<{
    ok: boolean;
    summary: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingClassSummary;
    backfill?: { skippedPastCount: number; skippedCurrent: boolean; triggeredCurrent: boolean };
  }> {
    return ktnRequest(`/api/ktn/parent-meetings/classes/${encodeURIComponent(classCode.trim().toUpperCase())}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async approveParentMeetingsBulk(payload: {
    items?: Array<{
      classCode: string;
      enabled?: boolean;
      milestones?: number[];
      repeatEvery?: number | null;
      repeatOffset?: number | null;
      sendNowForCurrentMilestone?: boolean;
    }>;
    classCodes?: string[];
  }): Promise<{
    ok: boolean;
    approvedCount: number;
    results: Array<{ classCode: string; skippedPastCount: number; skippedCurrent: boolean; triggeredCurrent: boolean }>;
  }> {
    return ktnRequest('/api/ktn/parent-meetings/approve-bulk', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getMyParentMeetings(): Promise<{
    ok: boolean;
    todayYmd: string;
    classes: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingClassSummary[];
  }> {
    return ktnRequest('/api/ktn/parent-meetings/my-classes');
  },

  async getStudentActiveParentMeetings(): Promise<{
    ok: boolean;
    todayYmd: string;
    meetings: import('@/features/parent-meetings/parentMeetingUtils').StudentActiveParentMeetingItem[];
  }> {
    return ktnRequest('/api/ktn/parent-meetings/student-active');
  },

  async getClassParentMeetings(classCode: string): Promise<{
    ok: boolean;
    todayYmd: string;
    classItem?: Record<string, unknown>;
    students?: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingStudentAttendee[];
    summary: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingClassSummary;
    settings: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingSettings;
  }> {
    return ktnRequest(`/api/ktn/parent-meetings/classes/${encodeURIComponent(classCode.trim().toUpperCase())}`);
  },

  async scheduleParentMeeting(
    classCode: string,
    payload: {
      milestoneSession?: number;
      scheduledDate?: string | null;
      flexibleWeek?: boolean;
      notifyClassChat?: boolean;
    }
  ): Promise<{
    ok: boolean;
    chatNotified?: boolean;
    event: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingEvent;
    summary: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingClassSummary;
  }> {
    return ktnRequest(`/api/ktn/parent-meetings/classes/${encodeURIComponent(classCode.trim().toUpperCase())}/schedule`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async uploadParentMeetingMinutesFile(
    file: File,
    meta?: { classCode?: string; sessionNum?: number }
  ): Promise<{ fileUrl: string; fileName: string; sizeBytes: number }> {
    const fileName = file.name || `bien-ban-hop-phu-huynh-${Date.now()}.pdf`;
    const mimeType = (file.type && file.type.split(';')[0].trim()) || 'application/octet-stream';
    const sizeBytes = Number(file.size || 0);
    if (sizeBytes <= 0) {
      throw new KtnApiError({
        message: trStatic('Tệp biên bản bị rỗng (0 byte).', 'Minutes file is empty.'),
        status: 400,
        code: 'EMPTY_FILE'
      });
    }
    const cleanClass = String(meta?.classCode || 'GENERAL').trim().toUpperCase();
    const presign = await this.presignUpload({
      fileName,
      fileType: mimeType,
      fileSize: sizeBytes,
      folder: `homework-assignments/${cleanClass}/parent-meetings`,
      classCode: cleanClass,
      sessionNum: meta?.sessionNum
    });
    const uploadRes = await uploadBinaryWithRelayFallback({
      presign,
      body: file,
      contentType: mimeType
    });
    if (!uploadRes.ok) {
      throw new KtnApiError({
        message:
          uploadRes.errorMessage ||
          trStatic('Không thể tải tệp biên bản lên kho lưu trữ. Vui lòng thử lại.', 'Unable to upload minutes file.'),
        status: uploadRes.status || 502,
        code: 'MINUTES_FILE_UPLOAD_FAILED'
      });
    }
    return {
      fileUrl: uploadRes.fileUrl,
      fileName,
      sizeBytes
    };
  },

  async completeParentMeeting(
    classCode: string,
    payload: {
      milestoneSession: number;
      heldDate: string;
      proofImageUrl?: string;
      recordingUrl?: string;
      note?: string;
      requireStructuredMinutes?: boolean;
      minutesData?: Partial<import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingMinutesData>;
      mode?: 'complete' | 'edit';
    }
  ): Promise<{
    ok: boolean;
    event: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingEvent;
    summary: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingClassSummary;
  }> {
    return ktnRequest(`/api/ktn/parent-meetings/classes/${encodeURIComponent(classCode.trim().toUpperCase())}/complete`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async nudgeParentMeetingTeacher(
    classCode: string,
    payload: { milestoneSession: number; message?: string }
  ): Promise<{
    ok: boolean;
    sentCount: number;
    teacherEmails: string[];
    event: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingEvent | null;
  }> {
    return ktnRequest(`/api/ktn/parent-meetings/classes/${encodeURIComponent(classCode.trim().toUpperCase())}/nudge-teacher`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async sendParentMeetingReminderNow(
    classCode: string,
    payload: { milestoneSession: number }
  ): Promise<{
    ok: boolean;
    event: import('@/features/parent-meetings/parentMeetingUtils').ParentMeetingEvent | null;
  }> {
    return ktnRequest(`/api/ktn/parent-meetings/classes/${encodeURIComponent(classCode.trim().toUpperCase())}/send-now`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getLectures(params?: { trackId?: string }): Promise<KtnLectureListResponse> {
    const qs = new URLSearchParams();
    if (params?.trackId && params.trackId !== 'ALL') {
      qs.set('trackId', params.trackId);
    }
    const queryStr = qs.toString();
    return ktnRequest<KtnLectureListResponse>(
      `/api/ktn/lectures${queryStr ? `?${queryStr}` : ''}`
    );
  },

  async uploadLecture(payload: {
    trackId: string;
    title: string;
    lessonNumber?: number | null;
    description?: string;
    file: File;
  }): Promise<{ ok: boolean; lecture: KtnLectureDeckItem }> {
    const compressedBlob = await compressHtmlFileForUpload(payload.file);
    const form = new FormData();
    form.append('trackId', payload.trackId);
    form.append('title', payload.title.trim());
    if (payload.lessonNumber !== null && payload.lessonNumber !== undefined) {
      form.append('lessonNumber', String(payload.lessonNumber));
    }
    form.append('description', String(payload.description || '').trim());
    form.append('fileName', payload.file.name || 'lecture.html');
    form.append('file', compressedBlob, `${payload.file.name || 'lecture.html'}.bin`);
    return ktnRequest<{ ok: boolean; lecture: KtnLectureDeckItem }>('/api/ktn/lectures', {
      method: 'POST',
      body: form,
      timeoutMs: 60000
    });
  },

  async updateLecture(
    id: string,
    payload: {
      trackId?: string;
      title?: string;
      lessonNumber?: number | null;
      description?: string;
      file?: File | null;
    }
  ): Promise<{ ok: boolean; lecture: KtnLectureDeckItem }> {
    if (payload.file) {
      const compressedBlob = await compressHtmlFileForUpload(payload.file);
      const form = new FormData();
      if (payload.trackId !== undefined) form.append('trackId', payload.trackId);
      if (payload.title !== undefined) form.append('title', payload.title.trim());
      if (payload.lessonNumber !== undefined) {
        form.append('lessonNumber', payload.lessonNumber === null ? '' : String(payload.lessonNumber));
      }
      if (payload.description !== undefined) {
        form.append('description', payload.description.trim());
      }
      form.append('fileName', payload.file.name || 'lecture.html');
      form.append('file', compressedBlob, `${payload.file.name || 'lecture.html'}.bin`);
      return ktnRequest<{ ok: boolean; lecture: KtnLectureDeckItem }>(
        `/api/ktn/lectures/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: form,
          timeoutMs: 60000
        }
      );
    }
    return ktnRequest<{ ok: boolean; lecture: KtnLectureDeckItem }>(
      `/api/ktn/lectures/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          ...(payload.trackId !== undefined ? { trackId: payload.trackId } : {}),
          ...(payload.title !== undefined ? { title: payload.title.trim() } : {}),
          ...(payload.lessonNumber !== undefined ? { lessonNumber: payload.lessonNumber } : {}),
          ...(payload.description !== undefined ? { description: payload.description.trim() } : {})
        })
      }
    );
  },

  async deleteLecture(id: string): Promise<{ ok: boolean; deleted: boolean; id: string }> {
    return ktnRequest<{ ok: boolean; deleted: boolean; id: string }>(
      `/api/ktn/lectures/${encodeURIComponent(id)}`,
      {
        method: 'DELETE'
      }
    );
  },

  async launchLecture(id: string): Promise<KtnLectureLaunchResponse> {
    return ktnRequest<KtnLectureLaunchResponse>(
      `/api/ktn/lectures/${encodeURIComponent(id)}/launch`,
      {
        method: 'POST'
      }
    );
  }
};

/**
 * Compresses an HTML lecture file with gzip (`application/octet-stream`) before
 * uploading so edge WAF rules never false-positive on embedded `<script>` tags.
 * Falls back cleanly to raw bytes if CompressionStream is unavailable (e.g. jsdom).
 */
export async function compressHtmlFileForUpload(file: File): Promise<Blob> {
  const rawBuf = await file.arrayBuffer();
  try {
    if (typeof CompressionStream === 'function') {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      const writePromise = writer.write(new Uint8Array(rawBuf)).then(() => writer.close());
      const compressedBuf = await new Response(cs.readable).arrayBuffer();
      await writePromise;
      return new Blob([compressedBuf], { type: 'application/octet-stream' });
    }
  } catch {
    // Fallback to raw octet-stream bytes
  }
  return new Blob([rawBuf], { type: 'application/octet-stream' });
}

export class KtnApiClient {
  async fetchWithAuth<T>(
    path: string,
    options: RequestInit & { timeoutMs?: number } = {}
  ): Promise<T> {
    return ktnRequest<T>(path, options);
  }

  async searchAdminTeachers(
    params?: {
      q?: string;
      status?: string;
      classCode?: string;
      courseId?: string;
      limit?: number;
      offset?: number;
    },
    options?: { signal?: AbortSignal }
  ): Promise<KtnTeacherSearchResult> {
    return ktnApi.searchAdminTeachers(params, options);
  }

  async searchTeachers(
    params?: {
      q?: string;
      status?: string;
      classCode?: string;
      courseId?: string;
      limit?: number;
      offset?: number;
    },
    options?: { signal?: AbortSignal }
  ): Promise<KtnTeacherSearchResult> {
    return ktnApi.searchTeachers(params, options);
  }

  async deleteTeacher(params: {
    teacherId?: string;
    code?: string;
    email?: string;
  }): Promise<KtnTeacherDeleteResult> {
    return ktnApi.deleteTeacher(params);
  }
}

export const searchTeachers = (
  params?: {
    q?: string;
    status?: string;
    classCode?: string;
    courseId?: string;
    limit?: number;
    offset?: number;
  },
  options?: { signal?: AbortSignal }
): Promise<KtnTeacherSearchResult> => ktnApi.searchTeachers(params, options);

export const searchAdminTeachers = (
  params?: {
    q?: string;
    status?: string;
    classCode?: string;
    courseId?: string;
    limit?: number;
    offset?: number;
  },
  options?: { signal?: AbortSignal }
): Promise<KtnTeacherSearchResult> => ktnApi.searchAdminTeachers(params, options);


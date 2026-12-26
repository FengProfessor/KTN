import { isChunkLoadError } from './lazyWithRetry';

export type WatchdogClientErrorKind =
  | 'ui_crash'
  | 'chunk_load'
  | 'upload_failed'
  | 'network_timeout'
  | 'server_500'
  | 'client_error';

export interface WatchdogClientReportInput {
  kind: WatchdogClientErrorKind;
  endpoint?: string;
  method?: string;
  statusCode?: number;
  errorCode?: string;
  requestId?: string;
  rawMessage?: string;
  stack?: string;
  silentBackgroundSync?: boolean;
}

export const KTN_CLIENT_APP_VERSION = '3.14.30';
const SESSION_STORAGE_KEY = 'ktn_sll_persistent_auth_v2';
const DEDUPE_TTL_MS = 60_000;
export const ACTION_LABEL_TTL_MS = 6_000;
const recentReportMap = new Map<string, number>();
const CLIENT_NOISE_RE =
  /ResizeObserver loop|AbortError|extension:|zaloJSV2|WeixinJSBridge|__gCrWeb|__crWeb|webkit\.messageHandlers|instantSearchSDKJSBridge|Java object is gone|safari-web-extension:\/\/|messaging\/unsupported-browser|doesn't support the API'?s required to use the Firebase SDK|messaging\/permission-blocked/i;
const CLIENT_STACK_NOISE_RE =
  /chrome-extension:\/\/|moz-extension:\/\/|safari-extension:\/\/|safari-web-extension:\/\/|zaloJSV2/i;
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

export function isClientErrorNoise(rawMessage: string, rawStack = ''): boolean {
  const msg = String(rawMessage || '');
  const stk = String(rawStack || '');
  if (CLIENT_NOISE_RE.test(msg) || CLIENT_STACK_NOISE_RE.test(stk)) {
    return true;
  }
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

let lastActionLabel = '';
let lastActionAtMs = 0;
let initialized = false;

export function getActiveActionLabel(nowMs = Date.now()): string {
  if (!lastActionLabel || lastActionAtMs <= 0) return '';
  if (nowMs - lastActionAtMs > ACTION_LABEL_TTL_MS) return '';
  return lastActionLabel;
}

export function setLastClientActionForTest(label: string, atMs = Date.now()): void {
  lastActionLabel = sanitizeActionText(label);
  lastActionAtMs = lastActionLabel ? atMs : 0;
  recentReportMap.clear();
}

function isTestModeBlocked(): boolean {
  if (typeof window === 'undefined') return true;
  if (
    typeof import.meta !== 'undefined' &&
    import.meta.env?.MODE === 'test' &&
    (window as unknown as { __KTN_ENABLE_WATCHDOG_IN_TEST__?: boolean })
      .__KTN_ENABLE_WATCHDOG_IN_TEST__ !== true
  ) {
    return true;
  }
  return false;
}

function getApiBase(): string {
  const envBase = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_KTN_API_BASE : '';
  if (typeof envBase === 'string' && envBase.trim()) {
    return envBase.trim().replace(/\/$/, '');
  }
  return '';
}

export function getActiveClientScreenPath(): string {
  if (typeof window === 'undefined') return '/';
  const hash = String(window.location?.hash || '');
  if (hash.startsWith('#/')) {
    return hash.slice(1).split('?')[0] || '/';
  }
  return String(window.location?.pathname || '/').split('?')[0] || '/';
}

function sanitizeActionText(raw: string): string {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b0\d{8,10}\b/g, '[SĐT]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function readLightweightSession(): {
  role?: string;
  adminTier?: string;
  email?: string;
  token?: string;
} | null {
  if (typeof window === 'undefined') return null;
  for (const storage of [
    () => window.localStorage.getItem(SESSION_STORAGE_KEY),
    () => window.sessionStorage.getItem(SESSION_STORAGE_KEY),
  ]) {
    try {
      const raw = storage();
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        return {
          role: typeof parsed.role === 'string' ? parsed.role : undefined,
          adminTier: typeof parsed.adminTier === 'string' ? parsed.adminTier : undefined,
          email: typeof parsed.email === 'string' ? parsed.email : undefined,
          token: typeof parsed.token === 'string' ? parsed.token : undefined,
        };
      }
    } catch {
      // ignore storage read/parse error
    }
  }
  return null;
}

export function reportClientError(input: WatchdogClientReportInput): void {
  try {
    if (isTestModeBlocked()) return;
    if (input.silentBackgroundSync && Number(input.statusCode || 0) < 500) {
      return;
    }
    const screenPath = getActiveClientScreenPath();
    const endpoint = String(input.endpoint || '').slice(0, 200);
    if (
      endpoint.includes('/api/ktn/watchdog') ||
      screenPath.includes('/suc-khoe-web')
    ) {
      return;
    }

    const rawMessage = String(input.rawMessage || '').slice(0, 400);
    const rawStack = String(input.stack || '').slice(0, 800);
    if (isClientErrorNoise(rawMessage, rawStack)) {
      return;
    }

    const now = Date.now();
    const dedupeKey = `${input.kind}|${screenPath}|${endpoint}|${input.statusCode || 0}|${rawMessage.slice(0, 80)}`;
    const prevTs = recentReportMap.get(dedupeKey) || 0;
    if (now - prevTs < DEDUPE_TTL_MS) return;
    if (recentReportMap.size > 80) recentReportMap.clear();
    recentReportMap.set(dedupeKey, now);

    const session = readLightweightSession();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (
      session?.token &&
      session.token !== 'DEMO-MODE-ONLY' &&
      !session.token.startsWith('KTN-')
    ) {
      headers.Authorization = `Bearer ${session.token}`;
    }

    const freshActionLabel = input.silentBackgroundSync ? '' : getActiveActionLabel(now);

    void fetch(`${getApiBase()}/api/ktn/watchdog/ingest`, {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers,
      body: JSON.stringify({
        kind: input.kind,
        role: session?.role || 'guest',
        adminTier: session?.adminTier,
        actorEmail: session?.email || '',
        screenPath,
        endpoint,
        method: input.method || '',
        statusCode: input.statusCode || 0,
        errorCode: input.errorCode || '',
        requestId: input.requestId || '',
        appVersion: KTN_CLIENT_APP_VERSION,
        lastActionLabel: freshActionLabel,
        rawMessage,
        stack: rawStack,
      }),
    }).catch(() => {
      // silent telemetry never disturbs UX
    });
  } catch {
    // ignore telemetry failure
  }
}

export function reportClientUiCrash(error: unknown, componentStack?: string | null, scope?: string): void {
  const msg = error instanceof Error ? error.message : String(error || 'React ErrorBoundary');
  const stk = error instanceof Error && error.stack ? `${error.stack}\n${componentStack || ''}` : componentStack || '';
  const isChunk = isChunkLoadError(error);
  reportClientError({
    kind: isChunk ? 'chunk_load' : 'ui_crash',
    errorCode: isChunk
      ? 'CHUNK_LOAD_ERROR'
      : scope
        ? `UI_CRASH_${scope.toUpperCase()}`
        : 'UI_CRASH',
    rawMessage: msg,
    stack: stk,
  });
}

export function reportClientApiError(opts: {
  path: string;
  method?: string;
  status?: number;
  code?: string;
  requestId?: string;
  message?: string;
  isNetworkError?: boolean;
  silentBackgroundSync?: boolean;
}): void {
  const method = String(opts.method || 'GET').toUpperCase();
  const status = Number(opts.status || 0);
  const path = String(opts.path || '');
  if (path.includes('/api/ktn/watchdog')) return;

  if (status >= 500) {
    reportClientError({
      kind: 'server_500',
      endpoint: path,
      method,
      statusCode: status,
      errorCode: opts.code || `HTTP_${status}`,
      requestId: opts.requestId,
      rawMessage: opts.message,
      silentBackgroundSync: opts.silentBackgroundSync,
    });
    return;
  }

  if (opts.silentBackgroundSync) {
    return;
  }

  const isWriteMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  if (opts.isNetworkError && isWriteMethod) {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    reportClientError({
      kind: 'network_timeout',
      endpoint: path,
      method,
      statusCode: 0,
      errorCode: opts.code || 'NETWORK_ERROR',
      rawMessage: opts.message,
    });
  }
}

export function initClientErrorReporter(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  if (typeof document !== 'undefined') {
    document.addEventListener(
      'click',
      (ev) => {
        try {
          const target = ev.target as HTMLElement | null;
          if (!target || typeof target.closest !== 'function') return;
          const actionable = target.closest('button, a, [role="button"]');
          if (!actionable) return;
          if ((actionable as HTMLInputElement).type === 'password') return;
          if (actionable.getAttribute('data-watchdog-ignore-action') === '1') return;
          const label = actionable.getAttribute('aria-label') || actionable.textContent || '';
          const clean = sanitizeActionText(label);
          if (clean) {
            lastActionLabel = clean;
            lastActionAtMs = Date.now();
          }
        } catch {
          // ignore
        }
      },
      { capture: true, passive: true }
    );
  }

  window.addEventListener('error', (ev) => {
    const err = ev?.error;
    const msg = ev?.message || (err instanceof Error ? err.message : '');
    if (!msg) return;
    reportClientError({
      kind: isChunkLoadError(err || msg) ? 'chunk_load' : 'client_error',
      errorCode: isChunkLoadError(err || msg) ? 'CHUNK_LOAD_ERROR' : 'WINDOW_ERROR',
      rawMessage: msg,
      stack: err instanceof Error ? err.stack : `${ev?.filename || ''}:${ev?.lineno || 0}`,
    });
  });

  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev?.reason;
    const reasonObj = reason && typeof reason === 'object' ? (reason as Record<string, unknown>) : null;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reasonObj?.message === 'string'
          ? `${reasonObj.message}${typeof reasonObj.code === 'string' ? ` (${reasonObj.code})` : ''}`
          : String(reason || '');
    if (!msg) return;
    const stack =
      reason instanceof Error
        ? reason.stack || ''
        : typeof reasonObj?.stack === 'string'
          ? reasonObj.stack
          : '';
    reportClientError({
      kind: isChunkLoadError(reason || msg) ? 'chunk_load' : 'client_error',
      errorCode: isChunkLoadError(reason || msg) ? 'CHUNK_LOAD_ERROR' : 'UNHANDLED_REJECTION',
      rawMessage: msg,
      stack,
    });
  });

  window.addEventListener('vite:preloadError', (ev) => {
    const payload = (ev as Event & { payload?: unknown })?.payload;
    const detail =
      payload instanceof Error
        ? payload.message
        : typeof payload === 'string'
          ? payload
          : '';
    reportClientError({
      kind: 'chunk_load',
      errorCode: 'VITE_PRELOAD_ERROR',
      rawMessage: detail
        ? `Failed to preload dynamic script chunk: ${detail}`.slice(0, 350)
        : 'Failed to preload dynamic script chunk',
    });
  });
}

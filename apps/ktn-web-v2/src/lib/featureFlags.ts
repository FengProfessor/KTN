const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const LIVE_HOST_SUFFIXES = ['khongtunhi.com', '.vercel.app', '.workers.dev'];

/**
 * Returns true when running on a local loopback or *.local host.
 */
export function isLocalHostname(hostname: string): boolean {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return false;
  return LOCAL_HOSTNAMES.has(host) || host.endsWith('.local');
}

function isKnownLiveHostname(hostname: string): boolean {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return false;
  return LIVE_HOST_SUFFIXES.some((suffix) =>
    suffix.startsWith('.') ? host.endsWith(suffix) : host === suffix || host.endsWith(`.${suffix}`)
  );
}

/**
 * Gates the "Ngọn Đèn Thiên Thư 3D" pilot to local/dev testing until
 * explicitly enabled for production via VITE_ENABLE_THIEN_THU=true.
 */
export function isThienThuEnabled(options?: {
  hostname?: string;
  isDev?: boolean;
  envFlag?: string;
}): boolean {
  const rawEnv =
    options?.envFlag ??
    (typeof import.meta !== 'undefined' ? (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ENABLE_THIEN_THU : undefined);
  if (String(rawEnv || '').trim().toLowerCase() === 'true') {
    return true;
  }

  const host =
    options?.hostname ??
    (typeof window !== 'undefined' && window.location ? window.location.hostname : '');
  const isDev =
    options?.isDev ??
    Boolean(typeof import.meta !== 'undefined' && (import.meta as { env?: { DEV?: boolean } }).env?.DEV);

  if (isDev) {
    // Allow local dev & LAN device testing (e.g., 192.168.x.x), never known live hosts.
    return !isKnownLiveHostname(host);
  }

  return isLocalHostname(host);
}

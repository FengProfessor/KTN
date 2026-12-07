const fs = require('fs');
const path = require('path');

const DEFAULT_BASE_ORIGIN = 'https://khongtunhi.com';
const DEFAULT_PORTAL_PATH = '/custom-page/so-lien-lac-test';
const MAX_SEEN_PER_EMAIL = 500;
const MAX_NOTIFY_PER_POLL = 3;

function resolveTargetUrl(actionUrl, baseOrigin = DEFAULT_BASE_ORIGIN) {
  const origin = String(baseOrigin || DEFAULT_BASE_ORIGIN).replace(/\/+$/, '');
  const portalBase = `${origin}${DEFAULT_PORTAL_PATH}`;
  const raw = String(actionUrl || '').trim();
  if (!raw) {
    return `${portalBase}#/notifications`;
  }

  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      const baseHost = new URL(origin).hostname.toLowerCase();
      const targetHost = parsed.hostname.toLowerCase();
      const isSameBrand =
        targetHost === baseHost ||
        targetHost === `www.${baseHost}` ||
        `www.${targetHost}` === baseHost;
      if (!isSameBrand) {
        return raw;
      }
      if (parsed.pathname === DEFAULT_PORTAL_PATH) {
        return `${origin}${parsed.pathname}${parsed.search}${parsed.hash || '#/notifications'}`;
      }
      const route = (parsed.pathname || '/') + (parsed.search || '') + (parsed.hash || '');
      if (parsed.hash && parsed.hash.startsWith('#/')) {
        return `${portalBase}${parsed.hash}`;
      }
      return `${portalBase}#${route.startsWith('/') ? route : `/${route}`}`;
    } catch {
      return `${portalBase}#/notifications`;
    }
  }

  if (raw.startsWith('#')) {
    const hashRoute = raw.slice(1).startsWith('/') ? raw : `#/${raw.slice(1)}`;
    return `${portalBase}${hashRoute}`;
  }

  if (raw.startsWith(DEFAULT_PORTAL_PATH)) {
    const rest = raw.slice(DEFAULT_PORTAL_PATH.length);
    if (!rest) return `${portalBase}#/notifications`;
    if (rest.startsWith('#')) return `${portalBase}${rest}`;
    return `${portalBase}#${rest.startsWith('/') ? rest : `/${rest}`}`;
  }

  const normalizedRoute = raw.startsWith('/') ? raw : `/${raw}`;
  return `${portalBase}#${normalizedRoute}`;
}

class KtnNotificationPoller {
  constructor(options = {}) {
    this.apiBase = String(options.apiBase || DEFAULT_BASE_ORIGIN).replace(/\/+$/, '');
    this.stateFilePath = options.stateFilePath ? String(options.stateFilePath) : '';
    this.pollIntervalMs = Number(options.pollIntervalMs) > 0 ? Number(options.pollIntervalMs) : 10000;
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.onNotify = typeof options.onNotify === 'function' ? options.onNotify : () => {};
    this.onUnreadCountChange =
      typeof options.onUnreadCountChange === 'function' ? options.onUnreadCountChange : () => {};

    this.credentials = { email: '', token: '', cookieHeader: '' };
    this.seenByEmail = {};
    this.initializedEmails = new Set();
    this.isPolling = false;
    this.timer = null;
    this.consecutiveUnauthorized = 0;
    this.authPausedUntil = 0;

    this._loadState();
  }

  _loadState() {
    if (!this.stateFilePath) return;
    try {
      if (!fs.existsSync(this.stateFilePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.stateFilePath, 'utf8'));
      if (parsed && parsed.seenByEmail && typeof parsed.seenByEmail === 'object') {
        for (const [em, ids] of Object.entries(parsed.seenByEmail)) {
          if (Array.isArray(ids)) {
            this.seenByEmail[String(em).toLowerCase()] = ids
              .map((id) => String(id || '').trim())
              .filter(Boolean)
              .slice(-MAX_SEEN_PER_EMAIL);
          }
        }
      }
    } catch {
      this.seenByEmail = {};
    }
  }

  _saveState() {
    if (!this.stateFilePath) return;
    try {
      fs.mkdirSync(path.dirname(this.stateFilePath), { recursive: true });
      fs.writeFileSync(
        this.stateFilePath,
        JSON.stringify({ seenByEmail: this.seenByEmail }, null, 2),
        'utf8'
      );
    } catch {
      // Ignore disk write failure on non-writable paths
    }
  }

  setCredentials(next = {}) {
    const email = String(next.email || '').trim().toLowerCase();
    const token = String(next.token || '').trim();
    const cookieHeader = String(next.cookieHeader || '').trim();

    this.consecutiveUnauthorized = 0;
    this.authPausedUntil = 0;

    if (!email && !token && !cookieHeader) {
      this.credentials = { email: '', token: '', cookieHeader: '' };
      this.onUnreadCountChange(0);
      return;
    }

    this.credentials = { email, token, cookieHeader };
  }

  hasCredentials() {
    return Boolean(this.credentials.token || this.credentials.cookieHeader);
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.pollNow().catch(() => null);
    }, this.pollIntervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async pollNow() {
    if (this.isPolling) {
      return { ok: false, skipped: true, reason: 'ALREADY_POLLING' };
    }
    if (!this.hasCredentials()) {
      return { ok: false, skipped: true, reason: 'NO_CREDENTIALS' };
    }
    if (this.authPausedUntil > Date.now()) {
      return { ok: false, skipped: true, reason: 'AUTH_BACKOFF', retryAt: this.authPausedUntil };
    }
    if (typeof this.fetchImpl !== 'function') {
      return { ok: false, skipped: true, reason: 'NO_FETCH' };
    }

    this.isPolling = true;
    try {
      const headers = { Accept: 'application/json' };
      if (
        this.credentials.token &&
        this.credentials.token !== 'DEMO-MODE-ONLY' &&
        !this.credentials.token.startsWith('KTN-')
      ) {
        headers.Authorization = `Bearer ${this.credentials.token}`;
      }
      if (this.credentials.cookieHeader) {
        headers.Cookie = this.credentials.cookieHeader;
      }

      const res = await this.fetchImpl(`${this.apiBase}/api/ktn/notifications?limit=25`, {
        method: 'GET',
        headers
      });

      if (!res || res.status === 401 || res.status === 403) {
        this.consecutiveUnauthorized += 1;
        if (this.consecutiveUnauthorized >= 2) {
          this.authPausedUntil = Date.now() + 10 * 60 * 1000;
        }
        this.onUnreadCountChange(0);
        return {
          ok: false,
          status: res ? res.status : 0,
          unauthorized: true,
          backedOff: this.authPausedUntil > Date.now()
        };
      }

      if (!res.ok) {
        return { ok: false, status: res.status };
      }

      this.consecutiveUnauthorized = 0;
      this.authPausedUntil = 0;

      const data = await res.json().catch(() => null);
      const list = Array.isArray(data?.notifications) ? data.notifications : [];
      const unreadCount =
        typeof data?.unreadCount === 'number'
          ? data.unreadCount
          : list.filter((item) => item && !item.read).length;

      const accountKey = this.credentials.email || '_session';
      const hadPersistedState = Object.prototype.hasOwnProperty.call(this.seenByEmail, accountKey);
      const isFirstSeed = !this.initializedEmails.has(accountKey) && !hadPersistedState;

      if (isFirstSeed) {
        const seeded = [];
        for (const item of list) {
          const id = String(item?.id || '').trim();
          if (id && !seeded.includes(id)) seeded.push(id);
        }
        this.seenByEmail[accountKey] = seeded.slice(-MAX_SEEN_PER_EMAIL);
        this.initializedEmails.add(accountKey);
        this._saveState();
        this.onUnreadCountChange(unreadCount);
        return { ok: true, seeded: true, notified: 0, unreadCount };
      }

      this.initializedEmails.add(accountKey);
      const seenList = Array.isArray(this.seenByEmail[accountKey]) ? this.seenByEmail[accountKey] : [];
      const seenSet = new Set(seenList);

      const unseenUnread = list
        .filter((item) => {
          const id = String(item?.id || '').trim();
          return Boolean(id && !item.read && !seenSet.has(id));
        })
        .sort((a, b) => {
          const ta = Date.parse(a?.createdAt || a?.created_at || '') || 0;
          const tb = Date.parse(b?.createdAt || b?.created_at || '') || 0;
          return ta - tb;
        });

      for (const item of unseenUnread) {
        const id = String(item.id).trim();
        if (!seenSet.has(id)) {
          seenSet.add(id);
          seenList.push(id);
        }
      }

      if (unseenUnread.length > 0) {
        this.seenByEmail[accountKey] = seenList.slice(-MAX_SEEN_PER_EMAIL);
        this._saveState();
      }

      const toEmit =
        unseenUnread.length > MAX_NOTIFY_PER_POLL
          ? unseenUnread.slice(-MAX_NOTIFY_PER_POLL)
          : unseenUnread;

      for (const item of toEmit) {
        this.onNotify({
          id: String(item.id).trim(),
          type: String(item.type || item.eventType || 'notification').trim(),
          title: String(item.title || 'Thông báo mới').trim(),
          body: String(item.body || item.message || 'Chạm để xem chi tiết.').trim(),
          actionUrl: resolveTargetUrl(item.actionUrl || item.action_url || item.url, this.apiBase)
        });
      }

      this.onUnreadCountChange(unreadCount);
      return { ok: true, seeded: false, notified: toEmit.length, unreadCount };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      this.isPolling = false;
    }
  }
}

module.exports = {
  DEFAULT_BASE_ORIGIN,
  DEFAULT_PORTAL_PATH,
  KtnNotificationPoller,
  resolveTargetUrl
};

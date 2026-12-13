export type AppLanguage = 'vi' | 'en';

export const APP_LANGUAGE_STORAGE_KEY = 'ktn_app_lang';
export const APP_LANGUAGE_COOKIE_KEY = 'ktn_lang';

const DOCUMENT_TITLE_BY_LANG: Record<AppLanguage, string> = {
  vi: 'Học Viện Khổng Tử Nhí — Cổng Học Tập & Sổ Liên Lạc',
  en: 'Little Kongzi Academy — Student Portal & Study Hub',
};

function normalizeLanguage(raw: string | null | undefined): AppLanguage | null {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'en' || val === 'vi') return val;
  return null;
}

function readLanguageFromUrl(): AppLanguage | null {
  if (typeof window === 'undefined' || !window.location) return null;
  try {
    if (window.location.search) {
      const fromSearch = normalizeLanguage(new URLSearchParams(window.location.search).get('lang'));
      if (fromSearch) return fromSearch;
    }
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      const fromHash = normalizeLanguage(new URLSearchParams(hash.slice(qIdx + 1)).get('lang'));
      if (fromHash) return fromHash;
    }
  } catch {
    // Ignore URL parsing errors
  }
  return null;
}

function readLanguageCookie(): AppLanguage | null {
  if (typeof document === 'undefined' || typeof document.cookie !== 'string') return null;
  try {
    const parts = document.cookie.split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx < 0) continue;
      const name = part.slice(0, idx).trim();
      if (name === APP_LANGUAGE_COOKIE_KEY) {
        const val = normalizeLanguage(decodeURIComponent(part.slice(idx + 1).trim()));
        if (val) return val;
      }
    }
  } catch {
    // Ignore cookie read errors
  }
  return null;
}

function writeLanguageStorage(lang: AppLanguage): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage errors
  }
}

function writeLanguageCookie(lang: AppLanguage): void {
  try {
    if (typeof document !== 'undefined') {
      document.cookie = `${APP_LANGUAGE_COOKIE_KEY}=${lang}; path=/; max-age=31536000; SameSite=Lax`;
    }
  } catch {
    // Ignore cookie write errors
  }
}

export function syncDocumentTitle(lang: AppLanguage): void {
  if (typeof document !== 'undefined') {
    document.title = DOCUMENT_TITLE_BY_LANG[lang] || DOCUMENT_TITLE_BY_LANG.vi;
  }
}

export function syncDocumentLang(lang: AppLanguage): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = lang;
  }
  syncDocumentTitle(lang);
}

export function readInitialLanguage(): AppLanguage {
  let lang: AppLanguage = 'vi';
  const fromUrl = readLanguageFromUrl();
  if (fromUrl) {
    lang = fromUrl;
    writeLanguageStorage(lang);
    writeLanguageCookie(lang);
    syncDocumentLang(lang);
    return lang;
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const fromStorage = normalizeLanguage(window.localStorage.getItem(APP_LANGUAGE_STORAGE_KEY));
      if (fromStorage) {
        syncDocumentLang(fromStorage);
        return fromStorage;
      }
    }
  } catch {
    // Ignore storage errors
  }

  const fromCookie = readLanguageCookie();
  if (fromCookie) {
    lang = fromCookie;
  }

  syncDocumentLang(lang);
  return lang;
}

export function persistLanguage(lang: AppLanguage): void {
  writeLanguageStorage(lang);
  writeLanguageCookie(lang);
  syncDocumentLang(lang);
}

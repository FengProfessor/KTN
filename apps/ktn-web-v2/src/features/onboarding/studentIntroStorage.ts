import type { KtnUserSession } from '@/types/ktn.types';
import type { AppLanguage } from '@/i18n/langStorage';

export type StudentIntroVariant = 'desktop' | 'mobile';

export interface StudentIntroWatchStatus {
  version: number;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  preferredVariant?: StudentIntroVariant;
}

export type WatchSegment = [number, number];

export const STUDENT_INTRO_VERSION = 1;
export const STUDENT_INTRO_STORAGE_PREFIX = `ktn_student_intro_v${STUDENT_INTRO_VERSION}`;
export const STUDENT_INTRO_COMPLETION_RATIO = 0.9;
export const STUDENT_INTRO_ENDED_MIN_RATIO = 0.85;
export const STUDENT_INTRO_MAX_DELTA_SEC = 2.5;
export const STUDENT_INTRO_SEEK_TOLERANCE_SEC = 1.5;

const DEFAULT_VENDOR_ID = '3529cd2b-7af6-4fda-887c-392a79393d6a';
const CDN_BASE_URL = 'https://d21acfi38wn3iy.cloudfront.net';

const DEFAULT_STATUS: StudentIntroWatchStatus = {
  version: STUDENT_INTRO_VERSION,
  acknowledged: false,
  acknowledgedAt: null,
};

const inMemoryIntroStatus = new Map<string, StudentIntroWatchStatus>();

function parseIntroStatus(raw: string | null): StudentIntroWatchStatus | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StudentIntroWatchStatus>;
    const preferredVariant =
      parsed.preferredVariant === 'desktop' || parsed.preferredVariant === 'mobile'
        ? parsed.preferredVariant
        : undefined;
    return {
      version: STUDENT_INTRO_VERSION,
      acknowledged: Boolean(parsed.acknowledged) && parsed.version === STUDENT_INTRO_VERSION,
      acknowledgedAt: typeof parsed.acknowledgedAt === 'string' ? parsed.acknowledgedAt : null,
      preferredVariant,
    };
  } catch {
    return null;
  }
}

/** Build a stable per-student storage key for intro acknowledgment. */
export function getStudentIntroStorageKey(user?: KtnUserSession | null): string {
  const email = String(user?.email || '').trim().toLowerCase();
  const code = String(user?.code || '').trim().toLowerCase();
  const id = String(user?.id || '').trim().toLowerCase();
  const suffix = email || code || id || 'guest';
  return `${STUDENT_INTRO_STORAGE_PREFIX}:${suffix}`;
}

/** Load whether the student already acknowledged the current intro video version. */
export function loadStudentIntroStatus(user?: KtnUserSession | null): StudentIntroWatchStatus {
  const key = getStudentIntroStorageKey(user);
  const mem = inMemoryIntroStatus.get(key);
  if (typeof window === 'undefined') {
    return mem ? { ...mem } : { ...DEFAULT_STATUS };
  }
  let localReadable = false;
  let sessionReadable = false;
  try {
    const rawLocal = window.localStorage.getItem(key);
    localReadable = true;
    const parsed = parseIntroStatus(rawLocal);
    if (parsed) {
      inMemoryIntroStatus.set(key, parsed);
      return parsed;
    }
  } catch {
    // localStorage blocked or unavailable; fall through to sessionStorage / memory
  }
  try {
    const rawSession = window.sessionStorage.getItem(key);
    sessionReadable = true;
    const parsed = parseIntroStatus(rawSession);
    if (parsed) {
      inMemoryIntroStatus.set(key, parsed);
      return parsed;
    }
  } catch {
    // sessionStorage blocked or unavailable; fall through to memory
  }
  if (localReadable || sessionReadable) {
    inMemoryIntroStatus.delete(key);
    return { ...DEFAULT_STATUS };
  }
  return mem ? { ...mem } : { ...DEFAULT_STATUS };
}

/** Persist that the student finished and confirmed "Đã hiểu, không hiển thị lại nữa". */
export function saveStudentIntroAcknowledged(
  user: KtnUserSession | null | undefined,
  preferredVariant?: StudentIntroVariant
): StudentIntroWatchStatus {
  const key = getStudentIntroStorageKey(user);
  const nextStatus: StudentIntroWatchStatus = {
    version: STUDENT_INTRO_VERSION,
    acknowledged: true,
    acknowledgedAt: new Date().toISOString(),
    preferredVariant,
  };
  inMemoryIntroStatus.set(key, nextStatus);
  if (typeof window === 'undefined') {
    return nextStatus;
  }
  const serialized = JSON.stringify(nextStatus);
  try {
    window.localStorage.setItem(key, serialized);
  } catch {
    // Ignore localStorage quota or private-mode restrictions
  }
  try {
    window.sessionStorage.setItem(key, serialized);
  } catch {
    // Ignore sessionStorage quota or private-mode restrictions
  }
  return nextStatus;
}

/** Pick default video orientation from viewport width. */
export function detectPreferredIntroVariant(): StudentIntroVariant {
  if (typeof window === 'undefined') return 'desktop';
  try {
    if (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches) {
      return 'mobile';
    }
    if (window.innerWidth > 0 && window.innerWidth < 768) {
      return 'mobile';
    }
  } catch {
    // Fall back to desktop preset
  }
  return 'desktop';
}

/** Resolve ordered playback URLs (custom override -> local /videos or CloudFront CDN fallback by language). */
export function resolveStudentIntroVideoSources(
  variant: StudentIntroVariant,
  lang: AppLanguage = 'vi'
): string[] {
  const urls: string[] = [];
  const isEn = lang === 'en';
  const win =
    typeof window !== 'undefined'
      ? (window as unknown as {
          __KTN_STUDENT_INTRO_DESKTOP_URL__?: string;
          __KTN_STUDENT_INTRO_MOBILE_URL__?: string;
          __KTN_STUDENT_INTRO_DESKTOP_EN_URL__?: string;
          __KTN_STUDENT_INTRO_MOBILE_EN_URL__?: string;
        })
      : undefined;

  const customWinUrl = isEn
    ? variant === 'mobile'
      ? win?.__KTN_STUDENT_INTRO_MOBILE_EN_URL__
      : win?.__KTN_STUDENT_INTRO_DESKTOP_EN_URL__
    : variant === 'mobile'
      ? win?.__KTN_STUDENT_INTRO_MOBILE_URL__
      : win?.__KTN_STUDENT_INTRO_DESKTOP_URL__;
  if (typeof customWinUrl === 'string' && customWinUrl.trim()) {
    urls.push(customWinUrl.trim());
  }

  const envUrl = isEn
    ? variant === 'mobile'
      ? import.meta.env.VITE_STUDENT_INTRO_MOBILE_EN_URL
      : import.meta.env.VITE_STUDENT_INTRO_DESKTOP_EN_URL
    : variant === 'mobile'
      ? import.meta.env.VITE_STUDENT_INTRO_MOBILE_URL
      : import.meta.env.VITE_STUDENT_INTRO_DESKTOP_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    urls.push(envUrl.trim());
  }

  const suffix = isEn ? '-en' : '';
  const localPath = `/videos/student-intro-${variant}${suffix}.mp4`;
  const cdnUrl = `${CDN_BASE_URL}/resource/documents/${DEFAULT_VENDOR_ID}/ktn-intro-videos/student-intro-${variant}${suffix}.mp4`;

  const host = typeof window !== 'undefined' ? String(window.location?.hostname || '').toLowerCase() : '';
  const isLocalHost = !host || host === 'localhost' || host === '127.0.0.1';
  if (!isLocalHost) {
    urls.push(cdnUrl, localPath);
  } else {
    urls.push(localPath, cdnUrl);
  }
  return Array.from(new Set(urls));
}

/** Merge a newly watched `[startSec, endSec]` interval into sorted disjoint watched segments. */
export function mergeWatchSegment(
  segments: WatchSegment[],
  rawStart: number,
  rawEnd: number
): WatchSegment[] {
  const start = Math.max(0, Math.min(rawStart, rawEnd));
  const end = Math.max(start, rawEnd);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return segments;
  }

  const sorted = [...segments, [start, end] as WatchSegment].sort((a, b) => a[0] - b[0]);
  const merged: WatchSegment[] = [];
  for (const [segStart, segEnd] of sorted) {
    const last = merged[merged.length - 1];
    if (!last || segStart > last[1] + 0.05) {
      merged.push([segStart, segEnd]);
    } else {
      last[1] = Math.max(last[1], segEnd);
    }
  }
  return merged;
}

/** Compute total unique seconds watched across disjoint intervals. */
export function sumWatchedSeconds(segments: WatchSegment[], durationSec?: number): number {
  const total = segments.reduce((acc, [s, e]) => acc + Math.max(0, e - s), 0);
  if (durationSec && durationSec > 0) {
    return Math.min(durationSec, total);
  }
  return total;
}

/** Return progress ratio between 0 and 1. */
export function computeIntroWatchProgress(
  segments: WatchSegment[],
  durationSec: number,
  hasEnded = false
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  const covered = sumWatchedSeconds(segments, durationSec);
  const ratio = covered / durationSec;
  if (hasEnded && ratio >= STUDENT_INTRO_ENDED_MIN_RATIO) {
    return 1;
  }
  return Math.min(1, ratio / STUDENT_INTRO_COMPLETION_RATIO);
}

/** Determine if the student has watched enough of the video for mandatory confirmation unlock. */
export function isIntroWatchComplete(
  segments: WatchSegment[],
  durationSec: number,
  hasEnded = false
): boolean {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return false;
  const coveredRatio = sumWatchedSeconds(segments, durationSec) / durationSec;
  if (hasEnded && coveredRatio >= STUDENT_INTRO_ENDED_MIN_RATIO) {
    return true;
  }
  return coveredRatio >= STUDENT_INTRO_COMPLETION_RATIO;
}

import type { KtnUserSession } from '@/types/ktn.types';
import type { FlashcardItem, FlashcardLevelId } from '../data/types';

export type FlashcardFilter = 'all' | 'due' | 'relearn' | 'mastered';

export interface CardProgress {
  box: number;
  dueAt: number;
  lastReviewedDay: string;
  needsRelearn: boolean;
  correctCount: number;
  forgotCount: number;
}

export interface FlashcardsUserPrefs {
  autoAudio: boolean;
  reverseMode: boolean;
  soundEffects: boolean;
}

export interface FlashcardsUserStore {
  lastLevel: FlashcardLevelId | null;
  progress: Record<string, CardProgress>;
  prefs: FlashcardsUserPrefs;
}

export interface LevelProgressStats {
  total: number;
  due: number;
  relearn: number;
  mastered: number;
  percentMastered: number;
}

export const SRS_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;
const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * 3_600_000;
const VALID_LEVELS = new Set<FlashcardLevelId>(['lo1', 'lo2', 'lo3', 'lo4', 'lo5', 'lo6', 'lo7']);

const DEFAULT_PREFS: FlashcardsUserPrefs = {
  autoAudio: false,
  reverseMode: false,
  soundEffects: true,
};

type UserLike = Partial<KtnUserSession> & { class_code?: string | null };

export function getFlashcardsStorageKey(user: UserLike | null | undefined): string {
  const rawIdentity =
    String(user?.email || '').trim() ||
    String(user?.code || '').trim() ||
    String(user?.id || '').trim() ||
    'guest';
  return `ktn_flashcards_v2:${rawIdentity.toLowerCase()}`;
}

export function createEmptyFlashcardsStore(): FlashcardsUserStore {
  return {
    lastLevel: null,
    progress: {},
    prefs: { ...DEFAULT_PREFS },
  };
}

function sanitizeCardProgress(raw: unknown): CardProgress | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const box = typeof r.box === 'number' && Number.isFinite(r.box) ? Math.max(0, Math.min(5, Math.floor(r.box))) : 0;
  const dueAt = typeof r.dueAt === 'number' && Number.isFinite(r.dueAt) ? r.dueAt : 0;
  const lastReviewedDay = typeof r.lastReviewedDay === 'string' ? r.lastReviewedDay : '';
  const needsRelearn = Boolean(r.needsRelearn);
  const correctCount =
    typeof r.correctCount === 'number' && Number.isFinite(r.correctCount)
      ? Math.max(0, Math.floor(r.correctCount))
      : 0;
  const forgotCount =
    typeof r.forgotCount === 'number' && Number.isFinite(r.forgotCount)
      ? Math.max(0, Math.floor(r.forgotCount))
      : 0;
  return {
    box,
    dueAt,
    lastReviewedDay,
    needsRelearn,
    correctCount,
    forgotCount,
  };
}

export function loadFlashcardsStore(user: UserLike | null | undefined): FlashcardsUserStore {
  if (typeof window === 'undefined') return createEmptyFlashcardsStore();
  try {
    const raw = window.localStorage.getItem(getFlashcardsStorageKey(user));
    if (!raw) return createEmptyFlashcardsStore();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return createEmptyFlashcardsStore();

    const lastLevel =
      typeof parsed.lastLevel === 'string' && VALID_LEVELS.has(parsed.lastLevel as FlashcardLevelId)
        ? (parsed.lastLevel as FlashcardLevelId)
        : null;

    const progress: Record<string, CardProgress> = {};
    if (parsed.progress && typeof parsed.progress === 'object') {
      for (const [k, v] of Object.entries(parsed.progress as Record<string, unknown>)) {
        const cleaned = sanitizeCardProgress(v);
        if (cleaned && k) {
          progress[k] = cleaned;
        }
      }
    }

    const rawPrefs = (parsed.prefs && typeof parsed.prefs === 'object'
      ? parsed.prefs
      : {}) as Record<string, unknown>;

    return {
      lastLevel,
      progress,
      prefs: {
        autoAudio: typeof rawPrefs.autoAudio === 'boolean' ? rawPrefs.autoAudio : DEFAULT_PREFS.autoAudio,
        reverseMode:
          typeof rawPrefs.reverseMode === 'boolean' ? rawPrefs.reverseMode : DEFAULT_PREFS.reverseMode,
        soundEffects:
          typeof rawPrefs.soundEffects === 'boolean' ? rawPrefs.soundEffects : DEFAULT_PREFS.soundEffects,
      },
    };
  } catch {
    return createEmptyFlashcardsStore();
  }
}

export function saveFlashcardsStore(
  user: UserLike | null | undefined,
  store: FlashcardsUserStore
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(getFlashcardsStorageKey(user), JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

function matchLevelFromText(text: unknown): FlashcardLevelId | null {
  const s = String(text || '').trim();
  if (!s) return null;
  const match = s.match(/(?:^|[^a-z0-9\u00C0-\u024F\u1E00-\u1EFF])(?:lộ|lo)\s*([1-7])(?![0-9])/i);
  if (!match) return null;
  const candidate = `lo${match[1]}` as FlashcardLevelId;
  return VALID_LEVELS.has(candidate) ? candidate : null;
}

export function inferDefaultLevelFromUser(user: UserLike | null | undefined): FlashcardLevelId {
  if (!user) return 'lo1';

  const directMatch =
    matchLevelFromText(user.classCode) || matchLevelFromText(user.class_code);
  if (directMatch) return directMatch;

  if (Array.isArray(user.enrolledClasses)) {
    for (const cls of user.enrolledClasses) {
      const m = matchLevelFromText(cls);
      if (m) return m;
    }
  }

  if (Array.isArray(user.onlineCourses)) {
    for (const course of user.onlineCourses) {
      const m =
        matchLevelFromText(course?.code) ||
        matchLevelFromText(course?.shortTitle) ||
        matchLevelFromText(course?.title);
      if (m) return m;
    }
  }

  return 'lo1';
}

export function getLocalDayKey(now = Date.now()): string {
  const vnDate = new Date(now + VN_OFFSET_MS);
  const y = vnDate.getUTCFullYear();
  const m = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isCardMastered(progress: CardProgress | undefined, now = Date.now()): boolean {
  return Boolean(progress && !progress.needsRelearn && progress.box >= 1 && progress.dueAt > now);
}

export function isCardDue(progress: CardProgress | undefined, now = Date.now()): boolean {
  return !progress || progress.needsRelearn || progress.box === 0 || progress.dueAt <= now;
}

export function markCardRemembered(
  progressMap: Record<string, CardProgress>,
  cardKey: string,
  now = Date.now()
): Record<string, CardProgress> {
  const today = getLocalDayKey(now);
  const prev = progressMap[cardKey];

  // Prevent spam-clicking "Nhớ rồi" multiple times in a single day to inflate box/interval
  if (prev && prev.lastReviewedDay === today && prev.box >= 1 && !prev.needsRelearn) {
    return progressMap;
  }

  const nextBox = Math.min(SRS_INTERVAL_DAYS.length, Math.max(1, (prev?.box || 0) + 1));
  const intervalDays = SRS_INTERVAL_DAYS[nextBox - 1];
  const dueAt =
    intervalDays >= 1
      ? Math.floor((now + VN_OFFSET_MS) / DAY_MS + intervalDays) * DAY_MS - VN_OFFSET_MS
      : now + intervalDays * DAY_MS;

  return {
    ...progressMap,
    [cardKey]: {
      box: nextBox,
      dueAt,
      lastReviewedDay: today,
      needsRelearn: false,
      correctCount: (prev?.correctCount || 0) + 1,
      forgotCount: prev?.forgotCount || 0,
    },
  };
}

export function markCardForgot(
  progressMap: Record<string, CardProgress>,
  cardKey: string,
  now = Date.now()
): Record<string, CardProgress> {
  const today = getLocalDayKey(now);
  const prev = progressMap[cardKey];

  return {
    ...progressMap,
    [cardKey]: {
      box: 0,
      dueAt: now,
      lastReviewedDay: today,
      needsRelearn: true,
      correctCount: prev?.correctCount || 0,
      forgotCount: (prev?.forgotCount || 0) + 1,
    },
  };
}

export function advanceQueueOnRemember(
  queue: string[],
  currentIndex: number
): { nextQueue: string[]; nextIndex: number; completed: boolean } {
  if (queue.length === 0) {
    return { nextQueue: [], nextIndex: 0, completed: true };
  }
  const safeIdx = Math.max(0, Math.min(queue.length - 1, currentIndex));
  const nextQueue = queue.filter((_, idx) => idx !== safeIdx);
  if (nextQueue.length === 0) {
    return { nextQueue: [], nextIndex: 0, completed: true };
  }
  const nextIndex = Math.min(safeIdx, nextQueue.length - 1);
  return { nextQueue, nextIndex, completed: false };
}

export function requeueOnForgot(
  queue: string[],
  currentIndex: number
): { nextQueue: string[]; nextIndex: number; wasSingleCard: boolean } {
  if (queue.length <= 1) {
    return {
      nextQueue: queue.length === 1 ? [queue[0]] : [],
      nextIndex: 0,
      wasSingleCard: queue.length === 1,
    };
  }
  const safeIdx = Math.max(0, Math.min(queue.length - 1, currentIndex));
  const currentKey = queue[safeIdx];
  const remaining = queue.filter((k, idx) => idx !== safeIdx && k !== currentKey);
  const insertAt = Math.min(remaining.length, safeIdx + 3);
  const nextQueue = [
    ...remaining.slice(0, insertAt),
    currentKey,
    ...remaining.slice(insertAt),
  ];
  const nextIndex = safeIdx < remaining.length ? safeIdx : 0;
  return {
    nextQueue,
    nextIndex,
    wasSingleCard: false,
  };
}

export function filterCards(
  cards: FlashcardItem[],
  progressMap: Record<string, CardProgress>,
  filter: FlashcardFilter,
  now = Date.now()
): FlashcardItem[] {
  if (filter === 'all') return cards;
  return cards.filter((card) => {
    const p = progressMap[card.key];
    if (filter === 'due') return isCardDue(p, now);
    if (filter === 'relearn') return Boolean(p?.needsRelearn);
    if (filter === 'mastered') return isCardMastered(p, now);
    return true;
  });
}

export function computeLevelStats(
  cards: FlashcardItem[],
  progressMap: Record<string, CardProgress>,
  now = Date.now()
): LevelProgressStats {
  const total = cards.length;
  let due = 0;
  let relearn = 0;
  let mastered = 0;

  for (const card of cards) {
    const p = progressMap[card.key];
    if (p?.needsRelearn) relearn++;
    if (isCardMastered(p, now)) mastered++;
    if (isCardDue(p, now)) due++;
  }

  return {
    total,
    due,
    relearn,
    mastered,
    percentMastered: total > 0 ? Math.round((mastered / total) * 100) : 0,
  };
}

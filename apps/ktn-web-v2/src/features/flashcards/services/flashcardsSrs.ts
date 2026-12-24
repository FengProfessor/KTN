import type { KtnUserSession } from '@/types/ktn.types';
import type { FlashcardItem, FlashcardLevelId } from '../data/types';
import {
  DEFAULT_MAX_INTERVAL_DAYS,
  DEFAULT_REQUEST_RETENTION,
  computeRetrievability,
  enqueueSrsSyncEvent,
  migrateLegacyBoxToFsrs,
  scheduleFsrs6,
  sortDueCardsByRetrievability,
  type FsrsCardState,
  type FsrsState,
} from './fsrs6Engine';

export type FlashcardFilter = 'all' | 'due' | 'relearn' | 'mastered';

export interface CardProgress {
  box: number;
  dueAt: number;
  lastReviewedDay: string;
  needsRelearn: boolean;
  correctCount: number;
  forgotCount: number;
  stability?: number;
  difficulty?: number;
  reps?: number;
  lapses?: number;
  fsrsState?: FsrsState;
  lastReviewedAt?: number;
  desiredRetention?: number;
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
const INITIAL_STABILITY = 2.31;
// FSRS-6 d0(3) = clamp(W[4] - exp(W[5] * 2) + 1, 1, 10) = 2.12
const INITIAL_DIFFICULTY = 2.12;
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
  const box =
    typeof r.box === 'number' && Number.isFinite(r.box)
      ? Math.max(0, Math.min(5, Math.floor(r.box)))
      : 0;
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

  const cleaned: CardProgress = {
    box,
    dueAt,
    lastReviewedDay,
    needsRelearn,
    correctCount,
    forgotCount,
  };

  if (typeof r.stability === 'number' && Number.isFinite(r.stability) && r.stability > 0) {
    cleaned.stability = r.stability;
  }
  if (typeof r.difficulty === 'number' && Number.isFinite(r.difficulty)) {
    cleaned.difficulty = Math.max(1, Math.min(10, r.difficulty));
  }
  if (typeof r.reps === 'number' && Number.isFinite(r.reps) && r.reps >= 0) {
    cleaned.reps = Math.floor(r.reps);
  }
  if (typeof r.lapses === 'number' && Number.isFinite(r.lapses) && r.lapses >= 0) {
    cleaned.lapses = Math.floor(r.lapses);
  }
  if (r.fsrsState === 0 || r.fsrsState === 1 || r.fsrsState === 2 || r.fsrsState === 3) {
    cleaned.fsrsState = r.fsrsState;
  }
  if (typeof r.lastReviewedAt === 'number' && Number.isFinite(r.lastReviewedAt) && r.lastReviewedAt > 0) {
    cleaned.lastReviewedAt = r.lastReviewedAt;
  }
  if (
    typeof r.desiredRetention === 'number' &&
    Number.isFinite(r.desiredRetention) &&
    r.desiredRetention > 0.5 &&
    r.desiredRetention < 1
  ) {
    cleaned.desiredRetention = r.desiredRetention;
  }

  return cleaned;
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

    const rawPrefs = (
      parsed.prefs && typeof parsed.prefs === 'object' ? parsed.prefs : {}
    ) as Record<string, unknown>;

    return {
      lastLevel,
      progress,
      prefs: {
        autoAudio:
          typeof rawPrefs.autoAudio === 'boolean' ? rawPrefs.autoAudio : DEFAULT_PREFS.autoAudio,
        reverseMode:
          typeof rawPrefs.reverseMode === 'boolean'
            ? rawPrefs.reverseMode
            : DEFAULT_PREFS.reverseMode,
        soundEffects:
          typeof rawPrefs.soundEffects === 'boolean'
            ? rawPrefs.soundEffects
            : DEFAULT_PREFS.soundEffects,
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

  const directMatch = matchLevelFromText(user.classCode) || matchLevelFromText(user.class_code);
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
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isCardMastered(progress: CardProgress | undefined, now = Date.now()): boolean {
  return Boolean(progress && !progress.needsRelearn && progress.box >= 1 && progress.dueAt > now);
}

export function isCardDue(progress: CardProgress | undefined, now = Date.now()): boolean {
  return !progress || progress.needsRelearn || progress.box === 0 || progress.dueAt <= now;
}

function resolveFsrsState(progress: CardProgress): FsrsCardState {
  if (typeof progress.stability === 'number' && progress.stability > 0) {
    return {
      stability: progress.stability,
      difficulty: typeof progress.difficulty === 'number' ? progress.difficulty : INITIAL_DIFFICULTY,
      reps:
        typeof progress.reps === 'number'
          ? progress.reps
          : Math.max(1, progress.correctCount + progress.forgotCount),
      lapses: typeof progress.lapses === 'number' ? progress.lapses : progress.forgotCount,
      state:
        progress.fsrsState !== undefined
          ? progress.fsrsState
          : progress.needsRelearn
            ? 3
            : 2,
    };
  }
  return migrateLegacyBoxToFsrs(progress.box, progress.needsRelearn);
}

function resolveElapsedDays(progress: CardProgress, now: number): number {
  if (typeof progress.lastReviewedAt === 'number' && progress.lastReviewedAt > 0) {
    return Math.max(0, (now - progress.lastReviewedAt) / DAY_MS);
  }
  if (progress.box >= 1 && !progress.needsRelearn) {
    const legacyInterval =
      SRS_INTERVAL_DAYS[Math.min(progress.box - 1, SRS_INTERVAL_DAYS.length - 1)];
    const estimatedLastReviewed = progress.dueAt - legacyInterval * DAY_MS;
    return Math.max(0, (now - estimatedLastReviewed) / DAY_MS);
  }
  return 0;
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

  // First review on a brand-new card: 1-day overnight consolidation + FSRS-6 seed
  if (!prev || (prev.box <= 0 && !prev.needsRelearn && !(prev.stability ?? 0))) {
    const entry: CardProgress = {
      box: 1,
      dueAt: now + DAY_MS,
      lastReviewedDay: today,
      needsRelearn: false,
      correctCount: (prev?.correctCount || 0) + 1,
      forgotCount: prev?.forgotCount || 0,
      stability: INITIAL_STABILITY,
      difficulty: INITIAL_DIFFICULTY,
      reps: 1,
      lapses: 0,
      fsrsState: 2,
      lastReviewedAt: now,
      desiredRetention: DEFAULT_REQUEST_RETENTION,
    };
    enqueueSrsSyncEvent({
      cardId: cardKey,
      rating: 'good',
      reviewedAt: now,
      stability: INITIAL_STABILITY,
      difficulty: INITIAL_DIFFICULTY,
      intervalDays: 1,
      reps: 1,
      lapses: 0,
      state: 2,
    });
    return {
      ...progressMap,
      [cardKey]: entry,
    };
  }

  const fsrsPrev = resolveFsrsState(prev);
  const elapsedDays = resolveElapsedDays(prev, now);
  const desiredRetention = prev.desiredRetention ?? DEFAULT_REQUEST_RETENTION;
  const scheduled = scheduleFsrs6(
    fsrsPrev,
    'good',
    elapsedDays,
    desiredRetention,
    DEFAULT_MAX_INTERVAL_DAYS
  );

  const isRelearnRebound = prev.needsRelearn && (prev.stability ?? 0) > 0;
  const nextBox = isRelearnRebound
    ? Math.min(SRS_INTERVAL_DAYS.length, Math.max(1, Math.round(Math.log2(scheduled.intervalDays + 1))))
    : Math.min(SRS_INTERVAL_DAYS.length, Math.max(1, (prev.box || 0) + 1));

  const entry: CardProgress = {
    box: nextBox,
    dueAt: now + scheduled.intervalDays * DAY_MS,
    lastReviewedDay: today,
    needsRelearn: false,
    correctCount: (prev.correctCount || 0) + 1,
    forgotCount: prev.forgotCount || 0,
    stability: scheduled.stability,
    difficulty: scheduled.difficulty,
    reps: scheduled.reps,
    lapses: scheduled.lapses,
    fsrsState: scheduled.state,
    lastReviewedAt: now,
    desiredRetention,
  };

  enqueueSrsSyncEvent({
    cardId: cardKey,
    rating: 'good',
    reviewedAt: now,
    stability: scheduled.stability,
    difficulty: scheduled.difficulty,
    intervalDays: scheduled.intervalDays,
    reps: scheduled.reps,
    lapses: scheduled.lapses,
    state: scheduled.state,
  });

  return {
    ...progressMap,
    [cardKey]: entry,
  };
}

export function markCardForgot(
  progressMap: Record<string, CardProgress>,
  cardKey: string,
  now = Date.now()
): Record<string, CardProgress> {
  const today = getLocalDayKey(now);
  const prev = progressMap[cardKey];
  const desiredRetention = prev?.desiredRetention ?? DEFAULT_REQUEST_RETENTION;
  const fsrsPrev = prev ? resolveFsrsState(prev) : null;
  const elapsedDays = prev ? resolveElapsedDays(prev, now) : 0;
  const scheduled = scheduleFsrs6(
    fsrsPrev,
    'again',
    elapsedDays,
    desiredRetention,
    DEFAULT_MAX_INTERVAL_DAYS
  );

  const entry: CardProgress = {
    box: 0,
    dueAt: now,
    lastReviewedDay: today,
    needsRelearn: true,
    correctCount: prev?.correctCount || 0,
    forgotCount: (prev?.forgotCount || 0) + 1,
    stability: scheduled.stability,
    difficulty: scheduled.difficulty,
    reps: scheduled.reps,
    lapses: scheduled.lapses,
    fsrsState: 3,
    lastReviewedAt: now,
    desiredRetention,
  };

  enqueueSrsSyncEvent({
    cardId: cardKey,
    rating: 'again',
    reviewedAt: now,
    stability: scheduled.stability,
    difficulty: scheduled.difficulty,
    intervalDays: 0,
    reps: scheduled.reps,
    lapses: scheduled.lapses,
    state: 3,
  });

  return {
    ...progressMap,
    [cardKey]: entry,
  };
}

export function getCardRetrievability(
  progress: CardProgress | undefined,
  now = Date.now()
): number {
  if (!progress) return 0;
  if (progress.box <= 0 && !progress.needsRelearn && !(progress.stability ?? 0)) {
    return 0;
  }
  const fsrs = resolveFsrsState(progress);
  if (fsrs.stability <= 0) return 0;
  return computeRetrievability(resolveElapsedDays(progress, now), fsrs.stability);
}

export function getNextIntervalPreviewDays(
  progress: CardProgress | undefined,
  now = Date.now()
): number {
  if (!progress || (progress.box <= 0 && !progress.needsRelearn && !(progress.stability ?? 0))) {
    return 1;
  }
  const fsrs = resolveFsrsState(progress);
  const elapsedDays = resolveElapsedDays(progress, now);
  const desiredRetention = progress.desiredRetention ?? DEFAULT_REQUEST_RETENTION;
  return scheduleFsrs6(fsrs, 'good', elapsedDays, desiredRetention, DEFAULT_MAX_INTERVAL_DAYS)
    .intervalDays;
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
  const nextQueue = [...remaining.slice(0, insertAt), currentKey, ...remaining.slice(insertAt)];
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
  const filtered = cards.filter((card) => {
    const p = progressMap[card.key];
    if (filter === 'due') return isCardDue(p, now);
    if (filter === 'relearn') return Boolean(p?.needsRelearn);
    if (filter === 'mastered') return isCardMastered(p, now);
    return true;
  });

  if (filter === 'due') {
    const hasReviewedDue = filtered.some((c) => {
      const p = progressMap[c.key];
      return Boolean(p && ((p.stability ?? 0) > 0 || p.needsRelearn));
    });
    if (hasReviewedDue) {
      const reviewed = filtered.filter((c) => {
        const p = progressMap[c.key];
        return Boolean(p && ((p.stability ?? 0) > 0 || p.needsRelearn));
      });
      const fresh = filtered.filter((c) => {
        const p = progressMap[c.key];
        return !p || (!(p.stability ?? 0) && !p.needsRelearn);
      });
      const sortedReviewed = sortDueCardsByRetrievability(
        reviewed,
        (c) => progressMap[c.key] ?? {},
        now
      );
      return [...sortedReviewed, ...fresh];
    }
  }

  return filtered;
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

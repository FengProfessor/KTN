export const FSRS6_DEFAULT_WEIGHTS = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722,
  0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425,
  0.0912, 0.0658, 0.1542,
] as const;

export const FSRS6_FACTOR = Math.pow(0.9, -1 / FSRS6_DEFAULT_WEIGHTS[20]) - 1;
export const DEFAULT_REQUEST_RETENTION = 0.85;
export const DEFAULT_MAX_INTERVAL_DAYS = 180;
export const SRS_SYNC_QUEUE_KEY = 'ktn_fsrs6_sync_queue_v1';
const DAY_MS = 86_400_000;
const W = FSRS6_DEFAULT_WEIGHTS;

export type FsrsRating = 'again' | 'good';
/** 0: New, 1: Learning, 2: Review, 3: Relearning */
export type FsrsState = 0 | 1 | 2 | 3;

export interface FsrsCardState {
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: FsrsState;
}

export interface FsrsScheduleResult extends FsrsCardState {
  intervalDays: number;
  retrievability: number;
}

export interface SrsSyncEvent extends FsrsCardState {
  cardId: string;
  rating: FsrsRating;
  reviewedAt: number;
  intervalDays: number;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const r2 = (v: number): number => Math.round(v * 100) / 100;
const d0 = (g: 1 | 3 | 4): number => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);

export function computeRetrievability(elapsedDays: number, stability: number): number {
  return Math.pow(1 + (FSRS6_FACTOR * Math.max(0, elapsedDays)) / Math.max(0.01, stability), -W[20]);
}

export function computeNextIntervalDays(
  stability: number,
  requestRetention: number = DEFAULT_REQUEST_RETENTION,
  maxInterval: number = DEFAULT_MAX_INTERVAL_DAYS,
): number {
  const s = Math.max(0.01, stability);
  const r = clamp(requestRetention, 0.01, 0.999);
  return Math.max(1, Math.min(maxInterval, Math.round((s / FSRS6_FACTOR) * (Math.pow(r, -1 / W[20]) - 1))));
}

export function scheduleFsrs6(
  prev: FsrsCardState | null | undefined,
  rating: FsrsRating,
  elapsedDays: number,
  requestRetention: number = DEFAULT_REQUEST_RETENTION,
  maxInterval: number = DEFAULT_MAX_INTERVAL_DAYS,
): FsrsScheduleResult {
  const good = rating === 'good';
  if (!prev || prev.reps <= 0 || prev.stability <= 0 || prev.state === 0) {
    const s = r2(good ? W[2] : W[0]);
    return {
      stability: s,
      difficulty: r2(d0(good ? 3 : 1)),
      reps: 1,
      lapses: good ? 0 : 1,
      state: good ? 2 : 3,
      intervalDays: good ? computeNextIntervalDays(s, requestRetention, maxInterval) : 0,
      retrievability: good ? 1 : 0,
    };
  }
  const s = Math.max(0.01, prev.stability);
  const d = clamp(prev.difficulty, 1, 10);
  const t = Math.max(0, elapsedDays);
  const r = computeRetrievability(t, s);
  const g = good ? 3 : 1;
  const nextD = clamp(W[7] * d0(4) + (1 - W[7]) * (d - W[6] * (g - 3) * ((10 - d) / 9)), 1, 10);

  if (good) {
    const rawS =
      t < 0.5
        ? Math.max(s, s * Math.exp(W[17] * (3 - 3 + W[18])) * Math.pow(s, -W[19]))
        : s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1));
    const ns = r2(Math.max(0.2, rawS));
    return {
      stability: ns,
      difficulty: r2(nextD),
      reps: prev.reps + 1,
      lapses: prev.lapses,
      state: 2,
      intervalDays: computeNextIntervalDays(ns, requestRetention, maxInterval),
      retrievability: r,
    };
  }

  const sFail = Math.min(
    W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)),
    s / Math.exp(W[17] * W[18]),
  );
  return {
    stability: r2(clamp(sFail, 0.2, s)),
    difficulty: r2(nextD),
    reps: prev.reps + 1,
    lapses: prev.lapses + 1,
    state: 3,
    intervalDays: 0,
    retrievability: r,
  };
}

const LEGACY_S = [0, 1.5, 3.8, 8.5, 18, 38] as const;
// Calibrated to FSRS-6 initial difficulty d0(3) = 2.12
const LEGACY_D = [2.12, 2.5, 2.3, 2.1, 1.9, 1.7] as const;

export function migrateLegacyBoxToFsrs(box: number, needsRelearn: boolean): FsrsCardState {
  const b = clamp(Math.floor(box), 0, 5);
  return {
    stability: b === 0 ? (needsRelearn ? 0.5 : 0) : LEGACY_S[b],
    difficulty: LEGACY_D[b],
    reps: b === 0 ? (needsRelearn ? 1 : 0) : b,
    lapses: needsRelearn ? 1 : 0,
    state: needsRelearn ? 3 : b === 0 ? 0 : 2,
  };
}

export function sortDueCardsByRetrievability<T>(
  items: readonly T[],
  getMeta: (item: T) => { stability?: number; lastReviewedAt?: number; dueAt?: number },
  now: number = Date.now(),
): T[] {
  const getR = (m: { stability?: number; lastReviewedAt?: number }) =>
    m.stability && m.stability > 0 && m.lastReviewedAt
      ? computeRetrievability((now - m.lastReviewedAt) / DAY_MS, m.stability)
      : 0;
  return [...items].sort((a, b) => {
    const ma = getMeta(a);
    const mb = getMeta(b);
    return getR(ma) - getR(mb) || (ma.dueAt ?? 0) - (mb.dueAt ?? 0);
  });
}

function readQ(k: string): SrsSyncEvent[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
    const p = raw ? JSON.parse(raw) : [];
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

function writeQ(k: string, q: SrsSyncEvent[]): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(k, JSON.stringify(q));
  } catch {
    // Ignore storage quota/availability errors on child devices.
  }
}

export function enqueueSrsSyncEvent(event: SrsSyncEvent, storageKey: string = SRS_SYNC_QUEUE_KEY): void {
  const q = readQ(storageKey);
  q.push(event);
  if (q.length > 500) q.splice(0, q.length - 500);
  writeQ(storageKey, q);
}

export function drainSrsSyncBatch(maxBatch: number = 50, storageKey: string = SRS_SYNC_QUEUE_KEY): SrsSyncEvent[] {
  const q = readQ(storageKey);
  if (!q.length) return [];
  const n = Math.max(1, Math.floor(maxBatch));
  writeQ(storageKey, q.slice(n));
  return q.slice(0, n);
}

export interface FsrsDatedCardState extends FsrsCardState {
  lastReviewedAt?: number;
  dueAt?: number;
}

export interface FsrsDatedScheduleResult extends FsrsScheduleResult {
  lastReviewedAt: number;
  dueAt: number;
  card: FsrsDatedCardState;
}

export function createEmptyFsrs6Card(now: Date | number = Date.now()): FsrsDatedCardState {
  const ts = typeof now === 'number' ? now : now.getTime();
  return {
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    state: 0,
    dueAt: ts,
  };
}

export function scheduleFsrs6Review(
  prev: FsrsDatedCardState | null | undefined,
  rating: 1 | 3 | FsrsRating,
  now: Date | number = Date.now(),
  requestRetention: number = DEFAULT_REQUEST_RETENTION,
  maxInterval: number = DEFAULT_MAX_INTERVAL_DAYS,
): FsrsDatedScheduleResult {
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const normalizedRating: FsrsRating =
    rating === 3 || rating === 'good' ? 'good' : 'again';
  const elapsedDays =
    prev && typeof prev.lastReviewedAt === 'number' && prev.lastReviewedAt > 0
      ? Math.max(0, (nowMs - prev.lastReviewedAt) / DAY_MS)
      : 0;
  const res = scheduleFsrs6(prev, normalizedRating, elapsedDays, requestRetention, maxInterval);
  const dueAt = nowMs + res.intervalDays * DAY_MS;
  const card: FsrsDatedCardState = {
    stability: res.stability,
    difficulty: res.difficulty,
    reps: res.reps,
    lapses: res.lapses,
    state: res.state,
    lastReviewedAt: nowMs,
    dueAt,
  };
  return {
    ...res,
    lastReviewedAt: nowMs,
    dueAt,
    card,
  };
}

// ============================================================================
// KHỔNG TỬ NHÍ — ARENA, WORDCRUSH HÁN TỰ PVP & ONLINE LEADERBOARD WORKER
// Hỗ trợ: Ngày / Tuần / Tháng / Quý / Năm (Asia/Ho_Chi_Minh)
// ============================================================================

const VN_OFFSET_MS = 7 * 3600 * 1000;
const LEADERBOARD_CACHE_TTL_MS = 60_000;
const MAX_DAILY_SOLO_AP = 1200;
const LEADERBOARD_EDGE_CACHE = new Map();
const KNOWN_CLASS_CODES_FOR_CACHE = new Set();
const GHOST_REPLAY_POOL = new Map(); // key: `${levelId}:${difficulty}` -> Array<GhostRecord>
const ACTIVE_GHOST_MATCHES = new Map(); // matchId -> ghostRecord
const ROOM_CODE_INDEX = new Map(); // key: 4-digit roomCode -> { matchId, createdAtMs }

const NON_STUDENT_EMAIL_PATTERNS = [
  /^e2e\./i,
  /^gv\d+@/i,
  /^quanly@/i,
  /^vanhanh/i,
  /^advisor/i,
  /^vietbai/i,
];

const STAFF_ARENA_EMAIL_CACHE = { cachedAtMs: 0, emails: new Set() };

async function refreshStaffArenaEmailCache(env, deps, force = false) {
  if (!env || !deps || typeof deps.supabaseRequest !== 'function') return STAFF_ARENA_EMAIL_CACHE.emails;
  if (!force && Date.now() - STAFF_ARENA_EMAIL_CACHE.cachedAtMs <= 60_000) {
    return STAFF_ARENA_EMAIL_CACHE.emails;
  }
  try {
    const res = await deps.supabaseRequest(env, 'ktn_teachers?select=email&limit=500');
    if (res?.ok && Array.isArray(res.data)) {
      const next = new Set();
      for (const row of res.data) {
        const em = String(row?.email || '').trim().toLowerCase();
        if (em) next.add(em);
      }
      STAFF_ARENA_EMAIL_CACHE.emails = next;
      STAFF_ARENA_EMAIL_CACHE.cachedAtMs = Date.now();
    } else if (res && (res.status === 404 || res.status === 400)) {
      STAFF_ARENA_EMAIL_CACHE.cachedAtMs = Date.now();
    }
  } catch {
    // Table may not exist in isolated SQL unit tests
  }
  return STAFF_ARENA_EMAIL_CACHE.emails;
}

function isExcludedLeaderboardEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return true;
  if (STAFF_ARENA_EMAIL_CACHE.emails.has(clean)) return true;
  return NON_STUDENT_EMAIL_PATTERNS.some((re) => re.test(clean));
}

function sanitizeLeaderboardDisplayName(rawName) {
  const cleaned = String(rawName || '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || 'Học viên KTN';
}

function maskArenaPlayerKey(email) {
  const s = String(email || '').trim().toLowerCase();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `player_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

async function fetchArenaPaginated(env, deps, basePath, pageSize = 1000, maxPages = 10) {
  const combined = [];
  let offset = 0;
  let firstRes = { ok: false, data: [] };
  const sep = basePath.includes('?') ? '&' : '?';
  for (let page = 0; page < maxPages; page++) {
    const res = await deps.supabaseRequest(env, `${basePath}${sep}limit=${pageSize}&offset=${offset}`).catch(() => ({ ok: false, data: [] }));
    if (page === 0) firstRes = res;
    if (!res?.ok || !Array.isArray(res.data)) {
      if (page === 0) return res || { ok: false, data: [] };
      break;
    }
    combined.push(...res.data);
    if (res.data.length < pageSize) break;
    offset += pageSize;
  }
  return { ...firstRes, ok: true, data: combined };
}

function buildArenaEdgeCacheKey(env, cacheKey) {
  const sbUrlKey = String(env?.SUPABASE_URL || '').trim();
  if (!sbUrlKey || sbUrlKey.includes('mock-supabase')) return null;
  if (typeof caches === 'undefined' || !caches?.default) return null;
  return new Request(
    `https://edge-cache.khongtunhi.internal/arena-lb-rows/v1/${encodeURIComponent(sbUrlKey)}/${encodeURIComponent(cacheKey)}`,
    { method: 'GET' }
  );
}

const STUDENT_CLASS_MAP_CACHE = { cachedAtMs: 0, byEmail: new Map() };

function invalidateLeaderboardCache(env = null, ctx = null, extraClassCodes = []) {
  const activeClasses = new Set();
  for (const cc of Array.isArray(extraClassCodes) ? extraClassCodes : []) {
    const clean = String(cc || '').trim().toUpperCase();
    if (clean && activeClasses.size < 3) activeClasses.add(clean);
  }
  for (const key of Array.from(LEADERBOARD_EDGE_CACHE.keys())) {
    if (key.includes(':global:')) {
      LEADERBOARD_EDGE_CACHE.delete(key);
      continue;
    }
    for (const cc of activeClasses) {
      if (key.includes(`:class:`) && key.includes(`:${cc}:`)) {
        LEADERBOARD_EDGE_CACHE.delete(key);
        break;
      }
    }
  }
  try {
    if (typeof caches === 'undefined' || !caches?.default) return;
    const sbUrlKey = String(env?.SUPABASE_URL || '').trim();
    if (!sbUrlKey || sbUrlKey.includes('mock-supabase')) return;
    // Strict Cloudflare 50-subrequest guard: invalidate only fast periods (day/week/month)
    // for global + participating class codes (max 3 * 3 * (1 + 2) = 27 cache deletes, always < 30).
    const periods = ['day', 'week', 'month'];
    const tracks = ['overall', 'pvp', 'solo'];
    const deletes = [];
    for (const p of periods) {
      const win = getPeriodWindow(p);
      for (const t of tracks) {
        const globalKey = buildArenaEdgeCacheKey(env, `${p}:global:${t}:*:${win.startIso}`);
        if (globalKey) deletes.push(caches.default.delete(globalKey).catch(() => false));
        for (const cc of activeClasses) {
          const classKey = buildArenaEdgeCacheKey(env, `${p}:class:${t}:${cc}:${win.startIso}`);
          if (classKey) deletes.push(caches.default.delete(classKey).catch(() => false));
        }
      }
    }
    if (deletes.length > 0) {
      const pAll = Promise.all(deletes);
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(pAll);
    }
  } catch {
    // ignore edge cache invalidation error
  }
}

export function sanitizeVerifiedScore({ mode, difficulty, rawScore, wordsCrushed = 0, bestCombo = 0, durationMs = 5000, startedAt, startedAtMs }) {
  let safeDurationMs = Math.max(2500, Math.min(300_000, Math.round(Number(durationMs || 5000))));
  const parsedStartMs = Number.isFinite(Number(startedAtMs))
    ? Number(startedAtMs)
    : startedAt
      ? Date.parse(String(startedAt))
      : NaN;
  if (Number.isFinite(parsedStartMs) && parsedStartMs > 0) {
    const elapsedFromStartMs = Math.max(2500, Math.min(300_000, Math.round(Date.now() - parsedStartMs)));
    safeDurationMs = Math.min(safeDurationMs, elapsedFromStartMs);
  }
  const maxPossibleActions = Math.max(2, Math.floor(safeDurationMs / 350));
  const tierMult = DIFFICULTY_MULTIPLIERS[clampTier(difficulty)] || 1.0;
  const maxTheoreticalScore = Math.round(maxPossibleActions * (280 * tierMult + 180));
  const clampedRawScore = Math.max(0, Math.min(maxTheoreticalScore, Math.min(25000, Math.round(Number(rawScore || 0)))));
  const clampedWords = Math.max(0, Math.min(maxPossibleActions, Math.round(Number(wordsCrushed || 0))));
  const clampedCombo = Math.max(0, Math.min(maxPossibleActions, Math.round(Number(bestCombo || 0))));
  return {
    rawScore: clampedRawScore,
    wordsCrushed: clampedWords,
    bestCombo: clampedCombo,
    durationMs: safeDurationMs,
    mode: String(mode || 'wordcrush-solo'),
  };
}

const COHORT_NAMES_VI = ['Bảng Giáp', 'Bảng Ất', 'Bảng Bính', 'Bảng Đinh', 'Bảng Mậu', 'Bảng Kỷ'];

export function buildLeagueAndClassMeta(rows, meIdx) {
  const cohortSize = 30;
  const effectiveIdx = meIdx >= 0 ? meIdx : 0;
  const cohortIndex = rows.length > 0 ? Math.floor(effectiveIdx / cohortSize) : 0;
  const start = cohortIndex * cohortSize;
  const slice = rows.slice(start, start + cohortSize);
  const myCohortRank = meIdx >= 0 ? (meIdx % cohortSize) + 1 : null;
  const promotionCut = Math.min(5, Math.max(1, Math.floor(slice.length / 4)));
  const demotionCut = slice.length >= 10 ? Math.max(slice.length - 4, promotionCut + 2) : slice.length + 1;

  let zone = 'safe';
  if (myCohortRank !== null) {
    if (myCohortRank <= promotionCut) zone = 'promotion';
    else if (myCohortRank >= demotionCut) zone = 'demotion';
  }

  const cohortLeadTier = slice[0]?.rankTier?.nameVi || 'Đồng Sinh';
  const cohort = rows.length > 0
    ? {
        cohortIndex: cohortIndex + 1,
        cohortSize,
        cohortNameVi: `${COHORT_NAMES_VI[cohortIndex % COHORT_NAMES_VI.length]} #${cohortIndex + 1} · ${cohortLeadTier}`,
        myCohortRank,
        promotionCut,
        demotionCut,
        zone,
        entries: slice.map((r, i) => ({ ...r, cohortRank: i + 1 })),
      }
    : null;

  let rival = null;
  if (meIdx > 0 && rows[meIdx - 1] && rows[meIdx]) {
    const above = rows[meIdx - 1];
    const meRow = rows[meIdx];
    rival = {
      rank: above.rank,
      displayName: above.displayName,
      classCode: above.classCode,
      arenaPoints: above.arenaPoints,
      mmr: above.mmr,
      gapPoints: Math.max(1, above.arenaPoints - meRow.arenaPoints),
      gapMmr: Math.max(1, above.mmr - meRow.mmr),
    };
  }

  const byClass = new Map();
  for (const r of rows) {
    const classList =
      Array.isArray(r._enrolledClasses) && r._enrolledClasses.length > 0
        ? r._enrolledClasses
        : [r.classCode];
    const uniqueClasses = Array.from(
      new Set(classList.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean))
    );
    for (const cc of uniqueClasses) {
      const cur = byClass.get(cc) || { classCode: cc, totalArenaPoints: 0, activeStudents: 0, totalMmr: 0 };
      cur.totalArenaPoints += Number(r.arenaPoints || 0);
      cur.activeStudents += 1;
      cur.totalMmr += Number(r.mmr || 1000);
      byClass.set(cc, cur);
    }
  }

  const classCup = Array.from(byClass.values())
    .map((c) => {
      const avgArenaPoints = Math.round(c.totalArenaPoints / Math.max(1, c.activeStudents));
      const avgMmr = Math.round(c.totalMmr / Math.max(1, c.activeStudents));
      // Bayesian smoothed class cup score prevents 1-student skew and huge-class steamroll
      const fairCupScore = Math.round(c.totalArenaPoints / (c.activeStudents + 2));
      return {
        rank: 0,
        classCode: c.classCode,
        activeStudents: c.activeStudents,
        totalArenaPoints: c.totalArenaPoints,
        avgArenaPoints,
        avgMmr,
        fairCupScore,
      };
    })
    .sort((a, b) => b.fairCupScore - a.fairCupScore || b.avgArenaPoints - a.avgArenaPoints)
    .slice(0, 12)
    .map((c, idx) => ({ ...c, rank: idx + 1 }));

  return { cohort, rival, classCup };
}

function normalizeGhostRecord(raw) {
  if (!raw) return null;
  const finalScore = Number(raw.finalScore ?? raw.final_score ?? 0);
  const wordsCrushed = Number(raw.wordsCrushed ?? raw.words_crushed ?? 0);
  const bestCombo = Number(raw.bestCombo ?? raw.best_combo ?? 1);
  if (finalScore <= 0) return null;
  let parsedTl = raw.timeline;
  if (typeof parsedTl === 'string') {
    try {
      parsedTl = JSON.parse(parsedTl);
    } catch {
      parsedTl = [];
    }
  }
  const safeTimeline =
    Array.isArray(parsedTl) && parsedTl.length > 0
      ? parsedTl.slice(0, 60)
      : Array.from({ length: Math.max(1, Math.min(20, wordsCrushed || 4)) }, (_, idx) => {
          const denom = Math.max(1, wordsCrushed || 4);
          return {
            atMs: Math.round(((idx + 1) / (denom + 1)) * 82000),
            score: Math.round(((idx + 1) / denom) * finalScore),
            wordsCrushed: idx + 1,
            combo: Math.min(Math.max(1, bestCombo), (idx % Math.max(1, bestCombo)) + 1),
          };
        });
  return {
    id: String(raw.id || createId('KTNGHOST')),
    studentEmail: String(raw.studentEmail ?? raw.student_email ?? '').toLowerCase(),
    displayName: String(raw.displayName ?? raw.display_name ?? 'Bạn học KTN'),
    mmr: Number(raw.mmr || 1000),
    difficulty: clampTier(raw.difficulty),
    levelId: String(raw.levelId ?? raw.level_id ?? 'lo1').toLowerCase(),
    finalScore,
    wordsCrushed,
    bestCombo,
    accuracy: Number(raw.accuracy || 90),
    timeline: safeTimeline,
    createdAtMs: raw.createdAtMs || (raw.created_at ? Date.parse(raw.created_at) : Date.now()),
  };
}

function recordGhostReplay(
  { studentEmail, displayName, mmr, difficulty, levelId, finalScore, wordsCrushed, bestCombo, accuracy, timeline },
  env = null,
  deps = null,
  ctx = null
) {
  if (!studentEmail || isExcludedLeaderboardEmail(studentEmail) || finalScore <= 0 || wordsCrushed < 2) return null;
  const normLevel = String(levelId || 'lo1').toLowerCase();
  const normDiff = clampTier(difficulty);
  const key = `${normLevel}:${normDiff}`;
  const list = GHOST_REPLAY_POOL.get(key) || [];
  const ghostRec = normalizeGhostRecord({
    id: createId('KTNGHOST'),
    studentEmail: String(studentEmail).toLowerCase(),
    displayName,
    mmr: Number(mmr || 1000),
    difficulty: normDiff,
    levelId: normLevel,
    finalScore,
    wordsCrushed,
    bestCombo,
    accuracy,
    timeline,
    createdAtMs: Date.now(),
  });
  if (!ghostRec) return null;
  list.unshift(ghostRec);
  GHOST_REPLAY_POOL.set(key, list.slice(0, 20));

  if (env && deps && typeof deps.supabaseRequest === 'function') {
    const persistPromise = deps
      .supabaseRequest(env, 'ktn_arena_ghost_replays', {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates',
        body: [
          {
            id: ghostRec.id,
            student_email: ghostRec.studentEmail,
            display_name: ghostRec.displayName,
            mmr: ghostRec.mmr,
            difficulty: ghostRec.difficulty,
            level_id: ghostRec.levelId,
            duration_sec: 90,
            final_score: ghostRec.finalScore,
            words_crushed: ghostRec.wordsCrushed,
            best_combo: ghostRec.bestCombo,
            accuracy: Math.max(0, Math.min(100, Math.round(ghostRec.accuracy))),
            timeline: ghostRec.timeline,
          },
        ],
      })
      .catch(() => null);
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(persistPromise);
  }
  return ghostRec;
}

async function pickGhostOpponent(env, deps, levelId, difficulty, myMmr, myEmail) {
  const normLevel = String(levelId || 'lo1').toLowerCase();
  const normDiff = clampTier(difficulty);
  const key = `${normLevel}:${normDiff}`;
  let list = GHOST_REPLAY_POOL.get(key) || [];
  if (list.length === 0 && env && deps && typeof deps.supabaseRequest === 'function') {
    const dbRes = await deps
      .supabaseRequest(
        env,
        `ktn_arena_ghost_replays?level_id=eq.${encodeURIComponent(normLevel)}&difficulty=eq.${normDiff}&order=created_at.desc&limit=20`
      )
      .catch(() => ({ ok: false, data: [] }));
    if (Array.isArray(dbRes?.data) && dbRes.data.length > 0) {
      list = dbRes.data.map(normalizeGhostRecord).filter(Boolean);
      if (list.length > 0) {
        GHOST_REPLAY_POOL.set(key, list.slice(0, 20));
      }
    }
  }
  const cleanMyEmail = String(myEmail || '').toLowerCase();
  const pool = list.filter(
    (g) => g.studentEmail !== cleanMyEmail && Math.abs(g.mmr - myMmr) <= 450
  );
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

async function resolveGhostRecordForMatch(env, deps, row) {
  if (!row || !row.id) return null;
  const cached = ACTIVE_GHOST_MATCHES.get(row.id);
  if (cached) return cached;
  const botId = String(row.player2_bot_id || '');
  if (!botId.startsWith('KTNGHOST-')) return null;
  if (env && deps && typeof deps.supabaseRequest === 'function') {
    const dbRes = await deps
      .supabaseRequest(env, `ktn_arena_ghost_replays?id=eq.${encodeURIComponent(botId)}&limit=1`)
      .catch(() => ({ ok: false, data: [] }));
    const dbRow = Array.isArray(dbRes?.data) ? dbRes.data[0] : null;
    const hydrated = normalizeGhostRecord(dbRow);
    if (hydrated) {
      ACTIVE_GHOST_MATCHES.set(row.id, hydrated);
      return hydrated;
    }
  }
  // Fallback synthetic ghost if row metadata identifies KTNGHOST-* but DB row was pruned
  const fallback = normalizeGhostRecord({
    id: botId,
    studentEmail: 'ghost@khongtunhi.com',
    displayName: String(row.player2_name || 'Bạn học').replace(/^👻\s*Bóng\s*/i, ''),
    mmr: Number(row.player2_mmr || 1000),
    difficulty: row.difficulty,
    levelId: row.level_id,
    finalScore: Math.max(240, Math.round(320 * (DIFFICULTY_MULTIPLIERS[clampTier(row.difficulty)] || 1))),
    wordsCrushed: 5,
    bestCombo: 3,
    accuracy: Number(row.player2_accuracy || 90),
    timeline: [],
  });
  if (fallback) ACTIVE_GHOST_MATCHES.set(row.id, fallback);
  return fallback;
}

function simulateGhostProgress(ghost, elapsedSec, durationSec) {
  const elapsedMs = Math.max(0, elapsedSec * 1000);
  const tl = Array.isArray(ghost?.timeline) ? ghost.timeline : [];
  let score = 0;
  let wordsCrushed = 0;
  let bestCombo = 1;
  let latestEvent = null;
  for (const step of tl) {
    if (Number(step.atMs || 0) <= elapsedMs) {
      score = Number(step.score || score);
      wordsCrushed = Number(step.wordsCrushed || wordsCrushed);
      bestCombo = Math.max(bestCombo, Number(step.combo || 1));
      if (Number(step.combo || 0) >= 3) {
        latestEvent = `👻 Bóng ${ghost.displayName} đạt combo ×${step.combo}!`;
      }
    }
  }
  return {
    score,
    wordsCrushed,
    bestCombo,
    accuracy: Number(ghost?.accuracy || 92),
    done: elapsedSec >= durationSec,
    latestEvent,
  };
}

export const DIFFICULTY_MULTIPLIERS = {
  1: 1.0,
  2: 1.35,
  3: 1.75,
  4: 2.25,
  5: 3.0,
};

export const BOT_ROSTER = {
  1: { id: 'ktn-bot-1', tier: 1, name: 'Tiểu Đồng (AI)', avatarEmoji: '🌱', mmr: 900, wordsPerMinute: 3.2, accuracy: 0.78, avgWordLen: 2.1, comboChance: 0.25, attackChance: 0.0 },
  2: { id: 'ktn-bot-2', tier: 2, name: 'Tú Tài Nhí (AI)', avatarEmoji: '🐼', mmr: 1150, wordsPerMinute: 4.8, accuracy: 0.85, avgWordLen: 2.3, comboChance: 0.42, attackChance: 0.12 },
  3: { id: 'ktn-bot-3', tier: 3, name: 'Cử Nhân Minh (AI)', avatarEmoji: '⚡', mmr: 1400, wordsPerMinute: 6.4, accuracy: 0.9, avgWordLen: 2.5, comboChance: 0.56, attackChance: 0.22 },
  4: { id: 'ktn-bot-4', tier: 4, name: 'Tiến Sĩ Hán (AI)', avatarEmoji: '🏮', mmr: 1680, wordsPerMinute: 8.2, accuracy: 0.94, avgWordLen: 2.8, comboChance: 0.72, attackChance: 0.34 },
  5: { id: 'ktn-bot-5', tier: 5, name: 'Trạng Nguyên (AI)', avatarEmoji: '🐉', mmr: 1950, wordsPerMinute: 10.2, accuracy: 0.97, avgWordLen: 3.1, comboChance: 0.85, attackChance: 0.45 },
};

const MODE_BASE_NORM = {
  'wordcrush-pvp': 45,
  'wordcrush-solo': 50,
  'tone-master': 48,
  'hanzi-chain': 50,
  'hanzi-craft': 48,
  'memory-flip': 44,
  'speed-blitz': 46,
  'balloon-pop': 46,
  'zombie-defender': 50,
  'thien-thu': 52,
};

const MODE_EXPECTED_MS = {
  'wordcrush-pvp': 90000,
  'wordcrush-solo': 75000,
  'tone-master': 45000,
  'hanzi-chain': 55000,
  'hanzi-craft': 50000,
  'memory-flip': 45000,
  'speed-blitz': 55000,
  'balloon-pop': 55000,
  'zombie-defender': 65000,
  'thien-thu': 90000,
};

const RANK_TIERS = [
  { id: 'dong_sinh', name: 'Đồng Sinh', nameVi: 'Đồng Sinh', emoji: '🌱', minMmr: 0, maxMmr: 999 },
  { id: 'tu_tai', name: 'Tú Tài', nameVi: 'Tú Tài', emoji: '📜', minMmr: 1000, maxMmr: 1199 },
  { id: 'cu_nhan', name: 'Cử Nhân', nameVi: 'Cử Nhân', emoji: '🎋', minMmr: 1200, maxMmr: 1399 },
  { id: 'cong_si', name: 'Cống Sĩ', nameVi: 'Cống Sĩ', emoji: '💠', minMmr: 1400, maxMmr: 1599 },
  { id: 'tien_si', name: 'Tiến Sĩ', nameVi: 'Tiến Sĩ', emoji: '🏮', minMmr: 1600, maxMmr: 1799 },
  { id: 'bang_nhan', name: 'Bảng Nhãn', nameVi: 'Bảng Nhãn', emoji: '🐉', minMmr: 1800, maxMmr: 1999 },
  { id: 'trang_nguyen', name: 'Trạng Nguyên', nameVi: 'Trạng Nguyên', emoji: '👑', minMmr: 2000, maxMmr: 9999 },
];

export function getRankTier(mmr) {
  const n = Number(mmr);
  const safe = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 1000;
  return RANK_TIERS.find((t) => safe >= t.minMmr && safe <= t.maxMmr) || RANK_TIERS[RANK_TIERS.length - 1];
}

export function clampTier(v) {
  const n = Number(v);
  return n === 1 || n === 2 || n === 3 || n === 4 || n === 5 ? n : 1;
}

export function getPeriodWindow(period = 'week', nowMs = Date.now()) {
  const shifted = new Date(nowMs + VN_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const dow = shifted.getUTCDay();

  const vnMidnight = (y, m1, d) => new Date(Date.UTC(y, m1 - 1, d, 0, 0, 0, 0) - VN_OFFSET_MS);
  const pad2 = (n) => String(n).padStart(2, '0');

  let startUtc;
  let endUtc;
  let labelVi = 'BXH Tuần';
  let subLabelVi = '';

  if (period === 'day') {
    startUtc = vnMidnight(year, month, day);
    endUtc = new Date(startUtc.getTime() + 86400000);
    labelVi = 'BXH Ngày';
    subLabelVi = `${pad2(day)}/${pad2(month)}/${year}`;
  } else if (period === 'month') {
    startUtc = vnMidnight(year, month, 1);
    const nm = month === 12 ? 1 : month + 1;
    const ny = month === 12 ? year + 1 : year;
    endUtc = vnMidnight(ny, nm, 1);
    labelVi = 'BXH Tháng';
    subLabelVi = `Tháng ${pad2(month)}/${year}`;
  } else if (period === 'quarter') {
    const q = Math.floor((month - 1) / 3) + 1;
    const qStart = (q - 1) * 3 + 1;
    const qNext = qStart + 3;
    endUtc = vnMidnight(qNext > 12 ? year + 1 : year, qNext > 12 ? 1 : qNext, 1);
    startUtc = vnMidnight(year, qStart, 1);
    labelVi = 'BXH Quý';
    subLabelVi = `Quý ${q}/${year}`;
  } else if (period === 'year') {
    startUtc = vnMidnight(year, 1, 1);
    endUtc = vnMidnight(year + 1, 1, 1);
    labelVi = 'BXH Năm';
    subLabelVi = `Năm ${year}`;
  } else {
    const offsetMon = (dow + 6) % 7;
    startUtc = vnMidnight(year, month, day - offsetMon);
    endUtc = new Date(startUtc.getTime() + 7 * 86400000);
    const sVn = new Date(startUtc.getTime() + VN_OFFSET_MS);
    const eVn = new Date(endUtc.getTime() - 1000 + VN_OFFSET_MS);
    labelVi = 'BXH Tuần';
    subLabelVi = `${pad2(sVn.getUTCDate())}/${pad2(sVn.getUTCMonth() + 1)} – ${pad2(eVn.getUTCDate())}/${pad2(eVn.getUTCMonth() + 1)}`;
  }

  return {
    period,
    labelVi,
    subLabelVi,
    startIso: startUtc.toISOString(),
    endIso: endUtc.toISOString(),
    resetInMs: Math.max(0, endUtc.getTime() - nowMs),
  };
}

function getFatigueMultiplier(gamesToday) {
  if (gamesToday < 10) return 1.0;
  if (gamesToday < 20) return 0.6;
  if (gamesToday < 30) return 0.3;
  if (gamesToday < 40) return 0.1;
  return 0;
}

function mmrToTier(mmr) {
  if (mmr >= 1750) return 5;
  if (mmr >= 1450) return 4;
  if (mmr >= 1200) return 3;
  if (mmr >= 1020) return 2;
  return 1;
}

const MODE_MIN_CORRECT = {
  'wordcrush-pvp': 4,
  'wordcrush-solo': 4,
  'memory-flip': 4,
  'speed-blitz': 6,
  'balloon-pop': 5,
  'zombie-defender': 5,
  'thien-thu': 5,
  'story-2d': 4,
};

const MODE_MIN_FULL_SCORE = {
  'wordcrush-pvp': 320,
  'wordcrush-solo': 320,
  'memory-flip': 300,
  'speed-blitz': 450,
  'balloon-pop': 400,
  'zombie-defender': 420,
  'thien-thu': 350,
  'story-2d': 300,
};

function computeSoloCompletionFactor({ mode, rawScore, correctCount }) {
  const minCorrect = MODE_MIN_CORRECT[mode] || 4;
  const minFullScore = MODE_MIN_FULL_SCORE[mode] || 320;
  const c = Number(correctCount);
  if (Number.isFinite(c) && c > 0) {
    return Number(Math.max(0.15, Math.min(1, c / minCorrect)).toFixed(3));
  }
  return Number(Math.max(0.15, Math.min(1, Math.max(0, Number(rawScore || 0)) / minFullScore)).toFixed(3));
}

function computeSoloBreakdown({
  mode,
  difficulty,
  rawScore,
  accuracy,
  bestCombo,
  durationMs,
  gamesPlayedToday,
  playerMmr,
  correctCount,
  noSpeedBonus = false,
  dailySoloApRemaining = MAX_DAILY_SOLO_AP,
}) {
  const tierMult = DIFFICULTY_MULTIPLIERS[difficulty] || 1.0;
  const basePoints = MODE_BASE_NORM[mode] || 48;
  const fatigueMultiplier = getFatigueMultiplier(gamesPlayedToday);
  const notes = [];

  if (accuracy < 50 || rawScore <= 0) {
    notes.push('Độ chính xác dưới 50% — không nhận điểm BXH để chống bấm bừa.');
    return {
      playType: 'solo',
      mode,
      difficulty,
      basePoints,
      difficultyMultiplier: tierMult,
      accuracyFactor: 0,
      speedFactor: 1,
      comboFactor: 1,
      fatigueMultiplier,
      smurfMultiplier: 1,
      opponentWeight: 1,
      botFactor: 1,
      closeMatchRelief: 1,
      forfeitMultiplier: 1,
      finalArenaPoints: 0,
      mmrDelta: 0,
      notes,
    };
  }

  const completionFactor = computeSoloCompletionFactor({ mode, rawScore, correctCount });
  const accRatio = Math.max(0, Math.min(1, accuracy / 100));
  const accuracyFactor = Number((Math.pow(accRatio, 1.5) * completionFactor).toFixed(3));
  const expectedMs = MODE_EXPECTED_MS[mode] || 55000;
  const speedRatio = expectedMs / Math.max(8000, durationMs);
  const rawSpeedFactor = Number(Math.max(0.85, Math.min(1.25, 0.9 + (speedRatio - 1) * 0.2)).toFixed(3));
  const speedFactor = noSpeedBonus
    ? 1.0
    : completionFactor < 1
      ? Math.min(1.0, rawSpeedFactor)
      : rawSpeedFactor;
  const comboFactor = Number((1 + Math.min(Math.max(0, bestCombo), 10) * 0.025).toFixed(3));
  const expectedTier = mmrToTier(playerMmr);
  const smurfMultiplier = difficulty <= expectedTier - 2 ? 0.45 : 1.0;

  const uncappedAp = Math.max(
    1,
    Math.round(basePoints * tierMult * accuracyFactor * speedFactor * comboFactor * fatigueMultiplier * smurfMultiplier)
  );

  let finalArenaPoints = 0;
  if (fatigueMultiplier <= 0 || dailySoloApRemaining <= 0) {
    finalArenaPoints = 0;
  } else {
    finalArenaPoints = Math.min(uncappedAp, Math.max(0, Math.round(dailySoloApRemaining)));
  }

  notes.push(`Chuẩn ${basePoints} × Tầng ${difficulty} (${tierMult}×)`);
  notes.push(`Chính xác ${Math.round(accuracy)}% (${accuracyFactor}×) · Tốc độ ${speedFactor}× · Combo ${comboFactor}×`);
  if (completionFactor < 1) notes.push(`Hoàn thành ${Math.round(completionFactor * 100)}% lượng từ mục tiêu của ván.`);
  if (noSpeedBonus) notes.push('Phiên hoàn tất dưới 5 giây: giữ nguyên hệ số tốc độ 1.0×.');
  if (fatigueMultiplier === 0) {
    notes.push(`Đã vượt ngưỡng ${gamesPlayedToday + 1} ván tự luyện/ngày: dừng cộng điểm để bảo vệ sức khỏe.`);
  } else if (fatigueMultiplier < 1) {
    notes.push(`Giảm dần chống cày ván #${gamesPlayedToday + 1}: ${Math.round(fatigueMultiplier * 100)}%`);
  }
  if (dailySoloApRemaining <= 0 || (fatigueMultiplier > 0 && finalArenaPoints < uncappedAp)) {
    notes.push(`Áp dụng trần điểm tự luyện trong ngày (${MAX_DAILY_SOLO_AP} điểm).`);
  }
  if (smurfMultiplier < 1) {
    notes.push(`MMR (${playerMmr}) cao hơn nhiều so với Tầng ${difficulty}: áp dụng hệ số ${smurfMultiplier}×`);
  }

  return {
    playType: 'solo',
    mode,
    difficulty,
    basePoints,
    difficultyMultiplier: tierMult,
    accuracyFactor,
    speedFactor,
    comboFactor,
    fatigueMultiplier,
    smurfMultiplier,
    opponentWeight: 1,
    botFactor: 1,
    closeMatchRelief: 1,
    forfeitMultiplier: 1,
    finalArenaPoints,
    mmrDelta: 0,
    notes,
  };
}

function computePvPOutcome({ difficulty, myScore, oppScore, myMmr, myRd, oppMmr, oppIsBot, forfeited, oppForfeited, pvpToday = 0 }) {
  const tierMult = DIFFICULTY_MULTIPLIERS[difficulty] || 1.0;
  const notes = [];
  let outcome = 'draw';
  if (forfeited) outcome = 'loss';
  else if (oppForfeited) outcome = 'win';
  else if (myScore > oppScore) outcome = 'win';
  else if (myScore < oppScore) outcome = 'loss';

  const clampedRd = Math.max(45, Math.min(350, myRd || 150));
  const k = 20 + ((clampedRd - 45) / (350 - 45)) * 24;
  const expected = 1 / (1 + Math.pow(10, (oppMmr - myMmr) / 400));
  const actual = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
  let mmrDelta = Math.round(k * (actual - expected) * (oppIsBot ? 0.8 : 1.0));

  if (outcome === 'win') {
    if (myMmr - oppMmr > 400) {
      mmrDelta = Math.min(mmrDelta, 2);
      notes.push('Luật chống bắt nạt: chênh >400 MMR chỉ nhận tối đa +2 MMR.');
    } else {
      mmrDelta = Math.max(6, mmrDelta);
    }
  } else if (outcome === 'loss') {
    mmrDelta = Math.min(-5, mmrDelta);
    if (forfeited) mmrDelta = Math.round(mmrDelta * 1.25);
  }

  const newMmr = Math.max(400, myMmr + mmrDelta);
  const newRd = Math.max(45, Math.round(clampedRd * 0.92));
  const botFactor = oppIsBot ? 0.85 : 1.0;
  const bullyCap = myMmr - oppMmr > 400 ? 0.5 : 1.0;
  const pvpFatigue = pvpToday >= 40 ? 0 : pvpToday >= 25 ? 0.2 : 1.0;

  if (outcome === 'win') {
    const maxS = Math.max(100, myScore, oppScore);
    const marginBonus = Number((Math.max(0, Math.min(1, (myScore - oppScore) / maxS)) * 0.35).toFixed(3));
    const oppWeight = Number(Math.max(0.65, Math.min(1.35, 1 + (0.5 - expected) * 0.85)).toFixed(3));
    const finalArenaPoints =
      pvpFatigue === 0
        ? 0
        : Math.max(5, Math.round(45 * tierMult * (1 + marginBonus) * oppWeight * botFactor * bullyCap * pvpFatigue));
    notes.push(`Thắng WordCrush Tầng ${difficulty} (${tierMult}×) · Hệ số đối thủ ${oppWeight}×`);
    if (oppIsBot) notes.push('Đấu Bot AI: hệ số 0.85×');
    if (bullyCap < 1) notes.push('Chênh lệch MMR > 400: giảm 50% AP chống farm điểm.');
    if (pvpFatigue === 0) notes.push('Đã chạm giới hạn 40 trận PvP nhận điểm hôm nay.');
    else if (pvpFatigue < 1) notes.push('Giảm dần chống cày PvP (≥25 trận/ngày): còn 20% điểm.');
    return {
      outcome,
      newMmr,
      newRd,
      breakdown: {
        playType: 'pvp', mode: 'wordcrush-pvp', difficulty, basePoints: 45, difficultyMultiplier: tierMult,
        accuracyFactor: 1 + marginBonus, speedFactor: 1, comboFactor: 1, fatigueMultiplier: pvpFatigue, smurfMultiplier: bullyCap,
        opponentWeight: oppWeight, botFactor, closeMatchRelief: 1, forfeitMultiplier: 1,
        finalArenaPoints, mmrDelta, notes,
      },
    };
  }

  if (outcome === 'draw') {
    const finalArenaPoints =
      pvpFatigue === 0 ? 0 : Math.max(2, Math.round(12 * tierMult * botFactor * pvpFatigue));
    notes.push('Hòa điểm kịch tính!');
    if (pvpFatigue === 0) notes.push('Đã chạm giới hạn 40 trận PvP nhận điểm hôm nay.');
    else if (pvpFatigue < 1) notes.push('Giảm dần chống cày PvP (≥25 trận/ngày): còn 20% điểm.');
    return {
      outcome,
      newMmr,
      newRd,
      breakdown: {
        playType: 'pvp', mode: 'wordcrush-pvp', difficulty, basePoints: 12, difficultyMultiplier: tierMult,
        accuracyFactor: 1, speedFactor: 1, comboFactor: 1, fatigueMultiplier: pvpFatigue, smurfMultiplier: 1,
        opponentWeight: 1, botFactor, closeMatchRelief: 1, forfeitMultiplier: 1,
        finalArenaPoints, mmrDelta, notes,
      },
    };
  }

  const oppWeight = Number(Math.max(0.7, Math.min(1.3, 1 + (expected - 0.5) * 0.7)).toFixed(3));
  const isClose = !forfeited && oppScore > 0 && myScore >= oppScore * 0.85;
  const closeMatchRelief = isClose ? 0.75 : 1.0;
  const forfeitMultiplier = forfeited ? 1.25 : 1.0;
  const penalty = Math.max(4, Math.round(24 * tierMult * oppWeight * botFactor * closeMatchRelief * forfeitMultiplier));
  notes.push(`Thua trận PvP Tầng ${difficulty}: trừ ${penalty} AP`);
  if (isClose) notes.push('Thua sát nút (≥85% điểm đối thủ): giảm 25% mức phạt.');
  if (forfeited) notes.push('Bỏ trận giữa chừng: chịu phạt 1.25×.');

  return {
    outcome,
    newMmr,
    newRd,
    breakdown: {
      playType: 'pvp', mode: 'wordcrush-pvp', difficulty, basePoints: 24, difficultyMultiplier: tierMult,
      accuracyFactor: 1, speedFactor: 1, comboFactor: 1, fatigueMultiplier: 1, smurfMultiplier: 1,
      opponentWeight: oppWeight, botFactor, closeMatchRelief, forfeitMultiplier,
      finalArenaPoints: -penalty, mmrDelta, notes,
    },
  };
}

function createPrng(seed) {
  let a = (seed >>> 0) || 1337;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulateBotProgress(bot, seed, elapsedSec, durationSec) {
  const clamped = Math.max(0, Math.min(elapsedSec, durationSec));
  const rng = createPrng(seed + bot.tier * 31337);
  let t = 3.2;
  let score = 0;
  let wordsCrushed = 0;
  let combo = 0;
  let bestCombo = 0;
  let attempts = 0;
  let latestEvent = null;
  const avgInterval = 60 / bot.wordsPerMinute;
  const tierMult = DIFFICULTY_MULTIPLIERS[bot.tier] || 1.0;

  while (t <= clamped && t < durationSec) {
    attempts++;
    if (rng() <= bot.accuracy) {
      wordsCrushed++;
      combo = rng() <= bot.comboChance ? combo + 1 : 1;
      bestCombo = Math.max(bestCombo, combo);
      const pts = Math.round((85 + bot.avgWordLen * 28) * tierMult + Math.min(combo - 1, 5) * 24);
      const atk = rng() < bot.attackChance ? 65 : 0;
      score += pts + atk;
      if (atk > 0) latestEvent = `${bot.avatarEmoji} ${bot.name} tung combo ×${combo} (+${pts + atk}đ)!`;
    } else {
      combo = 0;
    }
    t += avgInterval * (0.65 + rng() * 0.7);
  }

  return {
    score,
    wordsCrushed,
    bestCombo,
    accuracy: attempts > 0 ? Math.round((wordsCrushed / attempts) * 100) : Math.round(bot.accuracy * 100),
    done: elapsedSec >= durationSec,
    latestEvent,
  };
}

function toInitials(name) {
  const parts = String(name || 'KTN').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'KT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function createId(prefix) {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 12)
    : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now()}-${rand}`;
}

export async function handleArenaRequest(request, env, ctx, deps) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // 0. GET /api/ktn/arena/pvp/ws/:matchId (Cloudflare Durable Object WebSocket Hibernation)
  if (path.startsWith('/api/ktn/arena/pvp/ws/') && method === 'GET') {
    const matchId = decodeURIComponent(path.slice('/api/ktn/arena/pvp/ws/'.length)).trim();
    if (!matchId) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_MATCH_ID' }, 400);
    }
    let wsSession = await deps.extractSessionFromRequest(request, env).catch(() => null);
    if (!wsSession) {
      const qsToken = String(url.searchParams.get('token') || '').trim();
      if (qsToken) {
        const authReq = new Request(request.url, {
          method: 'GET',
          headers: { Authorization: `Bearer ${qsToken}` },
        });
        wsSession = await deps.extractSessionFromRequest(authReq, env).catch(() => null);
      }
    }
    if (!wsSession || !wsSession.email) {
      return deps.jsonResponse({
        ok: false,
        error: 'UNAUTHORIZED',
        message: 'Vui lòng đăng nhập hợp lệ để kết nối phòng đấu trực tuyến.'
      }, 401);
    }
    if (!env?.KTN_ARENA_MATCH) {
      return deps.jsonResponse({ ok: false, error: 'WS_UNAVAILABLE' }, 426);
    }
    const reqEmail = deps.normalizeEmail(wsSession.email);
    const mRes = await deps.supabaseRequest(env, `ktn_arena_matches?id=eq.${encodeURIComponent(matchId)}&limit=1`);
    const m = Array.isArray(mRes?.data) ? mRes.data[0] : null;
    if (!m) {
      return deps.jsonResponse({ ok: false, error: 'NOT_FOUND' }, 404);
    }
    const isP1 = Boolean(reqEmail && String(m.player1_email || '').toLowerCase() === reqEmail);
    const isP2 = Boolean(reqEmail && String(m.player2_email || '').toLowerCase() === reqEmail);
    if (!isP1 && !isP2) {
      return deps.jsonResponse({ ok: false, error: 'FORBIDDEN' }, 403);
    }
    const side = isP2 ? 'p2' : 'p1';
    const playerName = isP2 ? m.player2_name : m.player1_name;
    const stub = env.KTN_ARENA_MATCH.get(env.KTN_ARENA_MATCH.idFromName(matchId));
    const doUrl = new URL('https://do/ws');
    doUrl.searchParams.set('email', reqEmail);
    doUrl.searchParams.set('side', side);
    doUrl.searchParams.set('name', String(playerName || 'Học viên KTN'));
    return stub.fetch(new Request(doUrl.toString(), request));
  }

  // 1. GET /api/ktn/arena/leaderboard (Public/Student/Teacher read with Edge SWR Cache)
  if (path === '/api/ktn/arena/leaderboard' && method === 'GET') {
    const periodParam = url.searchParams.get('period') || 'week';
    const period = ['day', 'week', 'month', 'quarter', 'year'].includes(periodParam) ? periodParam : 'week';
    const scope = url.searchParams.get('scope') === 'class' ? 'class' : 'global';
    const trackParam = url.searchParams.get('track') || 'overall';
    const track = trackParam === 'pvp' || trackParam === 'solo' ? trackParam : 'overall';
    const classCode = String(url.searchParams.get('classCode') || '').trim().toUpperCase();
    const limit = Math.max(5, Math.min(100, Number(url.searchParams.get('limit') || 50)));
    const session = await deps.extractSessionFromRequest(request, env).catch(() => null);
    const window = getPeriodWindow(period);

    if (scope === 'class' && !classCode) {
      const isAuthenticatedViewer = Boolean(session && session.email);
      return deps.jsonResponse({
        ok: true,
        period,
        window,
        scope,
        track,
        entries: [],
        me: null,
        cohort: null,
        rival: null,
        classCup: [],
        totalPlayers: 0,
        edgeCached: false,
      }, 200, {
        'Cache-Control': isAuthenticatedViewer
          ? 'private, no-store'
          : 'public, max-age=30, s-maxage=60, stale-while-revalidate=120',
        'X-KTN-Arena-Cache': 'EMPTY-CLASS',
      });
    }

    if (scope === 'class' && classCode) {
      KNOWN_CLASS_CODES_FOR_CACHE.add(classCode);
    }

    const cacheKey = `${period}:${scope}:${track}:${scope === 'class' ? classCode : '*'}:${window.startIso}`;
    const bypassRequester = url.searchParams.get('nocache') === '1'
      ? await deps.extractSessionFromRequest(request, env).catch(() => null)
      : null;
    const bypassCache = Boolean(
      url.searchParams.get('nocache') === '1' &&
      bypassRequester &&
      (bypassRequester.role === 'admin' || bypassRequester.role === 'teacher')
    );
    const cached = !bypassCache ? LEADERBOARD_EDGE_CACHE.get(cacheKey) : null;
    const edgeCacheKey = !bypassCache ? buildArenaEdgeCacheKey(env, cacheKey) : null;
    let baseRows = null;
    let cacheSource = 'MISS';
    if (cached && Date.now() - cached.cachedAtMs < LEADERBOARD_CACHE_TTL_MS) {
      baseRows = cached.rows;
      cacheSource = 'MEM-HIT';
    } else if (edgeCacheKey) {
      const edgeRes = await caches.default.match(edgeCacheKey).catch(() => null);
      if (edgeRes) {
        const edgeJson = await edgeRes.json().catch(() => null);
        if (Array.isArray(edgeJson?.rows)) {
          baseRows = edgeJson.rows;
          LEADERBOARD_EDGE_CACHE.set(cacheKey, { cachedAtMs: Date.now(), rows: baseRows });
          cacheSource = 'EDGE-HIT';
        }
      }
    }

      if (!baseRows) {
      const needFreshStudentMap = Date.now() - STUDENT_CLASS_MAP_CACHE.cachedAtMs > 60_000;
      const [, profRes, evtRes, enrolledStuRes] = await Promise.all([
        refreshStaffArenaEmailCache(env, deps),
        fetchArenaPaginated(
          env,
          deps,
          'ktn_arena_profiles?select=student_email,display_name,class_code,mmr,best_difficulty&order=mmr.desc'
        ),
        fetchArenaPaginated(
          env,
          deps,
          `ktn_arena_score_events?select=student_email,play_type,points_delta,difficulty,accuracy,is_win&created_at=gte.${encodeURIComponent(window.startIso)}&created_at=lt.${encodeURIComponent(window.endIso)}&order=created_at.desc`
        ),
        needFreshStudentMap
          ? fetchArenaPaginated(env, deps, 'ktn_students?select=email,class_code,enrolled_classes').catch(() => ({ data: null }))
          : Promise.resolve({ data: null }),
      ]);

      if (Array.isArray(enrolledStuRes?.data)) {
        const nextMap = new Map();
        for (const sr of enrolledStuRes.data) {
          const sEmail = String(sr?.email || '').trim().toLowerCase();
          if (!sEmail) continue;
          const primaryCls = String(sr?.class_code || '').trim().toUpperCase();
          const secList = Array.isArray(sr?.enrolled_classes)
            ? sr.enrolled_classes.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)
            : [];
          const allClasses = Array.from(new Set([primaryCls, ...secList].filter(Boolean)));
          nextMap.set(sEmail, { primaryClass: primaryCls || allClasses[0] || '', allClasses });
        }
        STUDENT_CLASS_MAP_CACHE.byEmail = nextMap;
        STUDENT_CLASS_MAP_CACHE.cachedAtMs = Date.now();
      }

      const multiClassEmailSet = new Set();
      if (scope === 'class' && classCode) {
        for (const [sEmail, info] of STUDENT_CLASS_MAP_CACHE.byEmail.entries()) {
          if (info.allClasses.includes(classCode)) {
            multiClassEmailSet.add(sEmail);
          }
        }
      }

      const profiles = Array.isArray(profRes?.data) ? profRes.data : [];
      const events = Array.isArray(evtRes?.data) ? evtRes.data : [];

      const agg = new Map();
      for (const ev of events) {
        if (track === 'pvp' && ev.play_type !== 'pvp') continue;
        if (track === 'solo' && ev.play_type !== 'solo') continue;
        const email = String(ev.student_email || '').toLowerCase();
        if (!email) continue;
        const cur = agg.get(email) || { points: 0, games: 0, wins: 0, losses: 0, bestDiff: 1, accSum: 0 };
        cur.points += Number(ev.points_delta || 0);
        cur.games += 1;
        if (ev.play_type === 'pvp' && ev.is_win === true) cur.wins += 1;
        if (ev.play_type === 'pvp' && ev.is_win === false) cur.losses += 1;
        cur.bestDiff = Math.max(cur.bestDiff, clampTier(ev.difficulty));
        cur.accSum += Number(ev.accuracy || 0);
        agg.set(email, cur);
      }

      baseRows = [];
      for (const p of profiles) {
        const email = String(p.student_email || '').toLowerCase();
        if (isExcludedLeaderboardEmail(email)) continue;
        const stuInfo = STUDENT_CLASS_MAP_CACHE.byEmail.get(email);
        const pClass = String(p.class_code || '').toUpperCase() || stuInfo?.primaryClass || '';
        if (scope === 'class' && (!classCode || (pClass !== classCode && !multiClassEmailSet.has(email)))) continue;
        const resolvedDisplayClass = (scope === 'class' && classCode && multiClassEmailSet.has(email)) ? classCode : pClass;
        const enrolledClasses = Array.from(new Set([pClass, ...(stuInfo?.allClasses || [])].filter(Boolean)));
        const st = agg.get(email);
        if (!st || st.games === 0) continue;
        const wins = st.wins;
        const losses = st.losses;
        const totalPvp = wins + losses;
        const mmr = Number(p.mmr || 1000);
        const cleanName = sanitizeLeaderboardDisplayName(p.display_name);
        baseRows.push({
          _rawEmail: email,
          _enrolledClasses: enrolledClasses,
          displayName: cleanName,
          avatarInitials: toInitials(cleanName),
          classCode: resolvedDisplayClass,
          mmr,
          rankTier: getRankTier(mmr),
          arenaPoints: Math.max(0, Math.round(st.points)),
          gamesPlayed: st.games,
          pvpWins: wins,
          pvpLosses: losses,
          winRate: totalPvp > 0 ? Math.round((wins / totalPvp) * 100) : 0,
          bestDifficulty: Math.max(clampTier(p.best_difficulty), st.bestDiff),
          avgAccuracy: Math.round(st.accSum / st.games),
        });
      }

      baseRows.sort((a, b) => {
        if (track === 'pvp') return b.mmr - a.mmr || b.arenaPoints - a.arenaPoints || b.pvpWins - a.pvpWins;
        return b.arenaPoints - a.arenaPoints || b.mmr - a.mmr || b.pvpWins - a.pvpWins;
      });

      if (LEADERBOARD_EDGE_CACHE.size >= 60) {
        const oldestKey = LEADERBOARD_EDGE_CACHE.keys().next().value;
        if (oldestKey) LEADERBOARD_EDGE_CACHE.delete(oldestKey);
      }
      LEADERBOARD_EDGE_CACHE.set(cacheKey, { cachedAtMs: Date.now(), rows: baseRows });
      if (edgeCacheKey) {
        const putPromise = caches.default.put(
          edgeCacheKey,
          new Response(JSON.stringify({ rows: baseRows, cachedAtMs: Date.now() }), {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'public, max-age=60',
            },
          })
        ).catch(() => null);
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
        else await putPromise;
      }
    }

    const viewerEmail = session?.email ? String(session.email).toLowerCase() : '';
    const isStaffViewer = session?.role === 'admin' || session?.role === 'teacher';
    const rowsWithEnrollments = baseRows.map((r, i) => {
      const { _rawEmail, _enrolledClasses, ...publicFields } = r;
      const isMe = Boolean(viewerEmail && viewerEmail === _rawEmail);
      return {
        rank: i + 1,
        ...publicFields,
        _enrolledClasses,
        studentEmail: (isMe || isStaffViewer) ? _rawEmail : maskArenaPlayerKey(_rawEmail),
        isMe,
      };
    });

    const meIdx = viewerEmail ? rowsWithEnrollments.findIndex((r) => r.isMe) : -1;
    const { cohort: rawCohort, rival, classCup } = buildLeagueAndClassMeta(rowsWithEnrollments, meIdx);
    const stripInternal = ({ _enrolledClasses, ...cleanRow }) => cleanRow;
    const rankedRows = rowsWithEnrollments.map(stripInternal);
    const cohort = rawCohort
      ? { ...rawCohort, entries: rawCohort.entries.map(stripInternal) }
      : null;
    const entries = rankedRows.slice(0, limit);
    const me = meIdx >= 0 ? rankedRows[meIdx] : null;
    const isAuthenticatedViewer = Boolean(session && viewerEmail);
    const responseHeaders = {
      'Cache-Control': isAuthenticatedViewer
        ? 'private, no-store'
        : 'public, max-age=30, s-maxage=60, stale-while-revalidate=120',
      'X-KTN-Arena-Cache': bypassCache ? 'BYPASS' : cacheSource,
    };

    return deps.jsonResponse({
      ok: true,
      period,
      window,
      scope,
      track,
      entries,
      me,
      cohort,
      rival,
      classCup,
      totalPlayers: rankedRows.length,
      edgeCached: cacheSource !== 'MISS',
    }, 200, responseHeaders);
  }

  // Remaining routes require authenticated KTN session
  const session = await deps.extractSessionFromRequest(request, env);
  if (!session || !session.email) {
    return deps.jsonResponse({ ok: false, error: 'UNAUTHORIZED', message: 'Vui lòng đăng nhập để tham gia xếp hạng.' }, 401);
  }
  const email = deps.normalizeEmail(session.email);
  const displayName = String(session.name || session.email.split('@')[0] || 'Học viên KTN').trim();
  const classCode = String(session.classCode || '').trim().toUpperCase();

  if (session.role !== 'student' && email) {
    STAFF_ARENA_EMAIL_CACHE.emails.add(email);
  }

  // 1b. GET /api/ktn/arena/class-activity (Thống kê mức độ tham gia Đấu trường theo lớp cho Giáo viên / Quản lý)
  if (path === '/api/ktn/arena/class-activity' && method === 'GET') {
    if (session.role !== 'teacher' && session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'FORBIDDEN', message: 'Chỉ Giáo viên hoặc Quản lý mới xem được thống kê lớp.' }, 403);
    }
    const targetClass = String(url.searchParams.get('classCode') || classCode || '').trim().toUpperCase();
    const periodParam = url.searchParams.get('period') || 'week';
    const period = ['day', 'week', 'month', 'quarter', 'year'].includes(periodParam) ? periodParam : 'week';
    const window = getPeriodWindow(period);
    if (!targetClass) {
      return deps.jsonResponse({
        ok: true,
        classCode: '',
        period,
        window,
        totalStudents: 0,
        activeCount: 0,
        inactiveCount: 0,
        activeStudents: [],
        inactiveStudents: [],
      });
    }
    await refreshStaffArenaEmailCache(env, deps);
    const [stuRes, evtRes] = await Promise.all([
      fetchArenaPaginated(env, deps, 'ktn_students?select=email,name,code,class_code,enrolled_classes').catch(() => ({ data: [] })),
      fetchArenaPaginated(
        env,
        deps,
        `ktn_arena_score_events?select=student_email,play_type,points_delta,accuracy,created_at&created_at=gte.${encodeURIComponent(window.startIso)}&created_at=lt.${encodeURIComponent(window.endIso)}&order=created_at.desc`
      ).catch(() => ({ data: [] })),
    ]);
    const rawStudents = Array.isArray(stuRes?.data) ? stuRes.data : [];
    const classStudents = [];
    const seenStu = new Set();
    for (const s of rawStudents) {
      const sEmail = String(s?.email || '').trim().toLowerCase();
      if (!sEmail || seenStu.has(sEmail) || isExcludedLeaderboardEmail(sEmail)) continue;
      const primary = String(s?.class_code || '').trim().toUpperCase();
      const extra = Array.isArray(s?.enrolled_classes)
        ? s.enrolled_classes.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)
        : [];
      if (primary !== targetClass && !extra.includes(targetClass)) continue;
      seenStu.add(sEmail);
      classStudents.push({
        studentEmail: sEmail,
        displayName: sanitizeLeaderboardDisplayName(s?.name || sEmail.split('@')[0]),
        studentCode: String(s?.code || '').trim(),
      });
    }
    const statsByEmail = new Map();
    for (const ev of Array.isArray(evtRes?.data) ? evtRes.data : []) {
      const evEmail = String(ev?.student_email || '').trim().toLowerCase();
      if (!seenStu.has(evEmail)) continue;
      const cur = statsByEmail.get(evEmail) || { gamesPlayed: 0, pvpGames: 0, soloGames: 0, arenaPoints: 0, accSum: 0, lastPlayedAt: null };
      cur.gamesPlayed += 1;
      if (ev.play_type === 'pvp') cur.pvpGames += 1;
      else cur.soloGames += 1;
      cur.arenaPoints += Number(ev.points_delta || 0);
      cur.accSum += Number(ev.accuracy || 0);
      if (!cur.lastPlayedAt || String(ev.created_at || '') > cur.lastPlayedAt) {
        cur.lastPlayedAt = ev.created_at || null;
      }
      statsByEmail.set(evEmail, cur);
    }
    const activeStudents = [];
    const inactiveStudents = [];
    for (const stu of classStudents) {
      const st = statsByEmail.get(stu.studentEmail);
      if (st && st.gamesPlayed > 0) {
        activeStudents.push({
          ...stu,
          gamesPlayed: st.gamesPlayed,
          pvpGames: st.pvpGames,
          soloGames: st.soloGames,
          arenaPoints: Math.max(0, Math.round(st.arenaPoints)),
          avgAccuracy: Math.round(st.accSum / st.gamesPlayed),
          lastPlayedAt: st.lastPlayedAt,
        });
      } else {
        inactiveStudents.push(stu);
      }
    }
    activeStudents.sort((a, b) => b.arenaPoints - a.arenaPoints || b.gamesPlayed - a.gamesPlayed);
    inactiveStudents.sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'));
    return deps.jsonResponse({
      ok: true,
      classCode: targetClass,
      period,
      window,
      totalStudents: classStudents.length,
      activeCount: activeStudents.length,
      inactiveCount: inactiveStudents.length,
      activeStudents,
      inactiveStudents,
    });
  }

  async function ensureProfile() {
    if (session.role !== 'student') {
      return {
        student_email: email,
        display_name: displayName,
        class_code: classCode,
        mmr: 1000,
        rd: 200,
        volatility: 0.06,
        peak_mmr: 1000,
        pvp_wins: 0,
        pvp_losses: 0,
        pvp_draws: 0,
        pvp_streak: 0,
        best_pvp_streak: 0,
        solo_games_played: 0,
        total_arena_points: 0,
        best_difficulty: 1,
        _isStaff: true,
      };
    }
    const res = await deps.supabaseRequest(env, `ktn_arena_profiles?student_email=eq.${encodeURIComponent(email)}&limit=1`);
    const existing = Array.isArray(res?.data) ? res.data[0] : null;
    if (existing) {
      const patch = {};
      if (displayName && displayName !== String(existing.display_name || '').trim()) {
        patch.display_name = displayName;
      }
      if (classCode !== String(existing.class_code || '').trim().toUpperCase()) {
        patch.class_code = classCode;
      }
      if (Object.keys(patch).length > 0) {
        patch.updated_at = new Date().toISOString();
        await deps.supabaseRequest(env, `ktn_arena_profiles?student_email=eq.${encodeURIComponent(email)}`, {
          method: 'PATCH',
          body: patch,
        }).catch(() => null);
        return { ...existing, ...patch };
      }
      return existing;
    }
    const created = {
      student_email: email,
      display_name: displayName,
      class_code: classCode,
      mmr: 1000,
      rd: 200,
      volatility: 0.06,
      peak_mmr: 1000,
      pvp_wins: 0,
      pvp_losses: 0,
      pvp_draws: 0,
      pvp_streak: 0,
      best_pvp_streak: 0,
      solo_games_played: 0,
      total_arena_points: 0,
      best_difficulty: 1,
      updated_at: new Date().toISOString(),
    };
    await deps.supabaseRequest(env, 'ktn_arena_profiles', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: [created],
    });
    return created;
  }

  // 2. GET /api/ktn/arena/profile
  if (path === '/api/ktn/arena/profile' && method === 'GET') {
    if (session.role !== 'student') {
      const mmr = 1000;
      return deps.jsonResponse({
        ok: true,
        readOnly: true,
        profile: {
          studentEmail: email,
          displayName,
          classCode,
          mmr,
          rd: 200,
          peakMmr: mmr,
          pvpWins: 0,
          pvpLosses: 0,
          pvpDraws: 0,
          pvpStreak: 0,
          bestPvpStreak: 0,
          soloGamesPlayed: 0,
          totalArenaPoints: 0,
          bestDifficulty: 1,
          rankTier: getRankTier(mmr),
          gamesPlayedToday: 0,
        },
        rankTier: getRankTier(mmr),
        todayGamesPlayed: 0,
        pvpGamesToday: 0,
        fatigueMultiplier: 1.0,
      });
    }
    const prof = await ensureProfile();
    const todayStart = getPeriodWindow('day').startIso;
    const evtRes = await deps.supabaseRequest(
      env,
      `ktn_arena_score_events?student_email=eq.${encodeURIComponent(email)}&created_at=gte.${encodeURIComponent(todayStart)}&select=play_type,points_delta,created_at&order=created_at.desc`
    );
    const events = Array.isArray(evtRes?.data) ? evtRes.data : [];
    const soloGamesToday = events.filter((e) => e.play_type === 'solo').length;
    const pvpGamesToday = events.filter((e) => e.play_type === 'pvp').length;
    const mmr = Number(prof.mmr || 1000);
    return deps.jsonResponse({
      ok: true,
      profile: {
        studentEmail: email,
        displayName: prof.display_name || displayName,
        classCode: prof.class_code || classCode,
        mmr,
        rd: Number(prof.rd || 200),
        peakMmr: Number(prof.peak_mmr || mmr),
        pvpWins: Number(prof.pvp_wins || 0),
        pvpLosses: Number(prof.pvp_losses || 0),
        pvpDraws: Number(prof.pvp_draws || 0),
        pvpStreak: Number(prof.pvp_streak || 0),
        bestPvpStreak: Number(prof.best_pvp_streak || 0),
        soloGamesPlayed: Number(prof.solo_games_played || 0),
        totalArenaPoints: Number(prof.total_arena_points || 0),
        bestDifficulty: clampTier(prof.best_difficulty),
        rankTier: getRankTier(mmr),
        gamesPlayedToday: soloGamesToday,
      },
      rankTier: getRankTier(mmr),
      todayGamesPlayed: soloGamesToday,
      pvpGamesToday,
      fatigueMultiplier: getFatigueMultiplier(soloGamesToday),
    });
  }

  // 3. POST /api/ktn/arena/session/start
  if (path === '/api/ktn/arena/session/start' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const mode = String(body?.mode || 'wordcrush-solo');
    const difficulty = clampTier(body?.difficulty);
    const levelId = String(body?.levelId || 'hsk1').toLowerCase();
    const seed = Math.floor(100000 + Math.random() * 899999);
    const startedAt = new Date().toISOString();

    if (session.role !== 'student') {
      return deps.jsonResponse({
        ok: true,
        sessionId: createId('KTNDEMO'),
        seed,
        startedAt,
        unranked: true,
        practiceMode: true,
      });
    }

    const sessionId = createId('KTNSESS');

    await ensureProfile();
    await deps.supabaseRequest(env, 'ktn_arena_sessions', {
      method: 'POST',
      body: [{
        id: sessionId,
        student_email: email,
        mode,
        play_type: 'solo',
        difficulty,
        level_id: levelId,
        seed,
        status: 'active',
        started_at: startedAt,
      }],
    });

    return deps.jsonResponse({ ok: true, sessionId, seed, startedAt });
  }

  // 4. POST /api/ktn/arena/session/finish
  if (path === '/api/ktn/arena/session/finish' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const sessionId = String(body?.sessionId || '').trim();
    if (!sessionId) {
      return deps.jsonResponse({ ok: false, error: 'MISSING_SESSION_ID', message: 'Thiếu mã phiên chơi hợp lệ.' }, 400);
    }
    const submittedCorrectCount = body?.correctCount ?? body?.wordsCrushed;
    if (session.role !== 'student') {
      const mode = String(body?.mode || 'speed-blitz');
      const difficulty = clampTier(body?.difficulty);
      const durationMs = Math.max(1000, Number(body?.durationMs || 60000));
      const verified = sanitizeVerifiedScore({
        mode,
        difficulty,
        rawScore: body?.rawScore,
        wordsCrushed: submittedCorrectCount,
        bestCombo: body?.bestCombo,
        durationMs,
      });
      const accuracy = Math.max(0, Math.min(100, Number(body?.accuracy || 0)));
      const breakdown = computeSoloBreakdown({
        mode,
        difficulty,
        rawScore: verified.rawScore,
        accuracy,
        bestCombo: verified.bestCombo,
        durationMs: verified.durationMs,
        gamesPlayedToday: 0,
        playerMmr: 1000,
        correctCount: verified.wordsCrushed || undefined,
        noSpeedBonus: false,
        dailySoloApRemaining: MAX_DAILY_SOLO_AP,
      });
      return deps.jsonResponse({
        ok: true,
        unranked: true,
        practiceMode: true,
        breakdown,
        dailyGamesUsed: 0,
        rankTier: getRankTier(1000),
      });
    }
    const existingSessRes = await deps.supabaseRequest(
      env,
      `ktn_arena_sessions?id=eq.${encodeURIComponent(sessionId)}&student_email=eq.${encodeURIComponent(email)}&limit=1`
    );
    const dbSession = Array.isArray(existingSessRes?.data) && existingSessRes.data[0] ? existingSessRes.data[0] : null;
    if (!dbSession) {
      return deps.jsonResponse({
        ok: false,
        error: 'SESSION_ALREADY_COMPLETED',
        message: 'Phiên chơi này đã được ghi nhận điểm hoặc không hợp lệ.'
      }, 409);
    }
    if (dbSession.status === 'completed') {
      const prof = await ensureProfile();
      const savedBreakdown = computeSoloBreakdown({
        mode: String(dbSession.mode || body?.mode || 'speed-blitz'),
        difficulty: clampTier(dbSession.difficulty ?? body?.difficulty),
        rawScore: Number(dbSession.raw_score || 0),
        accuracy: Number(dbSession.accuracy || 0),
        bestCombo: Number(dbSession.best_combo || 0),
        durationMs: Number(dbSession.duration_ms || 30000),
        gamesPlayedToday: 0,
        playerMmr: Number(prof.mmr || 1000),
      });
      const replayedBreakdown = {
        ...savedBreakdown,
        finalArenaPoints: Number(dbSession.arena_points_delta ?? savedBreakdown.finalArenaPoints),
      };
      if (body?.idempotentRetry === true) {
        return deps.jsonResponse({
          ok: true,
          idempotentReplay: true,
          breakdown: replayedBreakdown,
          rankTier: getRankTier(prof.mmr),
        });
      }
      return deps.jsonResponse({
        ok: false,
        error: 'SESSION_ALREADY_COMPLETED',
        message: 'Phiên chơi này đã được ghi nhận điểm hoặc không hợp lệ.',
        breakdown: replayedBreakdown,
      }, 409);
    }
    if (dbSession.status !== 'active') {
      return deps.jsonResponse({
        ok: false,
        error: 'SESSION_ALREADY_COMPLETED',
        message: 'Phiên chơi này đã được ghi nhận điểm hoặc không hợp lệ.'
      }, 409);
    }
    const mode = String(dbSession.mode || body?.mode || 'speed-blitz');
    const difficulty = clampTier(dbSession.difficulty ?? body?.difficulty);
    const levelId = String(dbSession.level_id || body?.levelId || 'hsk1').toLowerCase();
    const dbStartedMs = Date.parse(dbSession.started_at || '');
    const actualServerElapsedMs = Number.isFinite(dbStartedMs)
      ? Math.max(0, Date.now() - dbStartedMs)
      : Number(body?.durationMs || 60000);
    const noSpeedBonus = Number.isFinite(dbStartedMs) && actualServerElapsedMs < 5000;
    const serverElapsedMs = Number.isFinite(dbStartedMs)
      ? Math.max(1000, actualServerElapsedMs + 2500)
      : Number(body?.durationMs || 60000);
    const requestedDurationMs = Number(body?.durationMs || serverElapsedMs);
    const boundedDurationMs = Number.isFinite(requestedDurationMs)
      ? Math.max(1000, Math.min(requestedDurationMs, serverElapsedMs))
      : serverElapsedMs;
    const verified = sanitizeVerifiedScore({
      mode,
      difficulty,
      rawScore: body?.rawScore,
      wordsCrushed: submittedCorrectCount,
      bestCombo: body?.bestCombo,
      durationMs: boundedDurationMs,
    });
    const rawScore = verified.rawScore;
    const accuracy = Math.max(0, Math.min(100, Number(body?.accuracy || 0)));
    const bestCombo = verified.bestCombo;
    const durationMs = verified.durationMs;

    const prof = await ensureProfile();
    const todayStart = getPeriodWindow('day').startIso;
    const evtRes = await deps.supabaseRequest(
      env,
      `ktn_arena_score_events?student_email=eq.${encodeURIComponent(email)}&created_at=gte.${encodeURIComponent(todayStart)}&select=play_type,points_delta`
    );
    const todayEvents = Array.isArray(evtRes?.data) ? evtRes.data : [];
    const soloEventsToday = todayEvents.filter((e) => e.play_type === 'solo');
    const todaySoloGamesPlayed = soloEventsToday.length;
    const todaySoloApEarned = soloEventsToday.reduce(
      (sum, e) => sum + Math.max(0, Number(e.points_delta || 0)),
      0
    );

    const breakdown = computeSoloBreakdown({
      mode,
      difficulty,
      rawScore,
      accuracy,
      bestCombo,
      durationMs,
      gamesPlayedToday: todaySoloGamesPlayed,
      playerMmr: Number(prof.mmr || 1000),
      correctCount: verified.wordsCrushed > 0 ? verified.wordsCrushed : undefined,
      noSpeedBonus,
      dailySoloApRemaining: Math.max(0, MAX_DAILY_SOLO_AP - todaySoloApEarned),
    });

    const nowIso = new Date().toISOString();
    const claimSessionRes = await deps.supabaseRequest(
      env,
      `ktn_arena_sessions?id=eq.${encodeURIComponent(sessionId)}&student_email=eq.${encodeURIComponent(email)}&status=eq.active`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          status: 'completed',
          completed_at: nowIso,
          raw_score: rawScore,
          accuracy,
          best_combo: bestCombo,
          duration_ms: durationMs,
          arena_points_delta: breakdown.finalArenaPoints,
        },
      }
    );
    if (!claimSessionRes?.ok || !Array.isArray(claimSessionRes.data) || claimSessionRes.data.length === 0) {
      return deps.jsonResponse({
        ok: false,
        error: 'SESSION_ALREADY_COMPLETED',
        message: 'Phiên chơi này đã được ghi nhận điểm hoặc không hợp lệ.'
      }, 409);
    }

    await deps.supabaseRequest(env, 'ktn_arena_score_events', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates',
      body: [{
        id: createId('KTNEVT'),
        student_email: email,
        session_id: sessionId,
        mode,
        play_type: 'solo',
        difficulty,
        level_id: levelId,
        points_delta: breakdown.finalArenaPoints,
        mmr_delta: 0,
        raw_score: rawScore,
        accuracy,
        is_win: null,
        created_at: nowIso,
      }],
    });

    // Re-read latest profile right before increment to minimize RMW window (BE-06)
    const freshProfRes = await deps.supabaseRequest(
      env,
      `ktn_arena_profiles?student_email=eq.${encodeURIComponent(email)}&limit=1`
    ).catch(() => null);
    const baseProf = (Array.isArray(freshProfRes?.data) && freshProfRes.data[0]) || prof;
    const nextTotal = Math.max(0, Number(baseProf.total_arena_points || 0) + breakdown.finalArenaPoints);
    const nextSolo = Number(baseProf.solo_games_played || 0) + 1;
    const nextBest = Math.max(clampTier(baseProf.best_difficulty), difficulty);

    await deps.supabaseRequest(env, `ktn_arena_profiles?student_email=eq.${encodeURIComponent(email)}`, {
      method: 'PATCH',
      body: {
        total_arena_points: nextTotal,
        solo_games_played: nextSolo,
        best_difficulty: nextBest,
        updated_at: nowIso,
      },
    });

    invalidateLeaderboardCache(env, ctx, [baseProf.class_code || classCode]);

    return deps.jsonResponse({
      ok: true,
      breakdown,
      dailyGamesUsed: todaySoloGamesPlayed + 1,
      rankTier: getRankTier(baseProf.mmr),
    });
  }

  // 4b. POST /api/ktn/arena/pvp/room (Tạo / Vào / Hủy phòng đấu 4 chữ số)
  if (path === '/api/ktn/arena/pvp/room' && method === 'POST') {
    const DO_BASE = ['https:', '//do'].join('');
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || 'create');
    const prof = await ensureProfile();
    const myMmr = Number(prof.mmr || 1000);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (action === 'cancel') {
      const roomCode = String(body?.roomCode || '').replace(/\D/g, '').slice(0, 4);
      const reqMatchId = String(body?.matchId || '').trim();
      const indexed = roomCode ? ROOM_CODE_INDEX.get(roomCode) : null;
      const targetMatchId = reqMatchId || indexed?.matchId || '';
      if (roomCode) ROOM_CODE_INDEX.delete(roomCode);
      if (targetMatchId) {
        await deps.supabaseRequest(
          env,
          `ktn_arena_matches?id=eq.${encodeURIComponent(targetMatchId)}&player1_email=eq.${encodeURIComponent(email)}&status=eq.waiting_room`,
          {
            method: 'PATCH',
            body: { status: 'abandoned', finished_at: nowIso },
          }
        ).catch(() => null);
        if (env?.KTN_ARENA_MATCH) {
          try {
            const stub = env.KTN_ARENA_MATCH.get(env.KTN_ARENA_MATCH.idFromName(targetMatchId));
            await stub.fetch(`${DO_BASE}/sync`, {
              method: 'POST',
              body: JSON.stringify({ side: 'p1', status: 'abandoned' }),
            });
          } catch {
            // ignore DO cleanup error
          }
        }
      }
      return deps.jsonResponse({ ok: true, status: 'cancelled' });
    }

    if (action === 'create') {
      const difficulty = clampTier(body?.difficulty || 2);
      const levelId = String(body?.levelId || 'lo1').toLowerCase();
      const matchId = createId('KTNROOM');
      let roomCode = String(Math.floor(1000 + Math.random() * 9000));
      for (let attempt = 0; attempt < 6; attempt++) {
        if (!ROOM_CODE_INDEX.has(roomCode)) {
          const dupCheck = await deps.supabaseRequest(
            env,
            `ktn_arena_matches?status=eq.waiting_room&player2_name=eq.${encodeURIComponent(`Đang chờ mã ${roomCode}...`)}&ends_at=gt.${encodeURIComponent(nowIso)}&limit=1`
          ).catch(() => ({ data: [] }));
          if (!Array.isArray(dupCheck?.data) || dupCheck.data.length === 0) {
            break;
          }
        }
        roomCode = String(Math.floor(1000 + Math.random() * 9000));
      }
      const durationSec = 90;
      const endsAtIso = new Date(nowMs + 300_000).toISOString();
      const matchRow = {
        id: matchId,
        game_mode: 'wordcrush-pvp',
        difficulty,
        level_id: levelId,
        board_seed: Math.floor(100000 + Math.random() * 899999),
        duration_sec: durationSec,
        player1_email: email,
        player1_name: displayName,
        player1_mmr: myMmr,
        player2_email: null,
        player2_is_bot: false,
        player2_name: `Đang chờ mã ${roomCode}...`,
        player2_mmr: myMmr,
        status: 'waiting_room',
        started_at: nowIso,
        ends_at: endsAtIso,
      };
      await deps.supabaseRequest(env, 'ktn_arena_matches', { method: 'POST', body: [matchRow] });
      ROOM_CODE_INDEX.set(roomCode, { matchId, createdAtMs: nowMs });
      if (env?.KTN_ARENA_MATCH) {
        try {
          const stub = env.KTN_ARENA_MATCH.get(env.KTN_ARENA_MATCH.idFromName(matchId));
          await stub.fetch(`${DO_BASE}/init`, {
            method: 'POST',
            body: JSON.stringify({
              matchId,
              roomCode,
              difficulty,
              levelId,
              boardSeed: matchRow.board_seed,
              durationSec,
              status: 'waiting',
              startedAt: nowIso,
              player1: { email, name: displayName, mmr: myMmr, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
            }),
          });
        } catch {
          // ignore DO warm errors
        }
      }
      return deps.jsonResponse({ ok: true, roomCode, matchId, difficulty, levelId, expiresAt: endsAtIso });
    }

    if (action === 'join') {
      const roomCode = String(body?.roomCode || '').replace(/\D/g, '').slice(0, 4);
      if (roomCode.length !== 4) {
        return deps.jsonResponse({ ok: false, error: 'ROOM_NOT_FOUND', message: 'Mã phòng 4 số không tồn tại hoặc đã hết hạn.' }, 404);
      }
      const indexed = ROOM_CODE_INDEX.get(roomCode);
      let m = null;
      if (indexed?.matchId) {
        const mRes = await deps.supabaseRequest(env, `ktn_arena_matches?id=eq.${encodeURIComponent(indexed.matchId)}&limit=1`);
        m = Array.isArray(mRes?.data) ? mRes.data[0] : null;
      }
      if (!m) {
        const fallbackRes = await deps.supabaseRequest(
          env,
          `ktn_arena_matches?status=eq.waiting_room&player2_name=eq.${encodeURIComponent(`Đang chờ mã ${roomCode}...`)}&order=started_at.desc&limit=1`
        );
        m = Array.isArray(fallbackRes?.data) ? fallbackRes.data[0] : null;
      }
      if (!m) {
        ROOM_CODE_INDEX.delete(roomCode);
        return deps.jsonResponse({ ok: false, error: 'ROOM_NOT_FOUND', message: 'Mã phòng 4 số không tồn tại hoặc đã hết hạn.' }, 404);
      }
      if (m.status !== 'waiting_room') {
        ROOM_CODE_INDEX.delete(roomCode);
        return deps.jsonResponse({ ok: false, error: 'ROOM_CLOSED', message: 'Phòng đấu đã bắt đầu hoặc không còn mở.' }, 404);
      }
      if (m.ends_at && Number.isFinite(Date.parse(m.ends_at)) && Date.parse(m.ends_at) < nowMs) {
        ROOM_CODE_INDEX.delete(roomCode);
        await deps.supabaseRequest(env, `ktn_arena_matches?id=eq.${encodeURIComponent(m.id)}&status=eq.waiting_room`, {
          method: 'PATCH',
          body: { status: 'abandoned' },
        }).catch(() => null);
        return deps.jsonResponse({ ok: false, error: 'ROOM_EXPIRED', message: 'Mã phòng 4 số đã hết hạn. Vui lòng tạo phòng mới.' }, 404);
      }
      if (String(m.player1_email || '').toLowerCase() === email) {
        return deps.jsonResponse({ ok: false, error: 'SELF_JOIN', message: 'Bạn đang là chủ phòng! Hãy chia sẻ mã này cho bạn học.' }, 400);
      }
      const durationSec = Number(m.duration_sec || 90);
      const nextEndsAt = new Date(nowMs + durationSec * 1000).toISOString();
      const joinDelta = {
        player2_email: email,
        player2_name: displayName,
        player2_mmr: myMmr,
        player2_is_bot: false,
        status: 'active',
        started_at: nowIso,
        ends_at: nextEndsAt,
      };
      const claimJoinRes = await deps.supabaseRequest(
        env,
        `ktn_arena_matches?id=eq.${encodeURIComponent(m.id)}&status=eq.waiting_room`,
        {
          method: 'PATCH',
          prefer: 'return=representation',
          body: joinDelta,
        }
      );
      ROOM_CODE_INDEX.delete(roomCode);
      if (!claimJoinRes?.ok || !Array.isArray(claimJoinRes.data) || claimJoinRes.data.length === 0) {
        return deps.jsonResponse({ ok: false, error: 'ROOM_CLOSED', message: 'Phòng đấu vừa đủ người hoặc đã bắt đầu.' }, 409);
      }
      const updated = claimJoinRes.data[0];
      if (env?.KTN_ARENA_MATCH) {
        try {
          const stub = env.KTN_ARENA_MATCH.get(env.KTN_ARENA_MATCH.idFromName(m.id));
          const joinPayload = {
            startedAt: nowIso,
            player2: { email, name: displayName, mmr: myMmr, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
          };
          const doJoinRes = await stub.fetch(`${DO_BASE}/join`, {
            method: 'POST',
            body: JSON.stringify(joinPayload),
          });
          if (doJoinRes && doJoinRes.status === 404) {
            await stub.fetch(`${DO_BASE}/init`, {
              method: 'POST',
              body: JSON.stringify({
                matchId: m.id,
                roomCode,
                difficulty: m.difficulty || 'easy',
                levelId: m.level_id || 'hsk1',
                boardSeed: m.board_seed || '',
                durationSec,
                status: 'active',
                startedAt: nowIso,
                player1: {
                  email: String(m.player1_email || '').toLowerCase(),
                  name: m.player1_name || 'Người chơi 1',
                  mmr: Number(m.player1_mmr || 1000),
                  score: Number(m.player1_score || 0),
                  wordsCrushed: Number(m.player1_words || 0),
                  bestCombo: Number(m.player1_combo || 0),
                  accuracy: Number(m.player1_accuracy || 100),
                  done: false,
                },
                player2: joinPayload.player2,
              }),
            });
          }
        } catch {
          // ignore DO join errors
        }
      }
      await refreshStaffArenaEmailCache(env, deps);
      const joinerIsStaff = session.role !== 'student';
      const isExhibitionRoom = Boolean(
        updated.unranked ||
        joinerIsStaff ||
        isExcludedLeaderboardEmail(updated.player1_email) ||
        isExcludedLeaderboardEmail(email)
      );
      return deps.jsonResponse({
        ok: true,
        status: 'matched',
        roomCode,
        unranked: isExhibitionRoom,
        match: {
          id: updated.id,
          roomCode,
          unranked: isExhibitionRoom,
          difficulty: clampTier(updated.difficulty),
          levelId: updated.level_id || 'lo1',
          boardSeed: Number(updated.board_seed),
          durationSec,
          status: 'active',
          startedAt: nowIso,
          endsAt: updated.ends_at,
          remainingSec: durationSec,
          isBot: false,
          isGhost: false,
          player1: { email: updated.player1_email, name: updated.player1_name, mmr: Number(updated.player1_mmr), rankTier: getRankTier(updated.player1_mmr), isBot: false, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
          player2: { email: updated.player2_email, name: updated.player2_name, mmr: Number(updated.player2_mmr), rankTier: getRankTier(updated.player2_mmr), isBot: false, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
          mySide: 'p2',
        },
      });
    }
  }

  // 5. POST / DELETE /api/ktn/arena/pvp/matchmake
  if (path === '/api/ktn/arena/pvp/matchmake' && method === 'DELETE') {
    await deps.supabaseRequest(env, `ktn_arena_match_queue?student_email=eq.${encodeURIComponent(email)}`, {
      method: 'DELETE',
    });
    return deps.jsonResponse({ ok: true });
  }

  if (path === '/api/ktn/arena/pvp/matchmake' && method === 'POST') {
    const DO_BASE = ['https:', '//do'].join('');
    const body = await request.json().catch(() => ({}));
    const difficulty = clampTier(body?.difficulty);
    const levelId = String(body?.levelId || 'hsk1').toLowerCase();
    const instantBot = Boolean(body?.preferBot);
    const allowBotFallback = Boolean(body?.allowBotFallback);
    const botTier = clampTier(body?.botTier ?? difficulty);
    const clientElapsedWaitMs = Math.max(0, Math.min(15000, Number(body?.elapsedWaitMs || 0)));
    const prof = await ensureProfile();
    const myMmr = Number(prof.mmr || 1000);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const formatMatch = (m, explicitGhostRef = null) => {
      const isP1 = String(m.player1_email).toLowerCase() === email;
      const elapsedSec = Math.max(0, (Date.now() - Date.parse(m.started_at)) / 1000);
      const remainingSec = m.status === 'active' ? Math.max(0, Math.ceil(m.duration_sec - elapsedSec)) : 0;
      const ghostRef = explicitGhostRef || ACTIVE_GHOST_MATCHES.get(m.id);
      const isGhostMatch = Boolean(ghostRef || String(m.player2_bot_id || '').startsWith('KTNGHOST-'));
      let p2Score = Number(m.player2_score || 0);
      let p2Words = Number(m.player2_words_crushed || 0);
      let p2Combo = Number(m.player2_best_combo || 0);
      let p2Acc = Number(m.player2_accuracy || 90);
      let botEventBanner = null;
      if (ghostRef && m.status === 'active') {
        const gSim = simulateGhostProgress(ghostRef, elapsedSec, Number(m.duration_sec));
        p2Score = gSim.score;
        p2Words = gSim.wordsCrushed;
        p2Combo = gSim.bestCombo;
        p2Acc = gSim.accuracy;
        botEventBanner = gSim.latestEvent;
      } else if (m.player2_is_bot && m.status === 'active') {
        const bot = BOT_ROSTER[clampTier(m.player2_bot_tier || m.difficulty)];
        const sim = simulateBotProgress(bot, Number(m.board_seed), elapsedSec, Number(m.duration_sec));
        p2Score = sim.score;
        p2Words = sim.wordsCrushed;
        p2Combo = sim.bestCombo;
        p2Acc = sim.accuracy;
        botEventBanner = sim.latestEvent;
      }
      return {
        id: m.id,
        difficulty: clampTier(m.difficulty),
        levelId: m.level_id || 'hsk1',
        boardSeed: Number(m.board_seed),
        durationSec: Number(m.duration_sec),
        status: m.status,
        winnerSide: m.winner_side || null,
        startedAt: m.started_at,
        endsAt: m.ends_at,
        remainingSec,
        isBot: Boolean(m.player2_is_bot && !isGhostMatch),
        isGhost: isGhostMatch,
        player1: {
          email: m.player1_email, name: m.player1_name, mmr: Number(m.player1_mmr), rankTier: getRankTier(m.player1_mmr),
          isBot: false, score: Number(m.player1_score || 0), wordsCrushed: Number(m.player1_words_crushed || 0),
          bestCombo: Number(m.player1_best_combo || 0), accuracy: Number(m.player1_accuracy || 100),
          done: Boolean(m.player1_done), forfeited: Boolean(m.player1_forfeited),
          apDelta: Number(m.player1_ap_delta || 0), mmrDelta: Number(m.player1_mmr_delta || 0),
        },
        player2: {
          email: m.player2_email || m.player2_bot_id || 'bot', name: m.player2_name, mmr: Number(m.player2_mmr),
          rankTier: getRankTier(m.player2_mmr), isBot: Boolean(m.player2_is_bot && !isGhostMatch), botId: m.player2_bot_id,
          botTier: m.player2_bot_tier ? clampTier(m.player2_bot_tier) : null,
          avatarEmoji: isGhostMatch ? '👻' : m.player2_is_bot ? (BOT_ROSTER[clampTier(m.player2_bot_tier || m.difficulty)]?.avatarEmoji || '🤖') : undefined,
          score: p2Score, wordsCrushed: p2Words, bestCombo: p2Combo, accuracy: p2Acc,
          done: Boolean(m.player2_done), forfeited: Boolean(m.player2_forfeited),
          apDelta: Number(m.player2_ap_delta || 0), mmrDelta: Number(m.player2_mmr_delta || 0),
          latestEvent: botEventBanner,
        },
        botEventBanner,
        mySide: isP1 ? 'p1' : 'p2',
      };
    };

    const isStaffCaller = session.role !== 'student';
    if (isStaffCaller) {
      if (instantBot || allowBotFallback || clientElapsedWaitMs >= 6000) {
        const ghost = !instantBot ? await pickGhostOpponent(env, deps, levelId, difficulty, myMmr, email) : null;
        const bot = BOT_ROSTER[botTier];
        const matchId = createId('KTNMATCH');
        const durationSec = 90;
        const matchRow = {
          id: matchId,
          game_mode: 'wordcrush-pvp',
          difficulty,
          level_id: levelId,
          board_seed: Math.floor(100000 + Math.random() * 899999),
          duration_sec: durationSec,
          player1_email: email,
          player1_name: displayName,
          player1_mmr: myMmr,
          player2_email: null,
          player2_is_bot: true,
          player2_bot_id: ghost ? ghost.id : bot.id,
          player2_bot_tier: ghost ? difficulty : bot.tier,
          player2_name: ghost ? `👻 Bóng ${ghost.displayName}` : `${bot.avatarEmoji} ${bot.name}`,
          player2_mmr: ghost ? ghost.mmr : bot.mmr,
          player2_accuracy: ghost ? ghost.accuracy : Math.round(bot.accuracy * 100),
          status: 'active',
          started_at: nowIso,
          ends_at: new Date(nowMs + durationSec * 1000).toISOString(),
        };
        if (ghost) ACTIVE_GHOST_MATCHES.set(matchId, ghost);
        await deps.supabaseRequest(env, 'ktn_arena_matches', { method: 'POST', body: [matchRow] });
        return deps.jsonResponse({ ok: true, status: 'matched', unranked: true, match: { ...formatMatch(matchRow, ghost), unranked: true } });
      }
      return deps.jsonResponse({ ok: true, status: 'queued', waitedMs: clientElapsedWaitMs, unranked: true });
    }

    // Check if already matched in queue
    const myQRes = await deps.supabaseRequest(env, `ktn_arena_match_queue?student_email=eq.${encodeURIComponent(email)}&limit=1`);
    const myQ = Array.isArray(myQRes?.data) ? myQRes.data[0] : null;
    if (myQ?.status === 'matched' && myQ.match_id) {
      const mRes = await deps.supabaseRequest(env, `ktn_arena_matches?id=eq.${encodeURIComponent(myQ.match_id)}&limit=1`);
      const m = Array.isArray(mRes?.data) ? mRes.data[0] : null;
      await deps.supabaseRequest(env, `ktn_arena_match_queue?student_email=eq.${encodeURIComponent(email)}`, { method: 'DELETE' });
      if (m) return deps.jsonResponse({ ok: true, status: 'matched', match: formatMatch(m) });
    }

    const serverQueuedMs =
      myQ?.created_at && Number.isFinite(Date.parse(myQ.created_at))
        ? Math.max(0, nowMs - Date.parse(myQ.created_at))
        : 0;
    const elapsedWaitMs = Math.max(serverQueuedMs, clientElapsedWaitMs);

    // Look for waiting human opponent with atomic conditional claim (BE-04)
    if (!instantBot) {
      const qRes = await deps.supabaseRequest(
        env,
        `ktn_arena_match_queue?status=eq.waiting&difficulty=eq.${difficulty}&expires_at=gt.${encodeURIComponent(nowIso)}&order=created_at.asc&limit=20`
      );
      const mmrBand = 250 + (elapsedWaitMs / 1000) * 35;
      const candidates = (Array.isArray(qRes?.data) ? qRes.data : []).filter(
        (c) => String(c.student_email).toLowerCase() !== email && Math.abs(Number(c.mmr || 1000) - myMmr) <= mmrBand
      );
      for (const opp of candidates) {
        const matchId = createId('KTNMATCH');
        const claimOppRes = await deps.supabaseRequest(
          env,
          `ktn_arena_match_queue?student_email=eq.${encodeURIComponent(opp.student_email)}&status=eq.waiting`,
          {
            method: 'PATCH',
            prefer: 'return=representation',
            body: { status: 'matched', match_id: matchId },
          }
        );
        if (!claimOppRes?.ok || !Array.isArray(claimOppRes.data) || claimOppRes.data.length === 0) {
          // Another worker claimed opp concurrently — check if opp actually matched us!
          const recheckMyQ = await deps.supabaseRequest(env, `ktn_arena_match_queue?student_email=eq.${encodeURIComponent(email)}&limit=1`);
          const reMyQ = Array.isArray(recheckMyQ?.data) ? recheckMyQ.data[0] : null;
          if (reMyQ?.status === 'matched' && reMyQ.match_id) {
            const mRes = await deps.supabaseRequest(env, `ktn_arena_matches?id=eq.${encodeURIComponent(reMyQ.match_id)}&limit=1`);
            const m = Array.isArray(mRes?.data) ? mRes.data[0] : null;
            await deps.supabaseRequest(env, `ktn_arena_match_queue?student_email=eq.${encodeURIComponent(email)}`, { method: 'DELETE' });
            if (m) return deps.jsonResponse({ ok: true, status: 'matched', match: formatMatch(m) });
          }
          continue;
        }

        const durationSec = 90;
        const matchRow = {
          id: matchId,
          game_mode: 'wordcrush-pvp',
          difficulty,
          level_id: levelId,
          board_seed: Math.floor(100000 + Math.random() * 899999),
          duration_sec: durationSec,
          player1_email: opp.student_email,
          player1_name: opp.display_name || 'Học viên',
          player1_mmr: Number(opp.mmr || 1000),
          player2_email: email,
          player2_is_bot: false,
          player2_name: displayName,
          player2_mmr: myMmr,
          status: 'active',
          started_at: nowIso,
          ends_at: new Date(nowMs + durationSec * 1000).toISOString(),
        };
        await deps.supabaseRequest(env, 'ktn_arena_matches', { method: 'POST', body: [matchRow] });
        await deps.supabaseRequest(env, `ktn_arena_match_queue?student_email=eq.${encodeURIComponent(email)}`, { method: 'DELETE' });
        if (env?.KTN_ARENA_MATCH) {
          try {
            const stub = env.KTN_ARENA_MATCH.get(env.KTN_ARENA_MATCH.idFromName(matchId));
            await stub.fetch(`${DO_BASE}/init`, {
              method: 'POST',
              body: JSON.stringify({
                matchId,
                difficulty,
                levelId,
                boardSeed: matchRow.board_seed,
                durationSec,
                status: 'active',
                startedAt: nowIso,
                isBot: false,
                player1: { email: opp.student_email, name: opp.display_name || 'Học viên', mmr: Number(opp.mmr || 1000), score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false, forfeited: false },
                player2: { email, name: displayName, mmr: myMmr, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false, forfeited: false },
              }),
            });
          } catch {
            // ignore DO init error
          }
        }
        return deps.jsonResponse({ ok: true, status: 'matched', match: formatMatch(matchRow) });
      }
    }

    if (instantBot || allowBotFallback || elapsedWaitMs >= 6000) {
      const ghost = !instantBot ? await pickGhostOpponent(env, deps, levelId, difficulty, myMmr, email) : null;
      const bot = BOT_ROSTER[botTier];
      const matchId = createId('KTNMATCH');
      const durationSec = 90;
      const matchRow = {
        id: matchId,
        game_mode: 'wordcrush-pvp',
        difficulty,
        level_id: levelId,
        board_seed: Math.floor(100000 + Math.random() * 899999),
        duration_sec: durationSec,
        player1_email: email,
        player1_name: displayName,
        player1_mmr: myMmr,
        player2_email: null,
        player2_is_bot: true,
        player2_bot_id: ghost ? ghost.id : bot.id,
        player2_bot_tier: ghost ? difficulty : bot.tier,
        player2_name: ghost ? `👻 Bóng ${ghost.displayName}` : `${bot.avatarEmoji} ${bot.name}`,
        player2_mmr: ghost ? ghost.mmr : bot.mmr,
        player2_accuracy: ghost ? ghost.accuracy : Math.round(bot.accuracy * 100),
        status: 'active',
        started_at: nowIso,
        ends_at: new Date(nowMs + durationSec * 1000).toISOString(),
      };
      if (ghost) {
        ACTIVE_GHOST_MATCHES.set(matchId, ghost);
      }
      await deps.supabaseRequest(env, 'ktn_arena_matches', { method: 'POST', body: [matchRow] });
      await deps.supabaseRequest(env, `ktn_arena_match_queue?student_email=eq.${encodeURIComponent(email)}`, { method: 'DELETE' });
      return deps.jsonResponse({ ok: true, status: 'matched', match: formatMatch(matchRow, ghost) });
    }

    await deps.supabaseRequest(env, 'ktn_arena_match_queue', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: [{
        student_email: email,
        display_name: displayName,
        class_code: classCode,
        difficulty,
        level_id: levelId,
        mmr: myMmr,
        status: 'waiting',
        match_id: null,
        created_at: myQ?.created_at || nowIso,
        expires_at: new Date(nowMs + 45000).toISOString(),
      }],
    });
    return deps.jsonResponse({ ok: true, status: 'queued', waitedMs: elapsedWaitMs });
  }

  // 6. GET / POST /api/ktn/arena/pvp/match/:id
  if (path.startsWith('/api/ktn/arena/pvp/match/')) {
    const DO_BASE = ['https:', '//do'].join('');
    const matchId = decodeURIComponent(path.slice('/api/ktn/arena/pvp/match/'.length)).trim();
    const mRes = await deps.supabaseRequest(env, `ktn_arena_matches?id=eq.${encodeURIComponent(matchId)}&limit=1`);
    const m = Array.isArray(mRes?.data) ? mRes.data[0] : null;
    if (!m) return deps.jsonResponse({ ok: false, error: 'NOT_FOUND', message: 'Không tìm thấy trận đấu.' }, 404);
    const isP1 = String(m.player1_email).toLowerCase() === email;
    const isP2 = String(m.player2_email || '').toLowerCase() === email;
    if (!isP1 && !isP2) return deps.jsonResponse({ ok: false, error: 'FORBIDDEN' }, 403);

    await refreshStaffArenaEmailCache(env, deps);
    const hydratedGhost = await resolveGhostRecordForMatch(env, deps, m);
    const isRowExhibition = (row) =>
      Boolean(
        session.role !== 'student' ||
          isExcludedLeaderboardEmail(row?.player1_email) ||
          (!row?.player2_is_bot && row?.player2_email && isExcludedLeaderboardEmail(row.player2_email))
      );

    const reconstructMyBreakdown = (row, viewerIsP1) => {
      if (!row || row.status !== 'finished') return null;
      const apDelta = Number(viewerIsP1 ? row.player1_ap_delta : row.player2_ap_delta);
      const mmrDelta = Number(viewerIsP1 ? row.player1_mmr_delta : row.player2_mmr_delta);
      const safeAp = Number.isFinite(apDelta) ? apDelta : 0;
      const safeMmr = Number.isFinite(mmrDelta) ? mmrDelta : 0;
      const myScore = Number(viewerIsP1 ? row.player1_score : row.player2_score) || 0;
      const oppScore = Number(viewerIsP1 ? row.player2_score : row.player1_score) || 0;
      const myMmr = Number(viewerIsP1 ? row.player1_mmr : row.player2_mmr) || 1000;
      const oppMmr = Number(viewerIsP1 ? row.player2_mmr : row.player1_mmr) || 1000;
      const myForfeited = Boolean(viewerIsP1 ? row.player1_forfeited : row.player2_forfeited);
      const oppForfeited = Boolean(viewerIsP1 ? row.player2_forfeited : row.player1_forfeited);
      const recomputed = computePvPOutcome({
        difficulty: clampTier(row.difficulty),
        myScore,
        oppScore,
        myMmr,
        myRd: 160,
        oppMmr,
        oppIsBot: Boolean(row.player2_is_bot),
        forfeited: myForfeited,
        oppForfeited,
        pvpToday: 0,
      });
      if (isRowExhibition(row)) {
        return {
          ...recomputed.breakdown,
          fatigueMultiplier: 1,
          finalArenaPoints: 0,
          mmrDelta: 0,
          notes: ['Giao lưu cùng Giáo viên · Không cộng/trừ điểm BXH học sinh.'],
        };
      }
      const notes = [...recomputed.breakdown.notes];
      let fatigueMult = recomputed.breakdown.fatigueMultiplier;
      if (safeAp === 0 && recomputed.breakdown.finalArenaPoints > 0) {
        fatigueMult = 0;
        notes.push('Đã chạm giới hạn 40 trận PvP nhận điểm hôm nay.');
      } else if (
        safeAp > 0 &&
        recomputed.breakdown.finalArenaPoints > 0 &&
        safeAp < Math.round(recomputed.breakdown.finalArenaPoints * 0.5)
      ) {
        fatigueMult = 0.2;
        notes.push('Giảm dần chống cày PvP (≥25 trận/ngày): còn 20% điểm.');
      }
      return {
        ...recomputed.breakdown,
        fatigueMultiplier: fatigueMult,
        finalArenaPoints: safeAp,
        mmrDelta: safeMmr,
        notes,
      };
    };

    const buildResponseMatch = (row, myBreakdown = null, ghostOverride = null) => {
      const elapsedSec = Math.max(0, (Date.now() - Date.parse(row.started_at)) / 1000);
      const remainingSec = row.status === 'active' ? Math.max(0, Math.ceil(row.duration_sec - elapsedSec)) : 0;
      const ghostRef = ghostOverride || ACTIVE_GHOST_MATCHES.get(row.id) || hydratedGhost;
      const isGhostMatch = Boolean(ghostRef || String(row.player2_bot_id || '').startsWith('KTNGHOST-'));
      let p2Score = Number(row.player2_score || 0);
      let p2Words = Number(row.player2_words_crushed || 0);
      let p2Combo = Number(row.player2_best_combo || 0);
      let p2Acc = Number(row.player2_accuracy || 90);
      let botEventBanner = null;
      if (ghostRef && row.status === 'active') {
        const gSim = simulateGhostProgress(ghostRef, elapsedSec, Number(row.duration_sec));
        p2Score = gSim.score;
        p2Words = gSim.wordsCrushed;
        p2Combo = gSim.bestCombo;
        p2Acc = gSim.accuracy;
        botEventBanner = gSim.latestEvent;
      } else if (row.player2_is_bot && row.status === 'active') {
        const bot = BOT_ROSTER[clampTier(row.player2_bot_tier || row.difficulty)];
        const sim = simulateBotProgress(bot, Number(row.board_seed), elapsedSec, Number(row.duration_sec));
        p2Score = sim.score;
        p2Words = sim.wordsCrushed;
        p2Combo = sim.bestCombo;
        p2Acc = sim.accuracy;
        botEventBanner = sim.latestEvent;
      }
      const resolvedBreakdown = myBreakdown || (row.status === 'finished' ? reconstructMyBreakdown(row, isP1) : null);
      return {
        id: row.id,
        difficulty: clampTier(row.difficulty),
        levelId: row.level_id || 'hsk1',
        boardSeed: Number(row.board_seed),
        durationSec: Number(row.duration_sec),
        status: row.status,
        winnerSide: row.winner_side || null,
        startedAt: row.started_at,
        endsAt: row.ends_at,
        remainingSec,
        isBot: Boolean(row.player2_is_bot && !isGhostMatch),
        isGhost: isGhostMatch,
        player1: {
          email: row.player1_email, name: row.player1_name, mmr: Number(row.player1_mmr), rankTier: getRankTier(row.player1_mmr),
          isBot: false, score: Number(row.player1_score || 0), wordsCrushed: Number(row.player1_words_crushed || 0),
          bestCombo: Number(row.player1_best_combo || 0), accuracy: Number(row.player1_accuracy || 100),
          done: Boolean(row.player1_done), forfeited: Boolean(row.player1_forfeited),
          apDelta: Number(row.player1_ap_delta || 0), mmrDelta: Number(row.player1_mmr_delta || 0),
        },
        player2: {
          email: row.player2_email || row.player2_bot_id || 'bot', name: row.player2_name, mmr: Number(row.player2_mmr),
          rankTier: getRankTier(row.player2_mmr), isBot: Boolean(row.player2_is_bot && !isGhostMatch), botId: row.player2_bot_id,
          botTier: row.player2_bot_tier ? clampTier(row.player2_bot_tier) : null,
          avatarEmoji: isGhostMatch ? '👻' : row.player2_is_bot ? (BOT_ROSTER[clampTier(row.player2_bot_tier || row.difficulty)]?.avatarEmoji || '🤖') : undefined,
          score: p2Score, wordsCrushed: p2Words, bestCombo: p2Combo, accuracy: p2Acc,
          done: Boolean(row.player2_done), forfeited: Boolean(row.player2_forfeited),
          apDelta: Number(row.player2_ap_delta || 0), mmrDelta: Number(row.player2_mmr_delta || 0),
          latestEvent: botEventBanner,
        },
        botEventBanner,
        unranked: isRowExhibition(row),
        mySide: isP1 ? 'p1' : 'p2',
        myBreakdown: resolvedBreakdown,
      };
    };

    if (method === 'GET') {
      return deps.jsonResponse({ ok: true, match: buildResponseMatch(m, null, hydratedGhost) });
    }

    if (method === 'POST') {
      if (m.status !== 'active') {
        return deps.jsonResponse({ ok: true, match: buildResponseMatch(m, reconstructMyBreakdown(m, isP1), hydratedGhost) });
      }

      const body = await request.json().catch(() => ({}));
      const action = body?.forfeit ? 'forfeit' : body?.done ? 'finish' : String(body?.action || 'progress');
      const elapsedForClampMs = Math.max(2500, Date.now() - Date.parse(m.started_at || new Date().toISOString()));
      const verifiedPvp = sanitizeVerifiedScore({
        mode: 'wordcrush-pvp',
        difficulty: m.difficulty,
        rawScore: body?.score ?? (isP1 ? m.player1_score : m.player2_score),
        wordsCrushed: body?.wordsCrushed ?? (isP1 ? m.player1_words_crushed : m.player2_words_crushed),
        bestCombo: body?.bestCombo ?? (isP1 ? m.player1_best_combo : m.player2_best_combo),
        durationMs: elapsedForClampMs,
      });
      const score = verifiedPvp.rawScore;
      const wordsCrushed = verifiedPvp.wordsCrushed;
      const bestCombo = verifiedPvp.bestCombo;
      const accuracy = Math.max(0, Math.min(100, Math.round(Number(body?.accuracy ?? (isP1 ? m.player1_accuracy : m.player2_accuracy)))));

      const callerPatch = isP1
        ? {
            player1_score: Math.max(Number(m.player1_score || 0), score),
            player1_words_crushed: Math.max(Number(m.player1_words_crushed || 0), wordsCrushed),
            player1_best_combo: Math.max(Number(m.player1_best_combo || 0), bestCombo),
            player1_accuracy: accuracy,
            ...(action === 'finish' ? { player1_done: true } : {}),
            ...(action === 'forfeit' ? { player1_done: true, player1_forfeited: true } : {}),
          }
        : {
            player2_score: Math.max(Number(m.player2_score || 0), score),
            player2_words_crushed: Math.max(Number(m.player2_words_crushed || 0), wordsCrushed),
            player2_best_combo: Math.max(Number(m.player2_best_combo || 0), bestCombo),
            player2_accuracy: accuracy,
            ...(action === 'finish' ? { player2_done: true } : {}),
            ...(action === 'forfeit' ? { player2_done: true, player2_forfeited: true } : {}),
          };

      let doSnapshot = null;
      let doTimeline = null;
      if (!m.player2_is_bot && env?.KTN_ARENA_MATCH) {
        try {
          const stub = env.KTN_ARENA_MATCH.get(env.KTN_ARENA_MATCH.idFromName(matchId));
          const doRes = await stub.fetch(`${DO_BASE}/sync`, {
            method: 'POST',
            body: JSON.stringify({
              side: isP1 ? 'p1' : 'p2',
              score: isP1 ? callerPatch.player1_score : callerPatch.player2_score,
              wordsCrushed: isP1 ? callerPatch.player1_words_crushed : callerPatch.player2_words_crushed,
              bestCombo: isP1 ? callerPatch.player1_best_combo : callerPatch.player2_best_combo,
              accuracy,
              done: action === 'finish' || action === 'forfeit',
              forfeited: action === 'forfeit',
            }),
          });
          if (doRes?.ok) {
            const doJson = await doRes.json().catch(() => null);
            if (doJson?.room) doSnapshot = doJson.room;
            if (Array.isArray(doJson?.timeline)) doTimeline = doJson.timeline;
          }
        } catch {
          // ignore DO sync fallback error
        }
      }

      await deps.supabaseRequest(
        env,
        `ktn_arena_matches?id=eq.${encodeURIComponent(matchId)}&status=eq.active`,
        {
          method: 'PATCH',
          body: callerPatch,
        }
      );

      const freshAfterPatchRes = await deps.supabaseRequest(env, `ktn_arena_matches?id=eq.${encodeURIComponent(matchId)}&limit=1`);
      const freshRow = (Array.isArray(freshAfterPatchRes?.data) && freshAfterPatchRes.data[0]) || { ...m, ...callerPatch };
      if (freshRow.status !== 'active') {
        return deps.jsonResponse({ ok: true, match: buildResponseMatch(freshRow, reconstructMyBreakdown(freshRow, isP1), hydratedGhost) });
      }

      const nextRow = { ...freshRow };
      // Merge authoritative WebSocket Durable Object scores/flags to prevent Split-Brain lost points (BE-01)
      if (doSnapshot) {
        if (doSnapshot.player1) {
          nextRow.player1_score = Math.max(Number(nextRow.player1_score || 0), Number(doSnapshot.player1.score || 0));
          nextRow.player1_words_crushed = Math.max(Number(nextRow.player1_words_crushed || 0), Number(doSnapshot.player1.wordsCrushed || 0));
          nextRow.player1_best_combo = Math.max(Number(nextRow.player1_best_combo || 0), Number(doSnapshot.player1.bestCombo || 0));
          if (doSnapshot.player1.done) nextRow.player1_done = true;
          if (doSnapshot.player1.forfeited) nextRow.player1_forfeited = true;
        }
        if (doSnapshot.player2) {
          nextRow.player2_score = Math.max(Number(nextRow.player2_score || 0), Number(doSnapshot.player2.score || 0));
          nextRow.player2_words_crushed = Math.max(Number(nextRow.player2_words_crushed || 0), Number(doSnapshot.player2.wordsCrushed || 0));
          nextRow.player2_best_combo = Math.max(Number(nextRow.player2_best_combo || 0), Number(doSnapshot.player2.bestCombo || 0));
          if (doSnapshot.player2.done) nextRow.player2_done = true;
          if (doSnapshot.player2.forfeited) nextRow.player2_forfeited = true;
        }
      }

      const elapsedSec = Math.max(0, (Date.now() - Date.parse(nextRow.started_at)) / 1000);
      if (nextRow.player2_is_bot && (nextRow.player1_done || elapsedSec >= nextRow.duration_sec)) {
        const ghostRef = hydratedGhost || ACTIVE_GHOST_MATCHES.get(nextRow.id);
        const botSimSec = nextRow.player1_forfeited
          ? Math.min(elapsedSec, Number(nextRow.duration_sec))
          : Number(nextRow.duration_sec);
        const sim = ghostRef
          ? simulateGhostProgress(ghostRef, botSimSec, Number(nextRow.duration_sec))
          : simulateBotProgress(BOT_ROSTER[clampTier(nextRow.player2_bot_tier || nextRow.difficulty)], Number(nextRow.board_seed), botSimSec, Number(nextRow.duration_sec));
        nextRow.player2_score = sim.score;
        nextRow.player2_words_crushed = sim.wordsCrushed;
        nextRow.player2_best_combo = sim.bestCombo;
        nextRow.player2_accuracy = sim.accuracy;
        nextRow.player2_done = true;
      }

      const shouldSettle =
        nextRow.player1_forfeited ||
        nextRow.player2_forfeited ||
        (nextRow.player1_done && nextRow.player2_done) ||
        elapsedSec >= Number(nextRow.duration_sec) + 2;

      if (shouldSettle) {
        // Re-check DO /state right before final settlement if doSnapshot wasn't fetched yet
        if (!doSnapshot && !nextRow.player2_is_bot && env?.KTN_ARENA_MATCH) {
          try {
            const stub = env.KTN_ARENA_MATCH.get(env.KTN_ARENA_MATCH.idFromName(matchId));
            const stRes = await stub.fetch(`${DO_BASE}/state`);
            if (stRes?.ok) {
              const stJson = await stRes.json().catch(() => null);
              if (stJson?.room?.player1) {
                nextRow.player1_score = Math.max(Number(nextRow.player1_score || 0), Number(stJson.room.player1.score || 0));
                nextRow.player1_words_crushed = Math.max(Number(nextRow.player1_words_crushed || 0), Number(stJson.room.player1.wordsCrushed || 0));
                nextRow.player1_best_combo = Math.max(Number(nextRow.player1_best_combo || 0), Number(stJson.room.player1.bestCombo || 0));
              }
              if (stJson?.room?.player2) {
                nextRow.player2_score = Math.max(Number(nextRow.player2_score || 0), Number(stJson.room.player2.score || 0));
                nextRow.player2_words_crushed = Math.max(Number(nextRow.player2_words_crushed || 0), Number(stJson.room.player2.wordsCrushed || 0));
                nextRow.player2_best_combo = Math.max(Number(nextRow.player2_best_combo || 0), Number(stJson.room.player2.bestCombo || 0));
              }
              if (Array.isArray(stJson?.timeline)) doTimeline = stJson.timeline;
            }
          } catch {
            // ignore DO state fetch fallback
          }
        }

        const nowIso = new Date().toISOString();
        nextRow.status = 'finished';
        nextRow.finished_at = nowIso;

        const isHumanPvp = !nextRow.player2_is_bot && Boolean(nextRow.player2_email);
        const todayStart = getPeriodWindow('day').startIso;
        const [p1ProfRes, p2ProfRes, p1EvtRes, p2EvtRes] = await Promise.all([
          deps.supabaseRequest(env, `ktn_arena_profiles?student_email=eq.${encodeURIComponent(nextRow.player1_email)}&limit=1`),
          isHumanPvp
            ? deps.supabaseRequest(env, `ktn_arena_profiles?student_email=eq.${encodeURIComponent(nextRow.player2_email)}&limit=1`)
            : Promise.resolve({ data: [] }),
          deps.supabaseRequest(
            env,
            `ktn_arena_score_events?student_email=eq.${encodeURIComponent(nextRow.player1_email)}&play_type=eq.pvp&created_at=gte.${encodeURIComponent(todayStart)}`
          ),
          isHumanPvp
            ? deps.supabaseRequest(
                env,
                `ktn_arena_score_events?student_email=eq.${encodeURIComponent(nextRow.player2_email)}&play_type=eq.pvp&created_at=gte.${encodeURIComponent(todayStart)}`
              )
            : Promise.resolve({ data: [] }),
        ]);

        const p1Prof = (Array.isArray(p1ProfRes?.data) && p1ProfRes.data[0]) || { mmr: nextRow.player1_mmr, rd: 200, pvp_wins: 0, pvp_losses: 0, pvp_draws: 0, pvp_streak: 0, best_pvp_streak: 0, total_arena_points: 0, best_difficulty: 1 };
        const p2Prof = isHumanPvp
          ? ((Array.isArray(p2ProfRes?.data) && p2ProfRes.data[0]) || { mmr: nextRow.player2_mmr, rd: 200, pvp_wins: 0, pvp_losses: 0, pvp_draws: 0, pvp_streak: 0, best_pvp_streak: 0, total_arena_points: 0, best_difficulty: 1 })
          : null;
        const p1PvpToday = Array.isArray(p1EvtRes?.data) ? p1EvtRes.data.length : 0;
        const p2PvpToday = Array.isArray(p2EvtRes?.data) ? p2EvtRes.data.length : 0;

        const p1Out = computePvPOutcome({
          difficulty: clampTier(nextRow.difficulty),
          myScore: Number(nextRow.player1_score || 0),
          oppScore: Number(nextRow.player2_score || 0),
          myMmr: Number(p1Prof.mmr || 1000),
          myRd: Number(p1Prof.rd || 200),
          oppMmr: Number(p2Prof?.mmr || nextRow.player2_mmr || 1000),
          oppIsBot: Boolean(nextRow.player2_is_bot),
          forfeited: Boolean(nextRow.player1_forfeited),
          oppForfeited: Boolean(nextRow.player2_forfeited),
          pvpToday: p1PvpToday,
        });

        const p2Out = isHumanPvp
          ? computePvPOutcome({
              difficulty: clampTier(nextRow.difficulty),
              myScore: Number(nextRow.player2_score || 0),
              oppScore: Number(nextRow.player1_score || 0),
              myMmr: Number(p2Prof.mmr || 1000),
              myRd: Number(p2Prof.rd || 200),
              oppMmr: Number(p1Prof.mmr || nextRow.player1_mmr || 1000),
              oppIsBot: false,
              forfeited: Boolean(nextRow.player2_forfeited),
              oppForfeited: Boolean(nextRow.player1_forfeited),
              pvpToday: p2PvpToday,
            })
          : null;

        const isExhibitionMatch = isRowExhibition(nextRow);
        if (isExhibitionMatch) {
          p1Out.newMmr = Number(p1Prof.mmr || 1000);
          p1Out.newRd = Number(p1Prof.rd || 200);
          p1Out.breakdown = {
            ...p1Out.breakdown,
            fatigueMultiplier: 1,
            finalArenaPoints: 0,
            mmrDelta: 0,
            notes: ['Giao lưu cùng Giáo viên · Không cộng/trừ điểm BXH học sinh.'],
          };
          if (p2Out && p2Prof) {
            p2Out.newMmr = Number(p2Prof.mmr || 1000);
            p2Out.newRd = Number(p2Prof.rd || 200);
            p2Out.breakdown = {
              ...p2Out.breakdown,
              fatigueMultiplier: 1,
              finalArenaPoints: 0,
              mmrDelta: 0,
              notes: ['Giao lưu cùng Giáo viên · Không cộng/trừ điểm BXH học sinh.'],
            };
          }
        }

        nextRow.player1_ap_delta = p1Out.breakdown.finalArenaPoints;
        nextRow.player1_mmr_delta = p1Out.breakdown.mmrDelta;
        if (p2Out) {
          nextRow.player2_ap_delta = p2Out.breakdown.finalArenaPoints;
          nextRow.player2_mmr_delta = p2Out.breakdown.mmrDelta;
        }
        nextRow.winner_side = p1Out.outcome === 'win' ? 'p1' : p1Out.outcome === 'loss' ? 'p2' : 'draw';

        // Delta-only settlement patch (BE-03: never overwrite full row columns)
        const settlementPatch = {
          status: 'finished',
          finished_at: nowIso,
          winner_side: nextRow.winner_side,
          player1_score: Number(nextRow.player1_score || 0),
          player1_words_crushed: Number(nextRow.player1_words_crushed || 0),
          player1_best_combo: Number(nextRow.player1_best_combo || 0),
          player1_done: Boolean(nextRow.player1_done),
          player1_forfeited: Boolean(nextRow.player1_forfeited),
          player1_ap_delta: nextRow.player1_ap_delta,
          player1_mmr_delta: nextRow.player1_mmr_delta,
          player2_score: Number(nextRow.player2_score || 0),
          player2_words_crushed: Number(nextRow.player2_words_crushed || 0),
          player2_best_combo: Number(nextRow.player2_best_combo || 0),
          player2_done: Boolean(nextRow.player2_done),
          player2_forfeited: Boolean(nextRow.player2_forfeited),
          ...(p2Out
            ? {
                player2_ap_delta: nextRow.player2_ap_delta,
                player2_mmr_delta: nextRow.player2_mmr_delta,
              }
            : {}),
        };

        const settleClaimRes = await deps.supabaseRequest(
          env,
          `ktn_arena_matches?id=eq.${encodeURIComponent(matchId)}&status=eq.active`,
          {
            method: 'PATCH',
            prefer: 'return=representation',
            body: settlementPatch,
          }
        );

        if (!settleClaimRes?.ok || !Array.isArray(settleClaimRes.data) || settleClaimRes.data.length === 0) {
          const freshRes = await deps.supabaseRequest(env, `ktn_arena_matches?id=eq.${encodeURIComponent(matchId)}&limit=1`);
          const freshSettledRow = (Array.isArray(freshRes?.data) && freshRes.data[0]) || nextRow;
          return deps.jsonResponse({ ok: true, match: buildResponseMatch(freshSettledRow, reconstructMyBreakdown(freshSettledRow, isP1), hydratedGhost) });
        }

        if (isExhibitionMatch) {
          ACTIVE_GHOST_MATCHES.delete(matchId);
          return deps.jsonResponse({
            ok: true,
            match: buildResponseMatch(nextRow, isP1 ? p1Out.breakdown : p2Out?.breakdown || null, hydratedGhost),
          });
        }

        const scoreEventsToInsert = [{
          id: createId('KTNEVT'),
          student_email: nextRow.player1_email,
          session_id: `PVP_${matchId}_P1`,
          mode: 'wordcrush-pvp',
          play_type: 'pvp',
          difficulty: clampTier(nextRow.difficulty),
          level_id: nextRow.level_id || 'hsk1',
          points_delta: p1Out.breakdown.finalArenaPoints,
          mmr_delta: p1Out.breakdown.mmrDelta,
          raw_score: Number(nextRow.player1_score || 0),
          accuracy: Number(nextRow.player1_accuracy || 100),
          is_win: p1Out.outcome === 'draw' ? null : p1Out.outcome === 'win',
          created_at: nowIso,
        }];

        if (p2Out && nextRow.player2_email) {
          scoreEventsToInsert.push({
            id: createId('KTNEVT'),
            student_email: nextRow.player2_email,
            session_id: `PVP_${matchId}_P2`,
            mode: 'wordcrush-pvp',
            play_type: 'pvp',
            difficulty: clampTier(nextRow.difficulty),
            level_id: nextRow.level_id || 'hsk1',
            points_delta: p2Out.breakdown.finalArenaPoints,
            mmr_delta: p2Out.breakdown.mmrDelta,
            raw_score: Number(nextRow.player2_score || 0),
            accuracy: Number(nextRow.player2_accuracy || 100),
            is_win: p2Out.outcome === 'draw' ? null : p2Out.outcome === 'win',
            created_at: nowIso,
          });
        }

        await deps.supabaseRequest(env, 'ktn_arena_score_events', {
          method: 'POST',
          prefer: 'resolution=ignore-duplicates',
          body: scoreEventsToInsert,
        });

        const applyProfileOutcome = (prof, out, diff) => {
          const streak = out.outcome === 'win' ? Number(prof.pvp_streak || 0) + 1 : out.outcome === 'loss' ? 0 : Number(prof.pvp_streak || 0);
          return {
            mmr: out.newMmr,
            rd: out.newRd,
            peak_mmr: Math.max(Number(prof.peak_mmr || 1000), out.newMmr),
            pvp_wins: Number(prof.pvp_wins || 0) + (out.outcome === 'win' ? 1 : 0),
            pvp_losses: Number(prof.pvp_losses || 0) + (out.outcome === 'loss' ? 1 : 0),
            pvp_draws: Number(prof.pvp_draws || 0) + (out.outcome === 'draw' ? 1 : 0),
            pvp_streak: streak,
            best_pvp_streak: Math.max(Number(prof.best_pvp_streak || 0), streak),
            total_arena_points: Math.max(0, Number(prof.total_arena_points || 0) + out.breakdown.finalArenaPoints),
            best_difficulty: Math.max(clampTier(prof.best_difficulty), clampTier(diff)),
            updated_at: nowIso,
          };
        };

        const profileUpdates = [
          deps.supabaseRequest(env, `ktn_arena_profiles?student_email=eq.${encodeURIComponent(nextRow.player1_email)}`, {
            method: 'PATCH',
            body: applyProfileOutcome(p1Prof, p1Out, nextRow.difficulty),
          })
        ];
        if (p2Out && p2Prof && nextRow.player2_email) {
          profileUpdates.push(
            deps.supabaseRequest(env, `ktn_arena_profiles?student_email=eq.${encodeURIComponent(nextRow.player2_email)}`, {
              method: 'PATCH',
              body: applyProfileOutcome(p2Prof, p2Out, nextRow.difficulty),
            })
          );
        }
        await Promise.all(profileUpdates);

        ACTIVE_GHOST_MATCHES.delete(matchId);
        const p1Timeline = Array.isArray(doTimeline)
          ? doTimeline.filter((ev) => !ev.side || ev.side === 'p1')
          : undefined;
        recordGhostReplay(
          {
            studentEmail: nextRow.player1_email,
            displayName: nextRow.player1_name,
            mmr: p1Out.newMmr,
            difficulty: nextRow.difficulty,
            levelId: nextRow.level_id,
            finalScore: Number(nextRow.player1_score || 0),
            wordsCrushed: Number(nextRow.player1_words_crushed || 0),
            bestCombo: Number(nextRow.player1_best_combo || 0),
            accuracy: Number(nextRow.player1_accuracy || 90),
            timeline: p1Timeline,
          },
          env,
          deps,
          ctx
        );
        if (isHumanPvp && p2Out && nextRow.player2_email) {
          const p2Timeline = Array.isArray(doTimeline)
            ? doTimeline.filter((ev) => ev.side === 'p2')
            : undefined;
          recordGhostReplay(
            {
              studentEmail: nextRow.player2_email,
              displayName: nextRow.player2_name,
              mmr: p2Out.newMmr,
              difficulty: nextRow.difficulty,
              levelId: nextRow.level_id,
              finalScore: Number(nextRow.player2_score || 0),
              wordsCrushed: Number(nextRow.player2_words_crushed || 0),
              bestCombo: Number(nextRow.player2_best_combo || 0),
              accuracy: Number(nextRow.player2_accuracy || 90),
              timeline: p2Timeline,
            },
            env,
            deps,
            ctx
          );
        }
        invalidateLeaderboardCache(env, ctx, [p1Prof?.class_code, p2Prof?.class_code]);

        return deps.jsonResponse({
          ok: true,
          match: buildResponseMatch(nextRow, isP1 ? p1Out.breakdown : p2Out?.breakdown || null, hydratedGhost),
        });
      }

      return deps.jsonResponse({ ok: true, match: buildResponseMatch(nextRow, null, hydratedGhost) });
    }
  }

  return deps.jsonResponse({ ok: false, error: 'NOT_FOUND' }, 404);
}

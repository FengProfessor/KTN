import { getStoredSession, ktnRequest } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { getPeriodWindow } from './periods';
import {
  calculatePvPScoreBreakdown,
  calculateSoloScoreBreakdown,
  getRankTier,
} from './scoringEngine';
import { KTN_ARENA_BOTS, simulateBotLiveTick } from './wordCrushEngine';
import type {
  ArenaClassActivityResponse,
  ArenaPlayModeId,
  ArenaProfile,
  ClassCupEntry,
  CohortStandingInfo,
  DifficultyTier,
  LeaderboardEntry,
  LeaderboardPeriod,
  LeaderboardResponse,
  LeaderboardScope,
  LeaderboardTrack,
  PvPMatchState,
  RivalInfo,
  ScoreBreakdown,
} from './types';

function buildLocalLeagueMeta(
  entries: LeaderboardEntry[],
  me: LeaderboardEntry | null
): { cohort: CohortStandingInfo | null; rival: RivalInfo | null; classCup: ClassCupEntry[] } {
  const cohortSize = 30;
  const meIdx = me ? entries.findIndex((e) => e.studentEmail === me.studentEmail) : -1;
  const effectiveIdx = meIdx >= 0 ? meIdx : 0;
  const cohortIndex = entries.length > 0 ? Math.floor(effectiveIdx / cohortSize) : 0;
  const start = cohortIndex * cohortSize;
  const slice = entries.slice(start, start + cohortSize);
  const myCohortRank = meIdx >= 0 ? (meIdx % cohortSize) + 1 : null;
  const promotionCut = Math.min(5, Math.max(1, Math.floor(slice.length / 4)));
  const demotionCut = slice.length >= 10 ? Math.max(slice.length - 4, promotionCut + 2) : slice.length + 1;
  let zone: 'promotion' | 'safe' | 'demotion' = 'safe';
  if (myCohortRank !== null) {
    if (myCohortRank <= promotionCut) zone = 'promotion';
    else if (myCohortRank >= demotionCut) zone = 'demotion';
  }

  const cohort: CohortStandingInfo | null =
    entries.length > 0
      ? {
          cohortIndex: cohortIndex + 1,
          cohortSize,
          cohortNameVi: `Bảng Giáp #${cohortIndex + 1} · ${slice[0]?.rankTier?.nameVi || 'Đồng Sinh'}`,
          myCohortRank,
          promotionCut,
          demotionCut,
          zone,
          entries: slice.map((r, i) => ({ ...r, cohortRank: i + 1 })),
        }
      : null;

  let rival: RivalInfo | null = null;
  if (meIdx > 0 && entries[meIdx - 1] && entries[meIdx]) {
    const above = entries[meIdx - 1];
    const meRow = entries[meIdx];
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

  const byClass = new Map<string, { total: number; count: number; mmrSum: number }>();
  for (const r of entries) {
    const cc = String(r.classCode || '').trim().toUpperCase();
    if (!cc) continue;
    const cur = byClass.get(cc) || { total: 0, count: 0, mmrSum: 0 };
    cur.total += r.arenaPoints;
    cur.count += 1;
    cur.mmrSum += r.mmr;
    byClass.set(cc, cur);
  }

  const classCup: ClassCupEntry[] = Array.from(byClass.entries())
    .map(([classCode, st]) => ({
      rank: 0,
      classCode,
      activeStudents: st.count,
      totalArenaPoints: st.total,
      avgArenaPoints: Math.round(st.total / Math.max(1, st.count)),
      avgMmr: Math.round(st.mmrSum / Math.max(1, st.count)),
      fairCupScore: Math.round(st.total / (st.count + 2)),
    }))
    .sort((a, b) => b.fairCupScore - a.fairCupScore || b.avgArenaPoints - a.avgArenaPoints)
    .map((c, idx) => ({ ...c, rank: idx + 1 }));

  return { cohort, rival, classCup };
}

const LOCAL_PROFILE_KEY = 'ktn_arena_local_profile_v1';
const LOCAL_EVENTS_KEY = 'ktn_arena_local_events_v1';

interface LocalEventRecord {
  id: string;
  studentEmail: string;
  displayName: string;
  classCode: string;
  playType: 'solo' | 'pvp';
  mode: string;
  difficulty: DifficultyTier;
  pointsDelta: number;
  mmrDelta: number;
  isWin?: boolean | null;
  accuracy: number;
  score: number;
  createdAt: string;
}

const DEMO_FALLBACK_ENTRIES: Array<Omit<LeaderboardEntry, 'rank' | 'rankTier' | 'isMe'>> = [
  {
    studentEmail: 'minh.anh@khongtunhi.com',
    displayName: 'Lê Minh Anh',
    avatarInitials: 'LA',
    classCode: 'HSK3-01',
    mmr: 1860,
    arenaPoints: 1420,
    gamesPlayed: 14,
    pvpWins: 11,
    pvpLosses: 2,
    winRate: 85,
    bestDifficulty: 5,
    avgAccuracy: 95,
  },
  {
    studentEmail: 'gia.bao@khongtunhi.com',
    displayName: 'Trần Gia Bảo',
    avatarInitials: 'TB',
    classCode: 'YCT2-04',
    mmr: 1625,
    arenaPoints: 980,
    gamesPlayed: 10,
    pvpWins: 7,
    pvpLosses: 3,
    winRate: 70,
    bestDifficulty: 4,
    avgAccuracy: 92,
  },
  {
    studentEmail: 'hoangngan@khongtunhi.com',
    displayName: 'Bé Nguyễn Hoàng Ngân',
    avatarInitials: 'BN',
    classCode: 'YCT2-04',
    mmr: 1465,
    arenaPoints: 790,
    gamesPlayed: 8,
    pvpWins: 5,
    pvpLosses: 2,
    winRate: 71,
    bestDifficulty: 4,
    avgAccuracy: 90,
  },
  {
    studentEmail: 'linh.lam@khongtunhi.com',
    displayName: 'Lâm Khánh Linh',
    avatarInitials: 'LL',
    classCode: 'YCT2-04',
    mmr: 1280,
    arenaPoints: 540,
    gamesPlayed: 6,
    pvpWins: 3,
    pvpLosses: 3,
    winRate: 50,
    bestDifficulty: 3,
    avgAccuracy: 87,
  },
  {
    studentEmail: 'anh.khoa@khongtunhi.com',
    displayName: 'Phạm Anh Khoa',
    avatarInitials: 'PK',
    classCode: 'HSK2-02',
    mmr: 1120,
    arenaPoints: 360,
    gamesPlayed: 5,
    pvpWins: 2,
    pvpLosses: 3,
    winRate: 40,
    bestDifficulty: 3,
    avgAccuracy: 84,
  },
  {
    studentEmail: 'thao.vy@khongtunhi.com',
    displayName: 'Đỗ Thảo Vy',
    avatarInitials: 'ĐV',
    classCode: 'YCT1-01',
    mmr: 965,
    arenaPoints: 210,
    gamesPlayed: 4,
    pvpWins: 1,
    pvpLosses: 2,
    winRate: 33,
    bestDifficulty: 2,
    avgAccuracy: 86,
  },
];

function readLocalProfile(user?: { email?: string; name?: string; classCode?: string | null }): ArenaProfile {
  const normalizedUserEmail = String(user?.email || '').trim().toLowerCase();
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ArenaProfile;
      const parsedEmail = String(parsed?.studentEmail || '').trim().toLowerCase();
      if (!normalizedUserEmail || parsedEmail === normalizedUserEmail) {
        return { ...parsed, rankTier: getRankTier(parsed.mmr) };
      }
    }
  } catch {
    // ignore storage errors
  }
  const isDemoUser = !normalizedUserEmail || normalizedUserEmail === 'hoangngan@khongtunhi.com';
  const mmr = isDemoUser ? 1465 : 1000;
  return {
    studentEmail: user?.email || 'hoangngan@khongtunhi.com',
    displayName: user?.name || (isDemoUser ? 'Bé Nguyễn Hoàng Ngân' : 'Học viên KTN'),
    classCode: user?.classCode ?? (isDemoUser ? 'YCT2-04' : ''),
    mmr,
    rd: isDemoUser ? 110 : 200,
    volatility: 0.06,
    peakMmr: mmr,
    rankTier: getRankTier(mmr),
    pvpWins: isDemoUser ? 12 : 0,
    pvpLosses: isDemoUser ? 5 : 0,
    pvpDraws: isDemoUser ? 1 : 0,
    pvpStreak: isDemoUser ? 2 : 0,
    bestPvpStreak: isDemoUser ? 4 : 0,
    soloGamesPlayed: isDemoUser ? 22 : 0,
    gamesPlayedToday: isDemoUser ? 2 : 0,
    totalArenaPoints: isDemoUser ? 3420 : 0,
    bestDifficulty: (isDemoUser ? 4 : 1) as DifficultyTier,
    recentEvents: [],
  };
}

function saveLocalProfile(profile: ArenaProfile) {
  try {
    localStorage.setItem(
      LOCAL_PROFILE_KEY,
      JSON.stringify({
        ...profile,
        studentEmail: String(profile.studentEmail || '').trim().toLowerCase(),
      })
    );
  } catch {
    // ignore
  }
}

function readLocalEvents(): LocalEventRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_EVENTS_KEY);
    return raw ? (JSON.parse(raw) as LocalEventRecord[]) : [];
  } catch {
    return [];
  }
}

function pushLocalEvent(evt: LocalEventRecord) {
  try {
    const list = readLocalEvents();
    list.unshift(evt);
    localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(list.slice(0, 60)));
  } catch {
    // ignore
  }
}

const localMatches = new Map<
  string,
  {
    id: string;
    difficulty: DifficultyTier;
    levelId: string;
    boardSeed: number;
    durationSec: number;
    startedAtMs: number;
    isBot: boolean;
    botTier: DifficultyTier;
    playerEmail: string;
    playerName: string;
    playerMmr: number;
    playerRd: number;
    classCode: string;
    myScore: number;
    myWords: number;
    myCombo: number;
    myAcc: number;
    settled?: boolean;
    result?: PvPMatchState;
  }
>();

export async function fetchArenaClassActivity(params: {
  classCode: string;
  period: LeaderboardPeriod;
}): Promise<ArenaClassActivityResponse | null> {
  const cleanCode = String(params.classCode || '').trim().toUpperCase();
  if (!cleanCode) return null;
  try {
    const qs = new URLSearchParams({ classCode: cleanCode, period: params.period });
    const res = await ktnRequest<ArenaClassActivityResponse>(
      `/api/ktn/arena/class-activity?${qs.toString()}`,
      { method: 'GET', silentBackgroundSync: true }
    );
    if (res?.ok) return res;
  } catch {
    // offline/demo fallback below
  }
  const shouldUseDemoFallback =
    useUiStore.getState().isDemoMode === true ||
    (import.meta.env.MODE === 'test' && !getStoredSession());
  if (!shouldUseDemoFallback) return null;
  const activeDemo = DEMO_FALLBACK_ENTRIES.filter(
    (e) => e.classCode.toUpperCase() === cleanCode
  ).map((e) => ({
    studentEmail: e.studentEmail,
    displayName: e.displayName,
    studentCode: '',
    gamesPlayed: e.gamesPlayed,
    pvpGames: e.pvpWins + e.pvpLosses,
    soloGames: Math.max(0, e.gamesPlayed - (e.pvpWins + e.pvpLosses)),
    arenaPoints: e.arenaPoints,
    avgAccuracy: e.avgAccuracy,
    lastPlayedAt: new Date().toISOString(),
  }));
  return {
    ok: true,
    classCode: cleanCode,
    period: params.period,
    totalStudents: activeDemo.length,
    activeCount: activeDemo.length,
    inactiveCount: 0,
    activeStudents: activeDemo,
    inactiveStudents: [],
  };
}

export async function fetchArenaLeaderboard(params: {
  period: LeaderboardPeriod;
  scope: LeaderboardScope;
  track: LeaderboardTrack;
  classCode?: string | null;
  myEmail?: string;
  nocache?: boolean;
}): Promise<LeaderboardResponse> {
  const qs = new URLSearchParams({
    period: params.period,
    scope: params.scope,
    track: params.track,
    ...(params.classCode ? { classCode: params.classCode } : {}),
    ...(params.nocache ? { nocache: '1' } : {}),
  });

  try {
    const res = await ktnRequest<LeaderboardResponse>(`/api/ktn/arena/leaderboard?${qs.toString()}`, {
      method: 'GET',
    });
    if (res && res.ok && Array.isArray(res.entries)) {
      const normalizedEntries = res.entries.map((e) => ({
        ...e,
        rankTier: getRankTier(e.mmr),
      }));
      const normalizedMe = res.me ? { ...res.me, rankTier: getRankTier(res.me.mmr) } : null;
      const derived = buildLocalLeagueMeta(normalizedEntries, normalizedMe);
      return {
        ...res,
        entries: normalizedEntries,
        me: normalizedMe,
        cohort: res.cohort ?? derived.cohort,
        rival: res.rival !== undefined ? res.rival : derived.rival,
        classCup: res.classCup && res.classCup.length > 0 ? res.classCup : derived.classCup,
      };
    }
  } catch {
    // fallback below when allowed
  }

  const shouldUseDemoFallback =
    useUiStore.getState().isDemoMode === true ||
    (import.meta.env.MODE === 'test' && !getStoredSession());
  if (!shouldUseDemoFallback) {
    return {
      ok: false,
      period: params.period,
      window: getPeriodWindow(params.period),
      scope: params.scope,
      track: params.track,
      entries: [],
      me: null,
      cohort: null,
      rival: null,
      classCup: [],
      totalPlayers: 0,
    };
  }

  const window = getPeriodWindow(params.period);
  const localEvents = readLocalEvents().filter((e) => {
    const inPeriod = e.createdAt >= window.startIso && e.createdAt < window.endIso;
    if (!inPeriod) return false;
    if (params.track === 'pvp') return e.playType === 'pvp';
    if (params.track === 'solo') return e.playType === 'solo';
    return true;
  });

  const periodFactor =
    params.period === 'day'
      ? 0.25
      : params.period === 'week'
      ? 1
      : params.period === 'month'
      ? 2.2
      : params.period === 'quarter'
      ? 3.8
      : 6.2;

  const extraByEmail = new Map<string, { ap: number; games: number; wins: number; losses: number }>();
  for (const e of localEvents) {
    const key = e.studentEmail.toLowerCase();
    const cur = extraByEmail.get(key) || { ap: 0, games: 0, wins: 0, losses: 0 };
    cur.ap += e.pointsDelta;
    cur.games += 1;
    if (e.playType === 'pvp' && e.isWin === true) cur.wins += 1;
    if (e.playType === 'pvp' && e.isWin === false) cur.losses += 1;
    extraByEmail.set(key, cur);
  }

  const meProf = readLocalProfile({ email: params.myEmail });
  const rows: LeaderboardEntry[] = DEMO_FALLBACK_ENTRIES.filter((r) =>
    params.scope === 'class' && params.classCode
      ? r.classCode.toUpperCase() === params.classCode.toUpperCase()
      : true
  ).map((r) => {
    const ex = extraByEmail.get(r.studentEmail.toLowerCase());
    const isMe =
      r.studentEmail.toLowerCase() === (params.myEmail || meProf.studentEmail).toLowerCase();
    const mmr = isMe ? meProf.mmr : r.mmr;
    const baseTrackMult = params.track === 'pvp' ? 0.68 : params.track === 'solo' ? 0.45 : 1;
    const arenaPoints = Math.max(
      0,
      Math.round(r.arenaPoints * periodFactor * baseTrackMult + (ex?.ap || 0))
    );
    const pvpWins = r.pvpWins + (ex?.wins || 0);
    const pvpLosses = r.pvpLosses + (ex?.losses || 0);
    const totalPvp = pvpWins + pvpLosses;
    return {
      rank: 0,
      ...r,
      mmr,
      rankTier: getRankTier(mmr),
      arenaPoints,
      gamesPlayed: Math.max(1, Math.round(r.gamesPlayed * periodFactor)) + (ex?.games || 0),
      pvpWins,
      pvpLosses,
      winRate: totalPvp > 0 ? Math.round((pvpWins / totalPvp) * 100) : r.winRate,
      isMe,
    };
  });

  rows.sort((a, b) =>
    params.track === 'pvp' ? b.mmr - a.mmr || b.arenaPoints - a.arenaPoints : b.arenaPoints - a.arenaPoints || b.mmr - a.mmr
  );

  const entries = rows.map((r, i) => ({ ...r, rank: i + 1 }));
  const me = entries.find((e) => e.isMe) || null;
  const { cohort, rival, classCup } = buildLocalLeagueMeta(entries, me);
  return {
    ok: true,
    period: params.period,
    window,
    scope: params.scope,
    track: params.track,
    entries,
    me,
    cohort,
    rival,
    classCup,
    totalPlayers: entries.length,
  };
}

export async function fetchArenaProfile(user?: {
  email?: string;
  name?: string;
  classCode?: string | null;
}): Promise<ArenaProfile> {
  try {
    const res = await ktnRequest<{ ok: boolean; profile: ArenaProfile; todayGamesPlayed?: number }>(
      '/api/ktn/arena/profile',
      { method: 'GET' }
    );
    if (res?.ok && res.profile) {
      const normalized: ArenaProfile = {
        ...res.profile,
        gamesPlayedToday: res.profile.gamesPlayedToday ?? res.todayGamesPlayed ?? 0,
        rankTier: getRankTier(res.profile.mmr),
      };
      saveLocalProfile(normalized);
      return normalized;
    }
  } catch {
    // fallback below
  }
  return readLocalProfile(user);
}

export async function startSoloArenaSession(params: {
  mode: ArenaPlayModeId;
  difficulty: DifficultyTier;
  levelId: string;
}): Promise<string | null> {
  try {
    const startRes = await ktnRequest<{ ok: boolean; sessionId?: string; session?: { id: string } }>(
      '/api/ktn/arena/session/start',
      {
        method: 'POST',
        timeoutMs: 20000,
        silentBackgroundSync: true,
        body: JSON.stringify({
          mode: params.mode,
          difficulty: params.difficulty,
          levelId: params.levelId,
        }),
      }
    );
    const sid = startRes?.sessionId || startRes?.session?.id;
    return startRes?.ok && sid ? sid : null;
  } catch {
    return null;
  }
}

export async function recordSoloArenaSession(params: {
  mode: ArenaPlayModeId;
  difficulty: DifficultyTier;
  levelId: string;
  rawScore: number;
  accuracy: number;
  bestCombo: number;
  durationMs: number;
  correctCount?: number;
  sessionId?: string | null;
  startPromise?: Promise<string | null> | null;
  user?: { email?: string; name?: string; classCode?: string | null };
}): Promise<{ breakdown: ScoreBreakdown; profile: ArenaProfile }> {
  try {
    let sid = params.sessionId || null;
    if (!sid && params.startPromise) {
      sid = await params.startPromise.catch(() => null);
    }
    if (!sid) {
      sid = await startSoloArenaSession({
        mode: params.mode,
        difficulty: params.difficulty,
        levelId: params.levelId,
      });
    }
    if (sid) {
      const payloadObj = {
        sessionId: sid,
        mode: params.mode,
        difficulty: params.difficulty,
        levelId: params.levelId,
        rawScore: params.rawScore,
        accuracy: params.accuracy,
        bestCombo: params.bestCombo,
        durationMs: params.durationMs,
        ...(typeof params.correctCount === 'number'
          ? { correctCount: params.correctCount, wordsCrushed: params.correctCount }
          : {}),
      };
      let finishRes: {
        ok: boolean;
        breakdown?: ScoreBreakdown;
        profile?: ArenaProfile;
      } | null = null;
      try {
        finishRes = await ktnRequest('/api/ktn/arena/session/finish', {
          method: 'POST',
          body: JSON.stringify(payloadObj),
        });
      } catch (err) {
        const isNetErr = Boolean(err && typeof err === 'object' && 'isNetworkError' in err && (err as { isNetworkError?: boolean }).isNetworkError);
        if (isNetErr) {
          finishRes = await ktnRequest('/api/ktn/arena/session/finish', {
            method: 'POST',
            body: JSON.stringify({ ...payloadObj, idempotentRetry: true }),
          });
        } else {
          throw err;
        }
      }
      if (finishRes?.ok && finishRes.breakdown) {
        const refreshed = finishRes.profile
          ? { ...finishRes.profile, rankTier: getRankTier(finishRes.profile.mmr) }
          : await fetchArenaProfile(params.user);
        saveLocalProfile(refreshed);
        return { breakdown: finishRes.breakdown, profile: refreshed };
      }
    }
  } catch {
    // local demo persistence fallback below
  }

  const profile = readLocalProfile(params.user);
  const breakdown = calculateSoloScoreBreakdown({
    mode: params.mode,
    difficulty: params.difficulty,
    rawScore: params.rawScore,
    accuracy: params.accuracy,
    bestCombo: params.bestCombo,
    durationMs: params.durationMs,
    gamesPlayedToday: profile.gamesPlayedToday,
    playerMmr: profile.mmr,
    correctCount: params.correctCount,
  });

  const nextProfile: ArenaProfile = {
    ...profile,
    soloGamesPlayed: profile.soloGamesPlayed + 1,
    gamesPlayedToday: profile.gamesPlayedToday + 1,
    totalArenaPoints: Math.max(0, profile.totalArenaPoints + breakdown.finalArenaPoints),
    bestDifficulty: Math.max(profile.bestDifficulty, params.difficulty) as DifficultyTier,
  };
  saveLocalProfile(nextProfile);
  pushLocalEvent({
    id: `evt-${Date.now()}`,
    studentEmail: nextProfile.studentEmail,
    displayName: nextProfile.displayName,
    classCode: nextProfile.classCode,
    playType: 'solo',
    mode: params.mode,
    difficulty: params.difficulty,
    pointsDelta: breakdown.finalArenaPoints,
    mmrDelta: 0,
    accuracy: Math.round(params.accuracy),
    score: params.rawScore,
    createdAt: new Date().toISOString(),
  });

  return { breakdown, profile: nextProfile };
}

export async function matchmakeWordCrushPvP(params: {
  difficulty: DifficultyTier;
  levelId: string;
  allowBotFallback: boolean;
  preferBot?: boolean;
  elapsedWaitMs?: number;
  signal?: AbortSignal;
  user?: { email?: string; name?: string; classCode?: string | null };
}): Promise<{ status: 'waiting' | 'matched'; match?: PvPMatchState }> {
  const instantBot = Boolean(params.preferBot);
  const elapsedWaitMs = Math.max(0, Math.round(Number(params.elapsedWaitMs || 0)));
  try {
    const res = await ktnRequest<{
      ok: boolean;
      status: 'waiting' | 'queued' | 'matched';
      match?: PvPMatchState;
    }>('/api/ktn/arena/pvp/matchmake', {
      method: 'POST',
      timeoutMs: 7500,
      signal: params.signal,
      silentBackgroundSync: !instantBot && !params.allowBotFallback,
      body: JSON.stringify({
        difficulty: params.difficulty,
        levelId: params.levelId,
        preferBot: instantBot,
        allowBotFallback: params.allowBotFallback,
        elapsedWaitMs,
      }),
    });
    if (res?.ok) {
      return {
        status: res.status === 'matched' ? 'matched' : 'waiting',
        match: res.match,
      };
    }
  } catch (err) {
    if (params.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return { status: 'waiting' };
    }
    // local fallback below
  }

  if (!params.allowBotFallback && !instantBot) {
    return { status: 'waiting' };
  }

  const prof = readLocalProfile(params.user);
  const bot = KTN_ARENA_BOTS[params.difficulty];
  const boardSeed = Math.floor(100000 + Math.random() * 899999);
  const id = `local-pvp-${Date.now()}`;
  localMatches.set(id, {
    id,
    difficulty: params.difficulty,
    levelId: params.levelId,
    boardSeed,
    durationSec: 90,
    startedAtMs: Date.now(),
    isBot: true,
    botTier: params.difficulty,
    playerEmail: prof.studentEmail,
    playerName: prof.displayName,
    playerMmr: prof.mmr,
    playerRd: prof.rd,
    classCode: prof.classCode,
    myScore: 0,
    myWords: 0,
    myCombo: 0,
    myAcc: 100,
  });

  return {
    status: 'matched',
    match: {
      id,
      status: 'active',
      difficulty: params.difficulty,
      levelId: params.levelId,
      boardSeed,
      durationSec: 90,
      elapsedSec: 0,
      remainingSec: 90,
      startedAt: new Date().toISOString(),
      isBot: true,
      player1: {
        email: prof.studentEmail,
        name: prof.displayName,
        mmr: prof.mmr,
        score: 0,
        wordsCrushed: 0,
        bestCombo: 0,
        accuracy: 100,
        done: false,
      },
      player2: {
        email: null,
        name: bot.name,
        avatarEmoji: bot.avatarEmoji,
        mmr: bot.mmr,
        score: 0,
        wordsCrushed: 0,
        bestCombo: 0,
        accuracy: 100,
        done: false,
        latestEvent: `${bot.avatarEmoji} ${bot.name} đã sẵn sàng vào trận!`,
      },
    },
  };
}

export async function cancelWordCrushMatchmaking(): Promise<void> {
  try {
    await ktnRequest('/api/ktn/arena/pvp/matchmake', {
      method: 'DELETE',
      silentBackgroundSync: true,
      timeoutMs: 5000,
    });
  } catch {
    // ignore
  }
}

export async function fetchWordCrushMatchState(
  matchId: string,
  signal?: AbortSignal
): Promise<PvPMatchState | null> {
  if (!matchId || matchId.startsWith('local-')) return null;
  try {
    const res = await ktnRequest<{ ok: boolean; match: PvPMatchState }>(
      `/api/ktn/arena/pvp/match/${encodeURIComponent(matchId)}`,
      {
        method: 'GET',
        signal,
        timeoutMs: 7000,
        silentBackgroundSync: true,
      }
    );
    return res?.ok ? res.match : null;
  } catch {
    return null;
  }
}

export async function syncWordCrushMatchState(params: {
  matchId: string;
  score: number;
  wordsCrushed: number;
  bestCombo: number;
  accuracy: number;
  done?: boolean;
  forfeit?: boolean;
  signal?: AbortSignal;
  silentBackgroundSync?: boolean;
}): Promise<PvPMatchState | null> {
  const local = localMatches.get(params.matchId);
  if (!local) {
    const isFinal = Boolean(params.done || params.forfeit);
    const bodyStr = JSON.stringify({
      action: params.forfeit ? 'forfeit' : params.done ? 'finish' : 'progress',
      score: params.score,
      wordsCrushed: params.wordsCrushed,
      bestCombo: params.bestCombo,
      accuracy: params.accuracy,
      done: params.done,
      forfeit: params.forfeit,
    });
    try {
      const res = await ktnRequest<{ ok: boolean; match: PvPMatchState }>(
        `/api/ktn/arena/pvp/match/${encodeURIComponent(params.matchId)}`,
        {
          method: 'POST',
          signal: params.signal,
          timeoutMs: isFinal ? 12000 : 8000,
          silentBackgroundSync: params.silentBackgroundSync ?? !isFinal,
          body: bodyStr,
        }
      );
      return res?.ok ? res.match : null;
    } catch (err) {
      if (isFinal && !params.signal?.aborted) {
        try {
          const retryRes = await ktnRequest<{ ok: boolean; match: PvPMatchState }>(
            `/api/ktn/arena/pvp/match/${encodeURIComponent(params.matchId)}`,
            {
              method: 'POST',
              timeoutMs: 12000,
              silentBackgroundSync: false,
              body: bodyStr,
            }
          );
          return retryRes?.ok ? retryRes.match : null;
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  local.myScore = Math.max(local.myScore, params.score);
  local.myWords = Math.max(local.myWords, params.wordsCrushed);
  local.myCombo = Math.max(local.myCombo, params.bestCombo);
  local.myAcc = params.accuracy;

  const elapsedSec = Math.min(local.durationSec, Math.floor((Date.now() - local.startedAtMs) / 1000));
  const bot = KTN_ARENA_BOTS[local.botTier];
  const botTick = simulateBotLiveTick(bot, local.boardSeed, elapsedSec, local.durationSec);
  const finished = Boolean(params.forfeit || params.done || elapsedSec >= local.durationSec);

  if (finished && !local.settled) {
    local.settled = true;
    const finalTick = simulateBotLiveTick(bot, local.boardSeed, local.durationSec, local.durationSec);
    const prof = readLocalProfile({ email: local.playerEmail, name: local.playerName, classCode: local.classCode });
    const pvp = calculatePvPScoreBreakdown({
      difficulty: local.difficulty,
      playerMmr: prof.mmr,
      playerRd: prof.rd,
      opponentMmr: bot.mmr,
      myScore: local.myScore,
      oppScore: finalTick.score,
      isBot: true,
      forfeited: Boolean(params.forfeit),
    });

    const nextStreak =
      pvp.outcome === 'win' ? prof.pvpStreak + 1 : pvp.outcome === 'loss' ? 0 : prof.pvpStreak;
    const nextProfile: ArenaProfile = {
      ...prof,
      mmr: pvp.newMmr,
      rd: pvp.newRd,
      peakMmr: Math.max(prof.peakMmr, pvp.newMmr),
      rankTier: getRankTier(pvp.newMmr),
      pvpWins: prof.pvpWins + (pvp.outcome === 'win' ? 1 : 0),
      pvpLosses: prof.pvpLosses + (pvp.outcome === 'loss' ? 1 : 0),
      pvpDraws: prof.pvpDraws + (pvp.outcome === 'draw' ? 1 : 0),
      pvpStreak: nextStreak,
      bestPvpStreak: Math.max(prof.bestPvpStreak, nextStreak),
      totalArenaPoints: Math.max(0, prof.totalArenaPoints + pvp.breakdown.finalArenaPoints),
      bestDifficulty: Math.max(prof.bestDifficulty, local.difficulty) as DifficultyTier,
    };
    saveLocalProfile(nextProfile);
    pushLocalEvent({
      id: `evt-${Date.now()}`,
      studentEmail: nextProfile.studentEmail,
      displayName: nextProfile.displayName,
      classCode: nextProfile.classCode,
      playType: 'pvp',
      mode: 'wordcrush-pvp',
      difficulty: local.difficulty,
      pointsDelta: pvp.breakdown.finalArenaPoints,
      mmrDelta: pvp.breakdown.mmrDelta,
      isWin: pvp.outcome === 'win' ? true : pvp.outcome === 'loss' ? false : null,
      accuracy: local.myAcc,
      score: local.myScore,
      createdAt: new Date().toISOString(),
    });

    local.result = {
      id: local.id,
      status: 'finished',
      difficulty: local.difficulty,
      levelId: local.levelId,
      boardSeed: local.boardSeed,
      durationSec: local.durationSec,
      elapsedSec: local.durationSec,
      remainingSec: 0,
      startedAt: new Date(local.startedAtMs).toISOString(),
      isBot: true,
      player1: {
        email: local.playerEmail,
        name: local.playerName,
        mmr: prof.mmr,
        score: local.myScore,
        wordsCrushed: local.myWords,
        bestCombo: local.myCombo,
        accuracy: local.myAcc,
        done: true,
      },
      player2: {
        email: null,
        name: bot.name,
        avatarEmoji: bot.avatarEmoji,
        mmr: bot.mmr,
        score: finalTick.score,
        wordsCrushed: finalTick.wordsCrushed,
        bestCombo: finalTick.bestCombo,
        accuracy: finalTick.accuracy,
        done: true,
        latestEvent: finalTick.latestEvent,
      },
      winnerEmail: pvp.outcome === 'win' ? local.playerEmail : pvp.outcome === 'loss' ? 'BOT' : null,
      myBreakdown: pvp.breakdown,
    };
    return local.result;
  }

  if (local.result) return local.result;

  return {
    id: local.id,
    status: 'active',
    difficulty: local.difficulty,
    levelId: local.levelId,
    boardSeed: local.boardSeed,
    durationSec: local.durationSec,
    elapsedSec,
    remainingSec: Math.max(0, local.durationSec - elapsedSec),
    startedAt: new Date(local.startedAtMs).toISOString(),
    isBot: true,
    player1: {
      email: local.playerEmail,
      name: local.playerName,
      mmr: local.playerMmr,
      score: local.myScore,
      wordsCrushed: local.myWords,
      bestCombo: local.myCombo,
      accuracy: local.myAcc,
      done: false,
    },
    player2: {
      email: null,
      name: bot.name,
      avatarEmoji: bot.avatarEmoji,
      mmr: bot.mmr,
      score: botTick.score,
      wordsCrushed: botTick.wordsCrushed,
      bestCombo: botTick.bestCombo,
      accuracy: botTick.accuracy,
      done: botTick.done,
      latestEvent: botTick.latestEvent,
    },
  };
}

export async function createPvPRoom(params: {
  difficulty: DifficultyTier;
  levelId: string;
}): Promise<{ ok: boolean; roomCode?: string; matchId?: string; expiresAt?: string; message?: string }> {
  try {
    const res = await ktnRequest<{
      ok: boolean;
      roomCode?: string;
      matchId?: string;
      expiresAt?: string;
      message?: string;
    }>('/api/ktn/arena/pvp/room', {
      method: 'POST',
      body: JSON.stringify({
        action: 'create',
        difficulty: params.difficulty,
        levelId: params.levelId,
      }),
    });
    if (res?.ok && res.roomCode && res.matchId) {
      return res;
    }
  } catch {
    // offline fallback below
  }
  const code = String(Math.floor(1000 + Math.random() * 9000));
  return {
    ok: true,
    roomCode: code,
    matchId: `local-room-${code}-${Date.now()}`,
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
  };
}

export async function cancelPvPRoom(params: {
  roomCode?: string | null;
  matchId?: string | null;
}): Promise<void> {
  if (!params.roomCode && !params.matchId) return;
  if (params.matchId?.startsWith('local-room-')) return;
  try {
    await ktnRequest('/api/ktn/arena/pvp/room', {
      method: 'POST',
      silentBackgroundSync: true,
      timeoutMs: 5000,
      body: JSON.stringify({
        action: 'cancel',
        roomCode: params.roomCode || '',
        matchId: params.matchId || '',
      }),
    });
  } catch {
    // ignore
  }
}

export async function joinPvPRoom(params: {
  roomCode: string;
}): Promise<{ ok: boolean; match?: PvPMatchState; message?: string }> {
  try {
    const res = await ktnRequest<{
      ok: boolean;
      status?: string;
      match?: PvPMatchState;
      message?: string;
    }>('/api/ktn/arena/pvp/room', {
      method: 'POST',
      body: JSON.stringify({
        action: 'join',
        roomCode: params.roomCode,
      }),
    });
    if (res?.ok && res.match) {
      return { ok: true, match: res.match };
    }
    return { ok: false, message: res?.message || 'Không tìm thấy phòng 4 số.' };
  } catch {
    return { ok: false, message: 'Không thể kết nối tới phòng đấu.' };
  }
}

export interface PvPSocketHandle {
  sendCursor: (row: number, col: number) => void;
  sendWordCrushed: (payload: {
    score: number;
    wordsCrushed: number;
    bestCombo: number;
    combo: number;
    accuracy: number;
    wordId?: string;
  }) => void;
  sendFinish: (payload: { score: number; wordsCrushed: number; forfeit?: boolean }) => void;
  close: () => void;
}

export function connectPvPMatchSocket(
  matchId: string,
  userEmail: string | undefined,
  handlers: {
    onOpen?: () => void;
    onClose?: () => void;
    onMatchSync?: (match: PvPMatchState) => void;
    onOppCursor?: (pos: { row: number; col: number }) => void;
    onSabotage?: (sab: { kind: 'mist' | 'freeze'; fromName: string; untilMs: number }) => void;
    onSettleReady?: (match: PvPMatchState) => void;
  }
): PvPSocketHandle | null {
  if (
    typeof window === 'undefined' ||
    typeof WebSocket === 'undefined' ||
    matchId.startsWith('local-') ||
    window.location.hostname === 'localhost'
  ) {
    return null;
  }

  try {
    let authToken = '';
    for (const store of [window.localStorage, window.sessionStorage]) {
      for (const k of ['ktn_sll_persistent_auth_v2', 'ktn_v2_auth_session']) {
        try {
          const raw = store.getItem(k);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          const tok = parsed?.token || parsed?.state?.token;
          if (tok) {
            authToken = String(tok).trim();
            break;
          }
        } catch {
          // ignore malformed storage entry
        }
      }
      if (authToken) break;
    }
    if (!authToken) {
      return null;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = `?token=${encodeURIComponent(authToken)}`;
    const ws = new WebSocket(
      `${proto}//${window.location.host}/api/ktn/arena/pvp/ws/${encodeURIComponent(matchId)}${qs}`
    );

    ws.addEventListener('open', () => {
      handlers.onOpen?.();
    });

    ws.addEventListener('close', () => {
      handlers.onClose?.();
    });

    ws.addEventListener('error', () => {
      handlers.onClose?.();
    });

    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data || '{}'));
        if (
          (msg.type === 'state_sync' || msg.type === 'match_started' || msg.type === 'match_state') &&
          msg.match
        ) {
          handlers.onMatchSync?.(msg.match as PvPMatchState);
        } else if (msg.type === 'opp_cursor' && typeof msg.row === 'number' && typeof msg.col === 'number') {
          handlers.onOppCursor?.({ row: msg.row, col: msg.col });
        } else if (msg.type === 'sabotage') {
          handlers.onSabotage?.({
            kind: msg.kind === 'freeze' ? 'freeze' : 'mist',
            fromName: String(msg.fromName || 'Đối thủ'),
            untilMs: Date.now() + Number(msg.durationMs || 3200),
          });
        } else if (msg.type === 'match_settle_ready' && msg.match) {
          handlers.onSettleReady?.(msg.match as PvPMatchState);
        }
      } catch {
        // ignore malformed packets
      }
    });

    const safeSend = (obj: unknown) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(obj));
      }
    };

    return {
      sendCursor: (row, col) => safeSend({ type: 'cursor', row, col }),
      sendWordCrushed: (payload) => safeSend({ type: 'word_crushed', ...payload }),
      sendFinish: (payload) =>
        safeSend({ type: payload.forfeit ? 'forfeit' : 'finish', ...payload }),
      close: () => {
        try {
          ws.close(1000, 'Unmount');
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return null;
  }
}

import { DIFFICULTY_TIERS } from './difficultyEngine';
import type {
  ArenaPlayModeId,
  DifficultyTier,
  RankTierInfo,
  ScoreBreakdown,
} from './types';

export const KTN_RANK_TIERS: RankTierInfo[] = [
  {
    id: 'dong_sinh',
    nameVi: 'Đồng Sinh',
    emoji: '🌱',
    minMmr: 0,
    maxMmr: 999,
    badgeClass: 'bg-stone-100 text-stone-700 border-stone-300',
  },
  {
    id: 'tu_tai',
    nameVi: 'Tú Tài',
    emoji: '📜',
    minMmr: 1000,
    maxMmr: 1199,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  },
  {
    id: 'cu_nhan',
    nameVi: 'Cử Nhân',
    emoji: '🎋',
    minMmr: 1200,
    maxMmr: 1399,
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-300',
  },
  {
    id: 'cong_si',
    nameVi: 'Cống Sĩ',
    emoji: '💠',
    minMmr: 1400,
    maxMmr: 1599,
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-300',
  },
  {
    id: 'tien_si',
    nameVi: 'Tiến Sĩ',
    emoji: '🏮',
    minMmr: 1600,
    maxMmr: 1799,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  {
    id: 'bang_nhan',
    nameVi: 'Bảng Nhãn',
    emoji: '🐉',
    minMmr: 1800,
    maxMmr: 1999,
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-300',
  },
  {
    id: 'trang_nguyen',
    nameVi: 'Trạng Nguyên',
    emoji: '👑',
    minMmr: 2000,
    maxMmr: 9999,
    badgeClass: 'bg-red-50 text-red-800 border-red-300',
  },
];

export const MODE_BASE_NORM: Record<ArenaPlayModeId, number> = {
  'wordcrush-pvp': 45,
  'wordcrush-solo': 50,
  'memory-flip': 44,
  'speed-blitz': 46,
  'balloon-pop': 46,
  'zombie-defender': 50,
  'thien-thu': 52,
  'story-2d': 52,
};

export const MODE_EXPECTED_MS: Record<ArenaPlayModeId, number> = {
  'wordcrush-pvp': 90000,
  'wordcrush-solo': 75000,
  'memory-flip': 45000,
  'speed-blitz': 55000,
  'balloon-pop': 55000,
  'zombie-defender': 65000,
  'thien-thu': 90000,
  'story-2d': 180000,
};

export function getRankTier(mmr: number): RankTierInfo {
  const n = Number(mmr);
  const safe = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 1000;
  return (
    KTN_RANK_TIERS.find((t) => safe >= t.minMmr && safe <= t.maxMmr) ||
    KTN_RANK_TIERS[KTN_RANK_TIERS.length - 1]
  );
}

export function getFatigueMultiplier(gamesPlayedToday: number): number {
  if (gamesPlayedToday < 10) return 1.0;
  if (gamesPlayedToday < 20) return 0.6;
  if (gamesPlayedToday < 30) return 0.3;
  return 0.1;
}

function mmrToExpectedTier(mmr: number): DifficultyTier {
  if (mmr >= 1750) return 5;
  if (mmr >= 1450) return 4;
  if (mmr >= 1200) return 3;
  if (mmr >= 1020) return 2;
  return 1;
}

export function calculateSoloScoreBreakdown(params: {
  mode: ArenaPlayModeId;
  difficulty: DifficultyTier;
  rawScore: number;
  accuracy: number;
  bestCombo: number;
  durationMs: number;
  gamesPlayedToday: number;
  playerMmr: number;
}): ScoreBreakdown {
  const {
    mode,
    difficulty,
    rawScore,
    accuracy,
    bestCombo,
    durationMs,
    gamesPlayedToday,
    playerMmr,
  } = params;
  const tierMult = DIFFICULTY_TIERS[difficulty].multiplier;
  const basePoints = MODE_BASE_NORM[mode] ?? 48;
  const fatigueMultiplier = getFatigueMultiplier(gamesPlayedToday);
  const notes: string[] = [];

  if (accuracy < 50 || rawScore <= 0) {
    notes.push('Độ chính xác dưới 50% — không cộng điểm BXH để chống bấm bừa.');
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

  const accRatio = Math.max(0, Math.min(1, accuracy / 100));
  const accuracyFactor = Number(Math.pow(accRatio, 1.5).toFixed(3));
  const expectedMs = MODE_EXPECTED_MS[mode] ?? 55000;
  const speedRatio = expectedMs / Math.max(8000, durationMs);
  const speedFactor = Number(
    Math.max(0.85, Math.min(1.25, 0.9 + (speedRatio - 1) * 0.2)).toFixed(3)
  );
  const comboFactor = Number((1 + Math.min(Math.max(0, bestCombo), 10) * 0.025).toFixed(3));
  const expectedTier = mmrToExpectedTier(playerMmr);
  const smurfMultiplier = difficulty <= expectedTier - 2 ? 0.45 : 1.0;

  const finalArenaPoints = Math.max(
    1,
    Math.round(
      basePoints *
        tierMult *
        accuracyFactor *
        speedFactor *
        comboFactor *
        fatigueMultiplier *
        smurfMultiplier
    )
  );

  notes.push(`Chuẩn ${basePoints} × Tầng ${difficulty} (${tierMult}×)`);
  notes.push(
    `Chính xác ${Math.round(accuracy)}% (${accuracyFactor}×) · Tốc độ ${speedFactor}× · Combo ${comboFactor}×`
  );
  if (fatigueMultiplier < 1) {
    notes.push(
      `Giảm dần chống cày ván #${gamesPlayedToday + 1}: ${Math.round(fatigueMultiplier * 100)}%`
    );
  }
  if (smurfMultiplier < 1) {
    notes.push(
      `MMR (${playerMmr}) cao hơn nhiều so với Tầng ${difficulty}: áp dụng hệ số ${smurfMultiplier}×`
    );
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

export function calculatePvPScoreBreakdown(params: {
  difficulty: DifficultyTier;
  playerMmr: number;
  playerRd?: number;
  opponentMmr: number;
  myScore: number;
  oppScore: number;
  isBot: boolean;
  forfeited?: boolean;
}): {
  outcome: 'win' | 'loss' | 'draw';
  newMmr: number;
  newRd: number;
  breakdown: ScoreBreakdown;
} {
  const {
    difficulty,
    playerMmr,
    playerRd = 140,
    opponentMmr,
    myScore,
    oppScore,
    isBot,
    forfeited = false,
  } = params;

  const outcome: 'win' | 'loss' | 'draw' = forfeited
    ? 'loss'
    : myScore > oppScore
    ? 'win'
    : myScore < oppScore
    ? 'loss'
    : 'draw';

  const expected = 1 / (1 + Math.pow(10, (opponentMmr - playerMmr) / 400));
  const actual = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
  const k = Math.max(18, Math.min(42, Math.round(16 + (playerRd / 350) * 26)));
  const botFactor = isBot ? 0.85 : 1.0;
  const mmrDelta = Math.round(k * (actual - expected) * (isBot ? 0.8 : 1.0));
  const newMmr = Math.max(100, playerMmr + mmrDelta);
  const newRd = Math.max(45, Math.round(playerRd * 0.94));
  const tierMult = DIFFICULTY_TIERS[difficulty].multiplier;
  const notes: string[] = [];

  if (outcome === 'win') {
    const oppWeight = Number(
      Math.max(0.75, Math.min(1.45, 1 + (1 - expected) * 0.85)).toFixed(3)
    );
    const marginBonus = Number(
      Math.min(0.25, Math.max(0, (myScore - oppScore) / Math.max(300, oppScore || 300) * 0.25)).toFixed(3)
    );
    const bullyCap = playerMmr - opponentMmr > 400 ? 0.5 : 1.0;
    const finalArenaPoints = Math.max(
      8,
      Math.round(45 * tierMult * oppWeight * (1 + marginBonus) * botFactor * bullyCap)
    );
    notes.push(
      `Thắng PvP Tầng ${difficulty} (${tierMult}×) · Trọng số đối thủ ${oppWeight}×`
    );
    if (isBot) notes.push('Trận đấu Bot AI: hệ số 0.85× để cân bằng PvP người thật.');
    if (bullyCap < 1) notes.push('Chênh lệch MMR > 400: giảm 50% AP chống farm điểm.');
    return {
      outcome,
      newMmr,
      newRd,
      breakdown: {
        playType: 'pvp',
        mode: 'wordcrush-pvp',
        difficulty,
        basePoints: 45,
        difficultyMultiplier: tierMult,
        accuracyFactor: 1 + marginBonus,
        speedFactor: 1,
        comboFactor: 1,
        fatigueMultiplier: 1,
        smurfMultiplier: bullyCap,
        opponentWeight: oppWeight,
        botFactor,
        closeMatchRelief: 1,
        forfeitMultiplier: 1,
        finalArenaPoints,
        mmrDelta,
        notes,
      },
    };
  }

  if (outcome === 'draw') {
    const finalArenaPoints = Math.max(2, Math.round(12 * tierMult * botFactor));
    notes.push('Hòa điểm kịch tính — giữ nguyên phong độ.');
    return {
      outcome,
      newMmr,
      newRd,
      breakdown: {
        playType: 'pvp',
        mode: 'wordcrush-pvp',
        difficulty,
        basePoints: 12,
        difficultyMultiplier: tierMult,
        accuracyFactor: 1,
        speedFactor: 1,
        comboFactor: 1,
        fatigueMultiplier: 1,
        smurfMultiplier: 1,
        opponentWeight: 1,
        botFactor,
        closeMatchRelief: 1,
        forfeitMultiplier: 1,
        finalArenaPoints,
        mmrDelta,
        notes,
      },
    };
  }

  const oppWeight = Number(
    Math.max(0.7, Math.min(1.3, 1 + (expected - 0.5) * 0.7)).toFixed(3)
  );
  const isClose = !forfeited && oppScore > 0 && myScore >= oppScore * 0.85;
  const closeMatchRelief = isClose ? 0.75 : 1.0;
  const forfeitMultiplier = forfeited ? 1.25 : 1.0;
  const penalty = Math.max(
    4,
    Math.round(24 * tierMult * oppWeight * botFactor * closeMatchRelief * forfeitMultiplier)
  );

  notes.push(`Thua trận PvP Tầng ${difficulty}: trừ ${penalty} AP.`);
  if (isClose) notes.push('Thua sát nút (≥85% điểm đối thủ): giảm 25% mức phạt.');
  if (forfeited) notes.push('Thoát trận giữa chừng: chịu phạt 1.25×.');

  return {
    outcome,
    newMmr,
    newRd,
    breakdown: {
      playType: 'pvp',
      mode: 'wordcrush-pvp',
      difficulty,
      basePoints: 24,
      difficultyMultiplier: tierMult,
      accuracyFactor: 1,
      speedFactor: 1,
      comboFactor: 1,
      fatigueMultiplier: 1,
      smurfMultiplier: 1,
      opponentWeight: oppWeight,
      botFactor,
      closeMatchRelief,
      forfeitMultiplier,
      finalArenaPoints: -penalty,
      mmrDelta,
      notes,
    },
  };
}

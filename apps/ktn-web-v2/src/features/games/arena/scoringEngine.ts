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

export const MAX_DAILY_SOLO_AP = 1200;

export const MODE_MIN_CORRECT: Record<ArenaPlayModeId, number> = {
  'wordcrush-pvp': 4,
  'wordcrush-solo': 4,
  'memory-flip': 4,
  'speed-blitz': 6,
  'balloon-pop': 5,
  'zombie-defender': 5,
  'thien-thu': 5,
  'story-2d': 4,
};

export const MODE_MIN_FULL_SCORE: Record<ArenaPlayModeId, number> = {
  'wordcrush-pvp': 320,
  'wordcrush-solo': 320,
  'memory-flip': 300,
  'speed-blitz': 450,
  'balloon-pop': 400,
  'zombie-defender': 420,
  'thien-thu': 350,
  'story-2d': 300,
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
  if (gamesPlayedToday < 40) return 0.1;
  return 0;
}

export function computeSoloCompletionFactor(params: {
  mode: ArenaPlayModeId | string;
  rawScore: number;
  correctCount?: number;
}): number {
  const minCorrect = MODE_MIN_CORRECT[params.mode as ArenaPlayModeId] ?? 4;
  const minFullScore = MODE_MIN_FULL_SCORE[params.mode as ArenaPlayModeId] ?? 320;
  const c = Number(params.correctCount);
  if (Number.isFinite(c) && c > 0) {
    return Number(Math.max(0.15, Math.min(1, c / minCorrect)).toFixed(3));
  }
  return Number(Math.max(0.15, Math.min(1, Math.max(0, Number(params.rawScore || 0)) / minFullScore)).toFixed(3));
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
  correctCount?: number;
  noSpeedBonus?: boolean;
  dailySoloApRemaining?: number;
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
    correctCount,
    noSpeedBonus = false,
    dailySoloApRemaining = MAX_DAILY_SOLO_AP,
  } = params;
  const tierMult = DIFFICULTY_TIERS[difficulty].multiplier;
  const basePoints = MODE_BASE_NORM[mode] ?? 48;
  const fatigueMultiplier = getFatigueMultiplier(gamesPlayedToday);
  const notes: string[] = [];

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
  const expectedMs = MODE_EXPECTED_MS[mode] ?? 55000;
  const speedRatio = expectedMs / Math.max(8000, durationMs);
  const rawSpeedFactor = Number(
    Math.max(0.85, Math.min(1.25, 0.9 + (speedRatio - 1) * 0.2)).toFixed(3)
  );
  const speedFactor = noSpeedBonus
    ? 1.0
    : completionFactor < 1
      ? Math.min(1.0, rawSpeedFactor)
      : rawSpeedFactor;
  const comboFactor = Number((1 + Math.min(Math.max(0, bestCombo), 10) * 0.025).toFixed(3));
  const expectedTier = mmrToExpectedTier(playerMmr);
  const smurfMultiplier = difficulty <= expectedTier - 2 ? 0.45 : 1.0;

  const uncappedAp = Math.max(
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

  let finalArenaPoints = 0;
  if (fatigueMultiplier <= 0 || dailySoloApRemaining <= 0) {
    finalArenaPoints = 0;
  } else {
    finalArenaPoints = Math.min(uncappedAp, Math.max(0, Math.round(dailySoloApRemaining)));
  }

  notes.push(`Chuẩn ${basePoints} × Tầng ${difficulty} (${tierMult}×)`);
  notes.push(
    `Chính xác ${Math.round(accuracy)}% (${accuracyFactor}×) · Tốc độ ${speedFactor}× · Combo ${comboFactor}×`
  );
  if (completionFactor < 1) {
    notes.push(`Hoàn thành ${Math.round(completionFactor * 100)}% lượng từ mục tiêu của ván.`);
  }
  if (noSpeedBonus) {
    notes.push('Phiên hoàn tất dưới 5 giây: giữ nguyên hệ số tốc độ 1.0×.');
  }
  if (fatigueMultiplier === 0) {
    notes.push(`Đã vượt ngưỡng ${gamesPlayedToday + 1} ván tự luyện/ngày: dừng cộng điểm để bảo vệ sức khỏe.`);
  } else if (fatigueMultiplier < 1) {
    notes.push(
      `Giảm dần chống cày ván #${gamesPlayedToday + 1}: ${Math.round(fatigueMultiplier * 100)}%`
    );
  }
  if (dailySoloApRemaining <= 0 || (fatigueMultiplier > 0 && finalArenaPoints < uncappedAp)) {
    notes.push(`Áp dụng trần điểm tự luyện trong ngày (${MAX_DAILY_SOLO_AP} điểm).`);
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
  oppForfeited?: boolean;
  pvpToday?: number;
}): {
  outcome: 'win' | 'loss' | 'draw';
  newMmr: number;
  newRd: number;
  breakdown: ScoreBreakdown;
} {
  const {
    difficulty,
    playerMmr,
    playerRd = 150,
    opponentMmr,
    myScore,
    oppScore,
    isBot,
    forfeited = false,
    oppForfeited = false,
    pvpToday = 0,
  } = params;

  let outcome: 'win' | 'loss' | 'draw' = 'draw';
  if (forfeited) outcome = 'loss';
  else if (oppForfeited) outcome = 'win';
  else if (myScore > oppScore) outcome = 'win';
  else if (myScore < oppScore) outcome = 'loss';

  const clampedRd = Math.max(45, Math.min(350, playerRd || 150));
  const k = 20 + ((clampedRd - 45) / (350 - 45)) * 24;
  const expected = 1 / (1 + Math.pow(10, (opponentMmr - playerMmr) / 400));
  const actual = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
  let mmrDelta = Math.round(k * (actual - expected) * (isBot ? 0.8 : 1.0));
  const notes: string[] = [];

  if (outcome === 'win') {
    if (playerMmr - opponentMmr > 400) {
      mmrDelta = Math.min(mmrDelta, 2);
      notes.push('Luật chống bắt nạt: chênh >400 MMR chỉ nhận tối đa +2 MMR.');
    } else {
      mmrDelta = Math.max(6, mmrDelta);
    }
  } else if (outcome === 'loss') {
    mmrDelta = Math.min(-5, mmrDelta);
    if (forfeited) mmrDelta = Math.round(mmrDelta * 1.25);
  }

  const newMmr = Math.max(400, playerMmr + mmrDelta);
  const newRd = Math.max(45, Math.round(clampedRd * 0.92));
  const tierMult = DIFFICULTY_TIERS[difficulty].multiplier;
  const botFactor = isBot ? 0.85 : 1.0;
  const bullyCap = playerMmr - opponentMmr > 400 ? 0.5 : 1.0;
  const pvpFatigue = pvpToday >= 40 ? 0 : pvpToday >= 25 ? 0.2 : 1.0;

  if (outcome === 'win') {
    const maxS = Math.max(100, myScore, oppScore);
    const marginBonus = Number(
      (Math.max(0, Math.min(1, (myScore - oppScore) / maxS)) * 0.35).toFixed(3)
    );
    const oppWeight = Number(
      Math.max(0.65, Math.min(1.35, 1 + (0.5 - expected) * 0.85)).toFixed(3)
    );
    const finalArenaPoints =
      pvpFatigue === 0
        ? 0
        : Math.max(
            5,
            Math.round(45 * tierMult * (1 + marginBonus) * oppWeight * botFactor * bullyCap * pvpFatigue)
          );
    notes.push(`Thắng WordCrush Tầng ${difficulty} (${tierMult}×) · Hệ số đối thủ ${oppWeight}×`);
    if (isBot) notes.push('Đấu Bot AI: hệ số 0.85×');
    if (bullyCap < 1) notes.push('Chênh lệch MMR > 400: giảm 50% AP chống farm điểm.');
    if (pvpFatigue === 0) notes.push('Đã chạm giới hạn 40 trận PvP nhận điểm hôm nay.');
    else if (pvpFatigue < 1) notes.push('Giảm dần chống cày PvP (≥25 trận/ngày): còn 20% điểm.');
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
        fatigueMultiplier: pvpFatigue,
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
        playType: 'pvp',
        mode: 'wordcrush-pvp',
        difficulty,
        basePoints: 12,
        difficultyMultiplier: tierMult,
        accuracyFactor: 1,
        speedFactor: 1,
        comboFactor: 1,
        fatigueMultiplier: pvpFatigue,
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

  notes.push(`Thua trận PvP Tầng ${difficulty}: trừ ${penalty} AP`);
  if (isClose) notes.push('Thua sát nút (≥85% điểm đối thủ): giảm 25% mức phạt.');
  if (forfeited) notes.push('Bỏ trận giữa chừng: chịu phạt 1.25×.');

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

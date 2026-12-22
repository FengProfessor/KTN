import type { GameModeId } from '../types/game.types';

export type DifficultyTier = 1 | 2 | 3 | 4 | 5;

export type LeaderboardPeriod = 'day' | 'week' | 'month' | 'quarter' | 'year';

export type LeaderboardScope = 'global' | 'class';

export type LeaderboardTrack = 'overall' | 'pvp' | 'solo';

export type ArenaPlayModeId = GameModeId | 'wordcrush-pvp';

export interface PeriodWindow {
  period: LeaderboardPeriod;
  labelVi: string;
  subLabelVi: string;
  startIso: string;
  endIso: string;
  resetInMs: number;
}

export interface DifficultyConfig {
  tier: DifficultyTier;
  nameVi: string;
  subtitleVi: string;
  badgeEmoji: string;
  multiplier: number;
  boardSize: number;
  allowDiagonal: boolean;
  showPinyin: boolean;
  showHanViet: boolean;
  timeLimitSec: number;
  baseSpeedFactor: number;
  distractorSimilarity: 'random' | 'near-level' | 'pinyin-tone' | 'hanzi-radical' | 'adversarial';
  enableIceTiles: boolean;
  enableBombTiles: boolean;
  maxLives: number | null;
  bombFuseMoves: number;
  pvpDurationSec: number;
  recommendedMmrMin: number;
  chipColor: string;
}

export type RankTierId =
  | 'dong_sinh'
  | 'tu_tai'
  | 'cu_nhan'
  | 'cong_si'
  | 'tien_si'
  | 'bang_nhan'
  | 'trang_nguyen';

export interface RankTierInfo {
  id: RankTierId;
  nameVi: string;
  emoji: string;
  minMmr: number;
  maxMmr: number;
  badgeClass: string;
}

export interface ScoreBreakdown {
  playType: 'solo' | 'pvp';
  mode: ArenaPlayModeId;
  difficulty: DifficultyTier;
  basePoints: number;
  difficultyMultiplier: number;
  accuracyFactor: number;
  speedFactor: number;
  comboFactor: number;
  fatigueMultiplier: number;
  smurfMultiplier: number;
  opponentWeight: number;
  botFactor: number;
  closeMatchRelief: number;
  forfeitMultiplier: number;
  finalArenaPoints: number;
  mmrDelta: number;
  notes: string[];
}

export interface LeaderboardEntry {
  rank: number;
  studentEmail: string;
  displayName: string;
  avatarInitials: string;
  classCode: string;
  mmr: number;
  rankTier: RankTierInfo;
  arenaPoints: number;
  gamesPlayed: number;
  pvpWins: number;
  pvpLosses: number;
  winRate: number;
  bestDifficulty: DifficultyTier;
  avgAccuracy: number;
  isMe?: boolean;
}

export interface CohortStandingInfo {
  cohortIndex: number;
  cohortSize: number;
  cohortNameVi: string;
  myCohortRank: number | null;
  promotionCut: number;
  demotionCut: number;
  zone: 'promotion' | 'safe' | 'demotion';
  entries: Array<LeaderboardEntry & { cohortRank: number }>;
}

export interface RivalInfo {
  rank: number;
  displayName: string;
  classCode: string;
  arenaPoints: number;
  mmr: number;
  gapPoints: number;
  gapMmr: number;
}

export interface ClassCupEntry {
  rank: number;
  classCode: string;
  activeStudents: number;
  totalArenaPoints: number;
  avgArenaPoints: number;
  avgMmr: number;
  fairCupScore: number;
}

export interface LeaderboardResponse {
  ok: boolean;
  period: LeaderboardPeriod;
  window: PeriodWindow;
  scope: LeaderboardScope;
  track: LeaderboardTrack;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  cohort?: CohortStandingInfo | null;
  rival?: RivalInfo | null;
  classCup?: ClassCupEntry[];
  totalPlayers: number;
  edgeCached?: boolean;
}

export interface ArenaProfile {
  studentEmail: string;
  displayName: string;
  classCode: string;
  mmr: number;
  rd: number;
  volatility: number;
  peakMmr: number;
  rankTier: RankTierInfo;
  pvpWins: number;
  pvpLosses: number;
  pvpDraws: number;
  pvpStreak: number;
  bestPvpStreak: number;
  soloGamesPlayed: number;
  gamesPlayedToday: number;
  totalArenaPoints: number;
  bestDifficulty: DifficultyTier;
  recentEvents?: Array<{
    id: string;
    play_type: 'solo' | 'pvp';
    mode: string;
    difficulty: DifficultyTier;
    points_delta: number;
    mmr_delta: number;
    is_win?: boolean | null;
    accuracy?: number;
    score?: number;
    created_at: string;
  }>;
}

export interface BotProfile {
  id: string;
  tier: DifficultyTier;
  name: string;
  titleVi: string;
  avatarEmoji: string;
  mmr: number;
  wordsPerMinute: number;
  accuracy: number;
  avgWordLen: number;
  comboChance: number;
  attackChance: number;
  taglineVi: string;
}

export interface PvPMatchState {
  id: string;
  roomCode?: string | null;
  status: 'active' | 'finished' | 'waiting_room' | 'cancelled' | 'abandoned';
  difficulty: DifficultyTier;
  levelId: string;
  boardSeed: number;
  durationSec: number;
  elapsedSec: number;
  remainingSec: number;
  startedAt: string;
  isBot: boolean;
  isGhost?: boolean;
  oppCursor?: { row: number; col: number } | null;
  sabotage?: { kind: 'mist' | 'freeze'; fromName: string; untilMs: number } | null;
  player1: {
    email: string;
    name: string;
    mmr: number;
    score: number;
    wordsCrushed: number;
    bestCombo: number;
    accuracy: number;
    done: boolean;
    forfeited?: boolean;
    apDelta?: number;
    mmrDelta?: number;
  };
  player2: {
    email?: string | null;
    name: string;
    avatarEmoji?: string;
    mmr: number;
    score: number;
    wordsCrushed: number;
    bestCombo: number;
    accuracy: number;
    done: boolean;
    forfeited?: boolean;
    apDelta?: number;
    mmrDelta?: number;
    latestEvent?: string | null;
  };
  winnerEmail?: string | null;
  winnerSide?: 'p1' | 'p2' | 'draw' | null;
  unranked?: boolean;
  mySide?: 'p1' | 'p2';
  myBreakdown?: ScoreBreakdown | null;
}

export interface ArenaClassActivityStudent {
  studentEmail: string;
  displayName: string;
  studentCode: string;
  gamesPlayed?: number;
  pvpGames?: number;
  soloGames?: number;
  arenaPoints?: number;
  avgAccuracy?: number;
  lastPlayedAt?: string | null;
}

export interface ArenaClassActivityResponse {
  ok: boolean;
  classCode: string;
  period: LeaderboardPeriod;
  totalStudents: number;
  activeCount: number;
  inactiveCount: number;
  activeStudents: ArenaClassActivityStudent[];
  inactiveStudents: ArenaClassActivityStudent[];
}

export type TileSpecial = 'normal' | 'gold' | 'ice' | 'bomb' | 'lightning';

export interface CrushTile {
  id: string;
  row: number;
  col: number;
  /** Un-toned uppercase Pinyin letter displayed in the grid (e.g. "N", "I", "H", "A", "O") */
  char: string;
  /** Toned uppercase Pinyin letter flashed when the word is found (e.g. "N", "Ǐ", "H", "Ǎ", "O") */
  tonedChar: string;
  special: TileSpecial;
  iceHits: number;
  bombFuse: number;
  /** True once its parent word has been found and flashed -> tile hides smoothly */
  hidden?: boolean;
}

export interface EmbeddedWordTarget {
  id: string;
  hanzi: string;
  pinyin: string;
  /** Continuous uppercase untoned Pinyin string matched by player (e.g. "NIHAO") */
  plainKey: string;
  plainChars: string[];
  tonedChars: string[];
  hanViet?: string;
  meaning: string;
  meaningEn?: string;
  visualEmoji: string;
  visualBgClass: string;
  imageUrl?: string;
  audioUrl?: string;
  isSpangram?: boolean;
  isWeakSrs?: boolean;
  lesson?: string;
  highlightColor: string;
  path: Array<{ row: number; col: number }>;
  found: boolean;
}

export interface WordCrushBoardState {
  seed: number;
  size: number;
  difficulty: DifficultyTier;
  levelId: string;
  allowDiagonal: boolean;
  allowWinding?: boolean;
  tiles: CrushTile[][];
  targets: EmbeddedWordTarget[];
  movesMade: number;
}

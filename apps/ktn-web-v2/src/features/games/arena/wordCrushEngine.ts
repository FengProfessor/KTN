import { getWordsForLevel } from '../services/vocabularyService';
import { STATIC_VOCABULARY } from '../data/staticVocabulary';
import type { GameWord } from '../types/game.types';
import { getDifficultyConfig, stripToneMarks } from './difficultyEngine';
import { getWordVisualMeta } from './wordVisuals';
import {
  resolveFlashcardAudioUrl,
  resolveFlashcardImageUrl,
  type FlashcardItem,
  type SmartFlashcardItem,
} from './flashcardWordSource';
import {
  findFlatHintStartCell,
  isValidAdjacentChain,
  tryEmbedWindingPathFlat,
} from './wordCrushFlatKernel';
import type {
  BotProfile,
  CrushTile,
  DifficultyTier,
  EmbeddedWordTarget,
  WordCrushBoardState,
} from './types';

export { findFlatHintStartCell as findBoardHintCell, isValidAdjacentChain };

export const KTN_ARENA_BOTS: Record<DifficultyTier, BotProfile> = {
  1: {
    id: 'ktn-bot-1',
    tier: 1,
    name: 'Tiểu Đồng (AI)',
    titleVi: 'Đồng Sinh · Nhập Môn',
    avatarEmoji: '🌱',
    mmr: 900,
    wordsPerMinute: 3.2,
    accuracy: 0.78,
    avgWordLen: 2.1,
    comboChance: 0.25,
    attackChance: 0.0,
    taglineVi: 'Chậm rãi, thân thiện cho học viên mới làm quen Pinyin.',
  },
  2: {
    id: 'ktn-bot-2',
    tier: 2,
    name: 'Tú Tài Nhí (AI)',
    titleVi: 'Tú Tài · Thông Thạo',
    avatarEmoji: '🐼',
    mmr: 1150,
    wordsPerMinute: 4.8,
    accuracy: 0.85,
    avgWordLen: 2.3,
    comboChance: 0.42,
    attackChance: 0.12,
    taglineVi: 'Nhịp ổn định, bắt đầu tạo combo 2–3 từ Pinyin.',
  },
  3: {
    id: 'ktn-bot-3',
    tier: 3,
    name: 'Cử Nhân Minh (AI)',
    titleVi: 'Cử Nhân · Tinh Thông',
    avatarEmoji: '⚡',
    mmr: 1400,
    wordsPerMinute: 6.4,
    accuracy: 0.9,
    avgWordLen: 2.5,
    comboChance: 0.56,
    attackChance: 0.22,
    taglineVi: 'Nối chéo 8 hướng rất nhanh và giữ chuỗi combo tốt.',
  },
  4: {
    id: 'ktn-bot-4',
    tier: 4,
    name: 'Tiến Sĩ Hán (AI)',
    titleVi: 'Tiến Sĩ · Cao Thủ',
    avatarEmoji: '🏮',
    mmr: 1680,
    wordsPerMinute: 8.2,
    accuracy: 0.94,
    avgWordLen: 2.8,
    comboChance: 0.72,
    attackChance: 0.34,
    taglineVi: 'Nhìn bóng hình đoán Pinyin không cần chữ gợi ý.',
  },
  5: {
    id: 'ktn-bot-5',
    tier: 5,
    name: 'Trạng Nguyên (AI)',
    titleVi: 'Trạng Nguyên · Tối Thượng',
    avatarEmoji: '🐉',
    mmr: 1950,
    wordsPerMinute: 10.2,
    accuracy: 0.97,
    avgWordLen: 3.1,
    comboChance: 0.85,
    attackChance: 0.45,
    taglineVi: 'Áp lực toàn trận 90 giây với chuỗi combo liên hoàn.',
  },
};

export function createSeededRng(seed: number): () => number {
  let a = (seed >>> 0) || 1337;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PINYIN_ALPHABET = Array.from('AEIOUBPMFDTNLGKHJQXZCSRYW');

const HIGHLIGHT_PALETTE = [
  '#F59E0B', // amber
  '#10B981', // emerald
  '#38BDF8', // sky
  '#EC4899', // pink
  '#A855F7', // purple
  '#F97316', // orange
];

const ORTHOGONAL_DIRS: Array<[number, number]> = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

const EIGHT_DIRS: Array<[number, number]> = [
  ...ORTHOGONAL_DIRS,
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function normalizePinyinGridChars(pinyin: string): {
  plainKey: string;
  plainChars: string[];
  tonedChars: string[];
} {
  // Strip parenthetical variants or extra punctuation, keep valid pinyin letters
  const cleanedRaw = pinyin.split(/[,/;(]/)[0] || pinyin;
  const chars = Array.from(cleanedRaw.trim());
  const plainChars: string[] = [];
  const tonedChars: string[] = [];

  for (const ch of chars) {
    if (/[\s\-'’·.]/.test(ch)) continue;
    const base = stripToneMarks(ch).replace(/ü/g, 'u').replace(/[^a-z]/g, '');
    if (base.length === 1) {
      plainChars.push(base.toUpperCase());
      tonedChars.push(ch.toUpperCase());
    }
  }

  return {
    plainKey: plainChars.join(''),
    plainChars,
    tonedChars,
  };
}

function getWordSearchGridSize(difficulty: DifficultyTier): number {
  if (difficulty === 1) return 7;
  if (difficulty === 2 || difficulty === 3) return 8;
  return 9;
}

function collectPinyinCandidates(
  levelId: string,
  maxLen: number,
  rng: () => number,
  flashcards?: SmartFlashcardItem[]
): Array<{
  id: string;
  hanzi: string;
  pinyin: string;
  meaning: string;
  meaningEn?: string;
  imageUrl?: string;
  audioUrl?: string;
  isWeakSrs?: boolean;
  lesson?: string;
  plainKey: string;
  plainChars: string[];
  tonedChars: string[];
}> {
  const mapped: Array<{
    id: string;
    hanzi: string;
    pinyin: string;
    meaning: string;
    meaningEn?: string;
    imageUrl?: string;
    audioUrl?: string;
    isWeakSrs?: boolean;
    lesson?: string;
    plainKey: string;
    plainChars: string[];
    tonedChars: string[];
  }> = [];
  const seenKeys = new Set<string>();

  if (flashcards && flashcards.length > 0) {
    for (const c of flashcards) {
      const norm = normalizePinyinGridChars(c.pinyin);
      if (norm.plainChars.length < 2 || norm.plainChars.length > maxLen) continue;
      if (seenKeys.has(norm.plainKey)) continue;
      seenKeys.add(norm.plainKey);
      mapped.push({
        id: c.key || `fc-${c.level}-${c.id}`,
        hanzi: c.word,
        pinyin: c.pinyin,
        meaning: c.meaningVi,
        meaningEn: c.meaningEn,
        imageUrl: resolveFlashcardImageUrl(c),
        audioUrl: c.resolvedAudioUrl || resolveFlashcardAudioUrl(c),
        isWeakSrs: Boolean(c.isWeakSrs),
        lesson: c.lesson,
        ...norm,
      });
    }
  } else {
    const levelWords = getWordsForLevel(levelId);
    const all: GameWord[] =
      levelWords.length >= 16 ? levelWords : [...levelWords, ...STATIC_VOCABULARY];
    for (const w of all) {
      const norm = normalizePinyinGridChars(w.pinyin);
      if (norm.plainChars.length < 2 || norm.plainChars.length > maxLen) continue;
      if (seenKeys.has(norm.plainKey)) continue;
      seenKeys.add(norm.plainKey);
      mapped.push({
        id: w.id,
        hanzi: w.hanzi,
        pinyin: w.pinyin,
        meaning: w.meaning,
        meaningEn: w.meaningEn,
        ...norm,
      });
    }
  }

  // Keep weak SRS cards weighted toward the front (~60% weak, 40% shuffled rest)
  const weakGroup = mapped.filter((m) => m.isWeakSrs);
  const normalGroup = mapped.filter((m) => !m.isWeakSrs);
  for (let i = weakGroup.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [weakGroup[i], weakGroup[j]] = [weakGroup[j], weakGroup[i]];
  }
  for (let i = normalGroup.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [normalGroup[i], normalGroup[j]] = [normalGroup[j], normalGroup[i]];
  }
  if (weakGroup.length === 0) return normalGroup;

  const prioritized: typeof mapped = [];
  let wi = 0;
  let ni = 0;
  while (wi < weakGroup.length || ni < normalGroup.length) {
    if (wi < weakGroup.length) prioritized.push(weakGroup[wi++]);
    if (wi < weakGroup.length) prioritized.push(weakGroup[wi++]);
    if (ni < normalGroup.length) prioritized.push(normalGroup[ni++]);
  }
  return prioritized;
}

/**
 * Strictly disjoint straight-ray placement so every word's cells disappear cleanly upon match
 * without destroying any remaining unfound words!
 */
function tryEmbedDisjointRay(
  occupied: boolean[][],
  plainChars: string[],
  allowDiagonal: boolean,
  rng: () => number
): Array<{ row: number; col: number }> | null {
  const size = occupied.length;
  const len = plainChars.length;
  const dirs = allowDiagonal ? EIGHT_DIRS : ORTHOGONAL_DIRS;

  for (let attempt = 0; attempt < 90; attempt++) {
    const [dr, dc] = dirs[Math.floor(rng() * dirs.length)];
    const startR = Math.floor(rng() * size);
    const startC = Math.floor(rng() * size);
    const endR = startR + dr * (len - 1);
    const endC = startC + dc * (len - 1);

    if (endR < 0 || endR >= size || endC < 0 || endC >= size) continue;

    const path: Array<{ row: number; col: number }> = [];
    let valid = true;
    for (let i = 0; i < len; i++) {
      const r = startR + dr * i;
      const c = startC + dc * i;
      if (occupied[r][c]) {
        valid = false;
        break;
      }
      path.push({ row: r, col: c });
    }

    if (valid) {
      for (const p of path) {
        occupied[p.row][p.col] = true;
      }
      return path;
    }
  }
  return null;
}

export function createWordCrushBoard(params: {
  seed: number;
  difficulty: DifficultyTier;
  levelId: string;
  targetCount?: number;
  flashcards?: SmartFlashcardItem[];
}): WordCrushBoardState {
  const { seed, difficulty, levelId, targetCount = 6, flashcards } = params;
  const cfg = getDifficultyConfig(difficulty);
  const size = getWordSearchGridSize(difficulty);
  const allowWinding = difficulty >= 4;
  const rng = createSeededRng(seed);

  const occupied: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  );
  const charGrid: Array<Array<{ char: string; tonedChar: string } | null>> = Array.from(
    { length: size },
    () => Array.from({ length: size }, () => null)
  );

  // Prefer words fitting cleanly inside grid size (<= size)
  const candidates = collectPinyinCandidates(levelId, size, rng, flashcards);
  const targets: EmbeddedWordTarget[] = [];

  for (const item of candidates) {
    if (targets.length >= targetCount) break;
    const useWinding = allowWinding && targets.length >= 2;
    const path = useWinding
      ? tryEmbedWindingPathFlat(occupied, item.plainChars.length, cfg.allowDiagonal, rng) ||
        tryEmbedDisjointRay(occupied, item.plainChars, cfg.allowDiagonal, rng)
      : tryEmbedDisjointRay(occupied, item.plainChars, cfg.allowDiagonal, rng);
    if (!path) continue;

    for (let i = 0; i < path.length; i++) {
      charGrid[path[i].row][path[i].col] = {
        char: item.plainChars[i],
        tonedChar: item.tonedChars[i],
      };
    }

    const visual = getWordVisualMeta({
      hanzi: item.hanzi,
      meaning: item.meaning,
      meaningEn: item.meaningEn,
    });
    targets.push({
      id: item.id,
      hanzi: item.hanzi,
      pinyin: item.pinyin,
      plainKey: item.plainKey,
      plainChars: item.plainChars,
      tonedChars: item.tonedChars,
      meaning: item.meaning,
      meaningEn: item.meaningEn,
      visualEmoji: visual.emoji,
      visualBgClass: visual.bgClass,
      imageUrl: item.imageUrl,
      audioUrl: item.audioUrl,
      isWeakSrs: Boolean(item.isWeakSrs),
      isSpangram: false,
      lesson: item.lesson,
      highlightColor: HIGHLIGHT_PALETTE[targets.length % HIGHLIGHT_PALETTE.length],
      path,
      found: false,
    });
  }

  // Mark the longest target (>= 4 chars) as the Imperial Spangram (👑 +35% bonus)
  let spangramIdx = -1;
  let longestLen = 3;
  targets.forEach((t, idx) => {
    if (t.plainChars.length > longestLen) {
      longestLen = t.plainChars.length;
      spangramIdx = idx;
    }
  });
  if (spangramIdx >= 0) {
    targets[spangramIdx].isSpangram = true;
    targets[spangramIdx].highlightColor = '#F59E0B';
    if (spangramIdx > 0 && targets[0]?.highlightColor === '#F59E0B') {
      targets[0].highlightColor = '#FB7185';
    }
  }

  let tileSeq = 1;
  const tiles: CrushTile[][] = charGrid.map((rowArr, r) =>
    rowArr.map((cell, c) => {
      const fallbackChar =
        PINYIN_ALPHABET[Math.floor(rng() * PINYIN_ALPHABET.length)] || 'A';
      const char = cell?.char || fallbackChar;
      const tonedChar = cell?.tonedChar || fallbackChar;

      let special: CrushTile['special'] = 'normal';
      let iceHits = 0;
      let bombFuse = 0;
      const roll = rng();

      if (cfg.enableBombTiles && roll < 0.035) {
        special = 'bomb';
        bombFuse = cfg.bombFuseMoves || 5;
      } else if (cfg.enableIceTiles && roll < 0.11) {
        special = 'ice';
        iceHits = 1;
      } else if (roll > 0.96) {
        special = 'lightning';
      } else if (roll > 0.9) {
        special = 'gold';
      }

      return {
        id: `t-${seed}-${r}-${c}-${tileSeq++}`,
        row: r,
        col: c,
        char,
        tonedChar,
        special,
        iceHits,
        bombFuse,
        hidden: false,
      };
    })
  );

  return {
    seed,
    size,
    difficulty,
    levelId,
    allowDiagonal: cfg.allowDiagonal,
    allowWinding,
    tiles,
    targets,
    movesMade: 0,
  };
}

export function isAdjacentCell(
  a: { row: number; col: number },
  b: { row: number; col: number },
  allowDiagonal: boolean
): boolean {
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.col - b.col);
  if (dr === 0 && dc === 0) return false;
  if (allowDiagonal) return dr <= 1 && dc <= 1;
  return dr + dc === 1;
}

/**
 * Computes straight grid ray cells between start and end (horizontal, vertical, or 45° diagonal).
 */
export function buildStraightRayPath(
  start: { row: number; col: number },
  end: { row: number; col: number },
  allowDiagonal: boolean
): Array<{ row: number; col: number }> | null {
  const dr = end.row - start.row;
  const dc = end.col - start.col;
  if (dr === 0 && dc === 0) return [start];

  const absR = Math.abs(dr);
  const absC = Math.abs(dc);
  const isOrtho = dr === 0 || dc === 0;
  const isDiag = absR === absC;

  if (!isOrtho && !(allowDiagonal && isDiag)) {
    return null;
  }

  const steps = Math.max(absR, absC);
  const stepR = dr === 0 ? 0 : dr / absR;
  const stepC = dc === 0 ? 0 : dc / absC;
  const ray: Array<{ row: number; col: number }> = [];
  for (let i = 0; i <= steps; i++) {
    ray.push({ row: start.row + stepR * i, col: start.col + stepC * i });
  }
  return ray;
}

export function isSameRayContinuation(
  path: Array<{ row: number; col: number }>,
  next: { row: number; col: number },
  allowDiagonal: boolean
): boolean {
  if (path.length === 0) return true;
  if (path.length === 1) return isAdjacentCell(path[0], next, allowDiagonal);
  const prev = path[path.length - 1];
  const stepR = path[1].row - path[0].row;
  const stepC = path[1].col - path[0].col;
  return next.row - prev.row === stepR && next.col - prev.col === stepC;
}

export function applyCrushMove(
  board: WordCrushBoardState,
  path: Array<{ row: number; col: number }>,
  comboCount: number,
  flashcards?: SmartFlashcardItem[]
): {
  matchedTarget: EmbeddedWordTarget | null;
  matchedCells: Array<{ row: number; col: number; tonedChar: string }>;
  pointsEarned: number;
  bombExploded: boolean;
  lightningTriggered: boolean;
  boardCompleted: boolean;
  nextBoard: WordCrushBoardState;
} {
  if (path.length < 2 || !isValidAdjacentChain(path, board.size, board.allowDiagonal)) {
    return {
      matchedTarget: null,
      matchedCells: [],
      pointsEarned: 0,
      bombExploded: false,
      lightningTriggered: false,
      boardCompleted: false,
      nextBoard: board,
    };
  }

  const hasHidden = path.some((p) => board.tiles[p.row]?.[p.col]?.hidden);
  if (hasHidden) {
    return {
      matchedTarget: null,
      matchedCells: [],
      pointsEarned: 0,
      bombExploded: false,
      lightningTriggered: false,
      boardCompleted: false,
      nextBoard: board,
    };
  }

  const formedPlain = path
    .map((p) => board.tiles[p.row]?.[p.col]?.char || '')
    .join('')
    .toUpperCase();

  const matchedTarget =
    board.targets.find((t) => !t.found && t.plainKey === formedPlain) || null;

  if (!matchedTarget) {
    return {
      matchedTarget: null,
      matchedCells: [],
      pointsEarned: 0,
      bombExploded: false,
      lightningTriggered: false,
      boardCompleted: false,
      nextBoard: board,
    };
  }

  const cfg = getDifficultyConfig(board.difficulty);
  const grid = board.tiles.map((row) => row.map((cell) => ({ ...cell })));
  let bonusMult = 1;
  if (matchedTarget.isSpangram) bonusMult *= 1.35;
  if (matchedTarget.isWeakSrs) bonusMult *= 1.25;
  if (comboCount >= 4) bonusMult *= 1.5; // Fever Mode!
  let lightningTriggered = false;

  const matchedCells = path.map((pos, idx) => {
    const tile = grid[pos.row][pos.col];
    if (tile.special === 'gold') bonusMult += 0.35;
    if (tile.special === 'lightning') lightningTriggered = true;
    const tonedChar = matchedTarget.tonedChars[idx] || tile.tonedChar || tile.char;
    tile.tonedChar = tonedChar;
    tile.hidden = true;
    return { row: pos.row, col: pos.col, tonedChar };
  });

  // Tick remaining non-hidden bomb tiles
  let bombExploded = false;
  for (let r = 0; r < board.size; r++) {
    for (let c = 0; c < board.size; c++) {
      const cell = grid[r][c];
      if (!cell.hidden && cell.special === 'bomb') {
        cell.bombFuse -= 1;
        if (cell.bombFuse <= 0) {
          bombExploded = true;
          cell.special = 'normal';
          cell.bombFuse = 0;
        }
      }
    }
  }

  const nextTargets = board.targets.map((t) =>
    t.id === matchedTarget.id ? { ...t, found: true } : t
  );
  const boardCompleted = nextTargets.every((t) => t.found);

  let nextBoard: WordCrushBoardState = {
    ...board,
    tiles: grid,
    targets: nextTargets,
    movesMade: board.movesMade + 1,
  };

  if (boardCompleted) {
    nextBoard = createWordCrushBoard({
      seed: board.seed + (board.movesMade + 1) * 7919,
      difficulty: board.difficulty,
      levelId: board.levelId,
      targetCount: board.targets.length || 6,
      flashcards,
    });
    nextBoard.movesMade = board.movesMade + 1;
  }

  const baseWordPts = 90 + matchedTarget.plainChars.length * 22;
  const comboBonus = Math.min(Math.max(0, comboCount - 1), 6) * 28;
  const pointsEarned = Math.round(
    (baseWordPts * cfg.multiplier + comboBonus) * bonusMult + (lightningTriggered ? 55 : 0)
  );

  return {
    matchedTarget,
    matchedCells,
    pointsEarned,
    bombExploded,
    lightningTriggered,
    boardCompleted,
    nextBoard,
  };
}

export function simulateBotLiveTick(
  bot: BotProfile,
  seed: number,
  elapsedSec: number,
  durationSec: number
): {
  score: number;
  wordsCrushed: number;
  bestCombo: number;
  accuracy: number;
  done: boolean;
  latestEvent: string | null;
} {
  const clamped = Math.max(0, Math.min(elapsedSec, durationSec));
  const rng = createSeededRng(seed + bot.tier * 31337);
  let t = 3.2;
  let score = 0;
  let wordsCrushed = 0;
  let combo = 0;
  let bestCombo = 0;
  let attempts = 0;
  let latestEvent: string | null = null;
  const avgInterval = 60 / bot.wordsPerMinute;
  const tierMult = getDifficultyConfig(bot.tier).multiplier;

  while (t <= clamped && t < durationSec) {
    attempts++;
    if (rng() <= bot.accuracy) {
      wordsCrushed++;
      combo = rng() <= bot.comboChance ? combo + 1 : 1;
      bestCombo = Math.max(bestCombo, combo);
      const pts = Math.round((85 + bot.avgWordLen * 28) * tierMult + Math.min(combo - 1, 5) * 24);
      const atk = rng() < bot.attackChance ? 65 : 0;
      score += pts + atk;
      if (atk > 0) {
        latestEvent = `${bot.avatarEmoji} ${bot.name} tung combo ×${combo} (+${pts + atk}đ)!`;
      }
    } else {
      combo = 0;
    }
    t += avgInterval * (0.65 + rng() * 0.7);
  }

  return {
    score,
    wordsCrushed,
    bestCombo,
    accuracy:
      attempts > 0 ? Math.round((wordsCrushed / attempts) * 100) : Math.round(bot.accuracy * 100),
    done: elapsedSec >= durationSec,
    latestEvent,
  };
}

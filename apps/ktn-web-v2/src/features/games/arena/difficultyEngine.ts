import type { GameWord } from '../types/game.types';
import { getWordsForLevel } from '../services/vocabularyService';
import { STATIC_VOCABULARY } from '../data/staticVocabulary';
import type { DifficultyConfig, DifficultyTier } from './types';

export const DIFFICULTY_TIERS: Record<DifficultyTier, DifficultyConfig> = {
  1: {
    tier: 1,
    nameVi: 'Nhập Môn',
    subtitleVi: 'Có Pinyin + Hán-Việt · Lưới 5×5 (4 hướng)',
    badgeEmoji: '🌱',
    multiplier: 1.0,
    boardSize: 5,
    allowDiagonal: false,
    showPinyin: true,
    showHanViet: true,
    timeLimitSec: 90,
    baseSpeedFactor: 0.78,
    distractorSimilarity: 'random',
    enableIceTiles: false,
    enableBombTiles: false,
    maxLives: null,
    bombFuseMoves: 0,
    pvpDurationSec: 90,
    recommendedMmrMin: 0,
    chipColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  2: {
    tier: 2,
    nameVi: 'Thông Thạo',
    subtitleVi: 'Có Pinyin · Lưới 6×6 (4 hướng)',
    badgeEmoji: '🐼',
    multiplier: 1.35,
    boardSize: 6,
    allowDiagonal: false,
    showPinyin: true,
    showHanViet: false,
    timeLimitSec: 75,
    baseSpeedFactor: 1.0,
    distractorSimilarity: 'near-level',
    enableIceTiles: false,
    enableBombTiles: false,
    maxLives: null,
    bombFuseMoves: 0,
    pvpDurationSec: 90,
    recommendedMmrMin: 950,
    chipColor: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  3: {
    tier: 3,
    nameVi: 'Tinh Thông',
    subtitleVi: 'Ẩn Pinyin · Lưới 7×7 · Nối 8 hướng',
    badgeEmoji: '⚡',
    multiplier: 1.75,
    boardSize: 7,
    allowDiagonal: true,
    showPinyin: false,
    showHanViet: false,
    timeLimitSec: 65,
    baseSpeedFactor: 1.25,
    distractorSimilarity: 'pinyin-tone',
    enableIceTiles: false,
    enableBombTiles: false,
    maxLives: 5,
    bombFuseMoves: 0,
    pvpDurationSec: 90,
    recommendedMmrMin: 1150,
    chipColor: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  4: {
    tier: 4,
    nameVi: 'Cao Thủ',
    subtitleVi: 'Chỉ Hán tự + Nghĩa · Ô Băng ❄️ · Gây nhiễu cao',
    badgeEmoji: '🏮',
    multiplier: 2.25,
    boardSize: 7,
    allowDiagonal: true,
    showPinyin: false,
    showHanViet: false,
    timeLimitSec: 55,
    baseSpeedFactor: 1.5,
    distractorSimilarity: 'hanzi-radical',
    enableIceTiles: true,
    enableBombTiles: false,
    maxLives: 4,
    bombFuseMoves: 0,
    pvpDurationSec: 90,
    recommendedMmrMin: 1400,
    chipColor: 'bg-orange-50 text-orange-800 border-orange-300',
  },
  5: {
    tier: 5,
    nameVi: 'Trạng Nguyên',
    subtitleVi: 'Lưới 8×8 · 3 Mạng ❤️ · Băng ❄️ + Bom 💣 · ×3.0 điểm',
    badgeEmoji: '👑',
    multiplier: 3.0,
    boardSize: 8,
    allowDiagonal: true,
    showPinyin: false,
    showHanViet: false,
    timeLimitSec: 45,
    baseSpeedFactor: 1.85,
    distractorSimilarity: 'adversarial',
    enableIceTiles: true,
    enableBombTiles: true,
    maxLives: 3,
    bombFuseMoves: 5,
    pvpDurationSec: 90,
    recommendedMmrMin: 1650,
    chipColor: 'bg-rose-50 text-rose-800 border-rose-300',
  },
};

export const DIFFICULTY_LIST: DifficultyConfig[] = [
  DIFFICULTY_TIERS[1],
  DIFFICULTY_TIERS[2],
  DIFFICULTY_TIERS[3],
  DIFFICULTY_TIERS[4],
  DIFFICULTY_TIERS[5],
];

export function getDifficultyConfig(tier?: number): DifficultyConfig {
  if (tier === 2 || tier === 3 || tier === 4 || tier === 5) {
    return DIFFICULTY_TIERS[tier];
  }
  return DIFFICULTY_TIERS[1];
}

export function stripToneMarks(pinyin: string): string {
  return pinyin
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[āáǎà]/g, 'a')
    .replace(/[ēéěè]/g, 'e')
    .replace(/[īíǐì]/g, 'i')
    .replace(/[ōóǒò]/g, 'o')
    .replace(/[ūúǔùǖǘǚǜ]/g, 'u')
    .toLowerCase()
    .trim();
}

export function extractToneNumber(pinyinSyllable: string): 1 | 2 | 3 | 4 | 5 {
  if (/[āēīōūǖ]/.test(pinyinSyllable)) return 1;
  if (/[áéíóúǘ]/.test(pinyinSyllable)) return 2;
  if (/[ǎěǐǒǔǚ]/.test(pinyinSyllable)) return 3;
  if (/[àèìòùǜ]/.test(pinyinSyllable)) return 4;
  return 5;
}

const TONE_MAP: Record<string, [string, string, string, string]> = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  v: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

export function renderSyllableWithTone(baseSyllable: string, tone: 1 | 2 | 3 | 4): string {
  const clean = stripToneMarks(baseSyllable);
  if (!clean) return baseSyllable;
  const idx = tone - 1;
  if (clean.includes('a')) return clean.replace('a', TONE_MAP.a[idx]);
  if (clean.includes('e')) return clean.replace('e', TONE_MAP.e[idx]);
  if (clean.includes('o')) return clean.replace('o', TONE_MAP.o[idx]);
  if (clean.includes('iu')) return clean.replace('u', TONE_MAP.u[idx]);
  if (clean.includes('u')) return clean.replace('u', TONE_MAP.u[idx]);
  if (clean.includes('i')) return clean.replace('i', TONE_MAP.i[idx]);
  return clean;
}

/**
 * Selects distractors matching the cognitive load of the chosen Chinese difficulty tier:
 * - Tier 1: unrelated random words (clear contrast)
 * - Tier 2: same level words
 * - Tier 3: same initial or similar pinyin / syllable length
 * - Tier 4: overlapping Hanzi characters or similar character length
 * - Tier 5: adversarial combination (same Hanzi length + shared char/initial + similar pinyin)
 */
function normalizeMeaningKey(value?: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function getWordMeaningEn(word: GameWord): string {
  return String((word as GameWord & { meaningEn?: string }).meaningEn || '');
}

export function selectTieredDistractors(
  target: GameWord,
  count: number,
  tier: DifficultyTier,
  levelId?: string
): GameWord[] {
  const lvl = levelId || target.levelId || 'hsk1';
  const targetViKey = normalizeMeaningKey(target.meaning);
  const targetEnKey = normalizeMeaningKey(getWordMeaningEn(target));

  const collidesWithTarget = (w: GameWord): boolean => {
    if (w.id === target.id || w.hanzi === target.hanzi) return true;
    const viKey = normalizeMeaningKey(w.meaning);
    const enKey = normalizeMeaningKey(getWordMeaningEn(w));
    if (targetViKey && viKey && viKey === targetViKey) return true;
    if (targetEnKey && enKey && enKey === targetEnKey) return true;
    return false;
  };

  const sameLevelPool = getWordsForLevel(lvl).filter((w) => !collidesWithTarget(w));
  const widerPool = STATIC_VOCABULARY.filter((w) => !collidesWithTarget(w));

  const pool = sameLevelPool.length >= count + 6 ? sameLevelPool : [...sameLevelPool, ...widerPool];
  const targetLen = target.hanzi.length;
  const targetChars = new Set(Array.from(target.hanzi));
  const targetBase = stripToneMarks(target.pinyin);
  const targetInitial = targetBase.slice(0, 2);

  const scored = pool.map((candidate) => {
    let similarity = 0;
    const candBase = stripToneMarks(candidate.pinyin);
    if (candidate.hanzi.length === targetLen) similarity += 2;
    if (Array.from(candidate.hanzi).some((ch) => targetChars.has(ch))) similarity += 5;
    if (candBase.startsWith(targetInitial)) similarity += 3;
    if (candBase === targetBase) similarity += 4;
    if (candidate.levelId === target.levelId) similarity += 1;
    // Slight deterministic jitter so repeated calls remain fresh
    similarity += Math.random() * 1.4;
    return { word: candidate, similarity };
  });

  if (tier === 1) {
    // Low similarity first for clean beginner discrimination
    scored.sort((a, b) => a.similarity - b.similarity);
  } else if (tier === 2) {
    // Shuffled balanced selection
    scored.sort(() => Math.random() - 0.5);
  } else {
    // Tier 3-5: highest confusability first!
    scored.sort((a, b) => b.similarity - a.similarity);
  }

  const picked: GameWord[] = [];
  const usedHanzi = new Set<string>([target.hanzi]);
  const usedMeaningsVi = new Set<string>(targetViKey ? [targetViKey] : []);
  const usedMeaningsEn = new Set<string>(targetEnKey ? [targetEnKey] : []);

  for (const item of scored) {
    if (picked.length >= count) break;
    const viKey = normalizeMeaningKey(item.word.meaning);
    const enKey = normalizeMeaningKey(getWordMeaningEn(item.word));
    if (usedHanzi.has(item.word.hanzi)) continue;
    if (viKey && usedMeaningsVi.has(viKey)) continue;
    if (enKey && usedMeaningsEn.has(enKey)) continue;
    usedHanzi.add(item.word.hanzi);
    if (viKey) usedMeaningsVi.add(viKey);
    if (enKey) usedMeaningsEn.add(enKey);
    picked.push(item.word);
  }

  return picked;
}

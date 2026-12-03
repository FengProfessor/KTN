import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '../..');
const LEGACY_JS_DIR = path.join(REPO_ROOT, 'flashcards', 'assets', 'js');
const OUT_DATA_DIR = path.join(APP_ROOT, 'src', 'features', 'flashcards', 'data');

const CJK_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/g;

function extractHanziChars(word, fallbackChars) {
  const fromWord = String(word || '').match(CJK_CHAR_RE);
  if (fromWord && fromWord.length > 0) {
    return fromWord;
  }
  if (Array.isArray(fallbackChars)) {
    const cleaned = fallbackChars
      .map((ch) => String(ch || '').trim())
      .filter((ch) => ch.length > 0 && CJK_CHAR_RE.test(ch));
    CJK_CHAR_RE.lastIndex = 0;
    if (cleaned.length > 0) return cleaned;
  }
  return Array.from(String(word || '').trim()).filter((ch) => ch.trim().length > 0);
}

function cleanOptionalText(val) {
  const s = typeof val === 'string' ? val.trim() : '';
  return s.length > 0 ? s : undefined;
}

function normalizeCard(levelId, raw) {
  const id = Number(raw.id);
  let word = String(raw.word || '').trim();
  let pinyin = String(raw.pinyin || '').trim();
  let meaningVi = String(raw.meaning_vi || '').trim();
  let meaningEn = String(raw.meaning_en || '').trim();
  const category = String(raw.category || '').trim() || `Từ vựng ${levelId.toUpperCase()}`;
  const lesson = String(raw.lesson || '').trim() || `Lộ ${levelId.replace('lo', '')} • Thẻ ${id}`;
  let example = cleanOptionalText(raw.example);
  const examplePinyin = cleanOptionalText(raw.example_pinyin);
  const exampleVi = cleanOptionalText(raw.example_vi);
  let hanziChars = Array.isArray(raw.hanzi_chars) ? raw.hanzi_chars : undefined;

  let audioApproved = raw.audio_status === 'APPROVED' && Boolean(raw.audio);
  let audioFile = audioApproved ? String(raw.audio).trim() : undefined;
  const frontImg = cleanOptionalText(raw.front_img);
  const backImg = cleanOptionalText(raw.back_img);
  const thumbImg = cleanOptionalText(raw.thumb_img);
  let preferTextCard = false;

  // Known data repairs
  if (levelId === 'lo4' && id === 24) {
    word = '进去';
    pinyin = 'jìn qù';
    hanziChars = ['进', '去'];
    audioFile = 'assets/audio/cmn-进去.mp3';
    audioApproved = true;
    preferTextCard = true;
  } else if (levelId === 'lo6' && id === 16) {
    word = '突然';
    pinyin = 'tū rán';
    hanziChars = ['突', '然'];
    audioFile = 'assets/audio/cmn-突然.mp3';
    audioApproved = true;
    preferTextCard = true;
  } else if (levelId === 'lo5' && id === 55) {
    word = '左边';
    pinyin = 'zuǒ biān';
    meaningVi = 'Bên trái';
    meaningEn = 'Left side';
    example = '在左边';
    hanziChars = ['左', '边'];
    audioFile = undefined;
    audioApproved = false;
    preferTextCard = true;
  }

  // Drop redundant example that exactly duplicates the headword
  if (example && example.trim() === word) {
    example = undefined;
  }

  const normalizedChars = extractHanziChars(word, hanziChars);

  const item = {
    id,
    key: `${levelId}:${id}`,
    level: levelId,
    word,
    pinyin,
    meaningVi,
    meaningEn,
    category,
    lesson,
    ...(example ? { example } : {}),
    ...(example && examplePinyin ? { examplePinyin } : {}),
    ...(example && exampleVi ? { exampleVi } : {}),
    hanziChars: normalizedChars,
    ...(audioFile ? { audioFile } : {}),
    audioApproved,
    ...(frontImg ? { frontImg } : {}),
    ...(backImg ? { backImg } : {}),
    ...(thumbImg ? { thumbImg } : {}),
    ...(preferTextCard ? { preferTextCard: true } : {}),
  };

  return item;
}

function main() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(LEGACY_JS_DIR, 'cards-lo1.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(LEGACY_JS_DIR, 'cards-data.js'), 'utf8'), ctx);

  fs.mkdirSync(OUT_DATA_DIR, { recursive: true });

  const levelMetas = [];

  for (let order = 1; order <= 7; order++) {
    const levelId = `lo${order}`;
    const rawList = ctx.window[`FLASHCARDS_DATA_LO${order}`] || [];
    const seen = new Set();
    const cleanedList = [];

    for (const raw of rawList) {
      const normalized = normalizeCard(levelId, raw);
      const dedupeKey = `${normalized.word}|${normalized.pinyin.toLowerCase()}`;
      if (seen.has(dedupeKey)) {
        continue;
      }
      seen.add(dedupeKey);
      cleanedList.push(normalized);
    }

    const constName = `FLASHCARDS_LO${order}`;
    const tsContent =
      `import type { FlashcardItem } from './types';\n\n` +
      `export const ${constName}: FlashcardItem[] = ${JSON.stringify(cleanedList, null, 2)};\n`;

    fs.writeFileSync(path.join(OUT_DATA_DIR, `${levelId}.ts`), tsContent, 'utf8');

    levelMetas.push({
      id: levelId,
      order,
      labelVi: `Lộ ${order}`,
      labelEn: `Track ${order}`,
      count: cleanedList.length,
    });
  }

  const totalCount = levelMetas.reduce((acc, item) => acc + item.count, 0);

  const indexContent = `import type { FlashcardItem, FlashcardLevelId, FlashcardLevelMeta } from './types';

export type { FlashcardItem, FlashcardLevelId, FlashcardLevelMeta } from './types';

export const FLASHCARD_LEVELS: FlashcardLevelMeta[] = ${JSON.stringify(levelMetas, null, 2)};

export const TOTAL_FLASHCARDS_COUNT = ${totalCount};

const levelCache = new Map<FlashcardLevelId, FlashcardItem[]>();

export async function loadFlashcardLevel(levelId: FlashcardLevelId): Promise<FlashcardItem[]> {
  const cached = levelCache.get(levelId);
  if (cached) return cached;

  let items: FlashcardItem[];
  switch (levelId) {
    case 'lo1': {
      const mod = await import('./lo1');
      items = mod.FLASHCARDS_LO1;
      break;
    }
    case 'lo2': {
      const mod = await import('./lo2');
      items = mod.FLASHCARDS_LO2;
      break;
    }
    case 'lo3': {
      const mod = await import('./lo3');
      items = mod.FLASHCARDS_LO3;
      break;
    }
    case 'lo4': {
      const mod = await import('./lo4');
      items = mod.FLASHCARDS_LO4;
      break;
    }
    case 'lo5': {
      const mod = await import('./lo5');
      items = mod.FLASHCARDS_LO5;
      break;
    }
    case 'lo6': {
      const mod = await import('./lo6');
      items = mod.FLASHCARDS_LO6;
      break;
    }
    case 'lo7': {
      const mod = await import('./lo7');
      items = mod.FLASHCARDS_LO7;
      break;
    }
    default: {
      const mod = await import('./lo1');
      items = mod.FLASHCARDS_LO1;
      break;
    }
  }

  levelCache.set(levelId, items);
  return items;
}
`;

  fs.writeFileSync(path.join(OUT_DATA_DIR, 'index.ts'), indexContent, 'utf8');
  console.log('[FlashcardsDataGen] Generated 7 levels, total cards:', totalCount, levelMetas);
}

main();

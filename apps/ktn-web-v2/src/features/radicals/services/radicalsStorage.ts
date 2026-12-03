import type { FlashcardItem } from '@/features/flashcards/data/types';
import type { KtnUserSession } from '@/types/ktn.types';
import type { DetectiveMode } from '../data/types';

export interface RadicalsUserProgress {
  version: 1;
  exploredIds: string[];
  writtenIds: string[];
  unlockedFormulaIds: string[];
  bestScores: Record<DetectiveMode, number>;
  soundEnabled: boolean;
  guideDismissed?: boolean;
}

const DEFAULT_PROGRESS: RadicalsUserProgress = {
  version: 1,
  exploredIds: ['ren'],
  writtenIds: [],
  unlockedFormulaIds: [],
  bestScores: {
    meaning: 0,
    assemble: 0,
    confusable: 0,
  },
  soundEnabled: true,
  guideDismissed: false,
};

export function getRadicalsStorageKey(user?: KtnUserSession | null): string {
  const email = String(user?.email || '').trim().toLowerCase();
  const code = String(user?.code || '').trim().toLowerCase();
  const id = String(user?.id || '').trim().toLowerCase();
  const suffix = email || code || id || 'guest';
  return `ktn_radicals_v1:${suffix}`;
}

export function loadRadicalsProgress(user?: KtnUserSession | null): RadicalsUserProgress {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PROGRESS, bestScores: { ...DEFAULT_PROGRESS.bestScores } };
  }
  try {
    const raw = window.localStorage.getItem(getRadicalsStorageKey(user));
    if (!raw) {
      return { ...DEFAULT_PROGRESS, bestScores: { ...DEFAULT_PROGRESS.bestScores } };
    }
    const parsed = JSON.parse(raw) as Partial<RadicalsUserProgress>;
    return {
      version: 1,
      exploredIds: Array.isArray(parsed.exploredIds) ? parsed.exploredIds : ['ren'],
      writtenIds: Array.isArray(parsed.writtenIds) ? parsed.writtenIds : [],
      unlockedFormulaIds: Array.isArray(parsed.unlockedFormulaIds) ? parsed.unlockedFormulaIds : [],
      bestScores: {
        meaning: Number(parsed.bestScores?.meaning || 0),
        assemble: Number(parsed.bestScores?.assemble || 0),
        confusable: Number(parsed.bestScores?.confusable || 0),
      },
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      guideDismissed: Boolean(parsed.guideDismissed),
    };
  } catch {
    return { ...DEFAULT_PROGRESS, bestScores: { ...DEFAULT_PROGRESS.bestScores } };
  }
}

export function saveRadicalsProgress(
  user: KtnUserSession | null | undefined,
  progress: RadicalsUserProgress
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getRadicalsStorageKey(user), JSON.stringify(progress));
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

export function buildSyntheticWriteCard(opts: {
  key: string;
  word: string;
  pinyin: string;
  meaningVi: string;
  meaningEn: string;
}): FlashcardItem {
  const hanziChars = Array.from(opts.word).filter((ch) => /[\u4e00-\u9fff]/.test(ch));
  return {
    id: 0,
    key: opts.key,
    level: 'lo1',
    category: 'Bộ thủ · Radicals',
    lesson: 'Xưởng Chiết Tự KTN',
    word: opts.word,
    pinyin: opts.pinyin,
    meaningVi: opts.meaningVi,
    meaningEn: opts.meaningEn,
    hanziChars: hanziChars.length > 0 ? hanziChars : Array.from(opts.word),
    audioApproved: false,
    preferTextCard: true,
  };
}

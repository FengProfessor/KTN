import {
  FLASHCARD_LEVELS,
  loadFlashcardLevel,
  type FlashcardItem,
  type FlashcardLevelId,
  type FlashcardLevelMeta,
} from '@/features/flashcards/data';
import { resolveFlashcardAssetBase } from '@/features/flashcards/services/flashcardsAudio';
import {
  loadFlashcardsStore,
  markCardRemembered,
  saveFlashcardsStore,
} from '@/features/flashcards/services/flashcardsSrs';

export { FLASHCARD_LEVELS };
export type { FlashcardItem, FlashcardLevelId, FlashcardLevelMeta };

export type SmartFlashcardItem = FlashcardItem & {
  isWeakSrs?: boolean;
  resolvedAudioUrl?: string;
};

type UserIdentityLike = { email?: string | null; code?: string | null; id?: string | null } | null | undefined;

function toSrsUser(user?: UserIdentityLike) {
  if (!user) return null;
  return {
    email: user.email || undefined,
    code: user.code || undefined,
    id: user.id || undefined,
  };
}

export function mapLevelIdToFlashcardTrack(levelId?: string): FlashcardLevelId {
  const norm = String(levelId || 'lo1').trim().toLowerCase();
  if (
    norm === 'lo1' ||
    norm === 'lo2' ||
    norm === 'lo3' ||
    norm === 'lo4' ||
    norm === 'lo5' ||
    norm === 'lo6' ||
    norm === 'lo7'
  ) {
    return norm;
  }
  const numMatch = norm.match(/(?:yct|hsk|lo)(\d+)/);
  const n = numMatch ? Math.max(1, Math.min(7, Number(numMatch[1]))) : 1;
  return `lo${n}` as FlashcardLevelId;
}

export function resolveFlashcardImageUrl(card: FlashcardItem): string {
  const raw = card.thumbImg || card.frontImg || card.backImg || '';
  if (!raw) return '';
  if (/^(https?:|data:|\/)/i.test(raw)) return raw;
  const base = resolveFlashcardAssetBase();
  return `${base}/${raw.replace(/^\/+/, '')}`;
}

export function resolveFlashcardAudioUrl(card: FlashcardItem): string {
  const raw = card.audioFile || '';
  if (!raw) return '';
  if (/^(https?:|data:|\/)/i.test(raw)) return raw;
  const base = resolveFlashcardAssetBase();
  return `${base}/${raw.replace(/^\/+/, '')}`;
}

export async function loadWordCrushFlashcards(levelId: string): Promise<FlashcardItem[]> {
  const track = mapLevelIdToFlashcardTrack(levelId);
  const cards = await loadFlashcardLevel(track);
  // Filter cards that actually have an illustration image asset
  const withImg = cards.filter((c) => Boolean(c.thumbImg || c.frontImg));
  const preferred = withImg.filter((c) => !c.preferTextCard);
  return preferred.length >= 12 ? preferred : withImg;
}

/**
 * Loads Lộ 1-7 Flashcards enriched with student's SRS weak-card priority (~60% weak/due + 40% fresh/mastered)
 * and native MP3 pronunciation URLs.
 */
export async function loadSmartWordCrushFlashcards(
  levelId: string,
  user?: UserIdentityLike
): Promise<SmartFlashcardItem[]> {
  const cards = await loadWordCrushFlashcards(levelId);
  const store = loadFlashcardsStore(toSrsUser(user));
  const now = Date.now();
  const weak: SmartFlashcardItem[] = [];
  const rest: SmartFlashcardItem[] = [];

  for (const card of cards) {
    const key = card.key || `fc-${card.level}-${card.id}`;
    const p = store.progress[key];
    const isWeakSrs = Boolean(
      p &&
        (p.needsRelearn ||
          p.forgotCount > p.correctCount ||
          (p.box <= 1 && p.dueAt <= now))
    );
    const enriched: SmartFlashcardItem = {
      ...card,
      isWeakSrs,
      resolvedAudioUrl: resolveFlashcardAudioUrl(card),
    };
    if (isWeakSrs) weak.push(enriched);
    else rest.push(enriched);
  }

  if (weak.length === 0) return rest;
  // Blend ~60% weak cards first, followed by fresh/mastered cards so boards inject review naturally
  const mixed: SmartFlashcardItem[] = [];
  let wIdx = 0;
  let rIdx = 0;
  while (wIdx < weak.length || rIdx < rest.length) {
    if (wIdx < weak.length) mixed.push(weak[wIdx++]);
    if (wIdx < weak.length) mixed.push(weak[wIdx++]);
    if (rIdx < rest.length) mixed.push(rest[rIdx++]);
  }
  return mixed;
}

export function recordGameWordMastery(user: UserIdentityLike, cardKey: string): void {
  if (!cardKey) return;
  const srsUser = toSrsUser(user);
  const store = loadFlashcardsStore(srsUser);
  const nextProgress = markCardRemembered(store.progress, cardKey);
  if (nextProgress !== store.progress) {
    saveFlashcardsStore(srsUser, {
      ...store,
      progress: nextProgress,
    });
  }
}

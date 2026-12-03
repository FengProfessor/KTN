import type { FlashcardItem, FlashcardLevelId, FlashcardLevelMeta } from './types';

export type { FlashcardItem, FlashcardLevelId, FlashcardLevelMeta } from './types';

export const FLASHCARD_LEVELS: FlashcardLevelMeta[] = [
  {
    "id": "lo1",
    "order": 1,
    "labelVi": "Lộ 1",
    "labelEn": "Track 1",
    "count": 90
  },
  {
    "id": "lo2",
    "order": 2,
    "labelVi": "Lộ 2",
    "labelEn": "Track 2",
    "count": 109
  },
  {
    "id": "lo3",
    "order": 3,
    "labelVi": "Lộ 3",
    "labelEn": "Track 3",
    "count": 95
  },
  {
    "id": "lo4",
    "order": 4,
    "labelVi": "Lộ 4",
    "labelEn": "Track 4",
    "count": 100
  },
  {
    "id": "lo5",
    "order": 5,
    "labelVi": "Lộ 5",
    "labelEn": "Track 5",
    "count": 89
  },
  {
    "id": "lo6",
    "order": 6,
    "labelVi": "Lộ 6",
    "labelEn": "Track 6",
    "count": 83
  },
  {
    "id": "lo7",
    "order": 7,
    "labelVi": "Lộ 7",
    "labelEn": "Track 7",
    "count": 30
  }
];

export const TOTAL_FLASHCARDS_COUNT = 596;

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

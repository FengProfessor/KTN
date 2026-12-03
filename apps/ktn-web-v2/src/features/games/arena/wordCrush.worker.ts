import { createWordCrushBoard } from './wordCrushEngine';
import type { FlashcardItem } from './flashcardWordSource';
import type { DifficultyTier } from './types';

export interface WordCrushWorkerRequest {
  id: number;
  seed: number;
  difficulty: DifficultyTier;
  levelId: string;
  targetCount?: number;
  flashcards?: FlashcardItem[];
}

self.onmessage = (event: MessageEvent<WordCrushWorkerRequest>) => {
  const { id, seed, difficulty, levelId, targetCount, flashcards } = event.data;
  const board = createWordCrushBoard({
    seed,
    difficulty,
    levelId,
    targetCount,
    flashcards,
  });
  self.postMessage({ id, board });
};

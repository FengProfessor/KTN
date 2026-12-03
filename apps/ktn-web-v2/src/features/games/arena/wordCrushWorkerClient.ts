import { createWordCrushBoard } from './wordCrushEngine';
import type { FlashcardItem } from './flashcardWordSource';
import type { DifficultyTier, WordCrushBoardState } from './types';

let workerSeq = 1;
let sharedWorker: Worker | null = null;

function getOrCreateWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (!sharedWorker) {
    try {
      sharedWorker = new Worker(new URL('./wordCrush.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return null;
    }
  }
  return sharedWorker;
}

/**
 * Generates the WordCrush board off the UI thread via Web Worker when supported,
 * with zero-friction synchronous fallback in JSDOM/Vitest or restricted browsers.
 */
export function generateWordCrushBoardAsync(params: {
  seed: number;
  difficulty: DifficultyTier;
  levelId: string;
  targetCount?: number;
  flashcards?: FlashcardItem[];
}): Promise<WordCrushBoardState> {
  const worker = getOrCreateWorker();
  if (!worker) {
    return Promise.resolve(createWordCrushBoard(params));
  }

  const reqId = workerSeq++;
  return new Promise<WordCrushBoardState>((resolve) => {
    const timer = window.setTimeout(() => {
      worker.removeEventListener('message', onMsg);
      resolve(createWordCrushBoard(params));
    }, 1200);

    const onMsg = (ev: MessageEvent<{ id: number; board: WordCrushBoardState }>) => {
      if (ev.data?.id !== reqId) return;
      window.clearTimeout(timer);
      worker.removeEventListener('message', onMsg);
      resolve(ev.data.board);
    };

    worker.addEventListener('message', onMsg);
    try {
      worker.postMessage({ id: reqId, ...params });
    } catch {
      window.clearTimeout(timer);
      worker.removeEventListener('message', onMsg);
      resolve(createWordCrushBoard(params));
    }
  });
}

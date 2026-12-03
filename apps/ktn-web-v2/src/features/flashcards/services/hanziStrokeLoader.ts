import { resolveFlashcardAssetBase } from './flashcardsAudio';

export interface HanziStrokeCharData {
  strokes: string[];
  medians: number[][][];
}

export interface HanziWriterInstance {
  quiz: (options?: {
    showOutline?: boolean;
    onComplete?: (summary: { totalMistakes?: number }) => void;
    onMistake?: (strokeData: { strokeNum: number }) => void;
  }) => void;
  animateCharacter: (options?: { onComplete?: () => void }) => void;
  cancelQuiz: () => void;
  showCharacter: () => void;
  hideCharacter: () => void;
  showOutline: () => void;
  hideOutline: () => void;
}

export interface HanziWriterStatic {
  create: (
    element: HTMLElement | string,
    character: string,
    options: Record<string, unknown>
  ) => HanziWriterInstance;
}

export interface LoadedHanziAssets {
  HanziWriter: HanziWriterStatic | null;
  strokeData: Record<string, HanziStrokeCharData> | null;
}

interface FlashcardWindowGlobals extends Window {
  HanziWriter?: HanziWriterStatic;
  HANZI_STROKE_DATA?: Record<string, HanziStrokeCharData>;
  HANZI_STROKES?: Record<string, HanziStrokeCharData>;
}

let assetsPromise: Promise<LoadedHanziAssets> | null = null;
const cdnStrokeCache = new Map<string, HanziStrokeCharData>();

function loadExternalScript(src: string, timeoutMs = 8000): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false);

  const existing = document.querySelector<HTMLScriptElement>(`script[data-ktn-hanzi="${src}"]`);
  if (existing?.dataset.loaded === '1') {
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ok);
    };

    const timer = window.setTimeout(() => finish(false), timeoutMs);
    const script = existing || document.createElement('script');

    if (!existing) {
      script.src = src;
      script.async = true;
      script.dataset.ktnHanzi = src;
    }

    script.addEventListener(
      'load',
      () => {
        script.dataset.loaded = '1';
        finish(true);
      },
      { once: true }
    );
    script.addEventListener('error', () => finish(false), { once: true });

    if (!existing) {
      document.head.appendChild(script);
    }
  });
}

export async function loadHanziStrokeAssets(): Promise<LoadedHanziAssets> {
  if (typeof window === 'undefined') {
    return { HanziWriter: null, strokeData: null };
  }

  const win = window as FlashcardWindowGlobals;
  if (win.HanziWriter && (win.HANZI_STROKE_DATA || win.HANZI_STROKES)) {
    return {
      HanziWriter: win.HanziWriter,
      strokeData: win.HANZI_STROKE_DATA || win.HANZI_STROKES || null,
    };
  }

  if (assetsPromise) {
    return assetsPromise;
  }

  assetsPromise = (async () => {
    const base = resolveFlashcardAssetBase();
    await Promise.all([
      win.HanziWriter
        ? Promise.resolve(true)
        : loadExternalScript(`${base}/assets/js/hanzi-writer.min.js`),
      win.HANZI_STROKE_DATA || win.HANZI_STROKES
        ? Promise.resolve(true)
        : loadExternalScript(`${base}/assets/js/strokes-data.js`),
    ]);

    return {
      HanziWriter: win.HanziWriter ?? null,
      strokeData: win.HANZI_STROKE_DATA || win.HANZI_STROKES || null,
    };
  })();

  const result = await assetsPromise;
  if (!result.HanziWriter) {
    assetsPromise = null;
  }
  return result;
}

export function getOfflineCharacterStrokes(char: string): HanziStrokeCharData | null {
  if (typeof window === 'undefined') return null;
  const win = window as FlashcardWindowGlobals;
  return (
    win.HANZI_STROKE_DATA?.[char] ||
    win.HANZI_STROKES?.[char] ||
    cdnStrokeCache.get(char) ||
    null
  );
}

export function createHanziCharDataLoader(onMissingData?: (char: string) => void) {
  return (ch: string, onComplete: (data: HanziStrokeCharData) => void) => {
    const local = getOfflineCharacterStrokes(ch);
    if (local) {
      onComplete(local);
      return;
    }

    if (typeof fetch !== 'function') {
      onMissingData?.(ch);
      return;
    }

    fetch(`https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/${encodeURIComponent(ch)}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<HanziStrokeCharData>;
      })
      .then((data) => {
        if (data && Array.isArray(data.strokes)) {
          cdnStrokeCache.set(ch, data);
          onComplete(data);
        } else {
          onMissingData?.(ch);
        }
      })
      .catch(() => {
        onMissingData?.(ch);
      });
  };
}

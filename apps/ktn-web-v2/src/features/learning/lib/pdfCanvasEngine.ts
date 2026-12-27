const PDFJS_SOURCES = [
  {
    lib: '/vendor/pdfjs/pdf.min.js',
    worker: '/vendor/pdfjs/pdf.worker.min.js',
  },
  {
    lib: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    worker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  },
  {
    lib: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
    worker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
  },
  {
    lib: 'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js',
    worker: 'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
  },
];

export const PDF_RANGE_CHUNK_SIZE = 262_144;
export const MAX_PDF_CANVAS_PIXELS = 12_582_912;
const MAX_CACHED_PDF_DOCS = 3;

export interface PdfJsPageViewport {
  width: number;
  height: number;
}

export interface PdfJsPage {
  getViewport: (opts: { scale: number }) => PdfJsPageViewport;
  render: (opts: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfJsPageViewport;
    transform?: number[];
  }) => { promise: Promise<void>; cancel?: () => void };
  cleanup?: () => void;
}

export interface PdfJsDocument {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPage>;
  destroy?: () => Promise<void> | void;
}

export interface PdfJsLibGlobal {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: {
    url: string;
    rangeChunkSize?: number;
    disableAutoFetch?: boolean;
    disableStream?: boolean;
  }) => { promise: Promise<PdfJsDocument>; destroy?: () => Promise<void> | void };
}

let pdfJsLoadPromise: Promise<PdfJsLibGlobal> | null = null;
const pdfDocLruCache = new Map<string, PdfJsDocument>();
const pdfDocInFlight = new Map<string, Promise<PdfJsDocument>>();

function normalizePdfUrl(url: string): string {
  return String(url || '').split('#')[0].trim();
}

function loadPdfJsScript(libUrl: string, workerUrl: string): Promise<PdfJsLibGlobal> {
  return new Promise<PdfJsLibGlobal>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = libUrl;
    script.async = true;
    if (libUrl.startsWith('http')) {
      script.crossOrigin = 'anonymous';
    }
    script.onload = () => {
      const loaded = (window as unknown as { pdfjsLib?: PdfJsLibGlobal }).pdfjsLib;
      if (loaded) {
        loaded.GlobalWorkerOptions.workerSrc = workerUrl;
        resolve(loaded);
      } else {
        reject(new Error('pdfjsLib unavailable after script load'));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`PDF.js load failed: ${libUrl}`));
    };
    document.head.appendChild(script);
  });
}

export function loadPdfJsFromCdn(): Promise<PdfJsLibGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('PDF viewer requires browser environment'));
  }
  const existing = (window as unknown as { pdfjsLib?: PdfJsLibGlobal }).pdfjsLib;
  if (existing) {
    if (!existing.GlobalWorkerOptions.workerSrc) {
      existing.GlobalWorkerOptions.workerSrc = PDFJS_SOURCES[0].worker;
    }
    return Promise.resolve(existing);
  }
  if (pdfJsLoadPromise) return pdfJsLoadPromise;

  pdfJsLoadPromise = (async () => {
    for (const source of PDFJS_SOURCES) {
      try {
        return await loadPdfJsScript(source.lib, source.worker);
      } catch {
        // try next fallback source
      }
    }
    pdfJsLoadPromise = null;
    throw new Error('Không tải được tài liệu. Vui lòng thử lại.');
  })();
  return pdfJsLoadPromise;
}

export function getCachedPdfDocument(url: string): PdfJsDocument | null {
  const key = normalizePdfUrl(url);
  if (!key) return null;
  const hit = pdfDocLruCache.get(key);
  if (!hit) return null;
  pdfDocLruCache.delete(key);
  pdfDocLruCache.set(key, hit);
  return hit;
}

export function loadCachedPdfDocument(url: string): Promise<PdfJsDocument> {
  const key = normalizePdfUrl(url);
  if (!key) return Promise.reject(new Error('Missing PDF URL'));
  const cached = getCachedPdfDocument(key);
  if (cached) return Promise.resolve(cached);

  const inFlight = pdfDocInFlight.get(key);
  if (inFlight) return inFlight;

  const promise = (async () => {
    const pdfjsLib = await loadPdfJsFromCdn();
    const doc = await pdfjsLib.getDocument({
      url: key,
      rangeChunkSize: PDF_RANGE_CHUNK_SIZE,
      disableAutoFetch: true,
      disableStream: false,
    }).promise;

    pdfDocLruCache.delete(key);
    pdfDocLruCache.set(key, doc);
    while (pdfDocLruCache.size > MAX_CACHED_PDF_DOCS) {
      const oldestKey = pdfDocLruCache.keys().next().value;
      if (oldestKey === undefined) break;
      const evicted = pdfDocLruCache.get(oldestKey);
      pdfDocLruCache.delete(oldestKey);
      try {
        evicted?.destroy?.();
      } catch {
        // ignore
      }
    }
    pdfDocInFlight.delete(key);
    return doc;
  })().catch((err) => {
    pdfDocInFlight.delete(key);
    throw err;
  });

  pdfDocInFlight.set(key, promise);
  return promise;
}

export function getCachedPdfDocumentCount(): number {
  return pdfDocLruCache.size;
}

export function clearPdfDocumentCache(): void {
  for (const doc of pdfDocLruCache.values()) {
    try {
      doc.destroy?.();
    } catch {
      // ignore
    }
  }
  pdfDocLruCache.clear();
  pdfDocInFlight.clear();
}

export function paintCanvasWatermarks(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  primaryLine: string,
  secondaryLine: string
) {
  ctx.save();
  const baseFont = Math.max(11, Math.round(width / 46));
  ctx.font = `700 ${baseFont}px sans-serif`;
  ctx.fillStyle = 'rgba(153, 27, 27, 0.035)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const bandYFractions = [0.28, 0.72];
  for (const frac of bandYFractions) {
    ctx.save();
    ctx.translate(width / 2, height * frac);
    ctx.rotate(-0.32);
    ctx.fillText(`HỌC VIỆN KHỔNG TỬ NHÍ · ${primaryLine}`, 0, -baseFont * 0.65);
    ctx.fillStyle = 'rgba(28, 25, 23, 0.028)';
    ctx.font = `600 ${Math.max(11, baseFont - 2)}px monospace`;
    ctx.fillText(secondaryLine, 0, baseFont * 0.75);
    ctx.restore();
  }
  ctx.restore();
}

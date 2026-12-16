import type { HskPdfOverlayConfig } from './hskPdfOverlays';
import type { SbtInteractiveWorksheet, SbtOption } from './hskInteractiveWorksheets';

export const HSK1_COURSE_ID = '6adadba969897b0002482ca5';
export const HSK2_COURSE_ID = '6af2d9719a8b000002ad4bc0';
export const HSK3_COURSE_ID = '6b1817bc5c4bbe2a8257d2ef';

export interface HskLessonBundle {
  key: string;
  courseId: string;
  lessonNum: number;
  overlay: HskPdfOverlayConfig;
  worksheet: SbtInteractiveWorksheet;
}

const lazyCropModules = import.meta.glob<string>('../assets/sbt-crops/**/*.webp', {
  import: 'default',
});
const resolvedCropUrlCache = new Map<string, string>();

const lazyLessonModules = import.meta.glob<{ default: HskLessonBundle }>(
  './hsk-lessons/*.json'
);

function resolveCourseIdFromDigit(digit: string): string {
  if (digit === '1') return HSK1_COURSE_ID;
  if (digit === '2') return HSK2_COURSE_ID;
  return HSK3_COURSE_ID;
}

function normalizeKey(courseId: string, lessonNum: number): string {
  const raw = String(courseId || '').trim().toLowerCase();
  const cleanCid = raw === 'hsk_mini' || raw === 'hsk-mini' ? HSK1_COURSE_ID : raw;
  const num = Number(lessonNum) || 0;
  return `${cleanCid}:${num}`;
}

function filePathToBundleKey(filePath: string): string | null {
  const m = filePath.match(/hsk([123])-l(\d{2})\.json$/i);
  if (!m) return null;
  const cid = resolveCourseIdFromDigit(m[1]);
  const lessonNum = Number.parseInt(m[2], 10);
  return `${cid}:${lessonNum}`;
}

function filePathToSgkBundleKey(filePath: string): string | null {
  const m = filePath.match(/hsk([123])-sgk-l(\d{2})\.json$/i);
  if (!m) return null;
  const cid = resolveCourseIdFromDigit(m[1]);
  const lessonNum = Number.parseInt(m[2], 10);
  return `sgk:${cid}:${lessonNum}`;
}

function filePathToMockBundleKey(filePath: string): string | null {
  const m = filePath.match(/hsk([123])-mock\.json$/i);
  if (!m) return null;
  const cid = resolveCourseIdFromDigit(m[1]);
  const defaultLastLesson = m[1] === '3' ? 18 : 15;
  return `mock:${cid}:${defaultLastLesson}`;
}

const LOADER_BY_KEY: Record<string, () => Promise<{ default: HskLessonBundle }>> = {};
const SGK_LOADER_BY_KEY: Record<string, () => Promise<{ default: HskLessonBundle }>> = {};
const MOCK_LOADER_BY_KEY: Record<string, () => Promise<{ default: HskLessonBundle }>> = {};
for (const [path, loader] of Object.entries(lazyLessonModules)) {
  const sgkKey = filePathToSgkBundleKey(path);
  if (sgkKey) {
    SGK_LOADER_BY_KEY[sgkKey] = loader;
    continue;
  }
  const mockKey = filePathToMockBundleKey(path);
  if (mockKey) {
    MOCK_LOADER_BY_KEY[mockKey] = loader;
    continue;
  }
  const key = filePathToBundleKey(path);
  if (key) LOADER_BY_KEY[key] = loader;
}

export const HSK_ALL_BUNDLE_KEYS: readonly string[] = [
  ...Array.from({ length: 15 }, (_, i) => `${HSK1_COURSE_ID}:${i + 1}`),
  ...Array.from({ length: 15 }, (_, i) => `${HSK2_COURSE_ID}:${i + 1}`),
];

function sortNumericLessonKeys(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const na = Number.parseInt(a.split(':').pop() || '0', 10);
    const nb = Number.parseInt(b.split(':').pop() || '0', 10);
    return na - nb;
  });
}

export const HSK3_BUNDLE_KEYS: readonly string[] = sortNumericLessonKeys(
  Object.keys(LOADER_BY_KEY).filter((k) => k.startsWith(`${HSK3_COURSE_ID}:`))
);

export const HSK3_SGK_BUNDLE_KEYS: readonly string[] = sortNumericLessonKeys(
  Object.keys(SGK_LOADER_BY_KEY).filter((k) => k.startsWith(`sgk:${HSK3_COURSE_ID}:`))
);

export const HSK_MOCK_BUNDLE_KEYS: readonly string[] = Object.keys(MOCK_LOADER_BY_KEY);

async function hydrateOptionImage(opt: SbtOption): Promise<SbtOption> {
  const raw = opt.imageUrl;
  if (!raw) return opt;
  if (raw.startsWith('/') || raw.startsWith('http') || raw.startsWith('data:') || raw.startsWith('blob:')) {
    return opt;
  }
  const cleanRel = raw.replace(/^sbt-crop:/i, '').replace(/^\.?\//, '');
  const globKey = `../assets/sbt-crops/${cleanRel}`;
  let resolved = resolvedCropUrlCache.get(globKey);
  if (!resolved) {
    const loader = lazyCropModules[globKey];
    if (loader) {
      try {
        resolved = await loader();
        if (resolved) resolvedCropUrlCache.set(globKey, resolved);
      } catch {
        // ignore missing crop image
      }
    }
  }
  return resolved ? { ...opt, imageUrl: resolved } : opt;
}

async function hydrateBundle(bundle: HskLessonBundle): Promise<HskLessonBundle> {
  const ws = bundle.worksheet;
  if (!ws || !Array.isArray(ws.sections)) return bundle;
  const sections = await Promise.all(
    ws.sections.map(async (sec) => ({
      ...sec,
      sharedBank: sec.sharedBank ? await Promise.all(sec.sharedBank.map(hydrateOptionImage)) : sec.sharedBank,
      questions: await Promise.all(
        sec.questions.map(async (q) => ({
          ...q,
          options: q.options ? await Promise.all(q.options.map(hydrateOptionImage)) : q.options,
        }))
      ),
    }))
  );
  return {
    ...bundle,
    worksheet: {
      ...ws,
      sections,
    },
  };
}

const bundleCache = new Map<string, HskLessonBundle>();
const inFlightLoads = new Map<string, Promise<HskLessonBundle | null>>();

async function loadBundleFromRegistry(
  key: string,
  registry: Record<string, () => Promise<{ default: HskLessonBundle }>>
): Promise<HskLessonBundle | null> {
  const cached = bundleCache.get(key);
  if (cached) return cached;

  const existingPromise = inFlightLoads.get(key);
  if (existingPromise) return existingPromise;

  const loader = registry[key];
  if (!loader) return null;

  const promise = loader()
    .then(async (mod) => {
      const hydrated = await hydrateBundle(mod.default);
      bundleCache.set(key, hydrated);
      inFlightLoads.delete(key);
      return hydrated;
    })
    .catch((err) => {
      inFlightLoads.delete(key);
      throw err;
    });

  inFlightLoads.set(key, promise);
  return promise;
}

export function hasHskLessonBundle(courseId: string, lessonNum: number): boolean {
  return normalizeKey(courseId, lessonNum) in LOADER_BY_KEY;
}

export function getCachedHskLessonBundle(
  courseId: string,
  lessonNum: number
): HskLessonBundle | null {
  return bundleCache.get(normalizeKey(courseId, lessonNum)) ?? null;
}

export function loadHskLessonBundle(
  courseId: string,
  lessonNum: number
): Promise<HskLessonBundle | null> {
  return loadBundleFromRegistry(normalizeKey(courseId, lessonNum), LOADER_BY_KEY);
}

export function hasHskSgkBundle(courseId: string, lessonNum: number): boolean {
  return `sgk:${normalizeKey(courseId, lessonNum)}` in SGK_LOADER_BY_KEY;
}

export function getCachedHskSgkBundle(
  courseId: string,
  lessonNum: number
): HskLessonBundle | null {
  return bundleCache.get(`sgk:${normalizeKey(courseId, lessonNum)}`) ?? null;
}

export function loadHskSgkBundle(
  courseId: string,
  lessonNum: number
): Promise<HskLessonBundle | null> {
  return loadBundleFromRegistry(`sgk:${normalizeKey(courseId, lessonNum)}`, SGK_LOADER_BY_KEY);
}

export function hasHskMockBundle(courseId: string, lessonNum: number): boolean {
  return `mock:${normalizeKey(courseId, lessonNum)}` in MOCK_LOADER_BY_KEY;
}

export function getCachedHskMockBundle(
  courseId: string,
  lessonNum: number
): HskLessonBundle | null {
  return bundleCache.get(`mock:${normalizeKey(courseId, lessonNum)}`) ?? null;
}

export function loadHskMockBundle(
  courseId: string,
  lessonNum: number
): Promise<HskLessonBundle | null> {
  return loadBundleFromRegistry(`mock:${normalizeKey(courseId, lessonNum)}`, MOCK_LOADER_BY_KEY);
}

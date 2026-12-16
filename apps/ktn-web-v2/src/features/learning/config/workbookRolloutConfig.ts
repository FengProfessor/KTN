export type WorkbookReleaseStage = 1 | 2 | 3 | 4;

export interface WorkbookRolloutFlags {
  stage: WorkbookReleaseStage;
  stageLabelVi: string;
  enabledCourseIds: string[];
  enableVietsubPopovers: boolean;
  enableInlinePhotoVoice: boolean;
  enableHsk3Course: boolean;
  enableSgkInteractiveReader: boolean;
  enableLineSyncKaraoke: boolean;
}

const HSK1_CID = '6adadba969897b0002482ca5';
const HSK2_CID = '6af2d9719a8b000002ad4bc0';
const HSK3_CID = '6b1817bc5c4bbe2a8257d2ef';

export const WORKBOOK_RELEASE_STAGES: Record<WorkbookReleaseStage, WorkbookRolloutFlags> = {
  1: {
    stage: 1,
    stageLabelVi: 'Đợt 1 · HSK 1 làm bài trên trang & nghe từng câu',
    enabledCourseIds: [HSK1_CID],
    enableVietsubPopovers: false,
    enableInlinePhotoVoice: false,
    enableHsk3Course: false,
    enableSgkInteractiveReader: false,
    enableLineSyncKaraoke: false,
  },
  2: {
    stage: 2,
    stageLabelVi: 'Đợt 2 · HSK 1–2 đầy đủ bảng câu, gạch chân theo lời đọc & nộp bài trực tiếp',
    enabledCourseIds: [HSK1_CID, HSK2_CID],
    enableVietsubPopovers: true,
    enableInlinePhotoVoice: true,
    enableHsk3Course: false,
    enableSgkInteractiveReader: false,
    enableLineSyncKaraoke: true,
  },
  3: {
    stage: 3,
    stageLabelVi: 'Đợt 3 · Mở khóa HSK 3 (3.0) kèm sách bài tập & giáo trình tương tác',
    enabledCourseIds: [HSK1_CID, HSK2_CID, HSK3_CID],
    enableVietsubPopovers: true,
    enableInlinePhotoVoice: true,
    enableHsk3Course: true,
    enableSgkInteractiveReader: true,
    enableLineSyncKaraoke: false,
  },
  4: {
    stage: 4,
    stageLabelVi: 'Đợt 4 · Đầy đủ HSK 1–3 & chỉ dòng gạch chân chạy theo giọng đọc',
    enabledCourseIds: [HSK1_CID, HSK2_CID, HSK3_CID],
    enableVietsubPopovers: true,
    enableInlinePhotoVoice: true,
    enableHsk3Course: true,
    enableSgkInteractiveReader: true,
    enableLineSyncKaraoke: true,
  },
};

function parseStageValue(raw: unknown): WorkbookReleaseStage | null {
  const n = Number(String(raw ?? '').trim());
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  return null;
}

export interface WorkbookRolloutOptions {
  search?: string;
  hostname?: string;
  envStage?: unknown;
  isDev?: boolean;
}

function isLocalHost(hostname?: string): boolean {
  const host = String(
    hostname ?? (typeof window !== 'undefined' ? window.location?.hostname : '') ?? ''
  )
    .trim()
    .toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

export function getWorkbookRolloutFlags(
  searchOrOpts?: string | WorkbookRolloutOptions
): WorkbookRolloutFlags {
  const opts: WorkbookRolloutOptions =
    typeof searchOrOpts === 'string' ? { search: searchOrOpts } : searchOrOpts ?? {};

  const envStage =
    parseStageValue(
      opts.envStage ??
        (import.meta.env as Record<string, unknown>)?.VITE_WORKBOOK_RELEASE_STAGE
    ) ?? 4;

  const allowOverride =
    opts.hostname !== undefined || opts.isDev !== undefined
      ? Boolean(opts.isDev) || isLocalHost(opts.hostname)
      : import.meta.env.DEV || isLocalHost();

  let resolvedStage: WorkbookReleaseStage = envStage;
  if (allowOverride) {
    const rawSearch =
      opts.search !== undefined
        ? opts.search
        : typeof window !== 'undefined'
        ? window.location.search
        : '';
    if (rawSearch) {
      try {
        const params = new URLSearchParams(rawSearch);
        const queryStage = parseStageValue(params.get('stage'));
        if (queryStage) resolvedStage = queryStage;
      } catch {
        // ignore malformed query string
      }
    }
  }

  return WORKBOOK_RELEASE_STAGES[resolvedStage];
}

export function isCourseOverlayEnabled(
  courseId: string,
  flags: WorkbookRolloutFlags = getWorkbookRolloutFlags()
): boolean {
  const raw = String(courseId || '').trim().toLowerCase();
  if (!raw) return false;
  const cleanCid = raw === 'hsk_mini' || raw === 'hsk-mini' ? HSK1_CID : raw;
  return flags.enabledCourseIds.includes(cleanCid);
}

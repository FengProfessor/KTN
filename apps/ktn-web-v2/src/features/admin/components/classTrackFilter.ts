import { normalizeVietnameseText } from '@/lib/utils';
import type { KtnClassItem } from '@/types/ktn.types';

export type AdminClassTrackId =
  | 'ALL'
  | 'LO_MINI'
  | 'LO_1'
  | 'LO_2'
  | 'LO_3'
  | 'LO_4'
  | 'LO_5'
  | 'LO_6'
  | 'LO_7'
  | 'HSK_MINI'
  | 'HSK'
  | 'PHON_THE'
  | 'ONE_PER_WEEK'
  | 'ONE_ON_ONE'
  | 'VAN_HOA_TH_THCS'
  | 'VAN_HOA_THPT'
  | 'OTHER';

export const DEFAULT_NEAR_COMPLETION_THRESHOLD = 80;

export interface ClassLessonProgress {
  current: number;
  total: number | null;
  percent: number | null;
  remainingLessons: number | null;
  isNearCompletion: boolean;
  isCompletedLessons: boolean;
}

/**
 * Computes lesson completion progress for a class using exact integer arithmetic
 * to avoid floating-point rounding drift at the 80% / 100% boundaries.
 */
export function getClassLessonProgress(
  cls: Pick<KtnClassItem, 'current_lesson' | 'total_lessons'>,
  thresholdPercent = DEFAULT_NEAR_COMPLETION_THRESHOLD
): ClassLessonProgress {
  const current = Math.max(0, Number(cls.current_lesson || 0) || 0);
  const rawTotal = cls.total_lessons;
  const total =
    rawTotal !== null && rawTotal !== undefined && Number(rawTotal) > 0
      ? Number(rawTotal)
      : null;
  if (!total) {
    return {
      current,
      total: null,
      percent: null,
      remainingLessons: null,
      isNearCompletion: false,
      isCompletedLessons: false,
    };
  }
  const safeThreshold = Math.max(1, Math.min(100, Math.round(thresholdPercent)));
  return {
    current,
    total,
    percent: Math.round((current / total) * 100),
    remainingLessons: Math.max(0, total - current),
    isNearCompletion: current * 100 >= total * safeThreshold,
    isCompletedLessons: current >= total,
  };
}

export type AdminClassStatusFilter =
  | 'ALL'
  | 'NEAR_COMPLETION_80'
  | 'COMPLETED_LESSONS'
  | 'CLOSE_REQUESTED'
  | 'CONFIRMED'
  | 'UNCONFIRMED'
  | 'NO_TEACHER'
  | 'EMPTY'
  | 'TUITION_ATTENTION'
  | 'TUITION_PAID';

export interface AdminClassTrackMeta {
  id: AdminClassTrackId;
  labelVi: string;
  labelEn: string;
}

export const ADMIN_CLASS_TRACKS: readonly AdminClassTrackMeta[] = [
  { id: 'ALL', labelVi: 'Tất cả', labelEn: 'All' },
  { id: 'LO_MINI', labelVi: 'Lộ Mini', labelEn: 'Mini Track' },
  { id: 'LO_1', labelVi: 'Lộ 1', labelEn: 'Track 1' },
  { id: 'LO_2', labelVi: 'Lộ 2', labelEn: 'Track 2' },
  { id: 'LO_3', labelVi: 'Lộ 3', labelEn: 'Track 3' },
  { id: 'LO_4', labelVi: 'Lộ 4', labelEn: 'Track 4' },
  { id: 'LO_5', labelVi: 'Lộ 5', labelEn: 'Track 5' },
  { id: 'LO_6', labelVi: 'Lộ 6', labelEn: 'Track 6' },
  { id: 'LO_7', labelVi: 'Lộ 7', labelEn: 'Track 7' },
  { id: 'HSK_MINI', labelVi: 'HSK Mini', labelEn: 'HSK Mini' },
  { id: 'HSK', labelVi: 'HSK', labelEn: 'HSK' },
  { id: 'PHON_THE', labelVi: 'Phồn Thể', labelEn: 'Traditional' },
  { id: 'ONE_PER_WEEK', labelVi: '1 Buổi/Tuần', labelEn: '1x/Week' },
  { id: 'ONE_ON_ONE', labelVi: 'Kèm 1-1', labelEn: '1-on-1' },
  { id: 'VAN_HOA_TH_THCS', labelVi: 'Văn hóa TH/THCS', labelEn: 'K-9 Subjects' },
  { id: 'VAN_HOA_THPT', labelVi: 'Văn hóa THPT', labelEn: 'High School' },
  { id: 'OTHER', labelVi: 'Khác', labelEn: 'Other' },
] as const;

const TRACK_META_BY_ID: Record<AdminClassTrackId, AdminClassTrackMeta> =
  ADMIN_CLASS_TRACKS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<AdminClassTrackId, AdminClassTrackMeta>
  );

/**
 * Classifies an active KTN class into its canonical learning path / course track
 * using exact ID prefix rules and upgraded-class name overrides.
 */
export function classifyAdminClassTrack(
  cls: Pick<KtnClassItem, 'id' | 'name'>
): Exclude<AdminClassTrackId, 'ALL'> {
  const idUpper = String(cls.id || '').trim().toUpperCase();
  const normName = normalizeVietnameseText(cls.name);

  if (idUpper.startsWith('1BT-')) return 'ONE_PER_WEEK';
  if (idUpper.startsWith('1V1-')) return 'ONE_ON_ONE';
  if (idUpper.startsWith('PHONTHE')) return 'PHON_THE';
  if (idUpper.startsWith('THPT-')) return 'VAN_HOA_THPT';
  if (
    idUpper.startsWith('CT11-') ||
    idUpper.startsWith('TH-') ||
    idUpper.startsWith('NGUVAN') ||
    idUpper.startsWith('TOAN')
  ) {
    return 'VAN_HOA_TH_THCS';
  }
  if (idUpper.startsWith('LOMINI23-')) return 'LO_MINI';
  if (idUpper === 'LO1' || idUpper.startsWith('LO1-')) return 'LO_1';
  if (idUpper.startsWith('LO2-')) {
    return normName.startsWith('lo 3') ? 'LO_3' : 'LO_2';
  }
  if (idUpper.startsWith('LO3-')) return 'LO_3';
  if (idUpper.startsWith('LO4-')) {
    return normName.startsWith('lo 5') ? 'LO_5' : 'LO_4';
  }
  if (idUpper.startsWith('LO5-')) {
    return normName.startsWith('lo 6') ? 'LO_6' : 'LO_5';
  }
  if (idUpper.startsWith('LO6-')) return 'LO_6';
  if (idUpper.startsWith('LO7-')) {
    return normName.includes('hsk') ? 'HSK' : 'LO_7';
  }
  if (
    idUpper.startsWith('HSKMINI-') ||
    idUpper === 'HSK-4-MINI' ||
    idUpper === 'HSK-N22' ||
    idUpper === 'HSK1' ||
    (idUpper.startsWith('HSK') && normName.includes('mini'))
  ) {
    return 'HSK_MINI';
  }
  if (
    idUpper.startsWith('HSK') ||
    idUpper.startsWith('CTKTN_ HSK') ||
    idUpper.startsWith('CTKTN HSK')
  ) {
    return 'HSK';
  }
  return 'OTHER';
}

/**
 * Returns the localized badge/pill label for a class track.
 */
export function getClassTrackLabel(
  trackId: AdminClassTrackId,
  lang: 'vi' | 'en'
): string {
  const meta = TRACK_META_BY_ID[trackId];
  return lang === 'en' ? meta.labelEn : meta.labelVi;
}

/**
 * Matches a multi-token accent-insensitive search query against class ID,
 * name, assigned teacher details, schedule strings, and track labels.
 */
export function matchesClassSearchQuery(
  cls: KtnClassItem,
  trackId: Exclude<AdminClassTrackId, 'ALL'>,
  rawQuery: string
): boolean {
  const normQuery = normalizeVietnameseText(rawQuery);
  if (!normQuery) return true;
  const tokens = normQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return true;

  const trackMeta = TRACK_META_BY_ID[trackId];
  const haystack = normalizeVietnameseText(
    [
      cls.id,
      cls.name,
      cls.teacher_name,
      cls.teacher_code,
      cls.teacher_email,
      cls.officialScheduleText,
      cls.legacyScheduleText,
      cls.schedule,
      trackMeta.labelVi,
      trackMeta.labelEn,
    ]
      .filter(Boolean)
      .join(' ')
  );

  return tokens.every((tok) => haystack.includes(tok));
}

/**
 * Evaluates whether a class matches the selected quick status filter.
 */
export function matchesClassStatusFilter<T extends KtnClassItem>(
  cls: T,
  status: AdminClassStatusFilter,
  getStudentCount: (item: T) => number,
  extra?: { pendingCloseClassCodes?: ReadonlySet<string> }
): boolean {
  if (status === 'ALL') return true;
  if (status === 'NEAR_COMPLETION_80') {
    return getClassLessonProgress(cls).isNearCompletion;
  }
  if (status === 'COMPLETED_LESSONS') {
    return getClassLessonProgress(cls).isCompletedLessons;
  }
  if (status === 'CLOSE_REQUESTED') {
    return Boolean(extra?.pendingCloseClassCodes?.has(String(cls.id || '').trim().toUpperCase()));
  }
  const isConfirmed =
    cls.scheduleStatus === 'confirmed' && Boolean(cls.officialScheduleText);
  if (status === 'CONFIRMED') return isConfirmed;
  if (status === 'UNCONFIRMED') return !isConfirmed;
  if (status === 'NO_TEACHER') {
    const teacherName = String(cls.teacher_name || '').trim();
    return (
      !String(cls.teacher_code || '').trim() &&
      !String(cls.teacher_email || '').trim() &&
      (!teacherName || teacherName === 'Chưa phân công giáo viên')
    );
  }
  if (status === 'EMPTY') {
    return getStudentCount(cls) === 0;
  }
  return true;
}

export interface FilterAdminClassesParams<T extends KtnClassItem> {
  query: string;
  trackFilter: AdminClassTrackId;
  statusFilter: AdminClassStatusFilter;
  getStudentCount: (item: T) => number;
  pendingCloseClassCodes?: ReadonlySet<string>;
}

/**
 * Filters admin classes using parallel AND criteria:
 * track pill + manual search query + status filter.
 */
export function filterAdminClasses<T extends KtnClassItem>(
  classes: readonly T[],
  params: FilterAdminClassesParams<T>
): T[] {
  const { query, trackFilter, statusFilter, getStudentCount, pendingCloseClassCodes } = params;
  return classes.filter((cls) => {
    const trackId = classifyAdminClassTrack(cls);
    if (trackFilter !== 'ALL' && trackId !== trackFilter) return false;
    if (!matchesClassStatusFilter(cls, statusFilter, getStudentCount, { pendingCloseClassCodes })) {
      return false;
    }
    return matchesClassSearchQuery(cls, trackId, query);
  });
}

export interface ClassTrackCounts {
  baseCounts: Record<AdminClassTrackId, number>;
  matchingCounts: Record<AdminClassTrackId, number>;
}

/**
 * Computes total counts per track (`baseCounts`) and counts matching the active
 * manual search + status filter (`matchingCounts`) for live pill badges.
 */
export function countClassesByTrack<T extends KtnClassItem>(
  classes: readonly T[],
  params: Omit<FilterAdminClassesParams<T>, 'trackFilter'>
): ClassTrackCounts {
  const baseCounts = {} as Record<AdminClassTrackId, number>;
  const matchingCounts = {} as Record<AdminClassTrackId, number>;
  for (const track of ADMIN_CLASS_TRACKS) {
    baseCounts[track.id] = 0;
    matchingCounts[track.id] = 0;
  }

  for (const cls of classes) {
    const trackId = classifyAdminClassTrack(cls);
    baseCounts.ALL += 1;
    baseCounts[trackId] += 1;
    if (
      matchesClassStatusFilter(cls, params.statusFilter, params.getStudentCount, {
        pendingCloseClassCodes: params.pendingCloseClassCodes,
      }) &&
      matchesClassSearchQuery(cls, trackId, params.query)
    ) {
      matchingCounts.ALL += 1;
      matchingCounts[trackId] += 1;
    }
  }

  return { baseCounts, matchingCounts };
}

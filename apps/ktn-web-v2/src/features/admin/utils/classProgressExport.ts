import type { KtnClassItem, KtnClassTuitionRollup } from '@/types/ktn.types';
import {
  classifyAdminClassTrack,
  getClassLessonProgress,
  getClassTrackLabel,
} from '@/features/admin/components/classTrackFilter';
import { getServerNowMs } from '@/services/api/ktnApiClient';
import { getClassTuitionBadgeMeta } from '@/features/tuition/tuitionUtils';
import { buildXlsxUint8Array, type SimpleXlsxCellValue, type SimpleXlsxSheet } from './simpleXlsxBuilder';

export interface ClassProgressExportOptions {
  studentCounts?: Record<string, number>;
  tuitionRollupByClass?: Map<string, KtnClassTuitionRollup>;
  reportDateYmd?: string;
  nearCompletionOnly?: boolean;
}

function getTodayVnYmd(): string {
  const now = new Date(getServerNowMs() + 7 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function formatVnDateDisplay(ymd: string): string {
  const m = String(ymd || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ymd;
}

function sortClassesByProgressDesc<T extends KtnClassItem>(classes: readonly T[]): T[] {
  return [...classes].sort((a, b) => {
    const pa = getClassLessonProgress(a);
    const pb = getClassLessonProgress(b);
    const ratioA = pa.total ? pa.current / pa.total : -1;
    const ratioB = pb.total ? pb.current / pb.total : -1;
    if (ratioB !== ratioA) return ratioB - ratioA;
    if (pb.current !== pa.current) return pb.current - pa.current;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

function getProgressLabel(cls: KtnClassItem): string {
  const p = getClassLessonProgress(cls);
  if (!p.total) return 'Chưa đặt tổng buổi';
  if (p.isCompletedLessons) return 'Đã đủ buổi';
  if (p.isNearCompletion) return `Sắp học xong (còn ${p.remainingLessons} buổi)`;
  return 'Đang học';
}

export function buildClassesProgressExportRows(
  classes: readonly KtnClassItem[],
  options: ClassProgressExportOptions = {}
): {
  sortedClasses: KtnClassItem[];
  rows: SimpleXlsxCellValue[][];
  totalStudents: number;
  totalRemainingVnd: number;
} {
  const sortedClasses = sortClassesByProgressDesc(classes);
  let totalStudents = 0;
  let totalRemainingVnd = 0;

  const rows: SimpleXlsxCellValue[][] = sortedClasses.map((cls, idx) => {
    const codeUpper = String(cls.id || '').trim().toUpperCase();
    const stuCount =
      options.studentCounts?.[cls.id] ??
      options.studentCounts?.[codeUpper] ??
      cls.studentCount ??
      cls.student_count ??
      0;
    totalStudents += stuCount;

    const progress = getClassLessonProgress(cls);
    const trackLabel = getClassTrackLabel(classifyAdminClassTrack(cls), 'vi');
    const teacherName =
      !cls.teacher_name || cls.teacher_name === 'Chưa phân công giáo viên'
        ? 'Chưa phân công'
        : cls.teacher_name;
    const scheduleText =
      cls.scheduleStatus === 'confirmed' && cls.officialScheduleText
        ? cls.officialScheduleText
        : cls.legacyScheduleText || cls.schedule || 'Chưa xếp lịch';

    const rollup = options.tuitionRollupByClass?.get(codeUpper) || null;
    const tuitionStatusLabel =
      rollup && rollup.classStatus !== 'unconfigured'
        ? getClassTuitionBadgeMeta(rollup.classStatus).labelVi
        : 'Chưa cài kỳ thu';
    const remainingVnd =
      rollup && !rollup.markedFullyPaid ? Math.max(0, Number(rollup.remainingVnd || 0)) : 0;
    totalRemainingVnd += remainingVnd;

    return [
      idx + 1,
      cls.id,
      cls.name || cls.id,
      trackLabel,
      teacherName,
      stuCount,
      progress.current,
      progress.total ?? '',
      progress.percent !== null ? `${progress.percent}%` : '',
      progress.remainingLessons !== null ? progress.remainingLessons : '',
      scheduleText,
      getProgressLabel(cls),
      tuitionStatusLabel,
      remainingVnd,
    ];
  });

  return { sortedClasses, rows, totalStudents, totalRemainingVnd };
}

export function downloadClassesProgressXlsx(
  classes: readonly KtnClassItem[],
  options: ClassProgressExportOptions = {}
): { filename: string; rowCount: number } {
  const dateYmd = options.reportDateYmd || getTodayVnYmd();
  const filename = options.nearCompletionOnly
    ? `Bao_cao_lop_sap_xong_80pt_${dateYmd}.xlsx`
    : `Danh_sach_lop_hoc_${dateYmd}.xlsx`;

  const { rows, totalStudents, totalRemainingVnd } = buildClassesProgressExportRows(classes, options);
  const sheet: SimpleXlsxSheet = {
    name: options.nearCompletionOnly ? 'Lop_Sap_Xong_80pt' : 'Danh_Sach_Lop',
    autoFilter: true,
    colWidths: [6, 16, 30, 16, 22, 12, 13, 12, 13, 14, 28, 24, 18, 16],
    headers: [
      'STT',
      'Mã lớp',
      'Tên lớp',
      'Lộ trình',
      'Giáo viên',
      'Số học viên',
      'Buổi hiện tại',
      'Tổng buổi',
      'Tiến độ (%)',
      'Còn lại (buổi)',
      'Lịch học',
      'Trạng thái tiến độ',
      'Tình trạng học phí',
      'Còn thiếu (đ)',
    ],
    rows,
    totalsRow: [
      '',
      `TỔNG: ${rows.length} lớp`,
      '',
      '',
      '',
      totalStudents,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      totalRemainingVnd,
    ],
  };

  const bytes = buildXlsxUint8Array([sheet]);
  if (
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }

  return { filename, rowCount: rows.length };
}

export function buildWeeklyClassesReportText(
  classes: readonly KtnClassItem[],
  options: ClassProgressExportOptions = {}
): string {
  const dateYmd = options.reportDateYmd || getTodayVnYmd();
  const sorted = sortClassesByProgressDesc(classes);
  let totalStudents = 0;

  const lines = sorted.map((cls, idx) => {
    const codeUpper = String(cls.id || '').trim().toUpperCase();
    const stuCount =
      options.studentCounts?.[cls.id] ??
      options.studentCounts?.[codeUpper] ??
      cls.studentCount ??
      cls.student_count ??
      0;
    totalStudents += stuCount;
    const progress = getClassLessonProgress(cls);
    const teacherName =
      !cls.teacher_name || cls.teacher_name === 'Chưa phân công giáo viên'
        ? 'Chưa phân công'
        : cls.teacher_name;
    const progressPart = progress.total
      ? `Buổi ${progress.current}/${progress.total} (${progress.percent}%)`
      : `Buổi ${progress.current}`;
    const statusNote = progress.isCompletedLessons
      ? ' — Đã đủ buổi'
      : progress.isNearCompletion && progress.remainingLessons !== null
        ? ` — Còn ${progress.remainingLessons} buổi`
        : '';
    return `${idx + 1}. ${cls.id} (${cls.name || cls.id}) · GV: ${teacherName} · ${stuCount} HS · ${progressPart}${statusNote}`;
  });

  const heading = options.nearCompletionOnly
    ? `BÁO CÁO LỚP SẮP HỌC XONG (≥80%) — Ngày ${formatVnDateDisplay(dateYmd)}`
    : `BÁO CÁO DANH SÁCH LỚP HỌC — Ngày ${formatVnDateDisplay(dateYmd)}`;

  return [
    heading,
    `Tổng: ${sorted.length} lớp · ${totalStudents} học viên`,
    '',
    ...(lines.length > 0 ? lines : ['(Không có lớp nào phù hợp)']),
  ].join('\n');
}

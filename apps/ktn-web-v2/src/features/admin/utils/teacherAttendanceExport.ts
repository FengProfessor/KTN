import type {
  KtnMonthlyAttendanceSummaryResponse,
  KtnTeacherMonthlyAttendanceRow,
  KtnTeacherSessionAuditItem,
} from '@/types/ktn.types';
import {
  formatVnDateTime,
  serializeReportToCsv,
} from '@/features/consultations/utils/consultationHelpers';
import { normalizeViSearchText } from '@/lib/utils';
import { buildXlsxUint8Array, type SimpleXlsxSheet } from './simpleXlsxBuilder';

export interface MonthlyAttendanceFilterOptions {
  search?: string;
  reconciliationStatus?: 'all' | 'incomplete' | 'complete';
}

export function makeTeacherRowKey(
  teacherEmail?: string | null,
  teacherCode?: string | null
): string {
  const cleanEmail = String(teacherEmail || '').trim().toLowerCase();
  if (cleanEmail) return cleanEmail;
  const cleanCode = String(teacherCode || '').trim().toUpperCase();
  return `__unassigned_${cleanCode || 'NONE'}`;
}

export function filterMonthlyAttendanceSummary(
  summary: KtnMonthlyAttendanceSummaryResponse,
  filters: MonthlyAttendanceFilterOptions = {}
): KtnMonthlyAttendanceSummaryResponse {
  const statusFilter = filters.reconciliationStatus || 'all';
  const searchNorm = normalizeViSearchText(filters.search || '');
  const rawItems = Array.isArray(summary.items) ? summary.items : [];
  const rawDetails = Array.isArray(summary.sessionDetails) ? summary.sessionDetails : [];

  const filteredItems = rawItems.filter((row) => {
    if (statusFilter === 'incomplete' && row.reconciliationStatus !== 'incomplete') {
      return false;
    }
    if (statusFilter === 'complete' && row.reconciliationStatus !== 'complete') {
      return false;
    }
    if (!searchNorm) return true;
    const classesText = Array.isArray(row.assignedClasses)
      ? row.assignedClasses.join(' ')
      : '';
    const haystack = normalizeViSearchText(
      `${row.teacherName || ''} ${row.teacherEmail || ''} ${row.teacherCode || ''} ${classesText}`
    );
    return haystack.includes(searchNorm);
  });

  const allowedKeys = new Set(
    filteredItems.map((row) => makeTeacherRowKey(row.teacherEmail, row.teacherCode))
  );

  const filteredDetails = rawDetails.filter((det) =>
    allowedKeys.has(makeTeacherRowKey(det.teacherEmail, det.teacherCode))
  );

  const srcKpi = (summary.kpi || {}) as Record<string, unknown>;
  const hasCoTeacherKpi =
    'totalMainTaught' in srcKpi ||
    'totalNativeTaught' in srcKpi ||
    'totalAssistantTaught' in srcKpi ||
    'totalPendingApprovals' in srcKpi ||
    filteredItems.some(
      (row) =>
        row.mainTaughtCount !== undefined ||
        row.nativeTaughtCount !== undefined ||
        row.assistantTaughtCount !== undefined ||
        row.pendingApprovalCount !== undefined
    );

  const kpi = {
    totalTeachers: filteredItems.length,
    totalScheduledPastSessions: filteredItems.reduce(
      (sum, row) => sum + (Number(row.scheduledPastCount) || 0),
      0
    ),
    totalCountedSessions: filteredItems.reduce(
      (sum, row) => sum + (Number(row.completedCountedCount) || 0),
      0
    ),
    ...(hasCoTeacherKpi
      ? {
          totalMainTaught: filteredItems.reduce(
            (sum, row) => sum + (Number(row.mainTaughtCount) || 0),
            0
          ),
          totalNativeTaught: filteredItems.reduce(
            (sum, row) => sum + (Number(row.nativeTaughtCount) || 0),
            0
          ),
          totalAssistantTaught: filteredItems.reduce(
            (sum, row) => sum + (Number(row.assistantTaughtCount) || 0),
            0
          ),
          totalPendingApprovals: filteredItems.reduce(
            (sum, row) => sum + (Number(row.pendingApprovalCount) || 0),
            0
          ),
        }
      : {}),
    totalUncompletedExcluded: filteredItems.reduce(
      (sum, row) => sum + (Number(row.uncompletedExcludedCount) || 0),
      0
    ),
    totalPostponedExcluded: filteredItems.reduce(
      (sum, row) => sum + (Number(row.postponedExcludedCount) || 0),
      0
    ),
    teachersWithMissingConfirmations: filteredItems.filter(
      (row) => (Number(row.uncompletedExcludedCount) || 0) > 0
    ).length,
  };

  return {
    ...summary,
    kpi,
    items: filteredItems,
    sessionDetails: filteredDetails,
  };
}

function getSessionTypeViLabel(
  sessionType: KtnTeacherSessionAuditItem['sessionType']
): string {
  if (sessionType === 'makeup') return 'Học bù';
  if (sessionType === 'extra') return 'Dạy thêm';
  if (sessionType === 'substitute') return 'Dạy thay';
  if (sessionType === 'trial') return 'Dạy thử';
  if (sessionType === 'native_teacher') return 'GV bản ngữ';
  if (sessionType === 'assistant') return 'Trợ giảng';
  return 'Chính khóa';
}

function getSessionStatusViLabel(
  sessionStatus: KtnTeacherSessionAuditItem['sessionStatus']
): string {
  if (sessionStatus === 'taught') return 'Đã dạy';
  if (sessionStatus === 'pending_approval') return 'Chờ duyệt';
  if (sessionStatus === 'rejected') return 'Từ chối';
  if (sessionStatus === 'postponed_cancelled') return 'Hoãn';
  if (sessionStatus === 'upcoming_scheduled') return 'Sắp tới';
  return 'Chưa chấm công';
}

function getReconciliationViLabel(row: KtnTeacherMonthlyAttendanceRow): string {
  if (Number(row.uncompletedExcludedCount) > 0) {
    return `Thiếu ${Number(row.uncompletedExcludedCount)} buổi`;
  }
  if (Number(row.completedCountedCount) === 0 && Number(row.scheduledTotalCount) === 0) {
    return 'Không có lịch';
  }
  if (row.reconciliationLabel) return row.reconciliationLabel;
  return 'Đã đủ';
}

function getScheduledTaughtCount(row: KtnTeacherMonthlyAttendanceRow): number {
  if (typeof row.scheduledTaughtCount === 'number' && Number.isFinite(row.scheduledTaughtCount)) {
    return Math.max(0, row.scheduledTaughtCount);
  }
  const total = Number(row.completedCountedCount) || 0;
  const extra = Number(row.extraTaughtCount) || 0;
  const sub = Number(row.substituteTaughtCount) || 0;
  const trial = Number(row.trialTaughtCount) || 0;
  const nativeTaught = Number(row.nativeTaughtCount) || 0;
  const assistantTaught = Number(row.assistantTaughtCount) || 0;
  return Math.max(0, total - extra - sub - trial - nativeTaught - assistantTaught);
}

function formatOperatorLabel(det: KtnTeacherSessionAuditItem): string {
  const actor = String(det.updatedBy || det.taughtByEmail || '').trim();
  if (!actor) return '';
  const teacherEmail = String(det.teacherEmail || '').trim().toLowerCase();
  const isCoTeacherSession = ['native_teacher', 'assistant'].includes(
    String(det.sessionType || '')
  );
  if (
    !isCoTeacherSession &&
    det.updatedBy &&
    teacherEmail &&
    det.updatedBy.trim().toLowerCase() !== teacherEmail
  ) {
    return `${actor} (Quản lý chấm hộ)`;
  }
  return actor;
}

export function buildTeacherAttendanceWorkbookSheets(
  summary: KtnMonthlyAttendanceSummaryResponse
): SimpleXlsxSheet[] {
  const items = Array.isArray(summary.items) ? summary.items : [];
  const details = Array.isArray(summary.sessionDetails) ? summary.sessionDetails : [];

  // Sheet 1: TongHop_Thang (no double-counting: scheduled + substitute + trial + extra + native + assistant = total counted)
  let sumScheduledTaught = 0;
  let sumSubstituteTaught = 0;
  let sumTrialTaught = 0;
  let sumExtraTaught = 0;
  let sumNativeTaught = 0;
  let sumAssistantTaught = 0;
  let sumPendingApprovals = 0;
  let sumTotalCounted = 0;
  let sumUncompleted = 0;
  let sumPostponed = 0;

  const sheet1Rows = items.map((row) => {
    const schedTaught = getScheduledTaughtCount(row);
    const subTaught = Number(row.substituteTaughtCount) || 0;
    const trialTaught = Number(row.trialTaughtCount) || 0;
    const extraTaught = Number(row.extraTaughtCount) || 0;
    const nativeTaught = Number(row.nativeTaughtCount) || 0;
    const assistantTaught = Number(row.assistantTaughtCount) || 0;
    const pendingApproval = Number(row.pendingApprovalCount) || 0;
    const totalCounted = Number(row.completedCountedCount) || 0;
    const uncompleted = Number(row.uncompletedExcludedCount) || 0;
    const postponed = Number(row.postponedExcludedCount) || 0;

    sumScheduledTaught += schedTaught;
    sumSubstituteTaught += subTaught;
    sumTrialTaught += trialTaught;
    sumExtraTaught += extraTaught;
    sumNativeTaught += nativeTaught;
    sumAssistantTaught += assistantTaught;
    sumPendingApprovals += pendingApproval;
    sumTotalCounted += totalCounted;
    sumUncompleted += uncompleted;
    sumPostponed += postponed;

    return [
      row.teacherCode || '',
      row.teacherName || '',
      row.teacherEmail || '',
      Array.isArray(row.assignedClasses) ? row.assignedClasses.join(', ') : '',
      schedTaught,
      subTaught,
      trialTaught,
      extraTaught,
      nativeTaught,
      assistantTaught,
      pendingApproval,
      totalCounted,
      uncompleted,
      postponed,
      getReconciliationViLabel(row),
      row.lastConfirmedAt ? formatVnDateTime(row.lastConfirmedAt, 'vi') : '—',
    ];
  });

  const sheet1: SimpleXlsxSheet = {
    name: 'TongHop_Thang',
    autoFilter: true,
    headers: [
      'Mã GV',
      'Họ và tên Giáo viên',
      'Email',
      'Các lớp phụ trách',
      'Buổi chính & bù',
      'Dạy thay',
      'Dạy thử',
      'Buổi dạy thêm',
      'GV bản ngữ (Đã duyệt)',
      'Trợ giảng (Đã duyệt)',
      'Chờ duyệt',
      'Tổng buổi tính công',
      'Chưa chấm công',
      'Buổi hoãn',
      'Trạng thái đối soát',
      'Chấm gần nhất',
    ],
    rows: sheet1Rows,
    totalsRow: [
      '',
      `TỔNG CỘNG (${items.length} GV)`,
      '',
      '',
      sumScheduledTaught,
      sumSubstituteTaught,
      sumTrialTaught,
      sumExtraTaught,
      sumNativeTaught,
      sumAssistantTaught,
      sumPendingApprovals,
      sumTotalCounted,
      sumUncompleted,
      sumPostponed,
      '',
      '',
    ],
  };

  // Sheet 2: TongHop_TheoLop (Teacher x Class breakdown)
  const sheet2Rows: (string | number)[][] = [];
  let classTaughtSum = 0;
  let classUncompletedSum = 0;
  let classPostponedSum = 0;

  for (const row of items) {
    const breakdowns =
      Array.isArray(row.classBreakdown) && row.classBreakdown.length > 0
        ? (() => {
            const list = [...row.classBreakdown];
            const trialCount = Number(row.trialTaughtCount) || 0;
            const hasTrialBucket = list.some((b) => {
              const code = String(b.classCode || '').trim().toUpperCase();
              return code === 'DẠY THỬ' || code === 'DAY_THU' || code === 'TRIAL';
            });
            const currentSum = list.reduce((s, b) => s + (Number(b.taughtCount) || 0), 0);
            const totalCounted = Number(row.completedCountedCount) || 0;
            if (!hasTrialBucket && trialCount > 0 && currentSum < totalCounted) {
              list.push({
                classCode: 'DẠY THỬ',
                className: 'Dạy thử',
                taughtCount: trialCount,
                uncompletedCount: 0,
                postponedCount: 0,
              });
            }
            return list;
          })()
        : (() => {
            const byClass = new Map<
              string,
              { classCode: string; className: string; taughtCount: number; uncompletedCount: number; postponedCount: number }
            >();
            for (const det of details) {
              if (
                makeTeacherRowKey(det.teacherEmail, det.teacherCode) !==
                makeTeacherRowKey(row.teacherEmail, row.teacherCode)
              ) {
                continue;
              }
              const rawCid = String(det.classCode || '').trim();
              const cid =
                det.sessionType === 'trial' && !rawCid ? 'DẠY THỬ' : rawCid;
              if (!cid) continue;
              if (!byClass.has(cid)) {
                byClass.set(cid, {
                  classCode: cid,
                  className:
                    cid === 'DẠY THỬ'
                      ? 'Dạy thử'
                      : det.className || `Lớp ${cid}`,
                  taughtCount: 0,
                  uncompletedCount: 0,
                  postponedCount: 0,
                });
              }
              const entry = byClass.get(cid)!;
              const detIsCounted =
                det.isCountedForPayroll === true ||
                (det.isCountedForPayroll === undefined && det.sessionStatus === 'taught');
              if (detIsCounted) {
                const rawVal = Number(det.countedValue);
                entry.taughtCount +=
                  det.countedValue !== undefined && det.countedValue !== null && Number.isFinite(rawVal)
                    ? rawVal
                    : 1;
              } else if (det.sessionStatus === 'uncompleted_excluded') {
                entry.uncompletedCount += 1;
              } else if (det.sessionStatus === 'postponed_cancelled') {
                entry.postponedCount += 1;
              }
            }
            for (const clsCode of row.assignedClasses || []) {
              if (!byClass.has(clsCode)) {
                byClass.set(clsCode, {
                  classCode: clsCode,
                  className: `Lớp ${clsCode}`,
                  taughtCount: 0,
                  uncompletedCount: 0,
                  postponedCount: 0,
                });
              }
            }
            const trialCount = Number(row.trialTaughtCount) || 0;
            const currentSum = Array.from(byClass.values()).reduce(
              (s, b) => s + b.taughtCount,
              0
            );
            const totalCounted = Number(row.completedCountedCount) || 0;
            if (
              trialCount > 0 &&
              !byClass.has('DẠY THỬ') &&
              currentSum < totalCounted
            ) {
              byClass.set('DẠY THỬ', {
                classCode: 'DẠY THỬ',
                className: 'Dạy thử',
                taughtCount: trialCount,
                uncompletedCount: 0,
                postponedCount: 0,
              });
            }
            return Array.from(byClass.values()).sort((a, b) =>
              a.classCode.localeCompare(b.classCode)
            );
          })();

    for (const b of breakdowns) {
      const tCount = Number(b.taughtCount) || 0;
      const uCount = Number(b.uncompletedCount) || 0;
      const pCount = Number(b.postponedCount) || 0;
      classTaughtSum += tCount;
      classUncompletedSum += uCount;
      classPostponedSum += pCount;
      sheet2Rows.push([
        row.teacherCode || '',
        row.teacherName || '',
        b.classCode || '',
        b.className || '',
        tCount,
        uCount,
        pCount,
      ]);
    }
  }

  const sheet2: SimpleXlsxSheet = {
    name: 'TongHop_TheoLop',
    autoFilter: true,
    headers: [
      'Mã GV',
      'Họ và tên Giáo viên',
      'Mã lớp',
      'Tên lớp',
      'Buổi đã dạy (Tính công)',
      'Chưa chấm công',
      'Buổi hoãn',
    ],
    rows: sheet2Rows,
    totalsRow: [
      '',
      `TỔNG CỘNG (${sheet2Rows.length} lớp)`,
      '',
      '',
      classTaughtSum,
      classUncompletedSum,
      classPostponedSum,
    ],
  };

  // Sheet 3: ChiTiet_BuoiDay (Audit flat table)
  let sheet3CountedRowCount = 0;
  let sheet3TotalCountedUnits = 0;
  const sheet3Rows = details.map((det) => {
    const timeRange = [det.startTime, det.endTime].filter(Boolean).join(' - ');
    const isCounted =
      det.isCountedForPayroll === true ||
      (det.isCountedForPayroll === undefined && det.sessionStatus === 'taught');
    const rawVal = Number(det.countedValue);
    const countedValue = isCounted
      ? (det.countedValue !== undefined && det.countedValue !== null && Number.isFinite(rawVal)
          ? rawVal
          : 1)
      : 0;
    if (isCounted && countedValue > 0) {
      sheet3CountedRowCount += 1;
    }
    sheet3TotalCountedUnits += countedValue;
    const extraContext = [
      det.originalTeacherName ? `Dạy thay cho ${det.originalTeacherName}` : '',
      det.trialStudentName ? `HS học thử: ${det.trialStudentName}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const reasonParts = [extraContext, det.exclusionReason, det.notes]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    const reasonAndNotes =
      reasonParts.length === 2 && reasonParts[0] === reasonParts[1]
        ? reasonParts[0]
        : reasonParts.join(' · ');
    const stuAttCount = Number(det.studentAttendanceCount) || 0;

    return [
      det.sessionDate || '',
      timeRange,
      det.classCode || '',
      det.className || '',
      det.sessionNum ?? '',
      getSessionTypeViLabel(det.sessionType),
      det.teacherCode || '',
      det.teacherName || '',
      getSessionStatusViLabel(det.sessionStatus),
      stuAttCount > 0 ? `Có (${stuAttCount} HS)` : '—',
      isCounted ? 'Có' : 'Không',
      countedValue,
      det.taughtAt ? formatVnDateTime(det.taughtAt, 'vi') : '',
      formatOperatorLabel(det),
      reasonAndNotes,
      det.proofImageUrl || '',
      det.recordingUrl || '',
    ];
  });

  const sheet3: SimpleXlsxSheet = {
    name: 'ChiTiet_BuoiDay',
    autoFilter: true,
    headers: [
      'Ngày dạy',
      'Khung giờ',
      'Mã lớp',
      'Tên lớp',
      'Buổi số',
      'Loại buổi',
      'Mã GV',
      'Giáo viên',
      'Trạng thái buổi dạy',
      'Điểm danh HS',
      'Tính công',
      'Số buổi tính công',
      'Thời điểm chấm',
      'Người thao tác',
      'Lý do / Ghi chú',
      'Ảnh minh chứng',
      'Link record',
    ],
    rows: sheet3Rows,
    totalsRow: [
      'TỔNG CỘNG',
      '',
      '',
      `${details.length} dòng nhật ký`,
      '',
      '',
      '',
      '',
      '',
      '',
      `${sheet3CountedRowCount} buổi tính`,
      sheet3TotalCountedUnits,
      '',
      '',
      '',
      '',
      '',
    ],
  };

  return [sheet1, sheet2, sheet3];
}

export function buildTeacherAttendanceExportXlsx(
  summary: KtnMonthlyAttendanceSummaryResponse
): Uint8Array {
  return buildXlsxUint8Array(buildTeacherAttendanceWorkbookSheets(summary));
}

export function getTeacherAttendanceXlsxFilename(
  month: string,
  fromDate?: string,
  toDate?: string
): string {
  const cleanFrom = String(fromDate || '')
    .trim()
    .replace(/[^0-9A-Za-z_-]/g, '');
  const cleanTo = String(toDate || '')
    .trim()
    .replace(/[^0-9A-Za-z_-]/g, '');
  if (cleanFrom && cleanTo) {
    return `cham-cong-giao-vien-${cleanFrom}_den_${cleanTo}.xlsx`;
  }
  const safeMonth =
    String(month || '')
      .trim()
      .replace(/[^0-9A-Za-z_-]/g, '') || 'thang';
  return `cham-cong-giao-vien-${safeMonth}.xlsx`;
}

export function downloadTeacherAttendanceXlsx(
  summary: KtnMonthlyAttendanceSummaryResponse
): string {
  const bytes = buildTeacherAttendanceExportXlsx(summary);
  const filename = getTeacherAttendanceXlsxFilename(
    summary.month,
    summary.fromDate,
    summary.toDate
  );
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }, 1000);
  return filename;
}

export function buildTeacherAttendanceExportCsv(
  summary: KtnMonthlyAttendanceSummaryResponse
): string {
  const items = Array.isArray(summary.items) ? summary.items : [];
  const details = Array.isArray(summary.sessionDetails) ? summary.sessionDetails : [];
  const kpi = summary.kpi || {
    totalTeachers: items.length,
    totalScheduledPastSessions: 0,
    totalCountedSessions: 0,
    totalUncompletedExcluded: 0,
    totalPostponedExcluded: 0,
    teachersWithMissingConfirmations: 0,
  };

  const periodLabel =
    summary.fromDate && summary.toDate
      ? `${summary.fromDate} → ${summary.toDate}`
      : summary.month || '';

  const rows: unknown[][] = [
    ['BẢNG TỔNG HỢP CHẤM CÔNG GIÁO VIÊN', periodLabel],
    ['Số nhân sự có lịch', Number(kpi.totalTeachers) || 0],
    ['Số buổi theo lịch đã qua', Number(kpi.totalScheduledPastSessions) || 0],
    ['Tổng buổi tính công (Đã gồm dạy thêm, thay, thử)', Number(kpi.totalCountedSessions) || 0],
    ['Số buổi còn thiếu xác nhận', Number(kpi.totalUncompletedExcluded) || 0],
    ['Số buổi hoãn hoặc nghỉ', Number(kpi.totalPostponedExcluded) || 0],
    [],
    ['Bảng Tổng hợp theo Giáo viên'],
    [
      'Mã GV',
      'Họ và tên Giáo viên',
      'Email',
      'Các lớp phụ trách',
      'Buổi chính & bù đã dạy',
      'Dạy thay',
      'Dạy thử',
      'Buổi dạy thêm (đã gộp)',
      'Tổng buổi tính công',
      'Buổi chưa hoàn thành (Chưa tính công)',
      'Buổi hoãn / hủy (Không tính)',
      'Buổi sắp diễn ra',
      'Trạng thái đối soát',
      'Xác nhận gần nhất',
      'GV bản ngữ (Đã duyệt)',
      'Trợ giảng (Đã duyệt)',
      'Chờ duyệt',
    ],
    ...items.map((row) => [
      row.teacherCode || '',
      row.teacherName || '',
      row.teacherEmail || '',
      Array.isArray(row.assignedClasses) ? row.assignedClasses.join(', ') : '',
      getScheduledTaughtCount(row),
      Number(row.substituteTaughtCount) || 0,
      Number(row.trialTaughtCount) || 0,
      Number(row.extraTaughtCount) || 0,
      Number(row.completedCountedCount) || 0,
      Number(row.uncompletedExcludedCount) || 0,
      Number(row.postponedExcludedCount) || 0,
      Number(row.upcomingScheduledCount) || 0,
      getReconciliationViLabel(row),
      row.lastConfirmedAt ? formatVnDateTime(row.lastConfirmedAt, 'vi') : '—',
      Number(row.nativeTaughtCount) || 0,
      Number(row.assistantTaughtCount) || 0,
      Number(row.pendingApprovalCount) || 0,
    ]),
    [],
    ['Chi tiết Đối soát từng Buổi dạy'],
    [
      'Ngày dạy',
      'Khung giờ',
      'Mã lớp',
      'Tên lớp',
      'Buổi số',
      'Loại buổi',
      'Mã GV',
      'Giáo viên',
      'Email GV',
      'Trạng thái buổi dạy',
      'Điểm danh HS',
      'Tính công',
      'Giá trị công',
      'Lý do / Ghi chú',
      'Thời điểm chấm',
      'Người thao tác',
      'Ảnh minh chứng',
      'Link record',
    ],
    ...details.map((det) => {
      const timeRange = [det.startTime, det.endTime].filter(Boolean).join(' - ');
      const isCounted =
        det.isCountedForPayroll === true ||
        (det.isCountedForPayroll === undefined && det.sessionStatus === 'taught');
      const rawVal = Number(det.countedValue);
      const countedValue = isCounted
        ? (det.countedValue !== undefined && det.countedValue !== null && Number.isFinite(rawVal)
            ? rawVal
            : 1)
        : 0;
      const extraContext = [
        det.originalTeacherName ? `Dạy thay cho ${det.originalTeacherName}` : '',
        det.trialStudentName ? `HS học thử: ${det.trialStudentName}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const reasonParts = [extraContext, det.exclusionReason, det.notes]
        .map((s) => String(s || '').trim())
        .filter(Boolean);
      const reasonAndNotes =
        reasonParts.length === 2 && reasonParts[0] === reasonParts[1]
          ? reasonParts[0]
          : reasonParts.join(' · ');
      const stuAttCount = Number(det.studentAttendanceCount) || 0;
      return [
        det.sessionDate || '',
        timeRange,
        det.classCode || '',
        det.className || '',
        det.sessionNum ?? '',
        getSessionTypeViLabel(det.sessionType),
        det.teacherCode || '',
        det.teacherName || '',
        det.teacherEmail || '',
        getSessionStatusViLabel(det.sessionStatus),
        stuAttCount > 0 ? `Có (${stuAttCount} HS)` : '—',
        isCounted ? 'Có' : 'Không',
        countedValue,
        reasonAndNotes,
        det.taughtAt ? formatVnDateTime(det.taughtAt, 'vi') : '',
        formatOperatorLabel(det),
        det.proofImageUrl || '',
        det.recordingUrl || '',
      ];
    }),
  ];

  return serializeReportToCsv(rows);
}

export function getTeacherAttendanceExportFilename(
  month: string,
  fromDate?: string,
  toDate?: string
): string {
  const cleanFrom = String(fromDate || '')
    .trim()
    .replace(/[^0-9A-Za-z_-]/g, '');
  const cleanTo = String(toDate || '')
    .trim()
    .replace(/[^0-9A-Za-z_-]/g, '');
  if (cleanFrom && cleanTo) {
    return `cham-cong-giao-vien-${cleanFrom}_den_${cleanTo}.csv`;
  }
  const safeMonth =
    String(month || '')
      .trim()
      .replace(/[^0-9A-Za-z_-]/g, '') || 'thang';
  return `cham-cong-giao-vien-${safeMonth}.csv`;
}

export function downloadTeacherAttendanceCsv(
  summary: KtnMonthlyAttendanceSummaryResponse
): { filename: string; csvContent: string } {
  const filename = getTeacherAttendanceExportFilename(
    summary.month,
    summary.fromDate,
    summary.toDate
  );
  const csvContent = buildTeacherAttendanceExportCsv(summary);

  if (
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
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

  return { filename, csvContent };
}

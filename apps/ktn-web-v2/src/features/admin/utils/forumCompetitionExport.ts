import type {
  KtnForumCompetitionEventDetail,
  KtnForumLeaderboardEntry,
  KtnForumLeaderboardResponse,
} from '@/types/ktn.types';
import {
  formatVnDateTime,
  serializeReportToCsv,
} from '@/features/consultations/utils/consultationHelpers';
import { buildXlsxUint8Array, type SimpleXlsxSheet } from './simpleXlsxBuilder';

function getPeriodLockLabel(report: KtnForumLeaderboardResponse): string {
  if (report.periodLock?.locked) {
    return report.periodLock.lockedAt
      ? `Đã chốt sổ (${formatVnDateTime(report.periodLock.lockedAt, 'vi')})`
      : 'Đã chốt sổ';
  }
  return 'Đang mở';
}

export function buildForumCompetitionExportCsv(
  report: KtnForumLeaderboardResponse,
  options: { filteredLeaderboard?: KtnForumLeaderboardEntry[]; filteredEvents?: KtnForumCompetitionEventDetail[] } = {}
): string {
  const rowsList = Array.isArray(options.filteredLeaderboard)
    ? options.filteredLeaderboard
    : Array.isArray(report.leaderboard)
    ? report.leaderboard
    : [];
  const eventsList = Array.isArray(options.filteredEvents)
    ? options.filteredEvents
    : Array.isArray(report.eventDetails)
    ? report.eventDetails
    : [];
  const sla = report.slaOverview;
  const periodLabel = report.periodLabel || report.month || '';
  const totalPeriodPoints = rowsList.reduce(
    (sum, r) => sum + (Number(r.periodPoints ?? r.monthlyPoints ?? 0) || 0),
    0
  );

  const rows: unknown[][] = [
    ['BẢNG TỔNG HỢP THI ĐUA HỎI ĐÁP DIỄN ĐÀN GIÁO VIÊN', periodLabel],
    ['Trạng thái sổ kỳ', getPeriodLockLabel(report)],
    ['Số giáo viên trong bảng', rowsList.length],
    ['Tổng điểm thi đua kỳ', totalPeriodPoints],
    ['Câu hỏi đang chờ trả lời', Number(sla?.openUnclaimedCount ?? report.openQuestionsCount ?? 0) || 0],
    ['Câu hỏi tồn hơn 2 giờ làm việc', Number(sla?.warn2hCount ?? 0) || 0],
    ['Câu hỏi tồn hơn 12 giờ', Number(sla?.overdue12hCount ?? 0) || 0],
    [],
    ['Bảng Tổng hợp Thi đua theo Giáo viên'],
    [
      'Hạng',
      'Mã GV',
      'Họ và tên Giáo viên',
      'Email',
      'Tổng điểm kỳ',
      'Tổng điểm tích lũy',
      'Câu trả lời trong kỳ',
      'Trả lời đầu tiên',
      'Phản hồi nhanh (<2h)',
      'Video hướng dẫn',
      'Ghi âm mẫu',
      'Học viên Hiểu bài',
      'Lượt Hữu ích',
      'Giải cứu (>12h)',
      'Điểm điều chỉnh',
      'Điểm thu hồi',
      'Phản hồi TB (phút làm việc)',
      'Danh hiệu đạt được',
    ],
    ...rowsList.map((row, idx) => {
      const rank = row.rank || idx + 1;
      const periodPoints = Number(row.periodPoints ?? row.monthlyPoints ?? 0) || 0;
      const badgesText = Array.isArray(row.badges) && row.badges.length > 0
        ? row.badges.map((b) => b.label).join(', ')
        : '—';
      return [
        rank,
        row.teacherCode || row.teacherId || '',
        row.teacherName || '',
        row.teacherEmail || '',
        periodPoints,
        Number(row.totalPoints) || 0,
        Number(row.answersCount) || 0,
        Number(row.firstAnswersCount) || 0,
        Number(row.fastResponsesCount) || 0,
        Number(row.videoGuidesCount) || 0,
        Number(row.audioGuidesCount) || 0,
        Number(row.acceptedAnswersCount) || 0,
        Number(row.helpfulVotesCount) || 0,
        Number(row.longPendingResolvedCount) || 0,
        Number(row.adminAdjustPoints) || 0,
        Number(row.revokedPoints) || 0,
        typeof row.avgResponseMinutes === 'number' && Number.isFinite(row.avgResponseMinutes)
          ? Math.round(row.avgResponseMinutes)
          : '',
        badgesText,
      ];
    }),
    [],
    ['Chi tiết Nhật ký Cộng / Trừ Điểm trong Kỳ'],
    [
      'Thời điểm (Giờ VN)',
      'Tháng',
      'Giáo viên',
      'Email GV',
      'Hạng mục',
      'Biến động điểm',
      'Mã câu hỏi',
      'Mã câu trả lời',
      'Lý do ghi nhận',
    ],
    ...eventsList.map((ev) => [
      ev.createdAt ? formatVnDateTime(ev.createdAt, 'vi') : '',
      ev.monthKey || '',
      ev.teacherName || '',
      ev.teacherEmail || '',
      ev.eventTypeLabel || ev.eventType || '',
      Number(ev.pointsDelta) || 0,
      ev.questionId || '',
      ev.answerId || '',
      ev.reason || '',
    ]),
  ];

  return serializeReportToCsv(rows);
}

export function getForumCompetitionExportFilename(periodOrMonth: string): string {
  const safeSlug =
    String(periodOrMonth || '')
      .trim()
      .replace(/[^0-9A-Za-z_-]/g, '') || 'ky-thi-dua';
  return `thi-dua-dien-dan-giao-vien-${safeSlug}.csv`;
}

export function downloadForumCompetitionCsv(
  report: KtnForumLeaderboardResponse,
  options: { filteredLeaderboard?: KtnForumLeaderboardEntry[]; filteredEvents?: KtnForumCompetitionEventDetail[] } = {}
): { filename: string; csvContent: string } {
  const slug =
    report.periodType === 'week'
      ? `tuan-${report.week?.weekKey || 'hien-tai'}`
      : report.periodType === 'all'
      ? 'tat-ca'
      : report.month || 'thang';
  const filename = getForumCompetitionExportFilename(slug);
  const csvContent = buildForumCompetitionExportCsv(report, options);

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

export function buildForumCompetitionWorkbookSheets(
  report: KtnForumLeaderboardResponse,
  options: { filteredLeaderboard?: KtnForumLeaderboardEntry[]; filteredEvents?: KtnForumCompetitionEventDetail[] } = {}
): SimpleXlsxSheet[] {
  const rowsList = Array.isArray(options.filteredLeaderboard)
    ? options.filteredLeaderboard
    : Array.isArray(report.leaderboard)
    ? report.leaderboard
    : [];
  const eventsList = Array.isArray(options.filteredEvents)
    ? options.filteredEvents
    : Array.isArray(report.eventDetails)
    ? report.eventDetails
    : [];
  const periodLabel = report.periodLabel || report.month || '';
  const totalPeriodPoints = rowsList.reduce(
    (sum, r) => sum + (Number(r.periodPoints ?? r.monthlyPoints ?? 0) || 0),
    0
  );

  const summarySheet: SimpleXlsxSheet = {
    name: 'TongHop_ThiDua',
    autoFilter: true,
    headers: [
      'Hạng',
      'Mã GV',
      'Họ và tên Giáo viên',
      'Email',
      `Tổng điểm kỳ (${periodLabel || 'Kỳ'})`,
      'Tổng điểm tích lũy',
      'Câu trả lời trong kỳ',
      'Trả lời đầu tiên',
      'Phản hồi nhanh (<2h)',
      'Video hướng dẫn',
      'Ghi âm mẫu',
      'Học viên Hiểu bài',
      'Lượt Hữu ích',
      'Giải cứu (>12h)',
      'Điểm điều chỉnh',
      'Điểm thu hồi',
      'Phản hồi TB (phút làm việc)',
      'Danh hiệu đạt được',
    ],
    rows: rowsList.map((row, idx) => {
      const rank = row.rank || idx + 1;
      const periodPoints = Number(row.periodPoints ?? row.monthlyPoints ?? 0) || 0;
      const badgesText = Array.isArray(row.badges) && row.badges.length > 0
        ? row.badges.map((b) => b.label).join(', ')
        : '—';
      return [
        rank,
        row.teacherCode || row.teacherId || '',
        row.teacherName || '',
        row.teacherEmail || '',
        periodPoints,
        Number(row.totalPoints) || 0,
        Number(row.answersCount) || 0,
        Number(row.firstAnswersCount) || 0,
        Number(row.fastResponsesCount) || 0,
        Number(row.videoGuidesCount) || 0,
        Number(row.audioGuidesCount) || 0,
        Number(row.acceptedAnswersCount) || 0,
        Number(row.helpfulVotesCount) || 0,
        Number(row.longPendingResolvedCount) || 0,
        Number(row.adminAdjustPoints) || 0,
        Number(row.revokedPoints) || 0,
        typeof row.avgResponseMinutes === 'number' && Number.isFinite(row.avgResponseMinutes)
          ? Math.round(row.avgResponseMinutes)
          : '',
        badgesText,
      ];
    }),
    totalsRow: [
      'Tổng',
      '',
      `${rowsList.length} giáo viên`,
      getPeriodLockLabel(report),
      totalPeriodPoints,
      rowsList.reduce((s, r) => s + (Number(r.totalPoints) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.answersCount) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.firstAnswersCount) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.fastResponsesCount) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.videoGuidesCount) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.audioGuidesCount) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.acceptedAnswersCount) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.helpfulVotesCount) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.longPendingResolvedCount) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.adminAdjustPoints) || 0), 0),
      rowsList.reduce((s, r) => s + (Number(r.revokedPoints) || 0), 0),
      '',
      '',
    ],
  };

  const eventsSheet: SimpleXlsxSheet = {
    name: 'NhatKy_Diem',
    autoFilter: true,
    headers: [
      'Thời điểm (Giờ VN)',
      'Tháng',
      'Giáo viên',
      'Email GV',
      'Hạng mục',
      'Biến động điểm',
      'Mã câu hỏi',
      'Mã câu trả lời',
      'Lý do ghi nhận',
    ],
    rows: eventsList.map((ev) => [
      ev.createdAt ? formatVnDateTime(ev.createdAt, 'vi') : '',
      ev.monthKey || '',
      ev.teacherName || '',
      ev.teacherEmail || '',
      ev.eventTypeLabel || ev.eventType || '',
      Number(ev.pointsDelta) || 0,
      ev.questionId || '',
      ev.answerId || '',
      ev.reason || '',
    ]),
  };

  return [summarySheet, eventsSheet];
}

export function buildForumCompetitionExportXlsx(
  report: KtnForumLeaderboardResponse,
  options: { filteredLeaderboard?: KtnForumLeaderboardEntry[]; filteredEvents?: KtnForumCompetitionEventDetail[] } = {}
): Uint8Array {
  return buildXlsxUint8Array(buildForumCompetitionWorkbookSheets(report, options));
}

export function getForumCompetitionXlsxFilename(periodOrMonth: string): string {
  const safeSlug =
    String(periodOrMonth || '')
      .trim()
      .replace(/[^0-9A-Za-z_-]/g, '') || 'ky-thi-dua';
  return `thi-dua-dien-dan-giao-vien-${safeSlug}.xlsx`;
}

export function downloadForumCompetitionXlsx(
  report: KtnForumLeaderboardResponse,
  options: { filteredLeaderboard?: KtnForumLeaderboardEntry[]; filteredEvents?: KtnForumCompetitionEventDetail[] } = {}
): { filename: string; xlsxBytes: Uint8Array } {
  const slug =
    report.periodType === 'week'
      ? `tuan-${report.week?.weekKey || 'hien-tai'}`
      : report.periodType === 'all'
      ? 'tat-ca'
      : report.month || 'thang';
  const filename = getForumCompetitionXlsxFilename(slug);
  const xlsxBytes = buildForumCompetitionExportXlsx(report, options);

  if (
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const blob = new Blob([xlsxBytes.buffer as ArrayBuffer], {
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

  return { filename, xlsxBytes };
}

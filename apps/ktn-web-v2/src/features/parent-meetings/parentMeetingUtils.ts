import {
  classifyAdminClassTrack,
  getClassTrackLabel,
  type AdminClassTrackId,
} from '@/features/admin/components/classTrackFilter';
import {
  buildXlsxUint8Array,
  type SimpleXlsxCellValue,
  type SimpleXlsxSheet,
} from '@/features/admin/utils/simpleXlsxBuilder';
import { getServerNowMs } from '@/services/api/ktnApiClient';
import type { KtnClassItem } from '@/types/ktn.types';

export type ParentMeetingRuleKey =
  | 'LO'
  | 'HSK'
  | 'VAN_HOA'
  | 'HSK_MINI'
  | 'PHON_THE'
  | 'ONE_PER_WEEK'
  | 'ONE_ON_ONE'
  | 'OTHER';

export interface ParentMeetingRule {
  ruleKey: ParentMeetingRuleKey;
  label: string;
  enabled: boolean;
  milestones: number[];
  expectedTotalLessons: number | null;
  repeatEvery: number | null;
  repeatOffset: number | null;
}

export interface ParentMeetingSettings {
  rules: Record<ParentMeetingRuleKey, ParentMeetingRule>;
  sendTime: string;
  quietStart: string;
  quietEnd: string;
  morningReminderEnabled: boolean;
  overdueDays: number;
  groupTemplate: string;
  groupMorningTemplate: string;
  teacherTemplate: string;
  updatedBy?: string;
  updatedAt?: string | null;
}

export interface ParentMeetingClassConfig {
  classCode: string;
  enabled: boolean;
  reviewStatus: 'pending' | 'approved';
  milestones: number[];
  repeatEvery: number | null;
  repeatOffset: number | null;
  ruleKey: string;
  trackId?: AdminClassTrackId;
  approvedBy?: string;
  approvedAt?: string | null;
  updatedBy?: string;
  updatedAt?: string | null;
}

export const DEFAULT_NO_FOLLOWUP_FEEDBACK =
  'Phụ huynh đồng thuận, không có đề xuất thêm';

export interface ParentMeetingStudentAttendee {
  email: string;
  code?: string;
  name: string;
}

export interface ParentMeetingMinutesData {
  attendedStudentEmails: string[];
  attendedCount: number;
  totalStudents: number;
  absentStudentNames: string[];
  classSummary: string;
  parentFeedback: string;
  hasFollowUpNeed: boolean;
  minutesFileUrl: string;
  minutesFileName: string;
}

export interface StudentActiveParentMeetingItem {
  classCode: string;
  className: string;
  milestoneSession: number;
  totalLessons: number | null;
  scheduledDate: string | null;
  suggestedMeetingDate?: string | null;
  effectiveDate?: string | null;
  weekStartYmd?: string | null;
  weekEndYmd?: string | null;
  isFlexibleWeek?: boolean;
  isToday: boolean;
  teacherName: string;
}

export interface ParentMeetingEvent {
  id: string;
  classCode: string;
  milestoneSession: number;
  status: 'due' | 'completed' | 'skipped';
  phase1Status: 'pending' | 'queued' | 'sent' | 'skipped';
  phase1ScheduledFor: string | null;
  phase1SentAt: string | null;
  phase2SentAt: string | null;
  lastRemindedAt: string | null;
  teacherNudgeCount: number;
  lastTeacherNudgeAt: string | null;
  scheduledDate?: string | null;
  scheduledByEmail?: string;
  scheduledAt?: string | null;
  eveningNudgeSentAt?: string | null;
  heldDate: string | null;
  proofImageUrl: string;
  recordingUrl: string;
  note: string;
  minutesData?: ParentMeetingMinutesData | null;
  completedByEmail: string;
  completedByName: string;
  completedByRole: string;
  completedAt: string | null;
  triggeredBy: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export type ParentMeetingStatusKey =
  | 'pending_review'
  | 'disabled'
  | 'overdue'
  | 'due'
  | 'upcoming'
  | 'completed_all'
  | 'no_milestones';

export interface ParentMeetingClassSummary {
  classCode: string;
  className: string;
  trackId: AdminClassTrackId;
  ruleKey: ParentMeetingRuleKey;
  currentLesson: number;
  totalLessons: number | null;
  expectedTotalLessons: number | null;
  totalLessonsMismatch: boolean;
  config: ParentMeetingClassConfig;
  isPendingReview: boolean;
  statusKey: ParentMeetingStatusKey;
  exactMilestoneSession: number | null;
  isExactMilestoneNow: boolean;
  activeDueEvent: ParentMeetingEvent | null;
  scheduledDate?: string | null;
  suggestedMeetingDate?: string | null;
  flexibleWeekStart?: string | null;
  flexibleWeekEnd?: string | null;
  isFlexibleWeek?: boolean;
  isMeetingToday?: boolean;
  isAwaitingSchedule?: boolean;
  dueCount: number;
  completedCount: number;
  totalPlannedMilestones: number;
  nextMilestone: number | null;
  pastMilestones: number[];
  upcomingMilestones: number[];
  plannedMilestones: number[];
  lastHeldDate: string | null;
  lastProofImageUrl: string;
  lastMinutesData?: ParentMeetingMinutesData | null;
  hasFollowUpNeed?: boolean;
  followUpCount?: number;
  lastRemindedAt: string | null;
  events: ParentMeetingEvent[];
  teacherEmail?: string;
  teacherCode?: string;
  teacherName?: string;
  studentCount?: number;
}

export interface ParentMeetingOverviewResponse {
  ok: boolean;
  todayYmd: string;
  settings: ParentMeetingSettings;
  counts: {
    totalClasses: number;
    pendingReview: number;
    due: number;
    overdue: number;
    completedAll: number;
    upcoming: number;
    disabled: number;
    noMilestones: number;
    followUp?: number;
  };
  classes: ParentMeetingClassSummary[];
}

export interface ParentMeetingDraftInput {
  enabled: boolean;
  milestones: number[];
  repeatEvery: number | null;
  repeatOffset: number | null;
  ruleKey?: string;
}

export const PARENT_MEETING_RULE_ORDER: readonly ParentMeetingRuleKey[] = [
  'LO',
  'HSK',
  'VAN_HOA',
  'HSK_MINI',
  'PHON_THE',
  'ONE_PER_WEEK',
  'ONE_ON_ONE',
  'OTHER',
];

export function buildDefaultParentMeetingSettingsClient(): ParentMeetingSettings {
  return {
    rules: {
      LO: {
        ruleKey: 'LO',
        label: 'Các Lộ (Lộ Mini, Lộ 1–7)',
        enabled: true,
        milestones: [13, 23],
        expectedTotalLessons: 25,
        repeatEvery: null,
        repeatOffset: null,
      },
      HSK: {
        ruleKey: 'HSK',
        label: 'HSK',
        enabled: true,
        milestones: [10, 19],
        expectedTotalLessons: 20,
        repeatEvery: null,
        repeatOffset: null,
      },
      VAN_HOA: {
        ruleKey: 'VAN_HOA',
        label: 'Văn hóa (TH / THCS / THPT)',
        enabled: true,
        milestones: [7, 15, 23],
        expectedTotalLessons: 24,
        repeatEvery: 8,
        repeatOffset: 7,
      },
      HSK_MINI: {
        ruleKey: 'HSK_MINI',
        label: 'HSK Mini',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null,
      },
      PHON_THE: {
        ruleKey: 'PHON_THE',
        label: 'Phồn Thể',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null,
      },
      ONE_PER_WEEK: {
        ruleKey: 'ONE_PER_WEEK',
        label: '1 Buổi/Tuần',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null,
      },
      ONE_ON_ONE: {
        ruleKey: 'ONE_ON_ONE',
        label: 'Kèm 1-1',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null,
      },
      OTHER: {
        ruleKey: 'OTHER',
        label: 'Nhóm lớp khác',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null,
      },
    },
    sendTime: '08:00',
    quietStart: '21:00',
    quietEnd: '08:00',
    morningReminderEnabled: true,
    overdueDays: 3,
    groupTemplate:
      '📢 Thông báo sắp họp phụ huynh — Lớp {ten_lop} (mốc Buổi {buoi}/{tong_buoi}). Cô giáo sẽ trao đổi khung giờ cụ thể và gửi link phòng họp ngay trong nhóm lớp, mong quý phụ huynh sắp xếp tham gia ạ!',
    groupMorningTemplate:
      '⏰ Nhắc lịch hôm nay ({ngay_hop}) — Lớp {ten_lop} có buổi họp phụ huynh trong ngày. Quý phụ huynh theo dõi tin nhắn nhóm lớp để vào đúng khung giờ đã hẹn với cô giáo nhé!',
    teacherTemplate:
      'Lớp {ten_lop} sắp đến kỳ họp phụ huynh (Buổi {buoi}/{tong_buoi}). Cô thống nhất giờ họp với phụ huynh qua buổi học/nhóm lớp, chốt Ngày họp trên hệ thống và gửi biên bản ngay trong ngày họp nhé.',
  };
}

export function mapTrackIdToRuleKey(trackId: AdminClassTrackId): ParentMeetingRuleKey {
  if (
    trackId === 'LO_MINI' ||
    trackId === 'LO_1' ||
    trackId === 'LO_2' ||
    trackId === 'LO_3' ||
    trackId === 'LO_4' ||
    trackId === 'LO_5' ||
    trackId === 'LO_6' ||
    trackId === 'LO_7'
  ) {
    return 'LO';
  }
  if (trackId === 'HSK') return 'HSK';
  if (trackId === 'VAN_HOA_TH_THCS' || trackId === 'VAN_HOA_THPT') return 'VAN_HOA';
  if (trackId === 'HSK_MINI') return 'HSK_MINI';
  if (trackId === 'PHON_THE') return 'PHON_THE';
  if (trackId === 'ONE_PER_WEEK') return 'ONE_PER_WEEK';
  if (trackId === 'ONE_ON_ONE') return 'ONE_ON_ONE';
  return 'OTHER';
}

export function parseMilestonesInput(raw: string | readonly number[] | null | undefined): number[] {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\s,;]+/)
      : [];
  const nums = new Set<number>();
  for (const item of arr) {
    if (item === '' || item === null || item === undefined) continue;
    const n = Math.floor(Number(item));
    if (Number.isInteger(n) && n >= 1 && n <= 500) {
      nums.add(n);
    }
  }
  return Array.from(nums).sort((a, b) => a - b);
}

export function formatMilestonesInput(milestones: readonly number[] | null | undefined): string {
  return parseMilestonesInput(milestones).join(', ');
}

export function buildDefaultDraftForClass(
  cls: Pick<KtnClassItem, 'id' | 'name'>,
  settings?: ParentMeetingSettings | null
): ParentMeetingDraftInput {
  const effectiveSettings = settings || buildDefaultParentMeetingSettingsClient();
  const trackId = classifyAdminClassTrack(cls);
  const ruleKey = mapTrackIdToRuleKey(trackId);
  const rule = effectiveSettings.rules[ruleKey] || effectiveSettings.rules.OTHER;
  return {
    enabled: Boolean(rule.enabled),
    milestones: [...parseMilestonesInput(rule.milestones)],
    repeatEvery: rule.repeatEvery ?? null,
    repeatOffset: rule.repeatOffset ?? null,
    ruleKey,
  };
}

export function expandMilestonesForPreview(
  draft: Pick<ParentMeetingDraftInput, 'milestones' | 'repeatEvery' | 'repeatOffset'>,
  maxSession = 32
): number[] {
  const limit = Math.max(1, Math.min(500, Math.floor(Number(maxSession) || 32)));
  const base = parseMilestonesInput(draft.milestones);
  const set = new Set<number>(base);
  const every = draft.repeatEvery ? Math.floor(Number(draft.repeatEvery)) : 0;
  const offset = draft.repeatOffset ? Math.floor(Number(draft.repeatOffset)) : every;
  if (every >= 1 && offset >= 1) {
    const startAfter = base.length > 0 ? base[base.length - 1] : 0;
    for (let m = offset; m <= limit; m += every) {
      if (m >= 1 && m > startAfter) {
        set.add(m);
      }
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function getParentMeetingStatusMeta(
  statusKey: ParentMeetingStatusKey,
  lang: 'vi' | 'en' = 'vi'
): {
  label: string;
  badgeClass: string;
  rowBorderClass: string;
} {
  switch (statusKey) {
    case 'pending_review':
      return {
        label: lang === 'en' ? 'Needs review' : 'Chờ duyệt',
        badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
        rowBorderClass: 'border-l-4 border-l-amber-400',
      };
    case 'overdue':
      return {
        label: lang === 'en' ? 'Overdue minutes' : 'Quá hạn nộp biên bản',
        badgeClass: 'border-rose-300 bg-rose-50 text-rose-900',
        rowBorderClass: 'border-l-4 border-l-rose-500',
      };
    case 'due':
      return {
        label: lang === 'en' ? 'Due now' : 'Đến hạn – Chờ biên bản',
        badgeClass: 'border-orange-300 bg-orange-50 text-orange-900',
        rowBorderClass: 'border-l-4 border-l-orange-400',
      };
    case 'completed_all':
      return {
        label: lang === 'en' ? 'Completed' : 'Đã nộp đủ biên bản',
        badgeClass: 'border-emerald-300 bg-emerald-50 text-emerald-900',
        rowBorderClass: '',
      };
    case 'disabled':
      return {
        label: lang === 'en' ? 'Paused' : 'Đang tắt',
        badgeClass: 'border-stone-200 bg-stone-100 text-stone-600',
        rowBorderClass: '',
      };
    case 'no_milestones':
      return {
        label: lang === 'en' ? 'No milestones' : 'Chưa đặt mốc',
        badgeClass: 'border-stone-200 bg-stone-100 text-stone-600',
        rowBorderClass: '',
      };
    case 'upcoming':
    default:
      return {
        label: lang === 'en' ? 'Upcoming' : 'Chưa đến hạn',
        badgeClass: 'border-sky-200 bg-sky-50 text-sky-900',
        rowBorderClass: '',
      };
  }
}

export function formatVnWeekRangeShort(
  weekStart?: string | null,
  weekEnd?: string | null
): string {
  const s = weekStart ? formatVnDateDisplay(weekStart).slice(0, 5) : '';
  const e = weekEnd ? formatVnDateDisplay(weekEnd).slice(0, 5) : '';
  if (s && e) return `${s}–${e}`;
  return s || e || '';
}

export function getParentMeetingDetailedStatusMeta(
  cls: Pick<
    ParentMeetingClassSummary,
    'statusKey' | 'scheduledDate' | 'isMeetingToday' | 'flexibleWeekStart' | 'flexibleWeekEnd'
  >,
  lang: 'vi' | 'en' = 'vi'
): {
  label: string;
  badgeClass: string;
  rowBorderClass: string;
} {
  if (cls.statusKey === 'due') {
    if (cls.isMeetingToday) {
      return {
        label: lang === 'en' ? 'Meeting today' : 'Họp PH hôm nay',
        badgeClass: 'border-red-300 bg-red-50 text-red-900',
        rowBorderClass: 'border-l-4 border-l-red-600',
      };
    }
    if (cls.scheduledDate) {
      const shortDate = formatVnDateDisplay(cls.scheduledDate).slice(0, 5);
      return {
        label: lang === 'en' ? `Scheduled ${shortDate}` : `Ngày ${shortDate}`,
        badgeClass: 'border-sky-300 bg-sky-50 text-sky-950',
        rowBorderClass: 'border-l-4 border-l-sky-500',
      };
    }
    const wk = formatVnWeekRangeShort(cls.flexibleWeekStart, cls.flexibleWeekEnd);
    return {
      label:
        lang === 'en'
          ? wk
            ? `Week ${wk}`
            : 'This week'
          : wk
            ? `Trong tuần ${wk}`
            : 'Linh hoạt trong tuần',
      badgeClass: 'border-amber-300 bg-amber-50 text-amber-950',
      rowBorderClass: 'border-l-4 border-l-amber-400',
    };
  }
  return getParentMeetingStatusMeta(cls.statusKey, lang);
}

export function renderParentMeetingPreview(
  template: string,
  vars: {
    classCode?: string;
    className?: string;
    sessionNum?: number | string;
    totalLessons?: number | null;
    teacherName?: string;
    scheduledDate?: string | null;
  }
): string {
  const totalStr =
    vars.totalLessons !== null && vars.totalLessons !== undefined && Number(vars.totalLessons) > 0
      ? String(Number(vars.totalLessons))
      : '';
  let text = String(template || '');
  if (!totalStr) {
    text = text.replace(/\{buoi\}\s*\/\s*\{tong_buoi\}/gi, '{buoi}');
  }
  const ngayHop = vars.scheduledDate ? formatVnDateDisplay(vars.scheduledDate) : '26/12/2026';
  const replacements: Record<string, string> = {
    '{ten_lop}': String(vars.className || vars.classCode || '').trim(),
    '{ma_lop}': String(vars.classCode || '').trim(),
    '{buoi}': String(vars.sessionNum ?? '').trim(),
    '{tong_buoi}': totalStr || '—',
    '{giao_vien}': String(vars.teacherName || 'Cô giáo').trim(),
    '{ngay_hop}': ngayHop,
  };
  for (const [token, val] of Object.entries(replacements)) {
    text = text.split(token).join(val);
  }
  return text.trim();
}

export function formatVnDateDisplay(ymd?: string | null): string {
  const raw = String(ymd || '').trim().slice(0, 10);
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : raw || '—';
}

export function formatVnDateTimeDisplay(iso?: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const vn = new Date(ms + 7 * 3600 * 1000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = vn.getUTCFullYear();
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const mi = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

function getTodayVnYmd(): string {
  const now = new Date(getServerNowMs() + 7 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function formatMilestonesSummaryText(cfg: ParentMeetingClassConfig): string {
  const base = formatMilestonesInput(cfg.milestones);
  if (cfg.repeatEvery && cfg.repeatOffset) {
    return base
      ? `${base} (+ lặp mỗi ${cfg.repeatEvery}b từ b${cfg.repeatOffset})`
      : `Lặp mỗi ${cfg.repeatEvery}b từ b${cfg.repeatOffset}`;
  }
  return base || 'Chưa đặt';
}

function getEventStatusLabelVi(ev: ParentMeetingEvent): string {
  if (ev.status === 'completed') return 'Đã gửi biên bản';
  if (ev.status === 'skipped') return 'Đã bỏ qua';
  if (ev.scheduledDate) return `Đã hẹn ${formatVnDateDisplay(ev.scheduledDate)}`;
  if (ev.phase1Status === 'queued') return 'Chờ giờ gửi';
  if (ev.phase1Status === 'sent') return 'Đã nhắc – Chờ chốt ngày';
  return 'Chờ xử lý';
}

export function buildParentMeetingsWorkbookSheets(
  classes: readonly ParentMeetingClassSummary[],
  options: { resolveUrl?: (url: string) => string } = {}
): SimpleXlsxSheet[] {
  const resolveFn = options.resolveUrl || ((u: string) => u);

  const summaryRows: SimpleXlsxCellValue[][] = classes.map((cls, idx) => {
    const trackLabel = getClassTrackLabel(cls.trackId, 'vi');
    const statusLabel = getParentMeetingDetailedStatusMeta(cls, 'vi').label;
    const progressLabel = cls.totalLessons
      ? `${cls.currentLesson}/${cls.totalLessons}`
      : `${cls.currentLesson}`;
    const attText =
      cls.lastMinutesData && cls.lastMinutesData.totalStudents > 0
        ? `${cls.lastMinutesData.attendedCount}/${cls.lastMinutesData.totalStudents}`
        : '';
    return [
      idx + 1,
      cls.classCode,
      cls.className,
      trackLabel,
      cls.teacherName || 'Chưa phân công',
      cls.studentCount ?? 0,
      progressLabel,
      cls.isPendingReview ? 'Chờ duyệt' : 'Đã duyệt',
      cls.config.enabled ? 'Đang bật' : 'Đang tắt',
      formatMilestonesSummaryText(cls.config),
      cls.nextMilestone ?? '',
      `${cls.completedCount}/${cls.totalPlannedMilestones}`,
      statusLabel,
      cls.scheduledDate ? formatVnDateDisplay(cls.scheduledDate) : '',
      cls.lastHeldDate ? formatVnDateDisplay(cls.lastHeldDate) : '',
      attText,
      cls.lastMinutesData?.classSummary || '',
      cls.lastMinutesData?.parentFeedback || '',
      cls.lastProofImageUrl ? resolveFn(cls.lastProofImageUrl) : '',
    ];
  });

  const detailRows: SimpleXlsxCellValue[][] = [];
  for (const cls of classes) {
    const trackLabel = getClassTrackLabel(cls.trackId, 'vi');
    for (const ev of cls.events) {
      const md = ev.minutesData;
      const attRatio =
        md && md.totalStudents > 0
          ? `${md.attendedCount}/${md.totalStudents}`
          : md && md.attendedCount > 0
            ? `${md.attendedCount}`
            : '';
      detailRows.push([
        cls.classCode,
        cls.className,
        trackLabel,
        cls.teacherName || 'Chưa phân công',
        `Buổi ${ev.milestoneSession}`,
        getEventStatusLabelVi(ev),
        ev.scheduledDate ? formatVnDateDisplay(ev.scheduledDate) : '',
        ev.phase1SentAt ? formatVnDateTimeDisplay(ev.phase1SentAt) : '',
        ev.phase2SentAt ? formatVnDateTimeDisplay(ev.phase2SentAt) : '',
        ev.teacherNudgeCount || 0,
        ev.heldDate ? formatVnDateDisplay(ev.heldDate) : '',
        attRatio,
        md?.absentStudentNames?.join(', ') || '',
        md?.classSummary || '',
        md?.parentFeedback || '',
        md?.minutesFileUrl ? resolveFn(md.minutesFileUrl) : '',
        ev.proofImageUrl ? resolveFn(ev.proofImageUrl) : '',
        ev.recordingUrl || '',
        ev.note || '',
        ev.completedByName || ev.completedByEmail || '',
        ev.completedAt ? formatVnDateTimeDisplay(ev.completedAt) : '',
      ]);
    }
  }

  const sheet1: SimpleXlsxSheet = {
    name: 'Tong_hop_lop',
    autoFilter: true,
    colWidths: [6, 16, 28, 16, 22, 10, 12, 13, 12, 26, 12, 13, 22, 14, 14, 12, 34, 34, 40],
    headers: [
      'STT',
      'Mã lớp',
      'Tên lớp',
      'Nhóm lớp',
      'Giáo viên',
      'Số HV',
      'Buổi hiện tại',
      'Duyệt cấu hình',
      'Trạng thái bật',
      'Các buổi mốc họp',
      'Mốc sắp tới',
      'Đã họp / Tổng mốc',
      'Tình trạng họp PH',
      'Ngày hẹn họp',
      'Ngày họp gần nhất',
      'PH tham dự',
      'Tóm tắt tình hình lớp',
      'Ý kiến PH / Đề xuất',
      'Link ảnh minh chứng gần nhất',
    ],
    rows: summaryRows,
    totalsRow: [
      '',
      `TỔNG: ${summaryRows.length} lớp`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
  };

  const sheet2: SimpleXlsxSheet = {
    name: 'Chi_tiet_moc_hop',
    autoFilter: true,
    colWidths: [16, 26, 16, 22, 12, 20, 14, 18, 18, 12, 14, 12, 24, 36, 36, 36, 40, 36, 30, 22, 18],
    headers: [
      'Mã lớp',
      'Tên lớp',
      'Nhóm lớp',
      'Giáo viên',
      'Mốc buổi',
      'Trạng thái',
      'Ngày hẹn họp',
      'Gửi nhắc lần 1',
      'Nhắc sáng ngày họp',
      'Số lần nhắc cô',
      'Ngày đã họp',
      'PH tham dự',
      'PH vắng',
      'Tóm tắt tình hình lớp',
      'Ý kiến PH / Đề xuất TT',
      'Link tệp biên bản',
      'Link ảnh minh chứng',
      'Link video họp',
      'Ghi chú tổng hợp',
      'Người gửi biên bản',
      'Thời điểm gửi',
    ],
    rows: detailRows,
  };

  return [sheet1, sheet2];
}

export function downloadParentMeetingsXlsx(
  classes: readonly ParentMeetingClassSummary[],
  options: { reportDateYmd?: string; resolveUrl?: (url: string) => string } = {}
): { filename: string; rowCount: number } {
  const dateYmd = options.reportDateYmd || getTodayVnYmd();
  const filename = `Bao_cao_hop_phu_huynh_${dateYmd}.xlsx`;
  const sheets = buildParentMeetingsWorkbookSheets(classes, { resolveUrl: options.resolveUrl });
  const bytes = buildXlsxUint8Array(sheets);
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
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { filename, rowCount: classes.length };
}

function escapeCsvCell(val: SimpleXlsxCellValue): string {
  const raw = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildParentMeetingsCsv(
  classes: readonly ParentMeetingClassSummary[],
  options: { resolveUrl?: (url: string) => string } = {}
): string {
  const [summarySheet] = buildParentMeetingsWorkbookSheets(classes, options);
  const allRows: SimpleXlsxCellValue[][] = [
    summarySheet.headers,
    ...summarySheet.rows,
  ];
  return '\uFEFF' + allRows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function downloadParentMeetingsCsv(
  classes: readonly ParentMeetingClassSummary[],
  options: { reportDateYmd?: string; resolveUrl?: (url: string) => string } = {}
): { filename: string; csvContent: string } {
  const dateYmd = options.reportDateYmd || getTodayVnYmd();
  const filename = `Bao_cao_hop_phu_huynh_${dateYmd}.csv`;
  const csvContent = buildParentMeetingsCsv(classes, { resolveUrl: options.resolveUrl });
  if (
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { filename, csvContent };
}

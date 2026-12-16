import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  EyeOff,
  Flame,
  History,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trophy,
  Unlock,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type {
  KtnForumCompetitionEventDetail,
  KtnForumLeaderboardEntry,
  KtnForumLeaderboardResponse,
  KtnForumQuestion,
} from '@/types/ktn.types';
import { getServerNowMs, ktnApi } from '@/services/api/ktnApiClient';
import {
  formatShortPersonName,
  getHoChiMinhCalendarDateString,
  normalizeViSearchText,
} from '@/lib/utils';
import { formatVnDateTime } from '@/features/consultations/utils/consultationHelpers';
import { downloadForumCompetitionXlsx } from '@/features/admin/utils/forumCompetitionExport';
import { normalizeForumQuestionRecord } from '@/features/teacher/components/TeacherForumInbox';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';

export interface TeacherForumCompetitionPanelProps {
  isDemoMode: boolean;
  isOpsManager?: boolean;
  initialTeacherEmail?: string | null;
  onOpenTeacherDrawer?: (teacherEmail: string) => void;
}

function buildDemoCompetitionReport(
  month: string,
  periodType: 'month' | 'week'
): KtnForumLeaderboardResponse {
  const safeMonth = /^\d{4}-\d{2}$/.test(month)
    ? month
    : getHoChiMinhCalendarDateString(getServerNowMs()).slice(0, 7);
  const leaderboard: KtnForumLeaderboardEntry[] = [
    {
      rank: 1,
      teacherId: 'GV001',
      teacherCode: 'GV001',
      teacherEmail: 'linh.lam@khongtunhi.com',
      teacherName: 'Cô Lâm Linh',
      title: 'Giáo viên HSK 1-4',
      active: true,
      totalPoints: 112,
      monthlyPoints: 46,
      periodPoints: periodType === 'week' ? 23 : 46,
      todayDirectPointsUsed: 15,
      dailyDirectPointsCap: 50,
      answersCount: 4,
      firstAnswersCount: 4,
      fastResponsesCount: 3,
      acceptedAnswersCount: 2,
      helpfulVotesCount: 3,
      videoGuidesCount: 2,
      audioGuidesCount: 1,
      longPendingResolvedCount: 0,
      revokedPoints: 0,
      adminAdjustPoints: 0,
      avgResponseMinutes: 28,
      badges: [
        { id: 'top_1', label: 'Quán quân Hỏi đáp', tone: 'gold' },
        { id: 'fast_responder', label: 'Phản hồi siêu tốc', tone: 'sky' },
        { id: 'video_mentor', label: 'Chuyên gia Video', tone: 'crimson' },
      ],
      recentEvents: [],
    },
    {
      rank: 2,
      teacherId: 'GV002',
      teacherCode: 'GV002',
      teacherEmail: 'thuyanh@khongtunhi.com',
      teacherName: 'Cô Thùy Anh',
      title: 'Giáo viên Thiếu nhi YCT',
      active: true,
      totalPoints: 84,
      monthlyPoints: 34,
      periodPoints: periodType === 'week' ? 18 : 34,
      todayDirectPointsUsed: 10,
      dailyDirectPointsCap: 50,
      answersCount: 3,
      firstAnswersCount: 2,
      fastResponsesCount: 2,
      acceptedAnswersCount: 1,
      helpfulVotesCount: 2,
      videoGuidesCount: 1,
      audioGuidesCount: 2,
      longPendingResolvedCount: 1,
      revokedPoints: 0,
      adminAdjustPoints: 0,
      avgResponseMinutes: 42,
      badges: [
        { id: 'top_2', label: 'Á quân Hỏi đáp', tone: 'silver' },
        { id: 'audio_coach', label: 'Giọng đọc mẫu chuẩn', tone: 'amber' },
      ],
      recentEvents: [],
    },
    {
      rank: 3,
      teacherId: 'GV003',
      teacherCode: 'GV003',
      teacherEmail: 'quanghuy@khongtunhi.com',
      teacherName: 'Thầy Quang Huy',
      title: 'Giáo viên Giao tiếp',
      active: true,
      totalPoints: 51,
      monthlyPoints: 21,
      periodPoints: periodType === 'week' ? 11 : 21,
      todayDirectPointsUsed: 5,
      dailyDirectPointsCap: 50,
      answersCount: 2,
      firstAnswersCount: 2,
      fastResponsesCount: 1,
      acceptedAnswersCount: 1,
      helpfulVotesCount: 1,
      videoGuidesCount: 0,
      audioGuidesCount: 1,
      longPendingResolvedCount: 0,
      revokedPoints: 0,
      adminAdjustPoints: 0,
      avgResponseMinutes: 64,
      badges: [{ id: 'top_3', label: 'Top 3 Hỏi đáp', tone: 'bronze' }],
      recentEvents: [],
    },
  ];

  const eventDetails: KtnForumCompetitionEventDetail[] = [
    {
      eventId: 'demo-ev-1',
      teacherId: 'GV001',
      teacherEmail: 'linh.lam@khongtunhi.com',
      teacherName: 'Cô Lâm Linh',
      questionId: 'FQ-DEMO-1',
      answerId: 'FA-DEMO-1',
      eventType: 'accepted_answer',
      eventTypeLabel: 'Học viên xác nhận Hiểu bài',
      pointsDelta: 10,
      reason: 'Học viên xác nhận "Câu trả lời giúp em hiểu bài" (Bài 3: Thanh điệu)',
      monthKey: safeMonth,
      createdAt: `${safeMonth}-18T08:15:00.000Z`,
    },
    {
      eventId: 'demo-ev-2',
      teacherId: 'GV001',
      teacherEmail: 'linh.lam@khongtunhi.com',
      teacherName: 'Cô Lâm Linh',
      questionId: 'FQ-DEMO-1',
      answerId: 'FA-DEMO-1',
      eventType: 'video_attached',
      eventTypeLabel: 'Video hướng dẫn giải đáp',
      pointsDelta: 5,
      reason: 'Video hướng dẫn giải đáp bài học (Bài 3: Thanh điệu)',
      monthKey: safeMonth,
      createdAt: `${safeMonth}-18T07:55:00.000Z`,
    },
    {
      eventId: 'demo-ev-3',
      teacherId: 'GV002',
      teacherEmail: 'thuyanh@khongtunhi.com',
      teacherName: 'Cô Thùy Anh',
      questionId: 'FQ-DEMO-2',
      answerId: 'FA-DEMO-2',
      eventType: 'audio_attached',
      eventTypeLabel: 'Ghi âm đọc mẫu phát âm',
      pointsDelta: 2,
      reason: 'Ghi âm đọc mẫu phát âm (Bài 5: Chào hỏi)',
      monthKey: safeMonth,
      createdAt: `${safeMonth}-17T10:20:00.000Z`,
    },
  ];

  return {
    ok: true,
    periodType,
    month: safeMonth,
    periodLabel:
      periodType === 'week'
        ? 'Tuần này'
        : `Tháng ${safeMonth.slice(5)}/${safeMonth.slice(0, 4)}`,
    periodLock: {
      monthKey: safeMonth,
      status: 'open',
      locked: false,
    },
    openQuestionsCount: 2,
    totalQuestionsCount: 14,
    slaOverview: {
      totalVisibleQuestions: 14,
      openUnclaimedCount: 2,
      claimedInProgressCount: 1,
      warn2hCount: 1,
      overdue12hCount: 1,
      answeredCount: 11,
      resolvedCount: 8,
      avgResponseMinutes: 41,
    },
    leaderboard,
    eventDetails,
  };
}

function buildDemoQuestions(month: string): KtnForumQuestion[] {
  const safeMonth = /^\d{4}-\d{2}$/.test(month)
    ? month
    : getHoChiMinhCalendarDateString(getServerNowMs()).slice(0, 7);
  return [
    normalizeForumQuestionRecord({
      id: 'FQ-DEMO-WAIT-1',
      course_id: '6adadba969897b0002482ca5',
      course_title: 'HSK 1 Tiêu Chuẩn',
      unit_id: 'unit-2',
      lesson_num: 2,
      lesson_title_snapshot: 'Bài 2: Biến điệu thanh 3',
      student_id: 'HS01',
      student_name: 'Bé Hoàng Ngân',
      title: 'Khi nào đọc nửa thanh 3 và khi nào đọc thành thanh 2 ạ?',
      content: 'Ở đoạn 03:15 thầy đọc rất nhanh, em chưa phân biệt rõ hai trường hợp này.',
      video_timestamp_seconds: 195,
      status: 'open',
      slaStatus: 'overdue_12h',
      answer_count: 0,
      created_at: `${safeMonth}-18T01:00:00.000Z`,
      answers: [],
    }),
    normalizeForumQuestionRecord({
      id: 'FQ-DEMO-ANS-1',
      course_id: '6adadba969897b0002482ca5',
      course_title: 'HSK 1 Tiêu Chuẩn',
      unit_id: 'unit-3',
      lesson_num: 3,
      lesson_title_snapshot: 'Bài 3: Thanh điệu cơ bản',
      student_id: 'HS02',
      student_name: 'Bé Minh Quân',
      title: 'Cách đọc âm bật hơi p, t, k chuẩn người bản xứ',
      content: 'Em thử đặt tờ giấy trước miệng nhưng âm t vẫn chưa bật rõ ạ.',
      status: 'resolved',
      answer_count: 1,
      accepted_answer_id: 'FA-DEMO-1',
      created_at: `${safeMonth}-17T06:00:00.000Z`,
      answers: [
        {
          id: 'FA-DEMO-1',
          question_id: 'FQ-DEMO-ANS-1',
          author_name: 'Cô Lâm Linh',
          author_email: 'linh.lam@khongtunhi.com',
          author_role: 'teacher',
          content: 'Em xem video hướng dẫn đặt đầu lưỡi chạm nhẹ lợi trên rồi bật hơi dứt khoát nhé!',
          video_url: 'https://d21acfi38wn3iy.cloudfront.net/demo/guide.mp4',
          video_verified: true,
          is_accepted: true,
          helpful_count: 3,
          created_at: `${safeMonth}-17T06:28:00.000Z`,
        },
      ],
    }),
  ];
}

export const TeacherForumCompetitionPanel: React.FC<TeacherForumCompetitionPanelProps> = ({
  isDemoMode,
  isOpsManager = false,
  initialTeacherEmail,
  onOpenTeacherDrawer,
}) => {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const defaultMonth = useMemo(
    () => getHoChiMinhCalendarDateString(getServerNowMs()).slice(0, 7),
    []
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [periodType, setPeriodType] = useState<'month' | 'week'>('month');
  const [subView, setSubView] = useState<'leaderboard' | 'moderation' | 'events'>('leaderboard');
  useEffect(() => {
    if (isOpsManager && subView === 'moderation') {
      setSubView('leaderboard');
    }
  }, [isOpsManager, subView]);
  const effectiveSubView = isOpsManager && subView === 'moderation' ? 'leaderboard' : subView;
  const [searchText, setSearchText] = useState<string>(initialTeacherEmail || '');
  const [moderationFilter, setModerationFilter] = useState<'all' | 'unanswered' | 'overdue' | 'claimed' | 'answered' | 'hidden'>('all');

  // Modals: Lock/Unlock period, Adjust points, Teacher event detail
  const [lockModalMode, setLockModalMode] = useState<'lock' | 'unlock' | null>(null);
  const [lockNoteInput, setLockNoteInput] = useState<string>('');
  const [notifyTopTeachers, setNotifyTopTeachers] = useState<boolean>(true);
  const [unlockReasonInput, setUnlockReasonInput] = useState<string>('');

  const [adjustTarget, setAdjustTarget] = useState<KtnForumLeaderboardEntry | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<string>('5');
  const [adjustReason, setAdjustReason] = useState<string>('');

  const [detailTeacher, setDetailTeacher] = useState<KtnForumLeaderboardEntry | null>(null);

  const reportQuery = useQuery<KtnForumLeaderboardResponse>({
    queryKey: ['ktn-admin-forum-competition', selectedMonth, periodType, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return buildDemoCompetitionReport(selectedMonth, periodType);
      }
      return ktnApi.getForumLeaderboard({ month: selectedMonth, period: periodType });
    },
  });

  const questionsQuery = useQuery({
    queryKey: ['ktn-admin-forum-moderation-questions', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          questions: buildDemoQuestions(selectedMonth),
        };
      }
      return ktnApi.getForumQuestions({ status: 'all', includeHidden: true, limit: 300 });
    },
    enabled: !isOpsManager && (effectiveSubView === 'moderation' || isDemoMode),
  });

  const emptyReport = useMemo<KtnForumLeaderboardResponse>(
    () => ({
      ok: true,
      periodType,
      month: selectedMonth,
      periodLabel: selectedMonth,
      periodLock: { monthKey: selectedMonth, status: 'open', locked: false },
      openQuestionsCount: 0,
      totalQuestionsCount: 0,
      slaOverview: {
        totalVisibleQuestions: 0,
        openUnclaimedCount: 0,
        claimedInProgressCount: 0,
        warn2hCount: 0,
        overdue12hCount: 0,
        answeredCount: 0,
        resolvedCount: 0,
        avgResponseMinutes: null,
      },
      leaderboard: [],
      eventDetails: [],
    }),
    [selectedMonth, periodType]
  );

  const report =
    reportQuery.data ||
    (isDemoMode ? buildDemoCompetitionReport(selectedMonth, periodType) : emptyReport);
  const canExportLiveOrDemo = isDemoMode || (Boolean(reportQuery.data) && !reportQuery.isError);
  const isPeriodLocked = Boolean(periodType === 'month' && report.periodLock?.locked);
  const allLeaderboard = Array.isArray(report.leaderboard) ? report.leaderboard : [];
  const allEvents = Array.isArray(report.eventDetails) ? report.eventDetails : [];

  const filteredLeaderboard = useMemo(() => {
    const kw = normalizeViSearchText(searchText);
    if (!kw) return allLeaderboard;
    return allLeaderboard.filter((row) =>
      normalizeViSearchText(`${row.teacherName} ${row.teacherEmail} ${row.teacherCode || ''}`).includes(kw)
    );
  }, [allLeaderboard, searchText]);

  const filteredEvents = useMemo(() => {
    const kw = normalizeViSearchText(searchText);
    if (!kw) return allEvents;
    return allEvents.filter((ev) =>
      normalizeViSearchText(
        `${ev.teacherName} ${ev.teacherEmail} ${ev.eventTypeLabel} ${ev.reason}`
      ).includes(kw)
    );
  }, [allEvents, searchText]);

  const top3Leaders = useMemo(
    () =>
      allLeaderboard
        .filter((row) => (Number(row.periodPoints ?? row.monthlyPoints ?? 0) || 0) > 0)
        .slice(0, 3),
    [allLeaderboard]
  );

  const moderationQuestions = useMemo(() => {
    const rawList = (questionsQuery.data?.questions || []).map((q) =>
      normalizeForumQuestionRecord(q as unknown as Record<string, unknown>)
    );
    const kw = normalizeViSearchText(searchText);
    return rawList.filter((q) => {
      if (moderationFilter === 'unanswered') {
        if ((q.answer_count || q.answers?.length || 0) > 0 || q.status === 'answered' || q.status === 'resolved' || q.status === 'hidden') {
          return false;
        }
      } else if (moderationFilter === 'overdue') {
        if (q.slaStatus !== 'warn_2h' && q.slaStatus !== 'overdue_12h') return false;
      } else if (moderationFilter === 'claimed') {
        if (q.status !== 'claimed') return false;
      } else if (moderationFilter === 'answered') {
        if (q.status !== 'answered' && q.status !== 'resolved') return false;
      } else if (moderationFilter === 'hidden') {
        if (q.status !== 'hidden') return false;
      }
      if (kw) {
        const hay = normalizeViSearchText(
          `${q.title} ${q.content} ${q.student_name} ${q.lesson_title_snapshot} ${q.claimed_by_teacher_name || ''}`
        );
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [questionsQuery.data?.questions, moderationFilter, searchText]);

  const lockMutation = useMutation({
    mutationFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          message:
            lockModalMode === 'lock'
              ? `Đã chốt sổ thi đua tháng ${selectedMonth}.`
              : `Đã mở khóa sổ thi đua tháng ${selectedMonth}.`,
        };
      }
      return ktnApi.lockForumCompetitionPeriod({
        month: selectedMonth,
        action: lockModalMode === 'unlock' ? 'unlock' : 'lock',
        lockNote: lockNoteInput.trim(),
        reason: unlockReasonInput.trim(),
        notifyTopTeachers,
      });
    },
    onSuccess: (res) => {
      setLockModalMode(null);
      setLockNoteInput('');
      setUnlockReasonInput('');
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-forum-leaderboard'] });
      addToast({
        title: res.message || tr('Đã cập nhật trạng thái sổ thi đua', 'Competition period updated'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể cập nhật sổ thi đua', 'Failed to update competition period'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const adjustMutation = useMutation({
    mutationFn: async () => {
      if (!adjustTarget) throw new Error('Thiếu thông tin giáo viên');
      const delta = Math.round(Number(adjustDelta));
      if (!Number.isFinite(delta) || delta === 0 || !adjustReason.trim()) {
        throw new Error(tr('Vui lòng nhập số điểm khác 0 và lý do rõ ràng.', 'Enter non-zero points and reason.'));
      }
      if (isDemoMode) {
        return {
          ok: true,
          message: `Đã điều chỉnh ${delta > 0 ? '+' : ''}${delta} điểm cho ${adjustTarget.teacherName}.`,
        };
      }
      return ktnApi.adjustTeacherForumPoints({
        teacherEmail: adjustTarget.teacherEmail,
        teacherId: adjustTarget.teacherId,
        pointsDelta: delta,
        reason: adjustReason.trim(),
        month: selectedMonth,
      });
    },
    onSuccess: (res) => {
      setAdjustTarget(null);
      setAdjustReason('');
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-forum-leaderboard'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-detail'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
      addToast({
        title: res.message || tr('Đã cập nhật điểm thi đua', 'Points updated'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể điều chỉnh điểm', 'Point adjustment failed'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const moderateMutation = useMutation({
    mutationFn: async (payload: {
      targetType: 'question' | 'answer';
      targetId: string;
      action: 'resolve' | 'reopen' | 'hide' | 'unhide' | 'release_claim';
      reason?: string;
    }) => {
      if (isDemoMode) {
        return { ok: true, revokedPoints: payload.targetType === 'answer' && payload.action === 'hide' ? 5 : 0 };
      }
      return ktnApi.moderateForumItem(payload);
    },
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-moderation-questions'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-forum-leaderboard'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-detail'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
      const revoked = Number(res?.revokedPoints || 0);
      addToast({
        title:
          vars.action === 'release_claim'
            ? tr('Đã nhả câu hỏi về hàng chờ chung', 'Claim released to queue')
            : vars.targetType === 'answer' && vars.action === 'hide' && revoked > 0
            ? tr(`Đã ẩn câu trả lời & thu hồi ${revoked} điểm`, `Hidden reply & revoked ${revoked} pts`)
            : tr('Đã cập nhật trạng thái kiểm duyệt', 'Moderation updated'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể thao tác kiểm duyệt', 'Moderation failed'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const sla = report.slaOverview;
  const totalPeriodPoints = allLeaderboard.reduce(
    (sum, r) => sum + (Number(r.periodPoints ?? r.monthlyPoints ?? 0) || 0),
    0
  );
  const resolvedPct =
    sla && sla.totalVisibleQuestions > 0
      ? Math.round((sla.resolvedCount / sla.totalVisibleQuestions) * 100)
      : 0;

  return (
    <div data-testid="admin-forum-competition-panel" className="min-w-0 space-y-3 sm:space-y-4">
      {/* Controls & Export Toolbar */}
      <div className="min-w-0 rounded-2xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4">
        <div className="flex min-w-0 flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Trophy className="h-4 w-4 shrink-0 text-amber-600" />
              <h2 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
                {tr('Thi đua Hỏi đáp', 'Q&A Competition')}
              </h2>
              {isPeriodLocked && (
                <span
                  data-testid="admin-competition-locked-badge"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-900"
                >
                  <Lock className="h-3 w-3" />
                  {tr('Đã chốt sổ', 'Locked')}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-stone-500">
              {tr(
                'Giờ VN · Xét thưởng chuyên môn, không quy đổi lương',
                'VN time · Academic bonus recognition only'
              )}
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {/* Row 1: Period switch + Month picker + Icon-only Refresh */}
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <div className="inline-flex shrink-0 rounded-xl border border-stone-200 bg-stone-50 p-0.5 text-xs font-bold">
                <button
                  type="button"
                  data-testid="admin-competition-period-month"
                  onClick={() => setPeriodType('month')}
                  className={`min-h-[36px] rounded-lg px-2.5 py-1 transition-colors ${
                    periodType === 'month' ? 'bg-red-800 text-white' : 'text-stone-700 hover:bg-white'
                  }`}
                >
                  {tr('Tháng', 'Month')}
                </button>
                <button
                  type="button"
                  data-testid="admin-competition-period-week"
                  onClick={() => setPeriodType('week')}
                  className={`min-h-[36px] rounded-lg px-2.5 py-1 transition-colors ${
                    periodType === 'week' ? 'bg-red-800 text-white' : 'text-stone-700 hover:bg-white'
                  }`}
                >
                  {tr('Tuần', 'Week')}
                </button>
              </div>

              {periodType === 'month' && (
                <input
                  type="month"
                  aria-label={tr('Chọn tháng thi đua', 'Select competition month')}
                  data-testid="admin-competition-month-input"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="min-h-[40px] w-full min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-2 py-1 text-[11px] font-bold text-stone-900 sm:w-36 sm:flex-none sm:px-2.5 sm:text-xs"
                />
              )}

              <button
                type="button"
                onClick={() => {
                  void reportQuery.refetch();
                  void questionsQuery.refetch();
                }}
                aria-label={tr('Làm mới số liệu', 'Refresh')}
                title={tr('Làm mới số liệu', 'Refresh')}
                className="inline-flex h-10 min-h-[40px] w-10 min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
              >
                <RefreshCw className={`h-4 w-4 ${reportQuery.isFetching ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Row 2: Export Excel + Finalize Month */}
            <div
              className={`grid gap-2 sm:flex sm:items-center ${
                !isOpsManager && periodType === 'month' ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              <button
                type="button"
                data-testid="admin-competition-export-excel-btn"
                disabled={!canExportLiveOrDemo || reportQuery.isLoading}
                onClick={() =>
                  downloadForumCompetitionXlsx(report, {
                    filteredLeaderboard,
                    filteredEvents,
                  })
                }
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{tr('Xuất Excel', 'Export Excel')}</span>
              </button>

              {!isOpsManager && periodType === 'month' && (
                <button
                  type="button"
                  data-testid="admin-competition-lock-toggle-btn"
                  onClick={() => setLockModalMode(isPeriodLocked ? 'unlock' : 'lock')}
                  className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-2xs ${
                    isPeriodLocked
                      ? 'bg-stone-700 hover:bg-stone-800'
                      : 'bg-red-800 hover:bg-red-900'
                  }`}
                >
                  {isPeriodLocked ? (
                    <Unlock className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {isPeriodLocked
                      ? tr('Mở khóa sổ', 'Unlock')
                      : tr('Chốt sổ tháng', 'Finalize')}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Live Loading / Error Banner (never show demo data on live error) */}
        {!isDemoMode && reportQuery.isLoading && !reportQuery.data && (
          <div
            data-testid="admin-competition-loading"
            className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-600"
          >
            {tr('Đang tải số liệu thi đua thực tế...', 'Loading live competition data...')}
          </div>
        )}
        {!isDemoMode && reportQuery.isError && (
          <div
            data-testid="admin-competition-error"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
          >
            <span>
              {tr(
                'Không tải được bảng thi đua Hỏi đáp từ hệ thống.',
                'Failed to load Q&A competition report.'
              )}
            </span>
            <button
              type="button"
              onClick={() => void reportQuery.refetch()}
              className="min-h-[36px] rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
            >
              {tr('Thử lại', 'Retry')}
            </button>
          </div>
        )}

        {/* Locked Snapshot Notice */}
        {isPeriodLocked && report.periodLock && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
            <div className="min-w-0">
              <span className="font-bold">
                {tr(
                  `Tháng ${selectedMonth} đã chốt bởi ${report.periodLock.lockedByName || report.periodLock.lockedByEmail || 'Quản lý'}`,
                  `Month ${selectedMonth} locked by ${report.periodLock.lockedByName || 'Manager'}`
                )}
              </span>
              {report.periodLock.lockedAt && (
                <span className="ml-1.5 text-[11px] text-emerald-800">
                  · {formatVnDateTime(report.periodLock.lockedAt, 'vi')}
                </span>
              )}
              {report.periodLock.lockNote && (
                <p className="mt-0.5 truncate text-[11px] text-emerald-900">
                  {tr('Ghi chú:', 'Note:')} {report.periodLock.lockNote}
                </p>
              )}
            </div>
          </div>
        )}

        {/* 4 Unified White Editorial Metric Cards */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4">
          <div className="min-w-0 rounded-xl border border-stone-200 border-t-2 border-t-amber-500 bg-white p-2.5 shadow-2xs sm:p-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-bold text-stone-600">
                {tr('Chờ trả lời', 'Awaiting')}
              </span>
              <MessageSquare className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            </div>
            <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-stone-900 sm:text-2xl">
              {sla?.openUnclaimedCount ?? report.openQuestionsCount ?? 0}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-stone-500">
              {tr(
                `${sla?.warn2hCount ?? 0} chờ >2h · ${sla?.overdue12hCount ?? 0} tồn >12h`,
                `${sla?.warn2hCount ?? 0} >2h · ${sla?.overdue12hCount ?? 0} >12h`
              )}
            </p>
          </div>

          <div className="min-w-0 rounded-xl border border-stone-200 border-t-2 border-t-emerald-600 bg-white p-2.5 shadow-2xs sm:p-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-bold text-stone-600">
                {tr('Hiểu bài', 'Resolved')}
              </span>
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            </div>
            <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-stone-900 sm:text-2xl">
              {resolvedPct}%
            </p>
            <p className="mt-0.5 truncate text-[11px] text-stone-500">
              {tr(
                `${sla?.resolvedCount ?? 0}/${sla?.totalVisibleQuestions ?? 0} câu hiểu bài`,
                `${sla?.resolvedCount ?? 0}/${sla?.totalVisibleQuestions ?? 0} understood`
              )}
            </p>
          </div>

          <div className="min-w-0 rounded-xl border border-stone-200 border-t-2 border-t-sky-600 bg-white p-2.5 shadow-2xs sm:p-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-bold text-stone-600">
                {tr('Phản hồi TB', 'Avg Reply')}
              </span>
              <Clock className="h-3.5 w-3.5 shrink-0 text-sky-700" />
            </div>
            <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-stone-900 sm:text-2xl">
              {typeof sla?.avgResponseMinutes === 'number'
                ? tr(`${sla.avgResponseMinutes} phút`, `${sla.avgResponseMinutes}m`)
                : '—'}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-stone-500">
              {tr('Giờ làm 08:00–22:00', '08:00–22:00 VN')}
            </p>
          </div>

          <div className="min-w-0 rounded-xl border border-stone-200 border-t-2 border-t-red-800 bg-white p-2.5 shadow-2xs sm:p-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-bold text-stone-600">
                {tr('Tổng điểm', 'Total Pts')}
              </span>
              <Trophy className="h-3.5 w-3.5 shrink-0 text-red-800" />
            </div>
            <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-stone-900 sm:text-2xl">
              {totalPeriodPoints}
              <span className="ml-1 text-xs font-bold text-stone-500">{tr('điểm', 'pts')}</span>
            </p>
            <p className="mt-0.5 truncate text-[11px] text-stone-500">
              {top3Leaders[0]
                ? `#1 ${formatShortPersonName(top3Leaders[0].teacherName) || top3Leaders[0].teacherName}`
                : tr('Chưa có điểm', 'No points yet')}
            </p>
          </div>
        </div>

        {/* Compact Top 3 Strip */}
        {top3Leaders.length > 0 && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0">
            {top3Leaders.map((leader, idx) => (
              <div
                key={leader.teacherId || leader.teacherEmail || idx}
                className="flex min-w-[216px] shrink-0 items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white p-2.5 shadow-2xs sm:min-w-0"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold tabular-nums ${
                      idx === 0
                        ? 'bg-amber-400 text-stone-950'
                        : idx === 1
                        ? 'bg-stone-200 text-stone-800'
                        : 'bg-amber-700 text-white'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-stone-900">
                      {leader.teacherName}
                    </p>
                    <p className="truncate text-[10.5px] text-stone-500">
                      {leader.answersCount} {tr('trả lời', 'replies')} · {leader.acceptedAnswersCount}{' '}
                      {tr('hiểu bài', 'accepted')}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-red-800 px-2 py-1 font-display text-xs font-extrabold tabular-nums text-white">
                  {leader.periodPoints ?? leader.monthlyPoints}đ
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sub-Views + Search Bar */}
      <div className="min-w-0 rounded-2xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4">
        <div className="flex min-w-0 flex-col gap-2.5 border-b border-stone-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-0.5 sm:pb-0">
            {(
              [
                {
                  id: 'leaderboard',
                  label: tr(`Xếp hạng (${filteredLeaderboard.length})`, `Board (${filteredLeaderboard.length})`),
                  icon: Trophy,
                },
                ...(!isOpsManager
                  ? [
                      {
                        id: 'moderation' as const,
                        label: tr('Duyệt bài', 'Moderate'),
                        icon: ShieldCheck,
                      },
                    ]
                  : []),
                {
                  id: 'events',
                  label: tr(`Nhật ký (${filteredEvents.length})`, `Log (${filteredEvents.length})`),
                  icon: History,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`admin-competition-view-${tab.id}`}
                  onClick={() => setSubView(tab.id)}
                  className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11.5px] font-bold transition-colors sm:gap-1.5 sm:px-3 sm:text-xs ${
                    effectiveSubView === tab.id
                      ? 'bg-red-800 text-white shadow-2xs'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full min-w-0 sm:w-64 sm:shrink-0">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={tr('Tìm giáo viên, câu hỏi, lý do...', 'Search teacher, question, reason...')}
              className="min-h-[38px] w-full min-w-0 rounded-xl border border-stone-200 bg-stone-50 py-1.5 pr-8 pl-8 text-xs text-stone-900 focus:border-red-800 focus:bg-white focus:outline-none"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label={tr('Xóa tìm kiếm', 'Clear search')}
                className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* SUB-VIEW 1: LEADERBOARD */}
        {effectiveSubView === 'leaderboard' && (
          <div className="mt-3">
            {reportQuery.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-stone-500">
                <Loader2 className="h-4 w-4 animate-spin text-red-800" />
                <span>{tr('Đang tải bảng xếp hạng...', 'Loading leaderboard...')}</span>
              </div>
            ) : filteredLeaderboard.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 py-8 text-center text-xs text-stone-500">
                {tr('Không tìm thấy giáo viên phù hợp.', 'No matching teachers.')}
              </p>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50 text-[11px] font-bold text-stone-600">
                        <th className="px-2.5 py-2">#</th>
                        <th className="px-2.5 py-2">{tr('Giáo viên', 'Teacher')}</th>
                        <th className="px-2.5 py-2 text-right">{tr('Điểm kỳ', 'Period Pts')}</th>
                        <th className="px-2.5 py-2 text-right">{tr('Trả lời', 'Replies')}</th>
                        <th className="px-2.5 py-2 text-right">{tr('Nhanh <2h', 'Fast <2h')}</th>
                        <th className="px-2.5 py-2 text-right">{tr('Video / Âm', 'Vid / Aud')}</th>
                        <th className="px-2.5 py-2 text-right">{tr('Hiểu bài', 'Accepted')}</th>
                        <th className="px-2.5 py-2 text-right">{tr('Hữu ích', 'Helpful')}</th>
                        <th className="px-2.5 py-2 text-right">{tr('TB phản hồi', 'Avg Reply')}</th>
                        <th className="px-2.5 py-2">{tr('Danh hiệu', 'Badges')}</th>
                        <th className="px-2.5 py-2 text-right">{tr('Thao tác', 'Actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {filteredLeaderboard.map((row, idx) => (
                        <tr key={row.teacherId || row.teacherEmail || idx} className="hover:bg-stone-50/70">
                          <td className="px-2.5 py-2.5 font-extrabold tabular-nums text-stone-800">
                            #{row.rank || idx + 1}
                          </td>
                          <td className="px-2.5 py-2.5">
                            <button
                              type="button"
                              onClick={() => onOpenTeacherDrawer?.(row.teacherEmail)}
                              className="text-left font-bold text-stone-900 hover:text-red-800 hover:underline"
                            >
                              {row.teacherName}
                            </button>
                            <p className="text-[11px] text-stone-500">
                              {row.teacherCode ? `${row.teacherCode} · ` : ''}
                              {row.teacherEmail}
                            </p>
                          </td>
                          <td className="px-2.5 py-2.5 text-right">
                            <span className="rounded-lg bg-red-50 px-2 py-0.5 font-display font-extrabold tabular-nums text-red-900">
                              {row.periodPoints ?? row.monthlyPoints ?? 0}
                            </span>
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-stone-800">
                            {row.answersCount}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-sky-800">
                            {row.fastResponsesCount || 0}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-stone-800">
                            {row.videoGuidesCount}/{row.audioGuidesCount || 0}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-bold tabular-nums text-emerald-700">
                            {row.acceptedAnswersCount}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-amber-800">
                            {row.helpfulVotesCount}
                          </td>
                          <td className="px-2.5 py-2.5 text-right tabular-nums text-stone-600">
                            {typeof row.avgResponseMinutes === 'number'
                              ? `${row.avgResponseMinutes}p`
                              : '—'}
                          </td>
                          <td className="px-2.5 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              {(row.badges || []).slice(0, 2).map((b) => (
                                <span
                                  key={b.id}
                                  className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950"
                                >
                                  {b.label}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-2.5 py-2.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setDetailTeacher(row)}
                                className="min-h-[36px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                              >
                                {tr('Chi tiết', 'Details')}
                              </button>
                              {!isOpsManager && (
                                <button
                                  type="button"
                                  disabled={isPeriodLocked}
                                  onClick={() => {
                                    setAdjustTarget(row);
                                    setAdjustDelta('5');
                                    setAdjustReason('');
                                  }}
                                  className="min-h-[36px] rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-900 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  {tr('Điều chỉnh', 'Adjust')}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards (320px + 390px friendly, nesting <= 2) */}
                <div className="space-y-2.5 md:hidden">
                  {filteredLeaderboard.map((row, idx) => (
                    <div
                      key={row.teacherId || row.teacherEmail || idx}
                      className="min-w-0 rounded-xl border border-stone-200 bg-white p-3 text-xs shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onOpenTeacherDrawer?.(row.teacherEmail)}
                            className="truncate text-left font-extrabold text-stone-900 hover:text-red-800"
                          >
                            #{row.rank || idx + 1} · {row.teacherName}
                          </button>
                          <p className="truncate text-[11px] text-stone-500">{row.teacherEmail}</p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-red-800 px-2.5 py-1 font-display font-extrabold tabular-nums text-white">
                          {row.periodPoints ?? row.monthlyPoints ?? 0}đ
                        </span>
                      </div>

                      <div className="mt-2.5 grid grid-cols-3 gap-2 border-y border-stone-100 py-2 text-center text-[11px]">
                        <div className="min-w-0">
                          <span className="block truncate text-stone-500">{tr('Trả lời', 'Replies')}</span>
                          <p className="font-bold tabular-nums text-stone-900">{row.answersCount}</p>
                        </div>
                        <div className="min-w-0">
                          <span className="block truncate text-stone-500">{tr('Nhanh <2h', 'Fast')}</span>
                          <p className="font-bold tabular-nums text-sky-800">{row.fastResponsesCount || 0}</p>
                        </div>
                        <div className="min-w-0">
                          <span className="block truncate text-stone-500">{tr('Hiểu bài', 'Accepted')}</span>
                          <p className="font-bold tabular-nums text-emerald-700">{row.acceptedAnswersCount}</p>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap gap-1">
                          {(row.badges || []).slice(0, 2).map((b) => (
                            <span
                              key={b.id}
                              className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950"
                            >
                              {b.label}
                            </span>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailTeacher(row)}
                            className="min-h-[36px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-[11px] font-bold text-stone-700 hover:bg-stone-50"
                          >
                            {tr('Chi tiết', 'Details')}
                          </button>
                          {!isOpsManager && (
                            <button
                              type="button"
                              disabled={isPeriodLocked}
                              onClick={() => {
                                setAdjustTarget(row);
                                setAdjustDelta('5');
                                setAdjustReason('');
                              }}
                              className="min-h-[36px] rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-900 hover:bg-red-100 disabled:opacity-40"
                            >
                              {tr('Điều chỉnh', 'Adjust')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* SUB-VIEW 2: MODERATION */}
        {!isOpsManager && effectiveSubView === 'moderation' && (
          <div className="mt-3 space-y-3">
            <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-1">
              {(
                [
                  { id: 'all', label: tr('Tất cả', 'All') },
                  { id: 'unanswered', label: tr('Chờ trả lời', 'Unanswered') },
                  { id: 'overdue', label: tr('Quá hạn', 'Overdue') },
                  { id: 'claimed', label: tr('Đã nhận', 'Claimed') },
                  { id: 'answered', label: tr('Đã đáp', 'Answered') },
                  { id: 'hidden', label: tr('Đã ẩn', 'Hidden') },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setModerationFilter(f.id)}
                  className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                    moderationFilter === f.id
                      ? 'bg-amber-600 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {questionsQuery.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-stone-500">
                <Loader2 className="h-4 w-4 animate-spin text-red-800" />
                <span>{tr('Đang tải câu hỏi...', 'Loading questions...')}</span>
              </div>
            ) : moderationQuestions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 py-8 text-center text-xs text-stone-500">
                {tr('Không có câu hỏi nào.', 'No questions match.')}
              </p>
            ) : (
              <div className="space-y-2.5">
                {moderationQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="min-w-0 space-y-2 rounded-xl border border-stone-200 bg-white p-3 text-xs shadow-2xs"
                  >
                    {/* Tier 1: Status & Lesson Badges */}
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="max-w-full truncate rounded bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-800">
                        {q.lesson_title_snapshot}
                      </span>
                      {(q.entry_type === 'homework_submission' || Boolean(q.homework_id)) && (
                        <span className="inline-flex items-center rounded bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-900 ring-1 ring-red-200/80">
                          {q.homework_score !== null && q.homework_score !== undefined
                            ? tr(`Bài tập · ${q.homework_score}/10`, `HW · ${q.homework_score}/10`)
                            : tr('Bài tập đã nộp', 'Homework')}
                        </span>
                      )}
                      {q.slaStatus === 'overdue_12h' && (
                        <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                          <Flame className="h-3 w-3" />
                          {tr('Tồn >12h', 'Overdue >12h')}
                        </span>
                      )}
                      {q.slaStatus === 'warn_2h' && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          <Clock className="h-3 w-3" />
                          {tr('Chờ >2h', 'Waiting >2h')}
                        </span>
                      )}
                      {q.status === 'claimed' && (
                        <span className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                          <UserCheck className="h-3 w-3" />
                          {q.claimed_by_teacher_name || q.claimed_by_email}
                          {q.claimRemainingMinutes ? ` (${q.claimRemainingMinutes}p)` : ''}
                        </span>
                      )}
                      {q.status === 'resolved' && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                          <CheckCircle2 className="h-3 w-3" />
                          {tr('Đã đóng', 'Closed')}
                        </span>
                      )}
                      {q.status === 'hidden' && (
                        <span className="rounded bg-stone-800 px-2 py-0.5 text-[10px] font-bold text-white">
                          {tr('Đã ẩn', 'Hidden')}
                        </span>
                      )}
                    </div>

                    {/* Tier 2: Question Content */}
                    <div className="min-w-0">
                      <p className="break-words font-bold text-stone-900">{q.title}</p>
                      <p className="mt-0.5 break-words text-stone-600">{q.content}</p>
                      <p className="mt-1 text-[11px] text-stone-500">
                        {q.student_name} · {q.created_at ? formatVnDateTime(q.created_at, 'vi') : ''}
                      </p>
                    </div>

                    {/* Tier 3: Action Bar */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/learning?courseId=${encodeURIComponent(q.course_id)}&lesson=${encodeURIComponent(
                              String(q.lesson_num || 1)
                            )}&unitId=${encodeURIComponent(q.unit_id || '')}&tab=forum&questionId=${encodeURIComponent(
                              q.id
                            )}`
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span>{tr('Chi tiết', 'Details')}</span>
                      </button>

                      {q.status === 'resolved' ? (
                        <button
                          type="button"
                          disabled={moderateMutation.isPending}
                          onClick={() =>
                            moderateMutation.mutate({
                              targetType: 'question',
                              targetId: q.id,
                              action: 'reopen',
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                        >
                          <RotateCcw className="h-3 w-3 shrink-0" />
                          <span>{tr('Mở lại', 'Reopen')}</span>
                        </button>
                      ) : q.status !== 'hidden' ? (
                        <button
                          type="button"
                          disabled={moderateMutation.isPending}
                          onClick={() =>
                            moderateMutation.mutate({
                              targetType: 'question',
                              targetId: q.id,
                              action: 'resolve',
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                        >
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span>{tr('Đóng', 'Close')}</span>
                        </button>
                      ) : null}

                      {q.status === 'claimed' && (
                        <button
                          type="button"
                          disabled={moderateMutation.isPending}
                          onClick={() =>
                            moderateMutation.mutate({
                              targetType: 'question',
                              targetId: q.id,
                              action: 'release_claim',
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                        >
                          <RotateCcw className="h-3 w-3 shrink-0" />
                          <span>{tr('Nhả nhận', 'Release')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={moderateMutation.isPending}
                        onClick={() =>
                          moderateMutation.mutate({
                            targetType: 'question',
                            targetId: q.id,
                            action: q.status === 'hidden' ? 'unhide' : 'hide',
                          })
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                      >
                        <EyeOff className="h-3 w-3 shrink-0" />
                        <span>{q.status === 'hidden' ? tr('Mở lại', 'Unhide') : tr('Ẩn', 'Hide')}</span>
                      </button>
                    </div>

                    {Array.isArray(q.answers) && q.answers.length > 0 && (
                      <div className="space-y-1.5 border-t border-stone-100 pt-2">
                        {q.answers.map((ans) => (
                          <div
                            key={ans.id}
                            className="flex min-w-0 flex-col gap-2 rounded-lg border border-stone-200 bg-stone-50/50 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-stone-900">{ans.author_name}</span>
                                {ans.is_accepted && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                                    <CheckCircle2 className="h-3 w-3" />
                                    {tr('Hiểu bài', 'Accepted')}
                                  </span>
                                )}
                                {ans.video_url && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-900">
                                    <Video className="h-3 w-3" />
                                    Video
                                  </span>
                                )}
                                {ans.audio_url && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                    <Mic className="h-3 w-3" />
                                    {tr('Ghi âm', 'Audio')}
                                  </span>
                                )}
                                {ans.status === 'hidden' && (
                                  <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                    {tr('Đã ẩn', 'Hidden')}
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 break-words text-[11.5px] text-stone-700">{ans.content}</p>
                            </div>
                            <button
                              type="button"
                              disabled={moderateMutation.isPending}
                              onClick={() =>
                                moderateMutation.mutate({
                                  targetType: 'answer',
                                  targetId: ans.id,
                                  action: ans.status === 'hidden' ? 'unhide' : 'hide',
                                  reason: tr('Ẩn từ kiểm duyệt quản lý', 'Hidden by moderation'),
                                })
                              }
                              className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-900 hover:bg-rose-100"
                            >
                              {ans.status === 'hidden'
                                ? tr('Mở lại', 'Unhide')
                                : tr('Ẩn & trừ điểm', 'Hide & revoke')}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUB-VIEW 3: POINT EVENT LOG */}
        {effectiveSubView === 'events' && (
          <div className="mt-3">
            {filteredEvents.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 py-8 text-center text-xs text-stone-500">
                {tr('Chưa có sự kiện điểm trong kỳ này.', 'No point events in this period.')}
              </p>
            ) : (
              <div className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
                {filteredEvents.slice(0, 120).map((ev) => (
                  <div
                    key={ev.eventId}
                    className="flex min-w-0 items-start justify-between gap-2 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-stone-900">{ev.teacherName}</span>
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-stone-700">
                          {ev.eventTypeLabel}
                        </span>
                      </div>
                      <p className="break-words text-[11px] text-stone-600">{ev.reason}</p>
                      <p className="text-[10.5px] text-stone-400">
                        {ev.createdAt ? formatVnDateTime(ev.createdAt, 'vi') : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg px-2.5 py-1 font-display text-xs font-extrabold tabular-nums ${
                        ev.pointsDelta >= 0
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-rose-100 text-rose-900'
                      }`}
                    >
                      {ev.pointsDelta >= 0 ? `+${ev.pointsDelta}` : ev.pointsDelta}đ
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal: Lock / Unlock Competition Period */}
      {lockModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div
            data-testid="admin-competition-lock-modal"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:p-5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
              <h3 className="font-display text-sm font-extrabold text-stone-900">
                {lockModalMode === 'lock'
                  ? tr(`Chốt sổ tháng ${selectedMonth}`, `Finalize ${selectedMonth}`)
                  : tr(`Mở khóa tháng ${selectedMonth}`, `Unlock ${selectedMonth}`)}
              </h3>
              <button
                type="button"
                onClick={() => setLockModalMode(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {lockModalMode === 'lock' ? (
              <div className="mt-3 space-y-3 text-xs">
                <p className="text-stone-600">
                  {tr(
                    'Cố định bảng xếp hạng tháng này để xét thưởng chuyên môn.',
                    'Freeze this month leaderboard for bonus evaluation.'
                  )}
                </p>
                <div>
                  <label className="mb-1 block font-bold text-stone-800">
                    {tr('Ghi chú (tùy chọn)', 'Note (optional)')}
                  </label>
                  <input
                    type="text"
                    value={lockNoteInput}
                    onChange={(e) => setLockNoteInput(e.target.value)}
                    placeholder={tr('VD: Đã duyệt thưởng tháng...', 'e.g. Approved for bonus...')}
                    className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 font-semibold text-amber-950">
                  <input
                    type="checkbox"
                    checked={notifyTopTeachers}
                    onChange={(e) => setNotifyTopTeachers(e.target.checked)}
                    className="rounded border-amber-300 text-red-800"
                  />
                  <span>
                    {tr('Gửi thông báo chúc mừng Top 3', 'Notify Top 3 teachers')}
                  </span>
                </label>
              </div>
            ) : (
              <div className="mt-3 space-y-3 text-xs">
                <p className="text-stone-600">
                  {tr(
                    'Nhập lý do để mở khóa lại sổ thi đua tháng này.',
                    'Provide a reason to unlock this month.'
                  )}
                </p>
                <input
                  type="text"
                  value={unlockReasonInput}
                  onChange={(e) => setUnlockReasonInput(e.target.value)}
                  placeholder={tr('Lý do mở khóa (tối thiểu 3 ký tự)...', 'Reason (min 3 chars)...')}
                  className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <button
                type="button"
                onClick={() => setLockModalMode(null)}
                className="min-h-[40px] rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                data-testid="admin-competition-lock-confirm-btn"
                disabled={
                  lockMutation.isPending ||
                  (lockModalMode === 'unlock' && unlockReasonInput.trim().length < 3)
                }
                onClick={() => lockMutation.mutate()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-red-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
              >
                {lockMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {lockModalMode === 'lock'
                    ? tr('Chốt sổ', 'Finalize')
                    : tr('Mở khóa', 'Unlock')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Adjust Teacher Points */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:p-5">
            <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
              <h3 className="truncate font-display text-sm font-extrabold text-stone-900">
                {tr('Điều chỉnh điểm', 'Adjust Points')} · {adjustTarget.teacherName}
              </h3>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-3 text-xs">
              <p className="text-stone-600">
                {tr(
                  'Cộng hoặc trừ điểm trực tiếp và ghi vào nhật ký tháng.',
                  'Add or deduct points with a logged reason.'
                )}
              </p>
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Số điểm (+/-)', 'Points (+/-)')}
                </label>
                <input
                  type="number"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Lý do *', 'Reason *')}
                </label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder={tr('VD: Thưởng giải đáp hay / Thu hồi điểm...', 'e.g. Bonus / Revocation...')}
                  className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="min-h-[40px] rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={adjustMutation.isPending || !adjustReason.trim() || Number(adjustDelta) === 0}
                onClick={() => adjustMutation.mutate()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-red-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
              >
                {adjustMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{tr('Lưu điểm', 'Save')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Teacher Point Details */}
      {detailTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:p-5">
            <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
              <div className="min-w-0">
                <h3 className="truncate font-display text-sm font-extrabold text-stone-900">
                  {detailTeacher.teacherName}
                </h3>
                <p className="truncate text-[11px] tabular-nums text-stone-500">
                  {detailTeacher.teacherEmail} · {detailTeacher.periodPoints ?? detailTeacher.monthlyPoints ?? 0}{' '}
                  {tr('điểm', 'pts')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTeacher(null)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {allEvents
                .filter((ev) => ev.teacherEmail === detailTeacher.teacherEmail)
                .map((ev) => (
                  <div
                    key={ev.eventId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-stone-900">{ev.eventTypeLabel}</p>
                      <p className="break-words text-[11px] text-stone-600">{ev.reason}</p>
                      <p className="text-[10.5px] text-stone-400">
                        {ev.createdAt ? formatVnDateTime(ev.createdAt, 'vi') : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg px-2 py-0.5 font-display font-extrabold tabular-nums ${
                        ev.pointsDelta >= 0
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-rose-100 text-rose-900'
                      }`}
                    >
                      {ev.pointsDelta >= 0 ? `+${ev.pointsDelta}` : ev.pointsDelta}đ
                    </span>
                  </div>
                ))}
              {allEvents.filter((ev) => ev.teacherEmail === detailTeacher.teacherEmail).length === 0 && (
                <p className="py-6 text-center text-xs text-stone-500">
                  {tr('Chưa có lịch sử điểm trong kỳ này.', 'No events yet for this teacher.')}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

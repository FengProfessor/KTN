import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  MessageSquare,
  CheckCircle2,
  Clock,
  Search,
  Send,
  Video,
  Paperclip,
  Loader2,
  ExternalLink,
  UserCheck,
  X,
  PlayCircle,
  Trophy,
  Mic,
  Lock,
  Flame,
} from 'lucide-react';
import { ktnApi, resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
import { compressShortVideoIfNeeded } from '@/lib/mediaCompression';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { DEMO_COURSES } from '@/lib/demoData';
import {
  getCurrentLang,
  trStatic,
  translateCourseTitle,
  useI18n,
  type AppLanguage,
} from '@/i18n';
import { formatRelativeTime, formatShortPersonName } from '@/lib/utils';
import {
  VoiceRecorder,
  getAudioExtensionFromMime,
  normalizeAudioMimeType,
} from '@/features/chat/components/VoiceRecorder';
import {
  detectAttachmentKind,
  formatCompactCourseLabel,
  formatLessonGroupTitle,
  ForumCommentThread,
  ForumCompactMediaStrip,
  ForumEntryTypeBadge,
  ForumHomeworkSummaryRow,
  getCleanQuestionDisplay,
  parseHomeworkSummary,
} from '@/features/forum/forumThreadShared';
import {
  KtnCourse,
  KtnForumAnswer,
  KtnForumAttachment,
  KtnForumLeaderboardResponse,
  KtnForumQuestion,
} from '@/types/ktn.types';

export { detectAttachmentKind };

function formatTimestampBadge(seconds?: number | null): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  const s = Math.floor(seconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function normalizeForumAttachmentRecord(
  raw: any,
  idx = 0,
  lang: AppLanguage = getCurrentLang()
): KtnForumAttachment & {
  title: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  mediaType: string;
} {
  const url = String(raw?.url || raw?.fileUrl || '').trim();
  const name = String(
    raw?.name ||
      raw?.title ||
      raw?.fileName ||
      trStatic(`Đính kèm ${idx + 1}`, `Attachment ${idx + 1}`, lang)
  ).trim();
  const rawMime = String(raw?.fileType || raw?.mediaType || raw?.type || raw?.kind || '').trim();
  const kind = detectAttachmentKind(raw?.kind ? String(raw.kind) : rawMime, url);
  const fileType =
    rawMime && rawMime.includes('/')
      ? rawMime
      : kind === 'image'
      ? 'image/jpeg'
      : kind === 'audio'
      ? 'audio/mpeg'
      : kind === 'video'
      ? 'video/mp4'
      : 'application/octet-stream';

  return {
    id: String(raw?.id || `att-${idx}-${name}`),
    name,
    title: name,
    fileName: name,
    url,
    fileUrl: url,
    type: kind,
    kind,
    fileType,
    mediaType: fileType,
    size: Number(raw?.size || 0) || undefined,
  };
}

export function normalizeForumAnswerRecord(
  raw: any,
  fallbackQuestionId = '',
  lang: AppLanguage = getCurrentLang()
): KtnForumAnswer {
  const authorName = String(
    raw?.author_name ||
      raw?.authorName ||
      raw?.teacher_name ||
      raw?.teacherName ||
      raw?.author_email ||
      raw?.authorEmail ||
      raw?.teacher_email ||
      raw?.teacherEmail ||
      trStatic('Giáo viên KTN', 'KTN Teacher', lang)
  ).trim();
  const authorEmail = String(
    raw?.author_email || raw?.authorEmail || raw?.teacher_email || raw?.teacherEmail || ''
  ).trim();
  const authorRole = String(raw?.author_role || raw?.authorRole || 'teacher').trim();
  const rawAtts = Array.isArray(raw?.attachments)
    ? (raw.attachments as Array<Record<string, unknown>>)
    : [];
  const attachments = rawAtts
    .map((att, i) => normalizeForumAttachmentRecord(att, i, lang))
    .filter((att) => Boolean(att.url));

  const videoUrl = String(raw?.video_url || raw?.videoUrl || '').trim() || null;
  const audioUrl = String(raw?.audio_url || raw?.audioUrl || '').trim() || null;
  const isAccepted = Boolean(raw?.is_accepted ?? raw?.isAccepted);
  const helpfulCount = Number(raw?.helpful_count ?? raw?.helpfulCount ?? 0) || 0;
  const viewerHasVotedHelpful = Boolean(
    raw?.viewerHasVotedHelpful ?? raw?.hasVotedHelpful
  );
  const createdAt = String(
    raw?.created_at || raw?.createdAt || new Date().toISOString()
  );

  return {
    id: String(raw?.id || `ans-${Date.now()}`),
    question_id: String(raw?.question_id || raw?.questionId || fallbackQuestionId),
    author_email: authorEmail || undefined,
    author_name: authorName,
    author_role: authorRole,
    teacher_id: (raw?.teacher_id || raw?.teacherId || null) as string | null,
    teacher_email: authorEmail || null,
    teacher_name: authorName,
    teacher_title: String(
      raw?.teacher_title || raw?.teacherTitle || trStatic('Giáo viên hướng dẫn', 'Instructor', lang)
    ),
    content: String(raw?.content || ''),
    attachments,
    video_url: videoUrl,
    video_duration_seconds:
      Number(raw?.video_duration_seconds ?? raw?.videoDurationSeconds) || null,
    video_file_size: Number(raw?.video_file_size ?? raw?.videoSizeBytes) || null,
    video_verified: Boolean(raw?.video_verified ?? raw?.videoVerified ?? Boolean(videoUrl)),
    audio_url: audioUrl,
    audio_verified: Boolean(raw?.audio_verified ?? raw?.audioVerified ?? Boolean(audioUrl)),
    response_business_minutes:
      raw?.response_business_minutes !== undefined && raw?.response_business_minutes !== null
        ? Number(raw.response_business_minutes)
        : raw?.responseBusinessMinutes !== undefined && raw?.responseBusinessMinutes !== null
        ? Number(raw.responseBusinessMinutes)
        : null,
    is_accepted: isAccepted,
    helpful_count: helpfulCount,
    viewerHasVotedHelpful,
    homework_score:
      raw?.homework_score !== undefined && raw?.homework_score !== null && raw?.homework_score !== ''
        ? Number(raw.homework_score)
        : raw?.homeworkScore !== undefined && raw?.homeworkScore !== null && raw?.homeworkScore !== ''
        ? Number(raw.homeworkScore)
        : null,
    homework_status: (raw?.homework_status || raw?.homeworkStatus || null) as string | null,
    status: String(raw?.status || 'visible'),
    created_at: createdAt,
    updated_at: String(raw?.updated_at || raw?.updatedAt || createdAt),
  };
}

export function normalizeForumQuestionRecord(
  raw: any,
  lang: AppLanguage = getCurrentLang()
): KtnForumQuestion {
  const qId = String(raw?.id || `fq-${Date.now()}`);
  const courseId = String(raw?.course_id || raw?.courseId || '').trim();
  const unitId = String(raw?.unit_id || raw?.unitId || '').trim();
  const lessonNum =
    Number(raw?.lesson_num ?? raw?.lesson_number ?? raw?.lessonNum ?? 1) || 1;
  const lessonTitleSnapshot = String(
    raw?.lesson_title_snapshot ||
      raw?.lessonTitleSnapshot ||
      trStatic(`Bài ${lessonNum}`, `Lesson ${lessonNum}`, lang)
  ).trim();
  const studentEmail = String(raw?.student_email || raw?.studentEmail || '').trim();
  const studentName = String(
    raw?.student_name ||
      raw?.studentName ||
      studentEmail ||
      trStatic('Học viên KTN', 'KTN Student', lang)
  ).trim();
  const rawTs = raw?.video_timestamp_seconds ?? raw?.videoTimestampSeconds;
  const videoTimestampSeconds =
    rawTs !== null && rawTs !== undefined && rawTs !== '' && Number.isFinite(Number(rawTs))
      ? Number(rawTs)
      : null;

  const rawAtts = Array.isArray(raw?.attachments)
    ? (raw.attachments as Array<Record<string, unknown>>)
    : [];
  const attachments = rawAtts
    .map((att, i) => normalizeForumAttachmentRecord(att, i, lang))
    .filter((att) => Boolean(att.url));

  const rawAnswers = Array.isArray(raw?.answers)
    ? (raw.answers as Array<Record<string, unknown>>)
    : [];
  const answers = rawAnswers.map((ans) => normalizeForumAnswerRecord(ans, qId, lang));

  const answerCount =
    Number(
      raw?.answer_count ?? raw?.answers_count ?? raw?.answersCount ?? raw?.answerCount ?? answers.length
    ) || answers.length;

  const claimedByTeacherId = String(
    raw?.claimed_by_teacher_id || raw?.claimedByTeacherId || ''
  ).trim() || null;
  const claimedByTeacherName = String(
    raw?.claimed_by_teacher_name ||
      raw?.claimedByTeacherName ||
      raw?.claimed_by_name ||
      ''
  ).trim() || null;
  const claimedByEmail = String(
    raw?.claimed_by_email ||
      raw?.claimedByTeacherEmail ||
      raw?.claimed_by_teacher_email ||
      ''
  ).trim() || null;

  const hasAccepted =
    Boolean(raw?.accepted_answer_id || raw?.hasAcceptedAnswer) ||
    answers.some((a) => a.is_accepted);
  const createdAt = String(raw?.created_at || raw?.createdAt || new Date().toISOString());

  return {
    id: qId,
    course_id: courseId,
    course_title: String(raw?.course_title || raw?.courseTitle || '').trim() || undefined,
    unit_id: unitId,
    lesson_num: lessonNum,
    lesson_number: lessonNum,
    lesson_title_snapshot: lessonTitleSnapshot,
    student_id: String(raw?.student_id || raw?.studentId || 'HS-KTN'),
    student_email: studentEmail || undefined,
    student_name: studentName,
    class_code: (raw?.class_code || raw?.classCode || null) as string | null,
    title: String(raw?.title || ''),
    content: String(raw?.content || ''),
    video_timestamp_seconds: videoTimestampSeconds,
    video_timestamp_label:
      (raw?.video_timestamp_label as string | null) ||
      formatTimestampBadge(videoTimestampSeconds),
    attachments,
    status: (raw?.status as KtnForumQuestion['status']) || 'open',
    claimed_by_email: claimedByEmail,
    claimed_by_name: claimedByTeacherName,
    claimed_by_teacher_id: claimedByTeacherId,
    claimed_by_teacher_name: claimedByTeacherName,
    claimed_at: (raw?.claimed_at || raw?.claimedAt || null) as string | null,
    claim_expires_at: (raw?.claim_expires_at || raw?.claimExpiresAt || null) as string | null,
    claimRemainingMinutes:
      raw?.claimRemainingMinutes !== undefined && raw?.claimRemainingMinutes !== null
        ? Number(raw.claimRemainingMinutes)
        : null,
    slaStatus: (raw?.slaStatus || 'normal') as string,
    businessWaitMinutes:
      raw?.businessWaitMinutes !== undefined && raw?.businessWaitMinutes !== null
        ? Number(raw.businessWaitMinutes)
        : undefined,
    vnBusinessHoursActive:
      typeof raw?.vnBusinessHoursActive === 'boolean' ? raw.vnBusinessHoursActive : undefined,
    accepted_answer_id:
      (raw?.accepted_answer_id as string | null) ||
      answers.find((a) => a.is_accepted)?.id ||
      (hasAccepted ? 'accepted' : null),
    answer_count: answerCount,
    answers_count: answerCount,
    answersCount: answerCount,
    answers,
    isFollowing: Boolean(raw?.isFollowing ?? raw?.is_following),
    followCount: Number(raw?.followCount ?? raw?.follow_count ?? (raw?.isFollowing ? 1 : 0)) || 0,
    isOwnQuestion: Boolean(raw?.isOwnQuestion ?? raw?.is_own_question),
    entry_type: String(raw?.entry_type || raw?.entryType || (raw?.homework_id || raw?.homeworkId ? 'homework_submission' : 'qa')),
    homework_id: (raw?.homework_id || raw?.homeworkId || null) as string | null,
    homework_score:
      raw?.homework_score !== undefined && raw?.homework_score !== null && raw?.homework_score !== ''
        ? Number(raw.homework_score)
        : raw?.homeworkScore !== undefined && raw?.homeworkScore !== null && raw?.homeworkScore !== ''
        ? Number(raw.homeworkScore)
        : null,
    homework_status: (raw?.homework_status || raw?.homeworkStatus || null) as string | null,
    homework_graded_by_name: (raw?.homework_graded_by_name || raw?.homeworkGradedByName || null) as string | null,
    homework_graded_at: (raw?.homework_graded_at || raw?.homeworkGradedAt || null) as string | null,
    created_at: createdAt,
    updated_at: String(raw?.updated_at || raw?.updatedAt || createdAt),
  };
}

export const TeacherForumInbox: React.FC = () => {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const deepLinkedQuestionId = searchParams.get('questionId');
  const [expandedDetailMap, setExpandedDetailMap] = useState<Record<string, boolean>>({});

  const [statusFilter, setStatusFilter] = useState<string>(() =>
    deepLinkedQuestionId ? 'all' : 'unanswered'
  );
  const [entryTypeFilter, setEntryTypeFilter] = useState<'all' | 'homework' | 'qa'>('all');
  const [courseFilter, setCourseFilter] = useState<string>('ALL');
  const [lessonFilter, setLessonFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7)
  );
  const [periodType, setPeriodType] = useState<'month' | 'week'>('month');

  // Active question being answered inline (drafts, video, audio & attachments isolated per question ID)
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(() =>
    deepLinkedQuestionId || null
  );
  const [leaderboardModalOpen, setLeaderboardModalOpen] = useState<boolean>(false);
  const [answerContentByQid, setAnswerContentByQid] = useState<Record<string, string>>({});
  const [gradeScoreByQid, setGradeScoreByQid] = useState<Record<string, string>>({});
  const [gradeStatusByQid, setGradeStatusByQid] = useState<
    Record<string, 'graded' | 'revision_requested'>
  >({});
  const [answerVideoByQid, setAnswerVideoByQid] = useState<
    Record<string, { url: string; size: number | null }>
  >({});
  const [answerAudioByQid, setAnswerAudioByQid] = useState<
    Record<string, { url: string; fileName: string; previewUrl?: string }>
  >({});
  const [voiceRecorderForQid, setVoiceRecorderForQid] = useState<string | null>(null);
  const [isUploadingVoiceAudio, setIsUploadingVoiceAudio] = useState<boolean>(false);
  const [answerAttachmentsByQid, setAnswerAttachmentsByQid] = useState<
    Record<string, KtnForumAttachment[]>
  >({});

  const [pageLimit, setPageLimit] = useState<number>(20);

  useEffect(() => {
    setLessonFilter('ALL');
  }, [courseFilter]);

  useEffect(() => {
    setPageLimit(20);
  }, [statusFilter, entryTypeFilter, courseFilter, lessonFilter, debouncedSearchQuery]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchQuery]);
  const [isUploadingVideo, setIsUploadingVideo] = useState<boolean>(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState<number>(0);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState<boolean>(false);
  const [localQuestionPatches, setLocalQuestionPatches] = useState<
    Record<string, Partial<KtnForumQuestion>>
  >({});
  const answerRequestRef = useRef<{ signature: string; clientRequestId: string } | null>(
    null
  );

  useEffect(() => {
    const qId = searchParams.get('questionId');
    if (qId) {
      setStatusFilter('all');
      setActiveQuestionId(qId);
    }
  }, [searchParams]);

  const coursesQuery = useQuery<KtnCourse[]>({
    queryKey: ['ktn-courses-catalog', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_COURSES;
      return ktnApi.getCourses();
    },
  });

  const coursesMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of coursesQuery.data || DEMO_COURSES) {
      map.set(c.id, c.title);
    }
    return map;
  }, [coursesQuery.data]);

  const forumQuery = useQuery({
    queryKey: [
      'ktn-teacher-forum-inbox',
      statusFilter,
      entryTypeFilter,
      courseFilter,
      lessonFilter,
      debouncedSearchQuery,
      pageLimit,
      isDemoMode,
      isDemoMode ? lang : 'live',
    ],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          questions: [
            {
              id: 'demo-fq-1',
              course_id: '6adadba969897b0002482ca5',
              unit_id: '6af5b82169b0ed0002dc2589',
              lesson_num: 1,
              lesson_title_snapshot: tr(
                'Bài 1: Xin chào — 你好',
                'Lesson 1: Hello — 你好'
              ),
              student_id: 'STU-DEMO',
              student_email: 'hoangngan@khongtunhi.com',
              student_name: 'Bé Nguyễn Hoàng Ngân',
              title: tr(
                'Thầy cô cho em hỏi quy tắc biến điệu hai thanh 3 ạ',
                'Could you explain the double 3rd-tone sandhi rule?'
              ),
              content: tr(
                'Ở đoạn 02:15 trong video Bài 1, khi đọc 你好 (nǐ hǎo) thì chữ nǐ đổi thành ní phải không ạ?',
                'At 02:15 in Lesson 1 video, when pronouncing 你好 (nǐ hǎo), does nǐ change to ní?'
              ),
              video_timestamp_seconds: 135,
              attachments: [],
              status: 'open',
              answer_count: 0,
              created_at: new Date(Date.now() - 1800_000).toISOString(),
              updated_at: new Date(Date.now() - 1800_000).toISOString(),
              answers: [],
            },
          ] as KtnForumQuestion[],
          summary: {
            total: 1,
            openCount: 1,
            claimedCount: 0,
            answeredCount: 0,
            resolvedCount: 0,
          },
          pagination: { limit: 20, offset: 0, total: 1, hasMore: false },
        };
      }
      return ktnApi.getForumQuestions({
        courseId: courseFilter !== 'ALL' ? courseFilter : undefined,
        lessonNum: lessonFilter !== 'ALL' ? Number(lessonFilter) : undefined,
        entryType: entryTypeFilter !== 'all' ? entryTypeFilter : undefined,
        status:
          statusFilter === 'unanswered'
            ? 'unanswered'
            : statusFilter !== 'all'
            ? statusFilter
            : undefined,
        search: debouncedSearchQuery.trim() || undefined,
        limit: pageLimit,
      });
    },
    staleTime: 30_000,
    refetchInterval: isDemoMode ? false : 60_000,
    refetchIntervalInBackground: false,
  });

  const deepLinkedMissingQuery = useQuery({
    queryKey: ['ktn-teacher-forum-question-fallback', deepLinkedQuestionId, isDemoMode],
    queryFn: async () => {
      if (!deepLinkedQuestionId || isDemoMode) return null;
      const res = await ktnApi.getForumQuestions({
        search: deepLinkedQuestionId,
        limit: 5,
      });
      const list = Array.isArray(res?.questions) ? res.questions : [];
      return list.find((q) => String(q.id) === String(deepLinkedQuestionId)) || null;
    },
    enabled: Boolean(
      deepLinkedQuestionId &&
        !isDemoMode &&
        forumQuery.isSuccess &&
        !(forumQuery.data?.questions || []).some((q) => String(q.id) === String(deepLinkedQuestionId))
    ),
    staleTime: 30_000,
  });

  const leaderboardQuery = useQuery<KtnForumLeaderboardResponse>({
    queryKey: ['ktn-forum-leaderboard', selectedMonth, periodType, isDemoMode, isDemoMode ? lang : 'live'],
    queryFn: async (): Promise<KtnForumLeaderboardResponse> => {
      if (isDemoMode) {
        return {
          ok: true,
          periodType,
          month: selectedMonth,
          periodLabel:
            periodType === 'week'
              ? tr('Tuần này', 'This week')
              : tr(`Tháng ${selectedMonth.slice(5)}/${selectedMonth.slice(0, 4)}`, selectedMonth),
          periodLock: {
            monthKey: selectedMonth,
            status: 'open',
            locked: false,
          },
          leaderboard: [
            {
              rank: 1,
              teacherId: user?.code || 'GV-KTN',
              teacherEmail: user?.email || 'teacher@khongtunhi.com',
              teacherName: user?.name || tr('Cô Lâm Linh', 'Ms. Lam Linh'),
              title: tr('Giáo viên', 'Teacher'),
              avatar: null,
              active: true,
              totalPoints: 38,
              monthlyPoints: 23,
              periodPoints: 23,
              todayDirectPointsUsed: 10,
              dailyDirectPointsCap: 50,
              answersCount: 2,
              firstAnswersCount: 2,
              fastResponsesCount: 1,
              acceptedAnswersCount: 1,
              helpfulVotesCount: 1,
              videoGuidesCount: 1,
              audioGuidesCount: 1,
              longPendingResolvedCount: 0,
              avgResponseMinutes: 25,
              badges: [
                { id: 'top_1', label: tr('Quán quân Hỏi đáp', 'Q&A Champion'), tone: 'gold' },
                { id: 'video_mentor', label: tr('Chuyên gia Video', 'Video Mentor'), tone: 'crimson' },
              ],
              recentEvents: [],
            },
            {
              rank: 2,
              teacherId: 'GV-KTN-02',
              teacherEmail: 'thuyanh@khongtunhi.com',
              teacherName: tr('Cô Thùy Anh', 'Ms. Thuy Anh'),
              title: tr('Giáo viên', 'Teacher'),
              avatar: null,
              active: true,
              totalPoints: 18,
              monthlyPoints: 18,
              periodPoints: 18,
              todayDirectPointsUsed: 5,
              dailyDirectPointsCap: 50,
              answersCount: 2,
              firstAnswersCount: 1,
              fastResponsesCount: 1,
              acceptedAnswersCount: 1,
              helpfulVotesCount: 0,
              videoGuidesCount: 0,
              audioGuidesCount: 1,
              longPendingResolvedCount: 0,
              avgResponseMinutes: 35,
              badges: [
                { id: 'top_2', label: tr('Á quân Hỏi đáp', 'Runner-up'), tone: 'silver' },
              ],
              recentEvents: [],
            },
          ],
        };
      }
      return periodType === 'month'
        ? ktnApi.getForumLeaderboard(selectedMonth)
        : ktnApi.getForumLeaderboard({ month: selectedMonth, period: periodType });
    },
  });

  const claimMutation = useMutation({
    mutationFn: async (
      arg: string | { questionId: string; action?: 'claim' | 'unclaim' }
    ) => {
      const questionId = typeof arg === 'string' ? arg : arg.questionId;
      const action = typeof arg === 'string' ? 'claim' : arg.action || 'claim';
      if (isDemoMode) {
        return { ok: true, question: null as unknown as KtnForumQuestion };
      }
      if (action === 'unclaim') {
        return ktnApi.claimForumQuestion(questionId, 'unclaim');
      }
      return ktnApi.claimForumQuestion(questionId);
    },
    onSuccess: (res, arg) => {
      const questionId = typeof arg === 'string' ? arg : arg.questionId;
      const action = typeof arg === 'string' ? 'claim' : arg.action || 'claim';
      if (action === 'unclaim') {
        setLocalQuestionPatches((prev) => ({
          ...prev,
          [questionId]: {
            ...(prev[questionId] || {}),
            status: 'open',
            claimed_by_teacher_id: null,
            claimed_by_teacher_name: null,
            claimed_by_name: null,
            claimed_by_email: null,
            claimed_at: null,
          },
        }));
        queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
        queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
        queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
        queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
        addToast({
          title: tr('Đã nhường lại câu hỏi', 'Question unclaimed'),
          description: tr(
            'Câu hỏi đã mở lại để các giáo viên khác nhận giải đáp.',
            'This question is open again for other teachers to claim.'
          ),
          variant: 'default',
        });
        return;
      }
      const rawClaimed = (res?.question || {}) as unknown as Record<string, unknown>;
      const claimedName = String(
        rawClaimed.claimed_by_teacher_name ||
          rawClaimed.claimedByTeacherName ||
          rawClaimed.claimed_by_name ||
          user?.name ||
          user?.email ||
          tr('Giáo viên KTN', 'KTN Teacher')
      ).trim();
      const claimedId = String(
        rawClaimed.claimed_by_teacher_id ||
          rawClaimed.claimedByTeacherId ||
          user?.code ||
          user?.id ||
          'GV-KTN'
      ).trim();
      const claimedEmail = String(
        rawClaimed.claimed_by_email ||
          rawClaimed.claimedByTeacherEmail ||
          user?.email ||
          ''
      ).trim();
      setLocalQuestionPatches((prev) => ({
        ...prev,
        [questionId]: {
          ...(prev[questionId] || {}),
          status: 'claimed',
          claimed_by_teacher_id: claimedId,
          claimed_by_teacher_name: claimedName,
          claimed_by_name: claimedName,
          claimed_by_email: claimedEmail || null,
          claimed_at: String(
            rawClaimed.claimed_at || rawClaimed.claimedAt || new Date().toISOString()
          ),
        },
      }));
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      setActiveQuestionId(questionId);
      addToast({
        title: tr('Đã nhận xử lý câu hỏi', 'Question claimed'),
        description: tr(
          'Bạn có thể gửi câu trả lời hoặc đính kèm video hướng dẫn cho học viên.',
          'You can now reply or attach a guide video for the student.'
        ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể nhận câu hỏi', 'Unable to claim question'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const answerMutation = useMutation({
    mutationFn: async (question: KtnForumQuestion) => {
      const cleanText = (answerContentByQid[question.id] || '').trim();
      const qVideo = answerVideoByQid[question.id];
      const cleanVideo = (qVideo?.url || '').trim();
      const qVideoSize = qVideo?.size ?? null;
      const qAudio = answerAudioByQid[question.id];
      const cleanAudio = (qAudio?.url || '').trim();
      const qAttachments = answerAttachmentsByQid[question.id] || [];
      const isHomeworkCard =
        question.entry_type === 'homework_submission' || Boolean(question.homework_id);
      const rawScoreStr = (
        gradeScoreByQid[question.id] ??
        (question.homework_score !== null && question.homework_score !== undefined
          ? String(question.homework_score)
          : isHomeworkCard
          ? '9.5'
          : '')
      ).trim();
      let parsedHwScore: number | null = null;
      if (isHomeworkCard && rawScoreStr !== '') {
        const n = Number(rawScoreStr);
        if (!Number.isFinite(n) || n < 0 || n > 10 || Math.round(n * 2) !== n * 2) {
          throw new Error(
            tr(
              'Điểm số phải từ 0 đến 10 theo bước 0.5 (ví dụ 8.5, 9, 9.5).',
              'Score must be between 0 and 10 in 0.5 steps.'
            )
          );
        }
        parsedHwScore = n;
      }
      const hwGradeStatus: 'graded' | 'revision_requested' =
        gradeStatusByQid[question.id] || 'graded';

      if (
        !cleanText &&
        !cleanVideo &&
        !cleanAudio &&
        qAttachments.length === 0 &&
        (!isHomeworkCard || parsedHwScore === null)
      ) {
        throw new Error(
          tr(
            'Vui lòng nhập nội dung câu trả lời hoặc đính kèm tệp/ghi âm/video hướng dẫn học viên.',
            'Please enter an answer or attach a guide file/audio/video for the student.'
          )
        );
      }
      const effectiveContent =
        cleanText ||
        (isHomeworkCard && parsedHwScore !== null
          ? tr(
              `Thầy/Cô đã chấm bài tập (${parsedHwScore}/10) cho em nhé.`,
              `Graded homework (${parsedHwScore}/10).`
            )
          : cleanVideo
          ? tr(
              'Thầy/Cô gửi video hướng dẫn chi tiết cho câu hỏi của em nhé.',
              'Here is a detailed guide video for your question.'
            )
          : cleanAudio
          ? tr(
              'Thầy/Cô gửi bản ghi âm đọc mẫu phát âm cho câu hỏi của em nhé.',
              'Here is a pronunciation voice sample for your question.'
            )
          : tr(
              'Thầy/Cô gửi tệp minh họa hướng dẫn bài học cho em nhé.',
              'Here is an illustrative file for your lesson question.'
            ));

      const sig = `${question.id}|${effectiveContent}|${cleanVideo}|${cleanAudio}|${qAttachments.length}|${parsedHwScore ?? ''}|${hwGradeStatus}`;
      if (!answerRequestRef.current || answerRequestRef.current.signature !== sig) {
        answerRequestRef.current = {
          signature: sig,
          clientRequestId: `tfa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        };
      }
      const clientRequestId = answerRequestRef.current.clientRequestId;

      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 400));
        const demoPts = 5 + (cleanVideo ? 5 : 0) + (cleanAudio ? 2 : 0);
        return {
          ok: true,
          answer: {
            id: `ans-${Date.now()}`,
            question_id: question.id,
            author_name: user?.name || tr('Giáo viên KTN', 'KTN Teacher'),
            author_email: user?.email || 'teacher@khongtunhi.com',
            author_role: 'teacher',
            teacher_name: user?.name || tr('Giáo viên KTN', 'KTN Teacher'),
            content: effectiveContent,
            video_url: cleanVideo || null,
            audio_url: cleanAudio || null,
            audio_verified: Boolean(cleanAudio),
            attachments: qAttachments,
            is_accepted: false,
            helpful_count: 0,
            created_at: new Date().toISOString(),
          } as KtnForumAnswer,
          question: null as unknown as KtnForumQuestion,
          awardedEvents: [
            {
              event_id: 'ev-demo',
              teacher_id: user?.code || 'GV',
              teacher_email: user?.email || 'teacher@khongtunhi.com',
              event_type: 'answer_created',
              points_delta: demoPts,
              created_at: new Date().toISOString(),
            },
          ],
          pointsAwarded: demoPts,
        };
      }
      const payload = {
        questionId: question.id,
        content: effectiveContent,
        videoUrl: cleanVideo || null,
        audioUrl: cleanAudio || null,
        videoFileSize: qVideoSize || null,
        videoSizeBytes: qVideoSize || null,
        attachments: qAttachments,
        ...(isHomeworkCard
          ? { homeworkScore: parsedHwScore, homeworkStatus: hwGradeStatus }
          : {}),
        clientRequestId,
      };
      return ktnApi.createForumAnswer(
        payload as Parameters<typeof ktnApi.createForumAnswer>[0]
      );
    },
    onSuccess: (res, question) => {
      answerRequestRef.current = null;
      const submittedText = (answerContentByQid[question.id] || '').trim();
      const submittedVideo = (answerVideoByQid[question.id]?.url || '').trim();
      const submittedAudio = (answerAudioByQid[question.id]?.url || '').trim();
      const submittedAttachments = answerAttachmentsByQid[question.id] || [];

      const normalizedFromServer = res?.question
        ? normalizeForumQuestionRecord(
            res.question as unknown as Record<string, unknown>,
            lang
          )
        : null;
      const fallbackNewAns = res?.answer
        ? normalizeForumAnswerRecord(
            res.answer as unknown as Record<string, unknown>,
            question.id,
            lang
          )
        : normalizeForumAnswerRecord(
            {
              id: `ans-${Date.now()}`,
              question_id: question.id,
              author_name: user?.name || tr('Giáo viên KTN', 'KTN Teacher'),
              author_email: user?.email || '',
              author_role: 'teacher',
              content:
                submittedText ||
                (submittedVideo
                  ? tr(
                      'Thầy/Cô gửi video hướng dẫn chi tiết cho câu hỏi của em nhé.',
                      'Here is a detailed guide video for your question.'
                    )
                  : tr(
                      'Thầy/Cô gửi tệp minh họa hướng dẫn bài học cho em nhé.',
                      'Here is an illustrative file for your lesson question.'
                    )),
              video_url: submittedVideo || null,
              audio_url: submittedAudio || null,
              attachments: submittedAttachments,
              created_at: new Date().toISOString(),
            },
            question.id,
            lang
          );

      setLocalQuestionPatches((prev) => {
        if (normalizedFromServer) {
          return { ...prev, [question.id]: normalizedFromServer };
        }
        const existingAnswers = Array.isArray(question.answers) ? question.answers : [];
        const nextAnswers = [...existingAnswers, fallbackNewAns];
        return {
          ...prev,
          [question.id]: {
            status: 'answered',
            answer_count: nextAnswers.length,
            answersCount: nextAnswers.length,
            answers: nextAnswers,
          },
        };
      });

      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-forum-leaderboard'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-homeworks'] });
      setAnswerContentByQid((prev) => {
        const next = { ...prev };
        delete next[question.id];
        return next;
      });
      setGradeScoreByQid((prev) => {
        const next = { ...prev };
        delete next[question.id];
        return next;
      });
      setGradeStatusByQid((prev) => {
        const next = { ...prev };
        delete next[question.id];
        return next;
      });
      setAnswerVideoByQid((prev) => {
        const next = { ...prev };
        delete next[question.id];
        return next;
      });
      setAnswerAudioByQid((prev) => {
        const next = { ...prev };
        delete next[question.id];
        return next;
      });
      setVoiceRecorderForQid(null);
      setAnswerAttachmentsByQid((prev) => {
        const next = { ...prev };
        delete next[question.id];
        return next;
      });
      setActiveQuestionId(null);
      const pts = Number(res.pointsAwarded || 0);
      const gradedScore = res?.gradedHomework?.score ?? res?.question?.homework_score;
      const isHw = question.entry_type === 'homework_submission' || Boolean(question.homework_id);
      addToast({
        title: isHw
          ? pts > 0
            ? tr(
                `Đã chấm bài${gradedScore !== null && gradedScore !== undefined ? ` (${gradedScore}/10)` : ''} (+${pts} điểm đóng góp!)`,
                `Graded${gradedScore !== null && gradedScore !== undefined ? ` (${gradedScore}/10)` : ''} (+${pts} pts!)`
              )
            : tr(
                `Đã chấm bài${gradedScore !== null && gradedScore !== undefined ? ` (${gradedScore}/10)` : ''}!`,
                `Homework graded${gradedScore !== null && gradedScore !== undefined ? ` (${gradedScore}/10)` : ''}!`
              )
          : pts > 0
          ? tr(
              `Đã gửi câu trả lời (+${pts} điểm đóng góp!)`,
              `Answer sent (+${pts} pts!)`
            )
          : tr('Đã gửi câu trả lời cho học viên!', 'Answer sent to student!'),
        description: tr(
          'Học viên sẽ nhận được thông báo và thấy kết quả ngay trên bài học.',
          'The student will be notified and see the result in their lesson.'
        ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Chưa gửi được câu trả lời', 'Failed to send answer'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const handleUploadVideoFile = async (
    file: File,
    question: KtnForumQuestion
  ) => {
    const maxBytes = 500 * 1024 * 1024;
    if (file.size > maxBytes) {
      addToast({
        title: tr('Video vượt quá 500 MB', 'Video exceeds 500 MB'),
        description: tr(
          'Vui lòng chọn video hướng dẫn ngắn (MP4/MOV/WebM) dưới 500 MB.',
          'Please choose a short guide video (MP4/MOV/WebM) under 500 MB.'
        ),
        variant: 'error',
      });
      return;
    }
    setIsUploadingVideo(true);
    setVideoUploadProgress(1);
    try {
      let uploadTargetVideo = file;
      if (file.size > 6 * 1024 * 1024 && !isDemoMode) {
        const compVid = await compressShortVideoIfNeeded(file, {
          maxDurationSec: 180,
          minBytes: 6 * 1024 * 1024,
          targetMaxDim: 720,
        }).catch(() => ({ file, compressed: false }));
        if (compVid.file) uploadTargetVideo = compVid.file;
      }
      const uploadRes = await ktnApi.uploadFileWithProgress(
        uploadTargetVideo,
        (pct: number) => {
          setVideoUploadProgress(pct);
        },
        { scope: 'forum' }
      );
      setAnswerVideoByQid((prev) => ({
        ...prev,
        [question.id]: {
          url: uploadRes.fileUrl,
          size: uploadRes.size || uploadTargetVideo.size,
        },
      }));
      addToast({
        title: tr('Tải lên video hướng dẫn thành công!', 'Guide video uploaded!'),
        description: tr(
          'Video đã được lưu và đính kèm vào câu trả lời (+5 điểm đóng góp).',
          'Video saved and attached to your answer (+5 pts).'
        ),
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: tr('Tải video thất bại', 'Video upload failed'),
        description:
          err instanceof Error
            ? err.message
            : tr('Vui lòng thử lại.', 'Please try again.'),
        variant: 'error',
      });
    } finally {
      setIsUploadingVideo(false);
      setVideoUploadProgress(0);
    }
  };

  const handleUploadExtraAttachment = async (
    file: File,
    question: KtnForumQuestion
  ) => {
    const maxBytes = 50 * 1024 * 1024;
    if (file.size > maxBytes) {
      addToast({
        title: tr('Tệp đính kèm quá lớn', 'Attachment too large'),
        description: tr(
          'Ảnh/âm thanh đính kèm tối đa 50 MB.',
          'Image/audio attachments must be under 50 MB.'
        ),
        variant: 'error',
      });
      return;
    }
    setIsUploadingAttachment(true);
    try {
      const uploadRes = await ktnApi.uploadFileWithProgress(file, undefined, { scope: 'forum' });
      const kind = detectAttachmentKind(file.type || uploadRes.fileType, file.name);
      const existingList = answerAttachmentsByQid[question.id] || [];
      const normalizedAtt = normalizeForumAttachmentRecord(
        {
          id: `att-${Date.now()}`,
          url: uploadRes.fileUrl,
          fileUrl: uploadRes.fileUrl,
          name: file.name,
          title: file.name,
          fileName: file.name,
          type: kind,
          kind,
          fileType: uploadRes.fileType || file.type,
          mediaType: uploadRes.fileType || file.type,
          size: uploadRes.size || file.size,
        },
        existingList.length,
        lang
      );
      setAnswerAttachmentsByQid((prev) => ({
        ...prev,
        [question.id]: [...(prev[question.id] || []), normalizedAtt],
      }));
    } catch (err) {
      addToast({
        title: tr('Không thể tải tệp đính kèm', 'Unable to upload attachment'),
        description:
          err instanceof Error
            ? err.message
            : tr('Vui lòng thử lại.', 'Please try again.'),
        variant: 'error',
      });
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleUnifiedAttachmentUpload = (
    file: File,
    question: KtnForumQuestion
  ) => {
    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
    if (isVideo) {
      void handleUploadVideoFile(file, question);
    } else {
      void handleUploadExtraAttachment(file, question);
    }
  };

  const handleUploadVoiceAudio = async (
    questionId: string,
    blob: Blob,
    previewUrl: string
  ) => {
    setIsUploadingVoiceAudio(true);
    try {
      const normMime = normalizeAudioMimeType(blob.type);
      const ext = getAudioExtensionFromMime(normMime);
      const fileName = `ghi-am-mau-${Date.now()}.${ext}`;
      if (isDemoMode) {
        setAnswerAudioByQid((prev) => ({
          ...prev,
          [questionId]: { url: previewUrl, fileName, previewUrl },
        }));
      } else {
        const audioFile = new File([blob], fileName, { type: normMime });
        const uploadRes = await ktnApi.uploadFileWithProgress(audioFile, undefined, {
          scope: 'forum',
        });
        setAnswerAudioByQid((prev) => ({
          ...prev,
          [questionId]: { url: uploadRes.fileUrl, fileName, previewUrl },
        }));
      }
      setVoiceRecorderForQid(null);
      addToast({
        title: tr('Đã đính kèm bản ghi âm mẫu (+2đ)', 'Pronunciation audio attached (+2 pts)'),
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: tr('Không thể tải bản ghi âm', 'Unable to upload voice sample'),
        description: err instanceof Error ? err.message : tr('Vui lòng thử lại.', 'Please try again.'),
        variant: 'error',
      });
    } finally {
      setIsUploadingVoiceAudio(false);
    }
  };

  const allNormalizedQuestions = useMemo(() => {
    const baseList = forumQuery.data?.questions || [];
    const fallbackQ = deepLinkedMissingQuery.data;
    const rawList =
      fallbackQ && !baseList.some((q) => String(q.id) === String(fallbackQ.id))
        ? [fallbackQ, ...baseList]
        : baseList;
    return rawList.map((raw) => {
      const base = normalizeForumQuestionRecord(
        raw as unknown as Record<string, unknown>,
        lang
      );
      const patch = localQuestionPatches[base.id];
      if (!patch) return base;
      return normalizeForumQuestionRecord(
        {
          ...base,
          ...patch,
        } as unknown as Record<string, unknown>,
        lang
      );
    });
  }, [forumQuery.data?.questions, deepLinkedMissingQuery.data, localQuestionPatches, lang]);

  const isPendingHw = (q: KtnForumQuestion) =>
    (q.entry_type === 'homework_submission' || Boolean(q.homework_id)) &&
    q.homework_status === 'pending' &&
    q.status !== 'answered' &&
    q.status !== 'resolved';

  const availableLessons = useMemo(() => {
    const set = new Set<number>();
    for (const q of allNormalizedQuestions) {
      if (courseFilter !== 'ALL' && q.course_id !== courseFilter) continue;
      set.add(Math.max(1, Number(q.lesson_num || 1) || 1));
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [allNormalizedQuestions, courseFilter]);

  const questions = useMemo(() => {
    return allNormalizedQuestions.filter((q) => {
      const isHw = q.entry_type === 'homework_submission' || Boolean(q.homework_id);
      if (entryTypeFilter === 'homework' && !isHw) {
        return false;
      }
      if (entryTypeFilter === 'qa' && isHw) {
        return false;
      }
      if (courseFilter !== 'ALL' && q.course_id !== courseFilter) {
        return false;
      }
      if (lessonFilter !== 'ALL' && Math.max(1, Number(q.lesson_num || 1) || 1) !== Number(lessonFilter)) {
        return false;
      }
      if (statusFilter === 'unanswered' || statusFilter === 'answered') {
        const answers = Array.isArray(q.answers) ? q.answers : [];
        const hasTeacherAns =
          q.status === 'answered' ||
          q.status === 'resolved' ||
          Boolean(
            (q as any).hasTeacherAnswer ||
              (q as any).has_teacher_answer ||
              (q as any).first_teacher_answered_at ||
              (q as any).first_answered_at ||
              (q as any).firstAnsweredAt
          ) ||
          answers.some(
            (a) =>
              a &&
              a.status !== 'hidden' &&
              (a.author_role === 'teacher' ||
                a.author_role === 'admin' ||
                (a as any).authorRole === 'teacher' ||
                (a as any).authorRole === 'admin')
          );
        if (statusFilter === 'unanswered') {
          if (!isPendingHw(q) && hasTeacherAns) {
            return false;
          }
        } else if (isPendingHw(q) || !hasTeacherAns) {
          return false;
        }
      } else if (statusFilter === 'resolved') {
        if (q.status !== 'resolved' && !q.accepted_answer_id) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const kw = searchQuery.trim().toLowerCase();
        const hay = `${q.title} ${q.content} ${q.student_name} ${q.lesson_title_snapshot}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [allNormalizedQuestions, entryTypeFilter, courseFilter, lessonFilter, statusFilter, searchQuery]);

  const lessonGroups = useMemo(() => {
    const groups: Array<{
      key: string;
      courseId: string;
      compactCourse: string;
      courseTitle: string;
      lessonNum: number;
      lessonHeading: string;
      hwCount: number;
      qaCount: number;
      items: KtnForumQuestion[];
    }> = [];
    const byKey = new Map<string, (typeof groups)[number]>();
    for (const q of questions) {
      const safeCourseId = String(q.course_id || '');
      const lessonNum = Math.max(1, Number(q.lesson_num || 1) || 1);
      const key = `${safeCourseId}::${lessonNum}`;
      let group = byKey.get(key);
      if (!group) {
        const rawCourseTitle =
          coursesMap.get(safeCourseId) ||
          q.course_title ||
          (safeCourseId
            ? tr(`Khóa ${safeCourseId.slice(0, 8)}`, `Course ${safeCourseId.slice(0, 8)}`)
            : tr('Khóa học KTN', 'KTN Course'));
        const courseTitle = translateCourseTitle(rawCourseTitle, lang);
        const compactCourse = formatCompactCourseLabel(courseTitle);
        group = {
          key,
          courseId: safeCourseId,
          compactCourse,
          courseTitle,
          lessonNum,
          lessonHeading: formatLessonGroupTitle(lessonNum, q.lesson_title_snapshot, lang),
          hwCount: 0,
          qaCount: 0,
          items: [],
        };
        byKey.set(key, group);
        groups.push(group);
      }
      const isHw = q.entry_type === 'homework_submission' || Boolean(q.homework_id);
      if (isHw) group.hwCount += 1;
      else group.qaCount += 1;
      group.items.push(q);
    }
    return groups;
  }, [questions, coursesMap, lang, tr]);

  const summary = useMemo(() => {
    const rawSummary = (forumQuery.data?.summary || {}) as Record<
      string,
      number | undefined
    >;
    const hasServerSummary = Object.keys(rawSummary).length > 0;
    const isUnansweredItem = (q: KtnForumQuestion) =>
      isPendingHw(q) ||
      ((q.answer_count || q.answers?.length || 0) === 0 &&
        q.status !== 'answered' &&
        q.status !== 'resolved');
    const isAnsweredItem = (q: KtnForumQuestion) =>
      !isPendingHw(q) &&
      ((q.answer_count || q.answers?.length || 0) > 0 ||
        q.status === 'answered' ||
        q.status === 'resolved');
    const isResolvedItem = (q: KtnForumQuestion) =>
      q.status === 'resolved' || Boolean(q.accepted_answer_id);
    const isHwPendingItem = (q: KtnForumQuestion) =>
      (q.entry_type === 'homework_submission' || Boolean(q.homework_id)) &&
      q.status !== 'answered' &&
      q.status !== 'resolved' &&
      q.homework_status !== 'graded';

    const openCount = Number(rawSummary.openCount ?? 0) || 0;
    const claimedCount = Number(rawSummary.claimedCount ?? 0) || 0;
    const rawUnanswered =
      rawSummary.unansweredCount !== undefined
        ? Number(rawSummary.unansweredCount) || 0
        : openCount + claimedCount;

    const computedUnanswered = allNormalizedQuestions.filter(isUnansweredItem).length;
    const computedAnswered = allNormalizedQuestions.filter(isAnsweredItem).length;
    const computedResolved = allNormalizedQuestions.filter(isResolvedItem).length;
    const computedHwPending = allNormalizedQuestions.filter(isHwPendingItem).length;

    if (!hasServerSummary) {
      return {
        total: allNormalizedQuestions.length,
        unansweredCount: computedUnanswered,
        answeredCount: computedAnswered,
        resolvedCount: computedResolved,
        homeworkPendingCount: computedHwPending,
      };
    }

    const baseList = forumQuery.data?.questions || [];
    let dUnanswered = 0;
    let dAnswered = 0;
    let dResolved = 0;
    let dHwPending = 0;
    if (Object.keys(localQuestionPatches).length > 0 && baseList.length > 0) {
      for (const raw of baseList) {
        const qId = String((raw as unknown as Record<string, unknown>)?.id || '');
        const patch = localQuestionPatches[qId];
        if (!patch) continue;
        const before = normalizeForumQuestionRecord(
          raw as unknown as Record<string, unknown>,
          lang
        );
        const after = normalizeForumQuestionRecord(
          { ...before, ...patch } as unknown as Record<string, unknown>,
          lang
        );
        dUnanswered += (isUnansweredItem(after) ? 1 : 0) - (isUnansweredItem(before) ? 1 : 0);
        dAnswered += (isAnsweredItem(after) ? 1 : 0) - (isAnsweredItem(before) ? 1 : 0);
        dResolved += (isResolvedItem(after) ? 1 : 0) - (isResolvedItem(before) ? 1 : 0);
        dHwPending += (isHwPendingItem(after) ? 1 : 0) - (isHwPendingItem(before) ? 1 : 0);
      }
    }

    return {
      total: Number(rawSummary.total ?? allNormalizedQuestions.length) || 0,
      unansweredCount: Math.max(0, rawUnanswered + dUnanswered),
      answeredCount: Math.max(
        0,
        (Number(rawSummary.answeredCount ?? computedAnswered) || 0) + dAnswered
      ),
      resolvedCount: Math.max(
        0,
        (Number(rawSummary.resolvedCount ?? computedResolved) || 0) + dResolved
      ),
      homeworkPendingCount: Math.max(
        0,
        (rawSummary.homeworkPendingCount !== undefined
          ? Number(rawSummary.homeworkPendingCount) || 0
          : computedHwPending) + dHwPending
      ),
    };
  }, [forumQuery.data?.summary, forumQuery.data?.questions, allNormalizedQuestions, localQuestionPatches, lang]);

  const myLeaderboardEntry = useMemo(() => {
    const rawData = leaderboardQuery.data as any;
    const list: any[] = rawData?.leaderboard || [];
    const emailLower = String(user?.email || '').toLowerCase();
    const codeUpper = String(user?.code || '').toUpperCase();
    const found =
      list.find((item) => {
        const itemEmail = String(item?.teacherEmail || item?.teacher_email || '').toLowerCase();
        const itemId = String(item?.teacherId || item?.teacher_id || '').toUpperCase();
        return (
          (emailLower && itemEmail === emailLower) ||
          (codeUpper && itemId === codeUpper)
        );
      }) || rawData?.myStats || null;

    if (!found) return null;
    return {
      teacherId: String(found.teacherId || found.teacher_id || user?.id || ''),
      teacherEmail: String(found.teacherEmail || found.teacher_email || user?.email || ''),
      teacherName: String(found.teacherName || found.teacher_name || user?.name || ''),
      totalPoints: Number(found.totalPoints ?? found.total_points ?? 0) || 0,
      monthlyPoints:
        found.periodPoints !== undefined ||
        found.monthlyPoints !== undefined ||
        found.monthly_points !== undefined
          ? Number(found.periodPoints ?? found.monthlyPoints ?? found.monthly_points ?? 0) || 0
          : undefined,
      todayDirectPointsUsed: Number(found.todayDirectPointsUsed ?? 0) || 0,
      dailyDirectPointsCap: Number(found.dailyDirectPointsCap ?? 50) || 50,
      answersCount: Number(found.answersCount ?? found.answers_count ?? 0) || 0,
      fastResponsesCount: Number(found.fastResponsesCount ?? 0) || 0,
      videoGuidesCount:
        Number(
          found.videoGuidesCount ??
            found.video_guides_count ??
            found.videoAnswersCount ??
            found.video_answers_count ??
            0
        ) || 0,
      audioGuidesCount: Number(found.audioGuidesCount ?? 0) || 0,
      acceptedAnswersCount:
        Number(found.acceptedAnswersCount ?? found.accepted_answers_count ?? 0) || 0,
      badges: Array.isArray(found.badges) ? found.badges : [],
    };
  }, [leaderboardQuery.data, user]);

  const leaderboardRows = leaderboardQuery.data?.leaderboard || [];
  const periodLock = leaderboardQuery.data?.periodLock;
  const top3Leaders = useMemo(
    () =>
      leaderboardRows
        .filter((row: any) => (Number(row?.periodPoints ?? row?.monthlyPoints ?? row?.totalPoints ?? 0) || 0) > 0)
        .slice(0, 3),
    [leaderboardRows]
  );
  const myRank = useMemo(() => {
    const emailLower = String(user?.email || '').toLowerCase();
    const codeUpper = String(user?.code || '').toUpperCase();
    const idx = leaderboardRows.findIndex((item: any) => {
      const itemEmail = String(item?.teacherEmail || item?.teacher_email || '').toLowerCase();
      const itemId = String(item?.teacherId || item?.teacher_id || '').toUpperCase();
      return (emailLower && itemEmail === emailLower) || (codeUpper && itemId === codeUpper);
    });
    return idx >= 0 ? idx + 1 : null;
  }, [leaderboardRows, user?.email, user?.code]);

  const renderQuestionActions = (q: KtnForumQuestion, isAnswering: boolean) => {
    const safeCourseId = String(q.course_id || '');
    const isHomework = q.entry_type === 'homework_submission' || Boolean(q.homework_id);
    const isGraded =
      q.homework_status === 'graded' ||
      (q.homework_score !== null && q.homework_score !== undefined);

    return (
      <div className="mt-1 flex flex-wrap items-center gap-3 text-[11.5px] text-stone-500">
        <button
          type="button"
          data-testid={`teacher-open-answer-btn-${q.id}`}
          onClick={() => setActiveQuestionId(isAnswering ? null : q.id)}
          className="font-semibold text-red-800 touch-manipulation hover:underline"
        >
          {isAnswering
            ? tr('Đóng', 'Close')
            : isHomework
            ? isGraded
              ? tr('Sửa điểm', 'Edit grade')
              : tr('Chấm điểm', 'Grade')
            : tr('Trả lời', 'Reply')}
        </button>

        {q.status === 'open' && (
          <button
            type="button"
            data-testid={`teacher-claim-question-btn-${q.id}`}
            disabled={claimMutation.isPending}
            onClick={() => claimMutation.mutate(q.id)}
            className="inline-flex items-center gap-1 font-medium text-red-800 touch-manipulation hover:underline"
          >
            <UserCheck className="h-3 w-3" />
            <span>{tr('Nhận xử lý', 'Claim')}</span>
          </button>
        )}

        {q.status === 'claimed' && (() => {
          const myEmail = String(user?.email || '').trim().toLowerCase();
          const myCode = String(user?.code || '').trim().toUpperCase();
          const myId = String(user?.id || '').trim().toUpperCase();
          const myName = String(user?.name || '').trim().toLowerCase();
          const cEmail = String(q.claimed_by_email || '').trim().toLowerCase();
          const cId = String(q.claimed_by_teacher_id || '').trim().toUpperCase();
          const cName = String(q.claimed_by_teacher_name || q.claimed_by_name || '').trim().toLowerCase();
          const hasClaimerIdentity = Boolean(cEmail || cId || cName);
          const isClaimedByMe =
            !hasClaimerIdentity ||
            (Boolean(myEmail) && Boolean(cEmail) && myEmail === cEmail) ||
            (Boolean(myCode) && Boolean(cId) && myCode === cId) ||
            (Boolean(myId) && Boolean(cId) && myId === cId) ||
            (Boolean(myName) && Boolean(cName) && myName === cName);
          if (user?.role !== 'admin' && !isClaimedByMe) return null;
          return (
            <button
              type="button"
              data-testid={`teacher-unclaim-question-btn-${q.id}`}
              disabled={claimMutation.isPending}
              onClick={() =>
                claimMutation.mutate({ questionId: q.id, action: 'unclaim' })
              }
              className="inline-flex items-center gap-1 font-medium text-stone-500 touch-manipulation hover:text-stone-800 hover:underline"
            >
              <X className="h-3 w-3" />
              <span>{tr('Nhường lại', 'Unclaim')}</span>
            </button>
          );
        })()}

        <button
          type="button"
          onClick={() =>
            navigate(
              `/learning?courseId=${encodeURIComponent(
                safeCourseId
              )}&lesson=${encodeURIComponent(
                String(q.lesson_num || 1)
              )}&unitId=${encodeURIComponent(
                String(q.unit_id || '')
              )}&tab=forum&questionId=${encodeURIComponent(q.id)}`
            )
          }
          className="inline-flex items-center gap-1 text-stone-500 touch-manipulation hover:text-stone-900 hover:underline"
        >
          <ExternalLink className="h-3 w-3" />
          <span>{tr('Mở bài học', 'Lesson')}</span>
        </button>
      </div>
    );
  };

  const renderComposerForm = (q: KtnForumQuestion, showCancel = true) => {
    const qVideoUrl = answerVideoByQid[q.id]?.url || '';
    const qAudio = answerAudioByQid[q.id];
    const qAttachments = answerAttachmentsByQid[q.id] || [];
    const isHwCard = q.entry_type === 'homework_submission' || Boolean(q.homework_id);
    const scoreVal =
      gradeScoreByQid[q.id] ??
      (q.homework_score !== null && q.homework_score !== undefined
        ? String(q.homework_score)
        : '9.5');
    const statusVal = gradeStatusByQid[q.id] || 'graded';
    return (
      <form
        data-testid="teacher-forum-answer-form"
        onSubmit={(e) => {
          e.preventDefault();
          answerMutation.mutate(q);
        }}
        className="mt-3 space-y-2.5 rounded-xl border border-stone-200 bg-stone-50/40 p-3"
      >
        {isHwCard && (
          <div
            data-testid="forum-homework-grade-bar"
            className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-amber-950">
                {tr('Chấm điểm (0–10):', 'Grade (0–10):')}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.5}
                  aria-label={tr('Điểm bài tập', 'Homework score')}
                  data-testid="forum-homework-score-input"
                  value={scoreVal}
                  onChange={(e) => {
                    const nextScore = e.target.value;
                    setGradeScoreByQid((prev) => ({
                      ...prev,
                      [q.id]: nextScore,
                    }));
                  }}
                  className="min-h-[34px] w-16 rounded-lg border border-amber-300 bg-white px-2 text-center text-xs font-bold text-stone-900 focus:border-red-800 focus:outline-none"
                />
                <select
                  aria-label={tr('Kết quả chấm bài', 'Grading status')}
                  data-testid="forum-homework-status-select"
                  tabIndex={-1}
                  aria-hidden="true"
                  value={statusVal}
                  onChange={(e) => {
                    const nextStatus =
                      e.target.value === 'revision_requested'
                        ? 'revision_requested'
                        : 'graded';
                    setGradeStatusByQid((prev) => ({
                      ...prev,
                      [q.id]: nextStatus,
                    }));
                  }}
                  className="sr-only"
                >
                  <option value="graded">{tr('Chấm đạt', 'Graded')}</option>
                  <option value="revision_requested">
                    {tr('Yêu cầu làm lại', 'Request revision')}
                  </option>
                </select>
                <div className="inline-flex items-center gap-0.5 rounded-lg border border-amber-300 bg-white p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    data-testid="forum-homework-status-graded-btn"
                    onClick={() =>
                      setGradeStatusByQid((prev) => ({ ...prev, [q.id]: 'graded' }))
                    }
                    className={`min-h-[30px] rounded-md px-2.5 py-1 transition-colors ${
                      statusVal === 'graded'
                        ? 'bg-emerald-700 text-white'
                        : 'text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {tr('Chấm đạt', 'Pass')}
                  </button>
                  <button
                    type="button"
                    data-testid="forum-homework-status-revision-btn"
                    onClick={() =>
                      setGradeStatusByQid((prev) => ({ ...prev, [q.id]: 'revision_requested' }))
                    }
                    className={`min-h-[30px] rounded-md px-2.5 py-1 transition-colors ${
                      statusVal === 'revision_requested'
                        ? 'bg-amber-600 text-white'
                        : 'text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {tr('Cần làm lại', 'Revise')}
                  </button>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {['10', '9.5', '9', '8.5', '8', '7.5', '7'].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  data-testid={`forum-grade-chip-${chip}`}
                  onClick={() =>
                    setGradeScoreByQid((prev) => ({ ...prev, [q.id]: chip }))
                  }
                  className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                    scoreVal === chip
                      ? 'border-red-800 bg-red-800 text-white'
                      : 'border-amber-300 bg-white text-stone-800 hover:bg-amber-100'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <textarea
            rows={3}
            aria-label={tr('Nội dung giải đáp cho học viên', 'Answer for the student')}
            data-testid="teacher-forum-answer-textarea"
            value={answerContentByQid[q.id] || ''}
            onChange={(e) => {
              const nextVal = e.target.value;
              setAnswerContentByQid((prev) => ({ ...prev, [q.id]: nextVal }));
            }}
            placeholder={
              isHwCard
                ? tr('Nhận xét bài làm cho học viên...', 'Write feedback for the student...')
                : tr('Nhập câu trả lời cho học viên...', 'Write an answer for the student...')
            }
            className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-red-800 focus:outline-none"
          />
        </div>

        {isUploadingVideo && (
          <div
            data-testid="teacher-forum-video-progress"
            className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/60 p-2.5"
          >
            <div className="h-2 w-full overflow-hidden rounded-full bg-amber-200">
              <div
                className="h-full rounded-full bg-red-800 transition-[width] duration-200"
                style={{ width: `${videoUploadProgress}%` }}
              />
            </div>
            <p className="text-[11px] font-bold text-red-900">
              {tr('Đang tải video:', 'Uploading video:')} {videoUploadProgress}%
            </p>
          </div>
        )}

        {qVideoUrl && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-900">
              <span className="truncate font-semibold">
                ✓ {tr('Đã đính kèm video hướng dẫn (+5đ)', 'Guide video attached (+5 pts)')}
              </span>
              <button
                type="button"
                onClick={() =>
                  setAnswerVideoByQid((prev) => {
                    const next = { ...prev };
                    delete next[q.id];
                    return next;
                  })
                }
                className="text-stone-500 hover:text-red-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <video
              controls
              playsInline
              preload="none"
              src={resolveUploadedMediaUrl(qVideoUrl)}
              className="max-h-44 w-full max-w-sm rounded-lg border border-stone-300 bg-black"
            />
          </div>
        )}

        {qAudio && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950">
              <span className="inline-flex items-center gap-1.5 truncate font-semibold">
                <Mic className="h-3.5 w-3.5 text-red-800" />
                {tr('Đã đính kèm ghi âm đọc mẫu (+2đ)', 'Pronunciation audio attached (+2 pts)')}
              </span>
              <button
                type="button"
                onClick={() =>
                  setAnswerAudioByQid((prev) => {
                    const next = { ...prev };
                    delete next[q.id];
                    return next;
                  })
                }
                className="text-stone-500 hover:text-red-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <audio
              controls
              preload="none"
              src={qAudio.previewUrl || resolveUploadedMediaUrl(qAudio.url)}
              className="h-8 w-full"
            />
          </div>
        )}

        {voiceRecorderForQid === q.id && (
          <div className="rounded-xl border border-red-200 bg-red-50/40 p-2.5">
            <VoiceRecorder
              context="homework"
              submitLabel={
                isUploadingVoiceAudio
                  ? tr('Đang tải lên...', 'Uploading...')
                  : tr('Đính kèm bản thu (+2đ)', 'Attach voice (+2 pts)')
              }
              onSendVoice={(blob, _dur, previewUrl) => {
                void handleUploadVoiceAudio(q.id, blob, previewUrl);
              }}
              onCancel={() => setVoiceRecorderForQid(null)}
            />
          </div>
        )}

        {qAttachments.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {qAttachments.map((att) => (
              <span
                key={att.id}
                data-testid={`teacher-forum-staged-attachment-${att.name}`}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700"
              >
                {att.name}
                <button
                  type="button"
                  onClick={() =>
                    setAnswerAttachmentsByQid((prev) => ({
                      ...prev,
                      [q.id]: (prev[q.id] || []).filter((x) => x.id !== att.id),
                    }))
                  }
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-1 sm:items-center">
            <label className="flex min-h-[36px] min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 transition-colors hover:border-red-300 hover:bg-red-50/30 sm:flex-initial">
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-stone-500" />
              <span className="truncate">
                {isUploadingVideo
                  ? `Video ${videoUploadProgress}%...`
                  : isUploadingAttachment
                  ? tr('Đang tải...', 'Uploading...')
                  : tr('Video (+5đ) / Tệp', 'Video (+5) / File')}
              </span>
              <input
                type="file"
                accept="image/*,audio/*,video/*"
                data-testid="teacher-forum-extra-attachment-input"
                disabled={isUploadingVideo || isUploadingAttachment}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUnifiedAttachmentUpload(f, q);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>

            <button
              type="button"
              data-testid="teacher-forum-voice-record-btn"
              onClick={() =>
                setVoiceRecorderForQid((prev) => (prev === q.id ? null : q.id))
              }
              className="inline-flex min-h-[36px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-900 hover:bg-red-100 sm:shrink-0"
            >
              <Mic className="h-3.5 w-3.5 shrink-0 text-red-800" />
              <span className="truncate">{tr('Ghi âm (+2đ)', 'Voice (+2)')}</span>
            </button>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            {showCancel && (
              <button
                type="button"
                onClick={() => setActiveQuestionId(null)}
                className="min-h-[38px] rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-50"
              >
                {tr('Hủy', 'Cancel')}
              </button>
            )}
            <button
              type="submit"
              data-testid="teacher-submit-forum-answer-btn"
              disabled={
                answerMutation.isPending ||
                isUploadingVideo ||
                isUploadingAttachment ||
                isUploadingVoiceAudio
              }
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-emerald-800 disabled:opacity-50 sm:flex-initial"
            >
              {answerMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>
                {isHwCard
                  ? tr('Chấm & Gửi', 'Grade & Send')
                  : tr('Gửi trả lời', 'Send')}
              </span>
            </button>
          </div>
        </div>
      </form>
    );
  };

  return (
    <div data-testid="teacher-forum-inbox" className="w-full min-w-0 space-y-2">
      {/* Flat Minimal Points Header */}
      <div
        data-testid="teacher-forum-leaderboard"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 pb-2 text-xs text-stone-600"
      >
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="inline-flex items-center gap-1 font-semibold text-stone-900">
            <Trophy className="h-3.5 w-3.5 shrink-0 text-red-800" />
            <span data-testid="teacher-forum-my-points" className="font-bold text-stone-950">
              {myLeaderboardEntry
                ? `${myLeaderboardEntry.monthlyPoints ?? myLeaderboardEntry.totalPoints} ${tr('điểm', 'pts')}`
                : tr('0 điểm', '0 pts')}
            </span>
            {myRank ? ` · ${tr(`Hạng #${myRank}`, `Rank #${myRank}`)}` : ''}
          </span>
          {myLeaderboardEntry && (
            <span className="hidden text-[11px] text-stone-500 sm:inline">
              · {tr(`Hôm nay ${myLeaderboardEntry.todayDirectPointsUsed}/${myLeaderboardEntry.dailyDirectPointsCap}đ`, `Today ${myLeaderboardEntry.todayDirectPointsUsed}/${myLeaderboardEntry.dailyDirectPointsCap}`)}
            </span>
          )}
          {periodType === 'month' && periodLock?.locked && (
            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-stone-700">
              <Lock className="h-2.5 w-2.5" />
              {tr('Đã chốt', 'Locked')}
            </span>
          )}
          <span
            data-testid="teacher-forum-points-policy-notice"
            className="text-[11px] text-stone-400"
          >
            ({tr('không tự động quy đổi thành lương', 'evaluation only')})
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3 text-[11.5px]">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              data-testid="teacher-forum-period-month-btn"
              onClick={() => setPeriodType('month')}
              className={`touch-manipulation ${
                periodType === 'month'
                  ? 'font-bold text-red-800 underline underline-offset-4'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              {tr('Tháng', 'Month')}
            </button>
            <span className="text-stone-300">·</span>
            <button
              type="button"
              data-testid="teacher-forum-period-week-btn"
              onClick={() => setPeriodType('week')}
              className={`touch-manipulation ${
                periodType === 'week'
                  ? 'font-bold text-red-800 underline underline-offset-4'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              {tr('Tuần', 'Week')}
            </button>
          </div>

          <button
            type="button"
            data-testid="teacher-forum-open-leaderboard-btn"
            onClick={() => setLeaderboardModalOpen(true)}
            className="font-semibold text-red-800 touch-manipulation hover:underline"
          >
            {tr('Xếp hạng →', 'Leaderboard →')}
          </button>
        </div>
      </div>

      {/* Flat Hairline Filter Toolbar */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-2.5 overflow-x-auto whitespace-nowrap border-b border-stone-200 sm:gap-4">
          {(
            [
              { id: 'unanswered', label: tr(`Chưa trả lời (${summary.unansweredCount})`, `Unanswered (${summary.unansweredCount})`) },
              { id: 'answered', label: tr(`Đã trả lời (${summary.answeredCount})`, `Answered (${summary.answeredCount})`) },
              { id: 'resolved', label: tr(`Đã hiểu bài (${summary.resolvedCount})`, `Resolved (${summary.resolvedCount})`) },
              { id: 'all', label: tr(`Tất cả (${summary.total})`, `All (${summary.total})`) },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`teacher-forum-filter-${tab.id}`}
              onClick={() => setStatusFilter(tab.id)}
              className={`-mb-px inline-flex min-h-[36px] shrink-0 items-center border-b-2 px-0.5 text-[11.5px] font-semibold whitespace-nowrap touch-manipulation transition-colors sm:text-xs ${
                statusFilter === tab.id
                  ? 'border-red-800 text-stone-950'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex shrink-0 items-center gap-2 text-[11.5px]">
            {(
              [
                { id: 'all', label: tr('Tất cả', 'All') },
                {
                  id: 'homework',
                  label:
                    summary.homeworkPendingCount > 0
                      ? tr(`Bài tập (${summary.homeworkPendingCount})`, `Homework (${summary.homeworkPendingCount})`)
                      : tr('Bài tập', 'Homework'),
                },
                { id: 'qa', label: tr('Hỏi đáp', 'Q&A') },
              ] as const
            ).map((tp, idx) => (
              <React.Fragment key={tp.id}>
                {idx > 0 && <span className="text-stone-300">·</span>}
                <button
                  type="button"
                  data-testid={`teacher-forum-type-${tp.id}`}
                  onClick={() => setEntryTypeFilter(tp.id)}
                  className={`min-h-[30px] whitespace-nowrap touch-manipulation transition-colors ${
                    entryTypeFilter === tp.id
                      ? 'font-bold text-stone-950'
                      : 'text-stone-500 hover:text-stone-900'
                  }`}
                >
                  {tp.label}
                </button>
              </React.Fragment>
            ))}
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
            <select
              aria-label={tr('Lọc theo khóa học', 'Filter by course')}
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="min-h-[34px] min-w-[115px] flex-1 truncate rounded-lg border border-stone-200 bg-transparent px-2 py-1 text-xs text-stone-800 sm:flex-initial sm:max-w-[165px]"
            >
              <option value="ALL">{tr('Tất cả khóa', 'All courses')}</option>
              {(coursesQuery.data || DEMO_COURSES).map((c) => (
                <option key={c.id} value={c.id}>
                  {translateCourseTitle(c.title, lang)}
                </option>
              ))}
            </select>

            {availableLessons.length > 0 && (
              <select
                aria-label={tr('Lọc theo bài học', 'Filter by lesson')}
                data-testid="teacher-forum-lesson-filter"
                value={lessonFilter}
                onChange={(e) => setLessonFilter(e.target.value)}
                className="min-h-[34px] shrink-0 rounded-lg border border-stone-200 bg-transparent px-2 py-1 text-xs text-stone-800"
              >
                <option value="ALL">{tr('Tất cả bài', 'All lessons')}</option>
                {availableLessons.map((ln) => (
                  <option key={ln} value={String(ln)}>
                    {tr(`Bài ${ln}`, `Lesson ${ln}`)}
                  </option>
                ))}
              </select>
            )}

            <div className="relative min-w-[130px] flex-1 sm:w-44 sm:flex-initial">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr('Tìm câu hỏi, học viên...', 'Search...')}
                className="min-h-[34px] w-full min-w-0 rounded-lg border border-stone-200 bg-white pr-2.5 pl-8 text-xs text-stone-900 focus:border-red-800 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Frameless Compact Thread Stream (matches Student 1:1) */}
      {forumQuery.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-stone-500">
          <Loader2 className="h-4 w-4 animate-spin text-red-800" />
          <span>{tr('Đang tải câu hỏi...', 'Loading questions...')}</span>
        </div>
      ) : questions.length === 0 ? (
        <div className="p-8 text-center text-xs text-stone-500">
          <p className="font-semibold text-stone-700">
            {tr('Chưa có câu hỏi nào trong mục này', 'No questions yet')}
          </p>
        </div>
      ) : (
        <div data-testid="teacher-forum-compact-list" className="space-y-4">
          {lessonGroups.map((group) => {
            const countParts: string[] = [];
            if (group.hwCount > 0) {
              countParts.push(tr(`${group.hwCount} bài tập`, `${group.hwCount} hw`));
            }
            if (group.qaCount > 0) {
              countParts.push(tr(`${group.qaCount} hỏi đáp`, `${group.qaCount} Q&A`));
            }

            return (
              <section
                key={group.key}
                data-testid={`teacher-forum-lesson-group-${group.courseId || 'unknown'}-${group.lessonNum}`}
              >
                <div
                  className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 pt-1.5 pb-1.5"
                  title={`${group.courseTitle} · ${group.lessonHeading}`}
                >
                  <h3 className="text-xs font-bold text-stone-900">
                    {group.compactCourse
                      ? `${group.compactCourse} · ${group.lessonHeading}`
                      : group.lessonHeading}
                  </h3>
                  {countParts.length > 0 && (
                    <span className="text-[11px] font-medium text-stone-500">
                      {countParts.join(' · ')}
                    </span>
                  )}
                </div>

                <div className="divide-y divide-stone-200/70">
                  {group.items.map((q) => {
                    const isAnswering = activeQuestionId === q.id;
                    const tsBadge = formatTimestampBadge(q.video_timestamp_seconds);
                    const isHomework =
                      q.entry_type === 'homework_submission' || Boolean(q.homework_id);
                    const hwSummary = isHomework ? parseHomeworkSummary(q, lang) : null;
                    const isDetailExpanded = Boolean(expandedDetailMap[q.id]);

                    return (
                      <div
                        key={q.id}
                        data-testid={`teacher-forum-question-${q.id}`}
                        className="py-2.5"
                      >
                        {/* Line 1: Entry type badge + Student + time + ONE calm status */}
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                            <ForumEntryTypeBadge
                              isHomework={isHomework}
                              lang={lang}
                              testId={
                                isHomework
                                  ? `teacher-forum-type-tag-${q.id}`
                                  : `teacher-forum-qa-tag-${q.id}`
                              }
                            />
                            <strong className="truncate text-[12.5px] font-semibold text-stone-900">
                              {q.student_name || q.student_email}
                            </strong>
                            <span className="shrink-0 text-[11px] text-stone-400">
                              · {formatRelativeTime(q.created_at)}
                            </span>
                            <span className="sr-only">
                              <span data-testid={`teacher-forum-course-badge-${q.id}`}>
                                {group.compactCourse}
                              </span>{' '}
                              <span data-testid={`teacher-forum-lesson-badge-${q.id}`}>
                                {tr(`Bài ${group.lessonNum}`, `Lesson ${group.lessonNum}`)}
                                {q.lesson_title_snapshot && (
                                  <>
                                    {new RegExp(
                                      `^(?:bài|lesson)\\s*${group.lessonNum}\\b`,
                                      'i'
                                    ).test(q.lesson_title_snapshot.trim())
                                      ? ` · ${q.lesson_title_snapshot}`
                                      : `: ${q.lesson_title_snapshot}`}
                                  </>
                                )}
                              </span>
                            </span>
                            {tsBadge && (
                              <button
                                type="button"
                                data-testid={`teacher-forum-ts-btn-${q.id}`}
                                onClick={() =>
                                  navigate(
                                    `/learning?courseId=${encodeURIComponent(
                                      q.course_id || group.courseId || ''
                                    )}&lesson=${encodeURIComponent(
                                      String(q.lesson_num || group.lessonNum || 1)
                                    )}&unitId=${encodeURIComponent(
                                      String(q.unit_id || '')
                                    )}&tab=forum&questionId=${encodeURIComponent(q.id)}&t=${encodeURIComponent(
                                      String(Math.max(0, Math.floor(Number(q.video_timestamp_seconds) || 0)))
                                    )}`
                                  )
                                }
                                title={tr('Mở video đúng đoạn thời gian này', 'Open video at this timestamp')}
                                className="inline-flex items-center gap-0.5 rounded bg-red-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-red-800 hover:bg-red-100"
                              >
                                <PlayCircle className="h-3 w-3 shrink-0" />
                                <span>{tsBadge}</span>
                              </button>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
                            {isHomework ? (
                              <span
                                data-testid={`teacher-forum-hw-badge-${q.id}`}
                                className={
                                  q.homework_status === 'revision_requested'
                                    ? 'font-semibold text-red-800'
                                    : q.homework_status === 'graded' ||
                                      (q.homework_score !== null && q.homework_score !== undefined)
                                    ? 'rounded bg-stone-100 px-1.5 py-0.5 font-bold text-stone-900'
                                    : 'font-semibold text-red-800'
                                }
                              >
                                {q.homework_status === 'revision_requested'
                                  ? tr('Làm lại', 'Revision')
                                  : q.homework_status === 'graded' ||
                                    (q.homework_score !== null && q.homework_score !== undefined)
                                  ? q.homework_score !== null && q.homework_score !== undefined
                                    ? `${q.homework_score}/10`
                                    : tr('Đã chấm', 'Graded')
                                  : tr('Bài tập cần chấm', 'Homework to grade')}
                              </span>
                            ) : q.status === 'resolved' ? (
                              <span className="inline-flex items-center gap-0.5 font-medium text-stone-500">
                                <CheckCircle2 className="h-3 w-3 shrink-0 text-stone-600" />
                                {tr('Đã hiểu bài', 'Resolved')}
                              </span>
                            ) : q.status === 'claimed' ? (
                              <span
                                data-testid={`teacher-forum-claimed-badge-${q.id}`}
                                className="inline-flex items-center gap-1 font-medium text-stone-700"
                              >
                                <UserCheck className="h-3 w-3 shrink-0" />
                                {q.claimed_by_teacher_name ||
                                  q.claimed_by_teacher_id ||
                                  tr('Giáo viên KTN', 'KTN Teacher')}
                                {typeof q.claimRemainingMinutes === 'number' &&
                                q.claimRemainingMinutes > 0
                                  ? ` · ${tr(`${q.claimRemainingMinutes}p`, `${q.claimRemainingMinutes}m`)}`
                                  : ''}
                              </span>
                            ) : q.status === 'answered' ? (
                              <span className="font-medium text-stone-500">
                                {tr('Đã trả lời', 'Answered')} ({q.answer_count || q.answers?.length || 1})
                              </span>
                            ) : q.slaStatus === 'overdue_12h' ? (
                              <span className="inline-flex items-center gap-0.5 font-semibold text-red-800">
                                <Flame className="h-3 w-3 shrink-0" />
                                {tr('Tồn >12h (+3đ)', '>12h (+3)')}
                              </span>
                            ) : q.slaStatus === 'warn_2h' ? (
                              <span className="inline-flex items-center gap-0.5 font-medium text-red-800">
                                <Clock className="h-3 w-3 shrink-0" />
                                {tr('Chờ >2h', '>2h')}
                              </span>
                            ) : (
                              <span className="font-medium text-red-800">
                                {tr('Chờ giải đáp', 'Pending')}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Line 2: Homework goes straight to 1-line summary; Q&A shows non-duplicate title + body */}
                        <div className="mt-0.5">
                          {hwSummary ? (
                            <ForumHomeworkSummaryRow
                              question={q}
                              lang={lang}
                              expanded={isDetailExpanded}
                              onToggleExpand={() =>
                                setExpandedDetailMap((prev) => ({
                                  ...prev,
                                  [q.id]: !prev[q.id],
                                }))
                              }
                            />
                          ) : (() => {
                            const { displayTitle, displayContent } = getCleanQuestionDisplay(
                              q.title,
                              q.content
                            );
                            return (
                              <>
                                {displayTitle && (
                                  <h4 className="text-[13.5px] font-semibold leading-[1.35] text-stone-900">
                                    {displayTitle}
                                  </h4>
                                )}
                                {displayContent && (
                                  <div>
                                    <p
                                      className={`${
                                        displayTitle
                                          ? 'mt-0.5 text-[13px] text-stone-600'
                                          : 'text-[13px] text-stone-800'
                                      } whitespace-pre-wrap leading-[1.45] ${
                                        isDetailExpanded ? '' : 'line-clamp-2'
                                      }`}
                                    >
                                      {displayContent}
                                    </p>
                                    {(displayContent.length > 140 ||
                                      displayContent.includes('\n')) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedDetailMap((prev) => ({
                                            ...prev,
                                            [q.id]: !prev[q.id],
                                          }))
                                        }
                                        className="mt-0.5 text-[11px] font-medium text-red-800 hover:underline"
                                      >
                                        {isDetailExpanded
                                          ? tr('Thu gọn', 'Show less')
                                          : tr('Xem thêm', 'Read more')}
                                      </button>
                                    )}
                                  </div>
                                )}
                                {Array.isArray(q.attachments) && q.attachments.length > 0 && (
                                  <ForumCompactMediaStrip attachments={q.attachments} lang={lang} />
                                )}
                              </>
                            );
                          })()}

                          {renderQuestionActions(q, isAnswering)}
                        </div>

                        {/* Line 3: Frameless thread rail */}
                        <ForumCommentThread
                          questionId={q.id}
                          answers={q.answers || []}
                          lang={lang}
                          forceExpandAll={isAnswering}
                          answerCardTestIdPrefix="teacher-forum-answer-item"
                          videoTestIdPrefix="teacher-forum-answer-video"
                          audioTestIdPrefix="teacher-forum-answer-audio"
                          showHelpfulCountInHeader={true}
                          composerSlot={isAnswering ? renderComposerForm(q, true) : undefined}
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {forumQuery.data?.pagination?.hasMore && (
            <div className="pt-2 text-center">
              <button
                type="button"
                data-testid="teacher-forum-load-more-btn"
                onClick={() => setPageLimit((prev) => prev + 20)}
                disabled={forumQuery.isFetching}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
              >
                {forumQuery.isFetching ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{tr('Đang tải thêm...', 'Loading more...')}</span>
                  </>
                ) : (
                  <span>{tr('Xem thêm', 'Load more')}</span>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Leaderboard & Scoring Rules Modal */}
      {leaderboardModalOpen && (
        <div
          data-testid="teacher-forum-leaderboard-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:p-5">
            <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3">
              <div className="flex min-w-0 items-center gap-1.5">
                <Trophy className="h-4 w-4 shrink-0 text-amber-600" />
                <h3 className="truncate font-display text-sm font-bold text-stone-900 sm:text-base">
                  {tr('Bảng thi đua', 'Leaderboard')}
                </h3>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <input
                  type="month"
                  aria-label={tr('Chọn tháng thống kê', 'Select stats month')}
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-stone-300 bg-white px-2 py-1 text-xs font-bold text-stone-800"
                />
                <button
                  type="button"
                  onClick={() => setLeaderboardModalOpen(false)}
                  aria-label={tr('Đóng bảng xếp hạng', 'Close leaderboard')}
                  className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setPeriodType('month')}
                  className={`min-h-[34px] rounded-lg px-3 py-1 transition-colors ${
                    periodType === 'month' ? 'bg-red-800 text-white' : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {tr('Tháng', 'Monthly')}
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodType('week')}
                  className={`min-h-[34px] rounded-lg px-3 py-1 transition-colors ${
                    periodType === 'week' ? 'bg-red-800 text-white' : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {tr('Tuần', 'Weekly')}
                </button>
              </div>
              {periodType === 'month' && periodLock?.locked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                  <Lock className="h-3 w-3" />
                  {tr('Đã chốt sổ', 'Finalized')}
                </span>
              )}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-2">
                <p className="text-[10.5px] font-semibold text-stone-500">
                  {tr('Trả lời', 'Replies')}
                </p>
                <p className="mt-0.5 font-display text-base font-bold text-stone-900">
                  {myLeaderboardEntry?.answersCount || 0}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-2">
                <p className="text-[10.5px] font-semibold text-stone-500">
                  {tr('Nhanh <2h', 'Fast <2h')}
                </p>
                <p className="mt-0.5 font-display text-base font-bold text-sky-800">
                  {myLeaderboardEntry?.fastResponsesCount || 0}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-2">
                <p className="text-[10.5px] font-semibold text-stone-500">
                  {tr('Video / Âm', 'Video/Audio')}
                </p>
                <p className="mt-0.5 font-display text-base font-bold text-red-800">
                  {myLeaderboardEntry?.videoGuidesCount || 0}/{myLeaderboardEntry?.audioGuidesCount || 0}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-2">
                <p className="text-[10.5px] font-semibold text-stone-500">
                  {tr('Hiểu bài ✓', 'Understood ✓')}
                </p>
                <p className="mt-0.5 font-display text-base font-bold text-emerald-700">
                  {myLeaderboardEntry?.acceptedAnswersCount || 0}
                </p>
              </div>
            </div>

            <div className="mt-3">
              <p className="mb-1.5 text-xs font-bold text-stone-800">
                {periodType === 'week'
                  ? tr('Top tuần này', 'Weekly Top')
                  : tr(`Top tháng ${selectedMonth}`, `Top · ${selectedMonth}`)}
              </p>
              {leaderboardRows.length === 0 ? (
                <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 py-5 text-center text-xs text-stone-500">
                  {tr('Chưa có điểm trong kỳ này.', 'No points yet for this period.')}
                </p>
              ) : (
                <div className="divide-y divide-stone-100 rounded-xl border border-stone-200 px-3">
                  {leaderboardRows.slice(0, 5).map((row, idx) => (
                    <div
                      key={row.teacherId || row.teacherEmail || idx}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold ${
                            idx === 0
                              ? 'bg-amber-400 text-stone-950'
                              : idx === 1
                              ? 'bg-stone-300 text-stone-900'
                              : idx === 2
                              ? 'bg-amber-700 text-white'
                              : 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1">
                            <p className="truncate font-bold text-stone-900">{row.teacherName}</p>
                            {Array.isArray(row.badges) &&
                              row.badges.slice(0, 2).map((b) => (
                                <span
                                  key={b.id}
                                  className="rounded-full bg-amber-100 px-1.5 py-0.2 text-[9.5px] font-bold text-amber-950"
                                >
                                  {b.label}
                                </span>
                              ))}
                          </div>
                          <p className="truncate text-[11px] text-stone-500">
                            {row.answersCount} {tr('trả lời', 'replies')} · {row.videoGuidesCount}{' '}
                            {tr('video', 'videos')} · {row.audioGuidesCount || 0}{' '}
                            {tr('ghi âm', 'audio')} · {row.acceptedAnswersCount}{' '}
                            {tr('hiểu bài', 'accepted')}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-red-50 px-2.5 py-1 font-display text-xs font-extrabold text-red-900">
                        {row.periodPoints ?? row.monthlyPoints ?? row.totalPoints} {tr('điểm', 'pts')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-3 space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 text-[11px] text-stone-700">
              <div className="grid grid-cols-2 gap-1.5 font-semibold">
                <span className="rounded-lg bg-white/90 px-2 py-1 text-stone-800 ring-1 ring-amber-200/70">
                  {tr('+5đ Trả lời đầu', '+5 First reply')}
                </span>
                <span className="rounded-lg bg-white/90 px-2 py-1 text-stone-800 ring-1 ring-amber-200/70">
                  {tr('+3đ Nhanh <2h', '+3 Fast <2h')}
                </span>
                <span className="rounded-lg bg-white/90 px-2 py-1 text-stone-800 ring-1 ring-amber-200/70">
                  {tr('+5đ Video', '+5 Video')}
                </span>
                <span className="rounded-lg bg-white/90 px-2 py-1 text-stone-800 ring-1 ring-amber-200/70">
                  {tr('+2đ Ghi âm', '+2 Voice')}
                </span>
                <span className="rounded-lg bg-white/90 px-2 py-1 text-stone-800 ring-1 ring-amber-200/70">
                  {tr('+10đ Hiểu bài', '+10 Accepted')}
                </span>
                <span className="rounded-lg bg-white/90 px-2 py-1 text-stone-800 ring-1 ring-amber-200/70">
                  {tr('+2đ Hữu ích', '+2 Helpful')}
                </span>
                <span className="rounded-lg bg-white/90 px-2 py-1 text-stone-800 ring-1 ring-amber-200/70">
                  {tr('+3đ Giải cứu >12h', '+3 Rescue >12h')}
                </span>
                <span className="rounded-lg bg-white/90 px-2 py-1 text-amber-950 ring-1 ring-amber-300">
                  {tr('Trần 50đ/ngày', 'Cap 50 pts/day')}
                </span>
              </div>
              <p className="text-[11px] font-medium text-amber-950">
                {tr(
                  'Điểm xét thưởng chuyên môn, không tự động quy đổi thành lương.',
                  'Points for academic recognition only, not converted to salary.'
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};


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
  ThumbsUp,
  X,
  PlayCircle,
  Trophy,
  Mic,
  Lock,
  Flame,
  Award,
} from 'lucide-react';
import { ktnApi, resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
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
  KtnCourse,
  KtnForumAnswer,
  KtnForumAttachment,
  KtnForumLeaderboardResponse,
  KtnForumQuestion,
} from '@/types/ktn.types';

function formatTimestampBadge(seconds?: number | null): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  const s = Math.floor(seconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function detectAttachmentKind(
  rawType?: string | null,
  rawUrl?: string | null
): 'image' | 'audio' | 'video' | 'file' {
  const t = String(rawType || '').toLowerCase();
  const u = String(rawUrl || '').toLowerCase();
  if (
    t === 'image' ||
    t.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(u)
  ) {
    return 'image';
  }
  if (
    t === 'audio' ||
    t.startsWith('audio/') ||
    /\.(mp3|wav|m4a|ogg|aac)(\?|$)/i.test(u)
  ) {
    return 'audio';
  }
  if (
    t === 'video' ||
    t.startsWith('video/') ||
    /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u)
  ) {
    return 'video';
  }
  return 'file';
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
  const [statusFilter, setStatusFilter] = useState<string>(() =>
    deepLinkedQuestionId ? 'all' : 'unanswered'
  );
  const [entryTypeFilter, setEntryTypeFilter] = useState<'all' | 'homework' | 'qa'>('all');
  const [courseFilter, setCourseFilter] = useState<string>('ALL');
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
      debouncedSearchQuery,
      isDemoMode,
      isDemoMode ? lang : 'live',
    ],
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
        };
      }
      return ktnApi.getForumQuestions({
        courseId: courseFilter !== 'ALL' ? courseFilter : undefined,
        entryType: entryTypeFilter !== 'all' ? entryTypeFilter : undefined,
        status:
          statusFilter === 'unanswered'
            ? 'unanswered'
            : statusFilter !== 'all'
            ? statusFilter
            : undefined,
        search: debouncedSearchQuery.trim() || undefined,
      });
    },
    staleTime: 10000,
    refetchInterval: isDemoMode ? false : 20000,
    refetchIntervalInBackground: false,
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
    const maxBytes = 100 * 1024 * 1024;
    if (file.size > maxBytes) {
      addToast({
        title: tr('Video vượt quá 100 MB', 'Video exceeds 100 MB'),
        description: tr(
          'Vui lòng chọn video hướng dẫn ngắn (MP4/MOV/WebM) dưới 100 MB.',
          'Please choose a short guide video (MP4/MOV/WebM) under 100 MB.'
        ),
        variant: 'error',
      });
      return;
    }
    setIsUploadingVideo(true);
    setVideoUploadProgress(1);
    try {
      const uploadRes = await ktnApi.uploadFileWithProgress(file, (pct: number) => {
        setVideoUploadProgress(pct);
      });
      setAnswerVideoByQid((prev) => ({
        ...prev,
        [question.id]: {
          url: uploadRes.fileUrl,
          size: uploadRes.size || file.size,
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
    const maxBytes = 20 * 1024 * 1024;
    if (file.size > maxBytes) {
      addToast({
        title: tr('Tệp đính kèm quá lớn', 'Attachment too large'),
        description: tr(
          'Ảnh/âm thanh đính kèm tối đa 20 MB.',
          'Image/audio attachments must be under 20 MB.'
        ),
        variant: 'error',
      });
      return;
    }
    setIsUploadingAttachment(true);
    try {
      const uploadRes = await ktnApi.uploadFileWithProgress(file);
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
        const uploadRes = await ktnApi.uploadFileWithProgress(audioFile);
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
    const rawList = forumQuery.data?.questions || [];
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
  }, [forumQuery.data?.questions, localQuestionPatches, lang]);

  const isPendingHw = (q: KtnForumQuestion) =>
    (q.entry_type === 'homework_submission' || Boolean(q.homework_id)) &&
    q.homework_status === 'pending' &&
    q.status !== 'answered' &&
    q.status !== 'resolved';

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
      if (statusFilter === 'unanswered') {
        const ansCount = q.answer_count || q.answers?.length || 0;
        if (!isPendingHw(q) && (ansCount > 0 || q.status === 'answered' || q.status === 'resolved')) {
          return false;
        }
      } else if (statusFilter === 'answered') {
        const ansCount = q.answer_count || q.answers?.length || 0;
        if (isPendingHw(q) || (ansCount === 0 && q.status !== 'answered' && q.status !== 'resolved')) {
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
  }, [allNormalizedQuestions, entryTypeFilter, courseFilter, statusFilter, searchQuery]);

  const summary = useMemo(() => {
    const rawSummary = (forumQuery.data?.summary || {}) as Record<
      string,
      number | undefined
    >;
    const openCount = Number(rawSummary.openCount ?? 0) || 0;
    const claimedCount = Number(rawSummary.claimedCount ?? 0) || 0;
    const rawUnanswered =
      rawSummary.unansweredCount !== undefined
        ? Number(rawSummary.unansweredCount) || 0
        : openCount + claimedCount;

    const computedUnanswered = allNormalizedQuestions.filter(
      (q) =>
        isPendingHw(q) ||
        ((q.answer_count || q.answers?.length || 0) === 0 &&
          q.status !== 'answered' &&
          q.status !== 'resolved')
    ).length;
    const computedAnswered = allNormalizedQuestions.filter(
      (q) =>
        !isPendingHw(q) &&
        ((q.answer_count || q.answers?.length || 0) > 0 ||
          q.status === 'answered' ||
          q.status === 'resolved')
    ).length;
    const computedResolved = allNormalizedQuestions.filter(
      (q) => q.status === 'resolved' || Boolean(q.accepted_answer_id)
    ).length;

    const hasPatches = Object.keys(localQuestionPatches).length > 0;
    return {
      total: hasPatches
        ? allNormalizedQuestions.length
        : Number(rawSummary.total ?? allNormalizedQuestions.length) || 0,
      unansweredCount: hasPatches
        ? computedUnanswered
        : rawUnanswered || computedUnanswered,
      answeredCount: hasPatches
        ? computedAnswered
        : Number(rawSummary.answeredCount ?? computedAnswered) || 0,
      resolvedCount: hasPatches
        ? computedResolved
        : Number(rawSummary.resolvedCount ?? computedResolved) || 0,
      homeworkPendingCount:
        rawSummary.homeworkPendingCount !== undefined && !hasPatches
          ? Number(rawSummary.homeworkPendingCount) || 0
          : allNormalizedQuestions.filter(
              (q) =>
                (q.entry_type === 'homework_submission' || Boolean(q.homework_id)) &&
                q.status !== 'answered' &&
                q.status !== 'resolved' &&
                q.homework_status !== 'graded'
            ).length,
    };
  }, [forumQuery.data?.summary, allNormalizedQuestions, localQuestionPatches]);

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

  return (
    <div data-testid="teacher-forum-inbox" className="w-full min-w-0 space-y-3">
      {/* Slim Contribution Banner + Top 3 Showcase */}
      <div
        data-testid="teacher-forum-leaderboard"
        className="space-y-2 rounded-2xl border border-amber-200/90 bg-amber-50/75 px-3 py-2.5 shadow-2xs sm:px-3.5"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-stone-900">
              <Trophy className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                <span data-testid="teacher-forum-my-points" className="font-extrabold text-red-900">
                  {myLeaderboardEntry
                    ? `${myLeaderboardEntry.monthlyPoints ?? myLeaderboardEntry.totalPoints} ${tr('điểm', 'pts')}`
                    : tr('0 điểm', '0 pts')}
                </span>
                {myRank ? ` · ${tr(`Hạng #${myRank}`, `Rank #${myRank}`)}` : ''}
              </span>
            </span>

            {myLeaderboardEntry && (
              <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10.5px] font-bold text-stone-700 ring-1 ring-amber-200">
                {tr(
                  `Hôm nay: ${myLeaderboardEntry.todayDirectPointsUsed}/${myLeaderboardEntry.dailyDirectPointsCap}đ`,
                  `Today: ${myLeaderboardEntry.todayDirectPointsUsed}/${myLeaderboardEntry.dailyDirectPointsCap}`
                )}
              </span>
            )}

            {periodType === 'month' && periodLock?.locked && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-900">
                <Lock className="h-3 w-3" />
                {tr('Đã chốt', 'Locked')}
              </span>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 sm:justify-end">
            <div className="inline-flex rounded-xl border border-amber-200 bg-white p-0.5 text-xs font-bold">
              <button
                type="button"
                data-testid="teacher-forum-period-month-btn"
                onClick={() => setPeriodType('month')}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 transition-colors ${
                  periodType === 'month' ? 'bg-red-800 text-white' : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                {tr('Tháng', 'Month')}
              </button>
              <button
                type="button"
                data-testid="teacher-forum-period-week-btn"
                onClick={() => setPeriodType('week')}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 transition-colors ${
                  periodType === 'week' ? 'bg-red-800 text-white' : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                {tr('Tuần', 'Week')}
              </button>
            </div>

            <button
              type="button"
              data-testid="teacher-forum-open-leaderboard-btn"
              onClick={() => setLeaderboardModalOpen(true)}
              className="inline-flex min-h-[38px] shrink-0 items-center rounded-xl bg-white px-2.5 py-1 text-xs font-bold text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100/60 hover:text-red-900"
            >
              {tr('Xếp hạng →', 'Leaderboard →')}
            </button>
          </div>
        </div>

        <p
          data-testid="teacher-forum-points-policy-notice"
          className="text-[11px] leading-snug text-amber-900/80"
        >
          {tr(
            'Điểm xét thưởng chuyên môn, không tự động quy đổi thành lương.',
            'Academic evaluation only, not auto-converted to salary.'
          )}
        </p>

        {top3Leaders.length > 0 && (
          <div
            data-testid="teacher-forum-top3-strip"
            className="flex items-center gap-2 overflow-x-auto whitespace-nowrap border-t border-amber-200/70 pt-2 pb-0.5"
          >
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-extrabold text-amber-950">
              <Award className="h-3.5 w-3.5 text-amber-700" />
              {tr('Dẫn đầu:', 'Top:')}
            </span>
            {top3Leaders.map((leader, idx) => (
              <span
                key={leader.teacherId || leader.teacherEmail || idx}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  idx === 0
                    ? 'bg-amber-400/90 text-stone-950'
                    : idx === 1
                    ? 'bg-stone-200 text-stone-900'
                    : 'bg-amber-700/90 text-white'
                }`}
              >
                <span>#{idx + 1}</span>
                <span>{formatShortPersonName(leader.teacherName) || leader.teacherName}</span>
                <span>· {leader.periodPoints ?? leader.monthlyPoints ?? leader.totalPoints}đ</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-3.5">
        <div className="flex flex-col gap-2.5 border-b border-stone-100 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex w-full min-w-0 items-center gap-2 overflow-x-auto whitespace-nowrap pb-0.5 lg:w-auto">
            {(
              [
                {
                  id: 'unanswered',
                  label: tr(
                    `Chưa trả lời (${summary.unansweredCount})`,
                    `Unanswered (${summary.unansweredCount})`
                  ),
                },
                {
                  id: 'answered',
                  label: tr(
                    `Đã trả lời (${summary.answeredCount})`,
                    `Answered (${summary.answeredCount})`
                  ),
                },
                {
                  id: 'resolved',
                  label: tr(
                    `Đã hiểu bài (${summary.resolvedCount})`,
                    `Resolved (${summary.resolvedCount})`
                  ),
                },
                {
                  id: 'all',
                  label: tr(`Tất cả (${summary.total})`, `All (${summary.total})`),
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`teacher-forum-filter-${tab.id}`}
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-center lg:w-auto">
            <select
              aria-label={tr('Lọc theo khóa học', 'Filter by course')}
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="min-h-[38px] w-full min-w-0 max-w-full truncate rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-bold text-stone-800 sm:w-auto sm:max-w-[240px]"
            >
              <option value="ALL">{tr('Tất cả khóa học', 'All courses')}</option>
              {(coursesQuery.data || DEMO_COURSES).map((c) => (
                <option key={c.id} value={c.id}>
                  {translateCourseTitle(c.title, lang)}
                </option>
              ))}
            </select>

            <div className="relative w-full min-w-0 sm:w-52">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr('Tìm câu hỏi, học viên...', 'Search questions, students...')}
                className="min-h-[38px] w-full min-w-0 rounded-xl border border-stone-200 pr-3 pl-8 text-xs text-stone-900 focus:border-red-800 focus:outline-none sm:w-52"
              />
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: tr('Tất cả loại', 'All types') },
              {
                id: 'homework',
                label:
                  summary.homeworkPendingCount > 0
                    ? tr(
                        `Bài tập cần chấm (${summary.homeworkPendingCount})`,
                        `Homework (${summary.homeworkPendingCount})`
                      )
                    : tr('Bài tập cần chấm', 'Homework'),
              },
              { id: 'qa', label: tr('Hỏi đáp', 'Q&A') },
            ] as const
          ).map((tp) => (
            <button
              key={tp.id}
              type="button"
              data-testid={`teacher-forum-type-${tp.id}`}
              onClick={() => setEntryTypeFilter(tp.id)}
              className={`inline-flex min-h-[38px] shrink-0 items-center rounded-xl border px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                entryTypeFilter === tp.id
                  ? 'border-amber-700 bg-amber-100 text-amber-950'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              {tp.label}
            </button>
          ))}
        </div>

        {/* Questions List */}
        <div className="mt-3 space-y-3">
          {forumQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-stone-500">
              <Loader2 className="h-4 w-4 animate-spin text-red-800" />
              <span>{tr('Đang tải câu hỏi...', 'Loading questions...')}</span>
            </div>
          ) : questions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-6 text-center">
              <MessageSquare className="mx-auto h-6 w-6 text-stone-400" />
              <p className="mt-2 text-xs font-bold text-stone-800">
                {tr('Chưa có câu hỏi', 'No questions yet')}
              </p>
            </div>
          ) : (
            questions.map((q) => {
              const isAnswering = activeQuestionId === q.id;
              const tsBadge = formatTimestampBadge(q.video_timestamp_seconds);
              const safeCourseId = String(q.course_id || '');
              const rawCourseTitle =
                coursesMap.get(safeCourseId) ||
                q.course_title ||
                (safeCourseId
                  ? tr(`Khóa ${safeCourseId.slice(0, 8)}`, `Course ${safeCourseId.slice(0, 8)}`)
                  : tr('Khóa học KTN', 'KTN Course'));
              const courseTitle = translateCourseTitle(rawCourseTitle, lang);

              return (
                <div
                  key={q.id}
                  data-testid={`teacher-forum-question-${q.id}`}
                  className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 transition-all sm:p-3.5"
                >
                  {/* Tier 1: Course, lesson, timestamp & status badges */}
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span
                      data-testid={`teacher-forum-course-badge-${q.id}`}
                      className="max-w-full truncate rounded bg-red-800 px-2 py-0.5 text-[10px] font-bold text-white"
                    >
                      {courseTitle}
                    </span>
                    <span
                      data-testid={`teacher-forum-lesson-badge-${q.id}`}
                      className="max-w-full truncate rounded bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-800"
                    >
                      {q.lesson_title_snapshot ||
                        tr(`Bài ${q.lesson_num || 1}`, `Lesson ${q.lesson_num || 1}`)}
                    </span>
                    {tsBadge && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        <PlayCircle className="h-3 w-3 shrink-0" />
                        {tsBadge}
                      </span>
                    )}
                    {q.status === 'resolved' ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        {tr('Đã hiểu bài', 'Resolved')}
                      </span>
                    ) : q.status === 'answered' ? (
                      <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                        {tr('Đã trả lời', 'Answered')} ({q.answer_count || q.answers?.length || 1})
                      </span>
                    ) : q.status === 'claimed' ? (
                      <span
                        data-testid={`teacher-forum-claimed-badge-${q.id}`}
                        className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900"
                      >
                        <UserCheck className="h-3 w-3 shrink-0" />
                        {tr('Đang xử lý:', 'Claimed:')}{' '}
                        {q.claimed_by_teacher_name ||
                          q.claimed_by_teacher_id ||
                          tr('Giáo viên KTN', 'KTN Teacher')}
                        {typeof q.claimRemainingMinutes === 'number' && q.claimRemainingMinutes > 0
                          ? ` · ${tr(`còn ${q.claimRemainingMinutes}p`, `${q.claimRemainingMinutes}m left`)}`
                          : ''}
                      </span>
                    ) : q.slaStatus === 'overdue_12h' ? (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                        <Flame className="h-3 w-3 shrink-0" />
                        {tr('Tồn >12h · Giải cứu (+3đ)', 'Overdue >12h (+3 pts)')}
                      </span>
                    ) : q.slaStatus === 'warn_2h' ? (
                      <span className="inline-flex items-center gap-1 rounded bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-900">
                        <Clock className="h-3 w-3 shrink-0" />
                        {tr('Chờ >2h (+5đ)', 'Waiting >2h (+5 pts)')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        <Clock className="h-3 w-3 shrink-0" />
                        {tr('Chờ giải đáp (+5đ · <2h +3đ)', 'Awaiting (+5 pts · <2h +3)')}
                      </span>
                    )}
                    {(q.entry_type === 'homework_submission' || Boolean(q.homework_id)) && (
                      <span
                        data-testid={`teacher-forum-hw-badge-${q.id}`}
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                          q.homework_status === 'revision_requested'
                            ? 'bg-rose-100 text-rose-900'
                            : q.homework_status === 'graded' ||
                              (q.homework_score !== null && q.homework_score !== undefined)
                            ? 'bg-emerald-700 text-white'
                            : 'bg-red-100 text-red-900'
                        }`}
                      >
                        {q.homework_status === 'revision_requested'
                          ? tr('Yêu cầu làm lại', 'Revision requested')
                          : q.homework_status === 'graded' ||
                            (q.homework_score !== null && q.homework_score !== undefined)
                          ? tr(
                              `Đã chấm${q.homework_score !== null && q.homework_score !== undefined ? ` · ${q.homework_score}/10` : ''}`,
                              `Graded${q.homework_score !== null && q.homework_score !== undefined ? ` · ${q.homework_score}/10` : ''}`
                            )
                          : tr('Bài tập cần chấm', 'Homework to grade')}
                      </span>
                    )}
                  </div>

                  {/* Tier 2: Question title, body, student & attachments */}
                  <h4 className="mt-2 font-display text-sm font-bold text-stone-900">
                    {q.title}
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-stone-700">
                    {q.content}
                  </p>

                  <p className="mt-1.5 text-[11px] text-stone-500">
                    <strong className="text-stone-800">
                      {q.student_name || q.student_email}
                    </strong>{' '}
                    · {formatRelativeTime(q.created_at)}
                  </p>

                  {Array.isArray(q.attachments) && q.attachments.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {q.attachments.map((att, idx) => {
                        const mediaUrl = resolveUploadedMediaUrl(att.url);
                        const kind = detectAttachmentKind(
                          att.kind || att.type,
                          mediaUrl
                        );
                        if (kind === 'image') {
                          return (
                            <a
                              key={att.id || idx}
                              href={mediaUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="block max-w-full overflow-hidden rounded-lg border border-stone-300 bg-white p-1"
                            >
                              <img
                                src={mediaUrl}
                                alt={att.name || tr('Ảnh đính kèm', 'Attached image')}
                                className="max-h-32 max-w-full rounded object-contain"
                              />
                            </a>
                          );
                        }
                        if (kind === 'audio') {
                          return (
                            <audio
                              key={att.id || idx}
                              controls
                              preload="none"
                              src={mediaUrl}
                              className="h-8 w-full max-w-full sm:max-w-xs"
                            />
                          );
                        }
                        if (kind === 'video') {
                          return (
                            <video
                              key={att.id || idx}
                              controls
                              preload="metadata"
                              src={mediaUrl}
                              className="max-h-40 w-full max-w-full rounded-lg border border-stone-300 bg-black sm:max-w-xs"
                            />
                          );
                        }
                        return (
                          <a
                            key={att.id || idx}
                            href={mediaUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex max-w-full items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-50"
                          >
                            <ExternalLink className="h-3 w-3 shrink-0" />
                            <span className="truncate">{att.name || tr('Tệp đính kèm', 'Attachment')}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}

                  {/* Tier 3: Action bar (>= 38px touch target, gap-2) */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-200/70 pt-2.5">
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
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{tr('Bài học', 'Lesson')}</span>
                    </button>

                    {q.status === 'open' && (
                      <button
                        type="button"
                        data-testid={`teacher-claim-question-btn-${q.id}`}
                        disabled={claimMutation.isPending}
                        onClick={() => claimMutation.mutate(q.id)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>{tr('Nhận trả lời', 'Claim')}</span>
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
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>{tr('Nhường lại', 'Unclaim')}</span>
                        </button>
                      );
                    })()}

                    <button
                      type="button"
                      data-testid={`teacher-open-answer-btn-${q.id}`}
                      onClick={() => setActiveQuestionId(isAnswering ? null : q.id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>
                        {isAnswering
                          ? tr('Đóng', 'Close')
                          : q.entry_type === 'homework_submission' || Boolean(q.homework_id)
                          ? tr('Chấm bài', 'Grade')
                          : tr('Trả lời', 'Reply')}
                      </span>
                    </button>
                  </div>

                  {/* Existing answers */}
                  {Array.isArray(q.answers) && q.answers.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-stone-200/80 pt-2.5">
                      {q.answers.map((ans) => (
                        <div
                          key={ans.id}
                          data-testid={`teacher-forum-answer-item-${ans.id}`}
                          className={`rounded-xl border p-2.5 text-xs ${
                            ans.is_accepted
                              ? 'border-emerald-300 bg-emerald-50/60'
                              : 'border-stone-200 bg-white'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-bold text-stone-900">
                              {ans.teacher_name ||
                                ans.author_name ||
                                ans.teacher_email ||
                                tr('Giáo viên KTN', 'KTN Teacher')}
                            </span>
                            <div className="flex items-center gap-2 text-[11px] text-stone-500">
                              {ans.homework_score !== null && ans.homework_score !== undefined && (
                                <span className="inline-flex items-center rounded bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
                                  {tr('Điểm:', 'Score:')} {ans.homework_score}/10
                                </span>
                              )}
                              {ans.is_accepted && (
                                <span className="inline-flex items-center gap-1 font-bold text-emerald-800">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {tr('Học viên đã hiểu bài (+10đ)', 'Marked understood (+10 pts)')}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <ThumbsUp className="h-3 w-3" />
                                {ans.helpful_count || 0} {tr('hữu ích', 'helpful')}
                              </span>
                            </div>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-stone-700">
                            {ans.content}
                          </p>
                          {ans.video_url && (
                            <video
                              controls
                              preload="metadata"
                              data-testid={`teacher-forum-answer-video-${ans.id}`}
                              src={resolveUploadedMediaUrl(ans.video_url)}
                              className="mt-2 max-h-56 w-full max-w-md rounded-lg border border-stone-300 bg-black"
                            />
                          )}
                          {ans.audio_url && (
                            <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-1.5">
                              <Mic className="h-3.5 w-3.5 shrink-0 text-red-800" />
                              <span className="text-[11px] font-bold text-stone-800">
                                {tr('Ghi âm mẫu:', 'Voice sample:')}
                              </span>
                              <audio
                                controls
                                preload="none"
                                data-testid={`teacher-forum-answer-audio-${ans.id}`}
                                src={resolveUploadedMediaUrl(ans.audio_url)}
                                className="h-8 flex-1"
                              />
                            </div>
                          )}
                          {Array.isArray(ans.attachments) && ans.attachments.length > 0 && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {ans.attachments.map((att, idx) => {
                                const mediaUrl = resolveUploadedMediaUrl(att.url);
                                const kind = detectAttachmentKind(
                                  att.kind || att.type,
                                  mediaUrl
                                );
                                if (kind === 'image') {
                                  return (
                                    <a
                                      key={att.id || idx}
                                      href={mediaUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="block overflow-hidden rounded-lg border border-stone-200 bg-stone-50 p-1"
                                    >
                                      <img
                                        src={mediaUrl}
                                        alt={att.name}
                                        className="max-h-32 rounded object-contain"
                                      />
                                    </a>
                                  );
                                }
                                if (kind === 'audio') {
                                  return (
                                    <audio
                                      key={att.id || idx}
                                      controls
                                      preload="none"
                                      src={mediaUrl}
                                      className="h-8 max-w-xs"
                                    />
                                  );
                                }
                                if (kind === 'video') {
                                  return (
                                    <video
                                      key={att.id || idx}
                                      controls
                                      preload="metadata"
                                      src={mediaUrl}
                                      className="max-h-40 max-w-xs rounded-lg border border-stone-300 bg-black"
                                    />
                                  );
                                }
                                return (
                                  <a
                                    key={att.id || idx}
                                    href={mediaUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-50"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    <span>{att.name}</span>
                                  </a>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Inline Teacher Answer Form with Unified Attachment + Voice Recorder */}
                  {isAnswering && (() => {
                    const qVideoUrl = answerVideoByQid[q.id]?.url || '';
                    const qAudio = answerAudioByQid[q.id];
                    const qAttachments = answerAttachmentsByQid[q.id] || [];
                    const isHwCard =
                      q.entry_type === 'homework_submission' || Boolean(q.homework_id);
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
                        className="mt-3 space-y-2.5 rounded-xl border border-stone-200 bg-white p-3.5 shadow-2xs"
                      >
                        {isHwCard && (
                          <div
                            data-testid="forum-homework-grade-bar"
                            className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-amber-950">
                                {tr('Chấm điểm bài tập (0–10):', 'Grade homework (0–10):')}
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
                                  className="min-h-[36px] w-20 rounded-lg border border-amber-300 bg-white px-2 text-center text-xs font-bold text-stone-900 focus:border-red-800 focus:outline-none"
                                />
                                <select
                                  aria-label={tr('Kết quả chấm bài', 'Grading status')}
                                  data-testid="forum-homework-status-select"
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
                                  className="min-h-[36px] rounded-lg border border-amber-300 bg-white px-2 text-xs font-bold text-stone-800 focus:border-red-800 focus:outline-none"
                                >
                                  <option value="graded">{tr('Chấm đạt', 'Graded')}</option>
                                  <option value="revision_requested">
                                    {tr('Yêu cầu làm lại', 'Request revision')}
                                  </option>
                                </select>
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
                                  className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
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
                            placeholder={tr(
                              'Nhập câu trả lời cho học viên...',
                              'Write an answer for the student...'
                            )}
                            className="w-full rounded-xl border border-stone-200 bg-stone-50/40 px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-red-800 focus:bg-white focus:outline-none"
                          />
                        </div>

                        {isUploadingVideo && (
                          <div
                            data-testid="teacher-forum-video-progress"
                            className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/60 p-2.5"
                          >
                            <div className="h-2 w-full overflow-hidden rounded-full bg-amber-200">
                              <div
                                className="h-full rounded-full bg-red-800 transition-all duration-200"
                                style={{ width: `${videoUploadProgress}%` }}
                              />
                            </div>
                            <p className="text-[11px] font-bold text-red-900">
                              {tr('Đang tải video:', 'Uploading video:')}{' '}
                              {videoUploadProgress}%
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
                              preload="metadata"
                              src={resolveUploadedMediaUrl(qVideoUrl)}
                              className="max-h-48 w-full max-w-sm rounded-lg border border-stone-300 bg-black"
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
                                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-100 px-2 py-1 text-[11px] font-semibold text-stone-700"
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

                        {/* Unified Attachment Dropzone + Voice Sample + Submit Row */}
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-1 sm:items-center">
                            <label className="flex min-h-[38px] min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 bg-stone-50/60 px-2.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-red-300 hover:bg-red-50/30 sm:flex-1">
                              <Paperclip className="h-3.5 w-3.5 shrink-0 text-stone-500" />
                              <span className="truncate">
                                {isUploadingVideo
                                  ? tr(
                                      `Video ${videoUploadProgress}%...`,
                                      `Video ${videoUploadProgress}%...`
                                    )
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
                              className="inline-flex min-h-[38px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100 sm:shrink-0"
                            >
                              <Mic className="h-3.5 w-3.5 shrink-0 text-red-800" />
                              <span className="truncate">{tr('Ghi âm (+2đ)', 'Voice (+2)')}</span>
                            </button>
                          </div>

                          <div className="flex shrink-0 items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveQuestionId(null)}
                              className="min-h-[40px] rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                            >
                              {tr('Hủy', 'Cancel')}
                            </button>
                            <button
                              type="submit"
                              data-testid="teacher-submit-forum-answer-btn"
                              disabled={
                                answerMutation.isPending ||
                                isUploadingVideo ||
                                isUploadingAttachment ||
                                isUploadingVoiceAudio
                              }
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-800 disabled:opacity-50 sm:flex-initial"
                            >
                              {answerMutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {isHwCard
                                  ? tr('Chấm điểm & Gửi nhận xét', 'Submit Grade & Reply')
                                  : tr('Gửi trả lời', 'Send reply')}
                              </span>
                            </button>
                          </div>
                        </div>
                      </form>
                    );
                  })()}
                </div>
              );
            })
          )}
        </div>
      </div>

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


import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  MessageSquare,
  Search,
  Plus,
  Send,
  ThumbsUp,
  CheckCircle2,
  Clock,
  Video,
  Paperclip,
  Bell,
  BellOff,
  Sparkles,
  UserCheck,
  ShieldAlert,
  Loader2,
  Play,
  X,
  Image as ImageIcon,
  Volume2,
  Award,
  Mic,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import { ktnApi, KtnApiError, resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { formatRelativeTimeVi } from '@/lib/utils';
import { useI18n, translateRoleLabel } from '@/i18n';
import {
  VoiceRecorder,
  getAudioExtensionFromMime,
  normalizeAudioMimeType,
} from '@/features/chat/components/VoiceRecorder';
import {
  detectAttachmentKind,
  normalizeForumAttachmentRecord,
  normalizeForumAnswerRecord,
  normalizeForumQuestionRecord,
} from '@/features/teacher/components/TeacherForumInbox';
import type {
  KtnForumAttachment,
  KtnForumQuestion,
} from '@/types/ktn.types';

export function formatSecondsToTimestamp(sec?: number | null): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) {
    return '00:00';
  }
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseTimestampToSeconds(raw: string): number | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) return Math.max(0, Number(clean));
  const parts = clean.split(':').map((p) => Number(p.trim()));
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

export function formatLessonHeading(
  lessonNumber: number,
  lessonTitle?: string | null,
  lang: 'vi' | 'en' = 'vi'
): string {
  const prefix = lang === 'en' ? `Lesson ${lessonNumber}` : `Bài ${lessonNumber}`;
  const cleanTitle = String(lessonTitle || '').trim();
  if (!cleanTitle) return prefix;
  const alreadyPrefixed = new RegExp(
    `^(?:bài|lesson)\\s*${lessonNumber}(?:\\s*[:\\-–—]|\\s|$)`,
    'i'
  ).test(cleanTitle);
  if (alreadyPrefixed) {
    return cleanTitle;
  }
  return `${prefix}: ${cleanTitle}`;
}

function formatTeacherAnswerRoleBadge(
  teacherTitle?: string | null,
  authorRole?: string | null,
  lang: 'vi' | 'en' = 'vi'
): string {
  const rawTitle = String(teacherTitle || '').trim();
  const rawLower = rawTitle.toLowerCase();
  const rawRoleKeys = new Set(['teacher', 'admin', 'student', 'advisor', 'writer']);
  if (rawTitle && !rawRoleKeys.has(rawLower)) {
    if (lang === 'en') {
      if (rawLower === 'giáo viên hướng dẫn') return 'Instructor';
      if (rawLower === 'giáo viên' || rawLower === 'giáo viên ktn') return 'Teacher';
      return rawTitle;
    }
    if (rawLower === 'instructor') return 'Giáo viên hướng dẫn';
    if (rawLower === 'teacher') return 'Giáo viên';
    return rawTitle;
  }
  const effectiveRole =
    rawLower === 'teacher' || rawLower === 'admin'
      ? rawLower
      : authorRole === 'admin'
      ? 'admin'
      : 'teacher';
  return translateRoleLabel(effectiveRole, lang);
}

interface LessonForumPanelProps {
  courseId: string;
  courseTitle: string;
  unitId: string;
  lessonNumber: number;
  lessonTitle: string;
  currentUser?: any;
  onClose?: () => void;
  initialTimestampSeconds?: number | null;
  initialDraftTitle?: string | null;
  initialTopicTag?: string | null;
  highlightQuestionId?: string | null;
  courseAccessMode?: 'active' | 'expired' | 'unentitled';
  courseExpiresAt?: string | null;
  onRequestConsultOrRenew?: () => void;
  onClearInitialTimestamp?: () => void;
  onClearInitialDraft?: () => void;
  onSeekVideoTimestamp?: (seconds: number) => void;
  onSeekToTimestamp?: (seconds: number) => void;
}

export const LessonForumPanel: React.FC<LessonForumPanelProps> = ({
  courseId,
  courseTitle,
  unitId,
  lessonNumber,
  lessonTitle,
  currentUser: _currentUser,
  onClose: _onClose,
  initialTimestampSeconds,
  initialDraftTitle,
  initialTopicTag,
  highlightQuestionId,
  courseAccessMode = 'active',
  courseExpiresAt,
  onRequestConsultOrRenew,
  onClearInitialTimestamp,
  onClearInitialDraft,
  onSeekVideoTimestamp,
  onSeekToTimestamp,
}) => {
  const { lang, tr } = useI18n();
  const queryClient = useQueryClient();
  const storeUser = useAuthStore((s) => s.user);
  const user = storeUser || _currentUser || null;
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const isTeacherOrAdmin = user?.role === 'teacher' || user?.role === 'admin';
  const isUnentitledStudent = !isTeacherOrAdmin && courseAccessMode === 'unentitled';

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unanswered' | 'answered' | 'mine'>('all');
  const [showAskForm, setShowAskForm] = useState(false);

  // Ask question form states
  const [questionTitle, setQuestionTitle] = useState('');
  const [selectedTopicTag, setSelectedTopicTag] = useState<string>('');
  const [questionContent, setQuestionContent] = useState('');
  const [timestampInput, setTimestampInput] = useState<string>('');
  const [questionAttachments, setQuestionAttachments] = useState<KtnForumAttachment[]>([]);
  const [isUploadingQuestionAttachment, setIsUploadingQuestionAttachment] = useState(false);

  // Local optimistic/deterministic patches so claim, follow, answer, and create reflect immediately
  const [localCreatedQuestions, setLocalCreatedQuestions] = useState<KtnForumQuestion[]>([]);
  const [localQuestionPatches, setLocalQuestionPatches] = useState<
    Record<string, Partial<KtnForumQuestion>>
  >({});

  // Stable clientRequestId refs to prevent duplicate submissions on retry
  const createQuestionRequestRef = useRef<{ signature: string; clientRequestId: string } | null>(
    null
  );
  const answerRequestRef = useRef<
    Record<string, { signature: string; clientRequestId: string }>
  >({});

  // Expanded question & answer composer states
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(
    highlightQuestionId || null
  );
  const [answerContentMap, setAnswerContentMap] = useState<Record<string, string>>({});
  const [answerAttachmentsMap, setAnswerAttachmentsMap] = useState<
    Record<string, KtnForumAttachment[]>
  >({});
  const [answerVideoMap, setAnswerVideoMap] = useState<
    Record<
      string,
      {
        url: string;
        fileName: string;
        fileSize: number;
        previewUrl?: string;
      } | null
    >
  >({});
  const [uploadingVideoProgressMap, setUploadingVideoProgressMap] = useState<
    Record<string, number | null>
  >({});
  const [uploadingAnswerAttachmentFor, setUploadingAnswerAttachmentFor] = useState<
    string | null
  >(null);
  const [answerAudioMap, setAnswerAudioMap] = useState<
    Record<string, { url: string; fileName: string; previewUrl?: string } | null>
  >({});
  const [showVoiceRecorderFor, setShowVoiceRecorderFor] = useState<string | null>(null);
  const [uploadingAnswerAudioFor, setUploadingAnswerAudioFor] = useState<string | null>(null);
  const blobUrlsRef = useRef<Set<string>>(new Set());

  const trackBlobUrl = (url?: string | null): string | undefined => {
    if (!url || !url.startsWith('blob:')) return url || undefined;
    blobUrlsRef.current.add(url);
    return url;
  };

  const revokeBlobUrl = (url?: string | null) => {
    if (!url || !url.startsWith('blob:')) return;
    if (blobUrlsRef.current.has(url)) {
      blobUrlsRef.current.delete(url);
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    }
  };

  useEffect(() => {
    const urls = blobUrlsRef.current;
    return () => {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        for (const url of urls) {
          URL.revokeObjectURL(url);
        }
      }
      urls.clear();
    };
  }, []);

  // Auto-open ask form when user clicks "Ask at this time" / "Hỏi về đoạn này" on the video player
  useEffect(() => {
    if (
      initialTimestampSeconds !== null &&
      initialTimestampSeconds !== undefined &&
      Number.isFinite(initialTimestampSeconds) &&
      initialTimestampSeconds >= 0
    ) {
      const formatted = formatSecondsToTimestamp(initialTimestampSeconds);
      setShowAskForm(true);
      setTimestampInput(formatted);
      setQuestionTitle((prev) =>
        prev.trim()
          ? prev
          : tr(
              `Thắc mắc tại đoạn ${formatted} — Bài ${lessonNumber}`,
              `Question at ${formatted} — Lesson ${lessonNumber}`
            )
      );
      setQuestionContent((prev) =>
        prev.trim()
          ? prev
          : tr(
              `Em chưa hiểu rõ nội dung ở đoạn ${formatted} của video bài học. Nhờ thầy cô giải thích giúp em ạ!`,
              `I didn't quite understand the part at ${formatted} in this lesson video. Could a teacher please explain it?`
            )
      );
    }
  }, [initialTimestampSeconds, lessonNumber, tr]);

  // Auto-open ask form when user clicks "Ask about SBT homework"
  useEffect(() => {
    if (initialDraftTitle && initialDraftTitle.trim()) {
      setShowAskForm(true);
      setQuestionTitle(initialDraftTitle);
      if (initialTopicTag) setSelectedTopicTag(initialTopicTag);
      onClearInitialDraft?.();
    }
  }, [initialDraftTitle, initialTopicTag, onClearInitialDraft]);

  useEffect(() => {
    if (highlightQuestionId) {
      setExpandedQuestionId(highlightQuestionId);
      const timer = window.setTimeout(() => {
        const el = document.querySelector(`[data-forum-question-id="${CSS?.escape ? CSS.escape(highlightQuestionId) : highlightQuestionId}"]`);
        if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
          (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 150);
      return () => window.clearTimeout(timer);
    }
  }, [highlightQuestionId]);

  const forumQueryKey = [
    'ktn-lesson-forum',
    courseId,
    unitId,
    lessonNumber,
    statusFilter,
    searchQuery,
    isDemoMode,
    isDemoMode ? lang : 'live',
  ];

  const questionsQuery = useQuery({
    queryKey: forumQueryKey,
    enabled: !isUnentitledStudent,
    queryFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          totalCount: 1,
          openCount: 0,
          questions: [
            {
              id: `demo-fq-${unitId}`,
              course_id: courseId,
              course_title: courseTitle,
              unit_id: unitId,
              lesson_number: lessonNumber,
              lesson_title_snapshot: lessonTitle,
              student_id: 'KTN-STU-01',
              student_name: tr('Bé Hoàng Ngân', 'Hoang Ngan'),
              title: tr(
                `Cách phát âm thanh điệu trong Bài ${lessonNumber}`,
                `Tone pronunciation in Lesson ${lessonNumber}`
              ),
              content: tr(
                'Cô ơi, ở đoạn 02:15 khi hai thanh 3 đi liền nhau thì mình biến điệu như thế nào cho tự nhiên ạ?',
                'Teacher, at 02:15 when two 3rd tones appear together, how should we apply tone sandhi naturally?'
              ),
              video_timestamp_seconds: 135,
              video_timestamp_label: '02:15',
              attachments: [],
              status: 'answered' as const,
              accepted_answer_id: 'demo-fa-1',
              answersCount: 1,
              isFollowing: true,
              followCount: 2,
              isOwnQuestion: true,
              created_at: new Date(Date.now() - 3600_000).toISOString(),
              answers: [
                {
                  id: 'demo-fa-1',
                  question_id: `demo-fq-${unitId}`,
                  author_name: tr('Cô Lâm Linh', 'Ms. Lam Linh'),
                  author_role: 'teacher',
                  teacher_title: tr('Giáo viên', 'Teacher'),
                  content: tr(
                    'Chào Ngân nhé! Khi hai âm tiết mang thanh 3 đứng liền nhau (ví dụ: 你好 nǐ hǎo), âm tiết thứ nhất sẽ đọc thành thanh 2 (ní hǎo) để câu nói mượt mà hơn nhé.',
                    'Hi Ngan! When two 3rd-tone syllables appear next to each other (e.g., 你好 nǐ hǎo), the first syllable changes to a 2nd tone (ní hǎo) so it flows naturally.'
                  ),
                  attachments: [],
                  video_url: null,
                  video_verified: false,
                  is_accepted: true,
                  helpful_count: 3,
                  viewerHasVotedHelpful: false,
                  created_at: new Date(Date.now() - 1800_000).toISOString(),
                },
              ],
            },
          ],
        };
      }
      return ktnApi.getForumQuestions({
        courseId,
        unitId,
        lessonNum: lessonNumber,
        status: statusFilter === 'mine' ? 'all' : statusFilter,
        mine: statusFilter === 'mine',
        q: searchQuery.trim() || undefined,
      });
    },
  });

  const effectiveAccessMode: 'active' | 'expired' | 'unentitled' = isTeacherOrAdmin
    ? 'active'
    : courseAccessMode === 'unentitled'
    ? 'unentitled'
    : courseAccessMode === 'expired' ||
      (questionsQuery.data as { courseAccessMode?: string } | undefined)?.courseAccessMode ===
        'expired_readonly'
    ? 'expired'
    : 'active';
  const isExpiredReadOnly = effectiveAccessMode === 'expired';

  const questions = useMemo(() => {
    const rawFromQuery = (questionsQuery.data?.questions || []).map((q: any) =>
      normalizeForumQuestionRecord(q)
    );
    const mergedMap = new Map<string, KtnForumQuestion>();
    for (const q of localCreatedQuestions) {
      mergedMap.set(q.id, normalizeForumQuestionRecord(q));
    }
    for (const q of rawFromQuery) {
      mergedMap.set(q.id, q);
    }

    const viewerEmail = String(user?.email || '').trim().toLowerCase();
    const viewerId = String(user?.id || '').trim();

    return Array.from(mergedMap.values())
      .map((base) => {
        const patch = localQuestionPatches[base.id];
        const combined = patch
          ? ({
              ...base,
              ...patch,
              answers: patch.answers !== undefined ? patch.answers : base.answers,
            } as KtnForumQuestion)
          : base;
        const isOwn =
          Boolean(combined.isOwnQuestion) ||
          Boolean(viewerEmail && String(combined.student_email || '').toLowerCase() === viewerEmail) ||
          Boolean(viewerId && String(combined.student_id || '') === viewerId);
        return {
          ...combined,
          isOwnQuestion: isOwn,
        };
      })
      .filter((q) => {
        // Strict lesson & course scoping: ensure student questions display under the exact lesson
        if (courseId && q.course_id && q.course_id !== courseId) {
          return false;
        }
        if (unitId && q.unit_id && q.unit_id !== unitId) {
          return false;
        }
        if (
          !q.unit_id &&
          Number.isFinite(lessonNumber) &&
          Number(q.lesson_number || 0) > 0 &&
          Number(q.lesson_number) !== Number(lessonNumber)
        ) {
          return false;
        }

        const ansCount = Math.max(Number(q.answersCount || 0), (q.answers || []).length);
        const isResolvedOrAnswered =
          q.status === 'answered' || q.status === 'resolved' || ansCount > 0;
        if (isExpiredReadOnly && !q.isOwnQuestion) {
          return false;
        }
        if (statusFilter === 'mine' && !q.isOwnQuestion) {
          return false;
        }
        if (statusFilter === 'unanswered' && isResolvedOrAnswered) {
          return false;
        }
        if (statusFilter === 'answered' && !isResolvedOrAnswered) {
          return false;
        }

        const cleanQ = searchQuery.trim().toLowerCase();
        if (cleanQ) {
          const haystack = `${q.title} ${q.content} ${q.student_name}`.toLowerCase();
          if (!haystack.includes(cleanQ)) return false;
        }
        return true;
      });
  }, [
    questionsQuery.data?.questions,
    localCreatedQuestions,
    localQuestionPatches,
    user?.email,
    user?.id,
    courseId,
    unitId,
    lessonNumber,
    statusFilter,
    searchQuery,
  ]);

  const handleUploadQuestionAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mediaCategory = detectAttachmentKind(file.type, file.name);
    const maxBytes = mediaCategory === 'video' ? 100 * 1024 * 1024 : 20 * 1024 * 1024;
    if (file.size > maxBytes) {
      addToast({
        title:
          mediaCategory === 'video'
            ? tr('Video vượt quá giới hạn 100MB', 'Video exceeds 100MB limit')
            : tr('Tệp đính kèm vượt quá 20MB', 'Attachment exceeds 20MB limit'),
        description: tr(
          'Vui lòng chọn tệp nhẹ hơn để tải lên nhanh hơn.',
          'Please choose a smaller file for faster upload.'
        ),
        variant: 'error',
      });
      return;
    }

    setIsUploadingQuestionAttachment(true);
    try {
      if (isDemoMode) {
        const localUrl =
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? trackBlobUrl(URL.createObjectURL(file)) || `https://cdn.khongtunhi.com/demo/${encodeURIComponent(file.name)}`
            : `https://cdn.khongtunhi.com/demo/${encodeURIComponent(file.name)}`;
        setQuestionAttachments((prev) => [
          ...prev,
          normalizeForumAttachmentRecord({
            id: `att-${Date.now()}`,
            name: file.name,
            url: localUrl,
            type: mediaCategory,
            fileType: file.type,
            size: file.size,
          }),
        ]);
      } else {
        const uploaded = await ktnApi.uploadChatFile(file, file.name);
        setQuestionAttachments((prev) => [
          ...prev,
          normalizeForumAttachmentRecord({
            id: `att-${Date.now()}`,
            name: file.name,
            url: uploaded.fileUrl,
            type: mediaCategory,
            fileType: uploaded.fileType || file.type,
            size: uploaded.size ?? file.size,
          }),
        ]);
      }
      addToast({
        title: tr('Đã đính kèm tệp vào câu hỏi', 'File attached to question'),
        description: file.name,
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: tr('Chưa tải được tệp đính kèm', 'Failed to upload attachment'),
        description: err instanceof Error ? err.message : tr('Vui lòng thử lại.', 'Please try again.'),
        variant: 'error',
      });
    } finally {
      setIsUploadingQuestionAttachment(false);
    }
  };

  const createQuestionMutation = useMutation({
    mutationFn: async () => {
      const cleanTitle = questionTitle.trim();
      const cleanContent = questionContent.trim();
      if (cleanTitle.length < 3 || cleanContent.length < 5) {
        throw new Error(
          tr(
            'Vui lòng nhập tiêu đề ngắn và nội dung câu hỏi chi tiết (tối thiểu 5 ký tự).',
            'Please enter a short title and detailed question (min 5 characters).'
          )
        );
      }
      const parsedSec = parseTimestampToSeconds(timestampInput);
      const normalizedAttachments = questionAttachments.map((att, idx) =>
        normalizeForumAttachmentRecord(att, idx)
      );

      const signature = `${courseId}|${unitId}|${lessonNumber}|${cleanTitle}|${cleanContent}`;
      if (
        !createQuestionRequestRef.current ||
        createQuestionRequestRef.current.signature !== signature
      ) {
        createQuestionRequestRef.current = {
          signature,
          clientRequestId: `fq-req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        };
      }
      const clientRequestId = createQuestionRequestRef.current.clientRequestId;

      if (isDemoMode) {
        const createdQuestion = normalizeForumQuestionRecord({
          id: `demo-fq-${Date.now()}`,
          course_id: courseId,
          course_title: courseTitle,
          unit_id: unitId,
          lesson_number: lessonNumber,
          lesson_title_snapshot: lessonTitle,
          student_id: user?.id || 'KTN-STU-DEMO',
          student_name: user?.name || tr('Học viên', 'Student'),
          student_email: user?.email || 'student@khongtunhi.com',
          title: cleanTitle,
          content: cleanContent,
          video_timestamp_seconds: parsedSec,
          video_timestamp_label:
            parsedSec !== null ? formatSecondsToTimestamp(parsedSec) : null,
          attachments: normalizedAttachments,
          status: 'open',
          answersCount: 0,
          isFollowing: true,
          followCount: 1,
          isOwnQuestion: true,
          created_at: new Date().toISOString(),
          answers: [],
        });
        return {
          ok: true,
          question: createdQuestion,
          notifiedTeachersCount: 3,
        };
      }

      return ktnApi.createForumQuestion({
        courseId,
        unitId,
        lessonNumber,
        lessonNum: lessonNumber,
        lessonTitle,
        lessonTitleSnapshot: lessonTitle,
        title: cleanTitle,
        content: cleanContent,
        videoTimestampSeconds: parsedSec,
        attachments: normalizedAttachments,
        clientRequestId,
      } as any);
    },
    onSuccess: (res) => {
      createQuestionRequestRef.current = null;
      const normalizedCreated = normalizeForumQuestionRecord({
        ...res?.question,
        course_id: res?.question?.course_id || (res?.question as any)?.courseId || courseId,
        course_title:
          res?.question?.course_title || (res?.question as any)?.courseTitle || courseTitle,
        unit_id: res?.question?.unit_id || (res?.question as any)?.unitId || unitId,
        lesson_number:
          res?.question?.lesson_number || (res?.question as any)?.lessonNum || lessonNumber,
        lesson_title_snapshot:
          res?.question?.lesson_title_snapshot ||
          (res?.question as any)?.lessonTitleSnapshot ||
          lessonTitle,
        isFollowing: true,
        followCount: Math.max(1, Number(res?.question?.followCount || 1)),
        isOwnQuestion: true,
      });
      setLocalCreatedQuestions((prev) => [
        normalizedCreated,
        ...prev.filter((item) => item.id !== normalizedCreated.id),
      ]);
      setQuestionTitle('');
      setQuestionContent('');
      setTimestampInput('');
      setQuestionAttachments([]);
      setShowAskForm(false);
      onClearInitialTimestamp?.();
      setExpandedQuestionId(normalizedCreated.id);
      queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      addToast({
        title: tr('Đã gửi câu hỏi thành công!', 'Question posted!'),
        description: tr(
          'Tất cả giáo viên đang hoạt động đã nhận được thông báo để hỗ trợ em.',
          'Active teachers have been notified to help answer your question.'
        ),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không thể gửi câu hỏi', 'Could not post question'),
        description: err instanceof Error ? err.message : tr('Vui lòng thử lại.', 'Please try again.'),
        variant: 'error',
      });
    },
  });

  const handleUploadAnswerVideo = async (
    questionId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 100 * 1024 * 1024) {
      addToast({
        title: tr('Video vượt quá dung lượng cho phép', 'Video exceeds size limit'),
        description: tr(
          'Vui lòng chọn video hướng dẫn tối đa 100MB (MP4/MOV/WebM).',
          'Please choose a guidance video up to 100MB (MP4/MOV/WebM).'
        ),
        variant: 'error',
      });
      return;
    }

    setUploadingVideoProgressMap((prev) => ({ ...prev, [questionId]: 1 }));
    try {
      const localPreview =
        typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? trackBlobUrl(URL.createObjectURL(file))
          : undefined;
      if (isDemoMode) {
        setAnswerVideoMap((prev) => ({
          ...prev,
          [questionId]: {
            url: localPreview || `https://cdn.khongtunhi.com/demo/${encodeURIComponent(file.name)}`,
            fileName: file.name,
            fileSize: file.size,
            previewUrl: localPreview,
          },
        }));
      } else {
        const uploaded = await ktnApi.uploadChatFile(file, file.name, (pct) => {
          setUploadingVideoProgressMap((prev) => ({ ...prev, [questionId]: pct }));
        });
        revokeBlobUrl(answerVideoMap[questionId]?.previewUrl);
        setAnswerVideoMap((prev) => ({
          ...prev,
          [questionId]: {
            url: uploaded.fileUrl,
            fileName: file.name,
            fileSize: uploaded.size ?? file.size,
            previewUrl: localPreview,
          },
        }));
      }
      addToast({
        title: tr('Đã tải lên video hướng dẫn!', 'Guidance video uploaded!'),
        description: tr(
          `${file.name} đã sẵn sàng đính kèm (+5 điểm đóng góp khi gửi câu trả lời).`,
          `${file.name} is ready to attach (+5 contribution points upon submitting answer).`
        ),
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: tr('Tải video hướng dẫn thất bại', 'Guidance video upload failed'),
        description:
          err instanceof Error
            ? err.message
            : tr('Vui lòng kiểm tra mạng và thử lại.', 'Please check your connection and try again.'),
        variant: 'error',
      });
    } finally {
      setUploadingVideoProgressMap((prev) => ({ ...prev, [questionId]: null }));
    }
  };

  const handleUploadAnswerAttachment = async (
    questionId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mediaCategory = detectAttachmentKind(file.type, file.name);
    const maxBytes = mediaCategory === 'video' ? 100 * 1024 * 1024 : 20 * 1024 * 1024;
    if (file.size > maxBytes) {
      addToast({
        title:
          mediaCategory === 'video'
            ? tr('Video vượt quá giới hạn 100MB', 'Video exceeds 100MB limit')
            : tr('Tệp đính kèm vượt quá 20MB', 'Attachment exceeds 20MB limit'),
        description: tr(
          'Vui lòng chọn tệp nhẹ hơn để tải lên nhanh hơn.',
          'Please choose a smaller file for faster upload.'
        ),
        variant: 'error',
      });
      return;
    }

    setUploadingAnswerAttachmentFor(questionId);
    try {
      if (isDemoMode) {
        const localUrl =
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? trackBlobUrl(URL.createObjectURL(file)) || `https://cdn.khongtunhi.com/demo/${encodeURIComponent(file.name)}`
            : `https://cdn.khongtunhi.com/demo/${encodeURIComponent(file.name)}`;
        setAnswerAttachmentsMap((prev) => ({
          ...prev,
          [questionId]: [
            ...(prev[questionId] || []),
            normalizeForumAttachmentRecord({
              id: `ans-att-${Date.now()}`,
              name: file.name,
              url: localUrl,
              type: mediaCategory,
              fileType: file.type,
              size: file.size,
            }),
          ],
        }));
      } else {
        const uploaded = await ktnApi.uploadChatFile(file, file.name);
        setAnswerAttachmentsMap((prev) => ({
          ...prev,
          [questionId]: [
            ...(prev[questionId] || []),
            normalizeForumAttachmentRecord({
              id: `ans-att-${Date.now()}`,
              name: file.name,
              url: uploaded.fileUrl,
              type: mediaCategory,
              fileType: uploaded.fileType || file.type,
              size: uploaded.size ?? file.size,
            }),
          ],
        }));
      }
    } catch (err) {
      addToast({
        title: tr('Chưa tải được tệp minh họa', 'Failed to upload attachment'),
        description: err instanceof Error ? err.message : tr('Vui lòng thử lại.', 'Please try again.'),
        variant: 'error',
      });
    } finally {
      setUploadingAnswerAttachmentFor(null);
    }
  };

  const handleUploadAnswerVoice = async (
    questionId: string,
    blob: Blob,
    previewUrl: string
  ) => {
    setUploadingAnswerAudioFor(questionId);
    try {
      const normMime = normalizeAudioMimeType(blob.type);
      const ext = getAudioExtensionFromMime(normMime);
      const fileName = `ghi-am-mau-${Date.now()}.${ext}`;
      if (isDemoMode) {
        setAnswerAudioMap((prev) => ({
          ...prev,
          [questionId]: { url: previewUrl, fileName, previewUrl },
        }));
      } else {
        const audioFile = new File([blob], fileName, { type: normMime });
        const uploaded = await ktnApi.uploadChatFile(audioFile, fileName);
        setAnswerAudioMap((prev) => ({
          ...prev,
          [questionId]: { url: uploaded.fileUrl, fileName, previewUrl },
        }));
      }
      setShowVoiceRecorderFor(null);
      addToast({
        title: tr('Đã đính kèm bản ghi âm mẫu (+2đ)', 'Pronunciation audio attached (+2 pts)'),
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: tr('Chưa tải được bản ghi âm', 'Failed to upload voice recording'),
        description: err instanceof Error ? err.message : tr('Vui lòng thử lại.', 'Please try again.'),
        variant: 'error',
      });
    } finally {
      setUploadingAnswerAudioFor(null);
    }
  };

  const submitAnswerMutation = useMutation({
    mutationFn: async (questionId: string) => {
      const text = (answerContentMap[questionId] || '').trim();
      const vid = answerVideoMap[questionId];
      const aud = answerAudioMap[questionId];
      const atts = (answerAttachmentsMap[questionId] || []).map((att, idx) =>
        normalizeForumAttachmentRecord(att, idx)
      );
      if (text.length < 2 && !vid && !aud && atts.length === 0) {
        throw new Error(
          tr(
            'Vui lòng nhập nội dung giải đáp hoặc đính kèm video/ghi âm/tệp hướng dẫn.',
            'Please enter an explanation or attach a guidance video/audio/file.'
          )
        );
      }

      const finalContent =
        text ||
        (vid
          ? tr(`Video hướng dẫn chi tiết (${vid.fileName})`, `Detailed guidance video (${vid.fileName})`)
          : aud
          ? tr(`Ghi âm đọc mẫu phát âm (${aud.fileName})`, `Pronunciation audio guide (${aud.fileName})`)
          : tr('Hình ảnh/âm thanh/video hướng dẫn', 'Guidance image/audio/video'));
      const sig = `${questionId}|${finalContent}|${vid?.url || ''}|${aud?.url || ''}|${atts.length}`;
      if (
        !answerRequestRef.current[questionId] ||
        answerRequestRef.current[questionId].signature !== sig
      ) {
        answerRequestRef.current[questionId] = {
          signature: sig,
          clientRequestId: `fa-req-${Date.now().toString(36)}-${Math.random()
            .toString(36)
            .slice(2, 7)}`,
        };
      }
      const clientRequestId = answerRequestRef.current[questionId].clientRequestId;
      const hasVideoAttachment = Boolean(vid?.url || atts.some((a) => a.type === 'video'));
      const hasAudioAttachment = Boolean(aud?.url || atts.some((a) => a.type === 'audio'));
      const pointsAwarded = isTeacherOrAdmin
        ? 5 + (hasVideoAttachment ? 5 : 0) + (hasAudioAttachment ? 2 : 0)
        : 0;

      if (isDemoMode) {
        return {
          ok: true,
          answer: normalizeForumAnswerRecord({
            id: `demo-fa-${Date.now()}`,
            question_id: questionId,
            author_name:
              user?.name ||
              (isTeacherOrAdmin ? tr('Giáo viên KTN', 'KTN Teacher') : tr('Học viên', 'Student')),
            author_role: (user?.role as any) || 'teacher',
            teacher_title: isTeacherOrAdmin ? tr('Giáo viên hướng dẫn', 'Instructor') : undefined,
            content: finalContent,
            attachments: atts,
            video_url: vid?.url || null,
            video_verified: Boolean(vid?.url),
            audio_url: aud?.url || null,
            audio_verified: Boolean(aud?.url),
            is_accepted: false,
            helpful_count: 0,
            viewerHasVotedHelpful: false,
            created_at: new Date().toISOString(),
          }),
          pointsAwarded,
          notifiedStudent: true,
        };
      }

      return ktnApi.createForumAnswer({
        questionId,
        content: finalContent,
        attachments: atts,
        videoUrl: vid?.url || null,
        audioUrl: aud?.url || null,
        videoFileSize: vid?.fileSize || null,
        videoSizeBytes: vid?.fileSize || null,
        clientRequestId,
      } as any);
    },
    onSuccess: (res, questionId) => {
      delete answerRequestRef.current[questionId];
      const text = (answerContentMap[questionId] || '').trim();
      const vid = answerVideoMap[questionId];
      const aud = answerAudioMap[questionId];
      const atts = (answerAttachmentsMap[questionId] || []).map((att, idx) =>
        normalizeForumAttachmentRecord(att, idx)
      );
      const createdAns = normalizeForumAnswerRecord(
        res?.answer || {
          id: `ans-${Date.now()}`,
          question_id: questionId,
          author_name:
            user?.name ||
            (isTeacherOrAdmin ? tr('Giáo viên KTN', 'KTN Teacher') : tr('Học viên', 'Student')),
          author_role: user?.role || 'teacher',
          teacher_title: isTeacherOrAdmin ? tr('Giáo viên hướng dẫn', 'Instructor') : undefined,
          content:
            text ||
            (vid
              ? tr(`Video hướng dẫn chi tiết (${vid.fileName})`, `Detailed guidance video (${vid.fileName})`)
              : aud
              ? tr(`Ghi âm đọc mẫu phát âm (${aud.fileName})`, `Pronunciation audio guide (${aud.fileName})`)
              : tr('Hình ảnh/âm thanh/video hướng dẫn', 'Guidance image/audio/video')),
          attachments: atts,
          video_url: vid?.url || null,
          video_verified: Boolean(vid?.url),
          audio_url: aud?.url || null,
          audio_verified: Boolean(aud?.url),
          is_accepted: false,
          helpful_count: 0,
          created_at: new Date().toISOString(),
        }
      );

      setLocalQuestionPatches((prev) => {
        const target = questions.find((item) => item.id === questionId);
        const existingAnswers = prev[questionId]?.answers ?? target?.answers ?? [];
        const nextAnswers = [...existingAnswers, createdAns];
        return {
          ...prev,
          [questionId]: {
            ...(prev[questionId] || {}),
            status:
              target?.status === 'resolved'
                ? 'resolved'
                : isTeacherOrAdmin
                ? 'answered'
                : target?.status || 'open',
            answers: nextAnswers,
            answersCount: nextAnswers.length,
          },
        };
      });

      if (!isDemoMode) {
        revokeBlobUrl(answerVideoMap[questionId]?.previewUrl);
        revokeBlobUrl(answerAudioMap[questionId]?.previewUrl);
      }
      setAnswerContentMap((prev) => ({ ...prev, [questionId]: '' }));
      setAnswerAttachmentsMap((prev) => ({ ...prev, [questionId]: [] }));
      setAnswerVideoMap((prev) => ({ ...prev, [questionId]: null }));
      setAnswerAudioMap((prev) => ({ ...prev, [questionId]: null }));
      setShowVoiceRecorderFor(null);
      queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-forum-leaderboard'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      const points = Number(res?.pointsAwarded || 0);
      addToast({
        title:
          points > 0
            ? tr(
                `Đã gửi giải đáp (+${points} điểm đóng góp)!`,
                `Answer posted (+${points} contribution pts)!`
              )
            : tr('Đã gửi phản hồi thành công!', 'Reply posted!'),
        description:
          points > 0
            ? tr(
                'Điểm đóng góp được ghi nhận đánh giá chuyên môn (không tự quy đổi thành lương).',
                'Contribution points recognize academic support (not automatically converted to salary).'
              )
            : tr('Phản hồi đã được hiển thị trong bài học.', 'Your reply is now visible in this lesson.'),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không thể gửi câu trả lời', 'Could not post reply'),
        description:
          err instanceof KtnApiError
            ? err.message
            : (err as Error)?.message || tr('Vui lòng thử lại.', 'Please try again.'),
        variant: 'error',
      });
    },
  });

  const claimMutation = useMutation({
    mutationFn: async ({ questionId, action }: { questionId: string; action: 'claim' | 'unclaim' }) => {
      if (isDemoMode) {
        return {
          ok: true,
          questionId,
          claimedByEmail: action === 'claim' ? user?.email || 'teacher@khongtunhi.com' : null,
          claimedByName:
            action === 'claim' ? user?.name || tr('Giáo viên KTN', 'KTN Teacher') : null,
        };
      }
      return ktnApi.claimForumQuestion(questionId, action);
    },
    onSuccess: (res: any, vars) => {
      const rawQ = res?.question;
      setLocalQuestionPatches((prev) => ({
        ...prev,
        [vars.questionId]: {
          ...(prev[vars.questionId] || {}),
          status:
            vars.action === 'claim'
              ? ((rawQ?.status as any) || 'claimed')
              : ((rawQ?.status as any) || 'open'),
          claimed_by_email:
            vars.action === 'claim'
              ? rawQ?.claimedByTeacherEmail ||
                res?.claimedByEmail ||
                user?.email ||
                'teacher@khongtunhi.com'
              : null,
          claimed_by_name:
            vars.action === 'claim'
              ? rawQ?.claimedByTeacherName ||
                res?.claimedByName ||
                user?.name ||
                tr('Giáo viên KTN', 'KTN Teacher')
              : null,
        },
      }));
      queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
    },
  });

  const helpfulMutation = useMutation({
    mutationFn: async ({
      answerId,
      questionId,
      markAccepted,
    }: {
      answerId: string;
      questionId: string;
      markAccepted?: boolean;
    }) => {
      if (isDemoMode) {
        return {
          ok: true,
          answerId,
          helpfulCount: 1,
          isAccepted: Boolean(markAccepted),
          pointsDelta: markAccepted ? 2 : 1,
          alreadyVoted: false,
        };
      }
      return ktnApi.voteForumAnswerHelpful({
        answerId,
        questionId,
        markAccepted,
        accept: markAccepted,
      } as any);
    },
    onSuccess: (res, vars) => {
      setLocalQuestionPatches((prev) => {
        const target = questions.find((item) => item.id === vars.questionId);
        const existingAnswers = prev[vars.questionId]?.answers ?? target?.answers ?? [];
        const nextAnswers = existingAnswers.map((ans) => {
          if (ans.id !== vars.answerId) return ans;
          return {
            ...ans,
            is_accepted: vars.markAccepted ? true : ans.is_accepted,
            helpful_count:
              typeof (res as any)?.helpfulCount === 'number'
                ? Number((res as any).helpfulCount)
                : (ans.helpful_count || 0) + (res?.alreadyVoted ? 0 : 1),
            viewerHasVotedHelpful: true,
          };
        });
        return {
          ...prev,
          [vars.questionId]: {
            ...(prev[vars.questionId] || {}),
            status: vars.markAccepted ? 'resolved' : prev[vars.questionId]?.status || target?.status,
            accepted_answer_id: vars.markAccepted
              ? vars.answerId
              : prev[vars.questionId]?.accepted_answer_id || target?.accepted_answer_id,
            answers: nextAnswers,
          },
        };
      });
      queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-forum-leaderboard'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      addToast({
        title: vars.markAccepted
          ? tr(
              'Đã đánh dấu "Câu trả lời giúp em hiểu bài" 🎉',
              'Marked as "Helpful Accepted Answer" 🎉'
            )
          : res.alreadyVoted
          ? tr(
              'Em đã đánh giá hữu ích cho câu trả lời này rồi',
              'You already marked this answer as helpful'
            )
          : tr(
              'Đã cảm ơn thầy/cô (+điểm đóng góp)!',
              'Thanked teacher (+contribution point)!'
            ),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không thể thực hiện đánh giá', 'Unable to submit vote'),
        description: err instanceof Error ? err.message : tr('Vui lòng thử lại.', 'Please try again.'),
        variant: 'error',
      });
    },
  });

  const followMutation = useMutation({
    mutationFn: async ({ questionId, following }: { questionId: string; following: boolean }) => {
      if (isDemoMode) {
        return {
          ok: true,
          questionId,
          isFollowing: following,
        };
      }
      return ktnApi.toggleForumFollow({ questionId, following });
    },
    onSuccess: (res, vars) => {
      const nextFollowing =
        typeof res?.isFollowing === 'boolean'
          ? res.isFollowing
          : typeof (res as any)?.following === 'boolean'
          ? Boolean((res as any).following)
          : vars.following;
      setLocalQuestionPatches((prev) => {
        const target = questions.find((item) => item.id === vars.questionId);
        const currentCount = Number(
          prev[vars.questionId]?.followCount ?? target?.followCount ?? (target?.isFollowing ? 1 : 0)
        );
        const nextCount = nextFollowing
          ? Math.max(1, currentCount + (target?.isFollowing ? 0 : 1))
          : Math.max(0, currentCount - 1);
        return {
          ...prev,
          [vars.questionId]: {
            ...(prev[vars.questionId] || {}),
            isFollowing: nextFollowing,
            followCount: nextCount,
          },
        };
      });
      queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
      addToast({
        title: nextFollowing
          ? tr('Đang theo dõi câu hỏi này', 'Following this question')
          : tr('Đã tắt thông báo cho câu hỏi này', 'Unfollowed this question'),
        description: nextFollowing
          ? tr(
              'Khi giáo viên trả lời, em sẽ nhận được thông báo.',
              'You will be notified when a teacher replies.'
            )
          : undefined,
        variant: 'success',
      });
    },
  });

  const moderateMutation = useMutation({
    mutationFn: async ({
      targetType,
      targetId,
      action,
    }: {
      targetType: 'question' | 'answer';
      targetId: string;
      action: 'resolve' | 'reopen' | 'hide';
    }) => {
      if (isDemoMode) {
        return { ok: true, status: action === 'resolve' ? 'resolved' : 'open' };
      }
      return ktnApi.moderateForumItem({ targetType, targetId, action });
    },
    onSuccess: (_res, vars) => {
      if (vars.targetType === 'question') {
        setLocalQuestionPatches((prev) => ({
          ...prev,
          [vars.targetId]: {
            ...(prev[vars.targetId] || {}),
            status: vars.action === 'resolve' ? 'resolved' : 'open',
          },
        }));
      }
      queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      addToast({
        title: tr('Đã cập nhật trạng thái câu hỏi', 'Question status updated'),
        variant: 'success',
      });
    },
  });

  const cleanLessonLabel = formatLessonHeading(lessonNumber, lessonTitle, lang);

  if (effectiveAccessMode === 'unentitled') {
    return (
      <div
        data-testid="forum-unentitled-gate"
        className="mt-3 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-red-50/40 p-4 text-center shadow-2xs"
      >
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-red-800 text-white shadow-2xs">
          <Lock className="h-5 w-5" />
        </div>
        <h3 className="mt-2.5 font-display text-sm font-extrabold text-stone-900">
          {tr('Hỏi đáp dành cho học viên đã đăng ký', 'Q&A for enrolled students')}
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-stone-600">
          {tr(
            `Đăng ký "${courseTitle}" để hỏi giáo viên theo từng mốc video.`,
            `Enroll in "${courseTitle}" to ask teachers by video timestamp.`
          )}
        </p>
        {onRequestConsultOrRenew && (
          <button
            type="button"
            data-testid="forum-unentitled-consult-btn"
            onClick={onRequestConsultOrRenew}
            className="mt-3 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-900"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>{tr('Tư vấn đăng ký', 'Request Consultation')}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div data-testid="lesson-forum-panel" className="mt-3 w-full min-w-0 space-y-3">
      {isExpiredReadOnly && (
        <div
          data-testid="forum-expired-readonly-banner"
          className="flex flex-col gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="min-w-0">
              <p className="font-bold text-amber-950">
                {tr('Khóa học đã hết hạn — Chỉ xem câu hỏi cũ', 'Access expired — Read-only view')}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800">
                {tr('Gia hạn khóa học để tiếp tục đặt câu hỏi.', 'Renew access to post new questions.')}
              </p>
            </div>
          </div>
          {onRequestConsultOrRenew && (
            <button
              type="button"
              data-testid="forum-expired-renew-btn"
              onClick={onRequestConsultOrRenew}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-900"
            >
              <span>{tr('Gia hạn khóa học', 'Renew Access')}</span>
            </button>
          )}
        </div>
      )}

      {/* Header Context Banner */}
      <div className="space-y-1.5 rounded-xl border border-amber-200/80 bg-gradient-to-r from-amber-50/90 via-white to-red-50/50 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs font-bold text-red-900">
            <MessageSquare className="h-3.5 w-3.5 shrink-0 text-red-800" />
            <span className="shrink-0">{tr('Hỏi đáp', 'Q&A')}</span>
            <span className="shrink-0 text-stone-400">·</span>
            <span className="min-w-0 truncate rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-900">
              {cleanLessonLabel}
            </span>
          </div>

          {!isExpiredReadOnly && (
            <button
              type="button"
              data-testid="forum-open-ask-form-btn"
              onClick={() => setShowAskForm((prev) => !prev)}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-red-900"
            >
              {showAskForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{showAskForm ? tr('Đóng', 'Close') : tr('Đặt câu hỏi', 'Ask')}</span>
            </button>
          )}
        </div>

        {isTeacherOrAdmin && (
          <p
            data-testid="forum-points-policy-notice"
            className="text-[11px] leading-snug text-amber-900/90"
          >
            {tr(
              'Điểm thi đua dùng để xét thưởng chuyên môn, không tự quy đổi thành lương.',
              'Points recognize teaching support only, not converted into salary.'
            )}
          </p>
        )}
      </div>

      {/* Ask Question Form */}
      {showAskForm && !isExpiredReadOnly && (
        <div
          data-testid="forum-ask-question-form"
          className="space-y-3 rounded-2xl border border-red-200 bg-red-50/30 p-3 shadow-2xs sm:p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-red-950">
              {tr('Đặt câu hỏi', 'Ask a question')}
            </h4>
            {timestampInput && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-300">
                <Clock className="h-3 w-3" />
                {timestampInput}
                <button
                  type="button"
                  onClick={() => {
                    setTimestampInput('');
                    onClearInitialTimestamp?.();
                  }}
                  aria-label={tr('Xóa mốc video', 'Clear video timestamp')}
                  className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-amber-800 hover:text-red-800"
                >
                  ×
                </button>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5" data-testid="forum-topic-pills">
            {[
              tr('Bài giảng', 'Lesson'),
              tr('Nghe SBT', 'Listening'),
              tr('Đọc · Viết SBT', 'Reading · Writing'),
              tr('Phát âm', 'Pronunciation'),
            ].map((tag) => {
              const active = selectedTopicTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setSelectedTopicTag(tag);
                    setQuestionTitle((prev) => {
                      const stripped = prev.replace(/^\[[^\]]+\]\s*/, '');
                      return `[${tag}] ${stripped}`;
                    });
                  }}
                  className={`min-h-[30px] rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    active
                      ? 'bg-red-800 text-white'
                      : 'border border-stone-200 bg-white text-stone-700 hover:border-red-300 hover:text-red-900'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="min-w-0 sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                {tr('Tiêu đề *', 'Title *')}
              </label>
              <input
                type="text"
                data-testid="forum-question-title-input"
                value={questionTitle}
                onChange={(e) => setQuestionTitle(e.target.value)}
                placeholder={tr(
                  `Tóm tắt thắc mắc ở Bài ${lessonNumber}...`,
                  `Short question about Lesson ${lessonNumber}...`
                )}
                className="min-h-[38px] w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 focus:border-red-800 focus:outline-hidden"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                {tr('Mốc video', 'Video time')}
              </label>
              <input
                type="text"
                data-testid="forum-question-timestamp-input"
                value={timestampInput}
                onChange={(e) => setTimestampInput(e.target.value)}
                placeholder={tr('03:25', '03:25')}
                className="min-h-[38px] w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2 font-mono text-xs text-stone-900 focus:border-red-800 focus:outline-hidden"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-stone-700">
              {tr('Nội dung *', 'Details *')}
            </label>
            <textarea
              rows={3}
              data-testid="forum-question-content-input"
              value={questionContent}
              onChange={(e) => setQuestionContent(e.target.value)}
              placeholder={tr(
                'Mô tả phần từ vựng, ngữ pháp hoặc phát âm em chưa rõ...',
                'Describe the vocabulary, grammar, or pronunciation you need help with...'
              )}
              className="w-full min-w-0 rounded-xl border border-stone-300 bg-white p-3 text-xs text-stone-900 focus:border-red-800 focus:outline-hidden"
            />
          </div>

          {/* Question Attachments Preview */}
          {questionAttachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {questionAttachments.map((att, idx) => (
                <div
                  key={att.id || idx}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700"
                >
                  {att.type === 'image' ? (
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  ) : att.type === 'video' ? (
                    <Video className="h-3.5 w-3.5 shrink-0 text-red-700" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  )}
                  <span className="max-w-[160px] truncate">{att.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuestionAttachments((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-stone-400 hover:text-red-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50">
              {isUploadingQuestionAttachment ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-red-800" />
              ) : (
                <Paperclip className="h-3.5 w-3.5 text-red-800" />
              )}
              <span>{tr('Ảnh / Âm / Video', 'Photo / Audio / Video')}</span>
              <input
                type="file"
                accept="image/*,audio/*,video/*,.pdf"
                data-testid="forum-question-attachment-input"
                onChange={handleUploadQuestionAttachment}
                disabled={isUploadingQuestionAttachment}
                className="hidden"
              />
            </label>

            <button
              type="button"
              data-testid="forum-submit-question-btn"
              onClick={() => createQuestionMutation.mutate()}
              disabled={createQuestionMutation.isPending || isUploadingQuestionAttachment}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-900 disabled:opacity-50"
            >
              {createQuestionMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>{tr('Gửi câu hỏi', 'Post Question')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Search & Status Filter Bar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full min-w-0 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            data-testid="forum-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr('Tìm câu hỏi...', 'Search questions...')}
            className="min-h-[38px] w-full min-w-0 rounded-xl border border-stone-200 bg-stone-50 py-2 pr-3 pl-8 text-xs text-stone-900 focus:border-red-800 focus:bg-white focus:outline-hidden"
          />
        </div>

        <div className="flex w-full min-w-0 items-center gap-2 overflow-x-auto whitespace-nowrap pb-0.5 sm:w-auto">
          {(
            [
              { id: 'all', label: tr('Tất cả', 'All') },
              { id: 'unanswered', label: tr('Chưa trả lời', 'Unanswered') },
              { id: 'answered', label: tr('Đã giải đáp', 'Answered') },
              ...(!isTeacherOrAdmin
                ? [{ id: 'mine' as const, label: tr('Của em', 'Mine') }]
                : []),
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              data-testid={`forum-filter-${f.id}`}
              onClick={() => setStatusFilter(f.id)}
              className={`inline-flex min-h-[38px] shrink-0 items-center rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                statusFilter === f.id
                  ? 'bg-red-800 text-white'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Questions List */}
      {questionsQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-stone-200 bg-stone-50 py-8 text-xs text-stone-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-red-800" />
          {tr('Đang tải câu hỏi...', 'Loading questions...')}
        </div>
      ) : questions.length === 0 ? (
        <div
          data-testid="forum-empty-state"
          className="rounded-2xl border border-dashed border-stone-300 bg-stone-50/70 px-4 py-6 text-center"
        >
          <MessageSquare className="mx-auto h-6 w-6 text-stone-400" />
          <p className="mt-2 text-xs font-bold text-stone-800">
            {tr('Chưa có câu hỏi', 'No questions yet')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q: KtnForumQuestion) => {
            const isExpanded = expandedQuestionId === q.id || questions.length <= 3;
            const answers = q.answers || [];
            const hasAccepted = Boolean(
              q.accepted_answer_id || answers.some((a) => a.is_accepted)
            );
            const uploadPct = uploadingVideoProgressMap[q.id];
            const stagedVideo = answerVideoMap[q.id];
            const stagedAudio = answerAudioMap[q.id];
            const stagedAttachments = answerAttachmentsMap[q.id] || [];

            return (
              <div
                key={q.id}
                data-forum-question-id={q.id}
                data-testid={`forum-question-card-${q.id}`}
                className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xs"
              >
                {/* Question Header & Body (3-tier hierarchy) */}
                <div className="p-3 sm:p-4">
                  {/* Tier 1: Status & lesson badges + relative time */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {hasAccepted || q.status === 'resolved' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          {tr('Đã hiểu bài', 'Resolved')}
                        </span>
                      ) : answers.length > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-900">
                          {tr(`${answers.length} phản hồi`, `${answers.length} replies`)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          {tr('Chờ giải đáp', 'Awaiting reply')}
                        </span>
                      )}

                      {(q.entry_type === 'homework_submission' || Boolean(q.homework_id)) && (
                        <>
                          <span
                            data-testid={`forum-hw-tag-${q.id}`}
                            className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-900"
                          >
                            {tr('Bài tập đã nộp', 'Submitted homework')}
                          </span>
                          {q.homework_status === 'revision_requested' ? (
                            <span
                              data-testid={`forum-hw-status-${q.id}`}
                              className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-900"
                            >
                              {tr('Cần làm lại', 'Revision requested')}
                            </span>
                          ) : q.homework_status === 'graded' ||
                            (q.homework_score !== null && q.homework_score !== undefined) ? (
                            <span
                              data-testid={`forum-hw-status-${q.id}`}
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-bold text-white"
                            >
                              {tr('Đã chấm:', 'Graded:')}{' '}
                              {q.homework_score !== null && q.homework_score !== undefined
                                ? `${q.homework_score}/10`
                                : tr('Đạt', 'Passed')}
                            </span>
                          ) : (
                            <span
                              data-testid={`forum-hw-status-${q.id}`}
                              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-200"
                            >
                              {tr('Chờ thầy/cô chấm', 'Awaiting grading')}
                            </span>
                          )}
                        </>
                      )}

                      <span
                        data-testid={`forum-question-lesson-badge-${q.id}`}
                        className="inline-flex max-w-full items-center truncate rounded-md bg-stone-100 px-2 py-0.5 text-[10.5px] font-semibold text-stone-700"
                      >
                        {formatLessonHeading(
                          q.lesson_number || lessonNumber,
                          q.lesson_title_snapshot || lessonTitle,
                          lang
                        )}
                      </span>

                      {q.video_timestamp_seconds !== null &&
                        q.video_timestamp_seconds !== undefined && (
                          <button
                            type="button"
                            data-testid={`forum-seek-timestamp-${q.id}`}
                            onClick={() =>
                              (onSeekVideoTimestamp || onSeekToTimestamp)?.(
                                Number(q.video_timestamp_seconds)
                              )
                            }
                            className="inline-flex min-h-[28px] items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-red-900 ring-1 ring-red-200 hover:bg-red-100"
                            title={tr(
                              'Tua video tới đoạn này',
                              'Seek video to timestamp'
                            )}
                          >
                            <Play className="h-2.5 w-2.5 fill-red-800 text-red-800" />
                            <span>
                              {q.video_timestamp_label ||
                                formatSecondsToTimestamp(q.video_timestamp_seconds)}
                            </span>
                          </button>
                        )}

                      {q.claimed_by_name &&
                        (q.status === 'open' || q.status === 'claimed') && (
                          <span
                            data-testid={`forum-claimed-badge-${q.id}`}
                            className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10.5px] font-semibold text-sky-900"
                          >
                            <UserCheck className="h-3 w-3 shrink-0" />
                            {q.claimed_by_name} {tr('đang hỗ trợ', 'is assisting')}
                          </span>
                        )}
                    </div>

                    <span className="shrink-0 text-[11px] text-stone-400">
                      {formatRelativeTimeVi(q.created_at)}
                    </span>
                  </div>

                  {/* Tier 2: Content & media */}
                  <h4
                    onClick={() =>
                      setExpandedQuestionId((prev) => (prev === q.id ? null : q.id))
                    }
                    className="mt-2 cursor-pointer font-display text-sm font-bold text-stone-900 hover:text-red-900"
                  >
                    {q.title}
                  </h4>

                  <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-stone-700">
                    {q.content}
                  </p>

                  {/* Question Attachments */}
                  {q.attachments && q.attachments.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {q.attachments.map((att, idx) => {
                        const mediaUrl = resolveUploadedMediaUrl(att.url);
                        const kind = detectAttachmentKind(att.kind || att.type, mediaUrl);
                        return (
                          <div key={att.id || idx} className="max-w-full overflow-hidden rounded-xl border border-stone-200 bg-stone-50 p-2">
                            {kind === 'image' ? (
                              <a href={mediaUrl} target="_blank" rel="noopener noreferrer">
                                <img
                                  src={mediaUrl}
                                  alt={att.name}
                                  className="max-h-40 max-w-full rounded-lg object-contain"
                                />
                              </a>
                            ) : kind === 'audio' ? (
                              <div className="space-y-1">
                                <p className="truncate text-[11px] font-semibold text-stone-700">
                                  {att.name}
                                </p>
                                <audio controls preload="none" src={mediaUrl} className="h-8 w-full max-w-full sm:w-56" />
                              </div>
                            ) : kind === 'video' ? (
                              <div className="space-y-1">
                                <p className="truncate text-[11px] font-semibold text-stone-700">
                                  {att.name}
                                </p>
                                <video
                                  controls
                                  playsInline
                                  preload="metadata"
                                  src={mediaUrl}
                                  className="max-h-44 max-w-full rounded-lg bg-black object-contain"
                                />
                              </div>
                            ) : (
                              <a
                                href={mediaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-red-800 hover:underline"
                              >
                                <Paperclip className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{att.name}</span>
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Tier 3: Student meta & Action Bar (>= 38px touch target, >= 8px gap) */}
                  <div className="mt-3 flex flex-col gap-2 border-t border-stone-100 pt-2.5 text-[11px] text-stone-500 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-stone-700">
                        {q.student_name}
                      </span>
                      {isTeacherOrAdmin && q.student_email && (
                        <span className="max-w-full truncate rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                          {q.student_email}
                        </span>
                      )}
                      {isTeacherOrAdmin && q.class_code && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          {q.class_code}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid={`forum-follow-btn-${q.id}`}
                        onClick={() =>
                          followMutation.mutate({
                            questionId: q.id,
                            following: !q.isFollowing,
                          })
                        }
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                          q.isFollowing
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        {q.isFollowing ? (
                          <>
                            <Bell className="h-3.5 w-3.5 text-amber-700" />
                            <span>
                              {tr('Đang theo dõi', 'Following')} ({q.followCount || 1})
                            </span>
                          </>
                        ) : (
                          <>
                            <BellOff className="h-3.5 w-3.5" />
                            <span>{tr('Theo dõi câu hỏi', 'Follow')}</span>
                          </>
                        )}
                      </button>

                      {isTeacherOrAdmin &&
                        (q.status === 'open' || q.status === 'claimed') &&
                        (!q.claimed_by_email ? (
                          <button
                            type="button"
                            data-testid={`forum-claim-btn-${q.id}`}
                            onClick={() =>
                              claimMutation.mutate({ questionId: q.id, action: 'claim' })
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-100"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>{tr('Nhận trả lời', 'Claim')}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`forum-unclaim-btn-${q.id}`}
                            onClick={() =>
                              claimMutation.mutate({ questionId: q.id, action: 'unclaim' })
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            <span>{tr('Nhường lại', 'Release')}</span>
                          </button>
                        ))}

                      {isTeacherOrAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            moderateMutation.mutate({
                              targetType: 'question',
                              targetId: q.id,
                              action: q.status === 'resolved' ? 'reopen' : 'resolve',
                            })
                          }
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                          <span>
                            {q.status === 'resolved'
                              ? tr('Mở lại', 'Reopen')
                              : tr('Đã giải quyết', 'Resolve')}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedQuestionId((prev) => (prev === q.id ? null : q.id))
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-50 px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>
                          {answers.length > 0
                            ? tr(`${answers.length} trả lời`, `${answers.length} replies`)
                            : tr('Trả lời', 'Reply')}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expanded Answers & Teacher Video/Text Answer Composer */}
                {isExpanded && (
                  <div className="border-t border-stone-200 bg-stone-50/60 p-3 sm:p-4">
                    {/* Existing Answers */}
                    {answers.length > 0 && (
                      <div className="mb-3 space-y-2.5">
                        {answers.map((ans) => {
                          const isTeacherAnswer =
                            ans.author_role === 'teacher' || ans.author_role === 'admin';
                          return (
                            <div
                              key={ans.id}
                              data-testid={`forum-answer-card-${ans.id}`}
                              className={`rounded-xl border p-3 ${
                                ans.is_accepted
                                  ? 'border-emerald-300 bg-emerald-50/70'
                                  : isTeacherAnswer
                                  ? 'border-amber-200 bg-white'
                                  : 'border-stone-200 bg-white'
                              }`}
                            >
                              {/* Answer Tier 1: Author & Role Badge */}
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-stone-900">
                                    {ans.author_name}
                                  </span>
                                  {isTeacherAnswer && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-red-800 px-2 py-0.5 text-[10px] font-bold text-white">
                                      <Award className="h-2.5 w-2.5 text-amber-300" />
                                      {formatTeacherAnswerRoleBadge(
                                        ans.teacher_title,
                                        ans.author_role,
                                        lang
                                      )}
                                    </span>
                                  )}
                                  {ans.is_accepted && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
                                      <CheckCircle2 className="h-2.5 w-2.5" />
                                      {tr('Hiểu bài', 'Accepted')}
                                    </span>
                                  )}
                                  {ans.homework_score !== null && ans.homework_score !== undefined && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
                                      {tr('Điểm:', 'Score:')} {ans.homework_score}/10
                                    </span>
                                  )}
                                  {ans.video_url && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                      <Video className="h-2.5 w-2.5" />
                                      {tr('Video', 'Video')}
                                    </span>
                                  )}
                                </div>
                                <span className="shrink-0 text-[11px] text-stone-400">
                                  {formatRelativeTimeVi(ans.created_at)}
                                </span>
                              </div>

                              {/* Answer Tier 2: Content & Media */}
                              <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-stone-800">
                                {ans.content}
                              </p>

                              {ans.video_url && (
                                <div className="mt-2.5 overflow-hidden rounded-xl border border-stone-200 bg-stone-950">
                                  <video
                                    controls
                                    playsInline
                                    preload="metadata"
                                    data-testid={`forum-answer-video-${ans.id}`}
                                    src={resolveUploadedMediaUrl(ans.video_url)}
                                    className="max-h-72 w-full object-contain"
                                  />
                                </div>
                              )}

                              {ans.audio_url && (
                                <div className="mt-2.5 flex min-w-0 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-2.5 py-2">
                                  <Mic className="h-3.5 w-3.5 shrink-0 text-red-800" />
                                  <audio
                                    controls
                                    preload="none"
                                    data-testid={`forum-answer-audio-${ans.id}`}
                                    src={resolveUploadedMediaUrl(ans.audio_url)}
                                    className="h-8 min-w-0 flex-1"
                                  />
                                </div>
                              )}

                              {ans.attachments && ans.attachments.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {ans.attachments.map((att, idx) => {
                                    const mediaUrl = resolveUploadedMediaUrl(att.url);
                                    const kind = detectAttachmentKind(
                                      att.kind || att.type,
                                      mediaUrl
                                    );
                                    return (
                                      <div
                                        key={att.id || idx}
                                        className="max-w-full rounded-lg border border-stone-200 bg-stone-50 p-1.5"
                                      >
                                        {kind === 'image' ? (
                                          <a
                                            href={mediaUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                          >
                                            <img
                                              src={mediaUrl}
                                              alt={att.name}
                                              className="max-h-36 max-w-full rounded object-contain"
                                            />
                                          </a>
                                        ) : kind === 'audio' ? (
                                          <audio
                                            controls
                                            preload="none"
                                            src={mediaUrl}
                                            className="h-8 w-full max-w-full sm:w-56"
                                          />
                                        ) : kind === 'video' ? (
                                          <video
                                            controls
                                            playsInline
                                            preload="metadata"
                                            src={mediaUrl}
                                            className="max-h-40 max-w-full rounded bg-black object-contain"
                                          />
                                        ) : (
                                          <a
                                            href={mediaUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-xs font-bold text-red-800 hover:underline"
                                          >
                                            {att.name}
                                          </a>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Answer Tier 3: Action Bar (>= 38px touch target, >= 8px gap) */}
                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  {!isExpiredReadOnly &&
                                  String(ans.author_email || '').toLowerCase() !==
                                    String(user?.email || '').toLowerCase() ? (
                                    <button
                                      type="button"
                                      data-testid={`forum-helpful-btn-${ans.id}`}
                                      onClick={() =>
                                        helpfulMutation.mutate({
                                          answerId: ans.id,
                                          questionId: q.id,
                                        })
                                      }
                                      disabled={helpfulMutation.isPending}
                                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                                        ans.viewerHasVotedHelpful
                                          ? 'bg-amber-500 text-stone-950'
                                          : 'border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                                      }`}
                                    >
                                      <ThumbsUp className="h-3.5 w-3.5" />
                                      <span>
                                        {tr('Hữu ích', 'Helpful')} ({ans.helpful_count || 0})
                                      </span>
                                    </button>
                                  ) : (
                                    <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-500">
                                      <ThumbsUp className="h-3.5 w-3.5" />
                                      <span>
                                        {tr('Hữu ích', 'Helpful')} ({ans.helpful_count || 0})
                                      </span>
                                    </span>
                                  )}

                                  {!isExpiredReadOnly &&
                                    (q.isOwnQuestion || user?.role === 'admin') &&
                                    isTeacherAnswer &&
                                    !hasAccepted &&
                                    !ans.is_accepted && (
                                      <button
                                        type="button"
                                        data-testid={`forum-accept-answer-btn-${ans.id}`}
                                        onClick={() =>
                                          helpfulMutation.mutate({
                                            answerId: ans.id,
                                            questionId: q.id,
                                            markAccepted: true,
                                          })
                                        }
                                        disabled={helpfulMutation.isPending}
                                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                                      >
                                        <Sparkles className="h-3.5 w-3.5" />
                                        <span>
                                          {tr('Đã hiểu bài', 'Mark Helpful')}
                                        </span>
                                      </button>
                                    )}
                                </div>

                                {isTeacherOrAdmin && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      moderateMutation.mutate({
                                        targetType: 'answer',
                                        targetId: ans.id,
                                        action: 'hide',
                                      })
                                    }
                                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 text-xs text-stone-500 hover:bg-red-50 hover:text-red-700"
                                  >
                                    <ShieldAlert className="h-3.5 w-3.5" />
                                    <span>{tr('Ẩn', 'Hide')}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Reply / Teacher Video Answer Composer */}
                    {!isExpiredReadOnly && (
                      <div className="space-y-2.5 pt-1">
                        <textarea
                          rows={2}
                          data-testid={`forum-answer-content-input-${q.id}`}
                          value={answerContentMap[q.id] || ''}
                          onChange={(e) =>
                            setAnswerContentMap((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          placeholder={
                            isTeacherOrAdmin
                              ? tr(
                                  'Nhập lời giải cho học viên (tối thiểu 15 ký tự để tính điểm)...',
                                  'Write explanation for student (min 15 chars for points)...'
                                )
                              : tr('Nhập phản hồi...', 'Write your reply...')
                          }
                          className="w-full min-w-0 rounded-xl border border-stone-300 bg-white p-2.5 text-xs text-stone-900 focus:border-red-800 focus:outline-hidden"
                        />

                        {/* Video upload progress bar */}
                        {uploadPct !== null && uploadPct !== undefined && (
                          <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                            <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
                              <span className="inline-flex items-center gap-1.5">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                {tr('Đang tải video...', 'Uploading video...')}
                              </span>
                              <span>{uploadPct}%</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-amber-200">
                              <div
                                className="h-full bg-red-800 transition-all"
                                style={{ width: `${uploadPct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {/* Staged Teacher Guidance Video Preview before sending */}
                        {stagedVideo && (
                          <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold text-emerald-900">
                                <Video className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                                <span className="truncate">{stagedVideo.fileName} (+5đ)</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  revokeBlobUrl(stagedVideo.previewUrl);
                                  setAnswerVideoMap((prev) => ({ ...prev, [q.id]: null }));
                                }}
                                className="shrink-0 text-xs font-bold text-red-700 hover:underline"
                              >
                                {tr('Gỡ', 'Remove')}
                              </button>
                            </div>
                            <video
                              controls
                              playsInline
                              preload="metadata"
                              src={stagedVideo.previewUrl || stagedVideo.url}
                              className="max-h-48 w-full rounded-lg bg-black object-contain"
                            />
                          </div>
                        )}

                        {/* Staged Teacher Pronunciation Audio Preview */}
                        {stagedAudio && (
                          <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/50 p-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold text-amber-950">
                                <Mic className="h-3.5 w-3.5 shrink-0 text-red-800" />
                                <span className="truncate">{stagedAudio.fileName} (+2đ)</span>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setAnswerAudioMap((prev) => ({ ...prev, [q.id]: null }))
                                }
                                className="shrink-0 text-xs font-bold text-red-700 hover:underline"
                              >
                                {tr('Gỡ', 'Remove')}
                              </button>
                            </div>
                            <audio
                              controls
                              preload="none"
                              src={stagedAudio.previewUrl || resolveUploadedMediaUrl(stagedAudio.url)}
                              className="h-8 w-full"
                            />
                          </div>
                        )}

                        {showVoiceRecorderFor === q.id && (
                          <div className="rounded-xl border border-red-200 bg-red-50/30 p-2.5">
                            <VoiceRecorder
                              context="homework"
                              submitLabel={
                                uploadingAnswerAudioFor === q.id
                                  ? tr('Đang tải lên...', 'Uploading...')
                                  : tr('Đính kèm bản thu (+2đ)', 'Attach voice (+2 pts)')
                              }
                              onSendVoice={(blob, _dur, previewUrl) => {
                                void handleUploadAnswerVoice(q.id, blob, previewUrl);
                              }}
                              onCancel={() => setShowVoiceRecorderFor(null)}
                            />
                          </div>
                        )}

                        {/* Staged Answer Attachments */}
                        {stagedAttachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {stagedAttachments.map((att, idx) => (
                              <span
                                key={att.id || idx}
                                className="inline-flex max-w-full items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700"
                              >
                                <Paperclip className="h-3 w-3 shrink-0 text-red-800" />
                                <span className="max-w-[150px] truncate">{att.name}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    revokeBlobUrl(att.url);
                                    setAnswerAttachmentsMap((prev) => ({
                                      ...prev,
                                      [q.id]: (prev[q.id] || []).filter((_, i) => i !== idx),
                                    }));
                                  }}
                                  className="text-stone-400 hover:text-red-700"
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex flex-wrap items-center gap-2">
                            {isTeacherOrAdmin && (
                              <>
                                <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100">
                                  <Video className="h-3.5 w-3.5 text-red-800" />
                                  <span>{tr('Video (+5đ)', 'Video (+5pt)')}</span>
                                  <input
                                    type="file"
                                    accept="video/mp4,video/quicktime,video/webm,video/*"
                                    data-testid={`forum-answer-video-input-${q.id}`}
                                    onChange={(e) => handleUploadAnswerVideo(q.id, e)}
                                    disabled={uploadPct !== null && uploadPct !== undefined}
                                    className="hidden"
                                  />
                                </label>

                                <button
                                  type="button"
                                  data-testid={`forum-answer-voice-btn-${q.id}`}
                                  onClick={() =>
                                    setShowVoiceRecorderFor((prev) => (prev === q.id ? null : q.id))
                                  }
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100"
                                >
                                  <Mic className="h-3.5 w-3.5 text-red-800" />
                                  <span>{tr('Ghi âm (+2đ)', 'Voice (+2pt)')}</span>
                                </button>
                              </>
                            )}

                            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100">
                              {uploadingAnswerAttachmentFor === q.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-red-800" />
                              ) : (
                                <Paperclip className="h-3.5 w-3.5 text-stone-600" />
                              )}
                              <span>{tr('Ảnh / Tệp', 'Photo / File')}</span>
                              <input
                                type="file"
                                accept="image/*,audio/*,video/*,.pdf"
                                data-testid={`forum-answer-attachment-input-${q.id}`}
                                onChange={(e) => handleUploadAnswerAttachment(q.id, e)}
                                disabled={uploadingAnswerAttachmentFor === q.id}
                                className="hidden"
                              />
                            </label>
                          </div>

                          <button
                            type="button"
                            data-testid={`forum-submit-answer-btn-${q.id}`}
                            onClick={() => submitAnswerMutation.mutate(q.id)}
                            disabled={
                              submitAnswerMutation.isPending ||
                              (uploadPct !== null && uploadPct !== undefined)
                            }
                            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50 sm:w-auto"
                          >
                            {submitAnswerMutation.isPending ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {isTeacherOrAdmin
                                ? tr('Gửi lời giải', 'Post Answer')
                                : tr('Gửi phản hồi', 'Post Reply')}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

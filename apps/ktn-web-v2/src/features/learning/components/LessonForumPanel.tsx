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
  UserCheck,
  ShieldAlert,
  Loader2,
  Play,
  X,
  Image as ImageIcon,
  Volume2,
  Mic,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import { ktnApi, KtnApiError, resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
import { compressShortVideoIfNeeded } from '@/lib/mediaCompression';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { formatRelativeTimeVi } from '@/lib/utils';
import { useI18n } from '@/i18n';
import {
  VoiceRecorder,
  getAudioExtensionFromMime,
  normalizeAudioMimeType,
} from '@/features/chat/components/VoiceRecorder';
import {
  normalizeForumAttachmentRecord,
  normalizeForumAnswerRecord,
  normalizeForumQuestionRecord,
} from '@/features/teacher/components/TeacherForumInbox';
import {
  detectAttachmentKind,
  ForumCommentThread,
  ForumCompactMediaStrip,
  ForumEntryTypeBadge,
  ForumHomeworkSummaryRow,
  getCleanQuestionDisplay,
  parseHomeworkSummary,
} from '@/features/forum/forumThreadShared';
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
  const [entryTypeFilter, setEntryTypeFilter] = useState<'all' | 'homework' | 'qa'>('all');
  const [showAskForm, setShowAskForm] = useState(false);
  const [replyOpenMap, setReplyOpenMap] = useState<Record<string, boolean>>({});
  const [expandedDetailMap, setExpandedDetailMap] = useState<Record<string, boolean>>({});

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

  // Reset local filter & composer state cleanly whenever switching to another lesson
  useEffect(() => {
    setStatusFilter('all');
    setEntryTypeFilter('all');
    setSearchQuery('');
    setReplyOpenMap({});
    setExpandedDetailMap({});
  }, [courseId, lessonNumber]);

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
              `Thắc mắc tại đoạn ${formatted}`,
              `Question at ${formatted}`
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

  const [pageLimit, setPageLimit] = useState<number>(20);

  useEffect(() => {
    setPageLimit(20);
  }, [courseId, unitId, lessonNumber, statusFilter, entryTypeFilter, searchQuery]);

  const forumQueryKey = [
    'ktn-lesson-forum',
    courseId,
    unitId,
    lessonNumber,
    statusFilter,
    entryTypeFilter,
    searchQuery,
    pageLimit,
    isDemoMode,
    isDemoMode ? lang : 'live',
  ];

  const questionsQuery = useQuery({
    queryKey: forumQueryKey,
    enabled: !isUnentitledStudent,
    placeholderData: (prev) => prev,
    staleTime: 30_000,
    queryFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          totalCount: 1,
          openCount: 0,
          pagination: { limit: 20, offset: 0, total: 1, hasMore: false },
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
        entryType: entryTypeFilter !== 'all' ? entryTypeFilter : undefined,
        status: statusFilter === 'mine' ? 'all' : statusFilter,
        mine: statusFilter === 'mine',
        q: searchQuery.trim() || undefined,
        limit: pageLimit,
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
        // Lesson-level scoping: preserve multi-part continuity (e.g. 12.1 & 12.2 share Lesson 12) while keeping other lessons isolated
        if (courseId && q.course_id && q.course_id !== courseId) {
          return false;
        }
        const qLessonNum = Number(q.lesson_number || 0);
        const targetLessonNum = Number(lessonNumber || 0);
        const matchesUnit = Boolean(unitId && q.unit_id && q.unit_id === unitId);
        const matchesLessonNum = targetLessonNum > 0 && qLessonNum === targetLessonNum;
        if (unitId && q.unit_id && !matchesUnit && !matchesLessonNum) {
          return false;
        }
        if (!q.unit_id && targetLessonNum > 0 && qLessonNum > 0 && qLessonNum !== targetLessonNum) {
          return false;
        }

        const isHwEntry = q.entry_type === 'homework_submission' || Boolean(q.homework_id);
        if (entryTypeFilter === 'homework' && !isHwEntry) {
          return false;
        }
        if (entryTypeFilter === 'qa' && isHwEntry) {
          return false;
        }

        const ansCount = Math.max(Number(q.answersCount || 0), (q.answers || []).length);
        const isPendingHw =
          (q.entry_type === 'homework_submission' || Boolean(q.homework_id)) &&
          q.homework_status === 'pending' &&
          q.status !== 'answered' &&
          q.status !== 'resolved';
        const isResolvedOrAnswered =
          !isPendingHw && (q.status === 'answered' || q.status === 'resolved' || ansCount > 0);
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
    entryTypeFilter,
    isExpiredReadOnly,
    searchQuery,
  ]);

  const handleUploadQuestionAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mediaCategory = detectAttachmentKind(file.type, file.name);
    const maxBytes = mediaCategory === 'video' ? 50 * 1024 * 1024 : 20 * 1024 * 1024;
    if (file.size > maxBytes) {
      addToast({
        title:
          mediaCategory === 'video'
            ? tr('Video vượt quá giới hạn 50MB', 'Video exceeds 50MB limit')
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
      let uploadTargetFile = file;
      if (mediaCategory === 'video' && file.size > 6 * 1024 * 1024 && !isDemoMode) {
        const compVid = await compressShortVideoIfNeeded(file, {
          maxDurationSec: 180,
          minBytes: 6 * 1024 * 1024,
          targetMaxDim: 720,
        }).catch(() => ({ file, compressed: false }));
        if (compVid.file) uploadTargetFile = compVid.file;
      }
      if (isDemoMode) {
        const localUrl =
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? trackBlobUrl(URL.createObjectURL(uploadTargetFile)) || `https://cdn.khongtunhi.com/demo/${encodeURIComponent(uploadTargetFile.name)}`
            : `https://cdn.khongtunhi.com/demo/${encodeURIComponent(uploadTargetFile.name)}`;
        setQuestionAttachments((prev) => [
          ...prev,
          normalizeForumAttachmentRecord({
            id: `att-${Date.now()}`,
            name: file.name,
            url: localUrl,
            type: mediaCategory,
            fileType: uploadTargetFile.type,
            size: uploadTargetFile.size,
          }),
        ]);
      } else {
        const uploaded = await ktnApi.uploadChatFile(uploadTargetFile, uploadTargetFile.name, undefined, { scope: 'forum' });
        setQuestionAttachments((prev) => [
          ...prev,
          normalizeForumAttachmentRecord({
            id: `att-${Date.now()}`,
            name: file.name,
            url: uploaded.fileUrl,
            type: mediaCategory,
            fileType: uploaded.fileType || uploadTargetFile.type,
            size: uploaded.size ?? uploadTargetFile.size,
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
      const cleanContent = questionContent.trim();
      const rawTitleInput = questionTitle.trim();
      const firstSentence = cleanContent.split(/\r?\n/)[0]?.trim() || '';
      const autoTitle =
        firstSentence.length > 65
          ? `${firstSentence.slice(0, 62).trimEnd()}...`
          : firstSentence;
      const cleanTitle = rawTitleInput || autoTitle;
      if (cleanContent.length < 5 || cleanTitle.length < 3) {
        throw new Error(
          tr(
            'Vui lòng nhập nội dung câu hỏi chi tiết (tối thiểu 5 ký tự).',
            'Please enter a detailed question (min 5 characters).'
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

    if (file.size > 50 * 1024 * 1024) {
      addToast({
        title: tr('Video vượt quá dung lượng cho phép', 'Video exceeds size limit'),
        description: tr(
          'Vui lòng chọn video hướng dẫn tối đa 50MB (MP4/MOV/WebM).',
          'Please choose a guidance video up to 50MB (MP4/MOV/WebM).'
        ),
        variant: 'error',
      });
      return;
    }

    setUploadingVideoProgressMap((prev) => ({ ...prev, [questionId]: 1 }));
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
      const localPreview =
        typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? trackBlobUrl(URL.createObjectURL(uploadTargetVideo))
          : undefined;
      if (isDemoMode) {
        setAnswerVideoMap((prev) => ({
          ...prev,
          [questionId]: {
            url: localPreview || `https://cdn.khongtunhi.com/demo/${encodeURIComponent(uploadTargetVideo.name)}`,
            fileName: file.name,
            fileSize: uploadTargetVideo.size,
            previewUrl: localPreview,
          },
        }));
      } else {
        const uploaded = await ktnApi.uploadChatFile(
          uploadTargetVideo,
          uploadTargetVideo.name,
          (pct) => {
            setUploadingVideoProgressMap((prev) => ({ ...prev, [questionId]: pct }));
          },
          { scope: 'forum' }
        );
        revokeBlobUrl(answerVideoMap[questionId]?.previewUrl);
        setAnswerVideoMap((prev) => ({
          ...prev,
          [questionId]: {
            url: uploaded.fileUrl,
            fileName: file.name,
            fileSize: uploaded.size ?? uploadTargetVideo.size,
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
    const maxBytes = mediaCategory === 'video' ? 50 * 1024 * 1024 : 20 * 1024 * 1024;
    if (file.size > maxBytes) {
      addToast({
        title:
          mediaCategory === 'video'
            ? tr('Video vượt quá giới hạn 50MB', 'Video exceeds 50MB limit')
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
      let uploadTargetFile = file;
      if (mediaCategory === 'video' && file.size > 6 * 1024 * 1024 && !isDemoMode) {
        const compVid = await compressShortVideoIfNeeded(file, {
          maxDurationSec: 180,
          minBytes: 6 * 1024 * 1024,
          targetMaxDim: 720,
        }).catch(() => ({ file, compressed: false }));
        if (compVid.file) uploadTargetFile = compVid.file;
      }
      if (isDemoMode) {
        const localUrl =
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? trackBlobUrl(URL.createObjectURL(uploadTargetFile)) || `https://cdn.khongtunhi.com/demo/${encodeURIComponent(uploadTargetFile.name)}`
            : `https://cdn.khongtunhi.com/demo/${encodeURIComponent(uploadTargetFile.name)}`;
        setAnswerAttachmentsMap((prev) => ({
          ...prev,
          [questionId]: [
            ...(prev[questionId] || []),
            normalizeForumAttachmentRecord({
              id: `ans-att-${Date.now()}`,
              name: file.name,
              url: localUrl,
              type: mediaCategory,
              fileType: uploadTargetFile.type,
              size: uploadTargetFile.size,
            }),
          ],
        }));
      } else {
        const uploaded = await ktnApi.uploadChatFile(uploadTargetFile, uploadTargetFile.name, undefined, { scope: 'forum' });
        setAnswerAttachmentsMap((prev) => ({
          ...prev,
          [questionId]: [
            ...(prev[questionId] || []),
            normalizeForumAttachmentRecord({
              id: `ans-att-${Date.now()}`,
              name: file.name,
              url: uploaded.fileUrl,
              type: mediaCategory,
              fileType: uploaded.fileType || uploadTargetFile.type,
              size: uploaded.size ?? uploadTargetFile.size,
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
        const uploaded = await ktnApi.uploadChatFile(audioFile, fileName, undefined, {
          scope: 'forum',
        });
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
            helpful_count: vars.markAccepted
              ? ans.helpful_count
              : typeof (res as any)?.helpfulCount === 'number'
              ? Number((res as any).helpfulCount)
              : (ans.helpful_count || 0) + (res?.alreadyVoted ? 0 : 1),
            viewerHasVotedHelpful: vars.markAccepted
              ? ans.viewerHasVotedHelpful
              : true,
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

  const renderAnswersAndReplySection = (
    q: KtnForumQuestion,
    answers: any[],
    hasAccepted: boolean
  ) => {
    const uploadPct = uploadingVideoProgressMap[q.id];
    const stagedVideo = answerVideoMap[q.id];
    const stagedAudio = answerAudioMap[q.id];
    const stagedAttachments = answerAttachmentsMap[q.id] || [];
    const isReplyOpen = Boolean(replyOpenMap[q.id]);

    const replyComposerNode =
      !isExpiredReadOnly && isReplyOpen ? (
        <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50/75 p-2.5">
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
                : tr('Nhập bình luận / phản hồi...', 'Write your comment...')
            }
            className="w-full min-w-0 rounded-lg border border-stone-200 bg-white p-2 text-xs text-stone-900 focus:border-red-800 focus:outline-hidden"
          />

          {uploadPct !== null && uploadPct !== undefined && (
            <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {tr('Đang tải video...', 'Uploading video...')}
                </span>
                <span>{uploadPct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-200">
                <div className="h-full bg-red-800 transition-[width] duration-200" style={{ width: `${uploadPct}%` }} />
              </div>
            </div>
          )}

          {stagedVideo && (
            <div className="space-y-1.5 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2">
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
                preload="none"
                src={stagedVideo.previewUrl || stagedVideo.url}
                className="max-h-40 w-full rounded-lg bg-black object-contain"
              />
            </div>
          )}

          {stagedAudio && (
            <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/50 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold text-amber-950">
                  <Mic className="h-3.5 w-3.5 shrink-0 text-red-800" />
                  <span className="truncate">{stagedAudio.fileName} (+2đ)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setAnswerAudioMap((prev) => ({ ...prev, [q.id]: null }))}
                  className="shrink-0 text-xs font-bold text-red-700 hover:underline"
                >
                  {tr('Gỡ', 'Remove')}
                </button>
              </div>
              <audio
                controls
                preload="none"
                src={stagedAudio.previewUrl || resolveUploadedMediaUrl(stagedAudio.url)}
                className="h-7 w-full"
              />
            </div>
          )}

          {showVoiceRecorderFor === q.id && (
            <div className="rounded-lg border border-red-200 bg-red-50/30 p-2">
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

          {stagedAttachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {stagedAttachments.map((att, idx) => (
                <span
                  key={att.id || idx}
                  className="inline-flex max-w-full items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-medium text-stone-700"
                >
                  <Paperclip className="h-3 w-3 shrink-0 text-red-800" />
                  <span className="max-w-[140px] truncate">{att.name}</span>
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
            <div className="flex flex-wrap items-center gap-1.5">
              {isTeacherOrAdmin && (
                <>
                  <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100">
                    <Video className="h-3 w-3 text-red-800" />
                    <span>{tr('Video (+5đ)', 'Video (+5)')}</span>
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
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-bold text-red-900 hover:bg-red-100"
                  >
                    <Mic className="h-3 w-3 text-red-800" />
                    <span>{tr('Ghi âm (+2đ)', 'Voice (+2)')}</span>
                  </button>
                </>
              )}

              <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100">
                {uploadingAnswerAttachmentFor === q.id ? (
                  <Loader2 className="h-3 w-3 animate-spin text-red-800" />
                ) : (
                  <Paperclip className="h-3 w-3 text-stone-600" />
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

            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setReplyOpenMap((prev) => ({ ...prev, [q.id]: false }))}
                className="inline-flex min-h-[32px] items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-100"
              >
                {tr('Đóng', 'Close')}
              </button>
              <button
                type="button"
                data-testid={`forum-submit-answer-btn-${q.id}`}
                onClick={() => submitAnswerMutation.mutate(q.id)}
                disabled={
                  submitAnswerMutation.isPending ||
                  (uploadPct !== null && uploadPct !== undefined)
                }
                className="inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
              >
                {submitAnswerMutation.isPending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Send className="h-3 w-3" />
                )}
                <span>
                  {isTeacherOrAdmin ? tr('Gửi lời giải', 'Post Answer') : tr('Gửi', 'Send')}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null;

    return (
      <ForumCommentThread
        questionId={q.id}
        answers={answers}
        lang={lang}
        forceExpandAll={isReplyOpen || expandedQuestionId === q.id}
        answerCardTestIdPrefix="forum-answer-card"
        videoTestIdPrefix="forum-answer-video"
        audioTestIdPrefix="forum-answer-audio"
        composerSlot={replyComposerNode}
        renderAnswerHeaderActions={(ans, isTeacherAnswer) => {
          if (!isTeacherAnswer) return null;
          return (
            <span className="inline-flex items-center gap-2">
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
                  className={`inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] touch-manipulation transition-colors ${
                    ans.viewerHasVotedHelpful
                      ? 'font-semibold text-red-800'
                      : 'text-stone-500 hover:text-stone-900'
                  }`}
                >
                  <ThumbsUp className="h-3 w-3" />
                  <span>{ans.helpful_count || 0}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-stone-400">
                  <ThumbsUp className="h-3 w-3" />
                  <span>{ans.helpful_count || 0}</span>
                </span>
              )}

              {!isExpiredReadOnly &&
                (q.isOwnQuestion || user?.role === 'admin') &&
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
                    className="text-[11px] font-semibold text-red-800 touch-manipulation hover:underline"
                  >
                    {tr('Đã hiểu bài', 'Mark Helpful')}
                  </button>
                )}

              {((user?.role === 'admin' && user?.adminTier !== 'ops') ||
                (user?.role === 'teacher' &&
                  Boolean(
                    user?.email &&
                      (ans.author_email?.toLowerCase() === user.email.toLowerCase() ||
                        q.claimed_by_email?.toLowerCase() === user.email.toLowerCase())
                  ))) && (
                <button
                  type="button"
                  onClick={() =>
                    moderateMutation.mutate({
                      targetType: 'answer',
                      targetId: ans.id,
                      action: 'hide',
                    })
                  }
                  className="inline-flex items-center gap-0.5 text-[11px] text-stone-400 touch-manipulation hover:text-red-800"
                  title={tr('Ẩn bình luận', 'Hide comment')}
                >
                  <ShieldAlert className="h-3 w-3" />
                  <span className="sr-only">{tr('Ẩn', 'Hide')}</span>
                </button>
              )}
            </span>
          );
        }}
      />
    );
  };

  return (
    <div data-testid="lesson-forum-panel" className="mt-2 w-full min-w-0 space-y-2">
      {isExpiredReadOnly && (
        <div
          data-testid="forum-expired-readonly-banner"
          className="flex flex-col gap-2 rounded-lg border-l-2 border-red-800 bg-stone-50 px-3 py-2 text-xs text-stone-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-800" />
            <span className="font-semibold">
              {tr('Khóa học đã hết hạn — Chỉ xem câu hỏi cũ', 'Access expired — Read-only view')}
            </span>
          </div>
          {onRequestConsultOrRenew && (
            <button
              type="button"
              data-testid="forum-expired-renew-btn"
              onClick={onRequestConsultOrRenew}
              className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
            >
              <span>{tr('Gia hạn khóa học', 'Renew Access')}</span>
            </button>
          )}
        </div>
      )}

      {/* Single-Row Desktop / 2-Line Mobile Minimal Toolbar */}
      <div className="space-y-1">
        <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:justify-between md:border-b md:border-stone-200">
          <div className="order-2 flex items-center gap-4 overflow-x-auto whitespace-nowrap border-b border-stone-200 md:order-1 md:border-b-0">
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
                className={`-mb-px inline-flex min-h-[36px] shrink-0 items-center border-b-2 px-0.5 text-xs font-semibold whitespace-nowrap touch-manipulation transition-colors ${
                  statusFilter === f.id
                    ? 'border-red-800 text-stone-950'
                    : 'border-transparent text-stone-500 hover:text-stone-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="order-1 flex items-center gap-2 md:order-2 md:pb-1.5">
            <div className="relative min-w-0 flex-1 md:w-52 md:flex-initial">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                data-testid="forum-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr(`Tìm trong Bài ${lessonNumber}...`, `Search Lesson ${lessonNumber}...`)}
                className="min-h-[34px] w-full min-w-0 rounded-lg border border-stone-200 bg-white py-1 pr-2.5 pl-8 text-xs text-stone-900 focus:border-red-800 focus:outline-hidden"
              />
            </div>

            {!isExpiredReadOnly && (
              <button
                type="button"
                data-testid="forum-open-ask-form-btn"
                onClick={() => setShowAskForm((prev) => !prev)}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-3 py-1 text-xs font-semibold text-white touch-manipulation transition-[transform,background-color] duration-100 hover:bg-red-900 active:scale-[0.97]"
              >
                {showAskForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span className="sm:hidden">{showAskForm ? tr('Đóng', 'Close') : tr('Hỏi', 'Ask')}</span>
                <span className="hidden sm:inline">
                  {showAskForm ? tr('Đóng', 'Close') : tr('Đặt câu hỏi', 'Ask')}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11.5px]">
          {(
            [
              { id: 'all', label: tr('Tất cả', 'All') },
              { id: 'homework', label: tr('Bài tập', 'Homework') },
              { id: 'qa', label: tr('Hỏi đáp', 'Q&A') },
            ] as const
          ).map((tp, idx) => (
            <React.Fragment key={tp.id}>
              {idx > 0 && <span className="text-stone-300">·</span>}
              <button
                type="button"
                data-testid={`forum-type-${tp.id}`}
                onClick={() => setEntryTypeFilter(tp.id)}
                className={`min-h-[28px] whitespace-nowrap touch-manipulation transition-colors ${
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

        {isTeacherOrAdmin && (
          <p
            data-testid="forum-points-policy-notice"
            className="text-[11px] leading-[1.4] text-stone-400"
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
          className="space-y-3 rounded-xl border border-red-200 bg-red-50/30 p-3 sm:p-3.5"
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
                {tr('Tiêu đề (tùy chọn)', 'Title (optional)')}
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
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-2xs touch-manipulation transition-[transform,background-color] duration-100 hover:bg-red-900 active:scale-[0.97] disabled:opacity-50"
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

      {/* Frameless Compact Thread Stream */}
      {questionsQuery.isLoading ? (
        <div className="flex items-center justify-center py-8 text-xs text-stone-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-red-800" />
          {tr('Đang tải câu hỏi...', 'Loading questions...')}
        </div>
      ) : questions.length === 0 ? (
        <div
          data-testid="forum-empty-state"
          className="px-4 py-8 text-center text-xs text-stone-500"
        >
          <p className="font-semibold text-stone-700">
            {tr('Chưa có câu hỏi', 'No questions yet')}
          </p>
        </div>
      ) : (
        <div
          data-testid="student-forum-compact-list"
          className="divide-y divide-stone-200/70"
        >
          {questions.map((q: KtnForumQuestion) => {
            const answers = q.answers || [];
            const hasAccepted = Boolean(
              q.accepted_answer_id || answers.some((a) => a.is_accepted)
            );
            const isHomework =
              q.entry_type === 'homework_submission' || Boolean(q.homework_id);
            const isPendingHw =
              isHomework &&
              q.homework_status === 'pending' &&
              q.status !== 'answered' &&
              q.status !== 'resolved';
            const hwSummary = isHomework ? parseHomeworkSummary(q, lang) : null;
            const isDetailExpanded = Boolean(expandedDetailMap[q.id]);

            return (
              <div
                key={q.id}
                data-forum-question-id={q.id}
                data-testid={`forum-question-card-${q.id}`}
                className="py-2.5"
              >
                {/* Line 1: Entry type tag + Author + time + ONE calm status indicator */}
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <ForumEntryTypeBadge
                      isHomework={isHomework}
                      lang={lang}
                      testId={isHomework ? `forum-hw-tag-${q.id}` : `forum-qa-tag-${q.id}`}
                    />
                    <strong className="truncate text-[12.5px] font-semibold text-stone-900">
                      {q.student_name}
                    </strong>
                    <span className="shrink-0 text-[11px] text-stone-400">
                      · {formatRelativeTimeVi(q.created_at)}
                    </span>
                    <span
                      data-testid={`forum-question-lesson-badge-${q.id}`}
                      className="sr-only"
                    >
                      {formatLessonHeading(
                        q.lesson_number || lessonNumber,
                        q.lesson_title_snapshot || lessonTitle,
                        lang
                      )}
                    </span>
                    {isTeacherOrAdmin && q.class_code && (
                      <span className="text-[11px] font-medium text-stone-500">
                        · {q.class_code}
                      </span>
                    )}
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
                          className="inline-flex items-center gap-0.5 font-mono text-[11px] font-medium text-red-800 touch-manipulation hover:underline"
                          title={tr('Tua video tới đoạn này', 'Seek video to timestamp')}
                        >
                          <Play className="h-2.5 w-2.5 fill-red-800 text-red-800" />
                          <span>
                            {q.video_timestamp_label ||
                              formatSecondsToTimestamp(q.video_timestamp_seconds)}
                          </span>
                        </button>
                      )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
                    {isHomework ? (
                      <>
                        {q.homework_status === 'revision_requested' ? (
                          <span
                            data-testid={`forum-hw-status-${q.id}`}
                            className="font-semibold text-red-800"
                          >
                            {tr('Làm lại', 'Revision')}
                          </span>
                        ) : q.homework_status === 'graded' ||
                          (q.homework_score !== null && q.homework_score !== undefined) ? (
                          <span
                            data-testid={`forum-hw-status-${q.id}`}
                            className="rounded bg-stone-100 px-1.5 py-0.5 font-bold text-stone-900"
                          >
                            {q.homework_score !== null && q.homework_score !== undefined
                              ? `${q.homework_score}/10`
                              : tr('Đạt', 'Passed')}
                          </span>
                        ) : (
                          <span
                            data-testid={`forum-hw-status-${q.id}`}
                            className="font-semibold text-red-800"
                          >
                            {tr('Chờ chấm', 'Pending')}
                          </span>
                        )}
                      </>
                    ) : hasAccepted || q.status === 'resolved' ? (
                      <span className="inline-flex items-center gap-0.5 font-medium text-stone-500">
                        <CheckCircle2 className="h-3 w-3 shrink-0 text-stone-600" />
                        {tr('Đã hiểu bài', 'Resolved')}
                      </span>
                    ) : isPendingHw || answers.length === 0 ? (
                      <span className="font-medium text-red-800">
                        {tr('Chờ trả lời', 'Awaiting reply')}
                      </span>
                    ) : null}

                    {q.claimed_by_name &&
                      (q.status === 'open' || q.status === 'claimed') && (
                        <span
                          data-testid={`forum-claimed-badge-${q.id}`}
                          className="font-medium text-stone-500"
                        >
                          · {q.claimed_by_name}
                        </span>
                      )}
                  </div>
                </div>

                {/* Line 2: Homework goes straight to 1-line summary (no redundant lesson line); Q&A shows non-duplicate title + body */}
                <div className="mt-0.5">
                  {hwSummary ? (
                    <ForumHomeworkSummaryRow
                      question={q}
                      lang={lang}
                      expanded={isDetailExpanded}
                      onToggleExpand={() =>
                        setExpandedDetailMap((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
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
                                displayTitle ? 'mt-0.5 text-[13px] text-stone-600' : 'text-[13px] text-stone-800'
                              } whitespace-pre-line leading-[1.45] ${
                                isDetailExpanded ? '' : 'line-clamp-2'
                              }`}
                            >
                              {displayContent}
                            </p>
                            {(displayContent.length > 140 || displayContent.includes('\n')) && (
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
                        {q.attachments && q.attachments.length > 0 && (
                          <ForumCompactMediaStrip attachments={q.attachments} lang={lang} />
                        )}
                      </>
                    );
                  })()}

                  {/* Line 3: Minimal text micro-actions */}
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11.5px] text-stone-500">
                    {!isExpiredReadOnly && (
                      <button
                        type="button"
                        data-testid={`forum-open-reply-btn-${q.id}`}
                        onClick={() =>
                          setReplyOpenMap((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                        }
                        className="font-medium text-stone-600 touch-manipulation hover:text-red-800 hover:underline"
                      >
                        {replyOpenMap[q.id]
                          ? tr('Đóng trả lời', 'Close')
                          : answers.length > 0
                          ? tr(`Phản hồi (${answers.length})`, `Reply (${answers.length})`)
                          : tr('Trả lời', 'Reply')}
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`forum-follow-btn-${q.id}`}
                      onClick={() =>
                        followMutation.mutate({
                          questionId: q.id,
                          following: !q.isFollowing,
                        })
                      }
                      className={`touch-manipulation hover:underline ${
                        q.isFollowing
                          ? 'font-medium text-stone-900'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      {q.isFollowing
                        ? `${tr('Đang theo dõi', 'Following')} (${q.followCount || 1})`
                        : tr('Theo dõi câu hỏi', 'Follow')}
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
                          className="inline-flex items-center gap-1 font-medium text-red-800 touch-manipulation hover:underline"
                        >
                          <UserCheck className="h-3 w-3" />
                          <span>{tr('Nhận trả lời', 'Claim')}</span>
                        </button>
                      ) : (user?.role === 'admin' ||
                          (Boolean(user?.email) &&
                            q.claimed_by_email?.toLowerCase() === user.email.toLowerCase())) ? (
                        <button
                          type="button"
                          data-testid={`forum-unclaim-btn-${q.id}`}
                          onClick={() =>
                            claimMutation.mutate({ questionId: q.id, action: 'unclaim' })
                          }
                          className="font-medium text-stone-500 touch-manipulation hover:text-stone-800"
                        >
                          {tr('Nhường lại', 'Release')}
                        </button>
                      ) : null)}
                  </div>
                </div>

                {/* Line 4: Frameless thread rail */}
                {renderAnswersAndReplySection(q, answers, hasAccepted)}
              </div>
            );
          })}

          {questionsQuery.data?.pagination?.hasMore && (
            <div className="pt-2 text-center">
              <button
                type="button"
                data-testid="lesson-forum-load-more-btn"
                onClick={() => setPageLimit((prev) => prev + 20)}
                disabled={questionsQuery.isFetching}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
              >
                {questionsQuery.isFetching ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{tr('Đang tải thêm...', 'Loading more...')}</span>
                  </>
                ) : (
                  <span>
                    {tr('Xem thêm bài cũ', 'Load older posts')}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

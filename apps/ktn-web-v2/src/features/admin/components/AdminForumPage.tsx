import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trophy,
  Unlock,
  X,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { TeacherForumCompetitionPanel } from './TeacherForumCompetitionPanel';
import { SearchableEntityCombobox } from '@/features/classrooms/components/SearchableEntityCombobox';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import { ktnApi } from '@/services/api/ktnApiClient';
import { DEMO_COURSES } from '@/lib/demoData';
import {
  formatRelativeTime,
  formatShortPersonName,
  normalizeViSearchText,
} from '@/lib/utils';
import type {
  KtnCourse,
  KtnForumAttachment,
  KtnForumQuestion,
} from '@/types/ktn.types';
import {
  ForumCommentThread,
  ForumCompactMediaStrip,
  ForumEntryTypeBadge,
  detectAttachmentKind,
  formatCompactCourseLabel,
  parseHomeworkSummary,
} from '@/features/forum/forumThreadShared';
import {
  normalizeForumAttachmentRecord,
  normalizeForumQuestionRecord,
} from '@/features/teacher/components/TeacherForumInbox';

type ForumFilterPreset =
  | 'all'
  | 'unanswered'
  | 'overdue'
  | 'homework'
  | 'qa'
  | 'hidden';

const PAGE_SIZE = 20;

function buildDemoAdminForumQuestions(): KtnForumQuestion[] {
  const now = Date.now();
  const h = (hours: number) => new Date(now - hours * 3600 * 1000).toISOString();
  return [
    {
      id: 'fq-demo-admin-1',
      course_id: '6adadba969897b0002482ca5',
      course_title: 'HSK 1 (3.0)',
      unit_id: 'unit-3',
      lesson_num: 3,
      lesson_number: 3,
      lesson_title_snapshot: 'Bài 3: Cảm ơn và xin lỗi',
      student_id: 'HS-204',
      student_email: 'minhanh@khongtunhi.com',
      student_name: 'Bé Nguyễn Minh Anh',
      title: 'Phân biệt 谢谢 và 不客气 khi nói nhanh',
      content:
        'Thầy cô cho em hỏi lúc nghe băng ở phút 04:12 âm thứ hai đọc nhẹ thành thanh nhẹ hay vẫn giữ nguyên thanh 4 ạ? Em có chụp lại phần bài tập liên quan bên dưới.',
      video_timestamp_seconds: 252,
      video_timestamp_label: '04:12',
      attachments: [
        {
          id: 'att-demo-1',
          name: 'bai-3-ghi-chu.svg',
          url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%25" height="100%25" fill="%23fafaf9"/><text x="20" y="95" font-family="sans-serif" font-size="18" fill="%23991b1b">Ghi chu Bai 3 - HSK 1</text></svg>',
          type: 'image',
          kind: 'image',
        },
      ],
      status: 'open',
      slaStatus: 'overdue_12h',
      entry_type: 'qa',
      answer_count: 0,
      answers_count: 0,
      answersCount: 0,
      answers: [],
      created_at: h(16),
      updated_at: h(16),
    },
    {
      id: 'fq-demo-admin-2',
      course_id: '6af2d9719a8b000002ad4bc0',
      course_title: 'HSK 2 (3.0)',
      unit_id: 'unit-5',
      lesson_num: 5,
      lesson_number: 5,
      lesson_title_snapshot: 'Bài 5: Hỏi đường & phương hướng',
      student_id: 'HS-309',
      student_email: 'giahuy@khongtunhi.com',
      student_name: 'Bé Trần Gia Huy',
      title: 'Bài 5: Hỏi đường & phương hướng',
      content:
        'Đã làm: 12/15 câu · Tự chấm trên sách: 10/12 câu đúng.\nGhi chú: Em còn vướng 2 câu viết lại bằng từ 离 và 往 ở trang 38, nhờ thầy cô xem giúp nét chữ.',
      attachments: [
        {
          id: 'att-demo-2a',
          name: 'trang-38-1.svg',
          url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%25" height="100%25" fill="%23fffbeb"/><text x="20" y="95" font-family="sans-serif" font-size="18" fill="%2392400e">Bai tap trang 38 (Anh 1)</text></svg>',
          type: 'image',
          kind: 'image',
        },
        {
          id: 'att-demo-2b',
          name: 'trang-38-2.svg',
          url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%25" height="100%25" fill="%23fffbeb"/><text x="20" y="95" font-family="sans-serif" font-size="18" fill="%2392400e">Bai tap trang 38 (Anh 2)</text></svg>',
          type: 'image',
          kind: 'image',
        },
      ],
      status: 'claimed',
      claimed_by_teacher_name: 'Cô Lâm Mỹ Linh',
      claimed_by_name: 'Cô Lâm Mỹ Linh',
      claimed_by_email: 'linh.lam@khongtunhi.com',
      claimed_at: h(0.4),
      claim_expires_at: new Date(now + 36 * 60 * 1000).toISOString(),
      claimRemainingMinutes: 36,
      slaStatus: 'warn_2h',
      entry_type: 'homework_submission',
      homework_id: 'hw-demo-2',
      homework_status: 'pending',
      answer_count: 0,
      answers_count: 0,
      answersCount: 0,
      answers: [],
      created_at: h(3.5),
      updated_at: h(0.4),
    },
    {
      id: 'fq-demo-admin-3',
      course_id: '6b1817bc5c4bbe2a8257d2ef',
      course_title: 'HSK 3 (3.0)',
      unit_id: 'unit-2',
      lesson_num: 2,
      lesson_number: 2,
      lesson_title_snapshot: 'Bài 2: Mời khách dùng trà',
      student_id: 'HS-415',
      student_email: 'baochau@khongtunhi.com',
      student_name: 'Bé Lê Bảo Châu',
      title: 'Bài 2: Ngữ pháp bổ ngữ kết quả',
      content:
        'Đã làm: 15/15 câu · Tự chấm trên sách: 14/15 câu đúng.\nGhi chú: Em hoàn thành đủ bài đọc và tập viết chữ Hán.',
      attachments: [],
      status: 'answered',
      slaStatus: 'normal',
      entry_type: 'homework_submission',
      homework_id: 'hw-demo-3',
      homework_status: 'graded',
      homework_score: 9.5,
      homework_graded_by_name: 'Thầy Hoàng Minh',
      answer_count: 1,
      answers_count: 1,
      answersCount: 1,
      answers: [
        {
          id: 'ans-demo-3',
          question_id: 'fq-demo-admin-3',
          teacher_id: 'GV-02',
          author_name: 'Thầy Hoàng Minh',
          author_role: 'teacher',
          content:
            'Chữ viết cân đối, phần bổ ngữ kết quả dùng 做好 và 写完 rất tự nhiên. Chú ý thêm thanh điệu chữ 请 ở câu 14 nhé.',
          homework_score: 9.5,
          homework_status: 'graded',
          is_accepted: true,
          helpful_count: 3,
          status: 'visible',
          created_at: h(5),
        },
      ],
      created_at: h(9),
      updated_at: h(5),
    },
    {
      id: 'fq-demo-admin-4',
      course_id: '6adadba969897b0002482ca5',
      course_title: 'HSK 1 (3.0)',
      unit_id: 'unit-1',
      lesson_num: 1,
      lesson_number: 1,
      lesson_title_snapshot: 'Bài 1: Chào hỏi',
      student_id: 'HS-112',
      student_email: 'anhkhoa@khongtunhi.com',
      student_name: 'Bé Phạm Anh Khoa',
      title: 'Bài đăng trùng nội dung buổi 1',
      content: 'Thử gửi nhầm hai lần cùng một câu hỏi về phát âm thanh 3.',
      attachments: [],
      status: 'hidden',
      slaStatus: 'normal',
      entry_type: 'qa',
      answer_count: 0,
      answers_count: 0,
      answersCount: 0,
      answers: [],
      created_at: h(28),
      updated_at: h(20),
    },
  ];
}

function summarizeAttachmentsMeta(
  attachments: KtnForumAttachment[] | undefined,
  tr: (vi: string, en: string) => string
): string[] {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  let imgCount = 0;
  let videoCount = 0;
  let audioCount = 0;
  let fileCount = 0;
  for (const att of attachments) {
    const k = detectAttachmentKind(att.kind || att.type, att.url);
    if (k === 'image') imgCount += 1;
    else if (k === 'video') videoCount += 1;
    else if (k === 'audio') audioCount += 1;
    else fileCount += 1;
  }
  const parts: string[] = [];
  if (imgCount > 0) parts.push(`${imgCount} ${tr('ảnh', 'img')}`);
  if (videoCount > 0) parts.push(`${videoCount} video`);
  if (audioCount > 0) parts.push(`${audioCount} ${tr('ghi âm', 'audio')}`);
  if (fileCount > 0) parts.push(`${fileCount} ${tr('tệp', 'file')}`);
  return parts;
}

export const AdminForumPage: React.FC = () => {
  const { user } = useAuthStore();
  const { isDemoMode, addToast } = useUiStore();
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeForumSection: 'forum' | 'competition' =
    searchParams.get('tab') === 'competition' ? 'competition' : 'forum';
  const paramQuestionId = (searchParams.get('questionId') || '').trim();
  const isOpsManager = user?.role === 'admin' && user?.adminTier === 'ops';
  const isSeniorAdmin = user?.role === 'admin' && !isOpsManager;

  const [activeFilter, setActiveFilter] = useState<ForumFilterPreset>('all');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(() => paramQuestionId || null);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);

  const [extraPages, setExtraPages] = useState<KtnForumQuestion[]>([]);
  const [extraHasMore, setExtraHasMore] = useState<boolean | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [demoQuestions, setDemoQuestions] = useState<KtnForumQuestion[]>(() =>
    buildDemoAdminForumQuestions()
  );

  const [replyTextByQid, setReplyTextByQid] = useState<Record<string, string>>({});
  const [scoreByQid, setScoreByQid] = useState<Record<string, string>>({});
  const [gradeStatusByQid, setGradeStatusByQid] = useState<
    Record<string, 'graded' | 'revision_requested'>
  >({});
  const [videoByQid, setVideoByQid] = useState<
    Record<string, { url: string; size?: number; name?: string } | null>
  >({});
  const [attachmentsByQid, setAttachmentsByQid] = useState<
    Record<string, KtnForumAttachment[]>
  >({});
  const [uploadingQid, setUploadingQid] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeUploadQidRef = useRef<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (paramQuestionId) {
      setExpandedId(paramQuestionId);
    }
  }, [paramQuestionId]);

  useEffect(() => {
    if (!isSeniorAdmin && activeFilter === 'hidden') {
      setActiveFilter('all');
    }
  }, [isSeniorAdmin, activeFilter]);

  useEffect(() => {
    setExtraPages([]);
    setExtraHasMore(null);
  }, [activeFilter, selectedCourseId, debouncedSearch, isDemoMode]);

  const coursesQuery = useQuery<KtnCourse[]>({
    queryKey: ['ktn-admin-forum-courses', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_COURSES;
      return ktnApi.getCourses();
    },
    staleTime: 5 * 60 * 1000,
  });

  const courseTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of coursesQuery.data || []) {
      const compact = formatCompactCourseLabel(c.shortTitle || c.title);
      if (c.id) map.set(c.id, compact);
      if (c.code) map.set(c.code.toLowerCase(), compact);
    }
    return map;
  }, [coursesQuery.data]);

  const apiParams = useMemo(() => {
    let status: string = 'all';
    let entryType: 'all' | 'homework' | 'qa' = 'all';
    if (activeFilter === 'unanswered') status = 'unanswered';
    else if (activeFilter === 'overdue') status = 'overdue';
    else if (activeFilter === 'hidden') status = 'hidden';
    else if (activeFilter === 'homework') entryType = 'homework';
    else if (activeFilter === 'qa') entryType = 'qa';
    return {
      courseId: selectedCourseId || undefined,
      status,
      entryType,
      q: debouncedSearch || undefined,
      limit: PAGE_SIZE,
    };
  }, [activeFilter, selectedCourseId, debouncedSearch]);

  const forumQuery = useQuery({
    queryKey: [
      'ktn-admin-forum-list',
      activeFilter,
      selectedCourseId,
      debouncedSearch,
      isDemoMode,
      isOpsManager,
    ],
    queryFn: async () => {
      if (isDemoMode) {
        const kw = normalizeViSearchText(debouncedSearch);
        const visibleBase = demoQuestions.filter(
          (q) =>
            q.status !== 'hidden' &&
            (!selectedCourseId || q.course_id === selectedCourseId)
        );
        const allForSummary = demoQuestions.filter(
          (q) => !selectedCourseId || q.course_id === selectedCourseId
        );
        const isHw = (q: KtnForumQuestion) =>
          q.entry_type === 'homework_submission' || Boolean(q.homework_id);
        const isPendingHw = (q: KtnForumQuestion) =>
          isHw(q) &&
          q.homework_status === 'pending' &&
          q.status !== 'answered' &&
          q.status !== 'resolved';

        const summary = {
          total: visibleBase.length,
          openCount: visibleBase.filter((q) => q.status === 'open').length,
          unansweredCount: visibleBase.filter(
            (q) =>
              isPendingHw(q) ||
              ((q.answer_count || 0) === 0 &&
                q.status !== 'answered' &&
                q.status !== 'resolved')
          ).length,
          overdueCount: visibleBase.filter((q) => q.slaStatus === 'overdue_12h')
            .length,
          claimedCount: visibleBase.filter((q) => q.status === 'claimed')
            .length,
          answeredCount: visibleBase.filter(
            (q) =>
              !isPendingHw(q) &&
              ((q.answer_count || 0) > 0 ||
                q.status === 'answered' ||
                q.status === 'resolved')
          ).length,
          resolvedCount: visibleBase.filter((q) => q.status === 'resolved')
            .length,
          homeworkTotalCount: visibleBase.filter(isHw).length,
          homeworkPendingCount: visibleBase.filter(
            (q) =>
              isHw(q) &&
              q.status !== 'answered' &&
              q.status !== 'resolved' &&
              q.homework_status !== 'graded'
          ).length,
          qaTotalCount: visibleBase.filter((q) => !isHw(q)).length,
          hiddenCount: isSeniorAdmin
            ? allForSummary.filter((q) => q.status === 'hidden').length
            : 0,
        };

        const filtered = allForSummary.filter((q) => {
          if (activeFilter === 'hidden') {
            return isSeniorAdmin && q.status === 'hidden';
          }
          if (q.status === 'hidden') return false;
          if (activeFilter === 'unanswered') {
            if (
              !isPendingHw(q) &&
              ((q.answer_count || 0) > 0 ||
                q.status === 'answered' ||
                q.status === 'resolved')
            ) {
              return false;
            }
          } else if (activeFilter === 'overdue') {
            if (q.slaStatus !== 'overdue_12h') return false;
          } else if (activeFilter === 'homework') {
            if (!isHw(q)) return false;
          } else if (activeFilter === 'qa') {
            if (isHw(q)) return false;
          }
          if (kw) {
            const hay = normalizeViSearchText(
              `${q.title} ${q.content} ${q.student_name} ${q.lesson_title_snapshot} ${q.course_title || ''}`
            );
            if (!hay.includes(kw)) return false;
          }
          return true;
        });

        return {
          ok: true,
          questions: filtered.slice(0, PAGE_SIZE),
          totalCount: summary.total,
          openCount: summary.openCount,
          summary,
          pagination: {
            limit: PAGE_SIZE,
            offset: 0,
            total: filtered.length,
            hasMore: filtered.length > PAGE_SIZE,
          },
        };
      }

      return ktnApi.getForumQuestions({
        ...apiParams,
        offset: 0,
      });
    },
    staleTime: 25_000,
  });

  const firstPageItems = useMemo(
    () =>
      (forumQuery.data?.questions || []).map((q) =>
        normalizeForumQuestionRecord(q, lang)
      ),
    [forumQuery.data?.questions, lang]
  );

  const items = useMemo(() => {
    const merged: KtnForumQuestion[] = [];
    const seen = new Set<string>();
    for (const q of [...firstPageItems, ...extraPages]) {
      if (!seen.has(q.id)) {
        seen.add(q.id);
        merged.push(q);
      }
    }
    return merged;
  }, [firstPageItems, extraPages]);

  const hasMore =
    extraHasMore !== null
      ? extraHasMore
      : Boolean(forumQuery.data?.pagination?.hasMore);
  const summary = forumQuery.data?.summary;

  const filterChips = useMemo(() => {
    const chips: Array<{
      id: ForumFilterPreset;
      label: string;
      count?: number;
    }> = [
      { id: 'all', label: tr('Tất cả', 'All'), count: summary?.total },
      {
        id: 'unanswered',
        label: tr('Chờ xử lý', 'Pending'),
        count: summary?.unansweredCount ?? summary?.openCount,
      },
      {
        id: 'overdue',
        label: tr('Quá hạn >12h', 'Overdue >12h'),
        count: summary?.overdueCount,
      },
      {
        id: 'homework',
        label: tr('Bài tập', 'Homework'),
        count: summary?.homeworkTotalCount,
      },
      {
        id: 'qa',
        label: tr('Hỏi đáp', 'Q&A'),
        count: summary?.qaTotalCount,
      },
    ];
    if (isSeniorAdmin) {
      chips.push({
        id: 'hidden',
        label: tr('Đã ẩn', 'Hidden'),
        count: summary?.hiddenCount,
      });
    }
    return chips;
  }, [summary, isSeniorAdmin, tr]);

  const handleLoadMore = async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    try {
      if (isDemoMode) {
        setExtraHasMore(false);
        return;
      }
      const nextRes = await ktnApi.getForumQuestions({
        ...apiParams,
        offset: items.length,
      });
      const normalizedNext = (nextRes.questions || []).map((q) =>
        normalizeForumQuestionRecord(q, lang)
      );
      setExtraPages((prev) => [...prev, ...normalizedNext]);
      setExtraHasMore(Boolean(nextRes.pagination?.hasMore));
    } catch (err) {
      addToast({
        title: tr('Chưa tải thêm được bài', 'Unable to load more'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setIsLoadingMore(false);
    }
  };

  const refreshAllForumQueries = () => {
    setExtraPages([]);
    setExtraHasMore(null);
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-list'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-summary'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
  };

  const moderateMutation = useMutation({
    mutationFn: async (payload: {
      targetType: 'question' | 'answer';
      targetId: string;
      action: 'resolve' | 'reopen' | 'hide' | 'unhide' | 'release_claim';
      questionId?: string;
    }) => {
      if (isDemoMode) {
        return { ok: true, revokedPoints: 0 };
      }
      return ktnApi.moderateForumItem({
        targetType: payload.targetType,
        targetId: payload.targetId,
        action: payload.action,
      });
    },
    onSuccess: (res, vars) => {
      if (isDemoMode) {
        setDemoQuestions((prev) =>
          prev.map((q) => {
            if (vars.targetType === 'question' && q.id === vars.targetId) {
              if (vars.action === 'release_claim') {
                return {
                  ...q,
                  status: q.status === 'claimed' ? 'open' : q.status,
                  claimed_by_email: null,
                  claimed_by_name: null,
                  claimed_by_teacher_name: null,
                  claimed_at: null,
                  claim_expires_at: null,
                  claimRemainingMinutes: null,
                };
              }
              if (vars.action === 'resolve') return { ...q, status: 'resolved' };
              if (vars.action === 'reopen') return { ...q, status: 'open' };
              if (vars.action === 'hide') return { ...q, status: 'hidden' };
              if (vars.action === 'unhide') {
                return {
                  ...q,
                  status: (q.answer_count || 0) > 0 ? 'answered' : 'open',
                };
              }
            }
            if (vars.targetType === 'answer' && q.id === vars.questionId) {
              const nextAns = (q.answers || []).map((a) =>
                a.id === vars.targetId
                  ? {
                      ...a,
                      status: vars.action === 'hide' ? 'hidden' : 'visible',
                    }
                  : a
              );
              const visibleCount = nextAns.filter(
                (a) => a.status !== 'hidden'
              ).length;
              return {
                ...q,
                answers: nextAns,
                answer_count: visibleCount,
                answers_count: visibleCount,
                answersCount: visibleCount,
              };
            }
            return q;
          })
        );
      }

      const revoked = Number(res?.revokedPoints || 0);
      addToast({
        title:
          vars.action === 'release_claim'
            ? tr('Đã gỡ nhận ca', 'Claim released')
            : vars.action === 'hide'
            ? tr('Đã ẩn nội dung', 'Content hidden')
            : vars.action === 'unhide'
            ? tr('Đã hiện lại nội dung', 'Content restored')
            : vars.action === 'resolve'
            ? tr('Đã đóng chủ đề', 'Thread closed')
            : tr('Đã mở lại chủ đề', 'Thread reopened'),
        description:
          revoked > 0
            ? tr(
                `Đã thu hồi ${revoked} điểm thưởng liên quan.`,
                `Revoked ${revoked} related contribution points.`
              )
            : undefined,
        variant: 'success',
      });
      refreshAllForumQueries();
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể cập nhật', 'Action failed'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const replyMutation = useMutation({
    mutationFn: async (q: KtnForumQuestion) => {
      const cleanText = (replyTextByQid[q.id] || '').trim();
      const qVideo = videoByQid[q.id];
      const cleanVideo = (qVideo?.url || '').trim();
      const qAttachments = attachmentsByQid[q.id] || [];
      const isHomework =
        q.entry_type === 'homework_submission' || Boolean(q.homework_id);

      const rawScoreStr = (scoreByQid[q.id] ?? '').trim();
      let parsedScore: number | null = null;
      if (isHomework && rawScoreStr !== '') {
        const n = Number(rawScoreStr);
        if (!Number.isFinite(n) || n < 0 || n > 10 || Math.round(n * 2) !== n * 2) {
          throw new Error(
            tr(
              'Điểm số phải từ 0 đến 10 theo bước 0.5 (ví dụ 8.5, 9, 9.5).',
              'Score must be between 0 and 10 in 0.5 steps.'
            )
          );
        }
        parsedScore = n;
      }

      if (
        !cleanText &&
        !cleanVideo &&
        qAttachments.length === 0 &&
        parsedScore === null
      ) {
        throw new Error(
          tr(
            'Vui lòng nhập nội dung phản hồi hoặc đính kèm ảnh/video.',
            'Please enter a reply or attach an image/video.'
          )
        );
      }

      const hwGradeStatus = gradeStatusByQid[q.id] || 'graded';
      const effectiveContent =
        cleanText ||
        (isHomework && parsedScore !== null
          ? tr(
              `Quản lý đã chấm bài tập (${parsedScore}/10).`,
              `Graded homework (${parsedScore}/10).`
            )
          : tr('Gửi kèm tệp hướng dẫn.', 'Attached guide media.'));

      if (isDemoMode) {
        return {
          ok: true,
          answer: {
            id: `ans-demo-${Date.now()}`,
            question_id: q.id,
            author_name: user?.name || tr('Quản lý KTN', 'KTN Admin'),
            author_role: 'admin',
            content: effectiveContent,
            attachments: qAttachments,
            video_url: cleanVideo || null,
            homework_score: isHomework ? parsedScore : null,
            homework_status: isHomework ? hwGradeStatus : null,
            is_accepted: false,
            helpful_count: 0,
            status: 'visible',
            created_at: new Date().toISOString(),
          },
          parsedScore,
          hwGradeStatus,
        };
      }

      const res = await ktnApi.createForumAnswer({
        questionId: q.id,
        content: effectiveContent,
        attachments: qAttachments,
        videoUrl: cleanVideo || undefined,
        videoFileSize: qVideo?.size ?? undefined,
        homeworkScore: isHomework && parsedScore !== null ? parsedScore : undefined,
        homeworkStatus: isHomework ? hwGradeStatus : undefined,
      });
      return { ...res, parsedScore, hwGradeStatus };
    },
    onSuccess: (res, q) => {
      if (isDemoMode && 'answer' in res && res.answer) {
        setDemoQuestions((prev) =>
          prev.map((item) => {
            if (item.id !== q.id) return item;
            const nextAnswers = [...(item.answers || []), res.answer];
            return {
              ...item,
              status: item.status === 'resolved' ? 'resolved' : 'answered',
              homework_score:
                res.parsedScore !== null ? res.parsedScore : item.homework_score,
              homework_status:
                q.entry_type === 'homework_submission' || Boolean(q.homework_id)
                  ? res.hwGradeStatus
                  : item.homework_status,
              answers: nextAnswers,
              answer_count: nextAnswers.length,
              answers_count: nextAnswers.length,
              answersCount: nextAnswers.length,
            };
          })
        );
      }

      setReplyTextByQid((prev) => ({ ...prev, [q.id]: '' }));
      setScoreByQid((prev) => ({ ...prev, [q.id]: '' }));
      setVideoByQid((prev) => ({ ...prev, [q.id]: null }));
      setAttachmentsByQid((prev) => ({ ...prev, [q.id]: [] }));
      setReplyOpenId(null);

      addToast({
        title: tr('Đã gửi phản hồi', 'Reply posted'),
        variant: 'success',
      });
      refreshAllForumQueries();
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Chưa gửi được phản hồi', 'Unable to post reply'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const handleSelectUploadFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const targetQid = activeUploadQidRef.current;
    e.target.value = '';
    if (!file || !targetQid) return;

    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
    const maxBytes = isVideo ? 50 * 1024 * 1024 : 20 * 1024 * 1024;
    if (file.size > maxBytes) {
      addToast({
        title: tr('Tệp quá lớn', 'File too large'),
        description: isVideo
          ? tr('Video tối đa 50 MB.', 'Video must be under 50 MB.')
          : tr('Ảnh/tệp tối đa 20 MB.', 'Image/file must be under 20 MB.'),
        variant: 'error',
      });
      return;
    }

    setUploadingQid(targetQid);
    try {
      if (isDemoMode) {
        const localUrl = URL.createObjectURL(file);
        if (isVideo) {
          setVideoByQid((prev) => ({
            ...prev,
            [targetQid]: { url: localUrl, size: file.size, name: file.name },
          }));
        } else {
          const att = normalizeForumAttachmentRecord(
            {
              id: `att-${Date.now()}`,
              url: localUrl,
              fileUrl: localUrl,
              name: file.name,
              type: isVideo ? 'video' : 'image',
              kind: isVideo ? 'video' : 'image',
              size: file.size,
            },
            0,
            lang
          );
          setAttachmentsByQid((prev) => ({
            ...prev,
            [targetQid]: [...(prev[targetQid] || []), att],
          }));
        }
        return;
      }

      const uploadRes = await ktnApi.uploadFileWithProgress(file, undefined, {
        scope: 'forum',
      });
      if (isVideo) {
        setVideoByQid((prev) => ({
          ...prev,
          [targetQid]: {
            url: uploadRes.fileUrl,
            size: uploadRes.size || file.size,
            name: file.name,
          },
        }));
      } else {
        const kind = detectAttachmentKind(
          file.type || uploadRes.fileType,
          file.name
        );
        const existing = attachmentsByQid[targetQid] || [];
        const att = normalizeForumAttachmentRecord(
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
            size: uploadRes.size || file.size,
          },
          existing.length,
          lang
        );
        setAttachmentsByQid((prev) => ({
          ...prev,
          [targetQid]: [...existing, att],
        }));
      }
    } catch (err) {
      addToast({
        title: tr('Tải tệp thất bại', 'Upload failed'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setUploadingQid(null);
    }
  };

  return (
    <div data-testid="admin-forum-page" className="mx-auto max-w-5xl space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="admin-forum-section-qa"
          onClick={() => {
            const next = new URLSearchParams(searchParams);
            next.delete('tab');
            setSearchParams(next, { replace: true });
          }}
          className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
            activeForumSection === 'forum'
              ? 'bg-red-800 text-white shadow-2xs'
              : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
          }`}
        >
          {tr('Hỏi đáp bài học', 'Lesson Q&A')}
        </button>
        <button
          type="button"
          data-testid="admin-forum-section-competition"
          onClick={() => {
            const next = new URLSearchParams(searchParams);
            next.set('tab', 'competition');
            setSearchParams(next, { replace: true });
          }}
          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
            activeForumSection === 'competition'
              ? 'bg-red-800 text-white shadow-2xs'
              : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
          }`}
        >
          <Trophy className="h-3.5 w-3.5" />
          <span>{tr('Thi đua giáo viên', 'Teacher Leaderboard')}</span>
        </button>
      </div>

      {activeForumSection === 'competition' ? (
        <TeacherForumCompetitionPanel
          isDemoMode={isDemoMode}
          isOpsManager={isOpsManager}
          onOpenTeacherDrawer={(email) =>
            navigate(`/admin/teachers?teacherEmail=${encodeURIComponent(email)}`)
          }
        />
      ) : (
        <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        data-testid="admin-forum-upload-input"
        onChange={handleSelectUploadFile}
      />

      {/* Compact Control Header */}
      <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-2.5 shadow-2xs sm:p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              data-testid="admin-forum-search-input"
              placeholder={tr(
                'Tìm tiêu đề, nội dung, học viên...',
                'Search title, content, student...'
              )}
              className="min-h-[40px] w-full rounded-lg border border-stone-200 bg-stone-50 pr-3 pl-8 text-xs text-stone-900 placeholder:text-stone-400 focus:border-red-700 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="min-w-[160px] flex-1 sm:w-[210px] sm:flex-none">
            <SearchableEntityCombobox
              compact
              allowClear
              value={selectedCourseId}
              onChange={(nextVal) => setSelectedCourseId(nextVal)}
              selectTestId="admin-forum-course-filter"
              ariaLabel={tr('Lọc theo khóa học', 'Filter by course')}
              placeholder={tr('Tất cả khóa học', 'All courses')}
              searchPlaceholder={tr('Gõ tên khóa học...', 'Search course...')}
              options={[
                { value: '', label: tr('Tất cả khóa học', 'All courses'), isPinned: true },
                ...(coursesQuery.data || []).map((c) => ({
                  value: c.id,
                  label: formatCompactCourseLabel(c.shortTitle || c.title),
                  searchText: `${c.id} ${c.title} ${c.shortTitle || ''}`,
                })),
              ]}
            />
          </div>

          <button
            type="button"
            data-testid="admin-forum-leaderboard-btn"
            onClick={() => navigate('/admin/teachers?subTab=competition')}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-950 touch-manipulation hover:bg-amber-100"
          >
            <Trophy className="h-3.5 w-3.5 text-amber-700" />
            <span>{tr('BXH Thi đua', 'Leaderboard')}</span>
          </button>

          <button
            type="button"
            data-testid="admin-forum-refresh-btn"
            onClick={refreshAllForumQueries}
            title={tr('Làm mới', 'Refresh')}
            aria-label={tr('Làm mới', 'Refresh')}
            className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-700 touch-manipulation hover:bg-stone-100"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                forumQuery.isFetching ? 'animate-spin' : ''
              }`}
            />
          </button>
        </div>

        {/* Single Inline Filter-Chip Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {filterChips.map((chip) => {
            const active = activeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                data-testid={`admin-forum-filter-${chip.id}`}
                onClick={() => setActiveFilter(chip.id)}
                className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors touch-manipulation ${
                  active
                    ? 'border-red-800 bg-red-800 text-white'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <span>{chip.label}</span>
                {typeof chip.count === 'number' && (
                  <span
                    className={`rounded-full px-1.5 py-px text-[10px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-stone-200/80 text-stone-700'
                    }`}
                  >
                    {chip.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Forum Head-Item List */}
      {forumQuery.isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white py-10 text-xs text-stone-500">
          <Loader2 className="h-4 w-4 animate-spin text-red-800" />
          <span>{tr('Đang tải danh sách diễn đàn...', 'Loading forum...')}</span>
        </div>
      ) : forumQuery.isError ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900">
          <span>
            {tr('Chưa tải được danh sách diễn đàn.', 'Unable to load forum list.')}
          </span>
          <button
            type="button"
            onClick={() => forumQuery.refetch()}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-red-800"
          >
            <RotateCcw className="h-3 w-3" />
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      ) : items.length === 0 ? (
        <div
          data-testid="admin-forum-empty"
          className="rounded-xl border border-stone-200 bg-white px-4 py-10 text-center text-xs text-stone-500"
        >
          {tr(
            'Chưa có câu hỏi hoặc bài tập nào trong mục này.',
            'No questions or homework found in this view.'
          )}
        </div>
      ) : (
        <div className="divide-y divide-stone-200/80 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xs">
          {items.map((q) => {
            const isExpanded = expandedId === q.id;
            const isReplyOpen = replyOpenId === q.id;
            const isHomework =
              q.entry_type === 'homework_submission' || Boolean(q.homework_id);
            const hwSummary = isHomework
              ? parseHomeworkSummary(q, lang)
              : null;
            const cleanTitle = hwSummary
              ? hwSummary.cleanTitle
              : q.title || q.lesson_title_snapshot;
            const compactCourse = formatCompactCourseLabel(
              q.course_title || courseTitleMap.get(q.course_id) || ''
            );
            const lessonShort = `${lang === 'en' ? 'L' : 'B'}${
              q.lesson_num || q.lesson_number || 1
            }`;
            const courseLessonLabel = compactCourse
              ? `${compactCourse} · ${lessonShort}`
              : lessonShort;

            const mediaParts = summarizeAttachmentsMeta(q.attachments, tr);
            const visibleAnswers = (q.answers || []).filter(
              (a) => a.status !== 'hidden'
            );
            const replyCount =
              visibleAnswers.length > 0
                ? visibleAnswers.length
                : Number(q.answer_count || 0);
            const isClaimed = q.status === 'claimed';

            let statusPill: { label: string; cls: string } = {
              label: tr('Chờ xử lý', 'Open'),
              cls: 'bg-amber-50 text-amber-800 border-amber-200',
            };
            if (q.status === 'hidden') {
              statusPill = {
                label: tr('Đã ẩn', 'Hidden'),
                cls: 'bg-stone-200 text-stone-700 border-stone-300',
              };
            } else if (q.slaStatus === 'overdue_12h') {
              statusPill = {
                label: tr('Quá hạn >12h', 'Overdue >12h'),
                cls: 'bg-red-50 text-red-800 border-red-200',
              };
            } else if (q.status === 'claimed') {
              statusPill = {
                label: tr('GV giữ ca', 'Claimed'),
                cls: 'bg-sky-50 text-sky-800 border-sky-200',
              };
            } else if (q.slaStatus === 'warn_2h') {
              statusPill = {
                label: tr('Chờ >2h', 'Wait >2h'),
                cls: 'bg-amber-50 text-amber-800 border-amber-200',
              };
            } else if (q.status === 'resolved') {
              statusPill = {
                label: tr('Đã đóng', 'Closed'),
                cls: 'bg-stone-100 text-stone-600 border-stone-200',
              };
            } else if (
              isHomework &&
              q.homework_score !== null &&
              q.homework_score !== undefined
            ) {
              statusPill = {
                label: `${tr('Đã chấm', 'Graded')} ${q.homework_score}/10`,
                cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
              };
            } else if (q.status === 'answered' || replyCount > 0) {
              statusPill = {
                label: tr('Đã đáp', 'Answered'),
                cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
              };
            }

            const qAttachments = attachmentsByQid[q.id] || [];
            const qVideo = videoByQid[q.id];

            return (
              <div
                key={q.id}
                data-testid={`admin-forum-row-${q.id}`}
                className={q.status === 'hidden' ? 'bg-stone-50/70' : undefined}
              >
                <button
                  type="button"
                  data-testid={`admin-forum-toggle-${q.id}`}
                  onClick={() =>
                    setExpandedId((prev) => (prev === q.id ? null : q.id))
                  }
                  aria-expanded={isExpanded}
                  className="flex min-h-[44px] w-full items-start justify-between gap-2 px-3 py-2.5 text-left transition-colors touch-manipulation hover:bg-stone-50/90"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ForumEntryTypeBadge isHomework={isHomework} lang={lang} />
                      <span className="shrink-0 rounded bg-stone-100 px-1.5 py-px text-[10.5px] font-semibold text-stone-700">
                        {courseLessonLabel}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-stone-900">
                        {cleanTitle}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-stone-500">
                      <span className="font-medium text-stone-700">
                        {formatShortPersonName(q.student_name)}
                      </span>
                      <span>·</span>
                      <span>{formatRelativeTime(q.created_at)}</span>
                      {hwSummary?.chips?.[0] && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-stone-700">
                            {hwSummary.chips[0]}
                          </span>
                        </>
                      )}
                      {mediaParts.length > 0 && (
                        <>
                          <span>·</span>
                          <span>{mediaParts.join(' · ')}</span>
                        </>
                      )}
                      <span>·</span>
                      <span>
                        {replyCount} {tr('bình luận', 'comments')}
                      </span>
                      {isClaimed && q.claimed_by_teacher_name && (
                        <>
                          <span>·</span>
                          <span className="text-sky-800">
                            {tr('Giữ ca:', 'Claimed:')}{' '}
                            {formatShortPersonName(q.claimed_by_teacher_name)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${statusPill.cls}`}
                    >
                      {statusPill.label}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 text-stone-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-stone-400" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div
                    data-testid={`admin-forum-detail-${q.id}`}
                    className="space-y-2.5 border-t border-stone-100 bg-stone-50/45 px-3 py-3"
                  >
                    {q.video_timestamp_label && (
                      <span className="inline-flex items-center rounded bg-stone-200/75 px-1.5 py-0.5 text-[10.5px] font-semibold text-stone-700">
                        {tr('Mốc video:', 'Timestamp:')} {q.video_timestamp_label}
                      </span>
                    )}

                    {q.content && (
                      <p className="whitespace-pre-line text-[13px] leading-[1.5] text-stone-800">
                        {q.content}
                      </p>
                    )}

                    <ForumCompactMediaStrip
                      attachments={q.attachments}
                      lang={lang}
                    />

                    <ForumCommentThread
                      questionId={q.id}
                      answers={q.answers || []}
                      lang={lang}
                      forceExpandAll
                      answerCardTestIdPrefix="admin-forum-answer"
                      videoTestIdPrefix="admin-forum-answer-video"
                      audioTestIdPrefix="admin-forum-answer-audio"
                      showHelpfulCountInHeader
                      renderAnswerHeaderActions={
                        isSeniorAdmin
                          ? (ans) => (
                              <span className="inline-flex items-center gap-1.5">
                                {ans.status === 'hidden' && (
                                  <span className="rounded bg-stone-200 px-1 py-px text-[10px] font-semibold text-stone-700">
                                    {tr('Đã ẩn', 'Hidden')}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  data-testid={`admin-forum-toggle-answer-${ans.id}`}
                                  disabled={moderateMutation.isPending}
                                  onClick={() =>
                                    moderateMutation.mutate({
                                      targetType: 'answer',
                                      targetId: ans.id,
                                      questionId: q.id,
                                      action:
                                        ans.status === 'hidden'
                                          ? 'unhide'
                                          : 'hide',
                                    })
                                  }
                                  className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10.5px] font-semibold text-stone-600 touch-manipulation hover:bg-stone-200/80 hover:text-stone-900"
                                >
                                  {ans.status === 'hidden' ? (
                                    <>
                                      <Eye className="h-3 w-3" />
                                      <span>{tr('Hiện lại', 'Unhide')}</span>
                                    </>
                                  ) : (
                                    <>
                                      <EyeOff className="h-3 w-3" />
                                      <span>{tr('Ẩn trả lời', 'Hide reply')}</span>
                                    </>
                                  )}
                                </button>
                              </span>
                            )
                          : undefined
                      }
                    />

                    {/* Role-Scoped Action Bar */}
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-stone-200/80 pt-2">
                      <button
                        type="button"
                        data-testid={`admin-forum-open-reply-${q.id}`}
                        onClick={() =>
                          setReplyOpenId((prev) =>
                            prev === q.id ? null : q.id
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11.5px] font-bold text-white touch-manipulation hover:bg-red-900"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        <span>
                          {isHomework
                            ? tr('Chấm & trả lời', 'Grade & reply')
                            : tr('Trả lời', 'Reply')}
                        </span>
                      </button>

                      {isClaimed && (
                        <button
                          type="button"
                          data-testid={`admin-forum-release-claim-${q.id}`}
                          disabled={moderateMutation.isPending}
                          onClick={() =>
                            moderateMutation.mutate({
                              targetType: 'question',
                              targetId: q.id,
                              action: 'release_claim',
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-sky-900 touch-manipulation hover:bg-sky-50"
                        >
                          <Unlock className="h-3.5 w-3.5" />
                          <span>{tr('Gỡ nhận ca', 'Release claim')}</span>
                        </button>
                      )}

                      {isSeniorAdmin && q.status !== 'hidden' && (
                        <button
                          type="button"
                          data-testid={`admin-forum-resolve-toggle-${q.id}`}
                          disabled={moderateMutation.isPending}
                          onClick={() =>
                            moderateMutation.mutate({
                              targetType: 'question',
                              targetId: q.id,
                              action:
                                q.status === 'resolved' ? 'reopen' : 'resolve',
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-stone-700 touch-manipulation hover:bg-stone-100"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {q.status === 'resolved'
                              ? tr('Mở lại', 'Reopen')
                              : tr('Đóng', 'Close')}
                          </span>
                        </button>
                      )}

                      {isSeniorAdmin && (
                        <button
                          type="button"
                          data-testid={`admin-forum-hide-toggle-${q.id}`}
                          disabled={moderateMutation.isPending}
                          onClick={() =>
                            moderateMutation.mutate({
                              targetType: 'question',
                              targetId: q.id,
                              action: q.status === 'hidden' ? 'unhide' : 'hide',
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-stone-700 touch-manipulation hover:bg-stone-100"
                        >
                          {q.status === 'hidden' ? (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              <span>{tr('Hiện lại', 'Unhide')}</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              <span>{tr('Ẩn bài', 'Hide')}</span>
                            </>
                          )}
                        </button>
                      )}

                      {q.course_id && (
                        <button
                          type="button"
                          data-testid={`admin-forum-open-lesson-${q.id}`}
                          onClick={() =>
                            navigate(
                              `/learning?courseId=${encodeURIComponent(
                                q.course_id
                              )}&lesson=${encodeURIComponent(
                                String(q.lesson_num || q.lesson_number || 1)
                              )}&unitId=${encodeURIComponent(
                                String(q.unit_id || '')
                              )}&tab=forum&questionId=${encodeURIComponent(q.id)}`
                            )
                          }
                          className="ml-auto inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-stone-600 touch-manipulation hover:bg-stone-100 hover:text-stone-900"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>{tr('Mở bài học', 'Open lesson')}</span>
                        </button>
                      )}
                    </div>

                    {/* Inline Reply & Homework Grading Composer */}
                    {isReplyOpen && (
                      <div
                        data-testid={`admin-forum-composer-${q.id}`}
                        className="space-y-2 rounded-xl border border-stone-200 bg-white p-2.5"
                      >
                        {isHomework && (
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="flex items-center gap-1.5 text-[11.5px] font-semibold text-stone-700">
                              <span>{tr('Điểm (0–10):', 'Score (0–10):')}</span>
                              <input
                                type="number"
                                min={0}
                                max={10}
                                step={0.5}
                                data-testid={`admin-forum-score-${q.id}`}
                                value={scoreByQid[q.id] ?? ''}
                                onChange={(e) =>
                                  setScoreByQid((prev) => ({
                                    ...prev,
                                    [q.id]: e.target.value,
                                  }))
                                }
                                placeholder="9.5"
                                className="min-h-[34px] w-20 rounded-lg border border-stone-200 px-2 text-xs text-stone-900 focus:border-red-700 focus:outline-none"
                              />
                            </label>

                            <select
                              value={gradeStatusByQid[q.id] || 'graded'}
                              onChange={(e) =>
                                setGradeStatusByQid((prev) => ({
                                  ...prev,
                                  [q.id]: e.target.value as
                                    | 'graded'
                                    | 'revision_requested',
                                }))
                              }
                              className="min-h-[34px] rounded-lg border border-stone-200 bg-stone-50 px-2 text-xs text-stone-800 focus:border-red-700 focus:outline-none"
                            >
                              <option value="graded">
                                {tr('Đã chấm đạt', 'Graded')}
                              </option>
                              <option value="revision_requested">
                                {tr('Cần sửa lại', 'Needs revision')}
                              </option>
                            </select>
                          </div>
                        )}

                        <textarea
                          rows={2}
                          data-testid={`admin-forum-reply-input-${q.id}`}
                          value={replyTextByQid[q.id] || ''}
                          onChange={(e) =>
                            setReplyTextByQid((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          placeholder={tr(
                            'Nhập nhận xét hoặc câu trả lời cho học viên...',
                            'Write feedback or reply for the student...'
                          )}
                          className="w-full rounded-lg border border-stone-200 p-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-red-700 focus:outline-none"
                        />

                        {(qVideo || qAttachments.length > 0) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {qVideo && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                                <span>{qVideo.name || 'Video'}</span>
                                <button
                                  type="button"
                                  aria-label={tr('Xóa video', 'Remove video')}
                                  onClick={() =>
                                    setVideoByQid((prev) => ({
                                      ...prev,
                                      [q.id]: null,
                                    }))
                                  }
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            )}
                            {qAttachments.map((att, idx) => (
                              <span
                                key={att.id || idx}
                                className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700"
                              >
                                <span className="max-w-[140px] truncate">
                                  {att.name || tr('Tệp đính kèm', 'Attachment')}
                                </span>
                                <button
                                  type="button"
                                  aria-label={tr('Xóa tệp', 'Remove file')}
                                  onClick={() =>
                                    setAttachmentsByQid((prev) => ({
                                      ...prev,
                                      [q.id]: (prev[q.id] || []).filter(
                                        (_, i) => i !== idx
                                      ),
                                    }))
                                  }
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={uploadingQid === q.id}
                            onClick={() => {
                              activeUploadQidRef.current = q.id;
                              fileInputRef.current?.click();
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11.5px] font-semibold text-stone-700 touch-manipulation hover:bg-stone-100"
                          >
                            {uploadingQid === q.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Paperclip className="h-3.5 w-3.5" />
                            )}
                            <span>{tr('Ảnh / Video', 'Photo / Video')}</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`admin-forum-reply-submit-${q.id}`}
                            disabled={
                              replyMutation.isPending || uploadingQid === q.id
                            }
                            onClick={() => replyMutation.mutate(q)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-red-800 px-3 py-1 text-[11.5px] font-bold text-white touch-manipulation hover:bg-red-900 disabled:opacity-60"
                          >
                            {replyMutation.isPending ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            <span>{tr('Gửi phản hồi', 'Send reply')}</span>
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

      {hasMore && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            data-testid="admin-forum-load-more"
            disabled={isLoadingMore}
            onClick={handleLoadMore}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-bold text-stone-800 shadow-2xs touch-manipulation hover:bg-stone-50 disabled:opacity-60"
          >
            {isLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{tr('Xem thêm', 'Load more')}</span>
          </button>
        </div>
      )}
        </>
      )}
    </div>
  );
};

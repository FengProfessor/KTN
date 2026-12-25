import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PenSquare,
  Search,
  ArrowUpDown,
  RefreshCw,
  Sparkles,
  Users,
  CheckCircle2,
  MessageSquareWarning,
  EyeOff,
  ExternalLink,
  Star,
  Trash2,
  Edit3,
  Loader2,
  X,
  BarChart3,
  Eye,
  FileDown,
  MessageCircle,
  Copy,
  Image as ImageIcon,
  Link2,
  ArrowRightLeft,
  Share2,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';
import type { KtnBlogListResponse, KtnBlogPost } from '@/types/ktn.types';
import {
  BLOG_CATEGORY_LABELS,
  BLOG_CATEGORY_OPTIONS,
  BLOG_STATUS_META,
} from '../blogConstants';
import { BlogReorderList } from './BlogReorderList';
import { WriterGuideAndPromptsDrawer } from './WriterGuideAndPromptsDrawer';
import { BlogWritersPanel } from './BlogWritersPanel';
import { BlogAnalyticsPanel } from './BlogAnalyticsPanel';
import { CompactPaginationBar, paginateItems } from '@/components/ui/CompactPaginationBar';

const LazyBlogMediaLibraryModal = lazy(() =>
  import('./BlogMediaLibraryModal').then((m) => ({ default: m.BlogMediaLibraryModal }))
);
const LazyBlogTrackingLinksPanel = lazy(() =>
  import('./BlogTrackingLinksPanel').then((m) => ({ default: m.BlogTrackingLinksPanel }))
);
const LazyBlogRedirectsPanel = lazy(() =>
  import('./BlogRedirectsPanel').then((m) => ({ default: m.BlogRedirectsPanel }))
);
const LazyQuickShareLinkModal = lazy(() =>
  import('./QuickShareLinkModal').then((m) => ({ default: m.QuickShareLinkModal }))
);

const DEMO_BLOG_POSTS: KtnBlogPost[] = [
  {
    id: 'BLOG-LOCAL-001',
    slug: 'lo-trinh-hoc-tieng-trung-cho-be-5-6-tuoi',
    source: 'ktn_studio',
    title: 'Lộ trình học tiếng Trung cho bé 5–6 tuổi: Làm quen nhẹ nhàng, yêu thích tự nhiên',
    category: 'tieng-trung-tre-em',
    tags: ['5-6 tuổi', 'lộ trình'],
    ctaPreset: 'kids_chinese',
    authorEmail: 'vietbai@khongtunhi.com',
    authorDisplayName: 'ThS. Vũ Thị Ngọc Huyền',
    status: 'published',
    featured: true,
    displayOrder: 10,
    wordCount: 820,
    readingTimeMinutes: 4,
    seoScore: 88,
    viewCount: 248,
    uniqueReaderCount: 215,
    giftClickCount: 0,
    consultClickCount: 19,
    readCompleteCount: 152,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'BLOG-LOCAL-003',
    slug: 'cach-nho-214-bo-thu-tieng-trung-cho-hoc-sinh-tieu-hoc',
    source: 'ktn_studio',
    title: 'Cách nhớ 214 bộ thủ tiếng Trung qua câu chuyện cho học sinh tiểu học',
    category: 'lo-trinh-yct-hsk',
    tags: ['214 bộ thủ'],
    ctaPreset: 'kids_chinese',
    authorEmail: 'vietbai@khongtunhi.com',
    authorDisplayName: 'Biên tập viên Lan Anh',
    status: 'pending_review',
    featured: false,
    displayOrder: 1000,
    wordCount: 640,
    readingTimeMinutes: 3,
    seoScore: 79,
    updatedAt: new Date().toISOString(),
  },
];

export const BlogWorkspace: React.FC<{ standaloneBasePath?: string }> = ({
  standaloneBasePath,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const isAdmin = user?.role === 'admin'; // Cả Quản lý (ops) và Quản lý cấp cao (senior)
  const isSeniorAdmin = isAdmin && user?.adminTier !== 'ops';
  const canManageBlog = isAdmin || user?.role === 'writer';
  const basePath = standaloneBasePath || (isAdmin ? '/admin/blog' : '/writer');

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchText, setSearchText] = useState<string>('');
  const [postsPage, setPostsPage] = useState<number>(1);
  const postsPageSize = 10;
  const [reorderMode, setReorderMode] = useState<boolean>(false);
  const [workspaceTab, setWorkspaceTab] = useState<'posts' | 'analytics'>('posts');
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [writersModalOpen, setWritersModalOpen] = useState<boolean>(false);
  const [mediaLibraryOpen, setMediaLibraryOpen] = useState<boolean>(false);
  const [trackingLinksOpen, setTrackingLinksOpen] = useState<boolean>(false);
  const [redirectsOpen, setRedirectsOpen] = useState<boolean>(false);
  const [shareModalPost, setShareModalPost] = useState<KtnBlogPost | null>(null);

  const [revisionTarget, setRevisionTarget] = useState<KtnBlogPost | null>(null);
  const [revisionNoteInput, setRevisionNoteInput] = useState<string>('');

  const postsQuery = useQuery<KtnBlogListResponse>({
    queryKey: ['ktn-blog-posts', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          posts: DEMO_BLOG_POSTS,
          counts: {
            all: 2,
            published: 1,
            pending_review: 1,
            needs_revision: 0,
            draft: 0,
            archived: 0,
            legacy: 0,
          },
        };
      }
      return ktnApi.listBlogPosts();
    },
    staleTime: 15_000,
    retry: false,
  });

  const allPosts = postsQuery.data?.posts || [];
  const counts = postsQuery.data?.counts || {
    all: allPosts.length,
    published: 0,
    pending_review: 0,
    needs_revision: 0,
    draft: 0,
    archived: 0,
    legacy: 0,
  };

  const filteredPosts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allPosts.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.slug} ${p.authorDisplayName} ${p.focusKeyword || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allPosts, statusFilter, categoryFilter, searchText]);

  useEffect(() => {
    setPostsPage(1);
  }, [statusFilter, categoryFilter, searchText]);

  const paginatedPosts = useMemo(
    () => paginateItems(filteredPosts, postsPage, postsPageSize),
    [filteredPosts, postsPage]
  );

  const invalidateBlogQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['ktn-blog-posts'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-blog-badge'] });
  };

  const reviewMutation = useMutation({
    mutationFn: async (vars: {
      id: string;
      action: 'approve' | 'request_revision' | 'archive' | 'restore_draft';
      reviewNote?: string;
    }) => {
      if (isDemoMode) return { ok: true };
      return ktnApi.reviewBlogPost(vars.id, {
        action: vars.action,
        reviewNote: vars.reviewNote,
      });
    },
    onSuccess: (_res, vars) => {
      invalidateBlogQueries();
      setRevisionTarget(null);
      setRevisionNoteInput('');
      const labels: Record<string, string> = {
        approve: 'Đã duyệt và đăng bài viết lên trang web!',
        request_revision: 'Đã gửi yêu cầu chỉnh sửa cho người viết.',
        archive: 'Đã ẩn bài viết khỏi trang công khai.',
        restore_draft: 'Đã đưa bài về lại bản nháp.',
      };
      addToast({ title: labels[vars.action] || 'Đã cập nhật bài viết.', variant: 'success' });
    },
    onError: (err) => {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa thực hiện được thao tác.',
        variant: 'error',
      });
    },
  });

  const pinMutation = useMutation({
    mutationFn: async (post: KtnBlogPost) => {
      if (isDemoMode) return { ok: true };
      return ktnApi.togglePinBlogPost(post.id, !post.featured);
    },
    onSuccess: (_res, post) => {
      invalidateBlogQueries();
      addToast({
        title: post.featured ? 'Đã bỏ ghim bài viết.' : 'Đã ghim bài viết lên đầu trang!',
        variant: 'success',
      });
    },
  });

  const reorderMutation = useMutation({
    mutationFn: async (orderedIds: string[]) => {
      if (isDemoMode) return { ok: true, updatedCount: orderedIds.length };
      return ktnApi.reorderBlogPosts(orderedIds);
    },
    onSuccess: () => {
      invalidateBlogQueries();
      addToast({ title: 'Đã lưu thứ tự bài viết mới lên trang Cẩm nang!', variant: 'success' });
      setReorderMode(false);
    },
    onError: (err) => {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa lưu được thứ tự mới.',
        variant: 'error',
      });
    },
  });

  const importLegacyMutation = useMutation({
    mutationFn: async () => {
      if (isDemoMode) return { ok: true, importedCount: 10, skippedCount: 0, totalRemote: 10 };
      return ktnApi.importLegacyBlogPosts();
    },
    onSuccess: (res) => {
      invalidateBlogQueries();
      addToast({
        title:
          res.importedCount > 0
            ? `Đã đưa ${res.importedCount} bài cũ từ web vào danh sách quản lý!`
            : 'Toàn bộ bài viết cũ trên web đã có đủ trong danh sách này rồi.',
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa đồng bộ được bài viết cũ.',
        variant: 'error',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) return { ok: true, deletedId: id };
      return ktnApi.deleteBlogPost(id);
    },
    onSuccess: () => {
      invalidateBlogQueries();
      addToast({ title: 'Đã xóa bài viết.', variant: 'success' });
    },
    onError: (err) => {
      addToast({
        title: err instanceof Error ? err.message : 'Không thể xóa bài viết này.',
        variant: 'error',
      });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: async (postId: string) => {
      if (isDemoMode) return { ok: true, post: null };
      return ktnApi.duplicateBlogPost(postId);
    },
    onSuccess: (res) => {
      invalidateBlogQueries();
      addToast({ title: 'Đã nhân bản bài viết thành bản nháp mới!', variant: 'success' });
      if (res?.post?.id) {
        navigate(`${basePath}/edit/${res.post.id}`);
      }
    },
    onError: (err) => {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa thể nhân bản bài viết.',
        variant: 'error',
      });
    },
  });

  const statusTabs = [
    { id: 'all', label: 'Tất cả', count: counts.all },
    { id: 'pending_review', label: 'Chờ duyệt', count: counts.pending_review },
    { id: 'needs_revision', label: 'Cần sửa', count: counts.needs_revision },
    { id: 'scheduled', label: 'Hẹn giờ', count: counts.scheduled || 0 },
    { id: 'published', label: 'Đã đăng', count: counts.published },
    { id: 'draft', label: 'Bản nháp', count: counts.draft },
    { id: 'archived', label: 'Đã ẩn', count: counts.archived },
  ];

  return (
    <div data-testid="blog-workspace" className="space-y-4">
      {/* Đầu trang phẳng & gọn kiểu WordPress / Ghost */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-lg font-bold text-stone-900 sm:text-xl">
          {canManageBlog ? 'Cẩm nang & Bài viết' : 'Bài viết của tôi'}
        </h1>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex h-9 rounded-lg border border-stone-200 bg-white p-0.5">
            <button
              type="button"
              data-testid="workspace-tab-posts"
              onClick={() => setWorkspaceTab('posts')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                workspaceTab === 'posts'
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Danh sách bài
            </button>
            <button
              type="button"
              data-testid="workspace-tab-analytics"
              onClick={() => setWorkspaceTab('analytics')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                workspaceTab === 'analytics'
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Thống kê người đọc
            </button>
          </div>

          <button
            type="button"
            data-testid="open-writer-guide-btn"
            onClick={() => setGuideOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-stone-500" />
            Mẫu lệnh AI
          </button>

          {canManageBlog && (
            <>
              <button
                type="button"
                data-testid="open-media-library-btn"
                onClick={() => setMediaLibraryOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                <ImageIcon className="h-3.5 w-3.5 text-stone-500" />
                Kho ảnh
              </button>

              <button
                type="button"
                data-testid="open-tracking-links-btn"
                onClick={() => setTrackingLinksOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                <Link2 className="h-3.5 w-3.5 text-stone-500" />
                Link /go/
              </button>

              <button
                type="button"
                data-testid="open-redirects-btn"
                onClick={() => setRedirectsOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                <ArrowRightLeft className="h-3.5 w-3.5 text-stone-500" />
                301
              </button>
            </>
          )}

          {canManageBlog && (
            <>
              <button
                type="button"
                data-testid="toggle-reorder-mode-btn"
                onClick={() => setReorderMode((v) => !v)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                  reorderMode
                    ? 'border-red-700 bg-red-50 text-red-900'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                {reorderMode ? 'Đang sắp xếp' : 'Sắp xếp'}
              </button>

              <button
                type="button"
                data-testid="import-legacy-blog-btn"
                disabled={importLegacyMutation.isPending}
                onClick={() => importLegacyMutation.mutate()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${importLegacyMutation.isPending ? 'animate-spin' : ''}`}
                />
                Đồng bộ cũ
              </button>
            </>
          )}

          {isSeniorAdmin && (
            <button
              type="button"
              data-testid="open-writers-modal-btn"
              onClick={() => setWritersModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <Users className="h-3.5 w-3.5 text-stone-500" />
              Tác giả
            </button>
          )}

          <button
            type="button"
            data-testid="new-blog-post-btn"
            onClick={() => navigate(`${basePath}/new`)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-800 px-3.5 text-xs font-semibold text-white hover:bg-red-900"
          >
            <PenSquare className="h-3.5 w-3.5" />
            Viết bài mới
          </button>
        </div>
      </div>

      {/* Nội dung chính: Thống kê người đọc / Sắp xếp thứ tự / Danh sách bài viết */}
      {workspaceTab === 'analytics' ? (
        <BlogAnalyticsPanel isAdmin={canManageBlog} />
      ) : canManageBlog && reorderMode ? (
        <BlogReorderList
          posts={allPosts.filter((p) => p.status !== 'archived')}
          isSaving={reorderMutation.isPending}
          onSaveOrder={async (orderedIds) => {
            await reorderMutation.mutateAsync(orderedIds);
          }}
          onTogglePin={(post) => pinMutation.mutate(post)}
          onExit={() => setReorderMode(false)}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          {/* Thanh lọc gạch chân + tìm kiếm liền khối */}
          <div className="border-b border-stone-200">
            <div className="flex items-center gap-1 overflow-x-auto border-b border-stone-100 px-3 pt-1">
              {statusTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
                    statusFilter === t.id
                      ? 'border-red-800 text-stone-900'
                      : 'border-transparent text-stone-500 hover:text-stone-800'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-600">
                    {t.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 border-b border-gray-100 bg-white p-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Tìm theo tiêu đề, từ khóa hoặc tác giả..."
                  className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-8 pr-3 text-xs focus:border-stone-800 focus:outline-none"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 focus:border-stone-800 focus:outline-none sm:w-52"
              >
                <option value="all">Tất cả chuyên mục</option>
                {BLOG_CATEGORY_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Danh sách bài viết liền khối */}
          {postsQuery.isLoading ? (
            <div className="flex min-h-[200px] items-center justify-center p-8">
              <Loader2 className="h-6 w-6 animate-spin text-red-800" />
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-stone-800">Chưa có bài viết nào</p>
              <p className="mt-1 text-xs text-stone-500">
                {canManageBlog
                  ? 'Bấm "Viết bài mới" hoặc "Đồng bộ cũ" để bắt đầu.'
                  : 'Bấm "Viết bài mới" để tạo bài viết đầu tiên.'}
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-stone-100">
                {paginatedPosts.slice.map((post) => {
                const statusMeta = BLOG_STATUS_META[post.status] || BLOG_STATUS_META.draft;
                const canWriterEdit =
                  canManageBlog || (post.status !== 'published' && post.status !== 'archived');
                const canDelete = canManageBlog || post.status === 'draft';
                const scoreColor =
                  post.seoScore >= 80
                    ? 'text-emerald-700'
                    : post.seoScore >= 55
                    ? 'text-amber-700'
                    : 'text-stone-500';

                return (
                  <div
                    key={post.id}
                    data-testid={`blog-post-card-${post.id}`}
                    className="p-3.5 transition-colors hover:bg-gray-50/70 sm:px-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        {post.coverImageUrl ? (
                          <img
                        loading="lazy"
                        decoding="async"
                            src={post.coverImageUrl}
                            alt={post.coverImageAlt || post.title}
                            className="hidden h-14 w-20 shrink-0 rounded-lg border border-gray-200 object-cover sm:block"
                          />
                        ) : null}

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {post.featured && (
                              <span className="inline-flex items-center gap-1 rounded border border-gray-200 bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-800">
                                <Star className="h-3 w-3 fill-gray-700 text-gray-700" />
                                Ghim
                              </span>
                            )}
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusMeta.bg} ${statusMeta.text} ${statusMeta.border}`}
                            >
                              {statusMeta.label}
                            </span>
                            <span className="text-[11px] text-gray-500">
                              {BLOG_CATEGORY_LABELS[post.category] || post.category}
                            </span>
                            <span className="text-[11px] font-medium text-gray-500">
                              · Điểm {post.seoScore}
                            </span>
                          </div>

                          <h2 className="text-sm font-bold text-gray-900">
                            {canWriterEdit ? (
                              <button
                                type="button"
                                onClick={() => navigate(`${basePath}/edit/${post.id}`)}
                                className="text-left hover:text-red-700 hover:underline"
                              >
                                {post.title}
                              </button>
                            ) : (
                              post.title
                            )}
                          </h2>

                          <p className="text-[11px] text-gray-500">
                            {post.authorDisplayName} · {post.wordCount} từ
                          </p>

                          {post.status === 'published' && (
                            <div
                              data-testid={`post-metrics-${post.id}`}
                              className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-medium text-gray-600"
                            >
                              <span className="inline-flex items-center gap-1">
                                <Eye className="h-3 w-3 text-gray-400" />
                                {(post.viewCount ?? 0).toLocaleString('vi-VN')} lượt đọc
                              </span>
                              {(post.giftClickCount ?? 0) > 0 && (
                                <span className="inline-flex items-center gap-1 text-gray-700">
                                  <FileDown className="h-3 w-3 text-gray-400" />
                                  {post.giftClickCount} tải file
                                </span>
                              )}
                              {(post.consultClickCount ?? 0) > 0 && (
                                <span className="inline-flex items-center gap-1 text-gray-700">
                                  <MessageCircle className="h-3 w-3 text-gray-400" />
                                  {post.consultClickCount} hỏi tư vấn
                                </span>
                              )}
                            </div>
                          )}

                          {post.status === 'needs_revision' && post.reviewNote && (
                            <div className="rounded-lg border border-gray-200 border-l-2 border-l-red-700 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-900">
                              <strong>Cần sửa:</strong> {post.reviewNote}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Nhóm nút thao tác gọn */}
                      <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                        {post.status === 'published' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setShareModalPost(post)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-800 hover:bg-stone-50"
                              title="Lấy link /go/ theo từng kênh Facebook, Zalo, TikTok & Mã QR"
                            >
                              <Share2 className="h-3.5 w-3.5 text-red-700" />
                              Lấy link
                            </button>
                            <a
                              href={`/blog/${encodeURIComponent(post.slug)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Xem
                            </a>
                          </>
                        )}

                        {canWriterEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => navigate(`${basePath}/edit/${post.id}`)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-800 hover:bg-stone-50"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Sửa
                            </button>
                            <button
                              type="button"
                              disabled={duplicateMutation.isPending}
                              onClick={() => duplicateMutation.mutate(post.id)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                              title="Tạo bản sao để viết bài tương tự nhanh hơn"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              Nhân bản
                            </button>
                          </>
                        )}

                        {canManageBlog && post.status !== 'published' && (
                          <button
                            type="button"
                            data-testid={`approve-post-${post.id}`}
                            disabled={reviewMutation.isPending}
                            onClick={() =>
                              reviewMutation.mutate({ id: post.id, action: 'approve' })
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-red-700 px-2.5 text-xs font-semibold text-white hover:bg-red-800"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Duyệt &amp; Đăng
                          </button>
                        )}

                        {canManageBlog && post.status === 'pending_review' && (
                          <button
                            type="button"
                            data-testid={`request-revision-${post.id}`}
                            onClick={() => {
                              setRevisionTarget(post);
                              setRevisionNoteInput(post.reviewNote || '');
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                          >
                            <MessageSquareWarning className="h-3.5 w-3.5 text-gray-500" />
                            Góp ý
                          </button>
                        )}

                        {canManageBlog && post.status === 'published' && (
                          <>
                            <button
                              type="button"
                              onClick={() => pinMutation.mutate(post)}
                              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium ${
                                post.featured
                                  ? 'border-gray-300 bg-gray-100 text-gray-900'
                                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                              }`}
                            >
                              <Star
                                className={`h-3.5 w-3.5 ${
                                  post.featured ? 'fill-gray-700 text-gray-700' : 'text-gray-400'
                                }`}
                              />
                              {post.featured ? 'Bỏ ghim' : 'Ghim'}
                            </button>
                            <button
                              type="button"
                              data-testid={`archive-post-${post.id}`}
                              onClick={() =>
                                reviewMutation.mutate({ id: post.id, action: 'archive' })
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                              Ẩn
                            </button>
                          </>
                        )}

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Bạn chắc chắn muốn xóa bài "${post.title}" chứ?`
                                )
                              ) {
                                deleteMutation.mutate(post.id);
                              }
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>
              <CompactPaginationBar
                page={paginatedPosts.safePage}
                pageSize={postsPageSize}
                totalItems={filteredPosts.length}
                onPageChange={setPostsPage}
                testIdPrefix="blog-posts-pagination"
                unitVi="bài"
                unitEn="posts"
                compact
                className="border-t border-stone-100 px-3.5 py-2.5"
              />
            </>
          )}
        </div>
      )}

      {/* Modal nhập góp ý yêu cầu sửa */}
      {revisionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-stone-900">
                Gửi góp ý chỉnh sửa cho người viết
              </h3>
              <button
                type="button"
                onClick={() => setRevisionTarget(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-stone-600">
              Bài viết: <strong>{revisionTarget.title}</strong>
            </p>
            <textarea
              rows={4}
              value={revisionNoteInput}
              onChange={(e) => setRevisionNoteInput(e.target.value)}
              placeholder="Ghi rõ phần cần chỉnh sửa để người viết sửa nhanh..."
              className="w-full rounded-xl border border-stone-300 p-3 text-xs focus:border-red-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevisionTarget(null)}
                className="min-h-[38px] rounded-xl border border-stone-300 px-3.5 text-xs font-bold text-stone-700"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={reviewMutation.isPending}
                onClick={() =>
                  reviewMutation.mutate({
                    id: revisionTarget.id,
                    action: 'request_revision',
                    reviewNote: revisionNoteInput,
                  })
                }
                className="min-h-[38px] rounded-xl bg-red-700 px-4 text-xs font-bold text-white hover:bg-red-800"
              >
                Gửi yêu cầu sửa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal quản lý tài khoản Người viết bài (chỉ Quản lý cấp cao) */}
      {isSeniorAdmin && writersModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-900">
                Quản lý tài khoản Người viết bài
              </h3>
              <button
                type="button"
                aria-label="Đóng quản lý tác giả"
                onClick={() => setWritersModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <BlogWritersPanel isDemoMode={isDemoMode} />
          </div>
        </div>
      )}

      <WriterGuideAndPromptsDrawer open={guideOpen} onClose={() => setGuideOpen(false)} />

      <Suspense fallback={null}>
        {mediaLibraryOpen && (
          <LazyBlogMediaLibraryModal
            open={mediaLibraryOpen}
            onClose={() => setMediaLibraryOpen(false)}
          />
        )}
        {trackingLinksOpen && (
          <LazyBlogTrackingLinksPanel
            open={trackingLinksOpen}
            onClose={() => setTrackingLinksOpen(false)}
          />
        )}
        {redirectsOpen && (
          <LazyBlogRedirectsPanel
            open={redirectsOpen}
            posts={allPosts}
            onClose={() => setRedirectsOpen(false)}
          />
        )}
        {shareModalPost && (
          <LazyQuickShareLinkModal
            open={Boolean(shareModalPost)}
            postId={shareModalPost.id}
            slug={shareModalPost.slug}
            title={shareModalPost.title}
            onClose={() => setShareModalPost(null)}
          />
        )}
      </Suspense>
    </div>
  );
};

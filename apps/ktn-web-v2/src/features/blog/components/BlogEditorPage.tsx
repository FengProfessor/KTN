import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Save,
  Send,
  Eye,
  Upload,
  Plus,
  Trash2,
  Loader2,
  AlertTriangle,
  FileUp,
  ClipboardPaste,
  X,
  MessageSquareWarning,
  RotateCcw,
  PanelRight,
  ChevronDown,
  RefreshCw,
  Sparkles,
  History,
  Download,
  Share2,
  Clock,
  FolderOpen,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import {
  ktnApi,
  resolveUploadedMediaUrl,
  restoreRemoteMediaUrlsInHtml,
  restoreRemoteUploadedMediaUrl,
} from '@/services/api/ktnApiClient';
import type {
  KtnBlogCategoryId,
  KtnBlogCtaPreset,
  KtnBlogFaqItem,
  KtnBlogGiftFile,
  KtnBlogLayoutWidth,
  KtnBlogPost,
  KtnBlogRenderMode,
} from '@/types/ktn.types';
import { SearchableEntityCombobox } from '@/features/classrooms/components/SearchableEntityCombobox';
import {
  BLOG_ARTICLE_TEMPLATES,
  BLOG_CATEGORY_OPTIONS,
  BLOG_CTA_OPTIONS,
  BLOG_STATUS_META,
  KTN_READY_GIFT_LIBRARY,
} from '../blogConstants';
import {
  analyzeArticleSeo,
  parseSmartPastedArticle,
  slugifyVietnamese,
  stripHtmlToPlainText,
} from '../seoAnalyzer';
import { RichArticleEditor } from './RichArticleEditor';
import { SeoScorePanel } from './SeoScorePanel';
import { BlogPreviewModal } from './BlogPreviewModal';
import { WriterGuideAndPromptsDrawer } from './WriterGuideAndPromptsDrawer';
import type { BlogFileImportApplyPayload } from './BlogFileImportModal';

const LazyBlogFileImportModal = lazy(() =>
  import('./BlogFileImportModal').then((m) => ({ default: m.BlogFileImportModal }))
);
const LazyScopedHtmlEditorPane = lazy(() =>
  import('./ScopedHtmlEditorPane').then((m) => ({ default: m.ScopedHtmlEditorPane }))
);
const LazyQuickShareLinkModal = lazy(() =>
  import('./QuickShareLinkModal').then((m) => ({ default: m.QuickShareLinkModal }))
);
const LazyBlogMediaLibraryModal = lazy(() =>
  import('./BlogMediaLibraryModal').then((m) => ({ default: m.BlogMediaLibraryModal }))
);
const LazyBlogRevisionsDrawer = lazy(() =>
  import('./BlogRevisionsDrawer').then((m) => ({ default: m.BlogRevisionsDrawer }))
);
const LazyBlogCoverCropModal = lazy(() =>
  import('./BlogCoverCropModal').then((m) => ({ default: m.BlogCoverCropModal }))
);

const KTN_LOGO_URL =
  'https://d21acfi38wn3iy.cloudfront.net/resource/documents/3529cd2b-7af6-4fda-887c-392a79393d6a/sofl-remake/logo.png';

interface LocalDraftBackup {
  title?: string;
  slug?: string;
  seoTitle?: string;
  seoDescription?: string;
  focusKeyword?: string;
  tldrSummary?: string;
  giftEnabled?: boolean;
  giftTitle?: string;
  giftUrl?: string;
  giftDescription?: string;
  giftFormatLabel?: string;
  giftButtonLabel?: string;
  category?: KtnBlogCategoryId;
  ctaPreset?: KtnBlogCtaPreset;
  tagsInput?: string;
  coverImageUrl?: string;
  coverImageAlt?: string;
  authorDisplayName?: string;
  authorTitle?: string;
  contentHtml?: string;
  faqs?: KtnBlogFaqItem[];
  savedAt?: string;
}

export const BlogEditorPage: React.FC<{ standaloneBasePath?: string }> = ({
  standaloneBasePath,
}) => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const isAdmin = user?.role === 'admin';
  const canManageBlog = isAdmin || user?.role === 'writer';
  const basePath = standaloneBasePath || (isAdmin ? '/admin/blog' : '/writer');
  const isNew = !id;

  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const giftFileRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLTextAreaElement | null>(null);
  const templateMenuRef = useRef<HTMLDivElement | null>(null);

  const [mobilePane, setMobilePane] = useState<'write' | 'settings'>('write');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'settings' | 'seo'>('settings');
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugStatus, setSlugStatus] = useState<'idle' | 'checking' | 'ok' | 'taken'>('idle');
  const [suggestedSlug, setSuggestedSlug] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [focusKeyword, setFocusKeyword] = useState('');
  const [secondaryKeywords, setSecondaryKeywords] = useState<string[]>([]);
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [noindex, setNoindex] = useState(false);
  const [renderMode, setRenderMode] = useState<KtnBlogRenderMode>('editorial');
  const [customCss, setCustomCss] = useState('');
  const [layoutWidth, setLayoutWidth] = useState<KtnBlogLayoutWidth>('standard');
  const [scheduledAt, setScheduledAt] = useState('');
  const [tldrSummary, setTldrSummary] = useState('');
  const [giftEnabled, setGiftEnabled] = useState(false);
  const [giftTitle, setGiftTitle] = useState('');
  const [giftUrl, setGiftUrl] = useState('');
  const [giftDescription, setGiftDescription] = useState('');
  const [giftFormatLabel, setGiftFormatLabel] = useState('PDF · Miễn phí 0đ');
  const [giftButtonLabel, setGiftButtonLabel] = useState('Tải / Mở file miễn phí ngay');
  const [giftUploading, setGiftUploading] = useState(false);
  const [smartPasteOpen, setSmartPasteOpen] = useState(false);
  const [smartPasteRaw, setSmartPasteRaw] = useState('');
  const [smartPasteHtml, setSmartPasteHtml] = useState('');
  const [recoverableDraft, setRecoverableDraft] = useState<LocalDraftBackup | null>(null);
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);
  const [revisionNoteDraft, setRevisionNoteDraft] = useState('');
  const checkedRecoveryKeyRef = useRef<string>('');
  const cleanSnapshotRef = useRef<string>('');

  const [category, setCategory] = useState<KtnBlogCategoryId>('tieng-trung-tre-em');
  const [ctaPreset, setCtaPreset] = useState<KtnBlogCtaPreset>('kids_chinese');
  const [tagsInput, setTagsInput] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [coverImageAlt, setCoverImageAlt] = useState('');
  const [authorDisplayName, setAuthorDisplayName] = useState(
    () => user?.displayAuthorName || user?.name || 'Ban biên tập Học Viện Khổng Tử Nhí'
  );
  const [authorTitle, setAuthorTitle] = useState(
    () => user?.authorTitle || 'Đội ngũ chuyên môn Học Viện Khổng Tử Nhí'
  );
  const [contentHtml, setContentHtml] = useState('<p></p>');
  const [contentJson, setContentJson] = useState<Record<string, unknown>>({});
  const [faqs, setFaqs] = useState<KtnBlogFaqItem[]>([]);
  const [faqsExpanded, setFaqsExpanded] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [postStatus, setPostStatus] = useState<string>('draft');
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverCropState, setCoverCropState] = useState<{
    sourceFile: File | null;
    sourceUrl: string;
  } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [fileImportOpen, setFileImportOpen] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<'cover' | 'scoped' | null>(null);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [shareModalPost, setShareModalPost] = useState<{ id?: string; slug: string; title: string } | null>(null);
  const [autosaveTime, setAutosaveTime] = useState<string>('');
  const [hydratedId, setHydratedId] = useState<string>('');

  useEffect(() => {
    if (!templateMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (templateMenuRef.current && !templateMenuRef.current.contains(e.target as Node)) {
        setTemplateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [templateMenuOpen]);

  // Tự chỉnh chiều cao ô Tiêu đề để tiêu đề dài tự xuống dòng đẹp như tờ giấy
  useEffect(() => {
    const el = titleInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [title, mobilePane]);

  const postQuery = useQuery<{ ok: boolean; post: KtnBlogPost }>({
    queryKey: ['ktn-blog-post', id, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          post: {
            id: id || 'DEMO-1',
            slug: 'bai-viet-mau',
            source: 'ktn_studio',
            title: 'Bài viết mẫu Học Viện Khổng Tử Nhí',
            category: 'tieng-trung-tre-em',
            tags: ['tiếng trung trẻ em'],
            ctaPreset: 'kids_chinese',
            authorEmail: user?.email || 'vietbai@khongtunhi.com',
            authorDisplayName: user?.displayAuthorName || user?.name || 'Ban biên tập',
            status: 'draft',
            featured: false,
            displayOrder: 100,
            wordCount: 120,
            readingTimeMinutes: 1,
            seoScore: 70,
            contentHtml: '<h2>Mở đầu bài viết</h2><p>Nội dung đang được biên tập...</p>',
          },
        };
      }
      return ktnApi.getBlogPost(id!);
    },
    enabled: Boolean(id),
    retry: false,
  });

  useEffect(() => {
    const p = postQuery.data?.post;
    if (!p || hydratedId === p.id) return;
    const hydratedGiftEnabled = Boolean(p.giftFile && p.giftFile.url);
    const nextTitle = p.title || '';
    const nextSlug = p.slug || '';
    const nextSeoTitle = p.seoTitle || '';
    const nextSeoDesc = p.seoDescription || '';
    const nextKw = p.focusKeyword || '';
    const nextTldr = p.tldrSummary || '';
    const nextGiftTitle = hydratedGiftEnabled ? p.giftFile?.title || '' : '';
    const nextGiftUrl = hydratedGiftEnabled ? p.giftFile?.url || '' : '';
    const nextGiftDesc = hydratedGiftEnabled ? p.giftFile?.description || '' : '';
    const nextGiftFormat = hydratedGiftEnabled
      ? p.giftFile?.formatLabel || 'PDF · Miễn phí 0đ'
      : 'PDF · Miễn phí 0đ';
    const nextGiftBtn = hydratedGiftEnabled
      ? p.giftFile?.buttonLabel || 'Tải / Mở file miễn phí ngay'
      : 'Tải / Mở file miễn phí ngay';
    const nextCat = p.category || 'tieng-trung-tre-em';
    const nextCta = p.ctaPreset || 'kids_chinese';
    const nextTags = Array.isArray(p.tags) ? p.tags.join(', ') : '';
    const nextCoverUrl = p.coverImageUrl || '';
    const nextCoverAlt = p.coverImageAlt || '';
    const nextContentHtml = p.contentHtml || '<p></p>';
    const nextFaqs = Array.isArray(p.faqJson) ? p.faqJson : [];

    setTitle(nextTitle);
    setSlug(nextSlug);
    setSlugTouched(true);
    setSeoTitle(nextSeoTitle);
    setSeoDescription(nextSeoDesc);
    setFocusKeyword(nextKw);
    setTldrSummary(nextTldr);
    setGiftEnabled(hydratedGiftEnabled);
    setGiftTitle(nextGiftTitle);
    setGiftUrl(nextGiftUrl);
    setGiftDescription(nextGiftDesc);
    setGiftFormatLabel(nextGiftFormat);
    setGiftButtonLabel(nextGiftBtn);
    setCategory(nextCat);
    setCtaPreset(nextCta);
    setTagsInput(nextTags);
    setCoverImageUrl(nextCoverUrl);
    setCoverImageAlt(nextCoverAlt);
    setAuthorDisplayName(p.authorDisplayName || user?.displayAuthorName || user?.name || '');
    setAuthorTitle(p.authorTitle || user?.authorTitle || '');
    setContentHtml(nextContentHtml);
    setContentJson(p.contentJson || {});
    setFaqs(nextFaqs);
    if (nextFaqs.length > 0) setFaqsExpanded(true);
    setReviewNote(p.reviewNote || '');
    setPostStatus(p.status || 'draft');
    setRenderMode(p.renderMode === 'scoped_html' ? 'scoped_html' : 'editorial');
    setCustomCss(p.customCss || '');
    setLayoutWidth(p.layoutWidth === 'wide' ? 'wide' : 'standard');
    setScheduledAt(p.scheduledAt ? String(p.scheduledAt).slice(0, 16) : '');
    setCanonicalUrl(p.canonicalUrl || '');
    setNoindex(Boolean(p.noindex));
    setSecondaryKeywords(Array.isArray(p.secondaryKeywords) ? p.secondaryKeywords : []);
    cleanSnapshotRef.current = JSON.stringify({
      title: nextTitle,
      slug: nextSlug,
      seoTitle: nextSeoTitle,
      seoDescription: nextSeoDesc,
      focusKeyword: nextKw,
      tldrSummary: nextTldr,
      giftEnabled: hydratedGiftEnabled,
      giftTitle: nextGiftTitle,
      giftUrl: nextGiftUrl,
      giftDescription: nextGiftDesc,
      category: nextCat,
      ctaPreset: nextCta,
      tagsInput: nextTags,
      coverImageUrl: nextCoverUrl,
      coverImageAlt: nextCoverAlt,
      contentHtml: nextContentHtml,
      faqs: nextFaqs,
    });
    setHydratedId(p.id);
  }, [postQuery.data, hydratedId, user]);

  // Tự động tạo đường dẫn từ tiêu đề khi tạo mới và chưa tự sửa đường dẫn
  useEffect(() => {
    if (!slugTouched && title) {
      setSlug(slugifyVietnamese(title));
    }
  }, [title, slugTouched]);

  // Kiểm tra đường dẫn có bị trùng không
  useEffect(() => {
    const clean = slugifyVietnamese(slug);
    if (!clean || isDemoMode) {
      setSlugStatus('idle');
      return;
    }
    const timer = setTimeout(async () => {
      setSlugStatus('checking');
      try {
        const res = await ktnApi.checkBlogSlug(clean, id);
        if (res.available) {
          setSlugStatus('ok');
          setSuggestedSlug('');
        } else {
          setSlugStatus('taken');
          setSuggestedSlug(res.suggestedSlug || '');
        }
      } catch {
        setSlugStatus('idle');
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [slug, id, isDemoMode]);

  // Tự động lưu bản nháp cục bộ tránh rớt mạng / bấm nhầm F5 mất bài
  const localDraftKey = `ktn_blog_draft_${user?.email || 'anon'}_${id || 'new'}`;

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        title,
        slug,
        seoTitle,
        seoDescription,
        focusKeyword,
        tldrSummary,
        giftEnabled,
        giftTitle,
        giftUrl,
        giftDescription,
        category,
        ctaPreset,
        tagsInput,
        coverImageUrl,
        coverImageAlt,
        contentHtml,
        faqs,
      }),
    [
      title,
      slug,
      seoTitle,
      seoDescription,
      focusKeyword,
      tldrSummary,
      giftEnabled,
      giftTitle,
      giftUrl,
      giftDescription,
      category,
      ctaPreset,
      tagsInput,
      coverImageUrl,
      coverImageAlt,
      contentHtml,
      faqs,
    ]
  );

  useEffect(() => {
    if (!id && !cleanSnapshotRef.current) {
      cleanSnapshotRef.current = currentSnapshot;
    }
  }, [id, currentSnapshot]);

  const isDirty = Boolean(
    cleanSnapshotRef.current &&
      (!id || hydratedId === id) &&
      currentSnapshot !== cleanSnapshotRef.current
  );

  // Kiểm tra khôi phục bản nháp cục bộ
  useEffect(() => {
    if (id && hydratedId !== id) return;
    if (!id && !cleanSnapshotRef.current) {
      cleanSnapshotRef.current = currentSnapshot;
    }
    if (checkedRecoveryKeyRef.current === localDraftKey) return;
    checkedRecoveryKeyRef.current = localDraftKey;
    try {
      const raw = localStorage.getItem(localDraftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as LocalDraftBackup;
      const hasBackupContent = Boolean(
        parsed?.title?.trim() ||
          parsed?.tldrSummary?.trim() ||
          stripHtmlToPlainText(parsed?.contentHtml || '').length > 0
      );
      if (!hasBackupContent) return;
      const backupSnapshot = JSON.stringify({
        title: parsed.title || '',
        slug: parsed.slug || '',
        seoTitle: parsed.seoTitle || '',
        seoDescription: parsed.seoDescription || '',
        focusKeyword: parsed.focusKeyword || '',
        tldrSummary: parsed.tldrSummary || '',
        giftEnabled: Boolean(parsed.giftEnabled),
        giftTitle: parsed.giftTitle || '',
        giftUrl: parsed.giftUrl || '',
        giftDescription: parsed.giftDescription || '',
        category: parsed.category || 'tieng-trung-tre-em',
        ctaPreset: parsed.ctaPreset || 'kids_chinese',
        tagsInput: parsed.tagsInput || '',
        coverImageUrl: parsed.coverImageUrl || '',
        coverImageAlt: parsed.coverImageAlt || '',
        contentHtml: parsed.contentHtml || '<p></p>',
        faqs: Array.isArray(parsed.faqs) ? parsed.faqs : [],
      });
      if (backupSnapshot !== cleanSnapshotRef.current) {
        setRecoverableDraft(parsed);
      }
    } catch {
      // ignore invalid backup JSON
    }
  }, [id, hydratedId, localDraftKey]);

  useEffect(() => {
    if (!isDirty || recoverableDraft) return;
    const timer = setTimeout(() => {
      try {
        const backup: LocalDraftBackup = {
          title,
          slug,
          seoTitle,
          seoDescription,
          focusKeyword,
          tldrSummary,
          giftEnabled,
          giftTitle,
          giftUrl,
          giftDescription,
          giftFormatLabel,
          giftButtonLabel,
          category,
          ctaPreset,
          tagsInput,
          coverImageUrl,
          coverImageAlt,
          authorDisplayName,
          authorTitle,
          contentHtml,
          faqs,
          savedAt: new Date().toISOString(),
        };
        localStorage.setItem(localDraftKey, JSON.stringify(backup));
        const now = new Date();
        setAutosaveTime(
          `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
        );
      } catch {
        // ignore storage quota errors
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [
    isDirty,
    recoverableDraft,
    localDraftKey,
    title,
    slug,
    seoTitle,
    seoDescription,
    focusKeyword,
    tldrSummary,
    giftEnabled,
    giftTitle,
    giftUrl,
    giftDescription,
    giftFormatLabel,
    giftButtonLabel,
    category,
    ctaPreset,
    tagsInput,
    coverImageUrl,
    coverImageAlt,
    authorDisplayName,
    authorTitle,
    contentHtml,
    faqs,
  ]);

  const analysis = useMemo(
    () =>
      analyzeArticleSeo({
        title,
        seoTitle,
        seoDescription,
        slug,
        focusKeyword,
        tldrSummary,
        category,
        giftFileUrl: giftEnabled ? giftUrl : '',
        coverImageUrl,
        coverImageAlt,
        contentHtml,
        faqs,
      }),
    [
      title,
      seoTitle,
      seoDescription,
      slug,
      focusKeyword,
      tldrSummary,
      category,
      giftEnabled,
      giftUrl,
      coverImageUrl,
      coverImageAlt,
      contentHtml,
      faqs,
    ]
  );

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const saveMutation = useMutation({
    mutationFn: async (targetStatus: 'draft' | 'pending_review' | 'scheduled' | 'published') => {
      if (!title.trim()) {
        throw new Error('Vui lòng nhập tiêu đề bài viết trước khi lưu.');
      }
      if (targetStatus === 'scheduled' && !scheduledAt) {
        throw new Error('Vui lòng chọn ngày giờ hẹn đăng trước khi lên lịch.');
      }
      if (giftEnabled && !giftUrl.trim()) {
        throw new Error('Bạn đang bật "Đính kèm file tặng 0đ" nhưng chưa chọn tài liệu từ kho hoặc tải file lên.');
      }
      if (isDemoMode) {
        return {
          ok: true,
          post: {
            id: id || 'DEMO-NEW',
            slug: slugifyVietnamese(slug || title),
            title: title.trim(),
          } as KtnBlogPost,
        };
      }
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const cleanFaqs = faqs
        .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
        .filter((f) => f.question && f.answer);

      const cleanGift: KtnBlogGiftFile | null =
        giftEnabled && giftUrl.trim()
          ? {
              title: giftTitle.trim() || title.trim() || 'Tài liệu học tập miễn phí',
              url: giftUrl.trim(),
              description: giftDescription.trim(),
              formatLabel: giftFormatLabel.trim() || 'PDF · Miễn phí 0đ',
              buttonLabel: giftButtonLabel.trim() || 'Tải / Mở file miễn phí ngay',
            }
          : null;

      const payload = {
        title: title.trim(),
        slug: slugifyVietnamese(slug || title),
        seoTitle: seoTitle.trim() || title.trim(),
        seoDescription: seoDescription.trim(),
        focusKeyword: focusKeyword.trim(),
        secondaryKeywords,
        canonicalUrl: canonicalUrl.trim(),
        noindex,
        renderMode,
        customCss: renderMode === 'scoped_html' ? customCss : '',
        layoutWidth,
        scheduledAt:
          targetStatus === 'scheduled' && scheduledAt
            ? new Date(scheduledAt).toISOString()
            : scheduledAt
            ? new Date(scheduledAt).toISOString()
            : null,
        tldrSummary: tldrSummary.trim(),
        giftFile: cleanGift,
        category,
        ctaPreset,
        tags,
        coverImageUrl: restoreRemoteUploadedMediaUrl(coverImageUrl.trim()),
        coverImageAlt: coverImageAlt.trim(),
        authorDisplayName: authorDisplayName.trim() || user?.name || 'Ban biên tập KTN',
        authorTitle: authorTitle.trim(),
        contentHtml: restoreRemoteMediaUrlsInHtml(contentHtml),
        contentJson,
        faqJson: cleanFaqs,
        status: targetStatus,
      };
      if (id) {
        return ktnApi.updateBlogPost(id, payload);
      }
      return ktnApi.createBlogPost(payload);
    },
    onSuccess: (res, targetStatus) => {
      try {
        localStorage.removeItem(localDraftKey);
      } catch {
        // ignore
      }
      setRecoverableDraft(null);
      setAutosaveTime('');
      setPostStatus(targetStatus);
      cleanSnapshotRef.current = currentSnapshot;
      queryClient.invalidateQueries({ queryKey: ['ktn-blog-posts'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-blog-badge'] });
      if (id) {
        queryClient.invalidateQueries({ queryKey: ['ktn-blog-post', id] });
      }
      const msg =
        targetStatus === 'published'
          ? 'Đã đăng bài lên trang web! Chọn ngay link /go/ để đi bài.'
          : targetStatus === 'scheduled'
          ? 'Đã lên lịch hẹn giờ tự động đăng bài!'
          : targetStatus === 'pending_review'
          ? 'Đã gửi Quản lý duyệt.'
          : 'Đã lưu bản nháp.';
      addToast({ title: msg, variant: 'success' });
      const savedPost = res?.post;
      if (!id && savedPost?.id) {
        setHydratedId(savedPost.id);
        navigate(`${basePath}/edit/${savedPost.id}`, { replace: true });
      }
      if (targetStatus === 'published') {
        setShareModalPost({
          id: savedPost?.id || id,
          slug: savedPost?.slug || slugifyVietnamese(slug || title),
          title: savedPost?.title || title.trim(),
        });
      } else if (targetStatus === 'pending_review' && id) {
        navigate(basePath);
      }
    },
    onError: (err) => {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa lưu được bài viết.',
        variant: 'error',
      });
    },
  });

  const requestRevisionMutation = useMutation({
    mutationFn: async (note: string) => {
      if (!id) throw new Error('Vui lòng lưu bài trước khi gửi góp ý.');
      if (isDemoMode) return { ok: true };
      return ktnApi.reviewBlogPost(id, {
        action: 'request_revision',
        reviewNote: note.trim(),
      });
    },
    onSuccess: (_res, note) => {
      setReviewNote(note.trim());
      setPostStatus('needs_revision');
      setRevisionModalOpen(false);
      setRevisionNoteDraft('');
      queryClient.invalidateQueries({ queryKey: ['ktn-blog-posts'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-blog-badge'] });
      if (id) queryClient.invalidateQueries({ queryKey: ['ktn-blog-post', id] });
      addToast({ title: 'Đã gửi góp ý chỉnh sửa.', variant: 'success' });
    },
    onError: (err) => {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa gửi được góp ý.',
        variant: 'error',
      });
    },
  });

  const hasCustomEditedBody = useMemo(() => {
    const plainLen = stripHtmlToPlainText(contentHtml).length;
    if (plainLen <= 80) return false;
    return !BLOG_ARTICLE_TEMPLATES.some((t) => t.contentHtml === contentHtml);
  }, [contentHtml]);

  const handleRestoreLocalDraft = () => {
    if (!recoverableDraft) return;
    if (typeof recoverableDraft.title === 'string') setTitle(recoverableDraft.title);
    if (typeof recoverableDraft.slug === 'string') {
      setSlug(recoverableDraft.slug);
      if (recoverableDraft.slug) setSlugTouched(true);
    }
    if (typeof recoverableDraft.seoTitle === 'string') setSeoTitle(recoverableDraft.seoTitle);
    if (typeof recoverableDraft.seoDescription === 'string') {
      setSeoDescription(recoverableDraft.seoDescription);
    }
    if (typeof recoverableDraft.focusKeyword === 'string') {
      setFocusKeyword(recoverableDraft.focusKeyword);
    }
    if (typeof recoverableDraft.tldrSummary === 'string') {
      setTldrSummary(recoverableDraft.tldrSummary);
    }
    if (typeof recoverableDraft.giftEnabled === 'boolean') {
      setGiftEnabled(recoverableDraft.giftEnabled);
    }
    if (typeof recoverableDraft.giftTitle === 'string') setGiftTitle(recoverableDraft.giftTitle);
    if (typeof recoverableDraft.giftUrl === 'string') setGiftUrl(recoverableDraft.giftUrl);
    if (typeof recoverableDraft.giftDescription === 'string') {
      setGiftDescription(recoverableDraft.giftDescription);
    }
    if (typeof recoverableDraft.giftFormatLabel === 'string') {
      setGiftFormatLabel(recoverableDraft.giftFormatLabel);
    }
    if (typeof recoverableDraft.giftButtonLabel === 'string') {
      setGiftButtonLabel(recoverableDraft.giftButtonLabel);
    }
    if (recoverableDraft.category) setCategory(recoverableDraft.category);
    if (recoverableDraft.ctaPreset) setCtaPreset(recoverableDraft.ctaPreset);
    if (typeof recoverableDraft.tagsInput === 'string') setTagsInput(recoverableDraft.tagsInput);
    if (typeof recoverableDraft.coverImageUrl === 'string') {
      setCoverImageUrl(recoverableDraft.coverImageUrl);
    }
    if (typeof recoverableDraft.coverImageAlt === 'string') {
      setCoverImageAlt(recoverableDraft.coverImageAlt);
    }
    if (typeof recoverableDraft.contentHtml === 'string') {
      setContentHtml(recoverableDraft.contentHtml);
    }
    if (Array.isArray(recoverableDraft.faqs)) {
      setFaqs(recoverableDraft.faqs);
      if (recoverableDraft.faqs.length > 0) setFaqsExpanded(true);
    }
    setRecoverableDraft(null);
    addToast({ title: 'Đã khôi phục bản nháp.', variant: 'success' });
  };

  const handleDismissLocalDraft = () => {
    setRecoverableDraft(null);
    try {
      localStorage.removeItem(localDraftKey);
    } catch {
      // ignore
    }
  };

  const handleApplyTemplate = (tplId: string) => {
    const tpl = BLOG_ARTICLE_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    if (
      hasCustomEditedBody &&
      !window.confirm('Khung mẫu mới sẽ thay thế nội dung bạn đang viết. Tiếp tục?')
    ) {
      return;
    }
    setTemplateMenuOpen(false);
    if (!title.trim() || BLOG_ARTICLE_TEMPLATES.some((t) => t.suggestedTitle === title)) {
      setTitle(tpl.suggestedTitle);
    }
    setCategory(tpl.category);
    setCtaPreset(tpl.ctaPreset);
    if (tpl.suggestedKeyword && !focusKeyword.trim()) {
      setFocusKeyword(tpl.suggestedKeyword);
    }
    if (tpl.suggestedTldr) {
      setTldrSummary(tpl.suggestedTldr);
    }
    if (tpl.suggestedGiftFile) {
      setGiftEnabled(true);
      setGiftTitle(tpl.suggestedGiftFile.title);
      setGiftUrl(tpl.suggestedGiftFile.url);
      setGiftDescription(tpl.suggestedGiftFile.description);
      setGiftFormatLabel(tpl.suggestedGiftFile.formatLabel);
      setGiftButtonLabel(tpl.suggestedGiftFile.buttonLabel);
    }
    setContentHtml(tpl.contentHtml);
    setFaqs(tpl.faqs);
    if (tpl.faqs.length > 0) setFaqsExpanded(true);
  };

  const handleUploadGiftFile = async (file: File) => {
    setGiftUploading(true);
    try {
      if (isDemoMode) {
        setGiftEnabled(true);
        setGiftUrl(`/book-list`);
        if (!giftTitle.trim()) setGiftTitle(file.name.replace(/\.[^.]+$/, ''));
        return;
      }
      const res = await ktnApi.uploadBlogGiftFile(file);
      setGiftEnabled(true);
      setGiftUrl(res.fileUrl);
      if (!giftTitle.trim()) setGiftTitle(file.name.replace(/\.[^.]+$/, ''));
      const extUpper = (file.name.split('.').pop() || 'PDF').toUpperCase();
      setGiftFormatLabel(`${extUpper} · Miễn phí 0đ`);
      addToast({ title: 'Đã tải file đính kèm.', variant: 'success' });
    } catch (err) {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa tải được tệp tài liệu.',
        variant: 'error',
      });
    } finally {
      setGiftUploading(false);
    }
  };

  const handleApplyFileImport = (payload: BlogFileImportApplyPayload) => {
    const { doc, layoutWidth: importedWidth, bodyOnlyPreserveSeo } = payload;
    setContentHtml(doc.contentHtml || '<p></p>');
    setRenderMode(doc.renderMode);
    setCustomCss(doc.customCss || '');
    setLayoutWidth(importedWidth || 'standard');
    if (!bodyOnlyPreserveSeo) {
      if (doc.title) {
        setTitle(doc.title);
        if (!slugTouched) setSlug(slugifyVietnamese(doc.title));
      }
      if (doc.seoDescription) setSeoDescription(doc.seoDescription);
      if (doc.focusKeyword) setFocusKeyword(doc.focusKeyword);
      if (doc.secondaryKeywords.length > 0) setSecondaryKeywords(doc.secondaryKeywords);
      if (doc.tags.length > 0) setTagsInput(doc.tags.join(', '));
      if (doc.coverImageUrl) setCoverImageUrl(doc.coverImageUrl);
      if (doc.faqs.length > 0) {
        setFaqs(doc.faqs);
        setFaqsExpanded(true);
      }
    }
    addToast({
      title:
        doc.renderMode === 'scoped_html'
          ? 'Đã nhập bài kèm giao diện riêng (.html)!'
          : 'Đã nhập nội dung bài viết theo chuẩn KTN!',
      variant: 'success',
    });
  };

  const handleCopyPreviewLink = async () => {
    if (!id) {
      addToast({ title: 'Hãy bấm "Lưu nháp" trước để lấy link xem trước.', variant: 'warning' });
      return;
    }
    try {
      const res = await ktnApi.createBlogPreviewToken(id);
      if (res?.ok && res.previewUrl) {
        await navigator.clipboard?.writeText(res.previewUrl).catch(() => {});
        addToast({ title: 'Đã tạo & sao chép link xem trước riêng tư!', variant: 'success' });
      }
    } catch {
      addToast({ title: 'Chưa tạo được link xem trước.', variant: 'error' });
    }
  };

  const handleExportHtmlBackup = () => {
    const safeTitle = (title || 'bai-viet-ktn').replace(/</g, '&lt;');
    const safeDesc = (seoDescription || '').replace(/"/g, '&quot;');
    const htmlDoc = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle}</title>
<meta name="description" content="${safeDesc}" />
${customCss ? `<style>\n${customCss}\n</style>` : ''}
</head>
<body>
<article>
<h1>${safeTitle}</h1>
${contentHtml}
</article>
</body>
</html>`;
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || slugifyVietnamese(title) || 'bai-viet-ktn'}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleApplySmartPaste = () => {
    const parsed = parseSmartPastedArticle(smartPasteRaw, smartPasteHtml);
    if (!parsed.contentHtml || parsed.contentHtml === '<p></p>') {
      addToast({ title: 'Vui lòng dán nội dung bài viết vào ô bên trên.', variant: 'warning' });
      return;
    }
    if (
      hasCustomEditedBody &&
      !window.confirm('Nội dung vừa dán sẽ thay thế phần thân bài hiện tại. Tiếp tục?')
    ) {
      return;
    }
    if (parsed.title) {
      setTitle(parsed.title);
      if (!slugTouched) setSlug(slugifyVietnamese(parsed.title));
    }
    if (parsed.focusKeyword) setFocusKeyword(parsed.focusKeyword);
    if (parsed.seoTitle) setSeoTitle(parsed.seoTitle);
    if (parsed.seoDescription) setSeoDescription(parsed.seoDescription);
    if (parsed.tags.length > 0) setTagsInput(parsed.tags.join(', '));
    if (parsed.coverImageAlt) setCoverImageAlt(parsed.coverImageAlt);
    if (parsed.tldrSummary) setTldrSummary(parsed.tldrSummary);
    setContentHtml(parsed.contentHtml);
    if (parsed.faqs.length > 0) {
      setFaqs(parsed.faqs);
      setFaqsExpanded(true);
    }
    setSmartPasteOpen(false);
    setSmartPasteRaw('');
    setSmartPasteHtml('');
    const filledItems = [
      parsed.title && 'Tiêu đề',
      parsed.focusKeyword && 'Từ khóa',
      parsed.seoDescription && 'Mô tả Google',
      parsed.tldrSummary && 'Tóm tắt nhanh',
      parsed.faqs.length > 0 && `${parsed.faqs.length} câu Hỏi – Đáp`,
    ].filter(Boolean);
    addToast({
      title:
        filledItems.length > 0
          ? `Đã tự điền: ${filledItems.join(', ')}. Chỉ cần rà bài và tải Ảnh bìa!`
          : 'Đã đưa nội dung sạch vào khung viết!',
      variant: 'success',
    });
  };

  const handleUploadCover = async (file: File) => {
    setCoverUploading(true);
    try {
      if (isDemoMode) {
        setCoverImageUrl(URL.createObjectURL(file));
        return;
      }
      const res = await ktnApi.uploadBlogImage(file);
      setCoverImageUrl(res.fileUrl);
    } catch (err) {
      addToast({
        title: err instanceof Error ? err.message : 'Không tải được ảnh bìa.',
        variant: 'error',
      });
    } finally {
      setCoverUploading(false);
    }
  };

  const handleCategoryChange = (nextCat: KtnBlogCategoryId) => {
    setCategory(nextCat);
    const catMeta = BLOG_CATEGORY_OPTIONS.find((c) => c.id === nextCat);
    if (catMeta) setCtaPreset(catMeta.defaultCta);
  };

  if (id && postQuery.isLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center bg-white p-8">
        <Loader2 className="h-6 w-6 animate-spin text-red-800" />
      </div>
    );
  }

  const currentGiftFile: KtnBlogGiftFile | null =
    giftEnabled && giftUrl.trim()
      ? {
          title: giftTitle.trim() || title.trim() || 'Tài liệu học tập miễn phí',
          url: giftUrl.trim(),
          description: giftDescription.trim(),
          formatLabel: giftFormatLabel.trim() || 'PDF · Miễn phí 0đ',
          buttonLabel: giftButtonLabel.trim() || 'Mở & Tải bộ tài liệu miễn phí',
        }
      : null;

  const statusText = (BLOG_STATUS_META[postStatus] || BLOG_STATUS_META.draft).label;
  const showQuickStarter = isNew && !hasCustomEditedBody && !title.trim();

  return (
    <div
      data-testid="blog-editor-page"
      className={
        standaloneBasePath
          ? 'min-h-[100dvh] bg-white text-[#171412] overflow-x-clip'
          : '-mx-4 -my-4 min-h-[calc(100dvh-56px)] bg-white text-[#171412] sm:-mx-6 overflow-x-clip'
      }
    >
      {/* 1 THANH TRÊN CÙNG DUY NHẤT (56px, phẳng chuẩn CMS) */}
      <header className="sticky top-0 z-30 h-14 border-b border-stone-200 bg-white/95 px-3 backdrop-blur-xs sm:px-5">
        <div className="flex h-full items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (
                  isDirty &&
                  !window.confirm('Bạn có thay đổi chưa lưu lên hệ thống. Chắc chắn muốn quay lại?')
                ) {
                  return;
                }
                navigate(basePath);
              }}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              <ArrowLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Bài viết</span>
            </button>

            <span className="hidden h-4 w-px bg-stone-200 sm:inline-block" />

            {standaloneBasePath && (
              <img
                src={KTN_LOGO_URL}
                alt="KTN"
                className="hidden h-6 w-6 shrink-0 rounded-md border border-stone-200 object-contain p-0.5 sm:block"
              />
            )}

            <span className="truncate text-[11px] text-stone-500 sm:text-xs">
              <span className="hidden md:inline">{statusText}</span>
              {autosaveTime ? (
                <span>
                  <span className="hidden md:inline"> · </span>
                  {`Đã giữ nháp trên máy ${autosaveTime}`}
                </span>
              ) : null}
            </span>
          </div>

          <div className="flex min-w-0 shrink items-center gap-1.5">
            <div className="hidden items-center gap-1.5 sm:flex">
              <button
                type="button"
                data-testid="header-open-guide-btn"
                onClick={() => setGuideOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-gray-700 hover:bg-gray-100"
                title="Xem hướng dẫn viết & sao chép mẫu câu lệnh AI"
              >
                <Sparkles className="h-3.5 w-3.5 text-gray-500" />
                <span className="hidden md:inline">Mẫu lệnh AI</span>
              </button>

              <button
                type="button"
                data-testid="open-file-import-btn"
                onClick={() => setFileImportOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                title="Nhập bài trực tiếp từ file .html, .zip, Word (.docx) hoặc Markdown (.md)"
              >
                <FileUp className="h-3.5 w-3.5 text-stone-600" />
                <span>Nhập file</span>
              </button>

              <button
                type="button"
                data-testid="open-smart-paste-btn"
                onClick={() => setSmartPasteOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
                title="Dán nhanh bài viết từ ChatGPT, Gemini, Word hoặc Google Docs"
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-stone-500" />
                <span>Dán bài</span>
              </button>

              {id && (
                <>
                  <button
                    type="button"
                    data-testid="open-revisions-btn"
                    onClick={() => setRevisionsOpen(true)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-stone-700 hover:bg-stone-100"
                    title="Xem lại các bản đã lưu trước đó"
                  >
                    <History className="h-3.5 w-3.5 text-stone-500" />
                    <span className="hidden xl:inline">Lịch sử</span>
                  </button>
                  <button
                    type="button"
                    data-testid="copy-preview-link-btn"
                    onClick={() => void handleCopyPreviewLink()}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-stone-700 hover:bg-stone-100"
                    title="Tạo link xem trước riêng tư gửi duyệt"
                  >
                    <Share2 className="h-3.5 w-3.5 text-stone-500" />
                    <span className="hidden xl:inline">Link nháp</span>
                  </button>
                </>
              )}

              {id && postStatus === 'published' && (
                <button
                  type="button"
                  data-testid="open-quick-share-btn"
                  onClick={() => setShareModalPost({ id, slug, title })}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-stone-50"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Lấy link</span>
                </button>
              )}
            </div>

            {/* Mobile compact overflow menu (< sm) so Xem trước & Lưu nháp stay pinned */}
            <details className="relative sm:hidden">
              <summary className="inline-flex h-8 cursor-pointer list-none items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 text-xs font-semibold text-stone-700 hover:bg-stone-50">
                <span>Thêm ⋯</span>
              </summary>
              <div className="absolute right-0 top-full z-40 mt-1.5 w-44 space-y-1 rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => setSmartPasteOpen(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-stone-500" />
                  <span>Dán bài nhanh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFileImportOpen(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
                >
                  <FileUp className="h-3.5 w-3.5 text-stone-500" />
                  <span>Nhập từ file</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-stone-500" />
                  <span>Mẫu lệnh gợi ý</span>
                </button>
                {id && (
                  <>
                    <button
                      type="button"
                      onClick={() => setRevisionsOpen(true)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
                    >
                      <History className="h-3.5 w-3.5 text-stone-500" />
                      <span>Lịch sử lưu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyPreviewLink()}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
                    >
                      <Share2 className="h-3.5 w-3.5 text-stone-500" />
                      <span>Sao chép link nháp</span>
                    </button>
                  </>
                )}
              </div>
            </details>

            <button
              type="button"
              data-testid="blog-preview-btn"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-stone-700 hover:bg-stone-100 sm:px-2.5"
            >
              <Eye className="h-3.5 w-3.5 text-stone-500" />
              <span>Xem trước</span>
            </button>

            <button
              type="button"
              data-testid="blog-save-draft-btn"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate('draft')}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60 sm:px-2.5"
            >
              <Save className="h-3.5 w-3.5 text-stone-500" />
              <span>Lưu nháp</span>
            </button>

            {canManageBlog && id && (
              <button
                type="button"
                data-testid="blog-request-revision-btn"
                disabled={requestRevisionMutation.isPending}
                onClick={() => {
                  setRevisionNoteDraft(reviewNote || '');
                  setRevisionModalOpen(true);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
              >
                <MessageSquareWarning className="h-3.5 w-3.5 text-gray-500" />
                <span className="hidden md:inline">Yêu cầu sửa</span>
              </button>
            )}

            {canManageBlog ? (
              <button
                type="button"
                data-testid="blog-publish-btn"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate('published')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-800 px-3.5 text-xs font-semibold text-white hover:bg-red-900 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {postStatus === 'published' ? 'Cập nhật' : 'Đăng bài'}
              </button>
            ) : (
              <button
                type="button"
                data-testid="blog-submit-review-btn"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate('pending_review')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-800 px-3.5 text-xs font-semibold text-white hover:bg-red-900 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                Gửi duyệt
              </button>
            )}

            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Đóng mở cột thiết lập bài viết"
              title="Cài đặt bài & Kiểm tra"
              className={`hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                sidebarOpen
                  ? 'border-stone-200 bg-stone-100 text-stone-900'
                  : 'border-transparent text-stone-600 hover:bg-stone-100'
              }`}
            >
              <PanelRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Thanh chuyển 3 tab phẳng duy nhất trên Mobile < lg (không chồng tab) */}
      <div className="grid grid-cols-3 border-b border-gray-200 bg-white lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('write')}
          className={`py-2.5 text-xs font-semibold transition-colors ${
            mobilePane === 'write'
              ? 'border-b-2 border-red-700 bg-white text-gray-900'
              : 'text-gray-500'
          }`}
        >
          Soạn bài
        </button>
        <button
          type="button"
          onClick={() => {
            setMobilePane('settings');
            setSidebarTab('settings');
          }}
          className={`py-2.5 text-xs font-semibold transition-colors ${
            mobilePane === 'settings' && sidebarTab === 'settings'
              ? 'border-b-2 border-red-700 bg-white text-gray-900'
              : 'text-gray-500'
          }`}
        >
          Cài đặt
        </button>
        <button
          type="button"
          onClick={() => {
            setMobilePane('settings');
            setSidebarTab('seo');
          }}
          className={`py-2.5 text-xs font-semibold transition-colors ${
            mobilePane === 'settings' && sidebarTab === 'seo'
              ? 'border-b-2 border-red-700 bg-white text-gray-900'
              : 'text-gray-500'
          }`}
        >
          Kiểm tra ({analysis.score})
        </button>
      </div>

      {/* BỐ CỤC 2 VÙNG PHẲNG: Tờ giấy viết bài (trái) + Cột thiết lập 2 tab (phải) */}
      <div className="flex min-h-[calc(100vh-56px)] flex-col lg:flex-row">
        {/* CỘT TRÁI: TỜ GIẤY VIẾT BÀI */}
        <section
          className={`flex-1 min-w-0 bg-white ${
            mobilePane === 'write' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div
            className={`mx-auto w-full px-4 py-6 sm:px-10 sm:py-9 ${
              renderMode === 'scoped_html' && layoutWidth === 'wide'
                ? 'max-w-[1040px]'
                : 'max-w-[780px]'
            }`}
          >
            {/* Banner khôi phục bản nháp (nếu có) */}
            {recoverableDraft && (
              <div
                data-testid="local-draft-recovery-banner"
                className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 border-l-[3px] border-l-gray-900 bg-gray-50 px-3.5 py-2.5 text-xs text-gray-800"
              >
                <div className="flex items-center gap-2">
                  <RotateCcw className="h-3.5 w-3.5 shrink-0 text-gray-600" />
                  <span>
                    Có bản nháp tự lưu chưa gửi (
                    {recoverableDraft.savedAt
                      ? new Date(recoverableDraft.savedAt).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'gần đây'}
                    ): <strong>“{recoverableDraft.title || 'Chưa đặt tên'}”</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="dismiss-local-draft-btn"
                    onClick={handleDismissLocalDraft}
                    className="rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-white"
                  >
                    Bỏ qua
                  </button>
                  <button
                    type="button"
                    data-testid="restore-local-draft-btn"
                    onClick={handleRestoreLocalDraft}
                    className="rounded-md bg-gray-900 px-3 py-1 text-xs font-semibold text-white hover:bg-gray-800"
                  >
                    Khôi phục
                  </button>
                </div>
              </div>
            )}

            {/* Góp ý sửa bài từ Quản lý (nếu có) */}
            {(postStatus === 'needs_revision' || postStatus === 'draft') && reviewNote && (
              <div
                data-testid="writer-revision-note-banner"
                className="mb-6 flex items-start gap-2.5 rounded-lg border border-gray-200 border-l-[3px] border-l-red-700 bg-gray-50 px-3.5 py-2.5 text-xs text-gray-900"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700" />
                <div>
                  <span className="font-semibold">Góp ý từ Quản lý: </span>
                  <span>{reviewNote}</span>
                </div>
              </div>
            )}

            {/* Tiêu đề bài viết thẳng trên giấy (Lora Serif, không khung input thô) */}
            <textarea
              ref={titleInputRef}
              rows={1}
              data-testid="blog-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Tiêu đề bài viết..."
              style={{ fontFamily: "'Lora', Georgia, serif" }}
              className="w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-2xl font-bold leading-snug text-[#171412] placeholder:text-stone-300 focus:outline-none sm:text-[32px]"
            />

            {/* Hàng gợi ý 1 dòng gọn khi bài còn trống — tự biến mất khi bắt đầu viết */}
            {showQuickStarter && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-stone-500">
                <span>Bắt đầu nhanh:</span>
                <button
                  type="button"
                  data-testid="template-card-gift_resource"
                  onClick={() => handleApplyTemplate('gift_resource')}
                  className="font-medium text-red-800 hover:underline"
                >
                  Mẫu Tặng file 0đ
                </button>
                <span className="text-stone-300">·</span>
                <div className="relative" ref={templateMenuRef}>
                  <button
                    type="button"
                    onClick={() => setTemplateMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-0.5 font-medium text-stone-700 hover:text-stone-950 hover:underline"
                  >
                    Chọn khung mẫu
                    <ChevronDown className="h-3 w-3" />
                  </button>
                  {templateMenuOpen && (
                    <div className="absolute left-0 top-full z-40 mt-1.5 w-72 rounded-lg border border-stone-200 bg-white py-1 shadow-lg">
                      {BLOG_ARTICLE_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleApplyTemplate(tpl.id)}
                          className="block w-full px-3 py-2 text-left hover:bg-stone-50"
                        >
                          <p className="text-xs font-semibold text-stone-900">{tpl.name}</p>
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-stone-500">
                            {tpl.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <span className="text-stone-300">·</span>
                <button
                  type="button"
                  onClick={() => setFileImportOpen(true)}
                  className="font-medium text-stone-700 hover:text-stone-950 hover:underline"
                >
                  Nhập tệp .html / .docx / .zip
                </button>
                <span className="text-stone-300">·</span>
                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  className="font-medium text-stone-700 hover:text-stone-950 hover:underline"
                >
                  Mẫu câu lệnh AI
                </button>
              </div>
            )}

            {/* Trình soạn thảo tài liệu phẳng hoặc Trình soạn HTML thiết kế riêng */}
            <div className="mt-5">
              {renderMode === 'scoped_html' ? (
                <Suspense
                  fallback={
                    <div className="rounded-xl border border-stone-200 p-8 text-center text-xs text-stone-500">
                      Đang mở trình soạn thảo HTML thiết kế riêng...
                    </div>
                  }
                >
                  <LazyScopedHtmlEditorPane
                    contentHtml={contentHtml}
                    customCss={customCss}
                    layoutWidth={layoutWidth}
                    onChangeHtml={(html) => setContentHtml(html)}
                    onChangeCss={(css) => setCustomCss(css)}
                    onChangeLayoutWidth={(w) => setLayoutWidth(w)}
                    onOpenFileImport={() => setFileImportOpen(true)}
                    onOpenMediaLibrary={() => setMediaTarget('scoped')}
                    onInsertTrackingLink={() => {
                      const targetHref = window.prompt('Nhập đường dẫn muốn chèn (ví dụ: /tu-van hoặc /go/hoc-thu-fb):', '/tu-van');
                      const targetText = targetHref ? window.prompt('Chữ hiển thị trên nút/link:', 'Đăng ký tư vấn lộ trình cho bé') : '';
                      if (targetHref && targetText) {
                        setContentHtml((prev) => `${prev}\n<p><a href="${targetHref.replace(/"/g, '&quot;')}">${targetText.replace(/</g, '&lt;')}</a></p>`);
                      }
                    }}
                    onSwitchToEditorial={() => {
                      if (
                        window.confirm(
                          'Chuyển sang trình soạn thảo thường sẽ bỏ phần CSS riêng và đồng bộ chữ theo chuẩn KTN. Tiếp tục?'
                        )
                      ) {
                        setRenderMode('editorial');
                      }
                    }}
                  />
                </Suspense>
              ) : (
                <RichArticleEditor
                  variant="document"
                  valueHtml={contentHtml}
                  isDemoMode={isDemoMode}
                  stickyTopClass="lg:sticky lg:top-[56px] z-20"
                  ctaPreset={ctaPreset}
                  wordCount={analysis.wordCount}
                  readingTimeMinutes={analysis.readingTimeMinutes}
                  onChange={(html, json) => {
                    setContentHtml(html);
                    setContentJson(json);
                  }}
                />
              )}
            </div>

            {/* Mục Hỏi – Đáp cuối bài đặt dưới chân giấy, thu gọn khi trống */}
            <div className="mt-8 border-t border-stone-200 pt-5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setFaqsExpanded((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-stone-950"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      faqsExpanded ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                  Hỏi – Đáp cuối bài ({faqs.length} câu)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFaqsExpanded(true);
                    setFaqs([...faqs, { question: '', answer: '' }]);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold text-red-800 hover:bg-red-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm câu hỏi
                </button>
              </div>

              {faqsExpanded && faqs.length > 0 && (
                <div className="mt-3 space-y-3">
                  {faqs.map((faq, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-stone-500">
                          Câu #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFaqs(faqs.filter((_, i) => i !== idx))}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 hover:underline"
                        >
                          <Trash2 className="h-3 w-3" />
                          Xóa
                        </button>
                      </div>
                      <input
                        type="text"
                        value={faq.question}
                        onChange={(e) =>
                          setFaqs(
                            faqs.map((item, i) =>
                              i === idx ? { ...item, question: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Câu hỏi phụ huynh hay hỏi..."
                        className="h-9 w-full rounded-md border border-stone-300 bg-white px-2.5 text-xs font-semibold focus:border-stone-800 focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        value={faq.answer}
                        onChange={(e) =>
                          setFaqs(
                            faqs.map((item, i) =>
                              i === idx ? { ...item, answer: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Câu trả lời ngắn gọn 2–3 câu..."
                        className="w-full rounded-md border border-stone-300 bg-white p-2.5 text-xs focus:border-stone-800 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* CỘT PHẢI: NGĂN THIẾT LẬP PHẲNG 2 TAB (Cài đặt bài | Kiểm tra bài) */}
        {(sidebarOpen || mobilePane === 'settings') && (
          <aside
            className={`w-full shrink-0 border-t border-gray-200 bg-white lg:w-[340px] lg:border-l lg:border-t-0 xl:w-[360px] ${
              mobilePane === 'settings'
                ? 'block'
                : sidebarOpen
                ? 'hidden lg:block'
                : 'hidden'
            }`}
          >
            {/* 2 tab gạch chân cố định đầu ngăn (Desktop >= lg) */}
            <div className="hidden lg:grid sticky top-14 z-10 grid-cols-2 border-b border-gray-200 bg-white">
              <button
                type="button"
                data-testid="sidebar-tab-settings"
                onClick={() => setSidebarTab('settings')}
                className={`py-3 text-xs font-semibold transition-colors ${
                  sidebarTab === 'settings'
                    ? 'border-b-2 border-gray-900 text-gray-900'
                    : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                Cài đặt bài
              </button>
              <button
                type="button"
                data-testid="sidebar-tab-seo"
                onClick={() => setSidebarTab('seo')}
                className={`flex items-center justify-center gap-1.5 py-3 text-xs font-semibold transition-colors ${
                  sidebarTab === 'seo'
                    ? 'border-b-2 border-gray-900 text-gray-900'
                    : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                <span>Kiểm tra bài</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    analysis.wordCount === 0 && !title.trim()
                      ? 'bg-gray-100 text-gray-500'
                      : analysis.gradeColor === 'green'
                      ? 'bg-gray-900 text-white'
                      : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  {analysis.score}
                </span>
              </button>
            </div>

            {sidebarTab === 'settings' ? (
              <div className="divide-y divide-stone-200/80 px-5 pb-10">
                {/* 1. Ảnh bìa */}
                <div className="space-y-2.5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div>
                      <span className="block text-xs font-semibold text-stone-800">Ảnh bìa</span>
                      <span className="text-[10.5px] text-stone-500">Chuẩn đẹp: 1200 × 750 px (16:10)</span>
                    </div>
                    {coverImageUrl && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          data-testid="open-cover-crop-btn"
                          onClick={() =>
                            setCoverCropState({
                              sourceFile: null,
                              sourceUrl: resolveUploadedMediaUrl(coverImageUrl),
                            })
                          }
                          className="text-[11px] font-bold text-red-800 hover:underline"
                        >
                          Căn chỉnh / Cắt khung
                        </button>
                        <button
                          type="button"
                          onClick={() => coverFileRef.current?.click()}
                          className="text-[11px] font-semibold text-stone-700 hover:underline"
                        >
                          Đổi ảnh
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCoverImageUrl('');
                            setCoverImageAlt('');
                          }}
                          className="text-[11px] font-medium text-rose-700 hover:underline"
                        >
                          Gỡ
                        </button>
                      </div>
                    )}
                  </div>

                  <input
                    ref={coverFileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,.avif,.heic,.heif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setCoverCropState({ sourceFile: f, sourceUrl: '' });
                      }
                      e.target.value = '';
                    }}
                  />

                  {coverImageUrl ? (
                    <img
                      src={resolveUploadedMediaUrl(coverImageUrl)}
                      alt={coverImageAlt || title || 'Ảnh bìa'}
                      crossOrigin={coverImageUrl.startsWith('http') ? 'anonymous' : undefined}
                      className="aspect-[16/10] w-full rounded-lg border border-stone-200 object-cover"
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={coverUploading}
                      onClick={() => coverFileRef.current?.click()}
                      className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-stone-300 bg-white text-xs font-medium text-stone-600 hover:border-stone-400 hover:text-stone-900"
                    >
                      {coverUploading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin text-red-800" />
                          <span>Đang tải ảnh...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4 text-stone-400" />
                          <span>Chọn ảnh bìa ngang</span>
                        </>
                      )}
                    </button>
                  )}

                  <input
                    type="text"
                    value={coverImageAlt}
                    onChange={(e) => setCoverImageAlt(e.target.value)}
                    placeholder="Mô tả ảnh (VD: Cô giáo hướng dẫn bé viết)"
                    className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setMediaTarget('cover')}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-stone-500" />
                    Chọn lại từ Kho ảnh KTN
                  </button>
                  {!coverImageUrl && (
                    <input
                      type="text"
                      value={coverImageUrl}
                      onChange={(e) => setCoverImageUrl(e.target.value)}
                      placeholder="Hoặc dán link ảnh https://..."
                      className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                    />
                  )}
                </div>

                {/* 2. Chuyên mục, Từ khóa chính & Đường dẫn */}
                <div className="space-y-3 py-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-stone-800">
                      Chuyên mục
                    </label>
                    <select
                      value={category}
                      onChange={(e) => handleCategoryChange(e.target.value as KtnBlogCategoryId)}
                      className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-900 focus:border-stone-800 focus:outline-none"
                    >
                      {BLOG_CATEGORY_OPTIONS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-stone-800">
                      Từ khóa chính
                    </label>
                    <input
                      type="text"
                      value={focusKeyword}
                      onChange={(e) => setFocusKeyword(e.target.value)}
                      placeholder="VD: tiếng trung cho bé 5 tuổi"
                      className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-stone-800 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-stone-800">Đường dẫn</label>
                      {slugTouched && title && (
                        <button
                          type="button"
                          onClick={() => {
                            setSlug(slugifyVietnamese(title));
                            setSlugTouched(false);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600 hover:text-stone-900 hover:underline"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Theo tiêu đề
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => {
                        setSlug(e.target.value);
                        setSlugTouched(true);
                      }}
                      onBlur={() => setSlug((prev) => slugifyVietnamese(prev))}
                      placeholder="tu-dong-theo-tieu-de"
                      className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-stone-800 focus:outline-none"
                    />
                    {slugStatus === 'taken' && (
                      <p className="mt-1 text-[11px] text-amber-800">
                        Đường dẫn đã tồn tại — dùng:{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setSlug(suggestedSlug);
                            setSlugTouched(true);
                          }}
                          className="font-semibold underline"
                        >
                          {suggestedSlug}
                        </button>
                      </p>
                    )}
                    {slugStatus === 'ok' && (
                      <p className="mt-1 text-[11px] text-emerald-700">/blog/{slug}</p>
                    )}
                  </div>
                </div>

                {/* 3. Tóm tắt đầu bài */}
                <div className="space-y-1.5 py-4">
                  <label className="block text-xs font-semibold text-stone-800">
                    Tóm tắt đầu bài
                  </label>
                  <textarea
                    rows={3}
                    data-testid="blog-tldr-input"
                    value={tldrSummary}
                    onChange={(e) => setTldrSummary(e.target.value)}
                    placeholder="2–3 câu trả lời thẳng trọng tâm cho phụ huynh bận rộn..."
                    className="w-full rounded-lg border border-stone-300 bg-white p-2.5 text-xs leading-relaxed text-stone-900 focus:border-stone-800 focus:outline-none"
                  />
                </div>

                {/* 4. Đính kèm File tặng 0đ (công tắc bật gọn gàng) */}
                <div className="space-y-3 py-4">
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800">
                      Đính kèm file tặng 0đ
                    </span>
                    <input
                      type="checkbox"
                      checked={giftEnabled}
                      onChange={(e) => setGiftEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-stone-300 accent-red-800"
                    />
                  </label>

                  {giftEnabled && (
                    <div className="space-y-2 pt-1">
                      <SearchableEntityCombobox
                        compact
                        value=""
                        onChange={(pickedId) => {
                          const found = KTN_READY_GIFT_LIBRARY.find((g) => g.id === pickedId);
                          if (!found) return;
                          setGiftTitle(found.title);
                          setGiftUrl(found.url);
                          setGiftFormatLabel(found.formatLabel);
                          setGiftDescription(found.description);
                        }}
                        ariaLabel="Chọn tài liệu tặng 0đ từ kho KTN"
                        placeholder="Gõ tìm nhanh trong Kho 34 tài liệu KTN..."
                        options={KTN_READY_GIFT_LIBRARY.map((g) => ({
                          value: g.id,
                          label: `${g.title} (${g.formatLabel})`,
                          subLabel: g.description,
                          badge: g.formatLabel,
                          searchText: `${g.id} ${g.title} ${g.formatLabel} ${g.description}`,
                        }))}
                      />

                      <input
                        ref={giftFileRef}
                        type="file"
                        accept=".pdf,.doc,.docx,.zip,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/zip"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadGiftFile(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={giftUploading}
                        onClick={() => giftFileRef.current?.click()}
                        className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800 hover:bg-stone-50"
                      >
                        {giftUploading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-red-800" />
                        ) : (
                          <FileUp className="h-3.5 w-3.5 text-stone-500" />
                        )}
                        {giftUploading ? 'Đang tải file...' : 'Tải file PDF / Word từ máy'}
                      </button>

                      <input
                        type="text"
                        value={giftTitle}
                        onChange={(e) => setGiftTitle(e.target.value)}
                        placeholder="Tên bộ tài liệu"
                        className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={giftFormatLabel}
                        onChange={(e) => setGiftFormatLabel(e.target.value)}
                        placeholder="Định dạng (VD: PDF · Miễn phí 0đ)"
                        className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={giftUrl}
                        onChange={(e) => setGiftUrl(e.target.value)}
                        placeholder="Link tải (/book-list hoặc https://...)"
                        className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={giftDescription}
                        onChange={(e) => setGiftDescription(e.target.value)}
                        placeholder="Mô tả ngắn bên trong file..."
                        className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* 5. Tác giả, Thẻ & Lời mời tư vấn (mặc định thu gọn) */}
                <details className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-stone-800">
                    <span>Tác giả, thẻ &amp; lời mời cuối bài</span>
                    <ChevronDown className="h-3.5 w-3.5 text-stone-400 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="mt-3 space-y-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-stone-600">
                        Bút danh
                      </label>
                      <input
                        type="text"
                        value={authorDisplayName}
                        onChange={(e) => setAuthorDisplayName(e.target.value)}
                        className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-stone-600">
                        Chức danh
                      </label>
                      <input
                        type="text"
                        value={authorTitle}
                        onChange={(e) => setAuthorTitle(e.target.value)}
                        className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-stone-600">
                        Thẻ chủ đề
                      </label>
                      <input
                        type="text"
                        value={tagsInput}
                        onChange={(e) => setTagsInput(e.target.value)}
                        placeholder="tiếng trung trẻ em, YCT"
                        className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-stone-600">
                        Khối tư vấn cuối bài
                      </label>
                      <select
                        value={ctaPreset}
                        onChange={(e) => setCtaPreset(e.target.value as KtnBlogCtaPreset)}
                        className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
                      >
                        {BLOG_CTA_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </details>

                {/* 6. Hẹn giờ tự động đăng & Xuất file dự phòng */}
                <div className="space-y-3 py-4">
                  {canManageBlog && (
                    <div className="space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
                        <Clock className="h-3.5 w-3.5 text-stone-500" />
                        Hẹn giờ tự động đăng
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="datetime-local"
                          value={scheduledAt}
                          onChange={(e) => setScheduledAt(e.target.value)}
                          className="h-8 flex-1 rounded-lg border border-stone-300 bg-white px-2 text-xs text-stone-900 focus:border-stone-800 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={saveMutation.isPending || !scheduledAt}
                          onClick={() => saveMutation.mutate('scheduled')}
                          className="h-8 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-40"
                        >
                          Lên lịch
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setGuideOpen(true)}
                      className="text-xs font-medium text-stone-600 hover:text-stone-950 hover:underline"
                    >
                      Mẫu câu lệnh AI →
                    </button>
                    <button
                      type="button"
                      onClick={handleExportHtmlBackup}
                      className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-950 hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Xuất .html
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="px-5 py-4 pb-10">
                <SeoScorePanel
                  mode="seo-only"
                  postId={id}
                  isDemoMode={isDemoMode}
                  title={title}
                  seoTitle={seoTitle}
                  seoDescription={seoDescription}
                  slug={slug}
                  slugTouched={slugTouched}
                  focusKeyword={focusKeyword}
                  secondaryKeywords={secondaryKeywords}
                  canonicalUrl={canonicalUrl}
                  noindex={noindex}
                  tldrSummary={tldrSummary}
                  giftFileUrl={giftEnabled ? giftUrl : ''}
                  faqs={faqs}
                  category={category}
                  tagsInput={tagsInput}
                  authorDisplayName={authorDisplayName}
                  authorTitle={authorTitle}
                  ctaPreset={ctaPreset}
                  coverImageUrl={coverImageUrl}
                  coverImageAlt={coverImageAlt}
                  contentHtml={contentHtml}
                  onChangeSeoTitle={setSeoTitle}
                  onChangeSeoDescription={setSeoDescription}
                  onChangeSlug={(v, touched) => {
                    setSlug(v);
                    if (typeof touched === 'boolean') setSlugTouched(touched);
                  }}
                  onChangeFocusKeyword={setFocusKeyword}
                  onChangeSecondaryKeywords={setSecondaryKeywords}
                  onChangeCanonicalUrl={setCanonicalUrl}
                  onChangeNoindex={setNoindex}
                  onChangeCategory={handleCategoryChange}
                  onChangeTagsInput={setTagsInput}
                  onChangeAuthorDisplayName={setAuthorDisplayName}
                  onChangeAuthorTitle={setAuthorTitle}
                  onChangeCtaPreset={setCtaPreset}
                />
              </div>
            )}
          </aside>
        )}
      </div>

      <BlogPreviewModal
        open={previewOpen}
        title={title}
        category={category}
        tldrSummary={tldrSummary}
        giftFile={currentGiftFile}
        tags={tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)}
        coverImageUrl={coverImageUrl}
        coverImageAlt={coverImageAlt}
        authorDisplayName={authorDisplayName}
        authorTitle={authorTitle}
        contentHtml={contentHtml}
        renderMode={renderMode}
        customCss={customCss}
        layoutWidth={layoutWidth}
        faqs={faqs}
        ctaPreset={ctaPreset}
        readingTimeMinutes={analysis.readingTimeMinutes}
        onClose={() => setPreviewOpen(false)}
      />

      <WriterGuideAndPromptsDrawer
        open={guideOpen}
        initialTopic={title}
        initialKeyword={focusKeyword}
        onSyncMeta={(meta) => {
          if (meta.title) setTitle(meta.title);
          if (meta.focusKeyword) setFocusKeyword(meta.focusKeyword);
        }}
        onClose={() => setGuideOpen(false)}
      />

      {/* Hộp thoại Dán nhanh bài có sẵn */}
      {smartPasteOpen && (
        <div
          data-testid="smart-paste-modal"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Dán nhanh bài viết có sẵn"
        >
          <div className="w-full max-w-2xl space-y-3 rounded-xl border border-stone-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-stone-900">
                  Dán bài từ Word, Google Docs hoặc ChatGPT / Gemini
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  Tự động tách Tiêu đề, Từ khóa, Mô tả Google, Tóm tắt, Đề mục &amp; Hỏi – Đáp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSmartPasteOpen(false);
                  setSmartPasteHtml('');
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {smartPasteHtml && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px] font-medium text-gray-800">
                <span>Đã giữ định dạng Tiêu đề / Bảng / In đậm từ tài liệu gốc.</span>
                <button
                  type="button"
                  onClick={() => {
                    setSmartPasteRaw('');
                    setSmartPasteHtml('');
                  }}
                  className="underline"
                >
                  Xóa dán lại
                </button>
              </div>
            )}

            <textarea
              rows={11}
              data-testid="smart-paste-textarea"
              value={smartPasteRaw}
              onPaste={(e) => {
                const htmlClip = e.clipboardData?.getData('text/html') || '';
                if (htmlClip && /<(h[1-6]|table|ul|ol|strong|b)\b/i.test(htmlClip)) {
                  setSmartPasteHtml(htmlClip);
                } else {
                  setSmartPasteHtml('');
                }
              }}
              onChange={(e) => {
                setSmartPasteRaw(e.target.value);
                if (!e.target.value.trim()) setSmartPasteHtml('');
              }}
              placeholder="Dán toàn bộ bài viết vào đây..."
              className="w-full rounded-lg border border-stone-300 bg-stone-50 p-3 text-xs leading-relaxed text-stone-900 focus:border-stone-800 focus:bg-white focus:outline-none"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSmartPasteOpen(false);
                  setSmartPasteHtml('');
                }}
                className="h-9 rounded-lg border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="apply-smart-paste-btn"
                onClick={handleApplySmartPaste}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-800 px-4 text-xs font-semibold text-white hover:bg-red-900"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Điền vào bài
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hộp thoại Quản lý gửi góp ý sửa bài */}
      {revisionModalOpen && (
        <div
          data-testid="editor-revision-modal"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Góp ý chỉnh sửa"
        >
          <div className="w-full max-w-md space-y-3 rounded-xl border border-stone-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-stone-900">Góp ý để người viết chỉnh sửa</h3>
              <button
                type="button"
                onClick={() => setRevisionModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={4}
              value={revisionNoteDraft}
              onChange={(e) => setRevisionNoteDraft(e.target.value)}
              placeholder="Ghi ngắn gọn chỗ cần sửa..."
              className="w-full rounded-lg border border-stone-300 bg-stone-50 p-3 text-xs focus:border-stone-800 focus:bg-white focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevisionModalOpen(false)}
                className="h-9 rounded-lg border border-stone-300 px-3.5 text-xs font-semibold text-stone-700"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={requestRevisionMutation.isPending || !revisionNoteDraft.trim()}
                onClick={() => requestRevisionMutation.mutate(revisionNoteDraft)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {requestRevisionMutation.isPending && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Gửi góp ý
              </button>
            </div>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        {fileImportOpen && (
          <LazyBlogFileImportModal
            open={fileImportOpen}
            isEditingExisting={Boolean(id)}
            onClose={() => setFileImportOpen(false)}
            onApply={handleApplyFileImport}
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
        {mediaTarget && (
          <LazyBlogMediaLibraryModal
            open={Boolean(mediaTarget)}
            onClose={() => setMediaTarget(null)}
            onSelect={(item) => {
              if (mediaTarget === 'cover') {
                setCoverImageUrl(item.fileUrl);
                if (item.altText) setCoverImageAlt(item.altText);
              } else {
                const url = restoreRemoteUploadedMediaUrl(item.fileUrl);
                const alt = (item.altText || item.fileName || 'Hình minh họa KTN').replace(/"/g, '&quot;');
                setContentHtml((prev) => `${prev}\n<figure><img src="${url}" alt="${alt}" loading="lazy" /></figure>`);
              }
            }}
          />
        )}
        {revisionsOpen && id && (
          <LazyBlogRevisionsDrawer
            open={revisionsOpen}
            postId={id}
            onClose={() => setRevisionsOpen(false)}
            onRestored={(restored) => {
              setTitle(restored.title || '');
              setContentHtml(restored.contentHtml || '<p></p>');
              setRenderMode(restored.renderMode === 'scoped_html' ? 'scoped_html' : 'editorial');
              setCustomCss(restored.customCss || '');
              addToast({ title: 'Đã khôi phục nội dung phiên bản đã chọn!', variant: 'success' });
            }}
          />
        )}
        {coverCropState && (
          <LazyBlogCoverCropModal
            open={Boolean(coverCropState)}
            sourceFile={coverCropState.sourceFile}
            sourceUrl={coverCropState.sourceUrl}
            onCancel={() => setCoverCropState(null)}
            onApplyCropped={async (croppedFile) => {
              setCoverCropState(null);
              await handleUploadCover(croppedFile);
            }}
            onUseOriginal={async (origFile) => {
              setCoverCropState(null);
              await handleUploadCover(origFile);
            }}
          />
        )}
      </Suspense>
    </div>
  );
};

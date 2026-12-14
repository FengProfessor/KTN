import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Eye,
  FileDown,
  MessageCircle,
  BookOpenCheck,
  RefreshCw,
  ExternalLink,
  Smartphone,
  Monitor,
  Tablet,
  CheckCircle2,
  Loader2,
  Globe2,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Download,
  Copy,
  Check,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import type {
  KtnBlogAnalyticsResponse,
  KtnBlogAnalyticsSettings,
} from '@/types/ktn.types';
import { BLOG_CATEGORY_LABELS } from '../blogConstants';
import {
  buildBlogAnalyticsCsv,
  buildCampaignShareUrl,
  extractAnalyticsId,
  type ExternalAnalyticsKind,
  type ShareCampaignChannel,
} from '../analyticsHelpers';

const DEMO_ANALYTICS_DATA: KtnBlogAnalyticsResponse = {
  ok: true,
  days: '30',
  scope: 'all',
  summary: {
    totalViews: 794,
    uniqueReaders: 691,
    giftClicks: 96,
    consultClicks: 60,
    readCompletes: 516,
    completionRatePct: 65,
    avgReadSeconds: 98,
    publishedCount: 3,
  },
  dailyTrend: Array.from({ length: 14 }, (_, idx) => {
    const dt = new Date(Date.now() - (13 - idx) * 86400000).toISOString().slice(0, 10);
    const views = [24, 38, 45, 31, 52, 64, 59, 48, 72, 81, 69, 77, 63, 71][idx] || 40;
    return {
      date: dt,
      views,
      giftClicks: Math.round(views * 0.12),
      consultClicks: Math.round(views * 0.08),
    };
  }),
  sources: [
    { channel: 'google', label: 'Tìm kiếm Google / Cốc Cốc', count: 382, percent: 48 },
    { channel: 'ai_search', label: 'Trợ lý AI (ChatGPT, Gemini, Perplexity)', count: 166, percent: 21 },
    { channel: 'facebook', label: 'Facebook / Instagram', count: 143, percent: 18 },
    { channel: 'direct', label: 'Vào thẳng / Đã lưu link', count: 103, percent: 13 },
  ],
  devices: [
    { device: 'mobile', label: 'Điện thoại', count: 619, percent: 78 },
    { device: 'desktop', label: 'Máy tính', count: 159, percent: 20 },
    { device: 'tablet', label: 'Máy tính bảng', count: 16, percent: 2 },
  ],
  topPosts: [
    {
      id: 'BLOG-LOCAL-004',
      slug: 'tang-tron-bo-giao-trinh-yct-1-4-va-vo-tap-viet-chu-han',
      title: 'Tặng trọn bộ giáo trình YCT 1–4 & Vở tập viết chữ Hán cho bé (PDF miễn phí)',
      category: 'tai-lieu-mien-phi',
      hasGift: true,
      authorDisplayName: 'ThS. Vũ Thị Ngọc Huyền',
      views: 412,
      uniqueReaders: 358,
      giftClicks: 96,
      consultClicks: 27,
      readCompletes: 275,
      completionRatePct: 67,
      avgReadSeconds: 95,
    },
    {
      id: 'BLOG-LOCAL-001',
      slug: 'lo-trinh-hoc-tieng-trung-cho-be-5-6-tuoi',
      title: 'Lộ trình học tiếng Trung cho bé 5–6 tuổi: Làm quen nhẹ nhàng, yêu thích tự nhiên',
      category: 'tieng-trung-tre-em',
      hasGift: false,
      authorDisplayName: 'ThS. Vũ Thị Ngọc Huyền',
      views: 248,
      uniqueReaders: 215,
      giftClicks: 0,
      consultClicks: 19,
      readCompletes: 152,
      completionRatePct: 61,
      avgReadSeconds: 120,
    },
  ],
  publishedPosts: [
    {
      id: 'BLOG-LOCAL-004',
      slug: 'tang-tron-bo-giao-trinh-yct-1-4-va-vo-tap-viet-chu-han',
      title: 'Tặng trọn bộ giáo trình YCT 1–4 & Vở tập viết chữ Hán cho bé (PDF miễn phí)',
      category: 'tai-lieu-mien-phi',
    },
    {
      id: 'BLOG-LOCAL-001',
      slug: 'lo-trinh-hoc-tieng-trung-cho-be-5-6-tuoi',
      title: 'Lộ trình học tiếng Trung cho bé 5–6 tuổi: Làm quen nhẹ nhàng, yêu thích tự nhiên',
      category: 'tieng-trung-tre-em',
    },
  ],
};

function formatDurationVi(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Chưa có dữ liệu';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s} giây`;
  return `${m} phút ${s > 0 ? `${s} giây` : ''}`.trim();
}

function formatDayShort(isoDay: string): string {
  if (!isoDay || isoDay.length < 10) return isoDay;
  return `${isoDay.slice(8, 10)}/${isoDay.slice(5, 7)}`;
}

interface LiveCheckItem {
  label: string;
  ok: boolean;
  detail: string;
}

export const BlogAnalyticsPanel: React.FC<{ isAdmin: boolean }> = ({ isAdmin }) => {
  const queryClient = useQueryClient();
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const [days, setDays] = useState<'7' | '30' | '90' | 'all'>('30');
  const [ga4Input, setGa4Input] = useState('');
  const [adsInput, setAdsInput] = useState('');
  const [gscInput, setGscInput] = useState('');
  const [cfInput, setCfInput] = useState('');
  const [pixelInput, setPixelInput] = useState('');
  const [clarityInput, setClarityInput] = useState('');
  const [indexnowInput, setIndexnowInput] = useState('');
  const [extractedField, setExtractedField] = useState<ExternalAnalyticsKind | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  // Trạng thái công cụ Tạo link đi bài Facebook / Zalo / TikTok
  const [selectedSlug, setSelectedSlug] = useState('');
  const [shareChannel, setShareChannel] = useState<ShareCampaignChannel>('facebook');
  const [campaignNote, setCampaignNote] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Trạng thái tự kiểm tra trên trang thật
  const [verifyingLive, setVerifyingLive] = useState(false);
  const [liveChecks, setLiveChecks] = useState<LiveCheckItem[] | null>(null);

  const analyticsQuery = useQuery<KtnBlogAnalyticsResponse>({
    queryKey: ['ktn-blog-analytics', days, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return { ...DEMO_ANALYTICS_DATA, days };
      return ktnApi.getBlogAnalytics(days);
    },
    staleTime: 15_000,
    retry: false,
  });

  const settingsQuery = useQuery<{
    ok: boolean;
    settings: KtnBlogAnalyticsSettings;
    canEdit: boolean;
  }>({
    queryKey: ['ktn-blog-analytics-settings', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          canEdit: isAdmin,
          settings: {
            ga4MeasurementId: '',
            cfAnalyticsToken: '',
            googleSiteVerification: '',
            metaPixelId: '',
          },
        };
      }
      return ktnApi.getBlogAnalyticsSettings();
    },
    staleTime: 30_000,
    retry: false,
  });

  useEffect(() => {
    const s = settingsQuery.data?.settings;
    if (!s) return;
    setGa4Input(s.ga4MeasurementId || '');
    setAdsInput(s.googleAdsId || '');
    setGscInput(s.googleSiteVerification || '');
    setCfInput(s.cfAnalyticsToken || '');
    setPixelInput(s.metaPixelId || '');
    setClarityInput(s.clarityProjectId || '');
    setIndexnowInput(s.indexnowKey || '');
  }, [settingsQuery.data]);

  const data = analyticsQuery.data;
  const topPosts = data?.topPosts || [];
  const campaigns = data?.campaigns || [];
  const shortlinks = data?.shortlinks || [];
  const sharePosts = useMemo(
    () => (data?.publishedPosts && data.publishedPosts.length > 0 ? data.publishedPosts : topPosts),
    [data?.publishedPosts, topPosts]
  );

  useEffect(() => {
    if (!selectedSlug && sharePosts.length > 0) {
      setSelectedSlug(sharePosts[0].slug);
    }
  }, [selectedSlug, sharePosts]);

  const saveSettingsMutation = useMutation({
    mutationFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          settings: {
            ga4MeasurementId: ga4Input.trim(),
            googleAdsId: adsInput.trim(),
            googleSiteVerification: gscInput.trim(),
            cfAnalyticsToken: cfInput.trim(),
            metaPixelId: pixelInput.trim(),
            clarityProjectId: clarityInput.trim(),
            indexnowKey: indexnowInput.trim(),
          },
        };
      }
      return ktnApi.updateBlogAnalyticsSettings({
        ga4MeasurementId: ga4Input.trim(),
        googleAdsId: adsInput.trim(),
        googleSiteVerification: gscInput.trim(),
        cfAnalyticsToken: cfInput.trim(),
        metaPixelId: pixelInput.trim(),
        clarityProjectId: clarityInput.trim(),
        indexnowKey: indexnowInput.trim(),
      });
    },
    onSuccess: () => {
      setLiveChecks(null);
      queryClient.invalidateQueries({ queryKey: ['ktn-blog-analytics-settings'] });
      addToast({
        title: 'Đã lưu cấu hình đo lường cho trang Cẩm nang!',
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa lưu được mã đo lường.',
        variant: 'error',
      });
    },
  });

  const summary = data?.summary;
  const dailyTrend = data?.dailyTrend || [];
  const visibleDailyTrend = useMemo(() => dailyTrend.slice(-14), [dailyTrend]);
  const maxDailyViews = useMemo(
    () => Math.max(1, ...visibleDailyTrend.map((d) => d.views)),
    [visibleDailyTrend]
  );

  const shareOrigin = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.hostname.includes('khongtunhi.com')) {
      return 'https://khongtunhi.com';
    }
    return 'https://khongtunhi.com';
  }, []);

  const generatedShareUrl = useMemo(() => {
    const slugToUse = selectedSlug || sharePosts[0]?.slug || '';
    if (!slugToUse) return '';
    return buildCampaignShareUrl(shareOrigin, slugToUse, shareChannel, campaignNote);
  }, [shareOrigin, selectedSlug, sharePosts, shareChannel, campaignNote]);

  const copyTextSafely = async (key: string, value: string, toastMsg: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      addToast({ title: toastMsg, variant: 'success' });
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      addToast({ title: 'Hãy bôi đen đường dẫn và bấm Ctrl+C để sao chép.', variant: 'default' });
    }
  };

  const handleSmartIdInput = (kind: ExternalAnalyticsKind, rawVal: string) => {
    const res = extractAnalyticsId(kind, rawVal);
    if (kind === 'ga4') setGa4Input(res.value);
    if (kind === 'ads') setAdsInput(res.value);
    if (kind === 'gsc') setGscInput(res.value);
    if (kind === 'cf') setCfInput(res.value);
    if (kind === 'pixel') setPixelInput(res.value);
    if (kind === 'clarity') setClarityInput(res.value);
    if (kind === 'indexnow') setIndexnowInput(res.value);
    if (res.extracted) {
      setExtractedField(kind);
    } else if (extractedField === kind) {
      setExtractedField(null);
    }
  };

  const renderFieldStatusPill = (kind: ExternalAnalyticsKind, val: string) => {
    const trimmed = val.trim();
    if (!trimmed) {
      return (
        <span className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[10px] font-medium text-gray-500">
          Chưa gắn
        </span>
      );
    }
    const { valid } = extractAnalyticsId(kind, trimmed);
    if (valid) {
      return (
        <span className="rounded border border-gray-200 bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-800">
          Hợp lệ
        </span>
      );
    }
    return (
      <span className="rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
        Kiểm tra lại
      </span>
    );
  };

  const handleExportCsv = () => {
    const csvContent = buildBlogAnalyticsCsv(topPosts);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `thong-ke-cam-nang-ktn-${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addToast({ title: 'Đã tải xuống bảng thống kê Excel (.csv)!', variant: 'success' });
  };

  const handleVerifyLive = async () => {
    setVerifyingLive(true);
    try {
      const targetSlug = sharePosts[0]?.slug || '';
      const targetUrl = targetSlug ? `/blog/${encodeURIComponent(targetSlug)}` : '/blog';
      const resp = await fetch(targetUrl, { cache: 'no-store' });
      const html = await resp.text();
      const hasTrackUrl = targetSlug ? html.includes('/api/ktn/blog/public/track') : html.includes('/blog');
      const hasTrackSyntaxBug = html.includes('/^https?:///') || html.includes('.replace(/s+/g');
      const trackHealthy = resp.ok && hasTrackUrl && !hasTrackSyntaxBug;
      const results: LiveCheckItem[] = [
        {
          label: 'Bộ đếm nội bộ KTN',
          ok: trackHealthy,
          detail: !resp.ok
            ? 'Không tải được trang thử'
            : hasTrackSyntaxBug
            ? 'Mã đo lường trên trang công khai đang bị lỗi cú pháp — cần cập nhật bản mới'
            : hasTrackUrl
            ? 'Đang chạy sẵn sàng trên trang bài viết'
            : 'Chưa thấy mã đo lường trên trang bài viết',
        },
      ];
      const checks: Array<{ label: string; val: string; needle: (v: string) => string }> = [
        { label: 'Google Search Console', val: gscInput.trim(), needle: (v) => v },
        { label: 'Google Analytics 4', val: ga4Input.trim(), needle: (v) => `gtag/js?id=${v}` },
        { label: 'Cloudflare Analytics', val: cfInput.trim(), needle: (v) => v },
        { label: 'Facebook Pixel', val: pixelInput.trim(), needle: (v) => v },
      ];
      for (const c of checks) {
        if (!c.val) continue;
        const found = html.includes(c.needle(c.val));
        results.push({
          label: c.label,
          ok: found,
          detail: found ? 'Đã gắn lên trang thật' : 'Chưa thấy trên web — hãy bấm "Lưu cấu hình" trước',
        });
      }
      setLiveChecks(results);
    } catch {
      setLiveChecks([
        {
          label: 'Kiểm tra kết nối trang /blog',
          ok: false,
          detail: 'Không kết nối được trang thử lúc này, hãy thử lại sau vài giây.',
        },
      ]);
    } finally {
      setVerifyingLive(false);
    }
  };

  const periodOptions: Array<{ id: '7' | '30' | '90' | 'all'; label: string }> = [
    { id: '7', label: '7 ngày qua' },
    { id: '30', label: '30 ngày qua' },
    { id: '90', label: '90 ngày qua' },
    { id: 'all', label: 'Toàn thời gian' },
  ];

  const sourceColorClass = (channel: string) => {
    if (channel === 'google') return 'bg-gray-900';
    if (channel === 'ai_search') return 'bg-red-700';
    if (channel === 'facebook') return 'bg-gray-600';
    if (channel === 'zalo') return 'bg-gray-500';
    return 'bg-gray-400';
  };

  if (analyticsQuery.isLoading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-stone-200 bg-white p-10">
        <Loader2 className="h-6 w-6 animate-spin text-red-800" />
      </div>
    );
  }

  return (
    <div data-testid="blog-analytics-panel" className="space-y-4">
      {/* Thanh chọn khoảng thời gian + Tải Excel */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {periodOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDays(opt.id)}
              className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                days === opt.id
                  ? 'bg-red-700 text-white'
                  : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="export-analytics-csv-btn"
            disabled={topPosts.length === 0}
            onClick={handleExportCsv}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-stone-500" />
            Xuất Excel
          </button>

          <button
            type="button"
            aria-label="Cập nhật số liệu"
            title="Cập nhật số liệu"
            onClick={() => analyticsQuery.refetch()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${analyticsQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 4 Chỉ số cốt lõi */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-gray-500">
            <span>Lượt đọc thực</span>
            <Eye className="h-4 w-4 text-gray-400" />
          </div>
          <p data-testid="analytics-kpi-views" className="mt-2 text-2xl font-bold text-gray-900">
            {(summary?.totalViews || 0).toLocaleString('vi-VN')}
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            {(summary?.uniqueReaders || 0).toLocaleString('vi-VN')} người đọc riêng · tự lọc lượt ảo &amp; tải lại trang
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-gray-500">
            <span>Lượt tải file 0đ</span>
            <FileDown className="h-4 w-4 text-gray-400" />
          </div>
          <p data-testid="analytics-kpi-gifts" className="mt-2 text-2xl font-bold text-gray-900">
            {(summary?.giftClicks || 0).toLocaleString('vi-VN')}
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            Khách bấm mở giáo trình / vở tập viết
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-gray-500">
            <span>Bấm hỏi tư vấn</span>
            <MessageCircle className="h-4 w-4 text-gray-400" />
          </div>
          <p data-testid="analytics-kpi-consults" className="mt-2 text-2xl font-bold text-gray-900">
            {(summary?.consultClicks || 0).toLocaleString('vi-VN')}
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            Gửi kèm tên bài viết sang trang tư vấn
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-gray-500">
            <span>Đọc hết bài</span>
            <BookOpenCheck className="h-4 w-4 text-gray-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900">
            {summary?.completionRatePct || 0}%
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            Thời gian đọc TB: {formatDurationVi(summary?.avgReadSeconds || 0)}
          </p>
        </div>
      </div>

      {/* Biểu đồ ngày + Nguồn người đọc & Thiết bị */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-stone-200 bg-white p-4 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-stone-900">Lượt đọc theo ngày</h2>
            {visibleDailyTrend.length > 0 && (
              <span className="text-[11px] text-stone-500">
                {visibleDailyTrend.length <= 7 ? '7 ngày qua' : `${visibleDailyTrend.length} ngày gần nhất`}
              </span>
            )}
          </div>

          <div className="mt-4 flex h-40 items-end gap-1.5 border-b border-stone-200 pb-2">
            {visibleDailyTrend.map((pt) => {
              const barPct = Math.max(pt.views > 0 ? 10 : 3, Math.round((pt.views / maxDailyViews) * 100));
              return (
                <div
                  key={pt.date}
                  title={`${formatDayShort(pt.date)}: ${pt.views} lượt đọc, ${pt.giftClicks} tải file, ${pt.consultClicks} tư vấn`}
                  className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                >
                  <span className="text-[10px] font-semibold text-stone-600">
                    {pt.views > 0 ? pt.views : ''}
                  </span>
                  <div
                    style={{ height: `${barPct}%` }}
                    className={`w-full max-w-[24px] rounded-t transition-all ${
                      pt.views > 0 ? 'bg-red-800/85 group-hover:bg-red-900' : 'bg-stone-100'
                    }`}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex gap-1.5">
            {visibleDailyTrend.map((pt, i) => (
              <span
                key={pt.date}
                className="flex-1 text-center text-[10px] text-stone-500"
              >
                {i % 2 === 0 || visibleDailyTrend.length <= 7 ? formatDayShort(pt.date) : ''}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
          <div>
            <h2 className="text-sm font-bold text-stone-900">Người đọc đến từ đâu?</h2>
            <p className="text-[11px] text-stone-500">
              Tự phân tách Google, trợ lý AI (ChatGPT/Gemini), Facebook &amp; Zalo.
            </p>
            <div data-testid="analytics-sources-list" className="mt-3 space-y-2.5">
              {(data?.sources || []).length === 0 ? (
                <p className="text-xs text-stone-500">Chưa có lượt truy cập trong khoảng thời gian này.</p>
              ) : (
                (data?.sources || []).map((src) => (
                  <div key={src.channel} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-stone-800">{src.label}</span>
                      <span className="font-bold text-stone-900">
                        {src.count} ({src.percent}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-stone-100">
                      <div
                        style={{ width: `${Math.max(4, src.percent)}%` }}
                        className={`h-full rounded-full ${sourceColorClass(src.channel)}`}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="border-t border-stone-100 pt-3">
            <h3 className="text-xs font-bold text-stone-800">Thiết bị phụ huynh hay đọc</h3>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(data?.devices || []).slice(0, 3).map((dev) => (
                <div
                  key={dev.device}
                  className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-2"
                >
                  {dev.device === 'mobile' ? (
                    <Smartphone className="h-4 w-4 shrink-0 text-gray-500" />
                  ) : dev.device === 'tablet' ? (
                    <Tablet className="h-4 w-4 shrink-0 text-gray-500" />
                  ) : (
                    <Monitor className="h-4 w-4 shrink-0 text-gray-500" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-[11px] text-gray-500">{dev.label}</p>
                    <p className="text-xs font-bold text-gray-900">{dev.percent}%</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bảng Top bài viết thu hút nhất */}
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="border-b border-stone-200 px-4 py-3">
          <h2 className="text-sm font-bold text-stone-900">Top bài viết hút khách nhất</h2>
          <p className="text-[11px] text-stone-500">
            Ưu tiên viết thêm các chủ đề có tỷ lệ tải file 0đ và bấm tư vấn cao nhất.
          </p>
        </div>

        {topPosts.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            Chưa có bài viết nào được đọc trong giai đoạn này.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {topPosts.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 px-4 py-3 hover:bg-gray-50/70 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-700">
                      #{idx + 1}
                    </span>
                    <span>{BLOG_CATEGORY_LABELS[item.category] || item.category}</span>
                    {item.hasGift && (
                      <span className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[10px] font-medium text-gray-700">
                        Có file tặng 0đ
                      </span>
                    )}
                  </div>
                  <a
                    href={`/blog/${encodeURIComponent(item.slug)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sm font-bold text-gray-900 hover:text-red-700 hover:underline"
                  >
                    <span className="line-clamp-1">{item.title}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 text-gray-400" />
                  </a>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs sm:justify-end">
                  <span className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 font-semibold text-gray-900">
                    {item.views} lượt đọc
                  </span>
                  <span className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 font-medium text-gray-700">
                    {item.giftClicks} tải file
                  </span>
                  <span className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 font-medium text-gray-700">
                    {item.consultClicks} tư vấn
                  </span>
                  <span className="text-[11px] text-gray-500">
                    Đọc hết {item.completionRatePct}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bảng hiệu quả theo Chiến dịch & Link /go/ */}
      {(campaigns.length > 0 || shortlinks.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-bold text-stone-900">Hiệu quả theo chiến dịch (UTM)</h2>
            <p className="text-[11px] text-stone-500">
              Tổng hợp lượt đọc &amp; hỏi tư vấn theo tên đợt quảng bá đã gắn trong link.
            </p>
            {campaigns.length === 0 ? (
              <p className="mt-3 text-xs text-stone-500">Chưa có chiến dịch nào ghi nhận lượt truy cập.</p>
            ) : (
              <div className="mt-3 divide-y divide-stone-100 text-xs">
                {campaigns.slice(0, 8).map((c) => (
                  <div
                    key={`${c.campaign}::${c.utmSource || ''}::${c.utmMedium || ''}`}
                    className="flex items-center justify-between gap-2 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-stone-900 truncate">{c.campaign}</p>
                      {(c.utmSource || c.utmMedium) && (
                        <p className="text-[11px] text-stone-500 truncate">
                          {[c.utmSource, c.utmMedium].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-stone-700">
                      <span>{c.views} đọc</span>
                      <span className="text-stone-400">·</span>
                      <span>{c.shortlinkClicks} bấm /go/</span>
                      <span className="text-stone-400">·</span>
                      <span className="font-bold text-red-700">{c.consultClicks} tư vấn</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-bold text-stone-900">Link rút gọn /go/ được bấm nhiều</h2>
            <p className="text-[11px] text-stone-500">
              Theo dõi lượt bấm trực tiếp từ link chia sẻ Facebook, Zalo, TikTok &amp; CTV.
            </p>
            {shortlinks.length === 0 ? (
              <p className="mt-3 text-xs text-stone-500">Chưa có link rút gọn /go/ nào được tạo.</p>
            ) : (
              <div className="mt-3 divide-y divide-stone-100 text-xs">
                {shortlinks.slice(0, 8).map((sl) => (
                  <div key={sl.code} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-stone-900 truncate">/go/{sl.code}</p>
                      <p className="text-[11px] text-stone-500 truncate">
                        {sl.utmSource || 'trực tiếp'}
                        {sl.utmCampaign ? ` · ${sl.utmCampaign}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-stone-900">{sl.clickCount} bấm</span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyTextSafely(
                            `sl-${sl.code}`,
                            sl.shortUrl || `https://khongtunhi.com/go/${sl.code}`,
                            'Đã chép link /go/!'
                          )
                        }
                        className="rounded border border-stone-200 px-2 py-0.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
                      >
                        {copiedKey === `sl-${sl.code}` ? 'Đã chép' : 'Chép'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Công cụ Tạo link đi bài Facebook / Zalo / TikTok 1 chạm (MKT không cần tự ghép) */}
      {sharePosts.length > 0 && (
        <div
          data-testid="utm-builder-card"
          className="rounded-xl border border-stone-200 bg-white p-4"
        >
          <div className="flex flex-col gap-0.5">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-stone-900">
              <Share2 className="h-4 w-4 text-red-800" />
              Tạo link chia sẻ Facebook / Zalo / TikTok
            </h2>
            <p className="text-[11px] text-stone-500">
              Chọn bài viết và kênh sắp đăng để thống kê đếm đúng nguồn khách quay lại.
            </p>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <label className="mb-1 block text-xs font-semibold text-stone-800">
                Chọn bài viết muốn chia sẻ
              </label>
              <select
                data-testid="utm-post-select"
                value={selectedSlug || sharePosts[0]?.slug || ''}
                onChange={(e) => setSelectedSlug(e.target.value)}
                className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-stone-800 focus:outline-none"
              >
                {sharePosts.map((p) => (
                  <option key={p.id} value={p.slug}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-4">
              <label className="mb-1 block text-xs font-semibold text-stone-800">
                Đăng lên kênh nào?
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'facebook', label: 'Facebook' },
                    { id: 'zalo', label: 'Zalo' },
                    { id: 'tiktok', label: 'TikTok' },
                    { id: 'youtube', label: 'YouTube' },
                  ] as Array<{ id: ShareCampaignChannel; label: string }>
                ).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    data-testid={`utm-channel-${ch.id}`}
                    onClick={() => setShareChannel(ch.id)}
                    className={`h-9 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                      shareChannel === ch.id
                        ? 'bg-gray-900 text-white'
                        : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-stone-800">
                Tên đợt đăng (tùy chọn)
              </label>
              <input
                type="text"
                data-testid="utm-campaign-input"
                value={campaignNote}
                onChange={(e) => setCampaignNote(e.target.value)}
                placeholder="VD: Tặng file tháng 12"
                className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs focus:border-stone-800 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2.5 sm:flex-row sm:items-center sm:justify-between">
            <code
              data-testid="utm-preview-url"
              className="block min-w-0 flex-1 break-all text-[11px] text-stone-800"
            >
              {generatedShareUrl}
            </code>
            <button
              type="button"
              data-testid="copy-utm-link-btn"
              onClick={() =>
                copyTextSafely(
                  'utm',
                  generatedShareUrl,
                  'Đã sao chép link đi bài! Dán thẳng vào bài đăng Facebook/Zalo.'
                )
              }
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-red-800 px-3 text-xs font-semibold text-white hover:bg-red-900"
            >
              {copiedKey === 'utm' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'utm' ? 'Đã sao chép' : 'Sao chép link đi bài'}
            </button>
          </div>
        </div>
      )}

      {/* Kết nối Google Search Console / Google Analytics / Facebook (chỉ hiện cho Quản lý) */}
      {isAdmin && (
      <div className="rounded-xl border border-stone-200 bg-white p-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-stone-900">
              <Globe2 className="h-4 w-4 text-red-800" />
              Kết nối Google &amp; Facebook
            </h2>
            <p className="text-[11px] text-stone-500">
              Dán mã hoặc dán cả đoạn thông tin được cấp, hệ thống tự lọc gọn lại cho bạn.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-stone-800">
                Mã Google Analytics 4
              </label>
              {renderFieldStatusPill('ga4', ga4Input)}
            </div>
            <input
              type="text"
              data-testid="analytics-ga4-input"
              value={ga4Input}
              onChange={(e) => handleSmartIdInput('ga4', e.target.value)}
              placeholder="Dán mã G-XXXXXXXXXX hoặc đoạn được cấp"
              className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs focus:border-stone-800 focus:outline-none"
            />
            {extractedField === 'ga4' && (
              <p className="mt-1 text-[11px] font-medium text-emerald-700">
                Đã tự lọc lấy mã sạch: {ga4Input}
              </p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]">
              <a
                href="https://analytics.google.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-red-800 hover:underline"
              >
                Mở Google Analytics
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-stone-800">
                Mã xác minh Google Search Console
              </label>
              {renderFieldStatusPill('gsc', gscInput)}
            </div>
            <input
              type="text"
              data-testid="analytics-gsc-input"
              value={gscInput}
              onChange={(e) => handleSmartIdInput('gsc', e.target.value)}
              placeholder="Dán mã hoặc thẻ xác minh Google cấp"
              className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs focus:border-stone-800 focus:outline-none"
            />
            {extractedField === 'gsc' && (
              <p className="mt-1 text-[11px] font-medium text-emerald-700">
                Đã tự lọc lấy mã xác minh sạch.
              </p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]">
              <a
                href="https://search.google.com/search-console"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-red-800 hover:underline"
              >
                Mở Search Console
                <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() =>
                  copyTextSafely(
                    'sitemap',
                    'https://khongtunhi.com/sitemap.xml',
                    'Đã sao chép đường dẫn danh sách bài viết để gửi lên Google!'
                  )
                }
                className="inline-flex items-center gap-1 font-medium text-stone-600 hover:text-stone-900 hover:underline"
              >
                {copiedKey === 'sitemap' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'sitemap' ? 'Đã chép' : 'Sao chép đường dẫn bài viết'}
              </button>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-stone-800">
                Mã đo quảng cáo Facebook (tùy chọn)
              </label>
              {renderFieldStatusPill('pixel', pixelInput)}
            </div>
            <input
              type="text"
              data-testid="analytics-pixel-input"
              value={pixelInput}
              onChange={(e) => handleSmartIdInput('pixel', e.target.value)}
              placeholder="Dán dãy số hoặc đoạn thông tin Facebook cấp"
              className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs focus:border-stone-800 focus:outline-none"
            />
            {extractedField === 'pixel' && (
              <p className="mt-1 text-[11px] font-medium text-emerald-700">
                Đã tự lọc lấy mã Facebook sạch.
              </p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]">
              <a
                href="https://business.facebook.com/events_manager2"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-red-800 hover:underline"
              >
                Mở Trình quản lý sự kiện
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>

        <details className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
          <summary className="flex cursor-pointer items-center justify-between text-xs font-medium text-stone-600 select-none">
            <span>Cấu hình đo lường nâng cao cho toàn website khongtunhi.com (Google Ads, Clarity, Cloudflare, IndexNow)</span>
          </summary>
          <div className="mt-3 grid grid-cols-1 gap-3 pb-1 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-stone-800">Google Ads Conversion ID</label>
                {renderFieldStatusPill('ads', adsInput)}
              </div>
              <input
                type="text"
                value={adsInput}
                onChange={(e) => handleSmartIdInput('ads', e.target.value)}
                placeholder="VD: AW-18528467582"
                className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs focus:border-stone-800 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-stone-800">Microsoft Clarity Project ID</label>
                {renderFieldStatusPill('clarity', clarityInput)}
              </div>
              <input
                type="text"
                value={clarityInput}
                onChange={(e) => handleSmartIdInput('clarity', e.target.value)}
                placeholder="Mã xem bản đồ nhiệt hành vi đọc bài"
                className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs focus:border-stone-800 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-stone-800">Cloudflare Web Analytics</label>
                {renderFieldStatusPill('cf', cfInput)}
              </div>
              <input
                type="text"
                data-testid="analytics-cf-input"
                value={cfInput}
                onChange={(e) => handleSmartIdInput('cf', e.target.value)}
                placeholder="Dán mã 32 ký tự hoặc đoạn thông tin Cloudflare cấp"
                className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs focus:border-stone-800 focus:outline-none"
              />
              {extractedField === 'cf' && (
                <p className="mt-1 text-[11px] font-medium text-emerald-700">
                  Đã tự lọc lấy mã Cloudflare sạch.
                </p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-stone-800">Mã Bing / ChatGPT IndexNow Key</label>
                {renderFieldStatusPill('indexnow', indexnowInput)}
              </div>
              <input
                type="text"
                value={indexnowInput}
                onChange={(e) => handleSmartIdInput('indexnow', e.target.value)}
                placeholder="Chuỗi 8–64 ký tự để báo bài mới tức thì cho Bing & AI"
                className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs focus:border-stone-800 focus:outline-none"
              />
            </div>
          </div>
        </details>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            Tự động báo lượt đọc, tải file 0đ &amp; hỏi tư vấn sang Google / Facebook khi đã gắn mã.
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="verify-analytics-live-btn"
              disabled={verifyingLive}
              onClick={handleVerifyLive}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-60"
            >
              {verifyingLive ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-red-800" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
              )}
              Kiểm tra trên web thật
            </button>

            <button
              type="button"
              data-testid="save-analytics-settings-btn"
              disabled={saveSettingsMutation.isPending}
              onClick={() => saveSettingsMutation.mutate()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-800 px-4 text-xs font-semibold text-white hover:bg-red-900 disabled:opacity-60"
            >
              {saveSettingsMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Lưu cấu hình đo lường
            </button>
          </div>
        </div>

        {liveChecks && (
          <div
            data-testid="verify-analytics-result"
            className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 sm:grid-cols-2"
          >
            {liveChecks.map((item) => (
              <div
                key={item.label}
                className="flex items-start gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
              >
                <span
                  className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                    item.ok ? 'bg-gray-900' : 'bg-red-600'
                  }`}
                />
                <div className="min-w-0">
                  <p className="font-bold text-gray-900">{item.label}</p>
                  <p className={item.ok ? 'text-gray-700' : 'text-red-700'}>{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Hướng dẫn gập gọn từng bước dành cho team Marketing */}
        <div className="mt-3 border-t border-stone-100 pt-3">
          <button
            type="button"
            data-testid="toggle-mkt-guide-btn"
            onClick={() => setGuideOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-red-800"
          >
            <HelpCircle className="h-3.5 w-3.5 text-red-800" />
            Hướng dẫn lấy mã từng bước cho team Marketing (không cần biết kỹ thuật)
            {guideOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {guideOpen && (
            <div
              data-testid="mkt-setup-guide"
              className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-xs leading-relaxed text-gray-700 sm:grid-cols-2"
            >
              <div className="space-y-1 rounded-lg border border-stone-200/80 bg-white p-3">
                <p className="font-bold text-stone-900">1. Google Search Console (nên gắn đầu tiên · miễn phí)</p>
                <p>
                  • Bấm <strong>Mở Search Console</strong> → Thêm tài sản <strong>Tiền tố URL</strong>: <code>https://khongtunhi.com</code>.
                </p>
                <p>
                  • Chọn <strong>Thẻ xác minh trang web</strong> → dán nguyên đoạn Google cấp vào ô trên → bấm <strong>Lưu cấu hình đo lường</strong> → quay lại Google bấm <strong>Xác minh</strong>.
                </p>
                <p>
                  • Bấm <strong>Sao chép đường dẫn bài viết</strong> ngay dưới ô nhập rồi gửi vào mục <strong>Sơ đồ trang web</strong> của Google.
                </p>
              </div>

              <div className="space-y-1 rounded-lg border border-stone-200/80 bg-white p-3">
                <p className="font-bold text-stone-900">2. Google Analytics 4 (đo chi tiết hành vi &amp; phễu)</p>
                <p>
                  • Bấm <strong>Mở Google Analytics</strong> → <strong>Quản trị</strong> → <strong>Luồng dữ liệu (Web)</strong> → chọn <code>khongtunhi.com</code> → sao chép <strong>Mã đo lường</strong> <code>G-XXXXXXXXXX</code> rồi dán vào ô trên.
                </p>
                <p>
                  • Hệ thống tự gửi đủ 4 bước hành vi: <strong>vào xem bài</strong>, <strong>đọc hết 75%</strong>, <strong>bấm tải file 0đ</strong>, và <strong>bấm hỏi tư vấn</strong>.
                </p>
              </div>

              <div className="space-y-1 rounded-lg border border-stone-200/80 bg-white p-3">
                <p className="font-bold text-stone-900">3. Cloudflare Web Analytics (tùy chọn · siêu nhẹ)</p>
                <p>
                  • Vào <strong>dash.cloudflare.com</strong> → mục <strong>Web Analytics</strong> → Thêm trang <code>khongtunhi.com</code> → sao chép mã 32 ký tự hoặc dán cả đoạn được cấp vào mục tùy chọn thêm rồi bấm <strong>Lưu</strong>.
                </p>
                <p>
                  • Sau khi Lưu, bấm nút <strong>Kiểm tra trên web thật</strong> để tự xác nhận mọi mã đã chạy.
                </p>
              </div>

              <div className="space-y-1 rounded-lg border border-stone-200/80 bg-white p-3">
                <p className="font-bold text-stone-900">4. Facebook Pixel &amp; Gắn đuôi link chia sẻ</p>
                <p>
                  • Bấm <strong>Mở Trình quản lý sự kiện</strong> → <strong>Nguồn dữ liệu</strong> → sao chép dãy số hoặc đoạn được cấp dán vào ô Facebook ở trên. Hệ thống tự báo lượt xem bài, tải tài liệu và bấm hỏi tư vấn về tài khoản quảng cáo.
                </p>
                <p>
                  • Trước khi đăng bài lên Facebook / Zalo / TikTok, dùng ngay khung <strong>Tạo link chia sẻ</strong> ở trên để hệ thống đếm chuẩn từng đợt đẩy bài.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
};

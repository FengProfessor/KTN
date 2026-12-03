import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Circle, AlertTriangle, Globe, ChevronDown, Share2, Link2, Copy, Check } from 'lucide-react';
import type { KtnBlogCategoryId, KtnBlogCtaPreset, KtnBlogFaqItem, KtnBlogPost } from '@/types/ktn.types';
import { analyzeArticleSeo } from '../seoAnalyzer';
import { ktnApi, resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';

interface SeoScorePanelProps {
  mode?: 'full' | 'seo-only';
  postId?: string;
  isDemoMode?: boolean;
  title: string;
  seoTitle: string;
  seoDescription: string;
  slug: string;
  slugTouched: boolean;
  focusKeyword: string;
  secondaryKeywords?: string[];
  canonicalUrl?: string;
  noindex?: boolean;
  tldrSummary?: string;
  giftFileUrl?: string;
  faqs?: KtnBlogFaqItem[];
  category: KtnBlogCategoryId;
  tagsInput: string;
  authorDisplayName: string;
  authorTitle: string;
  ctaPreset: KtnBlogCtaPreset;
  coverImageUrl: string;
  coverImageAlt: string;
  contentHtml: string;
  onChangeSeoTitle: (v: string) => void;
  onChangeSeoDescription: (v: string) => void;
  onChangeSlug: (v: string, markTouched?: boolean) => void;
  onChangeFocusKeyword: (v: string) => void;
  onChangeSecondaryKeywords?: (kws: string[]) => void;
  onChangeCanonicalUrl?: (v: string) => void;
  onChangeNoindex?: (v: boolean) => void;
  onChangeCategory: (v: KtnBlogCategoryId) => void;
  onChangeTagsInput: (v: string) => void;
  onChangeAuthorDisplayName: (v: string) => void;
  onChangeAuthorTitle: (v: string) => void;
  onChangeCtaPreset: (v: KtnBlogCtaPreset) => void;
}

export const SeoScorePanel: React.FC<SeoScorePanelProps> = ({
  postId,
  isDemoMode,
  title,
  seoTitle,
  seoDescription,
  slug,
  focusKeyword,
  secondaryKeywords = [],
  canonicalUrl = '',
  noindex = false,
  tldrSummary,
  giftFileUrl,
  faqs,
  category,
  coverImageUrl,
  coverImageAlt,
  contentHtml,
  onChangeSeoTitle,
  onChangeSeoDescription,
  onChangeSecondaryKeywords,
  onChangeCanonicalUrl,
  onChangeNoindex,
}) => {
  const [secondaryInput, setSecondaryInput] = useState(secondaryKeywords.join(', '));
  const [suggestedPosts, setSuggestedPosts] = useState<KtnBlogPost[]>([]);
  const [copiedSlug, setCopiedSlug] = useState('');

  useEffect(() => {
    setSecondaryInput(secondaryKeywords.join(', '));
  }, [secondaryKeywords]);

  useEffect(() => {
    if (isDemoMode) return;
    ktnApi
      .listPublicBlogPosts({ limit: 30 })
      .then((res) => setSuggestedPosts(Array.isArray(res?.posts) ? res.posts : []))
      .catch(() => {});
  }, [isDemoMode]);

  const internalSuggestions = useMemo(() => {
    const kw = (focusKeyword || title || '').toLowerCase();
    return suggestedPosts
      .filter((p) => p.id !== postId && p.slug !== slug && !String(contentHtml || '').includes(`/blog/${p.slug}`))
      .sort((a, b) => {
        const aScore = (a.category === category ? 2 : 0) + (kw && a.title.toLowerCase().includes(kw.split(' ')[0] || '') ? 2 : 0);
        const bScore = (b.category === category ? 2 : 0) + (kw && b.title.toLowerCase().includes(kw.split(' ')[0] || '') ? 2 : 0);
        return bScore - aScore;
      })
      .slice(0, 4);
  }, [suggestedPosts, postId, slug, contentHtml, category, focusKeyword, title]);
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
        giftFileUrl,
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
      giftFileUrl,
      coverImageUrl,
      coverImageAlt,
      contentHtml,
      faqs,
    ]
  );

  const previewTitle = (seoTitle || title || 'Tiêu đề bài viết sẽ hiển thị tại đây').slice(0, 68);
  const previewDesc =
    (
      seoDescription ||
      'Đoạn mô tả ngắn tóm tắt nội dung bài viết giúp phụ huynh dễ bấm xem trên Google.'
    ).slice(0, 160);
  const previewSlug = slug || 'duong-dan-bai-viet';
  const isBlankDraft = analysis.wordCount === 0 && !title.trim();

  const scoreBadgeClass = isBlankDraft
    ? 'bg-gray-50 text-gray-500 border-gray-200'
    : analysis.gradeColor === 'green'
    ? 'bg-gray-900 text-white border-gray-900'
    : analysis.gradeColor === 'amber'
    ? 'bg-gray-100 text-gray-900 border-gray-300'
    : 'bg-gray-50 text-gray-700 border-gray-200';

  const progressBarClass = isBlankDraft
    ? 'bg-gray-300'
    : analysis.gradeColor === 'green'
    ? 'bg-emerald-600'
    : analysis.gradeColor === 'amber'
    ? 'bg-gray-700'
    : 'bg-gray-400';

  const pendingChecks = analysis.checks.filter((c) => !c.passed);
  const passedChecks = analysis.checks.filter((c) => c.passed);

  return (
    <div className="divide-y divide-gray-200">
      {/* 1. Xem trước khi hiện trên Google */}
      <div className="space-y-2.5 py-4 first:pt-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-800">
          <Globe className="h-3.5 w-3.5 text-gray-400" />
          Hiển thị trên Google
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-3">
          <p className="truncate text-[11px] text-gray-500">
            khongtunhi.com › blog › {previewSlug}
          </p>
          <p className="mt-0.5 line-clamp-2 text-sm font-medium text-gray-900">{previewTitle}</p>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-gray-600">{previewDesc}</p>
        </div>

        <details open={Boolean(seoTitle.trim() || seoDescription.trim())} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-[11px] font-semibold text-stone-700 hover:text-stone-950">
            <span>Tùy chỉnh dòng hiện trên Google</span>
            <ChevronDown className="h-3.5 w-3.5 text-stone-400 transition-transform group-open:rotate-180" />
          </summary>

          <div className="mt-2 space-y-2.5">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-[11px] font-semibold text-stone-700">Tiêu đề Google</label>
                <span className="text-[10px] text-stone-400">{(seoTitle || title).length}/65</span>
              </div>
              <input
                type="text"
                value={seoTitle}
                onChange={(e) => onChangeSeoTitle(e.target.value)}
                placeholder={title || 'Mặc định lấy theo tiêu đề bài'}
                className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-stone-800 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-[11px] font-semibold text-stone-700">Mô tả Google</label>
                <span className="text-[10px] text-stone-400">{seoDescription.length}/160</span>
              </div>
              <textarea
                rows={2}
                value={seoDescription}
                onChange={(e) => onChangeSeoDescription(e.target.value)}
                placeholder="120–160 ký tự tóm tắt điều hữu ích nhất..."
                className="w-full rounded-lg border border-stone-300 bg-white p-2.5 text-xs text-stone-900 focus:border-stone-800 focus:outline-none"
              />
            </div>
          </div>
        </details>
      </div>

      {/* 2. Chấm điểm & Gợi ý việc cần làm */}
      <div data-testid="seo-score-card" className="py-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-stone-800">Kiểm tra bài</p>
            <p className="text-[11px] text-stone-500">
              {isBlankDraft
                ? 'Sẽ tự chấm điểm khi bạn gõ bài'
                : `${analysis.wordCount} từ · ~${analysis.readingTimeMinutes} phút đọc`}
            </p>
          </div>
          <span
            data-testid="seo-score-value"
            className={`rounded-md border px-2 py-0.5 text-xs font-bold ${scoreBadgeClass}`}
          >
            {analysis.score}/100
          </span>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200/80">
          <div
            className={`h-full transition-all ${progressBarClass}`}
            style={{ width: `${analysis.score}%` }}
          />
        </div>

        {!isBlankDraft && (
          <p className="mt-1.5 text-[11px] font-medium text-stone-600">{analysis.gradeLabel}</p>
        )}

        {pendingChecks.length > 0 && (
          <ul className="mt-3 space-y-2">
            {pendingChecks.map((chk) => (
              <li key={chk.id} className="flex items-start gap-2 text-[11.5px]">
                <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-300" />
                <div className="min-w-0">
                  <p className="font-medium text-stone-800">{chk.label}</p>
                  {!isBlankDraft && (
                    <p className="text-[11px] text-stone-500">{chk.hint}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {passedChecks.length > 0 && (
          <details className="group mt-3 border-t border-gray-100 pt-2">
            <summary className="flex cursor-pointer list-none items-center justify-between text-[11px] font-medium text-gray-700 hover:underline">
              <span>
                Đã đạt {passedChecks.length}/{analysis.checks.length} tiêu chí
              </span>
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
            </summary>
            <ul className="mt-2 space-y-1.5">
              {passedChecks.map((chk) => (
                <li key={chk.id} className="flex items-start gap-2 text-[11px] text-gray-500">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{chk.label}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        {analysis.warnings.length > 0 && (
          <div
            data-testid="seo-warnings-box"
            className="mt-3 space-y-1.5 rounded-lg border border-gray-200 border-l-2 border-l-red-700 bg-gray-50 p-2.5"
          >
            <p className="text-[11px] font-semibold text-gray-900">
              Lưu ý trước khi gửi ({analysis.warnings.length}):
            </p>
            {analysis.warnings.map((w) => (
              <div key={w.id} className="flex items-start gap-1.5 text-[11px] text-gray-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700" />
                <div>
                  <span className="font-semibold">{w.label}: </span>
                  <span className="text-gray-600">{w.hint}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Xem trước khi chia sẻ Facebook / Zalo */}
      <div className="space-y-2 py-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-800">
          <Share2 className="h-3.5 w-3.5 text-gray-400" />
          Khi chia sẻ qua Zalo / Facebook
        </div>
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          {coverImageUrl ? (
            <img
              src={resolveUploadedMediaUrl(coverImageUrl)}
              alt={coverImageAlt || previewTitle}
              className="aspect-video w-full object-cover border-b border-gray-200"
            />
          ) : (
            <div className="flex aspect-video w-full items-center justify-center bg-gray-50 border-b border-gray-200 text-[11px] text-gray-400">
              Chưa chọn ảnh bìa ngang 16:9
            </div>
          )}
          <div className="p-2.5 bg-gray-50">
            <p className="text-[10px] uppercase tracking-wide text-gray-500">khongtunhi.com</p>
            <p className="mt-0.5 line-clamp-1 text-xs font-bold text-gray-900">{previewTitle}</p>
            <p className="mt-0.5 line-clamp-2 text-[11px] text-gray-600">{previewDesc}</p>
          </div>
        </div>
      </div>

      {/* 4. Từ khóa phụ & Cài đặt nâng cao cho Google */}
      <details className="group py-4">
        <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-gray-800">
          <span>Từ khóa phụ &amp; cài đặt nâng cao</span>
          <ChevronDown className="h-3.5 w-3.5 text-gray-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 space-y-3">
          {onChangeSecondaryKeywords && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                Từ khóa phụ (phân tách bởi dấu phẩy)
              </label>
              <input
                type="text"
                value={secondaryInput}
                onChange={(e) => setSecondaryInput(e.target.value)}
                onBlur={() =>
                  onChangeSecondaryKeywords(
                    secondaryInput
                      .split(',')
                      .map((k) => k.trim())
                      .filter(Boolean)
                  )
                }
                placeholder="VD: yct cho bé, học tiếng trung online 1-1"
                className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
              />
            </div>
          )}

          {onChangeCanonicalUrl && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                Đường dẫn gốc ưu tiên (Canonical URL, bỏ trống nếu là bài gốc)
              </label>
              <input
                type="text"
                value={canonicalUrl}
                onChange={(e) => onChangeCanonicalUrl(e.target.value)}
                placeholder="https://khongtunhi.com/blog/..."
                className="h-8 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs focus:border-stone-800 focus:outline-none"
              />
            </div>
          )}

          {onChangeNoindex && (
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-stone-700">
              <span>Ẩn khỏi kết quả tìm kiếm Google (noindex)</span>
              <input
                type="checkbox"
                checked={noindex}
                onChange={(e) => onChangeNoindex(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 accent-red-800"
              />
            </label>
          )}
        </div>
      </details>

      {/* 5. Gợi ý link bài liên quan (Internal Links) */}
      {internalSuggestions.length > 0 && (
        <div className="space-y-2 py-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-800">
            <Link2 className="h-3.5 w-3.5 text-gray-400" />
            Gợi ý chèn liên kết bài liên quan
          </div>
          <div className="space-y-1.5">
            {internalSuggestions.map((item) => {
              const relUrl = `/blog/${item.slug}`;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px]"
                >
                  <span className="truncate font-medium text-gray-800">{item.title}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(relUrl).catch(() => {});
                      setCopiedSlug(item.slug);
                      setTimeout(() => setCopiedSlug(''), 1500);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-gray-200 px-2 py-0.5 font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer"
                  >
                    {copiedSlug === item.slug ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedSlug === item.slug ? 'Đã chép' : 'Chép link'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

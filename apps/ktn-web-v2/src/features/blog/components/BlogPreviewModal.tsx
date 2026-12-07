import React, { useEffect, useMemo, useState } from 'react';
import { Monitor, Smartphone, X, Gift, Sparkles, ShieldCheck, ExternalLink } from 'lucide-react';
import type {
  KtnBlogCategoryId,
  KtnBlogCtaPreset,
  KtnBlogFaqItem,
  KtnBlogGiftFile,
  KtnBlogLayoutWidth,
  KtnBlogRenderMode,
} from '@/types/ktn.types';
import { BLOG_CATEGORY_LABELS, BLOG_CTA_OPTIONS } from '../blogConstants';
import { stripHtmlToPlainText } from '../seoAnalyzer';
import { resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
import { sanitizeClientHtml, scopeCssForPreview } from '../htmlImportUtils';
import { buildBlogImageLayoutCss } from './BlogImageExtensions';

interface BlogPreviewModalProps {
  open: boolean;
  title: string;
  category: KtnBlogCategoryId;
  tldrSummary?: string;
  giftFile?: KtnBlogGiftFile | null;
  tags?: string[];
  coverImageUrl: string;
  coverImageAlt: string;
  authorDisplayName: string;
  authorTitle: string;
  contentHtml: string;
  renderMode?: KtnBlogRenderMode;
  customCss?: string;
  layoutWidth?: KtnBlogLayoutWidth;
  faqs: KtnBlogFaqItem[];
  ctaPreset: KtnBlogCtaPreset;
  readingTimeMinutes: number;
  onClose: () => void;
}

export const BlogPreviewModal: React.FC<BlogPreviewModalProps> = ({
  open,
  title,
  category,
  tldrSummary,
  giftFile,
  tags = [],
  coverImageUrl,
  coverImageAlt,
  authorDisplayName,
  authorTitle,
  contentHtml,
  renderMode = 'editorial',
  customCss = '',
  layoutWidth = 'standard',
  faqs,
  ctaPreset,
  readingTimeMinutes,
  onClose,
}) => {
  const [viewport, setViewport] = useState<'mobile' | 'desktop'>('mobile');
  const [safeContentHtml, setSafeContentHtml] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    sanitizeClientHtml(contentHtml || '', renderMode)
      .then((clean) => {
        if (!cancelled) setSafeContentHtml(clean);
      })
      .catch(() => {
        if (!cancelled) setSafeContentHtml('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, contentHtml, renderMode]);

  const scopedCss = useMemo(
    () => (renderMode === 'scoped_html' ? scopeCssForPreview(customCss) : ''),
    [renderMode, customCss]
  );

  const tocItems = useMemo(() => {
    const items: Array<{ level: number; text: string }> = [];
    const re = /<(h2|h3)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let match: RegExpExecArray | null;
    while ((match = re.exec(contentHtml || '')) !== null) {
      const txt = stripHtmlToPlainText(match[2]).trim();
      if (txt) {
        items.push({ level: match[1].toLowerCase() === 'h3' ? 3 : 2, text: txt });
      }
    }
    return items.slice(0, 12);
  }, [contentHtml]);

  if (!open) return null;

  const isK12 = category === 'gia-su-k12' || ctaPreset === 'k12_tutor';
  const ctaMeta = BLOG_CTA_OPTIONS.find((c) => c.id === ctaPreset);
  const validFaqs = faqs.filter((f) => f.question.trim() && f.answer.trim());
  const cleanTags = tags.map((t) => t.trim()).filter(Boolean);
  const hasGift = Boolean(giftFile && giftFile.url && giftFile.url.trim());

  return (
    <div
      data-testid="blog-preview-modal"
      className="fixed inset-0 z-[110] flex flex-col bg-stone-900/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Xem trước bài viết"
    >
      <style>{`
        .ktn-preview-prose h2 { font-size: 1.25rem; font-weight: 800; margin: 1.15rem 0 0.5rem; color: #171412; line-height: 1.35; }
        .ktn-preview-prose h3 { font-size: 1.05rem; font-weight: 700; margin: 0.9rem 0 0.4rem; color: #292524; }
        .ktn-preview-prose p { margin: 0 0 0.75rem; line-height: 1.72; color: #292524; }
        .ktn-preview-prose ul { list-style: disc; padding-left: 1.35rem; margin: 0 0 0.8rem; }
        .ktn-preview-prose ol { list-style: decimal; padding-left: 1.35rem; margin: 0 0 0.8rem; }
        .ktn-preview-prose li { margin: 0.25rem 0; }
        .ktn-preview-prose blockquote { border-left: 3px solid #d1d5db; background: #f9fafb; padding: 0.75rem 1rem; border-radius: 0 0.65rem 0.65rem 0; margin: 0.9rem 0; font-style: italic; }
        .ktn-preview-prose hr { border: 0; border-top: 1px solid #e5e7eb; margin: 1.1rem 0; }
        .ktn-preview-prose a { color: #b91c1c; font-weight: 700; text-decoration: underline; }
        .ktn-preview-prose img { max-width: 100%; height: auto; border-radius: 0.85rem; margin: 0.85rem auto; display: block; border: 1px solid #e5e7eb; }
        .ktn-preview-prose table { width: 100%; border-collapse: collapse; margin: 0.9rem 0; font-size: 0.84rem; display: block; overflow-x: auto; }
        .ktn-preview-prose th { background: #f9fafb; color: #111827; padding: 0.5rem 0.65rem; border: 1px solid #e5e7eb; text-align: left; white-space: nowrap; font-weight: 600; }
        .ktn-preview-prose td { padding: 0.5rem 0.65rem; border: 1px solid #e5e7eb; min-width: 110px; }
        .ktn-preview-prose .ktn-callout { margin: 0.9rem 0; padding: 0.85rem 1rem; border-radius: 0.75rem; border: 1px solid #e5e7eb; border-left: 3px solid #111827; background: #f9fafb; }
        .ktn-preview-prose .ktn-callout-expert { border-color: #e5e7eb; border-left: 3px solid #b91c1c; background: #f9fafb; }
        .ktn-preview-prose .ktn-inline-cta { margin: 0.95rem 0; padding: 0.85rem 1rem; border-radius: 0.75rem; border: 1px solid #e5e7eb; border-left: 3px solid #b91c1c; background: #f9fafb; }
        .ktn-preview-prose iframe { width: 100%; aspect-ratio: 16/9; border-radius: 0.85rem; border: 0; margin: 0.9rem 0; }
        ${buildBlogImageLayoutCss('.ktn-preview-prose', '.ktn-preview-mobile .ktn-preview-prose')}
      `}</style>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-700 bg-stone-900 px-4 py-2.5 text-white">
        <p className="text-xs font-extrabold">Xem trước đúng giao diện người đọc trên web KTN</p>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl bg-stone-800 p-1">
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                viewport === 'mobile' ? 'bg-red-700 text-white' : 'text-stone-300'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Điện thoại
            </button>
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                viewport === 'desktop' ? 'bg-red-700 text-white' : 'text-stone-300'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              Máy tính
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-stone-800 text-stone-200 hover:bg-stone-700"
            aria-label="Đóng xem trước"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 sm:p-5">
        <div
          className={`mx-auto rounded-2xl border border-gray-200 bg-white p-4 shadow-xl transition-all sm:p-7 ${
            viewport === 'mobile' ? 'ktn-preview-mobile max-w-[390px]' : 'max-w-[820px]'
          }`}
        >
          <span className="inline-flex rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-[11px] font-semibold text-gray-700">
            {BLOG_CATEGORY_LABELS[category] || 'Cẩm nang'}
          </span>

          <h1 className="mt-2.5 text-xl font-extrabold leading-snug text-gray-900 sm:text-2xl">
            {title || 'Tiêu đề bài viết'}
          </h1>

          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-y border-gray-200 py-2 text-xs text-gray-600">
            <span>
              Tác giả: <strong className="text-gray-900">{authorDisplayName || 'Ban biên tập KTN'}</strong>
              {authorTitle ? ` (${authorTitle})` : ''}
            </span>
            <span>· {readingTimeMinutes} phút đọc</span>
          </div>

          {coverImageUrl && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-gray-200 bg-white">
              <img
                src={resolveUploadedMediaUrl(coverImageUrl)}
                alt={coverImageAlt || title}
                className="max-h-72 w-full object-cover"
              />
            </div>
          )}

          {/* Tóm tắt nhanh (Answer-First GEO) */}
          {tldrSummary && tldrSummary.trim() && (
            <div
              data-testid="preview-tldr-box"
              className="mt-4 rounded-xl border border-gray-200 border-l-[3px] border-l-gray-900 bg-gray-50 p-3.5 text-xs leading-relaxed text-gray-800"
            >
              <p className="mb-1 inline-flex items-center gap-1.5 font-bold text-gray-900">
                <Sparkles className="h-3.5 w-3.5 text-gray-600" />
                Tóm tắt nhanh cho ba mẹ bận rộn
              </p>
              <p>{tldrSummary.trim()}</p>
            </div>
          )}

          {/* Hộp Tặng File / Tài liệu 0đ */}
          {hasGift && giftFile && (
            <div
              data-testid="preview-gift-box"
              className="mt-4 rounded-xl border border-gray-200 border-l-[3px] border-l-red-700 bg-gray-50 p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-gray-700">
                  <Gift className="h-3 w-3 text-red-700" />
                  {giftFile.formatLabel || 'PDF · Miễn phí 0đ'}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-extrabold text-gray-900">
                {giftFile.title || 'Bộ tài liệu học tập miễn phí'}
              </p>
              {giftFile.description && (
                <p className="mt-1 text-xs leading-relaxed text-gray-600">
                  {giftFile.description}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-red-700 px-3.5 text-xs font-bold text-white">
                  {giftFile.buttonLabel || 'Mở & Tải bộ tài liệu miễn phí'}
                  <ExternalLink className="h-3.5 w-3.5" />
                </span>
                <span className="inline-flex min-h-[36px] items-center rounded-xl border border-gray-200 bg-white px-3 text-xs font-bold text-gray-800">
                  Nhắn cô hướng dẫn cách dùng 0đ
                </span>
              </div>
            </div>
          )}

          {/* Mục lục tự động */}
          {tocItems.length >= 2 && (
            <div
              data-testid="preview-toc-box"
              className="mt-4 rounded-xl border border-gray-200 bg-white p-3.5"
            >
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500">
                Nội dung chính trong bài ({tocItems.length} mục)
              </p>
              <ul className="mt-2 space-y-1 text-xs text-gray-700">
                {tocItems.map((item, idx) => (
                  <li
                    key={idx}
                    className={item.level === 3 ? 'pl-4 text-gray-600' : 'font-semibold'}
                  >
                    • {item.text}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {renderMode === 'scoped_html' ? (
            <>
              {scopedCss && <style>{scopedCss}</style>}
              <div
                className={`ktn-scoped-article mt-4 rounded-xl border border-gray-200 bg-white p-4 text-sm sm:p-5 overflow-x-auto ${
                  layoutWidth === 'wide' ? 'mx-auto w-full' : ''
                }`}
                dangerouslySetInnerHTML={{
                  __html: safeContentHtml || '<p>Chưa có nội dung bài viết.</p>',
                }}
              />
            </>
          ) : (
            <div
              className="ktn-preview-prose mt-4 rounded-xl border border-gray-200 bg-white p-4 text-sm sm:p-5"
              dangerouslySetInnerHTML={{
                __html: safeContentHtml || '<p>Chưa có nội dung bài viết.</p>',
              }}
            />
          )}

          {validFaqs.length > 0 && (
            <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4">
              <h2 className="text-sm font-extrabold text-gray-900">Câu hỏi thường gặp</h2>
              <div className="mt-2.5 space-y-2.5">
                {validFaqs.map((f, i) => (
                  <div key={i} className="border-t border-gray-100 pt-2.5 first:border-t-0 first:pt-0">
                    <p className="text-xs font-bold text-gray-900">{f.question}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-gray-600">{f.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Hộp Kiểm duyệt học thuật (E-E-A-T) */}
          <div
            data-testid="preview-eeat-box"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-gray-200 bg-white p-3.5 text-xs text-gray-800"
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
            <div>
              <p className="font-bold text-gray-900">Nội dung đã được kiểm duyệt chuyên môn</p>
              <p className="mt-0.5 leading-relaxed text-gray-600">
                Biên soạn &amp; thẩm định bởi Đội ngũ Học thuật Học Viện Khổng Tử Nhí (7B Ao Sen, Hà Đông, Hà Nội · Hotline/Zalo: 098 897 46 85).
              </p>
            </div>
          </div>

          {cleanTags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {cleanTags.map((tag, i) => (
                <span
                  key={i}
                  className="rounded-full border border-gray-200 bg-gray-50 px-2.5 py-0.5 text-[11px] font-medium text-gray-600"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {ctaPreset !== 'none' && ctaMeta && (
            <div className="mt-4 rounded-xl border border-gray-200 border-l-[3px] border-l-red-700 bg-gray-50 p-4">
              <p className="text-sm font-extrabold text-gray-900">
                {ctaMeta.previewHeadline || ctaMeta.label}
              </p>
              <p className="mt-1 text-xs text-gray-600">{ctaMeta.summary}</p>
              {ctaMeta.previewButtonLabel && (
                <span className="mt-3 inline-flex min-h-[36px] items-center rounded-xl bg-red-700 px-4 text-xs font-bold text-white">
                  {ctaMeta.previewButtonLabel} →
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

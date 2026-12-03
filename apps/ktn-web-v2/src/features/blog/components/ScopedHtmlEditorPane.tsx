import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Link2,
  Monitor,
  RefreshCw,
  Smartphone,
  Upload,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type { KtnBlogLayoutWidth } from '@/types/ktn.types';
import { sanitizeClientHtml, scopeCssForPreview } from '../htmlImportUtils';

interface ScopedHtmlEditorPaneProps {
  contentHtml: string;
  customCss: string;
  layoutWidth: KtnBlogLayoutWidth;
  onChangeHtml: (html: string) => void;
  onChangeCss: (css: string) => void;
  onChangeLayoutWidth: (w: KtnBlogLayoutWidth) => void;
  onOpenFileImport: () => void;
  onOpenMediaLibrary: () => void;
  onInsertTrackingLink: () => void;
  onSwitchToEditorial: () => void;
}

export const ScopedHtmlEditorPane: React.FC<ScopedHtmlEditorPaneProps> = ({
  contentHtml,
  customCss,
  layoutWidth,
  onChangeHtml,
  onChangeCss,
  onChangeLayoutWidth,
  onOpenFileImport,
  onOpenMediaLibrary,
  onInsertTrackingLink,
  onSwitchToEditorial,
}) => {
  const [codeTab, setCodeTab] = useState<'html' | 'css'>('html');
  const [previewWidth, setPreviewWidth] = useState<'mobile' | 'desktop'>('mobile');
  const [sanitizedHtml, setSanitizedHtml] = useState('');
  const [overflowPx, setOverflowPx] = useState(0);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    sanitizeClientHtml(contentHtml || '', 'scoped_html')
      .then((clean) => {
        if (!cancelled) setSanitizedHtml(clean);
      })
      .catch(() => {
        if (!cancelled) setSanitizedHtml('');
      });
    return () => {
      cancelled = true;
    };
  }, [contentHtml]);

  const scopedCss = useMemo(() => scopeCssForPreview(customCss || ''), [customCss]);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      const diff = Math.max(0, el.scrollWidth - el.clientWidth);
      setOverflowPx(diff);
    });
    return () => cancelAnimationFrame(raf);
  }, [sanitizedHtml, scopedCss, previewWidth]);

  return (
    <div
      data-testid="scoped-html-editor-pane"
      className="rounded-xl border border-stone-200 bg-white overflow-hidden"
    >
      {/* Thanh công cụ thao tác nhanh cho bài HTML thiết kế riêng */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-stone-50 border-b border-stone-200">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenFileImport}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-semibold text-stone-800 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Nhập lại file .html
          </button>
          <button
            type="button"
            onClick={onOpenMediaLibrary}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-semibold text-stone-800 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Chèn ảnh từ Kho
          </button>
          <button
            type="button"
            onClick={onInsertTrackingLink}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-semibold text-stone-800 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            Chèn link /go/
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-stone-200 bg-white p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => onChangeLayoutWidth('standard')}
              className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                layoutWidth === 'standard' ? 'bg-stone-900 text-white' : 'text-stone-600'
              }`}
            >
              Khung 780px
            </button>
            <button
              type="button"
              onClick={() => onChangeLayoutWidth('wide')}
              className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                layoutWidth === 'wide' ? 'bg-stone-900 text-white' : 'text-stone-600'
              }`}
            >
              Mở rộng 1040px
            </button>
          </div>
          <button
            type="button"
            onClick={onSwitchToEditorial}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-[11px] font-semibold text-stone-600 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Đổi sang trình soạn thảo thường
          </button>
        </div>
      </div>

      {/* Chia đôi: Soạn mã HTML/CSS bên trái, Xem trước trực quan bên phải */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-stone-200">
        <div className="flex flex-col min-h-[380px]">
          <div className="flex items-center justify-between px-3 py-2 border-b border-stone-200 bg-white">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCodeTab('html')}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  codeTab === 'html'
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                Nội dung HTML
              </button>
              <button
                type="button"
                onClick={() => setCodeTab('css')}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  codeTab === 'css'
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                Giao diện riêng (CSS)
              </button>
            </div>
            <span className="text-[11px] text-stone-500">Tự đóng gói không ảnh hưởng trang chủ</span>
          </div>

          {codeTab === 'html' ? (
            <textarea
              value={contentHtml}
              onChange={(e) => onChangeHtml(e.target.value)}
              spellCheck={false}
              placeholder="Dán nội dung HTML bài viết tại đây..."
              className="flex-1 w-full min-h-[340px] p-3 font-mono text-xs leading-relaxed text-stone-900 bg-white focus:outline-none resize-y"
            />
          ) : (
            <textarea
              value={customCss}
              onChange={(e) => onChangeCss(e.target.value)}
              spellCheck={false}
              placeholder="Dán phần CSS trong thẻ <style> (nếu có)..."
              className="flex-1 w-full min-h-[340px] p-3 font-mono text-xs leading-relaxed text-stone-900 bg-white focus:outline-none resize-y"
            />
          )}
        </div>

        {/* Xem trước sống */}
        <div className="flex flex-col bg-stone-50 min-h-[380px]">
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-stone-200 bg-white">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewWidth('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  previewWidth === 'mobile'
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                390px
              </button>
              <button
                type="button"
                onClick={() => setPreviewWidth('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  previewWidth === 'desktop'
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Monitor className="w-3 h-3" />
                820px
              </button>
            </div>

            {overflowPx > 2 ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                <AlertTriangle className="w-3.5 h-3.5" />
                Tràn khung ngang +{overflowPx}px
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-600">
                <CheckCircle2 className="w-3.5 h-3.5 text-stone-900" />
                Vừa khung hiển thị
              </span>
            )}
          </div>

          <div className="flex-1 overflow-auto p-3 flex justify-center">
            {scopedCss && <style>{scopedCss}</style>}
            <div
              ref={previewContainerRef}
              style={{ maxWidth: previewWidth === 'mobile' ? '390px' : '100%' }}
              className="w-full bg-white border border-stone-200 rounded-xl p-4 overflow-x-auto"
            >
              <div
                className="ktn-scoped-article"
                dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

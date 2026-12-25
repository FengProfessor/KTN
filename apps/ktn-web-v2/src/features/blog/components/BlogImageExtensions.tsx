import React, { useRef } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import {
  NodeViewWrapper,
  NodeViewContent,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { ArrowLeftRight, FolderOpen, Upload } from 'lucide-react';
import { resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';

export type KtnImageLayout = 'center' | 'left' | 'right' | 'wrap-left' | 'wrap-right';
export type KtnMediaTextPosition = 'left' | 'right';
export type KtnMediaTextRatio = '35' | '50' | '60';

const IMAGE_WIDTH_STEPS = [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100];

export function snapImageWidthPct(raw: unknown): number {
  const n = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n)) return 100;
  const clamped = Math.min(100, Math.max(20, n));
  return Math.min(100, Math.max(20, Math.round(clamped / 5) * 5));
}

export function normalizeImageLayout(raw: unknown): KtnImageLayout {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'left' || s === 'right' || s === 'wrap-left' || s === 'wrap-right') {
    return s;
  }
  return 'center';
}

export function normalizeMediaTextRatio(raw: unknown): KtnMediaTextRatio {
  const s = String(raw ?? '').trim();
  if (s === '35' || s === '60') return s;
  return '50';
}

export function resolveImageLayoutAttrs(
  nextLayout: KtnImageLayout,
  currentWidthPct: number
): { layout: KtnImageLayout; widthPct?: number } {
  const pct = snapImageWidthPct(currentWidthPct);
  if ((nextLayout === 'wrap-left' || nextLayout === 'wrap-right') && pct > 65) {
    return { layout: nextLayout, widthPct: 50 };
  }
  if ((nextLayout === 'left' || nextLayout === 'right') && pct >= 85) {
    return { layout: nextLayout, widthPct: 60 };
  }
  return { layout: nextLayout };
}

export function buildBlogImageLayoutCss(
  proseSelector: string,
  mobileScopeSelector?: string
): string {
  const widthRules = IMAGE_WIDTH_STEPS.map(
    (pct) =>
      `${proseSelector} img[data-ktn-width="${pct}"], ${proseSelector} div[data-ktn-img-wrapper][data-ktn-width="${pct}"] { width: ${pct}%; }`
  ).join('\n');

  const mobileRules = `
    ${proseSelector} img[data-ktn-layout="wrap-left"],
    ${proseSelector} img.ktn-img-wrap-left,
    ${proseSelector} img[data-ktn-layout="wrap-right"],
    ${proseSelector} img.ktn-img-wrap-right,
    ${proseSelector} div[data-ktn-img-wrapper][data-ktn-layout="wrap-left"],
    ${proseSelector} div[data-ktn-img-wrapper][data-ktn-layout="wrap-right"] {
      float: none;
      width: 100%;
      max-width: 100%;
      margin: 14px auto;
    }
    ${proseSelector} .ktn-media-text,
    ${proseSelector} .ktn-media-text-left.ktn-media-ratio-35,
    ${proseSelector} .ktn-media-text-right.ktn-media-ratio-35,
    ${proseSelector} .ktn-media-text-left.ktn-media-ratio-60,
    ${proseSelector} .ktn-media-text-right.ktn-media-ratio-60 {
      grid-template-columns: 1fr;
      gap: 14px;
    }
    ${proseSelector} .ktn-media-text-right .ktn-media-text-media,
    ${proseSelector} .ktn-media-text-right .ktn-media-text-body {
      order: 0;
    }
  `;

  const scopedMobileRules = mobileScopeSelector
    ? `
      ${mobileScopeSelector} img[data-ktn-layout="wrap-left"],
      ${mobileScopeSelector} img.ktn-img-wrap-left,
      ${mobileScopeSelector} img[data-ktn-layout="wrap-right"],
      ${mobileScopeSelector} img.ktn-img-wrap-right {
        float: none;
        width: 100%;
        max-width: 100%;
        margin: 14px auto;
      }
      ${mobileScopeSelector} .ktn-media-text,
      ${mobileScopeSelector} .ktn-media-text-left.ktn-media-ratio-35,
      ${mobileScopeSelector} .ktn-media-text-right.ktn-media-ratio-35,
      ${mobileScopeSelector} .ktn-media-text-left.ktn-media-ratio-60,
      ${mobileScopeSelector} .ktn-media-text-right.ktn-media-ratio-60 {
        grid-template-columns: 1fr;
        gap: 14px;
      }
      ${mobileScopeSelector} .ktn-media-text-right .ktn-media-text-media,
      ${mobileScopeSelector} .ktn-media-text-right .ktn-media-text-body {
        order: 0;
      }
    `
    : '';

  return `
    ${proseSelector}::after { content: ""; display: table; clear: both; }
    ${widthRules}
    ${proseSelector} div[data-ktn-img-wrapper] { position: relative; max-width: 100%; }
    ${proseSelector} img[data-ktn-layout="center"],
    ${proseSelector} img.ktn-img-center,
    ${proseSelector} div[data-ktn-img-wrapper][data-ktn-layout="center"] {
      display: block;
      margin: 14px auto;
      float: none;
    }
    ${proseSelector} img[data-ktn-layout="left"],
    ${proseSelector} img.ktn-img-left,
    ${proseSelector} div[data-ktn-img-wrapper][data-ktn-layout="left"] {
      display: block;
      margin: 14px auto 14px 0;
      margin-left: 0;
      margin-right: auto;
      float: none;
    }
    ${proseSelector} img[data-ktn-layout="right"],
    ${proseSelector} img.ktn-img-right,
    ${proseSelector} div[data-ktn-img-wrapper][data-ktn-layout="right"] {
      display: block;
      margin: 14px 0 14px auto;
      margin-left: auto;
      margin-right: 0;
      float: none;
    }
    ${proseSelector} img[data-ktn-layout="wrap-left"],
    ${proseSelector} img.ktn-img-wrap-left,
    ${proseSelector} div[data-ktn-img-wrapper][data-ktn-layout="wrap-left"] {
      float: left;
      margin: 6px 20px 14px 0;
      max-width: 65%;
    }
    ${proseSelector} img[data-ktn-layout="wrap-right"],
    ${proseSelector} img.ktn-img-wrap-right,
    ${proseSelector} div[data-ktn-img-wrapper][data-ktn-layout="wrap-right"] {
      float: right;
      margin: 6px 0 14px 20px;
      max-width: 65%;
    }
    ${proseSelector} div[data-ktn-img-wrapper] img {
      width: 100%;
      max-width: 100%;
      height: auto;
      margin: 0;
      float: none;
      display: block;
    }
    ${proseSelector} h2,
    ${proseSelector} h3,
    ${proseSelector} h4,
    ${proseSelector} hr,
    ${proseSelector} blockquote,
    ${proseSelector} table,
    ${proseSelector} .tableWrapper,
    ${proseSelector} .ktn-table-wrap,
    ${proseSelector} .ktn-callout,
    ${proseSelector} .ktn-inline-cta,
    ${proseSelector} .ktn-media-text,
    ${proseSelector} iframe,
    ${proseSelector} details {
      clear: both;
    }
    ${proseSelector} .ktn-media-text {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 20px;
      align-items: center;
      margin: 22px 0;
    }
    ${proseSelector} .ktn-media-text-left.ktn-media-ratio-35 { grid-template-columns: minmax(0, 35fr) minmax(0, 65fr); }
    ${proseSelector} .ktn-media-text-right.ktn-media-ratio-35 { grid-template-columns: minmax(0, 65fr) minmax(0, 35fr); }
    ${proseSelector} .ktn-media-text-left.ktn-media-ratio-60 { grid-template-columns: minmax(0, 60fr) minmax(0, 40fr); }
    ${proseSelector} .ktn-media-text-right.ktn-media-ratio-60 { grid-template-columns: minmax(0, 40fr) minmax(0, 60fr); }
    ${proseSelector} .ktn-media-text-right .ktn-media-text-media { order: 2; }
    ${proseSelector} .ktn-media-text-right .ktn-media-text-body { order: 1; }
    ${proseSelector} .ktn-media-text-media img {
      width: 100%;
      max-width: 100%;
      height: auto;
      margin: 0;
      border-radius: 0.75rem;
      display: block;
      object-fit: cover;
      border: 1px solid #e5e7eb;
    }
    ${proseSelector} .ktn-media-text-body > :first-child { margin-top: 0; }
    ${proseSelector} .ktn-media-text-body > :last-child { margin-bottom: 0; }
    @media (max-width: 640px) {
      ${mobileRules}
    }
    ${scopedMobileRules}
  `;
}

const KtnImageNodeView: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  selected,
  updateAttributes,
}) => {
  const src = String(node.attrs.src || '');
  const alt = String(node.attrs.alt || '');
  const widthPct = snapImageWidthPct(node.attrs.widthPct);
  const layout = normalizeImageLayout(node.attrs.layout);
  const displaySrc = resolveUploadedMediaUrl(src);

  const selectThisImage = () => {
    if (typeof getPos === 'function') {
      const pos = getPos();
      if (typeof pos === 'number') {
        editor.commands.setNodeSelection(pos);
      }
    }
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    selectThisImage();

    const startX = e.clientX;
    const startPct = widthPct;
    const proseEl = e.currentTarget.closest('.ProseMirror') as HTMLElement | null;
    const containerWidth = Math.max(240, proseEl?.getBoundingClientRect().width || 680);
    const direction = layout === 'right' || layout === 'wrap-right' ? -1 : 1;
    const maxAllowedPct = layout === 'wrap-left' || layout === 'wrap-right' ? 65 : 100;
    let lastSnapped = startPct;

    const onMove = (moveEv: PointerEvent) => {
      const deltaPct = (((moveEv.clientX - startX) * direction) / containerWidth) * 100;
      const rawNext = Math.min(maxAllowedPct, Math.max(20, startPct + deltaPct));
      const snapped = Math.min(maxAllowedPct, snapImageWidthPct(rawNext));
      if (snapped !== lastSnapped) {
        lastSnapped = snapped;
        updateAttributes({ widthPct: snapped });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const applyFloatingLayout = (nextLayout: KtnImageLayout) => {
    updateAttributes(resolveImageLayoutAttrs(nextLayout, widthPct));
  };

  const applyFloatingWidth = (pct: number) => {
    if (pct > 65 && (layout === 'wrap-left' || layout === 'wrap-right')) {
      updateAttributes({ layout: 'center', widthPct: pct });
    } else {
      updateAttributes({ widthPct: pct });
    }
  };

  const handleWrapperMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    selectThisImage();
  };

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      data-testid="ktn-image-node-view"
      onMouseDown={handleWrapperMouseDown}
      onClick={selectThisImage}
      className={`group relative block w-full select-none rounded-xl transition ${
        selected ? 'ring-2 ring-red-800 ring-offset-2' : ''
      }`}
    >
      <img
        src={displaySrc}
        alt={alt}
        draggable={false}
        className="block w-full h-auto rounded-xl border border-stone-200 cursor-pointer"
      />
      {selected && (
        <>
          <div
            data-testid="image-floating-bar"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => e.stopPropagation()}
            className="absolute -top-9 left-1/2 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-stone-200 bg-white/95 px-1.5 py-1 text-[10.5px] font-semibold text-stone-700 shadow-md backdrop-blur-xs whitespace-nowrap"
          >
            {(
              [
                { id: 'left', label: 'Trái' },
                { id: 'center', label: 'Giữa' },
                { id: 'right', label: 'Phải' },
                { id: 'wrap-left', label: 'Ôm phải' },
                { id: 'wrap-right', label: 'Ôm trái' },
              ] as Array<{ id: KtnImageLayout; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`float-img-${opt.id}`}
                onClick={() => applyFloatingLayout(opt.id)}
                className={`rounded px-1.5 py-0.5 transition-colors ${
                  layout === opt.id
                    ? 'bg-stone-900 text-white'
                    : 'hover:bg-stone-100 text-stone-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <span className="mx-0.5 h-3.5 w-px bg-stone-200" />
            {[50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                data-testid={`float-img-size-${pct}`}
                onClick={() => applyFloatingWidth(pct)}
                className={`rounded px-1.5 py-0.5 transition-colors ${
                  widthPct === pct
                    ? 'bg-red-800 text-white'
                    : 'hover:bg-stone-100 text-stone-700'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
          <span className="pointer-events-none absolute right-2 top-2 rounded-md bg-stone-900/80 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
            {widthPct}%
          </span>
          <button
            type="button"
            data-testid="image-resize-handle"
            onPointerDown={handleResizePointerDown}
            title="Kéo ngang để phóng to / thu nhỏ ảnh"
            aria-label="Kéo đổi kích thước ảnh"
            className="absolute -bottom-1.5 -right-1.5 flex h-5 w-5 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-red-800 text-white shadow-md hover:scale-110"
          >
            <span className="h-2 w-2 rounded-xs border-r-2 border-b-2 border-white" />
          </button>
        </>
      )}
    </NodeViewWrapper>
  );
};

export const KtnImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      widthPct: {
        default: 100,
        parseHTML: (el) => {
          const attr = el.getAttribute('data-ktn-width');
          return attr ? snapImageWidthPct(attr) : 100;
        },
        renderHTML: (attrs) => {
          const pct = snapImageWidthPct(attrs.widthPct);
          const layout = normalizeImageLayout(attrs.layout);
          if (pct === 100 && layout === 'center') return {};
          return { 'data-ktn-width': String(pct) };
        },
      },
      layout: {
        default: 'center' as KtnImageLayout,
        parseHTML: (el) => normalizeImageLayout(el.getAttribute('data-ktn-layout')),
        renderHTML: (attrs) => {
          const pct = snapImageWidthPct(attrs.widthPct);
          const layout = normalizeImageLayout(attrs.layout);
          if (pct === 100 && layout === 'center') return {};
          return {
            'data-ktn-layout': layout,
            class: `ktn-img ktn-img-${layout}`,
          };
        },
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(KtnImageNodeView, {
      attrs: ({ node }) => ({
        'data-ktn-img-wrapper': '1',
        'data-ktn-layout': normalizeImageLayout(node.attrs.layout),
        'data-ktn-width': String(snapImageWidthPct(node.attrs.widthPct)),
      }),
    });
  },
});

export interface KtnMediaTextOptions {
  onRequestMediaLibrary?: (pos: number) => void;
  onUploadImageFile?: (file: File, pos: number) => Promise<void>;
}

const KtnMediaTextNodeView: React.FC<NodeViewProps> = ({
  node,
  editor,
  extension,
  getPos,
  selected,
  updateAttributes,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const src = String(node.attrs.src || '').trim();
  const alt = String(node.attrs.alt || '');
  const position: KtnMediaTextPosition = node.attrs.position === 'right' ? 'right' : 'left';
  const ratio = normalizeMediaTextRatio(node.attrs.ratio);
  const displaySrc = src ? resolveUploadedMediaUrl(src) : '';
  const opts = (extension.options || {}) as KtnMediaTextOptions;

  const focusInsideBlock = () => {
    if (typeof getPos === 'function') {
      const pos = getPos();
      if (typeof pos === 'number') {
        editor.commands.setTextSelection(pos + 1);
      }
    }
  };

  const handleOpenLibrary = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    focusInsideBlock();
    if (typeof getPos === 'function') {
      const pos = getPos();
      if (typeof pos === 'number') {
        opts.onRequestMediaLibrary?.(pos);
      }
    }
  };

  const handlePickUpload = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    focusInsideBlock();
    fileRef.current?.click();
  };

  const handleSwapSide = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    updateAttributes({ position: position === 'left' ? 'right' : 'left' });
    focusInsideBlock();
  };

  return (
    <NodeViewWrapper
      data-testid="ktn-media-text-node"
      data-ktn-media-text={position}
      data-ktn-ratio={ratio}
      className={`ktn-media-text ktn-media-text-${position} ktn-media-ratio-${ratio} ktn-media-text-editor rounded-2xl border p-3 transition ${
        selected
          ? 'border-red-700 bg-red-50/15 ring-1 ring-red-700/30'
          : 'border-stone-200 bg-stone-50/40'
      }`}
    >
      <div
        contentEditable={false}
        onClick={focusInsideBlock}
        className="ktn-media-text-media group relative"
        data-ktn-media-slot="image"
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,.avif,.heic,.heif"
          className="hidden"
          onChange={(ev) => {
            const file = ev.target.files?.[0];
            ev.target.value = '';
            if (!file || typeof getPos !== 'function') return;
            const pos = getPos();
            if (typeof pos === 'number') {
              void opts.onUploadImageFile?.(file, pos);
            }
          }}
        />
        {displaySrc ? (
          <div className="relative overflow-hidden rounded-xl border border-stone-200 bg-white">
            <img src={displaySrc} alt={alt || 'Ảnh minh họa'} draggable={false} />
            <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
              <button
                type="button"
                onClick={handleOpenLibrary}
                className="rounded-lg bg-white/95 px-2 py-1 text-[10px] font-bold text-stone-800 shadow hover:bg-white"
              >
                Đổi ảnh
              </button>
              <button
                type="button"
                onClick={handleSwapSide}
                className="inline-flex items-center gap-0.5 rounded-lg bg-white/95 px-2 py-1 text-[10px] font-bold text-stone-800 shadow hover:bg-white"
                title="Đổi ảnh trái / phải"
              >
                <ArrowLeftRight className="h-3 w-3" />
                Đảo bên
              </button>
            </div>
          </div>
        ) : (
          <div className="flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-300 bg-white p-3 text-center">
            <p className="text-[11px] font-bold text-stone-600">Chưa có ảnh ở cột này</p>
            <div className="flex flex-wrap justify-center gap-1.5">
              <button
                type="button"
                onClick={handlePickUpload}
                className="inline-flex items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-900"
              >
                <Upload className="h-3 w-3" />
                Tải ảnh
              </button>
              <button
                type="button"
                onClick={handleOpenLibrary}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-stone-700 hover:bg-stone-50"
              >
                <FolderOpen className="h-3 w-3" />
                Kho ảnh
              </button>
            </div>
          </div>
        )}
      </div>

      <NodeViewContent className="ktn-media-text-body min-w-0 text-left" data-ktn-media-slot="body" />
    </NodeViewWrapper>
  );
};

export const KtnMediaText = Node.create<KtnMediaTextOptions>({
  name: 'ktnMediaText',
  group: 'block',
  content: 'block+',
  defining: true,
  isolating: true,

  addOptions() {
    return {
      onRequestMediaLibrary: undefined,
      onUploadImageFile: undefined,
    };
  },

  addAttributes() {
    return {
      src: { default: '', rendered: false },
      alt: { default: '', rendered: false },
      position: { default: 'left' as KtnMediaTextPosition, rendered: false },
      ratio: { default: '50' as KtnMediaTextRatio, rendered: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-ktn-media-text]',
        contentElement: 'div[data-ktn-media-slot="body"]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          const img = el.querySelector('div[data-ktn-media-slot="image"] img, img');
          const pos: KtnMediaTextPosition =
            el.getAttribute('data-ktn-media-text') === 'right' ? 'right' : 'left';
          const ratio = normalizeMediaTextRatio(el.getAttribute('data-ktn-ratio'));
          return {
            src: img?.getAttribute('src') || '',
            alt: img?.getAttribute('alt') || '',
            position: pos,
            ratio,
          };
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const pos: KtnMediaTextPosition = node.attrs.position === 'right' ? 'right' : 'left';
    const ratio = normalizeMediaTextRatio(node.attrs.ratio);
    const src = String(node.attrs.src || '').trim();
    const alt = String(node.attrs.alt || '').trim();
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-ktn-media-text': pos,
        'data-ktn-ratio': ratio,
        class: `ktn-media-text ktn-media-text-${pos} ktn-media-ratio-${ratio}`,
      }),
      src
        ? ['div', { class: 'ktn-media-text-media', 'data-ktn-media-slot': 'image' }, ['img', { src, alt }]]
        : ['div', { class: 'ktn-media-text-media', 'data-ktn-media-slot': 'image' }],
      ['div', { class: 'ktn-media-text-body', 'data-ktn-media-slot': 'body' }, 0],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(KtnMediaTextNodeView);
  },
});

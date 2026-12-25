import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent, Node, mergeAttributes } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import {
  Bold,
  Italic,
  RemoveFormatting,
  List,
  ListOrdered,
  Quote,
  Link as LinkIcon,
  ImagePlus,
  Table as TableIcon,
  Lightbulb,
  Sparkles,
  Youtube,
  Megaphone,
  Undo2,
  Redo2,
  X,
  Upload,
  Loader2,
  ExternalLink,
  Search,
  Trash2,
  CornerDownRight,
  ChevronDown,
  Plus,
  Highlighter,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Code2,
  FolderOpen,
  Columns2,
} from 'lucide-react';
import {
  KtnImage,
  KtnMediaText,
  buildBlogImageLayoutCss,
  normalizeImageLayout,
  normalizeMediaTextRatio,
  resolveImageLayoutAttrs,
  snapImageWidthPct,
  type KtnImageLayout,
  type KtnMediaTextPosition,
  type KtnMediaTextRatio,
} from './BlogImageExtensions';
import {
  ktnApi,
  resolveUploadedMediaUrl,
  restoreRemoteUploadedMediaUrl,
} from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { KTN_INTERNAL_LINKS } from '../blogConstants';
import {
  convertMarkdownToSafeHtml,
  extractCleanHtmlFromWordOrDocs,
  slugifyVietnamese,
  stripHtmlToPlainText,
} from '../seoAnalyzer';
import type { KtnBlogCtaPreset, KtnBlogPost } from '@/types/ktn.types';

const LazyBlogMediaLibraryModal = lazy(() =>
  import('./BlogMediaLibraryModal').then((m) => ({ default: m.BlogMediaLibraryModal }))
);

const CalloutBox = Node.create({
  name: 'ktnCallout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      variant: {
        default: 'tip',
        parseHTML: (el) => el.getAttribute('data-ktn-callout') || 'tip',
        renderHTML: (attrs) => ({
          'data-ktn-callout': attrs.variant || 'tip',
          class: `ktn-callout ktn-callout-${attrs.variant || 'tip'}`,
        }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-ktn-callout]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes), 0];
  },
});

const InlineCtaBox = Node.create({
  name: 'ktnInlineCta',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      ctaType: {
        default: 'kids_chinese',
        parseHTML: (el) => el.getAttribute('data-ktn-cta') || 'kids_chinese',
        renderHTML: (attrs) => ({
          'data-ktn-cta': attrs.ctaType || 'kids_chinese',
          class: 'ktn-inline-cta',
        }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-ktn-cta]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes), 0];
  },
});

const YoutubeEmbed = Node.create({
  name: 'ktnYoutube',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      src: { default: null },
      title: { default: 'Video minh họa bài học' },
    };
  },
  parseHTML() {
    return [{ tag: 'iframe[src*="youtube"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'iframe',
      mergeAttributes(HTMLAttributes, {
        loading: 'lazy',
        allowfullscreen: 'true',
      }),
    ];
  },
});

function extractYoutubeEmbedUrl(rawInput: string): string | null {
  const s = String(rawInput || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase();
    let vid = '';
    if (host === 'youtu.be') {
      vid = u.pathname.replace(/^\/+/, '').split('/')[0];
    } else if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (u.pathname.startsWith('/embed/')) {
        vid = u.pathname.slice('/embed/'.length).split('/')[0];
      } else if (u.pathname.startsWith('/shorts/')) {
        vid = u.pathname.slice('/shorts/'.length).split('/')[0];
      } else {
        vid = u.searchParams.get('v') || '';
      }
    }
    if (!vid || !/^[a-zA-Z0-9_-]{6,20}$/.test(vid)) return null;
    return `https://www.youtube-nocookie.com/embed/${vid}`;
  } catch {
    return null;
  }
}

function getInlineCtaHtml(preset?: KtnBlogCtaPreset): string {
  if (preset === 'k12_tutor') {
    return '<div data-ktn-cta="k12_tutor" class="ktn-inline-cta"><p><strong>Cần tìm gia sư sư phạm kèm 1:1 lớp 1–12 cho con?</strong> <a href="/giao-vien/gia-su">Chọn lớp &amp; môn học cần kèm ngay →</a></p></div>';
  }
  if (preset === 'adult_chinese') {
    return '<div data-ktn-cta="adult_chinese" class="ktn-inline-cta"><p><strong>Cần lộ trình Tiếng Trung 1:1 giao tiếp hoặc nhập hàng?</strong> <a href="/tu-van">Nhắn chuyên viên tư vấn gói phù hợp →</a></p></div>';
  }
  if (preset === 'free_library') {
    return '<div data-ktn-cta="free_library" class="ktn-inline-cta"><p><strong>Muốn tải thêm giáo trình YCT, HSK và vở tập viết 0đ?</strong> <a href="/book-list">Mở Kho 34 tài liệu miễn phí →</a></p></div>';
  }
  return '<div data-ktn-cta="kids_chinese" class="ktn-inline-cta"><p><strong>Cần tư vấn lộ trình phù hợp cho con?</strong> <a href="/tu-van">Nhắn chuyên viên Khổng Tử Nhí ngay →</a></p></div>';
}

interface RichArticleEditorProps {
  valueHtml: string;
  isDemoMode?: boolean;
  variant?: 'card' | 'document';
  stickyTopClass?: string;
  ctaPreset?: KtnBlogCtaPreset;
  wordCount?: number;
  readingTimeMinutes?: number;
  onChange: (html: string, json: Record<string, unknown>) => void;
}

export const RichArticleEditor: React.FC<RichArticleEditorProps> = ({
  valueHtml,
  isDemoMode,
  variant = 'card',
  stickyTopClass = 'sticky top-0 z-20',
  ctaPreset = 'kids_chinese',
  wordCount,
  readingTimeMinutes,
  onChange,
}) => {
  const isDoc = variant === 'document';
  const addToast = useUiStore((s) => s.addToast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaTextFileInputRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<ReturnType<typeof useEditor> | null>(null);

  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imgUrl, setImgUrl] = useState('');
  const [imgAlt, setImgAlt] = useState('');
  const [imgCaption, setImgCaption] = useState('');
  const [imgInsertPreset, setImgInsertPreset] = useState<
    'center-100' | 'center-60' | 'left-60' | 'right-60' | 'wrap-left' | 'wrap-right' | 'media-text'
  >('center-100');
  const [imgUploading, setImgUploading] = useState(false);

  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkSearch, setLinkSearch] = useState('');
  const [linkTrackingToggle, setLinkTrackingToggle] = useState(false);
  const [linkNofollow, setLinkNofollow] = useState(false);
  const [linkSponsored, setLinkSponsored] = useState(false);
  const [linkSavingShort, setLinkSavingShort] = useState(false);
  const [publicPosts, setPublicPosts] = useState<KtnBlogPost[]>([]);

  const [ytModalOpen, setYtModalOpen] = useState(false);
  const [ytInput, setYtInput] = useState('');
  const [insertMenuOpen, setInsertMenuOpen] = useState(false);
  const [mediaLibraryTarget, setMediaLibraryTarget] = useState<
    null | { kind: 'insert' } | { kind: 'replaceImage' } | { kind: 'mediaText'; pos: number }
  >(null);
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [sourceHtmlDraft, setSourceHtmlDraft] = useState('');
  const [slashOpen, setSlashOpen] = useState(false);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [tableRowsInput, setTableRowsInput] = useState(4);
  const [tableColsInput, setTableColsInput] = useState(3);
  const [tableWithHeader, setTableWithHeader] = useState(true);
  const [tableHoverGrid, setTableHoverGrid] = useState<{ rows: number; cols: number } | null>(null);
  const [tableBatchCount, setTableBatchCount] = useState(1);
  const [, setEditorTick] = useState(0);
  const insertMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!insertMenuOpen) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (insertMenuRef.current && !insertMenuRef.current.contains(ev.target as globalThis.Node)) {
        setInsertMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [insertMenuOpen]);

  const uploadAndInsertInlineImage = async (file: File) => {
    const activeEditor = editorRef.current;
    if (!activeEditor) return;
    const defaultAlt =
      file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() ||
      'Ảnh minh họa bài viết Học Viện Khổng Tử Nhí';
    try {
      let finalUrl = '';
      if (isDemoMode) {
        finalUrl = URL.createObjectURL(file);
      } else {
        const res = await ktnApi.uploadBlogImage(file);
        finalUrl = res.fileUrl;
      }
      activeEditor.chain().focus().setImage({ src: finalUrl, alt: defaultAlt }).run();
      addToast({
        title: 'Đã chèn ảnh vào bài! Bạn có thể bấm vào ảnh để sửa mô tả ảnh rõ hơn cho Google.',
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa tải được ảnh dán từ clipboard.',
        variant: 'error',
      });
    }
  };

  const uploadFileForMediaText = async (file: File, pos: number) => {
    const activeEditor = editorRef.current;
    if (!activeEditor) return;
    const defaultAlt =
      file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() ||
      'Ảnh minh họa Học Viện Khổng Tử Nhí';
    try {
      let finalUrl = '';
      if (isDemoMode) {
        finalUrl = URL.createObjectURL(file);
      } else {
        const res = await ktnApi.uploadBlogImage(file);
        finalUrl = res.fileUrl;
      }
      const targetNode = activeEditor.state.doc.nodeAt(pos);
      if (!targetNode || targetNode.type.name !== 'ktnMediaText') return;
      const tr = activeEditor.state.tr.setNodeMarkup(pos, undefined, {
        ...targetNode.attrs,
        src: finalUrl,
        alt: String(targetNode.attrs.alt || '').trim() || defaultAlt,
      });
      activeEditor.view.dispatch(tr);
      addToast({ title: 'Đã cập nhật ảnh cho khối Nửa ảnh – Nửa chữ.', variant: 'success' });
    } catch (err) {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa tải được ảnh lên.',
        variant: 'error',
      });
    }
  };
  const uploadFileForMediaTextRef = useRef(uploadFileForMediaText);
  uploadFileForMediaTextRef.current = uploadFileForMediaText;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: { openOnClick: false, autolink: true },
        underline: {},
      }),
      KtnImage.configure({ inline: false, allowBase64: false }),
      KtnMediaText.configure({
        onRequestMediaLibrary: (pos) => setMediaLibraryTarget({ kind: 'mediaText', pos }),
        onUploadImageFile: (file, pos) => uploadFileForMediaTextRef.current(file, pos),
      }),
      Placeholder.configure({
        placeholder:
          'Bắt đầu viết bài hoặc dán nội dung đã soạn từ Word, Google Docs, ChatGPT / Gemini vào đây...',
      }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Highlight.configure({ multicolor: false }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Details.configure({ persist: true }),
      DetailsSummary,
      DetailsContent,
      CalloutBox,
      InlineCtaBox,
      YoutubeEmbed,
    ],
    content: valueHtml || '<p></p>',
    editorProps: {
      attributes: {
        class: isDoc
          ? 'ktn-article-editor-prose min-h-[460px] px-0 py-5 text-[15.5px] leading-[1.78] text-[#1F1D1A] focus:outline-none'
          : 'ktn-article-editor-prose min-h-[380px] px-4 py-3 text-[15px] leading-relaxed text-stone-900 focus:outline-none',
      },
      transformPastedHTML(html) {
        if (
          !/data-ktn-(?:callout|cta)/i.test(html) &&
          (html.includes('urn:schemas-microsoft-com') ||
            html.includes('docs-internal-guid') ||
            /font-weight\s*:\s*normal/i.test(html))
        ) {
          return extractCleanHtmlFromWordOrDocs(html) || html;
        }
        return html;
      },
      handlePaste(view, event) {
        const items = Array.from(event.clipboardData?.items || []);
        const imageItem = items.find((it) => it.kind === 'file' && it.type.startsWith('image/'));
        const imageFile = imageItem?.getAsFile();
        if (imageFile) {
          event.preventDefault();
          void uploadAndInsertInlineImage(imageFile);
          return true;
        }
        const htmlClip = event.clipboardData?.getData('text/html') || '';
        const textClip = event.clipboardData?.getData('text/plain') || '';
        // Nếu người dùng copy văn bản dạng Markdown (từ ChatGPT/Gemini) không kèm rich HTML thực thụ
        if (textClip && (!htmlClip || !/<(h[1-6]|table|ul|ol|strong|b)\b/i.test(htmlClip))) {
          const converted = convertMarkdownToSafeHtml(textClip);
          if (converted) {
            event.preventDefault();
            editorRef.current?.chain().focus().insertContent(converted).run();
            return true;
          }
        }
        void view;
        return false;
      },
      handleDrop(view, event) {
        const droppedFile = Array.from(event.dataTransfer?.files || []).find((f) =>
          f.type.startsWith('image/')
        );
        if (droppedFile) {
          event.preventDefault();
          void uploadAndInsertInlineImage(droppedFile);
          return true;
        }
        void view;
        return false;
      },
    },
    onUpdate({ editor: ed }) {
      const { $from } = ed.state.selection;
      const curText = $from.parent?.textContent || '';
      setSlashOpen(curText.trim() === '/');
      onChange(ed.getHTML(), ed.getJSON() as Record<string, unknown>);
    },
    onTransaction() {
      setEditorTick((t) => (t + 1) % 100000);
    },
  });

  editorRef.current = editor;

  // Đồng bộ lại nội dung khi người dùng chọn Khung mẫu mới hoặc load xong bài từ server
  useEffect(() => {
    if (!editor || editor.isDestroyed || !editor.schema) return;
    try {
      const current = editor.getHTML();
      if (valueHtml && valueHtml !== current) {
        editor.commands.setContent(valueHtml, { emitUpdate: false });
      }
    } catch {
      // TipTap view/schema đang hủy khi unmount trong StrictMode
    }
  }, [valueHtml, editor]);

  const openLinkModal = async () => {
    if (!editor) return;
    const prevHref = editor.getAttributes('link').href || '';
    setLinkUrl(prevHref);
    const { from, to } = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(from, to, ' ');
    setLinkLabel(selectedText || '');
    setLinkTrackingToggle(false);
    setLinkNofollow(false);
    setLinkSponsored(false);
    setLinkModalOpen(true);
    if (!isDemoMode && publicPosts.length === 0) {
      try {
        const res = await ktnApi.listPublicBlogPosts({ limit: 30 });
        setPublicPosts(res.posts || []);
      } catch {
        // ignore
      }
    }
  };

  const handleApplyLink = async (href: string, label?: string) => {
    if (!editor) return;
    let cleanHref = href.trim();
    if (!cleanHref) {
      editor.chain().focus().unsetLink().run();
      setLinkModalOpen(false);
      return;
    }

    if (linkTrackingToggle && !isDemoMode && !cleanHref.includes('/go/')) {
      setLinkSavingShort(true);
      try {
        const baseLabel = (label || linkLabel || cleanHref).slice(0, 40);
        const codeSlug = `${slugifyVietnamese(baseLabel).slice(0, 22) || 'link'}-${Math.random().toString(36).slice(2, 5)}`;
        const created = await ktnApi.saveTrackingLink({
          code: codeSlug,
          destinationUrl: cleanHref,
          utmSource: 'blog',
          utmMedium: 'referral',
          label: `Link trong bài: ${baseLabel}`,
        });
        if (created?.ok && created.link?.code) {
          cleanHref = `/go/${created.link.code}`;
        }
      } catch {
        // Fallback giữ link gốc nếu chưa chạy SQL
      } finally {
        setLinkSavingShort(false);
      }
    }

    const relTokens: string[] = [];
    if (linkNofollow) relTokens.push('nofollow');
    if (linkSponsored) relTokens.push('sponsored');
    if (/^https?:/i.test(cleanHref)) {
      relTokens.push('noopener', 'noreferrer');
    }
    const relAttr = relTokens.length > 0 ? relTokens.join(' ') : undefined;

    const { from, to } = editor.state.selection;
    if (from === to && (label || linkLabel)) {
      const text = (label || linkLabel || cleanHref).trim();
      const relStr = relAttr ? ` rel="${relAttr}"` : '';
      editor
        .chain()
        .focus()
        .insertContent(`<a href="${cleanHref.replace(/"/g, '&quot;')}"${relStr}>${text}</a> `)
        .run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .setLink({ href: cleanHref, ...(relAttr ? { rel: relAttr } : {}) } as { href: string })
        .run();
    }
    setLinkModalOpen(false);
  };

  const insertMediaTextBlock = (opts?: { src?: string; alt?: string; bodyText?: string }) => {
    if (!editor) return;
    const textVal = opts?.bodyText?.trim() || 'Nhập tiêu đề nhỏ hoặc đoạn nội dung bên cạnh ảnh tại đây...';
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'ktnMediaText',
        attrs: {
          src: opts?.src || '',
          alt: opts?.alt || '',
          position: 'left' as KtnMediaTextPosition,
          ratio: '50' as KtnMediaTextRatio,
        },
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: textVal }],
          },
        ],
      })
      .run();
  };

  const handleInsertSlashTemplate = (
    htmlSnippet: string,
    kind?: 'h2' | 'h3' | 'table' | 'blockquote' | 'media' | 'media-text'
  ) => {
    if (!editor) return;
    const { $from } = editor.state.selection;
    const parentText = $from.parent?.textContent || '';
    if (parentText.trim() === '/') {
      editor
        .chain()
        .focus()
        .deleteRange({ from: $from.start(), to: $from.end() })
        .run();
    }
    setSlashOpen(false);
    if (kind === 'h2') editor.chain().focus().toggleHeading({ level: 2 }).run();
    else if (kind === 'h3') editor.chain().focus().toggleHeading({ level: 3 }).run();
    else if (kind === 'table') setTableModalOpen(true);
    else if (kind === 'blockquote') editor.chain().focus().toggleBlockquote().run();
    else if (kind === 'media') setMediaLibraryTarget({ kind: 'insert' });
    else if (kind === 'media-text') insertMediaTextBlock();
    else if (htmlSnippet) editor.chain().focus().insertContent(htmlSnippet).run();
  };

  const handleInsertCustomTable = (
    rows: number,
    cols: number,
    withHeaderRow: boolean = tableWithHeader
  ) => {
    if (!editor) return;
    const safeRows = Math.max(1, Math.min(30, Math.round(Number(rows) || 1)));
    const safeCols = Math.max(1, Math.min(12, Math.round(Number(cols) || 1)));
    editor
      .chain()
      .focus()
      .insertTable({ rows: safeRows, cols: safeCols, withHeaderRow })
      .run();
    setTableHoverGrid(null);
    setTableModalOpen(false);
  };

  const runTableBatch = (
    action:
      | 'addRowBefore'
      | 'addRowAfter'
      | 'deleteRow'
      | 'addColumnBefore'
      | 'addColumnAfter'
      | 'deleteColumn',
    count: number = tableBatchCount
  ) => {
    if (!editor) return;
    const loops = Math.max(1, Math.min(10, Math.round(Number(count) || 1)));
    for (let i = 0; i < loops; i += 1) {
      if (!editor.isActive('table')) break;
      const ok = editor.chain().focus()[action]().run();
      if (!ok) break;
    }
  };

  const getActiveTableDimensions = (): { rows: number; cols: number } => {
    if (!editor || !editor.isActive('table')) return { rows: 0, cols: 0 };
    const { $from } = editor.state.selection;
    for (let d = $from.depth; d > 0; d -= 1) {
      const node = $from.node(d);
      if (node.type.name === 'table') {
        return {
          rows: node.childCount,
          cols: node.firstChild ? node.firstChild.childCount : 0,
        };
      }
    }
    return { rows: 0, cols: 0 };
  };

  const exitTableBlock = () => {
    if (!editor) return;
    const { $from } = editor.state.selection;
    for (let d = $from.depth; d > 0; d -= 1) {
      if ($from.node(d).type.name === 'table') {
        const afterPos = $from.after(d);
        editor
          .chain()
          .focus()
          .insertContentAt(afterPos, '<p></p>')
          .setTextSelection(afterPos + 1)
          .run();
        return;
      }
    }
  };

  const handleUploadImageFile = async (file: File) => {
    setImgUploading(true);
    try {
      if (isDemoMode) {
        const localUrl = URL.createObjectURL(file);
        setImgUrl(localUrl);
        addToast({ title: 'Đã nạp ảnh xem thử (chế độ Demo).', variant: 'success' });
        return;
      }
      const res = await ktnApi.uploadBlogImage(file);
      setImgUrl(res.fileUrl);
      addToast({
        title: res.compressed
          ? 'Đã nén nhẹ và tải ảnh lên thành công.'
          : 'Đã tải ảnh lên thành công.',
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: err instanceof Error ? err.message : 'Chưa tải được ảnh lên.',
        variant: 'error',
      });
    } finally {
      setImgUploading(false);
    }
  };

  const handleInsertImage = () => {
    if (!editor) return;
    if (!imgUrl.trim()) {
      addToast({ title: 'Vui lòng chọn tải ảnh hoặc nhập đường dẫn ảnh.', variant: 'warning' });
      return;
    }
    if (!imgAlt.trim()) {
      addToast({
        title: 'Vui lòng điền dòng Mô tả ảnh (giúp Google hiểu bức ảnh).',
        variant: 'warning',
      });
      return;
    }
    const permanentSrc = restoreRemoteUploadedMediaUrl(imgUrl.trim());
    if (imgInsertPreset === 'media-text') {
      insertMediaTextBlock({
        src: permanentSrc,
        alt: imgAlt.trim(),
        bodyText: imgCaption.trim(),
      });
    } else {
      const presetConfig: Record<
        'center-100' | 'center-60' | 'left-60' | 'right-60' | 'wrap-left' | 'wrap-right',
        { widthPct: number; layout: KtnImageLayout }
      > = {
        'center-100': { widthPct: 100, layout: 'center' },
        'center-60': { widthPct: 60, layout: 'center' },
        'left-60': { widthPct: 60, layout: 'left' },
        'right-60': { widthPct: 60, layout: 'right' },
        'wrap-left': { widthPct: 45, layout: 'wrap-left' },
        'wrap-right': { widthPct: 45, layout: 'wrap-right' },
      };
      const { widthPct, layout } = presetConfig[imgInsertPreset];
      if (imgCaption.trim()) {
        editor
          .chain()
          .focus()
          .insertContent([
            { type: 'image', attrs: { src: permanentSrc, alt: imgAlt.trim(), widthPct, layout } },
            {
              type: 'paragraph',
              content: [{ type: 'text', marks: [{ type: 'italic' }], text: imgCaption.trim() }],
            },
          ])
          .run();
      } else {
        editor
          .chain()
          .focus()
          .setImage({ src: permanentSrc, alt: imgAlt.trim(), widthPct, layout } as {
            src: string;
            alt?: string;
          })
          .run();
      }
    }
    setImgUrl('');
    setImgAlt('');
    setImgCaption('');
    setImgInsertPreset('center-100');
    setImageModalOpen(false);
  };

  const handleInsertYoutube = () => {
    if (!editor) return;
    const embed = extractYoutubeEmbedUrl(ytInput);
    if (!embed) {
      addToast({
        title: 'Đường dẫn YouTube chưa hợp lệ. Hãy dán link youtube.com hoặc youtu.be.',
        variant: 'warning',
      });
      return;
    }
    editor
      .chain()
      .focus()
      .insertContent({ type: 'ktnYoutube', attrs: { src: embed, title: 'Video minh họa' } })
      .run();
    setYtInput('');
    setYtModalOpen(false);
  };

  if (!editor || editor.isDestroyed || !editor.schema) return null;

  const toolBtn = (active: boolean) =>
    isDoc
      ? `inline-flex h-9 sm:h-7 min-w-[36px] sm:min-w-[26px] shrink-0 items-center justify-center rounded px-2 sm:px-1.5 text-[11.5px] font-semibold whitespace-nowrap transition-colors ${
          active
            ? 'bg-stone-900 text-white'
            : 'text-stone-700 hover:bg-stone-100'
        }`
      : `inline-flex h-9 sm:h-8 min-w-[36px] sm:min-w-[32px] shrink-0 items-center justify-center rounded-lg px-2 text-xs font-bold whitespace-nowrap transition-colors ${
          active
            ? 'bg-red-800 text-white'
            : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
        }`;

  const exitCustomBlock = (blockType: 'ktnCallout' | 'ktnInlineCta' | 'ktnMediaText') => {
    if (!editor) return;
    const { $from } = editor.state.selection;
    for (let d = $from.depth; d > 0; d -= 1) {
      if ($from.node(d).type.name === blockType) {
        const afterPos = $from.after(d);
        editor.chain().focus().insertContentAt(afterPos, '<p></p>').setTextSelection(afterPos + 1).run();
        return;
      }
    }
  };

  const isImageActive = editor.isActive('image');
  const activeImageAttrs = isImageActive ? editor.getAttributes('image') : null;
  const activeImageAlt = activeImageAttrs ? String(activeImageAttrs.alt || '') : '';
  const activeImageWidth = activeImageAttrs ? snapImageWidthPct(activeImageAttrs.widthPct) : 100;
  const activeImageLayout = normalizeImageLayout(activeImageAttrs?.layout);

  const applyImageWidth = (pct: number) => {
    const snapped = snapImageWidthPct(pct);
    if (snapped > 65 && (activeImageLayout === 'wrap-left' || activeImageLayout === 'wrap-right')) {
      editor.chain().updateAttributes('image', { layout: 'center', widthPct: snapped }).run();
      return;
    }
    editor.chain().updateAttributes('image', { widthPct: snapped }).run();
  };

  const applyImageLayout = (nextLayout: KtnImageLayout) => {
    const nextAttrs = resolveImageLayoutAttrs(nextLayout, activeImageWidth);
    editor.chain().updateAttributes('image', nextAttrs).run();
  };

  const convertActiveImageToMediaText = () => {
    if (!isImageActive || !activeImageAttrs) return;
    const src = restoreRemoteUploadedMediaUrl(String(activeImageAttrs.src || '').trim());
    const alt = String(activeImageAttrs.alt || '').trim();
    if (!src) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'ktnMediaText',
        attrs: { src, alt, position: 'left', ratio: '50' },
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Nhập nội dung mô tả cạnh ảnh tại đây...' }],
          },
        ],
      })
      .run();
  };

  const isMediaTextActive = editor.isActive('ktnMediaText');
  const getActiveMediaTextPos = (): number | null => {
    const { $from } = editor.state.selection;
    for (let d = $from.depth; d > 0; d -= 1) {
      if ($from.node(d).type.name === 'ktnMediaText') {
        return $from.before(d);
      }
    }
    return null;
  };
  const activeMediaTextPos = isMediaTextActive ? getActiveMediaTextPos() : null;
  const activeMediaTextAttrs = isMediaTextActive ? editor.getAttributes('ktnMediaText') : null;
  const activeMediaTextPosSide: KtnMediaTextPosition =
    activeMediaTextAttrs?.position === 'right' ? 'right' : 'left';
  const activeMediaTextRatio: KtnMediaTextRatio = normalizeMediaTextRatio(
    activeMediaTextAttrs?.ratio
  );
  const activeMediaTextAlt = String(activeMediaTextAttrs?.alt || '');

  const unwrapActiveMediaText = () => {
    const pos = getActiveMediaTextPos();
    if (pos === null) return;
    const targetNode = editor.state.doc.nodeAt(pos);
    if (!targetNode || targetNode.type.name !== 'ktnMediaText') return;
    const src = restoreRemoteUploadedMediaUrl(String(targetNode.attrs.src || '').trim());
    const alt = String(targetNode.attrs.alt || '').trim();
    const nextNodes: Array<Record<string, unknown>> = [];
    if (src) {
      nextNodes.push({
        type: 'image',
        attrs: { src, alt, widthPct: 100, layout: 'center' },
      });
    }
    targetNode.forEach((child) => {
      nextNodes.push(child.toJSON() as Record<string, unknown>);
    });
    if (nextNodes.length === 0) {
      nextNodes.push({ type: 'paragraph' });
    }
    editor
      .chain()
      .focus()
      .insertContentAt({ from: pos, to: pos + targetNode.nodeSize }, nextNodes)
      .run();
  };

  const activeCalloutVariant = editor.isActive('ktnCallout')
    ? String(editor.getAttributes('ktnCallout').variant || 'tip')
    : '';

  const livePlainWords = (() => {
    if (typeof wordCount === 'number') return wordCount;
    const txt = stripHtmlToPlainText(valueHtml || '');
    return txt ? txt.split(/\s+/).filter(Boolean).length : 0;
  })();
  const liveReadMin = readingTimeMinutes ?? Math.max(1, Math.ceil(livePlainWords / 220));
  const filteredPublicPosts = publicPosts.filter((p) => {
    const q = linkSearch.trim().toLowerCase();
    if (!q) return true;
    return `${p.title} ${p.slug}`.toLowerCase().includes(q);
  });

  const activeTableDims = getActiveTableDimensions();
  const canMergeOrSplit = Boolean(editor.can().mergeCells() || editor.can().splitCell());

  return (
    <div
      className={
        isDoc
          ? 'bg-white'
          : 'rounded-2xl border border-stone-200 bg-white shadow-2xs'
      }
    >
      {/* Vùng công cụ ghim cố định (thanh chính + thanh chỉnh nhanh bảng/ảnh/hộp) */}
      <div className={stickyTopClass}>
      {/* Thanh công cụ soạn thảo */}
      <div
        className={`flex flex-nowrap sm:flex-wrap items-center gap-0.5 overflow-x-auto sm:overflow-visible ${
          isDoc
            ? 'border-y border-stone-200/80 bg-white/95 py-1.5 backdrop-blur-xs'
            : 'rounded-t-2xl border-b border-stone-200 bg-stone-50/95 p-2 backdrop-blur-xs'
        }`}
      >
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={toolBtn(editor.isActive('heading', { level: 2 }))}
          title="Đề mục lớn (tự tạo mục lục)"
        >
          Mục lớn
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          className={toolBtn(editor.isActive('heading', { level: 3 }))}
          title="Đề mục nhỏ bên trong"
        >
          Mục nhỏ
        </button>

        <span className="mx-0.5 h-5 w-px bg-stone-300" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={toolBtn(editor.isActive('bold'))}
          title="In đậm"
          aria-label="In đậm"
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={toolBtn(editor.isActive('italic'))}
          title="In nghiêng"
          aria-label="In nghiêng"
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHighlight().run()}
          className={toolBtn(editor.isActive('highlight'))}
          title="Đánh dấu nổi bật đoạn chữ"
          aria-label="Tô sáng chữ"
        >
          <Highlighter className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (isImageActive) {
              applyImageLayout('left');
            } else {
              editor.chain().focus().setTextAlign('left').run();
            }
          }}
          className={toolBtn(
            isImageActive
              ? activeImageLayout === 'left' || activeImageLayout === 'wrap-left'
              : editor.isActive({ textAlign: 'left' })
          )}
          title={isImageActive ? 'Căn ảnh sang trái' : 'Căn trái'}
          aria-label="Căn trái"
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (isImageActive) {
              applyImageLayout('center');
            } else {
              editor.chain().focus().setTextAlign('center').run();
            }
          }}
          className={toolBtn(
            isImageActive ? activeImageLayout === 'center' : editor.isActive({ textAlign: 'center' })
          )}
          title={isImageActive ? 'Căn ảnh ra giữa' : 'Căn giữa'}
          aria-label="Căn giữa"
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (isImageActive) {
              applyImageLayout('right');
            } else {
              editor.chain().focus().setTextAlign('right').run();
            }
          }}
          className={toolBtn(
            isImageActive
              ? activeImageLayout === 'right' || activeImageLayout === 'wrap-right'
              : editor.isActive({ textAlign: 'right' })
          )}
          title={isImageActive ? 'Căn ảnh sang phải' : 'Căn phải'}
          aria-label="Căn phải"
        >
          <AlignRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().unsetAllMarks().run()}
          className={toolBtn(false)}
          title="Xóa định dạng rác (sau khi dán từ Word / Google Docs)"
          aria-label="Xóa định dạng"
        >
          <RemoveFormatting className="h-3.5 w-3.5" />
        </button>

        <span className="mx-0.5 h-5 w-px shrink-0 bg-stone-300" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={toolBtn(editor.isActive('bulletList'))}
          title="Danh sách gạch đầu dòng"
          aria-label="Danh sách gạch đầu dòng"
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={toolBtn(editor.isActive('orderedList'))}
          title="Danh sách đánh số 1, 2, 3"
          aria-label="Danh sách đánh số"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>

        <span className="mx-0.5 h-5 w-px shrink-0 bg-stone-300" />

        <button
          type="button"
          onClick={openLinkModal}
          className={toolBtn(editor.isActive('link'))}
          title="Chèn liên kết tới khóa học hoặc bài khác"
          aria-label="Chèn liên kết"
        >
          <LinkIcon className="h-3.5 w-3.5 sm:mr-1" />
          <span className="hidden sm:inline">Liên kết</span>
        </button>
        <button
          type="button"
          onClick={() => setImageModalOpen(true)}
          className={toolBtn(false)}
          title="Tải & chèn ảnh minh họa"
          aria-label="Chèn ảnh"
        >
          <ImagePlus className="h-3.5 w-3.5 text-stone-600 sm:mr-1" />
          <span className="hidden sm:inline">Ảnh</span>
        </button>
        <button
          type="button"
          onClick={() => setMediaLibraryTarget({ kind: 'insert' })}
          className={toolBtn(false)}
          title="Chọn lại ảnh từ Kho ảnh dùng chung"
          aria-label="Kho ảnh"
        >
          <FolderOpen className="h-3.5 w-3.5 text-stone-600 sm:mr-1" />
          <span className="hidden md:inline">Kho ảnh</span>
        </button>
        <button
          type="button"
          data-testid="open-table-picker-btn"
          onClick={() => setTableModalOpen(true)}
          className={toolBtn(editor.isActive('table'))}
          title="Chèn bảng tùy chọn nhiều hàng, nhiều cột"
          aria-label="Chèn bảng"
        >
          <TableIcon className="h-3.5 w-3.5 text-stone-600 sm:mr-1" />
          <span className="hidden sm:inline">Bảng</span>
        </button>

        <div className="relative" ref={insertMenuRef}>
          <button
            type="button"
            data-testid="insert-block-menu-btn"
            onClick={() => setInsertMenuOpen((v) => !v)}
            className={toolBtn(insertMenuOpen)}
            title="Chèn các khối nội dung chuyên biệt"
          >
            <Plus className="mr-0.5 h-3.5 w-3.5" />
            Khối
            <ChevronDown className="ml-0.5 h-3 w-3 text-stone-400" />
          </button>

          {insertMenuOpen && (
            <div className="absolute left-0 top-full z-40 mt-1 w-56 rounded-lg border border-stone-200 bg-white py-1 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .insertContent(
                      '<div data-ktn-callout="expert" class="ktn-callout ktn-callout-expert"><p><strong>Góc chuyên gia Khổng Tử Nhí:</strong> Chia sẻ nhận định thực tế từ giáo viên bộ môn ở đây.</p></div>'
                    )
                    .run();
                  setInsertMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                Góc chuyên gia (khối xanh)
              </button>
              <button
                type="button"
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .insertContent(
                      '<div data-ktn-callout="tip" class="ktn-callout ktn-callout-tip"><p><strong>Mẹo hay cho ba mẹ:</strong> Nhập lời khuyên ngắn gọn, hữu ích ở đây.</p></div>'
                    )
                    .run();
                  setInsertMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
                Hộp lưu ý / mẹo học
              </button>
              <button
                type="button"
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .insertContent(getInlineCtaHtml(ctaPreset))
                    .run();
                  setInsertMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                <Megaphone className="h-3.5 w-3.5 text-red-700" />
                Thẻ mời tư vấn
              </button>
              <button
                type="button"
                onClick={() => {
                  setInsertMenuOpen(false);
                  setTableModalOpen(true);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                <TableIcon className="h-3.5 w-3.5 text-stone-600" />
                Chèn bảng (tùy chọn hàng × cột)
              </button>
              <button
                type="button"
                onClick={() => {
                  editor.chain().focus().toggleBlockquote().run();
                  setInsertMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                <Quote className="h-3.5 w-3.5 text-amber-700" />
                Trích dẫn nổi bật
              </button>
              <button
                type="button"
                onClick={() => {
                  setInsertMenuOpen(false);
                  setYtModalOpen(true);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                <Youtube className="h-3.5 w-3.5 text-rose-600" />
                Video YouTube
              </button>
              <button
                type="button"
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .insertContent('<details open><summary><strong>Câu hỏi gập mở gọn</strong></summary><p>Nhập nội dung giải đáp ngắn tại đây...</p></details>')
                    .run();
                  setInsertMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                <ChevronDown className="h-3.5 w-3.5 text-stone-600" />
                Khối Hỏi – Đáp gập gọn
              </button>
              <button
                type="button"
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .insertContent(
                      '<table><thead><tr><th>Chương trình tại KTN</th><th>Độ tuổi / Trình độ</th><th>Học phí tham khảo</th></tr></thead><tbody><tr><td>Tiếng Trung Trẻ Em (nhóm nhỏ)</td><td>4 – 18 tuổi</td><td>Từ 360.000đ / tháng</td></tr><tr><td>Tiếng Trung Người Đi Làm 1:1</td><td>Giao tiếp / Công sở</td><td>963.000đ – 1.500.000đ / gói</td></tr><tr><td>Gia sư Sư phạm K12 (1:1)</td><td>Lớp 1 – 12</td><td>Từ 115.000đ / buổi · Bám sát SGK</td></tr></tbody></table>'
                    )
                    .run();
                  setInsertMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                <TableIcon className="h-3.5 w-3.5 text-red-700" />
                Khối Bảng học phí KTN
              </button>
              <button
                type="button"
                data-testid="insert-media-text-btn"
                onClick={() => {
                  insertMediaTextBlock();
                  setInsertMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                <Columns2 className="h-3.5 w-3.5 text-red-700" />
                Nửa ảnh – Nửa chữ (2 cột)
              </button>
            </div>
          )}
        </div>

        <div className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setSourceHtmlDraft(editor.getHTML());
              setSourceModalOpen(true);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-600 hover:bg-stone-100"
            title="Xem hoặc chỉnh nhanh mã HTML"
            aria-label="Mã HTML"
          >
            <Code2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!editor.can().undo()}
            onClick={() => editor.chain().focus().undo().run()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-600 hover:bg-stone-100 disabled:opacity-35"
            title="Quay lại bước trước"
            aria-label="Hoàn tác"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!editor.can().redo()}
            onClick={() => editor.chain().focus().redo().run()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-600 hover:bg-stone-100 disabled:opacity-35"
            title="Làm lại"
            aria-label="Làm lại"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Thanh công cụ phụ khi con trỏ nằm trong bảng */}
      {editor.isActive('table') && (
        <div
          data-testid="table-quick-bar"
          className="flex flex-wrap items-center gap-1.5 border-b border-gray-200 bg-gray-50 px-3 py-2 text-[11px]"
        >
          <span
            data-testid="active-table-size"
            className="rounded-md border border-gray-200 bg-white px-2 py-0.5 font-bold text-gray-900"
          >
            Bảng {activeTableDims.rows}×{activeTableDims.cols}
          </span>

          <label className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-medium text-gray-700">
            <span>Số lượng:</span>
            <select
              data-testid="table-batch-count"
              aria-label="Số hàng hoặc cột thêm/xóa mỗi lần bấm"
              value={tableBatchCount}
              onChange={(e) => setTableBatchCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
              className="bg-transparent font-bold text-gray-900 focus:outline-none"
            >
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            data-testid="table-add-row-before"
            onClick={() => runTableBatch('addRowBefore')}
            className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
          >
            + {tableBatchCount > 1 ? `${tableBatchCount} hàng trên` : 'Hàng trên'}
          </button>
          <button
            type="button"
            data-testid="table-add-row-after"
            onClick={() => runTableBatch('addRowAfter')}
            className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
          >
            + {tableBatchCount > 1 ? `${tableBatchCount} hàng dưới` : 'Hàng dưới'}
          </button>
          <button
            type="button"
            data-testid="table-add-col-before"
            onClick={() => runTableBatch('addColumnBefore')}
            className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
          >
            + {tableBatchCount > 1 ? `${tableBatchCount} cột trái` : 'Cột trái'}
          </button>
          <button
            type="button"
            data-testid="table-add-col-after"
            onClick={() => runTableBatch('addColumnAfter')}
            className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
          >
            + {tableBatchCount > 1 ? `${tableBatchCount} cột phải` : 'Cột phải'}
          </button>

          <button
            type="button"
            data-testid="table-delete-row"
            onClick={() => runTableBatch('deleteRow')}
            className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
          >
            Xóa {tableBatchCount > 1 ? `${tableBatchCount} hàng` : 'hàng'}
          </button>
          <button
            type="button"
            data-testid="table-delete-col"
            onClick={() => runTableBatch('deleteColumn')}
            className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
          >
            Xóa {tableBatchCount > 1 ? `${tableBatchCount} cột` : 'cột'}
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().toggleHeaderRow().run()}
            className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
          >
            Hàng tiêu đề
          </button>
          {canMergeOrSplit && (
            <button
              type="button"
              onClick={() => editor.chain().focus().mergeOrSplit().run()}
              className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
            >
              Gộp / Tách ô
            </button>
          )}
          <button
            type="button"
            onClick={exitTableBlock}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
          >
            <CornerDownRight className="h-3 w-3" />
            Xuống dòng ngoài bảng
          </button>
          <button
            type="button"
            data-testid="table-delete-all"
            onClick={() => editor.chain().focus().deleteTable().run()}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-red-700 hover:bg-gray-100"
          >
            <Trash2 className="h-3 w-3" />
            Xóa bảng
          </button>
        </div>
      )}

      {/* Thanh chỉnh nhanh khi bấm vào ảnh đã chèn */}
      {isImageActive && (
        <div
          data-testid="image-quick-bar"
          className="flex flex-col gap-1.5 border-b border-gray-200 bg-gray-50 px-3 py-2 text-[11px]"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-gray-800">Kích thước:</span>
            {[35, 50, 75, 100].map((pct) => {
              const isSelected = activeImageWidth === pct;
              return (
                <button
                  key={pct}
                  type="button"
                  data-testid={`img-size-${pct}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyImageWidth(pct)}
                  className={`rounded-lg border px-2 py-0.5 font-semibold transition-colors ${
                    isSelected
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-gray-200 bg-white text-gray-800 hover:bg-gray-100'
                  }`}
                >
                  {pct}%
                </button>
              );
            })}
            <input
              type="range"
              min={20}
              max={activeImageLayout === 'wrap-left' || activeImageLayout === 'wrap-right' ? 65 : 100}
              step={5}
              value={activeImageWidth}
              onChange={(e) => applyImageWidth(Number(e.target.value))}
              data-testid="img-size-slider"
              aria-label="Tỉ lệ chiều rộng ảnh"
              className="mx-1 h-1.5 w-24 accent-red-800 cursor-pointer"
            />
            <span className="min-w-[32px] font-bold text-stone-700">{activeImageWidth}%</span>

            <span className="mx-0.5 h-4 w-px bg-gray-300" />
            <span className="font-bold text-gray-800">Bố cục:</span>
            {(
              [
                { id: 'left', label: 'Trái' },
                { id: 'center', label: 'Giữa' },
                { id: 'right', label: 'Phải' },
                { id: 'wrap-left', label: 'Ảnh trái · Chữ ôm' },
                { id: 'wrap-right', label: 'Ảnh phải · Chữ ôm' },
              ] as Array<{ id: KtnImageLayout; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`img-layout-${opt.id}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyImageLayout(opt.id)}
                className={`rounded-lg border px-2 py-0.5 font-semibold transition-colors ${
                  activeImageLayout === opt.id
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-gray-200 bg-white text-gray-800 hover:bg-gray-100'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <button
              type="button"
              data-testid="img-convert-media-text"
              onMouseDown={(e) => e.preventDefault()}
              onClick={convertActiveImageToMediaText}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-0.5 font-bold text-red-900 hover:bg-red-100"
              title="Đổi ảnh thành khối 2 cột: nửa ảnh, nửa chữ"
            >
              <Columns2 className="h-3 w-3" />
              Nửa ảnh · Nửa chữ
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-gray-900">Mô tả ảnh:</span>
            <input
              type="text"
              value={activeImageAlt}
              onChange={(e) =>
                editor.chain().updateAttributes('image', { alt: e.target.value }).run()
              }
              placeholder="Nhập mô tả ngắn cho Google hiểu ảnh..."
              className="min-h-[30px] flex-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-900 focus:border-gray-900 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setMediaLibraryTarget({ kind: 'replaceImage' })}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 font-semibold text-gray-800 hover:bg-gray-100"
            >
              <FolderOpen className="h-3 w-3" />
              Đổi ảnh
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().deleteSelection().run()}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 font-semibold text-red-700 hover:bg-gray-100"
            >
              <Trash2 className="h-3 w-3" />
              Xóa ảnh
            </button>
          </div>
        </div>
      )}

      {/* Thanh chỉnh nhanh khi đang ở trong khối Nửa ảnh – Nửa chữ */}
      {isMediaTextActive && activeMediaTextPos !== null && (
        <div
          data-testid="media-text-quick-bar"
          className="flex flex-col gap-1.5 border-b border-gray-200 bg-gray-50 px-3 py-2 text-[11px]"
        >
          <input
            ref={mediaTextFileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,.avif,.heic,.heif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file && activeMediaTextPos !== null) {
                void uploadFileForMediaText(file, activeMediaTextPos);
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-gray-900">Nửa ảnh – Nửa chữ:</span>
            <button
              type="button"
              data-testid="media-text-pos-left"
              onClick={() =>
                editor.chain().focus().updateAttributes('ktnMediaText', { position: 'left' }).run()
              }
              className={`rounded-lg border px-2 py-0.5 font-semibold ${
                activeMediaTextPosSide === 'left'
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-gray-200 bg-white text-gray-800 hover:bg-gray-100'
              }`}
            >
              Ảnh trái · Chữ phải
            </button>
            <button
              type="button"
              data-testid="media-text-pos-right"
              onClick={() =>
                editor.chain().focus().updateAttributes('ktnMediaText', { position: 'right' }).run()
              }
              className={`rounded-lg border px-2 py-0.5 font-semibold ${
                activeMediaTextPosSide === 'right'
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-gray-200 bg-white text-gray-800 hover:bg-gray-100'
              }`}
            >
              Chữ trái · Ảnh phải
            </button>

            <span className="mx-0.5 h-4 w-px bg-gray-300" />
            <span className="font-bold text-gray-800">Tỉ lệ:</span>
            {(
              [
                { id: '35', label: '35 / 65' },
                { id: '50', label: '50 / 50' },
                { id: '60', label: '60 / 40' },
              ] as Array<{ id: KtnMediaTextRatio; label: string }>
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                data-testid={`media-text-ratio-${r.id}`}
                onClick={() =>
                  editor.chain().focus().updateAttributes('ktnMediaText', { ratio: r.id }).run()
                }
                className={`rounded-lg border px-2 py-0.5 font-semibold ${
                  activeMediaTextRatio === r.id
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-gray-200 bg-white text-gray-800 hover:bg-gray-100'
                }`}
              >
                {r.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => mediaTextFileInputRef.current?.click()}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
            >
              <Upload className="h-3 w-3" />
              Tải ảnh
            </button>
            <button
              type="button"
              onClick={() => setMediaLibraryTarget({ kind: 'mediaText', pos: activeMediaTextPos })}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
            >
              <FolderOpen className="h-3 w-3" />
              Kho ảnh
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-gray-800">Mô tả ảnh:</span>
            <input
              type="text"
              value={activeMediaTextAlt}
              onChange={(e) =>
                editor.chain().updateAttributes('ktnMediaText', { alt: e.target.value }).run()
              }
              placeholder="Nhập mô tả ảnh (Alt)..."
              className="min-h-[28px] flex-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-900 focus:border-gray-900 focus:outline-none"
            />
            <button
              type="button"
              data-testid="media-text-unwrap"
              onClick={unwrapActiveMediaText}
              className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
            >
              Tách về ảnh thường
            </button>
            <button
              type="button"
              onClick={() => exitCustomBlock('ktnMediaText')}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
            >
              <CornerDownRight className="h-3 w-3" />
              Xuống dòng ngoài khối
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().deleteNode('ktnMediaText').run()}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-red-700 hover:bg-gray-100"
            >
              <Trash2 className="h-3 w-3" />
              Xóa khối
            </button>
          </div>
        </div>
      )}

      {/* Thanh chỉnh nhanh khi đang đặt con trỏ trong Hộp lưu ý / Góc chuyên gia / Thẻ tư vấn */}
      {(editor.isActive('ktnCallout') || editor.isActive('ktnInlineCta')) && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px]">
          <span className="font-bold text-gray-900">
            {editor.isActive('ktnCallout')
              ? activeCalloutVariant === 'expert'
                ? 'Đang ở Góc chuyên gia:'
                : 'Đang ở Hộp lưu ý:'
              : 'Đang ở Thẻ tư vấn:'}
          </span>
          {editor.isActive('ktnCallout') && (
            <button
              type="button"
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .updateAttributes('ktnCallout', {
                    variant: activeCalloutVariant === 'expert' ? 'tip' : 'expert',
                  })
                  .run()
              }
              className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
            >
              {activeCalloutVariant === 'expert'
                ? 'Đổi sang Hộp lưu ý'
                : 'Đổi sang Góc chuyên gia'}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exitCustomBlock(editor.isActive('ktnCallout') ? 'ktnCallout' : 'ktnInlineCta')
            }
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-gray-800 hover:bg-gray-100"
          >
            <CornerDownRight className="h-3 w-3" />
            Xuống dòng ngoài hộp
          </button>
          <button
            type="button"
            onClick={() =>
              editor
                .chain()
                .focus()
                .deleteNode(editor.isActive('ktnCallout') ? 'ktnCallout' : 'ktnInlineCta')
                .run()
            }
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-0.5 font-semibold text-red-700 hover:bg-gray-100"
          >
            <Trash2 className="h-3 w-3" />
            Xóa hộp
          </button>
        </div>
      )}
      </div>

      <style>{`
        .ktn-article-editor-prose h2 { font-size: 1.3rem; font-weight: 800; margin: 1.1rem 0 0.5rem; color: #111827; }
        .ktn-article-editor-prose h3 { font-size: 1.1rem; font-weight: 700; margin: 0.9rem 0 0.4rem; color: #1f2937; }
        .ktn-article-editor-prose p { margin: 0 0 0.7rem; }
        .ktn-article-editor-prose ul { list-style: disc; padding-left: 1.4rem; margin: 0 0 0.75rem; }
        .ktn-article-editor-prose ol { list-style: decimal; padding-left: 1.4rem; margin: 0 0 0.75rem; }
        .ktn-article-editor-prose blockquote { border-left: 3px solid #d1d5db; background: #f9fafb; padding: 0.6rem 0.9rem; border-radius: 0 0.5rem 0.5rem 0; margin: 0.8rem 0; font-style: italic; }
        .ktn-article-editor-prose hr { border: 0; border-top: 1px solid #e5e7eb; margin: 1rem 0; }
        .ktn-article-editor-prose code { background: #f3f4f6; padding: 0.1rem 0.35rem; border-radius: 0.3rem; font-size: 0.88em; }
        .ktn-article-editor-prose a { color: #b91c1c; font-weight: 600; text-decoration: underline; }
        .ktn-article-editor-prose img { max-width: 100%; border-radius: 0.75rem; margin: 0.75rem auto; display: block; border: 1px solid #e5e7eb; cursor: pointer; }
        .ktn-article-editor-prose img.ProseMirror-selectednode { outline: 2px solid #991b1b; outline-offset: 2px; }
        .ktn-article-editor-prose .tableWrapper { overflow-x: auto; max-width: 100%; margin: 0.8rem 0; }
        .ktn-article-editor-prose table { width: 100%; min-width: 100%; border-collapse: collapse; table-layout: auto; margin: 0; font-size: 0.85rem; }
        .ktn-article-editor-prose th { background: #f9fafb; color: #111827; padding: 0.5rem 0.65rem; border: 1px solid #e5e7eb; text-align: left; font-weight: 600; min-width: 72px; vertical-align: top; }
        .ktn-article-editor-prose td { padding: 0.5rem 0.65rem; border: 1px solid #e5e7eb; min-width: 72px; vertical-align: top; }
        .ktn-article-editor-prose .selectedCell { background: rgba(185, 28, 28, 0.08); }
        .ktn-article-editor-prose .ktn-callout { margin: 0.8rem 0; padding: 0.8rem 1rem; border-radius: 0.65rem; border: 1px solid #e5e7eb; border-left: 3px solid #111827; background: #f9fafb; }
        .ktn-article-editor-prose .ktn-callout-expert { border-color: #e5e7eb; border-left: 3px solid #b91c1c; background: #f9fafb; }
        .ktn-article-editor-prose .ktn-inline-cta { margin: 0.85rem 0; padding: 0.8rem 1rem; border-radius: 0.65rem; border: 1px solid #e5e7eb; border-left: 3px solid #b91c1c; background: #f9fafb; }
        .ktn-article-editor-prose iframe { width: 100%; aspect-ratio: 16/9; border-radius: 0.75rem; border: 0; margin: 0.8rem 0; }
        .ktn-article-editor-prose mark { background: #fef08a; padding: 0.05rem 0.25rem; border-radius: 0.2rem; }
        .ktn-article-editor-prose details { border: 1px solid #e5e7eb; border-radius: 0.65rem; padding: 0.65rem 0.85rem; margin: 0.75rem 0; background: #fafafa; }
        .ktn-article-editor-prose summary { font-weight: 700; cursor: pointer; }
        .ktn-article-editor-prose p.is-editor-empty:first-child::before { content: attr(data-placeholder); color: #a8a29e; float: left; height: 0; pointer-events: none; }
        ${buildBlogImageLayoutCss('.ktn-article-editor-prose')}
      `}</style>
      <BubbleMenu
        editor={editor}
        className="flex items-center gap-0.5 rounded-lg border border-stone-200 bg-white p-1 shadow-lg"
      >
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={`px-2 py-1 rounded text-xs font-bold ${editor.isActive('bold') ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'}`}
        >
          B
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={`px-2 py-1 rounded text-xs italic ${editor.isActive('italic') ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'}`}
        >
          I
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHighlight().run()}
          className={`px-2 py-1 rounded text-xs font-semibold ${editor.isActive('highlight') ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'}`}
        >
          Đánh dấu
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={`px-2 py-1 rounded text-xs font-bold ${editor.isActive('heading', { level: 2 }) ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'}`}
        >
          H2
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          className={`px-2 py-1 rounded text-xs font-bold ${editor.isActive('heading', { level: 3 }) ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'}`}
        >
          H3
        </button>
        <button
          type="button"
          onClick={openLinkModal}
          className={`px-2 py-1 rounded text-xs font-semibold ${editor.isActive('link') ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'}`}
        >
          Link
        </button>
      </BubbleMenu>

      {slashOpen && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs">
          <span className="font-bold text-stone-500 mr-1">Chèn nhanh:</span>
          <button type="button" onClick={() => handleInsertSlashTemplate('', 'h2')} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-semibold hover:bg-stone-100">Đề mục H2</button>
          <button type="button" onClick={() => handleInsertSlashTemplate('', 'h3')} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-semibold hover:bg-stone-100">Mục nhỏ H3</button>
          <button type="button" onClick={() => handleInsertSlashTemplate('', 'media')} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-semibold hover:bg-stone-100">Ảnh từ Kho</button>
          <button type="button" onClick={() => handleInsertSlashTemplate('', 'media-text')} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-semibold hover:bg-stone-100">Nửa ảnh · Nửa chữ</button>
          <button type="button" onClick={() => handleInsertSlashTemplate('', 'table')} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-semibold hover:bg-stone-100">Bảng so sánh</button>
          <button type="button" onClick={() => handleInsertSlashTemplate('<div data-ktn-callout="expert" class="ktn-callout ktn-callout-expert"><p><strong>Góc chuyên gia Khổng Tử Nhí:</strong> Nhận định từ giáo viên bộ môn.</p></div>')} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-semibold hover:bg-stone-100">Góc chuyên gia</button>
          <button type="button" onClick={() => handleInsertSlashTemplate(getInlineCtaHtml(ctaPreset))} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-semibold hover:bg-stone-100">Thẻ mời tư vấn</button>
          <button type="button" onClick={() => setSlashOpen(false)} className="ml-auto text-stone-400 hover:text-stone-700">Đóng</button>
        </div>
      )}

      <EditorContent editor={editor} />

      <div
        className={
          isDoc
            ? 'flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 py-2.5 text-[11px] text-stone-400'
            : 'flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-stone-200 bg-stone-50/70 px-4 py-2 text-[11px] text-stone-500'
        }
      >
        <span className="font-medium text-stone-500">
          {livePlainWords} từ · ~{liveReadMin} phút đọc
        </span>
        <span className="hidden sm:inline">Ctrl+V để dán ảnh hoặc nội dung từ Word / ChatGPT</span>
      </div>

      {/* Hộp thoại chèn ảnh */}
      {imageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-stone-900">Chèn ảnh minh họa</h3>
              <button
                type="button"
                onClick={() => setImageModalOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,.avif,.heic,.heif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadImageFile(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={imgUploading}
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[76px] w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 p-3 text-xs font-bold text-stone-700 hover:border-red-400 hover:bg-red-50/40"
            >
              {imgUploading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin text-red-800" />
                  <span>Đang nén nhẹ &amp; tải ảnh lên...</span>
                </>
              ) : (
                <>
                  <Upload className="h-5 w-5 text-red-800" />
                  <span>Bấm để chọn ảnh từ máy (tự nén nhẹ cho web)</span>
                </>
              )}
            </button>

            {imgUrl && (
              <img
                src={resolveUploadedMediaUrl(imgUrl)}
                alt={imgAlt || 'Xem trước ảnh'}
                className="max-h-40 w-full rounded-xl border border-stone-200 object-contain"
              />
            )}

            <div>
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                Hoặc dán đường dẫn ảnh có sẵn
              </label>
              <input
                type="text"
                value={imgUrl}
                onChange={(e) => setImgUrl(e.target.value)}
                placeholder="https://..."
                className="min-h-[38px] w-full rounded-xl border border-stone-300 px-3 text-xs focus:border-red-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                Mô tả ảnh (bắt buộc để Google hiểu nội dung ảnh) *
              </label>
              <input
                type="text"
                value={imgAlt}
                onChange={(e) => setImgAlt(e.target.value)}
                placeholder="VD: Cô giáo hướng dẫn bé luyện viết chữ Hán"
                className="min-h-[38px] w-full rounded-xl border border-stone-300 px-3 text-xs focus:border-red-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                Chú thích nhỏ dưới ảnh (không bắt buộc)
              </label>
              <input
                type="text"
                value={imgCaption}
                onChange={(e) => setImgCaption(e.target.value)}
                placeholder="VD: Lớp học tương tác nhóm nhỏ tại Học Viện Khổng Tử Nhí"
                className="min-h-[38px] w-full rounded-xl border border-stone-300 px-3 text-xs focus:border-red-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-stone-700">
                Kiểu hiển thị khi chèn
              </label>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {(
                  [
                    { id: 'center-100', label: 'Đầy khung (100%)' },
                    { id: 'center-60', label: 'Vừa giữa (60%)' },
                    { id: 'left-60', label: 'Căn trái (60%)' },
                    { id: 'right-60', label: 'Căn phải (60%)' },
                    { id: 'wrap-left', label: 'Ảnh trái · Chữ ôm' },
                    { id: 'wrap-right', label: 'Ảnh phải · Chữ ôm' },
                    { id: 'media-text', label: 'Nửa ảnh · Nửa chữ' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`img-preset-${preset.id}`}
                    onClick={() => setImgInsertPreset(preset.id)}
                    className={`rounded-xl border px-2.5 py-2 text-left text-[11px] font-bold transition ${
                      imgInsertPreset === preset.id
                        ? 'border-red-800 bg-red-50 text-red-900'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setImgInsertPreset('center-100');
                  setImageModalOpen(false);
                }}
                className="min-h-[38px] rounded-xl border border-stone-300 px-3.5 text-xs font-bold text-stone-700"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleInsertImage}
                className="min-h-[38px] rounded-xl bg-red-800 px-4 text-xs font-bold text-white hover:bg-red-900"
              >
                Chèn vào bài
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hộp thoại chèn liên kết nội bộ / ngoài */}
      {linkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-stone-900">Chèn liên kết trong bài</h3>
              <button
                type="button"
                onClick={() => setLinkModalOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="Chữ hiển thị (nếu chưa bôi đen đoạn chữ)"
                className="min-h-[38px] w-full rounded-xl border border-stone-300 px-3 text-xs focus:border-red-500 focus:outline-none"
              />
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="Đường dẫn (VD: /tu-van hoặc https://...)"
                className="min-h-[38px] w-full rounded-xl border border-stone-300 px-3 text-xs focus:border-red-500 focus:outline-none"
              />
              {!isDemoMode && (
                <label className="flex items-center gap-2 text-xs text-stone-700 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkTrackingToggle}
                    onChange={(e) => setLinkTrackingToggle(e.target.checked)}
                    className="rounded border-stone-300 accent-red-800"
                  />
                  <span>Tự bọc thành link /go/... để đếm lượt người đọc bấm</span>
                </label>
              )}
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-600">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={linkNofollow} onChange={(e) => setLinkNofollow(e.target.checked)} className="rounded border-stone-300" />
                  Không truyền điểm SEO (nofollow)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={linkSponsored} onChange={(e) => setLinkSponsored(e.target.checked)} className="rounded border-stone-300" />
                  Link tài trợ (sponsored)
                </label>
              </div>
              <div className="flex justify-end gap-2">
                {editor.isActive('link') && (
                  <button
                    type="button"
                    onClick={() => void handleApplyLink('')}
                    className="min-h-[36px] rounded-xl border border-gray-200 bg-white px-3 text-xs font-bold text-red-700 hover:bg-gray-50"
                  >
                    Gỡ liên kết
                  </button>
                )}
                <button
                  type="button"
                  disabled={linkSavingShort}
                  onClick={() => void handleApplyLink(linkUrl)}
                  className="min-h-[36px] rounded-xl bg-red-800 px-4 text-xs font-bold text-white disabled:opacity-60"
                >
                  {linkSavingShort ? 'Đang tạo link...' : 'Áp dụng'}
                </button>
              </div>
            </div>

            <div className="border-t border-stone-200 pt-2.5">
              <p className="mb-1.5 text-[11px] font-bold text-stone-600">
                Chọn nhanh các trang của Khổng Tử Nhí (bấm 1 chạm):
              </p>
              <div className="space-y-1">
                {KTN_INTERNAL_LINKS.map((item) => (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => handleApplyLink(item.href, linkLabel || item.label)}
                    className="flex w-full items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs font-semibold text-stone-800 hover:border-red-300 hover:bg-red-50/50"
                  >
                    <span>{item.label}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                  </button>
                ))}
              </div>
            </div>

            {publicPosts.length > 0 && (
              <div className="border-t border-stone-200 pt-2.5">
                <p className="mb-1.5 text-[11px] font-bold text-stone-600">
                  Hoặc nối sang bài cẩm nang khác đã đăng:
                </p>
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
                  <input
                    type="text"
                    value={linkSearch}
                    onChange={(e) => setLinkSearch(e.target.value)}
                    placeholder="Gõ tìm tên bài viết..."
                    className="min-h-[34px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-8 pr-3 text-xs focus:border-red-500 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {filteredPublicPosts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        handleApplyLink(`/blog/${p.slug}`, linkLabel || p.title)
                      }
                      className="flex w-full items-center justify-between rounded-xl border border-stone-200 px-3 py-1.5 text-left text-[11.5px] font-medium text-stone-800 hover:bg-stone-50"
                    >
                      <span className="line-clamp-1">{p.title}</span>
                    </button>
                  ))}
                  {filteredPublicPosts.length === 0 && (
                    <p className="py-2 text-center text-[11px] text-stone-500">
                      Không tìm thấy bài phù hợp.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Hộp thoại nhúng YouTube */}
      {ytModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-stone-900">Chèn video YouTube</h3>
              <button
                type="button"
                onClick={() => setYtModalOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              placeholder="Dán link YouTube (VD: https://youtu.be/...)"
              className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs focus:border-red-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setYtModalOpen(false)}
                className="min-h-[38px] rounded-xl border border-stone-300 px-3.5 text-xs font-bold text-stone-700"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleInsertYoutube}
                className="min-h-[38px] rounded-xl bg-red-800 px-4 text-xs font-bold text-white"
              >
                Chèn video
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hộp thoại sửa nhanh mã HTML */}
      {sourceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl space-y-3 rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-stone-900">Xem &amp; chỉnh sửa mã HTML thân bài</h3>
              <button
                type="button"
                onClick={() => setSourceModalOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={12}
              value={sourceHtmlDraft}
              onChange={(e) => setSourceHtmlDraft(e.target.value)}
              spellCheck={false}
              className="w-full rounded-xl border border-stone-300 p-3 font-mono text-xs text-stone-900 focus:border-stone-800 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSourceModalOpen(false)}
                className="min-h-[36px] rounded-xl border border-stone-300 px-3.5 text-xs font-bold text-stone-700"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  editor.commands.setContent(sourceHtmlDraft, { emitUpdate: true });
                  setSourceModalOpen(false);
                }}
                className="min-h-[36px] rounded-xl bg-red-800 px-4 text-xs font-bold text-white"
              >
                Áp dụng mã HTML
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hộp thoại chọn kích thước & chèn bảng nhiều hàng/cột */}
      {tableModalOpen && (
        <div
          data-testid="table-picker-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Chèn bảng nhiều hàng, nhiều cột"
        >
          <div className="w-full max-w-sm space-y-3.5 rounded-2xl border border-stone-200 bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-stone-900">Chèn bảng nội dung</h3>
                <p className="text-[11px] text-stone-500">Chọn nhanh bằng ô hoặc nhập số hàng, số cột bất kỳ</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTableHoverGrid(null);
                  setTableModalOpen(false);
                }}
                aria-label="Đóng"
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Lưới 8×8 chọn nhanh bằng chuột */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-stone-700">
                <span>Chọn nhanh:</span>
                <span className="text-red-700">
                  {tableHoverGrid
                    ? `${tableHoverGrid.rows} hàng × ${tableHoverGrid.cols} cột`
                    : `${tableRowsInput} hàng × ${tableColsInput} cột`}
                </span>
              </div>
              <div
                onMouseLeave={() => setTableHoverGrid(null)}
                className="inline-grid grid-cols-8 gap-1 rounded-xl border border-stone-200 bg-stone-50 p-2 w-full"
              >
                {Array.from({ length: 8 }, (_, rIdx) =>
                  Array.from({ length: 8 }, (_, cIdx) => {
                    const r = rIdx + 1;
                    const c = cIdx + 1;
                    const active = tableHoverGrid
                      ? r <= tableHoverGrid.rows && c <= tableHoverGrid.cols
                      : false;
                    return (
                      <button
                        key={`${r}-${c}`}
                        type="button"
                        onMouseEnter={() => setTableHoverGrid({ rows: r, cols: c })}
                        onClick={() => handleInsertCustomTable(r, c)}
                        aria-label={`Chèn bảng ${r} hàng ${c} cột`}
                        className={`h-5 rounded border transition-colors ${
                          active
                            ? 'border-red-700 bg-red-700/15'
                            : 'border-stone-200 bg-white hover:border-stone-400'
                        }`}
                      />
                    );
                  })
                )}
              </div>
            </div>

            {/* Nhập số hàng × số cột tùy ý (lên đến 30 hàng × 12 cột) */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  Số hàng (1–30)
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  data-testid="table-rows-input"
                  value={tableRowsInput}
                  onChange={(e) =>
                    setTableRowsInput(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                  }
                  className="h-9 w-full rounded-xl border border-stone-300 px-3 text-xs font-semibold text-stone-900 focus:border-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  Số cột (1–12)
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  data-testid="table-cols-input"
                  value={tableColsInput}
                  onChange={(e) =>
                    setTableColsInput(Math.max(1, Math.min(12, Number(e.target.value) || 1)))
                  }
                  className="h-9 w-full rounded-xl border border-stone-300 px-3 text-xs font-semibold text-stone-900 focus:border-stone-900 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-700">
              <input
                type="checkbox"
                checked={tableWithHeader}
                onChange={(e) => setTableWithHeader(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 accent-red-800"
              />
              Có hàng tiêu đề ở dòng đầu (in đậm)
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setTableHoverGrid(null);
                  setTableModalOpen(false);
                }}
                className="min-h-[36px] rounded-xl border border-stone-300 px-3.5 text-xs font-bold text-stone-700"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="confirm-insert-table-btn"
                onClick={() => handleInsertCustomTable(tableRowsInput, tableColsInput)}
                className="min-h-[36px] rounded-xl bg-red-800 px-4 text-xs font-bold text-white hover:bg-red-900"
              >
                Chèn bảng ngay
              </button>
            </div>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        {mediaLibraryTarget && (
          <LazyBlogMediaLibraryModal
            open={Boolean(mediaLibraryTarget)}
            onClose={() => setMediaLibraryTarget(null)}
            onSelect={(item) => {
              const url = restoreRemoteUploadedMediaUrl(item.fileUrl);
              const alt = item.altText || item.fileName || 'Hình ảnh KTN';
              if (mediaLibraryTarget.kind === 'replaceImage') {
                editor.chain().focus().updateAttributes('image', { src: url, alt }).run();
              } else if (mediaLibraryTarget.kind === 'mediaText') {
                const targetNode = editor.state.doc.nodeAt(mediaLibraryTarget.pos);
                if (targetNode && targetNode.type.name === 'ktnMediaText') {
                  const tr = editor.state.tr.setNodeMarkup(mediaLibraryTarget.pos, undefined, {
                    ...targetNode.attrs,
                    src: url,
                    alt: String(targetNode.attrs.alt || '').trim() || alt,
                  });
                  editor.view.dispatch(tr);
                }
              } else {
                editor.chain().focus().setImage({ src: url, alt }).run();
              }
              setMediaLibraryTarget(null);
            }}
          />
        )}
      </Suspense>
    </div>
  );
};

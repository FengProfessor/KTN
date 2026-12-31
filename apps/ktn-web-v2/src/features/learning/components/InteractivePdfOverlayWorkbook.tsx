import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutGrid,
  LayoutList,
  Loader2,
  Maximize2,
  MessageCircle,
  MessageSquare,
  Mic,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  Video,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { VoiceRecorder } from '@/features/chat/components/VoiceRecorder';
import { formatChatTimestamp } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import type { KtnLearningMaterial, KtnUserSession } from '@/types/ktn.types';
import type {
  SbtInteractiveWorksheet,
  SbtQuestion,
} from '../data/hskInteractiveWorksheets';
import type {
  HskPdfOverlayConfig,
  PdfAudioLineCue,
  PdfOverlayPage,
  PdfPracticeItemPin,
} from '../data/hskPdfOverlays';
import {
  getWorkbookRolloutFlags,
  type WorkbookRolloutFlags,
} from '../config/workbookRolloutConfig';
import {
  getCachedPdfDocument,
  loadCachedPdfDocument,
  MAX_PDF_CANVAS_PIXELS,
  paintCanvasWatermarks,
  type PdfJsDocument,
  type PdfJsPage,
} from '../lib/pdfCanvasEngine';
import { buildLearnerWatermarkLines } from '../utils/watermark';
import type { InlineSbtAudioTrack } from './InlineSbtWorkbookViewer';

const EMPTY_ATTACHED_FILES: OverlayAttachedFile[] = [];

export interface OverlayAttachedFile {
  name: string;
  size: number;
  mimeType: string;
  previewUrl?: string;
}

interface InteractivePdfOverlayWorkbookProps {
  overlayConfig: HskPdfOverlayConfig;
  worksheet?: SbtInteractiveWorksheet | null;
  sbtMaterial: KtnLearningMaterial;
  audioTracks: InlineSbtAudioTrack[];
  audioCategoryFilter?: 'mp3_sbt' | 'mp3_sgk' | 'all';
  rolloutFlags?: WorkbookRolloutFlags;
  hideSubmitBar?: boolean;
  missingAudioNoticeVi?: string;
  user?: KtnUserSession | null;
  isSubmitting: boolean;
  submittedAt?: string | null;
  submitError?: string | null;
  attachedFiles?: OverlayAttachedFile[];
  onPickPhotoFiles?: (files: FileList) => void;
  onAttachVoiceRecording?: (blob: Blob, durationSec: number, previewUrl: string) => void;
  onRemoveAttachedFile?: (index: number) => void;
  onOpenFullPdf?: (material: KtnLearningMaterial, pdfPage?: number) => void;
  onSwitchToCardMode?: () => void;
  onAskInForum?: (prefill: { title: string; topicTag?: string }) => void;
  onSubmitWorksheetResult: (summaryText: string, structuredAnswers?: Record<string, unknown>) => Promise<void> | void;
}

type ActivePopoverItem =
  | { kind: 'question'; question: SbtQuestion }
  | { kind: 'practice'; practice: PdfPracticeItemPin; printedPage: number };

function isMockExamBundle(
  overlayConfig: Pick<HskPdfOverlayConfig, 'key'>,
  worksheet?: Pick<SbtInteractiveWorksheet, 'key' | 'titleVi' | 'titleZh'> | null
): boolean {
  if (overlayConfig.key?.startsWith('mock:')) return true;
  if (worksheet?.key?.startsWith('mock:')) return true;
  const title = `${worksheet?.titleVi || ''} ${worksheet?.titleZh || ''}`.toLowerCase();
  return title.includes('mock') || title.includes('đề thi thử') || title.includes('模拟');
}

function normalizeDraftEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

function getBaseDraftKey(
  courseId: string,
  lessonNum: number,
  options?: { isSgk?: boolean; isMock?: boolean }
): string {
  if (options?.isSgk) {
    return `ktn_sgk_ws_v1_${courseId}_L${lessonNum}`;
  }
  if (options?.isMock) {
    return `ktn_mock_ws_v1_${courseId}`;
  }
  return `ktn_sbt_ws_v1_${courseId}_L${lessonNum}`;
}

function getDraftKey(
  courseId: string,
  lessonNum: number,
  options?: { isSgk?: boolean; isMock?: boolean; email?: string | null }
): string {
  const baseKey = getBaseDraftKey(courseId, lessonNum, options);
  const cleanEmail = normalizeDraftEmail(options?.email);
  return cleanEmail ? `${baseKey}:${cleanEmail}` : baseKey;
}

function readDraftAnswers(baseDraftKey: string, email?: string | null): Record<string, string> {
  try {
    const cleanEmail = normalizeDraftEmail(email);
    const scopedKey = cleanEmail ? `${baseDraftKey}:${cleanEmail}` : baseDraftKey;
    const scopedSaved = localStorage.getItem(scopedKey);
    if (scopedSaved !== null) {
      return scopedSaved ? (JSON.parse(scopedSaved) as Record<string, string>) : {};
    }
    if (scopedKey !== baseDraftKey) {
      const legacySaved = localStorage.getItem(baseDraftKey);
      if (legacySaved !== null) {
        return legacySaved ? (JSON.parse(legacySaved) as Record<string, string>) : {};
      }
    }
    return {};
  } catch {
    return {};
  }
}

function formatShortTrackLabel(
  track: InlineSbtAudioTrack,
  tr: (vi: string, en: string) => string
): string {
  const hay = `${track.name || ''} ${track.filename || ''}`;
  if (hay.includes('模拟测试') || hay.includes('Đề thi thử') || hay.includes('sbt-mock')) {
    return tr('Đề thi thử', 'Mock Test');
  }
  if (hay.includes('语音')) return tr('Ngữ âm', 'Phonetics');
  if (hay.includes('模拟测练')) return tr('Luyện đề', 'Practice');
  if (hay.includes('听读练')) return tr('Nghe & Đọc', 'Listen & Read');
  const m = hay.match(/(?:Bài|第)\s*0*(\d+)(?:\s*课)?/i);
  if (
    m &&
    (hay.includes('Nghe hiểu') ||
      hay.includes('第') ||
      hay.includes('Sách bài tập') ||
      hay.includes('sbt-'))
  ) {
    return tr(`Bài ${Number(m[1])} · Nghe`, `Lesson ${Number(m[1])} · Audio`);
  }
  const mSbt = hay.match(/hsk\d+-sbt-0*(\d+)/i);
  if (mSbt) return tr(`Bài ${Number(mSbt[1])} · Nghe`, `Lesson ${Number(mSbt[1])} · Audio`);
  return track.name.replace(/\s*·\s*Nghe.*/i, '').trim() || track.filename || tr('Nghe bài', 'Lesson Audio');
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function formatUniqueCuePinyin(textZh?: string, pinyin?: string): string {
  const cleanPy = String(pinyin || '').trim();
  if (!cleanPy) return '';
  const cleanZh = String(textZh || '').trim();
  if (cleanZh && cleanPy.toLowerCase() === cleanZh.toLowerCase()) return '';
  return cleanPy;
}

function formatDisplayNum(raw: string | number): string {
  const s = String(raw || '').trim();
  if (/^P\d+\.\d+$/i.test(s)) return s.slice(1);
  if (/^TV\d+$/i.test(s)) return `T${s.slice(2)}`;
  return s;
}

function isOpenEndedQuestion(q?: SbtQuestion): boolean {
  return Boolean(
    q?.acceptedAnswers?.some((acc) => String(acc || '').trim() === '*')
  );
}

function isAnswerCorrect(q: SbtQuestion | undefined, rawVal?: string): boolean {
  if (!q) return false;
  const clean = String(rawVal || '').trim().normalize('NFC').toLowerCase();
  if (!clean) return false;
  if (isOpenEndedQuestion(q)) {
    return false;
  }
  return q.acceptedAnswers.some(
    (acc) => String(acc || '').trim().normalize('NFC').toLowerCase() === clean
  );
}

interface OverlayPdfPageCardProps {
  pageCfg: PdfOverlayPage;
  pageIndex: number;
  pdfDoc: PdfJsDocument | null;
  isLoadingDoc: boolean;
  docError: string | null;
  primaryWatermark: string;
  secondaryWatermark: string;
  questionsById: Map<string, SbtQuestion>;
  answers: Record<string, string>;
  isChecked: boolean;
  activePickerQid: string | null;
  activeAudioLabel: string | null;
  activeLineCueId: string | null;
  activeCueProgress: number;
  isCuePreview: boolean;
  activeListeningQid: string | null;
  showLineSync: boolean;
  hidePins: boolean;
  enableVietsubPopovers: boolean;
  enableInlinePhotoVoice: boolean;
  isSgkMode: boolean;
  isMobileViewport: boolean;
  attachedFiles: OverlayAttachedFile[];
  forceRender?: boolean;
  flashingQid?: string | null;
  onPageRendered?: (printedPage: number) => void;
  onPickPhotoFiles?: (files: FileList) => void;
  onAttachVoiceRecording?: (blob: Blob, durationSec: number, previewUrl: string) => void;
  onRemoveAttachedFile?: (index: number) => void;
  onSetPickerQid: (qId: string | null) => void;
  onSelectAnswer: (qId: string, val: string) => void;
  onPlaySlice: (opts: {
    trackMatch: string;
    startSec: number;
    endSec?: number;
    label: string;
  }) => void;
  onOpenPopover: (item: ActivePopoverItem) => void;
}

const OverlayPdfPageCard: React.FC<OverlayPdfPageCardProps> = React.memo(({
  pageCfg,
  pageIndex,
  pdfDoc,
  isLoadingDoc,
  docError,
  primaryWatermark,
  secondaryWatermark,
  questionsById,
  answers,
  isChecked,
  activePickerQid,
  activeAudioLabel,
  activeLineCueId,
  activeCueProgress,
  isCuePreview,
  activeListeningQid,
  showLineSync,
  hidePins,
  enableVietsubPopovers,
  enableInlinePhotoVoice,
  isSgkMode,
  isMobileViewport,
  attachedFiles,
  forceRender = false,
  flashingQid = null,
  onPageRendered,
  onPickPhotoFiles,
  onAttachVoiceRecording,
  onRemoveAttachedFile,
  onSetPickerQid,
  onSelectAnswer,
  onPlaySlice,
  onOpenPopover,
}) => {
  const { tr } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const renderTaskRef = useRef<{ cancel?: () => void } | null>(null);
  const [shouldRender, setShouldRender] = useState<boolean>(pageIndex < 3 || forceRender);
  const [renderedPage, setRenderedPage] = useState<string | undefined>(undefined);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [canvasAspectRatio, setCanvasAspectRatio] = useState<string | undefined>(undefined);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState<boolean>(false);
  const [showPageGuide, setShowPageGuide] = useState<boolean>(false);

  const cropTop = pageCfg.cropY?.top ?? 0;
  const cropBot = pageCfg.cropY?.bottom ?? 100;
  const cropSpan = Math.max(5, cropBot - cropTop);
  const mapY = (y: number) => ((y - cropTop) / cropSpan) * 100;
  const mapH = (h: number) => (h / cropSpan) * 100;

  useEffect(() => {
    if (forceRender && !shouldRender) {
      setShouldRender(true);
    }
  }, [forceRender, shouldRender]);

  const compactPageTitle = useMemo(() => {
    const nums = pageCfg.questionOverlays
      .map((ov) => questionsById.get(ov.questionId)?.num)
      .filter((n): n is NonNullable<typeof n> => n !== undefined && n !== null && String(n).trim() !== '');
    if (nums.length > 0 && nums.every((n) => /^P\d+\.\d+$/i.test(String(n)))) {
      return tr(
        `Trang ${pageCfg.printedPage} · Ngữ âm (${nums.length} câu)`,
        `Page ${pageCfg.printedPage} · Phonetics (${nums.length} items)`
      );
    }
    if (nums.length > 0 && nums.every((n) => /^TV\d+$/i.test(String(n)))) {
      return tr(
        `Trang ${pageCfg.printedPage} · Từ vựng 1–${nums.length}`,
        `Page ${pageCfg.printedPage} · Vocabulary 1–${nums.length}`
      );
    }
    if (nums.length >= 2) {
      return tr(
        `Trang ${pageCfg.printedPage} · Câu ${formatDisplayNum(nums[0])}–${formatDisplayNum(
          nums[nums.length - 1]
        )}`,
        `Page ${pageCfg.printedPage} · Q${formatDisplayNum(nums[0])}–${formatDisplayNum(
          nums[nums.length - 1]
        )}`
      );
    }
    if (nums.length === 1) {
      return tr(
        `Trang ${pageCfg.printedPage} · Câu ${formatDisplayNum(nums[0])}`,
        `Page ${pageCfg.printedPage} · Q${formatDisplayNum(nums[0])}`
      );
    }
    if (pageCfg.inlineAction === 'photo_writing') {
      return tr(`Trang ${pageCfg.printedPage} · Viết 📷`, `Page ${pageCfg.printedPage} · Write 📷`);
    }
    return tr(`Trang ${pageCfg.printedPage}`, `Page ${pageCfg.printedPage}`);
  }, [pageCfg.printedPage, pageCfg.inlineAction, pageCfg.questionOverlays, questionsById, tr]);

  const pinDensity = useMemo<'ultra' | 'compact' | 'medium' | 'normal'>(() => {
    const pts = pageCfg.questionOverlays
      .map((ov) => ov.playPos || ov.infoPos)
      .filter((p): p is { x: number; y: number } => Boolean(p));
    let minDy = 999;
    for (let i = 0; i < pts.length; i += 1) {
      for (let j = i + 1; j < pts.length; j += 1) {
        if (Math.abs(pts[i].x - pts[j].x) < 12) {
          minDy = Math.min(minDy, Math.abs(pts[i].y - pts[j].y));
        }
      }
    }
    if (minDy < 2.45) return 'ultra';
    if (minDy < 2.85) return 'compact';
    if (minDy < 3.5) return 'medium';
    return 'normal';
  }, [pageCfg.questionOverlays]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShouldRender(true);
      return;
    }

    const renderObs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldRender(true);
        }
      },
      { rootMargin: '1400px 0px' }
    );

    const evictObs = new IntersectionObserver(
      (entries) => {
        const isOutside = entries.some((e) => {
          if (e.isIntersecting) return false;
          const top = e.boundingClientRect?.top ?? 0;
          const height = e.boundingClientRect?.height ?? 0;
          // Guard against synthetic zero-rect observers during initial mount
          if (top === 0 && height === 0) return false;
          return true;
        });
        if (isOutside && !forceRender) {
          setShouldRender(false);
        }
      },
      { rootMargin: '2800px 0px' }
    );

    renderObs.observe(node);
    evictObs.observe(node);
    return () => {
      renderObs.disconnect();
      evictObs.disconnect();
    };
  }, [forceRender]);

  useEffect(() => {
    if (!shouldRender) {
      try {
        renderTaskRef.current?.cancel?.();
      } catch {
        // ignore
      }
      renderTaskRef.current = null;
      const canvas = canvasRef.current;
      if (canvas) {
        if (canvas.width > 0 && canvas.height > 0) {
          setCanvasAspectRatio(`${canvas.width} / ${canvas.height}`);
        }
        canvas.width = 0;
        canvas.height = 0;
      }
      setRenderedPage(undefined);
      setIsRendering(false);
      return;
    }
    if (!pdfDoc || isLoadingDoc || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let cancelled = false;
    setIsRendering(true);

    (async () => {
      let page: PdfJsPage | null = null;
      try {
        try {
          renderTaskRef.current?.cancel?.();
        } catch {
          // ignore
        }
        const safePage = Math.max(1, Math.min(pdfDoc.numPages || 1, pageCfg.pdfPage));
        page = await pdfDoc.getPage(safePage);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        const rawViewport = page.getViewport({ scale: 1.25 * dpr });
        const rawArea = Math.max(1, rawViewport.width * rawViewport.height);
        const clampScale =
          rawArea > MAX_PDF_CANVAS_PIXELS ? Math.sqrt(MAX_PDF_CANVAS_PIXELS / rawArea) : 1;
        const viewport =
          clampScale < 1
            ? page.getViewport({ scale: 1.25 * dpr * clampScale })
            : rawViewport;

        const fullW = Math.max(1, Math.floor(viewport.width));
        const fullH = Math.max(1, Math.floor(viewport.height));

        let ctx: CanvasRenderingContext2D | null = null;
        try {
          ctx = canvas.getContext('2d');
        } catch {
          ctx = null;
        }
        if (!ctx) return;

        const isCropped = cropTop > 0 || cropBot < 100;
        if (isCropped) {
          const sy = Math.max(0, Math.min(fullH - 1, Math.floor(fullH * (cropTop / 100))));
          const sh = Math.max(
            1,
            Math.min(fullH - sy, Math.floor(fullH * (cropSpan / 100)))
          );
          canvas.width = fullW;
          canvas.height = sh;
          setCanvasAspectRatio(`${fullW} / ${sh}`);
          const task = page.render({
            canvasContext: ctx,
            viewport,
            transform: [1, 0, 0, 1, 0, -sy],
          });
          renderTaskRef.current = task;
          await task.promise;
        } else {
          canvas.width = fullW;
          canvas.height = fullH;
          setCanvasAspectRatio(`${fullW} / ${fullH}`);
          const task = page.render({ canvasContext: ctx, viewport });
          renderTaskRef.current = task;
          await task.promise;
        }
        if (cancelled) return;

        paintCanvasWatermarks(
          ctx,
          canvas.width,
          canvas.height,
          primaryWatermark,
          secondaryWatermark
        );
        setRenderedPage(String(safePage));
        onPageRendered?.(pageCfg.printedPage);
      } catch {
        // ignore cancelled render errors
      } finally {
        try {
          page?.cleanup?.();
        } catch {
          // ignore
        }
        if (!cancelled) setIsRendering(false);
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTaskRef.current?.cancel?.();
      } catch {
        // ignore
      }
      renderTaskRef.current = null;
    };
  }, [
    shouldRender,
    pdfDoc,
    isLoadingDoc,
    pageCfg.pdfPage,
    cropTop,
    cropBot,
    cropSpan,
    primaryWatermark,
    secondaryWatermark,
  ]);

  return (
    <div
      id={`overlay-page-${pageCfg.printedPage}`}
      ref={containerRef}
      data-testid={`overlay-page-card-${pageCfg.printedPage}`}
      className="scroll-mt-36 space-y-1.5"
    >
      {/* Compact Collapsible Section Guide Strip between pages */}
      <div className="rounded-lg border border-stone-200/80 bg-stone-50/90 px-2.5 py-1 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate rounded bg-red-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
            {compactPageTitle}
          </span>
          {pageCfg.sectionGuideVi && (
            <button
              type="button"
              data-testid={`toggle-page-guide-${pageCfg.printedPage}`}
              aria-expanded={showPageGuide}
              onClick={() => setShowPageGuide((v) => !v)}
              className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10.5px] font-semibold text-stone-600 hover:bg-stone-200/60 hover:text-stone-900"
            >
              <span>{tr('Hướng dẫn', 'Guide')}</span>
              {showPageGuide ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          )}
        </div>
        {showPageGuide && pageCfg.sectionGuideVi && (
          <p
            data-testid={`page-guide-body-${pageCfg.printedPage}`}
            className="mt-1 border-t border-stone-200/70 pt-1 text-[11px] leading-relaxed text-stone-600"
          >
            {pageCfg.sectionGuideVi}
          </p>
        )}
      </div>

      {/* Authentic Scanned PDF Page + Exact % Coordinate Hotspot Overlay */}
      <div
        onContextMenu={(e) => e.preventDefault()}
        style={!renderedPage && canvasAspectRatio ? { aspectRatio: canvasAspectRatio } : undefined}
        className="relative w-full overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm"
      >
        {(isLoadingDoc || isRendering) && !renderedPage && !docError && (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 bg-stone-50 py-12 text-xs font-semibold text-stone-600">
            <Loader2 className="h-5 w-5 animate-spin text-red-800" />
            <span>
              {isSgkMode
                ? tr(
                    `Đang mở trang giáo trình ${pageCfg.printedPage}...`,
                    `Opening textbook page ${pageCfg.printedPage}...`
                  )
                : tr(
                    `Đang mở trang SBT ${pageCfg.printedPage}...`,
                    `Opening workbook page ${pageCfg.printedPage}...`
                  )}
            </span>
          </div>
        )}

        {docError && (
          <div className="bg-amber-50 p-4 text-center text-xs font-semibold text-amber-950">
            {docError}
          </div>
        )}

        <canvas
          ref={canvasRef}
          data-testid={`overlay-pdf-canvas-${pageCfg.printedPage}`}
          data-rendered-page={renderedPage}
          data-crop-top={cropTop}
          data-crop-bottom={cropBot}
          className={`block h-auto w-full select-none bg-white ${
            !renderedPage && (isLoadingDoc || docError) ? 'min-h-[240px]' : ''
          }`}
        />

        {/* Interactive Overlay Layer */}
        <div className="pointer-events-none absolute inset-0">
          {/* 1. Section Audio Pins right on printed speaker icons */}
          {!hidePins && pageCfg.sectionAudioPins?.map((pin) => {
            const isActive = activeAudioLabel === pin.label;
            const anchorFromRight =
              pin.align !== 'center' &&
              ((isMobileViewport && pin.pos.x >= 52) || pin.pos.x >= 76);
            return (
              <button
                key={pin.id}
                type="button"
                data-testid={`overlay-sec-audio-${pin.id}`}
                onClick={() =>
                  onPlaySlice({
                    trackMatch: pin.trackMatch,
                    startSec: pin.startSec,
                    endSec: pin.endSec,
                    label: pin.label,
                  })
                }
                style={
                  anchorFromRight
                    ? { right: '1.5%', top: `${mapY(pin.pos.y)}%` }
                    : { left: `${pin.pos.x}%`, top: `${mapY(pin.pos.y)}%` }
                }
                className={`pointer-events-auto absolute z-10 inline-flex max-w-[92%] ${
                  anchorFromRight || pin.align === 'left'
                    ? '-translate-y-1/2'
                    : '-translate-x-1/2 -translate-y-1/2'
                } items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-bold shadow-xs ring-1 ring-white/90 transition-transform hover:scale-105 sm:px-2 sm:text-[10.5px] ${
                  isActive
                    ? 'bg-emerald-700 text-white'
                    : 'bg-red-800/90 text-white hover:bg-red-900'
                }`}
              >
                <Volume2 className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" />
                <span>{pin.label}</span>
              </button>
            );
          })}

          {/* 2. Audio Practice Pins (Page 15 听读练) */}
          {!hidePins && pageCfg.practicePins?.map((pin) => {
            const isActive = activeAudioLabel === pin.numLabel;
            return (
              <React.Fragment key={pin.id}>
                <button
                  type="button"
                  data-testid={`overlay-play-${pin.id}`}
                  aria-label={tr(`Nghe ${pin.numLabel}`, `Listen ${pin.numLabel}`)}
                  onClick={() =>
                    onPlaySlice({
                      trackMatch: pin.trackMatch,
                      startSec: pin.startSec,
                      endSec: pin.endSec,
                      label: pin.numLabel,
                    })
                  }
                  style={{ left: `${pin.playPos.x}%`, top: `${mapY(pin.playPos.y)}%` }}
                  className={`pointer-events-auto absolute z-10 inline-flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full shadow-xs ring-1 ring-white/90 transition-transform after:absolute after:-inset-2 after:content-[''] hover:scale-110 sm:h-5 sm:w-5 ${
                    isActive
                      ? 'bg-emerald-700 text-white ring-emerald-200'
                      : 'bg-red-800/85 text-white hover:bg-red-900'
                  }`}
                >
                  <Play className="ml-0.5 h-2.5 w-2.5 sm:h-3 sm:w-3" />
                </button>

                {enableVietsubPopovers && (
                  <button
                    type="button"
                    data-testid={`overlay-info-${pin.id}`}
                    aria-label={tr(`Bản dịch câu ${pin.numLabel}`, `Translation for ${pin.numLabel}`)}
                    onClick={() =>
                      onOpenPopover({
                        kind: 'practice',
                        practice: pin,
                        printedPage: pageCfg.printedPage,
                      })
                    }
                    style={{ left: `${pin.infoPos.x}%`, top: `${mapY(pin.infoPos.y)}%` }}
                    className="pointer-events-auto absolute z-10 inline-flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-stone-300/90 bg-white/85 text-stone-500 shadow-2xs transition-transform after:absolute after:-inset-2 after:content-[''] hover:scale-110 hover:border-amber-500 hover:bg-amber-50 hover:text-amber-900 sm:h-5 sm:w-5"
                  >
                    <MessageCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
                  </button>
                )}
              </React.Fragment>
            );
          })}

          {/* 2b. Audio-Synced Line Highlight & Sweeping Red Underline Cues */}
          {showLineSync &&
            pageCfg.lineCues?.map((cue) => {
              const isCueActive = activeLineCueId === cue.id;
              const isBubble = cue.style === 'bubble';
              return (
                <button
                  key={cue.id}
                  id={`line-cue-${cue.id}`}
                  type="button"
                  data-testid={`overlay-line-cue-${cue.id}`}
                  data-cue-active={isCueActive ? 'true' : 'false'}
                  aria-label={tr(`Nghe dòng: ${cue.textZh}`, `Play line: ${cue.textZh}`)}
                  title={
                    cue.textVi
                      ? tr(`Bấm để nghe lại: ${cue.textVi}`, `Tap to replay: ${cue.textZh}`)
                      : tr(`Bấm để nghe lại: ${cue.textZh}`, `Tap to replay: ${cue.textZh}`)
                  }
                  onClick={() =>
                    onPlaySlice({
                      trackMatch: cue.trackMatch,
                      startSec: cue.startSec,
                      endSec: cue.endSec,
                      label: cue.speaker ? `${cue.speaker}: ${cue.textZh}` : cue.textZh,
                    })
                  }
                  style={{
                    left: `${cue.rect.x}%`,
                    top: `${mapY(cue.rect.y)}%`,
                    width: `${cue.rect.w}%`,
                    height: `${mapH(cue.rect.h)}%`,
                  }}
                  className={`absolute text-left transition-all ${
                    isSgkMode || (cue.trackMatch && typeof cue.startSec === 'number')
                      ? 'pointer-events-auto cursor-pointer'
                      : 'pointer-events-none'
                  } ${
                    isBubble ? 'rounded-lg' : 'rounded-sm'
                  } ${
                    isCueActive
                      ? isSgkMode
                        ? 'z-[4] bg-amber-100/15'
                        : 'z-[4] bg-transparent'
                      : isSgkMode
                      ? 'z-[2] border-b border-dotted border-stone-400/35 hover:border-red-600/70'
                      : 'z-[2] border-transparent'
                  }`}
                >
                  {isCueActive && (
                    <>
                      {isSgkMode && (
                        <span
                          aria-hidden="true"
                          className="absolute -left-2.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-red-600 ring-1 ring-white"
                        />
                      )}
                      <span
                        aria-hidden="true"
                        data-testid={`overlay-line-progress-${cue.id}`}
                        className={`pointer-events-none absolute inset-x-0 overflow-hidden rounded-full ${
                          isSgkMode
                            ? '-bottom-[2px] h-[2.5px] bg-red-200/55'
                            : 'bottom-0 h-[3px] bg-red-200/70'
                        }`}
                      >
                        <span
                          className={`block h-full rounded-full transition-[width] duration-150 ease-linear ${
                            isSgkMode ? 'bg-red-600' : 'bg-red-700'
                          }`}
                          style={{ width: `${isCuePreview ? 100 : activeCueProgress}%` }}
                        />
                      </span>
                    </>
                  )}
                </button>
              );
            })}

          {/* 3. Graded Questions: Audio Pin + Info Pin + Clickable Answer Overlays */}
          {pageCfg.questionOverlays.map((ov) => {
            const q = questionsById.get(ov.questionId);
            if (!q) return null;
            const userVal = answers[q.id] || '';
            const trimmedVal = userVal.trim();
            const hasVal = trimmedVal.length > 0;
            const isOpenEnded = isOpenEndedQuestion(q);
            const openAnswered = isOpenEnded && hasVal;
            const correct = isChecked && !isOpenEnded && isAnswerCorrect(q, userVal);
            const answeredWrong = isChecked && !isOpenEnded && hasVal && !isAnswerCorrect(q, userVal);
            const unanswered = isChecked && !isOpenEnded && !hasVal;
            const qAudioLabel = `Câu ${q.num}`;
            const isPlayingThis =
              activeAudioLabel === qAudioLabel || activeListeningQid === q.id;
            const pinSizeCls =
              pinDensity === 'ultra'
                ? "h-2.5 w-2.5 after:absolute after:inset-y-0 after:-inset-x-2 after:content-[''] sm:h-4 sm:w-4 sm:after:inset-y-0 sm:after:-inset-x-2"
                : pinDensity === 'compact'
                ? "h-[11.5px] w-[11.5px] after:absolute after:inset-y-0 after:-inset-x-2.5 after:content-[''] sm:h-4.5 sm:w-4.5 sm:after:-inset-1"
                : pinDensity === 'medium'
                ? "h-3.5 w-3.5 after:absolute after:inset-y-0 after:-inset-x-2.5 after:content-[''] sm:h-4.5 sm:w-4.5 sm:after:-inset-1.5"
                : "h-[18px] w-[18px] after:absolute after:-inset-2 after:content-[''] sm:h-5 sm:w-5";
            const pinIconCls =
              pinDensity === 'ultra' || pinDensity === 'compact'
                ? 'h-2 w-2 sm:h-2.5 sm:w-2.5'
                : 'h-2.5 w-2.5 sm:h-3 sm:w-3';
            const anchorYs: number[] = [];
            for (const z of ov.zones ?? []) {
              anchorYs.push(z.rect.y, z.rect.y + z.rect.h);
            }
            const boxR = ov.boxRect;
            if (boxR) {
              anchorYs.push(boxR.y, boxR.y + boxR.h);
            }
            if (ov.playPos) {
              anchorYs.push(ov.playPos.y - 1.5, ov.playPos.y + 1.5);
            }
            if (ov.infoPos) {
              anchorYs.push(ov.infoPos.y - 1.5, ov.infoPos.y + 1.5);
            }
            const qTop =
              anchorYs.length > 0
                ? Math.max(cropTop, Math.min(...anchorYs) - 0.6)
                : cropTop + 2;
            const qBot =
              anchorYs.length > 0
                ? Math.min(cropBot, Math.max(...anchorYs) + 0.6)
                : cropTop + 10;
            const qHeight = Math.max(3.5, qBot - qTop);

            return (
              <React.Fragment key={q.id}>
                {/* Scroll & Highlight Anchor */}
                <div
                  id={`overlay-q-anchor-${q.id}`}
                  data-question-anchor={q.id}
                  data-question-num={String(q.num)}
                  style={{
                    top: `${mapY(qTop)}%`,
                    height: `${Math.max(4, mapH(qHeight))}%`,
                    left: '2%',
                    width: '96%',
                  }}
                  className={`pointer-events-none absolute scroll-mt-44 scroll-mb-40 rounded-xl transition-all duration-300 ${
                    flashingQid === q.id ? 'z-20 bg-amber-300/30 ring-4 ring-amber-400/90' : ''
                  }`}
                />
                {/* Per-Question Play Audio Button */}
                {!hidePins && ov.playPos && q.audioSlice && (
                  <button
                    type="button"
                    data-testid={`overlay-play-q-${q.num}`}
                    aria-label={tr(`Nghe câu ${q.num}`, `Play question ${q.num}`)}
                    onClick={() =>
                      onPlaySlice({
                        trackMatch: q.audioSlice!.trackMatch,
                        startSec: q.audioSlice!.startSec,
                        endSec: q.audioSlice!.endSec,
                        label: qAudioLabel,
                      })
                    }
                    style={{ left: `${ov.playPos.x}%`, top: `${mapY(ov.playPos.y)}%` }}
                    className={`pointer-events-auto absolute z-20 inline-flex ${pinSizeCls} -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full shadow-xs ring-1 ring-white/90 transition-transform hover:scale-110 ${
                      isPlayingThis
                        ? 'scale-110 bg-emerald-700 text-white ring-emerald-200'
                        : 'bg-red-800/85 text-white hover:bg-red-900'
                    }`}
                  >
                    <Play className={`ml-0.5 ${pinIconCls}`} />
                  </button>
                )}

                {/* Translation & Guide Margin Pin */}
                {!hidePins && enableVietsubPopovers && ov.infoPos && (
                  <button
                    type="button"
                    data-testid={`overlay-info-q-${q.num}`}
                    aria-label={tr(
                      `Xem dịch nghĩa và gợi ý câu ${q.num}`,
                      `View translation and hint for question ${q.num}`
                    )}
                    onClick={() => onOpenPopover({ kind: 'question', question: q })}
                    style={{ left: `${ov.infoPos.x}%`, top: `${mapY(ov.infoPos.y)}%` }}
                    className={`pointer-events-auto absolute z-10 inline-flex ${pinSizeCls} -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full shadow-2xs transition-transform hover:scale-110 ${
                      answeredWrong
                        ? 'bg-red-600 text-white ring-1 ring-white'
                        : unanswered || (isChecked && isOpenEnded && !openAnswered)
                        ? 'bg-amber-500 text-white ring-1 ring-white'
                        : correct
                        ? 'bg-emerald-600 text-white ring-1 ring-white'
                        : isChecked && openAnswered
                        ? 'bg-sky-600 text-white ring-1 ring-white'
                        : 'border border-stone-300/90 bg-white/85 text-stone-500 hover:border-amber-500 hover:bg-amber-50 hover:text-amber-900'
                    }`}
                  >
                    <MessageCircle className={pinIconCls} />
                  </button>
                )}

                {/* Highlight Zones (Image MCQ or Text A/B/C Options) */}
                {(ov.kind === 'image_zones' ||
                  ov.kind === 'text_zones' ||
                  (ov.kind as string) === 'mcq_zones') &&
                  ov.zones?.map((z) => {
                    const selected = userVal === z.key;
                    const isAns = q.acceptedAnswers.includes(z.key);
                    let zoneCls =
                      'border border-transparent hover:border-red-500/70 hover:bg-red-500/5';
                    if (isChecked) {
                      if (isAns) {
                        zoneCls = 'border-2 border-emerald-600 bg-emerald-500/15 shadow-xs';
                      } else if (selected) {
                        zoneCls = 'border-2 border-red-600 bg-red-500/15';
                      }
                    } else if (selected) {
                      zoneCls = 'border-2 border-red-800 bg-red-700/10 shadow-xs';
                    }

                    return (
                      <button
                        key={z.key}
                        type="button"
                        data-testid={`overlay-opt-${q.id}-${z.key}`}
                        aria-label={tr(`Câu ${q.num} chọn ${z.key}`, `Question ${q.num} option ${z.key}`)}
                        aria-pressed={selected}
                        onClick={() => onSelectAnswer(q.id, z.key)}
                        style={{
                          left: `${z.rect.x}%`,
                          top: `${mapY(z.rect.y)}%`,
                          width: `${z.rect.w}%`,
                          height: `${mapH(z.rect.h)}%`,
                        }}
                        className={`pointer-events-auto absolute z-10 rounded-lg transition-all ${zoneCls}`}
                      >
                        {selected && !isChecked && (
                          <span className="absolute -right-1 -top-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-800 text-[9px] font-bold text-white shadow sm:h-5 sm:w-5 sm:text-[10px]">
                            ✓
                          </span>
                        )}
                        {isChecked && isAns && (
                          <span className="absolute -right-1 -top-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[9px] font-bold text-white shadow sm:h-5 sm:w-5 sm:text-[10px]">
                            ✓
                          </span>
                        )}
                        {isChecked && selected && !isAns && (
                          <span className="absolute -right-1 -top-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white shadow sm:h-5 sm:w-5 sm:text-[10px]">
                            ✗
                          </span>
                        )}
                      </button>
                    );
                  })}

                {/* Printed Square Box / Parenthesis / Syllable Tone Picker */}
                {(ov.kind === 'square_box' || ov.kind === 'blank_pick') && ov.boxRect && (
                  <div
                    style={{
                      left: `${ov.boxRect.x}%`,
                      top: `${mapY(ov.boxRect.y)}%`,
                      width: `${ov.boxRect.w}%`,
                      height: `${mapH(ov.boxRect.h)}%`,
                    }}
                    className="pointer-events-auto absolute z-10"
                  >
                    <button
                      type="button"
                      data-testid={`overlay-box-${q.id}`}
                      aria-label={tr(`Chọn đáp án câu ${q.num}`, `Select answer for question ${q.num}`)}
                      onClick={() =>
                        onSetPickerQid(activePickerQid === q.id ? null : q.id)
                      }
                      className={`relative flex h-full w-full items-center justify-center rounded leading-none font-extrabold transition-colors after:absolute after:content-[''] ${
                        ov.kind === 'square_box'
                          ? 'text-[10px] sm:text-xs after:-inset-2'
                          : 'text-[10.5px] sm:text-xs after:-inset-1.5'
                      } ${
                        isChecked
                          ? isOpenEnded
                            ? openAnswered
                              ? 'border-2 border-sky-600 bg-sky-50/95 text-sky-950'
                              : 'border-2 border-dashed border-amber-400 bg-amber-50/70 text-amber-900'
                            : correct
                            ? 'border-2 border-emerald-600 bg-emerald-100/95 text-emerald-900'
                            : answeredWrong
                            ? 'border-2 border-red-600 bg-red-100/95 text-red-900'
                            : 'border-2 border-dashed border-amber-500/85 bg-amber-50/90 text-amber-950'
                          : userVal
                          ? 'border-2 border-red-800 bg-white/95 text-red-950 shadow-2xs'
                          : ov.isOverPrintedText
                          ? 'rounded-none border-0 border-b-[1.5px] border-dotted border-red-700/40 bg-transparent text-red-900 hover:border-solid hover:border-red-700 hover:bg-amber-50/35'
                          : 'border border-red-700/25 bg-transparent text-red-900 hover:border-red-800/80 hover:bg-amber-50/45'
                      }`}
                    >
                      {isChecked && !correct
                        ? isOpenEnded
                          ? userVal || '—'
                          : `${userVal || '—'}→${q.acceptedAnswers[0]}`
                        : userVal || ''}
                    </button>

                    {activePickerQid === q.id && (
                      <div
                        data-testid={`overlay-picker-${q.id}`}
                        className={`absolute z-30 flex w-max items-center gap-1 rounded-xl border border-stone-300 bg-white p-1 shadow-xl ${
                          (ov.pickChoices || []).some((ch) => ch.length > 1) ||
                          (ov.pickChoices || []).length > 5
                            ? `max-w-[188px] flex-wrap sm:max-w-none sm:flex-nowrap ${
                                ov.boxRect.x > 50
                                  ? 'right-0 bottom-full mb-1.5'
                                  : 'left-0 bottom-full mb-1.5'
                              }`
                            : ov.boxRect.x > 60
                            ? 'top-1/2 -translate-y-1/2 right-full mr-1.5'
                            : 'top-1/2 -translate-y-1/2 left-full ml-1.5'
                        }`}
                      >
                        {(ov.pickChoices || ['A', 'B', 'C', 'D']).map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            data-testid={`overlay-pick-${q.id}-${ch}`}
                            onClick={() => {
                              onSelectAnswer(q.id, ch);
                              onSetPickerQid(null);
                            }}
                            className={`inline-flex h-7 min-w-[2rem] items-center justify-center whitespace-nowrap rounded-lg px-1.5 text-xs font-extrabold transition-colors sm:h-8 ${
                              userVal === ch
                                ? 'bg-red-800 text-white'
                                : 'bg-stone-100 text-stone-800 hover:bg-red-100 hover:text-red-900'
                            }`}
                          >
                            {ch}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Inline Hanzi / Pinyin Blank Input on Printed Page */}
                {ov.kind === 'blank_input' && ov.boxRect && (
                  <div
                    style={{
                      left: `${ov.boxRect.x}%`,
                      top: `${mapY(ov.boxRect.y)}%`,
                      width: `${ov.boxRect.w}%`,
                      height: `${mapH(ov.boxRect.h)}%`,
                    }}
                    className="pointer-events-auto absolute z-10"
                  >
                    <input
                      type="text"
                      data-testid={`overlay-input-${q.id}`}
                      aria-label={tr(`Nhập đáp án câu ${q.num}`, `Enter answer for question ${q.num}`)}
                      value={userVal}
                      onChange={(e) => onSelectAnswer(q.id, e.target.value)}
                      placeholder={ov.placeholder || ''}
                      className={`h-full w-full px-0.5 text-center text-[16px] font-extrabold leading-none focus:outline-none sm:text-xs ${
                        isChecked
                          ? isOpenEnded
                            ? openAnswered
                              ? 'rounded border-2 border-sky-600 bg-sky-50/90 text-sky-950'
                              : 'rounded border-2 border-dashed border-amber-400 bg-amber-50/60 text-amber-900'
                            : correct
                            ? 'rounded border-2 border-emerald-600 bg-emerald-100/90 text-emerald-950'
                            : answeredWrong
                            ? 'rounded border-2 border-red-600 bg-red-100/90 text-red-950'
                            : 'rounded border-2 border-dashed border-amber-500/85 bg-amber-50/85 text-amber-950'
                          : 'rounded-none border-0 border-b-[1.5px] border-red-700/45 bg-transparent text-red-950 hover:bg-amber-50/35 focus:border-b-2 focus:border-red-800 focus:bg-white/95'
                      }`}
                    />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Inline Action Strip for Handwriting Photo or Read-Aloud Audio */}
      {enableInlinePhotoVoice && pageCfg.inlineAction === 'photo_writing' && (
        <div
          data-testid={`inline-photo-strip-${pageCfg.printedPage}`}
          className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-amber-950">
              {tr(
                'Tập viết xong ra vở/sách giấy, chụp ảnh hoặc quay video ngắn đính kèm để nộp chung 1 lần với bài làm bên dưới:',
                'After practicing writing in your notebook/book, attach a photo or short video below to submit together:'
              )}
            </p>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0 && onPickPhotoFiles) {
                  onPickPhotoFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              data-testid={`inline-photo-btn-${pageCfg.printedPage}`}
              onClick={() => photoInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-red-900"
            >
              <Camera className="h-4 w-4" />
              <span>{tr('Chụp ảnh / Video vở viết', 'Upload Photo / Video')}</span>
            </button>
          </div>
          {attachedFiles.some(
            (f) => f.mimeType.startsWith('image/') || f.mimeType.startsWith('video/')
          ) && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {attachedFiles.map((f, idx) =>
                f.mimeType.startsWith('image/') || f.mimeType.startsWith('video/') ? (
                  <div
                    key={`${f.name}-${idx}`}
                    className="relative flex items-center gap-2 rounded-lg border border-amber-300 bg-white p-1.5 pr-7 shadow-2xs"
                  >
                    {f.mimeType.startsWith('video/') ? (
                      f.previewUrl ? (
                        <video
                          muted
                          preload="metadata"
                          src={f.previewUrl}
                          className="h-10 w-14 rounded bg-black object-cover"
                        />
                      ) : (
                        <Video className="h-5 w-5 text-red-800" />
                      )
                    ) : f.previewUrl ? (
                      <img
                        src={f.previewUrl}
                        alt={f.name}
                        className="h-10 w-10 rounded object-cover"
                      />
                    ) : (
                      <ImageIcon className="h-5 w-5 text-red-800" />
                    )}
                    <span className="max-w-[140px] truncate text-[11px] font-semibold text-stone-800">
                      {f.name}
                    </span>
                    {onRemoveAttachedFile && (
                      <button
                        type="button"
                        aria-label={tr(`Xóa ${f.name}`, `Remove ${f.name}`)}
                        onClick={() => onRemoveAttachedFile(idx)}
                        className="absolute right-1 top-1 rounded p-0.5 text-stone-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ) : null
              )}
            </div>
          )}
        </div>
      )}

      {enableInlinePhotoVoice && pageCfg.inlineAction === 'voice_reading' && (
        <div
          data-testid={`inline-voice-strip-${pageCfg.printedPage}`}
          className="rounded-xl border border-stone-200 bg-amber-50/60 p-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-stone-800">
              {tr(
                'Luyện đọc to theo băng mẫu — muốn thầy/cô nghe sửa phát âm thì thu âm tại đây (tùy chọn):',
                'Practice reading aloud with the audio — record yourself here for teacher pronunciation feedback (optional):'
              )}
            </p>
            {!showVoiceRecorder && (
              <button
                type="button"
                data-testid={`inline-voice-btn-${pageCfg.printedPage}`}
                onClick={() => setShowVoiceRecorder(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3 py-1.5 text-xs font-extrabold text-red-900 shadow-2xs hover:bg-red-50"
              >
                <Mic className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('Thu âm đọc lại', 'Record reading')}</span>
              </button>
            )}
          </div>

          {showVoiceRecorder && onAttachVoiceRecording && (
            <div className="mt-2.5">
              <VoiceRecorder
                submitLabel={tr('Đính kèm bản thu này', 'Attach this recording')}
                onCancel={() => setShowVoiceRecorder(false)}
                onRecordingReady={(blob, durationSec, previewUrl) => {
                  onAttachVoiceRecording(blob, durationSec, previewUrl);
                  setShowVoiceRecorder(false);
                }}
                onSendVoice={(blob, durationSec, previewUrl) => {
                  onAttachVoiceRecording(blob, durationSec, previewUrl);
                  setShowVoiceRecorder(false);
                }}
              />
            </div>
          )}

          {attachedFiles.some((f) => f.mimeType.startsWith('audio/')) && (
            <div className="mt-2.5 space-y-1.5">
              {attachedFiles.map((f, idx) =>
                f.mimeType.startsWith('audio/') ? (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <Mic className="h-3.5 w-3.5 shrink-0 text-red-800" />
                      <span className="truncate text-[11px] font-semibold text-stone-800">
                        {f.name}
                      </span>
                      {f.previewUrl && (
                        <audio controls src={f.previewUrl} className="h-7 max-w-[200px]" />
                      )}
                    </div>
                    {onRemoveAttachedFile && (
                      <button
                        type="button"
                        aria-label={tr(`Xóa ${f.name}`, `Remove ${f.name}`)}
                        onClick={() => onRemoveAttachedFile(idx)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-stone-500 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>{tr('Xóa', 'Remove')}</span>
                      </button>
                    )}
                  </div>
                ) : null
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
OverlayPdfPageCard.displayName = 'OverlayPdfPageCard';

export const InteractivePdfOverlayWorkbook: React.FC<
  InteractivePdfOverlayWorkbookProps
> = ({
  overlayConfig,
  worksheet: worksheetProp,
  sbtMaterial,
  audioTracks,
  audioCategoryFilter,
  rolloutFlags: rolloutFlagsProp,
  hideSubmitBar = false,
  missingAudioNoticeVi,
  user,
  isSubmitting,
  submittedAt = null,
  submitError = null,
  attachedFiles = EMPTY_ATTACHED_FILES,
  onPickPhotoFiles,
  onAttachVoiceRecording,
  onRemoveAttachedFile,
  onOpenFullPdf,
  onSwitchToCardMode,
  onAskInForum,
  onSubmitWorksheetResult,
}) => {
  const { tr } = useI18n();
  const rolloutFlags = useMemo(
    () => rolloutFlagsProp ?? getWorkbookRolloutFlags(),
    [rolloutFlagsProp]
  );
  const isSgkMode = overlayConfig.documentMode === 'sgk';
  const worksheet = worksheetProp ?? null;
  const isMockMode = isMockExamBundle(overlayConfig, worksheet);
  const resolvedAudioFilter =
    audioCategoryFilter ?? (isSgkMode ? 'mp3_sgk' : 'mp3_sbt');

  const storeUserEmail = useAuthStore((s) => s.user?.email);
  const activeUserEmail = normalizeDraftEmail(user?.email ?? storeUserEmail);

  const questionsById = useMemo(() => {
    const m = new Map<string, SbtQuestion>();
    if (worksheet) {
      for (const sec of worksheet.sections) {
        for (const q of sec.questions) m.set(q.id, q);
      }
    }
    return m;
  }, [worksheet]);

  const baseDraftKey = getBaseDraftKey(overlayConfig.courseId, overlayConfig.lessonNum, {
    isSgk: isSgkMode,
    isMock: isMockMode,
  });
  const draftKey = getDraftKey(overlayConfig.courseId, overlayConfig.lessonNum, {
    isSgk: isSgkMode,
    isMock: isMockMode,
    email: activeUserEmail,
  });
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    readDraftAnswers(baseDraftKey, activeUserEmail)
  );
  const hydratedDraftKeyRef = useRef(draftKey);
  const [isChecked, setIsChecked] = useState(false);
  const [activePickerQid, setActivePickerQid] = useState<string | null>(null);
  const [activePopover, setActivePopover] = useState<ActivePopoverItem | null>(null);
  const [lineSyncEnabled, setLineSyncEnabled] = useState<boolean>(true);
  const [autoFollowLine, setAutoFollowLine] = useState<boolean>(true);
  const [captionCollapsed, setCaptionCollapsed] = useState<boolean>(() => !isSgkMode);
  useEffect(() => {
    setCaptionCollapsed(!isSgkMode);
  }, [overlayConfig.key, isSgkMode]);
  const [hidePins, setHidePins] = useState<boolean>(false);
  const [openAudioSettingsMenu, setOpenAudioSettingsMenu] = useState<'top' | 'mobile' | null>(null);
  const topAudioSettingsRef = useRef<HTMLDivElement | null>(null);
  const mobileAudioSettingsRef = useRef<HTMLDivElement | null>(null);
  const mobileAudioSettingsPanelRef = useRef<HTMLDivElement | null>(null);

  // Shared PDF document state (backed by LRU document cache in pdfCanvasEngine)
  const cleanPdfUrl = (sbtMaterial?.url || '').split('#')[0];
  const initialCachedDoc = cleanPdfUrl ? getCachedPdfDocument(cleanPdfUrl) : null;
  const pdfDocRef = useRef<PdfJsDocument | null>(initialCachedDoc);
  const [pdfDoc, setPdfDoc] = useState<PdfJsDocument | null>(initialCachedDoc);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(
    Boolean(cleanPdfUrl && !initialCachedDoc)
  );
  const [docError, setDocError] = useState<string | null>(null);

  const { primaryLine, secondaryLine } = useMemo(
    () => buildLearnerWatermarkLines(user, tr('KHỔNG TỬ NHÍ · SÁCH BÀI TẬP', 'LITTLE KONGZI · WORKBOOK')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, user?.email, user?.name, overlayConfig.key, tr]
  );

  useEffect(() => {
    if (!cleanPdfUrl) {
      pdfDocRef.current = null;
      setPdfDoc(null);
      setIsLoadingDoc(false);
      return;
    }
    const cached = getCachedPdfDocument(cleanPdfUrl);
    if (cached) {
      pdfDocRef.current = cached;
      setPdfDoc(cached);
      setIsLoadingDoc(false);
      setDocError(null);
      return;
    }
    let cancelled = false;
    setIsLoadingDoc(true);
    setDocError(null);

    loadCachedPdfDocument(cleanPdfUrl)
      .then((doc) => {
        if (cancelled) return;
        pdfDocRef.current = doc;
        setPdfDoc(doc);
        setIsLoadingDoc(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setIsLoadingDoc(false);
        setDocError(
          err instanceof Error
            ? err.message
            : tr('Chưa tải được trang sách bài tập.', 'Could not load workbook pages.')
        );
      });

    return () => {
      cancelled = true;
      pdfDocRef.current = null;
    };
  }, [cleanPdfUrl]);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const draftDirtyRef = useRef(false);
  const draftInitialMountRef = useRef(true);
  const skipNextDraftSaveRef = useRef(false);

  useEffect(() => {
    if (draftInitialMountRef.current) {
      draftInitialMountRef.current = false;
      return;
    }
    if (hydratedDraftKeyRef.current !== draftKey) {
      hydratedDraftKeyRef.current = draftKey;
      draftDirtyRef.current = false;
      skipNextDraftSaveRef.current = true;
      setAnswers(readDraftAnswers(baseDraftKey, activeUserEmail));
      setIsChecked(false);
      return;
    }
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }
    draftDirtyRef.current = true;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(answersRef.current));
        draftDirtyRef.current = false;
      } catch {
        // ignore quota errors
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [answers, draftKey, baseDraftKey, activeUserEmail]);

  useEffect(() => {
    return () => {
      if (!draftDirtyRef.current) return;
      try {
        localStorage.setItem(draftKey, JSON.stringify(answersRef.current));
        draftDirtyRef.current = false;
      } catch {
        // ignore quota errors
      }
    };
  }, [draftKey]);

  // Embedded Audio state (observe Row 1 Play controls specifically to avoid dead zones)
  const topAudioBarRef = useRef<HTMLDivElement | null>(null);
  const [isTopAudioVisible, setIsTopAudioVisible] = useState(true);
  useEffect(() => {
    const el = topAudioBarRef.current;
    if (!el || typeof window === 'undefined') return;
    const syncVisibility = () => {
      const r = el.getBoundingClientRect();
      // Show docked mobile mini bar immediately once Row 1 Play controls scroll under the 48px sticky header
      setIsTopAudioVisible(r.bottom > 64);
    };
    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setIsTopAudioVisible(entry.isIntersecting && entry.boundingClientRect.bottom > 64);
          }
        },
        { threshold: [0, 0.05], rootMargin: '-64px 0px 0px 0px' }
      );
      io.observe(el);
    }
    window.addEventListener('scroll', syncVisibility, { passive: true, capture: true });
    return () => {
      io?.disconnect();
      window.removeEventListener('scroll', syncVisibility, { capture: true });
    };
  }, [overlayConfig.key]);

  const sbtAudioTracks = useMemo(() => {
    const all = audioTracks || [];
    const byCategory =
      resolvedAudioFilter === 'all'
        ? all
        : resolvedAudioFilter === 'mp3_sgk'
        ? all.filter((t) => {
            const cat = String(t.category || '').toLowerCase();
            return cat === 'mp3_sgk' || cat === 'sgk';
          })
        : all.filter((t) => {
            const cat = String(t.category || '').toLowerCase();
            return cat === 'mp3_sbt' || cat === 'sbt';
          });
    if (!isMockMode || resolvedAudioFilter === 'all' || byCategory.length <= 1) return byCategory;
    const hints = new Set<string>();
    for (const pg of overlayConfig.pages) {
      for (const sp of pg.sectionAudioPins || []) {
        if (sp.trackMatch?.trim()) hints.add(sp.trackMatch.trim().toLowerCase());
      }
      for (const pp of pg.practicePins || []) {
        if (pp.trackMatch?.trim()) hints.add(pp.trackMatch.trim().toLowerCase());
      }
      for (const lc of pg.lineCues || []) {
        if (lc.trackMatch?.trim()) hints.add(lc.trackMatch.trim().toLowerCase());
      }
    }
    if (worksheet) {
      for (const sec of worksheet.sections) {
        if (sec.audioTrackMatch?.trim()) hints.add(sec.audioTrackMatch.trim().toLowerCase());
        for (const q of sec.questions) {
          if (q.audioSlice?.trackMatch?.trim()) {
            hints.add(q.audioSlice.trackMatch.trim().toLowerCase());
          }
        }
      }
    }
    if (hints.size === 0) return byCategory;
    const hintArr = Array.from(hints);
    const matched = byCategory.filter((t) => {
      const hay = `${t.name || ''} ${t.filename || ''} ${t.id || ''}`.toLowerCase();
      return hintArr.some((h) => hay.includes(h));
    });
    return matched.length > 0 ? matched : byCategory;
  }, [audioTracks, isMockMode, resolvedAudioFilter, overlayConfig.pages, worksheet]);

  const preferredInitialTrackIdx = useMemo(() => {
    if (!sbtAudioTracks.length) return 0;
    const firstHint =
      overlayConfig.pages
        .map((pg) => pg.sectionAudioPins?.[0]?.trackMatch || pg.lineCues?.[0]?.trackMatch)
        .find((m): m is string => Boolean(m && m.trim())) || '';
    if (!firstHint) return 0;
    const hintLower = firstHint.toLowerCase();
    const idx = sbtAudioTracks.findIndex((t) =>
      `${t.name || ''} ${t.filename || ''} ${t.id || ''}`.toLowerCase().includes(hintLower)
    );
    return idx >= 0 ? idx : 0;
  }, [overlayConfig.pages, sbtAudioTracks]);

  const [selectedTrackIdx, setSelectedTrackIdx] = useState<number>(() => preferredInitialTrackIdx);
  useEffect(() => {
    setSelectedTrackIdx(preferredInitialTrackIdx);
  }, [overlayConfig.key, preferredInitialTrackIdx]);
  const [activeAudioSlice, setActiveAudioSlice] = useState<{
    label: string;
    startSec: number;
    endSec?: number;
  } | null>(null);
  const activeAudioSliceRef = useRef(activeAudioSlice);
  activeAudioSliceRef.current = activeAudioSlice;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekRef = useRef<{ startSec: number; autoPlay: boolean; seq: number } | null>(null);
  const playReqSeqRef = useRef<number>(0);
  const seekTimerRef = useRef<number | null>(null);
  const seekCancelRef = useRef<(() => void) | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 0.85>(1);

  const activeTrack = sbtAudioTracks[selectedTrackIdx] || sbtAudioTracks[0] || null;
  const activeTrackFingerprint = useMemo(
    () =>
      activeTrack
        ? `${activeTrack.name || ''} ${activeTrack.filename || ''} ${activeTrack.id || ''}`.toLowerCase()
        : '',
    [activeTrack]
  );

  const allLineCues = useMemo<PdfAudioLineCue[]>(() => {
    const cues: PdfAudioLineCue[] = [];
    for (const pg of overlayConfig.pages) {
      if (Array.isArray(pg.lineCues)) {
        for (const c of pg.lineCues) cues.push(c);
      }
    }
    return cues;
  }, [overlayConfig.pages]);
  const hasLineCues = allLineCues.length > 0;
  const showLineSync = rolloutFlags.enableLineSyncKaraoke && hasLineCues && lineSyncEnabled;

  const trackLineCues = useMemo<PdfAudioLineCue[]>(() => {
    if (!activeTrackFingerprint) return [];
    return allLineCues.filter((cue) =>
      activeTrackFingerprint.includes(cue.trackMatch.toLowerCase())
    );
  }, [allLineCues, activeTrackFingerprint]);

  const { activeLineCue, isCuePreview, activeCueProgress } = useMemo<{
    activeLineCue: PdfAudioLineCue | null;
    isCuePreview: boolean;
    activeCueProgress: number;
  }>(() => {
    if (!showLineSync || !trackLineCues.length) {
      return { activeLineCue: null, isCuePreview: false, activeCueProgress: 0 };
    }
    if (!isPlaying && !activeAudioSlice && currentTime <= 0.01) {
      return isSgkMode
        ? { activeLineCue: trackLineCues[0], isCuePreview: true, activeCueProgress: 100 }
        : { activeLineCue: null, isCuePreview: false, activeCueProgress: 0 };
    }
    const exactCue =
      trackLineCues.find(
        (cue) => currentTime >= cue.startSec - 0.05 && currentTime <= cue.endSec + 0.08
      ) || null;
    if (exactCue) {
      const span = Math.max(0.2, exactCue.endSec - exactCue.startSec);
      const pct = Math.max(8, Math.min(100, ((currentTime - exactCue.startSec) / span) * 100));
      return { activeLineCue: exactCue, isCuePreview: false, activeCueProgress: Math.round(pct) };
    }
    if (isPlaying) {
      const recentCues = trackLineCues.filter(
        (cue) => currentTime > cue.endSec && currentTime - cue.endSec <= 1.6
      );
      if (recentCues.length > 0) {
        return {
          activeLineCue: recentCues[recentCues.length - 1],
          isCuePreview: false,
          activeCueProgress: 100,
        };
      }
    }
    return { activeLineCue: null, isCuePreview: false, activeCueProgress: 0 };
  }, [showLineSync, trackLineCues, isPlaying, activeAudioSlice, currentTime]);

  const activeListeningQid = useMemo<string | null>(() => {
    if (!rolloutFlags.enableLineSyncKaraoke || !activeTrackFingerprint) return null;
    if (!isPlaying && currentTime <= 0.01) return null;
    for (const q of questionsById.values()) {
      const sl = q.audioSlice;
      if (
        sl &&
        activeTrackFingerprint.includes(sl.trackMatch.toLowerCase()) &&
        currentTime >= sl.startSec - 0.05 &&
        currentTime <= sl.endSec + 0.08
      ) {
        return q.id;
      }
    }
    return null;
  }, [rolloutFlags.enableLineSyncKaraoke, activeTrackFingerprint, isPlaying, currentTime, questionsById]);

  const activePlayingQuestionNum = useMemo<string | null>(() => {
    if (activeListeningQid) {
      const activeQ = questionsById.get(activeListeningQid);
      if (activeQ) return String(activeQ.num);
    }
    if (isPlaying || activeAudioSlice !== null) {
      for (const q of questionsById.values()) {
        const sl = q.audioSlice;
        if (
          sl &&
          activeTrackFingerprint &&
          activeTrackFingerprint.includes(sl.trackMatch.toLowerCase()) &&
          currentTime >= sl.startSec - 0.05 &&
          currentTime <= sl.endSec + 0.08
        ) {
          return String(q.num);
        }
      }
      const sliceMatch = activeAudioSlice?.label?.match(/^Câu\s+([^\s·(]+)/i);
      if (sliceMatch?.[1]) return sliceMatch[1];
      if (activeLineCue && !isCuePreview && activeLineCue.speaker) {
        const cueMatch = activeLineCue.speaker.match(/^Câu\s+([^\s·(]+)/i);
        if (cueMatch?.[1]) return cueMatch[1];
      }
    }
    return null;
  }, [
    activeListeningQid,
    questionsById,
    isPlaying,
    activeAudioSlice,
    activeTrackFingerprint,
    currentTime,
    activeLineCue,
    isCuePreview,
  ]);

  const isPlayingQuestion = Boolean(
    activePlayingQuestionNum && (isPlaying || activeAudioSlice !== null)
  );
  const audioTimeLabel = isPlayingQuestion && activePlayingQuestionNum
    ? `${tr('Câu', 'Q')} ${formatDisplayNum(activePlayingQuestionNum)} · ${formatClock(currentTime)}`
    : `${formatClock(currentTime)}/${formatClock(duration)}`;

  useEffect(() => {
    setOpenAudioSettingsMenu(null);
  }, [overlayConfig.key]);

  useEffect(() => {
    if (!openAudioSettingsMenu || typeof document === 'undefined') return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        (topAudioSettingsRef.current?.contains(target) ||
          mobileAudioSettingsRef.current?.contains(target) ||
          mobileAudioSettingsPanelRef.current?.contains(target))
      ) {
        return;
      }
      setOpenAudioSettingsMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenAudioSettingsMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openAudioSettingsMenu]);

  const userScrollPauseUntilRef = useRef<number>(0);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const markManualScroll = () => {
      userScrollPauseUntilRef.current = Date.now() + 6000;
    };
    window.addEventListener('wheel', markManualScroll, { passive: true });
    window.addEventListener('touchstart', markManualScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', markManualScroll);
      window.removeEventListener('touchstart', markManualScroll);
    };
  }, []);

  useEffect(() => {
    if (!showLineSync || !autoFollowLine || isCuePreview || !activeLineCue?.id || !isPlaying) return;
    if (Date.now() < userScrollPauseUntilRef.current) return;
    const el = document.getElementById(`line-cue-${activeLineCue.id}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [showLineSync, autoFollowLine, isCuePreview, activeLineCue?.id, isPlaying]);

  const lastReportedTimeRef = useRef<number>(0);

  const clearPendingSeek = useCallback(() => {
    if (seekTimerRef.current !== null) {
      window.clearTimeout(seekTimerRef.current);
      seekTimerRef.current = null;
    }
    if (seekCancelRef.current) {
      const cancel = seekCancelRef.current;
      seekCancelRef.current = null;
      cancel();
    }
  }, []);

  const enforceAudioSliceEnd = useCallback((el: HTMLAudioElement | null): boolean => {
    if (!el) return false;
    const stopAt = activeAudioSliceRef.current?.endSec;
    if (!stopAt) return false;
    const t = el.currentTime;
    if (!Number.isFinite(t) || t < stopAt) return false;
    try {
      el.pause();
    } catch {
      // ignore
    }
    playReqSeqRef.current += 1;
    clearPendingSeek();
    setIsPlaying(false);
    setActiveAudioSlice(null);
    activeAudioSliceRef.current = null;
    lastReportedTimeRef.current = t;
    setCurrentTime(t);
    return true;
  }, [clearPendingSeek]);

  useEffect(() => {
    return () => {
      playReqSeqRef.current += 1;
      clearPendingSeek();
    };
  }, [clearPendingSeek]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      enforceAudioSliceEnd(audioRef.current);
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enforceAudioSliceEnd]);

  useEffect(() => {
    if (!isPlaying) return;
    const needsProgressTick =
      hasLineCues || rolloutFlags.enableLineSyncKaraoke || Boolean(activeAudioSlice?.endSec);
    if (!needsProgressTick) return;
    const id = window.setInterval(() => {
      const el = audioRef.current;
      if (!el) return;
      if (enforceAudioSliceEnd(el)) return;
      const t = el.currentTime;
      if (!Number.isFinite(t)) return;
      if (Math.abs(t - lastReportedTimeRef.current) >= 0.1) {
        lastReportedTimeRef.current = t;
        setCurrentTime(t);
      }
    }, 130);
    return () => window.clearInterval(id);
  }, [isPlaying, hasLineCues, rolloutFlags.enableLineSyncKaraoke, activeAudioSlice, enforceAudioSliceEnd]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
  }, [playbackRate, activeTrack?.url]);

  const sbtAudioTracksRef = useRef(sbtAudioTracks);
  sbtAudioTracksRef.current = sbtAudioTracks;
  const selectedTrackIdxRef = useRef(selectedTrackIdx);
  selectedTrackIdxRef.current = selectedTrackIdx;
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;

  const seekAndPlayEl = useCallback(
    async (el: HTMLAudioElement, startSec: number, autoPlay: boolean, reqSeq?: number) => {
      const seq = reqSeq ?? ++playReqSeqRef.current;
      if (seq !== playReqSeqRef.current) return;
      clearPendingSeek();

      if (Math.abs((el.currentTime || 0) - startSec) > 0.08) {
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            if (seekTimerRef.current !== null) {
              window.clearTimeout(seekTimerRef.current);
              seekTimerRef.current = null;
            }
            if (seekCancelRef.current === finish) {
              seekCancelRef.current = null;
            }
            el.removeEventListener('seeked', finish);
            resolve();
          };
          seekCancelRef.current = finish;
          el.addEventListener('seeked', finish, { once: true });
          try {
            el.currentTime = startSec;
          } catch {
            finish();
            return;
          }
          seekTimerRef.current = window.setTimeout(finish, 350);
        });
      }

      if (seq !== playReqSeqRef.current) return;
      const nextT = el.currentTime || startSec;
      lastReportedTimeRef.current = nextT;
      setCurrentTime(nextT);
      if (autoPlay) {
        try {
          el.playbackRate = playbackRateRef.current;
          await el.play();
          if (seq !== playReqSeqRef.current) return;
          setIsPlaying(true);
        } catch {
          if (seq !== playReqSeqRef.current) return;
          setIsPlaying(false);
        }
      }
    },
    [clearPendingSeek]
  );

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el || !activeTrack?.url) return;
    if (el.paused) {
      userScrollPauseUntilRef.current = 0;
      const seq = ++playReqSeqRef.current;
      try {
        el.playbackRate = playbackRate;
        await el.play();
        if (seq !== playReqSeqRef.current) return;
        setIsPlaying(true);
      } catch {
        if (seq !== playReqSeqRef.current) return;
        setIsPlaying(false);
      }
    } else {
      playReqSeqRef.current += 1;
      clearPendingSeek();
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleSeekOffset = (delta: number) => {
    const el = audioRef.current;
    if (!el) return;
    const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration || 0;
    const next = Math.max(0, maxDur > 0 ? Math.min(maxDur, el.currentTime + delta) : el.currentTime + delta);
    el.currentTime = next;
    lastReportedTimeRef.current = next;
    setCurrentTime(next);
  };

  const handleSelectTrack = (tIdx: number) => {
    playReqSeqRef.current += 1;
    clearPendingSeek();
    pendingSeekRef.current = null;
    try {
      audioRef.current?.pause();
    } catch {
      // ignore
    }
    setIsPlaying(false);
    setActiveAudioSlice(null);
    activeAudioSliceRef.current = null;
    lastReportedTimeRef.current = 0;
    setCurrentTime(0);
    setSelectedTrackIdx(tIdx);
  };

  const renderAudioSettingsContent = (scope: 'top' | 'mobile') => {
    const isLineSyncEligible = rolloutFlags.enableLineSyncKaraoke && hasLineCues;
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => handleSeekOffset(-5)}
            className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{tr('Lùi 5s', '-5s')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSeekOffset(5)}
            className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
          >
            <span>{tr('Tới 5s', '+5s')}</span>
            <RotateCw className="h-3 w-3" />
          </button>
          <button
            type="button"
            aria-label={tr('Đổi tốc độ phát', 'Change playback speed')}
            onClick={() => setPlaybackRate((r) => (r === 1 ? 0.85 : 1))}
            className={`inline-flex min-h-[34px] items-center justify-center rounded-lg border px-2 text-[11px] font-bold tabular-nums transition-colors ${
              playbackRate === 0.85
                ? 'border-red-300 bg-red-50 text-red-900'
                : 'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
            }`}
          >
            {playbackRate === 0.85 ? '0.85x' : '1x'}
          </button>
        </div>

        {isLineSyncEligible && (
          <div className="space-y-1.5 border-t border-stone-100 pt-2">
            <button
              type="button"
              data-testid={scope === 'top' ? 'toggle-line-sync-btn' : 'mobile-toggle-line-sync-btn'}
              role="switch"
              aria-checked={lineSyncEnabled}
              aria-pressed={lineSyncEnabled}
              onClick={() => setLineSyncEnabled((v) => !v)}
              className="flex min-h-[34px] w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11.5px] font-semibold text-stone-800 hover:bg-stone-50"
            >
              <span>{tr('Gạch chân theo lời đọc', 'Highlight active line')}</span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  lineSyncEnabled ? 'bg-red-800' : 'bg-stone-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    lineSyncEnabled ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              data-testid={scope === 'top' ? 'toggle-auto-follow-btn' : 'mobile-toggle-auto-follow-btn'}
              role="switch"
              aria-checked={autoFollowLine}
              aria-pressed={autoFollowLine}
              onClick={() => setAutoFollowLine((v) => !v)}
              className={`flex min-h-[34px] w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11.5px] font-semibold text-stone-800 hover:bg-stone-50 ${
                !lineSyncEnabled ? 'opacity-55' : ''
              }`}
            >
              <span>{tr('Tự cuộn theo câu', 'Auto-scroll to line')}</span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  autoFollowLine ? 'bg-red-800' : 'bg-stone-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    autoFollowLine ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>
          </div>
        )}

        {scope === 'mobile' && sbtAudioTracks.length > 1 && (
          <div className="flex flex-wrap gap-1 border-t border-stone-100 pt-2">
            {sbtAudioTracks.map((track, tIdx) => {
              const isSel = tIdx === selectedTrackIdx;
              return (
                <button
                  key={track.id || tIdx}
                  type="button"
                  data-testid={`mobile-track-pill-${tIdx}`}
                  title={track.name}
                  aria-label={track.name}
                  onClick={() => handleSelectTrack(tIdx)}
                  className={`inline-flex h-[26px] items-center whitespace-nowrap rounded-lg border px-2 text-[11px] font-bold transition-colors ${
                    isSel
                      ? 'border-red-800 bg-red-800 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-red-300 hover:bg-red-50'
                  }`}
                >
                  {formatShortTrackLabel(track, tr)}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const handlePlaySlice = useCallback(async (opts: {
    trackMatch: string;
    startSec: number;
    endSec?: number;
    label: string;
  }) => {
    userScrollPauseUntilRef.current = 0;
    const tracks = sbtAudioTracksRef.current;
    if (!tracks.length) return;
    const seq = ++playReqSeqRef.current;
    clearPendingSeek();
    pendingSeekRef.current = null;

    const keyLower = opts.trackMatch.toLowerCase();
    const matchedIdx = tracks.findIndex((t) =>
      `${t.name || ''} ${t.filename || ''} ${t.id || ''}`.toLowerCase().includes(keyLower)
    );
    const currTrackIdx = selectedTrackIdxRef.current;
    const nextIdx = matchedIdx >= 0 ? matchedIdx : currTrackIdx;
    const nextSlice = {
      label: opts.label,
      startSec: opts.startSec,
      endSec: opts.endSec,
    };
    setActiveAudioSlice(nextSlice);
    activeAudioSliceRef.current = nextSlice;
    lastReportedTimeRef.current = opts.startSec;
    setCurrentTime(opts.startSec);

    if (nextIdx !== currTrackIdx) {
      try {
        audioRef.current?.pause();
      } catch {
        // ignore
      }
      setIsPlaying(false);
      pendingSeekRef.current = { startSec: opts.startSec, autoPlay: true, seq };
      setSelectedTrackIdx(nextIdx);
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    await seekAndPlayEl(el, opts.startSec, true, seq);
  }, [clearPendingSeek, seekAndPlayEl]);

  const allQuestions = useMemo(() => Array.from(questionsById.values()), [questionsById]);
  const autoGradedQuestions = useMemo(
    () => allQuestions.filter((q) => !isOpenEndedQuestion(q)),
    [allQuestions]
  );
  const openEndedQuestions = useMemo(
    () => allQuestions.filter((q) => isOpenEndedQuestion(q)),
    [allQuestions]
  );
  const totalCount = allQuestions.length;
  const autoTotalCount = autoGradedQuestions.length;
  const openTotalCount = openEndedQuestions.length;
  const answeredCount = useMemo(
    () => allQuestions.filter((q) => String(answers[q.id] || '').trim().length > 0).length,
    [allQuestions, answers]
  );
  const openAnsweredCount = useMemo(
    () =>
      openEndedQuestions.filter((q) => String(answers[q.id] || '').trim().length > 0).length,
    [openEndedQuestions, answers]
  );
  const correctCount = useMemo(
    () => autoGradedQuestions.filter((q) => isAnswerCorrect(q, answers[q.id])).length,
    [autoGradedQuestions, answers]
  );
  const progressPct = totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobileViewport(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener?.(update);
    return () => mq.removeListener?.(update);
  }, []);

  const questionNavItems = useMemo(() => {
    const list: Array<{
      id: string;
      num: string;
      skill: PdfOverlayPage['skill'];
      printedPage: number;
      question: SbtQuestion;
    }> = [];
    for (const pg of overlayConfig.pages) {
      for (const ov of pg.questionOverlays) {
        const q = questionsById.get(ov.questionId);
        if (!q) continue;
        list.push({
          id: q.id,
          num: String(q.num),
          skill: pg.skill,
          printedPage: pg.printedPage,
          question: q,
        });
      }
    }
    return list;
  }, [overlayConfig.pages, questionsById]);

  const questionNavGroups = useMemo(() => {
    const groups: Array<{
      groupKey: string;
      skill: PdfOverlayPage['skill'];
      label: string;
      items: typeof questionNavItems;
    }> = [];
    const getGroupMeta = (item: (typeof questionNavItems)[number]) => {
      if (/^TV\d+$/i.test(item.num)) {
        return { key: 'vocab', name: tr('Từ vựng', 'Vocab') };
      }
      if (/^P\d+\.\d+$/i.test(item.num)) {
        return { key: 'yuyin', name: tr('Ngữ âm', 'Phonetics') };
      }
      if (item.skill === 'listening') return { key: 'listening', name: tr('Nghe', 'Listening') };
      if (item.skill === 'writing') return { key: 'writing', name: tr('Viết', 'Writing') };
      return { key: 'reading', name: tr('Đọc', 'Reading') };
    };
    for (const item of questionNavItems) {
      const gm = getGroupMeta(item);
      const prev = groups[groups.length - 1];
      if (!prev || prev.groupKey !== gm.key) {
        groups.push({ groupKey: gm.key, skill: item.skill, label: gm.name, items: [item] });
      } else {
        prev.items.push(item);
      }
    }
    for (const g of groups) {
      const first = formatDisplayNum(g.items[0]?.num || '');
      const last = formatDisplayNum(g.items[g.items.length - 1]?.num || '');
      if (g.groupKey === 'vocab') {
        g.label = tr(`Từ vựng 1–${g.items.length}`, `Vocab 1–${g.items.length}`);
      } else if (g.groupKey === 'yuyin') {
        g.label = tr('Ngữ âm', 'Phonetics');
      } else {
        g.label =
          first && last && first !== last
            ? `${g.label} ${first}–${last}`
            : `${g.label} ${first}`.trim();
      }
    }
    return groups;
  }, [questionNavItems, tr]);

  const photoWritingPage = useMemo(() => {
    const matches = overlayConfig.pages.filter((p) => p.inlineAction === 'photo_writing');
    return matches.length > 0 ? matches[matches.length - 1].printedPage : null;
  }, [overlayConfig.pages]);

  const [activeVisibleQid, setActiveVisibleQid] = useState<string | null>(null);
  const [flashingQid, setFlashingQid] = useState<string | null>(null);
  const [forcedRenderPages, setForcedRenderPages] = useState<Record<number, boolean>>({});
  const [isQuestionGridOpen, setIsQuestionGridOpen] = useState(false);
  const pendingJumpRef = useRef<{ qid: string; printedPage: number } | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setForcedRenderPages({});
    setIsQuestionGridOpen(false);
    setActiveVisibleQid(null);
    setFlashingQid(null);
    pendingJumpRef.current = null;
  }, [overlayConfig.key]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const anchors = Array.from(document.querySelectorAll('[data-question-anchor]'));
    if (!anchors.length) return;
    const visibleMap = new Map<string, number>();
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const qid = (e.target as HTMLElement).dataset.questionAnchor;
          if (!qid) continue;
          if (e.isIntersecting) {
            visibleMap.set(qid, e.intersectionRatio);
          } else {
            visibleMap.delete(qid);
          }
        }
        if (visibleMap.size > 0) {
          let bestId: string | null = null;
          let bestRatio = -1;
          for (const [id, r] of visibleMap.entries()) {
            if (r > bestRatio) {
              bestRatio = r;
              bestId = id;
            }
          }
          if (bestId) setActiveVisibleQid(bestId);
        }
      },
      { threshold: [0.1, 0.5], rootMargin: '-20% 0px -35% 0px' }
    );
    for (const el of anchors) obs.observe(el);
    return () => obs.disconnect();
  }, [overlayConfig.key, forcedRenderPages]);

  const triggerFlashQuestion = useCallback((qid: string) => {
    setFlashingQid(qid);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      setFlashingQid((curr) => (curr === qid ? null : curr));
    }, 1100);
  }, []);

  const handlePageRendered = useCallback((printedPage: number) => {
    const pending = pendingJumpRef.current;
    if (!pending || pending.printedPage !== printedPage) return;
    pendingJumpRef.current = null;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document
          .getElementById(`overlay-q-anchor-${pending.qid}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        triggerFlashQuestion(pending.qid);
      });
    });
  }, [triggerFlashQuestion]);

  const handleSelectAnswer = useCallback((qId: string, val: string) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
  }, []);

  const handleSetPickerQid = useCallback((qId: string | null) => {
    setActivePickerQid(qId);
  }, []);

  const handleOpenPopover = useCallback((item: ActivePopoverItem) => {
    setActivePopover(item);
  }, []);

  const pageMembershipByPrintedPage = useMemo(() => {
    const map = new Map<
      number,
      { cueIds: Set<string>; questionIds: Set<string>; audioLabels: Set<string> }
    >();
    for (const pg of overlayConfig.pages) {
      const cueIds = new Set((pg.lineCues || []).map((c) => c.id));
      const questionIds = new Set(pg.questionOverlays.map((ov) => ov.questionId));
      const audioLabels = new Set<string>();
      for (const sp of pg.sectionAudioPins || []) audioLabels.add(sp.label);
      for (const pp of pg.practicePins || []) audioLabels.add(pp.numLabel);
      for (const cue of pg.lineCues || []) {
        audioLabels.add(cue.speaker ? `${cue.speaker}: ${cue.textZh}` : cue.textZh);
      }
      for (const ov of pg.questionOverlays) {
        const q = questionsById.get(ov.questionId);
        if (q) audioLabels.add(`Câu ${q.num}`);
      }
      map.set(pg.printedPage, { cueIds, questionIds, audioLabels });
    }
    return map;
  }, [overlayConfig.pages, questionsById]);

  const scrollToQuestion = (item: (typeof questionNavItems)[number]) => {
    setIsQuestionGridOpen(false);
    setActiveVisibleQid(item.id);
    const canvasReady = document.querySelector(
      `[data-testid="overlay-pdf-canvas-${item.printedPage}"][data-rendered-page]`
    );
    const anchorEl = document.getElementById(`overlay-q-anchor-${item.id}`);
    if (canvasReady && anchorEl) {
      anchorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      triggerFlashQuestion(item.id);
      return;
    }
    pendingJumpRef.current = { qid: item.id, printedPage: item.printedPage };
    setForcedRenderPages((prev) =>
      prev[item.printedPage] ? prev : { ...prev, [item.printedPage]: true }
    );
    const pageEl = document.getElementById(`overlay-page-${item.printedPage}`);
    if (anchorEl) {
      anchorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      pageEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    triggerFlashQuestion(item.id);
  };

  const scrollToWritingPage = () => {
    if (!photoWritingPage) return;
    setIsQuestionGridOpen(false);
    setForcedRenderPages((prev) =>
      prev[photoWritingPage] ? prev : { ...prev, [photoWritingPage]: true }
    );
    document
      .getElementById(`overlay-page-${photoWritingPage}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const scrollToSubmitBar = () => {
    setIsQuestionGridOpen(false);
    document
      .querySelector('[data-testid="overlay-submit-bar"], [data-testid="overlay-sgk-check-bar"]')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const scrollToFirstUnanswered = () => {
    const firstMissing = questionNavItems.find(
      (item) => String(answers[item.id] || '').trim().length === 0
    );
    if (firstMissing) {
      scrollToQuestion(firstMissing);
    } else if (questionNavItems[0]) {
      scrollToQuestion(questionNavItems[0]);
    }
  };

  const getNavChipCls = (item: (typeof questionNavItems)[number], size: 'sm' | 'lg') => {
    const userVal = String(answers[item.id] || '').trim();
    const hasVal = userVal.length > 0;
    const isOpenEnded = isOpenEndedQuestion(item.question);
    const isActiveVis = activeVisibleQid === item.id;
    let stateCls =
      'border-stone-200 bg-stone-100 text-stone-700 hover:border-red-300 hover:bg-red-50 hover:text-red-900';
    if (isChecked) {
      if (isOpenEnded) {
        stateCls = hasVal
          ? 'border-sky-700 bg-sky-600 text-white'
          : 'border-amber-400 bg-amber-100 text-amber-900';
      } else if (isAnswerCorrect(item.question, userVal)) {
        stateCls = 'border-emerald-700 bg-emerald-600 text-white';
      } else if (hasVal) {
        stateCls = 'border-red-700 bg-red-600 text-white';
      } else {
        stateCls = 'border-amber-400 bg-amber-100 text-amber-950';
      }
    } else if (hasVal) {
      stateCls = 'border-red-900 bg-red-800 text-white';
    }
    const visCls = isActiveVis ? 'ring-2 ring-amber-400 ring-offset-1' : '';
    const sizeCls =
      size === 'lg'
        ? 'min-h-[42px] min-w-[42px] rounded-xl text-xs font-extrabold'
        : 'h-6 min-w-[26px] px-1.5 rounded-md text-[11px] font-bold shrink-0';
    return `inline-flex items-center justify-center border tabular-nums transition-colors ${sizeCls} ${stateCls} ${visCls}`;
  };

  const buildResultSummary = () => {
    const photoCount = attachedFiles.filter((f) => f.mimeType.startsWith('image/')).length;
    const audioCount = attachedFiles.filter((f) => f.mimeType.startsWith('audio/')).length;
    const attachParts: string[] = [];
    if (photoCount > 0) attachParts.push(tr(`${photoCount} ảnh vở viết`, `${photoCount} notebook photo(s)`));
    if (audioCount > 0) attachParts.push(tr(`${audioCount} bản thu âm đọc lại`, `${audioCount} voice recording(s)`));
    const attachNote =
      attachParts.length > 0 ? `\n${tr('Đính kèm:', 'Attached:')} ${attachParts.join(' · ')}.` : '';

    if (totalCount === 0) {
      return (
        [
          tr(
            `[Bài tập luyện nghe & đọc trên trang sách · ${overlayConfig.titleVi}]`,
            `[Workbook listening & reading practice · ${overlayConfig.titleVi}]`
          ),
          tr(
            'Học viên xác nhận đã nghe băng và luyện đọc đầy đủ các mục trong sách bài tập.',
            'Student confirmed completing all listening and reading sections in the workbook.'
          ),
        ].join('\n') + attachNote
      );
    }
    const wrongList = autoGradedQuestions
      .filter((q) => !isAnswerCorrect(q, answers[q.id]))
      .map((q) => `${tr('Câu', 'Q')} ${formatDisplayNum(q.num)}`)
      .slice(0, 12);
    const pct = autoTotalCount > 0 ? Math.round((correctCount / autoTotalCount) * 100) : 0;
    const scoreLine =
      autoTotalCount > 0
        ? tr(
            `Đã làm: ${answeredCount}/${totalCount} câu · Tự chấm: ${correctCount}/${autoTotalCount} câu (${pct}%)${
              openTotalCount > 0 ? ` · Tự luận (GV chấm): ${openAnsweredCount}/${openTotalCount} câu` : ''
            }.`,
            `Answered: ${answeredCount}/${totalCount} · Auto-graded: ${correctCount}/${autoTotalCount} (${pct}%)${
              openTotalCount > 0 ? ` · Open-ended (Teacher): ${openAnsweredCount}/${openTotalCount}` : ''
            }.`
          )
        : tr(
            `Đã làm: ${openAnsweredCount}/${openTotalCount} câu tự luận (GV chấm).`,
            `Answered: ${openAnsweredCount}/${openTotalCount} open-ended items (Teacher review).`
          );
    return (
      [
        tr(
          `[Bài tập trực tiếp trên sách · ${overlayConfig.titleVi}]`,
          `[Interactive workbook · ${overlayConfig.titleVi}]`
        ),
        scoreLine,
        wrongList.length > 0
          ? tr(`Câu cần ôn lại: ${wrongList.join(', ')}.`, `Items to review: ${wrongList.join(', ')}.`)
          : tr('Đạt trọn vẹn tất cả câu tự chấm!', 'All auto-graded items correct!'),
      ].join('\n') + attachNote
    );
  };

  const buildStructuredWorkbookAnswers = (): Record<string, unknown> => {
    const cleanAnswers: Record<string, string> = {};
    for (const [k, v] of Object.entries(answers)) {
      const trimmed = String(v || '').trim();
      if (trimmed) cleanAnswers[k] = trimmed;
    }
    const score10 =
      autoTotalCount > 0 ? Number(((correctCount / autoTotalCount) * 10).toFixed(1)) : null;
    return {
      bundleKey: overlayConfig.key,
      titleVi: overlayConfig.titleVi,
      mode: 'pdf_overlay',
      totalQuestions: totalCount,
      answeredCount,
      autoTotalCount,
      autoCorrectCount: correctCount,
      score10,
      openTotalCount,
      openAnsweredCount,
      answers: cleanAnswers,
    };
  };

  const handleCheckAndSubmit = async () => {
    setIsChecked(true);
    try {
      await onSubmitWorksheetResult(buildResultSummary(), buildStructuredWorkbookAnswers());
    } catch {
      // Surface error gracefully via submitError & toast without unhandled rejection
    }
  };

  const handleReset = () => {
    skipNextDraftSaveRef.current = true;
    draftDirtyRef.current = false;
    setAnswers({});
    setIsChecked(false);
    setActivePickerQid(null);
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // ignore
    }
  };

  const hasBottomMobileBar =
    sbtAudioTracks.length > 0 || questionNavItems.length > 0 || photoWritingPage !== null;

  return (
    <div
      data-testid="pdf-overlay-workbook"
      className={`mt-3 space-y-2.5 ${hasBottomMobileBar ? 'pb-44 sm:pb-0' : ''}`}
    >
      {/* Sticky Control & Mini Audio Bar */}
      <div
        data-testid="pdf-overlay-sticky-bar"
        className="relative sm:sticky sm:top-14 z-20 space-y-1.5 rounded-2xl border border-stone-200 bg-white/95 p-2 shadow-sm backdrop-blur-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {!isMobileViewport && totalCount > 0 && (
              <button
                type="button"
                data-testid="question-progress-counter"
                onClick={answeredCount === totalCount ? scrollToSubmitBar : scrollToFirstUnanswered}
                className={`inline-flex min-h-[30px] items-center gap-2 rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums transition-colors ${
                  answeredCount === totalCount
                    ? 'bg-emerald-600 text-white shadow-2xs hover:bg-emerald-700'
                    : 'border border-stone-200 bg-stone-50 text-stone-800 hover:border-red-300 hover:bg-red-50'
                }`}
              >
                <span>
                  {answeredCount === totalCount
                    ? hideSubmitBar
                      ? tr(`Xong ${totalCount}/${totalCount} · Xem đáp án`, `Done ${totalCount}/${totalCount} · Check`)
                      : tr(`Xong ${totalCount}/${totalCount} · Nộp bài`, `Done ${totalCount}/${totalCount} · Submit`)
                    : tr(`Đã làm ${answeredCount}/${totalCount} câu`, `Answered ${answeredCount}/${totalCount}`)}
                </span>
                {answeredCount < totalCount && (
                  <span className="h-1.5 w-14 overflow-hidden rounded-full bg-stone-200">
                    <span
                      className="block h-full rounded-full bg-red-800 transition-[width]"
                      style={{ width: `${progressPct}%` }}
                    />
                  </span>
                )}
              </button>
            )}
            {isChecked && autoTotalCount > 0 && (
              <span
                data-testid="overlay-score-badge"
                className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                  correctCount >= Math.ceil(autoTotalCount * 0.7)
                    ? 'bg-emerald-100 text-emerald-900'
                    : 'bg-amber-100 text-amber-950'
                }`}
              >
                {tr(`Đúng ${correctCount}/${autoTotalCount}`, `Score ${correctCount}/${autoTotalCount}`)}
                {openTotalCount > 0
                  ? tr(` · ${openAnsweredCount}/${openTotalCount} tự luận`, ` · ${openAnsweredCount}/${openTotalCount} open`)
                  : ''}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              data-testid="toggle-clean-page-btn"
              aria-pressed={hidePins}
              onClick={() => setHidePins((v) => !v)}
              className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                hidePins
                  ? 'border-red-700 bg-red-800 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              {hidePins ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 text-red-800" />}
              <span>{hidePins ? tr('Hiện nút', 'Show pins') : tr('Ẩn nút', 'Hide pins')}</span>
            </button>
            {onSwitchToCardMode && (
              <button
                type="button"
                data-testid="switch-to-card-mode-btn"
                onClick={onSwitchToCardMode}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
              >
                <LayoutList className="h-3 w-3 text-red-800" />
                <span>{tr('Dạng thẻ lớn', 'Card view')}</span>
              </button>
            )}
            {onOpenFullPdf && (
              <button
                type="button"
                onClick={() => onOpenFullPdf(sbtMaterial, overlayConfig.pages[0]?.pdfPage)}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
              >
                <Maximize2 className="h-3 w-3 text-red-800" />
                <span className="hidden sm:inline">{tr('Phóng to', 'Fullscreen')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Desktop Question Number Bar */}
        {!isMobileViewport && (questionNavItems.length > 0 || photoWritingPage !== null) && (
          <div
            data-testid="question-nav"
            className="flex items-center gap-1.5 rounded-xl border border-stone-200/80 bg-stone-50/75 px-2 py-1"
          >
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
              {questionNavGroups.map((grp, gIdx) => (
                <React.Fragment key={`${grp.skill}-${gIdx}`}>
                  {gIdx > 0 && (
                    <span aria-hidden="true" className="mx-1 shrink-0 text-stone-300">
                      │
                    </span>
                  )}
                  <span className="mr-0.5 shrink-0 text-[10px] font-bold text-stone-500">
                    {grp.label}
                  </span>
                  {grp.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`question-nav-chip-${item.num}`}
                      aria-label={tr(`Đi tới câu ${item.num}`, `Jump to question ${item.num}`)}
                      onClick={() => scrollToQuestion(item)}
                      className={getNavChipCls(item, 'sm')}
                    >
                      {formatDisplayNum(item.num)}
                    </button>
                  ))}
                </React.Fragment>
              ))}
              {photoWritingPage !== null && (
                <>
                  {questionNavGroups.length > 0 && (
                    <span aria-hidden="true" className="mx-1 shrink-0 text-stone-300">
                      │
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid="question-nav-writing"
                    onClick={scrollToWritingPage}
                    className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 text-[10.5px] font-bold text-amber-950 hover:bg-amber-100"
                  >
                    <span>{tr('Viết 📷', 'Write 📷')}</span>
                  </button>
                </>
              )}
            </div>
            {questionNavItems.length > 0 && (
              <button
                type="button"
                data-testid="question-nav-open-grid"
                onClick={() => setIsQuestionGridOpen(true)}
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-stone-300 bg-white px-2 text-[10.5px] font-bold text-stone-700 hover:border-red-300 hover:bg-red-50 hover:text-red-900"
              >
                <LayoutGrid className="h-3 w-3 text-red-800" />
                <span>{tr('Tất cả', 'All')}</span>
              </button>
            )}
          </div>
        )}

        {/* Sticky Embedded Audio Player */}
        {sbtAudioTracks.length > 0 && (
          <div
            data-testid="pdf-overlay-audio-bar"
            className="relative rounded-xl border border-amber-200 bg-amber-50/55 px-2 py-1.5"
          >
            <div
              className={`flex flex-col gap-1.5 ${
                sbtAudioTracks.length > 1 && sbtAudioTracks.length <= 4
                  ? 'lg:flex-row lg:items-center lg:gap-2'
                  : ''
              }`}
            >
              <div
                ref={topAudioBarRef}
                className="flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 sm:gap-2"
              >
                <button
                  type="button"
                  data-testid="overlay-audio-play-btn"
                  onClick={handleTogglePlay}
                  disabled={!activeTrack?.url}
                  aria-label={isPlaying ? tr('Tạm dừng', 'Pause') : tr('Phát', 'Play')}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-800 text-white shadow-xs hover:bg-red-900 disabled:opacity-50"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
                </button>

                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? Math.floor(duration) : 100}
                  value={Math.min(Math.floor(currentTime), duration > 0 ? Math.floor(duration) : 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    setActiveAudioSlice(null);
                    if (audioRef.current) audioRef.current.currentTime = v;
                    lastReportedTimeRef.current = v;
                    setCurrentTime(v);
                  }}
                  aria-label={tr('Thanh tua âm thanh', 'Audio seek bar')}
                  className="h-1.5 min-w-[72px] flex-1 cursor-pointer accent-red-800"
                />

                <button
                  type="button"
                  data-testid="audio-time-rewind-btn"
                  onClick={() => handleSeekOffset(-5)}
                  title={tr('Chạm để lùi 5 giây', 'Tap to rewind 5s')}
                  aria-label={tr('Thời gian phát — chạm để lùi 5 giây', 'Playback time — tap to rewind 5s')}
                  className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-md px-1.5 text-[11px] font-bold tabular-nums text-stone-700 transition-colors hover:bg-amber-100/90 hover:text-red-900 active:bg-amber-200/80"
                >
                  {audioTimeLabel}
                </button>

                <div ref={topAudioSettingsRef} className="relative shrink-0">
                  <button
                    type="button"
                    data-testid="audio-settings-btn"
                    aria-expanded={openAudioSettingsMenu === 'top'}
                    aria-label={tr('Cài đặt âm thanh', 'Audio settings')}
                    onClick={() =>
                      setOpenAudioSettingsMenu((curr) => (curr === 'top' ? null : 'top'))
                    }
                    className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                      openAudioSettingsMenu === 'top'
                        ? 'border-red-700 bg-red-800 text-white'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <Settings className="h-4 w-4" />
                    {playbackRate !== 1 && openAudioSettingsMenu !== 'top' && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-red-700"
                      />
                    )}
                  </button>

                  {openAudioSettingsMenu === 'top' && (
                    <div
                      data-testid="audio-settings-panel"
                      role="dialog"
                      aria-label={tr('Cài đặt phát âm thanh', 'Audio playback settings')}
                      className="absolute right-0 top-full z-40 mt-1.5 w-[264px] max-w-[calc(100vw-2rem)] rounded-xl border border-stone-200 bg-white p-2.5 shadow-xl"
                    >
                      {renderAudioSettingsContent('top')}
                    </div>
                  )}
                </div>
              </div>

              {sbtAudioTracks.length > 1 && (
                <div
                  className={`flex flex-nowrap items-center gap-1 overflow-x-auto ${
                    sbtAudioTracks.length <= 4
                      ? 'lg:shrink-0 lg:border-l lg:border-amber-200/90 lg:pl-2'
                      : ''
                  }`}
                >
                  {sbtAudioTracks.map((track, tIdx) => {
                    const isSel = tIdx === selectedTrackIdx;
                    const shortLabel = formatShortTrackLabel(track, tr);
                    return (
                      <button
                        key={track.id || tIdx}
                        type="button"
                        data-testid={`overlay-track-pill-${tIdx}`}
                        title={track.name}
                        aria-label={track.name}
                        onClick={() => handleSelectTrack(tIdx)}
                        className={`inline-flex h-[26px] shrink-0 items-center whitespace-nowrap rounded-lg border px-2 text-[11px] font-bold transition-colors ${
                          isSel
                            ? 'border-red-800 bg-red-800 text-white'
                            : 'border-stone-200 bg-white text-stone-700 hover:border-red-300 hover:bg-red-50'
                        }`}
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {showLineSync && activeLineCue && !isCuePreview && captionCollapsed && (
              <div className="mt-1 flex justify-end">
                <button
                  type="button"
                  data-testid="toggle-caption-btn"
                  aria-expanded="false"
                  onClick={() => setCaptionCollapsed(false)}
                  className="inline-flex h-6 items-center gap-1 rounded-md border border-stone-200 bg-white px-2 text-[10.5px] font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <ChevronDown className="h-3 w-3 text-red-800" />
                  <span>{isSgkMode ? tr('Phụ đề', 'Captions') : tr('Hiện lời thoại', 'Show transcript')}</span>
                </button>
              </div>
            )}

            {showLineSync && activeLineCue && !isCuePreview && !captionCollapsed && (
              <div
                data-testid="live-line-cue-caption"
                className="mt-1.5 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-white/95 px-2.5 py-1 text-xs shadow-2xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="rounded bg-red-800 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      {activeLineCue.speaker || tr('Đang đọc', 'Speaking')}
                    </span>
                    <span className="font-bold text-stone-900">{activeLineCue.textZh}</span>
                    {formatUniqueCuePinyin(activeLineCue.textZh, activeLineCue.pinyin) && (
                      <span className="text-[11px] text-stone-500">
                        {formatUniqueCuePinyin(activeLineCue.textZh, activeLineCue.pinyin)}
                      </span>
                    )}
                  </div>
                  {activeLineCue.textVi && (
                    <p className="mt-0.5 text-[11px] font-semibold text-red-900">
                      {activeLineCue.textVi}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="toggle-caption-btn"
                  aria-expanded="true"
                  aria-label={tr('Thu gọn phụ đề', 'Collapse captions')}
                  onClick={() => setCaptionCollapsed(true)}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600 hover:bg-stone-100"
                >
                  <ChevronUp className="h-3 w-3" />
                  <span className="hidden sm:inline">{tr('Thu gọn', 'Hide')}</span>
                </button>
              </div>
            )}

            <audio
              ref={audioRef}
              data-testid="overlay-audio-element"
              preload="metadata"
              src={activeTrack?.url || undefined}
              onLoadedMetadata={async (e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setDuration(dur);
                if (pendingSeekRef.current) {
                  const { startSec, autoPlay, seq } = pendingSeekRef.current;
                  pendingSeekRef.current = null;
                  await seekAndPlayEl(e.currentTarget, startSec, autoPlay, seq);
                }
              }}
              onCanPlay={async (e) => {
                if (pendingSeekRef.current) {
                  const { startSec, autoPlay, seq } = pendingSeekRef.current;
                  pendingSeekRef.current = null;
                  await seekAndPlayEl(e.currentTarget, startSec, autoPlay, seq);
                }
              }}
              onTimeUpdate={(e) => {
                if (enforceAudioSliceEnd(e.currentTarget)) return;
                const t = e.currentTarget.currentTime || 0;
                if (Math.abs(t - lastReportedTimeRef.current) >= 0.1) {
                  lastReportedTimeRef.current = t;
                  setCurrentTime(t);
                }
              }}
              onEnded={() => {
                playReqSeqRef.current += 1;
                clearPendingSeek();
                setIsPlaying(false);
                setActiveAudioSlice(null);
                activeAudioSliceRef.current = null;
              }}
              onPause={() => setIsPlaying(false)}
              onPlay={() => setIsPlaying(true)}
              className="hidden"
            />
          </div>
        )}

        {sbtAudioTracks.length === 0 && missingAudioNoticeVi && (
          <div
            data-testid="missing-audio-notice"
            className="rounded-xl border border-amber-200 bg-amber-50/75 px-3 py-2 text-[11px] font-semibold text-amber-950"
          >
            {missingAudioNoticeVi}
          </div>
        )}
      </div>

      {/* Continuous Vertical Scrolling Authentic Scanned SBT Pages */}
      <div className="space-y-4">
        {overlayConfig.pages.map((pg, idx) => {
          const meta = pageMembershipByPrintedPage.get(pg.printedPage);
          const hasActiveCue = Boolean(activeLineCue && meta?.cueIds.has(activeLineCue.id));
          const hasActiveQ = Boolean(activeListeningQid && meta?.questionIds.has(activeListeningQid));
          const hasActiveSliceLabel = Boolean(
            activeAudioSlice?.label && meta?.audioLabels.has(activeAudioSlice.label)
          );
          const hasActivePicker = Boolean(activePickerQid && meta?.questionIds.has(activePickerQid));
          const hasFlashingQ = Boolean(flashingQid && meta?.questionIds.has(flashingQid));
          const hasInlineAction = Boolean(pg.inlineAction);
          return (
            <OverlayPdfPageCard
              key={pg.printedPage}
              pageCfg={pg}
              pageIndex={idx}
              pdfDoc={pdfDoc}
              isLoadingDoc={isLoadingDoc}
              docError={docError}
              primaryWatermark={primaryLine}
              secondaryWatermark={secondaryLine}
              questionsById={questionsById}
              answers={answers}
              isChecked={isChecked}
              activePickerQid={hasActivePicker ? activePickerQid : null}
              activeAudioLabel={hasActiveSliceLabel ? activeAudioSlice?.label || null : null}
              activeLineCueId={hasActiveCue ? activeLineCue?.id || null : null}
              activeCueProgress={hasActiveCue ? activeCueProgress : 0}
              isCuePreview={hasActiveCue ? isCuePreview : false}
              activeListeningQid={hasActiveQ ? activeListeningQid : null}
              showLineSync={showLineSync}
              hidePins={hidePins}
              enableVietsubPopovers={rolloutFlags.enableVietsubPopovers}
              enableInlinePhotoVoice={rolloutFlags.enableInlinePhotoVoice}
              isSgkMode={isSgkMode}
              isMobileViewport={isMobileViewport}
              attachedFiles={hasInlineAction ? attachedFiles : EMPTY_ATTACHED_FILES}
              forceRender={Boolean(forcedRenderPages[pg.printedPage])}
              flashingQid={hasFlashingQ ? flashingQid : null}
              onPageRendered={handlePageRendered}
              onPickPhotoFiles={hasInlineAction ? onPickPhotoFiles : undefined}
              onAttachVoiceRecording={hasInlineAction ? onAttachVoiceRecording : undefined}
              onRemoveAttachedFile={hasInlineAction ? onRemoveAttachedFile : undefined}
              onSetPickerQid={handleSetPickerQid}
              onSelectAnswer={handleSelectAnswer}
              onPlaySlice={handlePlaySlice}
              onOpenPopover={handleOpenPopover}
            />
          );
        })}
      </div>

      {/* Bottom Check Answers & Submit Bar */}
      {!hideSubmitBar && (
      <div
        data-testid="overlay-submit-bar"
        className="rounded-2xl border border-stone-200 bg-stone-50 p-3 sm:p-4"
      >
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-stone-600">
          <ShieldCheck className="h-3.5 w-3.5 text-red-800" />
          <span>
            {totalCount === 0
              ? tr(
                  'Nghe và luyện đọc xong toàn bộ các mục ở trên rồi bấm nút bên dưới để xác nhận nộp bài.',
                  'Listen and read through all items above, then tap below to confirm submission.'
                )
              : tr(
                  'Làm bài xong bấm “Kiểm tra & Nộp bài” để xem đáp án đúng/sai và gửi thầy/cô.',
                  'When finished, tap “Check & Submit” to view results and send to your teacher.'
                )}
          </span>
        </div>

        {submitError && (
          <div
            data-testid="overlay-submit-error"
            role="alert"
            className="mb-2.5 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs font-medium text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <span>{submitError}</span>
          </div>
        )}

        {submittedAt && (
          <div
            data-testid="overlay-submitted-pill"
            className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>{tr('Đã nộp bài', 'Submitted')} · {formatChatTimestamp(submittedAt)}</span>
          </div>
        )}

        {attachedFiles.length > 0 && (
          <div
            data-testid="overlay-attached-summary"
            className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-red-800" />
            <span>
              {tr('Kèm', 'Attached:')}{' '}
              {[
                attachedFiles.filter((f) => f.mimeType.startsWith('image/')).length > 0
                  ? tr(
                      `${attachedFiles.filter((f) => f.mimeType.startsWith('image/')).length} ảnh vở viết`,
                      `${attachedFiles.filter((f) => f.mimeType.startsWith('image/')).length} photo(s)`
                    )
                  : '',
                attachedFiles.filter((f) => f.mimeType.startsWith('audio/')).length > 0
                  ? tr(
                      `${attachedFiles.filter((f) => f.mimeType.startsWith('audio/')).length} bản thu âm`,
                      `${attachedFiles.filter((f) => f.mimeType.startsWith('audio/')).length} recording(s)`
                    )
                  : '',
                attachedFiles.filter(
                  (f) => !f.mimeType.startsWith('image/') && !f.mimeType.startsWith('audio/')
                ).length > 0
                  ? tr(
                      `${attachedFiles.filter((f) => !f.mimeType.startsWith('image/') && !f.mimeType.startsWith('audio/')).length} tệp`,
                      `${attachedFiles.filter((f) => !f.mimeType.startsWith('image/') && !f.mimeType.startsWith('audio/')).length} file(s)`
                    )
                  : '',
              ]
                .filter(Boolean)
                .join(' & ')}{' '}
              {tr('sẽ nộp chung', 'to submit together')}
            </span>
          </div>
        )}

        {isChecked && totalCount > 0 && (
          <div
            data-testid="overlay-summary-banner"
            className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950"
          >
            <p className="text-sm font-extrabold">
              {autoTotalCount > 0
                ? tr(
                    `Kết quả chấm tự động: ${correctCount}/${autoTotalCount} câu đúng (${Math.round(
                      (correctCount / autoTotalCount) * 100
                    )}%)`,
                    `Auto-graded result: ${correctCount}/${autoTotalCount} correct (${Math.round(
                      (correctCount / autoTotalCount) * 100
                    )}%)`
                  )
                : tr(
                    `Đã làm ${openAnsweredCount}/${openTotalCount} câu tự luận (giáo viên sẽ xem và góp ý)`,
                    `Answered ${openAnsweredCount}/${openTotalCount} open-ended items (teacher will review)`
                  )}
              {autoTotalCount > 0 && openTotalCount > 0
                ? tr(
                    ` · Tự luận: ${openAnsweredCount}/${openTotalCount} câu (GV chấm)`,
                    ` · Open-ended: ${openAnsweredCount}/${openTotalCount} (Teacher)`
                  )
                : ''}
            </p>
            <p className="mt-0.5 text-emerald-900">
              {tr(
                'Câu đúng hiện viền xanh, câu làm sai hiện viền đỏ, câu chưa điền hiện viền vàng kèm đáp án chuẩn. Chạm nút 💬 bên cạnh câu bất kỳ để xem bản dịch & giải thích chi tiết!',
                'Correct items are outlined in green, incorrect in red, and unanswered in yellow with the answer key. Tap 💬 next to any item for translation & explanation!'
              )}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {totalCount > 0 && (
              <button
                type="button"
                data-testid="overlay-check-only-btn"
                onClick={() => setIsChecked(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{tr('Xem trước kết quả', 'Check answers')}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="overlay-reset-btn"
              onClick={handleReset}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{tr('Làm lại', 'Reset')}</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="overlay-check-submit-btn"
            disabled={isSubmitting || (totalCount > 0 && answeredCount === 0 && attachedFiles.length === 0)}
            onClick={handleCheckAndSubmit}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-red-900 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>
              {isSubmitting
                ? tr('Đang nộp...', 'Submitting...')
                : totalCount === 0
                ? submittedAt
                  ? tr('Cập nhật & Nộp lại', 'Update & Resubmit')
                  : tr('Xác nhận đã nghe & luyện xong · Nộp bài', 'Confirm completed · Submit')
                : submittedAt
                ? tr(`Cập nhật & Nộp lại (${answeredCount}/${totalCount})`, `Update & Resubmit (${answeredCount}/${totalCount})`)
                : tr(`Kiểm tra & Nộp bài (${answeredCount}/${totalCount})`, `Check & Submit (${answeredCount}/${totalCount})`)}
            </span>
          </button>
        </div>
      </div>
      )}

      {/* Self-check & Reset Bar for SGK Comprehension Questions */}
      {hideSubmitBar && totalCount > 0 && (
        <div
          data-testid="overlay-sgk-check-bar"
          className="rounded-2xl border border-stone-200 bg-stone-50 p-3 sm:p-4"
        >
          {isChecked && (
            <div
              data-testid="overlay-summary-banner"
              className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950"
            >
              <p className="text-sm font-extrabold">
                {tr(
                  `Kết quả hiểu bài: ${correctCount}/${autoTotalCount} câu đúng (${
                    autoTotalCount > 0 ? Math.round((correctCount / autoTotalCount) * 100) : 0
                  }%)`,
                  `Comprehension result: ${correctCount}/${autoTotalCount} correct (${
                    autoTotalCount > 0 ? Math.round((correctCount / autoTotalCount) * 100) : 0
                  }%)`
                )}
              </p>
              <p className="mt-0.5 text-emerald-900">
                {tr(
                  'Các câu đúng hiện viền xanh, câu chưa đúng hiện đáp án chuẩn ngay trên trang sách.',
                  'Correct answers have a green border; missed ones show the answer key directly on the page.'
                )}
              </p>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-stone-700">
              {tr(
                `Kiểm tra đáp án câu hỏi đọc hiểu ngay trên trang sách (${answeredCount}/${totalCount} câu):`,
                `Check reading comprehension answers on the page (${answeredCount}/${totalCount}):`
              )}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="overlay-check-only-btn"
                onClick={() => setIsChecked(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-red-900"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{tr('Xem đáp án', 'Check answers')}</span>
              </button>
              <button
                type="button"
                data-testid="overlay-reset-btn"
                onClick={handleReset}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{tr('Làm lại', 'Reset')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Non-Obstructive Translation & Explanation Popover */}
      {rolloutFlags.enableVietsubPopovers && activePopover && (
        <div
          data-testid="pdf-overlay-popover"
          role="dialog"
          aria-label={tr('Bản dịch và hướng dẫn chi tiết', 'Translation and detailed guide')}
          className="fixed inset-x-3 bottom-[148px] z-40 rounded-2xl border border-stone-300 bg-white p-3.5 shadow-2xl sm:inset-x-auto sm:bottom-20 sm:right-6 sm:w-[420px] sm:p-4 lg:bottom-6"
        >
          <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-2">
            <div>
              {activePopover.kind === 'practice' ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                  {tr('Trang', 'Page')} {activePopover.printedPage} · {activePopover.practice.numLabel}
                </span>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-red-800 px-2 py-0.5 text-[11px] font-bold text-white">
                    {tr(
                      `Câu ${formatDisplayNum(activePopover.question.num)} · Trang ${activePopover.question.pageNum}`,
                      `Q${formatDisplayNum(activePopover.question.num)} · Page ${activePopover.question.pageNum}`
                    )}
                  </span>
                  {isChecked && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${
                        isOpenEndedQuestion(activePopover.question)
                          ? String(answers[activePopover.question.id] || '').trim().length > 0
                            ? 'text-sky-700'
                            : 'text-amber-800'
                          : isAnswerCorrect(
                              activePopover.question,
                              answers[activePopover.question.id]
                            )
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {isOpenEndedQuestion(activePopover.question) ? (
                        String(answers[activePopover.question.id] || '').trim().length > 0 ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> {tr('Đã ghi nhận · Giáo viên sẽ góp ý', 'Recorded · Teacher will review')}
                          </>
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5" /> {tr('Tự viết câu hoặc chụp ảnh vở gửi thầy/cô', 'Write sentence or upload notebook photo')}
                          </>
                        )
                      ) : isAnswerCorrect(
                          activePopover.question,
                          answers[activePopover.question.id]
                        ) ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" /> {tr('Chính xác', 'Correct')}
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3.5 w-3.5" /> {tr('Đáp án đúng:', 'Correct answer:')}{' '}
                          {activePopover.question.acceptedAnswers[0]}
                        </>
                      )}
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="pdf-overlay-popover-close"
              onClick={() => setActivePopover(null)}
              aria-label={tr('Đóng khung hướng dẫn', 'Close guide')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 max-h-[55vh] space-y-2.5 overflow-y-auto pr-1 text-xs">
            {activePopover.kind === 'practice' ? (
              <>
                <p className="font-bold text-stone-900">{activePopover.practice.titleVi}</p>
                <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
                  <strong>{tr('Hướng dẫn:', 'Guide:')}</strong> {activePopover.practice.guideVi}
                </p>
                <ul className="space-y-1 text-stone-700">
                  {activePopover.practice.vietsubNotes.map((line, i) => (
                    <li key={i} className="rounded-md bg-stone-50 px-2 py-1">
                      {line}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                {activePopover.question.transcriptZh && (
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5">
                    <p className="text-[10.5px] font-bold uppercase text-stone-500">
                      {tr('Lời thoại & bản dịch băng nghe', 'Audio Transcript & Translation')}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm font-bold text-stone-900">
                      {activePopover.question.transcriptZh}
                    </p>
                    {activePopover.question.transcriptPinyin &&
                      activePopover.question.transcriptPinyin.trim().toLowerCase() !==
                        (activePopover.question.transcriptZh || '').trim().toLowerCase() && (
                        <p className="mt-0.5 whitespace-pre-line text-[11px] text-stone-500">
                          {activePopover.question.transcriptPinyin}
                        </p>
                      )}
                    {activePopover.question.transcriptVi && (
                      <p className="mt-1 whitespace-pre-line font-semibold text-red-900">
                        {tr('Dịch nghĩa:', 'Meaning:')} {activePopover.question.transcriptVi}
                      </p>
                    )}
                  </div>
                )}

                {activePopover.question.promptZh && (
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5">
                    <p className="text-sm font-bold text-stone-900">
                      {activePopover.question.promptZh}
                    </p>
                    {activePopover.question.promptPinyin &&
                      activePopover.question.promptPinyin.trim().toLowerCase() !==
                        (activePopover.question.promptZh || '').trim().toLowerCase() && (
                        <p className="text-[11px] text-stone-500">
                          {activePopover.question.promptPinyin}
                        </p>
                      )}
                    {activePopover.question.promptVi && (
                      <p className="mt-1 font-semibold text-red-900">
                        {tr('Dịch nghĩa:', 'Meaning:')} {activePopover.question.promptVi}
                      </p>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-950">
                  <strong>{tr('Mẹo làm bài:', 'Tip:')}</strong> {activePopover.question.hintVi}
                </div>

                {isChecked && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-950">
                    <strong>{tr('Giải thích đáp án:', 'Explanation:')}</strong> {activePopover.question.explanationVi}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {activePopover.question.audioSlice && (
                    <button
                      type="button"
                      onClick={() =>
                        handlePlaySlice({
                          trackMatch: activePopover.question.audioSlice!.trackMatch,
                          startSec: activePopover.question.audioSlice!.startSec,
                          endSec: activePopover.question.audioSlice!.endSec,
                          label: `Câu ${activePopover.question.num}`,
                        })
                      }
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-800 px-3 py-1 font-bold text-white hover:bg-red-900"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>{tr(`Nghe lại câu ${activePopover.question.num}`, `Replay Q${activePopover.question.num}`)}</span>
                    </button>
                  )}

                  {onAskInForum && (
                    <button
                      type="button"
                      onClick={() => {
                        const qDisp = formatDisplayNum(activePopover.question.num);
                        const forumPrefix = isMockMode
                          ? tr(
                              `[Đề thi thử Câu ${qDisp}] (Tr.${activePopover.question.pageNum}): `,
                              `[Mock Test Q${qDisp}] (p.${activePopover.question.pageNum}): `
                            )
                          : isSgkMode
                          ? tr(
                              `[SGK Bài ${overlayConfig.lessonNum} · Câu ${qDisp}] (Tr.${activePopover.question.pageNum}): `,
                              `[Textbook Lesson ${overlayConfig.lessonNum} · Q${qDisp}] (p.${activePopover.question.pageNum}): `
                            )
                          : tr(
                              `[SBT Câu ${qDisp} · Bài ${overlayConfig.lessonNum}] (Tr.${activePopover.question.pageNum}): `,
                              `[Workbook Q${qDisp} · Lesson ${overlayConfig.lessonNum}] (p.${activePopover.question.pageNum}): `
                            );
                        const forumTag = isMockMode
                          ? activePopover.question.audioSlice
                            ? tr('Nghe Đề thi thử', 'Mock Test Listening')
                            : tr('Đọc · Viết Đề thi thử', 'Mock Test Reading/Writing')
                          : isSgkMode
                          ? tr('Bài đọc SGK', 'Textbook Reading')
                          : activePopover.question.audioSlice
                          ? tr('Nghe SBT', 'Workbook Listening')
                          : tr('Đọc · Viết SBT', 'Workbook Reading/Writing');
                        onAskInForum({
                          title: forumPrefix,
                          topicTag: forumTag,
                        });
                        setActivePopover(null);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-bold text-stone-700 hover:bg-stone-50"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>{tr('Hỏi thầy/cô câu này', 'Ask teacher about this')}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* Docked Mobile Bottom Bar (always accessible on <640px; hides duplicate audio when top player is visible) */}
      {hasBottomMobileBar && (
        <div
          data-testid="mobile-mini-audio-bar"
          className="fixed inset-x-2 bottom-[78px] z-30 rounded-xl border border-amber-300/90 bg-white/95 px-2.5 py-1.5 shadow-lg backdrop-blur-md sm:hidden"
        >
          {showLineSync &&
            activeLineCue &&
            !isCuePreview &&
            !captionCollapsed &&
            sbtAudioTracks.length > 0 &&
            !isTopAudioVisible && (
              <div className="mb-1 flex items-center justify-between gap-1.5 border-b border-stone-100 pb-1 text-[11px]">
                <p className="min-w-0 flex-1 truncate font-semibold text-stone-800">
                  <span className="mr-1 rounded bg-red-800 px-1 py-0.5 text-[9.5px] font-bold text-white">
                    {activeLineCue.speaker || tr('Đọc', 'Read')}
                  </span>
                  {activeLineCue.textZh}
                  {formatUniqueCuePinyin(activeLineCue.textZh, activeLineCue.pinyin)
                    ? ` · ${formatUniqueCuePinyin(activeLineCue.textZh, activeLineCue.pinyin)}`
                    : ''}
                </p>
                <button
                  type="button"
                  aria-label={tr('Ẩn dòng phụ đề', 'Hide captions')}
                  onClick={() => setCaptionCollapsed(true)}
                  className="shrink-0 rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

          {sbtAudioTracks.length > 0 && !isTopAudioVisible ? (
            <div className="space-y-1">
              <div className="flex flex-nowrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="mobile-mini-play-btn"
                  onClick={handleTogglePlay}
                  disabled={!activeTrack?.url}
                  aria-label={isPlaying ? tr('Tạm dừng', 'Pause') : tr('Phát', 'Play')}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-800 text-white shadow-xs hover:bg-red-900 disabled:opacity-50"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? Math.floor(duration) : 100}
                  value={Math.min(Math.floor(currentTime), duration > 0 ? Math.floor(duration) : 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    setActiveAudioSlice(null);
                    if (audioRef.current) audioRef.current.currentTime = v;
                    lastReportedTimeRef.current = v;
                    setCurrentTime(v);
                  }}
                  aria-label={tr('Tua âm thanh di động', 'Mobile audio seek')}
                  className="h-1.5 min-w-[56px] flex-1 cursor-pointer accent-red-800"
                />
                <button
                  type="button"
                  data-testid="mobile-audio-time-rewind-btn"
                  onClick={() => handleSeekOffset(-5)}
                  title={tr('Chạm để lùi 5 giây', 'Tap to rewind 5s')}
                  aria-label={tr('Thời gian phát — chạm để lùi 5 giây', 'Playback time — tap to rewind 5s')}
                  className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-md px-1 text-[10.5px] font-bold tabular-nums text-stone-700 active:bg-amber-100"
                >
                  {audioTimeLabel}
                </button>
                <div ref={mobileAudioSettingsRef} className="relative shrink-0">
                  <button
                    type="button"
                    data-testid="mobile-audio-settings-btn"
                    aria-expanded={openAudioSettingsMenu === 'mobile'}
                    aria-label={tr('Cài đặt âm thanh', 'Audio settings')}
                    onClick={() =>
                      setOpenAudioSettingsMenu((curr) => (curr === 'mobile' ? null : 'mobile'))
                    }
                    className={`relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                      openAudioSettingsMenu === 'mobile'
                        ? 'border-red-700 bg-red-800 text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-700'
                    }`}
                  >
                    <Settings className="h-3.5 w-3.5" />
                    {playbackRate !== 1 && openAudioSettingsMenu !== 'mobile' && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-red-700"
                      />
                    )}
                  </button>

                  {openAudioSettingsMenu === 'mobile' &&
                    (() => {
                      const panelEl = (
                        <div
                          ref={mobileAudioSettingsPanelRef}
                          data-testid="mobile-audio-settings-panel"
                          role="dialog"
                          aria-label={tr('Cài đặt phát âm thanh', 'Audio playback settings')}
                          className="fixed inset-x-3 bottom-[148px] z-[55] mx-auto w-[264px] max-w-[calc(100vw-24px)] rounded-xl border border-stone-200 bg-white p-2.5 shadow-xl sm:hidden"
                        >
                          {renderAudioSettingsContent('mobile')}
                        </div>
                      );
                      return typeof document !== 'undefined'
                        ? createPortal(panelEl, document.body)
                        : panelEl;
                    })()}
                </div>
                {(questionNavItems.length > 0 || photoWritingPage !== null) && (
                  <button
                    type="button"
                    data-testid={isMobileViewport ? 'question-nav-open-grid' : 'mobile-question-nav-open-grid'}
                    onClick={() => setIsQuestionGridOpen(true)}
                    className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-lg border border-stone-300 bg-stone-50 px-2 text-[11px] font-extrabold tabular-nums text-stone-800"
                  >
                    {totalCount > 0 ? `${answeredCount}/${totalCount} ▴` : tr('Viết ▴', 'Write ▴')}
                  </button>
                )}
              </div>
              {totalCount > 0 && (
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <button
                    type="button"
                    data-testid={isMobileViewport ? 'question-progress-counter' : 'mobile-question-progress-counter'}
                    onClick={answeredCount === totalCount ? scrollToSubmitBar : scrollToFirstUnanswered}
                    className={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-0.5 font-bold tabular-nums ${
                      answeredCount === totalCount
                        ? 'bg-emerald-600 text-white'
                        : 'text-stone-700'
                    }`}
                  >
                    <span className="truncate">
                      {answeredCount === totalCount
                        ? hideSubmitBar
                          ? tr(`Xong ${totalCount}/${totalCount} · Xem đáp án`, `Done ${totalCount}/${totalCount} · Check`)
                          : tr(`Xong ${totalCount}/${totalCount} · Nộp bài`, `Done ${totalCount}/${totalCount} · Submit`)
                        : tr(`Đã làm ${answeredCount}/${totalCount} câu`, `Answered ${answeredCount}/${totalCount}`)}
                    </span>
                    {answeredCount < totalCount && (
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-stone-200">
                        <span
                          className="block h-full rounded-full bg-red-800 transition-[width]"
                          style={{ width: `${progressPct}%` }}
                        />
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              {totalCount > 0 ? (
                <button
                  type="button"
                  data-testid={isMobileViewport ? 'question-progress-counter' : 'mobile-question-progress-counter'}
                  onClick={answeredCount === totalCount ? scrollToSubmitBar : scrollToFirstUnanswered}
                  className={`flex min-h-[34px] min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-xs font-extrabold tabular-nums ${
                    answeredCount === totalCount
                      ? 'bg-emerald-600 text-white'
                      : 'border border-stone-200 bg-stone-50 text-stone-800'
                  }`}
                >
                  <span className="truncate">
                    {answeredCount === totalCount
                      ? hideSubmitBar
                        ? tr(`Xong ${totalCount}/${totalCount} · Xem đáp án`, `Done ${totalCount}/${totalCount} · Check`)
                        : tr(`Xong ${totalCount}/${totalCount} · Nộp bài`, `Done ${totalCount}/${totalCount} · Submit`)
                      : tr(`Đã làm ${answeredCount}/${totalCount} câu`, `Answered ${answeredCount}/${totalCount}`)}
                  </span>
                  {answeredCount < totalCount && (
                    <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-stone-200">
                      <span
                        className="block h-full rounded-full bg-red-800 transition-[width]"
                        style={{ width: `${progressPct}%` }}
                      />
                    </span>
                  )}
                </button>
              ) : (
                <span className="text-xs font-bold text-stone-700">{tr('Luyện tập trên sách', 'Practice on book')}</span>
              )}
              {(questionNavItems.length > 0 || photoWritingPage !== null) && (
                <button
                  type="button"
                  data-testid={isMobileViewport ? 'question-nav-open-grid' : 'mobile-question-nav-open-grid'}
                  onClick={() => setIsQuestionGridOpen(true)}
                  className="inline-flex min-h-[34px] shrink-0 items-center rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-extrabold tabular-nums text-stone-800 hover:bg-stone-50"
                >
                  {totalCount > 0 ? `${answeredCount}/${totalCount} ▴` : tr('Mở bảng ▴', 'Open grid ▴')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Question Navigation Grid Modal (Desktop) / Bottom Sheet (Mobile 6-col >=40px) */}
      {isQuestionGridOpen && (
        <div
          data-testid="question-nav-grid-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={tr('Bảng chọn nhanh câu hỏi', 'Question quick-jump grid')}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsQuestionGridOpen(false);
          }}
        >
          <div
            data-testid={isMobileViewport ? 'question-nav' : undefined}
            className="max-h-[78vh] w-full overflow-y-auto rounded-t-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:max-w-2xl sm:rounded-2xl"
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-stone-100 pb-2">
              <div>
                <p className="text-sm font-extrabold text-stone-900">{tr('Bảng số câu', 'Question Grid')}</p>
                <p className="text-[11px] font-semibold text-stone-500">
                  {totalCount > 0
                    ? tr(
                        `Đã làm ${answeredCount}/${totalCount} câu — chạm vào số để nhảy tới câu`,
                        `Answered ${answeredCount}/${totalCount} — tap a number to jump`
                      )
                    : tr('Chạm để mở mục bài tập', 'Tap to jump to exercise')}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng bảng số câu', 'Close question grid')}
                onClick={() => setIsQuestionGridOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              {questionNavGroups.map((grp, gIdx) => (
                <div key={`grid-${grp.skill}-${gIdx}`} className="space-y-1.5">
                  <p className="text-[11px] font-bold text-stone-600">{grp.label}</p>
                  <div className="grid grid-cols-6 gap-2 sm:grid-cols-10 sm:gap-1.5">
                    {grp.items.map((item) => (
                      <button
                        key={`grid-${item.id}`}
                        type="button"
                        data-testid={
                          isMobileViewport
                            ? `question-nav-chip-${item.num}`
                            : `question-grid-chip-${item.num}`
                        }
                        onClick={() => scrollToQuestion(item)}
                        className={getNavChipCls(item, 'lg')}
                      >
                        {formatDisplayNum(item.num)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {photoWritingPage !== null && (
                <div className="pt-1">
                  <button
                    type="button"
                    data-testid={isMobileViewport ? 'question-nav-writing' : 'question-grid-writing'}
                    onClick={scrollToWritingPage}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-100"
                  >
                    <span>
                      {tr(
                        `Viết 📷 · Chụp ảnh vở viết (Trang ${photoWritingPage})`,
                        `Write 📷 · Upload notebook photo (Page ${photoWritingPage})`
                      )}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

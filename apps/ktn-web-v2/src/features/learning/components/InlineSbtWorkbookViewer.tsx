import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Loader2,
  Maximize2,
  Pause,
  PenLine,
  Play,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trophy,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import type {
  KtnHomeworkMockExam,
  KtnHomeworkStructuredTask,
  KtnLearningMaterial,
  KtnUserSession,
} from '@/types/ktn.types';
import {
  loadCachedPdfDocument,
  MAX_PDF_CANVAS_PIXELS,
  paintCanvasWatermarks,
  type PdfJsDocument,
  type PdfJsPage,
} from '../lib/pdfCanvasEngine';
import { buildLearnerWatermarkLines } from '../utils/watermark';

export interface InlineSbtAudioTrack {
  id?: string;
  name: string;
  filename?: string;
  category?: string;
  url?: string;
}

export interface InlineSbtContext {
  printedPage: number;
  pdfPage: number;
  taskLabel: string;
  topicTag: string;
}

interface InlineSbtWorkbookViewerProps {
  courseId: string;
  lessonNum: number;
  sbtMaterial?: KtnLearningMaterial | null;
  audioTracks: InlineSbtAudioTrack[];
  tasks: KtnHomeworkStructuredTask[];
  mockExam?: KtnHomeworkMockExam | null;
  sbtStartPage?: number;
  sbtEndPage?: number;
  sbtPdfOffset?: number;
  user?: KtnUserSession | null;
  onOpenFullPdf?: (material: KtnLearningMaterial, pdfPage?: number) => void;
  onActiveContextChange?: (ctx: InlineSbtContext) => void;
}

const HSK1_COURSE_ID = '6adadba969897b0002482ca5';

function toPdfPageForCourse(printedPage: number, courseId: string, fallbackOffset = 10): number {
  const cleanP = Math.max(1, Math.round(printedPage));
  if (String(courseId || '').trim().toLowerCase() === HSK1_COURSE_ID) {
    return cleanP + (cleanP >= 62 ? 12 : 10);
  }
  return cleanP + (fallbackOffset || 10);
}

function toPrintedPageForCourse(pdfPage: number, courseId: string, fallbackOffset = 10): number {
  const cleanPdf = Math.max(1, Math.round(pdfPage));
  if (String(courseId || '').trim().toLowerCase() === HSK1_COURSE_ID) {
    return Math.max(1, cleanPdf - (cleanPdf >= 74 ? 12 : 10));
  }
  return Math.max(1, cleanPdf - (fallbackOffset || 10));
}

function parseFirstPrintedPage(pagesStr?: string | null, fallback = 1): number {
  const m = String(pagesStr || '').match(/\d+/g);
  return m && m.length > 0 ? Math.max(1, Number(m[0]) || fallback) : fallback;
}

function parseLastPrintedPage(pagesStr?: string | null, fallback = 1): number {
  const m = String(pagesStr || '').match(/\d+/g);
  return m && m.length > 0 ? Math.max(1, Number(m[m.length - 1]) || fallback) : fallback;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function formatCompactTrackPill(track: InlineSbtAudioTrack, idx: number, tr: (vi: string, en: string) => string): string {
  const raw = `${track.name || ''} ${track.filename || ''} ${track.id || ''}`.toLowerCase();
  if (raw.includes('模拟测试') || raw.includes('mock')) return tr('Đề mô phỏng', 'Mock Test');
  if (raw.includes('模拟测练')) return tr('File 2 · Mô phỏng', 'File 2 · Practice');
  if (raw.includes('听读练') || raw.includes('phần bài tập')) return tr('File 1 · Nghe hiểu', 'File 1 · Listening');
  if (raw.includes('语音') || raw.includes('phát âm') || raw.includes('luyện nghe')) return tr('Phát âm', 'Pronunciation');
  const cleanName = String(track.name || '').replace(/^File\s*\d+\s*·\s*/i, '').trim();
  if (cleanName && cleanName.length <= 24) return track.name;
  return tr(`File nghe ${idx + 1}`, `Audio ${idx + 1}`);
}

function formatCompactStepLabel(task: KtnHomeworkStructuredTask, tr: (vi: string, en: string) => string): string {
  const skillText =
    task.skill === 'listening'
      ? String(task.audioFileHint || '').includes('File 2')
        ? tr('Mô phỏng', 'Practice')
        : tr('Nghe', 'Listen')
      : task.skill === 'writing'
      ? tr('Viết', 'Write')
      : tr('Đọc', 'Read');
  return `${task.order}. ${skillText} · Tr.${task.pages}`;
}

function findMatchingTrackIdx(tracks: InlineSbtAudioTrack[], matchKey?: string | null): number {
  if (!tracks.length) return 0;
  const key = String(matchKey || '').trim().toLowerCase();
  if (!key) return -1;
  return tracks.findIndex((t) => {
    const hay = `${t.name || ''} ${t.filename || ''} ${t.id || ''}`.toLowerCase();
    return hay.includes(key);
  });
}

export const InlineSbtWorkbookViewer: React.FC<InlineSbtWorkbookViewerProps> = ({
  courseId,
  lessonNum,
  sbtMaterial,
  audioTracks,
  tasks,
  mockExam,
  sbtStartPage,
  sbtEndPage,
  sbtPdfOffset = 10,
  user,
  onOpenFullPdf,
  onActiveContextChange,
}) => {
  const { tr } = useI18n();

  const sbtAudioTracks = useMemo(() => {
    const sbtOnly = (audioTracks || []).filter(
      (t) => String(t.category || '').toLowerCase() === 'mp3_sbt'
    );
    return sbtOnly.length > 0 ? sbtOnly : audioTracks || [];
  }, [audioTracks]);

  const firstTask = tasks[0] || null;
  const defaultPrintedStart =
    firstTask?.startPage ?? parseFirstPrintedPage(firstTask?.pages, sbtStartPage || 1);
  const defaultPdfStart =
    firstTask?.pdfStartPage ?? toPdfPageForCourse(defaultPrintedStart, courseId, sbtPdfOffset);

  const [activeStepKey, setActiveStepKey] = useState<string>(
    firstTask ? `task-${firstTask.order}` : mockExam ? 'mock-exam' : 'lesson'
  );
  const [currentPdfPage, setCurrentPdfPage] = useState<number>(defaultPdfStart);
  const [selectedTrackIdx, setSelectedTrackIdx] = useState<number>(() => {
    if (!firstTask?.audioMatchKey) return 0;
    const matched = findMatchingTrackIdx(sbtAudioTracks, firstTask.audioMatchKey);
    return matched >= 0 ? matched : 0;
  });

  // Audio player state (kept mounted across page turns)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 0.85>(1);
  const [audioError, setAudioError] = useState<string | null>(null);

  // Embedded PDF canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<PdfJsDocument | null>(null);
  const renderTaskRef = useRef<{ cancel?: () => void } | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 1.05 : 1.15
  );
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(Boolean(sbtMaterial?.url));
  const [isRenderingPage, setIsRenderingPage] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [renderedPageAttr, setRenderedPageAttr] = useState<string | undefined>(undefined);

  const cleanPdfUrl = (sbtMaterial?.url || '').split('#')[0];
  const { primaryLine, secondaryLine } = buildLearnerWatermarkLines(
    user,
    tr('KHỔNG TỬ NHÍ · SÁCH BÀI TẬP', 'KHONG TU NHI · WORKBOOK')
  );

  // Reset when lesson or course changes
  useEffect(() => {
    const nextFirst = tasks[0] || null;
    const nextPrinted =
      nextFirst?.startPage ?? parseFirstPrintedPage(nextFirst?.pages, sbtStartPage || 1);
    const nextPdf =
      nextFirst?.pdfStartPage ?? toPdfPageForCourse(nextPrinted, courseId, sbtPdfOffset);
    setActiveStepKey(nextFirst ? `task-${nextFirst.order}` : mockExam ? 'mock-exam' : 'lesson');
    setCurrentPdfPage(nextPdf);
    setRenderedPageAttr(undefined);
    const matched = nextFirst?.audioMatchKey
      ? findMatchingTrackIdx(sbtAudioTracks, nextFirst.audioMatchKey)
      : 0;
    setSelectedTrackIdx(matched >= 0 ? matched : 0);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(null);
  }, [courseId, lessonNum, tasks, mockExam, sbtStartPage, sbtPdfOffset, sbtAudioTracks]);

  const activeTask = useMemo(() => {
    if (!activeStepKey.startsWith('task-')) return null;
    const ord = Number(activeStepKey.slice(5));
    return tasks.find((t) => t.order === ord) || tasks[0] || null;
  }, [activeStepKey, tasks]);

  const isMockActive = activeStepKey === 'mock-exam' && Boolean(mockExam);
  const currentPrintedPage = useMemo(
    () => toPrintedPageForCourse(currentPdfPage, courseId, sbtPdfOffset),
    [currentPdfPage, courseId, sbtPdfOffset]
  );

  // Notify parent HomeworkPanel whenever active context changes (for single contextual Q&A button)
  useEffect(() => {
    if (!onActiveContextChange) return;
    const taskLabel = isMockActive
      ? mockExam?.title || tr('Đề mô phỏng', 'Mock exam')
      : activeTask?.label || tr(`Bài tập Bài ${lessonNum}`, `Homework Lesson ${lessonNum}`);
    const topicTag = isMockActive
      ? tr('Nghe SBT', 'Listening')
      : activeTask?.skill === 'listening'
      ? tr('Nghe SBT', 'Listening')
      : tr('Đọc · Viết SBT', 'Reading · Writing');
    onActiveContextChange({
      printedPage: currentPrintedPage,
      pdfPage: currentPdfPage,
      taskLabel,
      topicTag,
    });
  }, [activeTask, currentPdfPage, currentPrintedPage, isMockActive, lessonNum, mockExam, onActiveContextChange, tr]);

  const activeTrack = sbtAudioTracks[selectedTrackIdx] || sbtAudioTracks[0] || null;

  // Sync playbackRate onto mounted <audio>
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, activeTrack?.url]);

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el || !activeTrack?.url) return;
    setAudioError(null);
    if (el.paused) {
      try {
        el.playbackRate = playbackRate;
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
        setAudioError(tr('Chưa phát được tệp nghe này.', 'Unable to play this audio file.'));
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleSeekOffset = (deltaSec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration || 0;
    const next = Math.max(0, maxDur > 0 ? Math.min(maxDur, el.currentTime + deltaSec) : el.currentTime + deltaSec);
    el.currentTime = next;
    setCurrentTime(next);
  };

  const handleStepClick = (task: KtnHomeworkStructuredTask) => {
    setActiveStepKey(`task-${task.order}`);
    const pStart = task.startPage ?? parseFirstPrintedPage(task.pages, sbtStartPage || 1);
    const pdfTarget = task.pdfStartPage ?? toPdfPageForCourse(pStart, courseId, sbtPdfOffset);
    setCurrentPdfPage(numPages > 0 ? Math.min(numPages, pdfTarget) : pdfTarget);
    if (task.audioMatchKey) {
      const matched = findMatchingTrackIdx(sbtAudioTracks, task.audioMatchKey);
      if (matched >= 0) {
        setSelectedTrackIdx(matched);
      }
    }
  };

  const handleMockExamClick = () => {
    if (!mockExam) return;
    setActiveStepKey('mock-exam');
    const pStart = Math.max(1, Number(mockExam.startPage) || 122);
    const pdfTarget = mockExam.pdfStartPage ?? toPdfPageForCourse(pStart, courseId, sbtPdfOffset);
    setCurrentPdfPage(numPages > 0 ? Math.min(numPages, pdfTarget) : pdfTarget);
    const matched = findMatchingTrackIdx(sbtAudioTracks, mockExam.audioFileHint || '模拟测试');
    if (matched >= 0) {
      setSelectedTrackIdx(matched);
    }
  };

  // Load PDF document via PDF.js Range streaming (cached across lesson/tab switches)
  const loadDocument = useCallback(async () => {
    if (!cleanPdfUrl) {
      setIsLoadingDoc(false);
      return;
    }
    setIsLoadingDoc(true);
    setPdfError(null);
    try {
      const doc = await loadCachedPdfDocument(cleanPdfUrl);
      pdfDocRef.current = doc;
      const total = Math.max(1, Number(doc.numPages || 1));
      setNumPages(total);
      setCurrentPdfPage((prev) => Math.max(1, Math.min(total, prev)));
      setIsLoadingDoc(false);
    } catch (err) {
      setIsLoadingDoc(false);
      setPdfError(
        err instanceof Error
          ? err.message
          : tr('Chưa mở được trang sách bài tập.', 'Unable to load workbook pages.')
      );
    }
  }, [cleanPdfUrl, tr]);

  useEffect(() => {
    if (!cleanPdfUrl) {
      setIsLoadingDoc(false);
      return;
    }
    loadDocument();
    return () => {
      try {
        renderTaskRef.current?.cancel?.();
      } catch {
        // ignore
      }
      pdfDocRef.current = null;
    };
  }, [cleanPdfUrl, loadDocument]);

  // Render active SBT PDF page onto <canvas> with watermark
  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || isLoadingDoc) return;

    let cancelled = false;
    setIsRenderingPage(true);

    (async () => {
      let page: PdfJsPage | null = null;
      try {
        try {
          renderTaskRef.current?.cancel?.();
        } catch {
          // ignore
        }
        const safePage = Math.max(1, Math.min(numPages || 1, currentPdfPage));
        page = await doc.getPage(safePage);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rawViewport = page.getViewport({ scale: zoom * dpr });
        const rawArea = Math.max(1, rawViewport.width * rawViewport.height);
        const areaClampScale =
          rawArea > MAX_PDF_CANVAS_PIXELS ? Math.sqrt(MAX_PDF_CANVAS_PIXELS / rawArea) : 1;
        const effectiveDpr = Math.max(1, dpr * areaClampScale);
        const viewport =
          areaClampScale < 1
            ? page.getViewport({ scale: zoom * effectiveDpr })
            : rawViewport;

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        canvas.style.maxWidth = '100%';
        canvas.style.height = 'auto';

        let ctx: CanvasRenderingContext2D | null = null;
        try {
          ctx = canvas.getContext('2d');
        } catch {
          ctx = null;
        }
        if (!ctx) return;

        const renderTask = page.render({ canvasContext: ctx, viewport });
        renderTaskRef.current = renderTask;
        await renderTask.promise;
        if (cancelled) return;

        paintCanvasWatermarks(ctx, canvas.width, canvas.height, primaryLine, secondaryLine);
        setRenderedPageAttr(String(safePage));
      } catch {
        // ignore cancelled render errors during quick page flips
      } finally {
        try {
          page?.cleanup?.();
        } catch {
          // ignore
        }
        if (!cancelled) setIsRenderingPage(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentPdfPage, zoom, numPages, isLoadingDoc, primaryLine, secondaryLine]);

  // Scoped printed-page quick pills for the active lesson or mock exam
  const scopedPrintedPages = useMemo(() => {
    if (isMockActive && mockExam) {
      const startP = Math.max(1, Number(mockExam.startPage) || 122);
      const count = 8;
      return Array.from({ length: count }, (_, idx) => startP + idx);
    }
    const minFromTasks =
      tasks.length > 0
        ? Math.min(...tasks.map((t) => t.startPage ?? parseFirstPrintedPage(t.pages, sbtStartPage || 1)))
        : sbtStartPage || 1;
    const maxFromTasks =
      tasks.length > 0
        ? Math.max(...tasks.map((t) => t.endPage ?? parseLastPrintedPage(t.pages, minFromTasks)))
        : sbtEndPage || minFromTasks;
    const startP = Math.max(1, sbtStartPage || minFromTasks);
    const endP = Math.max(startP, Math.min(startP + 11, sbtEndPage || maxFromTasks));
    return Array.from({ length: endP - startP + 1 }, (_, idx) => startP + idx);
  }, [isMockActive, mockExam, tasks, sbtStartPage, sbtEndPage]);

  const activeHintText = isMockActive
    ? mockExam?.note || ''
    : activeTask?.howTo || '';

  return (
    <div
      data-testid="inline-sbt-workspace"
      className="mt-3 space-y-2.5 rounded-2xl border border-stone-200 bg-stone-50/70 p-2.5 sm:p-3"
    >
      {/* 1. Compact 1-Row Skill-Step Switcher */}
      {(tasks.length > 0 || mockExam) && (
        <div className="space-y-1.5">
          <div
            data-testid="homework-sbt-tasks-list"
            className="flex flex-wrap items-center gap-1.5"
          >
            {tasks.map((task) => {
              const stepKey = `task-${task.order}`;
              const isSelected = activeStepKey === stepKey;
              const SkillIcon =
                task.skill === 'listening'
                  ? Headphones
                  : task.skill === 'writing'
                  ? PenLine
                  : BookOpen;
              return (
                <button
                  key={stepKey}
                  type="button"
                  data-testid={`homework-sbt-task-${task.order}`}
                  onClick={() => handleStepClick(task)}
                  aria-pressed={isSelected}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    isSelected
                      ? 'border-red-800 bg-red-800 text-white shadow-xs'
                      : 'border-stone-200 bg-white text-stone-800 hover:border-red-300 hover:bg-red-50/60'
                  }`}
                >
                  <SkillIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>{formatCompactStepLabel(task, tr)}</span>
                </button>
              );
            })}

            {mockExam && (
              <button
                type="button"
                data-testid="homework-mock-exam-card"
                onClick={handleMockExamClick}
                aria-pressed={isMockActive}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  isMockActive
                    ? 'border-amber-600 bg-amber-600 text-white shadow-xs'
                    : 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                }`}
              >
                <Trophy className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {tr('Đề mô phỏng', 'Mock Test')} · Tr.{mockExam.startPage}
                </span>
              </button>
            )}
          </div>

          {activeHintText && (
            <p
              data-testid="inline-sbt-active-hint"
              className="px-0.5 text-[11.5px] leading-snug text-stone-600"
            >
              {activeHintText}
            </p>
          )}
        </div>
      )}

      {/* 2. Sticky Inline Embedded SBT Audio Player (stays mounted across page turns) */}
      <div
        data-testid="inline-sbt-audio-bar"
        className="sticky top-14 z-20 rounded-xl border border-amber-200 bg-white/95 p-2.5 shadow-sm backdrop-blur-xs"
      >
        {sbtAudioTracks.length > 0 ? (
          <div className="space-y-2">
            {sbtAudioTracks.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {sbtAudioTracks.map((track, idx) => {
                  const isActive = idx === selectedTrackIdx;
                  return (
                    <button
                      key={track.id || `${track.name}-${idx}`}
                      type="button"
                      data-testid={`inline-audio-track-${idx}`}
                      onClick={() => {
                        setSelectedTrackIdx(idx);
                        setAudioError(null);
                      }}
                      className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        isActive
                          ? 'border-red-800 bg-red-50 text-red-900'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <Volume2 className="h-3 w-3 shrink-0" />
                      <span>{formatCompactTrackPill(track, idx, tr)}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
              <div className="flex items-center justify-between gap-2 sm:justify-start">
                <button
                  type="button"
                  data-testid="inline-audio-play-btn"
                  onClick={handleTogglePlay}
                  disabled={!activeTrack?.url}
                  aria-label={isPlaying ? tr('Tạm dừng', 'Pause') : tr('Nghe bài tập', 'Play audio')}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-800 text-white shadow-xs transition-colors hover:bg-red-900 disabled:opacity-50"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="inline-audio-back-btn"
                    onClick={() => handleSeekOffset(-5)}
                    aria-label={tr('Lùi 5 giây', 'Rewind 5 seconds')}
                    className="inline-flex min-h-[38px] items-center gap-0.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>5s</span>
                  </button>

                  <button
                    type="button"
                    data-testid="inline-audio-fwd-btn"
                    onClick={() => handleSeekOffset(5)}
                    aria-label={tr('Tua tới 5 giây', 'Forward 5 seconds')}
                    className="inline-flex min-h-[38px] items-center gap-0.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                  >
                    <span>+5s</span>
                    <RotateCw className="h-3 w-3" />
                  </button>

                  <button
                    type="button"
                    data-testid="inline-audio-speed-btn"
                    onClick={() => setPlaybackRate((prev) => (prev === 1 ? 0.85 : 1))}
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-stone-200 bg-stone-50 px-2.5 text-[11px] font-bold tabular-nums text-stone-800 hover:bg-stone-100"
                  >
                    {playbackRate === 0.85 ? '0.85x' : '1x'}
                  </button>
                </div>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-stone-700">
                  <span className="truncate">
                    {activeTrack?.name || tr(`File nghe Bài ${lessonNum}`, `Audio Lesson ${lessonNum}`)}
                  </span>
                  <span className="shrink-0 tabular-nums text-stone-500">
                    {formatClock(currentTime)} / {formatClock(duration)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? Math.floor(duration) : 100}
                  value={Math.min(Math.floor(currentTime), duration > 0 ? Math.floor(duration) : 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    if (audioRef.current) audioRef.current.currentTime = v;
                    setCurrentTime(v);
                  }}
                  aria-label={tr('Thanh tua âm thanh', 'Audio seek bar')}
                  className="mt-1 h-1.5 w-full cursor-pointer accent-red-800"
                />
              </div>
            </div>

            {audioError && (
              <p className="text-[11px] font-semibold text-red-800">{audioError}</p>
            )}

            <audio
              ref={audioRef}
              data-testid="inline-sbt-audio-element"
              preload="metadata"
              src={activeTrack?.url || undefined}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setDuration(dur);
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
              onEnded={() => setIsPlaying(false)}
              onPause={() => setIsPlaying(false)}
              onPlay={() => setIsPlaying(true)}
              onError={() => {
                setIsPlaying(false);
                setAudioError(tr('Không tải được file nghe.', 'Unable to load audio.'));
              }}
              className="hidden"
            />
          </div>
        ) : (
          <div className="flex items-center gap-2 px-1 py-1 text-xs font-semibold text-stone-600">
            <Headphones className="h-4 w-4 shrink-0 text-red-800" />
            <span>{tr('Bài này không có tệp nghe đính kèm.', 'No audio track attached for this lesson.')}</span>
          </div>
        )}
      </div>

      {/* 3. Embedded Watermarked SBT Page Canvas */}
      {sbtMaterial?.url && (
        <div
          data-testid="inline-sbt-canvas-frame"
          onContextMenu={(e) => e.preventDefault()}
          className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xs"
        >
          {/* Compact Top Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-2.5 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-stone-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-red-800" />
              <span data-testid="inline-sbt-page-label">
                {tr('Trang SBT', 'Workbook p.')} {currentPrintedPage}
              </span>
              {numPages > 0 && (
                <span className="text-[11px] font-medium text-stone-500">
                  ({currentPdfPage}/{numPages})
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.15).toFixed(2))))}
                aria-label={tr('Thu nhỏ trang', 'Zoom out')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                aria-label={tr('Phóng lớn chữ', 'Zoom in')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              {onOpenFullPdf && (
                <button
                  type="button"
                  data-testid="inline-sbt-expand-btn"
                  onClick={() => onOpenFullPdf(sbtMaterial, currentPdfPage)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-red-800" />
                  <span>{tr('Toàn màn hình', 'Fullscreen')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Canvas Body */}
          <div className="relative flex min-h-[260px] w-full items-center justify-center bg-stone-100 p-1.5 sm:p-2.5">
            {isLoadingDoc && !pdfError && (
              <div className="flex flex-col items-center gap-2 py-12 text-xs font-semibold text-stone-600">
                <Loader2 className="h-6 w-6 animate-spin text-red-800" />
                <span>{tr(`Đang mở trang SBT ${currentPrintedPage}...`, `Opening workbook page ${currentPrintedPage}...`)}</span>
              </div>
            )}

            {pdfError && !isLoadingDoc && (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-xs text-amber-950">
                <p className="font-bold">{tr('Chưa hiển thị được trang sách.', 'Could not render workbook page.')}</p>
                <p className="text-[11px] text-amber-900">{pdfError}</p>
                {onOpenFullPdf && (
                  <button
                    type="button"
                    onClick={() => onOpenFullPdf(sbtMaterial, currentPdfPage)}
                    className="rounded-lg bg-red-800 px-3 py-1.5 font-bold text-white"
                  >
                    {tr('Mở trang toàn màn hình', 'Open fullscreen')}
                  </button>
                )}
              </div>
            )}

            <canvas
              ref={canvasRef}
              data-testid="inline-sbt-pdf-canvas"
              data-rendered-page={renderedPageAttr}
              className={`mx-auto block w-full max-w-full rounded-lg bg-white shadow-sm select-none ${
                zoom <= 1.2 ? 'sm:max-h-[540px] sm:w-auto sm:object-contain' : ''
              } ${
                isLoadingDoc || pdfError ? 'hidden' : ''
              }`}
            />

            {isRenderingPage && !isLoadingDoc && !pdfError && (
              <div className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-stone-900/75 px-2.5 py-1 text-[10px] font-bold text-white">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>{tr('Đang tải trang', 'Loading page')}</span>
              </div>
            )}
          </div>

          {/* Bottom Page Pills & Prev/Next */}
          <div className="flex items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-2 py-2">
            <button
              type="button"
              data-testid="inline-sbt-prev-page"
              disabled={currentPdfPage <= 1}
              onClick={() => setCurrentPdfPage((p) => Math.max(1, p - 1))}
              aria-label={tr('Trang trước', 'Previous page')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-800 hover:bg-stone-100 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex flex-1 flex-wrap items-center justify-center gap-1">
              {scopedPrintedPages.map((pNum) => {
                const targetPdf = toPdfPageForCourse(pNum, courseId, sbtPdfOffset);
                const isCurr = currentPdfPage === targetPdf;
                return (
                  <button
                    key={pNum}
                    type="button"
                    data-testid={`inline-sbt-page-pill-${pNum}`}
                    onClick={() =>
                      setCurrentPdfPage(numPages > 0 ? Math.min(numPages, targetPdf) : targetPdf)
                    }
                    className={`min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-bold tabular-nums transition-colors ${
                      isCurr
                        ? 'bg-red-800 text-white shadow-xs'
                        : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    Tr.{pNum}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="inline-sbt-next-page"
              disabled={numPages > 0 ? currentPdfPage >= numPages : false}
              onClick={() =>
                setCurrentPdfPage((p) => (numPages > 0 ? Math.min(numPages, p + 1) : p + 1))
              }
              aria-label={tr('Trang sau', 'Next page')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-800 hover:bg-stone-100 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

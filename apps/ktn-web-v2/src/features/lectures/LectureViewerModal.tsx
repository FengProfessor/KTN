import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import { ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { buildLearnerWatermarkLines } from '@/features/learning/utils/watermark';
import type { KtnLectureDeckItem } from '@/types/ktn.types';

interface LectureViewerModalProps {
  lecture: KtnLectureDeckItem | null;
  trackLabel: string;
  isDemoMode: boolean;
  onClose: () => void;
}

function buildDemoLectureHtml(lecture: KtnLectureDeckItem, trackLabel: string): string {
  const safeTitle = lecture.title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safeDesc = (lecture.description || 'Bài giảng mẫu trình chiếu trực tiếp trên hệ thống.')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safeTrack = trackLabel
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${safeTitle}</title><style>body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:linear-gradient(135deg,#fffbeb,#fef2f2);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;color:#1c1917;user-select:none}.card{max-width:680px;width:100%;background:#fff;border:1px solid #e7e5e4;border-radius:20px;padding:32px;box-shadow:0 12px 32px rgba(0,0,0,.08)}.badge{display:inline-block;padding:4px 10px;border-radius:999px;background:#fef2f2;color:#991b1b;font-weight:700;font-size:12px;margin-bottom:12px}h1{margin:0 0 12px;font-size:28px;color:#7f1d1d}p{margin:0 0 18px;font-size:16px;line-height:1.6;color:#44403c}.tip{background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:12px 16px;font-size:14px;color:#78350f}</style></head><body><div class="card"><span class="badge">${safeTrack}</span><h1>${safeTitle}</h1><p>${safeDesc}</p><div class="tip">Chế độ xem thử: Bài giảng chỉ dùng để trình chiếu trực tiếp, không cho phép tải xuống.</div></div></body></html>`;
}

export const LectureViewerModal: React.FC<LectureViewerModalProps> = ({
  lecture,
  trackLabel,
  isDemoMode,
  onClose,
}) => {
  const { tr } = useI18n();
  const user = useAuthStore((s) => s.user);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [launchUrl, setLaunchUrl] = useState<string>('');
  const [demoHtml, setDemoHtml] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [frameKey, setFrameKey] = useState<number>(0);

  const { primaryLine, secondaryLine } = buildLearnerWatermarkLines(
    user,
    tr('KHỔNG TỬ NHÍ · BÀI GIẢNG NỘI BỘ', 'KHONG TU NHI · INTERNAL LECTURE')
  );

  const loadLecture = useCallback(async () => {
    if (!lecture) return;
    setErrorMsg(null);
    if (isDemoMode) {
      setLaunchUrl('');
      setDemoHtml(buildDemoLectureHtml(lecture, trackLabel));
      setFrameKey((k) => k + 1);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLaunchUrl('');
    try {
      const res = await ktnApi.launchLecture(lecture.id);
      if (!res?.launchUrl) {
        throw new Error(
          tr('Chưa mở được bài giảng. Vui lòng thử lại.', 'Unable to open lecture. Please try again.')
        );
      }
      setLaunchUrl(resolveMediaUrl(res.launchUrl));
      setFrameKey((k) => k + 1);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Không thể mở bài giảng lúc này.', 'Unable to open this lecture right now.')
      );
    } finally {
      setIsLoading(false);
    }
  }, [lecture, isDemoMode, trackLabel, tr]);

  useEffect(() => {
    if (!lecture) return;
    loadLecture();
  }, [lecture, loadLecture]);

  useEffect(() => {
    if (!lecture) return;
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, [lecture]);

  useEffect(() => {
    if (!lecture) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
        return;
      }
      const lower = String(e.key || '').toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (
        lower === 'f12' ||
        (mod && (lower === 's' || lower === 'p' || lower === 'u')) ||
        (mod && e.shiftKey && (lower === 'i' || lower === 'j' || lower === 'c'))
      ) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lecture, onClose]);

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on unsupported mobile browsers
    }
  };

  if (!lecture) return null;

  return (
    <div
      ref={containerRef}
      data-testid="lecture-viewer-modal"
      role="dialog"
      aria-modal="true"
      aria-label={lecture.title}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-50 flex flex-col bg-stone-950 text-stone-100"
    >
      <style>{`@media print { body * { visibility: hidden !important; } }`}</style>

      {/* Compact Control Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stone-800 bg-stone-950 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-red-900/80 px-2 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-500/30 sm:text-xs">
            <ShieldCheck className="h-3 w-3 shrink-0" />
            {trackLabel}
          </span>
          {lecture.lessonNumber ? (
            <span className="inline-flex shrink-0 items-center rounded-md bg-stone-800 px-2 py-0.5 text-[10px] font-semibold text-stone-200 sm:text-xs">
              {tr(`Buổi ${lecture.lessonNumber}`, `Lesson ${lecture.lessonNumber}`)}
            </span>
          ) : null}
          <h2 className="min-w-0 truncate font-display text-xs font-bold text-white sm:text-sm">
            {lecture.title}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-testid="lecture-viewer-reload-btn"
            onClick={() => void loadLecture()}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-[11px] font-semibold text-stone-200 transition-colors hover:bg-stone-800 sm:text-xs"
            title={tr('Tải lại bài giảng', 'Reload lecture')}
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{tr('Tải lại', 'Reload')}</span>
          </button>

          <button
            type="button"
            data-testid="lecture-viewer-fullscreen-btn"
            onClick={() => void handleToggleFullscreen()}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-[11px] font-semibold text-stone-200 transition-colors hover:bg-stone-800 sm:text-xs"
            title={
              isFullscreen
                ? tr('Thoát toàn màn hình', 'Exit fullscreen')
                : tr('Toàn màn hình', 'Fullscreen')
            }
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen
                ? tr('Thu nhỏ', 'Exit')
                : tr('Toàn màn hình', 'Fullscreen')}
            </span>
          </button>

          <button
            type="button"
            data-testid="lecture-viewer-close-btn"
            onClick={onClose}
            aria-label={tr('Đóng bài giảng', 'Close lecture')}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1 rounded-lg bg-red-800 px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-red-700 sm:text-xs"
          >
            <X className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">{tr('Đóng', 'Close')}</span>
          </button>
        </div>
      </header>

      {/* Main Protected Lecture Viewport */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-stone-900">
        {isLoading ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-stone-300">
            <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
            <p className="text-xs font-medium sm:text-sm">
              {tr('Đang chuẩn bị bài giảng...', 'Preparing lecture...')}
            </p>
          </div>
        ) : errorMsg ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-950 text-red-400 ring-1 ring-red-800">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <p className="max-w-md text-sm font-medium text-stone-200">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadLecture()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {tr('Thử lại', 'Try again')}
            </button>
          </div>
        ) : (
          <>
            <iframe
              key={`${lecture.id}-${frameKey}`}
              data-testid="lecture-viewer-iframe"
              title={lecture.title}
              src={isDemoMode ? undefined : launchUrl}
              srcDoc={isDemoMode ? demoHtml : undefined}
              sandbox="allow-scripts allow-forms allow-presentation"
              allow="autoplay; fullscreen"
              referrerPolicy="same-origin"
              className="h-full w-full border-0 bg-white"
            />
            {/* Non-blocking outer watermark overlay */}
            <div
              data-testid="lecture-viewer-watermark"
              aria-hidden="true"
              className="pointer-events-none fixed inset-x-0 bottom-0 top-14 z-10 grid select-none grid-cols-2 content-around justify-items-center overflow-hidden opacity-[0.09] sm:grid-cols-3"
              style={{ transform: 'rotate(-20deg) scale(1.12)' }}
            >
              {Array.from({ length: 9 }).map((_, idx) => (
                <div
                  key={idx}
                  className="whitespace-nowrap text-center font-sans text-xs font-bold text-red-900"
                >
                  <div>{primaryLine}</div>
                  <div className="text-[10px] font-semibold">{secondaryLine}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

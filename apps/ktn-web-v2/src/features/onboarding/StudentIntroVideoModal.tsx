import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Lock,
  Monitor,
  Play,
  RotateCcw,
  Smartphone,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import {
  computeIntroWatchProgress,
  detectPreferredIntroVariant,
  isIntroWatchComplete,
  mergeWatchSegment,
  resolveStudentIntroVideoSources,
  STUDENT_INTRO_MAX_DELTA_SEC,
  STUDENT_INTRO_SEEK_TOLERANCE_SEC,
  sumWatchedSeconds,
  type StudentIntroVariant,
  type WatchSegment,
} from './studentIntroStorage';

export interface StudentIntroVideoModalProps {
  open: boolean;
  mandatory: boolean;
  initialVariant?: StudentIntroVariant;
  onAcknowledge: (preferredVariant: StudentIntroVariant) => void;
  onCloseRewatch?: () => void;
  onGoToNotifications?: (preferredVariant: StudentIntroVariant) => void;
}

const DEFAULT_ESTIMATED_DURATION_BY_VARIANT: Record<StudentIntroVariant, number> = {
  desktop: 78,
  mobile: 84,
};

function isJsdomEnvironment(): boolean {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
}

/**
 * Mandatory first-time (and on-demand rewatch) student intro video modal.
 * Auto-selects the 16:9 desktop or 9:16 mobile video by viewport size while allowing manual toggle.
 */
export const StudentIntroVideoModal: React.FC<StudentIntroVideoModalProps> = ({
  open,
  mandatory,
  initialVariant,
  onAcknowledge,
  onCloseRewatch,
  onGoToNotifications,
}) => {
  const { lang, tr } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastTimeRef = useRef<number | null>(null);
  const maxWatchedPosRef = useRef<Record<StudentIntroVariant, number>>({
    desktop: 0,
    mobile: 0,
  });
  const segmentsRef = useRef<Record<StudentIntroVariant, WatchSegment[]>>({
    desktop: [],
    mobile: [],
  });
  const hintTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const previousFocusedRef = useRef<HTMLElement | null>(null);

  const [variant, setVariant] = useState<StudentIntroVariant>(
    () => initialVariant ?? detectPreferredIntroVariant()
  );
  const [sourceIndex, setSourceIndex] = useState<number>(0);
  const [mediaFailed, setMediaFailed] = useState<boolean>(false);
  const [videoStalled, setVideoStalled] = useState<boolean>(false);
  const [durationSec, setDurationSec] = useState<number>(
    () => DEFAULT_ESTIMATED_DURATION_BY_VARIANT[initialVariant ?? detectPreferredIntroVariant()]
  );
  const [watchedPct, setWatchedPct] = useState<number>(() => (mandatory ? 0 : 100));
  const [remainingSec, setRemainingSec] = useState<number>(() =>
    mandatory ? DEFAULT_ESTIMATED_DURATION_BY_VARIANT[initialVariant ?? detectPreferredIntroVariant()] : 0
  );
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => !mandatory);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [hasEnded, setHasEnded] = useState<boolean>(false);
  const [lockHint, setLockHint] = useState<string | null>(null);

  const sources = useMemo(() => resolveStudentIntroVideoSources(variant, lang), [variant, lang]);
  const activeSrc = sources[Math.min(sourceIndex, Math.max(0, sources.length - 1))] || '';

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  const armStallTimer = useCallback(() => {
    if (typeof window === 'undefined' || isJsdomEnvironment()) return;
    clearStallTimer();
    stallTimerRef.current = window.setTimeout(() => {
      setVideoStalled(true);
      setIsUnlocked(true);
      setWatchedPct(100);
      setRemainingSec(0);
    }, 12000);
  }, [clearStallTimer]);

  const showTemporaryHint = useCallback((msg: string) => {
    setLockHint(msg);
    if (hintTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(hintTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      hintTimerRef.current = window.setTimeout(() => {
        setLockHint(null);
      }, 2600);
    }
  }, []);

  // Reset modal playback tracking cleanly each time modal opens or mandatory mode changes
  useEffect(() => {
    if (!open) {
      clearStallTimer();
      return;
    }

    const detected = initialVariant ?? detectPreferredIntroVariant();
    setVariant(detected);
    setSourceIndex(0);
    setMediaFailed(false);
    setVideoStalled(false);
    setDurationSec(DEFAULT_ESTIMATED_DURATION_BY_VARIANT[detected]);
    setIsPlaying(false);
    setIsMuted(false);
    setHasEnded(false);
    setLockHint(null);

    lastTimeRef.current = null;
    maxWatchedPosRef.current = { desktop: 0, mobile: 0 };
    segmentsRef.current = { desktop: [], mobile: [] };

    if (mandatory) {
      setIsUnlocked(false);
      setWatchedPct(0);
      setRemainingSec(DEFAULT_ESTIMATED_DURATION_BY_VARIANT[detected]);
    } else {
      clearStallTimer();
      setIsUnlocked(true);
      setWatchedPct(100);
      setRemainingSec(0);
    }
    return () => clearStallTimer();
  }, [open, mandatory, initialVariant, armStallTimer, clearStallTimer]);

  // Manage focus restoration on open/close without letting Escape dismiss a mandatory first watch
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    previousFocusedRef.current = document.activeElement as HTMLElement | null;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (!mandatory && onCloseRewatch) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRewatch();
      } else if (mandatory && !isUnlocked) {
        event.preventDefault();
        event.stopPropagation();
        showTemporaryHint(
          tr(
            'Bạn vui lòng xem hết video lần đầu trước khi tiếp tục nhé.',
            'Please finish the short intro once before continuing.'
          )
        );
      } else if (mandatory && isUnlocked) {
        event.preventDefault();
        event.stopPropagation();
        onAcknowledge(variant);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
        hintTimerRef.current = null;
      }
      const prevEl = previousFocusedRef.current;
      if (prevEl && typeof prevEl.focus === 'function' && document.contains(prevEl)) {
        try {
          prevEl.focus();
        } catch {
          // ignore
        }
      }
    };
  }, [open, mandatory, isUnlocked, onAcknowledge, onCloseRewatch, showTemporaryHint, tr, variant]);

  // Attempt smart autoplay (unmuted first, then muted fallback so user can unmute with 1 tap)
  const attemptSmartPlayback = useCallback(async () => {
    const el = videoRef.current;
    if (!el || isJsdomEnvironment() || mediaFailed) return;

    try {
      if (mandatory && !isUnlocked) armStallTimer();
      el.muted = false;
      el.volume = 1;
      const playResult = el.play();
      if (playResult && typeof playResult.then === 'function') {
        await playResult;
      }
      setIsMuted(false);
      setIsPlaying(true);
      return;
    } catch {
      // Autoplay with audio blocked by browser policy; try muted autoplay next
    }

    try {
      if (mandatory && !isUnlocked) armStallTimer();
      el.muted = true;
      const mutedResult = el.play();
      if (mutedResult && typeof mutedResult.then === 'function') {
        await mutedResult;
      }
      setIsMuted(true);
      setIsPlaying(true);
    } catch {
      clearStallTimer();
      setIsPlaying(false);
    }
  }, [mediaFailed, mandatory, isUnlocked, armStallTimer, clearStallTimer]);

  useEffect(() => {
    if (!open || mediaFailed) return;
    lastTimeRef.current = null;
    void attemptSmartPlayback();
  }, [open, variant, lang, sourceIndex, mediaFailed, attemptSmartPlayback]);

  useEffect(() => {
    setSourceIndex(0);
    setMediaFailed(false);
  }, [lang]);

  const recalculateWatchState = useCallback(
    (effectiveDuration: number, endedFlag: boolean) => {
      if (!mandatory || isUnlocked) return;
      const combinedSegments: WatchSegment[] = [
        ...segmentsRef.current.desktop,
        ...segmentsRef.current.mobile,
      ];
      // Merge across both presets so switching Desktop <-> Mobile keeps accumulated real viewing time
      const normalized = combinedSegments.reduce<WatchSegment[]>(
        (acc, [s, e]) => mergeWatchSegment(acc, s, e),
        []
      );
      const validDur = effectiveDuration > 0 ? effectiveDuration : DEFAULT_ESTIMATED_DURATION_BY_VARIANT[variant];
      const progress = computeIntroWatchProgress(normalized, validDur, endedFlag);
      const completed = isIntroWatchComplete(normalized, validDur, endedFlag);

      const watchedSec = sumWatchedSeconds(normalized, validDur);
      const targetSec = Math.ceil(validDur * 0.9);
      const secsLeft = completed ? 0 : Math.max(0, targetSec - Math.floor(watchedSec));

      setWatchedPct(Math.round(progress * 100));
      setRemainingSec(secsLeft);
      if (completed) {
        setIsUnlocked(true);
        setWatchedPct(100);
        setRemainingSec(0);
      }
    },
    [mandatory, isUnlocked, variant]
  );

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    const realDur = Number(el.duration);
    if (Number.isFinite(realDur) && realDur > 0) {
      setDurationSec(realDur);
      recalculateWatchState(realDur, hasEnded);
    }
  };

  const handleSeeking = () => {
    const el = videoRef.current;
    if (!el || !mandatory || isUnlocked) return;
    const maxPos = maxWatchedPosRef.current[variant] || 0;
    if (el.currentTime > maxPos + STUDENT_INTRO_SEEK_TOLERANCE_SEC) {
      el.currentTime = maxPos;
      lastTimeRef.current = maxPos;
      showTemporaryHint(
        tr(
          'Vui lòng xem trọn video lần đầu — bạn có thể tua lại đoạn đã xem.',
          'Please finish watching once first — you can replay earlier parts anytime.'
        )
      );
    }
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const curr = Number(el.currentTime || 0);
    const dur =
      Number.isFinite(el.duration) && el.duration > 0
        ? el.duration
        : durationSec || DEFAULT_ESTIMATED_DURATION_BY_VARIANT[variant];

    const prev = lastTimeRef.current;
    if (prev !== null) {
      const delta = curr - prev;
      if (delta > 0 && delta <= STUDENT_INTRO_MAX_DELTA_SEC) {
        segmentsRef.current[variant] = mergeWatchSegment(
          segmentsRef.current[variant],
          prev,
          curr
        );
        maxWatchedPosRef.current[variant] = Math.max(
          maxWatchedPosRef.current[variant] || 0,
          curr
        );
      } else if (
        mandatory &&
        !isUnlocked &&
        curr > (maxWatchedPosRef.current[variant] || 0) + STUDENT_INTRO_SEEK_TOLERANCE_SEC
      ) {
        const clamped = maxWatchedPosRef.current[variant] || 0;
        el.currentTime = clamped;
        lastTimeRef.current = clamped;
        showTemporaryHint(
          tr(
            'Vui lòng xem trọn video lần đầu — bạn có thể tua lại đoạn đã xem.',
            'Please finish watching once first — you can replay earlier parts anytime.'
          )
        );
        return;
      }
    } else if (curr <= STUDENT_INTRO_MAX_DELTA_SEC && curr > 0) {
      segmentsRef.current[variant] = mergeWatchSegment(
        segmentsRef.current[variant],
        0,
        curr
      );
      maxWatchedPosRef.current[variant] = Math.max(
        maxWatchedPosRef.current[variant] || 0,
        curr
      );
    } else if (
      mandatory &&
      !isUnlocked &&
      curr > (maxWatchedPosRef.current[variant] || 0) + STUDENT_INTRO_SEEK_TOLERANCE_SEC
    ) {
      const clamped = maxWatchedPosRef.current[variant] || 0;
      el.currentTime = clamped;
      lastTimeRef.current = clamped;
      showTemporaryHint(
        tr(
          'Vui lòng xem trọn video lần đầu — bạn có thể tua lại đoạn đã xem.',
          'Please finish watching once first — you can replay earlier parts anytime.'
        )
      );
      return;
    }

    lastTimeRef.current = curr;
    clearStallTimer();
    if (videoStalled) {
      setVideoStalled(false);
    }
    recalculateWatchState(dur, false);
  };

  const handleEnded = () => {
    clearStallTimer();
    setIsPlaying(false);
    setHasEnded(true);
    const el = videoRef.current;
    const dur =
      el && Number.isFinite(el.duration) && el.duration > 0
        ? el.duration
        : durationSec || DEFAULT_ESTIMATED_DURATION_BY_VARIANT[variant];

    if (el && lastTimeRef.current !== null) {
      const delta = dur - lastTimeRef.current;
      if (delta > 0 && delta <= STUDENT_INTRO_MAX_DELTA_SEC) {
        segmentsRef.current[variant] = mergeWatchSegment(
          segmentsRef.current[variant],
          lastTimeRef.current,
          dur
        );
        maxWatchedPosRef.current[variant] = dur;
      }
    }
    recalculateWatchState(dur, true);
  };

  const handleMediaError = () => {
    if (sourceIndex < sources.length - 1) {
      setSourceIndex((prev) => prev + 1);
      return;
    }
    setMediaFailed(true);
    setIsPlaying(false);
    // Never leave a student locked out if video cannot load on an offline/restricted network
    setIsUnlocked(true);
    setWatchedPct(100);
    setRemainingSec(0);
  };

  const handleSwitchVariant = (nextVariant: StudentIntroVariant) => {
    if (nextVariant === variant) return;
    lastTimeRef.current = null;
    setVariant(nextVariant);
    setSourceIndex(0);
    setMediaFailed(false);
    setHasEnded(false);
    setDurationSec(DEFAULT_ESTIMATED_DURATION_BY_VARIANT[nextVariant]);
  };

  const handleManualPlayWithSound = async () => {
    const el = videoRef.current;
    if (!el || isJsdomEnvironment()) return;
    try {
      if (mandatory && !isUnlocked) armStallTimer();
      if (el.ended) {
        el.currentTime = 0;
        lastTimeRef.current = 0;
        setHasEnded(false);
      }
      el.muted = false;
      el.volume = 1;
      const playResult = el.play();
      if (playResult && typeof playResult.then === 'function') {
        await playResult;
      }
      setIsMuted(false);
      setIsPlaying(true);
    } catch {
      try {
        el.muted = true;
        await el.play();
        setIsMuted(true);
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleToggleMute = async () => {
    const el = videoRef.current;
    if (!el) return;
    const nextMuted = !isMuted;
    el.muted = nextMuted;
    if (!nextMuted) {
      el.volume = 1;
      if (el.paused && !isJsdomEnvironment()) {
        try {
          await el.play();
          setIsPlaying(true);
        } catch {
          // ignore
        }
      }
    }
    setIsMuted(nextMuted);
  };

  if (!open) return null;

  const canConfirm = !mandatory || isUnlocked;

  return (
    <div
      data-testid="student-intro-video-modal"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/75 p-2 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        if (!mandatory && onCloseRewatch) {
          onCloseRewatch();
        } else if (mandatory && !isUnlocked) {
          showTemporaryHint(
            tr(
              'Bạn vui lòng xem hết video giới thiệu rồi bấm "Đã hiểu" nhé.',
              'Please finish watching first, then tap "Got it".'
            )
          );
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-intro-modal-title"
        className={`animate-fade-in flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-2xl border border-red-200/80 bg-[#FAF8F4] shadow-2xl sm:rounded-3xl ${
          variant === 'desktop' ? 'max-w-4xl' : 'max-w-md'
        }`}
      >
        {/* Top Header + Device Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 bg-white px-3 py-2.5 sm:flex-nowrap sm:px-5 sm:py-3">
          <div className="order-1 flex min-w-0 flex-1 items-center gap-2.5">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-800 text-amber-300 shadow-2xs sm:h-9 sm:w-9">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="student-intro-modal-title"
                className="font-display text-[13.5px] font-bold leading-tight text-stone-900 sm:truncate sm:text-base"
              >
                {tr('Khám phá Khổng Tử Nhí', 'Welcome to Khổng Tử Nhí')}
              </h2>
              <p className="hidden truncate text-[11px] font-medium text-stone-500 sm:block sm:text-xs">
                {tr(
                  '1 phút làm quen lớp học, bài giảng, bộ thủ & bật thông báo',
                  '1-minute tour of classes, lessons, radicals & alerts'
                )}
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label={tr('Chọn phiên bản video', 'Choose video layout')}
            className="order-3 grid w-full grid-cols-2 items-center rounded-xl border border-stone-200 bg-stone-100 p-0.5 sm:order-2 sm:inline-flex sm:w-auto sm:shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={variant === 'desktop'}
              data-testid="student-intro-variant-desktop"
              onClick={() => handleSwitchVariant('desktop')}
              className={`inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap sm:px-2.5 sm:text-xs ${
                variant === 'desktop'
                  ? 'bg-red-800 text-white shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Monitor className="h-3.5 w-3.5 shrink-0" />
              <span>{tr('Máy tính', 'Desktop')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={variant === 'mobile'}
              data-testid="student-intro-variant-mobile"
              onClick={() => handleSwitchVariant('mobile')}
              className={`inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap sm:px-2.5 sm:text-xs ${
                variant === 'mobile'
                  ? 'bg-red-800 text-white shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5 shrink-0" />
              <span>{tr('Điện thoại', 'Mobile')}</span>
            </button>
          </div>

          {!mandatory && onCloseRewatch && (
            <button
              type="button"
              data-testid="student-intro-close-btn"
              onClick={onCloseRewatch}
              aria-label={tr('Đóng video giới thiệu', 'Close intro video')}
              className="order-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 sm:order-3"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Video Theater Stage */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-[#14110F] p-2 sm:p-3">
          {mediaFailed ? (
            <div
              data-testid="student-intro-fallback-card"
              className="w-full max-w-lg rounded-2xl border border-stone-700/70 bg-stone-900/95 p-4 text-white sm:p-5"
            >
              <p className="font-display text-sm font-bold text-amber-300">
                {tr(
                  '4 tính năng nổi bật giúp con học tiếng Trung thật vui:',
                  '4 highlights waiting inside your learning hub:'
                )}
              </p>
              <ul className="mt-3 grid grid-cols-1 gap-2 text-xs text-stone-200 sm:grid-cols-2">
                <li className="rounded-xl bg-white/5 px-3 py-2">
                  📅 {tr('Lịch học 1 chạm vào thẳng lớp trực tiếp', '1-tap schedule & instant live class join')}
                </li>
                <li className="rounded-xl bg-white/5 px-3 py-2">
                  🎬 {tr('Kho bài giảng quay sẵn, file nghe & cô chấm bài', 'Pre-recorded courses, audio & teacher feedback')}
                </li>
                <li className="rounded-xl bg-white/5 px-3 py-2">
                  🧩 {tr('214 Bộ thủ biến hình & Thẻ từ luyện viết nét', 'Interactive Radicals & Hanzi stroke tracing')}
                </li>
                <li className="rounded-xl bg-white/5 px-3 py-2">
                  🎮 {tr('4 Trò chơi săn sao & Bật thông báo nhắc giờ học', '4 vocabulary games & class reminder alerts')}
                </li>
              </ul>
              <button
                type="button"
                onClick={() => {
                  setMediaFailed(false);
                  setSourceIndex(0);
                }}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-400/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{tr('Thử tải lại video', 'Retry video')}</span>
              </button>
            </div>
          ) : (
            <div
              className={`relative overflow-hidden rounded-xl bg-black shadow-lg ${
                variant === 'desktop'
                  ? 'aspect-video max-h-[54dvh] w-full sm:max-h-[60vh]'
                  : 'mx-auto aspect-[9/16] h-[48dvh] max-h-[480px] w-auto max-w-full sm:h-[58vh] sm:max-h-[560px]'
              }`}
            >
              <video
                ref={videoRef}
                key={`${variant}:${lang}`}
                src={activeSrc}
                data-testid="student-intro-video-element"
                data-variant={variant}
                data-lang={lang}
                controls
                playsInline
                preload="metadata"
                controlsList="nodownload"
                disablePictureInPicture
                onLoadedMetadata={handleLoadedMetadata}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onVolumeChange={() => {
                  if (videoRef.current) setIsMuted(Boolean(videoRef.current.muted));
                }}
                onSeeking={handleSeeking}
                onTimeUpdate={handleTimeUpdate}
                onStalled={() => {
                  if (mandatory && !isUnlocked) armStallTimer();
                }}
                onWaiting={() => {
                  if (mandatory && !isUnlocked) armStallTimer();
                }}
                onEnded={handleEnded}
                onError={handleMediaError}
                className="h-full w-full object-contain"
              />

              {/* Unmute / Audio Helper Pill when autoplay starts muted */}
              {isPlaying && isMuted && (
                <button
                  type="button"
                  data-testid="student-intro-unmute-btn"
                  onClick={() => void handleToggleMute()}
                  className="animate-bounce absolute left-1/2 top-12 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-amber-300 bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-stone-950 shadow-lg hover:bg-amber-300 sm:top-4"
                >
                  <Volume2 className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">
                    {tr('Bấm để bật tiếng', 'Tap for sound')}
                  </span>
                </button>
              )}

              {/* Play Overlay if browser paused autoplay before user tap */}
              {!isPlaying && (
                <button
                  type="button"
                  data-testid="student-intro-play-btn"
                  onClick={() => void handleManualPlayWithSound()}
                  className="absolute inset-0 z-10 flex items-center justify-center bg-black/35 transition-colors hover:bg-black/25"
                >
                  <span className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-red-800/95 px-5 py-2.5 text-sm font-extrabold text-white shadow-xl ring-2 ring-amber-300/80 transition-transform active:scale-95">
                    {hasEnded ? (
                      <RotateCcw className="h-4 w-4 text-amber-300" />
                    ) : (
                      <Play className="h-4 w-4 fill-amber-300 text-amber-300" />
                    )}
                    <span>
                      {hasEnded
                        ? tr('Xem lại từ đầu', 'Watch again')
                        : tr('Bấm để xem (Có tiếng)', 'Play intro with sound')}
                    </span>
                  </span>
                </button>
              )}

              {/* Friendly Notice if user attempts to skip ahead on first watch */}
              {lockHint && (
                <div
                  role="status"
                  data-testid="student-intro-lock-hint"
                  className="pointer-events-none absolute inset-x-3 bottom-12 z-20 mx-auto max-w-sm rounded-xl border border-amber-300/70 bg-stone-900/92 px-3 py-2 text-center text-[11px] font-semibold text-amber-200 shadow-lg"
                >
                  {lockHint}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Progress & Sticky CTA Bar */}
        <div className="space-y-2.5 border-t border-stone-200/80 bg-white px-3 py-3 sm:px-5 sm:py-3.5">
          {mandatory && (
            <div className="space-y-1.5" data-testid="student-intro-progress-wrap">
              <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs">
                {isUnlocked ? (
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      {tr(
                        'Đã xem xong! Bấm nút bên dưới để bắt đầu học.',
                        'All done! Tap the button below to start.'
                      )}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-stone-600">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      {tr(
                        `Xem hết video lần đầu (${remainingSec > 0 ? `còn ${remainingSec}s` : 'sắp xong'})`,
                        `Watch once to unlock (${remainingSec > 0 ? `${remainingSec}s left` : 'almost done'})`
                      )}
                    </span>
                  </span>
                )}
                <span className="shrink-0 font-bold text-stone-700">{watchedPct}%</span>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isUnlocked ? 'bg-emerald-600' : 'bg-gradient-to-r from-red-700 to-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, watchedPct))}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            {canConfirm && onGoToNotifications && (
              <button
                type="button"
                data-testid="student-intro-enable-notif-btn"
                onClick={() => onGoToNotifications(variant)}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 sm:text-sm"
              >
                <Bell className="h-4 w-4 shrink-0 text-amber-700" />
                <span>{tr('Bật thông báo ngay', 'Enable alerts now')}</span>
              </button>
            )}

            <div className="flex flex-1 items-center justify-end gap-2">
              <button
                type="button"
                data-testid="student-intro-ack-btn"
                disabled={!canConfirm}
                onClick={() => {
                  if (!canConfirm) return;
                  if (!mandatory && onCloseRewatch) {
                    onCloseRewatch();
                  } else {
                    onAcknowledge(variant);
                  }
                }}
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition-all sm:w-auto sm:min-w-[260px] sm:text-sm ${
                  canConfirm
                    ? 'bg-red-800 text-white shadow-sm hover:bg-red-900 active:scale-[0.99]'
                    : 'cursor-not-allowed border border-stone-200 bg-stone-200 text-stone-500'
                }`}
              >
                {canConfirm ? (
                  <Check className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                ) : (
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {mandatory && (videoStalled || mediaFailed)
                    ? tr('Bỏ qua & Vào học ngay', 'Skip & Start Learning')
                    : mandatory || !onCloseRewatch
                      ? tr('Đã hiểu, không hiển thị lại nữa', "Got it, don't show again")
                      : tr('Đã hiểu, đóng lại', 'Got it, close')}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

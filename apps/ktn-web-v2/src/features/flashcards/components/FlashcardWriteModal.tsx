import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import type { FlashcardItem } from '../data/types';
import { playFlashcardSfx } from '../services/flashcardsAudio';
import {
  createHanziCharDataLoader,
  loadHanziStrokeAssets,
  type HanziWriterInstance,
} from '../services/hanziStrokeLoader';

interface FlashcardWriteModalProps {
  open: boolean;
  card: FlashcardItem | null;
  soundEffects: boolean;
  onClose: () => void;
  onSpeak: () => void;
}

export const FlashcardWriteModal: React.FC<FlashcardWriteModalProps> = ({
  open,
  card,
  soundEffects,
  onClose,
  onSpeak,
}) => {
  const { tr } = useI18n();
  const chars = useMemo(() => {
    if (!card) return [];
    if (card.hanziChars.length > 0) return card.hanziChars;
    return Array.from(card.word).filter((ch) => ch.trim().length > 0);
  }, [card]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [completedChars, setCompletedChars] = useState<Record<number, boolean>>({});
  const [showOutline, setShowOutline] = useState(true);
  const [isLoadingAssets, setIsLoadingAssets] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warn' | 'success';
    text: string;
  } | null>(null);
  const [writerNonce, setWriterNonce] = useState(0);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const writerRef = useRef<HanziWriterInstance | null>(null);
  const generationRef = useRef(0);
  const advanceTimerRef = useRef<number | null>(null);
  const showOutlineRef = useRef(showOutline);
  showOutlineRef.current = showOutline;
  const completedRef = useRef(completedChars);
  completedRef.current = completedChars;

  const activeChar = chars[activeIndex] || '';

  const clearPendingTimers = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  // Reset modal state when card or open state changes
  useEffect(() => {
    generationRef.current += 1;
    clearPendingTimers();
    if (writerRef.current) {
      try {
        writerRef.current.cancelQuiz();
      } catch {
        // ignore cancel errors
      }
      writerRef.current = null;
    }
    if (open && card) {
      setActiveIndex(0);
      setCompletedChars({});
      setFallbackMode(false);
      setFeedback({
        tone: 'neutral',
        text: tr(
          'Dùng ngón tay hoặc chuột viết trực tiếp lên ô Mễ Tự Cách theo thứ tự nét.',
          'Trace strokes directly in the grid using your finger or mouse.'
        ),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, card?.key, clearPendingTimers]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const startQuizForWriter = useCallback(
    (writer: HanziWriterInstance, char: string, charIdx: number, gen: number) => {
      if (generationRef.current !== gen) return;
      try {
        writer.quiz({
          showOutline: showOutlineRef.current,
          onMistake: (strokeData) => {
            if (generationRef.current !== gen) return;
            setFeedback({
              tone: 'warn',
              text: tr(
                `Nhắc nhẹ: nét số ${(strokeData?.strokeNum ?? 0) + 1} của chữ "${char}", bé viết lại nhé!`,
                `Tip: check stroke #${(strokeData?.strokeNum ?? 0) + 1} for "${char}".`
              ),
            });
          },
          onComplete: (summary) => {
            if (generationRef.current !== gen) return;
            const mistakes = summary?.totalMistakes ?? 0;
            playFlashcardSfx('ok', soundEffects);

            const nextCompleted = { ...completedRef.current, [charIdx]: true };
            completedRef.current = nextCompleted;
            setCompletedChars(nextCompleted);

            setFeedback({
              tone: 'success',
              text:
                mistakes === 0
                  ? tr(
                      `Tuyệt vời! Chữ "${char}" chuẩn 100% không sai nét nào!`,
                      `Awesome! "${char}" completed with 0 mistakes!`
                    )
                  : tr(
                      `Hoàn thành chữ "${char}"! (Nhầm ${mistakes} nét nhỏ)`,
                      `Finished "${char}"! (${mistakes} minor hints)`
                    ),
            });

            if (chars.length > 1) {
              const nextIdx = chars.findIndex((_, idx) => idx > charIdx && !nextCompleted[idx]);
              if (nextIdx !== -1) {
                clearPendingTimers();
                advanceTimerRef.current = window.setTimeout(() => {
                  if (generationRef.current !== gen) return;
                  setActiveIndex(nextIdx);
                }, 650);
              }
            }
          },
        });
      } catch {
        setFallbackMode(true);
      }
    },
    [chars, clearPendingTimers, soundEffects, tr]
  );

  // Mount HanziWriter for the active character
  useEffect(() => {
    if (!open || !activeChar) return;

    const gen = ++generationRef.current;
    clearPendingTimers();
    if (writerRef.current) {
      try {
        writerRef.current.cancelQuiz();
      } catch {
        // ignore cancel errors
      }
      writerRef.current = null;
    }

    const container = boardRef.current;
    if (container) {
      container.innerHTML = '';
    }

    setIsLoadingAssets(true);
    setFallbackMode(false);

    let cancelled = false;
    loadHanziStrokeAssets().then(({ HanziWriter }) => {
      if (cancelled || generationRef.current !== gen) return;
      setIsLoadingAssets(false);

      const target = boardRef.current;
      if (!HanziWriter || !target) {
        setFallbackMode(true);
        return;
      }

      const size = typeof window !== 'undefined' && window.innerWidth >= 640 ? 256 : 228;
      target.innerHTML = '';

      try {
        const writer = HanziWriter.create(target, activeChar, {
          width: size,
          height: size,
          padding: 12,
          showOutline: showOutlineRef.current,
          strokeColor: '#1F2421',
          outlineColor: '#D6D3D1',
          radicalColor: '#991B1B',
          highlightColor: '#15803D',
          drawingColor: '#1F2421',
          drawingWidth: 22,
          showHintAfterMisses: 2,
          highlightOnComplete: true,
          delayBetweenStrokes: 180,
          strokeAnimationSpeed: 1.25,
          charDataLoader: createHanziCharDataLoader(() => {
            if (generationRef.current === gen) {
              setFallbackMode(true);
            }
          }),
        });

        writerRef.current = writer;
        startQuizForWriter(writer, activeChar, activeIndex, gen);
      } catch {
        setFallbackMode(true);
      }
    }).catch(() => {
      if (!cancelled && generationRef.current === gen) {
        setIsLoadingAssets(false);
        setFallbackMode(true);
      }
    });

    return () => {
      cancelled = true;
      generationRef.current += 1;
      clearPendingTimers();
      if (writerRef.current) {
        try {
          writerRef.current.cancelQuiz();
        } catch {
          // ignore
        }
        writerRef.current = null;
      }
    };
  }, [open, activeChar, activeIndex, writerNonce, clearPendingTimers, startQuizForWriter]);

  // Toggle outline dynamically without recreating writer
  useEffect(() => {
    const writer = writerRef.current;
    if (!writer) return;
    try {
      if (showOutline) {
        writer.showOutline();
      } else {
        writer.hideOutline();
      }
    } catch {
      // ignore toggle errors
    }
  }, [showOutline]);

  const handleAnimateSample = () => {
    const writer = writerRef.current;
    const gen = generationRef.current;
    if (!writer || fallbackMode) return;

    try {
      writer.cancelQuiz();
      writer.showCharacter();
      setFeedback({
        tone: 'neutral',
        text: tr(
          `Đang minh họa thứ tự nét của chữ "${activeChar}"...`,
          `Animating stroke order for "${activeChar}"...`
        ),
      });
      writer.animateCharacter({
        onComplete: () => {
          if (generationRef.current !== gen) return;
          setFeedback({
            tone: 'neutral',
            text: tr(
              `Bây giờ bé viết lại chữ "${activeChar}" vào ô nhé!`,
              `Now trace "${activeChar}" in the grid!`
            ),
          });
          startQuizForWriter(writer, activeChar, activeIndex, gen);
        },
      });
    } catch {
      setFallbackMode(true);
    }
  };

  const handleResetStroke = () => {
    setCompletedChars((prev) => {
      const next = { ...prev };
      delete next[activeIndex];
      return next;
    });
    setFeedback({
      tone: 'neutral',
      text: tr(
        `Đã làm mới ô viết chữ "${activeChar}". Bé viết từ nét 1 nhé!`,
        `Reset board for "${activeChar}". Start from stroke 1!`
      ),
    });
    setWriterNonce((n) => n + 1);
  };

  if (!open || !card) return null;

  return (
    <div
      data-testid="flashcard-write-modal"
      role="dialog"
      aria-modal="true"
      aria-label={tr(`Luyện viết ${card.word}`, `Practice writing ${card.word}`)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-stone-200 bg-[#FAF8F5] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <h2 className="text-lg font-bold text-stone-900">{card.word}</h2>
              <span className="truncate text-sm font-semibold text-red-800">{card.pinyin}</span>
            </div>
            <p className="truncate text-xs text-stone-500">
              {tr(card.meaningVi, card.meaningEn || card.meaningVi)}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onSpeak}
              aria-label={tr('Nghe phát âm', 'Listen')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 transition-colors hover:bg-stone-100"
            >
              <Volume2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              data-testid="write-modal-close-btn"
              onClick={onClose}
              aria-label={tr('Đóng', 'Close')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-600 transition-colors hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col items-center gap-3 overflow-y-auto px-4 py-4">
          {/* Character Selector Strip for Multi-Character Words (flex-wrap avoids 4-char overflow) */}
          {chars.length > 0 && (
            <div
              data-testid="write-modal-char-strip"
              className="flex flex-wrap items-center justify-center gap-1.5"
            >
              {chars.map((ch, idx) => {
                const isActive = idx === activeIndex;
                const isDone = Boolean(completedChars[idx]);
                return (
                  <button
                    key={`${ch}-${idx}`}
                    type="button"
                    data-testid={`write-char-btn-${idx}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`inline-flex min-h-[38px] min-w-[44px] items-center justify-center gap-1 rounded-xl border px-3 py-1 text-base font-bold transition-all ${
                      isActive
                        ? 'border-red-800 bg-red-800 text-white shadow-xs'
                        : isDone
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <span>{ch}</span>
                    {isDone && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {/* Mễ Tự Cách (米字格) Writing Board */}
          <div className="relative flex h-[236px] w-[236px] items-center justify-center overflow-hidden rounded-2xl border-2 border-red-200 bg-white shadow-inner sm:h-[264px] sm:w-[264px]">
            {/* Mễ Tự Cách Guide Lines SVG */}
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <line
                x1="50"
                y1="0"
                x2="50"
                y2="100"
                stroke="#FCA5A5"
                strokeWidth="0.8"
                strokeDasharray="3 3"
              />
              <line
                x1="0"
                y1="50"
                x2="100"
                y2="50"
                stroke="#FCA5A5"
                strokeWidth="0.8"
                strokeDasharray="3 3"
              />
              <line
                x1="0"
                y1="0"
                x2="100"
                y2="100"
                stroke="#FECACA"
                strokeWidth="0.7"
                strokeDasharray="3 3"
              />
              <line
                x1="100"
                y1="0"
                x2="0"
                y2="100"
                stroke="#FECACA"
                strokeWidth="0.7"
                strokeDasharray="3 3"
              />
            </svg>

            {/* HanziWriter Target */}
            <div
              ref={boardRef}
              data-testid="write-modal-canvas"
              className="relative z-10 flex h-full w-full touch-none items-center justify-center"
            />

            {isLoadingAssets && !fallbackMode && (
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 bg-white/80">
                <Loader2 className="h-6 w-6 animate-spin text-red-800" />
                <span className="text-xs font-medium text-stone-500">
                  {tr('Đang tải dữ liệu nét viết...', 'Loading stroke data...')}
                </span>
              </div>
            )}

            {fallbackMode && (
              <div
                data-testid="write-modal-fallback"
                className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center select-none"
              >
                <span className="text-[120px] leading-none font-normal text-stone-300">
                  {activeChar}
                </span>
                <span className="mt-2 rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-500">
                  {tr('Chưa tải được nét động — xem khung chữ mẫu', 'Stroke data unavailable — sample view')}
                </span>
              </div>
            )}
          </div>

          {/* Live Feedback Line */}
          {feedback && (
            <p
              className={`min-h-[34px] text-center text-xs font-medium leading-relaxed ${
                feedback.tone === 'success'
                  ? 'text-emerald-700'
                  : feedback.tone === 'warn'
                    ? 'text-amber-700'
                    : 'text-stone-600'
              }`}
            >
              {feedback.text}
            </p>
          )}

          {/* Action Toolbar */}
          <div className="flex w-full flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleAnimateSample}
              disabled={fallbackMode || isLoadingAssets}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-bold text-stone-700 shadow-2xs transition-colors hover:bg-stone-50 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 text-red-800" />
              <span>{tr('Xem mẫu', 'Animate')}</span>
            </button>

            <button
              type="button"
              onClick={handleResetStroke}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-bold text-stone-700 shadow-2xs transition-colors hover:bg-stone-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{tr('Viết lại', 'Reset')}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowOutline((v) => !v)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold shadow-2xs transition-colors ${
                showOutline
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-stone-200 bg-white text-stone-600'
              }`}
            >
              {showOutline ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span>{showOutline ? tr('Nét mờ: Bật', 'Outline: On') : tr('Nét mờ: Tắt', 'Outline: Off')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

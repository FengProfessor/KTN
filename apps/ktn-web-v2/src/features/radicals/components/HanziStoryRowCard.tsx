import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PenTool, Volume2 } from 'lucide-react';
import { STORY_MASCOT_META } from '../data/hanziStoryCards';
import type { HanziStoryCard } from '../data/hanziStoryCards';
import { RadicalStoryIllustration } from './RadicalStoryIllustration';

export interface HanziStoryRowCardProps {
  card: HanziStoryCard;
  mode?: 'row' | 'compact';
  /** Controlled Hán-Việt pill visibility (defaults to false for kids 5-8yo) */
  showHanViet?: boolean;
  /** Whether to show a 1-tap HV pill toggle inside row mode */
  allowHanVietToggle?: boolean;
  /** Optional audio pronunciation callback */
  onSpeak?: (card: HanziStoryCard) => void;
  /** Optional stroke-writing practice callback */
  onWrite?: (card: HanziStoryCard) => void;
  /** Optional override when tapping compact strip */
  onOpenDetail?: (card: HanziStoryCard) => void;
  className?: string;
}

/**
 * Split `text` at the first case-insensitive match of `keyword` without RegExp lookbehinds.
 * Preserves original casing & Vietnamese diacritics from `text`.
 */
export function splitStoryByKeyword(
  text: string,
  keyword: string
): { before: string; match: string; after: string } | null {
  const safeText = text ?? '';
  const safeKeyword = (keyword ?? '').trim();
  if (!safeKeyword) return null;

  const idx = safeText.toLocaleLowerCase('vi-VN').indexOf(safeKeyword.toLocaleLowerCase('vi-VN'));
  if (idx === -1) return null;

  return {
    before: safeText.slice(0, idx),
    match: safeText.slice(idx, idx + safeKeyword.length),
    after: safeText.slice(idx + safeKeyword.length),
  };
}

/** Render storyVi with boldKeywordVi highlighted in #991B1B crimson */
function StoryText({ text, keyword, className = '' }: { text: string; keyword: string; className?: string }) {
  const parts = splitStoryByKeyword(text, keyword);
  if (!parts) {
    return <span className={className}>{text}</span>;
  }
  return (
    <span className={className}>
      {parts.before}
      <strong className="font-bold text-[#991B1B]">{parts.match}</strong>
      {parts.after}
    </span>
  );
}

/** Lightweight safe Web Speech fallback when parent doesn't supply `onSpeak` */
function speakFallback(char: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(char);
    utter.lang = 'zh-CN';
    utter.rate = 0.85;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors in restricted environments
  }
}

export const HanziStoryRowCard: React.FC<HanziStoryRowCardProps> = React.memo(({
  card,
  mode = 'row',
  showHanViet: showHanVietProp,
  allowHanVietToggle = false,
  onSpeak,
  onWrite,
  onOpenDetail,
  className = '',
}) => {
  const [localShowHv, setLocalShowHv] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const showHv = showHanVietProp !== undefined ? showHanVietProp : localShowHv;

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const handleSpeak = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onSpeak) {
      onSpeak(card);
    } else {
      speakFallback(card.char);
    }
  };

  const handleWrite = (e: React.MouseEvent) => {
    e.stopPropagation();
    onWrite?.(card);
  };

  const handleCompactClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onOpenDetail) {
      onOpenDetail(card);
    } else {
      setModalOpen(true);
    }
  };

  /* ---------------------------------------------------------------- */
  /*  COMPACT STRIP (FlashcardCard back face & RadicalAlchemyLab)     */
  /* ---------------------------------------------------------------- */
  if (mode === 'compact') {
    const modalNode = modalOpen ? (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Truyện chiết tự chữ ${card.char}`}
        data-testid="story-card-preview-modal"
        onClick={(e) => {
          e.stopPropagation();
          setModalOpen(false);
        }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-3xl rounded-2xl border border-[#E5D096] bg-[#FAF8F5] p-2 shadow-2xl sm:p-3"
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#7C5B32]">
              Truyện chiết tự · Học Viện Khổng Tử Nhí
            </span>
            <button
              type="button"
              data-testid="story-card-preview-close"
              onClick={(e) => {
                e.stopPropagation();
                setModalOpen(false);
              }}
              aria-label="Đóng cửa sổ truyện"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E5D096] bg-white text-base font-bold text-[#4A2E1B] hover:bg-[#EFE6CE]"
            >
              ×
            </button>
          </div>
          <HanziStoryRowCard
            card={card}
            mode="row"
            showHanViet={showHanVietProp}
            allowHanVietToggle
            onSpeak={onSpeak}
            onWrite={onWrite}
          />
        </div>
      </div>
    ) : null;

    return (
      <>
        <div
          data-testid="flashcard-story-strip"
          role="button"
          tabIndex={0}
          onClick={handleCompactClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              if (onOpenDetail) onOpenDetail(card);
              else setModalOpen(true);
            }
          }}
          aria-label={`Xem truyện chữ ${card.char}`}
          className={`group flex w-full min-w-0 cursor-pointer items-center gap-2 overflow-hidden rounded-xl border border-[#E5D096] bg-[#FAF8F5] px-2.5 py-1.5 text-left shadow-sm transition-colors hover:border-[#C9A84C] hover:bg-[#F6F1E5] ${className}`}
        >
          {/* Mini equation + 1-line crimson-bolded story */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 truncate text-[11px] font-medium text-[#4A2E1B]">
              {card.parts.map((part, idx) => (
                <React.Fragment key={`${card.id}-cp-${idx}`}>
                  {idx > 0 && <span className="font-bold text-[#9A7B4F]">+</span>}
                  <span
                    className="inline-flex items-center gap-0.5 rounded bg-[#EFE6CE]/70 px-1 py-0.25 text-[11px] leading-tight"
                    style={{ color: part.color || '#4A2E1B' }}
                  >
                    <span className="font-serif text-[12px] font-bold">{part.glyph}</span>
                    <span className="max-w-[64px] truncate text-[10px] text-[#5C4028]">{part.labelVi}</span>
                  </span>
                </React.Fragment>
              ))}
              <span className="font-bold text-[#9A7B4F]">=</span>
              <span className="shrink-0 font-serif text-[13px] font-bold text-[#991B1B]">{card.char}</span>
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-[#4A2E1B]">
              <StoryText text={card.storyVi} keyword={card.boldKeywordVi} />
            </p>
          </div>

          {/* 66x44 AI illustration thumbnail (no left fade so thumbnail fills frame cleanly) */}
          <div className="relative h-[44px] w-[66px] shrink-0 overflow-hidden rounded-lg border border-[#E5D096] bg-[#FAF8F5]">
            <RadicalStoryIllustration card={card} showLeftFade={false} />
          </div>
        </div>

        {/* Portal modal to document.body so 3D rotateY(180deg) card containers never clip it */}
        {modalNode && (typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode)}
      </>
    );
  }

  /* ---------------------------------------------------------------- */
  /*  ROW MODE (40% : 30% : 30% on sm+, clean stacked mobile 390px)   */
  /* ---------------------------------------------------------------- */
  return (
    <article
      data-testid={`story-row-card-${card.char}`}
      className={`ktn-story-row-card grid w-full min-w-0 break-inside-avoid grid-cols-1 overflow-hidden rounded-2xl border border-[#E5D096] bg-[#FAF8F5] shadow-sm sm:grid-cols-[40%_30%_30%] print:rounded-xl print:shadow-none ${className}`}
    >
      {/* Column 1 (40%): Visual Equation [parts] = [Target Box] */}
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-1 px-2.5 py-3 sm:justify-start sm:gap-1.5 sm:px-3 lg:flex-nowrap">
        {card.parts.map((part, idx) => (
          <React.Fragment key={`${card.id}-part-${idx}`}>
            {idx > 0 && (
              <span className="shrink-0 select-none text-sm font-bold text-[#991B1B]" aria-hidden="true">
                +
              </span>
            )}
            <div
              className={`flex flex-col items-center rounded-xl border border-[#E5D096]/80 bg-white/90 py-1.5 text-center shadow-[0_1px_0_rgba(229,208,150,0.4)] ${
                card.parts.length >= 3 ? 'min-w-[36px] px-1.5' : 'min-w-[46px] px-2'
              }`}
            >
              <span
                className={`font-hanzi font-bold leading-none ${
                  card.parts.length >= 3 ? 'text-xl sm:text-[22px]' : 'text-2xl sm:text-[26px]'
                }`}
                style={{ color: part.color || '#1C1917' }}
              >
                {part.glyph}
              </span>
              <span className="mt-1 text-[10px] font-medium leading-tight text-[#5C4028]">
                {part.labelVi}
              </span>
            </div>
          </React.Fragment>
        ))}

        <span className="select-none text-base font-bold text-[#9A7B4F]" aria-hidden="true">
          =
        </span>

        {/* Highlighted #EFE6CE target box */}
        <div
          data-testid={`story-target-box-${card.char}`}
          className="flex min-w-[58px] flex-col items-center rounded-xl border border-[#D8C182] bg-[#EFE6CE] px-2.5 py-1.5 text-center"
        >
          <span className="font-serif text-3xl font-bold leading-none text-[#4A2E1B] sm:text-[32px]">
            {card.char}
          </span>
          <span className="mt-0.5 text-[10px] font-semibold leading-tight tracking-wide text-[#7C5B32]">
            {card.pinyin}
          </span>
          <span className="mt-0.5 whitespace-nowrap text-[10px] font-bold leading-tight text-[#991B1B]">
            {card.targetMeaningVi}
          </span>
        </div>
      </div>

      {/* Column 2 (30%): Micro-story with crimson-bolded keyword + HV pill + actions */}
      <div className="flex min-w-0 flex-col justify-between gap-2 border-t border-[#E5D096]/55 px-3 py-2.5 sm:border-l sm:border-t-0 sm:px-3.5 sm:py-3">
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-[#EFE6CE] px-2 py-0.5 text-[10px] font-semibold text-[#7C5B32]">
              {card.kind === 'huiyi'
                ? 'Ghép nghĩa'
                : STORY_MASCOT_META[card.mascotId]?.phoneticChar
                  ? `Họ âm ${STORY_MASCOT_META[card.mascotId].hanViet} (${STORY_MASCOT_META[card.mascotId].phoneticChar})`
                  : 'Ghép âm & nghĩa'}
            </span>
            {showHv && card.hanViet && (
              <span
                data-testid={`story-hanviet-pill-${card.char}`}
                className="rounded-full border border-[#D8C182] bg-[#FFFDF7] px-2 py-0.5 text-[10px] font-bold text-[#7C2D12]"
              >
                HV: {card.hanViet}
              </span>
            )}
          </div>

          <p className="break-words text-[13px] leading-relaxed text-[#4A2E1B]">
            <StoryText text={card.storyVi} keyword={card.boldKeywordVi} />
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          <button
            type="button"
            onClick={handleSpeak}
            aria-label={`Nghe phát âm ${card.char}`}
            className="inline-flex items-center gap-1 rounded-full border border-[#E5D096] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4A2E1B] transition-colors hover:bg-[#EFE6CE]"
          >
            <Volume2 className="h-3.5 w-3.5 text-[#991B1B]" />
            <span>Nghe</span>
          </button>

          {onWrite && (
            <button
              type="button"
              onClick={handleWrite}
              aria-label={`Tập viết ${card.char}`}
              className="inline-flex items-center gap-1 rounded-full border border-[#E5D096] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4A2E1B] transition-colors hover:bg-[#EFE6CE]"
            >
              <PenTool className="h-3.5 w-3.5 text-[#991B1B]" />
              <span>Viết</span>
            </button>
          )}

          {allowHanVietToggle && showHanVietProp === undefined && card.hanViet && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLocalShowHv((prev) => !prev);
              }}
              aria-pressed={localShowHv}
              className="inline-flex items-center rounded-full border border-[#E5D096] bg-[#FAF8F5] px-2 py-1 text-[10px] font-semibold text-[#7C5B32] hover:bg-[#EFE6CE]"
            >
              {localShowHv ? 'Ẩn HV' : 'HV'}
            </button>
          )}
        </div>
      </div>

      {/* Column 3 (30%): AI Storybook Illustration */}
      <div className="relative flex w-full items-stretch justify-end overflow-hidden bg-[#FAF8F5]">
        <div className="aspect-[3/2] h-full w-full">
          <RadicalStoryIllustration card={card} showLeftFade />
        </div>
      </div>
    </article>
  );
});

HanziStoryRowCard.displayName = 'HanziStoryRowCard';

export default HanziStoryRowCard;

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PenTool, RotateCw, Sparkles, Volume2 } from 'lucide-react';
import { useI18n } from '@/i18n';
import type { FlashcardItem } from '../data/types';
import {
  resolveFlashcardAssetBase,
  type FlashcardAudioSource,
} from '../services/flashcardsAudio';
import type { CardProgress } from '../services/flashcardsSrs';
import { isCardMastered } from '../services/flashcardsSrs';
import {
  RADICAL_PREVIEW_META,
  getUniqueRadicalIdsForWord,
} from '@/features/radicals/data/hanziRadicalMap';
import type { HanziStoryCard } from '@/features/radicals/data/hanziStoryCards';
import type { HanziStoryRowCardProps } from '@/features/radicals/components/HanziStoryRowCard';

interface FlashcardCardProps {
  card: FlashcardItem;
  progress?: CardProgress;
  isFlipped: boolean;
  reverseMode: boolean;
  cardIndex: number;
  totalInQueue: number;
  activeAudioSource: FlashcardAudioSource | null;
  isPlayingAudio: boolean;
  onFlip: () => void;
  onSpeakWord: () => void;
  onSpeakExample: (text: string) => void;
  onOpenWrite: () => void;
  onOpenRadical?: (radicalId: string) => void;
}

function getWordSizeClass(word: string): string {
  const len = Array.from(word.trim()).length;
  if (len <= 2) return 'text-6xl sm:text-7xl';
  if (len === 3) return 'text-5xl sm:text-6xl';
  return 'text-4xl sm:text-5xl';
}

export const FlashcardCard: React.FC<FlashcardCardProps> = ({
  card,
  progress,
  isFlipped,
  reverseMode,
  cardIndex,
  totalInQueue,
  activeAudioSource,
  isPlayingAudio,
  onFlip,
  onSpeakWord,
  onSpeakExample,
  onOpenWrite,
  onOpenRadical,
}) => {
  const { isEn, tr } = useI18n();
  const radicalIds = useMemo(() => getUniqueRadicalIdsForWord(card.word).slice(0, 3), [card.word]);
  const [storyModule, setStoryModule] = useState<{
    findStoryCardForWord: (word: string) => HanziStoryCard | null;
    HanziStoryRowCard: React.ComponentType<HanziStoryRowCardProps>;
  } | null>(null);
  const prevCardKeyRef = useRef(card.key);
  const [transitionEnabled, setTransitionEnabled] = useState(true);
  const [frontImgFailed, setFrontImgFailed] = useState(false);
  const [backImgFailed, setBackImgFailed] = useState(false);

  // Lazy-load story card dataset + UI only when card is flipped (0 KB on initial front render)
  useEffect(() => {
    if (!isFlipped || storyModule) return;
    let cancelled = false;
    Promise.all([
      import('@/features/radicals/data/hanziStoryCards'),
      import('@/features/radicals/components/HanziStoryRowCard'),
    ])
      .then(([dataMod, uiMod]) => {
        if (!cancelled) {
          setStoryModule({
            findStoryCardForWord: dataMod.findStoryCardForWord,
            HanziStoryRowCard: uiMod.HanziStoryRowCard,
          });
        }
      })
      .catch(() => {
        // Non-fatal: story strip is an enhancement
      });
    return () => {
      cancelled = true;
    };
  }, [isFlipped, storyModule]);

  const storyCard = useMemo(
    () => (isFlipped && storyModule ? storyModule.findStoryCardForWord(card.word) : undefined),
    [isFlipped, storyModule, card.word]
  );
  const StoryRowCardComp = storyModule?.HanziStoryRowCard;

  // Reset image error state & suppress transition for 1 frame on card switch to prevent answer flash
  useEffect(() => {
    if (prevCardKeyRef.current !== card.key) {
      prevCardKeyRef.current = card.key;
      setFrontImgFailed(false);
      setBackImgFailed(false);
      setTransitionEnabled(false);
      const raf = window.requestAnimationFrame(() => {
        setTransitionEnabled(true);
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [card.key]);

  const assetBase = resolveFlashcardAssetBase();
  const frontRawImg = reverseMode ? card.backImg : card.frontImg;
  const backRawImg = reverseMode ? card.frontImg : card.backImg;

  const frontImgUrl =
    !card.preferTextCard && !frontImgFailed && frontRawImg
      ? `${assetBase}/${frontRawImg.replace(/^\/+/, '')}`
      : null;
  const backImgUrl =
    !card.preferTextCard && !backImgFailed && backRawImg
      ? `${assetBase}/${backRawImg.replace(/^\/+/, '')}`
      : null;

  const mastered = isCardMastered(progress);
  const needsRelearn = Boolean(progress?.needsRelearn);
  const usingTts =
    activeAudioSource === 'tts' || (!card.audioApproved && activeAudioSource !== 'native');
  const primaryMeaning = isEn ? card.meaningEn || card.meaningVi : card.meaningVi;
  const secondaryMeaning = isEn
    ? card.meaningVi && card.meaningVi !== primaryMeaning
      ? card.meaningVi
      : undefined
    : card.meaningEn && card.meaningEn !== primaryMeaning
      ? card.meaningEn
      : undefined;

  const statusBadge = needsRelearn ? (
    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
      {tr('Học lại', 'Relearn')}
    </span>
  ) : mastered ? (
    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
      {tr('Đã nhớ', 'Mastered')}
    </span>
  ) : (
    <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-600">
      {tr('Mới / Cần ôn', 'To review')}
    </span>
  );

  return (
    <div
      data-testid="flashcard-stage"
      className="mx-auto w-full max-w-[330px] sm:max-w-[370px]"
      style={{ perspective: '1200px' }}
    >
      <div
        role="button"
        tabIndex={0}
        data-testid="flashcard-flip-surface"
        data-flipped={isFlipped ? 'true' : 'false'}
        aria-label={tr(
          `Thẻ ${card.word}, bấm để lật xem đáp án`,
          `Card ${card.word}, press to flip`
        )}
        onClick={onFlip}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            onFlip();
          }
        }}
        className={`relative h-[455px] w-full cursor-pointer select-none sm:h-[500px] ${
          transitionEnabled ? 'transition-transform duration-300 ease-out motion-reduce:transition-none' : ''
        }`}
        style={{
          transformStyle: 'preserve-3d',
          transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
        }}
      >
        {/* FRONT FACE */}
        <div
          data-testid="flashcard-front-face"
          aria-hidden={isFlipped}
          className={`flex h-full w-full flex-col overflow-hidden rounded-3xl shadow-md ${
            frontImgUrl
              ? 'border border-stone-200/90 bg-white'
              : 'border-[6px] border-red-700 bg-[#FFFDF9] p-4 sm:p-5'
          } ${isFlipped ? 'pointer-events-none' : 'pointer-events-auto'}`}
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
        >
          {/* Slim Top Status Row */}
          <div
            className={`flex shrink-0 items-center justify-between gap-2 ${
              frontImgUrl ? 'px-3.5 pt-2.5 pb-1' : 'pb-1'
            }`}
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800">
                {card.category}
              </span>
              {statusBadge}
            </div>
            <span className="shrink-0 text-xs font-bold text-stone-400">
              {cardIndex + 1} / {totalInQueue}
            </span>
          </div>

          {frontImgUrl ? (
            <>
              <span data-testid="flashcard-front-word" className="sr-only">
                {card.word}
              </span>
              <div className="flex min-h-0 flex-1 items-center justify-center px-2">
                <img
                  data-testid="flashcard-front-img"
                  src={frontImgUrl}
                  alt={
                    reverseMode
                      ? tr(`Nghĩa: ${primaryMeaning}`, `Meaning: ${primaryMeaning}`)
                      : card.word
                  }
                  onError={() => setFrontImgFailed(true)}
                  className="h-full w-full object-contain"
                />
              </div>

              {/* Interactive Audio & Tap Hint */}
              <div className="flex shrink-0 flex-col items-center gap-1.5 px-3 pt-1 pb-2.5">
                {!reverseMode && (
                  <button
                    type="button"
                    data-testid="flashcard-front-audio-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSpeakWord();
                    }}
                    aria-label={tr('Nghe phát âm', 'Play pronunciation')}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                      isPlayingAudio
                        ? 'border-red-300 bg-red-50 text-red-900 shadow-2xs'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-red-200 hover:bg-red-50/70 hover:text-red-900'
                    }`}
                  >
                    <Volume2
                      className={`h-3.5 w-3.5 ${
                        isPlayingAudio ? 'animate-pulse text-red-800' : 'text-red-700'
                      }`}
                    />
                    <span>{tr('Nghe phát âm', 'Listen')}</span>
                    {usingTts && (
                      <span
                        data-testid="flashcard-tts-badge"
                        title={tr(
                          'Đọc bằng giọng tổng hợp tiếng Trung',
                          'Chinese speech synthesis'
                        )}
                        className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                      >
                        <Sparkles className="h-2.5 w-2.5" />
                        TTS
                      </span>
                    )}
                  </button>
                )}
                <div className="flex items-center gap-1 text-[11px] font-medium text-stone-400">
                  <RotateCw className="h-3 w-3" />
                  <span>{tr('Chạm thẻ để lật đáp án', 'Tap card to reveal')}</span>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Colorful Red-Framed Fallback / Repaired Text Card */}
              <div className="my-2 flex min-h-0 flex-1 flex-col items-center justify-center gap-4 text-center">
                {reverseMode ? (
                  <>
                    <span className="rounded-full bg-stone-100 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                      {tr('Nhìn nghĩa nhớ chữ Hán', 'Recall Hanzi from meaning')}
                    </span>
                    <p className="text-2xl font-extrabold text-stone-900 sm:text-3xl">
                      {primaryMeaning}
                    </p>
                    {secondaryMeaning && (
                      <p className="text-sm font-medium text-stone-500">{secondaryMeaning}</p>
                    )}
                  </>
                ) : (
                  <>
                    <span className="text-[11px] font-extrabold tracking-widest text-red-700/70 uppercase">
                      KHỔNG TỬ NHÍ
                    </span>
                    <div
                      data-testid="flashcard-front-word"
                      className={`font-normal leading-tight tracking-wide text-stone-900 ${getWordSizeClass(
                        card.word
                      )}`}
                    >
                      {card.word}
                    </div>
                    <button
                      type="button"
                      data-testid="flashcard-front-audio-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSpeakWord();
                      }}
                      aria-label={tr('Nghe phát âm', 'Play pronunciation')}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                        isPlayingAudio
                          ? 'border-red-300 bg-red-50 text-red-900 shadow-2xs'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-red-200 hover:bg-red-50/70 hover:text-red-900'
                      }`}
                    >
                      <Volume2
                        className={`h-4 w-4 ${
                          isPlayingAudio ? 'animate-pulse text-red-800' : 'text-red-700'
                        }`}
                      />
                      <span>{tr('Nghe phát âm', 'Listen')}</span>
                      {usingTts && (
                        <span
                          data-testid="flashcard-tts-badge"
                          title={tr(
                            'Đọc bằng giọng tổng hợp tiếng Trung',
                            'Chinese speech synthesis'
                          )}
                          className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          TTS
                        </span>
                      )}
                    </button>
                  </>
                )}
              </div>

              <div className="flex shrink-0 items-center justify-center gap-1.5 text-[11px] font-medium text-stone-400">
                <RotateCw className="h-3 w-3" />
                <span>{tr('Chạm thẻ để lật đáp án', 'Tap card to reveal')}</span>
              </div>
            </>
          )}
        </div>

        {/* BACK FACE */}
        <div
          data-testid="flashcard-back-face"
          aria-hidden={!isFlipped}
          className={`absolute inset-0 flex h-full w-full flex-col overflow-hidden rounded-3xl shadow-md ${
            backImgUrl
              ? 'border-2 border-red-200 bg-white'
              : 'border-[6px] border-red-700 bg-gradient-to-b from-[#FFFDF9] to-[#FDF5EE] p-4 sm:p-5'
          } ${isFlipped ? 'pointer-events-auto' : 'pointer-events-none'}`}
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: 'rotateY(180deg)',
          }}
        >
          {/* Back Header Controls */}
          <div
            className={`flex shrink-0 items-center justify-between gap-2 ${
              backImgUrl ? 'px-3.5 pt-2.5 pb-1' : 'pb-1'
            }`}
          >
            <span className="truncate text-[11px] font-semibold text-stone-500">
              {card.lesson}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                data-testid="flashcard-back-audio-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onSpeakWord();
                }}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-bold text-stone-700 hover:bg-stone-50"
              >
                <Volume2 className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('Nghe', 'Audio')}</span>
                {usingTts && (
                  <span className="rounded bg-amber-100 px-1 text-[10px] font-bold text-amber-800">
                    TTS
                  </span>
                )}
              </button>
              <button
                type="button"
                data-testid="flashcard-back-write-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenWrite();
                }}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-bold text-red-900 hover:bg-red-100"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>{tr('Viết', 'Write')}</span>
              </button>
            </div>
          </div>

          {backImgUrl ? (
            <>
              <div className="flex min-h-0 flex-1 items-center justify-center px-2 pb-1">
                <img
                  data-testid="flashcard-back-img"
                  src={backImgUrl}
                  alt={`${card.word} - ${card.pinyin}`}
                  onError={() => setBackImgFailed(true)}
                  className="h-full w-full object-contain"
                />
              </div>

              {/* Compact Interactive Summary + Story + Example Strip */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="max-h-[58%] shrink-0 overflow-y-auto border-t border-stone-200/80 bg-white/95 px-3 py-2 text-left"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0 truncate text-xs">
                    <span
                      data-testid="flashcard-back-pinyin"
                      className="font-bold text-red-800"
                    >
                      {card.pinyin}
                    </span>
                    <span className="mx-1.5 text-stone-300">·</span>
                    <span
                      data-testid="flashcard-back-meaning"
                      className="font-bold text-stone-900"
                    >
                      {primaryMeaning}
                    </span>
                  </div>
                  <span className="shrink-0 text-[10px] font-medium text-stone-400">
                    {card.word}
                  </span>
                </div>

                {card.example && (
                  <div
                    data-testid="flashcard-example-box"
                    className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-[#E5D096]/60 bg-[#FAF8F5]/85 px-2.5 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-1.5">
                        <span className="text-xs font-bold text-stone-900">{card.example}</span>
                        {card.examplePinyin && (
                          <span className="text-[11px] font-semibold text-[#991B1B]">
                            {card.examplePinyin}
                          </span>
                        )}
                      </div>
                      {card.exampleVi && (
                        <p className="truncate text-[11px] text-stone-600">{card.exampleVi}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      data-testid="flashcard-example-audio-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSpeakExample(card.example!);
                      }}
                      aria-label={tr('Nghe ví dụ', 'Listen to example')}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-[#E5D096] bg-white px-2.5 text-xs font-bold text-[#4A2E1B] hover:bg-[#EFE6CE]"
                    >
                      <Volume2 className="h-3 w-3 text-[#991B1B]" />
                      <span>{tr('Ví dụ', 'Speak')}</span>
                    </button>
                  </div>
                )}

                {!storyCard && onOpenRadical && radicalIds.length > 0 && (
                  <div
                    data-testid="flashcard-radical-chips"
                    className="mt-1.5 flex flex-wrap items-center gap-1"
                  >
                    <span className="text-[10px] font-bold text-[#7C5B32]">
                      {tr('Bộ thủ:', 'Radicals:')}
                    </span>
                    {radicalIds.map((rid) => {
                      const meta = RADICAL_PREVIEW_META[rid];
                      if (!meta) return null;
                      return (
                        <button
                          key={rid}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenRadical(rid);
                          }}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-[#E5D096] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-bold text-[#7C2D12] hover:bg-[#EFE6CE]"
                        >
                          <span className="font-hanzi">{meta.variant || meta.char}</span>
                          <span>{meta.sinoVi}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {storyCard && StoryRowCardComp && (
                  <StoryRowCardComp
                    card={storyCard}
                    mode="compact"
                    onSpeak={() => onSpeakWord()}
                    onWrite={() => onOpenWrite()}
                    className="mt-1.5"
                  />
                )}
              </div>
            </>
          ) : (
            <>
              {/* Clean Fallback Text Back Face */}
              <div className="my-2 flex flex-1 flex-col items-center justify-center text-center">
                <div className="flex flex-wrap items-baseline justify-center gap-2">
                  <span className="text-4xl font-normal text-stone-900 sm:text-5xl">
                    {card.word}
                  </span>
                  <span
                    data-testid="flashcard-back-pinyin"
                    className="text-xl font-bold text-red-800 sm:text-2xl"
                  >
                    {card.pinyin}
                  </span>
                </div>

                <p
                  data-testid="flashcard-back-meaning"
                  className="mt-2.5 text-lg font-extrabold text-stone-900 sm:text-xl"
                >
                  {primaryMeaning}
                </p>
                {secondaryMeaning && (
                  <p className="mt-0.5 text-xs font-medium text-stone-500">{secondaryMeaning}</p>
                )}
              </div>

              {card.example ? (
                <div
                  data-testid="flashcard-example-box"
                  onClick={(e) => e.stopPropagation()}
                  className="rounded-2xl border border-[#E5D096]/60 bg-[#FAF8F5]/85 px-3.5 py-2.5 text-left shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[#7C5B32]">
                      {tr('Ví dụ', 'Example')}
                    </span>
                    <button
                      type="button"
                      data-testid="flashcard-example-audio-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSpeakExample(card.example!);
                      }}
                      aria-label={tr('Nghe ví dụ', 'Listen to example')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E5D096] bg-white px-2.5 text-xs font-bold text-[#4A2E1B] hover:bg-[#EFE6CE]"
                    >
                      <Volume2 className="h-3 w-3 text-[#991B1B]" />
                      <span>{tr('Đọc ví dụ', 'Speak')}</span>
                    </button>
                  </div>
                  <p className="mt-1 text-base font-semibold text-stone-900">{card.example}</p>
                  {card.examplePinyin && (
                    <p className="text-xs font-semibold text-[#991B1B]">{card.examplePinyin}</p>
                  )}
                  {card.exampleVi && (
                    <p className="text-xs text-stone-600">{card.exampleVi}</p>
                  )}
                </div>
              ) : (
                <div className="h-2" />
              )}

              {!storyCard && onOpenRadical && radicalIds.length > 0 && (
                <div
                  data-testid="flashcard-radical-chips"
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1.5 flex flex-wrap items-center justify-center gap-1"
                >
                  <span className="text-[10px] font-bold text-[#7C5B32]">
                    {tr('Bộ thủ:', 'Radicals:')}
                  </span>
                  {radicalIds.map((rid) => {
                    const meta = RADICAL_PREVIEW_META[rid];
                    if (!meta) return null;
                    return (
                      <button
                        key={rid}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenRadical(rid);
                        }}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-[#E5D096] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-bold text-[#7C2D12] hover:bg-[#EFE6CE]"
                      >
                        <span className="font-hanzi">{meta.variant || meta.char}</span>
                        <span>{meta.sinoVi}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {storyCard && StoryRowCardComp && (
                <div onClick={(e) => e.stopPropagation()} className="mt-2 shrink-0">
                  <StoryRowCardComp
                    card={storyCard}
                    mode="compact"
                    onSpeak={() => onSpeakWord()}
                    onWrite={() => onOpenWrite()}
                  />
                </div>
              )}

              <div className="mt-2 flex shrink-0 items-center justify-center gap-1.5 text-[11px] font-medium text-stone-400">
                <RotateCw className="h-3 w-3" />
                <span>{tr('Chạm thẻ để lật lại', 'Tap card to flip back')}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

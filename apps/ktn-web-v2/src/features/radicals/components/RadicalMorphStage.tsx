import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  PenTool,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { RADICAL_WORLD_BY_ID } from '../data/radicals60';
import { ALL_RADICAL_BY_ID } from '../data/radicals214';
import { ALCHEMY_ACTIVE_RADICAL_IDS } from '../data/alchemyFormulas';
import { getHanziAnatomy } from '../data/hanziAnatomy';
import { RadicalPictographSvg } from '../data/radicalPictographs';
import type { RadicalItem, RadicalPosition } from '../data/types';
import { MultiColorHanzi } from './MultiColorHanzi';

interface RadicalMorphStageProps {
  radical: RadicalItem;
  totalCount?: number;
  isWritten: boolean;
  onSelectRadical: (id: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onSpeak: (char: string) => void;
  onPracticeWrite: (radical: RadicalItem) => void;
  onSendToAlchemy: (radicalId: string) => void;
}

const POSITION_LABELS: Record<RadicalPosition, { vi: string; en: string }> = {
  left: { vi: 'Trái', en: 'Left' },
  right: { vi: 'Phải', en: 'Right' },
  top: { vi: 'Trên', en: 'Top' },
  bottom: { vi: 'Dưới', en: 'Bottom' },
  enclosure: { vi: 'Bao quanh', en: 'Wrap' },
};

const MORPH_STOPS = [
  { value: 0, vi: 'Tranh', en: 'Picture' },
  { value: 50, vi: 'Gợi nét', en: 'Strokes' },
  { value: 100, vi: 'Chữ Hán', en: 'Hanzi' },
] as const;

export const RadicalMorphStage: React.FC<RadicalMorphStageProps> = ({
  radical,
  totalCount = 60,
  isWritten,
  onSelectRadical,
  onPrev,
  onNext,
  onSpeak,
  onPracticeWrite,
  onSendToAlchemy,
}) => {
  const { isEn, tr } = useI18n();
  const world = RADICAL_WORLD_BY_ID[radical.world];
  // Start at 0% so learners greet the vivid Chineasy pictograph first
  const [morphProgress, setMorphProgress] = useState(0);
  const [activeVariantIdx, setActiveVariantIdx] = useState(0);
  const [isAnimatingMorph, setIsAnimatingMorph] = useState(false);
  const rafRef = useRef<number | null>(null);

  const formChoices = [radical.char, ...radical.variants];
  const displayedChar = formChoices[activeVariantIdx] || radical.char;
  const isVariantActive = activeVariantIdx > 0;
  const canAlchemy = ALCHEMY_ACTIVE_RADICAL_IDS.includes(radical.id);

  useEffect(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsAnimatingMorph(false);
    setActiveVariantIdx(0);
    setMorphProgress(0);
  }, [radical.id]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const animateMorphTo = (target: number) => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const startVal = morphProgress;
    if (startVal === target) return;

    const durationMs = 900;
    const startTs = performance.now();
    setIsAnimatingMorph(true);

    const step = (now: number) => {
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / durationMs);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      setMorphProgress(Math.round(startVal + (target - startVal) * eased));
      if (t < 1) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        setIsAnimatingMorph(false);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  };

  const handleAnimateMorph = () => {
    if (isVariantActive) {
      setActiveVariantIdx(0);
      setMorphProgress(0);
      return;
    }
    const target = morphProgress >= 75 ? 0 : 100;
    animateMorphTo(target);
  };

  // Strictly show positions that have a real verified example character
  const activePositions = radical.positions.filter((pos) =>
    Boolean(radical.positionExamples[pos])
  );

  const confusableOther = radical.confusable
    ? ALL_RADICAL_BY_ID[radical.confusable.otherId]
    : undefined;

  return (
    <section
      data-testid="radical-morph-stage"
      className="overflow-hidden rounded-3xl border border-stone-200/60 bg-white shadow-[0_1px_3px_rgba(28,25,23,0.06)]"
    >
      {/* Minimal Context Row */}
      <div className="flex items-center justify-between gap-2 px-4 pt-2.5 sm:px-7 sm:pt-3.5">
        <h2
          data-testid="radical-stage-title"
          className="truncate text-xs font-normal text-stone-400"
        >
          <span className="sr-only">{radical.char} </span>
          <span>{isEn ? world.labelEn : world.labelVi}</span>
          <span className="ml-1.5 text-stone-300">
            {totalCount === 201 || radical.isCore60 === false
              ? `#${radical.kangxiNumber || radical.order}/201`
              : `${radical.order}/60`}
          </span>
        </h2>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            data-testid="radical-prev-btn"
            onClick={onPrev}
            aria-label={tr('Bộ thủ trước', 'Previous radical')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-900"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            data-testid="radical-next-btn"
            onClick={onNext}
            aria-label={tr('Bộ thủ tiếp theo', 'Next radical')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-900"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Split Discovery Stage — airy on desktop, compact on 390px phone */}
      <div className="grid items-center gap-3.5 px-4 pt-2 pb-4 sm:gap-7 sm:px-7 sm:pt-3 sm:pb-6 md:grid-cols-[216px_1fr] lg:grid-cols-[232px_1fr]">
        {/* Left: Pictograph Canvas + Merged Single Morph Control */}
        <div className="flex flex-col items-center">
          <button
            type="button"
            onClick={handleAnimateMorph}
            aria-label={tr('Chạm để biến hình tượng hình sang chữ Hán', 'Tap to morph pictograph to Hanzi')}
            className="group relative flex h-32 w-32 cursor-pointer items-center justify-center rounded-3xl transition-transform hover:scale-[1.015] active:scale-[0.985] sm:h-48 sm:w-48"
          >
            <RadicalPictographSvg
              radicalId={radical.id}
              char={displayedChar}
              morphProgress={morphProgress}
              isVariant={isVariantActive}
              accentColor={radical.accentColor}
              className="h-32 w-32 sm:h-48 sm:w-48"
            />
            {isVariantActive && (
              <span className="pointer-events-none absolute bottom-2 rounded-full bg-stone-900/75 px-2 py-0.5 text-[10px] font-normal text-white">
                {tr('Dạng ghép', 'Side form')}
              </span>
            )}
          </button>

          {/* Single Unified Morph Control: Play + Track + Whisper-Quiet Stop Links */}
          <div className="mt-2.5 w-full max-w-[208px]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="radical-morph-animate-btn"
                onClick={handleAnimateMorph}
                aria-label={
                  morphProgress >= 75 || isVariantActive
                    ? tr('Xem lại tranh', 'Show picture')
                    : tr('Biến hình', 'Morph')
                }
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-stone-100 text-red-700 transition-colors hover:bg-stone-200/80 active:scale-95"
              >
                {morphProgress >= 75 || isVariantActive ? (
                  <RotateCcw className="h-3.5 w-3.5" />
                ) : (
                  <Play className={`h-3.5 w-3.5 ${isAnimatingMorph ? 'animate-pulse' : ''}`} />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={100}
                value={morphProgress}
                data-testid="radical-morph-slider"
                aria-label={tr('Thanh kéo biến hình tượng hình sang chữ Hán', 'Morph slider')}
                onChange={(e) => {
                  if (rafRef.current !== null) {
                    window.cancelAnimationFrame(rafRef.current);
                    rafRef.current = null;
                  }
                  setIsAnimatingMorph(false);
                  setActiveVariantIdx(0);
                  setMorphProgress(Number(e.target.value));
                }}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-stone-200 accent-red-800"
              />
            </div>

            <div className="mt-1.5 flex items-center justify-between pl-9 text-[11px]">
              {MORPH_STOPS.map((stop) => {
                const isCurrent =
                  !isVariantActive &&
                  ((stop.value === 0 && morphProgress < 25) ||
                    (stop.value === 50 && morphProgress >= 25 && morphProgress <= 75) ||
                    (stop.value === 100 && morphProgress > 75));
                return (
                  <button
                    key={stop.value}
                    type="button"
                    onClick={() => {
                      setActiveVariantIdx(0);
                      animateMorphTo(stop.value);
                    }}
                    className={`transition-colors ${
                      isCurrent
                        ? 'font-medium text-stone-900'
                        : 'font-normal text-stone-400 hover:text-stone-700'
                    }`}
                  >
                    {isEn ? stop.en : stop.vi}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Focused Identity + Progressive Disclosure + Clean Action Hierarchy */}
        <div className="flex min-w-0 flex-col gap-3.5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span
                  data-testid="radical-hero-char"
                  className="font-hanzi text-5xl leading-none font-normal text-stone-900 sm:text-6xl"
                >
                  {displayedChar}
                </span>
                <h3 className="font-display text-xl font-semibold tracking-tight text-stone-900 sm:text-2xl">
                  {isEn ? radical.meaningEn : radical.meaningVi}
                </h3>
                {isWritten && (
                  <Sparkles
                    className="h-3.5 w-3.5 text-emerald-600"
                    aria-label={tr('Đã tập viết', 'Practiced')}
                  />
                )}
              </div>

              {/* Clean Variant Toggle */}
              {formChoices.length > 1 && (
                <div
                  data-testid="radical-variant-toggle"
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-stone-100 p-0.5"
                >
                  {formChoices.map((form, idx) => {
                    const active = activeVariantIdx === idx;
                    return (
                      <button
                        key={`${form}-${idx}`}
                        type="button"
                        onClick={() => {
                          setActiveVariantIdx(idx);
                          setMorphProgress(idx > 0 ? 100 : 0);
                        }}
                        className={`font-hanzi inline-flex h-7 min-w-[28px] items-center justify-center rounded-full px-2 text-sm transition-colors ${
                          active
                            ? 'bg-white font-normal text-stone-900 shadow-2xs'
                            : 'font-normal text-stone-500 hover:text-stone-800'
                        }`}
                        title={
                          idx === 0
                            ? tr('Dạng gốc', 'Base form')
                            : tr('Dạng khi ghép chữ', 'Combining form')
                        }
                      >
                        {form}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quiet Metadata Line */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm font-normal text-stone-500">
              <span className="text-red-800">{radical.pinyin}</span>
              <span className="text-stone-300">·</span>
              <span>{radical.sinoVi}</span>
              <span className="text-stone-300">·</span>
              <span>
                {radical.strokes} {tr('nét', 'strokes')}
              </span>
            </div>

            {/* Clean Single Pictograph Story (Variant note disclosed only when viewing variant) */}
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed font-normal text-stone-600">
              {isVariantActive && (radical.variantNoteVi || radical.variantNoteEn)
                ? isEn
                  ? radical.variantNoteEn
                  : radical.variantNoteVi
                : isEn
                  ? radical.pictographStoryEn
                  : radical.pictographStoryVi}
            </p>
          </div>

          {/* Actions Row: 1 Solid Primary + 1 Tonal Secondary + 1 Quiet Text Link */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="radical-write-btn"
              onClick={() => onPracticeWrite(radical)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-red-800 px-4 text-sm font-medium text-white shadow-2xs transition-colors hover:bg-red-900 active:scale-[0.98]"
            >
              <PenTool className="h-3.5 w-3.5 shrink-0" />
              <span>{tr('Luyện viết', 'Write')}</span>
            </button>

            <button
              type="button"
              data-testid="radical-speak-btn"
              onClick={() => onSpeak(radical.writeChar || radical.char)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-stone-100 px-3.5 text-sm font-normal text-stone-700 transition-colors hover:bg-stone-200/80"
            >
              <Volume2 className="h-3.5 w-3.5 text-stone-500" />
              <span>{tr('Nghe', 'Listen')}</span>
            </button>

            {canAlchemy && (
              <button
                type="button"
                data-testid="radical-send-alchemy-btn"
                onClick={() => onSendToAlchemy(radical.id)}
                className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-sm font-normal text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900"
              >
                <span>{tr('Ghép chữ', 'Combine')}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Quiet Inline Footer: Positions + Inline Confusable Link */}
          {(activePositions.length > 0 || radical.confusable) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
              {activePositions.length > 0 && (
                <div
                  data-testid="radical-position-chips"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <span className="text-xs font-normal text-stone-400">
                    {tr('Vị trí:', 'Positions:')}
                  </span>
                  {activePositions.map((pos) => {
                    const ex = radical.positionExamples[pos]!;
                    const label = POSITION_LABELS[pos];
                    const anatomy = getHanziAnatomy(ex.char);
                    const matchedPart = anatomy?.parts.find((p) => p.radicalId === radical.id);
                    const formGlyph = matchedPart?.glyph;
                    const formColor = matchedPart?.color || radical.accentColor;
                    return (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => onSpeak(ex.char)}
                        title={
                          anatomy
                            ? `${anatomy.formula} · ${isEn ? anatomy.etymologyEn : anatomy.etymologyVi}`
                            : isEn
                              ? ex.meaningEn
                              : ex.meaningVi
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-stone-100/85 px-2.5 py-0.5 text-xs font-normal text-stone-600 transition-colors hover:bg-stone-200/75"
                      >
                        <span className="text-stone-400">{isEn ? label.en : label.vi}</span>
                        {formGlyph && (
                          <span
                            data-testid={`pos-form-${pos}`}
                            className="font-hanzi rounded px-1 py-0.5 text-xs leading-none font-semibold"
                            style={{
                              color: formColor,
                              backgroundColor: `${formColor}14`,
                            }}
                          >
                            {formGlyph}
                          </span>
                        )}
                        <MultiColorHanzi
                          char={ex.char}
                          size={22}
                          highlightRadicalId={radical.id}
                          fallbackColor="#1C1917"
                        />
                        <span className="text-[11px] text-stone-400">{ex.pinyin}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {radical.confusable && confusableOther && (
                <button
                  type="button"
                  data-testid="radical-confusable-box"
                  title={isEn ? radical.confusable.tipEn : radical.confusable.tipVi}
                  onClick={() => onSelectRadical(confusableOther.id)}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-normal text-stone-500 transition-colors hover:bg-red-50 hover:text-red-800"
                >
                  <span>
                    {tr('So sánh với', 'Compare')}
                  </span>
                  <span className="font-hanzi text-sm text-red-800">{confusableOther.char}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

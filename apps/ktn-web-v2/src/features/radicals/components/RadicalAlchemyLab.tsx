import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Lock,
  PenTool,
  Plus,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { playSfx } from '@/lib/audioService';
import type { FlashcardItem } from '@/features/flashcards/data/types';
import {
  ALCHEMY_ACTIVE_RADICAL_IDS,
  ALCHEMY_FORMULAS,
  ALCHEMY_TRIPLE_FORMULAS,
  ALCHEMY_TRIPLE_RADICAL_IDS,
  findFormulaByIngredients,
  findTripleFormulaByIngredients,
} from '../data/alchemyFormulas';
import { getHanziAnatomy } from '../data/hanziAnatomy';
import { RADICAL_PREVIEW_META } from '../data/hanziRadicalMap';
import { getHanziPartName } from '../data/radicalPartNames';
import { ALL_RADICAL_BY_ID, getRadicalAccentColor } from '../data/radicals214';
import { RADICAL_WORLDS } from '../data/radicals60';
import type {
  AlchemyFormula,
  RadicalItem,
  RadicalWorldId,
  TripleAlchemyFormula,
} from '../data/types';
import { buildSyntheticWriteCard } from '../services/radicalsStorage';
import { MultiColorHanzi } from './MultiColorHanzi';

type AnyAlchemyFormula = AlchemyFormula | TripleAlchemyFormula;

interface RadicalAlchemyLabProps {
  unlockedFormulaIds: string[];
  initialSlotA?: string | null;
  soundEnabled: boolean;
  onUnlockFormula: (formulaId: string) => void;
  onSpeak: (text: string) => void;
  onPracticeWrite: (card: FlashcardItem) => void;
}

const PREFER_VARIANT_IN_SLOT = new Set(['cao', 'chuo', 'pu', 'si', 'fu_left', 'yi_right']);

function getSlotGlyph(radical: RadicalItem): string {
  if (PREFER_VARIANT_IN_SLOT.has(radical.id) && radical.variants[0]) {
    return radical.variants[0];
  }
  return radical.char;
}

function getSlotMeaning(radical: RadicalItem, isEn: boolean): string {
  const preview = RADICAL_PREVIEW_META[radical.id];
  if (preview) {
    return isEn ? preview.meaningEn : preview.meaningVi;
  }
  return isEn ? radical.meaningEn : radical.meaningVi;
}

/** Check if candidateIds (1 or 2 already-selected slots) can be extended by `candidate` into a triple formula */
function findTriplePartnersForSelection(selected: string[]): Set<string> {
  const partners = new Set<string>();
  for (const formula of ALCHEMY_TRIPLE_FORMULAS) {
    const pool = [...formula.ingredients];
    let matchedAll = true;
    for (const s of selected) {
      const idx = pool.indexOf(s);
      if (idx === -1) {
        matchedAll = false;
        break;
      }
      pool.splice(idx, 1);
    }
    if (matchedAll) {
      for (const rem of pool) {
        partners.add(rem);
      }
    }
  }
  return partners;
}

export const RadicalAlchemyLab: React.FC<RadicalAlchemyLabProps> = ({
  unlockedFormulaIds,
  initialSlotA = null,
  soundEnabled,
  onUnlockFormula,
  onSpeak,
  onPracticeWrite,
}) => {
  const { isEn, tr } = useI18n();
  const [alchemyMode, setAlchemyMode] = useState<'2' | '3'>('2');
  const [slotA, setSlotA] = useState<string | null>(initialSlotA);
  const [slotB, setSlotB] = useState<string | null>(null);
  const [slotC, setSlotC] = useState<string | null>(null);
  const [worldFilter, setWorldFilter] = useState<RadicalWorldId | 'all'>('all');
  const [activeResult, setActiveResult] = useState<AnyAlchemyFormula | null>(null);
  const [missFeedback, setMissFeedback] = useState(false);
  const [justUnlockedBurst, setJustUnlockedBurst] = useState(false);
  const [showLockedSlots, setShowLockedSlots] = useState(false);
  const [hintTarget, setHintTarget] = useState<{
    formula: AnyAlchemyFormula;
    needId: string;
  } | null>(null);
  const unlockBurstTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (unlockBurstTimerRef.current !== null) {
        window.clearTimeout(unlockBurstTimerRef.current);
        unlockBurstTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (initialSlotA && ALL_RADICAL_BY_ID[initialSlotA]) {
      setAlchemyMode('2');
      setSlotA(initialSlotA);
      setSlotB(null);
      setSlotC(null);
      setActiveResult(null);
      setMissFeedback(false);
      setWorldFilter('all');
    }
  }, [initialSlotA]);

  const unlockedSet = useMemo(() => new Set(unlockedFormulaIds), [unlockedFormulaIds]);

  const activeModeFormulas: AnyAlchemyFormula[] = useMemo(
    () => (alchemyMode === '3' ? ALCHEMY_TRIPLE_FORMULAS : ALCHEMY_FORMULAS),
    [alchemyMode]
  );

  const unlockedInMode = useMemo(
    () => activeModeFormulas.filter((f) => unlockedSet.has(f.id)),
    [activeModeFormulas, unlockedSet]
  );

  const traySourceIds = useMemo(
    () => (alchemyMode === '3' ? ALCHEMY_TRIPLE_RADICAL_IDS : ALCHEMY_ACTIVE_RADICAL_IDS),
    [alchemyMode]
  );

  const activeIngredients = useMemo(() => {
    return traySourceIds
      .map((id) => ALL_RADICAL_BY_ID[id])
      .filter(Boolean)
      .filter((r) => worldFilter === 'all' || r.world === worldFilter);
  }, [traySourceIds, worldFilter]);

  const anchorSlotId = useMemo(() => {
    if (alchemyMode === '2') {
      return slotA && !slotB ? slotA : !slotA && slotB ? slotB : null;
    }
    const filled = [slotA, slotB, slotC].filter(Boolean) as string[];
    return filled.length >= 1 && filled.length < 3 ? filled[filled.length - 1] : null;
  }, [alchemyMode, slotA, slotB, slotC]);

  const partialSelection = useMemo(() => {
    if (alchemyMode === '2') {
      return anchorSlotId ? [anchorSlotId] : [];
    }
    const filled = [slotA, slotB, slotC].filter(Boolean) as string[];
    return filled.length === 1 || filled.length === 2 ? filled : [];
  }, [alchemyMode, anchorSlotId, slotA, slotB, slotC]);

  const compatiblePartnerIds = useMemo(() => {
    if (partialSelection.length === 0) return null;
    if (alchemyMode === '2') {
      const target = partialSelection[0];
      const partners = new Set<string>();
      for (const formula of ALCHEMY_FORMULAS) {
        const [a, b] = formula.ingredients;
        if (a === target) partners.add(b);
        if (b === target) partners.add(a);
      }
      return partners;
    }
    return findTriplePartnersForSelection(partialSelection);
  }, [alchemyMode, partialSelection]);

  const canDropIntoSlot = (id: string, targetSlot: 'a' | 'b' | 'c'): boolean => {
    if (!id || !ALL_RADICAL_BY_ID[id] || !traySourceIds.includes(id)) return false;
    const otherSlots = [
      targetSlot !== 'a' ? slotA : null,
      targetSlot !== 'b' ? slotB : null,
      alchemyMode === '3' && targetSlot !== 'c' ? slotC : null,
    ].filter(Boolean) as string[];
    if (otherSlots.length === 0) return true;
    if (alchemyMode === '2') {
      return Boolean(findFormulaByIngredients(otherSlots[0], id));
    }
    return findTriplePartnersForSelection(otherSlots).has(id);
  };

  const ensurePartnersVisible = (selectedIds: string[]) => {
    if (worldFilter === 'all') return;
    const partners =
      alchemyMode === '2'
        ? (() => {
            const p = new Set<string>();
            for (const f of ALCHEMY_FORMULAS) {
              if (f.ingredients[0] === selectedIds[0]) p.add(f.ingredients[1]);
              if (f.ingredients[1] === selectedIds[0]) p.add(f.ingredients[0]);
            }
            return p;
          })()
        : findTriplePartnersForSelection(selectedIds);
    if (partners.size === 0) return;
    const visibleCompat = traySourceIds.filter((id) => {
      const r = ALL_RADICAL_BY_ID[id];
      return Boolean(r && r.world === worldFilter && partners.has(id));
    }).length;
    if (visibleCompat === 0) {
      setWorldFilter('all');
    }
  };

  const completeFormula = (match: AnyAlchemyFormula | null) => {
    if (match) {
      const isNew = !unlockedSet.has(match.id);
      setActiveResult(match);
      setMissFeedback(false);
      setHintTarget(null);
      if (isNew) {
        onUnlockFormula(match.id);
        setJustUnlockedBurst(true);
        if (unlockBurstTimerRef.current !== null) {
          window.clearTimeout(unlockBurstTimerRef.current);
        }
        unlockBurstTimerRef.current = window.setTimeout(() => {
          unlockBurstTimerRef.current = null;
          setJustUnlockedBurst(false);
        }, 1100);
        if (soundEnabled) playSfx('win');
      } else if (soundEnabled) {
        playSfx('ok');
      }
      onSpeak(match.result);
    } else {
      setActiveResult(null);
      setMissFeedback(true);
      if (soundEnabled) playSfx('err');
    }
  };

  const tryCombinePair = (a: string | null, b: string | null) => {
    if (!a || !b) {
      setActiveResult(null);
      setMissFeedback(false);
      return;
    }
    completeFormula(findFormulaByIngredients(a, b));
  };

  const tryCombineTriple = (a: string | null, b: string | null, c: string | null) => {
    if (!a || !b || !c) {
      setActiveResult(null);
      setMissFeedback(false);
      return;
    }
    completeFormula(findTripleFormulaByIngredients(a, b, c));
  };

  const handleModeSwitch = (nextMode: '2' | '3') => {
    if (nextMode === alchemyMode) return;
    setAlchemyMode(nextMode);
    setSlotA(null);
    setSlotB(null);
    setSlotC(null);
    setActiveResult(null);
    setMissFeedback(false);
    setHintTarget(null);
    setWorldFilter('all');
  };

  const handleClearForge = () => {
    setSlotA(null);
    setSlotB(null);
    setSlotC(null);
    setActiveResult(null);
    setMissFeedback(false);
    setHintTarget(null);
  };

  const handleSelectIngredient = (radicalId: string) => {
    setMissFeedback(false);
    setHintTarget(null);

    if (alchemyMode === '2') {
      if (anchorSlotId) {
        if (compatiblePartnerIds?.has(radicalId)) {
          if (!slotB && slotA) {
            setSlotB(radicalId);
            tryCombinePair(slotA, radicalId);
          } else if (!slotA && slotB) {
            setSlotA(radicalId);
            tryCombinePair(radicalId, slotB);
          }
          return;
        }
        if (radicalId === anchorSlotId) {
          handleClearForge();
          return;
        }
        // Pivot cleanly to newly clicked radical
        setSlotA(radicalId);
        setSlotB(null);
        setActiveResult(null);
        ensurePartnersVisible([radicalId]);
        return;
      }

      setSlotA(radicalId);
      setSlotB(null);
      setActiveResult(null);
      ensurePartnersVisible([radicalId]);
      return;
    }

    // 3-piece Alchemy Mode
    const currentSlots = [slotA, slotB, slotC];
    const emptyIdx = currentSlots.indexOf(null);

    if (emptyIdx === -1) {
      // All 3 filled -> restart fresh with this radical in slotA
      setSlotA(radicalId);
      setSlotB(null);
      setSlotC(null);
      setActiveResult(null);
      ensurePartnersVisible([radicalId]);
      return;
    }

    if (compatiblePartnerIds) {
      if (compatiblePartnerIds.has(radicalId)) {
        const nextSlots = [...currentSlots];
        nextSlots[emptyIdx] = radicalId;
        setSlotA(nextSlots[0]);
        setSlotB(nextSlots[1]);
        setSlotC(nextSlots[2]);
        if (nextSlots[0] && nextSlots[1] && nextSlots[2]) {
          tryCombineTriple(nextSlots[0], nextSlots[1], nextSlots[2]);
        } else {
          setActiveResult(null);
          ensurePartnersVisible(nextSlots.filter(Boolean) as string[]);
        }
        return;
      }
      if (currentSlots.includes(radicalId) && emptyIdx === 1) {
        handleClearForge();
        return;
      }
      // Pivot smoothly to clicked non-compatible tile as new Slot A
      setSlotA(radicalId);
      setSlotB(null);
      setSlotC(null);
      setActiveResult(null);
      ensurePartnersVisible([radicalId]);
      return;
    }

    setSlotA(radicalId);
    setSlotB(null);
    setSlotC(null);
    setActiveResult(null);
    ensurePartnersVisible([radicalId]);
  };

  const handleShowHint = () => {
    if (alchemyMode === '3') {
      const locked =
        ALCHEMY_TRIPLE_FORMULAS.find((f) => !unlockedSet.has(f.id)) || ALCHEMY_TRIPLE_FORMULAS[0];
      setSlotA(locked.ingredients[0]);
      setSlotB(locked.ingredients[1]);
      setSlotC(null);
      setActiveResult(null);
      setMissFeedback(false);
      setWorldFilter('all');
      setHintTarget({ formula: locked, needId: locked.ingredients[2] });
      return;
    }
    const locked = ALCHEMY_FORMULAS.find((f) => !unlockedSet.has(f.id)) || ALCHEMY_FORMULAS[0];
    setSlotA(locked.ingredients[0]);
    setSlotB(null);
    setSlotC(null);
    setActiveResult(null);
    setMissFeedback(false);
    setWorldFilter('all');
    setHintTarget({ formula: locked, needId: locked.ingredients[1] });
  };

  const radicalA = slotA ? ALL_RADICAL_BY_ID[slotA] : null;
  const radicalB = slotB ? ALL_RADICAL_BY_ID[slotB] : null;
  const radicalC = slotC ? ALL_RADICAL_BY_ID[slotC] : null;

  const resultAnatomy = useMemo(
    () => (activeResult ? getHanziAnatomy(activeResult.result) : null),
    [activeResult]
  );

  // Assign each filled slot its matching stroke color inside resultAnatomy (supports duplicate radicals like 木+木+木)
  const slotColors = useMemo(() => {
    const slotIds = alchemyMode === '3' ? [slotA, slotB, slotC] : [slotA, slotB];
    if (!resultAnatomy) {
      return slotIds.map((id) => (id ? getRadicalAccentColor(id) : '#A8A29E'));
    }
    const usedPartIdx = new Set<number>();
    return slotIds.map((id, i) => {
      if (!id) return '#A8A29E';
      const matchIdx = resultAnatomy.parts.findIndex(
        (p, pIdx) => !usedPartIdx.has(pIdx) && p.radicalId === id
      );
      if (matchIdx !== -1) {
        usedPartIdx.add(matchIdx);
        return resultAnatomy.parts[matchIdx].color;
      }
      if (resultAnatomy.parts[i] && !usedPartIdx.has(i)) {
        usedPartIdx.add(i);
        return resultAnatomy.parts[i].color;
      }
      return getRadicalAccentColor(id);
    });
  }, [alchemyMode, slotA, slotB, slotC, resultAnatomy]);

  const percentUnlocked = Math.round(
    (unlockedInMode.length / Math.max(1, activeModeFormulas.length)) * 100
  );

  const slotBoxClass =
    alchemyMode === '3'
      ? 'relative flex h-16 w-16 flex-col items-center justify-center rounded-2xl border transition-all sm:h-24 sm:w-24'
      : 'relative flex h-20 w-20 flex-col items-center justify-center rounded-2xl border transition-all sm:h-28 sm:w-28';

  const outputBoxClass =
    alchemyMode === '3'
      ? 'flex h-16 w-16 flex-col items-center justify-center rounded-2xl border transition-all sm:h-24 sm:w-24'
      : 'flex h-20 w-20 flex-col items-center justify-center rounded-2xl border transition-all sm:h-28 sm:w-28';

  const renderSlotContent = (
    radical: RadicalItem | null,
    placeholder: string,
    colorHex: string
  ) =>
    radical ? (
      <>
        <span
          className={`font-hanzi leading-none font-normal ${
            alchemyMode === '3' ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl'
          }`}
          style={{ color: colorHex }}
        >
          {getSlotGlyph(radical)}
        </span>
        <span className="mt-1 max-w-full truncate px-1 text-[10px] font-normal text-stone-500 sm:text-[11px]">
          {getSlotMeaning(radical, isEn)}
        </span>
        <span className="absolute -top-1.5 -right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-500 shadow-2xs hover:text-stone-900">
          <X className="h-3 w-3" />
        </span>
      </>
    ) : (
      <span className="text-[11px] font-normal text-stone-400 sm:text-xs">{placeholder}</span>
    );

  return (
    <div data-testid="radical-alchemy-lab" className="space-y-4 sm:space-y-6">
      {/* 1 Serene Hero Forge Card */}
      <section className="relative overflow-hidden rounded-3xl border border-stone-200/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(28,25,23,0.06)] sm:p-6">
        {justUnlockedBurst && (
          <div
            aria-hidden="true"
            className="animate-alchemy-burst pointer-events-none absolute inset-0 bg-gradient-to-r from-amber-200/20 via-emerald-200/20 to-amber-200/20"
          />
        )}

        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-semibold text-stone-900 sm:text-base">
              {tr('Ghép bộ thủ', 'Combine')}
            </h2>

            {/* 2 bộ | 3 bộ switcher */}
            <div className="inline-flex rounded-full bg-stone-100 p-0.5">
              <button
                type="button"
                data-testid="alchemy-mode-2"
                aria-pressed={alchemyMode === '2'}
                onClick={() => handleModeSwitch('2')}
                className={`rounded-full px-2.5 py-0.5 text-[11px] transition-all sm:text-xs ${
                  alchemyMode === '2'
                    ? 'bg-white font-medium text-stone-900 shadow-2xs'
                    : 'font-normal text-stone-500 hover:text-stone-800'
                }`}
              >
                {tr('2 bộ', '2 parts')}
              </button>
              <button
                type="button"
                data-testid="alchemy-mode-3"
                aria-pressed={alchemyMode === '3'}
                onClick={() => handleModeSwitch('3')}
                className={`rounded-full px-2.5 py-0.5 text-[11px] transition-all sm:text-xs ${
                  alchemyMode === '3'
                    ? 'bg-white font-medium text-stone-900 shadow-2xs'
                    : 'font-normal text-stone-500 hover:text-stone-800'
                }`}
              >
                {tr('3 bộ', '3 parts')}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="alchemy-hint-btn"
              onClick={handleShowHint}
              className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs font-normal text-amber-800 transition-colors hover:bg-amber-50 sm:h-8 sm:px-2.5"
            >
              <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
              <span>{tr('Gợi ý', 'Hint')}</span>
            </button>
            <button
              type="button"
              data-testid="alchemy-clear-btn"
              onClick={handleClearForge}
              className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs font-normal text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 sm:h-8 sm:px-2.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{tr('Làm mới', 'Clear')}</span>
            </button>
          </div>
        </div>

        {/* Color-Mapped Multi-Slot Equation */}
        <div className="relative mt-4 flex flex-wrap items-center justify-center gap-1.5 sm:mt-5 sm:gap-3.5">
          {/* Slot A */}
          <button
            type="button"
            data-testid="alchemy-slot-a"
            onClick={() => {
              if (slotA) {
                setSlotA(null);
                setActiveResult(null);
                setMissFeedback(false);
              }
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData('text/plain');
              if (canDropIntoSlot(id, 'a')) {
                setSlotA(id);
                if (alchemyMode === '2' && slotB) tryCombinePair(id, slotB);
                if (alchemyMode === '3' && slotB && slotC) tryCombineTriple(id, slotB, slotC);
              }
            }}
            className={`${slotBoxClass} ${
              radicalA
                ? 'bg-[#FAF8F5] shadow-2xs'
                : 'border-dashed border-stone-300 bg-[#FAF8F5]/60 text-stone-400'
            }`}
            style={{
              borderColor: radicalA ? slotColors[0] : undefined,
            }}
          >
            {renderSlotContent(radicalA, tr('Mảnh 1', 'Piece 1'), slotColors[0])}
          </button>

          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-stone-100 text-stone-400 sm:h-7 sm:w-7">
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </span>

          {/* Slot B */}
          <button
            type="button"
            data-testid="alchemy-slot-b"
            onClick={() => {
              if (slotB) {
                setSlotB(null);
                setActiveResult(null);
                setMissFeedback(false);
              }
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData('text/plain');
              if (canDropIntoSlot(id, 'b')) {
                setSlotB(id);
                if (alchemyMode === '2' && slotA) tryCombinePair(slotA, id);
                if (alchemyMode === '3' && slotA && slotC) tryCombineTriple(slotA, id, slotC);
              }
            }}
            className={`${slotBoxClass} ${
              radicalB
                ? 'bg-[#FAF8F5] shadow-2xs'
                : 'border-dashed border-stone-300 bg-[#FAF8F5]/60 text-stone-400'
            }`}
            style={{
              borderColor: radicalB ? slotColors[1] : undefined,
            }}
          >
            {renderSlotContent(radicalB, tr('Mảnh 2', 'Piece 2'), slotColors[1])}
          </button>

          {/* Slot C (only in 3-part mode) */}
          {alchemyMode === '3' && (
            <>
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-stone-100 text-stone-400 sm:h-7 sm:w-7">
                <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>

              <button
                type="button"
                data-testid="alchemy-slot-c"
                onClick={() => {
                  if (slotC) {
                    setSlotC(null);
                    setActiveResult(null);
                    setMissFeedback(false);
                  }
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData('text/plain');
                  if (canDropIntoSlot(id, 'c')) {
                    setSlotC(id);
                    if (slotA && slotB) tryCombineTriple(slotA, slotB, id);
                  }
                }}
                className={`${slotBoxClass} ${
                  radicalC
                    ? 'bg-[#FAF8F5] shadow-2xs'
                    : 'border-dashed border-stone-300 bg-[#FAF8F5]/60 text-stone-400'
                }`}
                style={{
                  borderColor: radicalC ? slotColors[2] : undefined,
                }}
              >
                {renderSlotContent(radicalC, tr('Mảnh 3', 'Piece 3'), slotColors[2])}
              </button>
            </>
          )}

          <span className="text-base font-normal text-stone-300 sm:text-lg">=</span>

          {/* Output Cell */}
          <div
            className={`${outputBoxClass} ${
              activeResult
                ? 'border-emerald-300 bg-emerald-50/70 shadow-xs'
                : missFeedback
                  ? 'animate-shake border-red-200 bg-red-50/70'
                  : 'border-stone-200 bg-[#FAF8F5]/50'
            }`}
          >
            {activeResult ? (
              <>
                <MultiColorHanzi
                  char={activeResult.result}
                  size={alchemyMode === '3' ? 40 : 52}
                />
                <span className="mt-0.5 text-[11px] font-normal text-emerald-700 sm:text-xs">
                  {activeResult.pinyin}
                </span>
              </>
            ) : (
              <span className="text-xl font-normal text-stone-300 sm:text-2xl">?</span>
            )}
          </div>
        </div>

        {/* Hint Message */}
        {hintTarget && !activeResult && (
          <p className="mt-3 text-center text-xs font-normal text-amber-800">
            {tr(
              `Thử chọn mảnh ${ALL_RADICAL_BY_ID[hintTarget.needId]?.char} đang nổi bật bên dưới nhé.`,
              `Try picking the highlighted ${ALL_RADICAL_BY_ID[hintTarget.needId]?.char} below.`
            )}
          </p>
        )}

        {/* Miss Feedback */}
        {missFeedback && (
          <p
            data-testid="alchemy-miss-feedback"
            className="mt-3 text-center text-xs font-normal text-red-700"
          >
            {tr(
              'Các mảnh này chưa khớp công thức — thử bấm Gợi ý nhé.',
              'No formula matches yet — try Hint.'
            )}
          </p>
        )}

        {/* Discovery Result Card — Multi-color Hanzi + color-coded component formula */}
        {activeResult && (
          <div
            data-testid="alchemy-result-card"
            className="animate-fade-in mt-4 flex flex-col gap-3 rounded-2xl border border-emerald-200/90 bg-emerald-50/35 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white shadow-2xs ring-1 ring-emerald-200/70 sm:h-16 sm:w-16">
                <MultiColorHanzi char={activeResult.result} size={46} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-sm font-semibold text-stone-900 sm:text-base">
                    {isEn ? activeResult.meaningEn : activeResult.meaningVi}
                  </span>
                  <span className="text-xs font-normal text-red-800 sm:text-sm">
                    {activeResult.pinyin}
                  </span>
                  {resultAnatomy ? (
                    <span className="inline-flex flex-wrap items-center gap-1 text-xs font-normal text-stone-500">
                      <span>·</span>
                      {resultAnatomy.parts.map((part, idx) => (
                        <React.Fragment key={`${activeResult.result}-eq-${idx}`}>
                          {idx > 0 && <span className="text-stone-300">+</span>}
                          <span
                            className="font-hanzi rounded px-1 py-0.5 text-xs leading-none font-semibold"
                            style={{
                              color: part.color,
                              backgroundColor: `${part.color}14`,
                            }}
                          >
                            {part.glyph}
                          </span>
                        </React.Fragment>
                      ))}
                      <span className="text-stone-300">=</span>
                      <span className="font-hanzi text-stone-800">{activeResult.result}</span>
                    </span>
                  ) : (
                    <span className="text-xs font-normal text-stone-400">
                      · {activeResult.visualEq}
                    </span>
                  )}
                </div>

                {/* Color-coded combination names (e.g. Kết hợp: Thảo + Nhân + Mộc) */}
                <p
                  data-testid="alchemy-result-combo-names"
                  className="mt-1 flex flex-wrap items-center gap-1 text-xs font-normal text-stone-500"
                >
                  <span>{tr('Kết hợp:', 'Parts:')}</span>
                  {resultAnatomy
                    ? resultAnatomy.parts.map((part, idx) => (
                        <React.Fragment key={`${activeResult.result}-nm-${idx}`}>
                          {idx > 0 && <span className="text-stone-300">+</span>}
                          <span className="font-medium" style={{ color: part.color }}>
                            {getHanziPartName(part, isEn)}
                          </span>
                        </React.Fragment>
                      ))
                    : activeResult.ingredients.map((ingId, idx) => (
                        <React.Fragment key={`${activeResult.result}-ingnm-${idx}`}>
                          {idx > 0 && <span className="text-stone-300">+</span>}
                          <span
                            className="font-medium"
                            style={{ color: getRadicalAccentColor(ingId) }}
                          >
                            {isEn
                              ? ALL_RADICAL_BY_ID[ingId]?.meaningEn.split(/[,/]/)[0]
                              : ALL_RADICAL_BY_ID[ingId]?.sinoVi}
                          </span>
                        </React.Fragment>
                      ))}
                </p>

                <p className="mt-1 text-xs leading-relaxed font-normal text-stone-600">
                  {isEn ? activeResult.storyEn : activeResult.storyVi}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => onSpeak(activeResult.result)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-xs font-normal text-stone-700 transition-colors hover:bg-stone-50"
              >
                <Volume2 className="h-3.5 w-3.5 text-stone-500" />
                <span>{tr('Nghe', 'Listen')}</span>
              </button>
              <button
                type="button"
                data-testid="alchemy-write-result-btn"
                onClick={() =>
                  onPracticeWrite(
                    buildSyntheticWriteCard({
                      key: `alchemy-${activeResult.id}`,
                      word: activeResult.result,
                      pinyin: activeResult.pinyin,
                      meaningVi: activeResult.meaningVi,
                      meaningEn: activeResult.meaningEn,
                    })
                  )
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-red-800 px-3.5 text-xs font-medium text-white transition-colors hover:bg-red-900"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>{tr('Luyện viết', 'Write')}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Borderless Ingredient Tray directly on #FAF8F5 */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setWorldFilter('all')}
              className={`shrink-0 rounded-full px-2.5 py-1 text-xs transition-colors ${
                worldFilter === 'all'
                  ? 'bg-stone-900 font-medium text-white'
                  : 'bg-stone-200/60 font-normal text-stone-600 hover:bg-stone-200'
              }`}
            >
              {tr('Tất cả', 'All')}
            </button>
            {RADICAL_WORLDS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => setWorldFilter(w.id)}
                className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs transition-colors ${
                  worldFilter === w.id
                    ? 'bg-stone-900 font-medium text-white'
                    : 'bg-stone-200/60 font-normal text-stone-600 hover:bg-stone-200'
                }`}
              >
                {isEn ? w.labelEn.split(' & ')[0] : w.labelVi.split(' & ')[0]}
              </button>
            ))}
          </div>

          {partialSelection.length > 0 && compatiblePartnerIds ? (
            <span
              data-testid="alchemy-compat-count"
              className="text-xs font-normal text-emerald-700"
            >
              {compatiblePartnerIds.size} {tr('mảnh ghép được', 'can combine')}
            </span>
          ) : (
            <span className="text-xs font-normal text-stone-400">
              {activeIngredients.length} {tr('mảnh', 'pieces')}
            </span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 sm:gap-2 md:grid-cols-8">
          {activeIngredients.map((item) => {
            const isHinted = hintTarget?.needId === item.id;
            const isSelected = slotA === item.id || slotB === item.id || slotC === item.id;
            const isAnchor = anchorSlotId === item.id;
            const isCompatible = compatiblePartnerIds ? compatiblePartnerIds.has(item.id) : true;
            const isDimmed = Boolean(compatiblePartnerIds && !isCompatible && !isAnchor && !isSelected);
            const isPartnerLit = Boolean(compatiblePartnerIds && isCompatible && !isAnchor);
            const label = getSlotMeaning(item, isEn);

            return (
              <button
                key={item.id}
                type="button"
                draggable
                data-testid={`alchemy-ing-${item.id}`}
                data-compatible={isCompatible ? 'true' : 'false'}
                data-dimmed={isDimmed ? 'true' : 'false'}
                onDragStart={(e) => e.dataTransfer.setData('text/plain', item.id)}
                onClick={() => handleSelectIngredient(item.id)}
                className={`flex flex-col items-center justify-center rounded-2xl border px-1.5 py-2 transition-all active:scale-95 sm:py-2.5 ${
                  isHinted
                    ? 'border-amber-400 bg-amber-50 shadow-[0_1px_2px_rgba(28,25,23,0.05)] ring-2 ring-amber-300'
                    : isSelected
                      ? 'border-red-500 bg-white shadow-xs ring-1 ring-red-200'
                      : isPartnerLit
                        ? 'border-emerald-400 bg-white shadow-[0_2px_8px_rgba(16,185,129,0.14)] ring-1 ring-emerald-200/70 hover:border-emerald-500'
                        : isDimmed
                          ? 'border-stone-200/50 bg-stone-100/75 opacity-35 shadow-none hover:opacity-70'
                          : 'border-transparent bg-white shadow-[0_1px_2px_rgba(28,25,23,0.05)] hover:border-stone-200'
                }`}
              >
                <span
                  className={`font-hanzi text-2xl font-normal ${
                    isDimmed ? 'text-stone-400' : 'text-stone-900'
                  }`}
                >
                  {getSlotGlyph(item)}
                </span>
                <span
                  className={`mt-1 w-full truncate text-center text-[11px] font-normal ${
                    isDimmed ? 'text-stone-400' : 'text-stone-500'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Borderless Discovery Journal */}
      <section className="space-y-3 border-t border-stone-200/70 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h3 className="text-sm font-semibold text-stone-800">
              {tr('Bộ sưu tập đã ghép', 'Discovered characters')}
            </h3>
            <span
              data-testid="alchemy-codex-progress"
              className="text-xs font-normal text-stone-400"
            >
              {unlockedInMode.length}/{activeModeFormulas.length} ({percentUnlocked}%)
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowLockedSlots((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-normal text-stone-500 transition-colors hover:bg-stone-200/60 hover:text-stone-900"
          >
            <span>
              {showLockedSlots
                ? tr('Ẩn ô chưa mở', 'Hide locked')
                : tr(
                    `Còn ${activeModeFormulas.length - unlockedInMode.length} bí mật`,
                    `${activeModeFormulas.length - unlockedInMode.length} locked`
                  )}
            </span>
            {showLockedSlots ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <div className="h-1 w-full overflow-hidden rounded-full bg-stone-200/70">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${percentUnlocked}%` }}
          />
        </div>

        {unlockedInMode.length === 0 && !showLockedSlots ? (
          <p className="py-2 text-center text-xs font-normal text-stone-400">
            {alchemyMode === '3'
              ? tr(
                  'Thử ghép 艹 + 人 + 木 (= 茶) hoặc 人 + 人 + 土 (= 坐) nhé.',
                  'Try combining 艹 + 人 + 木 (茶) or 人 + 人 + 土 (坐).'
                )
              : tr(
                  'Thử ghép 女 + 子 hoặc 日 + 月 ở trên để mở khóa chữ đầu tiên.',
                  'Try combining 女 + 子 or 日 + 月 above to unlock your first character.'
                )}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {(showLockedSlots ? activeModeFormulas : unlockedInMode).map((formula) => {
              const unlocked = unlockedSet.has(formula.id);
              if (!unlocked) {
                return (
                  <div
                    key={formula.id}
                    className="flex items-center justify-between rounded-2xl border border-dashed border-stone-200 bg-white/50 px-3 py-2 text-stone-400"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-normal">
                      <Lock className="h-3 w-3 shrink-0" />
                      <span>{alchemyMode === '3' ? '? + ? + ?' : '? + ?'}</span>
                    </span>
                    <span className="text-xs font-normal">?</span>
                  </div>
                );
              }

              return (
                <button
                  key={formula.id}
                  type="button"
                  onClick={() => {
                    if (formula.ingredients.length === 3) {
                      setAlchemyMode('3');
                      setSlotA(formula.ingredients[0]);
                      setSlotB(formula.ingredients[1]);
                      setSlotC(formula.ingredients[2]);
                    } else {
                      setAlchemyMode('2');
                      setSlotA(formula.ingredients[0]);
                      setSlotB(formula.ingredients[1]);
                      setSlotC(null);
                    }
                    setActiveResult(formula);
                    onSpeak(formula.result);
                  }}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-transparent bg-white px-3 py-2 text-left shadow-[0_1px_2px_rgba(28,25,23,0.04)] transition-colors hover:border-emerald-300"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <MultiColorHanzi char={formula.result} size={26} />
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1">
                        <span className="text-xs font-normal text-stone-500">{formula.pinyin}</span>
                      </div>
                      <p className="truncate text-[11px] font-normal text-stone-400">
                        {formula.visualEq}
                      </p>
                    </div>
                  </div>
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

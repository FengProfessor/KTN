import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Loader2, PenTool, Search, Volume2, X } from 'lucide-react';
import { useI18n } from '@/i18n';
import { normalizeVietnameseText } from '@/lib/utils';
import {
  FLASHCARD_LEVELS,
  loadFlashcardLevel,
  type FlashcardItem,
} from '@/features/flashcards/data';
import { getHanziAnatomy, getWordAnatomies, type HanziAnatomyEntry } from '../data/hanziAnatomy';
import { findMatchingCharsForRadical } from '../data/hanziRadicalMap';
import { getHanziPartName } from '../data/radicalPartNames';
import { buildSyntheticWriteCard } from '../services/radicalsStorage';
import type { RadicalItem } from '../data/types';
import { MultiColorHanzi } from './MultiColorHanzi';

interface RadicalFlashcardsXRayProps {
  radical: RadicalItem;
  onSpeakCard: (card: FlashcardItem) => void;
  onSpeakWord: (word: string) => void;
  onPracticeWrite: (card: FlashcardItem) => void;
}

let allFlashcardsCachePromise: Promise<FlashcardItem[]> | null = null;

function loadAllFlashcardsCached(): Promise<FlashcardItem[]> {
  if (!allFlashcardsCachePromise) {
    allFlashcardsCachePromise = Promise.all(
      FLASHCARD_LEVELS.map((lvl) => loadFlashcardLevel(lvl.id))
    )
      .then((chunks) => chunks.flat())
      .catch((err) => {
        allFlashcardsCachePromise = null;
        throw err;
      });
  }
  return allFlashcardsCachePromise;
}

const COLLAPSED_LIMIT = 6;

/** Render a concise, color-coded component formula like `氵 + 可 = 河 · Thủy + Khả` */
const InlineFormulaBar: React.FC<{
  entry: HanziAnatomyEntry;
  highlightRadicalId: string;
}> = ({ entry, highlightRadicalId }) => {
  const { isEn } = useI18n();
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-[11px] leading-tight font-normal text-stone-500">
      {entry.parts.map((part, idx) => {
        const isMatch = part.radicalId === highlightRadicalId;
        return (
          <React.Fragment key={`${entry.char}-${part.glyph}-${idx}`}>
            {idx > 0 && <span className="text-stone-300">+</span>}
            <span
              className={`font-hanzi inline-flex items-center rounded px-1 py-0.5 text-xs leading-none ${
                isMatch ? 'font-medium ring-1 ring-current/25' : ''
              }`}
              style={{
                color: part.color,
                backgroundColor: isMatch ? `${part.color}14` : 'transparent',
              }}
            >
              {part.glyph}
            </span>
          </React.Fragment>
        );
      })}
      <span className="text-stone-300">=</span>
      <span className="font-hanzi text-xs text-stone-700">{entry.char}</span>
      <span className="text-stone-300">·</span>
      <span className="inline-flex flex-wrap items-center gap-0.5 text-[10px] text-stone-500">
        {entry.parts.map((part, idx) => (
          <React.Fragment key={`${entry.char}-n-${idx}`}>
            {idx > 0 && <span className="text-stone-300">+</span>}
            <span style={{ color: part.color }}>{getHanziPartName(part, isEn)}</span>
          </React.Fragment>
        ))}
      </span>
    </span>
  );
};

function getOrderedAnatomies(word: string, matchedChars: string[]): HanziAnatomyEntry[] {
  const all = getWordAnatomies(word);
  const matchedSet = new Set(matchedChars);
  return [...all].sort((a, b) => {
    const am = matchedSet.has(a.char) ? 0 : 1;
    const bm = matchedSet.has(b.char) ? 0 : 1;
    return am - bm;
  });
}

function getTileHanziSize(charCount: number): number {
  if (charCount <= 1) return 38;
  if (charCount === 2) return 32;
  if (charCount === 3) return 24;
  return 20;
}

function formatCompactPartGloss(raw: string): string {
  const trimmed = String(raw || '').trim();
  const phoneticParen = trimmed.match(/\(([^)]*(?:gợi âm|âm |phonetic)[^)]*)\)/i);
  if (phoneticParen) {
    const basePart = trimmed
      .slice(0, trimmed.indexOf('('))
      .split(/[,/]/)[0]
      .trim();
    const cue = phoneticParen[1].trim().replace(/^gợi âm\s+/i, 'âm ');
    if (basePart && basePart.length + cue.length + 3 <= 18) {
      return `${basePart} · ${cue}`;
    }
    return cue.length <= 18 ? cue : `${cue.slice(0, 16).trim()}…`;
  }
  const noParen = trimmed.replace(/\([^)]*\)/g, '').trim();
  const short = noParen.split(/[,/]/)[0].trim();
  if (short.length <= 18) return short;
  return `${short.slice(0, 16).trim()}…`;
}

function isRedundantAutoEtymology(text: string): boolean {
  return /^Chữ .+ ghép từ |^Chữ độc thể | combines |^Single-component /i.test(text);
}

export const RadicalFlashcardsXRay: React.FC<RadicalFlashcardsXRayProps> = ({
  radical,
  onSpeakCard,
  onSpeakWord,
  onPracticeWrite,
}) => {
  const { isEn, tr } = useI18n();
  const [allCards, setAllCards] = useState<FlashcardItem[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selectedWordKey, setSelectedWordKey] = useState<string | null>(null);
  const [focusedParts, setFocusedParts] = useState<Record<string, number | null>>({});

  // Word Vault pop-up modal state
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultSearch, setVaultSearch] = useState('');
  const [vaultSelectedKey, setVaultSelectedKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedWordKey(null);
    setFocusedParts({});
    setVaultOpen(false);
    setVaultSearch('');
    setVaultSelectedKey(null);
  }, [radical.id]);

  useEffect(() => {
    if (!vaultOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVaultOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [vaultOpen]);

  useEffect(() => {
    let cancelled = false;
    loadAllFlashcardsCached()
      .then((cards) => {
        if (!cancelled) setAllCards(cards);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const matchedCards = useMemo(() => {
    if (!allCards) return [];
    const results: Array<{ card: FlashcardItem; matchedChars: string[] }> = [];
    for (const card of allCards) {
      const matchedChars = findMatchingCharsForRadical(card.word, radical.id);
      if (matchedChars.length > 0) {
        results.push({ card, matchedChars });
      }
    }
    return results;
  }, [allCards, radical.id]);

  const displayedMatches = matchedCards.slice(0, COLLAPSED_LIMIT);
  const hasMore = matchedCards.length > COLLAPSED_LIMIT;
  const remainingCount = matchedCards.length - COLLAPSED_LIMIT;

  const filteredVaultMatches = useMemo(() => {
    const q = normalizeVietnameseText(vaultSearch.trim());
    if (!q) return matchedCards;
    return matchedCards.filter(({ card }) => {
      const haystack = normalizeVietnameseText(
        `${card.word} ${card.pinyin} ${card.meaningVi} ${card.meaningEn || ''}`
      );
      return haystack.includes(q);
    });
  }, [matchedCards, vaultSearch]);

  const selectedEntry = useMemo(() => {
    if (!selectedWordKey) return null;
    const found = matchedCards.find((m) => m.card.key === selectedWordKey);
    if (found) {
      return {
        key: found.card.key,
        word: found.card.word,
        pinyin: found.card.pinyin,
        meaning: isEn ? found.card.meaningEn || found.card.meaningVi : found.card.meaningVi,
        card: found.card,
        matchedChars: found.matchedChars,
      };
    }
    const fallbackEx = radical.examples.find((ex) => `ex-${radical.id}-${ex.word}` === selectedWordKey);
    if (fallbackEx) {
      return {
        key: `ex-${radical.id}-${fallbackEx.word}`,
        word: fallbackEx.word,
        pinyin: fallbackEx.pinyin,
        meaning: isEn ? fallbackEx.meaningEn : fallbackEx.meaningVi,
        card: buildSyntheticWriteCard({
          key: `ex-${radical.id}-${fallbackEx.word}`,
          word: fallbackEx.word,
          pinyin: fallbackEx.pinyin,
          meaningVi: fallbackEx.meaningVi,
          meaningEn: fallbackEx.meaningEn,
        }),
        matchedChars: findMatchingCharsForRadical(fallbackEx.word, radical.id),
      };
    }
    return null;
  }, [selectedWordKey, matchedCards, radical.examples, radical.id, isEn]);

  const selectedAnatomies = useMemo(() => {
    if (!selectedEntry) return [];
    return getOrderedAnatomies(selectedEntry.word, selectedEntry.matchedChars);
  }, [selectedEntry]);

  const selectedVaultItem = useMemo(() => {
    if (!vaultSelectedKey) return null;
    return matchedCards.find((m) => m.card.key === vaultSelectedKey) ?? null;
  }, [vaultSelectedKey, matchedCards]);

  const selectedVaultAnatomies = useMemo(() => {
    if (!selectedVaultItem) return [];
    return getOrderedAnatomies(selectedVaultItem.card.word, selectedVaultItem.matchedChars);
  }, [selectedVaultItem]);

  const renderAnatomyBreakdown = (
    entry: HanziAnatomyEntry,
    focusScopePrefix = '',
    compact = false
  ) => {
    const focusKey = `${focusScopePrefix}${entry.char}`;
    const activeIdx = focusedParts[focusKey] ?? null;
    const etymText = isEn ? entry.etymologyEn : entry.etymologyVi;
    return (
      <div
        key={focusKey}
        data-testid={`xray-anatomy-char-${entry.char}`}
        className={
          compact
            ? 'flex items-center gap-2.5 rounded-xl bg-[#FAF8F5] p-2'
            : 'flex items-start gap-2.5 rounded-xl bg-[#FAF8F5] p-2.5'
        }
      >
        <div className="flex shrink-0 items-center justify-center rounded-lg bg-white p-1 shadow-2xs ring-1 ring-stone-200/70">
          <MultiColorHanzi
            char={entry.char}
            size={compact ? 44 : 52}
            highlightRadicalId={radical.id}
            activePartIndex={activeIdx}
          />
        </div>

        <div className="min-w-0 flex-1">
          <p
            data-testid={`xray-combo-label-${entry.char}`}
            className="mb-1 flex flex-wrap items-center gap-1 text-[11px] leading-none font-normal text-stone-400"
          >
            {entry.parts.length === 1 && <span>{tr('Bộ:', 'Base:')}</span>}
            {entry.parts.map((part, pIdx) => (
              <React.Fragment key={`${focusKey}-nm-${pIdx}`}>
                {pIdx > 0 && <span className="text-stone-300">+</span>}
                <span className="font-medium" style={{ color: part.color }}>
                  {getHanziPartName(part, isEn)}
                </span>
              </React.Fragment>
            ))}
          </p>

          <div className="flex flex-wrap items-center gap-1">
            {entry.parts.map((part, pIdx) => {
              const isFocused = activeIdx === pIdx;
              const isCurrentRadical = part.radicalId === radical.id;
              return (
                <React.Fragment key={`${focusKey}-p-${pIdx}`}>
                  {pIdx > 0 && <span className="text-[11px] text-stone-300">+</span>}
                  <button
                    type="button"
                    data-testid={`xray-part-btn-${entry.char}-${pIdx}`}
                    onClick={() =>
                      setFocusedParts((prev) => ({
                        ...prev,
                        [focusKey]: prev[focusKey] === pIdx ? null : pIdx,
                      }))
                    }
                    onMouseEnter={() =>
                      setFocusedParts((prev) => ({ ...prev, [focusKey]: pIdx }))
                    }
                    onMouseLeave={() =>
                      setFocusedParts((prev) => ({ ...prev, [focusKey]: null }))
                    }
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] leading-tight font-normal transition-all ${
                      isFocused || isCurrentRadical
                        ? 'bg-white shadow-2xs'
                        : 'border-stone-200/80 bg-white/80 hover:bg-white'
                    }`}
                    style={{
                      borderColor: isFocused || isCurrentRadical ? part.color : undefined,
                    }}
                  >
                    <span
                      className={`font-hanzi text-[13px] leading-none ${
                        part.isVariantForm || isCurrentRadical ? 'font-medium' : 'font-normal'
                      }`}
                      style={{ color: part.color }}
                    >
                      {part.glyph}
                    </span>
                    <span className="text-[11px] text-stone-600">
                      {formatCompactPartGloss(isEn ? part.meaningEn : part.meaningVi)}
                    </span>
                    {part.isVariantForm && part.baseForm && part.baseForm !== part.glyph && (
                      <span className="text-[10px] text-stone-400">({part.baseForm})</span>
                    )}
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          {!compact && etymText && !isRedundantAutoEtymology(etymText) && (
            <p className="mt-1.5 text-[11px] leading-snug font-normal text-stone-500">
              {etymText}
            </p>
          )}
        </div>
      </div>
    );
  };

  const renderInspectorBar = (opts: {
    word: string;
    pinyin: string;
    meaning: string;
    card: FlashcardItem;
    anatomies: HanziAnatomyEntry[];
    onClose: () => void;
    focusScopePrefix?: string;
    compact?: boolean;
  }) => (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2">
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5 truncate">
          <span className="font-hanzi shrink-0 text-lg font-normal text-stone-900">
            {opts.word}
          </span>
          <span className="shrink-0 text-xs font-normal text-stone-500">{opts.pinyin}</span>
          <span className="truncate text-xs font-normal text-stone-500">· {opts.meaning}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onSpeakWord(opts.word)}
            aria-label={tr('Nghe', 'Listen')}
            title={tr('Nghe', 'Listen')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-stone-200 text-stone-600 transition-colors hover:bg-stone-50"
          >
            <Volume2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onPracticeWrite(opts.card)}
            className="inline-flex h-7 items-center gap-1 rounded-full bg-red-800 px-2.5 text-[11px] font-normal text-white transition-colors hover:bg-red-900"
          >
            <PenTool className="h-3 w-3" />
            <span>{tr('Tập viết', 'Write')}</span>
          </button>
          <button
            type="button"
            onClick={opts.onClose}
            aria-label={tr('Đóng giải thích', 'Close breakdown')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {opts.anatomies.length > 0 ? (
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            opts.compact ? 'mt-2 gap-1.5' : 'mt-2.5 gap-2'
          }`}
        >
          {opts.anatomies.map((entry) =>
            renderAnatomyBreakdown(entry, opts.focusScopePrefix || '', Boolean(opts.compact))
          )}
        </div>
      ) : (
        <p className="mt-2 text-xs font-normal text-stone-500">
          {tr(
            `Chữ chứa bộ ${radical.char} (${radical.sinoVi}): ${isEn ? radical.meaningEn : radical.meaningVi}.`,
            `Contains radical ${radical.char} (${isEn ? radical.meaningEn : radical.meaningVi}).`
          )}
        </p>
      )}
    </>
  );

  const renderInlinePreviewCard = ({
    card,
    matchedChars,
  }: {
    card: FlashcardItem;
    matchedChars: string[];
  }) => {
    const matchedSet = new Set(matchedChars);
    const anatomies = getWordAnatomies(card.word);
    const primaryAnatomy =
      anatomies.find((a) => matchedSet.has(a.char)) ?? anatomies[0] ?? null;
    const isSelected = selectedWordKey === card.key;

    return (
      <div
        key={card.key}
        data-testid={`xray-card-${card.key}`}
        className={`flex items-center justify-between gap-2 rounded-2xl border bg-white px-3.5 py-2.5 transition-colors ${
          isSelected
            ? 'border-stone-400 shadow-xs'
            : 'border-transparent shadow-[0_1px_2px_rgba(28,25,23,0.04)] hover:border-stone-200'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSpeakCard(card);
            setSelectedWordKey((prev) => (prev === card.key ? null : card.key));
          }}
          title={tr('Bấm để nghe & xem ghép bộ thủ', 'Tap to hear & inspect components')}
          className="min-w-0 flex-1 text-left"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-0.5">
              {Array.from(card.word).map((ch, idx) => {
                const hasAnatomy = Boolean(getHanziAnatomy(ch));
                const isMatchedChar = matchedSet.has(ch);
                return hasAnatomy ? (
                  <span
                    key={`${ch}-${idx}`}
                    className={`inline-flex items-center justify-center rounded-md ${
                      isMatchedChar ? 'bg-stone-50 ring-1 ring-stone-200/80' : ''
                    }`}
                  >
                    <MultiColorHanzi char={ch} size={28} highlightRadicalId={radical.id} />
                  </span>
                ) : (
                  <span
                    key={`${ch}-${idx}`}
                    className={`font-hanzi text-xl font-normal text-stone-900 ${
                      isMatchedChar ? 'rounded bg-red-100/80 px-0.5 text-red-800' : ''
                    }`}
                  >
                    {ch}
                  </span>
                );
              })}
            </span>
            <span className="text-xs font-normal text-stone-500">{card.pinyin}</span>
          </div>

          {primaryAnatomy && (
            <div className="mt-1">
              <InlineFormulaBar entry={primaryAnatomy} highlightRadicalId={radical.id} />
            </div>
          )}

          <p className="mt-0.5 truncate text-xs font-normal text-stone-500">
            {isEn ? card.meaningEn || card.meaningVi : card.meaningVi}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onPracticeWrite(card)}
          aria-label={tr(`Luyện viết ${card.word}`, `Write ${card.word}`)}
          title={tr('Luyện viết', 'Write')}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-red-50 hover:text-red-800"
        >
          <PenTool className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  return (
    <section data-testid="radical-xray-section" className="px-0.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h3 className="font-display text-sm font-medium text-stone-800">
            {tr('Từ có bộ', 'Words with')}{' '}
            <span className="font-hanzi text-base text-red-800">{radical.char}</span>
          </h3>
          {allCards && (
            <span data-testid="radical-xray-count" className="text-xs font-normal text-stone-400">
              {matchedCards.length} {tr('từ', 'words')}
            </span>
          )}
        </div>

        {hasMore && (
          <button
            type="button"
            data-testid="xray-open-vault-btn"
            onClick={() => setVaultOpen(true)}
            className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-normal text-stone-600 shadow-2xs ring-1 ring-stone-200/80 transition-colors hover:bg-stone-50 hover:text-stone-900"
          >
            <span>
              {tr(`Xem thêm (${remainingCount})`, `View all (${matchedCards.length})`)}
            </span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Interactive Hanzi Anatomy Inspector when an inline preview card is tapped */}
      {selectedEntry && (
        <div
          data-testid="xray-anatomy-panel"
          className="animate-fade-in mt-3 rounded-2xl border border-stone-200/90 bg-white p-4 shadow-[0_2px_8px_rgba(28,25,23,0.05)]"
        >
          {renderInspectorBar({
            word: selectedEntry.word,
            pinyin: selectedEntry.pinyin,
            meaning: selectedEntry.meaning,
            card: selectedEntry.card,
            anatomies: selectedAnatomies,
            onClose: () => setSelectedWordKey(null),
          })}
        </div>
      )}

      {!allCards && !loadFailed ? (
        <div className="flex items-center justify-center gap-2 py-5 text-xs font-normal text-stone-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-stone-400" />
          <span>{tr('Đang tìm từ vựng...', 'Loading words...')}</span>
        </div>
      ) : displayedMatches.length > 0 ? (
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {displayedMatches.map(renderInlinePreviewCard)}
        </div>
      ) : (
        /* Curated examples fallback */
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {radical.examples.map((ex) => {
            const syntheticKey = `ex-${radical.id}-${ex.word}`;
            const synthetic = buildSyntheticWriteCard({
              key: syntheticKey,
              word: ex.word,
              pinyin: ex.pinyin,
              meaningVi: ex.meaningVi,
              meaningEn: ex.meaningEn,
            });
            const anatomies = getWordAnatomies(ex.word);
            const primaryAnatomy = anatomies[0] ?? null;
            return (
              <div
                key={ex.word}
                className="flex items-center justify-between gap-2 rounded-2xl border border-transparent bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] hover:border-stone-200"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSpeakWord(ex.word);
                    setSelectedWordKey((prev) => (prev === syntheticKey ? null : syntheticKey));
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-0.5">
                      {Array.from(ex.word).map((ch, idx) =>
                        getHanziAnatomy(ch) ? (
                          <MultiColorHanzi
                            key={`${ch}-${idx}`}
                            char={ch}
                            size={28}
                            highlightRadicalId={radical.id}
                          />
                        ) : (
                          <span key={`${ch}-${idx}`} className="font-hanzi text-xl font-normal text-stone-900">
                            {ch}
                          </span>
                        )
                      )}
                    </span>
                    <span className="text-xs font-normal text-stone-500">{ex.pinyin}</span>
                  </div>
                  {primaryAnatomy && (
                    <div className="mt-1">
                      <InlineFormulaBar entry={primaryAnatomy} highlightRadicalId={radical.id} />
                    </div>
                  )}
                  <p className="mt-0.5 truncate text-xs font-normal text-stone-500">
                    {isEn ? ex.meaningEn : ex.meaningVi}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onPracticeWrite(synthetic)}
                  aria-label={tr(`Luyện viết ${ex.word}`, `Write ${ex.word}`)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-red-50 hover:text-red-800"
                >
                  <PenTool className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Word Vault Pop-up Modal ("Kho từ có bộ X") — Compact Square Tile Grid */}
      {vaultOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setVaultOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="xray-vault-title"
            data-testid="xray-vault-modal"
            className="flex h-[96dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-stone-200/80 bg-[#FAF8F4] shadow-xl sm:h-[90vh] sm:rounded-3xl"
          >
            {/* Sticky Vault Header */}
            <div className="flex items-center justify-between gap-2 border-b border-stone-200/70 bg-white/85 px-4 py-2.5 backdrop-blur-xs sm:px-5">
              <div className="flex min-w-0 items-baseline gap-2">
                <h3
                  id="xray-vault-title"
                  className="truncate text-[15px] font-medium text-stone-900 sm:text-base"
                >
                  {tr('Kho từ ghép bộ', 'Common words with')}{' '}
                  <span className="font-hanzi text-lg text-red-800">{radical.char}</span>
                </h3>
                <span className="shrink-0 text-xs font-normal text-stone-400">
                  {filteredVaultMatches.length === matchedCards.length
                    ? `${matchedCards.length} ${tr('từ', 'words')}`
                    : `${filteredVaultMatches.length}/${matchedCards.length}`}
                </span>
              </div>

              <button
                type="button"
                data-testid="xray-vault-close-btn"
                aria-label={tr('Đóng kho từ', 'Close word vault')}
                onClick={() => setVaultOpen(false)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-stone-200/70 hover:text-stone-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Sticky Search & Level Filter Bar */}
            <div className="space-y-1.5 border-b border-stone-200/60 bg-[#FAF8F4] px-3.5 py-2 sm:px-5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={vaultSearch}
                  data-testid="xray-vault-search"
                  onChange={(e) => setVaultSearch(e.target.value)}
                  placeholder={tr(
                    `Tìm trong ${matchedCards.length} từ...`,
                    `Search ${matchedCards.length} words...`
                  )}
                  className="w-full rounded-full border border-transparent bg-stone-200/55 py-1.5 pr-8 pl-8 text-xs font-normal text-stone-800 placeholder:text-stone-400 focus:border-stone-300 focus:bg-white focus:outline-none"
                />
                {vaultSearch && (
                  <button
                    type="button"
                    onClick={() => setVaultSearch('')}
                    aria-label={tr('Xóa tìm kiếm', 'Clear search')}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Pinned Interactive Inspector inside Vault when any Square Tile is tapped */}
            {selectedVaultItem && (
              <div
                data-testid={`xray-vault-anatomy-${selectedVaultItem.card.key}`}
                className="max-h-[44%] shrink-0 overflow-y-auto border-b border-stone-200/80 bg-white px-3 py-2 shadow-2xs sm:px-5"
              >
                {renderInspectorBar({
                  word: selectedVaultItem.card.word,
                  pinyin: selectedVaultItem.card.pinyin,
                  meaning: isEn
                    ? selectedVaultItem.card.meaningEn || selectedVaultItem.card.meaningVi
                    : selectedVaultItem.card.meaningVi,
                  card: selectedVaultItem.card,
                  anatomies: selectedVaultAnatomies,
                  onClose: () => setVaultSelectedKey(null),
                  focusScopePrefix: 'vault-',
                  compact: true,
                })}
              </div>
            )}

            {/* Scrollable Compact Square-Tile Vault Grid */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-2.5 sm:p-4">
              {filteredVaultMatches.length === 0 ? (
                <p className="py-10 text-center text-xs font-normal text-stone-400">
                  {tr('Không có từ nào khớp từ khóa này.', 'No matching words in this vault.')}
                </p>
              ) : (
                <div
                  data-testid="xray-vault-grid"
                  className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2"
                >
                  {filteredVaultMatches.map(({ card }) => {
                    const chars = Array.from(card.word);
                    const hanziSize = getTileHanziSize(chars.length);
                    const isSelected = vaultSelectedKey === card.key;
                    const shortMeaning = isEn
                      ? card.meaningEn || card.meaningVi
                      : card.meaningVi;

                    return (
                      <div
                        key={card.key}
                        data-testid={`xray-vault-card-${card.key}`}
                        className={`relative aspect-square rounded-2xl border bg-white transition-all active:scale-[0.97] ${
                          isSelected
                            ? 'border-red-600/80 shadow-xs ring-1 ring-red-200'
                            : 'border-stone-200/60 shadow-[0_1px_2px_rgba(28,25,23,0.04)] hover:border-stone-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSpeakCard(card);
                            setVaultSelectedKey((prev) =>
                              prev === card.key ? null : card.key
                            );
                          }}
                          title={tr(
                            `${card.word} · ${card.pinyin} — ${shortMeaning}`,
                            `${card.word} · ${card.pinyin} — ${shortMeaning}`
                          )}
                          className="flex h-full w-full flex-col items-center justify-center p-2 text-center"
                        >
                          <span className="inline-flex max-w-full items-center justify-center gap-0.5">
                            {chars.map((ch, idx) =>
                              getHanziAnatomy(ch) ? (
                                <MultiColorHanzi
                                  key={`${ch}-${idx}`}
                                  char={ch}
                                  size={hanziSize}
                                  highlightRadicalId={radical.id}
                                />
                              ) : (
                                <span
                                  key={`${ch}-${idx}`}
                                  style={{ fontSize: `${hanziSize}px` }}
                                  className="font-hanzi leading-none font-normal text-stone-900"
                                >
                                  {ch}
                                </span>
                              )
                            )}
                          </span>
                          <span className="mt-1.5 w-full truncate text-[10px] leading-tight font-normal text-stone-400">
                            {card.pinyin}
                          </span>
                          <span className="mt-0.5 w-full truncate text-[11px] leading-tight font-normal text-stone-700">
                            {shortMeaning}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

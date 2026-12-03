import React, { useEffect, useMemo, useState } from 'react';
import { Search, Volume2, X } from 'lucide-react';
import { useI18n } from '@/i18n';
import type { FlashcardItem } from '../data/types';
import { resolveFlashcardAssetBase } from '../services/flashcardsAudio';
import type { CardProgress } from '../services/flashcardsSrs';
import { isCardMastered } from '../services/flashcardsSrs';

interface FlashcardListDrawerProps {
  open: boolean;
  cards: FlashcardItem[];
  activeCardKey?: string;
  progressMap: Record<string, CardProgress>;
  onClose: () => void;
  onSelectCard: (cardKey: string) => void;
}

export const FlashcardListDrawer: React.FC<FlashcardListDrawerProps> = ({
  open,
  cards,
  activeCardKey,
  progressMap,
  onClose,
  onSelectCard,
}) => {
  const { isEn, tr } = useI18n();
  const [query, setQuery] = useState('');
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const assetBase = resolveFlashcardAssetBase();

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.word.toLowerCase().includes(q) ||
        c.pinyin.toLowerCase().includes(q) ||
        c.meaningVi.toLowerCase().includes(q) ||
        c.meaningEn.toLowerCase().includes(q)
    );
  }, [cards, query]);

  if (!open) return null;

  return (
    <div
      data-testid="flashcard-list-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Danh sách thẻ từ vựng', 'Vocabulary card list')}
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-sm flex-col border-l border-stone-200 bg-[#FAF8F5] shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-stone-900">
              {tr('Danh sách thẻ', 'Vocabulary List')}
            </h2>
            <p className="text-[11px] font-medium text-stone-500">
              {tr(`${cards.length} từ vựng`, `${cards.length} cards`)}
            </p>
          </div>
          <button
            type="button"
            data-testid="list-drawer-close-btn"
            onClick={onClose}
            aria-label={tr('Đóng danh sách', 'Close list')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="border-b border-stone-200 bg-white/80 px-3 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('Tìm chữ Hán, pinyin hoặc nghĩa...', 'Search Hanzi, pinyin or meaning...')}
              className="h-9 w-full rounded-xl border border-stone-200 bg-white pr-3 pl-8 text-xs font-medium text-stone-900 placeholder:text-stone-400 focus:border-red-800 focus:outline-none"
            />
          </div>
        </div>

        {/* Card Items */}
        <div className="flex-1 overflow-y-auto p-2.5">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-xs font-medium text-stone-500">
              {tr('Không tìm thấy từ phù hợp.', 'No matching cards found.')}
            </p>
          ) : (
            <div className="space-y-1.5">
              {filtered.map((card) => {
                const progress = progressMap[card.key];
                const mastered = isCardMastered(progress);
                const needsRelearn = Boolean(progress?.needsRelearn);
                const isSelected = card.key === activeCardKey;
                return (
                  <button
                    key={card.key}
                    type="button"
                    data-testid={`drawer-card-${card.key}`}
                    onClick={() => {
                      onSelectCard(card.key);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-2xl border px-3 py-2 text-left transition-all ${
                      isSelected
                        ? 'border-red-800 bg-red-50/70'
                        : 'border-stone-200/80 bg-white hover:border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    {!card.preferTextCard && card.thumbImg && !failedThumbs[card.key] && (
                      <img
                        src={`${assetBase}/${card.thumbImg.replace(/^\/+/, '')}`}
                        loading="lazy"
                        alt=""
                        onError={() =>
                          setFailedThumbs((prev) => ({ ...prev, [card.key]: true }))
                        }
                        className="h-12 w-9 shrink-0 rounded-lg border border-stone-200 bg-white object-contain"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-base font-semibold text-stone-900">
                          {card.word}
                        </span>
                        <span className="text-xs font-semibold text-red-800">
                          {card.pinyin}
                        </span>
                      </div>
                      <p className="truncate text-xs text-stone-600">
                        {isEn ? card.meaningEn || card.meaningVi : card.meaningVi}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!card.audioApproved && (
                        <Volume2 className="h-3 w-3 text-amber-600" aria-hidden="true" />
                      )}
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          needsRelearn
                            ? 'bg-amber-500'
                            : mastered
                              ? 'bg-emerald-500'
                              : 'bg-stone-300'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

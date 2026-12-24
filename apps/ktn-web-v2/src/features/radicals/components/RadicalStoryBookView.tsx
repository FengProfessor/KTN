import React, { useEffect, useMemo, useState } from 'react';
import { Printer, Search } from 'lucide-react';
import {
  HANZI_STORY_CARDS,
  STORY_MASCOT_META,
  type HanziStoryCard,
  type StoryMascotId,
} from '../data/hanziStoryCards';
import { HanziStoryRowCard } from './HanziStoryRowCard';
import './RadicalStoryBookView.print.css';

export type StoryFilterId =
  | 'all'
  | 'compound'
  | 'family_thanh'
  | 'family_bao'
  | 'family_ba'
  | 'family_ma'
  | 'family_kha'
  | 'family_phuong'
  | 'family_moi'
  | 'family_body_food';

export interface StoryFilterChipDef {
  id: StoryFilterId;
  label: string;
  glyph?: string;
  predicate: (card: HanziStoryCard) => boolean;
}

const PAGE_STEP = 18;

/** Accent-insensitive normalization (zero RegExp lookbehinds) */
export function normalizeForSearch(input: string): string {
  return (input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function isCompoundMeaningCard(card: HanziStoryCard): boolean {
  const k = (card.kind ?? '').toLowerCase();
  return k === 'compound_meaning' || k === 'huiyi' || k === 'ideogram' || k === 'meaning';
}

function hasPartGlyph(card: HanziStoryCard, glyphs: string[]): boolean {
  return card.parts.some((p) => glyphs.includes(p.glyph)) || glyphs.includes(card.char);
}

export const STORY_FILTER_CHIPS: StoryFilterChipDef[] = [
  {
    id: 'all',
    label: 'Tất cả',
    predicate: () => true,
  },
  {
    id: 'compound',
    label: 'Ghép nghĩa',
    predicate: isCompoundMeaningCard,
  },
  {
    id: 'family_thanh',
    label: 'Họ Thanh',
    glyph: '青',
    predicate: (c) => c.mascotId === 'be_thanh' || hasPartGlyph(c, ['青']),
  },
  {
    id: 'family_bao',
    label: 'Họ Bao',
    glyph: '包',
    predicate: (c) => c.mascotId === 'banh_bao' || hasPartGlyph(c, ['包']),
  },
  {
    id: 'family_ba',
    label: 'Họ Ba',
    glyph: '巴',
    predicate: (c) => c.mascotId === 'ong_ba' || hasPartGlyph(c, ['巴']),
  },
  {
    id: 'family_ma',
    label: 'Họ Mã',
    glyph: '马',
    predicate: (c) => c.mascotId === 'ngua_ma' || hasPartGlyph(c, ['马', '馬']),
  },
  {
    id: 'family_kha',
    label: 'Họ Khả',
    glyph: '可',
    predicate: (c) => c.mascotId === 'anh_kha' || hasPartGlyph(c, ['可']),
  },
  {
    id: 'family_phuong',
    label: 'Họ Phương',
    glyph: '方',
    predicate: (c) => c.mascotId === 'ban_phuong' || hasPartGlyph(c, ['方']),
  },
  {
    id: 'family_moi',
    label: 'Họ Mỗi · Giao',
    glyph: '每/交',
    predicate: (c) => c.mascotId === 'co_moi' || hasPartGlyph(c, ['每', '交']),
  },
  {
    id: 'family_body_food',
    label: 'Cơ thể & Bữa ăn',
    glyph: '⺼/饣',
    predicate: (c) =>
      c.stageId === 'dining_table' ||
      c.stageId === 'body_health' ||
      hasPartGlyph(c, ['⺼', '月', '肉', '饣', '食', '口']),
  },
];

/** Chunk cards into pages of `size` (3 cards per B5 page) */
export function chunkCardsForPrint<T>(items: T[], size = 3): T[][] {
  if (size <= 0) return [items];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

export interface RadicalStoryBookViewProps {
  /** Override dataset for testing */
  cards?: HanziStoryCard[];
  onSpeak?: (card: HanziStoryCard) => void;
  onWrite?: (card: HanziStoryCard) => void;
  className?: string;
}

export const RadicalStoryBookView: React.FC<RadicalStoryBookViewProps> = ({
  cards = HANZI_STORY_CARDS,
  onSpeak,
  onWrite,
  className = '',
}) => {
  const [activeFilter, setActiveFilter] = useState<StoryFilterId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  // Off by default for kids 5–8yo; 1-tap toggle on for older students / adults
  const [showHanViet, setShowHanViet] = useState(false);
  // Keep initial mobile DOM lightweight (18 cards), expand full set on demand or before printing
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [activeFilter, searchQuery]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const expandAll = () => setVisibleCount(cards.length);
    window.addEventListener('beforeprint', expandAll);
    return () => window.removeEventListener('beforeprint', expandAll);
  }, [cards.length]);

  const chipCounts = useMemo(() => {
    const counts: Record<StoryFilterId, number> = {} as Record<StoryFilterId, number>;
    for (const chip of STORY_FILTER_CHIPS) {
      counts[chip.id] = cards.filter(chip.predicate).length;
    }
    return counts;
  }, [cards]);

  const filteredCards = useMemo(() => {
    const chip = STORY_FILTER_CHIPS.find((c) => c.id === activeFilter) ?? STORY_FILTER_CHIPS[0];
    const normQ = normalizeForSearch(searchQuery);

    return cards.filter((card) => {
      if (!chip.predicate(card)) return false;
      if (!normQ) return true;

      const haystack = [
        card.char,
        card.pinyin,
        card.hanViet,
        card.targetMeaningVi,
        card.targetMeaningEn,
        card.storyVi,
        card.boldKeywordVi,
        card.levelTag,
        STORY_MASCOT_META?.[card.mascotId as StoryMascotId]?.nameVi ?? '',
        ...card.parts.flatMap((p) => [p.glyph, p.labelVi, p.labelEn]),
      ].join(' ');

      return normalizeForSearch(haystack).includes(normQ);
    });
  }, [cards, activeFilter, searchQuery]);

  const visibleCards = useMemo(
    () => filteredCards.slice(0, visibleCount),
    [filteredCards, visibleCount]
  );

  const printPages = useMemo(() => chunkCardsForPrint(visibleCards, 3), [visibleCards]);
  const totalB5Pages = Math.ceil(filteredCards.length / 3);
  const remainingCount = Math.max(0, filteredCards.length - visibleCards.length);

  const handlePrint = () => {
    setVisibleCount(filteredCards.length);
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <section
      data-testid="radical-story-book-view"
      className={`ktn-story-book-root w-full min-w-0 space-y-4 ${className}`}
    >
      {/* Toolbar: Search + Hán-Việt toggle + B5 Print button */}
      <div className="ktn-print-hide flex flex-col gap-3 rounded-2xl border border-[#E5D096] bg-[#FAF8F5] p-3.5 sm:p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#4A2E1B] sm:text-xl">
              Sách Tranh Chiết Tự · Khổng Tử Nhí
            </h2>
            <p className="text-xs text-[#7C5B32]">
              Học {cards.length} chữ Hán nền tảng qua câu chuyện nhỏ và tranh minh họa dễ nhớ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Hán-Việt toggle (off by default for 5-8yo) */}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E5D096] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2E1B] shadow-sm hover:bg-[#EFE6CE]">
              <input
                type="checkbox"
                data-testid="toggle-hanviet"
                checked={showHanViet}
                onChange={(e) => setShowHanViet(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#991B1B]"
              />
              <span>Hiện âm Hán-Việt</span>
            </label>

            {/* B5 Print button */}
            <button
              type="button"
              data-testid="btn-print-b5-book"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#991B1B]/30 bg-[#991B1B] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#7F1D1D]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>In sách B5 (3 chữ/trang)</span>
            </button>
          </div>
        </div>

        {/* Accent-insensitive search (16px mobile floor prevents iOS Safari auto-zoom) */}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9A8466]" />
          <input
            type="search"
            data-testid="story-book-search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm chữ Hán, pinyin hoặc nghĩa (ví dụ: nghỉ, sáng, rừng, trà)..."
            aria-label="Tìm kiếm truyện chiết tự"
            className="w-full rounded-xl border border-[#E5D096] bg-white py-2 pr-3.5 pl-9 text-base text-[#4A2E1B] placeholder:text-[#9A8466] focus:border-[#C9A84C] focus:outline-none focus:ring-2 focus:ring-[#EFE6CE] sm:text-sm"
          />
        </div>

        {/* Filter chips */}
        <div
          role="tablist"
          aria-label="Lọc theo nhóm truyện"
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
        >
          {STORY_FILTER_CHIPS.map((chip) => {
            const isActive = activeFilter === chip.id;
            const count = chipCounts[chip.id] ?? 0;
            return (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`story-filter-${chip.id}`}
                onClick={() => setActiveFilter(chip.id)}
                className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-[#991B1B] bg-[#991B1B] text-white shadow-sm'
                    : 'border-[#E5D096] bg-white text-[#5C4028] hover:bg-[#EFE6CE]'
                }`}
              >
                <span>{chip.label}</span>
                {chip.glyph && (
                  <span
                    className={`font-serif text-[12px] ${
                      isActive ? 'text-[#FDE68A]' : 'text-[#991B1B]'
                    }`}
                  >
                    {chip.glyph}
                  </span>
                )}
                <span
                  className={`text-[10px] ${
                    isActive ? 'text-white/85' : 'text-[#9A7B4F]'
                  }`}
                >
                  ({count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Screen count bar */}
      <div className="ktn-print-hide flex items-center justify-between px-1 text-xs font-medium text-[#7C5B32]">
        <span data-testid="story-book-result-count">
          Hiển thị <strong>{filteredCards.length}</strong> / {cards.length} chữ
          {filteredCards.length > 0 && ` · ${totalB5Pages} trang B5`}
        </span>
        {(activeFilter !== 'all' || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              setActiveFilter('all');
              setSearchQuery('');
            }}
            className="text-[#991B1B] underline-offset-2 hover:underline"
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      {/* Empty state */}
      {filteredCards.length === 0 ? (
        <div
          data-testid="story-book-empty"
          className="rounded-2xl border border-dashed border-[#E5D096] bg-[#FAF8F5] py-12 text-center text-sm text-[#7C5B32]"
        >
          Chưa tìm thấy câu chuyện phù hợp. Bạn thử đổi từ khóa hoặc chọn nhóm khác nhé!
        </div>
      ) : (
        <>
          {/* Paginated B5 layout: stacks smoothly on screen, breaks cleanly every 3 cards in print */}
          <div className="ktn-print-pages space-y-3 sm:space-y-4">
            {printPages.map((pageCards, pageIdx) => (
              <div
                key={`b5-page-${pageIdx}`}
                data-testid={`story-b5-page-${pageIdx + 1}`}
                className="ktn-b5-page space-y-3"
              >
                {/* Print-only Little Kongzi book header */}
                <div className="hidden items-center justify-between border-b border-[#E5D096] pb-2 print:flex">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-widest text-[#991B1B]">
                      Học Viện Khổng Tử Nhí · Sách Tranh Chiết Tự Hán Ngữ
                    </div>
                    <div className="text-[9.5px] text-[#7C5B32]">
                      {STORY_FILTER_CHIPS.find((c) => c.id === activeFilter)?.label ?? 'Tất cả'}
                      {showHanViet ? ' · Có âm Hán-Việt' : ' · Bản thiếu nhi'}
                    </div>
                  </div>
                  <div className="text-[10px] font-semibold text-[#5C4028]">
                    Trang {pageIdx + 1} / {totalB5Pages}
                  </div>
                </div>

                {pageCards.map((card) => (
                  <HanziStoryRowCard
                    key={card.id}
                    card={card}
                    mode="row"
                    showHanViet={showHanViet}
                    onSpeak={onSpeak}
                    onWrite={onWrite}
                  />
                ))}

                {/* Print-only high-contrast footer */}
                <div className="mt-auto hidden items-center justify-between border-t border-[#E5D096]/70 pt-1.5 text-[9.5px] font-medium text-[#7C5B32] print:flex">
                  <span>Học Viện Khổng Tử Nhí · Tập 1 ({cards.length} Chữ Hán Nền Tảng)</span>
                  <span>B5 · 3 chữ/trang</span>
                </div>
              </div>
            ))}
          </div>

          {remainingCount > 0 && (
            <div className="ktn-print-hide flex justify-center pt-1">
              <button
                type="button"
                data-testid="story-book-load-more"
                onClick={() => setVisibleCount((prev) => prev + PAGE_STEP)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#E5D096] bg-[#FAF8F5] px-5 py-2 text-xs font-bold text-[#4A2E1B] shadow-xs transition-colors hover:bg-[#EFE6CE]"
              >
                <span>Xem thêm (+{Math.min(PAGE_STEP, remainingCount)} chữ · còn {remainingCount})</span>
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default RadicalStoryBookView;

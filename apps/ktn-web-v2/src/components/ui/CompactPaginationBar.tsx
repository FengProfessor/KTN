import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '@/i18n';

export function buildPaginationTokens(
  currentPage: number,
  totalPages: number
): Array<number | 'ellipsis-left' | 'ellipsis-right'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const safe = Math.min(Math.max(1, currentPage), totalPages);
  if (safe <= 4) {
    return [1, 2, 3, 4, 5, 'ellipsis-right', totalPages];
  }
  if (safe >= totalPages - 3) {
    return [
      1,
      'ellipsis-left',
      totalPages - 4,
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    ];
  }
  return [1, 'ellipsis-left', safe - 1, safe, safe + 1, 'ellipsis-right', totalPages];
}

export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number
): {
  slice: T[];
  safePage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
} {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const offset = (safePage - 1) * safeSize;
  const slice = items.slice(offset, offset + safeSize);
  const startIndex = items.length === 0 ? 0 : offset + 1;
  const endIndex = Math.min(items.length, offset + slice.length);
  return { slice, safePage, totalPages, startIndex, endIndex };
}

export interface CompactPaginationBarProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  testIdPrefix: string;
  unitVi?: string;
  unitEn?: string;
  compact?: boolean;
  className?: string;
}

export const CompactPaginationBar: React.FC<CompactPaginationBarProps> = ({
  page,
  pageSize,
  totalItems,
  onPageChange,
  testIdPrefix,
  unitVi = 'dòng',
  unitEn = 'rows',
  compact = false,
  className = '',
}) => {
  const { tr } = useI18n();
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const offset = (safePage - 1) * safeSize;
  const startIndex = totalItems === 0 ? 0 : offset + 1;
  const endIndex = Math.min(totalItems, offset + safeSize);

  if (totalItems <= safeSize || totalPages <= 1) {
    return null;
  }

  const tokens = buildPaginationTokens(safePage, totalPages);
  const btnSizeClass = compact
    ? 'min-h-[32px] min-w-[32px] px-1.5 text-[11px] sm:h-6 sm:min-h-0 sm:min-w-[24px]'
    : 'min-h-[34px] min-w-[34px] px-2 text-xs sm:h-7 sm:min-h-0 sm:min-w-[28px]';

  return (
    <nav
      aria-label={tr('Phân trang danh sách', 'List pagination')}
      data-testid={testIdPrefix}
      className={`flex flex-wrap items-center justify-between gap-2 ${className}`}
    >
      <span
        data-testid={`${testIdPrefix}-summary`}
        className="text-[11px] font-semibold text-stone-500"
      >
        {tr(
          `${startIndex}–${endIndex} / ${totalItems} ${unitVi}`,
          `${startIndex}–${endIndex} of ${totalItems} ${unitEn}`
        )}
      </span>

      <div className="inline-flex items-center gap-1">
        <button
          type="button"
          data-testid={`${testIdPrefix}-prev`}
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          aria-label={tr('Trang trước', 'Previous page')}
          className={`inline-flex items-center justify-center rounded-lg border border-stone-200 bg-white font-bold text-stone-600 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 ${btnSizeClass}`}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        {tokens.map((tok) => {
          if (tok === 'ellipsis-left' || tok === 'ellipsis-right') {
            return (
              <span
                key={tok}
                aria-hidden="true"
                className="px-1 text-xs font-bold text-stone-400 select-none"
              >
                …
              </span>
            );
          }
          const isCurrent = tok === safePage;
          return (
            <button
              key={tok}
              type="button"
              data-testid={`${testIdPrefix}-page-${tok}`}
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => {
                if (!isCurrent) onPageChange(tok);
              }}
              className={`inline-flex items-center justify-center rounded-lg border transition-colors ${btnSizeClass} ${
                isCurrent
                  ? 'border-[#991B1B] bg-[#991B1B] font-extrabold text-white shadow-2xs'
                  : 'border-stone-200 bg-white font-bold text-stone-700 hover:border-stone-300 hover:bg-stone-100'
              }`}
            >
              {tok}
            </button>
          );
        })}

        <button
          type="button"
          data-testid={`${testIdPrefix}-next`}
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          aria-label={tr('Trang sau', 'Next page')}
          className={`inline-flex items-center justify-center rounded-lg border border-stone-200 bg-white font-bold text-stone-600 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 ${btnSizeClass}`}
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </nav>
  );
};

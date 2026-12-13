import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useI18n } from '@/i18n';

export interface CalendarDatePickerProps {
  value: string;
  onChange: (nextYmd: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  testId?: string;
  ariaLabel?: string;
  className?: string;
  accent?: 'default' | 'amber' | 'blue';
  onOpenChange?: (open: boolean) => void;
}

export function formatYmdToVnDisplay(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function getVnTodayYmd(): string {
  const vnNow = new Date(Date.now() + 7 * 3600 * 1000);
  const y = vnNow.getUTCFullYear();
  const m = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnNow.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYmdParts(ymd: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  if (month < 0 || month > 11) return null;
  return { year, month };
}

function buildMonthGridCells(year: number, monthIndex: number): Array<{
  ymd: string;
  day: number;
  inCurrentMonth: boolean;
}> {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const jsDow = firstDay.getUTCDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const mondayOffset = (jsDow + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = mondayOffset + daysInMonth <= 35 ? 35 : 42;
  const startUtcMs = Date.UTC(year, monthIndex, 1 - mondayOffset);
  const cells: Array<{ ymd: string; day: number; inCurrentMonth: boolean }> = [];
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(startUtcMs + i * 86400_000);
    const cy = dt.getUTCFullYear();
    const cm = dt.getUTCMonth();
    const cd = dt.getUTCDate();
    cells.push({
      ymd: `${cy}-${String(cm + 1).padStart(2, '0')}-${String(cd).padStart(2, '0')}`,
      day: cd,
      inCurrentMonth: cy === year && cm === monthIndex,
    });
  }
  return cells;
}

const EN_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const CalendarDatePicker: React.FC<CalendarDatePickerProps> = ({
  value,
  onChange,
  placeholder,
  allowClear = false,
  disabled = false,
  testId,
  ariaLabel,
  className = '',
  accent = 'default',
  onOpenChange,
}) => {
  const { lang, tr } = useI18n();
  const todayYmd = useMemo(() => getVnTodayYmd(), []);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; isMobile: boolean }>({
    top: 0,
    left: 0,
    isMobile: false,
  });

  const initialAnchor = useMemo(
    () => parseYmdParts(value) || parseYmdParts(todayYmd) || { year: 2026, month: 11 },
    [value, todayYmd]
  );
  const [viewYear, setViewYear] = useState<number>(initialAnchor.year);
  const [viewMonth, setViewMonth] = useState<number>(initialAnchor.month);

  const setOpenState = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!open) return;
    const anchor = parseYmdParts(value) || parseYmdParts(todayYmd);
    if (anchor) {
      setViewYear(anchor.year);
      setViewMonth(anchor.month);
    }

    const updatePosition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 640 || !triggerRef.current) {
        setCoords({ top: 0, left: 0, isMobile: vw < 640 });
        return;
      }
      const rect = triggerRef.current.getBoundingClientRect();
      const popWidth = 296;
      const popHeight = 328;
      const spaceBelow = vh - rect.bottom;
      const top =
        spaceBelow >= popHeight + 12 || rect.top < popHeight
          ? Math.min(vh - popHeight - 8, rect.bottom + 6)
          : Math.max(8, rect.top - popHeight - 6);
      const left = Math.max(8, Math.min(vw - popWidth - 8, rect.left));
      setCoords({ top, left, isMobile: false });
    };

    updatePosition();

    const handlePointerDown = (evt: MouseEvent | TouchEvent) => {
      const target = evt.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpenState(false);
    };
    const handleKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') setOpenState(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value, todayYmd]);

  const cells = useMemo(() => buildMonthGridCells(viewYear, viewMonth), [viewYear, viewMonth]);
  const displayValue = formatYmdToVnDisplay(value);

  const shiftMonth = (delta: number) => {
    const nextDt = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(nextDt.getUTCFullYear());
    setViewMonth(nextDt.getUTCMonth());
  };

  const accentTriggerClass =
    accent === 'amber'
      ? 'border-amber-300 focus-visible:ring-amber-500 hover:border-amber-400'
      : accent === 'blue'
        ? 'border-blue-300 focus-visible:ring-blue-600 hover:border-blue-400'
        : 'border-stone-300 focus-visible:ring-red-700 hover:border-stone-400';

  const selectedDayBg =
    accent === 'amber'
      ? 'bg-amber-600 text-white shadow-xs hover:bg-amber-700'
      : accent === 'blue'
        ? 'bg-blue-700 text-white shadow-xs hover:bg-blue-800'
        : 'bg-red-800 text-white shadow-xs hover:bg-red-900';

  const weekdayHeaders =
    lang === 'en'
      ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      : ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  const calendarCard = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={tr('Chọn ngày trên lịch', 'Pick a date')}
      data-testid={testId ? `${testId}-popover` : 'calendar-date-popover'}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={
        coords.isMobile
          ? undefined
          : {
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
            }
      }
      className="z-[90] w-[296px] rounded-2xl border border-stone-200 bg-white p-3 shadow-2xl"
    >
      {/* Month navigation */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="calendar-prev-month-btn"
          onClick={() => shiftMonth(-1)}
          aria-label={tr('Tháng trước', 'Previous month')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="font-display text-xs font-extrabold text-stone-900">
          {lang === 'en'
            ? `${EN_MONTH_NAMES[viewMonth]} ${viewYear}`
            : `Tháng ${viewMonth + 1} / ${viewYear}`}
        </span>
        <button
          type="button"
          data-testid="calendar-next-month-btn"
          onClick={() => shiftMonth(1)}
          aria-label={tr('Tháng sau', 'Next month')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Weekday headers */}
      <div className="mb-1 grid grid-cols-7 gap-1 text-center">
        {weekdayHeaders.map((wd) => (
          <span key={wd} className="py-0.5 text-[10px] font-extrabold text-stone-400">
            {wd}
          </span>
        ))}
      </div>

      {/* Days grid */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell) => {
          const isSelected = cell.ymd === value;
          const isToday = cell.ymd === todayYmd;
          return (
            <button
              key={cell.ymd}
              type="button"
              data-testid={`cal-day-${cell.ymd}`}
              onClick={() => {
                onChange(cell.ymd);
                setOpenState(false);
              }}
              className={`inline-flex h-9 w-full items-center justify-center rounded-lg text-xs transition-colors ${
                isSelected
                  ? `font-extrabold ${selectedDayBg}`
                  : isToday
                    ? 'border border-red-300 bg-red-50/70 font-extrabold text-red-900 hover:bg-red-100'
                    : cell.inCurrentMonth
                      ? 'font-semibold text-stone-800 hover:bg-stone-100'
                      : 'font-medium text-stone-300 hover:bg-stone-50 hover:text-stone-500'
              }`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      {/* Footer quick actions */}
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-stone-100 pt-2">
        <button
          type="button"
          data-testid="calendar-today-btn"
          onClick={() => {
            onChange(todayYmd);
            setOpenState(false);
          }}
          className="rounded-lg bg-stone-100 px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-200"
        >
          {tr('Hôm nay', 'Today')}
        </button>

        <div className="flex items-center gap-1.5">
          {allowClear && value && (
            <button
              type="button"
              data-testid="calendar-clear-btn"
              onClick={() => {
                onChange('');
                setOpenState(false);
              }}
              className="rounded-lg px-2 py-1 text-[11px] font-bold text-stone-500 hover:bg-stone-100 hover:text-red-700"
            >
              {tr('Xóa ngày', 'Clear')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpenState(false)}
            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-stone-500 hover:bg-stone-100"
          >
            {tr('Đóng', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className={`relative min-w-0 ${className}`}>
      <input
        type="text"
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        data-testid={testId ? `${testId}-btn` : undefined}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          setOpenState(!open);
        }}
        className={`flex min-h-[36px] w-full items-center justify-between gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-left text-xs font-semibold text-stone-900 transition-colors focus:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:bg-stone-100 ${accentTriggerClass}`}
      >
        <span className={`truncate ${displayValue ? 'text-stone-900' : 'text-stone-400'}`}>
          {displayValue || placeholder || tr('Chọn ngày', 'Select date')}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {allowClear && value && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label={tr('Xóa ngày', 'Clear date')}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <Calendar className="h-3.5 w-3.5 text-stone-500" />
        </span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          coords.isMobile ? (
            <div
              className="fixed inset-0 z-[90] flex items-center justify-center bg-stone-950/35 p-3"
              onClick={(e) => {
                e.stopPropagation();
                setOpenState(false);
              }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {calendarCard}
            </div>
          ) : (
            calendarCard
          ),
          document.body
        )}
    </div>
  );
};

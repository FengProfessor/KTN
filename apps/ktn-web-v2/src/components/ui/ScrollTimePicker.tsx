import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, X } from 'lucide-react';
import { useI18n } from '@/i18n';

export interface ScrollTimePickerProps {
  value: string;
  onChange: (nextHHMM: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  testId?: string;
  ariaLabel?: string;
  className?: string;
  accent?: 'default' | 'amber' | 'blue';
  onOpenChange?: (open: boolean) => void;
}

export function computeDurationMinutes(
  startHHMM: string,
  endHHMM: string,
  fallbackMinutes = 60
): number {
  const sm = /^(\d{2}):(\d{2})$/.exec(String(startHHMM || '').trim());
  const em = /^(\d{2}):(\d{2})$/.exec(String(endHHMM || '').trim());
  if (!sm || !em) return fallbackMinutes;
  const startTotal = Number(sm[1]) * 60 + Number(sm[2]);
  const endTotal = Number(em[1]) * 60 + Number(em[2]);
  const diff = endTotal - startTotal;
  if (diff >= 15 && diff <= 480) return diff;
  return fallbackMinutes;
}

export function shiftTimeByMinutes(startHHMM: string, deltaMinutes: number): string {
  const m = /^(\d{2}):(\d{2})$/.exec(String(startHHMM || '').trim());
  if (!m) return startHHMM;
  const startTotal = Number(m[1]) * 60 + Number(m[2]);
  const shifted = (startTotal + deltaMinutes + 24 * 60) % (24 * 60);
  const hh = String(Math.floor(shifted / 60)).padStart(2, '0');
  const mm = String(shifted % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

const BASE_HOURS = Array.from({ length: 18 }, (_, i) => String(i + 6).padStart(2, '0')); // 06..23
const BASE_MINUTES = ['00', '15', '30', '45'];

export const ScrollTimePicker: React.FC<ScrollTimePickerProps> = ({
  value,
  onChange,
  placeholder = '--:--',
  allowClear = false,
  disabled = false,
  testId,
  ariaLabel,
  className = '',
  accent = 'default',
  onOpenChange,
}) => {
  const { tr } = useI18n();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; isMobile: boolean }>({
    top: 0,
    left: 0,
    isMobile: false,
  });

  const parsed = useMemo(() => {
    const m = /^(\d{2}):(\d{2})$/.exec(String(value || '').trim());
    return m ? { hour: m[1], minute: m[2] } : { hour: '', minute: '' };
  }, [value]);

  const hoursList = useMemo(() => {
    if (!parsed.hour || BASE_HOURS.includes(parsed.hour)) return BASE_HOURS;
    return [...BASE_HOURS, parsed.hour].sort();
  }, [parsed.hour]);

  const minutesList = useMemo(() => {
    if (!parsed.minute || BASE_MINUTES.includes(parsed.minute)) return BASE_MINUTES;
    return [...BASE_MINUTES, parsed.minute].sort();
  }, [parsed.minute]);

  const setOpenState = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 640 || !triggerRef.current) {
        setCoords({ top: 0, left: 0, isMobile: vw < 640 });
        return;
      }
      const rect = triggerRef.current.getBoundingClientRect();
      const popWidth = 236;
      const popHeight = 296;
      const spaceBelow = vh - rect.bottom;
      const top =
        spaceBelow >= popHeight + 12 || rect.top < popHeight
          ? Math.min(vh - popHeight - 8, rect.bottom + 6)
          : Math.max(8, rect.top - popHeight - 6);
      const left = Math.max(8, Math.min(vw - popWidth - 8, rect.left));
      setCoords({ top, left, isMobile: false });
    };

    updatePosition();

    // Auto-scroll active hour/minute into view when opened
    requestAnimationFrame(() => {
      const container = popoverRef.current;
      if (!container) return;
      const activeBtns = container.querySelectorAll<HTMLElement>('[data-selected="true"]');
      activeBtns.forEach((btn) => {
        if (typeof btn.scrollIntoView === 'function') {
          btn.scrollIntoView({ block: 'center' });
        }
      });
    });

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
  }, [open]);

  const accentTriggerClass =
    accent === 'amber'
      ? 'border-amber-300 focus-visible:ring-amber-500 hover:border-amber-400'
      : accent === 'blue'
        ? 'border-blue-300 focus-visible:ring-blue-600 hover:border-blue-400'
        : 'border-stone-300 focus-visible:ring-red-700 hover:border-stone-400';

  const activeItemClass =
    accent === 'amber'
      ? 'bg-amber-600 text-white font-extrabold'
      : accent === 'blue'
        ? 'bg-blue-700 text-white font-extrabold'
        : 'bg-red-800 text-white font-extrabold';

  const doneBtnClass =
    accent === 'amber'
      ? 'bg-amber-600 hover:bg-amber-700'
      : accent === 'blue'
        ? 'bg-blue-700 hover:bg-blue-800'
        : 'bg-red-800 hover:bg-red-900';

  const activeHour = parsed.hour || '19';
  const activeMinute = parsed.minute || '00';

  const timeCard = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={tr('Chọn giờ học (24h)', 'Pick time (24h)')}
      data-testid={testId ? `${testId}-popover` : 'scroll-time-popover'}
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
      className="z-[90] w-[236px] rounded-2xl border border-stone-200 bg-white p-3 shadow-2xl"
    >
      <div className="mb-2 flex items-center justify-between border-b border-stone-100 pb-2">
        <span className="font-display text-xs font-extrabold text-stone-900">
          {tr('Chọn giờ', 'Pick time')} ·{' '}
          <span className="tabular-nums text-red-800">{value || '--:--'}</span>
        </span>
        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-500">
          24h
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {/* Hours Column */}
        <div>
          <p className="mb-1 text-center text-[10px] font-extrabold uppercase tracking-wide text-stone-400">
            {tr('Giờ', 'Hour')}
          </p>
          <div className="max-h-48 snap-y space-y-1 overflow-y-auto rounded-xl border border-stone-100 bg-stone-50/70 p-1">
            {hoursList.map((hh) => {
              const selected = parsed.hour === hh;
              return (
                <button
                  key={hh}
                  type="button"
                  data-selected={selected ? 'true' : 'false'}
                  data-testid={`time-hour-${hh}`}
                  onClick={() => onChange(`${hh}:${activeMinute}`)}
                  className={`flex h-9 w-full snap-center items-center justify-center rounded-lg text-xs tabular-nums transition-colors ${
                    selected
                      ? activeItemClass
                      : 'font-bold text-stone-700 hover:bg-stone-200/70'
                  }`}
                >
                  {hh}
                </button>
              );
            })}
          </div>
        </div>

        {/* Minutes Column */}
        <div>
          <p className="mb-1 text-center text-[10px] font-extrabold uppercase tracking-wide text-stone-400">
            {tr('Phút', 'Min')}
          </p>
          <div className="max-h-48 snap-y space-y-1 overflow-y-auto rounded-xl border border-stone-100 bg-stone-50/70 p-1">
            {minutesList.map((mm) => {
              const selected = parsed.minute === mm;
              return (
                <button
                  key={mm}
                  type="button"
                  data-selected={selected ? 'true' : 'false'}
                  data-testid={`time-min-${mm}`}
                  onClick={() => onChange(`${activeHour}:${mm}`)}
                  className={`flex h-9 w-full snap-center items-center justify-center rounded-lg text-xs tabular-nums transition-colors ${
                    selected
                      ? activeItemClass
                      : 'font-bold text-stone-700 hover:bg-stone-200/70'
                  }`}
                >
                  {mm}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-stone-100 pt-2">
        <div>
          {allowClear && value && (
            <button
              type="button"
              data-testid="time-picker-clear-btn"
              onClick={() => {
                onChange('');
                setOpenState(false);
              }}
              className="rounded-lg px-2 py-1 text-[11px] font-bold text-stone-500 hover:bg-stone-100 hover:text-red-700"
            >
              {tr('Xóa', 'Clear')}
            </button>
          )}
        </div>
        <button
          type="button"
          data-testid="time-picker-done-btn"
          onClick={() => setOpenState(false)}
          className={`rounded-lg px-3.5 py-1.5 text-[11px] font-bold text-white shadow-2xs ${doneBtnClass}`}
        >
          {tr('Xong', 'Done')}
        </button>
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
        className={`flex min-h-[36px] w-full items-center justify-between gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-left text-xs font-bold tabular-nums text-stone-900 transition-colors focus:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:bg-stone-100 ${accentTriggerClass}`}
      >
        <span className={value ? 'text-stone-900' : 'text-stone-400'}>
          {value || placeholder}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {allowClear && value && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label={tr('Xóa giờ', 'Clear time')}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <Clock className="h-3.5 w-3.5 text-stone-500" />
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
              {timeCard}
            </div>
          ) : (
            timeCard
          ),
          document.body
        )}
    </div>
  );
};

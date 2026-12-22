import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Check, Search, X, UserX } from 'lucide-react';
import type { KtnTeacherRecord } from '@/types/ktn.types';
import { normalizeVietnameseText } from '@/lib/utils';
import { useI18n } from '@/i18n';

export interface SearchableTeacherComboboxProps {
  value: string; // teacher email or empty string ""
  onChange: (teacherEmail: string) => void;
  teachers: KtnTeacherRecord[];
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  testId?: string;
  selectTestId?: string;
  inputId?: string;
  ariaLabel?: string;
  allowUnassigned?: boolean;
  showSelectedCode?: boolean;
  showSearchIcon?: boolean;
}

interface ComboboxOption {
  value: string;
  name: string;
  email: string;
  code?: string;
  isUnassigned?: boolean;
}

export const SearchableTeacherCombobox: React.FC<SearchableTeacherComboboxProps> = ({
  value,
  onChange,
  teachers = [],
  disabled = false,
  placeholder: placeholderProp,
  className = '',
  testId = 'schedule-teacher-combobox',
  selectTestId,
  inputId,
  ariaLabel,
  allowUnassigned = true,
  showSelectedCode = false,
  showSearchIcon = false,
}) => {
  const { tr } = useI18n();
  const placeholder = placeholderProp ?? tr('Chọn giáo viên phụ trách...', 'Select assigned teacher...');
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const isDefaultTestId = testId === 'schedule-teacher-combobox';
  const resolvedSelectTestId =
    selectTestId ?? (isDefaultTestId ? 'schedule-teacher-select' : `${testId}-select`);
  const resolvedInputTestId = isDefaultTestId
    ? 'schedule-teacher-combobox-input'
    : `${testId}-input`;
  const resolvedClearTestId = isDefaultTestId
    ? 'schedule-teacher-combobox-clear'
    : `${testId}-clear`;
  const resolvedToggleTestId = isDefaultTestId
    ? 'schedule-teacher-combobox-toggle'
    : `${testId}-toggle`;
  const resolvedDropdownTestId = isDefaultTestId
    ? 'schedule-teacher-combobox-dropdown'
    : `${testId}-dropdown`;
  const resolvedEmptyTestId = isDefaultTestId
    ? 'schedule-teacher-empty-state'
    : `${testId}-empty-state`;
  const resolvedOptionPrefix = isDefaultTestId
    ? 'schedule-teacher-option'
    : `${testId}-option`;

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Selected teacher lookup
  const selectedTeacher = useMemo(() => {
    const norm = (value || '').trim().toLowerCase();
    if (!norm) return null;
    return (
      teachers.find(
        (t) =>
          (t.email || '').trim().toLowerCase() === norm ||
          (t.code || '').trim().toLowerCase() === norm
      ) || null
    );
  }, [teachers, value]);

  // Display value for input
  const displayValue = useMemo(() => {
    if (isTyping) return searchQuery;
    if (selectedTeacher) {
      return showSelectedCode && selectedTeacher.code
        ? `${selectedTeacher.name} (${selectedTeacher.code})`
        : selectedTeacher.name;
    }
    return '';
  }, [isTyping, searchQuery, selectedTeacher, showSelectedCode]);

  // All options (optionally including Unassigned option at index 0)
  const allOptions: ComboboxOption[] = useMemo(() => {
    const list: ComboboxOption[] = [];
    if (allowUnassigned) {
      list.push({
        value: '',
        name: tr('Chưa phân công giáo viên', 'No teacher assigned yet'),
        email: '',
        code: '',
        isUnassigned: true,
      });
    }
    for (const t of teachers) {
      list.push({
        value: t.email || t.code || '',
        name: t.name,
        email: t.email,
        code: t.code,
        isUnassigned: false,
      });
    }
    return list;
  }, [allowUnassigned, teachers, tr]);

  // Filtered options based on search query
  const filteredOptions = useMemo(() => {
    const qNorm = normalizeVietnameseText(searchQuery);
    if (!qNorm) return allOptions;

    const qCompact = qNorm.replace(/\s+/g, '').replace(/[-_.]/g, '');
    const qTokens = qNorm.split(' ').filter(Boolean);

    return allOptions.filter((opt) => {
      if (opt.isUnassigned) {
        return (
          'chua phan cong giao vien'.includes(qNorm) ||
          'chua'.includes(qNorm) ||
          'trong'.includes(qNorm) ||
          'no teacher assigned yet'.includes(qNorm) ||
          'unassigned'.includes(qNorm) ||
          'none'.includes(qNorm) ||
          'leave blank'.includes(qNorm)
        );
      }
      const nameNorm = normalizeVietnameseText(opt.name);
      const emailNorm = normalizeVietnameseText(opt.email);
      const codeNorm = normalizeVietnameseText(opt.code);
      const haystack = `${nameNorm} ${emailNorm} ${codeNorm}`;
      const haystackCompact = haystack.replace(/\s+/g, '').replace(/[-_.]/g, '');

      return (
        haystack.includes(qNorm) ||
        (qCompact.length > 0 && haystackCompact.includes(qCompact)) ||
        (qTokens.length > 0 && qTokens.every((tok) => haystack.includes(tok)))
      );
    });
  }, [allOptions, searchQuery]);

  // Close & reset local search state without altering selected value
  const handleClose = () => {
    setIsOpen(false);
    setIsTyping(false);
    setSearchQuery('');
    setHighlightedIndex(-1);
  };

  // Selection handler
  const handleSelect = (teacherEmail: string) => {
    onChange(teacherEmail);
    handleClose();
  };

  // Click outside listener (desktop mousedown + mobile touchstart)
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        handleClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);

  // Auto-flip upward when near bottom of viewport so list never clips below screen
  useEffect(() => {
    if (!isOpen || !containerRef.current || typeof window === 'undefined') {
      setOpenUpward(false);
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    setOpenUpward(window.innerHeight > 0 && spaceBelow < 235 && rect.top > 250);
  }, [isOpen]);

  // Auto-scroll highlighted option into view
  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listRef.current) {
      const itemEl = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
      if (itemEl && typeof itemEl.scrollIntoView === 'function') {
        itemEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [isOpen, highlightedIndex]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(Math.max(0, filteredOptions.length - 1));
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex(
          (prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      }
    } else if (e.key === 'Enter') {
      e.preventDefault(); // Invariant: Prevent modal form submission!
      e.stopPropagation();
      if (isOpen && highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        handleSelect(filteredOptions[highlightedIndex].value);
      } else if (isOpen && filteredOptions.length === 1) {
        handleSelect(filteredOptions[0].value);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleClose();
    } else if (e.key === 'Tab') {
      handleClose();
    }
  };

  const showClearButton = Boolean(
    (isTyping && searchQuery) || (!allowUnassigned && !isTyping && selectedTeacher)
  );

  return (
    <div
      ref={containerRef}
      className={`relative w-full ${className}`}
      data-testid={testId}
    >
      {/* Hidden native select for 100% backward compatibility with unit tests */}
      <select
        data-testid={resolvedSelectTestId}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{tr('-- Chọn giáo viên phụ trách --', '-- Select assigned teacher --')}</option>
        {teachers.map((t) => (
          <option key={t.code || t.email} value={t.email}>
            {t.name} ({t.code || t.email})
          </option>
        ))}
      </select>

      {/* Visible Combobox Input */}
      <div className="relative flex items-center">
        {showSearchIcon && (
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-stone-400" />
        )}
        <input
          id={inputId}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          disabled={disabled}
          value={displayValue}
          placeholder={
            selectedTeacher
              ? showSelectedCode && selectedTeacher.code
                ? `${selectedTeacher.name} (${selectedTeacher.code})`
                : selectedTeacher.name
              : placeholder
          }
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          data-testid={resolvedInputTestId}
          onFocus={() => {
            if (!disabled) {
              inputRef.current?.select();
            }
          }}
          onClick={() => {
            if (!disabled && !isOpen) {
              setIsOpen(true);
              if (filteredOptions.length > 0 && highlightedIndex < 0) {
                setHighlightedIndex(0);
              }
              inputRef.current?.select();
            }
          }}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setIsTyping(true);
            setIsOpen(true);
            setHighlightedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          className={`min-h-[36px] w-full rounded-lg border border-stone-300 bg-white ${
            showSearchIcon ? 'pl-8' : 'px-2.5'
          } py-1.5 pr-14 text-xs font-semibold text-stone-900 transition-colors placeholder:font-normal placeholder:text-stone-400 focus:border-[#991B1B] focus:outline-none focus:ring-1 focus:ring-[#991B1B]/25 disabled:cursor-not-allowed disabled:bg-stone-100`}
        />

        {/* Action buttons inside right of input */}
        <div className="absolute right-1.5 flex items-center gap-1">
          {showClearButton && (
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              data-testid={resolvedClearTestId}
              onClick={() => {
                if (isTyping && searchQuery) {
                  setSearchQuery('');
                  setHighlightedIndex(0);
                } else {
                  onChange('');
                  setSearchQuery('');
                  setIsTyping(false);
                  setIsOpen(true);
                  setHighlightedIndex(0);
                }
                inputRef.current?.focus();
              }}
              className="rounded p-0.5 text-stone-400 hover:text-stone-600 focus:outline-none"
              title={tr('Xóa để chọn lại', 'Clear to re-select')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            data-testid={resolvedToggleTestId}
            onClick={() => {
              if (disabled) return;
              if (isOpen) {
                handleClose();
              } else {
                setIsOpen(true);
                inputRef.current?.focus();
              }
            }}
            className="flex items-center p-1 text-stone-400 hover:text-stone-600 focus:outline-none"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                isOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Dropdown Popover */}
      {isOpen && (
        <div
          data-testid={resolvedDropdownTestId}
          className={`absolute left-0 right-0 z-50 max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-stone-200 bg-white py-1 shadow-2xl ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {!allowUnassigned && teachers.length > 0 && (
            <div className="border-b border-stone-100 bg-stone-50/80 px-3 py-1.5 text-[11px] font-medium text-stone-500">
              {searchQuery.trim()
                ? tr(
                    `Tìm thấy ${filteredOptions.length}/${teachers.length} giáo viên`,
                    `Found ${filteredOptions.length}/${teachers.length} teachers`
                  )
                : tr(
                    `Gõ tên hoặc mã giáo viên để lọc nhanh (${teachers.length})`,
                    `Type teacher name or ID to filter (${teachers.length})`
                  )}
            </div>
          )}
          {filteredOptions.length === 0 ? (
            <div
              data-testid={resolvedEmptyTestId}
              className="px-3 py-3 text-center text-xs text-stone-500"
            >
              {tr('Không tìm thấy giáo viên phù hợp với', 'No teacher matching')} &ldquo;{searchQuery}&rdquo;
            </div>
          ) : (
            <ul ref={listRef} role="listbox" className="divide-y divide-stone-100">
              {filteredOptions.map((opt, idx) => {
                const isSelected = (value || '').toLowerCase() === opt.value.toLowerCase();
                const isHighlighted = idx === highlightedIndex;

                if (opt.isUnassigned) {
                  return (
                    <li
                      key="__unassigned__"
                      role="option"
                      aria-selected={isSelected}
                      data-testid={`${resolvedOptionPrefix}-unassigned`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelect('')}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      className={`flex min-h-[44px] cursor-pointer items-center justify-between px-3 py-2 text-xs transition-colors select-none ${
                        isHighlighted
                          ? 'bg-amber-50 text-amber-950'
                          : isSelected
                          ? 'bg-stone-50 text-stone-900 font-medium'
                          : 'text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <UserX className="h-4 w-4 shrink-0 text-amber-600" />
                        <div>
                          <p className="font-semibold text-amber-900">
                            {tr('Chưa phân công giáo viên', 'No teacher assigned yet')}
                          </p>
                          <p className="text-[11px] text-stone-400">
                            {tr('Để trống, phân công sau', 'Leave blank, assign later')}
                          </p>
                        </div>
                      </div>
                      {isSelected && (
                        <Check className="h-4 w-4 shrink-0 text-amber-600" />
                      )}
                    </li>
                  );
                }

                return (
                  <li
                    key={opt.code || opt.email}
                    role="option"
                    aria-selected={isSelected}
                    data-testid={`${resolvedOptionPrefix}-${opt.email || opt.code}`}
                    data-teacher-code={opt.code}
                    data-teacher-email={opt.email}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(opt.value)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-between px-3 py-2 text-xs transition-colors select-none ${
                      isHighlighted
                        ? 'bg-sky-50 text-sky-950'
                        : isSelected
                        ? 'bg-stone-50 text-stone-900 font-semibold'
                        : 'text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-stone-900">
                          {opt.name}
                        </span>
                        {opt.code && (
                          <span className="shrink-0 rounded bg-stone-100 px-1 py-0.5 font-mono text-[10px] text-stone-600">
                            {opt.code}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-stone-500">
                        {opt.email}
                      </p>
                    </div>
                    {isSelected && (
                      <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

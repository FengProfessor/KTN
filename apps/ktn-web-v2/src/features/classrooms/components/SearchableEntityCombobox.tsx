import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { normalizeVietnameseText } from '@/lib/utils';

export interface SearchableEntityOption {
  value: string;
  label: string;
  subLabel?: string;
  sublabel?: string;
  searchText?: string;
  badge?: string;
  isPinned?: boolean;
  isPlaceholder?: boolean;
  disabled?: boolean;
  optionTestId?: string;
}

export interface SearchableEntityComboboxProps {
  options: SearchableEntityOption[];
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  testId?: string;
  selectTestId?: string;
  triggerTestId?: string;
  allowClear?: boolean;
  clearLabel?: string;
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
  omitHiddenSelect?: boolean;
  showSearchIcon?: boolean;
}

const TEST_PLACEHOLDER_PATTERN = /(?:^|[\s._/-])(?:test|e2e)(?:$|[\s._/-])|-test|e2e\./i;

function isTestPlaceholderOption(opt: SearchableEntityOption): boolean {
  if (typeof opt.isPlaceholder === 'boolean') return opt.isPlaceholder;
  if (!opt.value) return false;
  const sub = opt.subLabel ?? opt.sublabel ?? '';
  return TEST_PLACEHOLDER_PATTERN.test(`${opt.value} ${opt.label} ${sub}`);
}

export function SearchableEntityCombobox({
  options,
  value,
  onChange,
  placeholder = 'Gõ để lọc hoặc chọn...',
  searchPlaceholder,
  emptyText = 'Không tìm thấy mục phù hợp',
  disabled = false,
  testId,
  selectTestId,
  triggerTestId,
  allowClear = false,
  clearLabel = 'Xóa lựa chọn',
  compact = false,
  className = '',
  ariaLabel,
  omitHiddenSelect = false,
  showSearchIcon = true,
}: SearchableEntityComboboxProps): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const resolvedSelectTestId = selectTestId ?? (testId ? `${testId}-select` : undefined);
  const resolvedInputTestId = triggerTestId ?? (testId ? `${testId}-input` : undefined);
  const resolvedClearTestId = testId ? `${testId}-clear` : undefined;
  const resolvedToggleTestId = testId ? `${testId}-toggle` : undefined;
  const resolvedDropdownTestId = testId ? `${testId}-dropdown` : undefined;
  const resolvedEmptyTestId = testId ? `${testId}-empty` : undefined;

  const sortedOptions = useMemo(() => {
    const pinned: SearchableEntityOption[] = [];
    const regular: SearchableEntityOption[] = [];
    const placeholderItems: SearchableEntityOption[] = [];

    for (const opt of options) {
      if (opt.isPinned) {
        pinned.push(opt);
      } else if (isTestPlaceholderOption(opt)) {
        placeholderItems.push(opt);
      } else {
        regular.push(opt);
      }
    }

    return [...pinned, ...regular, ...placeholderItems];
  }, [options]);

  const selectedOption = useMemo(() => {
    if (value === undefined || value === null) return null;
    return sortedOptions.find((opt) => opt.value === value) || null;
  }, [sortedOptions, value]);

  const displayValue = useMemo(() => {
    if (isTyping) return searchQuery;
    if (selectedOption && (selectedOption.value !== '' || options.some((o) => o.value === ''))) {
      return selectedOption.value === '' ? '' : selectedOption.label;
    }
    return '';
  }, [isTyping, options, searchQuery, selectedOption]);

  const effectivePlaceholder = useMemo(() => {
    if (selectedOption && selectedOption.value === '') {
      return selectedOption.label || searchPlaceholder || placeholder;
    }
    return selectedOption ? selectedOption.label : searchPlaceholder || placeholder;
  }, [placeholder, searchPlaceholder, selectedOption]);

  const filteredOptions = useMemo(() => {
    const qNorm = normalizeVietnameseText(searchQuery);
    if (!qNorm) return sortedOptions;

    const qCompact = qNorm.replace(/[\s\-_.]+/g, '');
    const qTokens = qNorm.split(' ').filter(Boolean);

    return sortedOptions.filter((opt) => {
      const sub = opt.subLabel ?? opt.sublabel ?? '';
      const haystack = normalizeVietnameseText(
        `${opt.label} ${sub} ${opt.badge || ''} ${opt.searchText || ''} ${opt.value}`
      );
      const haystackCompact = haystack.replace(/[\s\-_.]+/g, '');
      return (
        haystack.includes(qNorm) ||
        (qCompact.length > 0 && haystackCompact.includes(qCompact)) ||
        (qTokens.length > 0 && qTokens.every((tok) => haystack.includes(tok)))
      );
    });
  }, [sortedOptions, searchQuery]);

  const handleClose = () => {
    setIsOpen(false);
    setIsTyping(false);
    setSearchQuery('');
    setHighlightedIndex(-1);
  };

  const handleSelect = (opt: SearchableEntityOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    handleClose();
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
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

  useEffect(() => {
    if (!isOpen || !containerRef.current || typeof window === 'undefined') {
      setOpenUpward(false);
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    setOpenUpward(window.innerHeight > 0 && spaceBelow < 245 && rect.top > 240);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listRef.current) {
      const itemEl = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
      if (itemEl && typeof itemEl.scrollIntoView === 'function') {
        itemEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [isOpen, highlightedIndex]);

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
        setHighlightedIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
        return;
      }
      if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        const chosen = filteredOptions[highlightedIndex];
        if (chosen && !chosen.disabled) {
          handleSelect(chosen);
        }
      } else if (filteredOptions.length === 1 && !filteredOptions[0].disabled) {
        handleSelect(filteredOptions[0]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleClose();
    } else if (e.key === 'Tab') {
      handleClose();
    }
  };

  const clearResetValue = useMemo(() => {
    if (options.some((o) => o.value === '')) return '';
    if (options.some((o) => o.value === 'ALL')) return 'ALL';
    return '';
  }, [options]);

  const hasNonDefaultSelection = Boolean(value && value !== clearResetValue);
  const showClear =
    !disabled && Boolean((isTyping && searchQuery) || (allowClear && hasNonDefaultSelection));

  return (
    <div ref={containerRef} data-testid={testId} className={`relative w-full ${className}`}>
      {!omitHiddenSelect && (
        <select
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid={resolvedSelectTestId}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          {!options.some((opt) => opt.value === '') &&
            !options.some((opt) => opt.value === 'ALL') && (
              <option value="">{placeholder}</option>
            )}
          {sortedOptions.map((opt) => (
            <option
              key={opt.value || '__empty__'}
              value={opt.value}
              disabled={opt.disabled}
              data-testid={opt.optionTestId}
            >
              {opt.label}
            </option>
          ))}
        </select>
      )}

      <div className="relative flex items-center">
        {showSearchIcon && (
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-stone-400" />
        )}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={ariaLabel || placeholder}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          disabled={disabled}
          value={displayValue}
          placeholder={effectivePlaceholder}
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
          className={`w-full rounded-xl border border-stone-300 bg-white ${
            showSearchIcon ? 'pl-8' : 'px-3'
          } ${
            compact
              ? `min-h-[36px] py-1.5 text-base sm:text-xs ${showClear ? 'pr-12' : 'pr-8'}`
              : `min-h-[40px] py-2 text-base sm:text-xs ${showClear ? 'pr-14' : 'pr-9'}`
          } font-semibold text-stone-900 transition-colors placeholder:font-normal ${
            selectedOption && selectedOption.value !== '' && selectedOption.value !== 'ALL'
              ? 'placeholder:font-semibold placeholder:text-stone-900'
              : 'placeholder:text-stone-500'
          } hover:border-stone-400 focus:border-[#991B1B] focus:outline-none focus:ring-2 focus:ring-[#991B1B]/15 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400`}
        />

        <div className="absolute right-1.5 flex items-center gap-0.5">
          {showClear && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={clearLabel}
              title={clearLabel}
              data-testid={resolvedClearTestId}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isTyping && searchQuery) {
                  setSearchQuery('');
                  setHighlightedIndex(0);
                  inputRef.current?.focus();
                } else {
                  onChange(clearResetValue);
                  handleClose();
                }
              }}
              className="rounded-md p-1 text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label="Mở danh sách"
            data-testid={resolvedToggleTestId}
            onClick={() => {
              if (disabled) return;
              if (isOpen) {
                handleClose();
              } else {
                setIsOpen(true);
                setHighlightedIndex(0);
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

      {isOpen && (
        <div
          data-testid={resolvedDropdownTestId}
          className={`absolute left-0 right-0 z-50 max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-stone-200 bg-white py-1 shadow-2xl ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {filteredOptions.length === 0 ? (
            <div
              data-testid={resolvedEmptyTestId}
              className="px-3 py-3.5 text-center text-xs text-stone-500"
            >
              {emptyText}
            </div>
          ) : (
            <ul ref={listRef} role="listbox" className="divide-y divide-stone-100">
              {filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                const isPlaceholderRow = isTestPlaceholderOption(opt);
                const sub = opt.subLabel ?? opt.sublabel;

                return (
                  <li
                    key={`${opt.value || '__empty__'}-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(opt)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`flex min-h-[40px] cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition-colors select-none ${
                      opt.disabled
                        ? 'cursor-not-allowed opacity-50'
                        : isHighlighted
                        ? 'bg-amber-50 text-stone-950'
                        : isSelected
                        ? 'bg-stone-50 font-semibold text-stone-900'
                        : isPlaceholderRow
                        ? 'text-stone-500 hover:bg-stone-50'
                        : 'text-stone-800 hover:bg-stone-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-stone-900">{opt.label}</span>
                        {opt.badge && (
                          <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      {sub && (
                        <p className="truncate text-[11px] font-normal text-stone-500">{sub}</p>
                      )}
                    </div>
                    {isSelected && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

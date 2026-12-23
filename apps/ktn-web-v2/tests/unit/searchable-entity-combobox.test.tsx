import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import {
  SearchableEntityCombobox,
  type SearchableEntityOption,
} from '@/features/classrooms/components/SearchableEntityCombobox';

const MOCK_OPTIONS: SearchableEntityOption[] = [
  {
    value: 'TEST-01',
    label: 'Lớp E2E Test',
    sublabel: 'e2e.class@khongtunhi.com',
    isPlaceholder: true,
  },
  {
    value: 'HSK1-02',
    label: 'HSK 1 - Lớp Đặng Thùy Dương',
    sublabel: 'Tối 3-5',
  },
  {
    value: 'YCT2-01',
    label: 'YCT 2 - Lớp Cô Linh',
    sublabel: 'Đang học nhiều nhất',
    isPinned: true,
  },
  {
    value: 'HSK2-TEST',
    label: 'HSK 2-test nội bộ',
    sublabel: 'test-only',
    isPlaceholder: true,
  },
  {
    value: 'ALL',
    label: 'Tất cả các lớp',
  },
];

describe('SearchableEntityCombobox', () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it('filters without Vietnamese diacritics (including đ/Đ), pins isPinned first, and pushes isPlaceholder last', () => {
    render(
      <SearchableEntityCombobox
        value=""
        onChange={vi.fn()}
        options={MOCK_OPTIONS}
        testId="entity-combo"
        selectTestId="entity-combo-select"
      />
    );

    const input = screen.getByTestId('entity-combo-input');
    fireEvent.click(input);
    const dropdown = screen.getByTestId('entity-combo-dropdown');
    const allOpts = within(dropdown).getAllByRole('option');

    expect(allOpts[0]).toHaveTextContent(/YCT 2 - Lớp Cô Linh/);
    const lastTwoTexts = allOpts.slice(-2).map((el) => el.textContent || '');
    expect(lastTwoTexts.join(' ')).toMatch(/E2E Test|HSK 2-test/);

    fireEvent.change(input, { target: { value: 'dang thuy duong' } });
    const filtered = within(dropdown).getAllByRole('option');
    expect(filtered).toHaveLength(1);
    expect(filtered[0]).toHaveTextContent('HSK 1 - Lớp Đặng Thùy Dương');
  });

  it('prevents enclosing form submission on Enter when picking an option', () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());

    render(
      <form onSubmit={onSubmit}>
        <SearchableEntityCombobox
          value=""
          onChange={onChange}
          options={MOCK_OPTIONS}
          testId="entity-combo"
          selectTestId="entity-combo-select"
        />
      </form>
    );

    const input = screen.getByTestId('entity-combo-input');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'co linh' } });
    const defaultAllowed = fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    expect(defaultAllowed).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith('YCT2-01');
  });

  it('clears selection via × button when allowClear=true and keeps sr-only select synchronized', () => {
    const onChange = vi.fn();
    const optionsWithoutAll = MOCK_OPTIONS.filter((o) => o.value !== 'ALL');
    render(
      <SearchableEntityCombobox
        value="HSK1-02"
        onChange={onChange}
        options={optionsWithoutAll}
        allowClear
        testId="entity-combo"
        selectTestId="entity-combo-select"
      />
    );

    const hiddenSelect = screen.getByTestId('entity-combo-select') as HTMLSelectElement;
    expect(hiddenSelect).toHaveClass('sr-only');
    expect(hiddenSelect.value).toBe('HSK1-02');

    fireEvent.change(hiddenSelect, { target: { value: 'YCT2-01' } });
    expect(onChange).toHaveBeenCalledWith('YCT2-01');

    const clearBtn = screen.getByTestId('entity-combo-clear');
    fireEvent.click(clearBtn);
    expect(onChange).toHaveBeenCalledWith('');
  });
});

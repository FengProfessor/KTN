import React, { useMemo, useState } from 'react';
import { CalendarHeart, RotateCcw } from 'lucide-react';
import { useI18n } from '@/i18n';
import type { KtnClassItem } from '@/types/ktn.types';
import {
  buildDefaultDraftForClass,
  expandMilestonesForPreview,
  formatMilestonesInput,
  parseMilestonesInput,
  type ParentMeetingDraftInput,
  type ParentMeetingSettings,
} from './parentMeetingUtils';

export interface ParentMeetingMilestonesInputProps {
  classInfo: Pick<KtnClassItem, 'id' | 'name'>;
  totalLessons?: number | null;
  settings?: ParentMeetingSettings | null;
  value: ParentMeetingDraftInput;
  onChange: (next: ParentMeetingDraftInput) => void;
  disabled?: boolean;
  compact?: boolean;
  testIdPrefix?: string;
}

export const ParentMeetingMilestonesInput: React.FC<ParentMeetingMilestonesInputProps> = ({
  classInfo,
  totalLessons,
  settings,
  value,
  onChange,
  disabled = false,
  compact = false,
  testIdPrefix = 'pm-milestones',
}) => {
  const { tr } = useI18n();
  const [textInput, setTextInput] = useState<string>(() =>
    formatMilestonesInput(value.milestones)
  );
  const [lastSyncedMilestonesKey, setLastSyncedMilestonesKey] = useState<string>(() =>
    formatMilestonesInput(value.milestones)
  );

  const propMilestonesKey = formatMilestonesInput(value.milestones);
  if (propMilestonesKey !== lastSyncedMilestonesKey) {
    setLastSyncedMilestonesKey(propMilestonesKey);
    setTextInput(propMilestonesKey);
  }

  const defaultSuggested = useMemo(
    () => buildDefaultDraftForClass(classInfo, settings),
    [classInfo, settings]
  );

  const previewList = useMemo(() => {
    const horizon = Math.max(Number(totalLessons || 0), 32);
    const expanded = expandMilestonesForPreview(value, horizon);
    if (totalLessons && totalLessons > 0 && !value.repeatEvery) {
      return expanded.filter((m) => m <= totalLessons);
    }
    return expanded;
  }, [value, totalLessons]);

  const handleTextChange = (raw: string) => {
    setTextInput(raw);
    const parsed = parseMilestonesInput(raw);
    setLastSyncedMilestonesKey(formatMilestonesInput(parsed));
    onChange({
      ...value,
      milestones: parsed,
    });
  };

  const handleApplyDefault = () => {
    const nextText = formatMilestonesInput(defaultSuggested.milestones);
    setTextInput(nextText);
    setLastSyncedMilestonesKey(nextText);
    onChange({
      ...defaultSuggested,
    });
  };

  return (
    <div
      data-testid={`${testIdPrefix}-box`}
      className={`rounded-xl border border-amber-200/80 bg-amber-50/50 ${
        compact ? 'p-2.5' : 'p-3'
      } space-y-2 text-xs`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 font-bold text-stone-800">
          <CalendarHeart className="h-4 w-4 shrink-0 text-red-800" />
          <span>{tr('Họp phụ huynh vào các buổi', 'Parent meeting sessions')}</span>
        </label>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            data-testid={`${testIdPrefix}-apply-default-btn`}
            onClick={handleApplyDefault}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            title={tr('Điền nhanh theo mẫu nhóm lớp', 'Fill default for this class group')}
          >
            <RotateCcw className="h-3 w-3" />
            <span>{tr('Chọn mặc định', 'Use default')}</span>
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700">
            <input
              type="checkbox"
              data-testid={`${testIdPrefix}-enabled-toggle`}
              checked={value.enabled}
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  ...value,
                  enabled: e.target.checked,
                })
              }
              className="h-3.5 w-3.5 rounded border-stone-300 text-red-800 focus:ring-red-700"
            />
            <span>{value.enabled ? tr('Bật nhắc', 'Enabled') : tr('Tắt', 'Off')}</span>
          </label>
        </div>
      </div>

      {value.enabled ? (
        <div className="space-y-2">
          <div>
            <input
              type="text"
              data-testid={`${testIdPrefix}-input`}
              disabled={disabled}
              value={textInput}
              onChange={(e) => handleTextChange(e.target.value)}
              placeholder={tr('VD: 13, 23 hoặc 7, 15, 23', 'e.g. 13, 23 or 7, 15, 23')}
              className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-900 focus:border-red-800 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-stone-500">
              {tr(
                'Nhập các số buổi cách nhau bằng dấu phẩy. Để trống nếu chưa muốn nhắc.',
                'Enter session numbers separated by commas.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-stone-700">
              <input
                type="checkbox"
                data-testid={`${testIdPrefix}-repeat-toggle`}
                checked={Boolean(value.repeatEvery && value.repeatEvery >= 1)}
                disabled={disabled}
                onChange={(e) => {
                  if (e.target.checked) {
                    onChange({
                      ...value,
                      repeatEvery: defaultSuggested.repeatEvery || 8,
                      repeatOffset: defaultSuggested.repeatOffset || 7,
                    });
                  } else {
                    onChange({
                      ...value,
                      repeatEvery: null,
                      repeatOffset: null,
                    });
                  }
                }}
                className="h-3.5 w-3.5 rounded border-stone-300 text-red-800 focus:ring-red-700"
              />
              <span>{tr('Tự lặp chu kỳ', 'Repeat cycle')}</span>
            </label>

            {Boolean(value.repeatEvery && value.repeatEvery >= 1) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-stone-600">{tr('mỗi', 'every')}</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={disabled}
                  value={value.repeatEvery ?? 8}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(100, Math.floor(Number(e.target.value) || 8)));
                    onChange({ ...value, repeatEvery: n });
                  }}
                  className="w-14 rounded-md border border-stone-300 bg-white px-1.5 py-0.5 text-center font-bold text-stone-900"
                />
                <span className="text-stone-600">{tr('buổi, nhắc ở buổi thứ', 'sessions, at session')}</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={disabled}
                  value={value.repeatOffset ?? 7}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(100, Math.floor(Number(e.target.value) || 7)));
                    onChange({ ...value, repeatOffset: n });
                  }}
                  className="w-14 rounded-md border border-stone-300 bg-white px-1.5 py-0.5 text-center font-bold text-stone-900"
                />
              </div>
            )}
          </div>

          {previewList.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <span className="text-[11px] font-semibold text-stone-500">
                {tr('Sẽ nhắc:', 'Milestones:')}
              </span>
              {previewList.slice(0, 8).map((m) => (
                <span
                  key={m}
                  className="rounded-full border border-red-200 bg-white px-2 py-0.5 text-[10px] font-extrabold text-red-900"
                >
                  {tr(`Buổi ${m}`, `S${m}`)}
                </span>
              ))}
              {previewList.length > 8 && (
                <span className="text-[10px] font-semibold text-stone-500">...</span>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="text-[11px] text-stone-500">
          {tr(
            'Lớp này đang tắt nhắc họp phụ huynh tự động.',
            'Auto parent-meeting reminders are turned off for this class.'
          )}
        </p>
      )}
    </div>
  );
};

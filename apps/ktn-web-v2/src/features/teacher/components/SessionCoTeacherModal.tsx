import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  Check,
  ChevronDown,
  Loader2,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { CalendarDatePicker } from '@/components/ui/CalendarDatePicker';
import { ktnApi } from '@/services/api/ktnApiClient';
import { normalizeVietnameseText } from '@/lib/utils';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { formatVnDateShort } from '../utils/scheduleCalendarUtils';
import type { KtnTeacherColleague, KtnTeachingAssignment } from '@/types/ktn.types';

interface ParticipantDraft {
  id: string;
  role: 'native_teacher' | 'assistant';
  teacherEmail: string;
}

export interface SessionCoTeacherModalProps {
  open: boolean;
  classCode: string;
  className?: string;
  sessionNum: number | null;
  sessionDate: string;
  sessionStatus?: string;
  existingSessions?: Array<{
    sessionNum?: number | null;
    session_num?: number | null;
    sessionDate?: string | null;
    session_date?: string | null;
    status?: string | null;
  }>;
  startTime?: string;
  endTime?: string;
  existingProofUrl?: string;
  existingRecordingUrl?: string;
  existingCoTeachers?: KtnTeachingAssignment[];
  onClose: () => void;
  onSaved?: () => void;
}

interface SearchableColleaguePickerProps {
  idx: number;
  value: string;
  colleagues: KtnTeacherColleague[];
  disabled?: boolean;
  accent: 'blue' | 'amber';
  onChange: (email: string) => void;
}

const SearchableColleaguePicker: React.FC<SearchableColleaguePickerProps> = ({
  idx,
  value,
  colleagues,
  disabled = false,
  accent,
  onChange,
}) => {
  const { tr } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 300,
  });

  const inputWrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedColleague = useMemo(() => {
    const norm = (value || '').trim().toLowerCase();
    if (!norm) return null;
    return (
      colleagues.find(
        (c) =>
          (c.email || '').trim().toLowerCase() === norm ||
          (c.code || '').trim().toLowerCase() === norm
      ) || null
    );
  }, [colleagues, value]);

  const filteredColleagues = useMemo(() => {
    const qNorm = normalizeVietnameseText(searchQuery);
    if (!qNorm) return colleagues;
    const qCompact = qNorm.replace(/\s+/g, '').replace(/[-_.]/g, '');
    const qTokens = qNorm.split(' ').filter(Boolean);
    return colleagues.filter((col) => {
      const nameNorm = normalizeVietnameseText(col.name);
      const emailNorm = normalizeVietnameseText(col.email);
      const codeNorm = normalizeVietnameseText(col.code);
      const haystack = `${nameNorm} ${codeNorm} ${emailNorm}`;
      const haystackCompact = haystack.replace(/\s+/g, '').replace(/[-_.]/g, '');
      return (
        haystack.includes(qNorm) ||
        (qCompact.length > 0 && haystackCompact.includes(qCompact)) ||
        (qTokens.length > 0 && qTokens.every((tok) => haystack.includes(tok)))
      );
    });
  }, [colleagues, searchQuery]);

  const closeDropdown = () => {
    setIsOpen(false);
    setIsTyping(false);
    setSearchQuery('');
    setHighlightedIndex(-1);
  };

  useEffect(() => {
    if (!isOpen) return;

    const updatePosition = () => {
      if (!inputWrapRef.current) return;
      const rect = inputWrapRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const popWidth = Math.max(rect.width, Math.min(340, vw - 16));
      const popHeight = 250;
      const spaceBelow = vh - rect.bottom;
      const top =
        spaceBelow >= popHeight + 10 || rect.top < popHeight
          ? Math.min(vh - popHeight - 8, rect.bottom + 4)
          : Math.max(8, rect.top - popHeight - 4);
      const left = Math.max(8, Math.min(vw - popWidth - 8, rect.left));
      setCoords({ top, left, width: popWidth });
    };

    updatePosition();

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (inputWrapRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      closeDropdown();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('resize', updatePosition);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listRef.current) {
      const itemEl = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
      if (itemEl && typeof itemEl.scrollIntoView === 'function') {
        itemEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [isOpen, highlightedIndex]);

  const displayValue = useMemo(() => {
    if (isTyping) return searchQuery;
    if (selectedColleague) {
      return selectedColleague.code
        ? `${selectedColleague.name} (${selectedColleague.code})`
        : selectedColleague.name;
    }
    return '';
  }, [isTyping, searchQuery, selectedColleague]);

  const handleSelect = (email: string) => {
    onChange(email);
    closeDropdown();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else if (filteredColleagues.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredColleagues.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(Math.max(0, filteredColleagues.length - 1));
      } else if (filteredColleagues.length > 0) {
        setHighlightedIndex((prev) => (prev - 1 + filteredColleagues.length) % filteredColleagues.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (isOpen && highlightedIndex >= 0 && highlightedIndex < filteredColleagues.length) {
        handleSelect(filteredColleagues[highlightedIndex].email);
      } else if (isOpen && filteredColleagues.length === 1) {
        handleSelect(filteredColleagues[0].email);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeDropdown();
    } else if (e.key === 'Tab') {
      closeDropdown();
    }
  };

  const ringClass =
    accent === 'amber'
      ? 'border-amber-300 focus:border-amber-600 focus:ring-amber-500/20'
      : 'border-blue-300 focus:border-blue-700 focus:ring-blue-600/20';

  const activeOptionBg =
    accent === 'amber' ? 'bg-amber-50 text-amber-950' : 'bg-blue-50 text-blue-950';

  return (
    <div ref={inputWrapRef} className="relative min-w-0 flex-1">
      {/* Hidden native select for backward compatibility with automated selectors */}
      <select
        data-testid={`co-teacher-person-select-${idx}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      >
        <option value="">{tr('— Chọn giáo viên —', '— Choose teacher —')}</option>
        {colleagues.map((col) => (
          <option key={col.email} value={col.email}>
            {col.name} {col.code ? `(${col.code})` : ''}
          </option>
        ))}
      </select>

      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-stone-400" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          disabled={disabled}
          data-testid={`co-teacher-search-input-${idx}`}
          value={displayValue}
          placeholder={tr('Gõ tên, mã GV hoặc email để tìm...', 'Type name, code or email to search...')}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          onFocus={() => {
            if (!disabled) {
              setIsOpen(true);
              inputRef.current?.select();
            }
          }}
          onClick={() => {
            if (!disabled && !isOpen) {
              setIsOpen(true);
              inputRef.current?.select();
            }
          }}
          onChange={(e) => {
            setIsTyping(true);
            setSearchQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
            setHighlightedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          className={`min-h-[40px] w-full rounded-xl border bg-white pl-8 pr-14 text-xs font-bold text-stone-900 placeholder:font-medium placeholder:text-stone-400 focus:outline-none focus:ring-2 disabled:bg-stone-100 sm:text-[13px] ${ringClass}`}
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {(value || searchQuery) && !disabled && (
            <button
              type="button"
              data-testid={`co-teacher-clear-person-${idx}`}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                setSearchQuery('');
                setIsTyping(false);
                inputRef.current?.focus();
              }}
              aria-label={tr('Xóa lựa chọn', 'Clear selection')}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              if (isOpen) {
                closeDropdown();
              } else {
                setIsOpen(true);
                inputRef.current?.focus();
              }
            }}
            aria-label={tr('Mở danh sách giáo viên', 'Toggle teacher list')}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={dropdownRef}
            data-testid={`co-teacher-dropdown-${idx}`}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            className="z-[90] overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50 px-3 py-1.5 text-[10.5px] font-bold text-stone-500">
              <span>
                {filteredColleagues.length > 0
                  ? tr(`Tìm thấy ${filteredColleagues.length} giáo viên`, `${filteredColleagues.length} teachers found`)
                  : tr('Không có kết quả phù hợp', 'No matching teachers')}
              </span>
              <span>{tr('Chạm để chọn', 'Tap to select')}</span>
            </div>
            <ul
              ref={listRef}
              role="listbox"
              className="max-h-56 divide-y divide-stone-100 overflow-y-auto p-1"
            >
              {filteredColleagues.length === 0 ? (
                <li className="px-3 py-4 text-center text-xs font-medium text-stone-500">
                  {tr('Không tìm thấy giáo viên hoặc trợ giảng phù hợp.', 'No matching teacher found.')}
                </li>
              ) : (
                filteredColleagues.map((col, oIdx) => {
                  const isSelected =
                    (col.email || '').trim().toLowerCase() === (value || '').trim().toLowerCase();
                  const isHighlighted = oIdx === highlightedIndex;
                  return (
                    <li
                      key={col.email}
                      role="option"
                      aria-selected={isSelected}
                      data-testid={`co-teacher-option-${idx}-${col.code || col.email}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleSelect(col.email);
                      }}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors ${
                        isSelected
                          ? activeOptionBg
                          : isHighlighted
                            ? 'bg-stone-100 text-stone-900'
                            : 'text-stone-800 hover:bg-stone-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-extrabold text-stone-900 sm:text-[13px]">
                            {col.name}
                          </span>
                          {col.code && (
                            <span className="shrink-0 rounded bg-stone-200/80 px-1.5 py-0.5 text-[10px] font-extrabold text-stone-700">
                              {col.code}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-stone-500">
                          {col.email}
                        </p>
                      </div>
                      {isSelected && <Check className="h-4 w-4 shrink-0 text-emerald-700" />}
                    </li>
                  );
                })
              )}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
};

export const SessionCoTeacherModal: React.FC<SessionCoTeacherModalProps> = ({
  open,
  classCode,
  className,
  sessionNum,
  sessionDate,
  sessionStatus,
  existingSessions = [],
  startTime,
  endTime,
  existingProofUrl = '',
  existingRecordingUrl = '',
  existingCoTeachers = [],
  onClose,
  onSaved,
}) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const [participants, setParticipants] = useState<ParticipantDraft[]>([
    { id: 'p-1', role: 'assistant', teacherEmail: '' },
  ]);
  const [sessionDateInput, setSessionDateInput] = useState<string>(sessionDate);
  const [notes, setNotes] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [cancellingId, setCancellingId] = useState<string>('');

  const colleaguesQuery = useQuery<KtnTeacherColleague[]>({
    queryKey: ['teacher-colleagues'],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTeacherColleagues !== 'function') {
        return user?.email
          ? [{ code: 'GV-01', name: user.name || 'Giáo viên', email: user.email }]
          : [];
      }
      return ktnApi.getTeacherColleagues();
    },
    enabled: open,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (!open) return;
    setParticipants([{ id: 'p-1', role: 'assistant', teacherEmail: '' }]);
    setSessionDateInput(String(sessionDate || '').trim().slice(0, 10));
    setNotes('');
    setErrorMsg('');
    setCancellingId('');
  }, [open, classCode, sessionDate, existingProofUrl, existingRecordingUrl]);

  const effectiveSessionDate = (sessionDateInput || sessionDate || '').trim().slice(0, 10);
  const matchedDateSession = useMemo(() => {
    if (!effectiveSessionDate) return null;
    return (
      existingSessions.find(
        (s) => String(s?.session_date || s?.sessionDate || '').trim().slice(0, 10) === effectiveSessionDate
      ) || null
    );
  }, [existingSessions, effectiveSessionDate]);
  const resolvedSessionNumForSubmit = matchedDateSession
    ? Number(matchedDateSession.session_num || matchedDateSession.sessionNum || 0) || null
    : effectiveSessionDate === String(sessionDate || '').trim().slice(0, 10)
    ? sessionNum
    : null;
  const isSelectedDateAlreadyTaught = Boolean(
    matchedDateSession?.status === 'taught' ||
      (effectiveSessionDate === String(sessionDate || '').trim().slice(0, 10) && sessionStatus === 'taught')
  );

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveSessionDate)) {
        throw new Error(tr('Vui lòng chọn ngày học áp dụng hợp lệ.', 'Please choose a valid lesson date.'));
      }
      const validParticipants = participants
        .filter((p) => Boolean(p.teacherEmail.trim()))
        .map((p) => ({ role: p.role, teacherEmail: p.teacherEmail.trim() }));
      if (validParticipants.length === 0) {
        throw new Error(tr('Vui lòng chọn ít nhất 1 giáo viên.', 'Please choose at least one teacher.'));
      }

      if (isDemoMode) {
        return { ok: true, assignments: [] };
      }

      const isSameAsCallerSession = effectiveSessionDate === String(sessionDate || '').trim().slice(0, 10);
      return ktnApi.addSessionCoTeachers({
        classCode,
        sessionNum: resolvedSessionNumForSubmit,
        sessionDate: effectiveSessionDate,
        startTime,
        endTime,
        participants: validParticipants,
        replacesPrimaryCredit: validParticipants.some((p) => p.role === 'native_teacher'),
        proofImageUrl: isSameAsCallerSession ? existingProofUrl.trim() || undefined : undefined,
        recordingUrl: isSameAsCallerSession ? existingRecordingUrl.trim() || undefined : undefined,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      addToast({
        title: tr(
          `Đã phân công GV bản ngữ / Trợ giảng cho ${classCode}`,
          `Assigned Native Teacher / TA for ${classCode}`
        ),
        variant: 'success',
      });
      onSaved?.();
      onClose();
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Không lưu được thông tin.', 'Could not save co-teachers.')
      );
    },
  });

  const handleCancelExisting = async (assignmentId: string) => {
    setErrorMsg('');
    setCancellingId(assignmentId);
    try {
      if (!isDemoMode) {
        await ktnApi.cancelSessionCoTeacher({ assignmentId });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] }),
        queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] }),
        queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] }),
      ]);
      addToast({
        title: tr('Đã thu hồi phân công buổi đặc biệt', 'Co-teacher request cancelled'),
        variant: 'success',
      });
      onSaved?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Không thu hồi được phân công.', 'Could not cancel request.')
      );
    } finally {
      setCancellingId('');
    }
  };

  if (!open) return null;

  const colleagues = colleaguesQuery.data || [];
  const hasNativeSelected = participants.some((p) => p.role === 'native_teacher');
  const myEmail = String(user?.email || '').trim().toLowerCase();
  const visibleExistingCoTeachers = existingCoTeachers.filter(
    (ct) => !effectiveSessionDate || !ct.sessionDate || ct.sessionDate === effectiveSessionDate
  );
  const hasNativeLeadOnSelectedDate =
    participants.some(
      (p) => p.role === 'native_teacher' && p.teacherEmail.trim().toLowerCase() !== myEmail
    ) ||
    visibleExistingCoTeachers.some(
      (ct) =>
        ct.assignmentType === 'native_teacher' &&
        ct.status !== 'cancelled' &&
        ct.status !== 'rejected' &&
        ct.assignedTeacherEmail?.toLowerCase() !== myEmail
    );

  return (
    <div
      data-testid="co-teacher-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitMutation.isPending) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3"
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="co-teacher-modal"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-800">
              <UserPlus className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-extrabold text-stone-900 sm:text-base">
                {tr('Thêm Bản ngữ / Trợ giảng', 'Add Native Teacher / TA')}
              </h2>
              <p className="truncate text-[11px] font-medium text-stone-500">
                {classCode}
                {resolvedSessionNumForSubmit ? ` · Buổi ${resolvedSessionNumForSubmit}` : ''}
                {effectiveSessionDate ? ` · ${formatVnDateShort(effectiveSessionDate)}` : ''}
                {className ? ` · ${className}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitMutation.isPending}
            aria-label={tr('Đóng', 'Close')}
            className="inline-flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setErrorMsg('');
            submitMutation.mutate();
          }}
          className="mt-3 space-y-3"
        >
          <div>
            <label
              htmlFor="co-teacher-date-input-trigger"
              className="mb-1 block text-xs font-extrabold text-stone-800"
            >
              {tr('Ngày học áp dụng (DD/MM/YYYY)', 'Session date (DD/MM/YYYY)')}
            </label>
            <CalendarDatePicker
              testId="co-teacher-date-input"
              ariaLabel={tr('Ngày học áp dụng Bản ngữ / Trợ giảng', 'Co-teacher session date')}
              value={effectiveSessionDate}
              disabled={submitMutation.isPending}
              onChange={(d) => {
                setErrorMsg('');
                setSessionDateInput(d);
              }}
            />
          </div>

          {isSelectedDateAlreadyTaught && (
            <div
              data-testid="co-teacher-taught-date-warning"
              className="rounded-xl border border-amber-200 bg-amber-50/85 px-3 py-2 text-xs font-semibold leading-snug text-amber-950"
            >
              {tr(
                `Buổi ngày ${formatVnDateShort(effectiveSessionDate)} đã chấm Đã dạy. Nếu đây là lịch cho buổi khác (VD buổi sắp tới), hãy chọn lại đúng ngày ở trên.`,
                `Session on ${formatVnDateShort(effectiveSessionDate)} is already marked taught. Pick the right date above if adding for another lesson.`
              )}
            </div>
          )}

          {visibleExistingCoTeachers.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-stone-200 bg-stone-50 p-2.5">
              <p className="text-[11px] font-bold text-stone-700">
                {tr('Đã ghi nhận trong buổi này:', 'Recorded on this session:')}
              </p>
              {visibleExistingCoTeachers.map((ct) => (
                <div
                  key={ct.id}
                  data-testid={`existing-co-teacher-${ct.id}`}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate font-semibold text-stone-800">
                    {ct.assignmentType === 'native_teacher'
                      ? tr('GV bản ngữ:', 'Native:')
                      : tr('Trợ giảng:', 'TA:')}{' '}
                    {ct.assignedTeacherName || ct.assignedTeacherEmail}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        ct.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-900'
                          : ct.status === 'rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : ct.status === 'pending_approval'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-indigo-100 text-indigo-900'
                      }`}
                    >
                      {ct.status === 'completed'
                        ? tr('✓ Đã dạy', '✓ Taught')
                        : ct.status === 'rejected'
                          ? tr('Từ chối', 'Rejected')
                          : ct.status === 'pending_approval'
                            ? tr('Chờ duyệt', 'Pending')
                            : tr('Đã phân công', 'Assigned')}
                    </span>
                    {ct.status !== 'completed' && (
                      <button
                        type="button"
                        data-testid={`co-teacher-cancel-btn-${ct.id}`}
                        disabled={cancellingId === ct.id || submitMutation.isPending}
                        onClick={() => void handleCancelExisting(ct.id)}
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        {cancellingId === ct.id ? tr('Đang hủy...', '...') : tr('Thu hồi', 'Withdraw')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-stone-800">
                {tr('Chọn GV bản ngữ / Trợ giảng', 'Select Native Teacher / TA')}
              </span>
              <button
                type="button"
                data-testid="co-teacher-add-row-btn"
                onClick={() =>
                  setParticipants((prev) => [
                    ...prev,
                    {
                      id: `p-${Date.now()}-${prev.length + 1}`,
                      role: prev.some((x) => x.role === 'assistant') ? 'native_teacher' : 'assistant',
                      teacherEmail: '',
                    },
                  ])
                }
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-[11px] font-bold text-stone-700 hover:bg-stone-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{tr('Thêm người', 'Add row')}</span>
              </button>
            </div>

            {participants.map((row, idx) => {
              const isNative = row.role === 'native_teacher';
              return (
                <div
                  key={row.id}
                  className={`space-y-2.5 rounded-xl border-2 p-3 ${
                    isNative
                      ? 'border-amber-400/80 bg-amber-50/40'
                      : 'border-blue-400/80 bg-blue-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    {/* Hidden native select for backward compatibility */}
                    <select
                      data-testid={`co-teacher-role-select-${idx}`}
                      value={row.role}
                      onChange={(e) => {
                        const nextRole =
                          e.target.value === 'native_teacher' ? 'native_teacher' : 'assistant';
                        setParticipants((prev) =>
                          prev.map((p) => (p.id === row.id ? { ...p, role: nextRole } : p))
                        );
                      }}
                      tabIndex={-1}
                      aria-hidden="true"
                      className="sr-only"
                    >
                      <option value="assistant">{tr('Trợ giảng', 'Teaching Assistant')}</option>
                      <option value="native_teacher">{tr('GV bản ngữ', 'Native Teacher')}</option>
                    </select>

                    <div className="inline-flex flex-1 rounded-xl border border-stone-200 bg-white p-0.5 sm:flex-initial">
                      <button
                        type="button"
                        data-testid={`co-teacher-role-btn-${idx}-assistant`}
                        onClick={() =>
                          setParticipants((prev) =>
                            prev.map((p) => (p.id === row.id ? { ...p, role: 'assistant' } : p))
                          )
                        }
                        className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors sm:flex-initial ${
                          row.role === 'assistant'
                            ? 'bg-blue-700 text-white shadow-2xs'
                            : 'text-stone-600 hover:bg-stone-100'
                        }`}
                      >
                        {tr('Trợ giảng', 'Teaching Assistant')}
                      </button>
                      <button
                        type="button"
                        data-testid={`co-teacher-role-btn-${idx}-native_teacher`}
                        onClick={() =>
                          setParticipants((prev) =>
                            prev.map((p) => (p.id === row.id ? { ...p, role: 'native_teacher' } : p))
                          )
                        }
                        className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors sm:flex-initial ${
                          row.role === 'native_teacher'
                            ? 'bg-amber-600 text-white shadow-2xs'
                            : 'text-stone-600 hover:bg-stone-100'
                        }`}
                      >
                        {tr('GV bản ngữ', 'Native Teacher')}
                      </button>
                    </div>

                    {participants.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setParticipants((prev) => prev.filter((p) => p.id !== row.id))
                        }
                        aria-label={tr('Bỏ dòng', 'Remove row')}
                        className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-500 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <SearchableColleaguePicker
                      idx={idx}
                      value={row.teacherEmail}
                      colleagues={colleagues}
                      accent={isNative ? 'amber' : 'blue'}
                      onChange={(email) =>
                        setParticipants((prev) =>
                          prev.map((p) => (p.id === row.id ? { ...p, teacherEmail: email } : p))
                        )
                      }
                    />
                    {myEmail && row.role === 'assistant' && hasNativeLeadOnSelectedDate && (
                      <button
                        type="button"
                        data-testid={`co-teacher-pick-self-${idx}`}
                        onClick={() =>
                          setParticipants((prev) =>
                            prev.map((p) => (p.id === row.id ? { ...p, teacherEmail: myEmail } : p))
                          )
                        }
                        className="inline-flex min-h-[40px] shrink-0 items-center rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-extrabold text-blue-900 hover:bg-blue-100"
                        title={tr('Tôi làm Trợ giảng đi cùng GV Bản ngữ', 'I assist the Native Teacher')}
                      >
                        {tr('Tôi làm TG', 'Me (TA)')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div
            data-testid="co-teacher-photo-reminder"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950"
          >
            <Camera className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="space-y-1 leading-snug">
              {hasNativeSelected && (
                <label className="flex items-start gap-1.5 font-semibold">
                  <input
                    type="checkbox"
                    data-testid="co-teacher-replaces-primary-checkbox"
                    checked={true}
                    readOnly
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded accent-amber-700"
                  />
                  <span>
                    {tr(
                      'GV bản ngữ tính công chính (0 công chính cho GV lớp). Nếu hỗ trợ, chọn thêm TG = Tôi làm TG.',
                      'Native teacher holds primary credit (0 for homeroom). If assisting, add yourself as TA.'
                    )}
                  </span>
                </label>
              )}
              <p className="font-medium">
                {tr(
                  'Chụp ảnh lớp có đầy đủ các thành viên (bạn, GV bản ngữ, trợ giảng, học sinh) ở bước hoàn thành buổi học.',
                  'Capture a class photo with all participants (you, Native Teacher, TA, students) when completing the session.'
                )}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                tr('Bận việc đột xuất / Xin đổi lịch', 'Urgent schedule conflict'),
                tr('Buổi luyện nói cùng GV bản ngữ', 'Speaking session with Native Teacher'),
                tr('Cần trợ giảng hỗ trợ HS mới', 'Need TA support for new students'),
              ].map((preset, chipIdx) => (
                <button
                  key={chipIdx}
                  type="button"
                  data-testid={`co-teacher-reason-chip-${chipIdx}`}
                  onClick={() => setNotes(preset)}
                  className="inline-flex min-h-[30px] items-center rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-semibold text-stone-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-900"
                >
                  + {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              data-testid="co-teacher-notes-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tr('Ghi chú buổi học (tùy chọn)...', 'Optional note...')}
              className="min-h-[38px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900"
            />
          </div>

          {errorMsg && (
            <p
              role="alert"
              data-testid="co-teacher-modal-error"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
            >
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-stone-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitMutation.isPending}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              data-testid="co-teacher-submit-btn"
              disabled={submitMutation.isPending}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-red-800 px-4 text-xs font-extrabold text-white hover:bg-red-900 disabled:opacity-60"
            >
              {submitMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{tr('Đang lưu...', 'Saving...')}</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>{tr('Lưu phân công', 'Save assignment')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

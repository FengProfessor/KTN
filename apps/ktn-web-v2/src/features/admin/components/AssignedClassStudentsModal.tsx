import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { KtnStudentRecord } from '@/types/ktn.types';
import { ktnApi } from '@/services/api/ktnApiClient';
import { normalizeVietnameseText } from '@/lib/utils';
import { useI18n } from '@/i18n';

export interface AssignedClassSummary {
  id: string;
  name: string;
  scheduleText?: string;
  studentCount?: number;
}

export interface AssignedClassStudentsModalProps {
  open: boolean;
  classInfo: AssignedClassSummary | null;
  teacherName?: string;
  onClose: () => void;
  onLoadClassStudents?: (
    classCode: string,
    signal?: AbortSignal,
    forceRefresh?: boolean
  ) => Promise<KtnStudentRecord[]>;
  onOpenStudentProfile?: (student: KtnStudentRecord) => void;
}

function getStudentStatusMeta(
  student: KtnStudentRecord,
  tr: (vi: string, en: string) => string
): { label: string; badgeClass: string } {
  const lifecycle = String(student.lifecycleStatus || '').toLowerCase();
  const account = String(student.accountStatus || student.account_status || '').toLowerCase();

  if (lifecycle === 'suspended' || account === 'suspended' || account === 'locked') {
    return {
      label: tr('Tạm khóa', 'Suspended'),
      badgeClass: 'bg-red-100 text-red-900',
    };
  }
  if (account === 'pending_activation' || account === 'pending') {
    return {
      label: tr('Chờ kích hoạt', 'Pending'),
      badgeClass: 'bg-amber-100 text-amber-900',
    };
  }
  return {
    label: tr('Đang hoạt động', 'Active'),
    badgeClass: 'bg-emerald-100 text-emerald-900',
  };
}

export const AssignedClassStudentsModal: React.FC<AssignedClassStudentsModalProps> = ({
  open,
  classInfo,
  teacherName,
  onClose,
  onLoadClassStudents,
  onOpenStudentProfile,
}) => {
  const { tr } = useI18n();
  const [students, setStudents] = useState<KtnStudentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const forceRefreshNextRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);

  const loadCallbackRef = useRef(onLoadClassStudents);
  loadCallbackRef.current = onLoadClassStudents;
  const trRef = useRef(tr);
  trRef.current = tr;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Reset search & load class roster whenever modal opens or class changes
  useEffect(() => {
    if (!open || !classInfo?.id) {
      setQuery('');
      setError(null);
      return;
    }

    const controller = new AbortController();
    const forceRefresh = forceRefreshNextRef.current;
    forceRefreshNextRef.current = false;

    setLoading(true);
    setError(null);

    const loader = loadCallbackRef.current
      ? loadCallbackRef.current(classInfo.id, controller.signal, forceRefresh)
      : ktnApi
          .searchStudents(
            { classCode: classInfo.id, limit: 500, offset: 0 },
            controller.signal
          )
          .then((res) => (Array.isArray(res?.items) ? res.items : []));

    loader
      .then((rows) => {
        if (controller.signal.aborted) return;
        setStudents(Array.isArray(rows) ? rows : []);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(
          err instanceof Error && err.message
            ? err.message
            : trRef.current(
                'Không thể tải danh sách học viên của lớp này.',
                'Failed to load students for this class.'
              )
        );
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [open, classInfo?.id, refreshNonce]);

  // Clear local list when switching target class so stale rows don't flash
  useEffect(() => {
    setStudents([]);
    setQuery('');
    setCopiedKey(null);
  }, [classInfo?.id]);

  // Escape closes ONLY this pop-up without closing parent TeacherDetailDrawer
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose]);

  const filteredStudents = useMemo(() => {
    const q = normalizeVietnameseText(query);
    if (!q) return students;
    return students.filter((stu) => {
      const hay = normalizeVietnameseText(
        [stu.name, stu.email, stu.code, stu.phone].filter(Boolean).join(' ')
      );
      return hay.includes(q);
    });
  }, [students, query]);

  const triggerCopyFeedback = useCallback((key: string) => {
    setCopiedKey(key);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey(null);
    }, 1800);
  }, []);

  const handleCopyText = useCallback(
    (text: string, key: string) => {
      if (!text) return;
      try {
        navigator.clipboard?.writeText(text).catch(() => {});
      } catch {
        // ignore clipboard unavailability
      }
      triggerCopyFeedback(key);
    },
    [triggerCopyFeedback]
  );

  const handleCopyAllEmails = useCallback(() => {
    const emails = filteredStudents
      .map((s) => String(s.email || '').trim())
      .filter(Boolean);
    if (emails.length === 0) return;
    handleCopyText(emails.join('\n'), '__ALL__');
  }, [filteredStudents, handleCopyText]);

  if (!open || !classInfo) return null;

  const displayCount = loading ? classInfo.studentCount ?? students.length : students.length;

  return (
    <div
      data-testid="assigned-class-students-modal"
      role="dialog"
      aria-modal="true"
      aria-label={tr(
        `Danh sách học viên lớp ${classInfo.id}`,
        `Student roster for class ${classInfo.id}`
      )}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-[#FAF8F5] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-red-800 px-2 py-0.5 font-mono text-xs font-extrabold text-white">
                {classInfo.id}
              </span>
              <h3 className="truncate font-display text-sm font-extrabold text-stone-900 sm:text-base">
                {classInfo.name}
              </h3>
              <span
                data-testid="class-roster-count-pill"
                className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold text-stone-700"
              >
                <Users className="h-3 w-3 text-red-800" />
                {tr(`${displayCount} học viên`, `${displayCount} students`)}
              </span>
            </div>

            <p className="mt-1 truncate text-xs text-stone-500">
              {teacherName ? (
                <span>
                  {tr('GV phụ trách:', 'Teacher:')} <strong className="text-stone-700">{teacherName}</strong>
                  {classInfo.scheduleText ? ` · ${classInfo.scheduleText}` : ''}
                </span>
              ) : (
                classInfo.scheduleText || tr('Danh sách tài khoản học viên', 'Student account roster')
              )}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="class-roster-refresh-btn"
              onClick={() => {
                forceRefreshNextRef.current = true;
                setRefreshNonce((n) => n + 1);
              }}
              disabled={loading}
              aria-label={tr('Tải lại danh sách', 'Refresh roster')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-600 transition-colors hover:bg-stone-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              data-testid="class-roster-close-btn"
              onClick={onClose}
              aria-label={tr('Đóng', 'Close')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-600 transition-colors hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Quick Search Bar */}
        <div className="border-b border-stone-200 bg-white/80 px-4 py-2.5 sm:px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              data-testid="class-roster-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr(
                'Tìm tên học viên, tên tài khoản (email), mã học viên...',
                'Search student name, account email, code...'
              )}
              className="h-9 w-full rounded-xl border border-stone-200 bg-white pr-3 pl-8 text-xs font-medium text-stone-900 placeholder:text-stone-400 focus:border-red-800 focus:outline-none"
            />
          </div>
        </div>

        {/* Roster Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {loading ? (
            <div
              data-testid="class-roster-loading"
              className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white p-6"
            >
              <Loader2 className="h-6 w-6 animate-spin text-red-800" />
              <p className="text-xs font-semibold text-stone-500">
                {tr('Đang tải danh sách học viên...', 'Loading student roster...')}
              </p>
            </div>
          ) : error ? (
            <div
              data-testid="class-roster-error"
              className="flex min-h-[160px] flex-col items-center justify-center gap-3 rounded-xl border border-red-200 bg-white p-6 text-center"
            >
              <p className="text-xs font-semibold text-red-800">{error}</p>
              <button
                type="button"
                onClick={() => {
                  forceRefreshNextRef.current = true;
                  setRefreshNonce((n) => n + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{tr('Thử lại', 'Retry')}</span>
              </button>
            </div>
          ) : filteredStudents.length === 0 ? (
            <div
              data-testid="class-roster-empty"
              className="flex min-h-[160px] flex-col items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white p-6 text-center"
            >
              <Users className="h-7 w-7 text-stone-300" />
              <p className="text-xs font-bold text-stone-700">
                {students.length === 0
                  ? tr('Lớp này chưa có học viên nào.', 'No students enrolled in this class yet.')
                  : tr('Không tìm thấy học viên phù hợp.', 'No matching students found.')}
              </p>
            </div>
          ) : (
            <div data-testid="assigned-class-students-list" className="space-y-2">
              {filteredStudents.map((stu, idx) => {
                const statusMeta = getStudentStatusMeta(stu, tr);
                const emailCopied = copiedKey === stu.email;
                return (
                  <div
                    key={stu.email || `${stu.code}-${idx}`}
                    data-testid={`class-roster-student-${stu.email}`}
                    className="flex flex-col justify-between gap-2.5 rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-stone-100 px-1 font-mono text-[10px] font-bold text-stone-600">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-extrabold text-stone-900 sm:text-sm">
                          {stu.name || tr('Chưa cập nhật tên', 'Unnamed student')}
                        </span>
                        {stu.code && (
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-stone-700">
                            {stu.code}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span className="inline-flex min-w-0 items-center gap-1 text-stone-700">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-red-800" />
                          <span className="text-[11px] font-medium text-stone-500">
                            {tr('TK:', 'Account:')}
                          </span>
                          <span className="truncate font-mono text-xs font-bold text-stone-900">
                            {stu.email}
                          </span>
                        </span>

                        {stu.phone && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                            <Phone className="h-3 w-3 text-stone-400" />
                            <span>{stu.phone}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                      <button
                        type="button"
                        data-testid={`class-roster-copy-email-${stu.email}`}
                        aria-label={
                          emailCopied
                            ? tr('Đã sao chép email', 'Email copied')
                            : tr('Sao chép email', 'Copy email')
                        }
                        title={
                          emailCopied
                            ? tr('Đã sao chép email', 'Email copied')
                            : tr('Sao chép email', 'Copy email')
                        }
                        onClick={() => handleCopyText(stu.email, stu.email)}
                        className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-lg border transition-colors ${
                          emailCopied
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        {emailCopied ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {onOpenStudentProfile && (
                        <button
                          type="button"
                          data-testid={`class-roster-open-student-${stu.email}`}
                          onClick={() => onOpenStudentProfile(stu)}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-red-200 bg-red-50/80 px-2.5 py-1 text-[11px] font-bold text-red-900 transition-colors hover:bg-red-100"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>{tr('Xem hồ sơ', 'Profile')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-white px-4 py-2.5 sm:px-5">
          <span className="text-[11px] font-medium text-stone-500">
            {query.trim()
              ? tr(
                  `Hiển thị ${filteredStudents.length} / ${students.length} học viên`,
                  `Showing ${filteredStudents.length} / ${students.length} students`
                )
              : tr(
                  `Tổng cộng ${students.length} học viên trong lớp`,
                  `Total ${students.length} students in class`
                )}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="class-roster-copy-all-emails-btn"
              disabled={filteredStudents.length === 0}
              onClick={handleCopyAllEmails}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-40"
            >
              {copiedKey === '__ALL__' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                  <span className="text-emerald-800">{tr('Đã sao chép tất cả', 'Copied all')}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>{tr('Sao chép tất cả email', 'Copy all emails')}</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="class-roster-footer-close-btn"
              onClick={onClose}
              className="inline-flex min-h-[34px] items-center rounded-xl bg-stone-900 px-3.5 py-1 text-xs font-bold text-white hover:bg-stone-800"
            >
              {tr('Đóng', 'Close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

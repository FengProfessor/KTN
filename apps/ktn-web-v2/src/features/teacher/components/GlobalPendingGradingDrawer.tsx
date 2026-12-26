import React, { useEffect, useMemo, useState } from 'react';
import { Clock, X, ChevronRight, FileCheck2 } from 'lucide-react';
import { useI18n } from '@/i18n';
import { CANONICAL_IZTEACH_COURSE_TITLES, formatChatTimestamp } from '@/lib/utils';
import type { KtnHomework } from '@/types/ktn.types';

interface GlobalPendingGradingDrawerProps {
  pendingHomeworks: KtnHomework[];
  onSelectHomework: (hw: KtnHomework, orderedList?: KtnHomework[]) => void;
}

export const GlobalPendingGradingPillAndDrawer: React.FC<GlobalPendingGradingDrawerProps> = ({
  pendingHomeworks,
  onSelectHomework,
}) => {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const sortedPending = useMemo(
    () =>
      [...pendingHomeworks]
        .filter((h) => h.status === 'pending' || (h.status as string) === 'submitted')
        .sort(
          (a, b) =>
            (Date.parse(a.submitted_at || '') || 0) - (Date.parse(b.submitted_at || '') || 0)
        ),
    [pendingHomeworks]
  );

  const count = sortedPending.length;

  return (
    <>
      <button
        type="button"
        data-testid="global-pending-grading-pill"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors ${
          count > 0
            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
        }`}
      >
        <FileCheck2 className="h-3.5 w-3.5 text-amber-700" />
        <span>{tr(`Chờ chấm (${count})`, `Pending (${count})`)}</span>
      </button>

      {open && (
        <div
          data-testid="global-pending-grading-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
        >
          <div
            role="dialog"
            aria-modal="true"
            data-testid="global-pending-grading-drawer"
            className="flex h-full w-full max-w-md flex-col border-l border-stone-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-4 py-3">
              <h2 className="font-display text-sm font-extrabold text-stone-900">
                {tr(`Bài tập chờ chấm (${count})`, `Pending Grading (${count})`)}
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200"
                aria-label={tr('Đóng', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 divide-y divide-stone-100 overflow-y-auto">
              {sortedPending.length === 0 ? (
                <div className="p-8 text-center text-xs text-stone-500">
                  {tr('Tuyệt vời! Hiện không còn bài nào chờ chấm.', 'All caught up! Zero pending submissions.')}
                </div>
              ) : (
                sortedPending.map((hw) => {
                  const clsCode =
                    hw.class_code ||
                    (String(hw.course_id || '').toUpperCase().startsWith('CLASS_')
                      ? String(hw.course_id).slice(6).toUpperCase()
                      : '');
                  const sNum =
                    hw.lesson_num >= 100 ? Math.floor(hw.lesson_num / 100) : hw.lesson_num;
                  const courseLabel =
                    !clsCode && hw.course_id
                      ? CANONICAL_IZTEACH_COURSE_TITLES[String(hw.course_id).toLowerCase()]
                          ?.shortTitle || tr('Khóa học Web', 'Web Course')
                      : '';
                  return (
                    <button
                      key={hw.id}
                      type="button"
                      data-testid={`pending-drawer-item-${hw.id}`}
                      onClick={() => {
                        setOpen(false);
                        onSelectHomework(hw, sortedPending);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-amber-50/60"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-extrabold text-stone-900">
                            {hw.student_name}
                          </span>
                          {clsCode ? (
                            <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-bold text-stone-700">
                              {clsCode} · B{sNum}
                            </span>
                          ) : (
                            courseLabel && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                {courseLabel} · {tr('Bài', 'L')} {sNum}
                              </span>
                            )
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-stone-600">
                          {hw.lesson_title}
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-stone-400">
                          <Clock className="h-3 w-3" />
                          {formatChatTimestamp(hw.submitted_at)}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

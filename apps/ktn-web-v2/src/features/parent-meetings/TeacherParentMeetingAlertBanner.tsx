import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarHeart, Layers } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';
import { formatVnDateDisplay, type ParentMeetingClassSummary } from './parentMeetingUtils';
import { TeacherParentMeetingsModal } from './TeacherParentMeetingsModal';

export interface TeacherParentMeetingAlertBannerProps {
  onOpenClassModal?: (classCode?: string | null) => void;
}

function sortUrgency(a: ParentMeetingClassSummary, b: ParentMeetingClassSummary): number {
  const rank = (c: ParentMeetingClassSummary) => {
    if (c.statusKey === 'overdue') return 0;
    if (c.isMeetingToday) return 1;
    if (c.scheduledDate) return 2;
    return 3;
  };
  return rank(a) - rank(b) || a.classCode.localeCompare(b.classCode);
}

export const TeacherParentMeetingAlertBanner: React.FC<TeacherParentMeetingAlertBannerProps> = ({
  onOpenClassModal,
}) => {
  const { tr } = useI18n();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const [modalClassCode, setModalClassCode] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const myMeetingsQuery = useQuery({
    queryKey: ['parent-meetings-my-classes', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getMyParentMeetings !== 'function') {
        return null;
      }
      try {
        return await ktnApi.getMyParentMeetings();
      } catch {
        return null;
      }
    },
    enabled:
      Boolean(user) &&
      !isDemoMode &&
      (user?.role === 'teacher' || user?.role === 'admin'),
    staleTime: 60_000,
    retry: false,
  });

  const allClasses = myMeetingsQuery.data?.classes || [];
  const dueClasses = useMemo(
    () =>
      allClasses
        .filter((c) => c.statusKey === 'due' || c.statusKey === 'overdue')
        .sort(sortUrgency),
    [allClasses]
  );

  if (dueClasses.length === 0) return null;

  const overdueCount = dueClasses.filter((c) => c.statusKey === 'overdue').length;
  const visibleChips = dueClasses.slice(0, 3);
  const remainingCount = Math.max(0, dueClasses.length - visibleChips.length);

  const handleOpen = (code?: string | null) => {
    if (onOpenClassModal) {
      onOpenClassModal(code || dueClasses[0]?.classCode || null);
      return;
    }
    setModalClassCode(code || dueClasses[0]?.classCode || null);
    setModalOpen(true);
  };

  return (
    <>
      <div
        data-testid="teacher-pm-alert-banner"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 shadow-2xs ${
          overdueCount > 0
            ? 'border-rose-300 bg-rose-50/85'
            : 'border-amber-300 bg-amber-50/85'
        }`}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
          {overdueCount > 0 ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-700" />
          ) : (
            <CalendarHeart className="h-3.5 w-3.5 shrink-0 text-red-800" />
          )}
          <span className="font-extrabold text-stone-900">
            {overdueCount > 0
              ? tr(
                  `Họp PH (${dueClasses.length} lớp · ${overdueCount} quá hạn):`,
                  `Parent meetings (${dueClasses.length} · ${overdueCount} overdue):`
                )
              : tr(
                  `Họp PH tuần này (${dueClasses.length} lớp):`,
                  `Parent meetings (${dueClasses.length}):`
                )}
          </span>

          {visibleChips.map((cls) => {
            const shortSched = cls.scheduledDate
              ? formatVnDateDisplay(cls.scheduledDate).slice(0, 5)
              : '';
            const chipTag =
              cls.statusKey === 'overdue'
                ? tr('Quá hạn', 'Overdue')
                : cls.isMeetingToday
                  ? tr('Hôm nay', 'Today')
                  : shortSched
                    ? shortSched
                    : cls.activeDueEvent
                      ? `B${cls.activeDueEvent.milestoneSession}`
                      : '';
            return (
              <button
                key={cls.classCode}
                type="button"
                data-testid={`teacher-pm-banner-chip-${cls.classCode}`}
                onClick={() => handleOpen(cls.classCode)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                  cls.statusKey === 'overdue'
                    ? 'border-rose-300 bg-rose-100 text-rose-950 hover:bg-rose-200'
                    : cls.isMeetingToday
                      ? 'border-red-300 bg-red-800 text-white hover:bg-red-900'
                      : cls.scheduledDate
                        ? 'border-sky-300 bg-white text-sky-950 hover:bg-sky-50'
                        : 'border-amber-300 bg-white text-stone-900 hover:bg-amber-100'
                }`}
              >
                <span>
                  {cls.classCode}
                  {chipTag ? ` · ${chipTag}` : ''}
                </span>
              </button>
            );
          })}

          {remainingCount > 0 && (
            <button
              type="button"
              data-testid="teacher-pm-banner-more-btn"
              onClick={() => handleOpen(visibleChips[0]?.classCode)}
              className="rounded-lg border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-extrabold text-stone-700 hover:bg-stone-100"
            >
              +{remainingCount} {tr('lớp khác', 'more')}
            </button>
          )}
        </div>

        <button
          type="button"
          data-testid="teacher-pm-banner-manage-all-btn"
          onClick={() => handleOpen(dueClasses[0]?.classCode)}
          className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
        >
          <Layers className="h-3 w-3" />
          <span>
            {dueClasses.length > 1
              ? tr(`Quản lý ${dueClasses.length} lớp`, `Manage ${dueClasses.length}`)
              : tr('Lịch & Biên bản', 'Manage')}
          </span>
        </button>
      </div>

      {!onOpenClassModal && (
        <TeacherParentMeetingsModal
          open={modalOpen}
          summary={dueClasses[0] || null}
          allClasses={allClasses}
          initialClassCode={modalClassCode}
          onClose={() => setModalOpen(false)}
        />
      )}
    </>
  );
};

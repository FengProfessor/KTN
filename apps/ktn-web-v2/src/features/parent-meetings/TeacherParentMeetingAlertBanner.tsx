import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';
import {
  formatVnDateDisplay,
  formatVnWeekRangeShort,
  type ParentMeetingClassSummary,
} from './parentMeetingUtils';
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
  const todayCount = dueClasses.filter((c) => c.isMeetingToday).length;
  const isUrgent = overdueCount > 0 || todayCount > 0;

  const handleOpen = (code?: string | null) => {
    if (onOpenClassModal) {
      onOpenClassModal(code || dueClasses[0]?.classCode || null);
      return;
    }
    setModalClassCode(code || dueClasses[0]?.classCode || null);
    setModalOpen(true);
  };

  if (dueClasses.length === 1) {
    const only = dueClasses[0];
    const shortSched = only.scheduledDate ? formatVnDateDisplay(only.scheduledDate).slice(0, 5) : '';
    const wkRange = formatVnWeekRangeShort(only.flexibleWeekStart, only.flexibleWeekEnd);
    const sessionNum = only.activeDueEvent?.milestoneSession;
    const statusText =
      only.statusKey === 'overdue'
        ? tr('cần cập nhật biên bản', 'needs minutes')
        : only.isMeetingToday
          ? tr('họp phụ huynh hôm nay', 'meeting today')
          : shortSched
            ? tr(`đã hẹn ngày ${shortSched}`, `scheduled ${shortSched}`)
            : wkRange
              ? tr(`họp phụ huynh trong tuần ${wkRange}`, `meeting week ${wkRange}`)
              : tr('có lịch họp phụ huynh tuần này', 'parent meeting this week');

    return (
      <>
        <div
          data-testid="teacher-pm-alert-banner"
          className={`flex flex-col gap-2 rounded-xl border border-stone-200 border-l-[3px] bg-white px-3.5 py-2 shadow-2xs sm:flex-row sm:items-center sm:justify-between ${
            isUrgent ? 'border-l-red-800' : 'border-l-amber-600'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2 text-xs leading-[1.45]">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                isUrgent ? 'bg-red-800' : 'bg-amber-600'
              }`}
            />
            <span className="truncate py-[0.15em] -my-[0.15em] text-stone-800 tabular-nums">
              <strong className="font-extrabold text-stone-900">
                {tr(`Lớp ${only.classCode}`, only.classCode)}
              </strong>
              {sessionNum ? ` (${tr(`Buổi ${sessionNum}`, `S${sessionNum}`)})` : ''} · {statusText}
            </span>
          </div>

          <button
            type="button"
            data-testid="teacher-pm-banner-manage-all-btn"
            onClick={() => handleOpen(only.classCode)}
            className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1 rounded-lg px-3 text-xs font-bold transition-colors sm:min-h-[30px] ${
              isUrgent
                ? 'bg-red-800 text-white hover:bg-red-900'
                : 'border border-stone-300 bg-stone-50 text-stone-900 hover:border-red-800 hover:bg-white hover:text-red-800'
            }`}
          >
            <span>{tr('Lịch & Biên bản', 'Schedule & Minutes')}</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {!onOpenClassModal && (
          <TeacherParentMeetingsModal
            open={modalOpen}
            summary={only}
            allClasses={allClasses}
            initialClassCode={modalClassCode}
            onClose={() => setModalOpen(false)}
          />
        )}
      </>
    );
  }

  const visibleChips = dueClasses.slice(0, 3);
  const remainingCount = Math.max(0, dueClasses.length - visibleChips.length);

  return (
    <>
      <div
        data-testid="teacher-pm-alert-banner"
        className={`flex flex-col gap-2 rounded-xl border border-stone-200 border-l-[3px] bg-white px-3.5 py-2 shadow-2xs sm:flex-row sm:items-center sm:justify-between ${
          isUrgent ? 'border-l-red-800' : 'border-l-amber-600'
        }`}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs leading-[1.45]">
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-stone-500" />
          <span className="font-extrabold text-stone-900 tabular-nums">
            {overdueCount > 0
              ? tr(
                  `${dueClasses.length} lớp có lịch họp phụ huynh (${overdueCount} chờ biên bản):`,
                  `${dueClasses.length} parent meetings (${overdueCount} awaiting minutes):`
                )
              : tr(
                  `${dueClasses.length} lớp có lịch họp phụ huynh tuần này:`,
                  `${dueClasses.length} parent meetings this week:`
                )}
          </span>

          <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap">
            {visibleChips.map((cls) => {
              const shortSched = cls.scheduledDate
                ? formatVnDateDisplay(cls.scheduledDate).slice(0, 5)
                : '';
              const chipTag =
                cls.statusKey === 'overdue'
                  ? tr('Chờ biên bản', 'Minutes')
                  : cls.isMeetingToday
                    ? tr('Hôm nay', 'Today')
                    : shortSched
                      ? shortSched
                      : cls.activeDueEvent
                        ? tr(`Buổi ${cls.activeDueEvent.milestoneSession}`, `S${cls.activeDueEvent.milestoneSession}`)
                        : '';
              const dotClass =
                cls.statusKey === 'overdue' || cls.isMeetingToday
                  ? 'bg-red-800'
                  : cls.scheduledDate
                    ? 'bg-stone-600'
                    : 'bg-amber-600';
              return (
                <button
                  key={cls.classCode}
                  type="button"
                  data-testid={`teacher-pm-banner-chip-${cls.classCode}`}
                  onClick={() => handleOpen(cls.classCode)}
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors sm:min-h-[28px] ${
                    cls.statusKey === 'overdue' || cls.isMeetingToday
                      ? 'border-red-200 bg-red-50/50 text-red-950 hover:border-red-400 hover:bg-white'
                      : 'border-stone-200 bg-stone-50 text-stone-800 hover:border-stone-400 hover:bg-white'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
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
                className="inline-flex min-h-[36px] shrink-0 items-center rounded-md px-1.5 text-xs font-semibold text-stone-500 tabular-nums hover:text-stone-900 sm:min-h-[28px]"
              >
                +{remainingCount} {tr('lớp khác', 'more')}
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          data-testid="teacher-pm-banner-manage-all-btn"
          onClick={() => handleOpen(dueClasses[0]?.classCode)}
          className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1 rounded-lg px-3 text-xs font-bold tabular-nums transition-colors sm:min-h-[30px] ${
            isUrgent
              ? 'bg-red-800 text-white hover:bg-red-900'
              : 'border border-stone-300 bg-white text-stone-900 hover:border-red-800 hover:text-red-800'
          }`}
        >
          <span>{tr(`Xem ${dueClasses.length} lớp`, `View ${dueClasses.length}`)}</span>
          <ChevronRight className="h-3.5 w-3.5" />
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

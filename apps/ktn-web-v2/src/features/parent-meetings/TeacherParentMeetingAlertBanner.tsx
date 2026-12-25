import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarHeart, ChevronRight } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';
import { formatVnDateDisplay } from './parentMeetingUtils';

export const TeacherParentMeetingAlertBanner: React.FC = () => {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);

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

  const dueClasses = (myMeetingsQuery.data?.classes || []).filter(
    (c) => c.statusKey === 'due' || c.statusKey === 'overdue'
  );

  if (dueClasses.length === 0) return null;

  const overdueCount = dueClasses.filter((c) => c.statusKey === 'overdue').length;

  return (
    <div
      data-testid="teacher-pm-alert-banner"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 shadow-2xs ${
        overdueCount > 0
          ? 'border-rose-300 bg-rose-50/85'
          : 'border-amber-300 bg-amber-50/85'
      }`}
    >
      <div className="flex min-w-0 items-center gap-1.5 text-xs font-extrabold text-stone-900">
        {overdueCount > 0 ? (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-700" />
        ) : (
          <CalendarHeart className="h-3.5 w-3.5 shrink-0 text-red-800" />
        )}
        <span className="truncate">
          {overdueCount > 0
            ? tr(`Quá hạn biên bản họp PH (${overdueCount}):`, `Overdue minutes (${overdueCount}):`)
            : tr('Họp phụ huynh:', 'Parent meetings:')}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {dueClasses.slice(0, 6).map((cls) => {
          const shortSched = cls.scheduledDate
            ? formatVnDateDisplay(cls.scheduledDate).slice(0, 5)
            : '';
          const chipTag =
            cls.statusKey === 'overdue'
              ? tr('Quá hạn', 'Overdue')
              : cls.isMeetingToday
                ? tr('Hôm nay · Biên bản', 'Today')
                : shortSched
                  ? shortSched
                  : cls.activeDueEvent
                    ? tr(`Chốt ngày B${cls.activeDueEvent.milestoneSession}`, `S${cls.activeDueEvent.milestoneSession}`)
                    : '';
          return (
            <button
              key={cls.classCode}
              type="button"
              onClick={() =>
                navigate(`/teacher/classes?class=${encodeURIComponent(cls.classCode)}&meetings=1`)
              }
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
              <ChevronRight className="h-3 w-3" />
            </button>
          );
        })}
      </div>
    </div>
  );
};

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
  const todayCount = dueClasses.filter((c) => c.isMeetingToday).length;
  const isUrgent = overdueCount > 0 || todayCount > 0;

  const headline =
    overdueCount > 0
      ? tr(
          `${overdueCount} lớp quá hạn nộp biên bản họp phụ huynh${
            dueClasses.length > overdueCount ? ` (+${dueClasses.length - overdueCount} lớp đến kỳ họp)` : ''
          }`,
          `${overdueCount} classes overdue for parent meeting minutes`
        )
      : todayCount > 0
        ? tr(
            `Hôm nay có ${todayCount} lớp đến ngày họp phụ huynh — Cô nhớ gửi biên bản ngay sau khi họp`,
            `${todayCount} classes have parent meetings today — Submit minutes after meeting`
          )
        : tr(
            `${dueClasses.length} lớp sắp đến kỳ họp phụ huynh — Cô chốt ngày họp & hẹn giờ trong nhóm lớp`,
            `${dueClasses.length} classes due for parent meeting`
          );

  return (
    <div
      data-testid="teacher-pm-alert-banner"
      className={`rounded-2xl border p-3 shadow-2xs ${
        overdueCount > 0
          ? 'border-rose-300 bg-gradient-to-r from-rose-50 to-orange-50/70'
          : 'border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50/70'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              isUrgent ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-red-800'
            }`}
          >
            {overdueCount > 0 ? (
              <AlertTriangle className="h-4 w-4" />
            ) : (
              <CalendarHeart className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-stone-900">{headline}</p>
            <p className="text-[11px] text-stone-600">
              {tr(
                'Giờ cụ thể cô tự trao đổi qua buổi học trước + nhóm lớp; trên hệ thống chỉ cần chốt Ngày họp và gửi Biên bản trong ngày đó.',
                'Coordinate exact time in class chat; set the meeting day here and submit minutes on that day.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {dueClasses.slice(0, 5).map((cls) => {
            const shortSched = cls.scheduledDate
              ? formatVnDateDisplay(cls.scheduledDate).slice(0, 5)
              : '';
            const chipTag =
              cls.statusKey === 'overdue'
                ? tr('Quá hạn biên bản', 'Overdue')
                : cls.isMeetingToday
                  ? tr('Họp hôm nay', 'Today')
                  : shortSched
                    ? tr(`Hẹn ${shortSched}`, shortSched)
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
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                  cls.statusKey === 'overdue'
                    ? 'border-rose-300 bg-rose-100/80 text-rose-950 hover:bg-rose-200/80'
                    : cls.isMeetingToday
                      ? 'border-red-300 bg-red-50 text-red-900 hover:bg-red-100'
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
    </div>
  );
};

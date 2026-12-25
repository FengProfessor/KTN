import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, MessageSquare } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';
import { formatVnDateDisplay, formatVnWeekRangeShort } from './parentMeetingUtils';

export interface StudentParentMeetingBannerProps {
  hasLiveClass?: boolean;
}

export const StudentParentMeetingBanner: React.FC<StudentParentMeetingBannerProps> = ({
  hasLiveClass = true,
}) => {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const [expanded, setExpanded] = useState(false);

  const activeMeetingsQuery = useQuery({
    queryKey: ['parent-meetings-student-active', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getStudentActiveParentMeetings !== 'function') {
        return null;
      }
      try {
        return await ktnApi.getStudentActiveParentMeetings();
      } catch {
        return null;
      }
    },
    enabled: Boolean(user?.email && !isDemoMode && user?.role === 'student' && hasLiveClass),
    staleTime: 60_000,
    retry: false,
  });

  const meetings = activeMeetingsQuery.data?.meetings || [];
  if (meetings.length === 0) return null;

  if (meetings.length === 1) {
    const m = meetings[0];
    const shortDate = m.scheduledDate ? formatVnDateDisplay(m.scheduledDate).slice(0, 5) : '';
    const weekRange = formatVnWeekRangeShort(m.weekStartYmd, m.weekEndYmd);
    const headline = m.isToday
      ? tr(
          `Hôm nay họp phụ huynh · Lớp ${m.classCode} (Buổi ${m.milestoneSession})`,
          `Parent meeting today · ${m.classCode}`
        )
      : shortDate
        ? tr(
            `Họp phụ huynh lớp ${m.classCode} · Ngày ${shortDate} (Buổi ${m.milestoneSession})`,
            `Parent meeting ${m.classCode} · ${shortDate}`
          )
        : weekRange
          ? tr(
              `Họp phụ huynh lớp ${m.classCode} · Trong tuần ${weekRange} (Buổi ${m.milestoneSession})`,
              `Parent meeting ${m.classCode} · Week ${weekRange}`
            )
          : tr(
              `Họp phụ huynh lớp ${m.classCode} · Trong tuần này (Buổi ${m.milestoneSession})`,
              `Parent meeting ${m.classCode} · This week`
            );

    return (
      <section
        data-testid="student-pm-banner"
        className={`flex flex-col gap-2 rounded-xl border border-stone-200 border-l-[3px] bg-white px-3.5 py-2 shadow-2xs sm:flex-row sm:items-center sm:justify-between ${
          m.isToday ? 'border-l-red-800' : 'border-l-amber-600'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs leading-[1.45]">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              m.isToday ? 'bg-red-800' : 'bg-amber-600'
            }`}
          />
          <span className="truncate py-[0.15em] -my-[0.15em] font-extrabold text-stone-900 tabular-nums">
            {headline}
          </span>
          <span className="hidden truncate text-xs text-stone-500 lg:inline">
            — {tr('Xem giờ và link họp trong nhóm lớp', 'Check exact time & link in class chat')}
          </span>
        </div>

        <button
          type="button"
          data-testid={`student-pm-open-chat-${m.classCode}`}
          onClick={() => navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)}
          className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors sm:min-h-[30px] ${
            m.isToday
              ? 'bg-red-800 text-white hover:bg-red-900'
              : 'border border-stone-300 bg-stone-50 text-stone-900 hover:border-red-800 hover:bg-white hover:text-red-800'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          <span>{tr('Xem nhóm lớp', 'Class chat')}</span>
        </button>
      </section>
    );
  }

  const hasToday = meetings.some((m) => m.isToday);
  const shown = expanded ? meetings : meetings.slice(0, 3);
  const hiddenCount = Math.max(0, meetings.length - shown.length);

  return (
    <section
      data-testid="student-pm-banner"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 border-l-[3px] bg-white px-3.5 py-2 shadow-2xs ${
        hasToday ? 'border-l-red-800' : 'border-l-amber-600'
      }`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs leading-[1.45]">
        <CalendarDays className="h-3.5 w-3.5 shrink-0 text-stone-500" />
        <span className="font-extrabold text-stone-900 tabular-nums">
          {tr(
            `Tuần này có ${meetings.length} buổi họp phụ huynh:`,
            `${meetings.length} parent meetings this week:`
          )}
        </span>

        {shown.map((m) => {
          const shortDate = m.scheduledDate ? formatVnDateDisplay(m.scheduledDate).slice(0, 5) : '';
          const weekRange = formatVnWeekRangeShort(m.weekStartYmd, m.weekEndYmd);
          const tag = m.isToday
            ? tr('Hôm nay', 'Today')
            : shortDate
              ? shortDate
              : weekRange
                ? tr(`Tuần ${weekRange}`, weekRange)
                : tr(`Buổi ${m.milestoneSession}`, `S${m.milestoneSession}`);
          return (
            <button
              key={m.classCode}
              type="button"
              data-testid={`student-pm-open-chat-${m.classCode}`}
              onClick={() => navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors sm:min-h-[28px] ${
                m.isToday
                  ? 'border-red-200 bg-red-50/50 text-red-950 hover:border-red-400 hover:bg-white'
                  : 'border-stone-200 bg-stone-50 text-stone-800 hover:border-stone-400 hover:bg-white'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  m.isToday ? 'bg-red-800' : m.scheduledDate ? 'bg-stone-600' : 'bg-amber-600'
                }`}
              />
              <span>
                {m.classCode} · {tag}
              </span>
              <MessageSquare className="h-3 w-3 shrink-0 text-stone-500" />
            </button>
          );
        })}

        {meetings.length > 3 && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex min-h-[36px] items-center rounded-md px-1.5 text-xs font-semibold text-stone-500 tabular-nums hover:text-stone-900 sm:min-h-[28px]"
          >
            {expanded ? tr('Thu gọn', 'Less') : `+${hiddenCount} ${tr('lớp', 'more')}`}
          </button>
        )}
      </div>
    </section>
  );
};

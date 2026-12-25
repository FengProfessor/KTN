import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarHeart, MessageSquare } from 'lucide-react';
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
    const label = m.isToday
      ? tr(
          `Họp phụ huynh hôm nay (${shortDate}) · ${m.classCode} (B${m.milestoneSession})`,
          `Parent meeting today (${shortDate}) · ${m.classCode}`
        )
      : shortDate
        ? tr(
            `Họp phụ huynh ngày ${shortDate} · ${m.classCode} (B${m.milestoneSession})`,
            `Parent meeting ${shortDate} · ${m.classCode}`
          )
        : weekRange
          ? tr(
              `Tuần họp phụ huynh (${weekRange}) · ${m.classCode} (B${m.milestoneSession})`,
              `Parent meeting week (${weekRange}) · ${m.classCode}`
            )
          : tr(
              `Tuần họp phụ huynh · ${m.classCode} (B${m.milestoneSession})`,
              `Parent meeting week · ${m.classCode}`
            );

    return (
      <section
        data-testid="student-pm-banner"
        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 shadow-2xs ${
          m.isToday ? 'border-red-300 bg-red-50/90' : 'border-amber-300 bg-amber-50/85'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
          <CalendarHeart
            className={`h-3.5 w-3.5 shrink-0 ${m.isToday ? 'text-red-800' : 'text-amber-800'}`}
          />
          <span className="truncate font-extrabold text-stone-900">{label}</span>
          <span className="hidden truncate text-[11px] text-stone-600 sm:inline">
            — {tr('Linh hoạt hẹn giờ trong nhóm lớp', 'Flexible time via class chat')}
          </span>
        </div>

        <button
          type="button"
          data-testid={`student-pm-open-chat-${m.classCode}`}
          onClick={() => navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)}
          className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
        >
          <MessageSquare className="h-3 w-3" />
          <span>{tr('Nhóm lớp', 'Chat')}</span>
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
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 shadow-2xs ${
        hasToday ? 'border-red-300 bg-red-50/90' : 'border-amber-300 bg-amber-50/85'
      }`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
        <CalendarHeart
          className={`h-3.5 w-3.5 shrink-0 ${hasToday ? 'text-red-800' : 'text-amber-800'}`}
        />
        <span className="font-extrabold text-stone-900">
          {tr(`Lịch họp phụ huynh (${meetings.length} lớp):`, `Parent meetings (${meetings.length}):`)}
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
                : `B${m.milestoneSession}`;
          return (
            <button
              key={m.classCode}
              type="button"
              data-testid={`student-pm-open-chat-${m.classCode}`}
              onClick={() => navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                m.isToday
                  ? 'border-red-700 bg-red-800 text-white hover:bg-red-900'
                  : 'border-amber-300 bg-white text-stone-900 hover:bg-amber-100'
              }`}
            >
              <span>
                {m.classCode} (B{m.milestoneSession}) · {tag}
              </span>
              <MessageSquare className="h-2.5 w-2.5 shrink-0 opacity-80" />
            </button>
          );
        })}

        {meetings.length > 3 && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-lg border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-extrabold text-stone-700 hover:bg-stone-100"
          >
            {expanded ? tr('Thu gọn', 'Less') : `+${hiddenCount} ${tr('lớp', 'more')}`}
          </button>
        )}
      </div>
    </section>
  );
};

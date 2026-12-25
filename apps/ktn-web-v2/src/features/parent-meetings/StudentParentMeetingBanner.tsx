import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarHeart, MessageSquare } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';
import { formatVnDateDisplay } from './parentMeetingUtils';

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

  return (
    <div data-testid="student-pm-banner" className="space-y-1.5">
      {meetings.map((m) => {
        const shortDate = m.scheduledDate
          ? formatVnDateDisplay(m.scheduledDate).slice(0, 5)
          : m.effectiveDate
            ? formatVnDateDisplay(m.effectiveDate).slice(0, 5)
            : '';
        const label = m.isToday
          ? tr(
              `Họp phụ huynh hôm nay (${shortDate}) · ${m.classCode} (B${m.milestoneSession})`,
              `Parent meeting today (${shortDate}) · ${m.classCode}`
            )
          : m.scheduledDate
            ? tr(
                `Họp phụ huynh ${shortDate} · ${m.classCode} (B${m.milestoneSession})`,
                `Parent meeting ${shortDate} · ${m.classCode}`
              )
            : tr(
                `Sắp họp phụ huynh · ${m.classCode} (B${m.milestoneSession})`,
                `Upcoming parent meeting · ${m.classCode}`
              );

        return (
          <section
            key={m.classCode}
            data-testid={`student-pm-banner-${m.classCode}`}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 shadow-2xs ${
              m.isToday
                ? 'border-red-300 bg-red-50/90'
                : 'border-amber-300 bg-amber-50/85'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
              <CalendarHeart
                className={`h-3.5 w-3.5 shrink-0 ${
                  m.isToday ? 'text-red-800' : 'text-amber-800'
                }`}
              />
              <span className="truncate font-extrabold text-stone-900">{label}</span>
              <span className="hidden truncate text-[11px] text-stone-600 sm:inline">
                — {tr('Giờ & link cô nhắn trong nhóm', 'Time & link in class chat')}
              </span>
            </div>

            <button
              type="button"
              data-testid={`student-pm-open-chat-${m.classCode}`}
              onClick={() =>
                navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)
              }
              className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
            >
              <MessageSquare className="h-3 w-3" />
              <span>{tr('Nhóm lớp', 'Chat')}</span>
            </button>
          </section>
        );
      })}
    </div>
  );
};

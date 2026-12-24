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
    <div data-testid="student-pm-banner" className="space-y-2">
      {meetings.map((m) => {
        const vnDate = m.scheduledDate ? formatVnDateDisplay(m.scheduledDate) : '';
        const milestoneText = m.totalLessons
          ? `${m.milestoneSession}/${m.totalLessons}`
          : `${m.milestoneSession}`;
        const titleText = m.isToday
          ? tr(
              `Hôm nay (${vnDate}) — Lớp ${m.className} có buổi họp phụ huynh (Buổi ${milestoneText})`,
              `Today (${vnDate}) — ${m.className} has a parent meeting (Session ${milestoneText})`
            )
          : vnDate
            ? tr(
                `Lịch họp phụ huynh Lớp ${m.className}: Ngày ${vnDate} (mốc Buổi ${milestoneText})`,
                `Parent meeting for ${m.className}: ${vnDate} (Session ${milestoneText})`
              )
            : tr(
                `Lớp ${m.className} sắp đến ngày họp phụ huynh (mốc Buổi ${milestoneText})`,
                `${m.className} has an upcoming parent meeting (Session ${milestoneText})`
              );

        return (
          <section
            key={m.classCode}
            data-testid={`student-pm-banner-${m.classCode}`}
            className={`flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border p-3 shadow-2xs sm:p-3.5 ${
              m.isToday
                ? 'border-red-300 bg-gradient-to-r from-red-50 via-amber-50/70 to-white'
                : 'border-amber-300 bg-gradient-to-r from-amber-50/90 via-orange-50/50 to-white'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  m.isToday ? 'bg-red-800 text-amber-200' : 'bg-amber-100 text-red-800'
                }`}
              >
                <CalendarHeart className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-xs font-extrabold text-stone-900 sm:text-sm">
                  {titleText}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-stone-600">
                  {tr(
                    `${m.teacherName || 'Cô giáo'} sẽ trao đổi khung giờ cụ thể và gửi link phòng họp ngay trong nhóm lớp. Quý phụ huynh mở nhóm lớp để theo dõi nhé!`,
                    `${m.teacherName || 'The teacher'} will share the exact meeting time and link in the class chat.`
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid={`student-pm-open-chat-${m.classCode}`}
              onClick={() =>
                navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)
              }
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>{tr('Mở nhóm lớp', 'Open class chat')}</span>
            </button>
          </section>
        );
      })}
    </div>
  );
};

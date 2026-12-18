import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarHeart, ChevronRight } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';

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

  return (
    <div
      data-testid="teacher-pm-alert-banner"
      className="rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50/70 p-3 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-red-800">
            <CalendarHeart className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-stone-900">
              {tr(
                `${dueClasses.length} lớp đang đến kỳ họp phụ huynh`,
                `${dueClasses.length} classes due for parent meeting`
              )}
            </p>
            <p className="text-[11px] text-stone-600">
              {tr(
                'Cô chủ động hẹn giờ họp trong nhóm lớp và bấm "Đã họp" kèm ảnh minh chứng sau khi xong.',
                'Coordinate meeting time in class chat and submit photo proof when done.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {dueClasses.slice(0, 4).map((cls) => (
            <button
              key={cls.classCode}
              type="button"
              onClick={() =>
                navigate(`/teacher/classes?class=${encodeURIComponent(cls.classCode)}&meetings=1`)
              }
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                cls.statusKey === 'overdue'
                  ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                  : 'border-amber-300 bg-white text-stone-900 hover:bg-amber-100'
              }`}
            >
              <span>
                {cls.classCode}
                {cls.activeDueEvent ? ` (B${cls.activeDueEvent.milestoneSession})` : ''}
              </span>
              <ChevronRight className="h-3 w-3" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

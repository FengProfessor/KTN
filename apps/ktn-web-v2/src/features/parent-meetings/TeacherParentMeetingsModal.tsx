import React, { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarHeart,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import {
  formatVnDateDisplay,
  getParentMeetingStatusMeta,
  type ParentMeetingClassSummary,
  type ParentMeetingEvent,
} from './parentMeetingUtils';
import {
  ParentMeetingProofModal,
  type ParentMeetingProofTarget,
} from './ParentMeetingProofModal';

export interface TeacherParentMeetingsModalProps {
  open: boolean;
  summary: ParentMeetingClassSummary | null;
  onClose: () => void;
}

export const TeacherParentMeetingsModal: React.FC<TeacherParentMeetingsModalProps> = ({
  open,
  summary,
  onClose,
}) => {
  const { tr, lang } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  const [proofTarget, setProofTarget] = useState<ParentMeetingProofTarget | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const completeMutation = useMutation({
    mutationFn: async (vars: {
      milestoneSession: number;
      heldDate: string;
      proofImageUrl: string;
      recordingUrl: string;
      note: string;
    }) => {
      if (!summary) throw new Error('Missing class summary');
      return ktnApi.completeParentMeeting(summary.classCode, {
        milestoneSession: vars.milestoneSession,
        heldDate: vars.heldDate,
        proofImageUrl: vars.proofImageUrl,
        recordingUrl: vars.recordingUrl,
        note: vars.note,
        mode: 'complete',
      });
    },
    onSuccess: (_res, vars) => {
      if (summary) {
        queryClient.invalidateQueries({ queryKey: ['parent-meetings-class', summary.classCode] });
      }
      queryClient.invalidateQueries({ queryKey: ['parent-meetings-my-classes'] });
      addToast({
        title: tr(
          `Đã xác nhận họp phụ huynh Buổi ${vars.milestoneSession}`,
          `Confirmed parent meeting for Session ${vars.milestoneSession}`
        ),
        description: tr(
          'Minh chứng đã được gửi tới Quản lý.',
          'Proof has been sent to Admin.'
        ),
        variant: 'success',
      });
    },
  });

  const rows = useMemo(() => {
    if (!summary) return [];
    const bySession = new Map<number, ParentMeetingEvent>();
    for (const ev of summary.events || []) {
      bySession.set(ev.milestoneSession, ev);
    }
    const allSessions = new Set<number>([
      ...(summary.plannedMilestones || []),
      ...(summary.events || []).map((e) => e.milestoneSession),
    ]);
    return Array.from(allSessions)
      .sort((a, b) => a - b)
      .map((sessionNum) => ({
        sessionNum,
        event: bySession.get(sessionNum) || null,
      }));
  }, [summary]);

  if (!open || !summary) return null;

  const statusMeta = getParentMeetingStatusMeta(summary.statusKey, lang);

  return (
    <>
      <div
        data-testid="teacher-pm-modal"
        className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-stone-100 bg-stone-50/70 px-4 py-3.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CalendarHeart className="h-4 w-4 text-red-800" />
                <h3 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
                  {tr('Lịch họp phụ huynh', 'Parent Meetings')} · {summary.classCode}
                </h3>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>
              </div>
              <p className="mt-1 text-xs text-stone-600">
                {tr(
                  `Lớp đang ở Buổi ${summary.currentLesson}${
                    summary.totalLessons ? `/${summary.totalLessons}` : ''
                  }. Nhấn "Đã họp" và đính kèm ảnh sau khi họp xong với phụ huynh.`,
                  `Class is at Session ${summary.currentLesson}${
                    summary.totalLessons ? `/${summary.totalLessons}` : ''
                  }.`
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3 p-4 text-xs">
            {summary.isPendingReview && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-amber-950">
                {tr(
                  'Lớp này đang chờ Quản lý xác nhận mốc họp phụ huynh trước khi bật nhắc tự động.',
                  'This class is waiting for Admin to confirm parent-meeting milestones.'
                )}
              </div>
            )}

            {rows.length === 0 ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-stone-600">
                {tr(
                  'Lớp này chưa cài đặt mốc buổi họp phụ huynh.',
                  'No parent-meeting milestones configured for this class.'
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {rows.map(({ sessionNum, event }) => {
                  const isCompleted = event?.status === 'completed';
                  const isDue = event?.status === 'due';
                  const isSkipped = event?.status === 'skipped';
                  const canMarkComplete = !isCompleted && !summary.isPendingReview;

                  return (
                    <div
                      key={sessionNum}
                      data-testid={`teacher-pm-milestone-${sessionNum}`}
                      className={`rounded-xl border p-3 ${
                        isDue
                          ? 'border-orange-300 bg-orange-50/40'
                          : isCompleted
                            ? 'border-emerald-200 bg-emerald-50/30'
                            : 'border-stone-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-stone-900 px-2 py-0.5 text-[11px] font-extrabold text-white">
                            {tr(`Buổi ${sessionNum}`, `Session ${sessionNum}`)}
                          </span>
                          {isCompleted ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-800">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {tr(
                                `Đã họp ngày ${formatVnDateDisplay(event?.heldDate)}`,
                                `Held on ${formatVnDateDisplay(event?.heldDate)}`
                              )}
                            </span>
                          ) : isDue ? (
                            <span className="inline-flex items-center gap-1 font-bold text-orange-800">
                              <Clock className="h-3.5 w-3.5" />
                              {tr('Đến hạn — Chờ xác nhận đã họp', 'Due — Awaiting confirmation')}
                            </span>
                          ) : isSkipped ? (
                            <span className="font-medium text-stone-500">
                              {tr('Đã qua trước khi bật', 'Skipped before activation')}
                            </span>
                          ) : (
                            <span className="font-medium text-stone-600">
                              {tr('Chưa đến hạn', 'Upcoming')}
                            </span>
                          )}
                        </div>

                        {canMarkComplete && (
                          <button
                            type="button"
                            data-testid={`teacher-pm-complete-btn-${sessionNum}`}
                            onClick={() =>
                              setProofTarget({
                                classCode: summary.classCode,
                                className: summary.className,
                                milestoneSession: sessionNum,
                              })
                            }
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{tr('Đánh dấu đã họp', 'Mark completed')}</span>
                          </button>
                        )}
                      </div>

                      {event && (event.proofImageUrl || event.recordingUrl || event.note) && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-stone-200/70 pt-2 text-[11px]">
                          {event.proofImageUrl && (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(resolveMediaUrl(event.proofImageUrl))}
                              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-bold text-stone-800 hover:bg-stone-50"
                            >
                              <ImageIcon className="h-3.5 w-3.5 text-red-800" />
                              <span>{tr('Xem ảnh minh chứng', 'View proof photo')}</span>
                            </button>
                          )}
                          {event.recordingUrl && (
                            <a
                              href={event.recordingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 font-bold text-sky-900 hover:bg-sky-100"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>{tr('Video buổi họp', 'Meeting video')}</span>
                            </a>
                          )}
                          {event.note && (
                            <p className="w-full text-stone-600">
                              <span className="font-semibold text-stone-700">
                                {tr('Ghi chú:', 'Note:')}{' '}
                              </span>
                              {event.note}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <ParentMeetingProofModal
        open={Boolean(proofTarget)}
        target={proofTarget}
        role="teacher"
        mode="complete"
        onClose={() => setProofTarget(null)}
        onSubmit={async (res) => {
          if (!proofTarget) return;
          await completeMutation.mutateAsync({
            milestoneSession: proofTarget.milestoneSession,
            ...res,
          });
        }}
      />

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt={tr('Minh chứng họp phụ huynh', 'Parent meeting proof')}
            className="max-h-[88vh] max-w-full rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
};

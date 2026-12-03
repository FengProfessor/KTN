import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import { getServerNowMs, ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { formatYmdToDdMmYyyy, getHoChiMinhCalendarDateString } from '@/lib/utils';
import type { KtnTeacherRecord, KtnTeachingAssignment } from '@/types/ktn.types';

export interface TeacherAssignmentsPanelProps {
  isDemoMode?: boolean;
}

export const TeacherAssignmentsPanel: React.FC<TeacherAssignmentsPanelProps> = ({
  isDemoMode = false,
}) => {
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  const todayStr = useMemo(
    () => getHoChiMinhCalendarDateString(getServerNowMs()),
    []
  );

  const [selectedSubTeacherById, setSelectedSubTeacherById] = useState<
    Record<string, string>
  >({});
  const [historyFilter, setHistoryFilter] = useState<'all' | 'substitute' | 'trial'>('all');
  const [lightboxUrl, setLightboxUrl] = useState<string>('');

  // Trial session form states
  const [trialTeacherEmail, setTrialTeacherEmail] = useState<string>('');
  const [trialStudentName, setTrialStudentName] = useState<string>('');
  const [trialLevelNote, setTrialLevelNote] = useState<string>('');
  const [trialDate, setTrialDate] = useState<string>(todayStr);
  const [trialStartTime, setTrialStartTime] = useState<string>('19:30');
  const [trialEndTime, setTrialEndTime] = useState<string>('20:15');
  const [trialMeetingUrl, setTrialMeetingUrl] = useState<string>('');
  const [trialError, setTrialError] = useState<string>('');

  const assignmentsQuery = useQuery<{
    ok: boolean;
    items: KtnTeachingAssignment[];
    pendingSubstituteCount: number;
  }>({
    queryKey: ['ktn-admin-teaching-assignments', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getAdminTeachingAssignments !== 'function') {
        return { ok: true, items: [], pendingSubstituteCount: 0 };
      }
      return ktnApi.getAdminTeachingAssignments();
    },
    staleTime: 20_000,
    retry: false,
  });

  const teachersQuery = useQuery<KtnTeacherRecord[]>({
    queryKey: ['ktn-teachers', 'for-assignments', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTeachers !== 'function') {
        return [];
      }
      return ktnApi.getTeachers();
    },
    staleTime: 60_000,
    retry: false,
  });

  const activeTeachers = useMemo(() => {
    const raw = Array.isArray(teachersQuery.data) ? teachersQuery.data : [];
    return raw.filter((t) => t.active !== false && Boolean(t.email));
  }, [teachersQuery.data]);

  const invalidateAllAssignmentViews = () => {
    void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teaching-assignments'] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
  };

  const assignSubMutation = useMutation({
    mutationFn: (vars: { assignmentId: string; teacherEmail: string }) =>
      ktnApi.assignSubstituteTeacher(vars),
    onSuccess: (res) => {
      invalidateAllAssignmentViews();
      addToast({
        title: `Đã phân công ${res.assignment?.assignedTeacherName || res.assignment?.assignedTeacherEmail} dạy thay`,
        description: 'Buổi học đã hiển thị lên lịch dạy của giáo viên nhận thay.',
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: 'Chưa phân công được dạy thay',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const createTrialMutation = useMutation({
    mutationFn: (vars: {
      teacherEmail: string;
      trialStudentName: string;
      trialLevelNote?: string;
      sessionDate: string;
      startTime: string;
      endTime?: string;
      meetingUrl?: string;
    }) => ktnApi.createTrialAssignment(vars),
    onSuccess: (res) => {
      setTrialStudentName('');
      setTrialLevelNote('');
      setTrialMeetingUrl('');
      setTrialError('');
      invalidateAllAssignmentViews();
      addToast({
        title: `Đã giao lịch dạy thử cho ${res.assignment?.assignedTeacherName || 'giáo viên'}`,
        description: 'Buổi dạy thử đã xuất hiện trên lịch của cô giáo.',
        variant: 'success',
      });
    },
    onError: (err) => {
      setTrialError(
        err instanceof Error && err.message
          ? err.message
          : 'Không thể tạo lịch dạy thử. Vui lòng kiểm tra lại thông tin.'
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (assignmentId: string) =>
      ktnApi.cancelTeachingAssignment({ assignmentId }),
    onSuccess: () => {
      invalidateAllAssignmentViews();
      addToast({ title: 'Đã hủy phân công buổi dạy', variant: 'success' });
    },
    onError: (err) => {
      addToast({
        title: 'Chưa hủy được phân công',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const allItems = assignmentsQuery.data?.items || [];
  const pendingSubs = useMemo(
    () =>
      allItems.filter(
        (it) => it.assignmentType === 'substitute' && it.status === 'pending_assign'
      ),
    [allItems]
  );

  const historyItems = useMemo(() => {
    return allItems.filter((it) => {
      if (it.status === 'pending_assign') return false;
      if (historyFilter === 'substitute') return it.assignmentType === 'substitute';
      if (historyFilter === 'trial') return it.assignmentType === 'trial';
      return true;
    });
  }, [allItems, historyFilter]);

  const handleTrialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTrialError('');
    if (!trialTeacherEmail) {
      setTrialError('Vui lòng chọn giáo viên phụ trách buổi dạy thử.');
      return;
    }
    if (!trialStudentName.trim()) {
      setTrialError('Vui lòng nhập tên học viên học thử.');
      return;
    }
    if (!trialDate || !trialStartTime) {
      setTrialError('Vui lòng chọn ngày dạy và giờ bắt đầu.');
      return;
    }
    if (trialMeetingUrl.trim() && !/^https?:\/\//i.test(trialMeetingUrl.trim())) {
      setTrialError('Link phòng học cần bắt đầu bằng https://');
      return;
    }

    createTrialMutation.mutate({
      teacherEmail: trialTeacherEmail,
      trialStudentName: trialStudentName.trim(),
      trialLevelNote: trialLevelNote.trim() || undefined,
      sessionDate: trialDate,
      startTime: trialStartTime,
      endTime: trialEndTime || undefined,
      meetingUrl: trialMeetingUrl.trim() || undefined,
    });
  };

  return (
    <div data-testid="teacher-assignments-panel" className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Pending Substitute Requests Queue */}
        <section
          data-testid="assignments-pending-sub-section"
          className="lg:col-span-7 rounded-xl border border-stone-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-sm sm:text-base font-extrabold text-stone-900">
              <UserCheck className="h-4 w-4 text-sky-700" />
              <span>Yêu cầu dạy thay chờ phân công</span>
              {pendingSubs.length > 0 && (
                <span
                  data-testid="assignments-pending-sub-count"
                  className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#991B1B] px-1.5 text-[11px] font-extrabold text-white"
                >
                  {pendingSubs.length}
                </span>
              )}
            </h3>
            {assignmentsQuery.isFetching && (
              <Loader2 className="h-4 w-4 animate-spin text-stone-400" />
            )}
          </div>

          {pendingSubs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 p-5 text-center text-xs text-stone-500">
              Hiện chưa có yêu cầu xin dạy thay nào đang chờ điều phối.
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingSubs.map((item) => {
                const candidateTeachers = activeTeachers.filter(
                  (t) =>
                    t.email.trim().toLowerCase() !==
                    item.originalTeacherEmail.trim().toLowerCase()
                );
                const chosenEmail = selectedSubTeacherById[item.id] || '';
                return (
                  <div
                    key={item.id}
                    data-testid={`pending-sub-card-${item.id}`}
                    className="rounded-xl border border-sky-200 bg-sky-50/50 p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-sky-700 px-2 py-0.5 text-[11px] font-extrabold text-white">
                            {item.classCode}
                          </span>
                          {item.sessionNum && (
                            <span className="text-xs font-bold text-stone-800">
                              Buổi {item.sessionNum}
                            </span>
                          )}
                          <span className="text-xs font-semibold text-stone-700">
                            · {formatYmdToDdMmYyyy(item.sessionDate)} ({item.startTime}–{item.endTime})
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-stone-700">
                          Cô báo bận:{' '}
                          <strong className="font-bold text-stone-900">
                            {item.originalTeacherName || item.originalTeacherEmail}
                          </strong>
                        </p>
                        {item.requestReason && (
                          <p className="mt-0.5 text-xs text-amber-900 font-medium">
                            Lý do: “{item.requestReason}”
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        data-testid={`cancel-assign-btn-${item.id}`}
                        disabled={cancelMutation.isPending}
                        onClick={() => cancelMutation.mutate(item.id)}
                        className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 hover:bg-stone-100"
                      >
                        Hủy
                      </button>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <select
                        aria-label="Chọn giáo viên dạy thay"
                        data-testid={`assign-sub-select-${item.id}`}
                        value={chosenEmail}
                        onChange={(e) =>
                          setSelectedSubTeacherById((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-semibold text-stone-900 focus:border-[#991B1B] focus:outline-none"
                      >
                        <option value="">— Chọn giáo viên nhận dạy thay —</option>
                        {candidateTeachers.map((t) => (
                          <option key={t.email} value={t.email}>
                            {t.name} ({t.code || t.email})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        data-testid={`assign-sub-btn-${item.id}`}
                        disabled={!chosenEmail || assignSubMutation.isPending}
                        onClick={() =>
                          assignSubMutation.mutate({
                            assignmentId: item.id,
                            teacherEmail: chosenEmail,
                          })
                        }
                        className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-[#991B1B] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-red-900 disabled:opacity-50"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>Phân công ngay</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Create Trial Teaching Session Card */}
        <section
          data-testid="assignments-trial-form-section"
          className="lg:col-span-5 rounded-xl border border-stone-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3"
        >
          <h3 className="flex items-center gap-2 font-display text-sm sm:text-base font-extrabold text-stone-900">
            <Sparkles className="h-4 w-4 text-violet-700" />
            <span>Tạo lịch dạy thử cho giáo viên</span>
          </h3>

          <form onSubmit={handleTrialSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="trial-teacher-select"
                className="mb-1 block text-xs font-bold text-stone-700"
              >
                Giáo viên dạy thử <span className="text-rose-600">*</span>
              </label>
              <select
                id="trial-teacher-select"
                data-testid="trial-teacher-select"
                value={trialTeacherEmail}
                onChange={(e) => setTrialTeacherEmail(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-semibold text-stone-900 focus:border-[#991B1B] focus:outline-none"
              >
                <option value="">— Chọn giáo viên —</option>
                {activeTeachers.map((t) => (
                  <option key={t.email} value={t.email}>
                    {t.name} ({t.code || t.email})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="trial-student-input"
                  className="mb-1 block text-xs font-bold text-stone-700"
                >
                  Tên học viên học thử <span className="text-rose-600">*</span>
                </label>
                <input
                  id="trial-student-input"
                  data-testid="trial-student-input"
                  type="text"
                  value={trialStudentName}
                  onChange={(e) => setTrialStudentName(e.target.value)}
                  placeholder="Ví dụ: Bé Minh Anh (8 tuổi)"
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs text-stone-900 focus:border-[#991B1B] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="trial-level-input"
                  className="mb-1 block text-xs font-bold text-stone-700"
                >
                  Trình độ / Ghi chú
                </label>
                <input
                  id="trial-level-input"
                  data-testid="trial-level-input"
                  type="text"
                  value={trialLevelNote}
                  onChange={(e) => setTrialLevelNote(e.target.value)}
                  placeholder="Ví dụ: Chưa biết gì · HSK1"
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs text-stone-900 focus:border-[#991B1B] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label
                  htmlFor="trial-date-input"
                  className="mb-1 block text-xs font-bold text-stone-700"
                >
                  Ngày dạy <span className="text-rose-600">*</span>
                </label>
                <input
                  id="trial-date-input"
                  data-testid="trial-date-input"
                  type="date"
                  value={trialDate}
                  onChange={(e) => setTrialDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-2 py-2 text-xs text-stone-900"
                />
              </div>
              <div className="col-span-1">
                <label
                  htmlFor="trial-start-input"
                  className="mb-1 block text-xs font-bold text-stone-700"
                >
                  Bắt đầu
                </label>
                <input
                  id="trial-start-input"
                  data-testid="trial-start-input"
                  type="time"
                  value={trialStartTime}
                  onChange={(e) => setTrialStartTime(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-2 py-2 text-xs text-stone-900"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label
                  htmlFor="trial-end-input"
                  className="mb-1 block text-xs font-bold text-stone-700"
                >
                  Kết thúc
                </label>
                <input
                  id="trial-end-input"
                  data-testid="trial-end-input"
                  type="time"
                  value={trialEndTime}
                  onChange={(e) => setTrialEndTime(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-2 py-2 text-xs text-stone-900"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="trial-meeting-input"
                className="mb-1 block text-xs font-bold text-stone-700"
              >
                Link phòng học (nếu có sẵn)
              </label>
              <input
                id="trial-meeting-input"
                data-testid="trial-meeting-input"
                type="url"
                value={trialMeetingUrl}
                onChange={(e) => setTrialMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs text-stone-900"
              />
            </div>

            {trialError && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700">
                {trialError}
              </p>
            )}

            <button
              type="submit"
              data-testid="trial-submit-btn"
              disabled={createTrialMutation.isPending}
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-violet-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-violet-800 disabled:opacity-60"
            >
              {createTrialMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CalendarPlus className="h-4 w-4" />
              )}
              <span>Giao lịch dạy thử</span>
            </button>
          </form>
        </section>
      </div>

      {/* Recent Dispatched / Completed Assignments */}
      <section
        data-testid="assignments-history-section"
        className="rounded-xl border border-stone-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm sm:text-base font-extrabold text-stone-900">
            Lịch sử phân công dạy thay & dạy thử
          </h3>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'substitute', label: 'Dạy thay' },
                { id: 'trial', label: 'Dạy thử' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setHistoryFilter(f.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                  historyFilter === f.id
                    ? 'bg-[#991B1B] text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {historyItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-xs text-stone-500">
            Chưa có lịch phân công dạy thay hoặc dạy thử nào được giao.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500">
                  <th className="pb-2 pr-2 font-bold">Ngày / Giờ</th>
                  <th className="pb-2 pr-2 font-bold">Loại & Lớp / Học viên</th>
                  <th className="pb-2 pr-2 font-bold">Giáo viên phụ trách</th>
                  <th className="pb-2 pr-2 font-bold">Trạng thái</th>
                  <th className="pb-2 pr-2 font-bold">Minh chứng</th>
                  <th className="pb-2 text-right font-bold">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {historyItems.map((it) => {
                  const isSub = it.assignmentType === 'substitute';
                  return (
                    <tr key={it.id} data-testid={`assignment-history-row-${it.id}`}>
                      <td className="whitespace-nowrap py-2.5 pr-2">
                        <div className="font-bold text-stone-900">
                          {formatYmdToDdMmYyyy(it.sessionDate)}
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {it.startTime}–{it.endTime}
                        </div>
                      </td>
                      <td className="py-2.5 pr-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isSub
                                ? 'bg-sky-100 text-sky-900'
                                : 'bg-violet-100 text-violet-900'
                            }`}
                          >
                            {isSub ? 'Dạy thay' : 'Dạy thử'}
                          </span>
                          <span className="font-bold text-stone-900">
                            {isSub ? it.classCode : it.trialStudentName || it.classCode}
                          </span>
                        </div>
                        {isSub && it.originalTeacherName && (
                          <div className="mt-0.5 text-[11px] text-stone-500">
                            Thay: {it.originalTeacherName}
                          </div>
                        )}
                        {!isSub && it.trialLevelNote && (
                          <div className="mt-0.5 text-[11px] text-stone-500">
                            {it.trialLevelNote}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-2">
                        <div className="font-bold text-stone-900">
                          {it.assignedTeacherName || it.assignedTeacherEmail || '—'}
                        </div>
                        {it.meetingUrl && (
                          <a
                            href={it.meetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                          >
                            <Video className="h-3 w-3" /> Link phòng
                          </a>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-2">
                        {it.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-900">
                            <CheckCircle2 className="h-3 w-3" /> Đã dạy xong
                          </span>
                        ) : it.status === 'cancelled' ? (
                          <span className="inline-flex items-center rounded-full bg-stone-200 px-2 py-0.5 text-[10.5px] font-bold text-stone-600">
                            Đã hủy
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-900">
                            <Clock className="h-3 w-3" /> Đã giao · Chờ dạy
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {it.proofImageUrl ? (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(resolveMediaUrl(it.proofImageUrl))}
                              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                            >
                              <ImageIcon className="h-3 w-3 text-[#991B1B]" />
                              <span>Xem ảnh</span>
                            </button>
                          ) : (
                            <span className="text-stone-400">—</span>
                          )}
                          {it.recordingUrl && (
                            <a
                              href={it.recordingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-bold text-[#991B1B] hover:bg-red-100"
                            >
                              <span>Record</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right">
                        {(it.status === 'assigned' || it.status === 'pending_assign') && (
                          <button
                            type="button"
                            disabled={cancelMutation.isPending}
                            onClick={() => cancelMutation.mutate(it.id)}
                            className="rounded-lg px-2 py-1 text-[11px] font-bold text-stone-500 hover:bg-stone-100 hover:text-rose-700"
                          >
                            Hủy
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh minh chứng buổi dạy"
          onClick={() => setLightboxUrl('')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full rounded-2xl bg-white p-3 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxUrl('')}
              aria-label="Đóng ảnh"
              className="absolute right-3 top-3 rounded-full bg-white/90 p-1.5 text-stone-700 shadow hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightboxUrl}
              alt="Ảnh minh chứng buổi học"
              className="max-h-[75vh] w-full rounded-xl object-contain bg-stone-100"
            />
          </div>
        </div>
      )}
    </div>
  );
};

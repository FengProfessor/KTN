import React, { useEffect, useRef } from 'react';
import {
  Archive,
  ArrowUpRight,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  MessageSquare,
  MoreHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import { formatYmdToVnDisplay } from '@/components/ui/CalendarDatePicker';
import type { KtnClassWithCounts } from '@/features/admin/components/adminWorkspaceUtils';
import {
  ClassRosterInlinePanel,
  type ClassRosterInlinePanelProps,
} from '@/features/admin/components/ClassRosterInlinePanel';
import {
  getClassTrackLabel,
  type AdminClassTrackId,
  type ClassLessonProgress,
} from '@/features/admin/components/classTrackFilter';
import {
  formatTuitionVnd,
  getClassTuitionBadgeMeta,
} from '@/features/tuition/tuitionUtils';
import {
  getParentMeetingStatusMeta,
  type ParentMeetingClassSummary,
} from '@/features/parent-meetings/parentMeetingUtils';
import { translateDayLabel, translateScheduleText, useI18n } from '@/i18n';
import type { KtnClassTuitionStatus, KtnStudentRecord } from '@/types/ktn.types';

export const ADMIN_CLASSES_PAGE_SIZE = 30;

export interface AdminClassRowTuitionRollup {
  classStatus: string;
  paidCount: number;
  totalStudents: number;
  remainingVnd: number;
  markedFullyPaid?: boolean;
}

export interface AdminClassRowProps {
  cls: KtnClassWithCounts;
  allClasses: KtnClassWithCounts[];
  trackId: AdminClassTrackId;
  activeStudentCount: number;
  lessonProgress: ClassLessonProgress;
  hasPendingCloseReq: boolean;
  tuitionRollup: AdminClassRowTuitionRollup | null;
  parentMeetingSummary?: ParentMeetingClassSummary | null;
  isRosterExpanded: boolean;
  isMoreMenuOpen: boolean;
  isDemoMode: boolean;
  isOpsManager: boolean;
  onToggleRoster: (classCode: string) => void;
  onToggleMoreMenu: (classCode: string) => void;
  onCloseMoreMenu: () => void;
  onOpenChat: (classCode: string) => void;
  onOpenClassSheet?: (classCode: string) => void;
  onOpenTuition: (classCode: string) => void;
  onOpenParentMeeting?: (classCode: string, tab?: 'report' | 'review') => void;
  onEditSchedule: (cls: KtnClassWithCounts) => void;
  onAdvanceClass: (cls: KtnClassWithCounts) => void;
  onRequestCloseClass: (cls: KtnClassWithCounts) => void;
  onRequestDeleteClass: (cls: KtnClassWithCounts, activeStudentCount: number) => void;
  onLoadClassStudents: ClassRosterInlinePanelProps['onLoadClassStudents'];
  onSearchAllStudents: ClassRosterInlinePanelProps['onSearchAllStudents'];
  onAddOrUpdateStudentClasses: ClassRosterInlinePanelProps['onAddOrUpdateStudentClasses'];
  onCreateStudentInClass: ClassRosterInlinePanelProps['onCreateStudentInClass'];
  onUpdateStudentProfile: ClassRosterInlinePanelProps['onUpdateStudentProfile'];
  onDeleteStudentAccount?: ClassRosterInlinePanelProps['onDeleteStudentAccount'];
  onOpenStudentProfile: (stu: KtnStudentRecord) => void;
}

function AdminClassRowInner({
  cls,
  allClasses,
  trackId,
  activeStudentCount,
  lessonProgress,
  hasPendingCloseReq,
  tuitionRollup,
  parentMeetingSummary = null,
  isRosterExpanded,
  isMoreMenuOpen,
  isDemoMode,
  isOpsManager,
  onToggleRoster,
  onToggleMoreMenu,
  onCloseMoreMenu,
  onOpenChat,
  onOpenClassSheet,
  onOpenTuition,
  onOpenParentMeeting,
  onEditSchedule,
  onAdvanceClass,
  onRequestCloseClass,
  onRequestDeleteClass,
  onLoadClassStudents,
  onSearchAllStudents,
  onAddOrUpdateStudentClasses,
  onCreateStudentInClass,
  onUpdateStudentProfile,
  onDeleteStudentAccount,
  onOpenStudentProfile,
}: AdminClassRowProps) {
  const { lang, tr } = useI18n();
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isMoreMenuOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onCloseMoreMenu();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMoreMenu();
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMoreMenuOpen, onCloseMoreMenu]);

  const isConfirmed =
    cls.scheduleStatus === 'confirmed' && Boolean(cls.officialScheduleText);
  const displaySchedule = isConfirmed
    ? translateScheduleText(cls.officialScheduleText!, lang)
    : tr('Chưa có lịch học chính thức', 'No official schedule yet');

  const tuitionStatus = tuitionRollup?.classStatus || 'unconfigured';
  const tuitionBadge =
    tuitionRollup && tuitionStatus !== 'unconfigured'
      ? getClassTuitionBadgeMeta(tuitionStatus as KtnClassTuitionStatus)
      : null;

  const rowHighlightCls =
    tuitionStatus === 'overdue'
      ? 'border-l-4 border-l-rose-500 bg-rose-50/40 px-2.5 -mx-2 rounded-r-xl'
      : tuitionStatus === 'due_soon'
        ? 'border-l-4 border-l-amber-400 bg-amber-50/40 px-2.5 -mx-2 rounded-r-xl'
        : lessonProgress.isCompletedLessons
          ? 'border-l-4 border-l-rose-400 bg-rose-50/25 px-2.5 -mx-2 rounded-r-xl'
          : lessonProgress.isNearCompletion
            ? 'border-l-4 border-l-amber-400 bg-amber-50/25 px-2.5 -mx-2 rounded-r-xl'
            : '';

  const needsCompletionAttention =
    lessonProgress.isNearCompletion || hasPendingCloseReq;

  return (
    <div
      data-testid={`admin-class-row-${cls.id}`}
      className={`py-3 ${rowHighlightCls}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-xs font-bold text-stone-900 sm:text-sm">
              {cls.id} · {cls.name}
            </p>
            <span
              data-testid={`class-track-badge-${cls.id}`}
              className="rounded-md bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800"
            >
              {getClassTrackLabel(trackId, lang)}
            </span>
            {lessonProgress.isNearCompletion && (
              <span
                data-testid={`class-progress-badge-${cls.id}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  lessonProgress.isCompletedLessons
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : 'border-amber-300 bg-amber-50 text-amber-950'
                }`}
              >
                {lessonProgress.isCompletedLessons
                  ? tr(
                      `Đủ buổi · ${lessonProgress.percent}%`,
                      `Done · ${lessonProgress.percent}%`
                    )
                  : tr(
                      `${lessonProgress.percent}% · Còn ${lessonProgress.remainingLessons} buổi`,
                      `${lessonProgress.percent}% · ${lessonProgress.remainingLessons} left`
                    )}
              </span>
            )}
            {hasPendingCloseReq && (
              <span
                data-testid={`class-close-pending-badge-${cls.id}`}
                className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900"
              >
                {tr('Chờ duyệt đóng', 'Close pending')}
              </span>
            )}
            {tuitionBadge && tuitionRollup && (
              <span
                data-testid={`class-tuition-badge-${cls.id}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${tuitionBadge.pillClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${tuitionBadge.dotClass}`} />
                <span>
                  {tuitionBadge.labelVi} ({tuitionRollup.paidCount}/{tuitionRollup.totalStudents}
                  {tuitionRollup.remainingVnd > 0 && !tuitionRollup.markedFullyPaid
                    ? ` · thiếu ${formatTuitionVnd(tuitionRollup.remainingVnd)}`
                    : ''}
                  )
                </span>
              </span>
            )}
            {parentMeetingSummary &&
              (parentMeetingSummary.statusKey === 'overdue' ||
                parentMeetingSummary.statusKey === 'due' ||
                parentMeetingSummary.statusKey === 'pending_review') && (() => {
                const pmMeta = getParentMeetingStatusMeta(parentMeetingSummary.statusKey, lang);
                const targetTab =
                  parentMeetingSummary.statusKey === 'pending_review' ? 'review' : 'report';
                return (
                  <button
                    type="button"
                    data-testid={`class-pm-badge-${cls.id}`}
                    onClick={() => onOpenParentMeeting?.(cls.id, targetTab)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold hover:opacity-85 ${pmMeta.badgeClass}`}
                    title={tr('Mở theo dõi họp phụ huynh của lớp này', 'Open parent meetings')}
                  >
                    <span>
                      {tr('Họp PH:', 'Meeting:')} {pmMeta.label}
                    </span>
                  </button>
                );
              })()}
            <span
              data-testid={`class-schedule-status-${cls.id}`}
              className="sr-only"
            >
              {isConfirmed
                ? tr('Đã có lịch chính thức', 'Official schedule set')
                : tr('Chưa có lịch học chính thức', 'No official schedule yet')}
            </span>
          </div>

          <p className="text-[11px] font-medium text-stone-600">
            {tr('GV:', 'Teacher:')}{' '}
            <strong className="text-stone-800">
              {cls.teacher_name === 'Chưa phân công giáo viên'
                ? tr('Chưa phân công', 'Unassigned')
                : cls.teacher_name}
            </strong>
            {' · '}
            <button
              type="button"
              data-testid={`class-student-count-${cls.id}`}
              onClick={() => onToggleRoster(cls.id)}
              aria-expanded={isRosterExpanded}
              className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-semibold underline decoration-dotted underline-offset-2 transition-colors hover:bg-sky-50 ${
                activeStudentCount > 0 ? 'text-sky-900' : 'text-stone-600'
              }`}
            >
              {activeStudentCount}{' '}
              {tr('học viên', activeStudentCount === 1 ? 'student' : 'students')}
            </button>
            {' · '}
            {cls.total_lessons && cls.total_lessons > 0 ? (
              <span className="inline-flex items-center gap-1.5 align-middle text-stone-600">
                <span>
                  {tr('Buổi', 'Session')} {cls.current_lesson}/{cls.total_lessons}
                </span>
                <span
                  aria-hidden="true"
                  className="inline-block h-1.5 w-14 overflow-hidden rounded-full bg-stone-200"
                >
                  <span
                    className={`block h-full rounded-full ${
                      lessonProgress.isCompletedLessons
                        ? 'bg-rose-500'
                        : lessonProgress.isNearCompletion
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, lessonProgress.percent ?? 0))}%`,
                    }}
                  />
                </span>
              </span>
            ) : (
              <span className="text-stone-500">
                {tr('Buổi', 'Session')} {cls.current_lesson}
              </span>
            )}
          </p>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              data-testid={`class-official-schedule-text-${cls.id}`}
              className={`inline-flex items-center gap-1 font-semibold ${
                isConfirmed ? 'text-red-900' : 'text-stone-500'
              }`}
            >
              <Calendar className="h-3.5 w-3.5 text-red-800" />
              {displaySchedule}
            </span>

            {!isConfirmed && cls.legacyScheduleText && (
              <span className="text-[10px] text-amber-800">
                ({tr('Lịch tạm:', 'Draft:')}{' '}
                {translateScheduleText(cls.legacyScheduleText, lang)})
              </span>
            )}

            {isConfirmed && cls.nextSession && (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                <Clock className="h-3 w-3" />
                {tr('Buổi tới:', 'Next:')}{' '}
                {translateDayLabel(cls.nextSession.dayLabel, lang)},{' '}
                {formatYmdToVnDisplay(cls.nextSession.sessionDate) ||
                  cls.nextSession.sessionDate}{' '}
                ({cls.nextSession.startTime}–{cls.nextSession.endTime})
              </span>
            )}
          </div>
        </div>

        <div className="flex w-full shrink-0 flex-wrap items-center gap-1.5 sm:w-auto sm:flex-nowrap">
          <button
            type="button"
            data-testid={`admin-class-students-btn-${cls.id}`}
            aria-expanded={isRosterExpanded}
            onClick={() => onToggleRoster(cls.id)}
            className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-2 py-1.5 text-[11px] font-bold sm:min-h-[34px] sm:flex-initial sm:gap-1.5 sm:px-3 sm:text-xs ${
              isRosterExpanded
                ? 'border-sky-300 bg-sky-50 text-sky-950 hover:bg-sky-100'
                : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0 text-red-800" />
            <span>{tr('Học viên', 'Students')}</span>
            {isRosterExpanded ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            )}
          </button>

          {onOpenClassSheet && (
            <button
              type="button"
              data-testid={`admin-open-class-sheet-btn-${cls.id}`}
              onClick={() => onOpenClassSheet(cls.id)}
              title={tr('Mở Sổ lớp để xem điểm danh & sửa buổi học', 'Open class sheet to inspect attendance & edit sessions')}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] font-bold text-red-900 hover:bg-red-100 sm:min-h-[34px] sm:flex-initial sm:gap-1.5 sm:px-3 sm:text-xs"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-red-800" />
              <span>{tr('Sổ lớp', 'Sheet')}</span>
            </button>
          )}

          <button
            type="button"
            data-testid={`class-open-chat-btn-${cls.id}`}
            onClick={() => onOpenChat(cls.id)}
            className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 sm:min-h-[34px] sm:flex-initial sm:gap-1.5 sm:px-3 sm:text-xs"
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0" />
            <span data-testid={`admin-open-chat-btn-${cls.id}`}>
              <span className="sm:hidden">Chat</span>
              <span className="hidden sm:inline">{tr('Nhóm chat', 'Group chat')}</span>
            </span>
          </button>

          <button
            type="button"
            data-testid={`admin-class-tuition-btn-${cls.id}`}
            onClick={() => onOpenTuition(cls.id)}
            className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-2 py-1.5 text-[11px] font-bold sm:min-h-[34px] sm:flex-initial sm:gap-1.5 sm:px-3 sm:text-xs ${
              tuitionStatus === 'overdue' || tuitionStatus === 'due_soon'
                ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5 shrink-0 text-red-800" />
            <span>{tr('Thu phí', 'Tuition')}</span>
          </button>

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              data-testid={`admin-class-more-btn-${cls.id}`}
              aria-haspopup="menu"
              aria-expanded={isMoreMenuOpen}
              aria-label={tr('Thêm thao tác', 'More actions')}
              title={tr('Thêm thao tác', 'More actions')}
              onClick={() => onToggleMoreMenu(cls.id)}
              className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-2 py-1.5 text-[11px] font-bold transition-colors sm:min-h-[34px] sm:px-2.5 sm:text-xs ${
                isMoreMenuOpen
                  ? 'border-stone-400 bg-stone-100 text-stone-900'
                  : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              <MoreHorizontal className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{tr('Thêm', 'More')}</span>
              {needsCompletionAttention && (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              )}
            </button>

            {isMoreMenuOpen && (
              <div
                data-testid={`admin-class-more-menu-${cls.id}`}
                role="menu"
                className="absolute right-0 top-full z-30 mt-1.5 w-48 rounded-xl border border-stone-200 bg-white p-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`admin-edit-schedule-btn-${cls.id}`}
                  onClick={() => {
                    onCloseMoreMenu();
                    onEditSchedule(cls);
                  }}
                  className="flex min-h-[36px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-stone-800 hover:bg-red-50 hover:text-red-900"
                >
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-red-800" />
                  <span>
                    {isConfirmed
                      ? tr('Chỉnh lịch', 'Edit schedule')
                      : tr('Cài lịch', 'Set schedule')}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid={`admin-advance-class-btn-${cls.id}`}
                  onClick={() => {
                    onCloseMoreMenu();
                    onAdvanceClass(cls);
                  }}
                  title={tr(
                    'Đóng lớp cũ (giữ đủ công) và mở lớp lộ tiếp theo',
                    'Close old class and create next-level class'
                  )}
                  className={`flex min-h-[36px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold ${
                    needsCompletionAttention
                      ? 'bg-emerald-50/70 text-emerald-950 hover:bg-emerald-100'
                      : 'text-stone-800 hover:bg-emerald-50 hover:text-emerald-950'
                  }`}
                >
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span>{tr('Lên lộ mới', 'Next level')}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid={`admin-close-class-btn-${cls.id}`}
                  onClick={() => {
                    onCloseMoreMenu();
                    onRequestCloseClass(cls);
                  }}
                  title={tr(
                    'Đóng lớp khi kết thúc khóa (giữ nguyên toàn bộ chấm công)',
                    'Close finished class (preserves payroll)'
                  )}
                  className={`flex min-h-[36px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold ${
                    needsCompletionAttention
                      ? 'bg-amber-50/80 text-amber-950 hover:bg-amber-100'
                      : 'text-stone-800 hover:bg-amber-50 hover:text-amber-950'
                  }`}
                >
                  <Archive className="h-3.5 w-3.5 shrink-0 text-amber-800" />
                  <span>{tr('Đóng lớp', 'Close class')}</span>
                </button>

                <div className="my-1 border-t border-stone-100" role="separator" />

                <button
                  type="button"
                  role="menuitem"
                  data-testid={`admin-delete-class-btn-${cls.id}`}
                  aria-label={tr('Xóa lớp', 'Delete class')}
                  title={tr(
                    'Xóa lớp (chỉ dùng khi tạo nhầm)',
                    'Delete class (only for mistakes)'
                  )}
                  onClick={() => {
                    onCloseMoreMenu();
                    onRequestDeleteClass(cls, activeStudentCount);
                  }}
                  className="flex min-h-[36px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{tr('Xóa lớp', 'Delete class')}</span>
                  <span
                    data-testid={`class-delete-btn-${cls.id}`}
                    className="sr-only"
                  >
                    {tr('Xóa lớp', 'Delete class')}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {isRosterExpanded && (
        <ClassRosterInlinePanel
          classItem={{
            id: cls.id,
            name: cls.name,
            teacher_name: cls.teacher_name,
            studentCount: activeStudentCount,
          }}
          allClasses={allClasses}
          isDemoMode={isDemoMode}
          isOpsManager={isOpsManager}
          onLoadClassStudents={onLoadClassStudents}
          onSearchAllStudents={onSearchAllStudents}
          onAddOrUpdateStudentClasses={onAddOrUpdateStudentClasses}
          onCreateStudentInClass={onCreateStudentInClass}
          onUpdateStudentProfile={onUpdateStudentProfile}
          onDeleteStudentAccount={onDeleteStudentAccount}
          onOpenStudentProfile={onOpenStudentProfile}
          onCollapse={() => onToggleRoster(cls.id)}
        />
      )}
    </div>
  );
}

export const AdminClassRow = React.memo(AdminClassRowInner);

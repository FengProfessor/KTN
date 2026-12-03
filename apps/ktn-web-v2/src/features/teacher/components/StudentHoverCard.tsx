import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MessageSquare, BookPlus, Phone, X } from 'lucide-react';
import { useI18n } from '@/i18n';
import type { KtnTeacherSheetStudent } from '@/types/ktn.types';

interface StudentHoverCardProps {
  student: KtnTeacherSheetStudent | null;
  anchorRect: { top: number; left: number; right: number; bottom: number } | null;
  onClose: () => void;
  onMessageStudent: (student: KtnTeacherSheetStudent) => void;
  onRequestCourse: (student: KtnTeacherSheetStudent) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export const StudentHoverCard: React.FC<StudentHoverCardProps> = ({
  student,
  anchorRect,
  onClose,
  onMessageStudent,
  onRequestCourse,
  onMouseEnter,
  onMouseLeave,
}) => {
  const { tr } = useI18n();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 16, left: 16 });

  useLayoutEffect(() => {
    if (!anchorRect || !student) return;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const cardW = cardRef.current?.offsetWidth || 288;
    const cardH = cardRef.current?.offsetHeight || 200;
    const pad = 12;

    let left = anchorRect.right + 8;
    if (left + cardW > vw - pad) {
      left = Math.max(pad, anchorRect.left - cardW - 8);
      if (left + cardW > vw - pad) {
        left = Math.max(pad, vw - cardW - pad);
      }
    }

    let top = anchorRect.top;
    if (top + cardH > vh - pad) {
      top = Math.max(pad, vh - cardH - pad);
    }
    setPos((prev) => (prev.top === top && prev.left === left ? prev : { top, left }));
  }, [anchorRect, student]);

  useEffect(() => {
    if (!student) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [student, onClose]);

  if (!student || !anchorRect) return null;

  const onlineCourses = Array.isArray(student.online_courses) ? student.online_courses : [];
  const phoneDisplay = student.parent_phone || student.parentPhone || student.phone || '—';

  return (
    <div
      ref={cardRef}
      data-testid="student-hover-card"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{ top: pos.top, left: pos.left }}
      className="fixed z-50 !mt-0 w-72 rounded-xl border border-stone-200 bg-white p-3 shadow-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-display text-xs font-extrabold text-stone-900">
            {student.name}
          </p>
          <p className="text-[11px] font-semibold text-stone-500">
            {student.code || student.email}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          aria-label={tr('Đóng', 'Close')}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
        <div className="rounded-lg bg-stone-50 px-2 py-1.5">
          <span className="block text-[10px] text-stone-500">{tr('Chuyên cần', 'Attendance')}</span>
          <span className="font-extrabold text-emerald-800">
            {student.attendanceRate !== null && student.attendanceRate !== undefined
              ? `${student.attendanceRate}%`
              : '—'}
          </span>
        </div>
        <div className="rounded-lg bg-stone-50 px-2 py-1.5">
          <span className="block text-[10px] text-stone-500">{tr('Nộp BTVN', 'Homework')}</span>
          <span className="font-extrabold text-red-800">
            {student.homeworkRate !== null && student.homeworkRate !== undefined
              ? `${student.homeworkRate}%`
              : '—'}
          </span>
        </div>
      </div>

      <div className="mt-2 space-y-1 text-[11px] text-stone-600">
        <p className="flex items-center gap-1.5 truncate">
          <Phone className="h-3 w-3 shrink-0 text-stone-400" />
          <span>{tr('SĐT PH:', 'Parent:')} {phoneDisplay}</span>
        </p>
        <p className="truncate">
          {tr('Khóa Video:', 'Online:')}{' '}
          <strong className="text-stone-800">
            {onlineCourses.length > 0
              ? tr(`${onlineCourses.length} khóa`, `${onlineCourses.length} courses`)
              : tr('Chưa mở', 'None')}
          </strong>
        </p>
      </div>

      <div className="mt-2.5 flex items-center gap-1.5 border-t border-stone-100 pt-2">
        <button
          type="button"
          data-testid={`hover-card-chat-${student.email}`}
          onClick={() => onMessageStudent(student)}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-stone-100 px-2 py-1.5 text-[11px] font-bold text-stone-800 hover:bg-stone-200"
        >
          <MessageSquare className="h-3 w-3" />
          {tr('Nhắn tin', 'Message')}
        </button>
        <button
          type="button"
          data-testid={`hover-card-grant-${student.email}`}
          onClick={() => onRequestCourse(student)}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-red-800 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-red-900"
        >
          <BookPlus className="h-3 w-3" />
          {tr('Cấp khóa', 'Grant Course')}
        </button>
      </div>
    </div>
  );
};

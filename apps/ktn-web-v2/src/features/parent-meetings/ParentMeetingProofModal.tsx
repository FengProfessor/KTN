import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ClipboardPaste,
  FileText,
  Link2,
  Loader2,
  Paperclip,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { CalendarDatePicker } from '@/components/ui/CalendarDatePicker';
import { extractRecordingUrlFromText } from '@/lib/utils';
import { getServerNowMs, ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { getVnNowParts } from '@/features/teacher/utils/scheduleCalendarUtils';
import {
  DEFAULT_NO_FOLLOWUP_FEEDBACK,
  type ParentMeetingMinutesData,
  type ParentMeetingStudentAttendee,
} from './parentMeetingUtils';

export interface ParentMeetingProofTarget {
  classCode: string;
  className?: string;
  milestoneSession: number;
  initialHeldDate?: string | null;
  initialProofImageUrl?: string;
  initialRecordingUrl?: string;
  initialNote?: string;
  initialMinutesData?: ParentMeetingMinutesData | null;
  students?: ParentMeetingStudentAttendee[];
}

export interface ParentMeetingSubmitResult {
  heldDate: string;
  proofImageUrl: string;
  recordingUrl: string;
  note: string;
  requireStructuredMinutes: boolean;
  minutesData: Partial<ParentMeetingMinutesData>;
}

export interface ParentMeetingProofModalProps {
  open: boolean;
  target: ParentMeetingProofTarget | null;
  role: 'teacher' | 'admin';
  mode?: 'complete' | 'edit';
  onClose: () => void;
  onSubmit: (result: ParentMeetingSubmitResult) => Promise<void>;
}

function normalizeImageFile(file: File | null, fallbackPrefix = 'minh-chung-hop'): File | null {
  if (!file) return null;
  if (file.type && !file.type.startsWith('image/')) return null;
  const cleanName = String(file.name || '').trim();
  if (cleanName && cleanName !== 'image.png') {
    return file;
  }
  const ext = (file.type && file.type.split('/')[1]?.split('+')[0]) || 'png';
  return new File([file], `${fallbackPrefix}-${Date.now()}.${ext}`, {
    type: file.type || 'image/png',
  });
}

function extractImageFileFromClipboardData(dt: DataTransfer | null | undefined): File | null {
  if (!dt) return null;
  if (dt.items && dt.items.length > 0) {
    for (let i = 0; i < dt.items.length; i += 1) {
      const item = dt.items[i];
      if (item && item.kind === 'file' && item.type && item.type.startsWith('image/')) {
        const f = normalizeImageFile(item.getAsFile(), 'anh-dan-hop');
        if (f) return f;
      }
    }
  }
  if (dt.files && dt.files.length > 0) {
    for (let i = 0; i < dt.files.length; i += 1) {
      const candidate = dt.files[i];
      if (candidate && (!candidate.type || candidate.type.startsWith('image/'))) {
        const f = normalizeImageFile(candidate, 'anh-dan-hop');
        if (f) return f;
      }
    }
  }
  return null;
}

function isNeutralParentFeedbackText(text: string): boolean {
  const norm = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[.!?,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return true;
  return [
    'phu huynh dong thuan, khong co de xuat them',
    'phu huynh dong thuan khong co de xuat them',
    'khong co de xuat them',
    'khong co van de phat sinh',
    'khong co y kien them',
    'khong co de xuat',
    'binh thuong',
    'on dinh',
    'khong co',
  ].includes(norm);
}

const CLASS_SUMMARY_STARTER_CHIPS = [
  'Lớp học đều, nắm bài tốt',
  'Phản xạ tốt, cần rèn thêm BTVN',
  'Cần lưu ý chuyên cần & chữ Hán',
] as const;

export const ParentMeetingProofModal: React.FC<ParentMeetingProofModalProps> = ({
  open,
  target,
  role,
  mode = 'complete',
  onClose,
  onSubmit,
}) => {
  const { tr } = useI18n();
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const minutesDocInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageSource, setImageSource] = useState<'picker' | 'paste' | 'drop' | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewObjectUrl, setPreviewObjectUrl] = useState('');
  const [heldDate, setHeldDate] = useState('');
  const [recordingUrl, setRecordingUrl] = useState('');
  const [classSummary, setClassSummary] = useState('');
  const [parentFeedback, setParentFeedback] = useState('');
  const [hasFollowUpNeed, setHasFollowUpNeed] = useState(false);
  const [followUpTouched, setFollowUpTouched] = useState(false);
  const [attendedEmails, setAttendedEmails] = useState<string[]>([]);
  const [attendanceInitialized, setAttendanceInitialized] = useState(false);
  const [manualAttendedCount, setManualAttendedCount] = useState<string>('');
  const [minutesDocFile, setMinutesDocFile] = useState<File | null>(null);
  const [existingMinutesFileUrl, setExistingMinutesFileUrl] = useState('');
  const [existingMinutesFileName, setExistingMinutesFileName] = useState('');

  const [showOptionalExtras, setShowOptionalExtras] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteHint, setPasteHint] = useState('');

  const vnTodayStr = getVnNowParts(getServerNowMs()).dateStr;
  const identityKey =
    open && target ? `${target.classCode}|${target.milestoneSession}|${mode}` : '';

  const classDetailQuery = useQuery({
    queryKey: ['parent-meetings-class', target?.classCode, isDemoMode],
    queryFn: async () => {
      if (!target?.classCode || isDemoMode || typeof ktnApi?.getClassParentMeetings !== 'function') {
        return null;
      }
      try {
        return await ktnApi.getClassParentMeetings(target.classCode);
      } catch {
        return null;
      }
    },
    enabled: Boolean(open && target?.classCode && (!target.students || target.students.length === 0) && !isDemoMode),
    staleTime: 30_000,
    retry: false,
  });

  const classStudents = useMemo<ParentMeetingStudentAttendee[]>(() => {
    if (target?.students && target.students.length > 0) return target.students;
    return classDetailQuery.data?.students || [];
  }, [target?.students, classDetailQuery.data?.students]);

  useEffect(() => {
    if (!identityKey || !target) return;
    const initMd = target.initialMinutesData || null;
    const rawInitDate = String(target.initialHeldDate || '').trim().slice(0, 10);
    const safeInitDate =
      role === 'teacher' && /^\d{4}-\d{2}-\d{2}$/.test(rawInitDate) && rawInitDate > vnTodayStr
        ? vnTodayStr
        : rawInitDate || vnTodayStr;
    const initRec = String(target.initialRecordingUrl || '').trim();
    const initDocUrl = String(initMd?.minutesFileUrl || '').trim();
    setSelectedFile(null);
    setImageSource(null);
    setIsDragging(false);
    setPreviewObjectUrl('');
    setHeldDate(safeInitDate);
    setRecordingUrl(initRec);
    setClassSummary(String(initMd?.classSummary || target.initialNote || '').trim());
    setParentFeedback(String(initMd?.parentFeedback || '').trim());
    setHasFollowUpNeed(Boolean(initMd?.hasFollowUpNeed));
    setFollowUpTouched(Boolean(initMd));
    if (initMd && Array.isArray(initMd.attendedStudentEmails) && initMd.attendedStudentEmails.length > 0) {
      setAttendedEmails(initMd.attendedStudentEmails.map((e) => e.toLowerCase()));
      setAttendanceInitialized(true);
    } else {
      setAttendedEmails([]);
      setAttendanceInitialized(false);
    }
    setManualAttendedCount(
      initMd && initMd.attendedCount > 0 ? String(initMd.attendedCount) : ''
    );
    setMinutesDocFile(null);
    setExistingMinutesFileUrl(initDocUrl);
    setExistingMinutesFileName(String(initMd?.minutesFileName || '').trim());
    setShowOptionalExtras(Boolean(initRec || initDocUrl));
    setSubmitting(false);
    setErrorMsg('');
    setPasteHint('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identityKey]);

  useEffect(() => {
    if (!open || attendanceInitialized || classStudents.length === 0) return;
    const initMd = target?.initialMinutesData;
    if (initMd && initMd.totalStudents > 0 && Array.isArray(initMd.attendedStudentEmails)) {
      setAttendedEmails(initMd.attendedStudentEmails.map((e) => e.toLowerCase()));
    } else {
      setAttendedEmails(classStudents.map((s) => s.email.toLowerCase()));
    }
    setAttendanceInitialized(true);
  }, [open, attendanceInitialized, classStudents, target?.initialMinutesData]);

  useEffect(() => {
    if (!selectedFile || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      setPreviewObjectUrl('');
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewObjectUrl(url);
    return () => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore cleanup error
      }
    };
  }, [selectedFile]);

  useEffect(() => {
    if (!open || submitting) return;
    const handleWindowPaste = (ev: ClipboardEvent) => {
      const targetEl = ev.target as HTMLElement | null;
      if (
        targetEl &&
        (targetEl.tagName === 'TEXTAREA' || targetEl.tagName === 'INPUT') &&
        !extractImageFileFromClipboardData(ev.clipboardData)
      ) {
        return;
      }
      const pasted = extractImageFileFromClipboardData(ev.clipboardData);
      if (!pasted) return;
      ev.preventDefault();
      setSelectedFile(pasted);
      setImageSource('paste');
      setErrorMsg('');
      setPasteHint('');
    };
    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [open, submitting]);

  if (!open || !target) return null;

  const existingProofUrl = String(target.initialProofImageUrl || '').trim();
  const displayPreviewUrl =
    previewObjectUrl || (existingProofUrl ? resolveMediaUrl(existingProofUrl) : '');
  const isTeacherNewMinutes = role === 'teacher' && mode !== 'edit';
  const isFutureDateBlocked =
    role === 'teacher' && /^\d{4}-\d{2}-\d{2}$/.test(heldDate) && heldDate > vnTodayStr;

  const attendedSet = new Set(attendedEmails.map((e) => e.toLowerCase()));
  const absentStudents = classStudents.filter((s) => !attendedSet.has(s.email.toLowerCase()));

  const toggleStudentAttended = (email: string) => {
    const em = email.toLowerCase();
    setAttendedEmails((prev) =>
      prev.some((x) => x.toLowerCase() === em)
        ? prev.filter((x) => x.toLowerCase() !== em)
        : [...prev, em]
    );
  };

  const applyIncomingFile = (file: File | null, source: 'picker' | 'paste' | 'drop') => {
    setErrorMsg('');
    setPasteHint('');
    if (!file) {
      setSelectedFile(null);
      setImageSource(null);
      return;
    }
    if (file.type && !file.type.startsWith('image/')) {
      setErrorMsg(
        tr(
          'Vui lòng chọn hoặc dán tệp hình ảnh (PNG, JPG hoặc ảnh chụp màn hình).',
          'Please select or paste an image file.'
        )
      );
      return;
    }
    setSelectedFile(normalizeImageFile(file, source === 'paste' ? 'anh-dan-hop' : 'minh-chung-hop'));
    setImageSource(source);
  };

  const handlePasteFromClipboardButton = async () => {
    setErrorMsg('');
    setPasteHint('');
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.read === 'function'
      ) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            const ext = imgType.split('/')[1]?.split('+')[0] || 'png';
            const pastedFile = new File([blob], `anh-dan-hop-${Date.now()}.${ext}`, {
              type: imgType,
            });
            applyIncomingFile(pastedFile, 'paste');
            return;
          }
        }
        setPasteHint(
          tr(
            'Trong bộ nhớ tạm chưa có ảnh. Hãy chụp màn hình trước rồi nhấn Ctrl+V.',
            'No image found in clipboard. Copy an image first then press Ctrl+V.'
          )
        );
        return;
      }
    } catch {
      // fallback hint
    }
    setPasteHint(
      tr(
        'Nhấn Ctrl+V (hoặc Cmd+V trên Mac) để dán ảnh vừa chụp vào khung bên dưới.',
        'Press Ctrl+V (or Cmd+V on Mac) to paste your screenshot below.'
      )
    );
  };

  const handleParentFeedbackChange = (val: string) => {
    setParentFeedback(val);
    setErrorMsg('');
    if (!followUpTouched) {
      setHasFollowUpNeed(!isNeutralParentFeedbackText(val));
    }
  };

  const handleSelectNoIssueChip = () => {
    setParentFeedback(DEFAULT_NO_FOLLOWUP_FEEDBACK);
    setHasFollowUpNeed(false);
    setFollowUpTouched(false);
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(heldDate)) {
      setErrorMsg(tr('Vui lòng chọn ngày họp hợp lệ.', 'Please select a valid meeting date.'));
      return;
    }
    if (isFutureDateBlocked) {
      setErrorMsg(
        tr('Không thể chọn ngày họp ở tương lai.', 'You cannot pick a future meeting date.')
      );
      return;
    }

    if (isTeacherNewMinutes && classSummary.trim().length < 3) {
      setErrorMsg(
        tr(
          'Vui lòng nhập tóm tắt tình hình học tập của lớp để gửi về Trung tâm.',
          'Please enter a brief summary of class learning progress.'
        )
      );
      return;
    }

    if (isTeacherNewMinutes && parentFeedback.trim().length < 2) {
      setErrorMsg(
        tr(
          'Vui lòng nhập ý kiến phụ huynh hoặc bấm chọn "Phụ huynh đồng thuận, không có đề xuất thêm".',
          'Please enter parent feedback or select the no-issue chip.'
        )
      );
      return;
    }

    const rawRec = recordingUrl.trim();
    const parsedRec = rawRec ? extractRecordingUrlFromText(rawRec, 'vi') : { url: '' };
    if (rawRec && (parsedRec.error || !parsedRec.url)) {
      setErrorMsg(
        parsedRec.error ||
          tr('Đường dẫn video buổi họp chưa hợp lệ.', 'Invalid meeting video link.')
      );
      return;
    }

    if (isTeacherNewMinutes && !selectedFile && !existingProofUrl) {
      setErrorMsg(
        tr(
          'Vui lòng đính kèm ảnh chụp buổi họp phụ huynh trước khi gửi biên bản.',
          'Please attach a parent meeting photo before submitting minutes.'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      let finalProofUrl = existingProofUrl;
      if (selectedFile) {
        const uploaded = await ktnApi.uploadSessionProofImage(selectedFile, {
          classCode: target.classCode,
          sessionNum: target.milestoneSession,
          scopeHint: 'teaching_proof',
        });
        finalProofUrl = uploaded.proofImageUrl;
      }

      if (isTeacherNewMinutes && !finalProofUrl) {
        setErrorMsg(
          tr('Không thể lưu ảnh minh chứng. Vui lòng chọn ảnh lại.', 'Could not save proof image.')
        );
        setSubmitting(false);
        return;
      }

      let finalMinutesFileUrl = existingMinutesFileUrl;
      let finalMinutesFileName = existingMinutesFileName;
      if (minutesDocFile) {
        const uploadedDoc = await ktnApi.uploadParentMeetingMinutesFile(minutesDocFile, {
          classCode: target.classCode,
          sessionNum: target.milestoneSession,
        });
        finalMinutesFileUrl = uploadedDoc.fileUrl;
        finalMinutesFileName = uploadedDoc.fileName;
      }

      const totalStu = classStudents.length;
      const attendedCount =
        totalStu > 0
          ? classStudents.filter((s) => attendedSet.has(s.email.toLowerCase())).length
          : Math.max(0, Math.floor(Number(manualAttendedCount || 0) || 0));

      const cleanSummary = classSummary.trim();
      const cleanFeedback = parentFeedback.trim();
      const ratioPrefix =
        totalStu > 0
          ? `[Tham dự: ${attendedCount}/${totalStu} PH] `
          : attendedCount > 0
            ? `[Tham dự: ${attendedCount} PH] `
            : '';
      const synthesizedNote = `${ratioPrefix}${cleanSummary}${
        cleanFeedback ? ` | Ý kiến PH: ${cleanFeedback}` : ''
      }`
        .trim()
        .slice(0, 600);

      await onSubmit({
        heldDate,
        proofImageUrl: finalProofUrl,
        recordingUrl: parsedRec.url || '',
        note: synthesizedNote,
        requireStructuredMinutes: isTeacherNewMinutes,
        minutesData: {
          attendedStudentEmails:
            totalStu > 0
              ? classStudents
                  .filter((s) => attendedSet.has(s.email.toLowerCase()))
                  .map((s) => s.email)
              : [],
          attendedCount,
          totalStudents: totalStu,
          absentStudentNames: absentStudents.map((s) => s.name),
          classSummary: cleanSummary,
          parentFeedback: cleanFeedback,
          hasFollowUpNeed,
          minutesFileUrl: finalMinutesFileUrl,
          minutesFileName: finalMinutesFileName,
        },
      });
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : tr('Không thể gửi biên bản họp phụ huynh. Vui lòng thử lại.', 'Unable to save minutes.');
      setErrorMsg(msg);
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="pm-proof-modal"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="flex max-h-[92svh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-stone-600" />
              <h3 className="font-display text-sm font-extrabold leading-[1.4] text-stone-900 sm:text-base">
                {mode === 'edit'
                  ? tr('Cập nhật biên bản họp phụ huynh', 'Edit parent meeting minutes')
                  : tr('Biên bản họp phụ huynh', 'Parent meeting minutes')}
              </h3>
            </div>
            <p className="mt-0.5 text-xs font-semibold text-stone-500 tabular-nums">
              {target.classCode}
              {target.className && target.className !== target.classCode
                ? ` · ${target.className}`
                : ''}{' '}
              · {tr(`Buổi ${target.milestoneSession}`, `Session ${target.milestoneSession}`)}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 sm:min-h-[32px] sm:min-w-[32px]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden text-xs">
          <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
            {/* 1. Ngày họp */}
            <div>
              <label className="mb-1 block font-bold text-stone-700">
                {tr('1. Ngày họp *', '1. Meeting date *')}
              </label>
              <CalendarDatePicker
                testId="pm-proof-held-date"
                ariaLabel={tr('Ngày đã họp phụ huynh', 'Meeting date')}
                value={heldDate}
                onChange={(v) => {
                  setHeldDate(v);
                  setErrorMsg('');
                }}
              />
              {isFutureDateBlocked && (
                <p className="mt-1 text-xs font-semibold text-red-700">
                  {tr('Không thể chọn ngày họp ở tương lai.', 'You cannot pick a future meeting date.')}
                </p>
              )}
            </div>

            {/* 2. Điểm danh phụ huynh tham gia */}
            <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-stone-800">
                  <Users className="h-3.5 w-3.5 text-stone-600" />
                  <span>{tr('2. Phụ huynh tham gia', '2. Parent attendance')}</span>
                  {classStudents.length > 0 && (
                    <span
                      data-testid="pm-attendance-ratio-badge"
                      className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-900 tabular-nums"
                    >
                      {classStudents.length - absentStudents.length}/{classStudents.length} PH
                    </span>
                  )}
                </div>

                {classStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (absentStudents.length === 0) {
                        setAttendedEmails([]);
                      } else {
                        setAttendedEmails(classStudents.map((s) => s.email.toLowerCase()));
                      }
                    }}
                    className="min-h-[32px] rounded-md px-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 hover:text-stone-900 sm:min-h-[26px]"
                  >
                    {absentStudents.length === 0
                      ? tr('Bỏ chọn tất cả', 'Clear all')
                      : tr('Chọn đủ cả lớp', 'Select all')}
                  </button>
                )}
              </div>

              {classStudents.length > 0 ? (
                <div className="mt-2 space-y-1.5">
                  <div className="grid max-h-36 grid-cols-1 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
                    {classStudents.map((stu) => {
                      const checked = attendedSet.has(stu.email.toLowerCase());
                      return (
                        <label
                          key={stu.email}
                          className={`flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1 transition-colors sm:min-h-[32px] ${
                            checked
                              ? 'border-stone-300 bg-white text-stone-900'
                              : 'border-stone-200 bg-stone-50 text-stone-500'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudentAttended(stu.email)}
                            className="h-4 w-4 rounded accent-red-800"
                          />
                          <span className="truncate py-[0.15em] -my-[0.15em] font-semibold">{stu.name}</span>
                        </label>
                      );
                    })}
                  </div>
                  {absentStudents.length > 0 && (
                    <p className="text-xs text-stone-600">
                      {tr('Vắng:', 'Absent:')} {absentStudents.map((s) => s.name).join(', ')}
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-xs text-stone-600">
                    {tr('Số phụ huynh tham gia:', 'Parents attended:')}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={manualAttendedCount}
                    onChange={(e) => setManualAttendedCount(e.target.value)}
                    placeholder="VD: 6"
                    className="min-h-[38px] w-24 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-base font-semibold text-stone-900 tabular-nums focus:border-stone-700 focus:outline-none sm:min-h-[32px] sm:text-xs"
                  />
                </div>
              )}
            </div>

            {/* 3. Nội dung đã trao đổi / Tình hình học tập */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                <label className="font-bold text-stone-700">
                  {isTeacherNewMinutes
                    ? tr('3. Nội dung đã trao đổi *', '3. Discussion summary *')
                    : tr('3. Nội dung đã trao đổi', '3. Discussion summary')}
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {CLASS_SUMMARY_STARTER_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        setErrorMsg('');
                        setClassSummary((prev) => {
                          const clean = prev.trim();
                          if (!clean) return chip;
                          if (clean.includes(chip)) return prev;
                          return `${clean}; ${chip}`;
                        });
                      }}
                      className="min-h-[30px] rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-medium text-stone-700 hover:border-stone-400 hover:bg-white sm:min-h-[26px]"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={2}
                data-testid="pm-minutes-class-summary"
                value={classSummary}
                onChange={(e) => {
                  setClassSummary(e.target.value);
                  setErrorMsg('');
                }}
                placeholder={tr(
                  'Tiến độ học của lớp, điểm mạnh và bé cần hỗ trợ thêm ở nhà...',
                  'Overall class progress, strengths, and any student needing extra practice...'
                )}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base leading-[1.45] text-stone-900 placeholder:text-stone-400 focus:border-stone-700 focus:outline-none sm:text-xs"
              />
            </div>

            {/* 4. Ý kiến phụ huynh & đề xuất hỗ trợ */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                <label className="font-bold text-stone-700">
                  {isTeacherNewMinutes
                    ? tr('4. Ý kiến phụ huynh / Đề xuất gửi Trung tâm *', '4. Parent feedback / Support needed *')
                    : tr('4. Ý kiến phụ huynh / Đề xuất gửi Trung tâm', '4. Parent feedback / Support needed')}
                </label>
                <button
                  type="button"
                  data-testid="pm-minutes-no-issue-chip"
                  onClick={handleSelectNoIssueChip}
                  className="min-h-[32px] rounded-md border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-semibold text-stone-700 hover:border-stone-400 hover:bg-white sm:min-h-[26px]"
                >
                  {tr('+ Không có đề xuất thêm', '+ No extra requests')}
                </button>
              </div>
              <textarea
                rows={2}
                data-testid="pm-minutes-parent-feedback"
                value={parentFeedback}
                onChange={(e) => handleParentFeedbackChange(e.target.value)}
                placeholder={tr(
                  'Ý kiến phụ huynh hoặc đề xuất cần Trung tâm tư vấn lộ trình, hỗ trợ kèm bù...',
                  'Parent questions, next-course counseling, or makeup support requests...'
                )}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base leading-[1.45] text-stone-900 placeholder:text-stone-400 focus:border-stone-700 focus:outline-none sm:text-xs"
              />
              <label className="mt-1.5 flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-medium text-stone-700 sm:min-h-[28px]">
                <input
                  type="checkbox"
                  data-testid="pm-minutes-followup-checkbox"
                  checked={hasFollowUpNeed}
                  onChange={(e) => {
                    setHasFollowUpNeed(e.target.checked);
                    setFollowUpTouched(true);
                  }}
                  className="h-4 w-4 rounded accent-red-800"
                />
                <span className={hasFollowUpNeed ? 'font-bold text-red-800' : ''}>
                  {tr(
                    'Có ý kiến phụ huynh cần Quản lý Trung tâm xem & hỗ trợ',
                    'Needs Center Admin follow-up'
                  )}
                </span>
              </label>
            </div>

            {/* 5. Ảnh chụp buổi họp */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-stone-700">
                  {isTeacherNewMinutes
                    ? tr('5. Ảnh chụp buổi họp *', '5. Meeting screenshot / photo *')
                    : tr('5. Ảnh chụp buổi họp (tùy chọn với Quản lý)', '5. Meeting photo (optional for Admin)')}
                </label>
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboardButton()}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-50 sm:min-h-[28px]"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span>{tr('Dán ảnh (Ctrl+V)', 'Paste image (Ctrl+V)')}</span>
                </button>
              </div>

            {pasteHint && (
              <p className="mb-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                {pasteHint}
              </p>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              data-testid="pm-proof-file-input"
              onChange={(e) => applyIncomingFile(e.target.files?.[0] || null, 'picker')}
              className="hidden"
            />

            {displayPreviewUrl ? (
              <div className="relative overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
                <img
                  src={displayPreviewUrl}
                  alt={tr('Ảnh minh chứng họp phụ huynh', 'Parent meeting proof')}
                  className="max-h-48 w-full bg-stone-950/5 object-contain"
                />
                <div className="flex items-center justify-between gap-2 border-t border-stone-200 bg-white px-3 py-2 text-[11px]">
                  <span className="truncate font-semibold text-emerald-700">
                    {imageSource === 'paste'
                      ? tr('Đã dán ảnh từ bộ nhớ tạm', 'Pasted from clipboard')
                      : selectedFile?.name || tr('Ảnh minh chứng hiện tại', 'Current proof photo')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-lg border border-stone-200 px-2 py-1 font-bold text-stone-700 hover:bg-stone-100"
                    >
                      {tr('Đổi ảnh', 'Replace')}
                    </button>
                    {selectedFile && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFile(null);
                          setImageSource(null);
                          setPreviewObjectUrl('');
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="rounded-lg border border-rose-200 px-2 py-1 font-bold text-rose-700 hover:bg-rose-50"
                      >
                        {tr('Bỏ chọn', 'Clear')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  applyIncomingFile(e.dataTransfer?.files?.[0] || null, 'drop');
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors ${
                  isDragging
                    ? 'border-red-700 bg-red-50/60'
                    : 'border-stone-300 bg-stone-50/60 hover:border-red-700/60 hover:bg-stone-100/70'
                }`}
              >
                <div className="mb-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-red-50 text-red-800">
                  <Camera className="h-4 w-4" />
                </div>
                <p className="font-bold text-stone-800">
                  {tr('Chọn ảnh, kéo thả hoặc nhấn Ctrl+V để dán', 'Choose photo, drop, or Ctrl+V to paste')}
                </p>
                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-stone-500">
                  <Upload className="h-3 w-3" />
                  <span>{tr('Ảnh chụp màn hình phòng họp Zoom / Google Meet', 'Zoom / Meet meeting screenshot')}</span>
                </p>
              </div>
            )}
          </div>

            {/* 6. Tệp biên bản & Link video (tùy chọn — thu gọn mặc định) */}
            <div className="rounded-xl border border-stone-200 bg-stone-50/50">
              <button
                type="button"
                onClick={() => setShowOptionalExtras((v) => !v)}
                className="flex min-h-[38px] w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-stone-700 hover:text-stone-900 sm:min-h-[32px]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Paperclip className="h-3.5 w-3.5 text-stone-500" />
                  <span>
                    {tr(
                      'Đính kèm tệp biên bản hoặc link video buổi họp (không bắt buộc)',
                      'Attach minutes file or meeting video link (optional)'
                    )}
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-stone-400 transition-transform duration-200 ${
                    showOptionalExtras ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <div
                className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                  showOptionalExtras ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="grid grid-cols-1 gap-3 border-t border-stone-200 p-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 flex items-center gap-1.5 font-semibold text-stone-700">
                        <Paperclip className="h-3.5 w-3.5 text-stone-500" />
                        <span>{tr('Tệp biên bản (PDF / Word / Excel)', 'Minutes file')}</span>
                      </label>
                      <input
                        ref={minutesDocInputRef}
                        type="file"
                        accept=".pdf,.doc,.docx,.xlsx,.xls,image/*"
                        data-testid="pm-minutes-doc-input"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          setMinutesDocFile(f);
                          setErrorMsg('');
                        }}
                        className="hidden"
                      />
                      {minutesDocFile || existingMinutesFileUrl ? (
                        <div className="flex min-h-[38px] items-center justify-between gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs sm:min-h-[34px]">
                          <span className="truncate font-semibold text-stone-800">
                            {minutesDocFile?.name ||
                              existingMinutesFileName ||
                              tr('Tệp biên bản đã đính kèm', 'Attached file')}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setMinutesDocFile(null);
                              setExistingMinutesFileUrl('');
                              setExistingMinutesFileName('');
                              if (minutesDocInputRef.current) minutesDocInputRef.current.value = '';
                            }}
                            className="shrink-0 font-bold text-red-700 hover:underline"
                          >
                            {tr('Bỏ', 'Remove')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => minutesDocInputRef.current?.click()}
                          className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 sm:min-h-[34px]"
                        >
                          <Upload className="h-3.5 w-3.5 text-stone-600" />
                          <span>{tr('Chọn tệp biên bản...', 'Attach file...')}</span>
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 font-semibold text-stone-700">
                        <Link2 className="h-3.5 w-3.5 text-stone-500" />
                        <span>{tr('Link video buổi họp', 'Meeting video link')}</span>
                      </label>
                      <input
                        type="url"
                        data-testid="pm-proof-recording-input"
                        value={recordingUrl}
                        onChange={(e) => {
                          setRecordingUrl(e.target.value);
                          setErrorMsg('');
                        }}
                        placeholder="drive.google.com/..."
                        className="min-h-[40px] w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-base font-medium text-stone-900 focus:border-stone-700 focus:outline-none sm:min-h-[34px] sm:text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/80 px-3 py-2 text-xs font-semibold text-red-800"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-stone-200 bg-stone-50/80 px-4 py-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-stone-300 bg-white px-4 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 sm:min-h-[36px]"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || isFutureDateBlocked}
              data-testid="pm-proof-submit-btn"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-red-800 px-4 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900 disabled:opacity-60 sm:min-h-[36px]"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              <span>
                {mode === 'edit'
                  ? tr('Lưu biên bản', 'Save minutes')
                  : tr('Gửi biên bản', 'Submit minutes')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

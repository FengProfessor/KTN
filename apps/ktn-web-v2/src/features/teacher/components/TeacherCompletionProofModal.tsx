import React, { useEffect, useRef, useState } from 'react';
import { compressImageIfNeeded, PROOF_IMAGE_COMPRESS_MIN_BYTES, PROOF_IMAGE_MAX_DIM } from '@/lib/mediaCompression';
import {
  Camera,
  Check,
  ClipboardPaste,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { CalendarDatePicker } from '@/components/ui/CalendarDatePicker';
import { extractRecordingUrlFromText } from '@/lib/utils';
import { ktnApi, getServerNowMs, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { getVnNowParts } from '../utils/scheduleCalendarUtils';

export interface CompletionProofSessionTarget {
  title: string;
  subtitle?: string;
  classCode?: string;
  sessionNum?: number;
  initialSessionDate?: string;
  allowEditDate?: boolean;
  initialSessionNum?: number;
  allowEditSessionNum?: boolean;
  assignmentId?: string;
  badgeLabel?: string;
  badgeTone?: 'slate' | 'sky' | 'violet';
  initialProofImageUrl?: string;
  initialRecordingUrl?: string;
  scheduledShiftIndex?: number;
  scheduledShiftTotal?: number;
  hasCoTeacher?: boolean;
  existingSessions?: Array<{
    sessionNum?: number | null;
    session_num?: number | null;
    sessionDate?: string | null;
    session_date?: string | null;
    taughtAt?: string | null;
    taught_at?: string | null;
    status?: string | null;
  }>;
}

export interface TeacherCompletionProofModalProps {
  open: boolean;
  target: CompletionProofSessionTarget | null;
  mode?: 'complete' | 'edit_record';
  allowPastMonth?: boolean;
  onClose: () => void;
  onSubmit: (result: {
    proofImageUrl: string;
    recordingUrl: string;
    sessionDate?: string;
    sessionNum?: number;
    confirmAdditionalShift?: boolean;
  }) => Promise<void>;
}

function getBadgeClass(tone?: 'slate' | 'sky' | 'violet'): string {
  if (tone === 'sky') {
    return 'bg-sky-100 text-sky-800 border border-sky-200';
  }
  if (tone === 'violet') {
    return 'bg-violet-100 text-violet-800 border border-violet-200';
  }
  return 'bg-stone-100 text-stone-700 border border-stone-200';
}

function normalizeImageFile(file: File | null, fallbackPrefix = 'anh-buoi-hoc'): File | null {
  if (!file) return null;
  if (file.type && !file.type.startsWith('image/')) return null;
  const cleanName = String(file.name || '').trim();
  if (cleanName && cleanName !== 'image.png') {
    return file;
  }
  const ext = (file.type && file.type.split('/')[1]?.split('+')[0]) || 'png';
  return new File([file], `${fallbackPrefix}-${Date.now()}.${ext}`, {
    type: file.type || 'image/png'
  });
}

function extractImageFileFromClipboardData(dt: DataTransfer | null | undefined): File | null {
  if (!dt) return null;
  if (dt.items && dt.items.length > 0) {
    for (let i = 0; i < dt.items.length; i += 1) {
      const item = dt.items[i];
      if (item && item.kind === 'file' && item.type && item.type.startsWith('image/')) {
        const f = normalizeImageFile(item.getAsFile(), 'anh-dan');
        if (f) return f;
      }
    }
  }
  if (dt.files && dt.files.length > 0) {
    for (let i = 0; i < dt.files.length; i += 1) {
      const candidate = dt.files[i];
      if (candidate && (!candidate.type || candidate.type.startsWith('image/'))) {
        const f = normalizeImageFile(candidate, 'anh-dan');
        if (f) return f;
      }
    }
  }
  return null;
}

export const TeacherCompletionProofModal: React.FC<TeacherCompletionProofModalProps> = ({
  open,
  target,
  mode = 'complete',
  allowPastMonth = false,
  onClose,
  onSubmit
}) => {
  const { tr } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageSource, setImageSource] = useState<'picker' | 'paste' | 'drop' | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string>('');
  const [recordingUrl, setRecordingUrl] = useState<string>('');
  const [sessionDateInput, setSessionDateInput] = useState<string>('');
  const [sessionNumInput, setSessionNumInput] = useState<string>('');
  const [sameDayConfirmed, setSameDayConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteHint, setPasteHint] = useState('');

  const targetIdentityKey =
    open && target
      ? `${target.classCode || ''}|${target.sessionNum ?? ''}|${target.initialSessionDate || ''}|${target.assignmentId || ''}|${mode}`
      : '';

  useEffect(() => {
    if (!targetIdentityKey || !target) return;
    setSelectedFile(null);
    setImageSource(null);
    setIsDragging(false);
    setPreviewObjectUrl('');
    setRecordingUrl(String(target.initialRecordingUrl || '').trim());
    setSessionDateInput(String(target.initialSessionDate || '').trim().slice(0, 10));
    const initNum = target.initialSessionNum ?? target.sessionNum;
    setSessionNumInput(initNum && initNum >= 1 ? String(initNum) : '');
    setSameDayConfirmed(false);
    setSubmitting(false);
    setErrorMsg('');
    setPasteHint('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIdentityKey]);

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
        // Ignore cleanup failure in jsdom/mocked env
      }
    };
  }, [selectedFile]);

  const isEditRecordOnly = mode === 'edit_record';

  useEffect(() => {
    if (!open || isEditRecordOnly || submitting) return;
    const handleWindowPaste = (ev: ClipboardEvent) => {
      const pastedImage = extractImageFileFromClipboardData(ev.clipboardData);
      if (!pastedImage) return;
      ev.preventDefault();
      setSelectedFile(pastedImage);
      setImageSource('paste');
      setErrorMsg('');
      setPasteHint('');
    };
    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [open, isEditRecordOnly, submitting]);

  if (!open || !target) return null;

  const existingProofUrl = String(target.initialProofImageUrl || '').trim();
  const displayPreviewUrl = previewObjectUrl || (existingProofUrl ? resolveMediaUrl(existingProofUrl) : '');
  const hasPhotoAttached = Boolean(selectedFile || displayPreviewUrl);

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
          'Please choose or paste an image file (PNG, JPG, or screenshot).'
        )
      );
      return;
    }
    const normalized = normalizeImageFile(file, source === 'paste' ? 'anh-dan' : 'anh-buoi-hoc');
    setSelectedFile(normalized);
    setImageSource(source);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    applyIncomingFile(e.target.files?.[0] || null, 'picker');
  };

  const handlePasteFromClipboardButton = async () => {
    setErrorMsg('');
    setPasteHint('');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            const ext = imgType.split('/')[1]?.split('+')[0] || 'png';
            const pastedFile = new File([blob], `anh-dan-${Date.now()}.${ext}`, { type: imgType });
            applyIncomingFile(pastedFile, 'paste');
            return;
          }
        }
        setPasteHint(
          tr(
            'Trong bộ nhớ tạm chưa có ảnh. Hãy chụp màn hình hoặc sao chép ảnh trước, rồi bấm Ctrl+V.',
            'No image found in clipboard. Take a screenshot or copy an image first, then press Ctrl+V.'
          )
        );
        return;
      }
    } catch {
      // Fallback hint when clipboard permission requires direct Ctrl+V
    }
    setPasteHint(
      tr(
        'Nhấn Ctrl+V (hoặc Cmd+V trên Mac) để dán ảnh vừa chụp ngay vào khung bên dưới.',
        'Press Ctrl+V (or Cmd+V on Mac) to paste your screenshot directly below.'
      )
    );
  };

  const handleClearImage = () => {
    setSelectedFile(null);
    setImageSource(null);
    setPreviewObjectUrl('');
    setPasteHint('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const vnTodayStr = getVnNowParts(getServerNowMs()).dateStr;
  const effectiveSessionDate = (
    target?.allowEditDate
      ? sessionDateInput
      : target?.initialSessionDate || sessionDateInput || ''
  )
    .trim()
    .slice(0, 10);
  const effectiveSessionNum =
    target?.allowEditSessionNum && sessionNumInput.trim()
      ? Math.floor(Number(sessionNumInput))
      : target?.sessionNum || 0;
  const isFutureDateBlocked = Boolean(
    mode !== 'edit_record' &&
      !target?.assignmentId &&
      /^\d{4}-\d{2}-\d{2}$/.test(effectiveSessionDate) &&
      effectiveSessionDate > vnTodayStr
  );
  const currentMonthFloor = `${vnTodayStr.slice(0, 7)}-01`;
  const isPastMonthBlocked = Boolean(
    !allowPastMonth &&
      mode !== 'edit_record' &&
      !target?.assignmentId &&
      /^\d{4}-\d{2}-\d{2}$/.test(effectiveSessionDate) &&
      effectiveSessionDate < currentMonthFloor
  );
  const sameDayTaughtSessions = (target?.existingSessions || []).filter((s) => {
    if (s?.status !== 'taught') return false;
    const sNum = Math.floor(Number(s?.session_num || s?.sessionNum || 0));
    if (effectiveSessionNum > 0 && sNum === effectiveSessionNum) return false;
    let sYmd = String(s?.session_date || s?.sessionDate || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sYmd) && (s?.taught_at || s?.taughtAt)) {
      const ms = Date.parse(String(s.taught_at || s.taughtAt));
      if (Number.isFinite(ms)) sYmd = getVnNowParts(ms).dateStr;
    }
    return Boolean(effectiveSessionDate && sYmd === effectiveSessionDate);
  });
  const scheduledShiftTotal = Number(target?.scheduledShiftTotal || 0);
  const scheduledShiftIndex = Number(target?.scheduledShiftIndex || 0);
  const isScheduledMultiShiftDay = Boolean(
    scheduledShiftTotal >= 2 &&
      (!target?.allowEditDate || effectiveSessionDate === String(target?.initialSessionDate || '').trim().slice(0, 10)) &&
      sameDayTaughtSessions.length < scheduledShiftTotal
  );
  const requiresUnscheduledSameDayConfirm = sameDayTaughtSessions.length > 0 && !isScheduledMultiShiftDay;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    const rawRec = recordingUrl.trim();
    const parsedRec = rawRec ? extractRecordingUrlFromText(rawRec, 'vi') : { url: '' };
    if (rawRec && (parsedRec.error || !parsedRec.url)) {
      setErrorMsg(
        parsedRec.error ||
          tr(
            'Link video ghi lại buổi học cần bắt đầu bằng https:// hoặc http://.',
            'The lesson recording link must start with https:// or http://.'
          )
      );
      return;
    }
    const cleanRecordUrl = parsedRec.url || '';

    if (!isEditRecordOnly && isFutureDateBlocked) {
      setErrorMsg(
        tr(
          'Chưa đến ngày học này nên chưa thể chấm công Đã dạy. Vui lòng chọn đúng ngày thực dạy.',
          'You cannot mark a future date as taught. Please pick the actual lesson date.'
        )
      );
      return;
    }

    if (!isEditRecordOnly && isPastMonthBlocked) {
      setErrorMsg(
        tr(
          'Ngày dạy đang thuộc tháng trước (đã khóa sổ). Nếu đây là buổi dạy trong tháng này, vui lòng chọn lại đúng ngày thực dạy ở trên.',
          'Past-month dates are locked. Select the actual current-month lesson date above.'
        )
      );
      return;
    }

    if (!isEditRecordOnly && requiresUnscheduledSameDayConfirm && !sameDayConfirmed) {
      setErrorMsg(
        tr(
          'Lớp đã có buổi khác dạy trong ngày này. Vui lòng tick xác nhận đây là ca dạy riêng trước khi bấm Đã dạy.',
          'Another session is already marked on this date. Please confirm this is a separate shift.'
        )
      );
      return;
    }

    if (!isEditRecordOnly && !selectedFile && !existingProofUrl) {
      setErrorMsg(
        tr(
          'Vui lòng thêm ảnh minh chứng buổi học trước khi bấm xác nhận đã dạy.',
          'Please attach a lesson proof photo before confirming completion.'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      let finalProofUrl = existingProofUrl;
      if (selectedFile) {
        const rescaled = await compressImageIfNeeded(selectedFile, {
          minBytes: PROOF_IMAGE_COMPRESS_MIN_BYTES,
          maxDim: PROOF_IMAGE_MAX_DIM,
          quality: 0.78,
          preferWebp: true
        }).catch(() => ({ file: selectedFile }));
        const uploaded = await ktnApi.uploadSessionProofImage(rescaled.file || selectedFile, {
          classCode: target.classCode,
          sessionNum: target.sessionNum,
          assignmentId: target.assignmentId
        });
        finalProofUrl = uploaded.proofImageUrl;
      }

      if (!isEditRecordOnly && !finalProofUrl) {
        setErrorMsg(
          tr(
            'Không thể lưu ảnh minh chứng. Vui lòng chọn ảnh lại.',
            'Could not save the proof image. Please select an image again.'
          )
        );
        return;
      }

      if (!isEditRecordOnly && target.allowEditDate && !/^\d{4}-\d{2}-\d{2}$/.test(sessionDateInput)) {
        setErrorMsg(tr('Vui lòng chọn ngày dạy thực tế hợp lệ.', 'Please choose a valid session date.'));
        setSubmitting(false);
        return;
      }

      const parsedNum =
        !isEditRecordOnly && target.allowEditSessionNum && sessionNumInput.trim()
          ? Math.floor(Number(sessionNumInput))
          : target.sessionNum;
      if (!isEditRecordOnly && target.allowEditSessionNum && (!parsedNum || parsedNum < 1)) {
        setErrorMsg(tr('Vui lòng nhập số buổi hợp lệ (>= 1).', 'Please enter a valid session number.'));
        setSubmitting(false);
        return;
      }

      await onSubmit({
        proofImageUrl: finalProofUrl,
        recordingUrl: cleanRecordUrl,
        ...(target.allowEditDate && /^\d{4}-\d{2}-\d{2}$/.test(sessionDateInput)
          ? { sessionDate: sessionDateInput }
          : {}),
        ...(parsedNum && parsedNum >= 1 ? { sessionNum: parsedNum } : {}),
        ...(!isEditRecordOnly && sameDayTaughtSessions.length > 0 && (isScheduledMultiShiftDay || sameDayConfirmed)
          ? { confirmAdditionalShift: true }
          : {}),
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : tr(
              'Chưa lưu được xác nhận buổi dạy. Vui lòng thử lại.',
              'Could not save lesson completion. Please try again.'
            );
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="completion-proof-modal"
      role="dialog"
      aria-modal="true"
      aria-label={
        isEditRecordOnly
          ? tr('Cập nhật link record buổi học', 'Update lesson recording link')
          : tr('Gửi minh chứng hoàn thành buổi dạy', 'Submit lesson completion proof')
      }
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/55 p-3 sm:p-4 backdrop-blur-[1px]"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget && !submitting) onClose();
      }}
    >
      <div className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 bg-stone-50/70 px-4 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {target.badgeLabel && (
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${getBadgeClass(target.badgeTone)}`}>
                  {target.badgeLabel}
                </span>
              )}
              <h3 className="text-sm sm:text-base font-extrabold text-stone-900 truncate">
                {isEditRecordOnly
                  ? tr('Video xem lại buổi học', 'Update Lesson Video Link')
                  : tr('Minh chứng xác nhận đã dạy', 'Lesson Completion Proof')}
              </h3>
            </div>
            <p className="mt-1 text-xs font-semibold text-stone-700 truncate">{target.title}</p>
            {target.subtitle && (
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <p className="text-[11px] text-stone-500 truncate">{target.subtitle}</p>
                {!isEditRecordOnly && isScheduledMultiShiftDay && scheduledShiftIndex >= 1 && (
                  <span
                    data-testid="completion-proof-scheduled-shift-pill"
                    className="inline-flex shrink-0 items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800"
                  >
                    {tr(
                      `Ca ${scheduledShiftIndex}/${scheduledShiftTotal} theo lịch`,
                      `Shift ${scheduledShiftIndex}/${scheduledShiftTotal} scheduled`
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label={tr('Đóng hộp thoại minh chứng', 'Close completion proof dialog')}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {!isEditRecordOnly && (target.allowEditDate || target.allowEditSessionNum) && (
            <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-2.5 sm:grid-cols-2">
              {target.allowEditDate && (
                <div className={target.allowEditSessionNum ? '' : 'sm:col-span-2'}>
                  <label
                    htmlFor="completion-proof-date-input-trigger"
                    className="mb-1 block text-[11px] font-bold text-stone-800"
                  >
                    {tr('Ngày dạy thực tế (DD/MM/YYYY)', 'Actual session date (DD/MM/YYYY)')}
                  </label>
                  <CalendarDatePicker
                    testId="completion-proof-date-input"
                    ariaLabel={tr('Ngày dạy thực tế', 'Actual session date')}
                    value={sessionDateInput}
                    disabled={submitting}
                    onChange={(d) => {
                      setErrorMsg('');
                      setSameDayConfirmed(false);
                      setSessionDateInput(d);
                    }}
                  />
                </div>
              )}
              {target.allowEditSessionNum && (
                <div>
                  <label
                    htmlFor="completion-proof-session-num-input"
                    className="mb-1 block text-[11px] font-bold text-stone-800"
                  >
                    {tr('Số buổi', 'Session #')}
                  </label>
                  <input
                    id="completion-proof-session-num-input"
                    data-testid="completion-proof-session-num-input"
                    type="number"
                    min="1"
                    value={sessionNumInput}
                    onChange={(ev) => {
                      setErrorMsg('');
                      setSameDayConfirmed(false);
                      setSessionNumInput(ev.target.value);
                    }}
                    disabled={submitting}
                    className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-900 focus:border-[#991B1B] focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {!isEditRecordOnly && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="completion-proof-file-input"
                  className="text-xs font-bold text-stone-800 flex items-center gap-1.5"
                >
                  <Camera className="h-3.5 w-3.5 text-[#991B1B]" />
                  {tr('Ảnh minh chứng buổi học', 'Lesson Proof Photo')} <span className="text-rose-600">*</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="completion-proof-paste-btn"
                    disabled={submitting}
                    onClick={handlePasteFromClipboardButton}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:border-[#991B1B]/40 hover:text-[#991B1B] disabled:opacity-50"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span className="sm:hidden">{tr('Dán ảnh', 'Paste')}</span>
                    <span className="hidden sm:inline">{tr('Dán ảnh (Ctrl+V)', 'Paste photo (Ctrl+V)')}</span>
                  </button>
                  {selectedFile && (
                    <button
                      type="button"
                      data-testid="completion-proof-clear-image-btn"
                      disabled={submitting}
                      onClick={handleClearImage}
                      className="inline-flex min-h-[36px] items-center gap-0.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-500 hover:border-rose-300 hover:text-rose-700 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>{tr('Xóa ảnh', 'Remove photo')}</span>
                    </button>
                  )}
                </div>
              </div>

              {target.hasCoTeacher !== false && (
                <p
                  data-testid="completion-proof-coteacher-hint"
                  className="mb-2 rounded-lg border border-amber-200 bg-amber-50/75 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-amber-900"
                >
                  {tr(
                    'Lưu ý: Nếu buổi có trợ giảng hoặc GV bản ngữ, cần chụp ảnh lớp có đầy đủ các thành viên (bạn, GV bản ngữ, trợ giảng, học sinh).',
                    'Note: If a TA or Native Teacher joins, capture a class photo with all members (you, Native Teacher, TA, students).'
                  )}
                </p>
              )}

              <label
                htmlFor="completion-proof-file-input"
                onDragOver={(ev) => {
                  ev.preventDefault();
                  if (!submitting) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(ev) => {
                  ev.preventDefault();
                  setIsDragging(false);
                  if (submitting) return;
                  const dropped = extractImageFileFromClipboardData(ev.dataTransfer);
                  if (dropped) {
                    applyIncomingFile(dropped, 'drop');
                  } else {
                    setErrorMsg(
                      tr(
                        'Vui lòng thả tệp hình ảnh (PNG, JPG hoặc ảnh chụp màn hình).',
                        'Please drop an image file (PNG, JPG, or screenshot).'
                      )
                    );
                  }
                }}
                className={`block cursor-pointer rounded-xl border-2 border-dashed p-3 transition-colors ${
                  isDragging
                    ? 'border-[#991B1B] bg-rose-50/70'
                    : hasPhotoAttached
                    ? 'border-emerald-300 bg-emerald-50/40'
                    : 'border-stone-300 bg-stone-50/70 hover:border-[#991B1B]/50 hover:bg-rose-50/30'
                }`}
              >
                <input
                  ref={fileInputRef}
                  id="completion-proof-file-input"
                  data-testid="completion-proof-file-input"
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  disabled={submitting}
                  className="sr-only"
                />

                {hasPhotoAttached ? (
                  <div className="flex items-center gap-3">
                    {displayPreviewUrl ? (
                      <img
                        src={displayPreviewUrl}
                        alt={tr('Xem trước ảnh minh chứng buổi học', 'Lesson proof photo preview')}
                        className="h-16 w-24 rounded-lg border border-stone-200 object-cover bg-white shrink-0"
                      />
                    ) : (
                      <div className="flex h-16 w-24 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-700 shrink-0">
                        <ImageIcon className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p
                        data-testid="completion-proof-attached-label"
                        className="text-xs font-bold text-emerald-800 truncate"
                      >
                        {imageSource === 'paste'
                          ? tr('Đã dán ảnh chụp màn hình', 'Screenshot pasted')
                          : selectedFile?.name || tr('Ảnh minh chứng đã đính kèm', 'Proof photo attached')}
                      </p>
                      <p className="mt-0.5 text-[11px] text-stone-600">
                        {tr(
                          'Nhấn Ctrl+V để dán ảnh khác, hoặc chạm để chọn từ máy',
                          'Press Ctrl+V to paste another photo, or click to pick from device'
                        )}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-3 text-center">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white border border-stone-200 text-[#991B1B] shadow-2xs mb-1.5">
                      <Upload className="h-4 w-4" />
                    </div>
                    <p className="text-xs font-bold text-stone-800">
                      {tr(
                        'Chạm chọn ảnh hoặc nhấn Ctrl+V',
                        'Paste photo (Ctrl+V) or choose from device'
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {tr(
                        'Không cần lưu ảnh về máy',
                        'No file saving needed'
                      )}
                    </p>
                  </div>
                )}
              </label>

              {pasteHint && (
                <p
                  data-testid="completion-proof-paste-hint"
                  className="mt-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5"
                >
                  {pasteHint}
                </p>
              )}
            </div>
          )}

          {isEditRecordOnly && existingProofUrl && (
            <div className="flex items-center gap-2.5 rounded-xl border border-stone-200 bg-stone-50 p-2.5">
              <ImageIcon className="h-4 w-4 text-emerald-700 shrink-0" />
              <span className="text-xs font-medium text-stone-700 flex-1">
                {tr('Ảnh minh chứng đã được lưu', 'Proof photo saved')}
              </span>
              <a
                href={resolveMediaUrl(existingProofUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold text-[#991B1B] hover:underline"
              >
                {tr('Xem ảnh', 'View photo')} <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          <div>
            <label
              htmlFor="completion-proof-recording-input"
              className="mb-1.5 text-xs font-bold text-stone-800 flex items-center justify-between gap-2"
            >
              <span className="inline-flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5 text-stone-600" />
                {tr('Video xem lại', 'Lesson Video Link')}
              </span>
              <span className="text-[11px] font-normal text-stone-500">
                {tr('Tùy chọn', 'Optional')}
              </span>
            </label>
            <input
              id="completion-proof-recording-input"
              data-testid="completion-proof-recording-input"
              type="text"
              inputMode="url"
              value={recordingUrl}
              onChange={(ev) => {
                setErrorMsg('');
                setRecordingUrl(ev.target.value);
              }}
              disabled={submitting}
              placeholder={tr(
                'Dán link Zoom / Google Drive...',
                'Paste Zoom / Google Drive link...'
              )}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#991B1B] focus:outline-none focus:ring-2 focus:ring-[#991B1B]/15"
            />
          </div>

          {isFutureDateBlocked && (
            <div
              data-testid="completion-proof-future-date-warning"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
            >
              {tr(
                'Chưa đến ngày học này nên chưa thể chấm công Đã dạy. Nếu muốn chấm buổi đã học, hãy chọn lại đúng ngày thực dạy ở trên.',
                'Future dates cannot be marked as taught yet. Pick the actual lesson date above.'
              )}
            </div>
          )}

          {isPastMonthBlocked && (
            <div
              data-testid="completion-proof-past-month-warning"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
            >
              {tr(
                'Ngày dạy đang thuộc tháng trước (đã khóa sổ). Nếu đây là buổi dạy trong tháng này, vui lòng chọn lại đúng ngày thực dạy ở trên.',
                'Past-month dates are locked. Select the actual current-month lesson date above.'
              )}
            </div>
          )}

          {!isEditRecordOnly && requiresUnscheduledSameDayConfirm && (
            <label
              data-testid="same-day-multi-shift-confirm-box"
              className="flex cursor-pointer items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950"
            >
              <input
                type="checkbox"
                data-testid="same-day-multi-shift-confirm-checkbox"
                checked={sameDayConfirmed}
                onChange={(ev) => {
                  setErrorMsg('');
                  setSameDayConfirmed(ev.target.checked);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-amber-700"
              />
              <span className="font-semibold leading-snug">
                {tr(
                  'Lớp đã có buổi khác dạy trong ngày này (VD: dạy 2 ca/ngày). Tôi xác nhận đây là ca dạy riêng và tính thêm 1 công.',
                  'Another shift was already marked taught on this date. I confirm this is a separate shift (+1 session).'
                )}
              </span>
            </label>
          )}
          {!isEditRecordOnly && isScheduledMultiShiftDay && (
            <p
              data-testid="same-day-scheduled-shift-hint"
              className="text-[11px] text-stone-500"
            >
              {tr(
                'Chỉ hiện cảnh báo nếu chấm thêm ca phát sinh ngoài lịch cố định.',
                'Warning only appears for extra shifts outside your scheduled slots.'
              )}
            </p>
          )}

          {errorMsg && (
            <div
              data-testid="completion-proof-error"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1 border-t border-stone-100">
            <button
              type="button"
              data-testid="completion-proof-cancel-btn"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              data-testid="completion-proof-submit-btn"
              disabled={submitting}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-60 shadow-2xs"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {tr('Đang lưu minh chứng...', 'Saving proof...')}
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  {isEditRecordOnly
                    ? tr('Lưu link ghi hình', 'Save Recording Link')
                    : tr('Xác nhận đã dạy', 'Confirm Taught')}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

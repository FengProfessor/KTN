import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardPaste,
  Link2,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { CalendarDatePicker } from '@/components/ui/CalendarDatePicker';
import { extractRecordingUrlFromText } from '@/lib/utils';
import { getServerNowMs, ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { getVnNowParts } from '@/features/teacher/utils/scheduleCalendarUtils';

export interface ParentMeetingProofTarget {
  classCode: string;
  className?: string;
  milestoneSession: number;
  initialHeldDate?: string | null;
  initialProofImageUrl?: string;
  initialRecordingUrl?: string;
  initialNote?: string;
}

export interface ParentMeetingProofModalProps {
  open: boolean;
  target: ParentMeetingProofTarget | null;
  role: 'teacher' | 'admin';
  mode?: 'complete' | 'edit';
  onClose: () => void;
  onSubmit: (result: {
    heldDate: string;
    proofImageUrl: string;
    recordingUrl: string;
    note: string;
  }) => Promise<void>;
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

export const ParentMeetingProofModal: React.FC<ParentMeetingProofModalProps> = ({
  open,
  target,
  role,
  mode = 'complete',
  onClose,
  onSubmit,
}) => {
  const { tr } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageSource, setImageSource] = useState<'picker' | 'paste' | 'drop' | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewObjectUrl, setPreviewObjectUrl] = useState('');
  const [heldDate, setHeldDate] = useState('');
  const [recordingUrl, setRecordingUrl] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteHint, setPasteHint] = useState('');

  const vnTodayStr = getVnNowParts(getServerNowMs()).dateStr;
  const identityKey =
    open && target ? `${target.classCode}|${target.milestoneSession}|${mode}` : '';

  useEffect(() => {
    if (!identityKey || !target) return;
    setSelectedFile(null);
    setImageSource(null);
    setIsDragging(false);
    setPreviewObjectUrl('');
    setHeldDate(String(target.initialHeldDate || vnTodayStr).trim().slice(0, 10));
    setRecordingUrl(String(target.initialRecordingUrl || '').trim());
    setNote(String(target.initialNote || '').trim());
    setSubmitting(false);
    setErrorMsg('');
    setPasteHint('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identityKey]);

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
  const isTeacherRequirePhoto = role === 'teacher' && mode !== 'edit';
  const isFutureDateBlocked =
    role === 'teacher' && /^\d{4}-\d{2}-\d{2}$/.test(heldDate) && heldDate > vnTodayStr;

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

    const rawRec = recordingUrl.trim();
    const parsedRec = rawRec ? extractRecordingUrlFromText(rawRec, 'vi') : { url: '' };
    if (rawRec && (parsedRec.error || !parsedRec.url)) {
      setErrorMsg(
        parsedRec.error ||
          tr(
            'Link video buổi họp cần bắt đầu bằng https:// hoặc http://.',
            'Recording link must start with https:// or http://.'
          )
      );
      return;
    }

    if (isTeacherRequirePhoto && !selectedFile && !existingProofUrl) {
      setErrorMsg(
        tr(
          'Vui lòng đính kèm ảnh minh chứng buổi họp phụ huynh trước khi bấm Đã họp.',
          'Please attach a parent meeting proof photo before confirming.'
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

      if (isTeacherRequirePhoto && !finalProofUrl) {
        setErrorMsg(
          tr('Không thể lưu ảnh minh chứng. Vui lòng chọn ảnh lại.', 'Could not save proof image.')
        );
        setSubmitting(false);
        return;
      }

      await onSubmit({
        heldDate,
        proofImageUrl: finalProofUrl,
        recordingUrl: parsedRec.url || '',
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : tr('Không thể lưu xác nhận họp phụ huynh. Vui lòng thử lại.', 'Unable to save.');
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
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 bg-stone-50/70 px-4 py-3.5">
          <div className="min-w-0">
            <h3 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
              {mode === 'edit'
                ? tr('Sửa minh chứng họp phụ huynh', 'Edit meeting proof')
                : tr('Xác nhận đã họp phụ huynh', 'Confirm parent meeting completed')}
            </h3>
            <p className="mt-0.5 text-xs font-semibold text-stone-600">
              {target.classCode}
              {target.className && target.className !== target.classCode
                ? ` — ${target.className}`
                : ''}{' '}
              · {tr(`Mốc Buổi ${target.milestoneSession}`, `Session ${target.milestoneSession}`)}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 p-4 text-xs">
          <div>
            <label className="mb-1 block font-bold text-stone-700">
              {tr('Ngày đã họp phụ huynh *', 'Meeting date *')}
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
              <p className="mt-1 text-[11px] font-semibold text-rose-700">
                {tr(
                  'Không thể chọn ngày họp ở tương lai.',
                  'You cannot pick a future meeting date.'
                )}
              </p>
            )}
          </div>

          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="font-bold text-stone-700">
                {isTeacherRequirePhoto
                  ? tr('Ảnh minh chứng đã họp *', 'Meeting proof photo *')
                  : tr('Ảnh minh chứng đã họp (tùy chọn với Quản lý)', 'Meeting proof photo (optional for Admin)')}
              </label>
              <button
                type="button"
                onClick={() => void handlePasteFromClipboardButton()}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
              >
                <ClipboardPaste className="h-3 w-3" />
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
                  className="max-h-56 w-full object-contain bg-stone-950/5"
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
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
                  isDragging
                    ? 'border-red-700 bg-red-50/60'
                    : 'border-stone-300 bg-stone-50/60 hover:border-red-700/60 hover:bg-stone-100/70'
                }`}
              >
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-800">
                  <Camera className="h-5 w-5" />
                </div>
                <p className="font-bold text-stone-800">
                  {tr('Chọn ảnh, kéo thả hoặc nhấn Ctrl+V để dán', 'Choose photo, drop, or Ctrl+V to paste')}
                </p>
                <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-stone-500">
                  <Upload className="h-3 w-3" />
                  <span>{tr('Ảnh chụp phòng họp Zoom/Google Meet hoặc biên bản họp', 'Zoom/Meet screenshot or meeting snapshot')}</span>
                </p>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 font-bold text-stone-700">
              <Link2 className="h-3.5 w-3.5 text-stone-500" />
              <span>{tr('Link video buổi họp (tùy chọn)', 'Meeting video link (optional)')}</span>
            </label>
            <input
              type="url"
              data-testid="pm-proof-recording-input"
              value={recordingUrl}
              onChange={(e) => {
                setRecordingUrl(e.target.value);
                setErrorMsg('');
              }}
              placeholder="https://drive.google.com/..."
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs font-medium text-stone-900 focus:border-red-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-bold text-stone-700">
              {tr('Ghi chú sau buổi họp (tùy chọn)', 'Meeting notes (optional)')}
            </label>
            <textarea
              rows={2}
              data-testid="pm-proof-note-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={tr(
                'VD: Đã trao đổi với 6/6 phụ huynh, các bé tiến bộ tốt...',
                'e.g. Met with 6/6 parents, shared progress summary...'
              )}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:border-red-800 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-100 pt-3">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[38px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || isFutureDateBlocked}
              data-testid="pm-proof-submit-btn"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-red-900 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              <span>
                {mode === 'edit'
                  ? tr('Lưu chỉnh sửa', 'Save changes')
                  : tr('Xác nhận đã họp', 'Confirm completed')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

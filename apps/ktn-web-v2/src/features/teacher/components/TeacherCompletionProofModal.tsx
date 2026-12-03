import React, { useEffect, useRef, useState } from 'react';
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
import { ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';

export interface CompletionProofSessionTarget {
  title: string;
  subtitle?: string;
  classCode?: string;
  sessionNum?: number;
  assignmentId?: string;
  badgeLabel?: string;
  badgeTone?: 'slate' | 'sky' | 'violet';
  initialProofImageUrl?: string;
  initialRecordingUrl?: string;
}

export interface TeacherCompletionProofModalProps {
  open: boolean;
  target: CompletionProofSessionTarget | null;
  mode?: 'complete' | 'edit_record';
  onClose: () => void;
  onSubmit: (result: { proofImageUrl: string; recordingUrl: string }) => Promise<void>;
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
  onClose,
  onSubmit
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageSource, setImageSource] = useState<'picker' | 'paste' | 'drop' | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string>('');
  const [recordingUrl, setRecordingUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteHint, setPasteHint] = useState('');

  useEffect(() => {
    if (!open || !target) return;
    setSelectedFile(null);
    setImageSource(null);
    setIsDragging(false);
    setPreviewObjectUrl('');
    setRecordingUrl(String(target.initialRecordingUrl || '').trim());
    setSubmitting(false);
    setErrorMsg('');
    setPasteHint('');
  }, [open, target]);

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
      setErrorMsg('Vui lòng chọn hoặc dán tệp hình ảnh (PNG, JPG hoặc ảnh chụp màn hình).');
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
        setPasteHint('Trong bộ nhớ tạm chưa có ảnh. Hãy chụp màn hình hoặc sao chép ảnh trước, rồi bấm Ctrl+V.');
        return;
      }
    } catch {
      // Fallback hint when clipboard permission requires direct Ctrl+V
    }
    setPasteHint('Nhấn Ctrl+V (hoặc Cmd+V trên Mac) để dán ảnh vừa chụp ngay vào khung bên dưới.');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    const cleanRecordUrl = recordingUrl.trim();
    if (cleanRecordUrl && !/^https?:\/\//i.test(cleanRecordUrl)) {
      setErrorMsg('Link video ghi lại buổi học cần bắt đầu bằng https:// hoặc http://.');
      return;
    }

    if (!isEditRecordOnly && !selectedFile && !existingProofUrl) {
      setErrorMsg('Vui lòng thêm ảnh minh chứng buổi học trước khi bấm xác nhận đã dạy.');
      return;
    }

    setSubmitting(true);
    try {
      let finalProofUrl = existingProofUrl;
      if (selectedFile) {
        const uploaded = await ktnApi.uploadSessionProofImage(selectedFile, {
          classCode: target.classCode,
          sessionNum: target.sessionNum,
          assignmentId: target.assignmentId
        });
        finalProofUrl = uploaded.proofImageUrl;
      }

      if (!isEditRecordOnly && !finalProofUrl) {
        setErrorMsg('Không thể lưu ảnh minh chứng. Vui lòng chọn ảnh lại.');
        return;
      }

      await onSubmit({
        proofImageUrl: finalProofUrl,
        recordingUrl: cleanRecordUrl
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Chưa lưu được xác nhận buổi dạy. Vui lòng thử lại.';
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
      aria-label={isEditRecordOnly ? 'Cập nhật link record buổi học' : 'Gửi minh chứng hoàn thành buổi dạy'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/55 p-3 sm:p-4 backdrop-blur-[1px]"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 bg-stone-50/70 px-4 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {target.badgeLabel && (
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${getBadgeClass(target.badgeTone)}`}>
                  {target.badgeLabel}
                </span>
              )}
              <h3 className="text-sm sm:text-base font-extrabold text-stone-900 truncate">
                {isEditRecordOnly ? 'Cập nhật link record buổi học' : 'Minh chứng xác nhận đã dạy'}
              </h3>
            </div>
            <p className="mt-1 text-xs font-semibold text-stone-700 truncate">{target.title}</p>
            {target.subtitle && (
              <p className="text-[11px] text-stone-500 mt-0.5 truncate">{target.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Đóng hộp thoại minh chứng"
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {!isEditRecordOnly && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="completion-proof-file-input"
                  className="text-xs font-bold text-stone-800 flex items-center gap-1.5"
                >
                  <Camera className="h-3.5 w-3.5 text-[#991B1B]" />
                  Ảnh minh chứng buổi học <span className="text-rose-600">*</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="completion-proof-paste-btn"
                    disabled={submitting}
                    onClick={handlePasteFromClipboardButton}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-bold text-stone-700 hover:border-[#991B1B]/40 hover:text-[#991B1B] disabled:opacity-50"
                  >
                    <ClipboardPaste className="h-3 w-3" />
                    <span>Dán ảnh (Ctrl+V)</span>
                  </button>
                  {selectedFile && (
                    <button
                      type="button"
                      data-testid="completion-proof-clear-image-btn"
                      disabled={submitting}
                      onClick={handleClearImage}
                      className="inline-flex items-center gap-0.5 rounded-lg border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-500 hover:border-rose-300 hover:text-rose-700 disabled:opacity-50"
                    >
                      <X className="h-3 w-3" />
                      <span>Xóa ảnh</span>
                    </button>
                  )}
                </div>
              </div>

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
                    setErrorMsg('Vui lòng thả tệp hình ảnh (PNG, JPG hoặc ảnh chụp màn hình).');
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
                        alt="Xem trước ảnh minh chứng buổi học"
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
                          ? 'Đã dán ảnh chụp màn hình'
                          : selectedFile?.name || 'Ảnh minh chứng đã đính kèm'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-stone-600">
                        Nhấn Ctrl+V để dán ảnh khác, hoặc chạm để chọn từ máy
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-3 text-center">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white border border-stone-200 text-[#991B1B] shadow-2xs mb-1.5">
                      <Upload className="h-4 w-4" />
                    </div>
                    <p className="text-xs font-bold text-stone-800">
                      Dán ảnh trực tiếp (Ctrl+V) hoặc chọn từ máy
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      Chụp màn hình lớp học rồi nhấn Ctrl+V để dán ngay, không cần lưu file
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
              <span className="text-xs font-medium text-stone-700 flex-1">Ảnh minh chứng đã được lưu</span>
              <a
                href={resolveMediaUrl(existingProofUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold text-[#991B1B] hover:underline"
              >
                Xem ảnh <ExternalLink className="h-3 w-3" />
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
                Link video ghi lại buổi học
              </span>
              <span className="text-[11px] font-normal text-stone-500">Không bắt buộc ngay</span>
            </label>
            <input
              id="completion-proof-recording-input"
              data-testid="completion-proof-recording-input"
              type="url"
              value={recordingUrl}
              onChange={(ev) => {
                setErrorMsg('');
                setRecordingUrl(ev.target.value);
              }}
              disabled={submitting}
              placeholder="Dán link ghi hình Zoom / Google Drive (có thể bổ sung sau)"
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#991B1B] focus:outline-none focus:ring-2 focus:ring-[#991B1B]/15"
            />
          </div>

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
              className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              data-testid="completion-proof-submit-btn"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-60 shadow-2xs"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Đang lưu minh chứng...
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  {isEditRecordOnly ? 'Lưu link ghi hình' : 'Xác nhận đã dạy'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

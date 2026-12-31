import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileCode2, Loader2, Upload, X } from 'lucide-react';
import { useI18n } from '@/i18n';
import { formatBytes } from '@/services/api/ktnApiClient';
import { parseLectureBulkFileDefaults } from './LectureBulkUploadModal';
import type {
  KtnLectureDeckItem,
  KtnLectureTrackId,
  KtnLectureTrackMeta,
} from '@/types/ktn.types';

const MAX_HTML_SIZE_BYTES = 25 * 1024 * 1024;

interface LectureUploadModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  tracks: KtnLectureTrackMeta[];
  defaultTrackId?: KtnLectureTrackId;
  initialLecture?: KtnLectureDeckItem | null;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (values: {
    trackId: KtnLectureTrackId;
    title: string;
    lessonNumber: number | null;
    description: string;
    file: File | null;
  }) => void | Promise<void>;
}

function titleFromHtmlFileName(fileName: string): string {
  return String(fileName || '')
    .replace(/\.(html?|htm)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const LectureUploadModal: React.FC<LectureUploadModalProps> = ({
  open,
  mode,
  tracks,
  defaultTrackId,
  initialLecture,
  isSubmitting,
  errorMessage,
  onClose,
  onSubmit,
}) => {
  const { lang, tr } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const trackTouchedRef = useRef<boolean>(false);

  const [trackId, setTrackId] = useState<KtnLectureTrackId>(
    initialLecture?.trackId || defaultTrackId || tracks[0]?.id || 'LO_1'
  );
  const [title, setTitle] = useState<string>(initialLecture?.title || '');
  const [lessonNumberInput, setLessonNumberInput] = useState<string>(
    initialLecture?.lessonNumber ? String(initialLecture.lessonNumber) : ''
  );
  const [description, setDescription] = useState<string>(initialLecture?.description || '');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    trackTouchedRef.current = false;
    setTrackId(initialLecture?.trackId || defaultTrackId || tracks[0]?.id || 'LO_1');
    setTitle(initialLecture?.title || '');
    setLessonNumberInput(initialLecture?.lessonNumber ? String(initialLecture.lessonNumber) : '');
    setDescription(initialLecture?.description || '');
    setSelectedFile(null);
    setLocalError(null);
  }, [open, initialLecture, defaultTrackId, tracks]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isSubmitting, onClose]);

  if (!open) return null;

  const handleFilePick = (file: File | null) => {
    setLocalError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!/\.html?$/i.test(file.name)) {
      setLocalError(
        tr('Vui lòng chỉ chọn tệp bài giảng định dạng .html.', 'Please select a .html lecture file.')
      );
      return;
    }
    if (file.size <= 0) {
      setLocalError(tr('Tệp đang trống. Vui lòng chọn tệp khác.', 'Selected file is empty.'));
      return;
    }
    if (file.size > MAX_HTML_SIZE_BYTES) {
      setLocalError(
        tr('Tệp vượt quá dung lượng tối đa 25 MB.', 'File exceeds the 25 MB size limit.')
      );
      return;
    }
    setSelectedFile(file);
    const parsed = parseLectureBulkFileDefaults(file.name, trackId);
    if (!title.trim()) {
      setTitle(parsed.title || titleFromHtmlFileName(file.name));
    }
    if (!lessonNumberInput.trim() && parsed.lessonNumber !== null) {
      setLessonNumberInput(String(parsed.lessonNumber));
    }
    if (mode === 'create' && !trackTouchedRef.current && parsed.trackId !== trackId) {
      setTrackId(parsed.trackId);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setLocalError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setLocalError(tr('Vui lòng nhập tiêu đề bài giảng.', 'Please enter a lecture title.'));
      return;
    }

    let lessonNumber: number | null = null;
    if (lessonNumberInput.trim() !== '') {
      const parsed = Number(lessonNumberInput.trim());
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
        setLocalError(
          tr('Số buổi phải là số nguyên từ 1 đến 500.', 'Lesson number must be between 1 and 500.')
        );
        return;
      }
      lessonNumber = parsed;
    }

    if (mode === 'create' && !selectedFile) {
      setLocalError(
        tr('Vui lòng chọn tệp bài giảng .html để đăng tải.', 'Please select a .html file to upload.')
      );
      return;
    }

    void onSubmit({
      trackId,
      title: trimmedTitle,
      lessonNumber,
      description: description.trim(),
      file: selectedFile,
    });
  };

  const activeError = localError || errorMessage;

  const modalNode = (
    <div
      data-testid="lecture-upload-modal"
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === 'create'
          ? tr('Đăng bài giảng mới', 'Upload new lecture')
          : tr('Chỉnh sửa bài giảng', 'Edit lecture')
      }
      className="fixed inset-0 z-[130] !m-0 flex items-end justify-center bg-stone-950/60 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
              {mode === 'create'
                ? tr('Đăng bài giảng mới', 'Upload new lecture')
                : tr('Chỉnh sửa bài giảng', 'Edit lecture')}
            </h2>
            <p className="text-[11px] text-stone-500">
              {tr(
                'Giáo viên chỉ xem và trình chiếu, không tải xuống máy.',
                'Teachers can present only — no file downloads.'
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="flex-1 space-y-3.5 overflow-y-auto p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-bold text-stone-700">
                {tr('Lộ giảng dạy', 'Teaching track')} *
              </span>
              <select
                data-testid="lecture-form-track"
                value={trackId}
                onChange={(e) => {
                  trackTouchedRef.current = true;
                  setTrackId(e.target.value as KtnLectureTrackId);
                }}
                disabled={isSubmitting}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 outline-none focus:border-red-700 focus:ring-2 focus:ring-red-100"
              >
                {tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {lang === 'en' ? t.labelEn : t.labelVi}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold text-stone-700">
                {tr('Số buổi (tuỳ chọn)', 'Lesson #')}
              </span>
              <input
                data-testid="lecture-form-lesson"
                type="number"
                min={1}
                max={500}
                inputMode="numeric"
                placeholder={tr('VD: 1', 'e.g. 1')}
                value={lessonNumberInput}
                onChange={(e) => setLessonNumberInput(e.target.value)}
                disabled={isSubmitting}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm text-stone-900 outline-none focus:border-red-700 focus:ring-2 focus:ring-red-100"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-bold text-stone-700">
              {tr('Tiêu đề bài giảng', 'Lecture title')} *
            </span>
            <input
              data-testid="lecture-form-title"
              type="text"
              maxLength={200}
              placeholder={tr('VD: Bài 1 — Làm quen Pinyin & Chào hỏi', 'e.g. Lesson 1 — Greetings')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSubmitting}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm text-stone-900 outline-none focus:border-red-700 focus:ring-2 focus:ring-red-100"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-bold text-stone-700">
              {tr('Ghi chú ngắn (tuỳ chọn)', 'Short note (optional)')}
            </span>
            <textarea
              data-testid="lecture-form-description"
              rows={2}
              maxLength={1000}
              placeholder={tr(
                'Lưu ý cho giáo viên khi đứng lớp...',
                'Notes for teachers during class...'
              )}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSubmitting}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-red-700 focus:ring-2 focus:ring-red-100"
            />
          </label>

          <div>
            <span className="mb-1 block text-xs font-bold text-stone-700">
              {mode === 'create'
                ? tr('Tệp bài giảng (.html)', 'Lecture file (.html)') + ' *'
                : tr('Thay tệp bài giảng (.html, để trống nếu giữ nguyên)', 'Replace file (.html, optional)')}
            </span>
            <input
              ref={fileInputRef}
              data-testid="lecture-form-file"
              type="file"
              accept=".html,.htm,text/html"
              disabled={isSubmitting}
              onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
              className="sr-only"
            />
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFilePick(e.dataTransfer.files?.[0] || null);
              }}
              className="flex min-h-[96px] w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-stone-300 bg-stone-50 px-4 py-3 text-center transition-colors hover:border-red-400 hover:bg-red-50/40 disabled:opacity-60"
            >
              {selectedFile ? (
                <>
                  <FileCode2 className="h-6 w-6 text-red-800" />
                  <p className="max-w-full truncate text-xs font-bold text-stone-900">
                    {selectedFile.name}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {formatBytes(selectedFile.size)} ·{' '}
                    {tr('Bấm để chọn lại', 'Tap to change')}
                  </p>
                </>
              ) : (
                <>
                  <Upload className="h-6 w-6 text-stone-500" />
                  <p className="text-xs font-bold text-stone-700">
                    {tr('Chọn hoặc kéo thả tệp .html vào đây', 'Select or drop a .html file here')}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {mode === 'edit' && initialLecture
                      ? tr(
                          `Hiện tại: ${initialLecture.fileName} (${formatBytes(initialLecture.fileSize)})`,
                          `Current: ${initialLecture.fileName} (${formatBytes(initialLecture.fileSize)})`
                        )
                      : tr('Tối đa 25 MB', 'Max 25 MB')}
                  </p>
                </>
              )}
            </button>
          </div>

          {activeError ? (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800"
            >
              {activeError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 border-t border-stone-100 pt-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-stone-200 bg-white px-4 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              data-testid="lecture-form-submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-red-800 px-5 text-xs font-bold text-white shadow-sm hover:bg-red-900 disabled:opacity-60"
            >
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {mode === 'create'
                ? tr('Đăng tải', 'Upload')
                : tr('Lưu thay đổi', 'Save changes')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};

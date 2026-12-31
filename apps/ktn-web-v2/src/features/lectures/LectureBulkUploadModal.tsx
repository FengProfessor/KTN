import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  FileCode2,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import { formatBytes, ktnApi } from '@/services/api/ktnApiClient';
import { normalizeVietnameseText } from '@/lib/utils';
import type { KtnLectureTrackId, KtnLectureTrackMeta } from '@/types/ktn.types';

const MAX_HTML_SIZE_BYTES = 25 * 1024 * 1024;
const BULK_UPLOAD_CONCURRENCY = 2;

export interface ParsedBulkLectureDefaults {
  trackId: KtnLectureTrackId;
  lessonNumber: number | null;
  title: string;
}

/**
 * Infers track, lesson number, and clean title from a lecture HTML filename.
 * Uses simple lookbehind-free patterns for iOS Safari < 16.4 compatibility.
 */
export function parseLectureBulkFileDefaults(
  fileName: string,
  fallbackTrackId: KtnLectureTrackId
): ParsedBulkLectureDefaults {
  const base = String(fileName || '').replace(/\.(html?|htm)$/i, '').trim();
  const cleanTitle = base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const norm = normalizeVietnameseText(cleanTitle);

  let trackId: KtnLectureTrackId = fallbackTrackId;
  if (/\blo\s*mini\b|\blomini\b/.test(norm)) {
    trackId = 'LO_MINI';
  } else {
    const loMatch = norm.match(/\blo\s*([1-7])\b/);
    if (loMatch && loMatch[1]) {
      trackId = `LO_${loMatch[1]}` as KtnLectureTrackId;
    } else if (/\bhsk[\s\d]*mini\b|\bhskmini\b/.test(norm)) {
      trackId = 'HSK_MINI';
    } else if (/\bhsk\s*\d*\b/.test(norm)) {
      trackId = 'HSK';
    } else if (/\bphon\s*the\b|\bphonthe\b/.test(norm)) {
      trackId = 'PHON_THE';
    }
  }

  let lessonNumber: number | null = null;
  const lessonMatch =
    norm.match(/\b(?:bai|buoi|lesson)\s*0*(\d{1,3})\b/) ||
    norm.match(/\bb0*(\d{1,3})\b/);
  if (lessonMatch && lessonMatch[1]) {
    const parsed = Number(lessonMatch[1]);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 500) {
      lessonNumber = parsed;
    }
  }

  return {
    trackId,
    lessonNumber,
    title: cleanTitle || base || 'Bài giảng mới',
  };
}

type BulkRowStatus = 'pending' | 'invalid' | 'uploading' | 'success' | 'error';

interface BulkLectureRow {
  uid: string;
  file: File;
  trackId: KtnLectureTrackId;
  lessonNumberInput: string;
  title: string;
  status: BulkRowStatus;
  errorMessage?: string;
}

interface LectureBulkUploadModalProps {
  open: boolean;
  tracks: KtnLectureTrackMeta[];
  defaultTrackId?: KtnLectureTrackId;
  isDemoMode: boolean;
  onClose: () => void;
  onCompleted: (uploadedCount: number) => void;
}

function buildRowSignature(file: File): string {
  return `${file.name}::${file.size}`;
}

function validateHtmlFile(file: File, tr: (vi: string, en: string) => string): string | null {
  if (!/\.html?$/i.test(file.name)) {
    return tr('Chỉ nhận tệp .html.', 'Only .html files allowed.');
  }
  if (file.size <= 0) {
    return tr('Tệp đang trống.', 'File is empty.');
  }
  if (file.size > MAX_HTML_SIZE_BYTES) {
    return tr('Vượt quá giới hạn 25 MB.', 'Exceeds 25 MB limit.');
  }
  return null;
}

function sortRows(rows: BulkLectureRow[]): BulkLectureRow[] {
  return [...rows].sort((a, b) => {
    if (a.trackId !== b.trackId) return a.trackId.localeCompare(b.trackId);
    const aNum = a.lessonNumberInput.trim() ? Number(a.lessonNumberInput.trim()) : Number.POSITIVE_INFINITY;
    const bNum = b.lessonNumberInput.trim() ? Number(b.lessonNumberInput.trim()) : Number.POSITIVE_INFINITY;
    if (aNum !== bNum) return aNum - bNum;
    return a.title.localeCompare(b.title);
  });
}

export const LectureBulkUploadModal: React.FC<LectureBulkUploadModalProps> = ({
  open,
  tracks,
  defaultTrackId,
  isDemoMode,
  onClose,
  onCompleted,
}) => {
  const { lang, tr } = useI18n();
  const addToast = useUiStore((s) => s.addToast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const isRunningRef = useRef<boolean>(false);

  const fallbackTrack: KtnLectureTrackId = defaultTrackId || tracks[0]?.id || 'LO_1';
  const [batchTrackId, setBatchTrackId] = useState<KtnLectureTrackId>(fallbackTrack);
  const [rows, setRows] = useState<BulkLectureRow[]>([]);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [progressDone, setProgressDone] = useState<number>(0);
  const [progressTotal, setProgressTotal] = useState<number>(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setBatchTrackId(defaultTrackId || tracks[0]?.id || 'LO_1');
    setRows([]);
    setIsUploading(false);
    setProgressDone(0);
    setProgressTotal(0);
  }, [open, defaultTrackId, tracks]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isUploading) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isUploading, onClose]);

  const counts = useMemo(() => {
    let pending = 0;
    let invalid = 0;
    let success = 0;
    let error = 0;
    let uploading = 0;
    for (const r of rows) {
      if (r.status === 'pending') pending += 1;
      else if (r.status === 'invalid') invalid += 1;
      else if (r.status === 'success') success += 1;
      else if (r.status === 'error') error += 1;
      else if (r.status === 'uploading') uploading += 1;
    }
    return { pending, invalid, success, error, uploading };
  }, [rows]);

  if (!open) return null;

  const appendFiles = (fileList: FileList | File[] | null) => {
    if (!fileList) return;
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setRows((prev) => {
      const seen = new Set(prev.map((r) => buildRowSignature(r.file)));
      const next = [...prev];
      for (const file of incoming) {
        const sig = buildRowSignature(file);
        if (seen.has(sig)) continue;
        seen.add(sig);
        const validationErr = validateHtmlFile(file, tr);
        const parsed = parseLectureBulkFileDefaults(file.name, batchTrackId);
        next.push({
          uid: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          file,
          trackId: parsed.trackId,
          lessonNumberInput: parsed.lessonNumber !== null ? String(parsed.lessonNumber) : '',
          title: parsed.title,
          status: validationErr ? 'invalid' : 'pending',
          errorMessage: validationErr || undefined,
        });
      }
      return sortRows(next);
    });
  };

  const applyDefaultTrackToAll = () => {
    setRows((prev) =>
      prev.map((r) =>
        r.status === 'success' || r.status === 'uploading'
          ? r
          : { ...r, trackId: batchTrackId }
      )
    );
  };

  const updateRow = (uid: string, patch: Partial<BulkLectureRow>) => {
    setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));
  };

  const removeRow = (uid: string) => {
    if (isUploading) return;
    setRows((prev) => prev.filter((r) => r.uid !== uid));
  };

  const runUpload = async (onlyErrors: boolean) => {
    if (isRunningRef.current) return;
    const targetRows = rows.filter((r) =>
      onlyErrors ? r.status === 'error' : r.status === 'pending' || r.status === 'error'
    );
    if (targetRows.length === 0) return;

    // Validate titles and lesson numbers right before uploading
    const validatedTargets: Array<{ row: BulkLectureRow; lessonNumber: number | null; title: string }> = [];
    const inlineErrors = new Map<string, string>();
    for (const row of targetRows) {
      const cleanTitle = row.title.trim();
      if (!cleanTitle) {
        inlineErrors.set(row.uid, tr('Chưa nhập tiêu đề bài giảng.', 'Missing lecture title.'));
        continue;
      }
      let lessonNum: number | null = null;
      const rawLesson = row.lessonNumberInput.trim();
      if (rawLesson !== '') {
        const parsed = Number(rawLesson);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
          inlineErrors.set(
            row.uid,
            tr('Số buổi phải từ 1 đến 500.', 'Lesson number must be 1–500.')
          );
          continue;
        }
        lessonNum = parsed;
      }
      validatedTargets.push({ row, lessonNumber: lessonNum, title: cleanTitle });
    }

    if (inlineErrors.size > 0) {
      setRows((prev) =>
        prev.map((r) =>
          inlineErrors.has(r.uid)
            ? { ...r, status: 'error', errorMessage: inlineErrors.get(r.uid) }
            : r
        )
      );
    }

    if (validatedTargets.length === 0) return;

    isRunningRef.current = true;
    setIsUploading(true);
    setProgressDone(0);
    setProgressTotal(validatedTargets.length);

    let cursor = 0;
    let doneCount = 0;
    let okCount = 0;
    let failCount = 0;

    const worker = async () => {
      while (cursor < validatedTargets.length) {
        const idx = cursor;
        cursor += 1;
        const { row, lessonNumber, title } = validatedTargets[idx];

        if (isMountedRef.current) {
          setRows((prev) =>
            prev.map((r) =>
              r.uid === row.uid ? { ...r, status: 'uploading', errorMessage: undefined } : r
            )
          );
        }

        try {
          if (isDemoMode) {
            await new Promise((resolve) => setTimeout(resolve, 60));
          } else {
            await ktnApi.uploadLecture({
              trackId: row.trackId,
              title,
              lessonNumber,
              description: '',
              file: row.file,
            });
          }
          okCount += 1;
          if (isMountedRef.current) {
            setRows((prev) =>
              prev.map((r) =>
                r.uid === row.uid ? { ...r, status: 'success', errorMessage: undefined } : r
              )
            );
          }
        } catch (err) {
          failCount += 1;
          const msg =
            err instanceof Error
              ? err.message
              : tr('Không tải lên được tệp này.', 'Could not upload this file.');
          if (isMountedRef.current) {
            setRows((prev) =>
              prev.map((r) =>
                r.uid === row.uid ? { ...r, status: 'error', errorMessage: msg } : r
              )
            );
          }
        } finally {
          doneCount += 1;
          if (isMountedRef.current) {
            setProgressDone(doneCount);
          }
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(BULK_UPLOAD_CONCURRENCY, validatedTargets.length) },
      () => worker()
    );
    await Promise.all(workers);

    isRunningRef.current = false;
    if (isMountedRef.current) {
      setIsUploading(false);
    }

    if (okCount > 0) {
      onCompleted(okCount);
    }

    addToast({
      variant: failCount === 0 ? 'success' : okCount > 0 ? 'warning' : 'error',
      title: tr(
        `Đã đăng tải thành công ${okCount}/${validatedTargets.length} bài giảng`,
        `Uploaded ${okCount}/${validatedTargets.length} lectures`
      ),
      description:
        failCount > 0
          ? tr(
              `Còn ${failCount} tệp bị lỗi. Bấm "Thử lại tệp lỗi" để gửi lại riêng các tệp đó.`,
              `${failCount} file(s) failed. Click "Retry failed" to re-upload only those files.`
            )
          : undefined,
    });
  };

  const progressPct =
    progressTotal > 0 ? Math.min(100, Math.round((progressDone / progressTotal) * 100)) : 0;
  const uploadableCount = counts.pending + counts.error;

  const modalNode = (
    <div
      data-testid="bulk-lecture-modal"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Đăng hàng loạt bài giảng', 'Bulk upload lectures')}
      className="fixed inset-0 z-[130] !m-0 flex items-end justify-center bg-stone-950/60 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={() => {
        if (!isUploading) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-stone-200 px-4 py-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
              {tr('Đăng hàng loạt bài giảng', 'Bulk upload lectures')}
            </h2>
            <p className="text-[11px] text-stone-500">
              {tr(
                'Chọn nhiều tệp .html cùng lúc — tự nhận diện Lộ, số buổi và tên bài để bạn kiểm tra trước khi đăng.',
                'Select multiple .html files — track, lesson number, and title are detected automatically.'
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={isUploading}
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-3.5 sm:p-4">
          {/* Default track & apply button */}
          <div className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 sm:flex-row sm:items-end">
            <label className="block min-w-0 flex-1">
              <span className="mb-1 block text-xs font-bold text-stone-700">
                {tr('Lộ mặc định cho tệp mới', 'Default track for new files')}
              </span>
              <select
                data-testid="bulk-lecture-default-track"
                value={batchTrackId}
                disabled={isUploading}
                onChange={(e) => setBatchTrackId(e.target.value as KtnLectureTrackId)}
                className="min-h-[42px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 outline-none focus:border-red-700 focus:ring-2 focus:ring-red-100"
              >
                {tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {lang === 'en' ? t.labelEn : t.labelVi}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              data-testid="bulk-lecture-apply-track-btn"
              disabled={isUploading || rows.length === 0}
              onClick={applyDefaultTrackToAll}
              className="min-h-[42px] shrink-0 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-bold text-red-800 transition-colors hover:bg-red-50 disabled:opacity-50"
            >
              {tr('Áp lộ cho tất cả', 'Apply to all')}
            </button>
          </div>

          {/* Multi-file Picker / Dropzone */}
          <div>
            <input
              ref={fileInputRef}
              data-testid="bulk-lecture-file-input"
              type="file"
              multiple
              accept=".html,.htm,text/html"
              disabled={isUploading}
              onChange={(e) => {
                appendFiles(e.target.files);
                e.target.value = '';
              }}
              className="sr-only"
            />
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                appendFiles(e.dataTransfer.files);
              }}
              className="flex min-h-[84px] w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-stone-300 bg-stone-50 px-4 py-3 text-center transition-colors hover:border-red-400 hover:bg-red-50/40 disabled:opacity-60"
            >
              <Upload className="h-5 w-5 text-red-800" />
              <p className="text-xs font-bold text-stone-800">
                {tr(
                  'Chọn hoặc kéo thả nhiều tệp .html vào đây',
                  'Select or drop multiple .html files here'
                )}
              </p>
              <p className="text-[11px] text-stone-500">
                {tr('Tối đa 25 MB mỗi tệp · Có thể chọn thêm nhiều đợt', 'Max 25 MB per file · Add more batches anytime')}
              </p>
            </button>
          </div>

          {/* Progress Bar */}
          {progressTotal > 0 ? (
            <div data-testid="bulk-lecture-progress" className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-stone-700">
                <span>
                  {isUploading
                    ? tr('Đang đăng tải...', 'Uploading...')
                    : tr('Đã hoàn tất lượt đăng tải', 'Upload batch finished')}
                </span>
                <span>
                  {progressDone}/{progressTotal} ({progressPct}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200">
                <div
                  className="h-full rounded-full bg-red-800 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {!isUploading ? (
                <div
                  data-testid="bulk-lecture-summary"
                  className={`mt-2 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                    counts.error > 0
                      ? 'border-amber-200 bg-amber-50 text-amber-950'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  {counts.error > 0 ? (
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                  )}
                  <span>
                    {counts.error > 0
                      ? tr(
                          `Đã đăng ${counts.success} bài · Còn ${counts.error} tệp bị lỗi — bấm "Thử lại tệp lỗi" bên dưới.`,
                          `Uploaded ${counts.success} · ${counts.error} failed — tap "Retry failed" below.`
                        )
                      : tr(
                          `Đã đăng tải thành công ${counts.success} bài giảng.`,
                          `Successfully uploaded ${counts.success} lectures.`
                        )}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Editable Queue */}
          {rows.length > 0 ? (
            <div data-testid="bulk-lecture-queue" className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-stone-600">
                <span>
                  {tr(`Danh sách chờ (${rows.length} tệp)`, `Queue (${rows.length} files)`)}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {counts.success > 0 ? (
                    <span className="text-emerald-700">
                      {tr(`${counts.success} thành công`, `${counts.success} done`)}
                    </span>
                  ) : null}
                  {counts.error > 0 ? (
                    <span className="text-red-700">
                      {tr(`${counts.error} lỗi`, `${counts.error} failed`)}
                    </span>
                  ) : null}
                  {counts.invalid > 0 ? (
                    <>
                      <span className="text-rose-700">
                        {tr(`${counts.invalid} không hợp lệ`, `${counts.invalid} invalid`)}
                      </span>
                      {!isUploading ? (
                        <button
                          type="button"
                          data-testid="bulk-lecture-clear-invalid-btn"
                          onClick={() =>
                            setRows((prev) => prev.filter((r) => r.status !== 'invalid'))
                          }
                          className="touch-manipulation rounded-md px-1.5 py-0.5 text-[11px] font-bold text-rose-700 underline underline-offset-2 hover:bg-rose-50"
                        >
                          {tr('Xóa tệp không hợp lệ', 'Clear invalid')}
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </div>

              <div className="space-y-2">
                {rows.map((row) => {
                  const locked = isUploading || row.status === 'success' || row.status === 'invalid';
                  return (
                    <div
                      key={row.uid}
                      data-testid={`bulk-lecture-row-${row.file.name}`}
                      className={`rounded-xl border p-2.5 transition-colors ${
                        row.status === 'success'
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : row.status === 'error' || row.status === 'invalid'
                          ? 'border-red-200 bg-red-50/40'
                          : 'border-stone-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <FileCode2 className="h-4 w-4 shrink-0 text-stone-500" />
                          <span className="truncate text-xs font-bold text-stone-900">
                            {row.file.name}
                          </span>
                          <span className="shrink-0 text-[11px] text-stone-500">
                            ({formatBytes(row.file.size)})
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {row.status === 'pending' ? (
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-600">
                              {tr('Chờ tải', 'Pending')}
                            </span>
                          ) : row.status === 'uploading' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              {tr('Đang tải...', 'Uploading...')}
                            </span>
                          ) : row.status === 'success' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" />
                              {tr('Thành công', 'Uploaded')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                              <AlertCircle className="h-3 w-3" />
                              {row.status === 'invalid'
                                ? tr('Không hợp lệ', 'Invalid')
                                : tr('Lỗi', 'Failed')}
                            </span>
                          )}

                          <button
                            type="button"
                            disabled={isUploading}
                            onClick={() => removeRow(row.uid)}
                            aria-label={tr('Bỏ tệp này', 'Remove file')}
                            className="inline-flex h-9 w-9 touch-manipulation items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-stone-100 hover:text-red-700 disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {row.status !== 'invalid' ? (
                        <div className="mt-2 grid grid-cols-12 gap-2">
                          <div className="col-span-7 sm:col-span-3">
                            <select
                              aria-label={tr('Lộ giảng dạy', 'Track')}
                              value={row.trackId}
                              disabled={locked}
                              onChange={(e) =>
                                updateRow(row.uid, {
                                  trackId: e.target.value as KtnLectureTrackId,
                                })
                              }
                              className="min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-2 text-xs font-medium text-stone-900 disabled:bg-stone-100"
                            >
                              {tracks.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {lang === 'en' ? t.labelEn : t.labelVi}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="col-span-5 sm:col-span-2">
                            <div
                              className={`flex items-center rounded-lg border border-stone-300 px-2 focus-within:border-red-700 focus-within:ring-2 focus-within:ring-red-100 ${
                                locked ? 'bg-stone-100' : 'bg-white'
                              }`}
                            >
                              <span className="mr-1 shrink-0 text-[11px] font-semibold text-stone-400">
                                {tr('Buổi', '#')}
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={500}
                                inputMode="numeric"
                                aria-label={tr('Số buổi', 'Lesson #')}
                                placeholder="1"
                                value={row.lessonNumberInput}
                                disabled={locked}
                                onChange={(e) =>
                                  updateRow(row.uid, { lessonNumberInput: e.target.value })
                                }
                                className="min-h-[38px] w-full min-w-0 bg-transparent text-xs text-stone-900 outline-none disabled:text-stone-500"
                              />
                            </div>
                          </div>

                          <div className="col-span-12 sm:col-span-7">
                            <input
                              type="text"
                              maxLength={200}
                              aria-label={tr('Tiêu đề bài giảng', 'Title')}
                              placeholder={tr('Tiêu đề bài giảng', 'Lecture title')}
                              value={row.title}
                              disabled={locked}
                              onChange={(e) => updateRow(row.uid, { title: e.target.value })}
                              className="min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-900 disabled:bg-stone-100"
                            />
                          </div>
                        </div>
                      ) : null}

                      {row.errorMessage ? (
                        <p className="mt-1.5 text-[11px] font-semibold text-red-700">
                          {row.errorMessage}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-4 py-3">
          <button
            type="button"
            disabled={isUploading}
            onClick={onClose}
            className="min-h-[42px] rounded-xl border border-stone-200 bg-white px-4 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
          >
            {counts.success > 0 && uploadableCount === 0
              ? tr('Hoàn tất', 'Done')
              : tr('Đóng', 'Close')}
          </button>

          {counts.error > 0 && !isUploading ? (
            <button
              type="button"
              data-testid="bulk-lecture-retry-btn"
              onClick={() => void runUpload(true)}
              className="inline-flex min-h-[42px] touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-stone-950 transition-colors hover:bg-amber-400 active:scale-[0.98]"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              {tr(`Thử lại tệp lỗi (${counts.error})`, `Retry failed (${counts.error})`)}
            </button>
          ) : null}

          {counts.pending > 0 || isUploading ? (
            <button
              type="button"
              data-testid="bulk-lecture-submit-btn"
              disabled={isUploading}
              onClick={() => void runUpload(false)}
              className="inline-flex min-h-[42px] touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-red-800 px-5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-red-900 active:scale-[0.98] disabled:opacity-60"
            >
              {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {isUploading
                ? tr('Đang đăng tải...', 'Uploading...')
                : tr(`Đăng tải ${uploadableCount} bài giảng`, `Upload ${uploadableCount} lectures`)}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};

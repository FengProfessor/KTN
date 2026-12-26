import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  UploadCloud,
  FileText,
  Trash2,
  RotateCcw,
  Send,
  Video,
  MessageSquare,
  AlertCircle,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { ktnApi, formatBytes, type KtnExerciseAttachment } from '@/services/api/ktnApiClient';
import { extractRecordingUrlFromText } from '@/lib/utils';
import {
  AUTO_COMPRESS_VIDEO_MAX_DURATION_SEC,
  AUTO_COMPRESS_VIDEO_MIN_BYTES,
  LONG_VIDEO_DURATION_SEC,
  MAX_RAW_VIDEO_BEFORE_COMPRESS_BYTES,
  compressImageIfNeeded,
  compressShortVideoIfNeeded,
  formatVideoDuration,
  isVideoFile,
  probeVideoMetadata,
} from '@/lib/mediaCompression';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnClassSession, KtnSessionExercise } from '@/types/ktn.types';

interface UploadItem {
  localId: string;
  file?: File;
  name: string;
  mimeType: string;
  sizeBytes: number;
  status: 'uploading' | 'ready' | 'error';
  url: string;
  errorMsg?: string;
}

interface TeacherAssignHomeworkPopupProps {
  open: boolean;
  onClose: () => void;
  classCode: string;
  sessionNum: number;
  existingSession?: KtnClassSession | null;
  onSaved?: (savedSession: KtnClassSession) => void;
}

export const TeacherAssignHomeworkPopup: React.FC<TeacherAssignHomeworkPopupProps> = ({
  open,
  onClose,
  classCode,
  sessionNum,
  existingSession,
  onSaved,
}) => {
  const { lang, tr } = useI18n();
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const existingExercises = Array.isArray(existingSession?.exercises)
    ? existingSession!.exercises
    : [];
  const primaryEx: KtnSessionExercise | null = existingExercises[0] || null;

  const [title, setTitle] = useState<string>('');
  const [prompt, setPrompt] = useState<string>('');
  const [recordingUrl, setRecordingUrl] = useState<string>('');
  const [deadline, setDeadline] = useState<string>('');
  const [postToClassChat, setPostToClassChat] = useState<boolean>(true);
  const [notifyStudentsOnUpdate, setNotifyStudentsOnUpdate] = useState<boolean>(false);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    const rawTitle = (primaryEx?.title || existingSession?.session_title || '').trim();
    const dedupedTitle = rawTitle.replace(/^(Bài\s*\d+\s*:\s*)\1+/i, '$1');
    setTitle(dedupedTitle);
    setPrompt(primaryEx?.prompt || existingSession?.summary || '');
    setRecordingUrl(existingSession?.recording_url || existingSession?.recordingUrl || '');
    setDeadline(String(primaryEx?.deadline || '').trim().slice(0, 10));
    const hasExistingExercise = Boolean(primaryEx?.title || existingExercises.length > 0);
    setPostToClassChat(!hasExistingExercise);
    setNotifyStudentsOnUpdate(false);
    setUploads(
      Array.isArray(primaryEx?.attachments)
        ? primaryEx!.attachments.map((a, idx) => ({
            localId: a.id || `ex-att-${idx}`,
            name: a.name,
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
            status: 'ready',
            url: a.url,
          }))
        : []
    );
  }, [open, classCode, sessionNum, existingSession?.updatedAt]);

  const isDirty = useMemo(() => {
    if (!open) return false;
    const origTitle = (primaryEx?.title || existingSession?.session_title || '')
      .trim()
      .replace(/^(Bài\s*\d+\s*:\s*)\1+/i, '$1');
    const origPrompt = (primaryEx?.prompt || existingSession?.summary || '').trim();
    const origRec = (existingSession?.recording_url || existingSession?.recordingUrl || '').trim();
    const origDeadline = String(primaryEx?.deadline || '').trim().slice(0, 10);
    return (
      title.trim() !== origTitle ||
      prompt.trim() !== origPrompt ||
      recordingUrl.trim() !== origRec ||
      deadline.trim() !== origDeadline ||
      uploads.some((u) => u.status === 'uploading')
    );
  }, [open, title, prompt, recordingUrl, deadline, uploads, primaryEx, existingSession]);

  const requestSafeClose = useCallback(() => {
    if (isSubmitting) return;
    if (isDirty) {
      if (
        typeof window !== 'undefined' &&
        !window.confirm(tr('Bạn có nội dung chưa lưu. Đóng hộp thoại giao bài tập?', 'You have unsaved changes. Close dialog?'))
      ) {
        return;
      }
    }
    onClose();
  }, [isSubmitting, isDirty, onClose, tr]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestSafeClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, requestSafeClose]);

  if (!open) return null;

  const uploadSingleFile = async (item: UploadItem, file: File) => {
    try {
      const uploadedAtt = await ktnApi.uploadHomeworkAttachment({
        file,
        fileName: file.name,
        classCode,
        sessionNum,
        isDemoMode,
      });
      setUploads((prev) =>
        prev.map((u) =>
          u.localId === item.localId
            ? { ...u, status: 'ready', url: uploadedAtt.url, errorMsg: undefined }
            : u
        )
      );
    } catch (err) {
      const failMsg =
        err instanceof Error
          ? err.message
          : tr('Tải tệp thất bại', 'Upload failed');
      setFormError(failMsg);
      const isPermanentValidation =
        /500MB|100MB|50MB|25MB|10MB|kích thước|không được hỗ trợ|unsupported|exceeds/i.test(failMsg);
      if (isPermanentValidation) {
        setUploads((prev) => prev.filter((u) => u.localId !== item.localId));
      } else {
        setUploads((prev) =>
          prev.map((u) =>
            u.localId === item.localId
              ? {
                  ...u,
                  status: 'error',
                  errorMsg: failMsg,
                }
              : u
          )
        );
      }
    }
  };

  const ALLOWED_EXTS = new Set([
    'pdf', 'doc', 'docx', 'ppt', 'pptx',
    'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif',
    'mp3', 'm4a', 'wav', 'ogg', 'aac',
    'mp4', 'mov', 'webm',
  ]);
  const BLOCKED_EXTS = new Set(['exe', 'bat', 'cmd', 'sh', 'msi', 'dll', 'js']);

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;
    setFormError('');
    const occupiedValidCount = uploads.filter((u) => u.status !== 'error').length;
    let remainingSlots = Math.max(0, 5 - occupiedValidCount);
    if (remainingSlots <= 0) {
      setFormError(tr('Tối đa 5 tệp đính kèm hợp lệ cho mỗi buổi.', 'Maximum 5 valid attachments per session.'));
      return;
    }

    const validPairs: Array<{ item: UploadItem; file: File }> = [];
    for (const rawF of incoming) {
      const ext = (rawF.name.split('.').pop() || '').toLowerCase();
      const mime = String(rawF.type || '').toLowerCase();
      const mimeSafe = mime.startsWith('image/') || mime.startsWith('audio/') || mime.startsWith('video/');
      if (BLOCKED_EXTS.has(ext) || (!ALLOWED_EXTS.has(ext) && !mimeSafe)) {
        setFormError(
          tr(
            `Định dạng tệp "${ext ? `.${ext}` : rawF.name}" không được hỗ trợ. Chỉ chấp nhận PDF, DOC/DOCX, PPT/PPTX, JPG/PNG, MP3/M4A, MP4.`,
            `Unsupported file format "${rawF.name}".`
          )
        );
        continue;
      }

      let f = rawF;
      if (isVideoFile(rawF)) {
        if (rawF.size > MAX_RAW_VIDEO_BEFORE_COMPRESS_BYTES) {
          setFormError(
            tr(
              `Video "${rawF.name}" quá nặng (>200MB). Hãy tải lên Google Drive / VooV Cloud rồi dán link vào ô "Link video xem lại" bên dưới.`,
              `Video "${rawF.name}" exceeds 200MB. Please paste a Google Drive / VooV Cloud link into the Replay Video field below.`
            )
          );
          continue;
        }
        const meta = await probeVideoMetadata(rawF);
        const dur = meta?.durationSec ?? null;
        if (dur !== null && dur > LONG_VIDEO_DURATION_SEC) {
          setFormError(
            tr(
              `Video dài ${formatVideoDuration(dur)} (> 30 phút). Hãy đăng lên Google Drive / VooV Cloud rồi dán link vào ô "Link video xem lại" bên dưới.`,
              `Video is ${formatVideoDuration(dur)} (> 30 min). Upload to Google Drive / VooV Cloud and paste the link below.`
            )
          );
          continue;
        }
        if (
          rawF.size > AUTO_COMPRESS_VIDEO_MIN_BYTES &&
          (dur === null || dur <= AUTO_COMPRESS_VIDEO_MAX_DURATION_SEC)
        ) {
          const comp = await compressShortVideoIfNeeded(rawF);
          f = comp.file;
        }
      } else {
        const imgComp = await compressImageIfNeeded(rawF);
        f = imgComp.file;
      }

      if (f.size > 500 * 1024 * 1024) {
        setFormError(
          tr(
            `Tệp "${f.name}" vượt quá giới hạn tối đa 500MB/tệp.`,
            `File "${f.name}" exceeds the 500MB limit.`
          )
        );
        continue;
      }
      if (remainingSlots <= 0) {
        setFormError(tr('Tối đa 5 tệp đính kèm hợp lệ cho mỗi buổi.', 'Maximum 5 valid attachments per session.'));
        break;
      }
      remainingSlots -= 1;
      validPairs.push({
        file: f,
        item: {
          localId: `up-${Date.now()}-${validPairs.length}-${Math.random().toString(36).slice(2, 6)}`,
          file: f,
          name: f.name || `paste-${Date.now()}.png`,
          mimeType: f.type || 'application/octet-stream',
          sizeBytes: f.size || 0,
          status: 'uploading',
          url: '',
        },
      });
    }
    if (validPairs.length === 0) return;
    setUploads((prev) => [...prev, ...validPairs.map((p) => p.item)]);
    for (const pair of validPairs) {
      void uploadSingleFile(pair.item, pair.file);
    }
  };

  const handleRetryAttachment = (item: UploadItem) => {
    if (!item.file) return;
    const occupiedValidCount = uploads.filter((u) => u.localId !== item.localId && u.status !== 'error').length;
    if (occupiedValidCount >= 5) {
      setFormError(tr('Đã đủ tối đa 5 tệp đính kèm hợp lệ. Xóa bớt tệp trước khi thử lại.', 'Maximum 5 valid attachments already reached. Remove a file before retrying.'));
      return;
    }
    setFormError('');
    setUploads((prev) =>
      prev.map((x) =>
        x.localId === item.localId ? { ...x, status: 'uploading', errorMsg: undefined } : x
      )
    );
    void uploadSingleFile(item, item.file);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (const it of Array.from(items)) {
      if (it.kind === 'file') {
        const f = it.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      handleFilesSelected(pastedFiles);
    }
  };

  const handleSubmit = async (targetStatus: 'draft' | 'published') => {
    setFormError('');
    if (uploads.some((u) => u.status === 'uploading')) {
      setFormError(tr('Vui lòng đợi tải xong tệp đính kèm.', 'Please wait for attachments to finish uploading.'));
      return;
    }
    if (uploads.some((u) => u.status === 'error')) {
      setFormError(tr('Có tệp tải lỗi — hãy bấm Thử lại hoặc Xóa trước khi lưu.', 'One or more uploads failed — retry or remove them.'));
      return;
    }
    const cleanTitle = title.trim() || `BTVN Buổi ${sessionNum}`;
    const cleanPrompt = prompt.trim();
    const readyAttachments: KtnExerciseAttachment[] = uploads
      .filter((u) => u.status === 'ready' && u.url)
      .map((u, idx) => ({
        id: u.localId || `ATT-${idx + 1}`,
        name: u.name,
        url: u.url,
        mimeType: u.mimeType,
        sizeBytes: u.sizeBytes,
      }));

    if (!cleanPrompt && readyAttachments.length === 0) {
      setFormError(
        tr(
          'Nhập nội dung BTVN hoặc đính kèm ít nhất 1 ảnh/tệp.',
          'Please enter homework instructions or attach at least 1 file/image.'
        )
      );
      return;
    }

    const cleanRecUrl = recordingUrl.trim();
    const recResult = extractRecordingUrlFromText(cleanRecUrl, lang === 'en' ? 'en' : 'vi');
    if (cleanRecUrl && recResult.error) {
      setFormError(recResult.error);
      return;
    }
    const sanitizedRecUrl = recResult.url;

    setIsSubmitting(true);
    try {
      const cleanDeadline = deadline.trim();
      const exercisePayload = {
        id: primaryEx?.id || `${classCode}-B${sessionNum}-E1`,
        num: primaryEx?.num ?? 1,
        title: cleanTitle,
        prompt: cleanPrompt,
        dueDate: cleanDeadline || (null as unknown as string),
        deadline: cleanDeadline,
        type: 'mixed',
        submissionType: 'mixed',
        status: targetStatus,
        attachments: readyAttachments,
      };
      const trailingExercises = existingExercises.slice(1);
      const mergedExercises = [exercisePayload, ...trailingExercises];

      let savedSession: KtnClassSession;
      if (isDemoMode) {
        savedSession = {
          id: `${classCode}-B${sessionNum}`,
          classCode,
          session_num: sessionNum,
          sessionNum,
          session_title: cleanTitle,
          title: cleanTitle,
          summary: cleanPrompt,
          recordingUrl: sanitizedRecUrl,
          recording_url: sanitizedRecUrl,
          exercises: mergedExercises,
          updatedAt: new Date().toISOString(),
        };
      } else {
        const existingSessionDateStr = String(
          existingSession?.session_date || existingSession?.sessionDate || ''
        )
          .trim()
          .slice(0, 10);
        savedSession = await ktnApi.saveClassSession({
          classCode,
          sessionNum,
          ...(/^\d{4}-\d{2}-\d{2}$/.test(existingSessionDateStr)
            ? { sessionDate: existingSessionDateStr }
            : {}),
          title: cleanTitle,
          summary: cleanPrompt,
          recordingUrl: sanitizedRecUrl,
          postToClassChat: targetStatus === 'published' && postToClassChat,
          mode: 'upsert',
          status: targetStatus,
          expectedUpdatedAt: existingSession?.updatedAt || undefined,
          suppressDuplicateNotification: Boolean(primaryEx && !notifyStudentsOnUpdate),
          forceNotify: Boolean(primaryEx && notifyStudentsOnUpdate) ? true : undefined,
          exercises: mergedExercises.map((ex, idx) => ({
            ...ex,
            num: ex.num ?? idx + 1,
            title: ex.title || '',
            prompt: ex.prompt || '',
            type: ex.type || 'mixed',
          })),
        });
        setNotifyStudentsOnUpdate(false);
      }

      addToast({
        title:
          targetStatus === 'draft'
            ? tr('Đã lưu nháp BTVN', 'Homework draft saved')
            : tr(`Đã giao BTVN Buổi ${sessionNum}`, `Assigned Session ${sessionNum} homework`),
        description:
          targetStatus === 'published' && postToClassChat
            ? tr(`Đã gửi vào Chat lớp ${classCode}`, `Posted to ${classCode} chat`)
            : classCode,
        variant: 'success',
      });
      onSaved?.(savedSession);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr('Không lưu được BTVN. Vui lòng thử lại.', 'Could not save homework.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      data-testid="assign-homework-popup-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestSafeClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="assign-homework-popup"
        onPaste={handlePaste}
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Bound directly to Class + Session */}
        <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-extrabold text-stone-900">
              {tr('Giao BTVN', 'Assign Homework')}
            </h2>
            <span
              data-testid="assign-popup-context-badge"
              className="rounded-lg bg-red-800 px-2 py-0.5 text-[11px] font-bold text-white"
            >
              {classCode} · {tr('Buổi', 'Session')} {sessionNum}
            </span>
          </div>
          <button
            type="button"
            onClick={requestSafeClose}
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-200"
            aria-label={tr('Đóng', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {formError && (
            <div
              role="alert"
              data-testid="teacher-attachment-error"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              {tr('Tiêu đề buổi / BTVN', 'Session / Homework Title')}
            </label>
            <input
              type="text"
              data-testid="assign-hw-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`BTVN Buổi ${sessionNum}`}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-900 focus:border-red-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              {tr('Nội dung BTVN & dặn dò', 'Homework instructions & notes')}
            </label>
            <textarea
              rows={3}
              data-testid="assign-hw-prompt-input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={tr(
                'Nhập bài tập hoặc dán trực tiếp ảnh chụp màn hình (Ctrl+V)...',
                'Enter instructions or paste a screenshot (Ctrl+V)...'
              )}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:border-red-700 focus:outline-none"
            />
          </div>

          {/* Drag-drop / Paste / File Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                handleFilesSelected(e.dataTransfer.files);
              }
            }}
            className={`rounded-xl border-2 border-dashed p-3 text-center transition-colors ${
              isDragging ? 'border-red-500 bg-red-50/70' : 'border-stone-200 bg-stone-50/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              data-testid="teacher-exercise-file-input"
              accept="image/*,audio/*,video/*,.pdf,.doc,.docx,.ppt,.pptx"
              onChange={(e) => {
                if (e.target.files?.length) handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
            >
              <UploadCloud className="h-3.5 w-3.5 text-red-800" />
              {tr('Chọn ảnh / PDF / Audio (hoặc Ctrl+V dán ảnh)', 'Attach Photo / PDF / Audio (or Ctrl+V)')}
            </button>

            {uploads.length > 0 && (
              <div
                data-testid="teacher-exercise-attachments-list"
                className="mt-2.5 space-y-1.5 text-left"
              >
                {uploads.map((u) => (
                  <div
                    key={u.localId}
                    data-testid={`teacher-exercise-attachment-item-${u.name}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-stone-500" />
                      <span className="truncate font-semibold text-stone-800">{u.name}</span>
                      <span className="shrink-0 text-stone-400">({formatBytes(u.sizeBytes)})</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {u.status === 'uploading' && (
                        <span className="font-bold text-amber-700">{tr('Đang tải...', 'Uploading...')}</span>
                      )}
                      {u.status === 'ready' && (
                        <span className="font-semibold text-emerald-700">{tr('Đã tải xong', 'Ready')}</span>
                      )}
                      {u.status === 'error' && u.file && (
                        <button
                          type="button"
                          data-testid={`teacher-retry-attachment-${u.name}`}
                          onClick={() => handleRetryAttachment(u)}
                          className="inline-flex items-center gap-1 font-bold text-red-700 hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {tr('Thử lại', 'Retry')}
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`teacher-remove-attachment-${u.name}`}
                        onClick={() => setUploads((prev) => prev.filter((x) => x.localId !== u.localId))}
                        className="text-stone-400 hover:text-red-700"
                        aria-label={tr('Xóa tệp', 'Remove file')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Replay Video URL & Optional Deadline */}
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 flex items-center gap-1 text-xs font-bold text-stone-700">
                <Video className="h-3.5 w-3.5 text-stone-500" />
                {tr('Link video xem lại buổi học (tùy chọn)', 'Replay video link (optional)')}
              </label>
              <input
                type="text"
                inputMode="url"
                data-testid="assign-hw-recording-url-input"
                value={recordingUrl}
                onChange={(e) => setRecordingUrl(e.target.value)}
                placeholder="https://drive.google.com/... hoặc link VooV Cloud"
                className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs text-stone-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">
                {tr('Hạn nộp (tùy chọn)', 'Deadline (optional)')}
              </label>
              <input
                type="date"
                data-testid="assign-hw-deadline-input"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs text-stone-900"
              />
            </div>
          </div>

          {/* Checkboxes */}
          <div className="space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-800">
              <input
                type="checkbox"
                data-testid="assign-hw-post-chat-checkbox"
                checked={postToClassChat}
                onChange={(e) => setPostToClassChat(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 text-red-800"
              />
              <MessageSquare className="h-3.5 w-3.5 text-red-800" />
              <span>
                {tr(
                  'Gửi thẻ tóm tắt vào Chat lớp (mặc định bật)',
                  'Post summary card to Class Chat (enabled by default)'
                )}
              </span>
            </label>
            {primaryEx && (
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-600">
                <input
                  type="checkbox"
                  data-testid="teacher-notify-on-update-checkbox"
                  checked={notifyStudentsOnUpdate}
                  onChange={(e) => setNotifyStudentsOnUpdate(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-red-800"
                />
                <span>
                  {tr(
                    'Gửi lại thông báo cho học sinh khi cập nhật',
                    'Notify students again on update'
                  )}
                </span>
              </label>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-4 py-2.5">
          <button
            type="button"
            data-testid="assign-hw-save-draft-btn"
            disabled={isSubmitting}
            onClick={() => handleSubmit('draft')}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-60"
          >
            {tr('Lưu nháp', 'Save Draft')}
          </button>
          <button
            type="button"
            data-testid="assign-hw-submit-btn"
            disabled={isSubmitting}
            onClick={() => handleSubmit('published')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-800 px-4 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900 disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            {isSubmitting
              ? tr('Đang lưu...', 'Saving...')
              : primaryEx
              ? tr('Cập nhật BTVN', 'Update Homework')
              : tr('Giao BTVN', 'Assign Homework')}
          </button>
        </div>
      </div>
    </div>
  );
};

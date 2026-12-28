import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Send,
  Paperclip,
  Mic,
  Smile,
  X,
  Reply,
  ShieldAlert,
  FileText,
  Loader2,
  Upload,
} from 'lucide-react';
import { AttachmentKind, ChatAttachment, ChatMessage, ChatRoom, SendMessageInput } from '../types/chat.types';
import {
  VoiceRecorder,
  getAudioExtensionFromMime,
  normalizeAudioMimeType,
} from './VoiceRecorder';
import { detectDlpViolation, formatFileSize } from '@/lib/utils';
import {
  AUTO_COMPRESS_IMAGE_MIN_BYTES,
  AUTO_COMPRESS_VIDEO_MAX_DURATION_SEC,
  AUTO_COMPRESS_VIDEO_MIN_BYTES,
  CHAT_VIDEO_RETENTION_DAYS,
  LONG_VIDEO_DURATION_SEC,
  MAX_RAW_VIDEO_BEFORE_COMPRESS_BYTES,
  MAX_UPLOAD_AUDIO_BYTES,
  MAX_UPLOAD_DOC_BYTES,
  compressImageIfNeeded,
  compressShortVideoIfNeeded,
  formatVideoDuration,
  isImageFile,
  isVideoFile,
  probeVideoMetadata,
} from '@/lib/mediaCompression';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { getStoredSession } from '@/services/api/ktnApiClient';
import { trStatic, useI18n } from '@/i18n';
import { formatQuotedReplyText, translateChatRoomLabel, truncateFileName } from '../services/chatApi';

const COMPOSER_EMOJIS = ['👋', '👍', '❤️', '🎉', '🙏', '🌟', '🐼', '📚'];

interface MessageComposerProps {
  roomId: string;
  roomType?: ChatRoom['type'];
  classCode?: string;
  recipientLabel?: string;
  replyingTo: ChatMessage | null;
  isSending: boolean;
  externalDroppedFile?: { file: File; seq: number } | null;
  onClearReply: () => void;
  onSend: (input: SendMessageInput) => Promise<unknown>;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  roomId,
  roomType,
  classCode,
  recipientLabel,
  replyingTo,
  isSending,
  externalDroppedFile = null,
  onClearReply,
  onSend,
}) => {
  const { lang, tr } = useI18n();
  const isDirectStudentRoom =
    roomType === 'student' || /^(?:direct:)?student:/i.test(String(roomId || '').trim());
  const cleanedRecipientLabel = String(recipientLabel || '')
    .replace(/^(?:👩‍🏫|👨‍🏫|🏫|🎬|💬|🏢)\s*/u, '')
    .replace(/^1-1:\s*/i, '')
    .trim();
  const safeDirectTarget =
    cleanedRecipientLabel && !/^(?:direct:)?student:/i.test(cleanedRecipientLabel)
      ? translateChatRoomLabel(cleanedRecipientLabel, 'student', lang)
      : tr('trao đổi riêng 1-1', '1-1 direct chat');
  const composerTarget = isDirectStudentRoom
    ? safeDirectTarget
    : classCode || cleanedRecipientLabel || roomId;
  const draft = useUiStore((s) => s.draftByRoom[roomId] ?? s.getRoomDraft(roomId));
  const setRoomDraft = useUiStore((s) => s.setRoomDraft);
  const addToast = useUiStore((s) => s.addToast);

  const handleDraftChange = (nextText: string) => {
    if (nextText) {
      const authState = useAuthStore.getState();
      const uiState = useUiStore.getState();
      if (!authState.user && !authState.authUser && !uiState.isDemoMode && !getStoredSession()) {
        return;
      }
    }
    setRoomDraft(roomId, nextText);
  };

  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(false);
  const [stagedAttachment, setStagedAttachment] = useState<ChatAttachment | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ fileName: string; percent: number } | null>(null);
  const [compressProgress, setCompressProgress] = useState<{
    fileName: string;
    percent: number;
    originalBytes: number;
  } | null>(null);
  const [longVideoConfirm, setLongVideoConfirm] = useState<{
    file: File;
    durationSec: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const compressAbortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef<boolean>(false);
  const lastHandledDropSeqRef = useRef<number>(0);

  const dlpCheck = detectDlpViolation(draft);

  useEffect(() => {
    const onProgress = (e: Event) => {
      const detail = (e as CustomEvent<{ fileName: string; percent: number }>).detail;
      if (detail && typeof detail.percent === 'number') {
        setUploadProgress({
          fileName: detail.fileName || trStatic('Tệp đính kèm', 'Attachment'),
          percent: detail.percent,
        });
      }
    };
    window.addEventListener('ktn:chat-upload-progress', onProgress);
    return () => {
      window.removeEventListener('ktn:chat-upload-progress', onProgress);
    };
  }, []);

  useEffect(() => {
    if (!isSending) {
      setUploadProgress(null);
    }
  }, [isSending]);

  useEffect(() => {
    compressAbortRef.current?.abort();
    compressAbortRef.current = null;
    setCompressProgress(null);
    setLongVideoConfirm(null);
    setStagedAttachment((prev) => {
      if (prev?.url?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(prev.url);
        } catch {
          // ignore
        }
      }
      return null;
    });
    setShowVoiceRecorder(false);
    setShowEmojiBar(false);
  }, [roomId]);

  useEffect(() => {
    return () => {
      compressAbortRef.current?.abort();
    };
  }, []);

  const stageProcessedFile = (
    file: File,
    opts?: { durationSec?: number | null; compressedFromBytes?: number; isVideo?: boolean }
  ) => {
    const isImg = isImageFile(file);
    const isAud = file.type.startsWith('audio/') || /\.(wav|mp3|m4a|ogg|aac)$/i.test(file.name);
    const isVid = Boolean(opts?.isVideo) || isVideoFile(file);
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const kind: AttachmentKind = isImg
      ? 'image'
      : isAud
      ? 'audio'
      : isVid
      ? 'video'
      : isPdf
      ? 'pdf'
      : 'file';

    const blobUrl =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : '';

    setStagedAttachment({
      kind,
      name: file.name,
      url: blobUrl,
      sizeLabel: formatFileSize(file.size),
      file,
      mimeType: file.type || undefined,
      sizeBytes: file.size,
      ...(opts?.durationSec ? { durationSec: Math.round(opts.durationSec) } : {}),
      ...(opts?.compressedFromBytes && opts.compressedFromBytes > file.size
        ? { compressedFromBytes: opts.compressedFromBytes }
        : {}),
      ...(kind === 'video' ? { retentionDays: CHAT_VIDEO_RETENTION_DAYS } : {}),
    });
  };

  const processIncomingFile = useCallback(
    async (file: File) => {
      if (!file) return;

      const isImg = isImageFile(file);
      const isVid = isVideoFile(file);

      const isAud = file.type.startsWith('audio/') || /\.(wav|mp3|m4a|ogg|aac)$/i.test(file.name);
      if (!isVid && !isImg) {
        const maxNonMediaBytes = isAud ? MAX_UPLOAD_AUDIO_BYTES : MAX_UPLOAD_DOC_BYTES;
        if (file.size > maxNonMediaBytes) {
          addToast({
            title: isAud ? tr('Âm thanh quá lớn (>50MB)', 'Audio too large (>50MB)') : tr('Tài liệu quá lớn (>100MB)', 'File too large (>100MB)'),
            description: isAud
              ? tr('Vui lòng chọn tệp âm thanh tối đa 50MB.', 'Please select an audio file up to 50MB.')
              : tr('Vui lòng chọn tài liệu hoặc PDF tối đa 100MB (tệp lớn hơn vui lòng đăng Google Drive rồi gửi link vào lớp).', 'Please select a document or PDF up to 100MB (for larger files, upload to Google Drive and paste the link).'),
            variant: 'error',
          });
          return;
        }
      }

      if (isImg) {
        if (file.size <= AUTO_COMPRESS_IMAGE_MIN_BYTES) {
          if (file.size > 25 * 1024 * 1024) {
            addToast({
              title: tr('Ảnh quá lớn (>25MB)', 'Image too large (>25MB)'),
              description: tr('Vui lòng chọn ảnh tối đa 25MB.', 'Please select an image up to 25MB.'),
              variant: 'error',
            });
            return;
          }
          stageProcessedFile(file);
          return;
        }
        const res = await compressImageIfNeeded(file);
        if (res.file.size > 25 * 1024 * 1024) {
          addToast({
            title: tr('Ảnh quá lớn (>25MB)', 'Image too large (>25MB)'),
            description: tr('Ảnh sau xử lý vẫn vượt quá 25MB (định dạng HEIC lớn vui lòng chụp màn hình hoặc nén nhỏ trước khi gửi).', 'Image still exceeds 25MB after compression.'),
            variant: 'error',
          });
          return;
        }
        stageProcessedFile(res.file, {
          compressedFromBytes: res.compressed ? res.originalBytes : undefined,
        });
        return;
      }

      if (isVid) {
        if (file.size > MAX_RAW_VIDEO_BEFORE_COMPRESS_BYTES) {
          addToast({
            title: tr('Video quá lớn (>500MB)', 'Video too large (>500MB)'),
            description: tr(
              'Với video bài giảng dài/nặng, vui lòng tải lên Google Drive hoặc VooV Cloud rồi dán link vào chat lớp.',
              'For large lecture videos, please upload to Google Drive or VooV Cloud and paste the link in chat.'
            ),
            variant: 'warning',
          });
          return;
        }

        const meta = await probeVideoMetadata(file);
        const dur = meta?.durationSec ?? null;

        if (dur !== null && dur > LONG_VIDEO_DURATION_SEC) {
          setLongVideoConfirm({ file, durationSec: dur });
          return;
        }

        if (
          file.size > AUTO_COMPRESS_VIDEO_MIN_BYTES &&
          (dur === null || dur <= AUTO_COMPRESS_VIDEO_MAX_DURATION_SEC)
        ) {
          compressAbortRef.current?.abort();
          const ac = new AbortController();
          compressAbortRef.current = ac;
          setCompressProgress({
            fileName: file.name,
            percent: 1,
            originalBytes: file.size,
          });

          const res = await compressShortVideoIfNeeded(file, {
            signal: ac.signal,
            onProgress: (pct) => {
              setCompressProgress((prev) => (prev ? { ...prev, percent: pct } : prev));
            },
          });
          if (compressAbortRef.current === ac) {
            compressAbortRef.current = null;
          }
          setCompressProgress(null);

          const finalFile = res.file;
          if (finalFile.size > 500 * 1024 * 1024) {
            addToast({
              title: tr('Video vượt quá 500MB', 'Video exceeds 500MB'),
              description: tr(
                'Video vẫn nặng hơn 500MB sau xử lý. Hãy đăng lên Google Drive hoặc VooV Cloud rồi dán link vào chat.',
                'Video still exceeds 500MB. Please upload to Google Drive or VooV Cloud and paste the link.'
              ),
              variant: 'warning',
            });
            return;
          }

          stageProcessedFile(finalFile, {
            isVideo: true,
            durationSec: res.durationSec ?? dur,
            compressedFromBytes: res.compressed ? res.originalBytes : undefined,
          });
          return;
        }

        if (file.size > 500 * 1024 * 1024) {
          addToast({
            title: tr('Video vượt quá 500MB', 'Video exceeds 500MB'),
            description: tr(
              'Video dài cần đăng lên Google Drive hoặc VooV Cloud rồi dán link vào chat.',
              'Large videos should be uploaded to Google Drive or VooV Cloud and shared by link.'
            ),
            variant: 'warning',
          });
          return;
        }

        stageProcessedFile(file, { isVideo: true, durationSec: dur });
        return;
      }

      stageProcessedFile(file);
    },
    [addToast, tr]
  );

  useEffect(() => {
    if (!externalDroppedFile || externalDroppedFile.seq <= lastHandledDropSeqRef.current) return;
    lastHandledDropSeqRef.current = externalDroppedFile.seq;
    void processIncomingFile(externalDroppedFile.file);
  }, [externalDroppedFile, processIncomingFile]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    const nextHeight = Math.min(120, Math.max(38, ta.scrollHeight));
    ta.style.height = `${nextHeight}px`;
  }, [draft]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processIncomingFile(file);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const fileItem = items.find((it) => it.kind === 'file');
    const rawFile =
      fileItem?.getAsFile() ||
      (e.clipboardData?.files && e.clipboardData.files.length > 0 ? e.clipboardData.files[0] : null);
    if (!rawFile) return;
    e.preventDefault();
    const normalizedFile =
      rawFile.name && rawFile.name.trim()
        ? rawFile
        : new File([rawFile], `screenshot-${Date.now()}.png`, {
            type: rawFile.type || 'image/png',
          });
    void processIncomingFile(normalizedFile);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    void processIncomingFile(file);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submittingRef.current || isSending) return;

    const latestStoreDraft = useUiStore.getState().getRoomDraft(roomId);
    const effectiveDraft = latestStoreDraft !== undefined ? latestStoreDraft : draft;
    const trimmed = effectiveDraft.trim();
    if (!trimmed && !stagedAttachment) return;

    if (dlpCheck.blocked) {
      addToast({
        title: tr('Không thể gửi nội dung này', 'Cannot send this content'),
        description:
          dlpCheck.reason ||
          tr(
            'Không gửi số điện thoại hoặc liên kết ngoài.',
            'Sending phone numbers or external links is not allowed.'
          ),
        variant: 'warning',
      });
      return;
    }

    submittingRef.current = true;

    const messageText =
      trimmed ||
      (stagedAttachment?.kind === 'image'
        ? ''
        : stagedAttachment?.kind === 'video'
        ? tr(`[Đã gửi video: ${stagedAttachment.name}]`, `[Sent video: ${stagedAttachment.name}]`)
        : tr(
            `[Đã đính kèm tệp: ${stagedAttachment?.name}]`,
            `[Attached file: ${stagedAttachment?.name}]`
          ));

    const attachmentToSend = stagedAttachment || null;
    const replyQuoteText = replyingTo
      ? formatQuotedReplyText(replyingTo.content, replyingTo.attachment, lang) ||
        tr('Tệp đính kèm', 'Attachment')
      : '';
    const replyData = replyingTo
      ? {
          id: replyingTo.id,
          senderName: replyingTo.sender_name,
          content: replyQuoteText,
        }
      : null;

    setRoomDraft(roomId, '');
    setStagedAttachment(null);
    onClearReply();
    setShowEmojiBar(false);

    try {
      await onSend({
        roomId,
        classCode,
        content: messageText,
        attachment: attachmentToSend,
        replyTo: replyData,
      });
    } catch {
      // Handled inside useSendMessage (retains draft & adds failed message bubble with retry button)
    } finally {
      submittingRef.current = false;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (submittingRef.current || isSending) return;
      void handleSubmit();
    }
  };

  return (
    <div
      data-testid="chat-message-composer"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDraggingFile(true);
        }
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={handleDrop}
      className={`relative shrink-0 border-t border-stone-200 bg-white px-3.5 py-2.5 transition-colors ${
        isDraggingFile ? 'bg-red-50/70 ring-2 ring-inset ring-red-400' : ''
      }`}
    >
      {isDraggingFile && (
        <div className="mb-2 flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-red-400 bg-red-50 px-3 py-2 text-xs font-semibold text-red-900">
          <Upload className="h-3.5 w-3.5" />
          <span>{tr('Thả ảnh, video hoặc tệp vào đây để gửi', 'Drop image, video or file here to attach')}</span>
        </div>
      )}
      {/* Compression Progress Banner */}
      {compressProgress && (
        <div
          data-testid="chat-video-compress-progress"
          className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-700" />
            <span className="truncate">
              {tr('Đang tự động nén video:', 'Compressing video:')}{' '}
              {truncateFileName(compressProgress.fileName, 22, lang)} ({compressProgress.percent}%)
            </span>
          </span>
          {compressProgress.originalBytes <= 500 * 1024 * 1024 && (
            <button
              type="button"
              data-testid="chat-video-skip-compress-btn"
              onClick={() => compressAbortRef.current?.abort()}
              className="shrink-0 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
            >
              {tr('Bỏ qua nén', 'Skip compression')}
            </button>
          )}
        </div>
      )}

      {/* >30 Min Lecture Video Confirmation Dialog */}
      {longVideoConfirm && (
        <div
          data-testid="long-video-confirm-dialog"
          role="dialog"
          aria-modal="false"
          className="mb-2 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-stone-900"
        >
          <p className="font-bold text-red-900">
            {tr(
              `Video dài ${formatVideoDuration(longVideoConfirm.durationSec)} (> 30 phút)`,
              `Video duration is ${formatVideoDuration(longVideoConfirm.durationSec)} (> 30 min)`
            )}
          </p>
          <p className="mt-1 text-stone-700">
            {tr(
              'Nên đăng video buổi học lên Google Drive hoặc VooV Cloud rồi dán link vào mục Video xem lại ở trang Lớp học (hoặc dán vào chat lớp) để mở nhanh và không bị xóa sau 7 ngày.',
              'Tip: upload long class recordings to Google Drive or VooV Cloud and paste the link in Class Replay Video (or chat). Direct chat videos expire automatically after 7 days.'
            )}
          </p>
          {longVideoConfirm.file.size > 500 * 1024 * 1024 && (
            <p className="mt-1 font-semibold text-red-700">
              {tr(
                `Tệp (${formatFileSize(longVideoConfirm.file.size)}) vượt quá mức tải trực tiếp 500MB — vui lòng dùng link Drive/VooV Cloud.`,
                `File (${formatFileSize(longVideoConfirm.file.size)}) exceeds the 500MB direct limit — please share via Drive/VooV link.`
              )}
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              data-testid="long-video-cancel-for-drive-btn"
              onClick={() => {
                setLongVideoConfirm(null);
                textareaRef.current?.focus();
              }}
              className="rounded-lg bg-red-800 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-900"
            >
              {tr('Hủy để dán link Drive / VooV', 'Cancel & paste Drive / VooV link')}
            </button>
            <button
              type="button"
              data-testid="long-video-confirm-direct-btn"
              disabled={longVideoConfirm.file.size > 500 * 1024 * 1024}
              onClick={() => {
                const pending = longVideoConfirm;
                setLongVideoConfirm(null);
                if (pending.file.size <= 500 * 1024 * 1024) {
                  stageProcessedFile(pending.file, {
                    isVideo: true,
                    durationSec: pending.durationSec,
                  });
                }
              }}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-[11px] font-bold text-stone-800 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {tr('Vẫn tải lên trực tiếp (lưu 7 ngày)', 'Upload directly (7-day retention)')}
            </button>
          </div>
        </div>
      )}

      {/* Upload Progress Banner */}
      {isSending && uploadProgress && (
        <div
          data-testid="chat-upload-progress"
          className="mb-2 flex min-w-0 items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/70 px-3 py-1.5 text-xs text-red-900"
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-red-700" />
            <span className="min-w-0 flex-1 truncate">
              {tr('Đang tải lên:', 'Uploading:')}{' '}
              {truncateFileName(uploadProgress.fileName, 26, lang)}
            </span>
          </span>
          <span className="shrink-0 font-bold text-red-800">{uploadProgress.percent}%</span>
        </div>
      )}

      {/* DLP Warning Banner */}
      {dlpCheck.blocked && (
        <div
          data-testid="chat-dlp-warning"
          role="alert"
          className="mb-2 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
          <span>{dlpCheck.reason}</span>
        </div>
      )}

      {/* Reply Quote Preview */}
      {replyingTo && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border-l-4 border-red-800 bg-stone-100 px-3 py-1.5 text-xs">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 font-bold text-red-900">
              <Reply className="h-3 w-3" />
              {tr('Đang trả lời', 'Replying to')} {replyingTo.sender_name}
            </p>
            <p className="truncate text-stone-600">
              {formatQuotedReplyText(replyingTo.content, replyingTo.attachment, lang) ||
                tr('Tệp đính kèm', 'Attachment')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearReply}
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-200 hover:text-stone-800"
            aria-label={tr('Hủy trả lời', 'Cancel reply')}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Staged Attachment Preview */}
      {stagedAttachment && (
        <div
          data-testid="composer-staged-attachment"
          className="mb-2 flex flex-col gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2"
        >
          <div className="flex min-w-0 items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {stagedAttachment.kind === 'image' ? (
                <img
                  src={stagedAttachment.url}
                  alt={stagedAttachment.name}
                  onClick={() => useUiStore.getState().setActiveLightboxAttachment(stagedAttachment)}
                  className="h-10 w-10 shrink-0 cursor-zoom-in rounded-lg object-cover border border-stone-200 hover:opacity-90"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-800 text-white">
                  <FileText className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p
                  title={stagedAttachment.name}
                  className="truncate text-xs font-semibold text-stone-900"
                >
                  {truncateFileName(stagedAttachment.name, 28, lang)}
                </p>
                <p className="truncate text-[11px] text-stone-500">
                  {stagedAttachment.sizeLabel} • {tr('Sẵn sàng gửi', 'Ready to send')}
                  {stagedAttachment.compressedFromBytes &&
                    stagedAttachment.sizeBytes &&
                    stagedAttachment.compressedFromBytes > stagedAttachment.sizeBytes && (
                      <span
                        data-testid="chat-video-compressed-badge"
                        className="ml-1.5 inline-flex items-center rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800"
                      >
                        {tr('Đã nén:', 'Compressed:')}{' '}
                        {formatFileSize(stagedAttachment.compressedFromBytes)} →{' '}
                        {formatFileSize(stagedAttachment.sizeBytes)} (-
                        {Math.round(
                          ((stagedAttachment.compressedFromBytes - stagedAttachment.sizeBytes) /
                            stagedAttachment.compressedFromBytes) *
                            100
                        )}
                        %)
                      </span>
                    )}
                  {stagedAttachment.kind === 'video' && (
                    <span
                      data-testid="chat-video-retention-badge"
                      className="ml-1.5 inline-flex items-center rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700"
                    >
                      {tr(
                        `Tự xóa sau ${stagedAttachment.retentionDays || CHAT_VIDEO_RETENTION_DAYS} ngày`,
                        `Auto-deletes after ${stagedAttachment.retentionDays || CHAT_VIDEO_RETENTION_DAYS}d`
                      )}
                    </span>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStagedAttachment(null)}
              className="shrink-0 rounded-lg p-1 text-stone-500 hover:bg-stone-200"
              aria-label={tr('Xóa tệp đính kèm', 'Remove attachment')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {stagedAttachment.kind === 'video' &&
            (stagedAttachment.sizeBytes || stagedAttachment.file?.size || 0) > 30 * 1024 * 1024 && (
              <p
                data-testid="chat-large-video-hint"
                className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900"
              >
                {tr(
                  '💡 Video lớn (>30MB) vẫn gửi được (tối đa 500MB, tự xóa sau 7 ngày). Khuyến nghị dán link VooV Cloud / Google Drive để phụ huynh mở nhanh hơn.',
                  '💡 Large videos (>30MB) still upload up to 500MB (auto-deletes after 7d). Tip: paste a VooV Cloud / Google Drive link for faster playback.'
                )}
              </p>
            )}
        </div>
      )}

      {/* Voice Recorder Mode */}
      {showVoiceRecorder ? (
        <VoiceRecorder
          onCancel={() => setShowVoiceRecorder(false)}
          onSendVoice={async (blob, durationSec, previewUrl) => {
            setShowVoiceRecorder(false);
            try {
              const cleanMime = normalizeAudioMimeType(blob.type);
              const ext = getAudioExtensionFromMime(cleanMime);
              const fileName = `${tr('Thu-am', 'Voice')}-${classCode || 'KTN'}-${Date.now()}.${ext}`;
              const host =
                typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
              const isLocalTestHost =
                host === 'localhost' || host === '127.0.0.1' || host === '';
              const audioFile = new File([blob], fileName, { type: cleanMime });
              const shouldKeepInlineForLocalE2e = isLocalTestHost || useUiStore.getState().isDemoMode;
              const persistentUrl = shouldKeepInlineForLocalE2e
                ? await new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(String(reader.result || previewUrl));
                    reader.onerror = () => resolve(previewUrl);
                    reader.readAsDataURL(blob);
                  })
                : previewUrl;
              await onSend({
                roomId,
                classCode,
                content: tr(
                  `🎤 Tin nhắn thoại (${durationSec} giây)`,
                  `🎤 Voice message (${durationSec}s)`
                ),
                attachment: {
                  kind: 'audio',
                  name: fileName,
                  url: persistentUrl,
                  file:
                    !shouldKeepInlineForLocalE2e || persistentUrl.length > 180 * 1024
                      ? audioFile
                      : undefined,
                  mimeType: cleanMime,
                  sizeBytes: audioFile.size,
                  sizeLabel: formatFileSize(audioFile.size),
                  durationSec,
                },
              });
            } catch {
              // Handled in useSendMessage
            }
          }}
        />
      ) : (
        <>
          {/* Quick Emoji Picker Bar */}
          {showEmojiBar && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5">
              {COMPOSER_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleDraftChange(`${draft}${emoji}`)}
                  className="rounded-lg p-1.5 text-base transition-transform hover:scale-110 hover:bg-white"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {/* Composer Row */}
          <form onSubmit={handleSubmit} className="flex items-end gap-1.5 sm:gap-2">
            <input
              ref={fileInputRef}
              type="file"
              data-testid="chat-file-input"
              accept="image/*,audio/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.txt"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="flex shrink-0 items-center gap-0.5 pb-0.5">
              <button
                type="button"
                data-testid="chat-attach-btn"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 transition-colors hover:bg-stone-100 hover:text-red-800"
                title={tr(
                  'Đính kèm ảnh, video hoặc tài liệu (Ctrl+V dán ảnh)',
                  'Attach image, video or document (Ctrl+V to paste image)'
                )}
                aria-label={tr(
                  'Đính kèm ảnh, video hoặc tài liệu',
                  'Attach image, video or document'
                )}
              >
                <Paperclip className="h-4 w-4" />
              </button>

              <button
                type="button"
                data-testid="open-voice-recorder-btn"
                onClick={() => setShowVoiceRecorder(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 transition-colors hover:bg-red-50 hover:text-red-800"
                title={tr('Ghi âm tin nhắn thoại', 'Record voice message')}
                aria-label={tr('Ghi âm tin nhắn thoại', 'Record voice message')}
              >
                <Mic className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowEmojiBar((prev) => !prev)}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  showEmojiBar
                    ? 'bg-amber-100 text-amber-800'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
                title={tr('Chèn biểu tượng cảm xúc', 'Insert emoji')}
                aria-label={tr('Chèn biểu tượng cảm xúc', 'Insert emoji')}
              >
                <Smile className="h-4 w-4" />
              </button>
            </div>

            <div className="relative flex-1">
              <textarea
                ref={textareaRef}
                rows={1}
                data-testid="chat-composer-input"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={tr(
                  `Nhắn tới ${composerTarget}... (Ctrl+V dán ảnh)`,
                  `Message ${composerTarget}... (Ctrl+V paste image)`
                )}
                className="max-h-[120px] min-h-[38px] w-full resize-none overflow-y-auto rounded-2xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:border-red-800 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              data-testid="chat-send-btn"
              disabled={
                isSending ||
                Boolean(compressProgress) ||
                Boolean(longVideoConfirm) ||
                (!draft.trim() && !stagedAttachment) ||
                dlpCheck.blocked
              }
              className="inline-flex h-[38px] shrink-0 items-center justify-center gap-1 rounded-2xl bg-red-800 px-3.5 text-xs font-bold text-white shadow-2xs transition-all hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{tr('Gửi', 'Send')}</span>
            </button>
          </form>
        </>
      )}
    </div>
  );
};

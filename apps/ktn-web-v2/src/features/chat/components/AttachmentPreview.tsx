import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FileText,
  Download,
  X,
  Volume2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import { ChatAttachment } from '../types/chat.types';
import { resolveUploadedMediaUrl, getStoredSession } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import { translateAttachmentFallbackName, truncateFileName } from '../services/chatApi';

interface AttachmentPreviewProps {
  attachment: ChatAttachment | null | undefined;
  isOwn?: boolean;
  hasCaption?: boolean;
}

export const ChatImageLightbox: React.FC = () => {
  const { tr } = useI18n();
  const activeAttachment = useUiStore((s) => s.activeLightboxAttachment);
  const setActiveAttachment = useUiStore((s) => s.setActiveLightboxAttachment);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  useEffect(() => {
    setZoomLevel(1);
  }, [activeAttachment?.url]);

  useEffect(() => {
    if (!activeAttachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveAttachment(null);
      } else if (e.key === '+' || e.key === '=') {
        setZoomLevel((z) => Math.min(3, Number((z + 0.5).toFixed(2))));
      } else if (e.key === '-') {
        setZoomLevel((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
      } else if (e.key === '0') {
        setZoomLevel(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeAttachment, setActiveAttachment]);

  if (!activeAttachment || !activeAttachment.url || typeof document === 'undefined') {
    return null;
  }

  const resolvedUrl = resolveUploadedMediaUrl(activeAttachment.url);
  const rawName = String(activeAttachment.name || '').trim();
  const downloadFileName =
    rawName && /\.[a-z0-9]{2,5}$/i.test(rawName)
      ? rawName
      : (resolvedUrl.split('#')[0].split('?')[0].split('/').pop() || '').replace(/^\d{10,15}-/, '') ||
        'ktn-image.png';

  const handleDownload = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.stopPropagation();
    if (!resolvedUrl || resolvedUrl.startsWith('blob:') || resolvedUrl.startsWith('data:')) {
      return;
    }
    e.preventDefault();
    try {
      const isR2MediaPath = resolvedUrl.includes('/api/ktn/media/r2/');
      let isSameOrigin = resolvedUrl.startsWith('/') && !resolvedUrl.startsWith('//');
      if (!isSameOrigin && typeof window !== 'undefined' && window.location?.origin) {
        try {
          isSameOrigin = new URL(resolvedUrl, window.location.origin).origin === window.location.origin;
        } catch {
          isSameOrigin = false;
        }
      }
      const needsAuth = isSameOrigin || isR2MediaPath;
      const sessionToken = needsAuth ? getStoredSession()?.token : undefined;
      const fetchOptions: RequestInit = needsAuth
        ? {
            mode: 'cors',
            credentials: 'same-origin',
            ...(sessionToken ? { headers: { Authorization: `Bearer ${sessionToken}` } } : {}),
          }
        : { mode: 'cors', credentials: 'omit' };
      const response = await fetch(resolvedUrl, fetchOptions);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = downloadFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch {
      window.open(resolvedUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return createPortal(
    <div
      id="ktn-chat-image-lightbox-portal"
      data-testid="chat-image-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Xem ảnh lớn', 'View full image')}
      className="fixed inset-0 z-[99999] flex flex-col bg-black/90 backdrop-blur-sm"
      onClick={() => setActiveAttachment(null)}
    >
      {/* Top Control Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-stone-950/90 px-4 py-2.5 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs sm:text-sm font-bold text-white">
            {tr('Xem ảnh', 'Image preview')}
          </p>
          <p className="hidden sm:block text-[11px] text-stone-400">
            {tr(
              'Bấm vào ảnh hoặc dùng nút +/- để phóng to • Nhấn ESC để đóng',
              'Click image or use +/- to zoom • Press ESC to close'
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="lightbox-zoom-out-btn"
            onClick={() => setZoomLevel((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            title={tr('Thu nhỏ', 'Zoom out')}
          >
            <ZoomOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{tr('Thu nhỏ', 'Zoom out')}</span>
          </button>

          <button
            type="button"
            data-testid="lightbox-zoom-reset-btn"
            onClick={() => setZoomLevel(1)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 font-mono text-xs font-bold text-amber-300 hover:bg-white/20"
            title={tr('Đặt lại 100%', 'Reset to 100%')}
          >
            <RotateCcw className="h-3 w-3" />
            {Math.round(zoomLevel * 100)}%
          </button>

          <button
            type="button"
            data-testid="lightbox-zoom-in-btn"
            onClick={() => setZoomLevel((z) => Math.min(3, Number((z + 0.5).toFixed(2))))}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            title={tr('Phóng to', 'Zoom in')}
          >
            <ZoomIn className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{tr('Phóng to', 'Zoom in')}</span>
          </button>

          <a
            data-testid="lightbox-download-btn"
            href={resolvedUrl}
            download={downloadFileName}
            target="_blank"
            rel="noreferrer"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{tr('Tải xuống', 'Download')}</span>
          </a>

          <button
            type="button"
            data-testid="lightbox-close-btn"
            onClick={() => setActiveAttachment(null)}
            className="inline-flex items-center justify-center rounded-lg bg-white/15 p-1.5 text-white hover:bg-white/25"
            aria-label={tr('Đóng xem ảnh', 'Close image preview')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Scrollable / Zoomable Image Viewport */}
      <div
        className="flex flex-1 overflow-auto p-4"
        onClick={() => setActiveAttachment(null)}
      >
        <div
          className="relative m-auto flex items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          <img
            data-testid="lightbox-image"
            src={resolvedUrl}
            alt={tr('Ảnh phóng to', 'Zoomed image')}
            onClick={() => setZoomLevel((z) => (z < 1.8 ? 2 : 1))}
            onError={(e) => {
              const target = e.currentTarget;
              if (activeAttachment.url && target.src !== activeAttachment.url) {
                target.src = activeAttachment.url;
              }
            }}
            style={{
              transform: `scale(${zoomLevel})`,
              transformOrigin: zoomLevel > 1 ? 'top center' : 'center center',
            }}
            className={`max-h-[82vh] max-w-[92vw] rounded-xl object-contain shadow-2xl transition-transform duration-150 ${
              zoomLevel < 1.8 ? 'cursor-zoom-in' : 'cursor-zoom-out'
            }`}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};

export const AttachmentPreview: React.FC<AttachmentPreviewProps> = ({
  attachment,
  isOwn,
  hasCaption = true,
}) => {
  const { lang, tr } = useI18n();
  const setActiveLightboxAttachment = useUiStore((s) => s.setActiveLightboxAttachment);

  if (!attachment) return null;

  if (attachment.expired) {
    const retention = attachment.retentionDays || 7;
    return (
      <div
        data-testid="chat-video-expired-notice"
        className="mt-1.5 flex max-w-[260px] sm:max-w-xs items-center gap-2 rounded-xl border border-stone-200 bg-stone-100 px-3 py-2 text-xs text-stone-600"
      >
        <span className="font-semibold text-stone-700">
          {tr(
            `Video đã hết hạn lưu trữ sau ${retention} ngày`,
            `Video expired after ${retention}-day retention`
          )}
        </span>
      </div>
    );
  }

  if (!attachment.url) return null;

  const resolvedUrl = resolveUploadedMediaUrl(attachment.url);

  const isImage =
    attachment.kind === 'image' ||
    /^data:image\//i.test(attachment.url) ||
    /\.(png|jpe?g|gif|webp|svg|bmp|heic)(\?|$)/i.test(attachment.url) ||
    /\.(png|jpe?g|gif|webp|svg|bmp|heic)$/i.test(attachment.name || '');

  const isVideo =
    attachment.kind === 'video' ||
    /\.(mp4|mov|m4v)(\?|$)/i.test(attachment.url) ||
    /\.(mp4|mov|m4v)$/i.test(attachment.name || '');

  const isAudio =
    !isVideo &&
    (attachment.kind === 'audio' ||
      /^data:audio\//i.test(attachment.url) ||
      /\.(webm|mp3|wav|ogg|m4a|aac)(\?|$)/i.test(attachment.url) ||
      /\.(webm|mp3|wav|ogg|m4a|aac)$/i.test(attachment.name || ''));

  const handleOpenLightbox = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveLightboxAttachment({
      ...attachment,
      url: resolvedUrl || attachment.url,
    });
  };

  const shortFileName = truncateFileName(attachment.name, 26, lang);

  if (isImage) {
    return (
      <button
        type="button"
        data-testid="chat-image-attachment"
        onClick={handleOpenLightbox}
        aria-label={tr('Xem ảnh lớn', 'View full image')}
        className={`${
          hasCaption ? 'mt-1.5 ' : ''
        }group relative block w-full min-w-[110px] max-h-56 sm:max-h-72 max-w-[205px] sm:max-w-[260px] cursor-zoom-in overflow-hidden rounded-xl border border-black/10 bg-stone-100 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-red-700`}
      >
        <img
          data-testid="chat-image-thumbnail"
          src={resolvedUrl}
          alt={tr('Hình ảnh', 'Image')}
          loading="lazy"
          onError={(e) => {
            const target = e.currentTarget;
            if (attachment.url && target.src !== attachment.url) {
              target.src = attachment.url;
            }
          }}
          className="min-h-[64px] max-h-56 sm:max-h-72 w-full object-cover transition-transform duration-200 group-hover:scale-[1.01]"
        />
      </button>
    );
  }

  if (isVideo) {
    return (
      <div
        data-testid="chat-video-attachment"
        className={`mt-1.5 flex min-w-0 max-w-[240px] sm:max-w-xs flex-col gap-1.5 overflow-hidden rounded-xl border p-2 ${
          isOwn
            ? 'border-red-300/60 bg-white/90 text-stone-900'
            : 'border-stone-200 bg-stone-50 text-stone-900'
        }`}
      >
        <video
          data-testid="chat-video-player"
          controls
          playsInline
          preload="metadata"
          src={resolvedUrl}
          className="max-h-56 w-full rounded-lg bg-black"
        />
        <div className="flex min-w-0 items-center justify-between gap-2 px-1 text-[11px] text-stone-600">
          <span
            title={
              translateAttachmentFallbackName(attachment.name, lang) ||
              tr('Video đính kèm', 'Attached video')
            }
            className="min-w-0 flex-1 truncate font-semibold text-stone-800"
          >
            {shortFileName}
          </span>
          {(attachment.retentionDays || attachment.expiresAt) && (
            <span className="shrink-0 rounded bg-stone-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">
              {tr(`Lưu ${attachment.retentionDays || 7} ngày`, `${attachment.retentionDays || 7}d`)}
            </span>
          )}
          <a
            data-testid="chat-attachment-download"
            href={resolvedUrl}
            target="_blank"
            rel="noreferrer"
            download={attachment.name}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-red-800 hover:underline"
          >
            <Download className="h-3.5 w-3.5" />
            {tr('Tải về', 'Download')}
          </a>
        </div>
      </div>
    );
  }

  if (isAudio) {
    return (
      <div
        data-testid="chat-audio-attachment"
        className={`mt-1.5 flex min-w-0 max-w-full flex-col gap-1.5 overflow-hidden rounded-xl border p-2 ${
          isOwn
            ? 'border-red-300/60 bg-white/80 text-stone-900'
            : 'border-stone-200 bg-stone-50 text-stone-900'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-red-900">
          <Volume2 className="h-3.5 w-3.5 shrink-0 text-red-700" />
          <span
            title={
              translateAttachmentFallbackName(attachment.name, lang) ||
              tr('Bản thu âm', 'Voice recording')
            }
            className="min-w-0 flex-1 truncate"
          >
            {shortFileName}
          </span>
          {attachment.durationSec ? (
            <span className="shrink-0 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-800">
              {attachment.durationSec}s
            </span>
          ) : null}
          {resolvedUrl && (
            <a
              data-testid="chat-attachment-download"
              href={resolvedUrl}
              target="_blank"
              rel="noreferrer"
              download={attachment.name}
              className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-red-800 hover:underline"
            >
              <Download className="h-3 w-3" />
              {tr('Tải về', 'Download')}
            </a>
          )}
        </div>
        <audio
          data-testid="chat-audio-player"
          controls
          preload="metadata"
          src={resolvedUrl}
          className="h-8 w-full max-w-[200px] sm:max-w-[250px]"
        />
      </div>
    );
  }

  return (
    <a
      data-testid="chat-attachment-download"
      href={resolvedUrl}
      target="_blank"
      rel="noreferrer"
      download={attachment.name}
      title={
        translateAttachmentFallbackName(attachment.name, lang) ||
        tr('Tài liệu đính kèm', 'Attached document')
      }
      className={`mt-1.5 flex min-w-0 max-w-[240px] sm:max-w-xs items-center gap-2.5 rounded-xl border p-2.5 transition-colors ${
        isOwn
          ? 'border-red-300/60 bg-white/90 hover:bg-white'
          : 'border-stone-200 bg-stone-50 hover:bg-stone-100'
      }`}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-800 text-white">
        <FileText className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-semibold text-stone-900">
          {shortFileName}
        </p>
        <p className="truncate text-[11px] text-stone-500">
          {attachment.sizeLabel || tr('Tài liệu học tập', 'Study document')}
        </p>
      </div>
      <Download className="h-4 w-4 shrink-0 text-stone-500" />
    </a>
  );
};

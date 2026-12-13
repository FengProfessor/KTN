import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Check,
  Crop,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
  ZoomIn,
} from 'lucide-react';

export type CoverAspectPreset = '16:10' | '16:9' | 'og';
export type CoverFitMode = 'cover' | 'contain';
export type CoverBackdropStyle = 'blur' | 'white' | 'cream';

export interface CoverPresetMeta {
  id: CoverAspectPreset;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  hint: string;
}

export const COVER_ASPECT_PRESETS: Record<CoverAspectPreset, CoverPresetMeta> = {
  '16:10': {
    id: '16:10',
    label: 'Chuẩn Web /blog (16:10 · 1200×750)',
    shortLabel: '16:10 · Chuẩn Web',
    width: 1200,
    height: 750,
    hint: 'Khớp khít thẻ bài ngoài trang /blog & đầu bài viết',
  },
  '16:9': {
    id: '16:9',
    label: 'Màn rộng (16:9 · 1200×675)',
    shortLabel: '16:9 · Màn rộng',
    width: 1200,
    height: 675,
    hint: 'Cân bằng đẹp giữa đầu bài viết và chia sẻ',
  },
  og: {
    id: 'og',
    label: 'Facebook / Zalo (1.91:1 · 1200×630)',
    shortLabel: '1200×630 · FB/Zalo',
    width: 1200,
    height: 630,
    hint: 'Hiển thị trọn vẹn khi gửi link qua Facebook, Zalo',
  },
};

export interface CoverDrawRectInput {
  natW: number;
  natH: number;
  targetW: number;
  targetH: number;
  fitMode: CoverFitMode;
  zoom: number;
  panX: number;
  panY: number;
}

export interface CoverDrawRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function computeCoverDrawRect({
  natW,
  natH,
  targetW,
  targetH,
  fitMode,
  zoom,
  panX,
  panY,
}: CoverDrawRectInput): CoverDrawRect {
  if (
    !Number.isFinite(natW) ||
    !Number.isFinite(natH) ||
    !Number.isFinite(targetW) ||
    !Number.isFinite(targetH) ||
    natW <= 0 ||
    natH <= 0 ||
    targetW <= 0 ||
    targetH <= 0
  ) {
    return { x: 0, y: 0, w: Math.max(0, targetW || 0), h: Math.max(0, targetH || 0) };
  }

  if (fitMode === 'contain') {
    const baseScale = Math.min(targetW / natW, targetH / natH);
    const w = natW * baseScale;
    const h = natH * baseScale;
    return {
      x: (targetW - w) / 2,
      y: (targetH - h) / 2,
      w,
      h,
    };
  }

  const safeZoom = Math.min(2.5, Math.max(1, Number.isFinite(zoom) ? zoom : 1));
  const safePanX = Math.min(1, Math.max(-1, Number.isFinite(panX) ? panX : 0));
  const safePanY = Math.min(1, Math.max(-1, Number.isFinite(panY) ? panY : 0));

  const baseScale = Math.max(targetW / natW, targetH / natH);
  const w = natW * baseScale * safeZoom;
  const h = natH * baseScale * safeZoom;
  const maxX = Math.max(0, (w - targetW) / 2);
  const maxY = Math.max(0, (h - targetH) / 2);

  return {
    x: (targetW - w) / 2 - safePanX * maxX,
    y: (targetH - h) / 2 - safePanY * maxY,
    w,
    h,
  };
}

interface BlogCoverCropModalProps {
  open: boolean;
  sourceFile: File | null;
  sourceUrl: string;
  onCancel: () => void;
  onApplyCropped: (croppedFile: File) => Promise<void> | void;
  onUseOriginal?: (file: File) => Promise<void> | void;
}

export const BlogCoverCropModal: React.FC<BlogCoverCropModalProps> = ({
  open,
  sourceFile,
  sourceUrl,
  onCancel,
  onApplyCropped,
  onUseOriginal,
}) => {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [aspectPreset, setAspectPreset] = useState<CoverAspectPreset>('16:10');
  const [fitMode, setFitMode] = useState<CoverFitMode>('cover');
  const [backdropStyle, setBackdropStyle] = useState<CoverBackdropStyle>('blur');
  const [zoom, setZoom] = useState<number>(1);
  const [panX, setPanX] = useState<number>(0);
  const [panY, setPanY] = useState<number>(0);

  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({ w: 560, h: 350 });
  const [dragging, setDragging] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Đặt lại tham số mỗi khi mở modal cho ảnh mới
  useEffect(() => {
    if (!open) return;
    setAspectPreset('16:10');
    setFitMode('cover');
    setBackdropStyle('blur');
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setNaturalSize(null);
    setErrorMsg('');
  }, [open, sourceFile, sourceUrl]);

  // Nạp nguồn ảnh qua ObjectURL (từ File hoặc CORS fetch) để xuất Canvas sạch không dính taint
  useEffect(() => {
    if (!open) {
      setPreviewUrl('');
      return;
    }

    let revokedUrl = '';
    let cancelled = false;

    if (sourceFile) {
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        revokedUrl = URL.createObjectURL(sourceFile);
        setPreviewUrl(revokedUrl);
      }
      return () => {
        if (revokedUrl && typeof URL.revokeObjectURL === 'function') {
          try {
            URL.revokeObjectURL(revokedUrl);
          } catch {
            // ignore revoke error
          }
        }
      };
    }

    const cleanUrl = String(sourceUrl || '').trim();
    if (!cleanUrl) {
      setPreviewUrl('');
      return undefined;
    }

    if (cleanUrl.startsWith('blob:') || cleanUrl.startsWith('data:')) {
      setPreviewUrl(cleanUrl);
      return undefined;
    }

    fetch(cleanUrl, { mode: 'cors', cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('fetch-failed');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        revokedUrl = URL.createObjectURL(blob);
        setPreviewUrl(revokedUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewUrl(cleanUrl);
        }
      });

    return () => {
      cancelled = true;
      if (revokedUrl && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(revokedUrl);
        } catch {
          // ignore revoke error
        }
      }
    };
  }, [open, sourceFile, sourceUrl]);

  // Đo kích thước thật của khung cắt để preview khớp pixel 1:1 với bản xuất Canvas
  useEffect(() => {
    if (!open) return;
    const el = frameRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setFrameSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [open, aspectPreset]);

  const preset = COVER_ASPECT_PRESETS[aspectPreset];

  const previewRect = useMemo(() => {
    if (!naturalSize) return null;
    return computeCoverDrawRect({
      natW: naturalSize.w,
      natH: naturalSize.h,
      targetW: frameSize.w,
      targetH: frameSize.h,
      fitMode,
      zoom,
      panX,
      panY,
    });
  }, [naturalSize, frameSize, fitMode, zoom, panX, panY]);

  if (!open) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (fitMode !== 'cover' || !naturalSize || !previewRect) return;
    e.preventDefault();

    const startX = e.clientX;
    const startY = e.clientY;
    const startPanX = panX;
    const startPanY = panY;
    const maxOffsetX = Math.max(0, (previewRect.w - frameSize.w) / 2);
    const maxOffsetY = Math.max(0, (previewRect.h - frameSize.h) / 2);

    setDragging(true);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (maxOffsetX > 0.5) {
        const nextPanX = Math.min(1, Math.max(-1, startPanX - dx / maxOffsetX));
        setPanX(Number(nextPanX.toFixed(3)));
      }
      if (maxOffsetY > 0.5) {
        const nextPanY = Math.min(1, Math.max(-1, startPanY - dy / maxOffsetY));
        setPanY(Number(nextPanY.toFixed(3)));
      }
    };

    const onUp = () => {
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleApply = async () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      setErrorMsg('Ảnh chưa tải xong hoặc đường dẫn ảnh không hợp lệ.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      const canvas = document.createElement('canvas');
      canvas.width = preset.width;
      canvas.height = preset.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
      }

      if (fitMode === 'contain') {
        if (backdropStyle === 'white') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, preset.width, preset.height);
        } else if (backdropStyle === 'cream') {
          ctx.fillStyle = '#faf8f5';
          ctx.fillRect(0, 0, preset.width, preset.height);
        } else {
          ctx.fillStyle = '#1c1917';
          ctx.fillRect(0, 0, preset.width, preset.height);
          const bgRect = computeCoverDrawRect({
            natW: img.naturalWidth,
            natH: img.naturalHeight,
            targetW: preset.width,
            targetH: preset.height,
            fitMode: 'cover',
            zoom: 1.08,
            panX: 0,
            panY: 0,
          });
          ctx.save();
          if ('filter' in ctx) {
            ctx.filter = 'blur(28px) brightness(0.86)';
          }
          ctx.drawImage(img, bgRect.x, bgRect.y, bgRect.w, bgRect.h);
          ctx.restore();
        }
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, preset.width, preset.height);
      }

      const drawRect = computeCoverDrawRect({
        natW: img.naturalWidth,
        natH: img.naturalHeight,
        targetW: preset.width,
        targetH: preset.height,
        fitMode,
        zoom,
        panX,
        panY,
      });

      ctx.drawImage(img, drawRect.x, drawRect.y, drawRect.w, drawRect.h);

      const exportBlob = async (mime: string, quality: number) =>
        new Promise<Blob | null>((resolve) => {
          try {
            canvas.toBlob((b) => resolve(b), mime, quality);
          } catch {
            resolve(null);
          }
        });

      let blob = await exportBlob('image/webp', 0.88);
      let mimeType = 'image/webp';
      let ext = 'webp';
      if (!blob) {
        blob = await exportBlob('image/jpeg', 0.9);
        mimeType = 'image/jpeg';
        ext = 'jpg';
      }
      if (!blob) {
        throw new Error(
          'Ảnh đang nằm ở tên miền ngoài chặn cắt ảnh. Hãy tải ảnh về máy rồi chọn tải lên.'
        );
      }

      const rawName = (sourceFile?.name || 'anh-bia-ktn').replace(/\.[^.]+$/, '');
      const safeBase =
        rawName
          .toLowerCase()
          .replace(/[^a-z0-9-_]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'anh-bia-ktn';

      const croppedFile = new File([blob], `${safeBase}-${preset.width}x${preset.height}.${ext}`, {
        type: mimeType,
      });
      await onApplyCropped(croppedFile);
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'SecurityError'
          ? 'Ảnh đang lấy từ nguồn ngoài không cho phép cắt trực tiếp. Hãy tải ảnh về máy rồi tải lên nhé.'
          : err instanceof Error
          ? err.message
          : 'Không thể xuất ảnh đã cắt. Vui lòng thử lại.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUseOriginal = async () => {
    if (!sourceFile || !onUseOriginal) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await onUseOriginal(sourceFile);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="cover-crop-modal"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-3 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Cắt khung và căn chỉnh ảnh bìa"
    >
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Crop className="h-4 w-4 text-red-800" />
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Căn chỉnh &amp; cắt khung ảnh bìa
              </h3>
              <p className="text-[11px] text-stone-500">
                Xuất chuẩn {preset.width} × {preset.height} px · {preset.hint}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
          {/* Chọn tỉ lệ chuẩn */}
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {(['16:10', '16:9', 'og'] as CoverAspectPreset[]).map((key) => {
              const item = COVER_ASPECT_PRESETS[key];
              const active = aspectPreset === key;
              return (
                <button
                  key={key}
                  type="button"
                  data-testid={`cover-ratio-${key}`}
                  onClick={() => setAspectPreset(key)}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? 'border-red-800 bg-red-50 text-red-900'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <p className="text-xs font-bold">{item.shortLabel}</p>
                  <p className="text-[10.5px] opacity-80">
                    {item.width} × {item.height} px
                  </p>
                </button>
              );
            })}
          </div>

          {/* Khung xem trước & kéo thả vùng cắt */}
          <div className="rounded-xl border border-stone-200 bg-stone-900/5 p-2.5 sm:p-3">
            <div
              ref={frameRef}
              onPointerDown={handlePointerDown}
              style={{
                aspectRatio: `${preset.width} / ${preset.height}`,
                backgroundColor:
                  fitMode === 'contain'
                    ? backdropStyle === 'white'
                      ? '#ffffff'
                      : backdropStyle === 'cream'
                      ? '#faf8f5'
                      : '#1c1917'
                    : '#f5f5f4',
              }}
              className={`relative mx-auto w-full max-w-[560px] overflow-hidden rounded-xl border border-stone-300 shadow-inner select-none ${
                fitMode === 'cover' ? 'cursor-grab active:cursor-grabbing' : ''
              }`}
            >
              {fitMode === 'contain' && backdropStyle === 'blur' && previewUrl && (
                <img
                  src={previewUrl}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-75 blur-xl"
                />
              )}

              {previewUrl && (
                <img
                  ref={imgRef}
                  src={previewUrl}
                  alt="Xem trước ảnh bìa"
                  crossOrigin={previewUrl.startsWith('http') ? 'anonymous' : undefined}
                  draggable={false}
                  onLoad={(ev) => {
                    const el = ev.currentTarget;
                    if (el.naturalWidth && el.naturalHeight) {
                      setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
                      setErrorMsg('');
                    }
                  }}
                  onError={() => {
                    setErrorMsg('Không đọc được tệp ảnh này để xem trước.');
                  }}
                  style={
                    previewRect
                      ? {
                          position: 'absolute',
                          left: `${previewRect.x}px`,
                          top: `${previewRect.y}px`,
                          width: `${previewRect.w}px`,
                          height: `${previewRect.h}px`,
                          maxWidth: 'none',
                        }
                      : {
                          width: '100%',
                          height: '100%',
                          objectFit: fitMode === 'contain' ? 'contain' : 'cover',
                        }
                  }
                />
              )}

              {/* Lưới chia 3 khi kéo */}
              {fitMode === 'cover' && (
                <div
                  className={`pointer-events-none absolute inset-0 transition-opacity ${
                    dragging ? 'opacity-90' : 'opacity-0 hover:opacity-50'
                  }`}
                >
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/60 shadow" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/60 shadow" />
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/60 shadow" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/60 shadow" />
                </div>
              )}

              {/* Đường an toàn chia sẻ FB/Zalo khi ở khung 16:10 */}
              {aspectPreset === '16:10' && (
                <div
                  className="pointer-events-none absolute inset-x-0 border-y border-dashed border-white/70 bg-black/5"
                  style={{ top: '8%', bottom: '8%' }}
                  title="Vùng an toàn khi share Facebook / Zalo"
                />
              )}

              <span className="pointer-events-none absolute bottom-2 right-2 rounded-md bg-stone-900/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                {fitMode === 'cover' ? 'Kéo ảnh để căn vùng đẹp nhất' : 'Giữ trọn toàn bộ ảnh'}
              </span>
            </div>
            {naturalSize && (
              <p className="mt-1.5 text-center text-[11px] text-stone-500">
                Ảnh gốc: <strong>{naturalSize.w} × {naturalSize.h} px</strong> → Xuất:{' '}
                <strong>
                  {preset.width} × {preset.height} px
                </strong>
              </p>
            )}
          </div>

          {/* Chế độ lấp đầy hay giữ nguyên */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="cover-fit-cover"
              onClick={() => setFitMode('cover')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                fitMode === 'cover'
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Lấp đầy khung (Cắt đẹp)
            </button>
            <button
              type="button"
              data-testid="cover-fit-contain"
              onClick={() => setFitMode('contain')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                fitMode === 'contain'
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Minimize2 className="h-3.5 w-3.5" />
              Hiện trọn ảnh (Không cắt chữ)
            </button>
          </div>

          {fitMode === 'cover' ? (
            <div className="space-y-2.5 rounded-xl border border-stone-200 bg-stone-50 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <ZoomIn className="h-3.5 w-3.5 text-stone-600" />
                <span className="text-xs font-bold text-stone-800">Thu phóng:</span>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.05}
                  value={zoom}
                  data-testid="cover-zoom-slider"
                  aria-label="Thu phóng ảnh bìa"
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="h-1.5 flex-1 min-w-[140px] cursor-pointer accent-red-800"
                />
                <span className="min-w-[42px] text-right text-xs font-bold text-stone-800">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPanX(0);
                    setPanY(0);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  Đặt lại
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-stone-700 mr-1">Căn nhanh vùng ảnh:</span>
                <button
                  type="button"
                  data-testid="cover-align-top"
                  onClick={() => setPanY(-1)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    panY <= -0.95
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <ArrowUpToLine className="h-3 w-3" />
                  Lấy phần trên
                </button>
                <button
                  type="button"
                  data-testid="cover-align-center"
                  onClick={() => {
                    setPanX(0);
                    setPanY(0);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    Math.abs(panX) < 0.05 && Math.abs(panY) < 0.05
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <AlignCenter className="h-3 w-3" />
                  Chính giữa
                </button>
                <button
                  type="button"
                  data-testid="cover-align-bottom"
                  onClick={() => setPanY(1)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    panY >= 0.95
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <ArrowDownToLine className="h-3 w-3" />
                  Lấy phần dưới
                </button>
                <button
                  type="button"
                  onClick={() => setPanX(-1)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    panX <= -0.95
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <ArrowLeftToLine className="h-3 w-3" />
                  Mép trái
                </button>
                <button
                  type="button"
                  onClick={() => setPanX(1)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    panX >= 0.95
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <ArrowRightToLine className="h-3 w-3" />
                  Mép phải
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs">
              <span className="font-bold text-stone-700">Màu nền viền 2 bên:</span>
              {(
                [
                  { id: 'blur', label: 'Nền mờ từ chính ảnh' },
                  { id: 'cream', label: 'Nền kem ấm KTN' },
                  { id: 'white', label: 'Nền trắng' },
                ] as Array<{ id: CoverBackdropStyle; label: string }>
              ).map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => setBackdropStyle(bg.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    backdropStyle === bg.id
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {bg.label}
                </button>
              ))}
            </div>
          )}

          {errorMsg && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {errorMsg}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-4 py-3">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="min-h-[38px] rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
          >
            Hủy
          </button>
          {sourceFile && onUseOriginal && (
            <button
              type="button"
              data-testid="cover-crop-use-original-btn"
              disabled={submitting}
              onClick={handleUseOriginal}
              className="min-h-[38px] rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-50"
            >
              Dùng ảnh gốc (không cắt)
            </button>
          )}
          <button
            type="button"
            data-testid="cover-crop-apply-btn"
            disabled={submitting || !naturalSize}
            onClick={handleApply}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-4 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Đang lưu...
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5" />
                Áp dụng &amp; lưu ảnh bìa
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

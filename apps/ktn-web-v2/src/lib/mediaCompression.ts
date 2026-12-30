export const AUTO_COMPRESS_IMAGE_MIN_BYTES = 500 * 1024; // 500 KiB
export const PROOF_IMAGE_COMPRESS_MIN_BYTES = 250 * 1024; // 250 KiB
export const PROOF_IMAGE_MAX_DIM = 1280;
export const PROOF_IMAGE_RETENTION_DAYS = 45;
export const LONG_VIDEO_DURATION_SEC = 30 * 60; // 30 minutes
export const AUTO_COMPRESS_VIDEO_MAX_DURATION_SEC = 60; // 60 seconds (avoid slow 1x wait on mobile)
export const AUTO_COMPRESS_VIDEO_MIN_BYTES = 6 * 1024 * 1024; // 6 MiB
export const MAX_RAW_VIDEO_BEFORE_COMPRESS_BYTES = 500 * 1024 * 1024; // 500 MiB
export const MAX_DIRECT_VIDEO_BYTES = 500 * 1024 * 1024; // 500 MiB
export const MAX_UPLOAD_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MiB
export const MAX_UPLOAD_AUDIO_BYTES = 50 * 1024 * 1024; // 50 MiB
export const MAX_UPLOAD_DOC_BYTES = 100 * 1024 * 1024; // 100 MiB
export const CHAT_VIDEO_RETENTION_DAYS = 7;

export interface VideoMetadataProbe {
  durationSec: number;
  width: number;
  height: number;
}

export interface ImageCompressionResult {
  file: File;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
  width?: number;
  height?: number;
  mimeType?: string;
}

export interface VideoCompressionResult {
  file: File;
  compressed: boolean;
  skippedReason?: string;
  durationSec: number | null;
  originalBytes: number;
  finalBytes: number;
}

export function isVideoFile(file: Pick<File, 'type' | 'name'>): boolean {
  const mime = String(file.type || '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  return /\.(mp4|mov|m4v|webm|avi|mkv)$/i.test(String(file.name || ''));
}

export function isImageFile(file: Pick<File, 'type' | 'name'>): boolean {
  const mime = String(file.type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(String(file.name || ''));
}

export function formatVideoDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 giây';
  const totalSec = Math.round(seconds);
  if (totalSec < 60) return `${totalSec} giây`;
  const totalMin = Math.round(totalSec / 60);
  if (totalMin < 60) return `${totalMin} phút`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hrs} giờ ${mins} phút` : `${hrs} giờ`;
}

export async function probeVideoMetadata(
  file: File,
  timeoutMs = 5000
): Promise<VideoMetadataProbe | null> {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }

  let objectUrl = '';
  let videoEl: HTMLVideoElement | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    objectUrl = URL.createObjectURL(file);
    videoEl = document.createElement('video');
    videoEl.preload = 'metadata';
    videoEl.muted = true;
    videoEl.playsInline = true;

    const probe = await new Promise<VideoMetadataProbe | null>((resolve) => {
      if (!videoEl) {
        resolve(null);
        return;
      }
      const done = (res: VideoMetadataProbe | null) => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        resolve(res);
      };
      timer = setTimeout(() => done(null), timeoutMs);
      videoEl.onloadedmetadata = () => {
        const dur = Number(videoEl?.duration);
        if (!Number.isFinite(dur) || dur <= 0) {
          done(null);
          return;
        }
        done({
          durationSec: dur,
          width: Number(videoEl?.videoWidth || 0),
          height: Number(videoEl?.videoHeight || 0),
        });
      };
      videoEl.onerror = () => done(null);
      videoEl.src = objectUrl;
    });

    return probe;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
    if (videoEl) {
      try {
        videoEl.removeAttribute('src');
        videoEl.load?.();
      } catch {
        // ignore cleanup errors
      }
    }
    if (objectUrl && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
  }
}

interface DecodedImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageSourceWithFallback(file: File): Promise<DecodedImageSource | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close?.(),
        };
      }
      bitmap.close?.();
    } catch {
      // Fall back to HTMLImageElement decoding below
    }
  }

  if (
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }

  let objectUrl = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const loaded = await new Promise<boolean>((resolve) => {
      const finish = (ok: boolean) => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        resolve(ok);
      };
      timer = setTimeout(() => finish(false), 5000);
      img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0);
      img.onerror = () => finish(false);
      img.src = objectUrl;
    });

    if (!loaded) {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
      return null;
    }

    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => {
        if (objectUrl && typeof URL.revokeObjectURL === 'function') {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {
            // ignore revoke errors
          }
        }
      },
    };
  } catch {
    if (timer) clearTimeout(timer);
    if (objectUrl && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore revoke errors
      }
    }
    return null;
  }
}

export async function compressImageIfNeeded(
  file: File,
  opts?: { minBytes?: number; maxDim?: number; quality?: number; preferWebp?: boolean }
): Promise<ImageCompressionResult> {
  const originalBytes = file.size || 0;
  const minBytes = opts?.minBytes ?? AUTO_COMPRESS_IMAGE_MIN_BYTES;
  const maxDim = opts?.maxDim ?? 1920;
  const quality = opts?.quality ?? 0.82;
  const mime = (file.type || '').toLowerCase();
  const isHeicLike =
    mime === 'image/heic' ||
    mime === 'image/heif' ||
    /\.(heic|heif)$/i.test(String(file.name || ''));
  const preferWebp =
    !isHeicLike && (opts?.preferWebp ?? (mime !== 'image/svg+xml' && mime !== 'image/gif'));

  const isRasterCompressible =
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png' ||
    mime === 'image/webp' ||
    mime === 'image/avif' ||
    ((!mime || mime === 'application/octet-stream') &&
      /\.(jpe?g|png|webp|avif)$/i.test(String(file.name || ''))) ||
    isHeicLike;

  if (!isRasterCompressible || typeof document === 'undefined') {
    return {
      file,
      compressed: false,
      originalBytes,
      finalBytes: originalBytes,
      mimeType: mime || undefined,
    };
  }

  let decoded: DecodedImageSource | null = null;
  try {
    decoded = await decodeImageSourceWithFallback(file);
    if (!decoded) {
      return {
        file,
        compressed: false,
        originalBytes,
        finalBytes: originalBytes,
        mimeType: mime || undefined,
      };
    }

    const origW = decoded.width || 0;
    const origH = decoded.height || 0;
    const scale = Math.min(1, maxDim / Math.max(origW || 1, origH || 1));
    const targetW = Math.max(1, Math.round((origW || 1) * scale));
    const targetH = Math.max(1, Math.round((origH || 1) * scale));

    // Ảnh đã nhỏ dưới ngưỡng và không vượt kích thước (không phải HEIC cần transcode): giữ nguyên
    if (
      !isHeicLike &&
      originalBytes <= minBytes &&
      scale >= 1 &&
      (!preferWebp || mime === 'image/webp')
    ) {
      return {
        file,
        compressed: false,
        originalBytes,
        finalBytes: originalBytes,
        width: origW || undefined,
        height: origH || undefined,
        mimeType: mime,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        file,
        compressed: false,
        originalBytes,
        finalBytes: originalBytes,
        width: origW || undefined,
        height: origH || undefined,
        mimeType: mime || undefined,
      };
    }

    let outBlob: Blob | null = null;
    let outMime = 'image/webp';
    let outExt = 'webp';

    if (preferWebp) {
      // WebP hỗ trợ kênh trong suốt (alpha) của PNG nên vẽ trực tiếp không cần nền trắng
      ctx.drawImage(decoded.source, 0, 0, targetW, targetH);
      outBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/webp', quality)
      );
      if (!outBlob || outBlob.type !== 'image/webp') {
        outBlob = null;
      }
    }

    if (!outBlob) {
      outMime = 'image/jpeg';
      outExt = 'jpg';
      if (mime === 'image/png') {
        // JPEG không có alpha: tô nền trắng tránh bị đen nền trong suốt
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
      } else {
        ctx.clearRect(0, 0, targetW, targetH);
      }
      ctx.drawImage(decoded.source, 0, 0, targetW, targetH);
      outBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
      );
    }

    canvas.width = 0;
    canvas.height = 0;

    if (outBlob && outBlob.size > 0 && (isHeicLike || outBlob.size < originalBytes || scale < 1)) {
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/\.+$/, '') || 'image';
      const compressedFile = new File([outBlob], `${baseName}.${outExt}`, {
        type: outMime,
      });
      return {
        file: compressedFile,
        compressed: true,
        originalBytes,
        finalBytes: compressedFile.size,
        width: targetW,
        height: targetH,
        mimeType: outMime,
      };
    }

    return {
      file,
      compressed: false,
      originalBytes,
      finalBytes: originalBytes,
      width: origW || undefined,
      height: origH || undefined,
      mimeType: mime || undefined,
    };
  } catch {
    // Fallback to original image if canvas/decode fails
  } finally {
    decoded?.cleanup();
  }

  return { file, compressed: false, originalBytes, finalBytes: originalBytes, mimeType: mime || undefined };
}

function makeEvenDimension(val: number): number {
  const rounded = Math.max(2, Math.round(val));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function pickSupportedRecorderMime(): { mimeType: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1,mp4a', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const cand of candidates) {
    try {
      if (typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(cand.mimeType)) {
        return cand;
      }
    } catch {
      // try next mime candidate
    }
  }
  return null;
}

export async function compressShortVideoIfNeeded(
  file: File,
  opts?: {
    maxDurationSec?: number;
    minBytes?: number;
    targetMaxDim?: number;
    videoBitsPerSecond?: number;
    audioBitsPerSecond?: number;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  }
): Promise<VideoCompressionResult> {
  const originalBytes = file.size || 0;
  const maxDurationSec = opts?.maxDurationSec ?? AUTO_COMPRESS_VIDEO_MAX_DURATION_SEC;
  const minBytes = opts?.minBytes ?? AUTO_COMPRESS_VIDEO_MIN_BYTES;
  const targetMaxDim = opts?.targetMaxDim ?? 720;
  const videoBitsPerSecond = opts?.videoBitsPerSecond ?? 750_000;
  const audioBitsPerSecond = opts?.audioBitsPerSecond ?? 64_000;

  if (opts?.signal?.aborted) {
    return {
      file,
      compressed: false,
      skippedReason: 'aborted',
      durationSec: null,
      originalBytes,
      finalBytes: originalBytes,
    };
  }

  const meta = await probeVideoMetadata(file);
  const durationSec = meta ? meta.durationSec : null;

  if (originalBytes < minBytes) {
    return {
      file,
      compressed: false,
      skippedReason: 'below_min_bytes',
      durationSec,
      originalBytes,
      finalBytes: originalBytes,
    };
  }

  if (durationSec !== null && durationSec > maxDurationSec) {
    return {
      file,
      compressed: false,
      skippedReason: 'duration_too_long',
      durationSec,
      originalBytes,
      finalBytes: originalBytes,
    };
  }

  const recorderMime = pickSupportedRecorderMime();
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    !recorderMime ||
    typeof MediaStream === 'undefined'
  ) {
    return {
      file,
      compressed: false,
      skippedReason: 'unsupported_environment',
      durationSec,
      originalBytes,
      finalBytes: originalBytes,
    };
  }

  let objectUrl = '';
  let videoEl: HTMLVideoElement | null = null;
  let canvasEl: HTMLCanvasElement | null = null;
  let canvasStream: MediaStream | null = null;
  let combinedStream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let rafId = 0;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  let aborted = Boolean(opts?.signal?.aborted);

  try {
    objectUrl = URL.createObjectURL(file);
    videoEl = document.createElement('video');
    videoEl.playsInline = true;
    videoEl.muted = false;
    videoEl.volume = 0.0001;
    videoEl.preload = 'auto';
    videoEl.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      if (!videoEl) return reject(new Error('NO_VIDEO_EL'));
      const onLoaded = () => resolve();
      const onErr = () => reject(new Error('VIDEO_LOAD_FAILED'));
      videoEl.addEventListener('loadeddata', onLoaded, { once: true });
      videoEl.addEventListener('error', onErr, { once: true });
    });

    if (opts?.signal?.aborted) {
      return {
        file,
        compressed: false,
        skippedReason: 'aborted',
        durationSec: durationSec ?? (Number.isFinite(videoEl.duration) ? videoEl.duration : null),
        originalBytes,
        finalBytes: originalBytes,
      };
    }

    const effectiveDur =
      durationSec ?? (Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : null);
    if (effectiveDur !== null && effectiveDur > maxDurationSec) {
      return {
        file,
        compressed: false,
        skippedReason: 'duration_too_long',
        durationSec: effectiveDur,
        originalBytes,
        finalBytes: originalBytes,
      };
    }

    const srcW = Math.max(2, videoEl.videoWidth || meta?.width || 640);
    const srcH = Math.max(2, videoEl.videoHeight || meta?.height || 480);
    const scale = Math.min(1, targetMaxDim / Math.max(srcW, srcH));
    const outW = makeEvenDimension(srcW * scale);
    const outH = makeEvenDimension(srcH * scale);

    canvasEl = document.createElement('canvas');
    canvasEl.width = outW;
    canvasEl.height = outH;
    const ctx = canvasEl.getContext('2d');
    if (!ctx || typeof (canvasEl as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream !== 'function') {
      return {
        file,
        compressed: false,
        skippedReason: 'unsupported_capture_stream',
        durationSec: effectiveDur,
        originalBytes,
        finalBytes: originalBytes,
      };
    }

    canvasStream = (canvasEl as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(24);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Preserve audio track via video.captureStream / mozCaptureStream / WebAudio fallback
    let attachedAudio = false;
    try {
      const capFn =
        (videoEl as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream })
          .captureStream ||
        (videoEl as HTMLVideoElement & { mozCaptureStream?: () => MediaStream }).mozCaptureStream;
      if (typeof capFn === 'function') {
        const vStream = capFn.call(videoEl);
        const aTracks = vStream?.getAudioTracks?.() || [];
        if (aTracks.length > 0) {
          tracks.push(aTracks[0]);
          attachedAudio = true;
        }
      }
    } catch {
      // try WebAudio fallback below
    }

    if (!attachedAudio && typeof AudioContext !== 'undefined') {
      try {
        audioCtx = new AudioContext();
        const srcNode = audioCtx.createMediaElementSource(videoEl);
        const destNode = audioCtx.createMediaStreamDestination();
        srcNode.connect(destNode);
        const aTracks = destNode.stream.getAudioTracks();
        if (aTracks.length > 0) {
          tracks.push(aTracks[0]);
        }
      } catch {
        // proceed silently with video track only if audio extraction is restricted
      }
    }

    combinedStream = new MediaStream(tracks);
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(combinedStream, {
      mimeType: recorderMime.mimeType,
      videoBitsPerSecond,
      audioBitsPerSecond,
    });

    const stopRecordingPromise = new Promise<Blob>((resolve) => {
      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: recorderMime.mimeType.split(';')[0] }));
      };
      recorder.onerror = () => {
        resolve(new Blob([], { type: recorderMime.mimeType.split(';')[0] }));
      };
    });

    const onAbort = () => {
      aborted = true;
      try {
        videoEl?.pause();
      } catch {
        // ignore
      }
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
    };
    opts?.signal?.addEventListener('abort', onAbort, { once: true });

    const drawFrame = () => {
      if (!videoEl || !canvasEl || aborted) return;
      ctx.drawImage(videoEl, 0, 0, outW, outH);
      if (effectiveDur && effectiveDur > 0 && opts?.onProgress) {
        const pct = Math.min(99, Math.max(1, Math.round((videoEl.currentTime / effectiveDur) * 100)));
        opts.onProgress(pct);
      }
      if (!videoEl.paused && !videoEl.ended) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const maxTranscodeWaitMs = Math.max(30_000, ((effectiveDur || 60) + 15) * 1000);
    safetyTimer = setTimeout(() => {
      onAbort();
    }, maxTranscodeWaitMs);

    videoEl.onended = () => {
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
    };

    opts?.onProgress?.(1);
    recorder.start(500);
    videoEl.currentTime = 0;
    try {
      await videoEl.play();
    } catch {
      videoEl.muted = true;
      await videoEl.play();
    }
    drawFrame();

    const outBlob = await stopRecordingPromise;
    opts?.signal?.removeEventListener('abort', onAbort);

    if (aborted) {
      return {
        file,
        compressed: false,
        skippedReason: 'aborted',
        durationSec: effectiveDur,
        originalBytes,
        finalBytes: originalBytes,
      };
    }

    if (outBlob.size > 0 && outBlob.size < originalBytes * 0.9) {
      opts?.onProgress?.(100);
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/\.+$/, '') || 'video';
      const cleanMime = recorderMime.mimeType.split(';')[0];
      const compressedFile = new File([outBlob], `${baseName}-compressed.${recorderMime.ext}`, {
        type: cleanMime,
      });
      return {
        file: compressedFile,
        compressed: true,
        durationSec: effectiveDur,
        originalBytes,
        finalBytes: compressedFile.size,
      };
    }

    return {
      file,
      compressed: false,
      skippedReason: 'not_smaller',
      durationSec: effectiveDur,
      originalBytes,
      finalBytes: originalBytes,
    };
  } catch {
    return {
      file,
      compressed: false,
      skippedReason: 'compression_error',
      durationSec,
      originalBytes,
      finalBytes: originalBytes,
    };
  } finally {
    if (safetyTimer) clearTimeout(safetyTimer);
    if (rafId) cancelAnimationFrame(rafId);
    if (canvasStream) {
      canvasStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    }
    if (combinedStream) {
      combinedStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    }
    if (audioCtx) {
      try {
        void audioCtx.close();
      } catch {
        // ignore
      }
    }
    if (canvasEl) {
      canvasEl.width = 0;
      canvasEl.height = 0;
    }
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load?.();
      } catch {
        // ignore
      }
    }
    if (objectUrl && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
  }
}

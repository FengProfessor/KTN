// ============================================================================
// KTN R2 Media Storage Helpers (Binding Resolution, Streaming PUT & Cleanup)
// ============================================================================

const SAFE_R2_KEY_REGEX = /^(homeworks|forum|chat|blog|session-proofs)\//i;
const DEFAULT_MAX_UPLOAD_BYTES = 500 * 1024 * 1024;
const STREAM_THRESHOLD_BYTES = 4 * 1024 * 1024;

export function canonicalizeUploadMimeType(rawType, fallback = 'application/octet-stream') {
  const base = String(rawType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (!base) return fallback;
  if (base === 'image/jpg') return 'image/jpeg';
  if (base === 'audio/mp3' || base === 'audio/x-mp3') return 'audio/mpeg';
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'video/x-m4v') return 'video/mp4';
  if (base === 'application/x-zip-compressed') return 'application/zip';
  return base;
}

export function hasPathTraversalSegment(rawKey) {
  const s = String(rawKey || '');
  if (!s || s.includes('\0') || s.includes('\\')) return true;
  return s.split('/').some((seg) => seg === '.' || seg === '..');
}

function isR2BucketBinding(candidate) {
  return Boolean(
    candidate &&
      typeof candidate === 'object' &&
      (typeof candidate.put === 'function' ||
        typeof candidate.get === 'function' ||
        typeof candidate.delete === 'function' ||
        typeof candidate.head === 'function')
  );
}

/**
 * Resolves the configured Cloudflare R2 bucket binding, preferring `KTN_MEDIA_R2`
 * while keeping backward compatibility with `KTN_MEDIA_BUCKET`.
 * Ignores accidental string/boolean environment variables lacking R2 bucket methods.
 */
export function resolveR2Bucket(env) {
  if (isR2BucketBinding(env?.KTN_MEDIA_R2)) return env.KTN_MEDIA_R2;
  if (isR2BucketBinding(env?.KTN_MEDIA_BUCKET)) return env.KTN_MEDIA_BUCKET;
  return null;
}

/**
 * Deletes an uploaded chat/homework attachment object from R2 when its URL is valid.
 */
export async function deleteR2AttachmentByUrl(env, rawUrl, parseChatAttachmentUrlParts) {
  if (!rawUrl) {
    return false;
  }
  const bucket = resolveR2Bucket(env);
  try {
    const { baseUrl } =
      typeof parseChatAttachmentUrlParts === 'function'
        ? parseChatAttachmentUrlParts(rawUrl)
        : { baseUrl: String(rawUrl) };
    if (!baseUrl || baseUrl.startsWith('data:') || baseUrl.startsWith('blob:')) {
      return false;
    }
    const r2Key = (/^https?:\/\//i.test(baseUrl)
      ? new URL(baseUrl).pathname.replace(/^\/+/, '')
      : baseUrl.replace(/^\/+/, '')
    ).replace(/^api\/ktn\/media\/r2\//i, '');
    if (!r2Key) return false;
    if (bucket && typeof bucket.delete === 'function') {
      await bucket.delete(r2Key).catch(() => null);
      return true;
    }
    if (
      hasSupabaseStorageConfig(env) &&
      /\/api\/ktn\/media\/r2\//i.test(baseUrl) &&
      SAFE_R2_KEY_REGEX.test(r2Key)
    ) {
      const deleted = await deleteSupabaseObjects(env, [r2Key]);
      return deleted > 0;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Handles signed direct R2 PUT/POST uploads, verifying the HMAC `?mt=` token and
 * safety invariants before checking storage bindings, and seamlessly falling back
 * to Supabase Storage (`ktn-media`) when `KTN_MEDIA_R2` is unbound.
 */
export async function handleR2DirectPut(request, url, env, deps) {
  const { jsonResponse, verifyR2UploadToken, getMediaSecret } = deps;

  const mt = url.searchParams.get('mt') || '';
  const payload = await verifyR2UploadToken(mt, getMediaSecret(env));
  if (!payload) {
    return jsonResponse(
      {
        ok: false,
        error: 'INVALID_R2_UPLOAD_TOKEN',
        message: 'Liên kết tải tệp không hợp lệ hoặc đã hết hạn.',
      },
      403
    );
  }

  const safeKey = String(payload.r || '').replace(/^\/+/, '');
  if (
    !safeKey ||
    hasPathTraversalSegment(safeKey) ||
    !SAFE_R2_KEY_REGEX.test(safeKey)
  ) {
    return jsonResponse({ ok: false, error: 'INVALID_R2_KEY' }, 400);
  }

  const maxBytes = Number(payload.max) || DEFAULT_MAX_UPLOAD_BYTES;
  const rawContentLen = request.headers.get('content-length');
  const declaredLen = rawContentLen !== null ? Number(rawContentLen) : NaN;
  if (Number.isFinite(declaredLen) && declaredLen <= 0) {
    return jsonResponse(
      {
        ok: false,
        error: 'FILE_SIZE_LIMIT_EXCEEDED',
        maxBytes,
        message: 'Dung lượng tệp không hợp lệ hoặc vượt quá giới hạn.',
      },
      400
    );
  }
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    return jsonResponse(
      {
        ok: false,
        error: 'FILE_SIZE_LIMIT_EXCEEDED',
        maxBytes,
        message: 'Dung lượng tệp vượt quá giới hạn cho phép.',
      },
      413
    );
  }

  const contentType = canonicalizeUploadMimeType(
    payload.ct || request.headers.get('content-type') || 'application/octet-stream'
  );

  const BLOCKED_ACTIVE_KEY_RE = /\.(html?|xhtml|xht|shtml|mhtml|svgz?|xml|xslt?|js|mjs|cjs|php|exe|bat|cmd|sh)(\?|$)/i;
  const BLOCKED_ACTIVE_MIME_RE = /^(text\/(html|javascript|xml|xsl|xslt|x-php|x-shellscript)|application\/(xhtml\+xml|xml|javascript|x-javascript|ecmascript|x-httpd-php|x-msdownload)|image\/svg\+xml)$/i;
  if (!safeKey.startsWith('releases/') && (BLOCKED_ACTIVE_KEY_RE.test(safeKey) || BLOCKED_ACTIVE_MIME_RE.test(contentType))) {
    return jsonResponse(
      {
        ok: false,
        error: 'DANGEROUS_FILE_TYPE',
        message: 'Định dạng tệp script/HTML/SVG không được phép tải lên kho media.',
      },
      400
    );
  }

  if (request.bodyUsed || request.body?.locked) {
    return jsonResponse(
      {
        ok: false,
        error: 'UPLOAD_STREAM_ALREADY_CONSUMED',
        message: 'Luồng dữ liệu tải tệp đã được xử lý trước đó. Vui lòng thử tải lại tệp.',
      },
      409
    );
  }

  const resolvedBucket = resolveR2Bucket(env);
  const bucket = resolvedBucket && typeof resolvedBucket.put === 'function' ? resolvedBucket : null;
  const canFallbackToSupabase = !bucket && hasSupabaseStorageConfig(env);
  if (!bucket && !canFallbackToSupabase) {
    return jsonResponse(
      {
        ok: false,
        error: 'R2_NOT_ENABLED',
        message: 'R2 storage binding is not enabled on this environment.',
      },
      503
    );
  }

  const hasActiveMarkupMagic = (u8) => {
    if (!u8 || u8.byteLength === 0) return false;
    const sample = new TextDecoder('utf-8', { fatal: false })
      .decode(u8.subarray(0, Math.min(512, u8.byteLength)))
      .replace(/^[\uFEFF\s\x00]+/, '')
      .toLowerCase();
    return (
      sample.startsWith('<!doctype html') ||
      sample.startsWith('<html') ||
      sample.startsWith('<script') ||
      sample.startsWith('<svg') ||
      (sample.startsWith('<?xml') && (sample.includes('<svg') || sample.includes('<html') || sample.includes('xhtml')))
    );
  };

  if (!bucket && canFallbackToSupabase) {
    let uploadedSize = 0;
    let sbPut = null;

    if (
      request.body &&
      Number.isFinite(declaredLen) &&
      declaredLen > 0 &&
      declaredLen > STREAM_THRESHOLD_BYTES
    ) {
      const reader = request.body.getReader();
      const headChunks = [];
      let headLen = 0;
      const targetPeekBytes = Math.min(512, declaredLen);
      let hitEofDuringPeek = false;

      while (headLen < targetPeekBytes) {
        const step = await reader.read();
        if (step.done) {
          hitEofDuringPeek = true;
          break;
        }
        const u8 =
          step.value instanceof Uint8Array
            ? step.value
            : ArrayBuffer.isView(step.value)
              ? new Uint8Array(step.value.buffer, step.value.byteOffset, step.value.byteLength)
              : new Uint8Array(step.value);
        if (u8.byteLength > 0) {
          headChunks.push(u8);
          headLen += u8.byteLength;
        }
      }

      if (headLen <= 0) {
        await reader.cancel('EMPTY_FILE').catch(() => {});
        return jsonResponse(
          {
            ok: false,
            error: 'FILE_SIZE_LIMIT_EXCEEDED',
            maxBytes,
            message: 'Dung lượng tệp không hợp lệ hoặc vượt quá giới hạn.',
          },
          400
        );
      }

      const sampleLen = Math.min(512, headLen);
      const headSample = new Uint8Array(sampleLen);
      let copied = 0;
      for (const c of headChunks) {
        if (copied >= sampleLen) break;
        const take = Math.min(c.byteLength, sampleLen - copied);
        headSample.set(c.subarray(0, take), copied);
        copied += take;
      }
      if (!safeKey.startsWith('releases/') && hasActiveMarkupMagic(headSample)) {
        await reader.cancel('DANGEROUS_MAGIC_BYTES').catch(() => {});
        return jsonResponse(
          {
            ok: false,
            error: 'DANGEROUS_FILE_TYPE',
            message: 'Nội dung tệp chứa mã HTML/SVG không an toàn.',
          },
          400
        );
      }
      if (headLen > maxBytes) {
        await reader.cancel('FILE_TOO_LARGE').catch(() => {});
        return jsonResponse(
          {
            ok: false,
            error: 'FILE_SIZE_LIMIT_EXCEEDED',
            maxBytes,
            message: 'Dung lượng luồng tải lên vượt quá giới hạn.',
          },
          413
        );
      }

      await ensureSupabaseMediaBucket(env).catch(() => false);

      let streamedBytes = headLen;
      let headIdx = 0;
      const StreamCtor =
        typeof ReadableStream === 'function' ? ReadableStream : request.body.constructor;
      const rawStream = new StreamCtor({
        async pull(controller) {
          if (headIdx < headChunks.length) {
            controller.enqueue(headChunks[headIdx++]);
            if (headIdx >= headChunks.length && hitEofDuringPeek) {
              controller.close();
            }
            return;
          }
          if (hitEofDuringPeek) {
            controller.close();
            return;
          }
          const next = await reader.read();
          if (next.done) {
            controller.close();
            return;
          }
          const chunkU8 =
            next.value instanceof Uint8Array
              ? next.value
              : ArrayBuffer.isView(next.value)
                ? new Uint8Array(next.value.buffer, next.value.byteOffset, next.value.byteLength)
                : new Uint8Array(next.value);
          streamedBytes += chunkU8.byteLength;
          if (streamedBytes > maxBytes) {
            await reader.cancel('FILE_TOO_LARGE').catch(() => {});
            controller.error(new Error('FILE_TOO_LARGE'));
            return;
          }
          controller.enqueue(chunkU8);
        },
        async cancel(reason) {
          await reader.cancel(reason).catch(() => {});
        },
      });

      const effectiveLength = hitEofDuringPeek ? headLen : declaredLen;
      const finalStream =
        typeof FixedLengthStream === 'function' && Number.isFinite(effectiveLength) && effectiveLength > 0
          ? rawStream.pipeThrough(new FixedLengthStream(effectiveLength))
          : rawStream;
      sbPut = await putObjectToSupabaseStorage(
        env,
        safeKey,
        finalStream,
        contentType,
        SUPABASE_MEDIA_BUCKET,
        { contentLength: effectiveLength }
      );
      uploadedSize = streamedBytes > 0 ? streamedBytes : effectiveLength;
    } else {
      const buf = await request.arrayBuffer();
      if (buf.byteLength <= 0 || buf.byteLength > maxBytes) {
        return jsonResponse(
          {
            ok: false,
            error: 'FILE_SIZE_LIMIT_EXCEEDED',
            maxBytes,
            message: 'Dung lượng tệp không hợp lệ hoặc vượt quá giới hạn.',
          },
          buf.byteLength > maxBytes ? 413 : 400
        );
      }
      if (!safeKey.startsWith('releases/') && hasActiveMarkupMagic(new Uint8Array(buf))) {
        return jsonResponse(
          {
            ok: false,
            error: 'DANGEROUS_FILE_TYPE',
            message: 'Nội dung tệp chứa mã HTML/SVG không được phép tải lên.',
          },
          400
        );
      }
      sbPut = await putObjectToSupabaseStorage(env, safeKey, buf, contentType);
      uploadedSize = buf.byteLength;
    }

    if (sbPut && sbPut.ok) {
      const mediaUrl = `${url.origin}/api/ktn/media/r2/${safeKey}`;
      return jsonResponse({
        ok: true,
        storage: 'supabase',
        key: safeKey,
        s3Key: safeKey,
        fileUrl: mediaUrl,
        publicUrl: mediaUrl,
        cdnUrl: mediaUrl,
        size: uploadedSize,
        contentType,
      });
    }
    if (sbPut?.status === 413 || sbPut?.error === 'FILE_TOO_LARGE') {
      return jsonResponse(
        {
          ok: false,
          error: 'FILE_SIZE_LIMIT_EXCEEDED',
          maxBytes,
          message: 'Dung lượng tệp vượt quá giới hạn cho phép.',
        },
        413
      );
    }
    if (sbPut?.status === 400 && sbPut?.error === 'DANGEROUS_FILE_TYPE') {
      return jsonResponse(
        {
          ok: false,
          error: 'DANGEROUS_FILE_TYPE',
          message: 'Nội dung tệp chứa mã HTML/SVG không an toàn.',
        },
        400
      );
    }
    return jsonResponse(
      {
        ok: false,
        error: 'STORAGE_UPLOAD_FAILED',
        message: 'Không thể lưu tệp lên kho lưu trữ dự phòng. Vui lòng thử lại.',
      },
      502
    );
  }

  const putOptions = {
    httpMetadata: { contentType },
    customMetadata: {
      owner: String(payload.u || ''),
      scope: String(payload.sc || 'forum'),
      uploadedAt: new Date().toISOString(),
    },
  };

  let uploadedSize = 0;
  if (
    request.body &&
    Number.isFinite(declaredLen) &&
    declaredLen > 0 &&
    declaredLen > STREAM_THRESHOLD_BYTES
  ) {
    let streamedBytes = 0;
    let inspectedHeader = false;
    const cappedStream = typeof TransformStream === 'function'
      ? request.body.pipeThrough(
          new TransformStream({
            transform(chunk, controller) {
              const u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
              if (!inspectedHeader && u8.byteLength > 0) {
                inspectedHeader = true;
                if (!safeKey.startsWith('releases/') && hasActiveMarkupMagic(u8)) {
                  controller.error(new Error('DANGEROUS_MAGIC_BYTES'));
                  return;
                }
              }
              streamedBytes += u8.byteLength;
              if (streamedBytes > maxBytes) {
                controller.error(new Error('STREAM_SIZE_LIMIT_EXCEEDED'));
                return;
              }
              controller.enqueue(chunk);
            },
          })
        )
      : request.body;
    const knownLenStream =
      typeof FixedLengthStream === 'function' && cappedStream !== request.body
        ? cappedStream.pipeThrough(new FixedLengthStream(declaredLen))
        : cappedStream;
    try {
      await bucket.put(safeKey, knownLenStream, putOptions);
    } catch (streamErr) {
      const msg = `${streamErr?.message || ''} ${streamErr?.cause?.message || ''}`;
      if (msg.includes('DANGEROUS_MAGIC_BYTES')) {
        return jsonResponse({ ok: false, error: 'DANGEROUS_FILE_TYPE', message: 'Nội dung tệp chứa mã HTML/SVG không an toàn.' }, 400);
      }
      if (msg.includes('STREAM_SIZE_LIMIT_EXCEEDED')) {
        return jsonResponse({ ok: false, error: 'FILE_SIZE_LIMIT_EXCEEDED', maxBytes, message: 'Dung lượng luồng tải lên vượt quá giới hạn.' }, 413);
      }
      if (/fixedlength|premature|aborted|expected.*bytes|stream.*closed|body/i.test(msg)) {
        return jsonResponse({ ok: false, error: 'CLIENT_UPLOAD_ABORTED', message: 'Quá trình tải tệp bị gián đoạn trước khi hoàn tất. Vui lòng thử lại.' }, 400);
      }
      throw streamErr;
    }
    uploadedSize = streamedBytes > 0 ? streamedBytes : declaredLen;
  } else {
    const buf = await request.arrayBuffer();
    if (buf.byteLength <= 0 || buf.byteLength > maxBytes) {
      return jsonResponse(
        {
          ok: false,
          error: 'FILE_SIZE_LIMIT_EXCEEDED',
          maxBytes,
          message: 'Dung lượng tệp không hợp lệ hoặc vượt quá giới hạn.',
        },
        buf.byteLength > maxBytes ? 413 : 400
      );
    }
    if (!safeKey.startsWith('releases/') && hasActiveMarkupMagic(new Uint8Array(buf))) {
      return jsonResponse(
        {
          ok: false,
          error: 'DANGEROUS_FILE_TYPE',
          message: 'Nội dung tệp chứa mã HTML/SVG không được phép tải lên.',
        },
        400
      );
    }
    await bucket.put(safeKey, buf, putOptions);
    uploadedSize = buf.byteLength;
  }

  return jsonResponse({
    ok: true,
    storage: 'r2',
    key: safeKey,
    size: uploadedSize,
    contentType,
  });
}

// ============================================================================
// KTN Supabase Storage Fallback Helpers (Zero-Card Media & Web V2 Releases)
// ============================================================================

export const SUPABASE_MEDIA_BUCKET = 'ktn-media';
const SUPABASE_BUCKET_READY_CACHE = new Set();
const SUPABASE_BUCKET_MIME_RELAXED_CACHE = new Set();

export function hasSupabaseStorageConfig(env) {
  const url = String(env?.SUPABASE_URL || '').trim();
  const key = String(env?.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return Boolean(url && key && !url.includes('mock-supabase'));
}

function encodeStorageObjectPath(objectKey) {
  return String(objectKey || '')
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function getSupabaseStorageBase(env) {
  return `${String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '')}/storage/v1`;
}

function getSupabaseStorageHeaders(env, extra = {}) {
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {
    Authorization: `Bearer ${key}`,
    apikey: key,
    ...extra,
  };
}

/**
 * Idempotently creates the `ktn-media` bucket in Supabase Storage (cached per isolate).
 */
export async function ensureSupabaseMediaBucket(env, bucketName = SUPABASE_MEDIA_BUCKET) {
  if (!hasSupabaseStorageConfig(env)) return false;
  const cacheKey = `${String(env.SUPABASE_URL).trim()}|${bucketName}`;
  if (SUPABASE_BUCKET_READY_CACHE.has(cacheKey)) return true;

  const base = getSupabaseStorageBase(env);
  const res = await fetch(`${base}/bucket`, {
    method: 'POST',
    headers: getSupabaseStorageHeaders(env, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      id: bucketName,
      name: bucketName,
      public: false,
      file_size_limit: 52428800, // 50 MiB (Supabase Free tier ceiling; Pro accepts up to 5 GiB)
      allowed_mime_types: null,
    }),
  }).catch(() => null);

  if (res && (res.ok || res.status === 409)) {
    SUPABASE_BUCKET_READY_CACHE.add(cacheKey);
    return true;
  }
  const errText = res ? await res.text().catch(() => '') : '';
  if (/already exists|duplicate/i.test(errText)) {
    SUPABASE_BUCKET_READY_CACHE.add(cacheKey);
    return true;
  }
  return false;
}

async function relaxSupabaseMediaBucketMimeFilter(env, bucketName = SUPABASE_MEDIA_BUCKET) {
  if (!hasSupabaseStorageConfig(env)) return false;
  const cacheKey = `${String(env.SUPABASE_URL).trim()}|${bucketName}`;
  if (SUPABASE_BUCKET_MIME_RELAXED_CACHE.has(cacheKey)) return true;

  const base = getSupabaseStorageBase(env);
  const res = await fetch(`${base}/bucket/${encodeURIComponent(bucketName)}`, {
    method: 'PUT',
    headers: getSupabaseStorageHeaders(env, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      public: false,
      allowed_mime_types: null,
    }),
  }).catch(() => null);

  if (res && res.ok) {
    SUPABASE_BUCKET_MIME_RELAXED_CACHE.add(cacheKey);
    return true;
  }
  return false;
}

function inspectSupabaseStorageFailure(wireStatus, rawErrText) {
  const text = String(rawErrText || '').trim();
  let embeddedStatus = 0;
  let errorTag = '';
  let messageText = '';
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        const sc = Number(parsed.statusCode ?? parsed.status);
        if (Number.isFinite(sc) && sc >= 100 && sc <= 599) embeddedStatus = sc;
        if (typeof parsed.error === 'string') errorTag = parsed.error;
        if (typeof parsed.message === 'string') messageText = parsed.message;
      }
    } catch {
      // non-JSON upstream body
    }
  }
  const combined = `${errorTag} ${messageText} ${text}`.trim();
  const isTooLarge =
    wireStatus === 413 ||
    embeddedStatus === 413 ||
    /payload too large|exceeded the maximum allowed size|maximum size exceeded|entity too large|file_size_limit|file size limit/i.test(
      combined
    );
  const isMimeRejected =
    wireStatus === 415 ||
    embeddedStatus === 415 ||
    /invalid_mime_type|invalidmimetype|mime.?type.*not supported|unsupported media type/i.test(
      combined
    );
  const isBucketNotFound =
    (wireStatus === 400 || wireStatus === 404 || embeddedStatus === 404) &&
    /bucket not found|\bnot found\b/i.test(combined) &&
    !/mime/i.test(combined);
  const isDuplicate =
    (wireStatus === 409 || embeddedStatus === 409 || /\bduplicate\b|resource already exists/i.test(combined)) &&
    !/bucket/i.test(combined);
  const TRANSIENT_SET = new Set([408, 429, 500, 502, 503, 504]);
  const isTransient =
    TRANSIENT_SET.has(wireStatus) ||
    TRANSIENT_SET.has(embeddedStatus) ||
    /databasetimeout|serviceunavailable|slowdown|s3error|internal|timeout|bad gateway|temporarily unavailable|connection reset|premature close|unexpected eof/i.test(
      combined
    );
  const effectiveStatus = isTooLarge
    ? 413
    : TRANSIENT_SET.has(wireStatus)
      ? wireStatus
      : TRANSIENT_SET.has(embeddedStatus)
        ? embeddedStatus
        : isTransient
          ? 502
          : embeddedStatus >= 400
            ? embeddedStatus
            : wireStatus || 502;
  return {
    text,
    combined,
    embeddedStatus,
    effectiveStatus,
    isTooLarge,
    isMimeRejected,
    isBucketNotFound,
    isDuplicate,
    isTransient,
  };
}

/**
 * Uploads a binary payload to Supabase Storage `ktn-media/<objectKey>` with auto-bucket creation,
 * canonical MIME normalization, bucket MIME-whitelist self-healing, and unwrapped StorageBackendError status handling.
 */
export async function putObjectToSupabaseStorage(
  env,
  objectKey,
  body,
  contentType = 'application/octet-stream',
  bucketName = SUPABASE_MEDIA_BUCKET,
  options = {}
) {
  if (!hasSupabaseStorageConfig(env)) {
    return { ok: false, status: 503, error: 'SUPABASE_STORAGE_NOT_CONFIGURED' };
  }
  const cleanKey = String(objectKey || '').replace(/^\/+/, '');
  const encodedPath = encodeStorageObjectPath(cleanKey);
  if (!encodedPath) {
    return { ok: false, status: 400, error: 'INVALID_STORAGE_KEY' };
  }

  const base = getSupabaseStorageBase(env);
  const uploadUrl = `${base}/object/${encodeURIComponent(bucketName)}/${encodedPath}`;
  const normalizedType = canonicalizeUploadMimeType(contentType);
  const isReadableStream = Boolean(
    body && typeof body === 'object' && typeof body.getReader === 'function'
  );
  const declaredContentLength = Number(options?.contentLength);
  const buildExtraHeaders = (ctOverride = normalizedType) => ({
    'Content-Type': ctOverride,
    'x-upsert': 'true',
    'cache-control': '31536000',
    ...(Number.isFinite(declaredContentLength) && declaredContentLength > 0
      ? { 'Content-Length': String(Math.floor(declaredContentLength)) }
      : {}),
  });

  const maxAttempts = isReadableStream ? 1 : 3;
  const retryDelays = Array.isArray(options?.retryDelaysMs) ? options.retryDelaysMs : [250, 600];

  const attemptUpload = (method = 'POST', ctOverride = normalizedType) =>
    fetch(uploadUrl, {
      method,
      headers: getSupabaseStorageHeaders(env, buildExtraHeaders(ctOverride)),
      body,
      ...(isReadableStream ? { duplex: 'half' } : {}),
    });

  let bucketCreateAttempted = false;
  let mimeFallbackAttempted = false;
  let duplicatePutAttempted = false;
  let lastStatus = 502;
  let lastError = 'NETWORK_ERROR';

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let uploadErr = null;
    let res = await attemptUpload().catch((err) => {
      uploadErr = err;
      return null;
    });
    if (uploadErr) {
      const errMsg = `${uploadErr?.message || ''} ${uploadErr?.cause?.message || ''}`;
      if (errMsg.includes('FILE_TOO_LARGE')) {
        return { ok: false, status: 413, error: 'FILE_TOO_LARGE', detail: 'FILE_TOO_LARGE' };
      }
      if (errMsg.includes('DANGEROUS_MAGIC_BYTES')) {
        return { ok: false, status: 400, error: 'DANGEROUS_FILE_TYPE', detail: 'DANGEROUS_MAGIC_BYTES' };
      }
      lastStatus = 502;
      lastError = 'NETWORK_ERROR';
      if (attempt < maxAttempts - 1) {
        const delayMs = Math.max(0, Number(retryDelays[attempt] ?? 500));
        if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      return { ok: false, status: lastStatus, error: lastError };
    }

    if (res && res.ok) {
      return { ok: true, status: res.status, key: cleanKey, bucket: bucketName };
    }

    if (res && !res.ok) {
      const firstErr = await res.text().catch(() => '');
      const diag = inspectSupabaseStorageFailure(res.status, firstErr);
      if (diag.isTooLarge) {
        return { ok: false, status: 413, error: 'FILE_TOO_LARGE', detail: firstErr.slice(0, 240) };
      }

      if (!mimeFallbackAttempted && diag.isMimeRejected) {
        mimeFallbackAttempted = true;
        await relaxSupabaseMediaBucketMimeFilter(env, bucketName);
        if (!isReadableStream) {
          const fallbackRes = await attemptUpload('POST', 'application/octet-stream').catch(() => null);
          if (fallbackRes && fallbackRes.ok) {
            return { ok: true, status: fallbackRes.status, key: cleanKey, bucket: bucketName };
          }
          const fbErr = fallbackRes ? await fallbackRes.text().catch(() => '') : 'NETWORK_ERROR';
          const fbDiag = inspectSupabaseStorageFailure(fallbackRes?.status || 502, fbErr);
          if (fbDiag.isTooLarge) {
            return { ok: false, status: 413, error: 'FILE_TOO_LARGE', detail: fbErr.slice(0, 240) };
          }
          lastStatus = fbDiag.effectiveStatus;
          lastError = fbErr.slice(0, 240);
          if (attempt < maxAttempts - 1 && (!fallbackRes || fbDiag.isTransient)) {
            const delayMs = Math.max(0, Number(retryDelays[attempt] ?? 500));
            if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          return { ok: false, status: lastStatus, error: lastError };
        }
        return {
          ok: false,
          status: 503,
          error: 'MIME_BUCKET_HEALED_RETRY',
          detail: firstErr.slice(0, 240),
        };
      }

      if (!duplicatePutAttempted && diag.isDuplicate) {
        duplicatePutAttempted = true;
        if (!isReadableStream) {
          const putRes = await attemptUpload('PUT', normalizedType).catch(() => null);
          if (putRes && putRes.ok) {
            return { ok: true, status: putRes.status, key: cleanKey, bucket: bucketName };
          }
        } else {
          return { ok: false, status: 503, error: 'DUPLICATE_RETRY', detail: firstErr.slice(0, 240) };
        }
      }

      if (!bucketCreateAttempted && diag.isBucketNotFound) {
        bucketCreateAttempted = true;
        const created = await ensureSupabaseMediaBucket(env, bucketName);
        if (created && !isReadableStream) {
          res = await attemptUpload().catch(() => null);
          if (res && res.ok) {
            return { ok: true, status: res.status, key: cleanKey, bucket: bucketName };
          }
          const retryErr = res ? await res.text().catch(() => '') : 'NETWORK_ERROR';
          const retryDiag = inspectSupabaseStorageFailure(res?.status || 502, retryErr);
          if (retryDiag.isTooLarge) {
            return { ok: false, status: 413, error: 'FILE_TOO_LARGE', detail: retryErr.slice(0, 240) };
          }
          lastStatus = retryDiag.effectiveStatus;
          lastError = retryErr.slice(0, 240);
          if (attempt < maxAttempts - 1 && (!res || retryDiag.isTransient)) {
            const delayMs = Math.max(0, Number(retryDelays[attempt] ?? 500));
            if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          return { ok: false, status: lastStatus, error: lastError };
        }
        return {
          ok: false,
          status: created && isReadableStream ? 503 : diag.effectiveStatus,
          error: firstErr.slice(0, 240),
        };
      }

      lastStatus = diag.effectiveStatus;
      lastError = firstErr.slice(0, 240);
      if (attempt < maxAttempts - 1 && diag.isTransient) {
        const delayMs = Math.max(0, Number(retryDelays[attempt] ?? 500));
        if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      return { ok: false, status: lastStatus, error: lastError };
    }

    lastStatus = 502;
    lastError = 'NETWORK_ERROR';
    if (attempt < maxAttempts - 1) {
      const delayMs = Math.max(0, Number(retryDelays[attempt] ?? 500));
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

/**
 * Reads an object from Supabase Storage `ktn-media/<objectKey>` with optional HTTP Range support.
 */
export async function getObjectFromSupabaseStorage(
  env,
  objectKey,
  rangeHeader = '',
  method = 'GET',
  bucketName = SUPABASE_MEDIA_BUCKET
) {
  if (!hasSupabaseStorageConfig(env)) return null;
  const encodedPath = encodeStorageObjectPath(objectKey);
  if (!encodedPath) return null;

  const base = getSupabaseStorageBase(env);
  const objectUrl = `${base}/object/${encodeURIComponent(bucketName)}/${encodedPath}`;
  const headers = getSupabaseStorageHeaders(env);
  if (rangeHeader) headers.Range = rangeHeader;

  const res = await fetch(objectUrl, {
    method: method === 'HEAD' ? 'HEAD' : 'GET',
    headers,
  }).catch(() => null);
  return res;
}

/**
 * Deletes a batch of object keys from Supabase Storage `ktn-media`.
 */
export async function deleteSupabaseObjects(env, objectKeys, bucketName = SUPABASE_MEDIA_BUCKET) {
  if (!hasSupabaseStorageConfig(env) || !Array.isArray(objectKeys) || objectKeys.length === 0) {
    return 0;
  }
  const cleanKeys = objectKeys
    .map((k) => String(k || '').replace(/^\/+/, '').trim())
    .filter(Boolean);
  if (cleanKeys.length === 0) return 0;

  const base = getSupabaseStorageBase(env);
  const res = await fetch(`${base}/object/${encodeURIComponent(bucketName)}`, {
    method: 'DELETE',
    headers: getSupabaseStorageHeaders(env, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefixes: cleanKeys }),
  }).catch(() => null);
  return res && res.ok ? cleanKeys.length : 0;
}

async function listExpiredSupabaseKeysInPrefix(env, prefix, cutoffMs, maxDepth = 3, bucketName = SUPABASE_MEDIA_BUCKET) {
  const base = getSupabaseStorageBase(env);
  const expired = [];
  const queue = [{ dir: prefix.replace(/\/+$/, ''), depth: 0 }];
  const pageLimit = 100;
  const maxPagesPerDir = 8;
  const maxListCalls = 12;
  let listCalls = 0;

  while (queue.length > 0 && expired.length < 400 && listCalls < maxListCalls) {
    const { dir, depth } = queue.shift();
    for (let page = 0; page < maxPagesPerDir && expired.length < 400 && listCalls < maxListCalls; page += 1) {
      listCalls += 1;
      const res = await fetch(`${base}/object/list/${encodeURIComponent(bucketName)}`, {
        method: 'POST',
        headers: getSupabaseStorageHeaders(env, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          prefix: dir,
          limit: pageLimit,
          offset: page * pageLimit,
          sortBy: { column: 'created_at', order: 'asc' },
        }),
      }).catch(() => null);
      if (!res || !res.ok) break;
      const items = await res.json().catch(() => null);
      if (!Array.isArray(items) || items.length === 0) break;

      let sawNewerThanCutoffFile = false;
      for (const item of items) {
        const name = String(item?.name || '').trim();
        if (!name || name === '.emptyFolderPlaceholder') continue;
        const fullKey = dir ? `${dir}/${name}` : name;
        // Folder entries in Supabase Storage list have id === null and metadata === null
        if (!item.id && !item.metadata) {
          if (depth < maxDepth) {
            queue.push({ dir: fullKey, depth: depth + 1 });
          }
          continue;
        }
        const createdAtMs = Date.parse(item.created_at || item.updated_at || '');
        if (Number.isFinite(createdAtMs)) {
          if (createdAtMs < cutoffMs) {
            expired.push(fullKey);
          } else {
            sawNewerThanCutoffFile = true;
          }
        }
      }

      if (items.length < pageLimit || (sawNewerThanCutoffFile && depth >= maxDepth)) {
        break;
      }
    }
  }
  return expired;
}

/**
 * Daily cron cleanup for Supabase Storage `ktn-media` when R2 lifecycle rules are not active:
 * - chat/ older than 7 days
 * - session-proofs/ older than 365 days (1-year fiscal/payroll audit retention)
 */
export async function cleanupExpiredSupabaseMedia(env, nowMs = Date.now()) {
  if (!hasSupabaseStorageConfig(env)) {
    return { ok: false, skipped: true, deletedChat: 0, deletedSessionProofs: 0 };
  }
  const chatCutoffMs = nowMs - 7 * 86400 * 1000;
  const proofCutoffMs = nowMs - 365 * 86400 * 1000;

  const [expiredChat, expiredProofs] = await Promise.all([
    listExpiredSupabaseKeysInPrefix(env, 'chat', chatCutoffMs).catch(() => []),
    listExpiredSupabaseKeysInPrefix(env, 'session-proofs', proofCutoffMs).catch(() => []),
  ]);

  let deletedChat = 0;
  for (let i = 0; i < expiredChat.length; i += 50) {
    deletedChat += await deleteSupabaseObjects(env, expiredChat.slice(i, i + 50));
  }
  let deletedSessionProofs = 0;
  for (let i = 0; i < expiredProofs.length; i += 50) {
    deletedSessionProofs += await deleteSupabaseObjects(env, expiredProofs.slice(i, i + 50));
  }

  return { ok: true, skipped: false, deletedChat, deletedSessionProofs };
}

/**
 * Gzip-compresses a binary payload using Web CompressionStream so text/JS release
 * bundles stored as `application/octet-stream` in Supabase Storage bypass Cloudflare
 * Managed WAF false-positives (e.g. mammoth/docx HTML strings) and use ~70% less space.
 */
export async function gzipCompressBuffer(inputBuf) {
  if (typeof CompressionStream !== 'function') {
    return new Uint8Array(inputBuf);
  }
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const writePromise = writer.write(new Uint8Array(inputBuf)).then(() => writer.close());
  const outBuf = await new Response(cs.readable).arrayBuffer();
  await writePromise;
  return new Uint8Array(outBuf);
}

/**
 * Transparently gunzips a gzip-prefixed (0x1f 0x8b) buffer when reading non-.gz
 * release assets back from Supabase Storage so browsers & SHA-256 checks receive
 * exact original bytes.
 */
export async function maybeGunzipBuffer(inputBuf, objectKey = '') {
  const bytes = inputBuf instanceof Uint8Array ? inputBuf : new Uint8Array(inputBuf);
  const isGzipMagic = bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzipMagic || String(objectKey || '').toLowerCase().endsWith('.gz') || typeof DecompressionStream !== 'function') {
    return bytes;
  }
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(bytes).then(() => writer.close());
  const outBuf = await new Response(ds.readable).arrayBuffer();
  await writePromise;
  return new Uint8Array(outBuf);
}

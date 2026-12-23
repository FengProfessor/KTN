// ============================================================================
// KTN R2 Media Storage Helpers (Binding Resolution, Streaming PUT & Cleanup)
// ============================================================================

const SAFE_R2_KEY_REGEX = /^(homeworks|forum|chat|blog|session-proofs)\//i;
const DEFAULT_MAX_UPLOAD_BYTES = 500 * 1024 * 1024;
const STREAM_THRESHOLD_BYTES = 4 * 1024 * 1024;

/**
 * Resolves the configured Cloudflare R2 bucket binding, preferring `KTN_MEDIA_R2`
 * while keeping backward compatibility with `KTN_MEDIA_BUCKET`.
 */
export function resolveR2Bucket(env) {
  return env?.KTN_MEDIA_R2 || env?.KTN_MEDIA_BUCKET || null;
}

/**
 * Deletes an uploaded chat/homework attachment object from R2 when its URL is valid.
 */
export async function deleteR2AttachmentByUrl(env, rawUrl, parseChatAttachmentUrlParts) {
  const bucket = resolveR2Bucket(env);
  if (!rawUrl || !bucket || typeof bucket.delete !== 'function') {
    return false;
  }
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
    await bucket.delete(r2Key).catch(() => null);
    return true;
  } catch {
    return false;
  }
}

/**
 * Handles signed direct R2 PUT/POST uploads, streaming payloads directly into R2
 * when `Content-Length` is known to avoid buffering up to 50 MiB in Worker memory.
 */
export async function handleR2DirectPut(request, url, env, deps) {
  const { jsonResponse, verifyR2UploadToken, getMediaSecret } = deps;
  const bucket = resolveR2Bucket(env);
  if (!bucket || typeof bucket.put !== 'function') {
    return jsonResponse(
      {
        ok: false,
        error: 'R2_NOT_ENABLED',
        message: 'R2 storage binding is not enabled on this environment.',
      },
      503
    );
  }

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
    safeKey.includes('..') ||
    safeKey.includes('\\') ||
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

  const contentType =
    String(
      payload.ct || request.headers.get('content-type') || 'application/octet-stream'
    )
      .split(';')[0]
      .trim() || 'application/octet-stream';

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
    await bucket.put(safeKey, request.body, putOptions);
    uploadedSize = declaredLen;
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

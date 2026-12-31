// ============================================================================
// KTN Lecture Library Worker (Kho bài giảng HTML theo Lộ)
// - Admin (senior + ops): Đăng tải, chỉnh sửa, thay tệp, xóa bài giảng HTML.
// - Giáo viên: Chỉ xem/trình chiếu bài giảng thuộc đúng Lộ lớp mình đang dạy
//   (kể cả lớp dạy thay đang hoạt động).
// - Bảo vệ chống tải xuống: Tệp HTML nén gzip lưu tại prefix private
//   `lecture-decks/` (không đi qua `/api/ktn/media/r2/`), mở bằng HMAC token
//   ngắn hạn 180s + kiểm tra Sec-Fetch-Dest/Referer + watermark + anti-print.
// ============================================================================

import {
  getVnDateParts,
  normalizeClassCode,
  normalizeEmail,
} from './worker-shared-utils.mjs';
import {
  resolveR2Bucket,
  hasSupabaseStorageConfig,
  putObjectToSupabaseStorage,
  getObjectFromSupabaseStorage,
  deleteSupabaseObjects,
  gzipCompressBuffer,
  maybeGunzipBuffer,
} from './r2-media-worker.mjs';

export const LECTURE_DECK_TABLE = 'ktn_lecture_decks';
export const LECTURE_DECK_DLP_ROOM_ID = 'LECTURE_DECK_CATALOG';
export const LECTURE_STORAGE_PREFIX = 'lecture-decks';
export const MAX_LECTURE_HTML_BYTES = 25 * 1024 * 1024;
export const LECTURE_LAUNCH_TOKEN_TTL_MS = 180 * 1000;
export const LECTURE_TTS_TOKEN_TTL_MS = 3 * 3600 * 1000;
const ALLOWED_TTS_LANG_SET = new Set(['zh-CN', 'zh-TW', 'vi', 'en']);

export const LECTURE_TRACKS = [
  { id: 'LO_MINI', labelVi: 'Lộ Mini', labelEn: 'Mini Track' },
  { id: 'LO_1', labelVi: 'Lộ 1', labelEn: 'Track 1' },
  { id: 'LO_2', labelVi: 'Lộ 2', labelEn: 'Track 2' },
  { id: 'LO_3', labelVi: 'Lộ 3', labelEn: 'Track 3' },
  { id: 'LO_4', labelVi: 'Lộ 4', labelEn: 'Track 4' },
  { id: 'LO_5', labelVi: 'Lộ 5', labelEn: 'Track 5' },
  { id: 'LO_6', labelVi: 'Lộ 6', labelEn: 'Track 6' },
  { id: 'LO_7', labelVi: 'Lộ 7', labelEn: 'Track 7' },
  { id: 'HSK_MINI', labelVi: 'HSK Mini', labelEn: 'HSK Mini' },
  { id: 'HSK', labelVi: 'HSK', labelEn: 'HSK' },
  { id: 'PHON_THE', labelVi: 'Phồn Thể', labelEn: 'Traditional' },
  { id: 'ONE_PER_WEEK', labelVi: '1 Buổi/Tuần', labelEn: '1x/Week' },
  { id: 'ONE_ON_ONE', labelVi: 'Kèm 1-1', labelEn: '1-on-1' },
  { id: 'VAN_HOA_TH_THCS', labelVi: 'Văn hóa TH/THCS', labelEn: 'K-9 Subjects' },
  { id: 'VAN_HOA_THPT', labelVi: 'Văn hóa THPT', labelEn: 'High School' },
  { id: 'OTHER', labelVi: 'Khác', labelEn: 'Other' },
];

export const LECTURE_TRACK_ORDER = LECTURE_TRACKS.map((t) => t.id);
export const LECTURE_TRACK_ID_SET = new Set(LECTURE_TRACK_ORDER);

const HTML_TAG_RE =
  /<(?:!doctype\s+html|html|head|body|div|section|main|article|script|style|svg|canvas|p\b|h[1-6]\b|table)/i;
const SAFE_LECTURE_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;

function normalizeViText(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Classifies a KTN class into its canonical track ID, matching
 * `classifyAdminClassTrack` and `classifyParentMeetingTrack`.
 */
export function classifyLectureTrack(cls = {}) {
  const idUpper = String(cls?.id || cls?.class_code || '').trim().toUpperCase();
  const normName = normalizeViText(cls?.name || '');

  if (idUpper.startsWith('1BT-')) return 'ONE_PER_WEEK';
  if (idUpper.startsWith('1V1-')) return 'ONE_ON_ONE';
  if (idUpper.startsWith('PHONTHE')) return 'PHON_THE';
  if (idUpper.startsWith('THPT-')) return 'VAN_HOA_THPT';
  if (
    idUpper.startsWith('CT11-') ||
    idUpper.startsWith('TH-') ||
    idUpper.startsWith('NGUVAN') ||
    idUpper.startsWith('TOAN')
  ) {
    return 'VAN_HOA_TH_THCS';
  }
  if (idUpper.startsWith('LOMINI')) return 'LO_MINI';
  if (idUpper === 'LO1' || idUpper.startsWith('LO1-')) return 'LO_1';
  if (idUpper.startsWith('LO2-')) {
    return normName.startsWith('lo 3') ? 'LO_3' : 'LO_2';
  }
  if (idUpper.startsWith('LO3-')) return 'LO_3';
  if (idUpper.startsWith('LO4-')) {
    return normName.startsWith('lo 5') ? 'LO_5' : 'LO_4';
  }
  if (idUpper.startsWith('LO5-')) {
    return normName.startsWith('lo 6') ? 'LO_6' : 'LO_5';
  }
  if (idUpper.startsWith('LO6-')) return 'LO_6';
  if (idUpper.startsWith('LO7-')) {
    return normName.includes('hsk') ? 'HSK' : 'LO_7';
  }
  if (
    idUpper.startsWith('HSKMINI-') ||
    idUpper === 'HSK-4-MINI' ||
    idUpper === 'HSK-N22' ||
    idUpper === 'HSK1' ||
    (idUpper.startsWith('HSK') && normName.includes('mini'))
  ) {
    return 'HSK_MINI';
  }
  if (
    idUpper.startsWith('HSK') ||
    idUpper.startsWith('CTKTN_ HSK') ||
    idUpper.startsWith('CTKTN HSK')
  ) {
    return 'HSK';
  }
  return 'OTHER';
}

/**
 * Resolves all lecture tracks accessible for a class.
 * For `1BT-*` (1 buổi/tuần) and `1V1-*` (Kèm 1-1), also grants any explicit
 * curriculum track referenced in class code or name (e.g. `1BT-N01` named
 * `"CTKTN LỘ 5 ..."` grants both `ONE_PER_WEEK` and `LO_5`).
 */
export function resolveLectureTracksForClass(cls = {}) {
  const primary = classifyLectureTrack(cls);
  const out = new Set([primary]);

  if (primary === 'ONE_PER_WEEK' || primary === 'ONE_ON_ONE') {
    const combined = normalizeViText(`${cls?.id || cls?.class_code || ''} ${cls?.name || ''}`);
    if (/\blo\s*mini\b|\blomini\b/.test(combined)) {
      out.add('LO_MINI');
    }
    const loMatches = combined.match(/\blo\s*([1-7])\b/g) || [];
    for (const m of loMatches) {
      const digit = m.replace(/[^1-7]/g, '');
      if (digit) out.add(`LO_${digit}`);
    }
    if (/\bhsk[\s\d-]*mini\b/.test(combined)) {
      out.add('HSK_MINI');
    } else if (/\bhsk\b/.test(combined)) {
      out.add('HSK');
    }
    if (/\bphon\s*the\b|\bphonthe\b/.test(combined)) {
      out.add('PHON_THE');
    }
  }

  return Array.from(out).sort(
    (a, b) => LECTURE_TRACK_ORDER.indexOf(a) - LECTURE_TRACK_ORDER.indexOf(b)
  );
}

function sortTrackIds(ids) {
  return Array.from(new Set(ids.filter((id) => LECTURE_TRACK_ID_SET.has(id)))).sort(
    (a, b) => LECTURE_TRACK_ORDER.indexOf(a) - LECTURE_TRACK_ORDER.indexOf(b)
  );
}

function isMissingTableResponse(res) {
  if (!res || res.ok) return false;
  const status = Number(res.status || 0);
  const msg = `${res.error || ''} ${res.message || ''} ${
    typeof res.data === 'string' ? res.data : JSON.stringify(res.data || '')
  }`;
  return (
    status === 404 ||
    /42P01|PGRST205|relation\s+.*does not exist|could not find the table/i.test(msg)
  );
}

function isTableDown(env, deps, tableName = LECTURE_DECK_TABLE) {
  return typeof deps?.isSupabaseTableUnavailable === 'function'
    ? deps.isSupabaseTableUnavailable(env, tableName)
    : false;
}

function markTableDown(env, deps, tableName = LECTURE_DECK_TABLE) {
  if (typeof deps?.markSupabaseTableUnavailable === 'function') {
    deps.markSupabaseTableUnavailable(env, tableName);
  }
}

function sanitizeFileName(rawName, fallback = 'lecture.html') {
  const base = String(rawName || '')
    .split(/[\\/]/)
    .pop()
    .trim()
    .replace(/[\r\n\0"<>|:*?]/g, '_');
  if (!base) return fallback;
  return base.slice(0, 180);
}

function parseOptionalLessonNumber(raw) {
  if (raw === undefined) return { ok: true, provided: false, value: null };
  if (raw === null || String(raw).trim() === '') {
    return { ok: true, provided: true, value: null };
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 500) {
    return {
      ok: false,
      provided: true,
      value: null,
      message: 'Số buổi học phải là số nguyên từ 1 đến 500.',
    };
  }
  return { ok: true, provided: true, value: n };
}

function isValidLectureId(rawId) {
  return SAFE_LECTURE_ID_RE.test(String(rawId || '').trim());
}

function generateLectureId() {
  const ts = Date.now().toString(36);
  const randBytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randBytes);
  } else {
    for (let i = 0; i < randBytes.length; i += 1) {
      randBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const randHex = Array.from(randBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `lec_${ts}_${randHex}`;
}

async function computeSha256Hex(u8Bytes) {
  const buf = await crypto.subtle.digest('SHA-256', u8Bytes);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function base64ToUint8Array(rawB64) {
  const clean = String(rawB64 || '').replace(/\s+/g, '');
  if (!clean) return new Uint8Array(0);
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function hasGzipMagic(u8) {
  return u8 && u8.byteLength >= 2 && u8[0] === 0x1f && u8[1] === 0x8b;
}

/**
 * Normalizes a raw HTML or gzipped HTML buffer, validates it is non-empty UTF-8 HTML,
 * computes SHA-256, and returns gzipped bytes for private storage.
 */
export async function decodeAndValidateHtmlPayload(rawBytes) {
  const input =
    rawBytes instanceof Uint8Array
      ? rawBytes
      : rawBytes instanceof ArrayBuffer
        ? new Uint8Array(rawBytes)
        : new Uint8Array(rawBytes || 0);

  if (input.byteLength <= 0) {
    return {
      ok: false,
      status: 400,
      error: 'EMPTY_HTML_FILE',
      message: 'Tệp bài giảng đang trống. Vui lòng chọn tệp .html hợp lệ.',
    };
  }
  if (input.byteLength > MAX_LECTURE_HTML_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'FILE_SIZE_LIMIT_EXCEEDED',
      message: 'Dung lượng tệp vượt quá giới hạn 25 MB.',
    };
  }

  let plainBytes = input;
  if (hasGzipMagic(input)) {
    try {
      plainBytes = await maybeGunzipBuffer(input, 'lecture.html');
    } catch {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_GZIP_PAYLOAD',
        message: 'Không thể giải nén tệp bài giảng. Vui lòng tải lại tệp .html gốc.',
      };
    }
  }

  if (plainBytes.byteLength <= 0) {
    return {
      ok: false,
      status: 400,
      error: 'EMPTY_HTML_FILE',
      message: 'Nội dung tệp bài giảng trống.',
    };
  }
  if (plainBytes.byteLength > MAX_LECTURE_HTML_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'FILE_SIZE_LIMIT_EXCEEDED',
      message: 'Dung lượng nội dung bài giảng vượt quá giới hạn 25 MB.',
    };
  }

  const headLimit = Math.min(1024, plainBytes.byteLength);
  for (let i = 0; i < headLimit; i += 1) {
    if (plainBytes[i] === 0) {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_HTML_FILE',
        message: 'Tệp không phải định dạng HTML hợp lệ.',
      };
    }
  }

  const decodedText = new TextDecoder('utf-8', { fatal: false }).decode(plainBytes);
  if (!decodedText.trim() || !HTML_TAG_RE.test(decodedText)) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_HTML_FILE',
      message: 'Tệp tải lên không chứa nội dung bài giảng HTML hợp lệ.',
    };
  }

  const sha256 = await computeSha256Hex(plainBytes);
  const gzipped = await gzipCompressBuffer(plainBytes);

  return {
    ok: true,
    plainSize: plainBytes.byteLength,
    gzippedBytes: gzipped,
    sha256,
  };
}

function safeJsonForInlineScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Injects anti-download, anti-print, watermark overlay, and safe in-memory
 * localStorage/sessionStorage shims (for opaque-origin sandbox iframes).
 */
export function injectProtectedLectureHtml(
  rawHtml,
  {
    primaryWatermark = 'KHỔNG TỬ NHÍ',
    secondaryWatermark = 'BẢN QUYỀN NỘI BỘ',
    ttsToken = '',
  } = {}
) {
  const safePayload = safeJsonForInlineScript({
    primary: String(primaryWatermark || 'KHỔNG TỬ NHÍ').slice(0, 120),
    secondary: String(secondaryWatermark || 'BẢN QUYỀN NỘI BỘ').slice(0, 80),
    ttsToken: String(ttsToken || ''),
  });

  const guardSnippet = `<style data-ktn-lecture-guard>
@media print { html, body, * { display: none !important; visibility: hidden !important; } }
body { -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; }
input, textarea, [contenteditable="true"], select { -webkit-user-select: text !important; user-select: text !important; }
#__ktn_wm_layer {
  position: fixed !important; inset: 0 !important; z-index: 2147483647 !important;
  pointer-events: none !important; overflow: hidden !important; opacity: 0.08 !important;
  display: grid !important; grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
  gap: 56px 24px !important; align-content: space-around !important; justify-items: center !important;
  transform: rotate(-22deg) scale(1.18) !important; transform-origin: center !important;
  font-family: system-ui, -apple-system, sans-serif !important;
}
#__ktn_wm_layer .ktn-wm-cell {
  text-align: center !important; color: #7f1d1d !important; line-height: 1.25 !important;
  white-space: nowrap !important; font-weight: 700 !important; font-size: 12px !important;
}
#__ktn_wm_layer .ktn-wm-sub {
  font-size: 10px !important; font-weight: 600 !important; opacity: 0.85 !important;
}
</style>
<script data-ktn-lecture-guard>
(function(){
  try {
    var createMemStorage = function() {
      var m = Object.create(null);
      return {
        getItem: function(k){ k = String(k); return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
        setItem: function(k, v){ m[String(k)] = String(v); },
        removeItem: function(k){ delete m[String(k)]; },
        clear: function(){ m = Object.create(null); },
        key: function(i){ var ks = Object.keys(m); return ks[i] || null; },
        get length(){ return Object.keys(m).length; }
      };
    };
    ['localStorage', 'sessionStorage'].forEach(function(name){
      try { var s = window[name]; void s.length; } catch (_) {
        try { Object.defineProperty(window, name, { configurable: true, get: (function(inst){ return function(){ return inst; }; })(createMemStorage()) }); } catch (__) {}
      }
    });
  } catch (_) {}
  try { window.print = function(){}; } catch (_) {}
  try {
    var origOpen = window.open;
    if (typeof origOpen === 'function') {
      window.open = function(rawUrl, target, features){
        var u = String(rawUrl || '').trim();
        var lower = u.toLowerCase();
        if (!u || lower.indexOf('blob:') === 0 || lower.indexOf('data:') === 0 || lower.indexOf('/api/ktn/lectures') >= 0) {
          return null;
        }
        if (lower.indexOf('https://') === 0 || lower.indexOf('http://') === 0) {
          return origOpen.call(window, u, target || '_blank', features || 'noopener,noreferrer');
        }
        return null;
      };
    }
  } catch (_) {}
  var isEditable = function(el){
    if (!el || !el.tagName) return false;
    var tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true;
  };
  document.addEventListener('contextmenu', function(e){ e.preventDefault(); }, true);
  document.addEventListener('dragstart', function(e){
    if (e.target && e.target.closest && e.target.closest('[draggable="true"]')) return;
    e.preventDefault();
  }, true);
  document.addEventListener('copy', function(e){ if (!isEditable(e.target)) e.preventDefault(); }, true);
  document.addEventListener('click', function(e){
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (a) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener('keydown', function(e){
    var key = (e.key || '').toLowerCase();
    var ctrl = e.ctrlKey || e.metaKey;
    if (key === 'f12' || (ctrl && (key === 's' || key === 'p' || key === 'u')) || (ctrl && e.shiftKey && (key === 'i' || key === 'j' || key === 'c'))) {
      e.preventDefault(); e.stopPropagation(); return false;
    }
    if (ctrl && (key === 'c' || key === 'a') && !isEditable(e.target)) {
      e.preventDefault(); e.stopPropagation(); return false;
    }
  }, true);
  var wm = ${safePayload};
  if (wm.ttsToken && typeof window.speechSynthesis === 'object' && window.speechSynthesis) {
    try {
      var synth = window.speechSynthesis;
      var origGetVoices = typeof synth.getVoices === 'function' ? synth.getVoices.bind(synth) : function(){ return []; };
      var origSpeak = typeof synth.speak === 'function' ? synth.speak.bind(synth) : function(){};
      var origCancel = typeof synth.cancel === 'function' ? synth.cancel.bind(synth) : function(){};
      var activeTtsAudio = null;
      var ktnZhVoice = {
        voiceURI: 'ktn-edge-zh-CN',
        name: 'KTN Mandarin (zh-CN)',
        lang: 'zh-CN',
        localService: false,
        default: false
      };
      var hasNativeZh = function(){
        try {
          var list = origGetVoices() || [];
          for (var i = 0; i < list.length; i++) {
            var v = list[i];
            if (!v || v.voiceURI === 'ktn-edge-zh-CN') continue;
            var lg = String(v.lang || '').toLowerCase();
            if (lg.indexOf('zh') === 0 || lg.indexOf('cmn') >= 0) return true;
          }
        } catch (_) {}
        return false;
      };
      var patchedGetVoices = function(){
        var list = [];
        try { list = (origGetVoices() || []).slice(); } catch (_) { list = []; }
        if (!hasNativeZh()) {
          list.push(ktnZhVoice);
        }
        return list;
      };
      var stopTtsAudio = function(){
        if (activeTtsAudio) {
          try { activeTtsAudio.pause(); activeTtsAudio.src = ''; } catch (_) {}
          activeTtsAudio = null;
        }
      };
      var patchedSpeak = function(utt){
        try {
          var text = String((utt && utt.text) || '').trim();
          var lg = String((utt && utt.lang) || '').toLowerCase();
          var wantsKtnVoice = Boolean(utt && utt.voice && utt.voice.voiceURI === 'ktn-edge-zh-CN');
          var isZh = wantsKtnVoice || lg.indexOf('zh') === 0 || lg.indexOf('cmn') >= 0 || /[\u4e00-\u9fff]/.test(text);
          if (text && isZh && (wantsKtnVoice || !hasNativeZh())) {
            stopTtsAudio();
            var langParam = lg.indexOf('tw') >= 0 || lg.indexOf('hant') >= 0 ? 'zh-TW' : 'zh-CN';
            var audio = new Audio('/api/ktn/lectures/tts?lang=' + encodeURIComponent(langParam) + '&text=' + encodeURIComponent(text.slice(0, 120)) + '&mt=' + encodeURIComponent(wm.ttsToken));
            var rateNum = Number(utt && utt.rate);
            if (isFinite(rateNum) && rateNum >= 0.5 && rateNum <= 2) {
              audio.playbackRate = rateNum;
            }
            activeTtsAudio = audio;
            audio.onended = function(){
              if (activeTtsAudio === audio) activeTtsAudio = null;
              if (utt && typeof utt.onend === 'function') { try { utt.onend({}); } catch (_) {} }
            };
            audio.onerror = function(){
              if (activeTtsAudio === audio) activeTtsAudio = null;
              if (utt && typeof utt.onerror === 'function') { try { utt.onerror({ error: 'network' }); } catch (_) {} }
            };
            if (utt && typeof utt.onstart === 'function') { try { utt.onstart({}); } catch (_) {} }
            var pp = audio.play();
            if (pp && typeof pp.catch === 'function') {
              pp.catch(function(){
                if (activeTtsAudio === audio) activeTtsAudio = null;
                if (utt && typeof utt.onerror === 'function') { try { utt.onerror({ error: 'not-allowed' }); } catch (_) {} }
              });
            }
            return;
          }
        } catch (_) {}
        return origSpeak(utt);
      };
      var patchedCancel = function(){
        stopTtsAudio();
        return origCancel();
      };
      var assignMethod = function(obj, key, fn){
        try { obj[key] = fn; } catch (_) {}
        if (obj[key] !== fn) {
          try { Object.defineProperty(obj, key, { configurable: true, writable: true, value: fn }); } catch (_) {}
        }
      };
      assignMethod(synth, 'getVoices', patchedGetVoices);
      assignMethod(synth, 'speak', patchedSpeak);
      assignMethod(synth, 'cancel', patchedCancel);
    } catch (_) {}
  }
  var ensureWm = function(){
    if (!document.body) return;
    if (document.getElementById('__ktn_wm_layer')) return;
    var layer = document.createElement('div');
    layer.id = '__ktn_wm_layer';
    layer.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 12; i++) {
      var cell = document.createElement('div');
      cell.className = 'ktn-wm-cell';
      var l1 = document.createElement('div');
      l1.textContent = wm.primary;
      var l2 = document.createElement('div');
      l2.className = 'ktn-wm-sub';
      l2.textContent = wm.secondary;
      cell.appendChild(l1);
      cell.appendChild(l2);
      layer.appendChild(cell);
    }
    document.body.appendChild(layer);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureWm, { once: true });
  } else {
    ensureWm();
  }
  try {
    var obs = new MutationObserver(function(){ ensureWm(); });
    var startObs = function(){
      if (document.body) {
        ensureWm();
        obs.observe(document.body, { childList: true });
      }
    };
    if (document.body) startObs();
    else document.addEventListener('DOMContentLoaded', startObs, { once: true });
  } catch (_) {}
})();
</script>`;

  const html = String(rawHtml || '');
  const headOpenMatch = html.match(/<head(?:\s[^>]*)?>/i);
  if (headOpenMatch && typeof headOpenMatch.index === 'number') {
    const insertAt = headOpenMatch.index + headOpenMatch[0].length;
    return `${html.slice(0, insertAt)}\n${guardSnippet}\n${html.slice(insertAt)}`;
  }
  const htmlOpenMatch = html.match(/<html(?:\s[^>]*)?>/i);
  if (htmlOpenMatch && typeof htmlOpenMatch.index === 'number') {
    const insertAt = htmlOpenMatch.index + htmlOpenMatch[0].length;
    return `${html.slice(0, insertAt)}\n<head>${guardSnippet}</head>\n${html.slice(insertAt)}`;
  }
  return `${guardSnippet}\n${html}`;
}

function normalizeLectureRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const trackId = String(raw.track_id || raw.trackId || '').trim().toUpperCase();
  if (!id || !trackId) return null;
  const lessonNumRaw = raw.lesson_number ?? raw.lessonNumber;
  const lessonNum =
    lessonNumRaw !== null && lessonNumRaw !== undefined && lessonNumRaw !== '' && Number.isInteger(Number(lessonNumRaw))
      ? Number(lessonNumRaw)
      : null;
  return {
    id,
    track_id: trackId,
    title: String(raw.title || '').trim(),
    lesson_number: lessonNum,
    description: String(raw.description || '').trim(),
    file_name: sanitizeFileName(raw.file_name || raw.fileName || 'lecture.html'),
    file_size: Math.max(0, Number(raw.file_size ?? raw.fileSize ?? 0) || 0),
    storage_key: String(raw.storage_key || raw.storageKey || '').trim(),
    storage_backend: raw.storage_backend === 'r2' || raw.storageBackend === 'r2' ? 'r2' : 'supabase',
    content_sha256: String(raw.content_sha256 || raw.contentSha256 || '').trim(),
    sort_order: Number(raw.sort_order ?? raw.sortOrder ?? 0) || 0,
    active: raw.active !== false,
    uploaded_by_email: String(raw.uploaded_by_email || raw.uploadedByEmail || '').trim(),
    uploaded_by_name: String(raw.uploaded_by_name || raw.uploadedByName || '').trim(),
    uploaded_by_tier: String(raw.uploaded_by_tier || raw.uploadedByTier || 'senior').trim(),
    updated_by_email: String(raw.updated_by_email || raw.updatedByEmail || '').trim(),
    updated_by_name: String(raw.updated_by_name || raw.updatedByName || '').trim(),
    created_at: raw.created_at || raw.createdAt || new Date().toISOString(),
    updated_at: raw.updated_at || raw.updatedAt || raw.created_at || new Date().toISOString(),
  };
}

/**
 * Strips all internal storage details (`storage_key`, `storage_backend`, `content_sha256`)
 * before sending any lecture record to the browser.
 */
export function sanitizePublicLectureRow(row, { includeAdminMeta = false } = {}) {
  const rec = normalizeLectureRecord(row);
  if (!rec) return null;
  const out = {
    id: rec.id,
    trackId: rec.track_id,
    title: rec.title,
    lessonNumber: rec.lesson_number,
    description: rec.description,
    fileName: rec.file_name,
    fileSize: rec.file_size,
    sortOrder: rec.sort_order,
    active: rec.active,
    createdAt: rec.created_at,
    updatedAt: rec.updated_at,
  };
  if (includeAdminMeta) {
    out.uploadedByEmail = rec.uploaded_by_email;
    out.uploadedByName = rec.uploaded_by_name;
    out.uploadedByTier = rec.uploaded_by_tier;
    out.updatedByEmail = rec.updated_by_email;
    out.updatedByName = rec.updated_by_name;
  }
  return out;
}

function sortLectureRecords(rows) {
  return [...rows].sort((a, b) => {
    const tDiff = LECTURE_TRACK_ORDER.indexOf(a.track_id) - LECTURE_TRACK_ORDER.indexOf(b.track_id);
    if (tDiff !== 0) return tDiff;
    const aHasL = a.lesson_number !== null && a.lesson_number !== undefined;
    const bHasL = b.lesson_number !== null && b.lesson_number !== undefined;
    if (aHasL && bHasL && a.lesson_number !== b.lesson_number) {
      return a.lesson_number - b.lesson_number;
    }
    if (aHasL !== bHasL) return aHasL ? -1 : 1;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });
}

async function listAllLecturesFromStore(env, deps) {
  if (!isTableDown(env, deps)) {
    const res = await deps
      .supabaseRequest(
        env,
        `${LECTURE_DECK_TABLE}?active=eq.true&select=*&order=lesson_number.asc.nullslast,sort_order.asc,created_at.desc&limit=1000`
      )
      .catch(() => ({ ok: false, status: 500, data: [] }));
    if (res && res.ok && Array.isArray(res.data)) {
      return sortLectureRecords(res.data.map(normalizeLectureRecord).filter(Boolean));
    }
    if (isMissingTableResponse(res)) {
      markTableDown(env, deps);
    }
  }

  const fbRes = await deps
    .supabaseRequest(
      env,
      `ktn_dlp_alerts?room_id=eq.${LECTURE_DECK_DLP_ROOM_ID}&id=like.${encodeURIComponent('LEC_*')}&select=id,blocked_content,created_at&limit=1000`
    )
    .catch(() => ({ ok: false, data: [] }));
  const items = [];
  if (fbRes?.ok && Array.isArray(fbRes.data)) {
    for (const row of fbRes.data) {
      try {
        const parsed = normalizeLectureRecord(JSON.parse(row.blocked_content || '{}'));
        if (parsed && parsed.active !== false) items.push(parsed);
      } catch {
        // ignore malformed fallback row
      }
    }
  }
  return sortLectureRecords(items);
}

async function getLectureByIdFromStore(env, deps, lectureId) {
  if (!isValidLectureId(lectureId)) return null;
  if (!isTableDown(env, deps)) {
    const res = await deps
      .supabaseRequest(
        env,
        `${LECTURE_DECK_TABLE}?id=eq.${encodeURIComponent(lectureId)}&select=*&limit=1`
      )
      .catch(() => ({ ok: false, status: 500, data: [] }));
    if (res && res.ok && Array.isArray(res.data)) {
      return res.data[0] ? normalizeLectureRecord(res.data[0]) : null;
    }
    if (isMissingTableResponse(res)) {
      markTableDown(env, deps);
    }
  }

  const fbRes = await deps
    .supabaseRequest(
      env,
      `ktn_dlp_alerts?room_id=eq.${LECTURE_DECK_DLP_ROOM_ID}&id=eq.${encodeURIComponent(`LEC_${lectureId}`)}&select=id,blocked_content&limit=1`
    )
    .catch(() => ({ ok: false, data: [] }));
  const row = fbRes?.ok && Array.isArray(fbRes.data) ? fbRes.data[0] : null;
  if (!row?.blocked_content) return null;
  try {
    return normalizeLectureRecord(JSON.parse(row.blocked_content));
  } catch {
    return null;
  }
}

async function saveLectureToStore(env, deps, record, { isUpdate = false } = {}) {
  const clean = normalizeLectureRecord(record);
  if (!clean) {
    return { ok: false, error: 'INVALID_LECTURE_RECORD' };
  }

  if (!isTableDown(env, deps)) {
    const res = isUpdate
      ? await deps
          .supabaseRequest(
            env,
            `${LECTURE_DECK_TABLE}?id=eq.${encodeURIComponent(clean.id)}`,
            {
              method: 'PATCH',
              body: clean,
            }
          )
          .catch(() => ({ ok: false, status: 500 }))
      : await deps
          .supabaseRequest(env, LECTURE_DECK_TABLE, {
            method: 'POST',
            body: clean,
            prefer: 'return=representation',
          })
          .catch(() => ({ ok: false, status: 500 }));
    if (res && res.ok) {
      return { ok: true, record: clean, backend: 'table' };
    }
    if (isMissingTableResponse(res)) {
      markTableDown(env, deps);
    } else {
      return { ok: false, error: res?.error || 'DB_WRITE_FAILED', status: res?.status || 500 };
    }
  }

  const fbRes = await deps
    .supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        id: `LEC_${clean.id}`,
        room_id: LECTURE_DECK_DLP_ROOM_ID,
        sender_email: normalizeEmail(clean.updated_by_email || clean.uploaded_by_email) || 'system@khongtunhi.com',
        sender_name: clean.track_id.slice(0, 120),
        sender_role: 'system',
        blocked_content: JSON.stringify(clean),
        reason: `LECTURE_${clean.track_id}`,
        resolved: true,
        created_at: clean.updated_at || new Date().toISOString(),
      },
    })
    .catch(() => ({ ok: false, status: 500 }));

  if (fbRes && fbRes.ok) {
    return { ok: true, record: clean, backend: 'dlp_fallback' };
  }
  return { ok: false, error: fbRes?.error || 'DB_WRITE_FAILED', status: fbRes?.status || 500 };
}

async function deleteLectureFromStore(env, deps, lectureId) {
  if (!isTableDown(env, deps)) {
    const res = await deps
      .supabaseRequest(
        env,
        `${LECTURE_DECK_TABLE}?id=eq.${encodeURIComponent(lectureId)}`,
        { method: 'DELETE' }
      )
      .catch(() => ({ ok: false, status: 500 }));
    if (res && res.ok) {
      return { ok: true, backend: 'table' };
    }
    if (isMissingTableResponse(res)) {
      markTableDown(env, deps);
    } else {
      return { ok: false, error: res?.error || 'DB_DELETE_FAILED', status: res?.status || 500 };
    }
  }

  const fbRes = await deps
    .supabaseRequest(
      env,
      `ktn_dlp_alerts?room_id=eq.${LECTURE_DECK_DLP_ROOM_ID}&id=eq.${encodeURIComponent(`LEC_${lectureId}`)}`,
      { method: 'DELETE' }
    )
    .catch(() => ({ ok: false, status: 500 }));
  return fbRes && fbRes.ok
    ? { ok: true, backend: 'dlp_fallback' }
    : { ok: false, error: fbRes?.error || 'DB_DELETE_FAILED', status: fbRes?.status || 500 };
}

async function putLectureBinary(env, storageKey, gzippedBytes) {
  const bucket = resolveR2Bucket(env);
  if (bucket && typeof bucket.put === 'function') {
    await bucket.put(storageKey, gzippedBytes, {
      httpMetadata: { contentType: 'application/octet-stream' },
    });
    return { ok: true, backend: 'r2' };
  }
  if (hasSupabaseStorageConfig(env)) {
    const putRes = await putObjectToSupabaseStorage(
      env,
      storageKey,
      gzippedBytes,
      'application/octet-stream'
    );
    if (putRes && putRes.ok) {
      return { ok: true, backend: 'supabase' };
    }
    return {
      ok: false,
      status: putRes?.status === 413 ? 413 : 502,
      error: 'STORAGE_UPLOAD_FAILED',
      message: 'Không thể lưu tệp bài giảng lên kho lưu trữ. Vui lòng thử lại.',
    };
  }
  return {
    ok: false,
    status: 503,
    error: 'STORAGE_NOT_CONFIGURED',
    message: 'Kho lưu trữ bài giảng chưa được cấu hình trên môi trường này.',
  };
}

async function getLectureBinary(env, storageKey, preferredBackend) {
  const bucket = resolveR2Bucket(env);
  if ((preferredBackend === 'r2' || !hasSupabaseStorageConfig(env)) && bucket && typeof bucket.get === 'function') {
    const obj = await bucket.get(storageKey).catch(() => null);
    if (obj) {
      const ab = await obj.arrayBuffer();
      return new Uint8Array(ab);
    }
  }
  if (hasSupabaseStorageConfig(env)) {
    const res = await getObjectFromSupabaseStorage(env, storageKey);
    if (res && res.ok) {
      const ab = await res.arrayBuffer();
      return new Uint8Array(ab);
    }
  }
  // Secondary check on R2 if preferredBackend was supabase but object exists in R2
  if (preferredBackend !== 'r2' && bucket && typeof bucket.get === 'function') {
    const obj = await bucket.get(storageKey).catch(() => null);
    if (obj) {
      const ab = await obj.arrayBuffer();
      return new Uint8Array(ab);
    }
  }
  return null;
}

async function deleteLectureBinary(env, storageKey, preferredBackend) {
  if (!storageKey) return;
  const bucket = resolveR2Bucket(env);
  if (preferredBackend === 'r2' && bucket && typeof bucket.delete === 'function') {
    await bucket.delete(storageKey).catch(() => null);
    return;
  }
  if (hasSupabaseStorageConfig(env)) {
    await deleteSupabaseObjects(env, [storageKey]).catch(() => 0);
  }
  if (bucket && typeof bucket.delete === 'function') {
    await bucket.delete(storageKey).catch(() => null);
  }
}

/**
 * Resolves the active classes and allowed lecture tracks for a teacher,
 * including active substitute classes. Fails closed for inactive/locked teachers.
 */
export async function resolveTeacherLectureAccess(env, teacherEmail, deps) {
  const email = normalizeEmail(teacherEmail || '');
  if (!email) return { allowedTracks: [], classes: [] };

  const tRes = await deps
    .supabaseRequest(env, `ktn_teachers?email=eq.${encodeURIComponent(email)}&select=*&limit=1`)
    .catch(() => ({ ok: false, data: [] }));
  const tRow = tRes?.ok && Array.isArray(tRes.data) ? tRes.data[0] : null;
  if (tRow && tRow.active === false) {
    return { allowedTracks: [], classes: [] };
  }

  const [assignedCodes, substituteCodes] = await Promise.all([
    typeof deps.getTeacherAssignedClassCodes === 'function'
      ? deps.getTeacherAssignedClassCodes(env, email, null, tRow).catch(() => [])
      : Promise.resolve([]),
    typeof deps.loadActiveTeacherSubstituteClassCodes === 'function'
      ? deps.loadActiveTeacherSubstituteClassCodes(env, email).catch(() => [])
      : Promise.resolve([]),
  ]);

  const classCodeSet = new Set(
    [...(Array.isArray(assignedCodes) ? assignedCodes : []), ...(Array.isArray(substituteCodes) ? substituteCodes : [])]
      .map(normalizeClassCode)
      .filter(Boolean)
  );
  const classCodes = Array.from(classCodeSet);
  if (classCodes.length === 0) {
    return { allowedTracks: [], classes: [] };
  }

  const fetchedClasses = [];
  for (let i = 0; i < classCodes.length; i += 50) {
    const chunk = classCodes.slice(i, i + 50);
    const inList = chunk.map((c) => encodeURIComponent(c)).join(',');
    const cRes = await deps
      .supabaseRequest(env, `ktn_classes?id=in.(${inList})&active=eq.true&select=id,name,active`)
      .catch(() => ({ ok: false, data: [] }));
    if (cRes?.ok && Array.isArray(cRes.data)) {
      for (const row of cRes.data) {
        if (row && row.active !== false && row.id) {
          fetchedClasses.push(row);
        }
      }
    }
  }

  const trackSet = new Set();
  const classes = fetchedClasses.map((row) => {
    const id = normalizeClassCode(row.id);
    const name = String(row.name || id).trim();
    const trackId = classifyLectureTrack({ id, name });
    const tracks = resolveLectureTracksForClass({ id, name });
    for (const tr of tracks) trackSet.add(tr);
    return { id, name, trackId, tracks };
  });

  return {
    allowedTracks: sortTrackIds(Array.from(trackSet)),
    classes,
  };
}

function isAllowedEmbedReferer(refererHeader, requestUrlObj) {
  if (!refererHeader) return false;
  try {
    const refUrl = new URL(refererHeader);
    if (refUrl.origin === requestUrlObj.origin) return true;
    const host = refUrl.hostname.toLowerCase();
    if (host === 'khongtunhi.com' || host.endsWith('.khongtunhi.com')) return true;
    if (host === 'localhost' || host === '127.0.0.1') return true;
    return false;
  } catch {
    return false;
  }
}

async function parseLectureUploadPayload(request, { requireFile = true } = {}) {
  const ct = String(request.headers.get('content-type') || '').toLowerCase();

  if (ct.includes('multipart/form-data')) {
    const form = await request.formData();
    const trackId = form.has('trackId') ? String(form.get('trackId') || '').trim().toUpperCase() : undefined;
    const title = form.has('title') ? String(form.get('title') || '').trim() : undefined;
    const description = form.has('description') ? String(form.get('description') || '').trim() : undefined;
    const lessonNumberRaw = form.has('lessonNumber') ? form.get('lessonNumber') : undefined;
    const explicitFileName = form.has('fileName') ? String(form.get('fileName') || '').trim() : '';
    const fileEntry = form.get('file');
    let rawBytes = null;
    let fileName = explicitFileName;

    if (fileEntry && typeof fileEntry === 'object' && typeof fileEntry.arrayBuffer === 'function') {
      const ab = await fileEntry.arrayBuffer();
      if (ab.byteLength > 0) {
        rawBytes = new Uint8Array(ab);
        if (!fileName && fileEntry.name) {
          fileName = String(fileEntry.name);
        }
      }
    }

    if (requireFile && (!rawBytes || rawBytes.byteLength === 0)) {
      return {
        ok: false,
        status: 400,
        error: 'MISSING_HTML_FILE',
        message: 'Vui lòng chọn tệp bài giảng .html để đăng tải.',
      };
    }

    return {
      ok: true,
      trackId,
      title,
      description,
      lessonNumberRaw,
      fileName: fileName ? sanitizeFileName(fileName) : undefined,
      rawBytes,
    };
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_BODY',
      message: 'Dữ liệu gửi lên không hợp lệ.',
    };
  }

  const trackId =
    body.trackId !== undefined ? String(body.trackId || '').trim().toUpperCase() : undefined;
  const title = body.title !== undefined ? String(body.title || '').trim() : undefined;
  const description =
    body.description !== undefined ? String(body.description || '').trim() : undefined;
  const lessonNumberRaw = body.lessonNumber;
  const fileName = body.fileName ? sanitizeFileName(body.fileName) : undefined;

  let rawBytes = null;
  if (typeof body.htmlGzipBase64 === 'string' && body.htmlGzipBase64.trim()) {
    try {
      rawBytes = base64ToUint8Array(body.htmlGzipBase64);
    } catch {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_BASE64',
        message: 'Tệp mã hóa không hợp lệ.',
      };
    }
  } else if (typeof body.htmlContent === 'string' && body.htmlContent.trim()) {
    rawBytes = new TextEncoder().encode(body.htmlContent);
  }

  if (requireFile && (!rawBytes || rawBytes.byteLength === 0)) {
    return {
      ok: false,
      status: 400,
      error: 'MISSING_HTML_FILE',
      message: 'Vui lòng chọn tệp bài giảng .html để đăng tải.',
    };
  }

  return {
    ok: true,
    trackId,
    title,
    description,
    lessonNumberRaw,
    fileName,
    rawBytes,
  };
}

function buildTrackCounts(records, allowedTrackSet = null) {
  const counts = {};
  for (const t of LECTURE_TRACK_ORDER) {
    counts[t] = 0;
  }
  for (const rec of records) {
    if (allowedTrackSet && !allowedTrackSet.has(rec.track_id)) continue;
    counts[rec.track_id] = (counts[rec.track_id] || 0) + 1;
  }
  return counts;
}

function buildViewerWatermarkLines(payload, deps) {
  const primaryParts = [
    String(payload?.c || '').trim(),
    String(payload?.u || '').trim(),
  ].filter(Boolean);
  const primaryWatermark =
    primaryParts.length > 0 ? primaryParts.join(' · ') : 'KHỔNG TỬ NHÍ · BÀI GIẢNG NỘI BỘ';
  const vn =
    typeof deps?.getVnDateTimeParts === 'function'
      ? deps.getVnDateTimeParts(Date.now())
      : getVnDateParts(Date.now());
  const hh = String(vn?.hours ?? 0).padStart(2, '0');
  const mm = String(vn?.minutes ?? 0).padStart(2, '0');
  const secondaryWatermark = `KTN BẢN QUYỀN · ${hh}:${mm}`;
  return { primaryWatermark, secondaryWatermark };
}

export async function handleLectureLibraryRequest(request, env, _ctx, deps) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = String(request.method || 'GET').toUpperCase();
  const jsonResponse = deps.jsonResponse;

  // 0. GET /api/ktn/lectures/tts?lang=zh-CN&text=...&mt=... (token-guarded MP3 TTS fallback for KTN Desktop / Electron)
  if (path === '/api/ktn/lectures/tts' && method === 'GET') {
    const mt = url.searchParams.get('mt') || '';
    const payload = await deps.verifyMediaToken(mt, deps.getMediaSecret(env));
    if (!payload || payload.k !== 'lec_tts') {
      return jsonResponse(
        {
          ok: false,
          error: 'INVALID_LECTURE_TTS_TOKEN',
          message: 'Phiên đọc mẫu không hợp lệ hoặc đã hết hạn.',
        },
        403
      );
    }

    const text = String(url.searchParams.get('text') || '').trim();
    if (!text || text.length > 120) {
      return jsonResponse(
        { ok: false, error: 'INVALID_TTS_TEXT', message: 'Nội dung đọc mẫu phải từ 1 đến 120 ký tự.' },
        400
      );
    }

    const rawLang = String(url.searchParams.get('lang') || 'zh-CN').trim();
    const lang = ALLOWED_TTS_LANG_SET.has(rawLang) ? rawLang : 'zh-CN';

    const edgeCache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
    const cacheKey = edgeCache
      ? new Request(
          `https://ktn-lecture-tts-cache.internal/v1/${encodeURIComponent(lang)}/${encodeURIComponent(text)}`,
          { method: 'GET' }
        )
      : null;

    if (edgeCache && cacheKey) {
      const cached = await edgeCache.match(cacheKey).catch(() => null);
      if (cached) {
        const cachedBuf = await cached.arrayBuffer();
        return new Response(cachedBuf, {
          status: 200,
          headers: {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'private, max-age=86400',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
    }

    const upstreamUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}`;
    const upstreamRes = await fetch(upstreamUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    }).catch(() => null);
    if (!upstreamRes || !upstreamRes.ok) {
      return jsonResponse(
        { ok: false, error: 'TTS_UPSTREAM_FAILED', message: 'Chưa phát được âm thanh mẫu lúc này.' },
        502
      );
    }

    const audioBuf = await upstreamRes.arrayBuffer();
    if (edgeCache && cacheKey) {
      const cacheResp = new Response(audioBuf.slice(0), {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'public, max-age=2592000',
          'X-Content-Type-Options': 'nosniff',
        },
      });
      const putPromise = edgeCache.put(cacheKey, cacheResp).catch(() => null);
      if (_ctx && typeof _ctx.waitUntil === 'function') {
        _ctx.waitUntil(putPromise);
      }
    }

    return new Response(audioBuf, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  // 1. GET /api/ktn/lectures/:id/view?mt=... (token-guarded, embed-only)
  const viewMatch = path.match(/^\/api\/ktn\/lectures\/([^/]+)\/view$/);
  if (viewMatch && method === 'GET') {
    const lectureId = decodeURIComponent(viewMatch[1]);
    if (!isValidLectureId(lectureId)) {
      return jsonResponse({ ok: false, error: 'INVALID_LECTURE_ID' }, 400);
    }

    const mt = url.searchParams.get('mt') || '';
    const payload = await deps.verifyMediaToken(mt, deps.getMediaSecret(env));
    if (!payload || payload.k !== 'lec_view' || payload.id !== lectureId) {
      return jsonResponse(
        {
          ok: false,
          error: 'INVALID_LECTURE_TOKEN',
          message: 'Phiên xem bài giảng không hợp lệ hoặc đã hết hạn. Vui lòng mở lại.',
        },
        403
      );
    }

    const fetchDest = String(request.headers.get('Sec-Fetch-Dest') || '').toLowerCase().trim();
    const fetchSite = String(request.headers.get('Sec-Fetch-Site') || '').toLowerCase().trim();
    if (fetchDest && fetchDest !== 'iframe') {
      return jsonResponse(
        {
          ok: false,
          error: 'LECTURE_EMBED_ONLY',
          message: 'Bài giảng chỉ được mở trực tiếp trong ứng dụng Khổng Tử Nhí.',
        },
        403
      );
    }
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site') {
      return jsonResponse(
        {
          ok: false,
          error: 'LECTURE_ORIGIN_FORBIDDEN',
          message: 'Không được phép nhúng bài giảng từ trang ngoài.',
        },
        403
      );
    }
    if (!fetchDest) {
      const referer = request.headers.get('Referer') || '';
      if (!isAllowedEmbedReferer(referer, url)) {
        return jsonResponse(
          {
            ok: false,
            error: 'LECTURE_EMBED_ONLY',
            message: 'Bài giảng chỉ được mở trực tiếp trong ứng dụng Khổng Tử Nhí.',
          },
          403
        );
      }
    }

    const lecture = await getLectureByIdFromStore(env, deps, lectureId);
    if (!lecture || lecture.active === false) {
      return jsonResponse(
        { ok: false, error: 'LECTURE_NOT_FOUND', message: 'Không tìm thấy bài giảng.' },
        404
      );
    }
    if (lecture.track_id !== String(payload.tr || '').trim().toUpperCase()) {
      return jsonResponse(
        { ok: false, error: 'LECTURE_TRACK_MISMATCH', message: 'Bài giảng đã đổi lộ trình, vui lòng mở lại.' },
        403
      );
    }

    const storedBytes = await getLectureBinary(env, lecture.storage_key, lecture.storage_backend);
    if (!storedBytes) {
      return jsonResponse(
        { ok: false, error: 'LECTURE_FILE_MISSING', message: 'Chưa tìm thấy tệp nội dung bài giảng.' },
        404
      );
    }

    let plainBytes;
    try {
      plainBytes = await maybeGunzipBuffer(storedBytes, 'lecture.html');
    } catch {
      return jsonResponse(
        { ok: false, error: 'LECTURE_FILE_CORRUPTED', message: 'Tệp bài giảng bị lỗi. Vui lòng báo quản lý đăng lại.' },
        500
      );
    }

    const rawHtml = new TextDecoder('utf-8', { fatal: false }).decode(plainBytes);
    const { primaryWatermark, secondaryWatermark } = buildViewerWatermarkLines(payload, deps);
    const ttsToken = await deps.signMediaToken(
      {
        k: 'lec_tts',
        id: lecture.id,
        u: normalizeEmail(payload.u || ''),
      },
      deps.getMediaSecret(env),
      LECTURE_TTS_TOKEN_TTL_MS
    );
    const protectedHtml = injectProtectedLectureHtml(rawHtml, {
      primaryWatermark,
      secondaryWatermark,
      ttsToken,
    });

    return new Response(protectedHtml, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
        Pragma: 'no-cache',
        'Permissions-Policy': 'microphone=(self), fullscreen=(self), autoplay=(self)',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Content-Security-Policy':
          "frame-ancestors 'self' https://khongtunhi.com https://*.khongtunhi.com http://localhost:* http://127.0.0.1:*",
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  }

  // All remaining routes require an authenticated session
  const session = await deps.extractSessionFromRequest(request, env);
  if (!session) {
    return jsonResponse(
      { ok: false, error: 'UNAUTHORIZED', message: 'Vui lòng đăng nhập để truy cập kho bài giảng.' },
      401
    );
  }

  const isAdmin = session.role === 'admin';
  const isTeacher = session.role === 'teacher';
  if (!isAdmin && !isTeacher) {
    return jsonResponse(
      {
        ok: false,
        error: 'LECTURE_ACCESS_FORBIDDEN',
        message: 'Kho bài giảng chỉ dành cho Giáo viên và Quản lý.',
      },
      403
    );
  }

  // 2. GET /api/ktn/lectures
  if (path === '/api/ktn/lectures' && method === 'GET') {
    const requestedTrack = String(url.searchParams.get('trackId') || '').trim().toUpperCase();
    const allRows = await listAllLecturesFromStore(env, deps);

    if (isAdmin) {
      const countsByTrack = buildTrackCounts(allRows, null);
      const filtered =
        requestedTrack && requestedTrack !== 'ALL'
          ? allRows.filter((r) => r.track_id === requestedTrack)
          : allRows;
      return jsonResponse({
        ok: true,
        canManage: true,
        tracks: LECTURE_TRACKS,
        allowedTracks: LECTURE_TRACK_ORDER,
        teacherClasses: [],
        countsByTrack,
        items: filtered.map((r) => sanitizePublicLectureRow(r, { includeAdminMeta: true })),
      });
    }

    const teacherAccess = await resolveTeacherLectureAccess(env, session.email, deps);
    const allowedSet = new Set(teacherAccess.allowedTracks);
    const allowedRows = allRows.filter((r) => allowedSet.has(r.track_id));
    const countsByTrack = buildTrackCounts(allowedRows, allowedSet);
    const filtered =
      requestedTrack && requestedTrack !== 'ALL'
        ? allowedRows.filter((r) => r.track_id === requestedTrack)
        : allowedRows;

    return jsonResponse({
      ok: true,
      canManage: false,
      tracks: LECTURE_TRACKS.filter((t) => allowedSet.has(t.id)),
      allowedTracks: teacherAccess.allowedTracks,
      teacherClasses: teacherAccess.classes,
      countsByTrack,
      items: filtered.map((r) => sanitizePublicLectureRow(r, { includeAdminMeta: false })),
    });
  }

  // 3. POST /api/ktn/lectures/:id/launch
  const launchMatch = path.match(/^\/api\/ktn\/lectures\/([^/]+)\/launch$/);
  if (launchMatch && method === 'POST') {
    const lectureId = decodeURIComponent(launchMatch[1]);
    if (!isValidLectureId(lectureId)) {
      return jsonResponse({ ok: false, error: 'INVALID_LECTURE_ID' }, 400);
    }

    const lecture = await getLectureByIdFromStore(env, deps, lectureId);
    if (!lecture || lecture.active === false) {
      return jsonResponse(
        { ok: false, error: 'LECTURE_NOT_FOUND', message: 'Không tìm thấy bài giảng.' },
        404
      );
    }

    if (!isAdmin) {
      const teacherAccess = await resolveTeacherLectureAccess(env, session.email, deps);
      if (!teacherAccess.allowedTracks.includes(lecture.track_id)) {
        return jsonResponse(
          {
            ok: false,
            error: 'LECTURE_TRACK_FORBIDDEN',
            message: 'Bài giảng này không thuộc lộ lớp bạn đang phụ trách.',
          },
          403
        );
      }
    }

    const mt = await deps.signMediaToken(
      {
        k: 'lec_view',
        id: lecture.id,
        tr: lecture.track_id,
        u: normalizeEmail(session.email || ''),
        r: session.role,
        c: String(session.code || '').trim(),
        n: String(session.name || '').trim(),
      },
      deps.getMediaSecret(env),
      LECTURE_LAUNCH_TOKEN_TTL_MS
    );

    const launchUrl = `/api/ktn/lectures/${encodeURIComponent(lecture.id)}/view?mt=${encodeURIComponent(mt)}`;
    return jsonResponse({
      ok: true,
      launchUrl,
      expiresInSec: Math.round(LECTURE_LAUNCH_TOKEN_TTL_MS / 1000),
      lecture: sanitizePublicLectureRow(lecture, { includeAdminMeta: isAdmin }),
    });
  }

  // 4. Write routes (POST / PATCH / DELETE) — BOTH Senior & Ops Admin allowed
  if (!isAdmin) {
    return jsonResponse(
      {
        ok: false,
        error: 'LECTURE_ADMIN_ONLY',
        message: 'Chỉ Quản lý mới có quyền đăng tải, sửa hoặc xóa bài giảng.',
      },
      403
    );
  }

  // 4a. POST /api/ktn/lectures
  if (path === '/api/ktn/lectures' && method === 'POST') {
    const parsed = await parseLectureUploadPayload(request, { requireFile: true });
    if (!parsed.ok) {
      return jsonResponse({ ok: false, error: parsed.error, message: parsed.message }, parsed.status);
    }
    if (!parsed.trackId || !LECTURE_TRACK_ID_SET.has(parsed.trackId)) {
      return jsonResponse(
        { ok: false, error: 'INVALID_TRACK_ID', message: 'Vui lòng chọn lộ bài giảng hợp lệ.' },
        400
      );
    }
    if (!parsed.title) {
      return jsonResponse(
        { ok: false, error: 'MISSING_TITLE', message: 'Vui lòng nhập tiêu đề bài giảng.' },
        400
      );
    }
    const lessonCheck = parseOptionalLessonNumber(parsed.lessonNumberRaw);
    if (!lessonCheck.ok) {
      return jsonResponse(
        { ok: false, error: 'INVALID_LESSON_NUMBER', message: lessonCheck.message },
        400
      );
    }

    const htmlCheck = await decodeAndValidateHtmlPayload(parsed.rawBytes);
    if (!htmlCheck.ok) {
      return jsonResponse(
        { ok: false, error: htmlCheck.error, message: htmlCheck.message },
        htmlCheck.status
      );
    }

    const lectureId = generateLectureId();
    const storageKey = `${LECTURE_STORAGE_PREFIX}/${parsed.trackId}/${lectureId}.html.gz`;
    const putRes = await putLectureBinary(env, storageKey, htmlCheck.gzippedBytes);
    if (!putRes.ok) {
      return jsonResponse(
        { ok: false, error: putRes.error, message: putRes.message },
        putRes.status
      );
    }

    const nowIso = new Date().toISOString();
    const actorEmail = normalizeEmail(session.email || '');
    const actorName = String(session.name || actorEmail).trim();
    const actorTier = session.adminTier === 'ops' ? 'ops' : 'senior';

    const record = {
      id: lectureId,
      track_id: parsed.trackId,
      title: parsed.title.slice(0, 200),
      lesson_number: lessonCheck.value,
      description: String(parsed.description || '').slice(0, 1000),
      file_name: sanitizeFileName(parsed.fileName || 'lecture.html'),
      file_size: htmlCheck.plainSize,
      storage_key: storageKey,
      storage_backend: putRes.backend,
      content_sha256: htmlCheck.sha256,
      sort_order: 0,
      active: true,
      uploaded_by_email: actorEmail,
      uploaded_by_name: actorName,
      uploaded_by_tier: actorTier,
      updated_by_email: actorEmail,
      updated_by_name: actorName,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const saveRes = await saveLectureToStore(env, deps, record, { isUpdate: false });
    if (!saveRes.ok) {
      await deleteLectureBinary(env, storageKey, putRes.backend);
      return jsonResponse(
        { ok: false, error: saveRes.error, message: 'Không thể lưu thông tin bài giảng. Vui lòng thử lại.' },
        500
      );
    }

    if (typeof deps.recordAdminAuditLog === 'function') {
      await deps
        .recordAdminAuditLog(env, {
          action: 'LECTURE_DECK_CREATED',
          actorEmail,
          actorName,
          targetId: lectureId,
          details: { trackId: record.track_id, title: record.title, lessonNumber: record.lesson_number },
        })
        .catch(() => null);
    }

    return jsonResponse(
      {
        ok: true,
        lecture: sanitizePublicLectureRow(record, { includeAdminMeta: true }),
      },
      201
    );
  }

  // 4b. PATCH /api/ktn/lectures/:id & DELETE /api/ktn/lectures/:id
  const itemMatch = path.match(/^\/api\/ktn\/lectures\/([^/]+)$/);
  if (itemMatch && method === 'PATCH') {
    const lectureId = decodeURIComponent(itemMatch[1]);
    if (!isValidLectureId(lectureId)) {
      return jsonResponse({ ok: false, error: 'INVALID_LECTURE_ID' }, 400);
    }

    const existing = await getLectureByIdFromStore(env, deps, lectureId);
    if (!existing || existing.active === false) {
      return jsonResponse(
        { ok: false, error: 'LECTURE_NOT_FOUND', message: 'Không tìm thấy bài giảng.' },
        404
      );
    }

    const parsed = await parseLectureUploadPayload(request, { requireFile: false });
    if (!parsed.ok) {
      return jsonResponse({ ok: false, error: parsed.error, message: parsed.message }, parsed.status);
    }

    const nextTrackId = parsed.trackId !== undefined ? parsed.trackId : existing.track_id;
    if (!nextTrackId || !LECTURE_TRACK_ID_SET.has(nextTrackId)) {
      return jsonResponse(
        { ok: false, error: 'INVALID_TRACK_ID', message: 'Lộ bài giảng không hợp lệ.' },
        400
      );
    }

    const nextTitle = parsed.title !== undefined ? parsed.title : existing.title;
    if (!nextTitle) {
      return jsonResponse(
        { ok: false, error: 'MISSING_TITLE', message: 'Tiêu đề bài giảng không được để trống.' },
        400
      );
    }

    const lessonCheck = parseOptionalLessonNumber(parsed.lessonNumberRaw);
    if (!lessonCheck.ok) {
      return jsonResponse(
        { ok: false, error: 'INVALID_LESSON_NUMBER', message: lessonCheck.message },
        400
      );
    }
    const nextLessonNumber = lessonCheck.provided ? lessonCheck.value : existing.lesson_number;
    const nextDescription =
      parsed.description !== undefined ? parsed.description : existing.description;

    let newStorageKey = existing.storage_key;
    let newStorageBackend = existing.storage_backend;
    let newFileName = existing.file_name;
    let newFileSize = existing.file_size;
    let newSha256 = existing.content_sha256;
    let uploadedNewKey = '';
    let uploadedNewBackend = '';

    if (parsed.rawBytes && parsed.rawBytes.byteLength > 0) {
      const htmlCheck = await decodeAndValidateHtmlPayload(parsed.rawBytes);
      if (!htmlCheck.ok) {
        return jsonResponse(
          { ok: false, error: htmlCheck.error, message: htmlCheck.message },
          htmlCheck.status
        );
      }
      uploadedNewKey = `${LECTURE_STORAGE_PREFIX}/${nextTrackId}/${lectureId}_v${Date.now()}.html.gz`;
      const putRes = await putLectureBinary(env, uploadedNewKey, htmlCheck.gzippedBytes);
      if (!putRes.ok) {
        return jsonResponse(
          { ok: false, error: putRes.error, message: putRes.message },
          putRes.status
        );
      }
      uploadedNewBackend = putRes.backend;
      newStorageKey = uploadedNewKey;
      newStorageBackend = putRes.backend;
      newFileName = sanitizeFileName(parsed.fileName || existing.file_name || 'lecture.html');
      newFileSize = htmlCheck.plainSize;
      newSha256 = htmlCheck.sha256;
    }

    const actorEmail = normalizeEmail(session.email || '');
    const actorName = String(session.name || actorEmail).trim();
    const updatedRecord = {
      ...existing,
      track_id: nextTrackId,
      title: nextTitle.slice(0, 200),
      lesson_number: nextLessonNumber,
      description: String(nextDescription || '').slice(0, 1000),
      file_name: newFileName,
      file_size: newFileSize,
      storage_key: newStorageKey,
      storage_backend: newStorageBackend,
      content_sha256: newSha256,
      updated_by_email: actorEmail,
      updated_by_name: actorName,
      updated_at: new Date().toISOString(),
    };

    const saveRes = await saveLectureToStore(env, deps, updatedRecord, { isUpdate: true });
    if (!saveRes.ok) {
      if (uploadedNewKey) {
        await deleteLectureBinary(env, uploadedNewKey, uploadedNewBackend);
      }
      return jsonResponse(
        { ok: false, error: saveRes.error, message: 'Không thể cập nhật bài giảng. Vui lòng thử lại.' },
        500
      );
    }

    if (uploadedNewKey && existing.storage_key && existing.storage_key !== uploadedNewKey) {
      await deleteLectureBinary(env, existing.storage_key, existing.storage_backend);
    }

    if (typeof deps.recordAdminAuditLog === 'function') {
      await deps
        .recordAdminAuditLog(env, {
          action: 'LECTURE_DECK_UPDATED',
          actorEmail,
          actorName,
          targetId: lectureId,
          details: {
            trackId: updatedRecord.track_id,
            title: updatedRecord.title,
            replacedFile: Boolean(uploadedNewKey),
          },
        })
        .catch(() => null);
    }

    return jsonResponse({
      ok: true,
      lecture: sanitizePublicLectureRow(updatedRecord, { includeAdminMeta: true }),
    });
  }

  if (itemMatch && method === 'DELETE') {
    const lectureId = decodeURIComponent(itemMatch[1]);
    if (!isValidLectureId(lectureId)) {
      return jsonResponse({ ok: false, error: 'INVALID_LECTURE_ID' }, 400);
    }

    const existing = await getLectureByIdFromStore(env, deps, lectureId);
    if (!existing || existing.active === false) {
      return jsonResponse(
        { ok: false, error: 'LECTURE_NOT_FOUND', message: 'Không tìm thấy bài giảng.' },
        404
      );
    }

    const delRes = await deleteLectureFromStore(env, deps, lectureId);
    if (!delRes.ok) {
      return jsonResponse(
        { ok: false, error: delRes.error, message: 'Không thể xóa bài giảng. Vui lòng thử lại.' },
        500
      );
    }

    await deleteLectureBinary(env, existing.storage_key, existing.storage_backend);

    if (typeof deps.recordAdminAuditLog === 'function') {
      await deps
        .recordAdminAuditLog(env, {
          action: 'LECTURE_DECK_DELETED',
          actorEmail: normalizeEmail(session.email || ''),
          actorName: String(session.name || session.email || '').trim(),
          targetId: lectureId,
          details: { trackId: existing.track_id, title: existing.title },
        })
        .catch(() => null);
    }

    return jsonResponse({ ok: true, deleted: true, id: lectureId });
  }

  return jsonResponse({ ok: false, error: 'NOT_FOUND' }, 404);
}

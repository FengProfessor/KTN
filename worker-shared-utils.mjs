export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function normalizeEmail(raw) {
  return String(raw || '').trim().toLowerCase();
}

export function normalizeClassCode(raw) {
  return String(raw || '').trim().toUpperCase();
}

export function constantTimeEqual(left, right) {
  if (
    typeof left !== 'string' ||
    typeof right !== 'string' ||
    !left.length ||
    left.length !== right.length
  ) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

export function normalizeVnPhone(raw, { strictZeroPrefix = false } = {}) {
  const emptyVal = strictZeroPrefix ? '' : undefined;
  if (raw === null || raw === undefined) return emptyVal;
  if (strictZeroPrefix && typeof raw !== 'string') return '';
  const trimmed = String(raw).trim().slice(0, 32);
  if (!trimmed || /[^0-9+\s().-]/.test(trimmed)) return emptyVal;
  const cleaned = trimmed.replace(/[\s().-]/g, '');
  if (!cleaned) return emptyVal;
  const plusIdx = cleaned.indexOf('+');
  if (plusIdx > 0 || (plusIdx === 0 && cleaned.indexOf('+', 1) !== -1)) {
    return emptyVal;
  }

  if (strictZeroPrefix) {
    let digits = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
    if (digits.startsWith('840') && digits.length >= 12) digits = '0' + digits.slice(3);
    else if (digits.startsWith('84') && digits.length >= 11) digits = '0' + digits.slice(2);
    return /^0[35789]\d{8}$/.test(digits) ? digits : '';
  }

  if (/^840?[35789]\d{8}$/.test(cleaned)) {
    return '0' + cleaned.replace(/^840?/, '');
  }
  if (/^\+840[35789]\d{8}$/.test(cleaned)) {
    return '+84' + cleaned.slice(4);
  }
  if (/^(0|\+84)[35789]\d{8}$/.test(cleaned)) {
    return cleaned;
  }
  return undefined;
}

export function maskVnPhone(phone) {
  const clean = normalizeVnPhone(phone, { strictZeroPrefix: true });
  if (!clean) return '';
  return clean.slice(0, 3) + '***' + clean.slice(-4);
}

export function toEpochMs(isoOrMs, fallbackMs = Date.now()) {
  if (typeof isoOrMs === 'number' && Number.isFinite(isoOrMs)) {
    return isoOrMs;
  }
  const parsed = Date.parse(String(isoOrMs || '').trim());
  return Number.isFinite(parsed) ? parsed : fallbackMs;
}

export function getVnDateParts(isoOrMs = Date.now()) {
  const epochMs = toEpochMs(isoOrMs, Date.now());
  const d = new Date(epochMs + VN_OFFSET_MS);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const second = d.getUTCSeconds();
  const dayOfWeek = d.getUTCDay();
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const dateKey = `${monthKey}-${String(day).padStart(2, '0')}`;
  const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return {
    epochMs,
    year,
    month,
    day,
    hour,
    hours: hour,
    minute,
    minutes: minute,
    second,
    dayOfWeek,
    monthKey,
    dateKey,
    dateStr: dateKey,
    timeStr
  };
}

const FIXED_PRESETS = new Set(['1w', '2w', '1m', '2m', '3m', 'unlimited']);

export function normalizeConsultationDuration(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  const s = String(raw).trim().toLowerCase();
  if (!s) return '';
  if (FIXED_PRESETS.has(s)) return s;
  if (s === 'forever' || s === 'permanent' || s === 'vinh_vien') return 'unlimited';
  const m = s.match(/^([1-9]\d{0,2})([dwm])$/);
  if (m) {
    const count = Number(m[1]);
    const unit = m[2];
    if (count >= 1 && count <= 365) {
      return `${count}${unit}`;
    }
  }
  return '';
}

export function isValidConsultationDuration(raw) {
  return Boolean(normalizeConsultationDuration(raw));
}

export function consultationDurationLabel(raw) {
  const norm = normalizeConsultationDuration(raw);
  if (!norm) return undefined;
  if (norm === 'unlimited') return 'Không giới hạn';
  const m = norm.match(/^([1-9]\d{0,2})([dwm])$/);
  if (!m) return undefined;
  const count = Number(m[1]);
  const unit = m[2];
  if (unit === 'd') return `${count} ngày`;
  if (unit === 'w') return `${count} tuần`;
  return `${count} tháng`;
}

import type { LeaderboardPeriod, PeriodWindow } from './types';

const VN_OFFSET_MS = 7 * 3600 * 1000;

export const PERIOD_OPTIONS: Array<{ id: LeaderboardPeriod; label: string; shortLabel: string }> = [
  { id: 'day', label: 'Hôm nay', shortLabel: 'Ngày' },
  { id: 'week', label: 'Tuần này', shortLabel: 'Tuần' },
  { id: 'month', label: 'Tháng này', shortLabel: 'Tháng' },
  { id: 'quarter', label: 'Quý này', shortLabel: 'Quý' },
  { id: 'year', label: 'Năm nay', shortLabel: 'Năm' },
];

export function getPeriodWindow(
  period: LeaderboardPeriod = 'week',
  nowMs: number = Date.now()
): PeriodWindow {
  const shifted = new Date(nowMs + VN_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const dow = shifted.getUTCDay();

  const vnMidnight = (y: number, m1: number, d: number) =>
    new Date(Date.UTC(y, m1 - 1, d, 0, 0, 0, 0) - VN_OFFSET_MS);
  const pad2 = (n: number) => String(n).padStart(2, '0');

  let startUtc: Date;
  let endUtc: Date;
  let labelVi = 'BXH Tuần';
  let subLabelVi = '';

  if (period === 'day') {
    startUtc = vnMidnight(year, month, day);
    endUtc = new Date(startUtc.getTime() + 86400000);
    labelVi = 'BXH Ngày';
    subLabelVi = `${pad2(day)}/${pad2(month)}/${year}`;
  } else if (period === 'month') {
    startUtc = vnMidnight(year, month, 1);
    const nm = month === 12 ? 1 : month + 1;
    const ny = month === 12 ? year + 1 : year;
    endUtc = vnMidnight(ny, nm, 1);
    labelVi = 'BXH Tháng';
    subLabelVi = `Tháng ${pad2(month)}/${year}`;
  } else if (period === 'quarter') {
    const q = Math.floor((month - 1) / 3) + 1;
    const qStart = (q - 1) * 3 + 1;
    const qNext = qStart + 3;
    endUtc = vnMidnight(qNext > 12 ? year + 1 : year, qNext > 12 ? 1 : qNext, 1);
    startUtc = vnMidnight(year, qStart, 1);
    labelVi = 'BXH Quý';
    subLabelVi = `Quý ${q}/${year}`;
  } else if (period === 'year') {
    startUtc = vnMidnight(year, 1, 1);
    endUtc = vnMidnight(year + 1, 1, 1);
    labelVi = 'BXH Năm';
    subLabelVi = `Năm ${year}`;
  } else {
    const offsetMon = (dow + 6) % 7;
    startUtc = vnMidnight(year, month, day - offsetMon);
    endUtc = new Date(startUtc.getTime() + 7 * 86400000);
    const sVn = new Date(startUtc.getTime() + VN_OFFSET_MS);
    const eVn = new Date(endUtc.getTime() - 1000 + VN_OFFSET_MS);
    labelVi = 'BXH Tuần';
    subLabelVi = `${pad2(sVn.getUTCDate())}/${pad2(sVn.getUTCMonth() + 1)} – ${pad2(
      eVn.getUTCDate()
    )}/${pad2(eVn.getUTCMonth() + 1)}`;
  }

  return {
    period,
    labelVi,
    subLabelVi,
    startIso: startUtc.toISOString(),
    endIso: endUtc.toISOString(),
    resetInMs: Math.max(0, endUtc.getTime() - nowMs),
  };
}

export function formatResetCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `Còn ${days} ngày ${hours}g`;
  if (hours > 0) return `Còn ${hours}g ${mins}p`;
  return `Còn ${Math.max(1, mins)} phút`;
}

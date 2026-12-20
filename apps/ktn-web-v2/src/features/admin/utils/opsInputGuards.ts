import type { ClassScheduleConfig, KtnClassItem, KtnStudentRecord } from '@/types/ktn.types';

export interface EmailTypoWarning {
  hasWarning: boolean;
  message: string;
  suggestedEmail?: string;
}

export interface DuplicateStudentMatch {
  code: string;
  email: string;
  name: string;
  classCode: string;
}

export interface ScheduleConflictItem {
  type: 'teacher' | 'student';
  classId: string;
  className: string;
  dayOfWeek: number;
  dayLabel: string;
  currentTime: string;
  otherTime: string;
  studentName?: string;
  studentCode?: string;
}

export interface ScheduleOverlapResult {
  teacherConflicts: ScheduleConflictItem[];
  studentConflicts: ScheduleConflictItem[];
}

const DAY_LABELS_VI: Record<number, string> = {
  0: 'Chủ nhật',
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
};

const DOMAIN_FIX_MAP: Record<string, string> = {
  'gmai.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmail.vn': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cmo': 'gmail.com',
  'gmail.comm': 'gmail.com',
  'gmail.cim': 'gmail.com',
  'gmail.vom': 'gmail.com',
  'gmail.cpm': 'gmail.com',
  'gmailcom': 'gmail.com',
  'yahooo.com': 'yahoo.com',
  'yaho.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'hotmai.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'khongtunhi.con': 'khongtunhi.com',
  'khongtunhi.cmo': 'khongtunhi.com',
};

const TLD_FIX_MAP: Record<string, string> = {
  con: 'com',
  cmo: 'com',
  comm: 'com',
  cim: 'com',
  vom: 'com',
  cpm: 'com',
};

/**
 * Kiểm tra lỗi gõ nhầm phổ biến ở địa chỉ email và gợi ý sửa một chạm.
 */
export function detectEmailTypoWarning(rawEmail: string): EmailTypoWarning | null {
  const trimmed = String(rawEmail || '').trim();
  if (!trimmed) return null;

  if (/\s/.test(trimmed)) {
    return {
      hasWarning: true,
      message: 'Địa chỉ email đang có khoảng trắng thừa.',
      suggestedEmail: trimmed.replace(/\s+/g, ''),
    };
  }

  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return null;
  const localPart = trimmed.slice(0, atIdx);
  const rawDomain = trimmed.slice(atIdx + 1);
  if (!rawDomain) return null;
  const domainLower = rawDomain.toLowerCase();

  if (DOMAIN_FIX_MAP[domainLower]) {
    const fixed = `${localPart}@${DOMAIN_FIX_MAP[domainLower]}`;
    return {
      hasWarning: true,
      message: `Có vẻ tên miền "@${rawDomain}" bị gõ nhầm. Ý bạn là "${fixed}"?`,
      suggestedEmail: fixed,
    };
  }

  const trailingDigitMatch = domainLower.match(/^([a-z0-9.-]+\.com)\d+$/);
  if (trailingDigitMatch) {
    const fixed = `${localPart}@${trailingDigitMatch[1]}`;
    return {
      hasWarning: true,
      message: `Đuôi email "@${rawDomain}" có ký tự thừa ở cuối. Ý bạn là "${fixed}"?`,
      suggestedEmail: fixed,
    };
  }

  const lastDot = domainLower.lastIndexOf('.');
  if (lastDot === -1) {
    if (domainLower.endsWith('com') && domainLower.length > 3) {
      const base = domainLower.slice(0, -3);
      const fixed = `${localPart}@${base}.com`;
      return {
        hasWarning: true,
        message: `Tên miền "@${rawDomain}" thiếu dấu chấm trước ".com". Ý bạn là "${fixed}"?`,
        suggestedEmail: fixed,
      };
    }
    return {
      hasWarning: true,
      message: `Tên miền "@${rawDomain}" chưa có đuôi hợp lệ (ví dụ: .com, .vn).`,
    };
  }

  const tld = domainLower.slice(lastDot + 1);
  const prefix = domainLower.slice(0, lastDot);
  if (TLD_FIX_MAP[tld]) {
    const fixed = `${localPart}@${prefix}.${TLD_FIX_MAP[tld]}`;
    return {
      hasWarning: true,
      message: `Đuôi ".${tld}" có thể bị gõ nhầm. Ý bạn là "${fixed}"?`,
      suggestedEmail: fixed,
    };
  }

  return null;
}

function normalizeStudentNameKey(rawName: string): string {
  return String(rawName || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function getStudentActiveClassSet(student: KtnStudentRecord): Set<string> {
  const out = new Set<string>();
  const primary = String(student?.class_code || '').trim().toUpperCase();
  if (primary) out.add(primary);
  if (Array.isArray(student?.enrolledClasses)) {
    for (const c of student.enrolledClasses) {
      const cc = String(c || '').trim().toUpperCase();
      if (cc) out.add(cc);
    }
  }
  return out;
}

/**
 * Tìm các học viên đang hoạt động có cùng họ tên trong cùng một lớp.
 */
export function findSameClassDuplicateStudents(
  rawName: string,
  rawClassCode: string,
  students: KtnStudentRecord[],
  excludeEmail?: string
): DuplicateStudentMatch[] {
  const targetName = normalizeStudentNameKey(rawName);
  const targetClass = String(rawClassCode || '').trim().toUpperCase();
  const excluded = String(excludeEmail || '').trim().toLowerCase();
  if (!targetName || !targetClass || !Array.isArray(students) || students.length === 0) {
    return [];
  }

  const matches: DuplicateStudentMatch[] = [];
  for (const stu of students) {
    const status = String(stu?.accountStatus || stu?.account_status || 'active')
      .trim()
      .toLowerCase();
    if (status === 'deleted' || status === 'archived') continue;

    const stuEmail = String(stu?.email || '').trim().toLowerCase();
    if (excluded && stuEmail === excluded) continue;

    if (normalizeStudentNameKey(stu?.name || '') !== targetName) continue;

    const stuClasses = getStudentActiveClassSet(stu);
    if (!stuClasses.has(targetClass)) continue;

    matches.push({
      code: String(stu?.code || ''),
      email: stu?.email || '',
      name: stu?.name || '',
      classCode: targetClass,
    });
  }
  return matches;
}

function parseTimeToMinutes(hhmm: string): number | null {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

function getTodayVnYmd(): string {
  const vn = new Date(Date.now() + 7 * 3600 * 1000);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vn.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface NormalizedDaySlot {
  day: number;
  startMin: number;
  endMin: number;
  label: string;
}

function extractClassDaySlots(cls: KtnClassItem, todayYmd: string): NormalizedDaySlot[] {
  if (!cls || cls.active === false) return [];
  const cfg = cls.scheduleConfig;
  if (!cfg || cfg.status === 'paused') return [];
  if (cfg.effectiveUntil && String(cfg.effectiveUntil).trim() < todayYmd) return [];
  const mode = cfg.scheduleMode || cfg.mode || 'weekly';
  if (mode !== 'weekly') return [];

  const result: NormalizedDaySlot[] = [];
  const seenDays = new Set<number>();
  const defaultStart = String(cfg.startTime || '').trim();
  const defaultEnd = String(cfg.endTime || '').trim();

  const rawSlots = cfg.scheduleSlots;
  if (Array.isArray(rawSlots)) {
    for (const sl of rawSlots) {
      const day = Number(sl?.dayOfWeek);
      if (!Number.isInteger(day) || day < 0 || day > 6) continue;
      const st = String(sl?.startTime || defaultStart).trim();
      const et = String(sl?.endTime || defaultEnd).trim();
      const sMin = parseTimeToMinutes(st);
      const eMin = parseTimeToMinutes(et);
      if (sMin === null || eMin === null || eMin <= sMin) continue;
      seenDays.add(day);
      result.push({ day, startMin: sMin, endMin: eMin, label: `${st}–${et}` });
    }
  } else if (rawSlots && typeof rawSlots === 'object') {
    for (const [k, sl] of Object.entries(rawSlots)) {
      const day = Number(k);
      if (!Number.isInteger(day) || day < 0 || day > 6) continue;
      const st = String(sl?.startTime || defaultStart).trim();
      const et = String(sl?.endTime || defaultEnd).trim();
      const sMin = parseTimeToMinutes(st);
      const eMin = parseTimeToMinutes(et);
      if (sMin === null || eMin === null || eMin <= sMin) continue;
      seenDays.add(day);
      result.push({ day, startMin: sMin, endMin: eMin, label: `${st}–${et}` });
    }
  }

  if (Array.isArray(cfg.daysOfWeek)) {
    const sMin = parseTimeToMinutes(defaultStart);
    const eMin = parseTimeToMinutes(defaultEnd);
    if (sMin !== null && eMin !== null && eMin > sMin) {
      for (const rawD of cfg.daysOfWeek) {
        const day = Number(rawD);
        if (!Number.isInteger(day) || day < 0 || day > 6 || seenDays.has(day)) continue;
        result.push({ day, startMin: sMin, endMin: eMin, label: `${defaultStart}–${defaultEnd}` });
      }
    }
  }

  return result;
}

/**
 * Kiểm tra trùng khung giờ học tuần đối với giáo viên và học viên của lớp đang xếp lịch.
 */
export function findScheduleOverlaps(params: {
  currentClassCode?: string;
  teacherEmail?: string;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  scheduleSlots?: ClassScheduleConfig['scheduleSlots'];
  allClasses: KtnClassItem[];
  allStudents?: KtnStudentRecord[];
  status?: string;
}): ScheduleOverlapResult {
  const empty: ScheduleOverlapResult = { teacherConflicts: [], studentConflicts: [] };
  if (params.status === 'paused') return empty;
  if (!Array.isArray(params.allClasses) || params.allClasses.length === 0) return empty;

  const currentCode = String(params.currentClassCode || '').trim().toUpperCase();
  const targetTeacher = String(params.teacherEmail || '').trim().toLowerCase();
  const todayYmd = getTodayVnYmd();

  const currentSlots: NormalizedDaySlot[] = [];
  const seenDays = new Set<number>();
  const rawSlots = params.scheduleSlots;
  if (Array.isArray(rawSlots)) {
    for (const sl of rawSlots) {
      const day = Number(sl?.dayOfWeek);
      if (!Number.isInteger(day) || day < 0 || day > 6) continue;
      const st = String(sl?.startTime || params.startTime || '').trim();
      const et = String(sl?.endTime || params.endTime || '').trim();
      const sMin = parseTimeToMinutes(st);
      const eMin = parseTimeToMinutes(et);
      if (sMin === null || eMin === null || eMin <= sMin) continue;
      seenDays.add(day);
      currentSlots.push({ day, startMin: sMin, endMin: eMin, label: `${st}–${et}` });
    }
  } else if (rawSlots && typeof rawSlots === 'object') {
    for (const [k, sl] of Object.entries(rawSlots)) {
      const day = Number(k);
      if (!Number.isInteger(day) || day < 0 || day > 6) continue;
      const st = String(sl?.startTime || params.startTime || '').trim();
      const et = String(sl?.endTime || params.endTime || '').trim();
      const sMin = parseTimeToMinutes(st);
      const eMin = parseTimeToMinutes(et);
      if (sMin === null || eMin === null || eMin <= sMin) continue;
      seenDays.add(day);
      currentSlots.push({ day, startMin: sMin, endMin: eMin, label: `${st}–${et}` });
    }
  }
  for (const rawD of params.daysOfWeek || []) {
    const day = Number(rawD);
    if (!Number.isInteger(day) || day < 0 || day > 6 || seenDays.has(day)) continue;
    const st = String(params.startTime || '').trim();
    const et = String(params.endTime || '').trim();
    const sMin = parseTimeToMinutes(st);
    const eMin = parseTimeToMinutes(et);
    if (sMin === null || eMin === null || eMin <= sMin) continue;
    currentSlots.push({ day, startMin: sMin, endMin: eMin, label: `${st}–${et}` });
  }
  if (currentSlots.length === 0) return empty;

  const currentClassStudents = (params.allStudents || []).filter((stu) => {
    if (!currentCode) return false;
    const st = String(stu?.accountStatus || stu?.account_status || 'active').trim().toLowerCase();
    if (st === 'deleted' || st === 'archived' || st === 'suspended') return false;
    return getStudentActiveClassSet(stu).has(currentCode);
  });

  const teacherConflicts: ScheduleConflictItem[] = [];
  const studentConflicts: ScheduleConflictItem[] = [];

  for (const other of params.allClasses) {
    const otherCode = String(other?.id || '').trim().toUpperCase();
    if (!otherCode || otherCode === currentCode || other.active === false) continue;

    const otherSlots = extractClassDaySlots(other, todayYmd);
    if (otherSlots.length === 0) continue;

    const otherTeacher = String(other?.teacher_email || '').trim().toLowerCase();
    const isSameTeacher = Boolean(targetTeacher && otherTeacher && targetTeacher === otherTeacher);

    const overlappingStudents = currentClassStudents.filter((stu) =>
      getStudentActiveClassSet(stu).has(otherCode)
    );

    if (!isSameTeacher && overlappingStudents.length === 0) continue;

    for (const curSl of currentSlots) {
      for (const othSl of otherSlots) {
        if (curSl.day !== othSl.day) continue;
        if (!(curSl.startMin < othSl.endMin && othSl.startMin < curSl.endMin)) continue;

        const dayLabel = DAY_LABELS_VI[curSl.day] || `Thứ ${curSl.day + 1}`;
        if (isSameTeacher) {
          teacherConflicts.push({
            type: 'teacher',
            classId: otherCode,
            className: other.name || otherCode,
            dayOfWeek: curSl.day,
            dayLabel,
            currentTime: curSl.label,
            otherTime: othSl.label,
          });
        }
        for (const stu of overlappingStudents) {
          studentConflicts.push({
            type: 'student',
            classId: otherCode,
            className: other.name || otherCode,
            dayOfWeek: curSl.day,
            dayLabel,
            currentTime: curSl.label,
            otherTime: othSl.label,
            studentName: stu.name || stu.email,
            studentCode: stu.code,
          });
        }
      }
    }
  }

  return { teacherConflicts, studentConflicts };
}

// Shared 5-column multi-line CSV/TSV parser for Khổng Tử Nhí Bulk Import
// Columns: LỚP · LỊCH HỌC | GIÁO VIÊN | HỌC SINH | SĐT | PHỤ HUYNH
import { getCurrentLang, trStatic, type AppLanguage } from '@/i18n';

export interface BulkImportParsedClass {
  code: string;
  title: string;
  schedule: string;
  teacherKey: string;
  teacherDisplayName: string;
  teacherCode: string;
  teacherEmail: string;
  isArchived: boolean;
  studentCount: number;
}

export interface BulkImportParsedTeacher {
  key: string;
  code: string;
  email: string;
  name: string;
  preferredCode?: string;
  preferredEmail?: string;
  assignedClasses: string[];
  defaultPassword: string;
  isExisting: boolean;
}

export interface BulkImportParsedStudent {
  code: string;
  email: string;
  name: string;
  phone: string;
  parentName: string;
  classCode: string;
  classTitle: string;
  schedule: string;
  teacherCode: string;
  teacherEmail: string;
  teacherName: string;
  status: 'active' | 'archived';
  defaultPassword: string;
  rowIndex: number;
}

export interface BulkImportParseResult {
  classes: BulkImportParsedClass[];
  teachers: BulkImportParsedTeacher[];
  students: BulkImportParsedStudent[];
  warnings: string[];
  summary: {
    classCount: number;
    activeClassCount: number;
    archivedClassCount: number;
    teacherCount: number;
    studentCount: number;
    activeStudentCount: number;
    archivedStudentCount: number;
    warningCount: number;
    defaultPassword: string;
  };
}

export function stripFormulaWrapper(val: string): string {
  let s = String(val || '').trim();
  if (s.startsWith('=')) {
    s = s.slice(1).trim();
    if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
      s = s.slice(1, -1);
    }
  }
  return s.trim();
}

export function tokenizeMultilineCsv(rawText: string): string[][] {
  const text = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  // Delimiter detection: sample initial characters and count tabs vs commas outside quotes
  let inQ = false;
  let tabCount = 0;
  let commaCount = 0;
  const sampleLimit = Math.min(text.length, 1200);
  for (let i = 0; i < sampleLimit; i += 1) {
    const c = text[i];
    if (c === '"') {
      inQ = !inQ;
    } else if (!inQ) {
      if (c === '\t') tabCount += 1;
      else if (c === ',') commaCount += 1;
    }
  }
  const delimiter = tabCount > commaCount ? '\t' : ',';

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }
  return rows;
}

function stripViAccents(str: string): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function deriveCanonicalClassCode(
  rawClassCell: string,
  lang: AppLanguage = getCurrentLang()
): {
  code: string;
  title: string;
  schedule: string;
  isArchived: boolean;
} | null {
  const lines = String(rawClassCell || '')
    .split(/\n+/)
    .map((l) => l.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const titleLine = lines[0];
  const scheduleLine =
    lines.slice(1).join(' · ').trim() ||
    trStatic('Đang cập nhật lịch học', 'Schedule pending', lang);
  const upperNoAccent = stripViAccents(titleLine).toUpperCase().replace(/\s+/g, ' ').trim();

  const isArchived = upperNoAccent.includes('BAO LUU');
  const isUnassignedGroup =
    upperNoAccent.includes('CHUA RO NHOM') ||
    upperNoAccent.includes('CHO XEP NHOM') ||
    upperNoAccent.includes('CHUA XEP NHOM');
  const groupMatch = upperNoAccent.match(/NHOM\s*(\d+)/i);
  const groupSuffix = groupMatch
    ? `N${String(parseInt(groupMatch[1], 10)).padStart(2, '0')}`
    : isUnassignedGroup
      ? 'CHO'
      : 'N01';

  let prefix = '';
  const loMiniMatch = upperNoAccent.match(/LO\s*MINI\s*(\d+)/i);
  const loMatch = upperNoAccent.match(/\bLO\s*(\d+)/i);
  const hskLevelMatch = upperNoAccent.match(/HSK\s*(\d+)\b/i);
  if (loMiniMatch) {
    prefix = `LOMINI${loMiniMatch[1]}`;
  } else if (loMatch) {
    prefix = `LO${loMatch[1]}`;
  } else if (hskLevelMatch) {
    prefix = `HSK${hskLevelMatch[1]}`;
  } else if (upperNoAccent.includes('HSK')) {
    prefix = 'HSK';
  } else if (upperNoAccent.includes('1 BUOI') || upperNoAccent.includes('1BT')) {
    prefix = '1BT';
  } else if (upperNoAccent.includes('1-1') || upperNoAccent.includes('1V1') || upperNoAccent.includes('1:1')) {
    const clean1v1Slug = upperNoAccent
      .replace(/1-1|1V1|1:1/g, ' ')
      .replace(/\b(?:LOP|CLASS|NHOM\s*\d+|GIA\s*SU)\b/g, ' ')
      .replace(/[^A-Z0-9]+/g, '')
      .trim()
      .slice(0, 12);
    if (clean1v1Slug && !groupMatch && !isUnassignedGroup) {
      return {
        code: `1V1-${clean1v1Slug}`,
        title: titleLine,
        schedule: scheduleLine,
        isArchived
      };
    }
    prefix = (clean1v1Slug && !isUnassignedGroup) ? `1V1-${clean1v1Slug.slice(0, 6)}` : '1V1';
  } else if (isArchived) {
    prefix = 'BAOLUU';
  } else {
    const explicitCode = upperNoAccent.replace(/[^A-Z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!groupMatch && !isUnassignedGroup && explicitCode) {
      return {
        code: explicitCode.slice(0, 24),
        title: titleLine,
        schedule: scheduleLine,
        isArchived
      };
    }
    prefix = explicitCode.split('-')[0] || 'LOP';
  }

  return {
    code: `${prefix}-${groupSuffix}`,
    title: titleLine,
    schedule: scheduleLine,
    isArchived
  };
}

export interface CanonicalTeacherDefinition {
  code: string;
  email: string;
  cleanName: string;
  displayName: string;
  key: string;
  keys: string[];
}

export const KTN_CANONICAL_TEACHER_DEFINITIONS: CanonicalTeacherDefinition[] = [
  { code: 'GV001', email: 'gv001@khongtunhi.com', cleanName: 'Đặng Thùy Dương', displayName: 'Cô Đặng Thùy Dương', key: 'dangthuyduong', keys: ['dangduong', 'dangthuyduong', 'thuyduong'] },
  { code: 'GV002', email: 'gv002@khongtunhi.com', cleanName: 'Thu Phương', displayName: 'Cô Thu Phương', key: 'thuphuong', keys: ['thuphuong'] },
  { code: 'GV003', email: 'gv003@khongtunhi.com', cleanName: 'Linh Chi', displayName: 'Cô Linh Chi', key: 'linhchi', keys: ['chi', 'linhchi'] },
  { code: 'GV004', email: 'gv004@khongtunhi.com', cleanName: 'Quỳnh Chi', displayName: 'Cô Quỳnh Chi', key: 'quynhchi', keys: ['quynhchi'] },
  { code: 'GV005', email: 'gv005@khongtunhi.com', cleanName: 'Linh SCP', displayName: 'Cô Linh SCP', key: 'linhscp', keys: ['linh', 'linhscp'] },
  { code: 'GV006', email: 'gv006@khongtunhi.com', cleanName: 'Nguyễn Thị Huyền', displayName: 'Cô Nguyễn Thị Huyền', key: 'nguyenthihuyen', keys: ['nguyenthihuyen'] },
  { code: 'GV007', email: 'gv007@khongtunhi.com', cleanName: 'Đinh Huyền', displayName: 'Cô Đinh Huyền', key: 'dinhhuyen', keys: ['dinhhuyen'] },
  { code: 'GV008', email: 'gv008@khongtunhi.com', cleanName: 'Bùi Huyền', displayName: 'Cô Bùi Huyền', key: 'buihuyen', keys: ['buihuyen'] },
  { code: 'GV009', email: 'gv009@khongtunhi.com', cleanName: 'Thanh Huyền', displayName: 'Cô Thanh Huyền', key: 'thanhhuyen', keys: ['thanhhuyen'] },
  { code: 'GV010', email: 'gv010@khongtunhi.com', cleanName: 'Huyền', displayName: 'Cô Huyền', key: 'huyen', keys: ['huyen', 'huyenchuaroho'] },
  { code: 'GV011', email: 'gv011@khongtunhi.com', cleanName: 'Đỗ Bình', displayName: 'Cô Đỗ Bình', key: 'dobinh', keys: ['dobinh'] },
  { code: 'GV012', email: 'gv012@khongtunhi.com', cleanName: 'Ánh Nguyệt', displayName: 'Cô Ánh Nguyệt', key: 'anhnguyet', keys: ['anhnguyet', 'nguyet'] },
  { code: 'GV013', email: 'gv013@khongtunhi.com', cleanName: 'Nguyễn Hà', displayName: 'Cô Nguyễn Hà', key: 'nguyenha', keys: ['ha', 'hanguyen', 'nguyenha'] },
  { code: 'GV014', email: 'gv014@khongtunhi.com', cleanName: 'Lê Lý', displayName: 'Cô Lê Lý', key: 'lely', keys: ['lely'] },
  { code: 'GV015', email: 'gv015@khongtunhi.com', cleanName: 'Diệu Thảo', displayName: 'Cô Diệu Thảo', key: 'dieuthao', keys: ['dieuthao'] },
  { code: 'GV016', email: 'gv016@khongtunhi.com', cleanName: 'Đào Nhẫn', displayName: 'Cô Đào Nhẫn', key: 'daonhan', keys: ['daonhan'] },
  { code: 'GV017', email: 'gv017@khongtunhi.com', cleanName: 'Thúy Hằng', displayName: 'Cô Thúy Hằng', key: 'thuyhang', keys: ['hang', 'thuyhang'] },
  { code: 'GV018', email: 'gv018@khongtunhi.com', cleanName: 'Ánh Ly', displayName: 'Cô Ánh Ly', key: 'anhly', keys: ['anhly'] },
  { code: 'GV019', email: 'gv019@khongtunhi.com', cleanName: 'Trần Phương Anh', displayName: 'Cô Trần Phương Anh', key: 'tranphuonganh', keys: ['tranphuonganh'] },
  { code: 'GV020', email: 'gv020@khongtunhi.com', cleanName: 'Việt Linh', displayName: 'Cô Việt Linh', key: 'vietlinh', keys: ['vietlinh'] },
  { code: 'GV021', email: 'gv021@khongtunhi.com', cleanName: 'Minh Ngọc', displayName: 'Cô Minh Ngọc', key: 'minhngoc', keys: ['minhngoc'] },
  { code: 'GV022', email: 'gv022@khongtunhi.com', cleanName: 'Ngọc Anh', displayName: 'Cô Ngọc Anh', key: 'ngocanh', keys: ['ngocanh'] },
  { code: 'GV023', email: 'gv023@khongtunhi.com', cleanName: 'Thanh Ngọc', displayName: 'Cô Thanh Ngọc', key: 'thanhngoc', keys: ['ngoc', 'thanhngoc'] },
  { code: 'GV024', email: 'gv024@khongtunhi.com', cleanName: 'Linh Trang', displayName: 'Cô Linh Trang', key: 'linhtrang', keys: ['linhtrang'] },
  { code: 'GV025', email: 'gv025@khongtunhi.com', cleanName: 'Kim Trang', displayName: 'Cô Kim Trang', key: 'kimtrang', keys: ['kimtrang', 'trang'] },
  { code: 'GV026', email: 'gv026@khongtunhi.com', cleanName: 'Tào Quỳnh', displayName: 'Cô Tào Quỳnh', key: 'taoquynh', keys: ['taoquynh'] },
  { code: 'GV027', email: 'gv027@khongtunhi.com', cleanName: 'Hà Thùy', displayName: 'Cô Hà Thùy', key: 'hathuy', keys: ['hathuy', 'thuy'] },
  { code: 'GV028', email: 'gv028@khongtunhi.com', cleanName: 'Lý Kim Anh', displayName: 'Cô Lý Kim Anh', key: 'lykimanh', keys: ['lykimanh'] },
  { code: 'GV029', email: 'gv029@khongtunhi.com', cleanName: 'Trinh Phạm', displayName: 'Cô Trinh Phạm', key: 'trinhpham', keys: ['trinhpham'] },
  { code: 'GV030', email: 'gv030@khongtunhi.com', cleanName: 'Minh Hà', displayName: 'Cô Minh Hà', key: 'minhha', keys: ['minhha'] },
  { code: 'GV031', email: 'gv031@khongtunhi.com', cleanName: 'Hiểu Linh', displayName: 'Cô Hiểu Linh', key: 'hieulinh', keys: ['hieulinh'] },
  { code: 'GV032', email: 'gv032@khongtunhi.com', cleanName: 'Duyên', displayName: 'Cô Duyên', key: 'duyen', keys: ['duyen'] },
  { code: 'GV033', email: 'gv033@khongtunhi.com', cleanName: 'Kim Ngân', displayName: 'Cô Kim Ngân', key: 'kimngan', keys: ['kimngan'] },
  { code: 'GV034', email: 'gv034@khongtunhi.com', cleanName: 'Hân Giang', displayName: 'Cô Hân Giang', key: 'hangiang', keys: ['hangiang'] },
  { code: 'GV035', email: 'gv035@khongtunhi.com', cleanName: 'Khánh Linh', displayName: 'Cô Khánh Linh', key: 'khanhlinh', keys: ['khanhlinh'] },
  { code: 'GV036', email: 'gv036@khongtunhi.com', cleanName: 'Trâm', displayName: 'Cô Trâm', key: 'tram', keys: ['tram'] },
  { code: 'GV037', email: 'gv037@khongtunhi.com', cleanName: 'Thoa', displayName: 'Cô Thoa', key: 'thoa', keys: ['thoa'] },
  { code: 'GV038', email: 'gv038@khongtunhi.com', cleanName: 'Cầm (Bản Ngữ)', displayName: 'Cô Cầm (Bản Ngữ)', key: 'cambanngu', keys: ['cam', 'cambanngu'] },
  { code: 'GV039', email: 'gv039@khongtunhi.com', cleanName: 'Hà My', displayName: 'Cô Hà My', key: 'hamy', keys: ['hamy'] },
  { code: 'GV040', email: 'gv040@khongtunhi.com', cleanName: 'Thùy Linh', displayName: 'Cô Thùy Linh', key: 'thuylinh', keys: ['thuylinh'] },
  { code: 'GV041', email: 'gv041@khongtunhi.com', cleanName: 'Vy', displayName: 'Cô Vy', key: 'vy', keys: ['vy'] },
  { code: 'GV042', email: 'gv042@khongtunhi.com', cleanName: 'Hoàng Hiền', displayName: 'Cô Hoàng Hiền', key: 'hoanghien', keys: ['hoanghien'] },
  { code: 'GV043', email: 'gv043@khongtunhi.com', cleanName: 'Hồng Điệp', displayName: 'Cô Hồng Điệp', key: 'hongdiep', keys: ['hongdiep'] },
  { code: 'GV044', email: 'gv044@khongtunhi.com', cleanName: 'Phương Thảo', displayName: 'Cô Phương Thảo', key: 'phuongthao', keys: ['phuongthao'] }
];

const CANONICAL_TEACHER_BY_ALIAS_KEY = new Map<string, CanonicalTeacherDefinition>();
for (const def of KTN_CANONICAL_TEACHER_DEFINITIONS) {
  for (const k of def.keys) {
    CANONICAL_TEACHER_BY_ALIAS_KEY.set(k, def);
  }
}

export function normalizeBulkTeacherIdentity(
  rawTeacherCell: string,
  lang: AppLanguage = getCurrentLang()
): {
  key: string;
  displayName: string;
  cleanName: string;
  preferredCode: string;
  preferredEmail: string;
  isUnassigned: boolean;
} {
  const trimmed = String(rawTeacherCell || '').replace(/\s+/g, ' ').trim();
  const noAccent = stripViAccents(trimmed).toLowerCase();
  if (
    !trimmed ||
    noAccent.includes('chua phan cong') ||
    noAccent.includes('chua ro') ||
    noAccent === 'trong' ||
    noAccent === 'n/a'
  ) {
    const unassignedLabel = trStatic('Chưa phân công', 'Unassigned', lang);
    return {
      key: '__unassigned__',
      displayName: unassignedLabel,
      cleanName: unassignedLabel,
      preferredCode: '',
      preferredEmail: '',
      isUnassigned: true
    };
  }
  const isMalePrefix = /^thầy\b|^thay\b/i.test(trimmed);
  const strippedPrefix = trimmed
    .replace(/^(cô\s*giáo|co\s*giao|thầy\s*giáo|thay\s*giao|cô|co|thầy|thay|gv|giáo viên|giao vien)\s+/i, '')
    .trim();
  const words = (strippedPrefix || trimmed)
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  const cleanName = words.join(' ');
  const rawKey = stripViAccents(cleanName).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const noParensKey = stripViAccents(cleanName.replace(/\([^)]*\)/g, ' '))
    .toLowerCase()
    .replace(/\b(gv\d+|giao vien|co|thay)\b/g, '')
    .replace(/[^a-z0-9]+/g, '');
  if (!rawKey) {
    const unassignedLabel = trStatic('Chưa phân công', 'Unassigned', lang);
    return {
      key: '__unassigned__',
      displayName: unassignedLabel,
      cleanName: unassignedLabel,
      preferredCode: '',
      preferredEmail: '',
      isUnassigned: true
    };
  }
  const canonical =
    CANONICAL_TEACHER_BY_ALIAS_KEY.get(rawKey) ||
    (noParensKey ? CANONICAL_TEACHER_BY_ALIAS_KEY.get(noParensKey) : undefined);
  if (canonical) {
    return {
      key: canonical.key,
      displayName: canonical.displayName,
      cleanName: canonical.cleanName,
      preferredCode: canonical.code,
      preferredEmail: canonical.email,
      isUnassigned: false
    };
  }
  const prefix = isMalePrefix ? 'Thầy ' : 'Cô ';
  const displayName = `${prefix}${cleanName}`;
  return {
    key: rawKey,
    displayName,
    cleanName,
    preferredCode: '',
    preferredEmail: '',
    isUnassigned: false
  };
}

export function cleanBulkPhoneValue(
  rawPhone: string,
  lang: AppLanguage = getCurrentLang()
): { phone: string; warning: string | null } {
  const raw = stripFormulaWrapper(String(rawPhone || '')).trim();
  if (!raw) return { phone: '', warning: null };
  const hadTrailingLetters = /[a-zA-Z]/.test(raw);
  let digits = raw.replace(/\D+/g, '');
  if (!digits) {
    return {
      phone: '',
      warning: trStatic(
        `SĐT không hợp lệ ("${raw}") đã được làm trống.`,
        `Invalid phone ("${raw}") was cleared.`,
        lang
      )
    };
  }
  if (digits.startsWith('84') && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  } else if (digits.length === 9 && !digits.startsWith('0')) {
    digits = `0${digits}`;
  }
  const warning =
    hadTrailingLetters || digits !== raw.replace(/\s+/g, '')
      ? trStatic(
          `Đã làm sạch SĐT "${raw}" -> "${digits}".`,
          `Cleaned phone "${raw}" -> "${digits}".`,
          lang
        )
      : null;
  return { phone: digits, warning };
}

export function parseKtnCenterBulkCsv(
  rawCsvText: string,
  options: {
    startTeacherSeq?: number;
    startStudentSeq?: number;
    existingTeachers?: Array<{ code?: string; email?: string; name?: string }>;
    existingStudents?: Array<{ code?: string; email?: string; name?: string; phone?: string; class_code?: string; classCode?: string }>;
    defaultPassword?: string;
    lang?: AppLanguage;
  } = {}
): BulkImportParseResult {
  const lang = options.lang ?? getCurrentLang();
  const existingTeacherByKey = new Map<string, { code: string; email: string; seqNum: number }>();
  const existingCodeOrEmailSet = new Set<string>();
  let maxTeacherSeq = Math.max(44, Number(options.startTeacherSeq ? options.startTeacherSeq - 1 : 44));
  if (Array.isArray(options.existingTeachers)) {
    for (const t of options.existingTeachers) {
      const codeStr = String(t?.code || '').trim().toUpperCase();
      const emailStr = String(t?.email || '').trim().toLowerCase();
      if (codeStr) existingCodeOrEmailSet.add(codeStr);
      if (emailStr) existingCodeOrEmailSet.add(emailStr);
      let seqNum = Infinity;
      const mCode = codeStr.match(/^GV(\d+)$/i);
      if (mCode) {
        const n = Number(mCode[1]);
        if (Number.isFinite(n)) {
          seqNum = Math.min(seqNum, n);
        }
      }
      const mEmail = emailStr.match(/^gv(\d+)@khongtunhi\.com$/i);
      if (mEmail) {
        const n = Number(mEmail[1]);
        if (Number.isFinite(n)) {
          seqNum = Math.min(seqNum, n);
        }
      }
      if (!options.startTeacherSeq && t?.name && (codeStr || emailStr)) {
        const ident = normalizeBulkTeacherIdentity(String(t.name), lang);
        if (!ident.isUnassigned) {
          if (ident.preferredCode && ident.preferredEmail) {
            existingTeacherByKey.set(ident.key, {
              code: ident.preferredCode,
              email: ident.preferredEmail,
              seqNum: Number(ident.preferredCode.slice(2)) || 1
            });
          } else {
            if (Number.isFinite(seqNum) && seqNum > maxTeacherSeq) {
              maxTeacherSeq = seqNum;
            }
            const resolvedCode = codeStr || (mEmail ? `GV${String(Number(mEmail[1])).padStart(3, '0')}` : '');
            const resolvedEmail = emailStr || (resolvedCode ? `${resolvedCode.toLowerCase()}@khongtunhi.com` : '');
            if (resolvedCode && resolvedEmail && (!Number.isFinite(seqNum) || seqNum > 44)) {
              const prev = existingTeacherByKey.get(ident.key);
              if (!prev || seqNum < prev.seqNum) {
                existingTeacherByKey.set(ident.key, {
                  code: resolvedCode,
                  email: resolvedEmail,
                  seqNum
                });
              }
            }
          }
        }
      }
    }
  }

  const existingStudentCandidates: Array<{
    code: string;
    email: string;
    classCode: string;
    normName: string;
    cleanPhone: string;
    seqNum: number;
    used: boolean;
  }> = [];
  let maxStudentSeq = Math.max(0, Number(options.startStudentSeq ? options.startStudentSeq - 1 : 0));
  if (Array.isArray(options.existingStudents)) {
    for (const s of options.existingStudents) {
      const codeStr = String(s?.code || '').trim();
      const emailStr = String(s?.email || '').trim().toLowerCase();
      let seqNum = Infinity;
      const mCode = codeStr.match(/^2026(\d{4,})$/);
      if (mCode) {
        const n = Number(mCode[1]);
        if (Number.isFinite(n)) {
          seqNum = Math.min(seqNum, n);
          if (n > maxStudentSeq) maxStudentSeq = n;
        }
      }
      const mEmail = emailStr.match(/^2026(\d{4,})@khongtunhi\.com$/i);
      if (mEmail) {
        const n = Number(mEmail[1]);
        if (Number.isFinite(n)) {
          seqNum = Math.min(seqNum, n);
          if (n > maxStudentSeq) maxStudentSeq = n;
        }
      }
      if (!options.startStudentSeq && s?.name && (codeStr || emailStr)) {
        const resolvedCode = codeStr || (mEmail ? `2026${mEmail[1]}` : '');
        const resolvedEmail = emailStr || (resolvedCode ? `${resolvedCode.toLowerCase()}@khongtunhi.com` : '');
        const clsCode = String(s?.class_code || s?.classCode || '').trim().toUpperCase();
        const normName = stripViAccents(String(s.name || ''))
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
        const cleanPhone = cleanBulkPhoneValue(String(s?.phone || ''), lang).phone;
        if (resolvedEmail && normName) {
          existingStudentCandidates.push({
            code: resolvedCode,
            email: resolvedEmail,
            classCode: clsCode,
            normName,
            cleanPhone,
            seqNum,
            used: false
          });
        }
      }
    }
  }
  existingStudentCandidates.sort((a, b) => a.seqNum - b.seqNum);

  const rows = tokenizeMultilineCsv(rawCsvText);
  const warnings: string[] = [];
  const classesMap = new Map<string, BulkImportParsedClass>();
  const teachersByKey = new Map<string, BulkImportParsedTeacher>();
  const rawStudents: Array<{
    name: string;
    phone: string;
    parentName: string;
    classCode: string;
    classTitle: string;
    schedule: string;
    teacherKey: string;
    teacherDisplayName: string;
    isArchived: boolean;
    rowIndex: number;
  }> = [];

  let currentClass: {
    code: string;
    title: string;
    schedule: string;
    isArchived: boolean;
  } | null = null;
  let currentTeacher = normalizeBulkTeacherIdentity('', lang);

  for (let idx = 0; idx < rows.length; idx += 1) {
    const row = rows[idx];
    const col0 = stripFormulaWrapper(String(row[0] || '')).trim();
    const col1 = stripFormulaWrapper(String(row[1] || '')).trim();
    const col2 = stripFormulaWrapper(String(row[2] || '')).trim();
    const col3 = stripFormulaWrapper(String(row[3] || '')).trim();
    const col4 = stripFormulaWrapper(String(row[4] || '')).trim();

    if (!col0 && !col1 && !col2 && !col3 && !col4) continue;

    const headerProbe = stripViAccents(`${col0}|${col1}|${col2}`).toUpperCase();
    const isHeaderRow =
      ((headerProbe.includes('LOP') || headerProbe.includes('KHOA HOC')) &&
        (headerProbe.includes('LICH') ||
          headerProbe.includes('GIAO VIEN') ||
          headerProbe.includes('GIANG VIEN') ||
          headerProbe.includes('HOC SINH') ||
          headerProbe.includes('HOC VIEN'))) ||
      ((headerProbe.includes('GIAO VIEN') || headerProbe.includes('GIANG VIEN')) &&
        (headerProbe.includes('HOC SINH') || headerProbe.includes('HOC VIEN')));

    if (isHeaderRow) {
      continue;
    }

    if (col0) {
      const parsedCls = deriveCanonicalClassCode(col0, lang);
      if (parsedCls) {
        currentClass = parsedCls;
      }
    }

    if (col1) {
      currentTeacher = normalizeBulkTeacherIdentity(col1, lang);
    } else if (col0 && !col1) {
      currentTeacher = normalizeBulkTeacherIdentity('', lang);
    }

    if (!currentClass) {
      warnings.push(
        trStatic(
          `Dòng ${idx + 1}: Bỏ qua vì chưa xác định được Lớp học.`,
          `Row ${idx + 1}: Skipped because class could not be identified.`,
          lang
        )
      );
      continue;
    }

    if (!classesMap.has(currentClass.code)) {
      classesMap.set(currentClass.code, {
        code: currentClass.code,
        title: currentClass.title,
        schedule: currentClass.schedule,
        teacherKey: currentTeacher.key,
        teacherDisplayName: currentTeacher.displayName,
        teacherCode: '',
        teacherEmail: '',
        isArchived: currentClass.isArchived,
        studentCount: 0
      });
    } else {
      const existingCls = classesMap.get(currentClass.code)!;
      if (existingCls.teacherKey === '__unassigned__' && !currentTeacher.isUnassigned) {
        existingCls.teacherKey = currentTeacher.key;
        existingCls.teacherDisplayName = currentTeacher.displayName;
      }
    }

    if (!currentTeacher.isUnassigned) {
      if (!teachersByKey.has(currentTeacher.key)) {
        teachersByKey.set(currentTeacher.key, {
          key: currentTeacher.key,
          code: currentTeacher.preferredCode || '',
          email: currentTeacher.preferredEmail || '',
          name: currentTeacher.displayName,
          preferredCode: currentTeacher.preferredCode || '',
          preferredEmail: currentTeacher.preferredEmail || '',
          assignedClasses: [],
          defaultPassword: options.defaultPassword || '12345678',
          isExisting: false
        });
      }
      const tEntry = teachersByKey.get(currentTeacher.key)!;
      if (!currentClass.isArchived && !tEntry.assignedClasses.includes(currentClass.code)) {
        tEntry.assignedClasses.push(currentClass.code);
      }
    }

    if (!col2 && !col3 && !col4) continue;

    let studentName = col2.replace(/\s+/g, ' ').trim();
    let rawPhone = col3.trim();
    const parentName = col4.replace(/\s+/g, ' ').trim();

    const studentLooksLikePhone =
      /^0?\d{8,11}[a-zA-Z]*$/.test(studentName.replace(/\s+/g, '')) &&
      !/[a-zA-ZÀ-ỹ]{2,}/.test(studentName);
    if (studentLooksLikePhone) {
      if (!rawPhone) {
        rawPhone = studentName;
      }
      const fallbackParent = parentName || trStatic('Chưa rõ', 'Unknown', lang);
      const tempStudentName = trStatic(
        `Học viên (PH ${fallbackParent})`,
        `Student (Parent ${fallbackParent})`,
        lang
      );
      warnings.push(
        trStatic(
          `Dòng ${idx + 1} (${currentClass.code}): Cột Học sinh chứa SĐT "${studentName}" -> chuyển sang SĐT và đặt tên tạm "${tempStudentName}".`,
          `Row ${idx + 1} (${currentClass.code}): Student column contains phone "${studentName}" -> moved to phone and set temp name "${tempStudentName}".`,
          lang
        )
      );
      studentName = tempStudentName;
    }

    if (!studentName) {
      if (parentName || rawPhone) {
        studentName = trStatic(
          `Học viên (PH ${parentName || rawPhone})`,
          `Student (Parent ${parentName || rawPhone})`,
          lang
        );
        warnings.push(
          trStatic(
            `Dòng ${idx + 1} (${currentClass.code}): Thiếu tên học sinh -> đặt tên tạm "${studentName}".`,
            `Row ${idx + 1} (${currentClass.code}): Missing student name -> set temp name "${studentName}".`,
            lang
          )
        );
      } else {
        continue;
      }
    }

    const cleanedPhone = cleanBulkPhoneValue(rawPhone, lang);
    if (cleanedPhone.warning) {
      warnings.push(
        trStatic(
          `Dòng ${idx + 1} (${currentClass.code} - ${studentName}): ${cleanedPhone.warning}`,
          `Row ${idx + 1} (${currentClass.code} - ${studentName}): ${cleanedPhone.warning}`,
          lang
        )
      );
    }

    const clsEntry = classesMap.get(currentClass.code)!;
    clsEntry.studentCount += 1;

    rawStudents.push({
      name: studentName,
      phone: cleanedPhone.phone,
      parentName,
      classCode: currentClass.code,
      classTitle: currentClass.title,
      schedule: currentClass.schedule,
      teacherKey: clsEntry.teacherKey,
      teacherDisplayName: clsEntry.teacherDisplayName,
      isArchived: currentClass.isArchived,
      rowIndex: idx + 1
    });
  }

  let nextTeacherSeq = Math.max(45, maxTeacherSeq + 1);
  const defaultPassword = String(options.defaultPassword || '12345678');

  const teachers: BulkImportParsedTeacher[] = [];
  for (const tEntry of teachersByKey.values()) {
    if (tEntry.preferredCode && tEntry.preferredEmail) {
      tEntry.code = tEntry.preferredCode;
      tEntry.email = tEntry.preferredEmail;
      tEntry.isExisting =
        existingCodeOrEmailSet.has(tEntry.preferredCode) ||
        existingCodeOrEmailSet.has(tEntry.preferredEmail) ||
        existingTeacherByKey.has(tEntry.key);
    } else {
      const existingMatch = existingTeacherByKey.get(tEntry.key);
      if (existingMatch && existingMatch.code && existingMatch.email) {
        tEntry.code = existingMatch.code;
        tEntry.email = existingMatch.email;
        tEntry.isExisting = true;
      } else {
        const code = `GV${String(nextTeacherSeq).padStart(3, '0')}`;
        const email = `${code.toLowerCase()}@khongtunhi.com`;
        nextTeacherSeq += 1;
        tEntry.code = code;
        tEntry.email = email;
        tEntry.isExisting = false;
      }
    }
    tEntry.defaultPassword = defaultPassword;
    teachers.push(tEntry);
  }
  teachers.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  for (const cls of classesMap.values()) {
    const tEntry = teachersByKey.get(cls.teacherKey);
    if (tEntry) {
      cls.teacherCode = tEntry.code;
      cls.teacherEmail = tEntry.email;
      cls.teacherDisplayName = tEntry.name;
    }
  }

  const candidatesByClassAndName = new Map<string, typeof existingStudentCandidates>();
  const candidatesByPhoneAndName = new Map<string, typeof existingStudentCandidates>();
  const candidatesByEmail = new Map<string, (typeof existingStudentCandidates)[number]>();
  for (const c of existingStudentCandidates) {
    const mapKey = `${c.classCode}|${c.normName}`;
    let list = candidatesByClassAndName.get(mapKey);
    if (!list) {
      list = [];
      candidatesByClassAndName.set(mapKey, list);
    }
    list.push(c);

    if (c.cleanPhone) {
      const phoneKey = `${c.cleanPhone}|${c.normName}`;
      let phoneList = candidatesByPhoneAndName.get(phoneKey);
      if (!phoneList) {
        phoneList = [];
        candidatesByPhoneAndName.set(phoneKey, phoneList);
      }
      phoneList.push(c);
    }

    if (c.email && !candidatesByEmail.has(c.email)) {
      candidatesByEmail.set(c.email, c);
    }
  }

  let nextStudentSeq = maxStudentSeq + 1;
  const students: BulkImportParsedStudent[] = rawStudents.map((stu) => {
    const stuClass = String(stu.classCode || '').trim().toUpperCase();
    const stuNormName = stripViAccents(String(stu.name || ''))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const stuPhone = String(stu.phone || '').trim();
    const rowEmailProbe = [stu.phone, stu.parentName]
      .map((v) => String(v || '').trim().toLowerCase())
      .find((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
    const candidateBucket = candidatesByClassAndName.get(`${stuClass}|${stuNormName}`) || [];
    const crossClassPhoneBucket = stuPhone
      ? candidatesByPhoneAndName.get(`${stuPhone}|${stuNormName}`) || []
      : [];

    let matchedCand: (typeof existingStudentCandidates)[number] | undefined;
    if (rowEmailProbe) {
      const byEmail = candidatesByEmail.get(rowEmailProbe);
      if (byEmail && !byEmail.used) {
        matchedCand = byEmail;
      }
    }
    if (!matchedCand && stuPhone) {
      matchedCand = candidateBucket.find(
        (c) => !c.used && c.cleanPhone === stuPhone
      );
    }
    if (!matchedCand && stuPhone) {
      matchedCand = crossClassPhoneBucket.find(
        (c) => !c.used && c.cleanPhone === stuPhone
      );
    }
    if (!matchedCand) {
      matchedCand = candidateBucket.find(
        (c) => !c.used && (!c.cleanPhone || !stuPhone)
      );
    }

    let code = '';
    let email = '';
    if (matchedCand) {
      matchedCand.used = true;
      email = matchedCand.email;
      if (matchedCand.code) {
        code = matchedCand.code;
      } else {
        code = `2026${String(nextStudentSeq).padStart(4, '0')}`;
        nextStudentSeq += 1;
      }
    } else {
      code = `2026${String(nextStudentSeq).padStart(4, '0')}`;
      email = `${code}@khongtunhi.com`;
      nextStudentSeq += 1;
    }

    const tEntry = teachersByKey.get(stu.teacherKey);
    return {
      code,
      email,
      name: stu.name,
      phone: stu.phone,
      parentName: stu.parentName,
      classCode: stu.classCode,
      classTitle: stu.classTitle,
      schedule: stu.schedule,
      teacherCode: tEntry?.code || '',
      teacherEmail: tEntry?.email || '',
      teacherName: tEntry?.name || stu.teacherDisplayName || trStatic('Chưa phân công', 'Unassigned', lang),
      status: stu.isArchived ? 'archived' : 'active',
      defaultPassword,
      rowIndex: stu.rowIndex
    };
  });

  const classes = Array.from(classesMap.values());
  return {
    classes,
    teachers,
    students,
    warnings,
    summary: {
      classCount: classes.length,
      activeClassCount: classes.filter((c) => !c.isArchived).length,
      archivedClassCount: classes.filter((c) => c.isArchived).length,
      teacherCount: teachers.length,
      studentCount: students.length,
      activeStudentCount: students.filter((s) => s.status !== 'archived').length,
      archivedStudentCount: students.filter((s) => s.status === 'archived').length,
      warningCount: warnings.length,
      defaultPassword
    }
  };
}

export const KTN_CENTER_SAMPLE_CSV: string = [
  'LỚP · LỊCH HỌC,GIÁO VIÊN,HỌC SINH,SĐT,PHỤ HUYNH',
  '"LỘ MINI 23 · Nhóm 1\nT5 - CN 19H-20H",Cô Hà Thùy,Nguyễn Minh An,0900000001,Phụ huynh An',
  ',,Trần Bảo Ngọc,0900000002d,Phụ huynh Ngọc',
  '"LỘ MINI 23 · Nhóm 2\nT3 20H-21H",Cô Hà Thùy,Lê Gia Huy,0900000003,Phụ huynh Huy',
  '"LỘ 2 · Nhóm 2\nT2 - T4 20H-21H",Cô Đặng Thùy Dương,Phạm Tuệ Minh,0900000004,Phụ huynh Minh',
  '"LỘ 2 · Nhóm 13\nT2 - T5 20-21H",Cô Đặng Thùy Dương,Vũ Khánh Vy,0900000005n,Phụ huynh Vy',
  '"LỘ 2 · Nhóm 18\nT4-T6 20H-21H",Cô Phương Thảo,Đỗ Nhật Nam,900000006,Phụ huynh Nam',
  '"LỘ 5 · Nhóm 1\nT6 19h30-20h30",Cô Đặng Thùy Dương,Hoàng Thảo Chi,0900000007,Phụ huynh Chi',
  '"HSK · Nhóm 7\nT3-5 20h-21h",Cô Đặng Thùy Dương,Bùi Đức Anh,0900000008,Phụ huynh Anh',
  '"HSK · Nhóm 16\nT7 8H-10H",Cô Hà Thùy,Đặng Gia Hân,0900000009,Phụ huynh Hân',
  '"LỚP 1 BUỔI-TUẦN · Nhóm 1\nT7 9H30-10H30",Cô Thu Phương,Ngô Quỳnh Anh,0900000010,Phụ huynh Quỳnh',
  '"LỚP 1-1 · Nhóm 1\nT2-T4 20h",Cô Linh Chi,0900000011,,Khánh Ngân (Mẫu)',
  '"BẢO LƯU · Nhóm 1\nTạm nghỉ",Chưa phân công,Lê Tạm Nghỉ,0900000012,Phụ huynh Nghỉ',
].join('\r\n');

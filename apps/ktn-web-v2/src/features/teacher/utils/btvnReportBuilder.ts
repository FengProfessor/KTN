import { sanitizeMeetingUrl } from '@/lib/utils';
import { formatVnDateShort } from './scheduleCalendarUtils';
import type {
  KtnHomework,
  KtnSessionExercise,
  KtnTeacherSheetStudent,
} from '@/types/ktn.types';

export interface ClassSessionParentReportInput {
  className?: string | null;
  classCode: string;
  sessionNum: number;
  sessionDate?: string | null;
  recordingUrl?: string | null;
  exercises?: KtnSessionExercise[] | null;
  students: Array<Pick<KtnTeacherSheetStudent, 'email' | 'name' | 'code'>>;
  attendanceByEmail: Map<string, string> | Record<string, string>;
  homeworksByEmailSession:
    | Map<string, KtnHomework | KtnHomework[]>
    | Record<string, KtnHomework | KtnHomework[]>;
}

function readLookup<T>(
  source: Map<string, T> | Record<string, T> | undefined | null,
  keys: string[]
): T | undefined {
  if (!source) return undefined;
  if (source instanceof Map) {
    for (const k of keys) {
      if (source.has(k)) return source.get(k);
    }
    return undefined;
  }
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(source, k)) {
      return source[k];
    }
  }
  return undefined;
}

function normalizeAttendanceStatus(raw?: string | null): 'present' | 'late' | 'absent_excused' | 'absent_unexcused' | '' {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'present' || s === 'p' || s === '1' || s === 'co_mat' || s === 'có mặt') return 'present';
  if (s === 'late' || s === 'l' || s === 'muon' || s === 'đi muộn') return 'late';
  if (s === 'absent_excused' || s === 'excused' || s === 'e' || s === 'phep') return 'absent_excused';
  if (s === 'absent_unexcused' || s === 'absent' || s === 'a' || s === 'vang') return 'absent_unexcused';
  return '';
}

function formatHomeworkItemSummary(hw: KtnHomework, includeExerciseLabel: boolean): string {
  const exLabel =
    includeExerciseLabel && Number(hw.lesson_num || 0) >= 100
      ? `Bài ${Number(hw.lesson_num) % 100}: `
      : '';
  if (hw.status === 'graded') {
    const scorePart =
      hw.score !== null && hw.score !== undefined ? `${hw.score}/10` : 'Đã chấm';
    return `${exLabel}${scorePart}`;
  }
  if (hw.status === 'revision_requested') {
    return `${exLabel}Cần sửa lại`;
  }
  return `${exLabel}Đã nộp (chờ chấm)`;
}

/**
 * Builds a concise Vietnamese session summary & homework report ready to paste into Zalo parent groups.
 */
export function buildClassSessionParentReport({
  className,
  classCode,
  sessionNum,
  sessionDate,
  recordingUrl,
  exercises,
  students,
  attendanceByEmail,
  homeworksByEmailSession,
}: ClassSessionParentReportInput): string {
  const cleanCode = String(classCode || '').trim().toUpperCase();
  const cleanName = String(className || '').trim();
  const classHeader =
    cleanName && cleanName.toUpperCase() !== cleanCode
      ? `${cleanCode} (${cleanName})`
      : cleanCode;

  const lines: string[] = [`📋 BÁO CÁO BUỔI ${sessionNum} - LỚP ${classHeader}`];

  const cleanDate = String(sessionDate || '').trim().slice(0, 10);
  if (cleanDate) {
    lines.push(`📅 Ngày học: ${formatVnDateShort(cleanDate)}`);
  }

  let presentCount = 0;
  let markedCount = 0;
  const lateNames: string[] = [];
  const excusedNames: string[] = [];
  const unexcusedNames: string[] = [];

  for (const stu of students) {
    const emailLower = String(stu.email || '').trim().toLowerCase();
    const rawAtt = readLookup(attendanceByEmail, [
      `${emailLower}|${sessionNum}`,
      emailLower,
      String(stu.email || '').trim(),
    ]);
    const att = normalizeAttendanceStatus(rawAtt);
    if (!att) continue;
    markedCount += 1;
    if (att === 'present') presentCount += 1;
    else if (att === 'late') lateNames.push(stu.name);
    else if (att === 'absent_excused') excusedNames.push(stu.name);
    else if (att === 'absent_unexcused') unexcusedNames.push(stu.name);
  }

  const absentTotal = excusedNames.length + unexcusedNames.length;
  if (students.length === 0) {
    lines.push('👥 Sĩ số: 0 HS (Lớp chưa có học viên)');
  } else if (markedCount === 0) {
    lines.push(`👥 Sĩ số: ${students.length} HS (Chưa điểm danh)`);
  } else {
    lines.push(
      `👥 Sĩ số: ${students.length} HS | Có mặt: ${presentCount} | Muộn: ${lateNames.length} | Vắng: ${absentTotal}`
    );
    if (lateNames.length > 0) {
      lines.push(`   • Đi muộn: ${lateNames.join(', ')}`);
    }
    if (excusedNames.length > 0) {
      lines.push(`   • Nghỉ có phép: ${excusedNames.join(', ')}`);
    }
    if (unexcusedNames.length > 0) {
      lines.push(`   • Vắng: ${unexcusedNames.join(', ')}`);
    }
  }

  const safeRecUrl = recordingUrl ? sanitizeMeetingUrl(recordingUrl) : '';
  if (safeRecUrl) {
    lines.push(`🎥 Video xem lại: ${safeRecUrl}`);
  }

  const publishedExercises = (Array.isArray(exercises) ? exercises : []).filter(
    (ex) => ex && ex.status !== 'draft'
  );
  if (publishedExercises.length > 0) {
    lines.push('');
    lines.push('📝 Đề BTVN:');
    publishedExercises.forEach((ex, idx) => {
      const exTitle = String(ex.title || `Bài ${idx + 1}`).trim();
      const exPrompt = String(ex.prompt || '').trim();
      lines.push(exPrompt ? `- ${exTitle}: ${exPrompt}` : `- ${exTitle}`);
    });
  }

  const submittedEntries: Array<{ name: string; summary: string }> = [];
  const unsubmittedNames: string[] = [];

  for (const stu of students) {
    const emailLower = String(stu.email || '').trim().toLowerCase();
    const rawHw = readLookup(homeworksByEmailSession, [
      `${emailLower}|${sessionNum}`,
      emailLower,
      String(stu.email || '').trim(),
    ]);
    const hwItems = Array.isArray(rawHw) ? rawHw : rawHw ? [rawHw] : [];
    if (hwItems.length > 0) {
      const multi = hwItems.length > 1;
      const summary = hwItems
        .map((hw) => formatHomeworkItemSummary(hw, multi))
        .join('; ');
      submittedEntries.push({ name: stu.name, summary });
    } else {
      unsubmittedNames.push(stu.name);
    }
  }

  lines.push('');
  if (publishedExercises.length === 0 && submittedEntries.length === 0) {
    lines.push('📝 BTVN: Chưa giao BTVN cho buổi này.');
  } else {
    lines.push(`✅ Đã nộp BTVN (${submittedEntries.length}/${students.length}):`);
    if (submittedEntries.length === 0) {
      lines.push('- Chưa có học viên nào nộp.');
    } else {
      for (const entry of submittedEntries) {
        lines.push(`- ${entry.name}: ${entry.summary}`);
      }
    }
    if (unsubmittedNames.length > 0) {
      lines.push(`⏳ Chưa nộp BTVN (${unsubmittedNames.length}): ${unsubmittedNames.join(', ')}`);
    } else if (students.length > 0) {
      lines.push('🎉 Cả lớp đã hoàn thành nộp BTVN!');
    }
  }

  return lines.join('\n');
}

import { useCallback } from 'react';
import { useUiStore } from '@/stores/useUiStore';
import {
  APP_LANGUAGE_COOKIE_KEY,
  APP_LANGUAGE_STORAGE_KEY,
  persistLanguage,
  readInitialLanguage,
  syncDocumentLang,
  syncDocumentTitle,
  type AppLanguage,
} from './langStorage';

export {
  APP_LANGUAGE_COOKIE_KEY,
  APP_LANGUAGE_STORAGE_KEY,
  persistLanguage,
  readInitialLanguage,
  syncDocumentLang,
  syncDocumentTitle,
  type AppLanguage,
};

export function getCurrentLang(): AppLanguage {
  return useUiStore.getState().lang;
}

export function trStatic(vi: string, en: string, langOverride?: AppLanguage): string {
  const lang = langOverride ?? getCurrentLang();
  return lang === 'en' ? en : vi;
}

export function useI18n() {
  const lang = useUiStore((s) => s.lang);
  const setLang = useUiStore((s) => s.setLang);
  const toggleLang = useUiStore((s) => s.toggleLang);
  const isEn = lang === 'en';
  const tr = useCallback((vi: string, en: string) => (isEn ? en : vi), [isEn]);
  return { lang, isEn, setLang, toggleLang, tr };
}

export function translateDayLabel(label?: string | null, langOverride?: AppLanguage): string {
  const raw = String(label || '');
  const lang = langOverride ?? getCurrentLang();
  if (lang !== 'en' || !raw) return raw;

  return raw
    .replace(/\bThứ\s*Hai\b/gi, 'Mon')
    .replace(/\bThứ\s*Ba\b/gi, 'Tue')
    .replace(/\bThứ\s*Tư\b/gi, 'Wed')
    .replace(/\bThứ\s*Năm\b/gi, 'Thu')
    .replace(/\bThứ\s*Sáu\b/gi, 'Fri')
    .replace(/\bThứ\s*Bảy\b/gi, 'Sat')
    .replace(/\bChủ\s*Nhật\b/gi, 'Sun')
    .replace(/\bThứ\s*2\b/gi, 'Mon')
    .replace(/\bThứ\s*3\b/gi, 'Tue')
    .replace(/\bThứ\s*4\b/gi, 'Wed')
    .replace(/\bThứ\s*5\b/gi, 'Thu')
    .replace(/\bThứ\s*6\b/gi, 'Fri')
    .replace(/\bThứ\s*7\b/gi, 'Sat')
    .replace(/\bT2\b/g, 'Mon')
    .replace(/\bT3\b/g, 'Tue')
    .replace(/\bT4\b/g, 'Wed')
    .replace(/\bT5\b/g, 'Thu')
    .replace(/\bT6\b/g, 'Fri')
    .replace(/\bT7\b/g, 'Sat')
    .replace(/\bCN\b/g, 'Sun');
}

export function translateScheduleText(text?: string | null, langOverride?: AppLanguage): string {
  const raw = String(text || '');
  const lang = langOverride ?? getCurrentLang();
  if (lang !== 'en' || !raw) return raw;

  const trimmed = raw.trim();
  if (trimmed === 'Chưa có lịch học chính thức') return 'Official schedule pending';
  if (trimmed === 'Chưa phân công giáo viên') return 'No teacher assigned yet';
  if (trimmed === 'Chưa xếp lớp') return 'Unassigned';

  let out = translateDayLabel(trimmed, 'en');
  out = out
    .replace(/\bCa\s+tối\b/gi, 'Evening')
    .replace(/\bCa\s+sáng\b/gi, 'Morning')
    .replace(/\bCa\s+chiều\b/gi, 'Afternoon')
    .replace(/\bHằng\s+tuần\b/gi, 'Weekly')
    .replace(/\bMỗi\s+tuần\b/gi, 'Weekly')
    .replace(/\bLớp\s+trực\s+tiếp\b/gi, 'Live Class')
    .replace(/\bLớp\s+/gi, 'Class ')
    .replace(/\bBuổi\s+(\d+)/gi, 'Session $1')
    .replace(/\bBài\s+(\d+)/gi, 'Lesson $1')
    .replace(/\bChưa\s+có\s+lịch\s+học\s+chính\s+thức\b/gi, 'Official schedule pending')
    .replace(/\bChưa\s+phân\s+công\s+giáo\s+viên\b/gi, 'No teacher assigned yet');
  return out;
}

export function translateRoleLabel(role?: string | null, langOverride?: AppLanguage): string {
  const lang = langOverride ?? getCurrentLang();
  const r = String(role || '').toLowerCase();
  if (r === 'teacher') return lang === 'en' ? 'Teacher' : 'Giáo viên';
  if (r === 'admin') return lang === 'en' ? 'Admin' : 'Quản lý';
  if (r === 'advisor') return lang === 'en' ? 'Advisor' : 'Tư vấn viên';
  if (r === 'writer') return lang === 'en' ? 'Writer' : 'Người viết bài';
  return lang === 'en' ? 'Student' : 'Học viên';
}

export function translateCourseTitle(title?: string | null, langOverride?: AppLanguage): string {
  const raw = String(title || '');
  const lang = langOverride ?? getCurrentLang();
  if (lang !== 'en' || !raw) return raw;

  const exactMap: Record<string, string> = {
    'Khóa học Tiêu Chuẩn New HSK 1 (3.0)': 'Standard New HSK 1 (3.0) Course',
    'Khóa học Tiêu Chuẩn New HSK 2 (3.0)': 'Standard New HSK 2 (3.0) Course',
    'Khóa học Tiêu Chuẩn New HSK 3 (3.0)': 'Standard New HSK 3 (3.0) Course',
    'Chinese For Kids (Khóa học cho bé 5 – 6 tuổi)': 'Chinese For Kids (Ages 5–6)',
    'Chinh phục YCT 1 cho học sinh Tiểu học': 'Conquer YCT 1 for Primary Students',
    'Khóa học HSK 1 (Giáo trình chuẩn Hán ngữ)': 'HSK 1 Standard Chinese Course',
    'Khóa học tiếng Trung Khổng Tử Nhí': 'Khong Tu Nhi Chinese Course',
    'Khóa học HSK1': 'HSK1 Course',
  };
  if (exactMap[raw.trim()]) return exactMap[raw.trim()];

  return raw
    .replace(/^Khóa\s+học\s+Tiêu\s+Chuẩn\s+New\s+HSK\s+(\d+)\s*\(3\.0\)$/i, 'Standard New HSK $1 (3.0) Course')
    .replace(/^Khóa\s+học\s+tiếng\s+Trung\s+/i, 'Chinese Course ')
    .replace(/^Khóa\s+học\s+/i, '')
    .replace(/\bBài\s+(\d+):/gi, 'Lesson $1:');
}

export function translateNotificationItem<
  T extends { type?: string; eventType?: string; title?: string; body?: string; actionLabel?: string }
>(notif: T, langOverride?: AppLanguage): T {
  const lang = langOverride ?? getCurrentLang();
  if (lang !== 'en') return notif;

  let title = String(notif.title || '');
  let body = String(notif.body || '');
  let actionLabel = notif.actionLabel ? String(notif.actionLabel) : notif.actionLabel;

  title = title
    // Concise push/feed patterns
    .replace(/^📌\s*Ghim\s*·\s*(.+)$/i, '📌 Pinned · $1')
    .replace(/^Lớp\s+([^\s(]+)(?:\s+\((\d+)\s+mới\))?$/i, (_, cls, cnt) =>
      cnt ? `Class ${cls} (${cnt} new)` : `Class ${cls}`
    )
    .replace(/^(.+?)\s+\((\d+)\s+mới\)$/i, '$1 ($2 new)')
    .replace(/^Sắp vào lớp\s*·\s*(.+)$/i, 'Starting soon · $1')
    .replace(/^Sắp chốt công tháng\s*·\s*(.+)$/i, 'Month-end cutoff · $1')
    .replace(/^Chưa chấm công\s*·\s*(.+)$/i, 'Unconfirmed · $1')
    .replace(/^Sắp chốt công tháng:\s*Xác nhận buổi dạy lớp\s+(.+)$/i, 'Month-end cutoff soon: Confirm session for class $1')
    .replace(/^Nhắc xác nhận hoàn thành buổi dạy\s*·\s*(.+)$/i, 'Confirm completed session · $1')
    .replace(/^Tạm nghỉ\s*·\s*(.+)$/i, 'Postponed · $1')
    .replace(/^Nghỉ lễ\s*·\s*(.+)$/i, 'Holiday · $1')
    .replace(/^Lịch mới\s*·\s*(.+)$/i, 'New schedule · $1')
    .replace(/^Bài tập mới\s*·\s*(.+)$/i, 'New homework · $1')
    .replace(/^Nộp bài\s*·\s*(.+)$/i, 'Submitted · $1')
    .replace(/^Đã chấm\s*·\s*(.+)$/i, 'Graded · $1')
    .replace(/^Cần sửa bài tập$/i, 'Revision needed')
    .replace(/^Đã nhận xét bài tập$/i, 'Feedback posted')
    .replace(/^Đã vào lớp\s+(.+)$/i, 'Joined class $1')
    .replace(/^Nhận lớp\s*·\s*(.+)$/i, 'Assigned · $1')
    .replace(/^Gỡ phân công\s*·\s*(.+)$/i, 'Unassigned · $1')
    .replace(/^Hỏi đáp\s*·\s*(.+)$/i, 'Q&A · $1')
    .replace(/^Đang xử lý\s*·\s*(.+)$/i, 'In progress · $1')
    .replace(/^(🎥\s*)?(.+?)\s+đã giải đáp$/i, (_, icon, who) => `${icon || ''}${who} replied`)
    .replace(/^Đã mở\s*·\s*(.+)$/i, 'Unlocked · $1')
    .replace(/^Đã duyệt mở khóa$/i, 'Course unlock approved')
    .replace(/^Từ chối mở khóa$/i, 'Course unlock declined')
    .replace(/^Chờ duyệt mở khóa$/i, 'Course unlock pending')
    .replace(/^Đơn mới chờ duyệt$/i, 'Order pending approval')
    .replace(/^Đơn đã duyệt$/i, 'Order approved')
    .replace(/^Thông báo mới$/i, 'New notification')
    // Legacy compatibility patterns
    .replace(/^Cô Linh vừa chấm bài của con$/i, 'Ms. Linh just graded your homework')
    .replace(/^(.+?)\s+vừa chấm bài của (?:con|bạn|em)$/i, '$1 just graded your homework')
    .replace(/^Tin nhắn mới từ\s+(.+)$/i, 'New message from $1')
    .replace(/^Cô giáo giao bài tập mới$/i, 'Teacher assigned new homework')
    .replace(/^Giáo viên vừa giao bài tập mới$/i, 'Teacher assigned new homework')
    .replace(/^Nhắc lịch học$/i, 'Class schedule reminder')
    .replace(/^Cập nhật lịch học$/i, 'Schedule update')
    .replace(/^Cập nhật phân công lớp/i, 'Class assignment update')
    .replace(/^Học viên vừa nộp bài tập$/i, 'Student submitted homework')
    .replace(/^Câu hỏi mới trong bài học$/i, 'New lesson Q&A question')
    .replace(/^Có câu trả lời mới cho câu hỏi của (?:bạn|em|con)$/i, 'New reply to your question')
    .replace(/^Bạn được phân công lớp mới(?:\s*(?::|-)\s*(.+))?$/i, (_, rest) =>
      rest ? `Assigned to a new class: ${rest}` : 'Assigned to a new class'
    )
    .replace(/^Bạn đã được thêm vào lớp\s+(.+)$/i, 'You were added to class $1')
    .replace(/^Thay đổi giáo viên chủ nhiệm(?:\s*(?::|-)\s*(.+))?$/i, (_, rest) =>
      rest ? `Homeroom teacher changed: ${rest}` : 'Homeroom teacher changed'
    )
    .replace(/^Thay đổi phân công(?:\s*(?::|-)\s*(.+))?$/i, (_, rest) =>
      rest ? `Class assignment updated: ${rest}` : 'Class assignment updated'
    )
    .replace(/^Lịch học lớp\s+(.+?)\s+đã cập nhật$/i, 'Schedule for class $1 updated')
    .replace(/^Sắp đến giờ học(?:\s+lớp\s+(.+))?$/i, (_, cls) =>
      cls ? `Upcoming class: ${cls}` : 'Upcoming class reminder'
    )
    .replace(/^Tin nhắn mới trong\s+(?:Nhóm\s+)?lớp\s+(.+)$/i, 'New message in class $1')
    .replace(/^Bài tập mới(?:\s+lớp\s+(.+))?$/i, (_, cls) =>
      cls ? `New homework for class ${cls}` : 'New homework'
    )
    .replace(/^Lớp\s+(.+?)\s+sắp bắt đầu$/i, 'Class $1 is starting soon');

  body = body
    .replace(
      /^Buổi\s+([^\s]+)\s+\(([^)]+)\)\s+đã xong\.\s*Bấm\s+Đã dạy\s+để tính công tháng này\.$/i,
      (_, dt, time) => `Session ${dt} (${time}) ended. Tap Taught to count toward payroll.`
    )
    .replace(
      /^Buổi\s+([^\s]+)\s+\(([^)]+)\)\s+chưa chấm công\.\s*Sắp chốt tháng,\s*thầy\/cô bấm\s+Đã dạy\s+sớm nhé\.$/i,
      (_, dt, time) => `Session ${dt} (${time}) is unconfirmed. Month-end cutoff soon — please tap Taught.`
    )
    .replace(
      /^Buổi học ngày\s+([^\s]+)\s+\(([^)]+)\)\s+(?:lớp|Class)\s+([^\s]+)\s+đã kết thúc nhưng chưa được tích\s+"Hoàn thành buổi học"\.\s*Cô vui lòng xác nhận để buổi dạy được tính vào bảng chấm công tháng\.(?:\s*(.*))?$/i,
      (_, dt, time, cls, tail) =>
        `Session on ${dt} (${time}) for class ${cls} ended and hasn't been marked completed. Please confirm so it counts toward this month's attendance.${tail ? ` ${tail}` : ''}`
    )
    .replace(/Sắp chốt công cuối tháng,\s*vui lòng hoàn tất sớm\.?/gi, 'Month-end cutoff is approaching, please complete soon.')
    .replace(/Sắp hết tháng,\s*cô xác nhận sớm giúp trung tâm nhé\.?/gi, 'Month-end is approaching, please confirm early to help the center.');

  body = translateScheduleText(body, 'en')
    .replace(/^Bắt đầu lúc\s+([^\s(]+)\s+\(còn\s+(\d+)\s+phút\)$/i, 'Starts at $1 (in $2 min)')
    .replace(/\bBuổi\s+(\d{1,2}\/\d{1,2})/gi, 'Session $1')
    .replace(/·\s*Bù\s+/gi, '· Makeup ')
    .replace(/(\d+)\s+bài\)/gi, '$1 tasks)')
    .replace(/^Xem lịch học và nhóm lớp\.$/i, 'View schedule and class chat.')
    .replace(/^Xem lịch dạy và nhóm lớp\.$/i, 'View teaching schedule and class chat.')
    .replace(/^Lớp đã chuyển sang giáo viên khác\.$/i, 'Class was reassigned to another teacher.')
    .replace(/^Chạm để bắt đầu học ngay\.$/i, 'Tap to start learning now.')
    .replace(/^Chạm để xem chi tiết\.$/i, 'Tap to view details.')
    .replace(/\bGV:\s*/gi, 'Teacher: ')
    .replace(/📷\s*Hình ảnh/g, '📷 Image')
    .replace(/📎\s*Tệp đính kèm/g, '📎 Attachment')
    .replace(/\[Đã đính kèm tệp:\s*([^\]]+)\]/gi, '[Attached file: $1]')
    .replace(/\[Đã (?:gửi|đính kèm) (?:ảnh|hình ảnh)(?::\s*([^\]]*))?\]/gi, (_, name) =>
      name ? `[Attached image: ${name}]` : '[Attached image]'
    )
    .replace(/\[Ảnh đính kèm\]/gi, '[Attached image]')
    .replace(/\[Đã gửi video:\s*([^\]]+)\]/gi, '[Sent video: $1]')
    .replace(/(\d+(?:[.,]\d+)?)\s*\/\s*10\s*điểm/gi, '$1/10 pts')
    .replace(/(\d+)\s*điểm\b/gi, '$1 pts')
    .replace(/\bGiáo viên chủ nhiệm\b/gi, 'Homeroom teacher')
    .replace(/\bGiáo viên\b/gi, 'Teacher')
    .replace(/\bHọc viên\b/gi, 'Student')
    .replace(/\bChủ đề:/gi, 'Topic:')
    .replace(/\bHạn nộp:/gi, 'Due:')
    .replace(/\bThu âm\b/gi, 'Recording');

  if (actionLabel) {
    actionLabel = actionLabel
      .replace(/^Xem chi tiết$/i, 'View details')
      .replace(/^Chấm công ngay$/i, 'Confirm now')
      .replace(/^Xác nhận buổi dạy$/i, 'Confirm session')
      .replace(/^Xem buổi học$/i, 'View session')
      .replace(/^Mở bài học$/i, 'Open lesson')
      .replace(/^Xem bài chấm$/i, 'View grade')
      .replace(/^Trả lời$/i, 'Reply')
      .replace(/^Xem lớp$/i, 'View class')
      .replace(/^Mở lớp(?:\s+([A-Z0-9_-]+))?$/i, (_, c) => (c ? `Open class ${c}` : 'Open class'))
      .replace(/^Mở nhóm chat$/i, 'Open chat')
      .replace(/^Làm bài tập$/i, 'Do homework')
      .replace(/^Vào lớp$/i, 'Open class')
      .replace(/^Xem tin nhắn$/i, 'View chat')
      .replace(/^Mở$/i, 'Open');
  }

  return {
    ...notif,
    title,
    body,
    actionLabel,
  };
}

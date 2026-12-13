import { trStatic, type AppLanguage } from '@/i18n';
import type { KtnClassItem } from '@/types/ktn.types';

export type KtnClassWithCounts = KtnClassItem & {
  student_count?: number;
  studentCount?: number;
  activeStudentCount?: number;
  studentsCount?: number;
  students_count?: number;
  roomId?: string;
};

export const VALID_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AdminOrderFilterKey =
  | 'all'
  | 'new'
  | 'not_called'
  | 'called_awaiting_payment'
  | 'paid_awaiting_approval'
  | 'activated'
  | 'needs_error_handling'
  | 'cancelled_refunded';

export function getOrderFilterOptions(
  lang: AppLanguage
): Array<{ id: AdminOrderFilterKey; label: string }> {
  return [
    { id: 'all', label: trStatic('Tất cả đơn', 'All orders', lang) },
    { id: 'new', label: trStatic('Đơn mới', 'New', lang) },
    { id: 'not_called', label: trStatic('Chưa gọi', 'Not called', lang) },
    {
      id: 'called_awaiting_payment',
      label: trStatic('Đã gọi, chờ thanh toán', 'Called, awaiting payment', lang),
    },
    {
      id: 'paid_awaiting_approval',
      label: trStatic('Đã nhận thanh toán, chờ duyệt', 'Paid, awaiting approval', lang),
    },
    { id: 'activated', label: trStatic('Đã kích hoạt', 'Activated', lang) },
    {
      id: 'needs_error_handling',
      label: trStatic('Cần xử lý lỗi', 'Needs attention', lang),
    },
    {
      id: 'cancelled_refunded',
      label: trStatic('Đã hủy/hoàn tiền', 'Cancelled / Refunded', lang),
    },
  ];
}

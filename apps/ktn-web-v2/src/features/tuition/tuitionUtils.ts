import type {
  KtnClassTuitionRollup,
  KtnClassTuitionStatus,
  KtnTuitionEffectiveStatus,
  KtnTuitionStudentRow,
} from '@/types/ktn.types';

export function formatTuitionVnd(amount: number | undefined | null): string {
  const safe = Math.max(0, Math.round(Number(amount || 0) || 0));
  return `${safe.toLocaleString('vi-VN')}đ`;
}

export interface TuitionStatusBadgeMeta {
  labelVi: string;
  labelEn: string;
  pillClass: string;
  dotClass: string;
}

export function getClassTuitionBadgeMeta(status: KtnClassTuitionStatus): TuitionStatusBadgeMeta {
  switch (status) {
    case 'paid_full':
      return {
        labelVi: 'Đã thu đủ',
        labelEn: 'Fully paid',
        pillClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        dotClass: 'bg-emerald-600',
      };
    case 'overdue':
      return {
        labelVi: 'Có HS quá hạn phí',
        labelEn: 'Overdue tuition',
        pillClass: 'border-rose-300 bg-rose-50 text-rose-900',
        dotClass: 'bg-rose-600',
      };
    case 'due_soon':
      return {
        labelVi: 'Sắp đến hạn thu phí',
        labelEn: 'Due soon',
        pillClass: 'border-amber-300 bg-amber-50 text-amber-900',
        dotClass: 'bg-amber-500',
      };
    case 'collecting':
      return {
        labelVi: 'Đang theo dõi thu phí',
        labelEn: 'Collecting',
        pillClass: 'border-sky-200 bg-sky-50 text-sky-900',
        dotClass: 'bg-sky-600',
      };
    default:
      return {
        labelVi: 'Chưa đặt lịch thu phí',
        labelEn: 'Not configured',
        pillClass: 'border-stone-200 bg-stone-50 text-stone-600',
        dotClass: 'bg-stone-400',
      };
  }
}

export function getStudentTuitionBadgeMeta(
  status: KtnTuitionEffectiveStatus,
  daysUntilDue?: number | null
): TuitionStatusBadgeMeta {
  switch (status) {
    case 'paid':
      return {
        labelVi: 'Đã đóng',
        labelEn: 'Paid',
        pillClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        dotClass: 'bg-emerald-600',
      };
    case 'exempt':
      return {
        labelVi: 'Miễn giảm',
        labelEn: 'Exempt',
        pillClass: 'border-stone-200 bg-stone-100 text-stone-700',
        dotClass: 'bg-stone-500',
      };
    case 'overdue': {
      const days = typeof daysUntilDue === 'number' ? Math.abs(daysUntilDue) : 0;
      return {
        labelVi: days > 0 ? `Quá hạn ${days} ngày` : 'Quá hạn phí',
        labelEn: days > 0 ? `${days}d overdue` : 'Overdue',
        pillClass: 'border-rose-300 bg-rose-50 text-rose-900',
        dotClass: 'bg-rose-600',
      };
    }
    case 'due_today':
      return {
        labelVi: 'Hạn hôm nay',
        labelEn: 'Due today',
        pillClass: 'border-rose-300 bg-rose-50 text-rose-900',
        dotClass: 'bg-rose-600',
      };
    case 'due_soon':
      return {
        labelVi:
          typeof daysUntilDue === 'number' && daysUntilDue > 0
            ? `Còn ${daysUntilDue} ngày`
            : 'Sắp đến hạn',
        labelEn:
          typeof daysUntilDue === 'number' && daysUntilDue > 0
            ? `Due in ${daysUntilDue}d`
            : 'Due soon',
        pillClass: 'border-amber-300 bg-amber-50 text-amber-900',
        dotClass: 'bg-amber-500',
      };
    case 'partial':
      return {
        labelVi: 'Đóng 1 phần',
        labelEn: 'Partial',
        pillClass: 'border-sky-200 bg-sky-50 text-sky-900',
        dotClass: 'bg-sky-600',
      };
    case 'upcoming':
      return {
        labelVi: 'Chưa đến hạn',
        labelEn: 'Upcoming',
        pillClass: 'border-stone-200 bg-white text-stone-700',
        dotClass: 'bg-stone-400',
      };
    default:
      return {
        labelVi: 'Chưa đặt hạn',
        labelEn: 'No due date',
        pillClass: 'border-stone-200 bg-stone-50 text-stone-500',
        dotClass: 'bg-stone-300',
      };
  }
}

export function buildTuitionZaloReminderText(
  cls: Pick<KtnClassTuitionRollup, 'classCode' | 'className' | 'cycleLabel'>,
  stu: Pick<KtnTuitionStudentRow, 'name' | 'dueDate' | 'remainingAmount' | 'amountDue' | 'transferContent'>
): string {
  const amt = formatTuitionVnd(stu.remainingAmount || stu.amountDue);
  const due = stu.dueDate || 'sớm nhất';
  const cycle = cls.cycleLabel ? ` (${cls.cycleLabel})` : '';
  return (
    `Dạ em chào ba mẹ bé ${stu.name} ạ! Học Viện Khổng Tử Nhí xin phép nhắc nhẹ lịch học phí lớp ${cls.className || cls.classCode}${cycle}:\n` +
    `• Học phí kỳ này: ${amt}\n` +
    `• Hạn hoàn tất: ${due}\n` +
    `• Nội dung chuyển khoản: ${stu.transferContent}\n` +
    `Ba mẹ có thể xem mã VietQR trực tiếp ngay trên Sổ Liên Lạc KTN hoặc gửi ảnh chuyển khoản lại giúp trung tâm nhé ạ!`
  );
}

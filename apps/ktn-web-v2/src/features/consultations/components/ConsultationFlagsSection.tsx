import React, { useState } from 'react';
import { AlertTriangle, Check, X as XIcon, ExternalLink } from 'lucide-react';
import { useI18n } from '@/i18n';
import type { ConsultationFlag } from '@/types/ktn.types';
import { formatVnDateTime } from '../utils/consultationHelpers';

interface ConsultationFlagsSectionProps {
  flags: ConsultationFlag[];
  hasSelectedThread?: boolean;
  onGoToInbox?: () => void;
  onReviewFlag: (
    consultationId: string,
    messageId: string,
    status: 'confirmed' | 'dismissed',
    note: string
  ) => Promise<void>;
  onOpenThread: (consultationId: string) => void;
}

export const ConsultationFlagsSection: React.FC<ConsultationFlagsSectionProps> = ({
  flags,
  hasSelectedThread = false,
  onGoToInbox,
  onReviewFlag,
  onOpenThread,
}) => {
  const { lang, tr } = useI18n();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  if (flags.length === 0) {
    if (!hasSelectedThread) {
      return (
        <div
          data-testid="crm-flags-select-thread-guidance"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-bold">
                {tr('Chưa chọn hội thoại', 'No conversation selected')}
              </p>
              <p className="mt-0.5 text-amber-900">
                {tr(
                  'Chọn một ca trong Hộp thư để xem và duyệt các mục cần kiểm tra.',
                  'Select a conversation in the Inbox to review flagged items.'
                )}
              </p>
            </div>
          </div>
          {onGoToInbox && (
            <button
              type="button"
              data-testid="crm-flags-go-inbox-btn"
              onClick={onGoToInbox}
              className="rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
            >
              {tr('Mở Hộp thư', 'Go to Inbox')}
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-4 text-xs text-stone-500">
        {tr('Hội thoại này chưa có mục nào cần kiểm duyệt.', 'No items to review for this conversation.')}
      </div>
    );
  }

  return (
    <div data-testid="crm-flags-section" className="space-y-2.5">
      {flags.map((flag) => {
        const noteVal = notes[flag.message_id] || '';
        const catLabel =
          flag.category === 'price'
            ? tr('Học phí', 'Pricing')
            : flag.category === 'promotion'
              ? tr('Ưu đãi', 'Promotion')
              : flag.category === 'fit'
                ? tr('Nhu cầu', 'Fit')
                : flag.category;
        const statusLabel =
          flag.status === 'pending'
            ? tr('Chờ duyệt', 'Pending')
            : flag.status === 'confirmed'
              ? tr('Đã xác nhận', 'Confirmed')
              : flag.status === 'dismissed'
                ? tr('Đã bỏ qua', 'Dismissed')
                : flag.status;
        return (
          <div
            key={flag.message_id}
            data-testid={`crm-flag-card-${flag.message_id}`}
            className="rounded-2xl border border-amber-200 bg-white p-3.5 text-xs shadow-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                  {catLabel}
                </span>
                <span className="rounded bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                  {statusLabel}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-stone-500">
                  {formatVnDateTime(flag.created_at, lang)}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenThread(flag.consultation_id)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-red-800 hover:underline"
                >
                  <span>{tr('Mở ca', 'Open thread')}</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            </div>

            <p className="mt-1.5 font-semibold text-stone-800">{flag.reason}</p>
            <blockquote className="mt-1 rounded-lg border border-stone-200 bg-stone-50 p-2 text-[11px] text-stone-700">
              {flag.excerpt}
            </blockquote>

            {flag.status === 'pending' && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={noteVal}
                  onChange={(e) =>
                    setNotes((prev) => ({ ...prev, [flag.message_id]: e.target.value }))
                  }
                  placeholder={tr('Ghi chú duyệt (tùy chọn)...', 'Review note (optional)...')}
                  className="min-w-[180px] flex-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  data-testid={`crm-flag-confirm-${flag.message_id}`}
                  disabled={submittingId === flag.message_id}
                  onClick={async () => {
                    setSubmittingId(flag.message_id);
                    try {
                      await onReviewFlag(
                        flag.consultation_id,
                        flag.message_id,
                        'confirmed',
                        noteVal
                      );
                    } catch {
                      // parent handleReviewFlag already surfaces error toast
                    } finally {
                      setSubmittingId(null);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
                >
                  <Check className="h-3 w-3" />
                  <span>{tr('Xác nhận lỗi', 'Confirm Flag')}</span>
                </button>
                <button
                  type="button"
                  data-testid={`crm-flag-dismiss-${flag.message_id}`}
                  disabled={submittingId === flag.message_id}
                  onClick={async () => {
                    setSubmittingId(flag.message_id);
                    try {
                      await onReviewFlag(
                        flag.consultation_id,
                        flag.message_id,
                        'dismissed',
                        noteVal
                      );
                    } catch {
                      // parent handleReviewFlag already surfaces error toast
                    } finally {
                      setSubmittingId(null);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                >
                  <XIcon className="h-3 w-3" />
                  <span>{tr('Bỏ qua', 'Dismiss')}</span>
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

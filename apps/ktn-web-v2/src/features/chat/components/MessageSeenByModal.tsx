import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCheck,
  ChevronRight,
  Clock,
  Eye,
  GraduationCap,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatReadReceiptMember,
  ChatRoom,
} from '../types/chat.types';
import {
  computeMessageSeenState,
  formatQuotedReplyText,
} from '../services/chatApi';
import { formatChatTimestamp, getInitials } from '@/lib/utils';
import { useI18n } from '@/i18n';

interface MessageSeenByModalProps {
  open: boolean;
  onClose: () => void;
  message: ChatMessage | null;
  allMessages: ChatMessage[];
  receiptMembers: ChatReadReceiptMember[];
  isLoading: boolean;
  roomType: ChatRoom['type'];
  onSelectStudent?: (email: string) => void;
}

export const MessageSeenByModal: React.FC<MessageSeenByModalProps> = ({
  open,
  onClose,
  message,
  allMessages,
  receiptMembers,
  isLoading,
  roomType,
  onSelectStudent,
}) => {
  const { lang, tr } = useI18n();
  const [activeTab, setActiveTab] = useState<'seen' | 'unseen'>('seen');

  useEffect(() => {
    if (open) {
      setActiveTab('seen');
    }
  }, [open, message?.id]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const { seenBy, unseenBy } = useMemo(
    () => computeMessageSeenState(message, allMessages, receiptMembers),
    [message, allMessages, receiptMembers]
  );

  if (!open || !message) return null;

  const showUnseenTab = roomType === 'class' || roomType === 'student';
  const displayedList = activeTab === 'seen' || !showUnseenTab ? seenBy : unseenBy;
  const previewText =
    formatQuotedReplyText(message.content, message.attachment, lang) ||
    tr('Tin nhắn đính kèm', 'Attachment message');

  const formatSeenTime = (iso?: string | null): string => {
    if (!iso) return tr('Đã xem', 'Seen');
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return tr('Đã xem', 'Seen');
    try {
      const d = new Date(ms);
      const timePart = formatChatTimestamp(iso);
      const dayPart = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      const now = new Date();
      const sameDay =
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate();
      return sameDay ? timePart : `${timePart} ${dayPart}`;
    } catch {
      return formatChatTimestamp(iso);
    }
  };

  const renderRoleTag = (role: ChatReadReceiptMember['role']) => {
    if (role === 'teacher') {
      return (
        <span className="inline-flex items-center gap-0.5 rounded bg-red-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
          <GraduationCap className="h-2.5 w-2.5" />
          {tr('Giáo viên', 'Teacher')}
        </span>
      );
    }
    if (role === 'admin') {
      return (
        <span className="inline-flex items-center gap-0.5 rounded bg-amber-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
          <ShieldCheck className="h-2.5 w-2.5" />
          {tr('Học vụ KTN', 'KTN Academic')}
        </span>
      );
    }
    return null;
  };

  return (
    <div
      data-testid="chat-seen-by-modal"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Ai đã xem tin nhắn', 'Who has seen this message')}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:max-h-[78vh] sm:max-w-md sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-red-800" />
            <h2 className="font-display text-sm font-bold text-stone-900">
              {tr('Ai đã xem tin nhắn', 'Message read receipts')}
            </h2>
          </div>
          <button
            type="button"
            data-testid="chat-seen-by-close-btn"
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Target Message Summary */}
        <div className="border-b border-stone-100 bg-[#FBF8F3] px-4 py-2">
          <p className="truncate text-[11px] font-semibold text-stone-600">
            {message.sender_name} · {formatChatTimestamp(message.created_at)}
          </p>
          <p className="mt-0.5 line-clamp-2 text-xs text-stone-800">{previewText}</p>
        </div>

        {/* Summary Tabs */}
        <div className="flex items-center gap-1.5 border-b border-stone-100 px-4 py-2">
          <button
            type="button"
            data-testid="seen-by-tab-seen"
            onClick={() => setActiveTab('seen')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-colors ${
              activeTab === 'seen' || !showUnseenTab
                ? 'bg-emerald-700 text-white'
                : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span>{tr(`Đã xem (${seenBy.length})`, `Seen (${seenBy.length})`)}</span>
          </button>

          {showUnseenTab && (
            <button
              type="button"
              data-testid="seen-by-tab-unseen"
              onClick={() => setActiveTab('unseen')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                activeTab === 'unseen'
                  ? 'bg-stone-800 text-white'
                  : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>{tr(`Chưa xem (${unseenBy.length})`, `Unread (${unseenBy.length})`)}</span>
            </button>
          )}
        </div>

        {/* Reader List */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {isLoading && receiptMembers.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-stone-500">
              <Loader2 className="h-4 w-4 animate-spin text-red-800" />
              <span>{tr('Đang tải trạng thái xem...', 'Loading read receipts...')}</span>
            </div>
          ) : displayedList.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-stone-500">
              {activeTab === 'seen'
                ? tr('Chưa có ai xem tin nhắn này.', 'No one has viewed this message yet.')
                : tr('Tất cả thành viên trong lớp đã xem tin nhắn này.', 'Everyone in this class has seen this message.')}
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {displayedList.map((member) => {
                const canInspectStudent =
                  Boolean(onSelectStudent) &&
                  roomType === 'class' &&
                  member.role === 'student' &&
                  member.isRosterMember;
                const rowContent = (
                  <>
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        member.role === 'teacher' || member.role === 'admin'
                          ? 'bg-red-800 text-amber-100'
                          : 'border border-stone-200 bg-stone-100 text-stone-700'
                      }`}
                    >
                      {getInitials(member.name || member.email)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-bold text-stone-900">
                          {member.name || member.email}
                        </p>
                        {renderRoleTag(member.role)}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-stone-500">
                        {member.code ? `${member.code}` : member.role === 'student' ? tr('Học viên', 'Student') : member.email}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 text-right">
                      {activeTab === 'seen' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCheck className="h-3.5 w-3.5" />
                          <span>{formatSeenTime(member.lastReadAt)}</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-stone-400">
                          {tr('Chưa mở tin', 'Not seen yet')}
                        </span>
                      )}
                      {canInspectStudent && <ChevronRight className="h-3.5 w-3.5 text-stone-400" />}
                    </div>
                  </>
                );

                if (canInspectStudent) {
                  return (
                    <button
                      key={member.email}
                      type="button"
                      data-testid="seen-by-member-row"
                      onClick={() => onSelectStudent?.(member.email)}
                      className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-red-50/50"
                    >
                      {rowContent}
                    </button>
                  );
                }

                return (
                  <div
                    key={member.email}
                    data-testid="seen-by-member-row"
                    className="flex min-h-[50px] items-center gap-3 px-4 py-2"
                  >
                    {rowContent}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

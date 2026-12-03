import React, { useState } from 'react';
import { Pin, PinOff, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { PinnedAnnouncement } from '../types/chat.types';
import { formatChatTimestamp } from '@/lib/utils';
import { useI18n } from '@/i18n';

interface PinnedMessageProps {
  pinnedMessage: PinnedAnnouncement | null;
  canManagePin: boolean;
  isUnpinning?: boolean;
  onJumpToMessage?: (messageId: string) => void;
  onUnpin?: () => void;
}

export const PinnedMessage: React.FC<PinnedMessageProps> = ({
  pinnedMessage,
  canManagePin,
  isUnpinning = false,
  onJumpToMessage,
  onUnpin,
}) => {
  const { tr } = useI18n();
  const [expanded, setExpanded] = useState(false);

  if (!pinnedMessage || !pinnedMessage.content) return null;

  return (
    <div
      data-testid="pinned-announcement-banner"
      className="shrink-0 border-b border-amber-200/80 bg-gradient-to-r from-amber-50/95 via-orange-50/80 to-amber-50/95 px-3 py-1.5 transition-all"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (pinnedMessage.messageId && onJumpToMessage) {
              onJumpToMessage(pinnedMessage.messageId);
            } else {
              setExpanded((prev) => !prev);
            }
          }}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-amber-500/15 text-amber-800">
            <Pin className="h-3 w-3 rotate-45 fill-amber-600 text-amber-700" />
          </div>
          <div className="min-w-0 flex-1">
            <div
              className={`flex gap-1.5 ${
                expanded ? 'flex-col items-start' : 'items-center min-w-0'
              }`}
            >
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-600/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-900">
                <Sparkles className="h-2.5 w-2.5" />
                {tr('Ghim', 'Pinned')}
              </span>
              {pinnedMessage.pinnedBy && (
                <span className="hidden shrink-0 text-[10.5px] font-medium text-amber-800/80 sm:inline">
                  • {pinnedMessage.pinnedBy}{' '}
                  {pinnedMessage.updatedAt ? `(${formatChatTimestamp(pinnedMessage.updatedAt)})` : ''}
                </span>
              )}
              <p
                className={`min-w-0 flex-1 text-xs font-medium text-stone-800 ${
                  expanded ? 'whitespace-pre-wrap' : 'truncate'
                }`}
              >
                {String(pinnedMessage.content || '').replace(
                  /\[(?:Đã (?:gửi|đính kèm) (?:ảnh|hình ảnh)(?::\s*[^\r\n]*)?|Ảnh đính kèm|(?:Sent|Attached) image(?::\s*[^\r\n]*)?|Image attached)\]/gi,
                  tr('📷 Hình ảnh', '📷 Image')
                )}
              </p>
            </div>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {canManagePin && onUnpin && (
            <button
              type="button"
              data-testid="unpin-announcement-btn"
              disabled={isUnpinning}
              onClick={onUnpin}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300/80 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              title={tr('Bỏ ghim thông báo', 'Unpin announcement')}
            >
              <PinOff className="h-3 w-3" />
              <span className="hidden sm:inline">{tr('Bỏ ghim', 'Unpin')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="rounded-md p-1 text-amber-800 hover:bg-amber-200/50"
            title={expanded ? tr('Thu gọn thông báo', 'Collapse announcement') : tr('Xem toàn bộ thông báo', 'Expand announcement')}
            aria-label={expanded ? tr('Thu gọn thông báo', 'Collapse announcement') : tr('Xem toàn bộ thông báo', 'Expand announcement')}
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};

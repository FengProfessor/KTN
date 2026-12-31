import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Eye,
  Film,
  Pin,
  Reply,
  RotateCcw,
  ShieldCheck,
  SmilePlus,
  Swords,
  Trash2,
} from 'lucide-react';
import type { UserRole } from '@/types/ktn.types';
import { ChatMessage } from '../types/chat.types';
import { AttachmentPreview } from './AttachmentPreview';
import { formatChatTimestamp, getInitials } from '@/lib/utils';
import { useI18n } from '@/i18n';
import {
  formatQuotedReplyText,
  getDisplayMessageCaption,
  normalizeVietnameseSearchText,
  parseLmsSystemMessage,
} from '../services/chatApi';

const QUICK_EMOJIS = ['👍', '❤️', '👏', '🎉'];
const URL_SPLIT_REGEX = /(https?:\/\/[^\s<>"{}|\\^`]+)/g;

function highlightMatchedText(text: string, query?: string): React.ReactNode {
  const qNorm = normalizeVietnameseSearchText(query);
  if (!text || !qNorm) return text;

  const foldedChars: string[] = [];
  const origIdxMap: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const folded = ch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
    for (const fc of folded) {
      foldedChars.push(fc);
      origIdxMap.push(i);
    }
  }
  const foldedStr = foldedChars.join('');
  const ranges: Array<[number, number]> = [];
  let cursor = 0;
  while (cursor < foldedStr.length) {
    const found = foldedStr.indexOf(qNorm, cursor);
    if (found < 0) break;
    const startOrig = origIdxMap[found];
    const lastFoldIdx = found + qNorm.length - 1;
    const endOrig = (origIdxMap[lastFoldIdx] ?? startOrig) + 1;
    ranges.push([startOrig, endOrig]);
    cursor = found + qNorm.length;
  }
  if (ranges.length === 0) return text;

  const nodes: React.ReactNode[] = [];
  let pos = 0;
  ranges.forEach(([start, end], i) => {
    if (start > pos) nodes.push(text.slice(pos, start));
    nodes.push(
      <mark key={i} className="rounded bg-amber-300/80 px-0.5 text-stone-950">
        {text.slice(start, end)}
      </mark>
    );
    pos = end;
  });
  if (pos < text.length) nodes.push(text.slice(pos));
  return nodes;
}

function renderLinkifiedText(text: string, searchQuery?: string): React.ReactNode {
  if (!text) return null;
  const parts = text.split(URL_SPLIT_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^https?:\/\//i.test(part)) {
      const m = part.match(/^(https?:\/\/[^\s<>"{}|\\^`]*?)([.,!?;:)\]]*)$/);
      const rawUrl = m?.[1] || part;
      const trailing = m?.[2] || '';
      return (
        <React.Fragment key={idx}>
          <a
            href={rawUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-medium text-red-700 underline decoration-red-400 underline-offset-2 hover:text-red-900"
          >
            {highlightMatchedText(rawUrl, searchQuery)}
          </a>
          {trailing}
        </React.Fragment>
      );
    }
    return <React.Fragment key={idx}>{highlightMatchedText(part, searchQuery)}</React.Fragment>;
  });
}

interface MessageBubbleProps {
  message: ChatMessage;
  currentUserEmail: string;
  currentUserName?: string;
  viewerRole?: UserRole;
  roomClassCode?: string;
  canManagePin: boolean;
  isGroupedWithPrev?: boolean;
  seenCount?: number;
  searchQuery?: string;
  isSearchMatch?: boolean;
  isActiveSearchMatch?: boolean;
  isHighlightedJump?: boolean;
  onReply: (message: ChatMessage) => void;
  onReact: (messageId: string, emoji: string) => void;
  onPinMessage: (message: ChatMessage) => void;
  onRecall?: (message: ChatMessage) => void;
  onJumpToMessage?: (messageId: string, replyTarget?: ChatMessage['replyTo']) => void;
  onNavigatePath?: (path: string) => void;
  onRetry?: (message: ChatMessage) => void;
  onInspectSeenBy?: (message: ChatMessage) => void;
  onInspectMember?: (email: string) => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  currentUserEmail,
  currentUserName,
  viewerRole,
  roomClassCode,
  canManagePin,
  isGroupedWithPrev = false,
  seenCount,
  searchQuery,
  isSearchMatch = false,
  isActiveSearchMatch = false,
  isHighlightedJump = false,
  onReply,
  onReact,
  onPinMessage,
  onRecall,
  onJumpToMessage,
  onNavigatePath,
  onRetry,
  onInspectSeenBy,
  onInspectMember,
}) => {
  const { lang, tr } = useI18n();
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [confirmRecall, setConfirmRecall] = useState(false);

  const isOwn =
    String(message.sender_email || '').toLowerCase() ===
    String(currentUserEmail || '').toLowerCase();

  const isTeacherOrAdmin =
    message.sender_role === 'teacher' || message.sender_role === 'admin';
  const isViewerStaff = viewerRole === 'teacher' || viewerRole === 'admin';

  const status = message.status || 'sent';
  const reactions = Array.isArray(message.reactions) ? message.reactions : [];
  const displayCaption = getDisplayMessageCaption(message);
  const arenaInviteMatch =
    !message.recalled && displayCaption
      ? displayCaption.match(/\[Đấu trường từ vựng\][\s\S]*?Mã phòng(?:\s*4\s*số)?:\s*(\d{4})/i) ||
        displayCaption.match(/Mã phòng(?:\s*4\s*số)?:\s*(\d{4})/i)
      : null;
  const arenaInviteRoomCode = arenaInviteMatch ? arenaInviteMatch[1] : null;
  const quotedReplyText = message.replyTo?.content
    ? formatQuotedReplyText(message.replyTo.content, undefined, lang)
    : '';
  const lmsCard =
    !message.recalled && !message.replyTo
      ? parseLmsSystemMessage(displayCaption, message.class_code || roomClassCode)
      : null;

  const isImageAttachment =
    message.attachment?.kind === 'image' ||
    Boolean(
      message.attachment?.url &&
        (/^data:image\//i.test(message.attachment.url) ||
          /\.(png|jpe?g|gif|webp|svg|bmp|heic)(\?|$)/i.test(message.attachment.url))
    );
  const isImageOnlyBubble = isImageAttachment && !displayCaption && !quotedReplyText && !lmsCard;

  const canInspectSeen = Boolean(
    onInspectSeenBy && !message.recalled && status !== 'sending' && status !== 'failed'
  );
  const canRecall = Boolean(
    onRecall && !message.recalled && status !== 'sending' && status !== 'failed' && (isOwn || isViewerStaff)
  );
  const canInspectSenderMember = Boolean(
    onInspectMember && !isOwn && message.sender_role === 'student' && message.sender_email
  );

  const navigateTarget = (path: string) => {
    if (onNavigatePath) {
      onNavigatePath(path);
    } else if (typeof window !== 'undefined') {
      window.location.hash = `#${path}`;
    }
  };

  const handleCopyMessageText = () => {
    if (!displayCaption) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(displayCaption).catch(() => null);
    }
    setCopiedText(true);
    window.setTimeout(() => setCopiedText(false), 1500);
  };

  const handleBubbleTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('a,button,video,audio,img,input,textarea')) return;
    const sel = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
    if (sel && sel.trim().length > 0) return;
    setIsActionsOpen((prev) => !prev);
  };

  const renderRoleBadge = () => {
    if (message.sender_role === 'teacher') {
      return (
        <span className="inline-flex items-center gap-0.5 rounded bg-red-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
          <ShieldCheck className="h-2.5 w-2.5" />
          {tr('Giáo viên', 'Teacher')}
        </span>
      );
    }
    if (message.sender_role === 'admin') {
      return (
        <span className="inline-flex items-center gap-0.5 rounded bg-amber-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
          {tr('Học vụ KTN', 'KTN Academic')}
        </span>
      );
    }
    return null;
  };

  const renderDeliveryStatus = () => {
    if (!isOwn) return null;

    if (status === 'sending') {
      return (
        <span
          data-testid="msg-status-sending"
          className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700"
        >
          <Clock className="h-3 w-3 animate-spin" />
          {tr('Đang gửi...', 'Sending...')}
        </span>
      );
    }

    if (status === 'failed') {
      return (
        <div
          data-testid="msg-status-failed"
          role="alert"
          className="mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] text-red-700"
        >
          <span className="inline-flex items-center gap-1 font-semibold">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />
            {tr(
              'Chưa gửi được. Tin nhắn vẫn đang được giữ trên thiết bị.',
              'Failed to send. The message is saved on this device.'
            )}
          </span>
          {onRetry && (
            <button
              type="button"
              data-testid="retry-failed-message-btn"
              onClick={() => {
                void Promise.resolve(onRetry(message)).catch(() => undefined);
              }}
              className="inline-flex items-center gap-1 rounded bg-red-700 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-red-800"
            >
              <RotateCcw className="h-3 w-3" />
              {tr('Thử lại', 'Retry')}
            </button>
          )}
        </div>
      );
    }

    if (status === 'seen' || (typeof seenCount === 'number' && seenCount > 0 && status === 'sent')) {
      return canInspectSeen ? (
        <button
          type="button"
          data-testid="msg-status-seen"
          onClick={() => onInspectSeenBy?.(message)}
          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700 hover:underline"
        >
          <CheckCheck className="h-3.5 w-3.5" />
          {typeof seenCount === 'number' && seenCount > 0
            ? tr(`Đã xem (${seenCount})`, `Seen (${seenCount})`)
            : tr('Đã xem', 'Seen')}
        </button>
      ) : (
        <span
          data-testid="msg-status-seen"
          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700"
        >
          <CheckCheck className="h-3.5 w-3.5" />
          {typeof seenCount === 'number' && seenCount > 0
            ? tr(`Đã xem (${seenCount})`, `Seen (${seenCount})`)
            : tr('Đã xem', 'Seen')}
        </span>
      );
    }

    if (status === 'delivered') {
      return (
        <span
          data-testid="msg-status-delivered"
          className="inline-flex items-center gap-0.5 text-[11px] text-stone-500"
        >
          <CheckCheck className="h-3.5 w-3.5" />
          {tr('Đã nhận', 'Delivered')}
        </span>
      );
    }

    return (
      <span
        data-testid="msg-status-sent"
        className="inline-flex items-center gap-0.5 text-[11px] text-stone-500"
      >
        <Check className="h-3 w-3" />
        {tr('Đã gửi', 'Sent')}
      </span>
    );
  };

  const senderDisplayName = isOwn
    ? tr('Bạn', 'You')
    : message.sender_name === 'Thành viên KTN'
    ? tr('Thành viên KTN', 'KTN Member')
    : message.sender_name;

  const toolbarVisible = isActionsOpen || showEmojiPicker || confirmRecall;

  return (
    <div
      id={`chat-msg-${message.id}`}
      data-testid="chat-message-item"
      data-message-id={message.id}
      data-delivery-status={status}
      data-grouped={isGroupedWithPrev ? 'true' : 'false'}
      data-search-match={isSearchMatch ? 'true' : 'false'}
      className={`group relative flex gap-2 px-3 py-1 transition-colors ${
        isActiveSearchMatch || isHighlightedJump
          ? 'bg-amber-100/80 ring-2 ring-inset ring-amber-400'
          : isSearchMatch
          ? 'bg-amber-50/60'
          : 'hover:bg-stone-200/25'
      } ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}
    >
      {/* Avatar or Alignment Spacer for Grouped Consecutive Messages */}
      {isGroupedWithPrev ? (
        <div className="w-8 sm:w-9 shrink-0" aria-hidden="true" />
      ) : canInspectSenderMember ? (
        <button
          type="button"
          onClick={() => onInspectMember?.(message.sender_email)}
          className="mt-0.5 flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-stone-300 bg-stone-200 text-xs font-bold text-stone-700 shadow-sm transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-900"
          title={tr(`Xem thông tin ${message.sender_name}`, `View ${message.sender_name}`)}
        >
          {getInitials(message.sender_name)}
        </button>
      ) : (
        <div
          className={`mt-0.5 flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold shadow-sm ${
            isTeacherOrAdmin
              ? 'bg-gradient-to-br from-red-800 to-red-950 text-amber-100 ring-2 ring-amber-400/60'
              : isOwn
              ? 'bg-red-100 text-red-900 border border-red-200'
              : 'bg-stone-200 text-stone-700 border border-stone-300'
          }`}
          title={message.sender_name}
        >
          {getInitials(message.sender_name)}
        </div>
      )}

      {/* Bubble Container */}
      <div className={`flex min-w-0 max-w-[84%] sm:max-w-[72%] flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
        {/* Sender header — hidden when grouped with previous message from same sender */}
        {!isGroupedWithPrev && (
          <div
            data-testid="chat-message-sender-header"
            className="mb-1 flex flex-wrap items-center gap-1.5 px-1"
          >
            {canInspectSenderMember ? (
              <button
                type="button"
                onClick={() => onInspectMember?.(message.sender_email)}
                className="text-xs font-semibold text-stone-700 hover:text-red-800 hover:underline"
              >
                {senderDisplayName}
              </button>
            ) : (
              <span className="text-xs font-semibold text-stone-700">
                {senderDisplayName}
              </span>
            )}
            {renderRoleBadge()}
          </div>
        )}

        {message.recalled ? (
          <div
            data-testid="chat-recalled-message"
            className="inline-flex items-center gap-1.5 rounded-2xl border border-stone-200 bg-stone-100/90 px-3 py-1.5 text-xs italic text-stone-500"
          >
            <RotateCcw className="h-3 w-3 shrink-0 text-stone-400" />
            <span>{tr('Tin nhắn đã được thu hồi', 'Message recalled')}</span>
            <span className="ml-1 font-mono text-[10px] not-italic text-stone-400">
              {formatChatTimestamp(message.created_at)}
            </span>
          </div>
        ) : (
          <div className="relative max-w-full">
            {/* Compact Floating Icon Action Bar (0 vertical height overhead) */}
            {status !== 'sending' && status !== 'failed' && (
              <div
                data-testid="msg-floating-actions"
                className={`absolute -top-3.5 ${
                  isOwn ? 'right-1' : 'left-1'
                } z-20 flex items-center gap-0.5 rounded-full border border-stone-200 bg-white/95 px-1 py-0.5 shadow-md backdrop-blur-xs transition-opacity ${
                  toolbarVisible
                    ? 'opacity-100 pointer-events-auto'
                    : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto'
                }`}
              >
                {confirmRecall ? (
                  <div className="flex items-center gap-1 px-1 py-0.5 text-[10.5px]">
                    <span className="font-semibold text-stone-700">{tr('Thu hồi?', 'Recall?')}</span>
                    <button
                      type="button"
                      data-testid="msg-action-recall-confirm-btn"
                      onClick={() => {
                        setConfirmRecall(false);
                        setIsActionsOpen(false);
                        onRecall?.(message);
                      }}
                      className="rounded-full bg-red-700 px-2 py-0.5 font-bold text-white hover:bg-red-800"
                    >
                      {tr('Xác nhận', 'Confirm')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRecall(false)}
                      className="rounded-full bg-stone-100 px-2 py-0.5 font-semibold text-stone-600 hover:bg-stone-200"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowEmojiPicker((prev) => !prev)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                        title={tr('Thả biểu tượng cảm xúc', 'Add reaction')}
                        aria-label={tr('Thả biểu tượng cảm xúc', 'Add reaction')}
                      >
                        <SmilePlus className="h-3.5 w-3.5" />
                      </button>

                      {showEmojiPicker && (
                        <div
                          data-testid="msg-emoji-picker-popover"
                          className={`absolute bottom-full ${
                            isOwn ? 'right-0' : 'left-0'
                          } z-30 mb-1 flex max-w-[calc(100vw-24px)] items-center gap-1 rounded-full border border-stone-200 bg-white px-2 py-1 shadow-lg`}
                        >
                          {QUICK_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                onReact(message.id, emoji);
                                setShowEmojiPicker(false);
                                setIsActionsOpen(false);
                              }}
                              className="rounded-full p-1 text-base transition-transform hover:scale-125 hover:bg-stone-100"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid="msg-action-reply-btn"
                      onClick={() => {
                        setIsActionsOpen(false);
                        onReply(message);
                      }}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                      title={tr('Trả lời tin nhắn này', 'Reply to this message')}
                      aria-label={tr('Trả lời tin nhắn này', 'Reply to this message')}
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>

                    {displayCaption && (
                      <button
                        type="button"
                        data-testid="msg-action-copy-btn"
                        onClick={handleCopyMessageText}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                        title={copiedText ? tr('Đã sao chép', 'Copied') : tr('Sao chép chữ', 'Copy text')}
                        aria-label={copiedText ? tr('Đã sao chép', 'Copied') : tr('Sao chép chữ', 'Copy text')}
                      >
                        {copiedText ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}

                    {canManagePin && (
                      <button
                        type="button"
                        data-testid="msg-action-pin-btn"
                        onClick={() => {
                          setIsActionsOpen(false);
                          onPinMessage(message);
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-stone-600 hover:bg-amber-50 hover:text-amber-900"
                        title={tr('Ghim làm thông báo lớp', 'Pin as class announcement')}
                        aria-label={tr('Ghim làm thông báo lớp', 'Pin as class announcement')}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {canInspectSeen && (
                      <button
                        type="button"
                        data-testid="msg-action-seen-by-btn"
                        onClick={() => {
                          setIsActionsOpen(false);
                          onInspectSeenBy?.(message);
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-stone-600 hover:bg-emerald-50 hover:text-emerald-900"
                        title={tr('Xem ai đã xem tin nhắn', 'See who viewed this message')}
                        aria-label={tr('Xem ai đã xem tin nhắn', 'See who viewed this message')}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {canRecall && (
                      <button
                        type="button"
                        data-testid="msg-action-recall-btn"
                        onClick={() => setConfirmRecall(true)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-stone-500 hover:bg-red-50 hover:text-red-700"
                        title={tr('Thu hồi tin nhắn', 'Recall message')}
                        aria-label={tr('Thu hồi tin nhắn', 'Recall message')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Message Bubble */}
            <div
              data-testid="chat-message-bubble"
              onClick={handleBubbleTap}
              className={`relative max-w-full overflow-hidden rounded-2xl ${
                isImageOnlyBubble ? 'p-1.5 sm:p-2' : lmsCard ? 'p-0' : 'px-3.5 py-2.5'
              } shadow-sm transition-all ${
                status === 'failed'
                  ? 'border-2 border-red-300 bg-red-50/90 text-stone-900'
                  : lmsCard
                  ? lmsCard.kind === 'postpone'
                    ? 'border border-amber-300 border-l-4 border-l-amber-500 bg-amber-50/80 text-stone-900'
                    : 'border border-red-200 border-l-4 border-l-red-800 bg-white text-stone-900'
                  : isOwn
                  ? `${isGroupedWithPrev ? 'rounded-2xl' : 'rounded-tr-sm'} border border-[#E7C8C2] bg-[#FBF1EE] text-stone-900`
                  : `${isGroupedWithPrev ? 'rounded-2xl' : 'rounded-tl-sm'} border border-[#E7E2DA] bg-white text-stone-900`
              }`}
            >
              {/* Reply quote block (clickable -> jump to original message) */}
              {message.replyTo && quotedReplyText && (
                <button
                  type="button"
                  data-testid="chat-reply-quote-btn"
                  onClick={() => onJumpToMessage?.(message.replyTo!.id, message.replyTo)}
                  className="mb-2 block w-full rounded-lg border-l-4 border-red-700 bg-stone-900/5 px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-stone-900/10"
                >
                  <p className="font-bold text-red-900">
                    {tr('Trả lời', 'Reply to')} {message.replyTo.senderName || tr('tin nhắn', 'message')}
                  </p>
                  <p className="line-clamp-2 text-stone-600">{quotedReplyText}</p>
                </button>
              )}

              {/* Structured LMS Card OR Standard Text */}
              {lmsCard ? (
                <div
                  data-testid="chat-lms-card"
                  data-lms-kind={lmsCard.kind}
                  className="px-3.5 py-2.5"
                >
                  {lmsCard.kind === 'homework' ? (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-800 px-2 py-0.5 text-[10.5px] font-bold text-white">
                          <BookOpen className="h-3 w-3" />
                          {lmsCard.sessionNum
                            ? tr(`BTVN Buổi ${lmsCard.sessionNum}`, `Homework · Session ${lmsCard.sessionNum}`)
                            : tr('Bài tập về nhà', 'Homework')}
                        </span>
                        {lmsCard.classCode && (
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-stone-700">
                            #{lmsCard.classCode}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-[14px] font-bold text-stone-900">
                        {highlightMatchedText(lmsCard.title, searchQuery)}
                      </p>
                      {lmsCard.summary && (
                        <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-stone-600">
                          {highlightMatchedText(lmsCard.summary, searchQuery)}
                        </p>
                      )}
                      {lmsCard.recordingUrl && (
                        <a
                          href={lmsCard.recordingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-50"
                        >
                          <Film className="h-3 w-3" />
                          {tr('Xem video buổi học', 'Watch class recording')}
                        </a>
                      )}
                      {lmsCard.classCode && (
                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-stone-100 pt-2">
                          <button
                            type="button"
                            data-testid="chat-lms-card-cta"
                            onClick={() => {
                              const qSession = lmsCard.sessionNum ? `&session=${lmsCard.sessionNum}` : '';
                              navigateTarget(
                                isViewerStaff
                                  ? `/teacher/classes?class=${encodeURIComponent(lmsCard.classCode)}${qSession}`
                                  : `/classrooms?class=${encodeURIComponent(lmsCard.classCode)}${qSession}`
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-red-900"
                          >
                            {isViewerStaff
                              ? tr('Mở sổ chấm →', 'Open grading sheet →')
                              : tr('Nộp bài ngay →', 'Submit homework →')}
                          </button>
                          <span className="font-mono text-[10.5px] text-stone-400">
                            {formatChatTimestamp(message.created_at)}
                          </span>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2 py-0.5 text-[10.5px] font-bold text-white">
                          <CalendarClock className="h-3 w-3" />
                          {tr('Hoãn buổi học', 'Session postponed')}
                        </span>
                        {lmsCard.sessionNum && (
                          <span className="rounded bg-white/90 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-950">
                            {tr(`Buổi ${lmsCard.sessionNum}`, `Session ${lmsCard.sessionNum}`)}
                          </span>
                        )}
                        {lmsCard.dateLabel && (
                          <span className="rounded bg-white/90 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-stone-700">
                            {lmsCard.dateLabel}
                          </span>
                        )}
                        {lmsCard.classCode && (
                          <span className="rounded bg-white/90 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-stone-700">
                            #{lmsCard.classCode}
                          </span>
                        )}
                      </div>
                      {lmsCard.reason && (
                        <p className="mt-1.5 text-xs font-medium text-stone-800">
                          <span className="font-bold text-stone-900">{tr('Lý do:', 'Reason:')}</span>{' '}
                          {highlightMatchedText(lmsCard.reason, searchQuery)}
                        </p>
                      )}
                      {lmsCard.makeupLabel && (
                        <p className="mt-1 inline-block rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-amber-950">
                          🗓 {tr('Học bù:', 'Makeup:')} {highlightMatchedText(lmsCard.makeupLabel, searchQuery)}
                        </p>
                      )}
                      {lmsCard.classCode && (
                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-amber-200/70 pt-2">
                          <button
                            type="button"
                            data-testid="chat-lms-card-cta"
                            onClick={() =>
                              navigateTarget(
                                isViewerStaff
                                  ? `/teacher/classes?class=${encodeURIComponent(lmsCard.classCode)}`
                                  : `/classrooms?class=${encodeURIComponent(lmsCard.classCode)}`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs font-bold text-amber-950 hover:bg-amber-100"
                          >
                            {tr('Xem lịch lớp', 'View schedule')}
                          </button>
                          <span className="font-mono text-[10.5px] text-stone-500">
                            {formatChatTimestamp(message.created_at)}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <>
                  {/* Main text (omitted when message is just an auto-generated attachment placeholder) */}
                  {displayCaption && (
                    <p
                      data-testid="chat-message-text"
                      className="select-text cursor-text whitespace-pre-wrap break-words text-[14px] sm:text-[14.5px] leading-relaxed text-stone-900"
                    >
                      {renderLinkifiedText(displayCaption, searchQuery)}
                    </p>
                  )}

                  {arenaInviteRoomCode && (
                    <div
                      data-testid="chat-arena-invite-card"
                      className="mt-2.5 overflow-hidden rounded-xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50 p-3 shadow-sm"
                    >
                      <div className="flex items-center gap-2 text-amber-950">
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-red-700 to-amber-600 text-white shadow-sm">
                          <Swords className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold leading-tight">
                            {tr('Mời vào Đấu trường từ vựng', 'Vocabulary Arena Invite')}
                          </p>
                          <p className="text-[11px] font-semibold text-amber-800">
                            {tr('Mã phòng', 'Room code')}:{' '}
                            <span className="font-mono font-extrabold tracking-widest text-red-800">
                              {arenaInviteRoomCode}
                            </span>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`chat-arena-join-btn-${arenaInviteRoomCode}`}
                        onClick={() =>
                          navigateTarget(`/games?tab=pvp&roomCode=${arenaInviteRoomCode}`)
                        }
                        className="mt-2.5 inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-red-700 to-amber-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99]"
                      >
                        <span>
                          {tr(
                            `Vào phòng ${arenaInviteRoomCode} ngay →`,
                            `Join room ${arenaInviteRoomCode} now →`
                          )}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Attachment */}
                  <AttachmentPreview
                    attachment={message.attachment}
                    isOwn={isOwn}
                    hasCaption={Boolean(displayCaption || quotedReplyText)}
                  />

                  {/* Timestamp & Status Footer */}
                  <div className="mt-1 flex items-center justify-end gap-1.5 px-0.5 text-[11px] text-stone-500">
                    <span className="font-mono text-[10.5px]">
                      {formatChatTimestamp(message.created_at)}
                    </span>
                    {status !== 'failed' && renderDeliveryStatus()}
                    {status !== 'sending' && status !== 'failed' && (
                      <button
                        type="button"
                        data-testid="msg-touch-actions-trigger"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsActionsOpen((prev) => !prev);
                        }}
                        aria-label={tr('Thao tác tin nhắn', 'Message actions')}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700 sm:hidden"
                      >
                        ⋯
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Failed error banner below bubble */}
        {status === 'failed' && !message.recalled && renderDeliveryStatus()}

        {/* Reactions Pill Row */}
        {!message.recalled && reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap items-center gap-1 px-1">
            {reactions.map((r) => {
              const hasReacted =
                r.users.includes(currentUserName || '') ||
                r.users.includes(currentUserEmail);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => onReact(message.id, r.emoji)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors ${
                    hasReacted
                      ? 'border-red-300 bg-red-50 font-semibold text-red-900'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span className="text-[11px]">{r.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

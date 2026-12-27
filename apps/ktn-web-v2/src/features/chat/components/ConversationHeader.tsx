import React from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  GraduationCap,
  RefreshCw,
  Search,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { UserRole } from '@/types/ktn.types';
import { ChatConnectionState, ChatRoom } from '../types/chat.types';
import { useI18n } from '@/i18n';
import { getInitials } from '@/lib/utils';
import { translateChatRoomLabel, translateTeacherDisplayName } from '../services/chatApi';

interface ConversationHeaderProps {
  room: ChatRoom | null;
  connectionState: ChatConnectionState;
  searchOpen: boolean;
  searchQuery: string;
  searchMatchCount?: number;
  activeSearchMatchIndex?: number;
  memberCount?: number;
  membersOpen?: boolean;
  viewerRole?: UserRole;
  onOpenMembers?: () => void;
  onOpenClassroom?: () => void;
  onToggleSearch: () => void;
  onSearchChange: (q: string) => void;
  onPrevSearchMatch?: () => void;
  onNextSearchMatch?: () => void;
  onMobileBack: () => void;
  onRefresh: () => void;
}

export const ConversationHeader: React.FC<ConversationHeaderProps> = ({
  room,
  connectionState,
  searchOpen,
  searchQuery,
  searchMatchCount = 0,
  activeSearchMatchIndex = 0,
  memberCount,
  membersOpen = false,
  viewerRole,
  onOpenMembers,
  onOpenClassroom,
  onToggleSearch,
  onSearchChange,
  onPrevSearchMatch,
  onNextSearchMatch,
  onMobileBack,
  onRefresh,
}) => {
  const { lang, tr } = useI18n();
  if (!room) return null;

  const isClassRoom = room.type === 'class';
  const resolvedMemberCount =
    typeof memberCount === 'number' && memberCount > 0
      ? memberCount
      : typeof room.memberCount === 'number' && room.memberCount > 0
      ? room.memberCount
      : undefined;

  const isDirectRoom =
    room.type === 'student' ||
    String(room.roomId || '').trim().toLowerCase().startsWith('student:');
  const shortBadge = isDirectRoom
    ? getInitials(
        room.studentName ||
          room.teacherName ||
          String(room.shortLabel || room.label || room.roomId)
            .replace(/^(?:👩‍🏫|👨‍🏫|🏫|🎬|💬)\s*/u, '')
            .replace(/^1-1:\s*/i, '')
      )
    : (room.classCode || room.shortLabel || room.roomId)
        .replace(/^class:|^course:|^student:/i, '')
        .slice(0, 4)
        .toUpperCase();

  const renderConnectionBadge = () => {
    if (connectionState === 'offline') {
      return (
        <button
          type="button"
          data-testid="chat-connection-offline"
          onClick={onRefresh}
          title={tr('Mất kết nối — bấm để thử lại', 'Offline — tap to retry')}
          className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800 hover:bg-red-200"
        >
          <WifiOff className="h-3 w-3" />
          <span className="hidden sm:inline">{tr('Mất kết nối', 'Offline')}</span>
        </button>
      );
    }
    if (connectionState === 'reconnecting') {
      return (
        <span
          data-testid="chat-connection-reconnecting"
          className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
        >
          <RefreshCw className="h-3 w-3 animate-spin" />
          <span className="hidden sm:inline">{tr('Đang kết nối...', 'Connecting...')}</span>
        </span>
      );
    }
    return null;
  };

  const subtitleRoomLabel = resolvedMemberCount
    ? tr(`${resolvedMemberCount} thành viên`, `${resolvedMemberCount} members`)
    : room.type === 'student'
    ? room.recipientTargetType === 'support_center' || room.hasAssignedTeacher === false
      ? tr('Học vụ / Trung tâm (1-1)', 'Academic Support (1-1)')
      : tr('Trao đổi 1-1', '1-1 Direct')
    : room.type === 'course'
    ? tr('Khóa học trực tuyến', 'Online course')
    : tr('Nhóm lớp', 'Class group');

  const classroomBtnLabel =
    viewerRole === 'teacher' || viewerRole === 'admin'
      ? tr('Sổ lớp', 'Class sheet')
      : tr('Vào lớp', 'Classroom');

  return (
    <header className="shrink-0 border-b border-stone-200 bg-white px-2.5 py-2 shadow-2xs sm:px-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {/* Mobile Back Button */}
          <button
            type="button"
            data-testid="mobile-chat-back-btn"
            onClick={onMobileBack}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 lg:hidden"
            aria-label={tr('Quay lại danh sách hội thoại', 'Back to conversations')}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          {/* Room Icon */}
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-red-800 to-red-950 font-display text-xs font-bold text-amber-100 shadow-2xs">
            {shortBadge}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h2
                data-testid="active-chat-room-title"
                className="truncate font-display text-sm font-bold text-stone-900"
              >
                {translateChatRoomLabel(room.label, room.type, lang) ||
                  tr(
                    `Lớp ${room.classCode || room.roomId}`,
                    `Class ${room.classCode || room.roomId}`
                  )}
              </h2>
              {room.classCode && (
                <span className="hidden rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-stone-600 sm:inline-block">
                  #{room.classCode}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 truncate text-[11px] text-stone-500">
              {room.teacherName && (
                <span className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-stone-700">
                  <GraduationCap className="h-3 w-3 shrink-0 text-red-800" />
                  <span className="truncate">
                    {translateTeacherDisplayName(room.teacherName, lang)}
                  </span>
                </span>
              )}
              <span className="inline-flex shrink-0 items-center gap-1 text-stone-500">
                {subtitleRoomLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {renderConnectionBadge()}

          {isClassRoom && room.classCode && onOpenClassroom && (
            <button
              type="button"
              data-testid="chat-open-classroom-btn"
              onClick={onOpenClassroom}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2 text-xs font-bold text-red-900 transition-colors hover:bg-red-100"
              title={classroomBtnLabel}
              aria-label={classroomBtnLabel}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{classroomBtnLabel}</span>
            </button>
          )}

          {onOpenMembers && (
            <button
              type="button"
              data-testid="chat-members-btn"
              onClick={onOpenMembers}
              className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border text-xs font-semibold transition-colors ${
                isClassRoom && resolvedMemberCount !== undefined ? 'px-2' : 'w-8'
              } ${
                membersOpen
                  ? 'border-red-300 bg-red-50 text-red-800'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
              title={
                isClassRoom
                  ? tr('Thành viên & Kho tệp', 'Members & files')
                  : tr('Kho ảnh, video & tệp', 'Media & files')
              }
              aria-label={
                isClassRoom
                  ? tr('Thành viên & Kho tệp', 'Members & files')
                  : tr('Kho ảnh, video & tệp', 'Media & files')
              }
            >
              {isClassRoom ? (
                <Users className="h-4 w-4" />
              ) : (
                <FolderOpen className="h-4 w-4" />
              )}
              {isClassRoom && resolvedMemberCount !== undefined && (
                <span className="rounded-full bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-stone-700">
                  {resolvedMemberCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            data-testid="chat-header-search-btn"
            onClick={onToggleSearch}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              searchOpen
                ? 'border-red-300 bg-red-50 text-red-800'
                : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
            }`}
            title={tr('Tìm kiếm trong hội thoại', 'Search in conversation')}
            aria-label={tr('Tìm kiếm trong hội thoại', 'Search in conversation')}
          >
            <Search className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5">
          <Search className="h-4 w-4 shrink-0 text-stone-400" />
          <input
            type="text"
            data-testid="chat-inroom-search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) {
                  onPrevSearchMatch?.();
                } else {
                  onNextSearchMatch?.();
                }
              } else if (e.key === 'Escape') {
                onToggleSearch();
              }
            }}
            placeholder={tr(
              'Tìm nội dung hoặc người gửi (hiện cả ngữ cảnh)...',
              'Search messages or senders (keeps full context)...'
            )}
            className="min-w-0 flex-1 bg-transparent text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none"
            autoFocus
          />
          {searchQuery.trim() && (
            <div className="flex shrink-0 items-center gap-1">
              <span
                data-testid="chat-search-match-count"
                className="rounded bg-stone-200/80 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-stone-700"
              >
                {searchMatchCount > 0
                  ? `${Math.min(activeSearchMatchIndex + 1, searchMatchCount)}/${searchMatchCount}`
                  : '0/0'}
              </span>
              {onPrevSearchMatch && (
                <button
                  type="button"
                  data-testid="chat-search-prev"
                  onClick={onPrevSearchMatch}
                  disabled={searchMatchCount === 0}
                  aria-label={tr('Kết quả trước', 'Previous match')}
                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-stone-200 bg-white text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              )}
              {onNextSearchMatch && (
                <button
                  type="button"
                  data-testid="chat-search-next"
                  onClick={onNextSearchMatch}
                  disabled={searchMatchCount === 0}
                  aria-label={tr('Kết quả tiếp theo', 'Next match')}
                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-stone-200 bg-white text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label={tr('Xóa tìm kiếm', 'Clear search')}
              className="rounded p-0.5 text-stone-400 hover:text-stone-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </header>
  );
};

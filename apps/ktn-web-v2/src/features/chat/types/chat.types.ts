import type { UserRole } from '@/types/ktn.types';

export type MessageDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'seen' | 'failed';
export type AttachmentKind = 'image' | 'pdf' | 'audio' | 'video' | 'file';
export type ChatConnectionState = 'connected' | 'reconnecting' | 'offline';

export interface ChatAttachment {
  kind: AttachmentKind;
  url: string;
  name: string;
  sizeLabel?: string;
  durationSec?: number;
  file?: File | Blob;
  mimeType?: string;
  sizeBytes?: number;
  compressedFromBytes?: number;
  retentionDays?: number;
  expiresAt?: string;
  expired?: boolean;
}

export interface ChatReplyTarget {
  id: string;
  senderName: string;
  content: string;
}

export interface ChatReaction {
  emoji: string;
  count: number;
  users: string[];
}

export interface ChatMessage {
  id: string;
  clientMessageId?: string;
  room_id: string;
  class_code?: string;
  sender_email: string;
  sender_name: string;
  sender_role: UserRole;
  content: string;
  attachment_url?: string;
  attachment?: ChatAttachment | null;
  replyTo?: ChatReplyTarget | null;
  reactions?: ChatReaction[];
  created_at: string;
  status: MessageDeliveryStatus;
  errorMessage?: string;
  recalled?: boolean;
}

export type LmsSystemCardData =
  | {
      kind: 'homework';
      classCode: string;
      sessionNum?: number;
      title: string;
      summary?: string;
      recordingUrl?: string;
    }
  | {
      kind: 'postpone';
      classCode: string;
      sessionNum?: number;
      dateLabel?: string;
      reason?: string;
      makeupLabel?: string;
    };

export interface ChatStorageMediaItem {
  messageId: string;
  kind: 'image' | 'video';
  url: string;
  name: string;
  sizeLabel?: string;
  expired?: boolean;
  expiresAt?: string;
  senderName: string;
  createdAt: string;
}

export interface ChatStorageFileItem {
  messageId: string;
  kind: 'pdf' | 'audio' | 'file';
  url: string;
  name: string;
  sizeLabel?: string;
  senderName: string;
  createdAt: string;
}

export interface ChatStorageLinkItem {
  messageId: string;
  url: string;
  domain: string;
  senderName: string;
  createdAt: string;
  contextPreview?: string;
}

export interface PinnedAnnouncement {
  roomId: string;
  content: string;
  pinnedBy?: string;
  updatedAt?: string;
  messageId?: string | null;
}

export interface ChatRoom {
  roomId: string;
  type: 'class' | 'course' | 'student';
  classCode?: string;
  className?: string;
  courseId?: string;
  studentEmail?: string;
  studentName?: string;
  teacherName?: string;
  hasAssignedTeacher?: boolean;
  recipientTargetType?: 'teacher' | 'support_center';
  label: string;
  shortLabel?: string;
  lastMessage?: string;
  lastSenderName?: string;
  lastSenderRole?: string;
  lastMessageAt?: string | null;
  updatedAt?: string;
  lastMessageId?: string | null;
  lastReadMessageId?: string | null;
  unreadCount: number;
  unread?: boolean;
  memberCount?: number;
  hasMessages?: boolean;
  isEphemeral?: boolean;
}

export interface ChatPagination {
  hasMore: boolean;
  nextCursor: string | null;
  oldestCreatedAt: string | null;
  limit: number;
  totalAvailable: number;
}

export type ChatDemoScenario =
  | 'live_real'
  | 'demo_rich'
  | 'demo_empty'
  | 'demo_sending'
  | 'demo_failed'
  | 'demo_unread';

export interface SendMessageInput {
  roomId: string;
  classCode?: string;
  content: string;
  attachment?: ChatAttachment | null;
  replyTo?: ChatReplyTarget | null;
  clientMessageId?: string;
  isPinned?: boolean;
  roomMeta?: Partial<ChatRoom>;
}

export interface ChatMemberAttendanceSummary {
  present: number;
  late: number;
  absent: number;
  excused: number;
  total: number;
  lastDate?: string | null;
  lastStatus?: string | null;
}

export interface ChatRoomMember {
  email: string;
  name: string;
  code?: string;
  role: UserRole;
  classCode?: string;
  isPrimary?: boolean;
  isSelf?: boolean;
  specialty?: string;
  accountStatus?: string;
  phone?: string;
  parentName?: string;
  parentPhone?: string;
  enrolledClasses?: string[];
  level?: string;
  xp?: number;
  streak?: number;
  notes?: string;
  attendance?: ChatMemberAttendanceSummary | null;
  canDirectMessage?: boolean;
}

export interface ChatRoomClassInfo {
  classCode: string;
  className: string;
  schedule?: string;
  currentLesson?: number;
  totalLessons?: number;
}

export interface ChatRoomMembersResponse {
  roomId: string;
  roomType: ChatRoom['type'];
  classInfo?: ChatRoomClassInfo | null;
  teachers: ChatRoomMember[];
  students: ChatRoomMember[];
  memberCount: number;
  viewerRole?: UserRole;
}

export interface ChatReadReceiptMember {
  email: string;
  name: string;
  role: UserRole;
  code?: string;
  lastReadMessageId?: string | null;
  lastReadAt?: string | null;
  isRosterMember: boolean;
}

export interface ChatRoomReadReceiptsResponse {
  roomId: string;
  roomType: ChatRoom['type'];
  members: ChatReadReceiptMember[];
  serverTime?: string;
}

export interface ChatMessageSeenResult {
  seenBy: ChatReadReceiptMember[];
  unseenBy: ChatReadReceiptMember[];
}

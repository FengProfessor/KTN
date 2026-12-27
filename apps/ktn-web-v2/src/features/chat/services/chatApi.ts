import { ktnApi, ktnRequest } from '@/services/api/ktnApiClient';
import type {
  AttachmentKind,
  ChatAttachment,
  ChatMessage,
  ChatMessageSeenResult,
  ChatPagination,
  ChatReadReceiptMember,
  ChatRoom,
  ChatRoomMembersResponse,
  ChatRoomReadReceiptsResponse,
  ChatStorageFileItem,
  ChatStorageLinkItem,
  ChatStorageMediaItem,
  LmsSystemCardData,
  PinnedAnnouncement
} from '@/features/chat/types/chat.types';
import type { KtnStudentProfile } from '@/types/ktn.types';
import {
  getCurrentLang,
  trStatic,
  translateCourseTitle,
  translateScheduleText,
  type AppLanguage,
} from '@/i18n';

import { formatDateDivider, formatFileSize } from '@/lib/utils';

const PLACEHOLDER_ROOM_MESSAGES = new Set([
  'chưa có tin nhắn. hãy gửi lời chào đầu tiên!',
  'kênh trao đổi lớp học trực tuyến',
  'hỏi đáp bài tập, phát âm và nhận xét riêng từ lão sư',
  'nhắn riêng 1-1 với học viên',
  'nhấn để mở phòng trao đổi lớp học',
  'chưa có tin nhắn mới',
  'bắt đầu cuộc trò chuyện 1-1',
  'no messages yet. send the first greeting!',
  'no new messages',
  'no messages yet',
  'start a 1-1 conversation',
]);

export function normalizeVietnameseSearchText(input?: string | null): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function findChatSearchMatchIds(messages: ChatMessage[], searchQuery: string): string[] {
  const qNorm = normalizeVietnameseSearchText(searchQuery);
  if (!qNorm) return [];
  const matches: string[] = [];
  for (const m of messages || []) {
    if (!m || m.recalled) continue;
    const haystack = normalizeVietnameseSearchText(
      `${m.content || ''} ${m.sender_name || ''} ${m.attachment?.name || ''}`
    );
    if (haystack.includes(qNorm)) {
      matches.push(String(m.id));
    }
  }
  return matches;
}

export function resolveReplyTargetMessageId(
  messages: ChatMessage[],
  targetId?: string | null,
  replyTarget?: ChatMessage['replyTo']
): string | null {
  if (targetId && targetId !== 'quoted') {
    const direct = (messages || []).find((m) => String(m.id) === String(targetId));
    if (direct) return direct.id;
  }
  if (!replyTarget) return targetId || null;
  const senderNorm = normalizeVietnameseSearchText(replyTarget.senderName || '');
  const snippetNorm = normalizeVietnameseSearchText(replyTarget.content || '');
  if (!snippetNorm) return null;
  for (let i = (messages || []).length - 1; i >= 0; i -= 1) {
    const candidate = messages[i];
    if (!candidate) continue;
    const candSender = normalizeVietnameseSearchText(candidate.sender_name || '');
    if (senderNorm && candSender && !candSender.includes(senderNorm) && !senderNorm.includes(candSender)) {
      continue;
    }
    const candContent = normalizeVietnameseSearchText(
      formatQuotedReplyText(candidate.content, candidate.attachment)
    );
    if (candContent && (candContent.includes(snippetNorm) || snippetNorm.includes(candContent))) {
      return candidate.id;
    }
  }
  return null;
}

export function isPlaceholderRoomLastMessage(text?: string | null): boolean {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized) return true;
  return PLACEHOLDER_ROOM_MESSAGES.has(normalized);
}

export function hasRoomRealMessages(room?: Partial<ChatRoom> | null): boolean {
  if (!room) return false;
  if (typeof room.hasMessages === 'boolean') {
    return room.hasMessages;
  }
  if (room.lastMessageId && String(room.lastMessageId).trim()) {
    return true;
  }
  const msg = String(room.lastMessage || '').trim();
  if (!msg || isPlaceholderRoomLastMessage(msg)) {
    return false;
  }
  return true;
}

export function getRoomLastMessageTimestampMs(room?: Partial<ChatRoom> | null): number {
  if (!room || !hasRoomRealMessages(room)) {
    return 0;
  }
  const rawTs = room.lastMessageAt || room.updatedAt || '';
  if (!rawTs) return 0;
  const parsed = Date.parse(String(rawTs));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function sortChatRoomsLatestFirst(rooms: ChatRoom[]): ChatRoom[] {
  return [...rooms].sort((a, b) => {
    const aHasMsg = hasRoomRealMessages(a);
    const bHasMsg = hasRoomRealMessages(b);
    if (aHasMsg !== bHasMsg) {
      return aHasMsg ? -1 : 1;
    }
    if (aHasMsg && bHasMsg) {
      const aTs = getRoomLastMessageTimestampMs(a);
      const bTs = getRoomLastMessageTimestampMs(b);
      if (aTs !== bTs) {
        return bTs - aTs;
      }
      const aUnread = Number(a.unreadCount) || 0;
      const bUnread = Number(b.unreadCount) || 0;
      if (aUnread !== bUnread) {
        return bUnread - aUnread;
      }
    }
    const typeRank = (t?: string) => (t === 'class' ? 0 : t === 'course' ? 1 : 2);
    const rankDiff = typeRank(a.type) - typeRank(b.type);
    if (rankDiff !== 0) return rankDiff;
    return String(a.roomId || '').localeCompare(
      String(b.roomId || ''),
      getCurrentLang() === 'en' ? 'en' : 'vi'
    );
  });
}

export function findChatRoomByParam(
  rooms: ChatRoom[],
  roomParam?: string | null
): ChatRoom | null {
  const trimmed = String(roomParam || '').trim();
  if (!trimmed || !Array.isArray(rooms) || rooms.length === 0) return null;

  const normParam = trimmed.toUpperCase().replace(/^DIRECT:STUDENT:/, 'STUDENT:');

  // 1. Always prefer exact roomId match (case-insensitive)
  const exactMatch = rooms.find(
    (r) => String(r.roomId || '').trim().toUpperCase() === normParam
  );
  if (exactMatch) return exactMatch;

  // 2. Fallback by classCode ONLY when targeting a class room (`class:<CODE>` or legacy bare `<CODE>`),
  //    and ONLY match actual class group rooms — never 1-1 `student:` threads carrying student `classCode` metadata.
  const isTargetingClassRoom =
    normParam.startsWith('CLASS:') || !normParam.includes(':');
  if (!isTargetingClassRoom) return null;

  const normClassParam = normParam.replace(/^CLASS:/, '').trim();
  if (!normClassParam) return null;

  return (
    rooms.find((r) => {
      const normRoomId = String(r.roomId || '').trim().toUpperCase();
      const isClassRoom = r.type === 'class' || normRoomId.startsWith('CLASS:');
      if (!isClassRoom) return false;
      return String(r.classCode || '').trim().toUpperCase() === normClassParam;
    }) || null
  );
}

export function translateTeacherDisplayName(
  name?: string | null,
  langOverride?: AppLanguage
): string {
  const raw = String(name || '').trim();
  const lang = langOverride ?? getCurrentLang();
  if (lang !== 'en' || !raw) return raw;
  if (raw === 'Ban Giảng Huấn KTN') return 'KTN Academic Team';
  if (raw === 'Học vụ Khổng Tử Nhí') return 'KTN Academic Office';
  if (raw === 'Trung tâm Khổng Tử Nhí') return 'KTN Center';
  if (raw === 'Chưa phân công giáo viên') return 'No teacher assigned yet';
  return translateScheduleText(raw, 'en')
    .replace(/^Cô\s+/i, 'Ms. ')
    .replace(/^Thầy\s+/i, 'Mr. ');
}

export function translateChatRoomLabel(
  label?: string | null,
  _roomType?: ChatRoom['type'],
  langOverride?: AppLanguage
): string {
  const raw = String(label || '').trim();
  const lang = langOverride ?? getCurrentLang();
  if (lang !== 'en' || !raw) return raw;

  if (raw === 'Lão sư Chủ nhiệm & Học vụ KTN (1-1)') {
    return 'Homeroom Teacher & KTN Academic Support (1-1)';
  }
  if (raw === '1-1 Giáo viên') return '1-1 Teacher';
  if (raw === 'Nhắn riêng Cô') return 'Private chat with Teacher';
  if (raw === '🏢 Học vụ Khổng Tử Nhí') return '🏢 KTN Academic Office';
  if (raw === 'Học vụ Khổng Tử Nhí') return 'KTN Academic Office';
  if (raw === 'Học vụ KTN (Trung tâm)') return 'KTN Academic Office (Center)';
  if (raw === 'Học vụ KTN') return 'KTN Academic Office';
  if (raw === 'Trung tâm') return 'KTN Center';

  const courseTranslated = translateCourseTitle(raw, 'en');
  if (courseTranslated !== raw) return courseTranslated;

  let out = raw
    .replace(/Nhóm\s+Lớp\s+/gi, 'Class Group ')
    .replace(/\(Trao\s+đổi\s+1-1\)/gi, '(1-1 Direct)')
    .replace(/^Học\s+viên\s*\(/i, 'Student (')
    .replace(/^Phòng\s+/i, 'Room ')
    .replace(/^Cô\s+/i, 'Ms. ')
    .replace(/^Thầy\s+/i, 'Mr. ');

  out = translateScheduleText(out, 'en');
  return out;
}

export function translateAttachmentFallbackName(
  name?: string | null,
  langOverride?: AppLanguage
): string {
  const raw = String(name || '').trim();
  const lang = langOverride ?? getCurrentLang();
  if (lang !== 'en' || !raw) return raw;
  const map: Record<string, string> = {
    'Tệp đính kèm': 'Attachment',
    'Hình ảnh lớp học': 'Class image',
    'Video lớp học': 'Class video',
    'Video đính kèm': 'Attached video',
    'Tin nhắn thoại': 'Voice message',
    'Bản thu âm': 'Voice recording',
    'Tài liệu PDF': 'PDF Document',
    'Tài liệu học tập': 'Study document',
    'Tài liệu đính kèm': 'Attached document',
  };
  return map[raw] || raw;
}

export function isImageAttachmentPlaceholder(
  content?: string | null,
  attachment?: ChatAttachment | null
): boolean {
  const trimmed = String(content || '').trim();
  if (
    /^\[(?:Đã (?:gửi|đính kèm)|Sent|Attached) (?:ảnh|hình ảnh|an image|image)(?::\s*[^\r\n]*)?(?:\]|$)/i.test(trimmed) ||
    /^\[(?:Ảnh|Hình ảnh|Image)(?: đính kèm| attached)?(?::\s*[^\r\n]*)?(?:\]|$)/i.test(trimmed)
  ) {
    return true;
  }
  if (attachment?.kind === 'image') {
    if (!trimmed) return true;
    const attName = String(attachment.name || '').trim().toLowerCase();
    if (attName && trimmed.toLowerCase() === attName) return true;
  }
  return false;
}

export function formatQuotedReplyText(
  content?: string | null,
  attachment?: ChatAttachment | null,
  langOverride?: AppLanguage
): string {
  const lang = langOverride ?? getCurrentLang();
  const trimmed = String(content || '').trim();
  if (
    isImageAttachmentPlaceholder(trimmed, attachment) ||
    trimmed === '📷 Hình ảnh' ||
    trimmed === '📷 Image'
  ) {
    return trStatic('📷 Hình ảnh', '📷 Image', lang);
  }
  if (trimmed === '🎤 Tin nhắn thoại' || trimmed === '🎤 Voice message') {
    return trStatic('🎤 Tin nhắn thoại', '🎤 Voice message', lang);
  }
  const fileMatch = trimmed.match(
    /^\[(?:Đã (?:đính kèm|gửi) (?:tệp|file)|(?:Attached|Sent) file):\s*([^\r\n\]]+)(?:\]|$)/i
  );
  if (fileMatch) {
    return `📎 ${fileMatch[1].trim()}`;
  }
  const videoMatch = trimmed.match(/^\[(?:Đã gửi|Sent) video:\s*([^\r\n\]]+)(?:\]|$)/i);
  if (videoMatch) {
    return `🎬 ${videoMatch[1].trim()}`;
  }
  if (!trimmed && attachment) {
    if (attachment.kind === 'pdf' || attachment.kind === 'file') {
      const attName = translateAttachmentFallbackName(attachment.name, lang);
      return `📎 ${attName || trStatic('Tài liệu đính kèm', 'Attached document', lang)}`;
    }
    if (attachment.kind === 'video') {
      const attName = translateAttachmentFallbackName(attachment.name, lang);
      return `🎬 ${attName || 'Video'}`;
    }
    if (attachment.kind === 'audio') {
      return trStatic('🎤 Tin nhắn thoại', '🎤 Voice message', lang);
    }
  }
  return trimmed;
}

export function isRedundantAttachmentPlaceholder(
  content?: string | null,
  hasAttachment = false,
  attachmentName?: string | null
): boolean {
  if (!hasAttachment) return false;
  const trimmed = String(content || '').trim();
  if (!trimmed) return true;
  if (/^\[(?:Đã gửi|Sent) (?:ảnh|hình ảnh|video|tệp|file|âm thanh|image|audio)(?::\s*[^\r\n]+)?\]$/i.test(trimmed)) {
    return true;
  }
  if (/^\[(?:Đã đính kèm|Attached) (?:tệp|file|ảnh|hình ảnh|image)(?::\s*[^\r\n]+)?\]$/i.test(trimmed)) {
    return true;
  }
  if (/^\[(?:Ảnh|Hình ảnh|Video|Tệp|File|Âm thanh|Image|Audio)(?: đính kèm| attached)?(?::\s*[^\r\n]+)?\]$/i.test(trimmed)) {
    return true;
  }
  if (attachmentName && trimmed.toLowerCase() === String(attachmentName).trim().toLowerCase()) {
    return true;
  }
  return false;
}

export function getDisplayMessageCaption(
  message: Pick<ChatMessage, 'content' | 'attachment' | 'attachment_url'>
): string {
  const rawContent = String(message.content || '').trim();
  const hasAttachment = Boolean(message.attachment?.url || message.attachment_url);
  if (isRedundantAttachmentPlaceholder(rawContent, hasAttachment, message.attachment?.name)) {
    return '';
  }
  return rawContent;
}

export function truncateFileName(
  name?: string | null,
  maxLength = 28,
  langOverride?: AppLanguage
): string {
  const clean = String(name || '').trim();
  if (!clean) return trStatic('Tệp đính kèm', 'Attachment', langOverride);
  if (clean.length <= maxLength) return clean;
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx > 0 && clean.length - dotIdx <= 8) {
    const ext = clean.slice(dotIdx);
    const stem = clean.slice(0, dotIdx);
    const avail = Math.max(8, maxLength - ext.length - 1);
    const headLen = Math.ceil(avail * 0.65);
    const tailLen = Math.max(3, avail - headLen);
    return `${stem.slice(0, headLen)}…${stem.slice(-tailLen)}${ext}`;
  }
  return `${clean.slice(0, Math.max(8, maxLength - 1))}…`;
}

export function formatRoomPreviewText(
  room: ChatRoom,
  langOverride?: AppLanguage
): string {
  const lang = langOverride ?? getCurrentLang();
  if (!hasRoomRealMessages(room)) {
    return room.type === 'student'
      ? trStatic('Bắt đầu cuộc trò chuyện 1-1', 'Start a 1-1 conversation', lang)
      : trStatic('Chưa có tin nhắn', 'No messages yet', lang);
  }
  const imageLabel = trStatic('📷 Hình ảnh', '📷 Image', lang);
  const raw = String(room.lastMessage || '').trim();
  if (raw === RECALLED_MESSAGE_TOKEN) {
    const recalledLabel = trStatic('Tin nhắn đã được thu hồi', 'Message recalled', lang);
    if (room.type !== 'student' && room.lastSenderName) {
      const senderShort = String(room.lastSenderName).trim();
      if (senderShort) return `${senderShort}: ${recalledLabel}`;
    }
    return recalledLabel;
  }
  let preview = raw
    .replace(/^\[(?:Trả lời|Reply to) (?:[^\]:]+:\s*"[^\r\n]*"|[^\]]+)\]\s*/i, '↩ ')
    .replace(/\[(?:Đã gửi|Sent) (?:ảnh|hình ảnh|an image|image)(?::\s*[^\r\n]*)?(?:\]|$)/i, imageLabel)
    .replace(/\[(?:Đã đính kèm|Attached) (?:ảnh|hình ảnh|an image|image)(?::\s*[^\r\n]*)?(?:\]|$)/i, imageLabel)
    .replace(/\[(?:Ảnh|Hình ảnh|Image)(?: đính kèm| attached)?(?:\]|$)/i, imageLabel)
    .replace(/📷\s*(?:Hình ảnh|Image)/g, imageLabel)
    .replace(/\[(?:Đã gửi|Sent) video:\s*([^\r\n\]]+)(?:\]|$)/i, (_m, fn) => `🎬 Video (${truncateFileName(fn, 18, lang)})`)
    .replace(/\[(?:Đã đính kèm|Attached) (?:tệp|file):\s*([^\r\n\]]+)(?:\]|$)/i, (_m, fn) => `📎 ${truncateFileName(fn, 20, lang)}`)
    .replace(/\s+/g, ' ')
    .trim();

  if (!preview || preview === '↩') {
    preview = preview === '↩' ? `↩ ${imageLabel}` : imageLabel;
  }

  if (room.type !== 'student' && room.lastSenderName) {
    const senderShort = String(room.lastSenderName).trim();
    if (senderShort && !preview.toLowerCase().startsWith(senderShort.toLowerCase())) {
      return `${senderShort}: ${preview}`;
    }
  }
  return preview;
}

export function shouldGroupWithPreviousMessage(
  prev: ChatMessage | null | undefined,
  curr: ChatMessage
): boolean {
  if (!prev) return false;
  if (prev.status === 'failed' || curr.status === 'failed') return false;
  const prevEmail = String(prev.sender_email || '').trim().toLowerCase();
  const currEmail = String(curr.sender_email || '').trim().toLowerCase();
  if (!prevEmail || !currEmail || prevEmail !== currEmail) return false;
  if (prev.sender_role !== curr.sender_role) return false;
  if (formatDateDivider(prev.created_at) !== formatDateDivider(curr.created_at)) return false;
  const prevMs = Date.parse(prev.created_at);
  const currMs = Date.parse(curr.created_at);
  if (!Number.isFinite(prevMs) || !Number.isFinite(currMs)) return false;
  return Math.abs(currMs - prevMs) <= 5 * 60 * 1000;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const hashIdx = dataUrl.indexOf('#');
  const cleanUrl = hashIdx >= 0 ? dataUrl.slice(0, hashIdx) : dataUrl;
  const commaIdx = cleanUrl.indexOf(',');
  if (commaIdx < 0) return new Blob([]);
  const meta = cleanUrl.slice(5, commaIdx);
  const b64 = cleanUrl.slice(commaIdx + 1);
  const mimeMatch = meta.match(/^([^;]+)/);
  const mimeType = (mimeMatch && mimeMatch[1]) || 'application/octet-stream';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

async function ensureRemoteAttachment(att: ChatAttachment): Promise<ChatAttachment> {
  if (!att || (!att.url && !att.file)) return att;
  if (!att.file && (att.url.startsWith('http://') || att.url.startsWith('https://'))) {
    return att;
  }
  if (!att.file && att.kind === 'audio' && att.url.startsWith('data:audio/') && att.url.length <= 180 * 1024) {
    return att;
  }

  let blob: Blob | null = att.file || null;
  if (!blob) {
    if (att.url.startsWith('data:')) {
      blob = dataUrlToBlob(att.url);
    } else if (att.url.startsWith('blob:')) {
      const r = await fetch(att.url);
      blob = await r.blob();
    }
  }

  if (!blob || blob.size <= 0) {
    throw new Error(
      trStatic(
        'Không thể đọc dữ liệu tệp đính kèm. Vui lòng chọn lại tệp.',
        'Unable to read attachment data. Please select the file again.'
      )
    );
  }

  const uploaded = await ktnApi.uploadChatFile(
    blob,
    att.name || `chat_${Date.now()}.bin`,
    (percent) => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('ktn:chat-upload-progress', {
            detail: { fileName: att.name, percent }
          })
        );
      }
    }
  );

  if (!uploaded?.fileUrl || !/^https?:\/\//i.test(uploaded.fileUrl)) {
    throw new Error(
      trStatic(
        'Tải tệp lên chưa thành công. Vui lòng thử lại.',
        'File upload failed. Please try again.'
      )
    );
  }

  return {
    ...att,
    url: uploaded.fileUrl,
    mimeType: uploaded.fileType || att.mimeType,
    sizeBytes: uploaded.size || att.sizeBytes,
    sizeLabel: att.sizeLabel || (uploaded.size ? formatFileSize(uploaded.size) : undefined)
  };
}

export function parseAttachmentFromUrl(rawUrl?: string | null): ChatAttachment | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const s = rawUrl.trim();
  let kind: AttachmentKind = 'file';
  let name = trStatic('Tệp đính kèm', 'Attachment');
  let sizeLabel = '';
  let sizeBytes: number | undefined;
  let mimeType: string | undefined;
  let durationSec: number | undefined;
  let compressedFromBytes: number | undefined;
  let retentionDays: number | undefined;
  let expiresAt: string | undefined;
  let expired = false;

  try {
    const hashIdx = s.indexOf('#');
    if (hashIdx >= 0) {
      const params = new URLSearchParams(s.slice(hashIdx + 1));
      const pKind = params.get('kind') as AttachmentKind | null;
      if (pKind && ['image', 'pdf', 'audio', 'video', 'file'].includes(pKind)) kind = pKind;
      if (params.get('name')) name = params.get('name') || name;
      if (params.get('size')) sizeLabel = params.get('size') || '';
      if (params.get('bytes')) sizeBytes = Number(params.get('bytes')) || undefined;
      if (params.get('mime')) mimeType = params.get('mime') || undefined;
      if (params.get('dur')) durationSec = Number(params.get('dur')) || undefined;
      if (params.get('compressedFrom')) {
        compressedFromBytes = Number(params.get('compressedFrom')) || undefined;
      }
      if (params.get('retention')) {
        retentionDays = Number(params.get('retention')) || undefined;
      }
      if (params.get('expiresAt')) {
        expiresAt = params.get('expiresAt') || undefined;
      }
      if (params.get('expired') === '1' || params.get('expired') === 'true') {
        expired = true;
      }
    } else if (/^data:image\/|\.(png|jpg|jpeg|webp|gif|svg|bmp|heic)(\?|$)/i.test(s)) {
      kind = 'image';
      const rawFileName = s.split('#')[0].split('?')[0].split('/').pop() || '';
      name = rawFileName && /\.(png|jpg|jpeg|webp|gif|svg|bmp|heic)$/i.test(rawFileName)
        ? rawFileName.replace(/^\d{10,15}-/, '')
        : trStatic('Hình ảnh lớp học', 'Class image');
    } else if (/\.(mp4|mov|m4v|webm)(\?|$)/i.test(s)) {
      kind = 'video';
      name = trStatic('Video lớp học', 'Class video');
    } else if (/^data:audio\/|\.(wav|mp3|m4a|webm|ogg)(\?|$)/i.test(s)) {
      kind = 'audio';
      name = trStatic('Tin nhắn thoại', 'Voice message');
    } else if (/\.pdf(\?|$)/i.test(s)) {
      kind = 'pdf';
      name = s.split('/').pop()?.split('?')[0] || trStatic('Tài liệu PDF', 'PDF Document');
    }
  } catch {
    // Fallback
  }

  return {
    kind,
    url: expired ? '' : s.split('#')[0],
    name,
    sizeLabel: sizeLabel || (sizeBytes ? formatFileSize(sizeBytes) : undefined),
    sizeBytes,
    mimeType,
    durationSec,
    ...(compressedFromBytes ? { compressedFromBytes } : {}),
    ...(retentionDays ? { retentionDays } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(expired ? { expired: true } : {}),
  };
}

export function encodeAttachmentUrl(att: ChatAttachment): string {
  const baseUrl = att.expired ? '' : String(att.url || '').split('#')[0];
  const params = new URLSearchParams();
  params.set('kind', att.kind);
  params.set('name', att.name);
  const resolvedSizeLabel = att.sizeLabel || (att.sizeBytes ? formatFileSize(att.sizeBytes) : '');
  if (resolvedSizeLabel) params.set('size', resolvedSizeLabel);
  if (att.sizeBytes && att.sizeBytes > 0) params.set('bytes', String(att.sizeBytes));
  if (att.mimeType) params.set('mime', att.mimeType);
  if (att.durationSec) params.set('dur', String(att.durationSec));
  if (att.compressedFromBytes && att.compressedFromBytes > 0) {
    params.set('compressedFrom', String(att.compressedFromBytes));
  }
  if (att.retentionDays && att.retentionDays > 0) {
    params.set('retention', String(att.retentionDays));
  }
  if (att.expiresAt) params.set('expiresAt', att.expiresAt);
  if (att.expired) params.set('expired', '1');
  return `${baseUrl}#${params.toString()}`;
}

export function extractClientMessageIdFromServerId(serverId: string): string | undefined {
  const match = String(serverId || '').match(/^MSG-IDEM-[a-z0-9-]+__([a-zA-Z0-9_.-]+)$/);
  return match ? match[1] : undefined;
}

export const RECALLED_MESSAGE_TOKEN = '__KTN_RECALLED__';

export function parseLmsSystemMessage(
  content?: string | null,
  fallbackClassCode?: string | null
): LmsSystemCardData | null {
  const lines = String(content || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const fallbackCls = String(fallbackClassCode || '')
    .replace(/^class:/i, '')
    .trim()
    .toUpperCase();

  const hwHeader = lines[0].match(/^📚\s*BTVN\s+Buổi\s+(\d+)\s*[—–-]\s*(.+)$/i);
  if (hwHeader) {
    const sessionNum = Number(hwHeader[1]) || undefined;
    let rawTitle = hwHeader[2].trim();
    let parsedClass = fallbackCls;
    const trailingCls = rawTitle.match(/^(.*?)\s*\(([A-Z0-9][A-Z0-9_-]{1,24})\)$/);
    if (trailingCls && trailingCls[1].trim()) {
      rawTitle = trailingCls[1].trim();
      parsedClass = trailingCls[2].trim().toUpperCase();
    }
    let summary = '';
    let recordingUrl = '';
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^Nội dung:\s*/i.test(line)) {
        summary = line.replace(/^Nội dung:\s*/i, '').trim();
      } else if (/video xem lại buổi học:\s*(https?:\/\/\S+)/i.test(line)) {
        const vm = line.match(/video xem lại buổi học:\s*(https?:\/\/\S+)/i);
        if (vm) recordingUrl = vm[1].replace(/[),.;]+$/, '');
      }
    }
    return {
      kind: 'homework',
      classCode: parsedClass,
      sessionNum,
      title: rawTitle,
      ...(summary ? { summary } : {}),
      ...(recordingUrl ? { recordingUrl } : {}),
    };
  }

  const postponeHeader = lines[0].match(
    /^⏸\s*Thông báo hoãn\s+(?:Buổi\s+(\d+)\s+|buổi học\s+)\(([^)]+)\)\s*[—–-]\s*Lớp\s+([A-Za-z0-9_-]+)/i
  );
  if (postponeHeader) {
    const sessionNum = postponeHeader[1] ? Number(postponeHeader[1]) || undefined : undefined;
    const dateLabel = postponeHeader[2]?.trim() || undefined;
    const parsedClass = (postponeHeader[3] || fallbackCls).trim().toUpperCase();
    let reason = '';
    let makeupLabel = '';
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^Lý do:\s*/i.test(line)) {
        reason = line.replace(/^Lý do:\s*/i, '').trim();
      } else if (/^Lịch học bù(?:\s+dự kiến)?:\s*/i.test(line)) {
        makeupLabel = line.replace(/^Lịch học bù(?:\s+dự kiến)?:\s*/i, '').trim();
      }
    }
    return {
      kind: 'postpone',
      classCode: parsedClass,
      ...(sessionNum ? { sessionNum } : {}),
      ...(dateLabel ? { dateLabel } : {}),
      ...(reason ? { reason } : {}),
      ...(makeupLabel ? { makeupLabel } : {}),
    };
  }

  return null;
}

export function extractRoomStorageItems(messages: ChatMessage[]): {
  media: ChatStorageMediaItem[];
  files: ChatStorageFileItem[];
  links: ChatStorageLinkItem[];
} {
  const media: ChatStorageMediaItem[] = [];
  const files: ChatStorageFileItem[] = [];
  const links: ChatStorageLinkItem[] = [];
  const seenUrls = new Set<string>();

  const ordered = [...(messages || [])].sort((a, b) => {
    const ta = Date.parse(a.created_at || '') || 0;
    const tb = Date.parse(b.created_at || '') || 0;
    return tb - ta;
  });

  for (const msg of ordered) {
    if (!msg || msg.recalled || msg.status === 'failed') continue;
    const senderName = msg.sender_name || trStatic('Thành viên KTN', 'KTN Member');
    const att = msg.attachment;

    if (att) {
      if (att.kind === 'image' || att.kind === 'video') {
        if (att.url || att.expired) {
          media.push({
            messageId: msg.id,
            kind: att.kind,
            url: att.url,
            name: att.name,
            sizeLabel: att.sizeLabel,
            expired: att.expired,
            expiresAt: att.expiresAt,
            senderName,
            createdAt: msg.created_at,
          });
        }
      } else if (att.url) {
        files.push({
          messageId: msg.id,
          kind: att.kind,
          url: att.url,
          name: att.name,
          sizeLabel: att.sizeLabel,
          senderName,
          createdAt: msg.created_at,
        });
      }
    }

    const content = String(msg.content || '').trim();
    if (content && content !== RECALLED_MESSAGE_TOKEN) {
      const urlMatches = content.match(/https?:\/\/[^\s<>"'`]+/gi) || [];
      for (const rawMatch of urlMatches) {
        const cleanUrl = rawMatch.replace(/[),.;!?]+$/, '');
        if (!cleanUrl || seenUrls.has(cleanUrl)) continue;
        seenUrls.add(cleanUrl);
        let domain = cleanUrl;
        try {
          domain = new URL(cleanUrl).hostname.replace(/^www\./i, '') || cleanUrl;
        } catch {
          // keep fallback
        }
        links.push({
          messageId: msg.id,
          url: cleanUrl,
          domain,
          senderName,
          createdAt: msg.created_at,
          contextPreview: content.replace(/\s+/g, ' ').slice(0, 90),
        });
      }
    }
  }

  return { media, files, links };
}

export function normalizeServerMessage(raw: Record<string, unknown>): ChatMessage {
  const attUrl = typeof raw.attachment_url === 'string' ? raw.attachment_url : '';
  const rawContent = String(raw.content || raw.text || '').trim();
  const isRecalled = rawContent === RECALLED_MESSAGE_TOKEN;
  let replyTo: ChatMessage['replyTo'] = null;
  let cleanContent = isRecalled ? '' : rawContent;

  if (!isRecalled) {
    const replyMatch = rawContent.match(/^\[(?:Trả lời|Reply to) ([^\]:]+): "([^\r\n]*)"\](?:\r?\n|$)([\s\S]*)$/);
    if (replyMatch) {
      replyTo = {
        id: 'quoted',
        senderName: replyMatch[1],
        content: replyMatch[2]
      };
      cleanContent = replyMatch[3].trim();
    }
  }

  const serverId = String(raw.id || '');
  const resolvedClientMsgId =
    typeof raw.clientMessageId === 'string' && raw.clientMessageId.trim()
      ? raw.clientMessageId.trim()
      : typeof raw.client_message_id === 'string' && raw.client_message_id.trim()
      ? raw.client_message_id.trim()
      : extractClientMessageIdFromServerId(serverId);

  const rawMeta = (raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : null) as Record<string, unknown> | null;
  const parsedReactions = Array.isArray(rawMeta?.reactions)
    ? (rawMeta.reactions as Array<Record<string, unknown>>)
        .filter((r) => r && typeof r.emoji === 'string' && Array.isArray(r.users) && r.users.length > 0)
        .map((r) => ({
          emoji: String(r.emoji),
          count: Number(r.count || (r.users as unknown[]).length || 0),
          users: (r.users as unknown[]).map((u) => String(u || '')).filter(Boolean),
        }))
    : [];

  return {
    id: serverId,
    clientMessageId: resolvedClientMsgId,
    room_id: String(raw.room_id || raw.class_code || ''),
    class_code: typeof raw.class_code === 'string' ? raw.class_code : undefined,
    sender_email: String(raw.sender_email || ''),
    sender_name: String(raw.sender_name || trStatic('Thành viên KTN', 'KTN Member')),
    sender_role: (raw.sender_role as ChatMessage['sender_role']) || 'student',
    content: cleanContent,
    attachment_url: isRecalled ? '' : attUrl,
    attachment: isRecalled ? null : parseAttachmentFromUrl(attUrl),
    replyTo,
    reactions: parsedReactions,
    created_at: String(raw.created_at || new Date().toISOString()),
    status: 'sent',
    ...(isRecalled ? { recalled: true } : {}),
  };
}

export const chatApi = {
  async getRooms(): Promise<{
    role: string;
    groupRooms: ChatRoom[];
    privateRoom?: ChatRoom;
    privateThreads?: ChatRoom[];
  }> {
    const res = await ktnRequest<{
      ok: boolean;
      role: string;
      groupRooms: ChatRoom[];
      allGroupRooms?: ChatRoom[];
      emptyGroupRooms?: ChatRoom[];
      privateRoom?: ChatRoom;
      privateThreads?: ChatRoom[];
    }>('/api/ktn/messages/rooms');

    const normalizeRoom = (r: ChatRoom): ChatRoom => {
      const hasRealMsg = hasRoomRealMessages(r);
      const resolvedLastMessageAt = hasRealMsg ? r.lastMessageAt || r.updatedAt || null : null;
      return {
        ...r,
        hasMessages: hasRealMsg,
        lastMessageAt: resolvedLastMessageAt,
        updatedAt: resolvedLastMessageAt || undefined,
        unreadCount:
          hasRealMsg && typeof r.unreadCount === 'number'
            ? r.unreadCount
            : hasRealMsg && r.unread
            ? 1
            : 0,
        memberCount: typeof r.memberCount === 'number' ? r.memberCount : undefined,
      };
    };

    const rawGroups = [
      ...(Array.isArray(res.groupRooms) ? res.groupRooms : []),
      ...(Array.isArray(res.allGroupRooms) ? res.allGroupRooms : []),
      ...(Array.isArray(res.emptyGroupRooms) ? res.emptyGroupRooms : []),
    ];
    const dedupedGroups = new Map<string, ChatRoom>();
    for (const grp of rawGroups) {
      if (!grp || !grp.roomId) continue;
      const key = String(grp.roomId).trim().toUpperCase();
      const norm = normalizeRoom(grp);
      const existing = dedupedGroups.get(key);
      if (!existing || (!hasRoomRealMessages(existing) && hasRoomRealMessages(norm))) {
        dedupedGroups.set(key, norm);
      }
    }

    return {
      role: res.role,
      groupRooms: Array.from(dedupedGroups.values()),
      privateRoom: res.privateRoom ? normalizeRoom(res.privateRoom) : undefined,
      privateThreads: (res.privateThreads || []).map(normalizeRoom),
    };
  },

  async getMessages(
    roomId: string,
    options: { limit?: number; before?: string | null; after?: string | null } = {}
  ): Promise<{
    roomId: string;
    messages: ChatMessage[];
    pinnedMessage: PinnedAnnouncement | null;
    pagination: ChatPagination;
  }> {
    const params = new URLSearchParams();
    params.set('roomId', roomId);
    if (options.limit) params.set('limit', String(options.limit));
    if (options.before) params.set('before', options.before);
    if (options.after) params.set('after', options.after);

    const res = await ktnRequest<{
      ok: boolean;
      roomId: string;
      messages: Array<Record<string, unknown>>;
      pinnedMessage?: PinnedAnnouncement | null;
      pagination?: ChatPagination;
    }>(`/api/ktn/messages?${params.toString()}`);

    const messages = (Array.isArray(res.messages) ? res.messages : []).map(normalizeServerMessage);
    return {
      roomId: res.roomId || roomId,
      messages,
      pinnedMessage: res.pinnedMessage || null,
      pagination: res.pagination || {
        hasMore: false,
        nextCursor: null,
        oldestCreatedAt: messages[0]?.created_at || null,
        limit: options.limit || 50,
        totalAvailable: messages.length
      }
    };
  },

  async sendMessage(payload: {
    roomId: string;
    classCode?: string;
    content: string;
    attachment?: ChatAttachment | null;
    replyTo?: ChatMessage['replyTo'];
    clientMessageId: string;
    isPinned?: boolean;
  }): Promise<{
    message: ChatMessage;
    clientMessageId: string;
    serverMessageId: string;
    idempotent?: boolean;
  }> {
    const replyQuoteText = payload.replyTo
      ? formatQuotedReplyText(payload.replyTo.content).slice(0, 60)
      : '';
    const finalContent = payload.replyTo
      ? `[Trả lời ${payload.replyTo.senderName}: "${replyQuoteText}"]${
          payload.content ? `\n${payload.content}` : ''
        }`
      : payload.content;
    const resolvedAttachment = payload.attachment
      ? await ensureRemoteAttachment(payload.attachment)
      : null;
    const attachmentUrl = resolvedAttachment ? encodeAttachmentUrl(resolvedAttachment) : '';

    const res = await ktnRequest<{
      ok: boolean;
      persisted: boolean;
      idempotent?: boolean;
      clientMessageId?: string;
      serverMessageId?: string;
      message: Record<string, unknown>;
    }>('/api/ktn/messages', {
      method: 'POST',
      body: JSON.stringify({
        roomId: payload.roomId,
        classCode: payload.classCode || payload.roomId,
        content: finalContent,
        attachmentUrl,
        clientMessageId: payload.clientMessageId,
        isPinned: payload.isPinned
      })
    });

    if (!res.persisted || !res.message || !res.message.id) {
      throw new Error(
        trStatic(
          'Chưa gửi được tin nhắn. Vui lòng thử lại.',
          'Could not send message. Please try again.'
        )
      );
    }

    const msg = normalizeServerMessage(res.message);
    return {
      message: msg,
      clientMessageId: res.clientMessageId || payload.clientMessageId,
      serverMessageId: String(res.serverMessageId || msg.id),
      idempotent: res.idempotent
    };
  },

  async pinAnnouncement(roomId: string, content: string, messageId?: string): Promise<PinnedAnnouncement> {
    const res = await ktnRequest<{
      ok: boolean;
      pinnedMessage: PinnedAnnouncement;
    }>('/api/ktn/messages/pin', {
      method: 'POST',
      body: JSON.stringify({ roomId, content, messageId })
    });
    return res.pinnedMessage;
  },

  async unpinRoomAnnouncement(roomId: string): Promise<null> {
    await ktnRequest<{
      ok: boolean;
      pinnedMessage: null;
    }>('/api/ktn/messages/unpin', {
      method: 'POST',
      body: JSON.stringify({ roomId })
    });
    return null;
  },

  async recallChatMessage(
    roomId: string,
    messageId: string
  ): Promise<{ messageId: string; recalled: boolean }> {
    const res = await ktnRequest<{
      ok: boolean;
      messageId: string;
      recalled: boolean;
    }>('/api/ktn/messages/recall', {
      method: 'POST',
      body: JSON.stringify({ roomId, messageId })
    });
    return {
      messageId: res.messageId || messageId,
      recalled: res.recalled !== false,
    };
  },

  async markRoomRead(roomId: string, lastReadMessageId?: string | null): Promise<void> {
    await ktnRequest('/api/ktn/messages/read', {
      method: 'POST',
      silentBackgroundSync: true,
      body: JSON.stringify({
        roomId,
        lastReadMessageId: lastReadMessageId || null,
        lastReadAt: new Date().toISOString()
      })
    });
  },

  async searchMessageCandidates(
    params: { q?: string; classCode?: string; limit?: number } = {},
    signal?: AbortSignal
  ): Promise<KtnStudentProfile[]> {
    const normalizeCandidate = (raw: Record<string, unknown>): KtnStudentProfile | null => {
      const email = String(raw.email || raw.studentEmail || '')
        .trim()
        .toLowerCase();
      if (!email) return null;
      const name = String(raw.name || raw.studentName || email).trim();
      const code = String(raw.code || raw.studentCode || '').trim() || undefined;
      const classCode =
        String(raw.class_code ?? raw.classCode ?? '')
          .trim()
          .toUpperCase() || null;
      return {
        email,
        name,
        code,
        class_code: classCode,
        phone: typeof raw.phone === 'string' ? raw.phone : undefined,
        parent_name:
          typeof raw.parent_name === 'string'
            ? raw.parent_name
            : typeof raw.parentName === 'string'
            ? raw.parentName
            : undefined,
      };
    };

    const qs = new URLSearchParams();
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.classCode?.trim()) qs.set('classCode', params.classCode.trim());
    qs.set('limit', String(params.limit || 25));

    try {
      const res = await ktnRequest<{
        ok: boolean;
        items?: Array<Record<string, unknown>>;
        candidates?: Array<Record<string, unknown>>;
      }>(`/api/ktn/messages/candidates?${qs.toString()}`, { signal });
      const rawList = Array.isArray(res.candidates)
        ? res.candidates
        : Array.isArray(res.items)
        ? res.items
        : [];
      return rawList
        .map((item) => normalizeCandidate(item))
        .filter((item): item is KtnStudentProfile => Boolean(item));
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw err;
      }
      const fallback = await ktnApi.searchStudents(
        { q: params.q?.trim() || '', classCode: params.classCode, limit: params.limit || 25, offset: 0 },
        signal
      );
      const rawItems = Array.isArray(fallback.items) ? fallback.items : [];
      return rawItems
        .map((item) => normalizeCandidate(item as unknown as Record<string, unknown>))
        .filter((item): item is KtnStudentProfile => Boolean(item));
    }
  },

  async getRoomMembers(roomId: string): Promise<ChatRoomMembersResponse> {
    const res = await ktnRequest<{ ok: boolean } & ChatRoomMembersResponse>(
      `/api/ktn/messages/members?roomId=${encodeURIComponent(roomId)}`
    );
    return {
      roomId: res.roomId || roomId,
      roomType: res.roomType || 'class',
      classInfo: res.classInfo || null,
      teachers: Array.isArray(res.teachers) ? res.teachers : [],
      students: Array.isArray(res.students) ? res.students : [],
      memberCount:
        typeof res.memberCount === 'number'
          ? res.memberCount
          : (res.teachers?.length || 0) + (res.students?.length || 0),
      viewerRole: res.viewerRole,
    };
  },

  async reactToMessage(
    roomId: string,
    messageId: string,
    emoji: string
  ): Promise<{ ok: boolean; reactions: ChatMessage['reactions'] }> {
    const res = await ktnRequest<{
      ok: boolean;
      reactions?: ChatMessage['reactions'];
    }>('/api/ktn/messages/react', {
      method: 'POST',
      body: JSON.stringify({ roomId, messageId, emoji }),
    });
    return {
      ok: Boolean(res?.ok),
      reactions: Array.isArray(res?.reactions) ? res.reactions : [],
    };
  },

  async getRoomReadReceipts(roomId: string): Promise<ChatRoomReadReceiptsResponse> {
    const res = await ktnRequest<{ ok: boolean } & ChatRoomReadReceiptsResponse>(
      `/api/ktn/messages/read-receipts?roomId=${encodeURIComponent(roomId)}`
    );
    return {
      roomId: res.roomId || roomId,
      roomType: res.roomType || 'class',
      members: Array.isArray(res.members) ? res.members : [],
      serverTime: res.serverTime,
    };
  },
};

const roleOrderRank = (role?: string): number =>
  role === 'teacher' ? 0 : role === 'admin' ? 1 : 2;

export function computeMessageSeenState(
  message: Pick<ChatMessage, 'id' | 'sender_email' | 'created_at' | 'status'> | null | undefined,
  allMessages: ChatMessage[],
  receiptMembers: ChatReadReceiptMember[]
): ChatMessageSeenResult {
  if (!message || message.status === 'sending' || message.status === 'failed') {
    return { seenBy: [], unseenBy: [] };
  }
  const senderEmail = String(message.sender_email || '').trim().toLowerCase();
  const msgMs = Date.parse(message.created_at || '');
  const msgIndexById = new Map<string, number>();
  for (let i = 0; i < allMessages.length; i += 1) {
    const mid = String(allMessages[i]?.id || '').trim();
    if (mid) msgIndexById.set(mid, i);
  }
  const targetIdx = msgIndexById.get(String(message.id || '').trim());

  const seenBy: ChatReadReceiptMember[] = [];
  const unseenBy: ChatReadReceiptMember[] = [];

  for (const r of receiptMembers || []) {
    const email = String(r?.email || '').trim().toLowerCase();
    if (!email || email === senderEmail) continue;

    const readMsgId = String(r.lastReadMessageId || '').trim();
    const readMs = r.lastReadAt ? Date.parse(r.lastReadAt) : NaN;

    let hasSeen = false;
    if (readMsgId && readMsgId === message.id) {
      hasSeen = true;
    } else if (readMsgId && targetIdx !== undefined) {
      const readIdx = msgIndexById.get(readMsgId);
      if (readIdx !== undefined && readIdx >= targetIdx) {
        hasSeen = true;
      }
    }
    if (!hasSeen && Number.isFinite(readMs) && Number.isFinite(msgMs) && readMs >= msgMs - 1000) {
      hasSeen = true;
    }

    if (hasSeen) {
      seenBy.push(r);
    } else if (r.isRosterMember) {
      unseenBy.push(r);
    }
  }

  seenBy.sort((a, b) => {
    const ta = a.lastReadAt ? Date.parse(a.lastReadAt) : 0;
    const tb = b.lastReadAt ? Date.parse(b.lastReadAt) : 0;
    if (tb !== ta) return tb - ta;
    const rd = roleOrderRank(a.role) - roleOrderRank(b.role);
    if (rd !== 0) return rd;
    return String(a.name || '').localeCompare(String(b.name || ''), 'vi');
  });

  unseenBy.sort((a, b) => {
    const rd = roleOrderRank(a.role) - roleOrderRank(b.role);
    if (rd !== 0) return rd;
    return String(a.name || '').localeCompare(String(b.name || ''), 'vi');
  });

  return { seenBy, unseenBy };
}

import React from 'react';
import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import * as mediaComp from '@/lib/mediaCompression';
import { ConversationHeader } from '@/features/chat/components/ConversationHeader';
import { ChatLayout } from '@/features/chat/components/ChatLayout';
import { PinnedMessage } from '@/features/chat/components/PinnedMessage';
import { MessageBubble } from '@/features/chat/components/MessageBubble';
import { MessageComposer } from '@/features/chat/components/MessageComposer';
import { MessageList } from '@/features/chat/components/MessageList';
import { ClassMembersModal } from '@/features/chat/components/ClassMembersModal';
import { ConversationList } from '@/features/chat/components/ConversationList';
import {
  chatApi,
  extractRoomStorageItems,
  findChatRoomByParam,
  normalizeServerMessage,
  parseLmsSystemMessage,
} from '@/features/chat/services/chatApi';
import type { ChatMessage, ChatRoom, ChatRoomMembersResponse } from '@/features/chat/types/chat.types';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

function signTestSessionToken(
  payload: Record<string, any>,
  secret = 'ktn-v2-local-hmac-secret-2026',
  ttlMs = 30 * 86400 * 1000
): string {
  const jti =
    payload.jti || 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  const data = {
    ...payload,
    jti,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('KTN Class Chat UI/UX Overhaul (Backend + Components)', () => {
  let harness: any;
  let teacherToken: string;
  let student1Token: string;
  let student2Token: string;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: false });
    harness = createLocalWorkerHarness();
    // Ensure minhkhang row in harness is in YCT2-04 for same-class ownership tests
    harness.state.tables.ktn_students = harness.state.tables.ktn_students.map((s: any) =>
      s.email === 'minhkhang@khongtunhi.com' ? { ...s, class_code: 'YCT2-04' } : s
    );

    teacherToken = signTestSessionToken({
      id: 'GV-LINH-CHAT',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['YCT2-04'],
    });
    student1Token = signTestSessionToken({
      id: 'HS-01',
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Nguyễn Hoàng Ngân',
      role: 'student',
      roles: ['student'],
      classCode: 'YCT2-04',
      enrolledClasses: ['YCT2-04'],
    });
    student2Token = signTestSessionToken({
      id: 'HS-02',
      email: 'minhkhang@khongtunhi.com',
      name: 'Bé Trần Minh Khang',
      role: 'student',
      roles: ['student'],
      classCode: 'YCT2-04',
      enrolledClasses: ['YCT2-04'],
    });

    useAuthStore.setState({
      user: {
        id: 'GV-LINH-CHAT',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
        role: 'teacher',
        assignedClasses: ['YCT2-04'],
      } as any,
    });
  });

  it('Worker supports POST /api/ktn/messages/unpin and POST /api/ktn/messages/recall with strict role/ownership checks', async () => {
    // 1. Pin then unpin
    const pinRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages/pin', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId: 'class:YCT2-04',
          content: 'Link lớp VooV mới tuần này',
        }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(pinRes.status).toBe(200);

    // Student cannot unpin
    const stuUnpinRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages/unpin', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${student1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ roomId: 'class:YCT2-04' }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(stuUnpinRes.status).toBe(403);

    // Teacher can unpin -> subsequent GET returns pinnedMessage: null
    const teacherUnpinRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages/unpin', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ roomId: 'class:YCT2-04' }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(teacherUnpinRes.status).toBe(200);

    const getAfterUnpin = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages?roomId=class:YCT2-04', {
        headers: { Authorization: `Bearer ${student1Token}` },
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    const getAfterUnpinData = await getAfterUnpin.json();
    expect(getAfterUnpinData.pinnedMessage).toBeNull();

    // 2. Send a student message with an R2 attachment & test recall permissions
    const mockR2Delete = vi.fn().mockResolvedValue(undefined);
    harness.env.KTN_MEDIA_BUCKET = { delete: mockR2Delete };

    const sendRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${student1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId: 'class:YCT2-04',
          classCode: 'YCT2-04',
          content: 'Con gửi nhầm ảnh ạ',
          attachmentUrl:
            'https://d21acfi38wn3iy.cloudfront.net/resource/chat/yct2/wrong-photo.jpg#kind=image&name=wrong-photo.jpg',
          clientMessageId: 'cmsg-recall-1',
        }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(sendRes.status).toBe(200);
    const sentMsgId = (await sendRes.json()).message.id;

    // Another student cannot recall student1's message
    const stu2RecallRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages/recall', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${student2Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ roomId: 'class:YCT2-04', messageId: sentMsgId }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(stu2RecallRes.status).toBe(403);

    // Owner recalls own message
    const stu1RecallRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages/recall', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${student1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ roomId: 'class:YCT2-04', messageId: sentMsgId }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(stu1RecallRes.status).toBe(200);
    expect(mockR2Delete).toHaveBeenCalledWith('resource/chat/yct2/wrong-photo.jpg');

    const msgListRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages?roomId=class:YCT2-04', {
        headers: { Authorization: `Bearer ${teacherToken}` },
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    const msgListData = await msgListRes.json();
    const recalledServerMsg = msgListData.messages.find((m: any) => m.id === sentMsgId);
    expect(recalledServerMsg.content).toBe('__KTN_RECALLED__');
    expect(recalledServerMsg.attachment_url).toBe('');

    const normalized = normalizeServerMessage(recalledServerMsg);
    expect(normalized.recalled).toBe(true);
    expect(normalized.content).toBe('');
    expect(normalized.attachment).toBeNull();

    // Room list sanitizes preview instead of exposing __KTN_RECALLED__
    const roomsRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages/rooms', {
        headers: { Authorization: `Bearer ${teacherToken}` },
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    const roomsData = await roomsRes.json();
    const yctRoom = roomsData.groupRooms.find((r: any) => r.classCode === 'YCT2-04');
    expect(yctRoom.lastMessage).toBe('Tin nhắn đã được thu hồi');

    // Teacher can also recall another student's message
    const stu2MsgRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${student2Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId: 'class:YCT2-04',
          content: 'Tin nhắn gửi nhầm của bạn 2',
          clientMessageId: 'cmsg-recall-2',
        }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(stu2MsgRes.status).toBe(200);
    const stu2MsgId = (await stu2MsgRes.json()).message.id;

    const teacherRecallRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages/recall', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ roomId: 'class:YCT2-04', messageId: stu2MsgId }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(teacherRecallRes.status).toBe(200);
  });

  it('ConversationHeader & PinnedMessage strip redundant chrome, show Sổ lớp/Vào lớp, search nav & Unpin', () => {
    const sampleRoom: ChatRoom = {
      roomId: 'class:YCT2-04',
      type: 'class',
      classCode: 'YCT2-04',
      label: 'Nhóm Lớp YCT2-04',
      teacherName: 'Cô Lâm Mỹ Linh',
      memberCount: 12,
      unreadCount: 0,
    };

    const onOpenClassroom = vi.fn();
    const onPrev = vi.fn();
    const onNext = vi.fn();

    const { rerender } = render(
      <ConversationHeader
        room={sampleRoom}
        connectionState="connected"
        searchOpen={true}
        searchQuery="btvn"
        searchMatchCount={3}
        activeSearchMatchIndex={1}
        memberCount={12}
        viewerRole="teacher"
        onOpenMembers={vi.fn()}
        onOpenClassroom={onOpenClassroom}
        onToggleSearch={vi.fn()}
        onSearchChange={vi.fn()}
        onPrevSearchMatch={onPrev}
        onNextSearchMatch={onNext}
        onMobileBack={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.queryByTestId('chat-members-subtitle-btn')).toBeNull();
    expect(screen.queryByTestId('chat-connection-online')).toBeNull();
    expect(screen.getByTestId('chat-open-classroom-btn')).toHaveTextContent('Sổ lớp');
    expect(screen.getByTestId('chat-search-match-count')).toHaveTextContent('2/3');

    fireEvent.click(screen.getByTestId('chat-open-classroom-btn'));
    expect(onOpenClassroom).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('chat-search-prev'));
    fireEvent.click(screen.getByTestId('chat-search-next'));
    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);

    // Offline state surfaces warning pill & student sees "Vào lớp"
    rerender(
      <ConversationHeader
        room={sampleRoom}
        connectionState="offline"
        searchOpen={false}
        searchQuery=""
        viewerRole="student"
        onOpenClassroom={onOpenClassroom}
        onToggleSearch={vi.fn()}
        onSearchChange={vi.fn()}
        onMobileBack={vi.fn()}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByTestId('chat-connection-offline')).toBeInTheDocument();
    expect(screen.getByTestId('chat-open-classroom-btn')).toHaveTextContent('Vào lớp');

    // PinnedMessage shows Bỏ ghim only for staff
    const onUnpin = vi.fn();
    const pinnedRender = render(
      <PinnedMessage
        pinnedMessage={{
          roomId: 'class:YCT2-04',
          content: 'Nhớ làm BTVN trước thứ 6 nhé!',
          pinnedBy: 'Cô Linh',
        }}
        canManagePin={true}
        onUnpin={onUnpin}
      />
    );
    fireEvent.click(pinnedRender.getByTestId('unpin-announcement-btn'));
    expect(onUnpin).toHaveBeenCalledTimes(1);

    pinnedRender.rerender(
      <PinnedMessage
        pinnedMessage={{
          roomId: 'class:YCT2-04',
          content: 'Nhớ làm BTVN trước thứ 6 nhé!',
        }}
        canManagePin={false}
        onUnpin={onUnpin}
      />
    );
    expect(pinnedRender.queryByTestId('unpin-announcement-btn')).toBeNull();
  });

  it('MessageBubble renders LMS Homework & Postpone cards, recalled state, floating Copy/Recall & clickable Reply jump', () => {
    const hwText = [
      '📚 BTVN Buổi 6 — Luyện thanh điệu & viết Hán tự (YCT2-04)',
      'Nội dung: Quay video đọc 5 từ mới bài 6 và viết 2 dòng chữ Hán.',
      '🎥 Video xem lại buổi học: https://drive.google.com/file/d/abc123/view',
      '👉 Con mở mục Lớp học để nộp bài trực tiếp nhé!',
    ].join('\n');

    const parsedHw = parseLmsSystemMessage(hwText);
    expect(parsedHw).toEqual({
      kind: 'homework',
      classCode: 'YCT2-04',
      sessionNum: 6,
      title: 'Luyện thanh điệu & viết Hán tự',
      summary: 'Quay video đọc 5 từ mới bài 6 và viết 2 dòng chữ Hán.',
      recordingUrl: 'https://drive.google.com/file/d/abc123/view',
    });

    const hwMsg: ChatMessage = {
      id: 'MSG-HW-6',
      room_id: 'class:YCT2-04',
      class_code: 'YCT2-04',
      sender_email: 'linh.lam@khongtunhi.com',
      sender_name: 'Cô Lâm Mỹ Linh',
      sender_role: 'teacher',
      content: hwText,
      created_at: '2026-11-22T10:00:00.000Z',
      status: 'sent',
    };

    const navSpy = vi.fn();
    const { rerender } = render(
      <MessageBubble
        message={hwMsg}
        currentUserEmail="hoangngan@khongtunhi.com"
        viewerRole="student"
        canManagePin={false}
        onReply={vi.fn()}
        onReact={vi.fn()}
        onPinMessage={vi.fn()}
        onNavigatePath={navSpy}
      />
    );

    const card = screen.getByTestId('chat-lms-card');
    expect(card.getAttribute('data-lms-kind')).toBe('homework');
    expect(screen.getByTestId('chat-lms-card-cta')).toHaveTextContent('Nộp bài ngay');
    fireEvent.click(screen.getByTestId('chat-lms-card-cta'));
    expect(navSpy).toHaveBeenCalledWith('/classrooms?class=YCT2-04&session=6');

    // Teacher viewer sees "Mở sổ chấm →"
    rerender(
      <MessageBubble
        message={hwMsg}
        currentUserEmail="linh.lam@khongtunhi.com"
        viewerRole="teacher"
        canManagePin={true}
        onReply={vi.fn()}
        onReact={vi.fn()}
        onPinMessage={vi.fn()}
        onNavigatePath={navSpy}
      />
    );
    expect(screen.getByTestId('chat-lms-card-cta')).toHaveTextContent('Mở sổ chấm');
    fireEvent.click(screen.getByTestId('chat-lms-card-cta'));
    expect(navSpy).toHaveBeenCalledWith('/teacher/classes?class=YCT2-04&session=6');

    // Postpone card + clickable reply quote + 2-step recall + recalled pill
    const postponeMsg: ChatMessage = {
      id: 'MSG-POSTPONE-1',
      room_id: 'class:YCT2-04',
      class_code: 'YCT2-04',
      sender_email: 'linh.lam@khongtunhi.com',
      sender_name: 'Cô Linh',
      sender_role: 'teacher',
      content:
        '⏸ Thông báo hoãn Buổi 7 (24/11/2026) — Lớp YCT2-04\nLý do: Cô công tác trường\nLịch học bù: 26/11/2026 lúc 19:30',
      created_at: '2026-11-22T10:05:00.000Z',
      status: 'sent',
    };
    rerender(
      <MessageBubble
        message={postponeMsg}
        currentUserEmail="hoangngan@khongtunhi.com"
        viewerRole="student"
        canManagePin={false}
        onReply={vi.fn()}
        onReact={vi.fn()}
        onPinMessage={vi.fn()}
        onNavigatePath={navSpy}
      />
    );
    expect(screen.getByTestId('chat-lms-card').getAttribute('data-lms-kind')).toBe('postpone');
    expect(screen.getByTestId('chat-lms-card')).toHaveTextContent('26/11/2026 lúc 19:30');

    // Normal message with Reply quote, Copy & 2-step Recall
    const jumpSpy = vi.fn();
    const recallSpy = vi.fn();
    const replyMsg: ChatMessage = {
      id: 'MSG-NORMAL-9',
      room_id: 'class:YCT2-04',
      sender_email: 'hoangngan@khongtunhi.com',
      sender_name: 'Hoàng Ngân',
      sender_role: 'student',
      content: 'Dạ con đã hiểu bài này rồi ạ',
      replyTo: { id: 'MSG-ORIGIN-1', senderName: 'Cô Linh', content: 'Các con đọc lại nhé' },
      created_at: '2026-11-22T10:10:00.000Z',
      status: 'sent',
    };
    rerender(
      <MessageBubble
        message={replyMsg}
        currentUserEmail="hoangngan@khongtunhi.com"
        viewerRole="student"
        canManagePin={false}
        onReply={vi.fn()}
        onReact={vi.fn()}
        onPinMessage={vi.fn()}
        onRecall={recallSpy}
        onJumpToMessage={jumpSpy}
      />
    );

    fireEvent.click(screen.getByTestId('chat-reply-quote-btn'));
    expect(jumpSpy).toHaveBeenCalledWith('MSG-ORIGIN-1', expect.objectContaining({ id: 'MSG-ORIGIN-1' }));
    expect(screen.getByTestId('msg-action-copy-btn')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('msg-action-recall-btn'));
    fireEvent.click(screen.getByTestId('msg-action-recall-confirm-btn'));
    expect(recallSpy).toHaveBeenCalledWith(replyMsg);

    // Recalled state renders compact pill without bubble actions
    rerender(
      <MessageBubble
        message={{ ...replyMsg, recalled: true, content: '', replyTo: null }}
        currentUserEmail="hoangngan@khongtunhi.com"
        viewerRole="student"
        canManagePin={false}
        onReply={vi.fn()}
        onReact={vi.fn()}
        onPinMessage={vi.fn()}
      />
    );
    expect(screen.getByTestId('chat-recalled-message')).toHaveTextContent('Tin nhắn đã được thu hồi');
    expect(screen.queryByTestId('msg-floating-actions')).toBeNull();
  });

  it('MessageComposer has single attach button and supports Ctrl+V image paste & drag-and-drop with auto-compression', async () => {
    const pastedCompressed = new File(['cmp'], 'screenshot.webp', { type: 'image/webp' });
    const compressSpy = vi.spyOn(mediaComp, 'compressImageIfNeeded').mockResolvedValue({
      file: pastedCompressed,
      compressed: true,
      originalBytes: 2_400_000,
      finalBytes: 420_000,
    });

    renderWithQuery(
      <MessageComposer
        roomId="class:YCT2-04"
        classCode="YCT2-04"
        replyingTo={null}
        isSending={false}
        onClearReply={vi.fn()}
        onSend={vi.fn()}
      />
    );

    expect(screen.getByTestId('chat-attach-btn')).toBeInTheDocument();

    // Ctrl+V paste >1.5MB image screenshot into textarea triggers auto-compression
    const textarea = screen.getByTestId('chat-composer-input');
    const screenshotBlob = new File(['raw-png'], 'capture.png', { type: 'image/png' });
    Object.defineProperty(screenshotBlob, 'size', { value: 2_400_000 });
    fireEvent.paste(textarea, {
      clipboardData: {
        items: [{ kind: 'file', getAsFile: () => screenshotBlob }],
        files: [screenshotBlob],
      },
    });

    await waitFor(() => expect(compressSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('composer-staged-attachment')).toHaveTextContent('screenshot.webp');

    // Drag & drop PDF into composer
    const droppedPdf = new File(['pdf-bytes'], 'Phieu_Bai_Tap_Buoi_5.pdf', {
      type: 'application/pdf',
    });
    const composerRoot = screen.getByTestId('chat-message-composer');
    fireEvent.drop(composerRoot, {
      dataTransfer: {
        files: [droppedPdf],
        types: ['Files'],
      },
    });
    expect(await screen.findByTestId('composer-staged-attachment')).toHaveTextContent(
      'Phieu_Bai_Tap_Buoi_5.pdf'
    );
  });

  it('MessageList preserves full conversation while highlighting search matches & shows role-appropriate empty starters', () => {
    const sampleMessages: ChatMessage[] = [
      {
        id: 'M-1',
        room_id: 'class:YCT2-04',
        sender_email: 'linh.lam@khongtunhi.com',
        sender_name: 'Cô Lâm Mỹ Linh',
        sender_role: 'teacher',
        content: 'Link học Zoom hôm nay: https://zoom.us/j/888999',
        created_at: '2026-11-22T09:00:00.000Z',
        status: 'sent',
      },
      {
        id: 'M-2',
        room_id: 'class:YCT2-04',
        sender_email: 'hoangngan@khongtunhi.com',
        sender_name: 'Bé Hoàng Ngân',
        sender_role: 'student',
        content: 'Dạ con vào lớp rồi ạ!',
        created_at: '2026-11-22T09:02:00.000Z',
        status: 'sent',
      },
    ];

    const { rerender } = render(
      <MessageList
        roomId="class:YCT2-04"
        messages={sampleMessages}
        currentUserEmail="linh.lam@khongtunhi.com"
        viewerRole="teacher"
        canManagePin={true}
        isLoading={false}
        hasMoreOlder={false}
        isLoadingOlder={false}
        searchQuery="zoom"
        onLoadOlder={vi.fn()}
        onReply={vi.fn()}
        onReact={vi.fn()}
        onPinMessage={vi.fn()}
        onRetryMessage={vi.fn()}
      />
    );

    // BOTH messages remain visible (full context preserved!), only M-1 is highlighted as search match
    const renderedItems = screen.getAllByTestId('chat-message-item');
    expect(renderedItems).toHaveLength(2);
    expect(renderedItems[0].getAttribute('data-search-match')).toBe('true');
    expect(renderedItems[1].getAttribute('data-search-match')).toBe('false');

    // Empty state for teacher shows teacher-appropriate starter chips (NOT student "Con chào Lão sư")
    rerender(
      <MessageList
        roomId="class:YCT2-04"
        messages={[]}
        currentUserEmail="linh.lam@khongtunhi.com"
        viewerRole="teacher"
        canManagePin={true}
        isLoading={false}
        hasMoreOlder={false}
        isLoadingOlder={false}
        searchQuery=""
        onLoadOlder={vi.fn()}
        onReply={vi.fn()}
        onReact={vi.fn()}
        onPinMessage={vi.fn()}
        onRetryMessage={vi.fn()}
        onQuickGreeting={vi.fn()}
      />
    );
    const emptyState = screen.getByTestId('chat-empty-state');
    expect(emptyState).toHaveTextContent(/Chào cả lớp/);
    expect(emptyState).not.toHaveTextContent(/Con chào Lão sư ạ/);
  });

  it('ClassMembersModal & Storage Drawer renders Thành viên · Ảnh/Video · Tệp · Link tabs and omits /25 cap', () => {
    const membersData: ChatRoomMembersResponse = {
      roomId: 'class:YCT2-04',
      roomType: 'class',
      classInfo: {
        classCode: 'YCT2-04',
        className: 'YCT 2 Nhóm 4',
        schedule: 'Thứ 3 & Thứ 6',
        currentLesson: 8,
        totalLessons: 25,
      },
      teachers: [{ email: 'linh.lam@khongtunhi.com', name: 'Cô Linh', role: 'teacher' }],
      students: [{ email: 'hs1@khongtunhi.com', name: 'Bé Ngân', role: 'student' }],
      memberCount: 2,
      viewerRole: 'teacher',
    };

    const msgsWithAssets: ChatMessage[] = [
      {
        id: 'MSG-AST-1',
        room_id: 'class:YCT2-04',
        sender_email: 'linh.lam@khongtunhi.com',
        sender_name: 'Cô Linh',
        sender_role: 'teacher',
        content: 'Link VooV cố định của lớp: https://voovmeeting.com/j/555666',
        attachment: {
          kind: 'pdf',
          url: 'https://cdn.example.com/phieu-btvn-8.pdf',
          name: 'phieu-btvn-8.pdf',
          sizeLabel: '1.2 MB',
        },
        created_at: '2026-11-22T08:00:00.000Z',
        status: 'sent',
      },
      {
        id: 'MSG-AST-2',
        room_id: 'class:YCT2-04',
        sender_email: 'hs1@khongtunhi.com',
        sender_name: 'Bé Ngân',
        sender_role: 'student',
        content: '',
        attachment: {
          kind: 'image',
          url: 'https://cdn.example.com/vo-han-tu.jpg',
          name: 'vo-han-tu.jpg',
        },
        created_at: '2026-11-22T09:00:00.000Z',
        status: 'sent',
      },
    ];

    const extracted = extractRoomStorageItems(msgsWithAssets);
    expect(extracted.media).toHaveLength(1);
    expect(extracted.files).toHaveLength(1);
    expect(extracted.links).toHaveLength(1);
    expect(extracted.links[0].domain).toBe('voovmeeting.com');

    render(
      <ClassMembersModal
        open={true}
        onClose={vi.fn()}
        membersData={membersData}
        messages={msgsWithAssets}
        isLoading={false}
      />
    );

    const dialog = screen.getByTestId('chat-class-members-modal');
    expect(dialog).toHaveTextContent('Buổi 8');
    expect(dialog).not.toHaveTextContent('8/25');

    fireEvent.click(screen.getByTestId('chat-info-tab-media'));
    expect(screen.getByTestId('chat-storage-media-grid')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('chat-info-tab-files'));
    expect(screen.getByTestId('chat-storage-files-list')).toHaveTextContent('phieu-btvn-8.pdf');

    fireEvent.click(screen.getByTestId('chat-info-tab-links'));
    expect(screen.getByTestId('chat-storage-links-list')).toHaveTextContent('voovmeeting.com');
  });

  it('ConversationList hides filter/search chrome in student compactMode and collapses empty groups when active rooms exist', () => {
    const rooms: ChatRoom[] = [
      {
        roomId: 'class:YCT2-04',
        classCode: 'YCT2-04',
        type: 'class',
        label: 'Lớp YCT2-04',
        lastMessage: 'Cô đã chấm bài',
        updatedAt: '2026-11-22T10:00:00.000Z',
        unreadCount: 1,
      },
      {
        roomId: 'class:NEW-02',
        classCode: 'NEW-02',
        type: 'class',
        label: 'Lớp NEW-02',
        lastMessage: '',
        unreadCount: 0,
      },
    ];

    const { rerender } = render(
      <ConversationList
        rooms={[rooms[0]]}
        activeRoomId="class:YCT2-04"
        isLoading={false}
        compactMode={true}
        onSelectRoom={vi.fn()}
      />
    );
    expect(screen.queryByTestId('chat-filter-tabs-bar')).toBeNull();
    expect(screen.queryByTestId('chat-room-search-input')).toBeNull();
    expect(screen.getByTestId('chat-room-item-class:YCT2-04')).toBeInTheDocument();

    // Non-compact mode keeps 4 tabs and collapses empty groups by default
    rerender(
      <ConversationList
        rooms={rooms}
        activeRoomId="class:YCT2-04"
        isLoading={false}
        compactMode={false}
        onSelectRoom={vi.fn()}
      />
    );
    expect(screen.getByTestId('chat-filter-tabs-bar')).toBeInTheDocument();
    expect(screen.getByTestId('chat-room-item-class:YCT2-04')).toBeInTheDocument();
    expect(screen.queryByTestId('chat-room-item-class:NEW-02')).toBeNull();

    // Clicking toggle reveals empty groups
    fireEvent.click(screen.getByTestId('chat-toggle-empty-groups-btn'));
    expect(screen.getByTestId('chat-room-item-class:NEW-02')).toBeInTheDocument();
  });

  it('findChatRoomByParam always prefers exact roomId and never matches student 1-1 rooms when targeting a class room', () => {
    const studentRoom: ChatRoom = {
      roomId: 'student:20260225@khongtunhi.com',
      type: 'student',
      studentEmail: '20260225@khongtunhi.com',
      studentName: 'Duy Hoàng',
      classCode: 'ONTAP-HSK3',
      label: '👩‍🏫 Duy Hoàng',
      shortLabel: 'Duy Hoàng',
      hasMessages: true,
      lastMessage: 'cô ơi con bị sốt',
      lastMessageAt: '2026-12-23T11:41:45.289Z',
      unreadCount: 0,
    };
    const classRoom: ChatRoom = {
      roomId: 'class:ONTAP-HSK3',
      type: 'class',
      classCode: 'ONTAP-HSK3',
      label: 'Lớp ONTAP-HSK3',
      shortLabel: 'Lớp ONTAP-HSK3',
      hasMessages: true,
      lastMessage: 'Thông báo hoãn Buổi 5',
      lastMessageAt: '2026-12-23T11:08:32.838Z',
      unreadCount: 0,
    };
    const rooms = [studentRoom, classRoom];

    expect(findChatRoomByParam(rooms, 'class:ONTAP-HSK3')).toBe(classRoom);
    expect(findChatRoomByParam(rooms, 'ONTAP-HSK3')).toBe(classRoom);
    expect(findChatRoomByParam(rooms, 'student:20260225@khongtunhi.com')).toBe(studentRoom);
    expect(findChatRoomByParam(rooms, 'direct:student:20260225@khongtunhi.com')).toBe(studentRoom);
    expect(findChatRoomByParam([studentRoom], 'class:ONTAP-HSK3')).toBeNull();
    expect(findChatRoomByParam(rooms, 'course:ONTAP-HSK3')).toBeNull();
  });

  it('ChatLayout switches cleanly between a newer 1-1 student thread and its same-class group room without jumping back (gv001 ONTAP-HSK3 regression)', async () => {
    useUiStore.setState({
      isDemoMode: false,
      activeRoomId: '',
      mobileChatConversationOpen: false,
    });
    useAuthStore.setState({
      user: {
        id: 'GV001',
        email: 'gv001@khongtunhi.com',
        name: 'Cô Đặng Thùy Dương',
        role: 'teacher',
        assignedClasses: ['ONTAP-HSK3'],
      } as any,
    });

    const classRoom: ChatRoom = {
      roomId: 'class:ONTAP-HSK3',
      type: 'class',
      classCode: 'ONTAP-HSK3',
      label: 'Lớp ONTAP-HSK3',
      shortLabel: 'Lớp ONTAP-HSK3',
      teacherName: 'Cô Đặng Thùy Dương',
      hasMessages: true,
      lastMessage: 'Thông báo hoãn Buổi 5',
      lastMessageAt: '2026-12-23T11:08:32.838Z',
      unreadCount: 0,
    };
    const studentRoom: ChatRoom = {
      roomId: 'student:20260225@khongtunhi.com',
      type: 'student',
      studentEmail: '20260225@khongtunhi.com',
      studentName: 'Duy Hoàng',
      classCode: 'ONTAP-HSK3',
      label: '👩‍🏫 Duy Hoàng',
      shortLabel: 'Duy Hoàng',
      hasMessages: true,
      lastMessage: 'cô ơi con bị sốt',
      lastMessageAt: '2026-12-23T11:41:45.289Z',
      unreadCount: 0,
    };

    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'teacher',
      groupRooms: [classRoom],
      privateThreads: [studentRoom],
    });
    const getMessagesSpy = vi.spyOn(chatApi, 'getMessages').mockImplementation(async (roomId) => ({
      roomId,
      messages: [],
      pinnedMessage: null,
      pagination: {
        hasMore: false,
        nextCursor: null,
        oldestCreatedAt: null,
        limit: 60,
        totalAvailable: 0,
      },
    }));
    vi.spyOn(chatApi, 'getRoomMembers').mockResolvedValue({
      roomId: 'class:ONTAP-HSK3',
      roomType: 'class',
      teachers: [],
      students: [],
      memberCount: 1,
      viewerRole: 'teacher',
    });
    vi.spyOn(chatApi, 'getRoomReadReceipts').mockImplementation(async (roomId) => ({
      roomId,
      roomType: roomId.startsWith('student:') ? 'student' : 'class',
      members: [],
    }));
    vi.spyOn(chatApi, 'markRoomRead').mockResolvedValue(undefined);

    renderWithQuery(<ChatLayout />);

    // Duy Hoàng has a newer timestamp so it sorts first initially, and its header badge should be initials DH (not ONTA)
    await waitFor(() => {
      expect(screen.getByTestId('active-chat-room-title')).toHaveTextContent('Duy Hoàng');
    });
    const headerEl = screen.getByTestId('active-chat-room-title').closest('header');
    expect(headerEl).not.toBeNull();
    const avatarBadgeEl = headerEl?.querySelector('div.rounded-xl');
    expect(avatarBadgeEl?.textContent?.trim()).toBe('DH');
    expect(avatarBadgeEl?.textContent?.trim()).not.toBe('ONTA');

    // Click class group room ONTAP-HSK3 -> must open Lớp ONTAP-HSK3 and NOT jump back to Duy Hoàng
    fireEvent.click(screen.getByTestId('chat-room-item-class:ONTAP-HSK3'));
    await waitFor(() => {
      expect(screen.getByTestId('active-chat-room-title')).toHaveTextContent('Lớp ONTAP-HSK3');
    });
    await waitFor(() => {
      expect(getMessagesSpy).toHaveBeenCalledWith('class:ONTAP-HSK3', expect.any(Object));
    });

    // Switch back to Duy Hoàng 1-1
    fireEvent.click(screen.getByTestId('chat-room-item-student:20260225@khongtunhi.com'));
    await waitFor(() => {
      expect(screen.getByTestId('active-chat-room-title')).toHaveTextContent('Duy Hoàng');
    });

    // Switch back to Lớp ONTAP-HSK3 again
    fireEvent.click(screen.getByTestId('chat-room-item-class:ONTAP-HSK3'));
    await waitFor(() => {
      expect(screen.getByTestId('active-chat-room-title')).toHaveTextContent('Lớp ONTAP-HSK3');
    });
  });

  it('ChatLayout allows teacher deep-link to a fresh 1-1 student room with router metadata and revokes cleanly on 403', async () => {
    useUiStore.setState({
      isDemoMode: false,
      activeRoomId: '',
      mobileChatConversationOpen: false,
    });
    useAuthStore.setState({
      user: {
        id: 'GV001',
        email: 'gv001@khongtunhi.com',
        name: 'Cô Đặng Thùy Dương',
        role: 'teacher',
        assignedClasses: ['ONTAP-HSK3'],
      } as any,
    });

    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'teacher',
      groupRooms: [
        {
          roomId: 'class:ONTAP-HSK3',
          type: 'class',
          classCode: 'ONTAP-HSK3',
          label: 'Lớp ONTAP-HSK3',
          hasMessages: true,
          lastMessage: 'Chào cả lớp',
          lastMessageAt: '2026-12-23T11:08:32.838Z',
          unreadCount: 0,
        },
      ],
      privateThreads: [],
    });
    vi.spyOn(chatApi, 'getMessages').mockResolvedValue({
      roomId: 'student:newstu@khongtunhi.com',
      messages: [],
      pinnedMessage: null,
      pagination: {
        hasMore: false,
        nextCursor: null,
        oldestCreatedAt: null,
        limit: 60,
        totalAvailable: 0,
      },
    });
    vi.spyOn(chatApi, 'getRoomReadReceipts').mockResolvedValue({
      roomId: 'student:newstu@khongtunhi.com',
      roomType: 'student',
      members: [],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter
          initialEntries={[
            {
              pathname: '/chat',
              search: '?room=student:newstu@khongtunhi.com',
              state: {
                directStudent: {
                  email: 'newstu@khongtunhi.com',
                  name: 'Bé Minh Anh',
                  classCode: 'ONTAP-HSK3',
                },
              },
            },
          ]}
        >
          <ChatLayout />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-chat-room-title')).toHaveTextContent('Bé Minh Anh');
    });
    expect(screen.queryByTestId('chat-room-unavailable-notice')).toBeNull();
  });

  it('ChatLayout shows friendly 1-1 unavailable notice without leaking technical student: prefix', async () => {
    useUiStore.setState({
      isDemoMode: false,
      activeRoomId: '',
      mobileChatConversationOpen: false,
    });
    useAuthStore.setState({
      user: {
        id: 'HS-01',
        email: 'hoangngan@khongtunhi.com',
        name: 'Bé Nguyễn Hoàng Ngân',
        role: 'student',
        classCode: 'YCT2-04',
      } as any,
    });

    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'student',
      groupRooms: [
        {
          roomId: 'class:YCT2-04',
          type: 'class',
          classCode: 'YCT2-04',
          label: 'Lớp YCT2-04',
          hasMessages: true,
          lastMessage: 'Xin chào',
          lastMessageAt: '2026-12-23T11:08:32.838Z',
          unreadCount: 0,
        },
      ],
      privateThreads: [],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chat?room=student:other@khongtunhi.com']}>
          <ChatLayout />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      const notice = screen.getByTestId('chat-room-unavailable-notice');
      expect(notice.textContent).toContain('Hội thoại riêng 1-1');
      expect(notice.textContent).not.toContain('Nhóm lớp "student:');
      expect(notice.textContent).not.toContain('student:other@khongtunhi.com');
    });
  });

  it('Worker POST /api/ktn/messages/read on a student 1-1 room does not write class:student:* alias keys', async () => {
    const readRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages/read', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId: 'student:hoangngan@khongtunhi.com',
          lastReadMessageId: 'MSG-TEST-DM-1',
        }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(readRes.status).toBe(200);
    const readData = await readRes.json();
    expect(readData.readStateByRoom['student:hoangngan@khongtunhi.com']).toBeTruthy();
    expect(readData.readStateByRoom['class:student:hoangngan@khongtunhi.com']).toBeUndefined();
  });
});

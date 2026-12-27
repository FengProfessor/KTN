import { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  chatApi,
  getRoomLastMessageTimestampMs,
  hasRoomRealMessages,
  sortChatRoomsLatestFirst,
} from '../services/chatApi';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  DEMO_PINNED_ANNOUNCEMENT,
  DEMO_RICH_MESSAGES,
} from '@/lib/demoData';
import {
  ChatMessage,
  ChatRoom,
  ChatRoomMembersResponse,
  ChatRoomReadReceiptsResponse,
  PinnedAnnouncement
} from '../types/chat.types';
import { KtnApiError } from '@/services/api/ktnApiClient';
import { trStatic, useI18n } from '@/i18n';

export { useChatRooms } from '@/hooks/useChatRooms';

const EMPTY_MESSAGES: ChatMessage[] = [];

let __ktnLastUserActivityAt = Date.now();
let __ktnActivityTrackerBound = false;

function ensureChatActivityTracker(): void {
  if (__ktnActivityTrackerBound || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  __ktnActivityTrackerBound = true;
  let lastMark = 0;
  const markActive = () => {
    const now = Date.now();
    if (now - lastMark < 5000) return;
    lastMark = now;
    __ktnLastUserActivityAt = now;
  };
  window.addEventListener('pointerdown', markActive, { passive: true });
  window.addEventListener('keydown', markActive, { passive: true });
  window.addEventListener('touchstart', markActive, { passive: true });
  window.addEventListener('focus', markActive, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') {
      __ktnLastUserActivityAt = Date.now();
    }
  });
}

export function resolveAdaptivePollInterval(
  activeMs: number,
  mediumIdleMs: number,
  deepIdleMs: number,
  quietPollsCount = 0
): number | false {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return false;
  }
  const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  if (host === 'localhost' || host === '127.0.0.1') {
    return activeMs;
  }
  ensureChatActivityTracker();
  const idleMs = Date.now() - __ktnLastUserActivityAt;
  if (idleMs >= 10 * 60 * 1000) return deepIdleMs;
  if (idleMs >= 2 * 60 * 1000) return mediumIdleMs;
  if (quietPollsCount >= 8) return Math.max(activeMs, 12000);
  if (quietPollsCount >= 3) return Math.max(activeMs, 8000);
  return activeMs;
}

interface RoomOlderHistoryState {
  messages: ChatMessage[];
  cursor: string | null;
  hasMore: boolean | null;
}

function doesMessageBelongToRoom(msg: ChatMessage, targetRoomId: string, isDemoMode: boolean): boolean {
  if (isDemoMode) return true;
  const msgRoom = String(msg.room_id || msg.class_code || '').trim();
  if (!msgRoom) return true;
  const normMsgRoom = msgRoom.toUpperCase().replace(/^DIRECT:STUDENT:/, 'STUDENT:');
  const normTarget = String(targetRoomId || '').trim().toUpperCase().replace(/^DIRECT:STUDENT:/, 'STUDENT:');
  const normTargetBare = normTarget.replace(/^CLASS:/, '');
  const normMsgBare = normMsgRoom.replace(/^CLASS:/, '');
  return normMsgRoom === normTarget || (Boolean(normTargetBare) && normMsgBare === normTargetBare);
}

function buildMessagesSignature(list: ChatMessage[]): string {
  return list
    .map((m) => {
      const rxSig = Array.isArray(m.reactions)
        ? m.reactions.map((r) => `${r.emoji}:${r.count}:${(r.users || []).join(',')}`).join(';')
        : '';
      return `${m.id}|${m.clientMessageId || ''}|${m.status || 'sent'}|${m.recalled ? '1' : '0'}|${m.created_at}|${m.content}|${m.attachment?.url || ''}|${rxSig}`;
    })
    .join('~');
}

const MAX_RETAINED_SERVER_MESSAGES = 1000;

export function useRoomMessages(roomId: string | null) {
  const { lang } = useI18n();
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const chatDemoScenario = useUiStore((s) => s.chatDemoScenario);
  const effectiveScenario = isDemoMode ? chatDemoScenario : 'live_real';
  const sendingMessagesByRoom = useUiStore((s) => s.sendingMessagesByRoom);
  const failedMessagesByRoom = useUiStore((s) => s.failedMessagesByRoom);
  const reactionsByMessageId = useUiStore((s) => s.reactionsByMessageId);
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const [olderByScope, setOlderByScope] = useState<Record<string, RoomOlderHistoryState>>({});
  const [loadingOlderScopeKey, setLoadingOlderScopeKey] = useState<string | null>(null);
  const loadingOlderScopeRef = useRef<string | null>(null);
  const retainedServerByScopeRef = useRef<Record<string, Map<string, ChatMessage>>>({});
  const initialPaginationByScopeRef = useRef<
    Record<string, { cursor: string | null; hasMore: boolean }>
  >({});
  const prevMergedRef = useRef<{ scopeKey: string; sig: string; list: ChatMessage[] }>({
    scopeKey: '',
    sig: '',
    list: EMPTY_MESSAGES,
  });

  const roomScopeKey = roomId
    ? `${user?.email || 'anon'}::${isDemoMode ? effectiveScenario : 'live'}::${roomId}`
    : '';
  const lastRoomHeadSigRef = useRef<Record<string, string>>({});
  const quietPollsByScopeRef = useRef<Record<string, number>>({});

  const query = useQuery({
    queryKey: ['chat-messages', roomId, user?.email, isDemoMode, effectiveScenario],
    queryFn: async () => {
      if (!roomId) {
        return {
          messages: [] as ChatMessage[],
          pinnedMessage: null as PinnedAnnouncement | null,
          pagination: {
            hasMore: false,
            nextCursor: null,
            oldestCreatedAt: null,
            limit: 60,
            totalAvailable: 0,
          },
        };
      }

      if (isDemoMode) {
        if (effectiveScenario === 'demo_empty') {
          return {
            messages: [] as ChatMessage[],
            pinnedMessage: null,
            pagination: {
              hasMore: false,
              nextCursor: null,
              oldestCreatedAt: null,
              limit: 60,
              totalAvailable: 0,
            },
          };
        }
        return {
          messages: DEMO_RICH_MESSAGES,
          pinnedMessage: DEMO_PINNED_ANNOUNCEMENT,
          pagination: {
            hasMore: true,
            nextCursor: DEMO_RICH_MESSAGES[0]?.created_at || null,
            oldestCreatedAt: DEMO_RICH_MESSAGES[0]?.created_at || null,
            limit: 60,
            totalAvailable: DEMO_RICH_MESSAGES.length + 5,
          },
        };
      }

      const existingRetained = roomScopeKey ? retainedServerByScopeRef.current[roomScopeKey] : undefined;
      let latestCreatedAt: string | null = null;
      if (existingRetained && existingRetained.size > 0) {
        let maxTs = 0;
        existingRetained.forEach((m) => {
          const ts = Date.parse(m.created_at || '');
          if (Number.isFinite(ts) && ts > maxTs) {
            maxTs = ts;
            latestCreatedAt = m.created_at;
          }
        });
      }

      const res = await chatApi.getMessages(
        roomId,
        latestCreatedAt ? { limit: 60, after: latestCreatedAt } : { limit: 60 }
      );
      if (latestCreatedAt) {
        const prevPag = initialPaginationByScopeRef.current[roomScopeKey];
        const retainedArr = existingRetained ? Array.from(existingRetained.values()) : [];
        const mergedMap = new Map<string, ChatMessage>();
        for (const m of retainedArr) mergedMap.set(String(m.id), m);
        for (const m of res.messages || []) {
          if (doesMessageBelongToRoom(m, roomId, false)) {
            mergedMap.set(String(m.id), m);
          }
        }
        return {
          messages: Array.from(mergedMap.values()),
          pinnedMessage: res.pinnedMessage || null,
          pagination: prevPag
            ? {
                hasMore: prevPag.hasMore,
                nextCursor: prevPag.cursor,
                oldestCreatedAt: retainedArr[0]?.created_at || null,
                limit: 60,
                totalAvailable: mergedMap.size,
              }
            : res.pagination || {
                hasMore: false,
                nextCursor: null,
                oldestCreatedAt: retainedArr[0]?.created_at || null,
                limit: 60,
                totalAvailable: mergedMap.size,
              },
        };
      }

      const msgs = res.messages || [];
      if (roomScopeKey) {
        const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
        const nextHeadSig = `${msgs.length}:${lastMsg?.id || ''}:${lastMsg?.created_at || ''}:${Boolean(lastMsg?.recalled)}:${res.pinnedMessage?.messageId || res.pinnedMessage?.content || ''}`;
        const prevHeadSig = lastRoomHeadSigRef.current[roomScopeKey];
        if (prevHeadSig && prevHeadSig === nextHeadSig) {
          quietPollsByScopeRef.current[roomScopeKey] = (quietPollsByScopeRef.current[roomScopeKey] || 0) + 1;
        } else {
          lastRoomHeadSigRef.current[roomScopeKey] = nextHeadSig;
          quietPollsByScopeRef.current[roomScopeKey] = 0;
        }
      }
      return {
        messages: msgs,
        pinnedMessage: res.pinnedMessage || null,
        pagination: res.pagination || {
          hasMore: false,
          nextCursor: null,
          oldestCreatedAt: null,
          limit: 60,
          totalAvailable: msgs.length,
        },
      };
    },
    enabled: Boolean(roomId) && (Boolean(user) || isDemoMode),
    refetchInterval: isDemoMode
      ? false
      : () =>
          resolveAdaptivePollInterval(
            4000,
            15000,
            60000,
            roomScopeKey ? quietPollsByScopeRef.current[roomScopeKey] || 0 : 0
          ),
    refetchIntervalInBackground: false,
    staleTime: 1000,
    retry: (failureCount, err) =>
      !(err instanceof KtnApiError && (err.status === 401 || err.status === 403 || err.status === 404)) &&
      failureCount < 2,
  });

  useEffect(() => {
    const err = query.error;
    if (
      err instanceof KtnApiError &&
      err.status === 403 &&
      roomId
    ) {
      if (roomScopeKey) {
        delete retainedServerByScopeRef.current[roomScopeKey];
        delete initialPaginationByScopeRef.current[roomScopeKey];
      }
      void useAuthStore.getState().refreshPermissions?.().catch(() => null);
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.removeQueries({ queryKey: ['chat-messages', roomId] });
    }
  }, [query.error, roomId, roomScopeKey, queryClient]);

  if (roomScopeKey && query.data?.pagination) {
    const existingInit = initialPaginationByScopeRef.current[roomScopeKey];
    if (!existingInit || (!existingInit.hasMore && query.data.pagination.hasMore)) {
      const retainedOldest = retainedServerByScopeRef.current[roomScopeKey]
        ? Array.from(retainedServerByScopeRef.current[roomScopeKey].values())[0]?.created_at
        : null;
      initialPaginationByScopeRef.current[roomScopeKey] = {
        cursor: retainedOldest || query.data.pagination.nextCursor || null,
        hasMore: Boolean(query.data.pagination.hasMore),
      };
    }
  }

  const currentRoomOlder = roomScopeKey ? olderByScope[roomScopeKey] : undefined;
  const olderMessages = currentRoomOlder?.messages ?? EMPTY_MESSAGES;
  const initialPag = roomScopeKey ? initialPaginationByScopeRef.current[roomScopeKey] : undefined;
  const hasMoreOlder =
    currentRoomOlder && currentRoomOlder.hasMore !== null
      ? currentRoomOlder.hasMore
      : initialPag
      ? initialPag.hasMore
      : Boolean(query.data?.pagination?.hasMore);
  const olderCursor =
    currentRoomOlder && currentRoomOlder.messages.length > 0
      ? currentRoomOlder.cursor
      : initialPag?.cursor || query.data?.pagination?.nextCursor || null;
  const isLoadingOlder = Boolean(roomScopeKey && loadingOlderScopeKey === roomScopeKey);

  const loadOlderMessages = useCallback(async () => {
    const targetRoomId = roomId;
    const targetScopeKey = roomScopeKey;
    if (
      !targetRoomId ||
      !targetScopeKey ||
      loadingOlderScopeRef.current === targetScopeKey ||
      loadingOlderScopeKey === targetScopeKey ||
      !hasMoreOlder
    ) {
      return;
    }
    loadingOlderScopeRef.current = targetScopeKey;
    setLoadingOlderScopeKey(targetScopeKey);
    try {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        const syntheticOlder: ChatMessage[] = [
          {
            id: `msg_older_${Date.now()}_1`,
            room_id: targetRoomId,
            class_code: 'YCT2-04',
            sender_email: 'linh.lam@khongtunhi.com',
            sender_name: trStatic('Cô Lâm Mỹ Linh', 'Ms. Lam My Linh'),
            sender_role: 'teacher',
            content: trStatic(
              'Chào mừng ba mẹ và các con đến với học kỳ mới lớp YCT2-04! 🎉',
              'Welcome parents and students to the new semester of class YCT2-04! 🎉'
            ),
            reactions: [{ emoji: '❤️', count: 3, users: [trStatic('PH Hoàng Ngân', 'Parent of Hoang Ngan')] }],
            created_at: '2026-03-01T08:00:00.000Z',
            status: 'seen',
          },
        ];
        setOlderByScope((prev) => {
          const existing = prev[targetScopeKey]?.messages || [];
          return {
            ...prev,
            [targetScopeKey]: {
              messages: [...syntheticOlder, ...existing],
              cursor: null,
              hasMore: false,
            },
          };
        });
        return;
      }

      if (!olderCursor) return;
      const res = await chatApi.getMessages(targetRoomId, { limit: 50, before: olderCursor });
      const fetched = (res.messages || []).filter((m) =>
        doesMessageBelongToRoom(m, targetRoomId, false)
      );
      setOlderByScope((prev) => {
        const existing = prev[targetScopeKey]?.messages || [];
        const deduped = new Map<string, ChatMessage>();
        for (const item of [...fetched, ...existing]) {
          deduped.set(String(item.id), item);
        }
        return {
          ...prev,
          [targetScopeKey]: {
            messages: Array.from(deduped.values()),
            cursor: res.pagination?.nextCursor || null,
            hasMore: Boolean(res.pagination?.hasMore),
          },
        };
      });
    } finally {
      if (loadingOlderScopeRef.current === targetScopeKey) {
        loadingOlderScopeRef.current = null;
      }
      setLoadingOlderScopeKey((curr) => (curr === targetScopeKey ? null : curr));
    }
  }, [roomId, roomScopeKey, hasMoreOlder, isDemoMode, loadingOlderScopeKey, olderCursor]);

  const mergedMessages = useMemo(() => {
    if (!roomId) return EMPTY_MESSAGES;
    const serverMessages = query.data?.messages || EMPTY_MESSAGES;
    const sendingList = sendingMessagesByRoom[roomId] || EMPTY_MESSAGES;
    const failedList = failedMessagesByRoom[roomId] || EMPTY_MESSAGES;

    let retainedMap = roomScopeKey ? retainedServerByScopeRef.current[roomScopeKey] : undefined;
    if (roomScopeKey && !retainedMap) {
      retainedMap = new Map<string, ChatMessage>();
      retainedServerByScopeRef.current[roomScopeKey] = retainedMap;
    }
    if (retainedMap) {
      if (isDemoMode && effectiveScenario === 'demo_empty') {
        retainedMap.clear();
      } else {
        for (const sm of serverMessages) {
          if (doesMessageBelongToRoom(sm, roomId, isDemoMode)) {
            retainedMap.set(String(sm.id), sm);
          }
        }
        while (retainedMap.size > MAX_RETAINED_SERVER_MESSAGES) {
          const oldestKey = retainedMap.keys().next().value;
          if (oldestKey === undefined) break;
          retainedMap.delete(oldestKey);
        }
      }
    }
    const accumulatedServerMessages = retainedMap
      ? Array.from(retainedMap.values())
      : serverMessages;

    let demoExtra: ChatMessage[] = [];
    if (isDemoMode && effectiveScenario === 'demo_sending') {
      demoExtra = [
        {
          id: 'demo_sending_1',
          clientMessageId: 'demo_sending_1',
          room_id: roomId,
          class_code: 'YCT2-04',
          sender_email: user?.email || 'hoangngan@khongtunhi.com',
          sender_name: user?.name || trStatic('Bé Nguyễn Hoàng Ngân', 'Nguyen Hoang Ngan', lang),
          sender_role: user?.role || 'student',
          content: trStatic(
            'Con đang gửi thêm bản ghi âm lần 2 cho cô Linh ạ...',
            'I am sending my 2nd voice recording to Ms. Linh...',
            lang
          ),
          created_at: new Date().toISOString(),
          status: 'sending',
        },
      ];
    } else if (isDemoMode && effectiveScenario === 'demo_failed') {
      demoExtra = [
        {
          id: 'demo_failed_1',
          clientMessageId: 'demo_failed_1',
          room_id: roomId,
          class_code: 'YCT2-04',
          sender_email: user?.email || 'hoangngan@khongtunhi.com',
          sender_name: user?.name || trStatic('Bé Nguyễn Hoàng Ngân', 'Nguyen Hoang Ngan', lang),
          sender_role: user?.role || 'student',
          content: trStatic(
            'Cô Linh ơi mạng nhà con đang hơi chập chờn ạ!',
            'Ms. Linh, my home internet connection is a bit unstable!',
            lang
          ),
          created_at: new Date().toISOString(),
          status: 'failed',
          errorMessage: trStatic(
            'Mất kết nối mạng. Tin nhắn vẫn được lưu trên máy.',
            'Connection lost. Message is saved on this device.',
            lang
          ),
        },
      ];
    }

    const byKey = new Map<string, ChatMessage>();
    const clientIdToKey = new Map<string, string>();

    const allServer =
      isDemoMode && effectiveScenario === 'demo_empty'
        ? EMPTY_MESSAGES
        : [...olderMessages, ...accumulatedServerMessages];
    for (const msg of allServer) {
      if (!doesMessageBelongToRoom(msg, roomId, isDemoMode)) continue;
      const key = String(msg.id);
      if (msg.clientMessageId) {
        const existingKey = clientIdToKey.get(msg.clientMessageId);
        if (existingKey && existingKey !== key) {
          byKey.delete(existingKey);
        }
        clientIdToKey.set(msg.clientMessageId, key);
      }
      const localReactions = reactionsByMessageId[key];
      byKey.set(key, {
        ...msg,
        status: msg.status || 'sent',
        reactions: localReactions || msg.reactions || [],
      });
    }

    for (const pending of [...sendingList, ...failedList, ...demoExtra]) {
      const cId = pending.clientMessageId || pending.id;
      if (clientIdToKey.has(cId) || byKey.has(cId)) continue;
      clientIdToKey.set(cId, cId);
      byKey.set(cId, pending);
    }

    const sorted = Array.from(byKey.values()).sort((a, b) => {
      const ta = new Date(a.created_at).getTime();
      const tb = new Date(b.created_at).getTime();
      if (ta !== tb) return ta - tb;
      return String(a.id).localeCompare(String(b.id));
    });

    const nextSig = buildMessagesSignature(sorted);
    if (
      prevMergedRef.current.scopeKey === roomScopeKey &&
      prevMergedRef.current.sig === nextSig
    ) {
      return prevMergedRef.current.list;
    }
    prevMergedRef.current = { scopeKey: roomScopeKey, sig: nextSig, list: sorted };
    return sorted;
  }, [
    roomId,
    roomScopeKey,
    query.data?.messages,
    olderMessages,
    sendingMessagesByRoom,
    failedMessagesByRoom,
    reactionsByMessageId,
    isDemoMode,
    effectiveScenario,
    user,
    lang,
  ]);

  useEffect(() => {
    if (!roomId || mergedMessages.length === 0) return;
    if (isDemoMode && effectiveScenario === 'demo_empty') return;
    const latestMsg = mergedMessages[mergedMessages.length - 1];
    if (!latestMsg || latestMsg.status === 'failed' || latestMsg.status === 'sending') return;
    const latestTs = Date.parse(latestMsg.created_at);
    if (!Number.isFinite(latestTs) || latestTs <= 0) return;

    const normRoomId = String(roomId).trim().toUpperCase();
    const normRoomBare = normRoomId.replace(/^CLASS:/, '');
    const msgRoom = String(latestMsg.room_id || latestMsg.class_code || '').trim().toUpperCase();
    const msgRoomBare = msgRoom.replace(/^CLASS:/, '');
    if (msgRoom && msgRoom !== normRoomId && msgRoomBare !== normRoomBare) {
      return;
    }

    const roomsKey = ['chat-rooms', user?.email, isDemoMode, effectiveScenario];
    const currentRooms = queryClient.getQueryData<ChatRoom[]>(roomsKey);
    if (!Array.isArray(currentRooms) || currentRooms.length === 0) return;

    const targetRoom = currentRooms.find(
      (r) => String(r.roomId || '').trim().toUpperCase() === normRoomId
    );
    if (!targetRoom) return;

    const existingTs = getRoomLastMessageTimestampMs(targetRoom);
    if (
      latestTs > existingTs ||
      (!hasRoomRealMessages(targetRoom) && Boolean(latestMsg.content || latestMsg.attachment))
    ) {
      queryClient.setQueryData<ChatRoom[]>(roomsKey, (prev) => {
        if (!Array.isArray(prev)) return prev;
        const updated = prev.map((r) => {
          if (String(r.roomId || '').trim().toUpperCase() !== normRoomId) return r;
          return {
            ...r,
            hasMessages: true,
            isEphemeral: false,
            lastMessage: latestMsg.replyTo
              ? `[Trả lời ${latestMsg.replyTo.senderName || trStatic('tin nhắn', 'message', lang)}: "${latestMsg.replyTo.content || ''}"]${
                  latestMsg.content ? `\n${latestMsg.content}` : ''
                }`
              : latestMsg.content ||
                (latestMsg.attachment?.kind === 'image' ? trStatic('📷 Hình ảnh', '📷 Image', lang) : r.lastMessage),
            lastSenderName: latestMsg.sender_name || r.lastSenderName,
            lastSenderRole: latestMsg.sender_role || r.lastSenderRole,
            lastMessageId: latestMsg.id || r.lastMessageId,
            lastMessageAt: latestMsg.created_at,
            updatedAt: latestMsg.created_at,
          };
        });
        return sortChatRoomsLatestFirst(updated);
      });
    }
  }, [roomId, mergedMessages, isDemoMode, effectiveScenario, user?.email, queryClient]);

  const markReadMutation = useMutation({
    mutationFn: async (params: { roomId: string; lastReadMessageId?: string | null }) => {
      if (isDemoMode) return;
      return chatApi.markRoomRead(params.roomId, params.lastReadMessageId);
    },
    onSuccess: (_data, vars) => {
      queryClient.setQueriesData<ChatRoom[]>(
        { queryKey: ['chat-rooms'] },
        (prev) => {
          if (!Array.isArray(prev)) return prev;
          const normTarget = String(vars.roomId || '').trim().toUpperCase();
          return prev.map((r) =>
            String(r.roomId || '').trim().toUpperCase() === normTarget
              ? {
                  ...r,
                  unreadCount: 0,
                  unread: false,
                  lastReadMessageId: vars.lastReadMessageId ?? r.lastReadMessageId,
                }
              : r
          );
        }
      );
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      if (vars.roomId) {
        queryClient.invalidateQueries({ queryKey: ['chat-read-receipts', vars.roomId] });
      }
    },
  });

  return {
    messages: mergedMessages,
    pinnedMessage: query.data?.pinnedMessage || null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    hasMoreOlder,
    isLoadingOlder,
    loadOlderMessages,
    markRoomRead: markReadMutation.mutate,
    refetch: query.refetch,
  };
}

export function useRoomMembers(
  roomId: string | null,
  options?: { enabled?: boolean }
) {
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const user = useAuthStore((s) => s.user);
  const enabled = Boolean(roomId) && (options?.enabled ?? true) && (Boolean(user) || isDemoMode);

  return useQuery<ChatRoomMembersResponse>({
    queryKey: ['chat-room-members', roomId, user?.email, user?.role, isDemoMode],
    queryFn: async () => {
      if (!roomId) {
        return {
          roomId: '',
          roomType: 'class',
          classInfo: null,
          teachers: [],
          students: [],
          memberCount: 0,
          viewerRole: user?.role,
        };
      }
      if (isDemoMode) {
        const classCode = roomId.replace(/^class:/i, '').toUpperCase();
        const viewerRole = user?.role || 'student';
        const viewerEmail = String(user?.email || 'hoangngan@khongtunhi.com').toLowerCase();
        const isStaff = viewerRole === 'teacher' || viewerRole === 'admin';
        const demoStudents = [
          {
            email: 'hoangngan@khongtunhi.com',
            name: 'Bé Nguyễn Hoàng Ngân',
            code: 'KTN-HS-01',
            phone: '0912345601',
            parentName: 'Chị Lan (PH Hoàng Ngân)',
            parentPhone: '0912345678',
            attendance: { present: 16, late: 1, absent: 0, excused: 1, total: 18, lastDate: '2026-11-18', lastStatus: 'present' },
            notes: 'Phát âm rõ, tích cực giơ tay phát biểu.',
          },
          {
            email: 'minhkhang@khongtunhi.com',
            name: 'Bé Trần Minh Khang',
            code: 'KTN-HS-02',
            phone: '0912345604',
            parentName: 'Anh Tuấn (PH Minh Khang)',
            parentPhone: '0987654321',
            attendance: { present: 15, late: 0, absent: 1, excused: 2, total: 18, lastDate: '2026-11-18', lastStatus: 'present' },
            notes: 'Cần nhắc nộp bài thu âm đúng hạn.',
          },
          {
            email: 'anman@khongtunhi.com',
            name: 'Bé Lê An Mẫn',
            code: 'KTN-HS-04',
            phone: '0909123456',
            parentName: 'Chị Hương (PH An Mẫn)',
            parentPhone: '0909123457',
            attendance: { present: 18, late: 0, absent: 0, excused: 0, total: 18, lastDate: '2026-11-18', lastStatus: 'present' },
            notes: '',
          },
        ].map((st) => {
          const canSeeDetail = isStaff || st.email === viewerEmail;
          return {
            email: st.email,
            name: st.name,
            code: st.code,
            role: 'student' as const,
            classCode,
            isSelf: st.email === viewerEmail,
            accountStatus: 'active',
            ...(canSeeDetail
              ? {
                  phone: st.phone,
                  parentName: st.parentName,
                  parentPhone: st.parentPhone,
                  enrolledClasses: [classCode],
                  notes: isStaff ? st.notes : '',
                  attendance: st.attendance,
                  canDirectMessage: isStaff,
                }
              : { canDirectMessage: false }),
          };
        });
        return {
          roomId,
          roomType: 'class',
          classInfo: {
            classCode,
            className: `Lớp ${classCode}`,
            schedule: '19:30 Thứ 3 & Thứ 6',
            currentLesson: 18,
            totalLessons: 25,
          },
          teachers: [
            {
              email: 'linh.lam@khongtunhi.com',
              name: 'Cô Lâm Mỹ Linh',
              code: 'GV-KTN-08',
              role: 'teacher',
              isPrimary: true,
              specialty: 'Chuyên gia YCT & Phản xạ Giao tiếp',
            },
          ],
          students: demoStudents,
          memberCount: 1 + demoStudents.length,
          viewerRole,
        };
      }
      return chatApi.getRoomMembers(roomId);
    },
    enabled,
    staleTime: 60_000,
    retry: 1,
  });
}

export function useRoomReadReceipts(
  roomId: string | null,
  options?: { enabled?: boolean; refetchInterval?: number | false }
) {
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const user = useAuthStore((s) => s.user);
  const enabled = Boolean(roomId) && (options?.enabled ?? true) && (Boolean(user) || isDemoMode);

  return useQuery<ChatRoomReadReceiptsResponse>({
    queryKey: ['chat-read-receipts', roomId, user?.email, isDemoMode],
    queryFn: async () => {
      if (!roomId) {
        return { roomId: '', roomType: 'class', members: [] };
      }
      if (isDemoMode) {
        return {
          roomId,
          roomType: 'class',
          serverTime: new Date().toISOString(),
          members: [
            {
              email: 'linh.lam@khongtunhi.com',
              name: 'Cô Lâm Mỹ Linh',
              role: 'teacher',
              code: 'GV-KTN-08',
              lastReadMessageId: 'DEMO-MSG-04',
              lastReadAt: new Date(Date.now() - 120 * 1000).toISOString(),
              isRosterMember: true,
            },
            {
              email: 'hoangngan@khongtunhi.com',
              name: 'Bé Nguyễn Hoàng Ngân',
              role: 'student',
              code: 'KTN-HS-01',
              lastReadMessageId: 'DEMO-MSG-03',
              lastReadAt: new Date(Date.now() - 1500 * 1000).toISOString(),
              isRosterMember: true,
            },
            {
              email: 'minhkhang@khongtunhi.com',
              name: 'Bé Trần Minh Khang',
              role: 'student',
              code: 'KTN-HS-02',
              lastReadMessageId: 'DEMO-MSG-01',
              lastReadAt: new Date(Date.now() - 80000 * 1000).toISOString(),
              isRosterMember: true,
            },
            {
              email: 'anman@khongtunhi.com',
              name: 'Bé Lê An Mẫn',
              role: 'student',
              code: 'KTN-HS-04',
              lastReadMessageId: null,
              lastReadAt: null,
              isRosterMember: true,
            },
          ],
        };
      }
      return chatApi.getRoomReadReceipts(roomId);
    },
    enabled,
    staleTime: 8_000,
    refetchInterval: isDemoMode
      ? false
      : options?.refetchInterval !== undefined
        ? options.refetchInterval
        : () => resolveAdaptivePollInterval(20000, 60000, 120000),
    refetchIntervalInBackground: false,
    retry: 1,
  });
}

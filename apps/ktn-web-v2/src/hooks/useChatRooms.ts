import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  chatApi,
  hasRoomRealMessages,
  sortChatRoomsLatestFirst,
} from '@/features/chat/services/chatApi';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { DEMO_CHAT_ROOMS } from '@/lib/demoData';
import type { ChatRoom } from '@/features/chat/types/chat.types';
import type { KtnClassItem } from '@/types/ktn.types';
import { trStatic, translateScheduleText } from '@/i18n';

function reconcileRoomsWithActiveClasses(
  rooms: ChatRoom[],
  activeClasses: KtnClassItem[] | undefined,
  includeMissingActiveClasses: boolean
): ChatRoom[] {
  if (!Array.isArray(activeClasses)) {
    return sortChatRoomsLatestFirst(rooms);
  }
  const activeClassMap = new Map<string, KtnClassItem>();
  for (const cls of activeClasses) {
    if (cls && cls.active !== false) {
      const code = String(cls.id || '').trim().toUpperCase();
      if (code) {
        activeClassMap.set(code, cls);
      }
    }
  }

  const filteredRooms = rooms
    .filter((r) => {
      const rawCode = String(
        r.classCode || (r.roomId.toLowerCase().startsWith('class:') ? r.roomId.slice(6) : '')
      )
        .trim()
        .toUpperCase();
      if ((r.type === 'class' || r.roomId.toLowerCase().startsWith('class:')) && rawCode) {
        return activeClassMap.has(rawCode);
      }
      return true;
    })
    .map((r) => {
      const rawCode = String(
        r.classCode || (r.roomId.toLowerCase().startsWith('class:') ? r.roomId.slice(6) : '')
      )
        .trim()
        .toUpperCase();
      const matchedCls = rawCode ? activeClassMap.get(rawCode) : undefined;
      if (matchedCls && (r.type === 'class' || r.roomId.toLowerCase().startsWith('class:'))) {
        return {
          ...r,
          roomId: `class:${rawCode}`,
          classCode: rawCode,
          className: matchedCls.name,
          label: trStatic(
            `Nhóm Lớp ${rawCode} — ${matchedCls.name}`,
            `Class Group ${rawCode} — ${translateScheduleText(matchedCls.name, 'en')}`
          ),
          shortLabel: trStatic(`Lớp ${rawCode}`, `Class ${rawCode}`),
          teacherName: matchedCls.teacher_name || r.teacherName,
          hasMessages: hasRoomRealMessages(r),
        };
      }
      return {
        ...r,
        hasMessages: hasRoomRealMessages(r),
      };
    });

  if (!includeMissingActiveClasses) {
    return sortChatRoomsLatestFirst(filteredRooms);
  }

  const existingCodes = new Set(
    filteredRooms
      .filter((r) => r.type === 'class' || r.roomId.toLowerCase().startsWith('class:'))
      .map((r) =>
        String(
          r.classCode || (r.roomId.toLowerCase().startsWith('class:') ? r.roomId.slice(6) : '')
        )
          .trim()
          .toUpperCase()
      )
      .filter(Boolean)
  );

  const extraClassRooms: ChatRoom[] = [];
  activeClassMap.forEach((c, code) => {
    if (!existingCodes.has(code)) {
      extraClassRooms.push({
        roomId: `class:${code}`,
        classCode: code,
        className: c.name,
        label: trStatic(
          `Nhóm Lớp ${code} — ${c.name}`,
          `Class Group ${code} — ${translateScheduleText(c.name, 'en')}`
        ),
        shortLabel: trStatic(`Lớp ${code}`, `Class ${code}`),
        teacherName: c.teacher_name,
        type: 'class',
        unreadCount: 0,
        lastMessage: '',
        hasMessages: false,
        lastMessageAt: null,
        updatedAt: undefined,
      });
    }
  });

  return sortChatRoomsLatestFirst([...filteredRooms, ...extraClassRooms]);
}

export function useChatRooms(options?: { refetchInterval?: number | false; enabled?: boolean }) {
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const chatDemoScenario = useUiStore((s) => s.chatDemoScenario);
  const effectiveScenario = isDemoMode ? chatDemoScenario : 'live_real';
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const isAdvisor = user?.role === 'advisor';
  const isEnabled = (options?.enabled ?? true) && !isAdvisor && (Boolean(user) || isDemoMode);

  const effectiveInterval = isDemoMode
    ? false
    : options?.refetchInterval !== undefined
    ? options.refetchInterval
    : 30000;

  return useQuery<ChatRoom[]>({
    queryKey: ['chat-rooms', user?.email, isDemoMode, effectiveScenario],
    queryFn: async () => {
      const cachedClassEntries = queryClient.getQueriesData<KtnClassItem[]>({
        queryKey: ['ktn-classes'],
        predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode,
      });
      const activeClasses = cachedClassEntries
        .map(([, data]) => data)
        .find((data): data is KtnClassItem[] => Array.isArray(data));

      if (isDemoMode) {
        let baseRooms = DEMO_CHAT_ROOMS.map((r) => ({
          ...r,
          hasMessages: hasRoomRealMessages(r),
          lastMessageAt: r.updatedAt || null,
        }));
        if (effectiveScenario === 'demo_empty') {
          baseRooms = DEMO_CHAT_ROOMS.map((r) => ({
            ...r,
            unreadCount: 0,
            lastMessage: '',
            hasMessages: false,
            lastMessageAt: null,
            updatedAt: undefined,
          }));
        } else if (effectiveScenario === 'demo_unread') {
          baseRooms = baseRooms.map((r, i) => ({
            ...r,
            unreadCount: (r.unreadCount || 0) + (i === 0 ? 5 : 2),
          }));
        }

        const reconciled = reconcileRoomsWithActiveClasses(baseRooms, activeClasses, true);
        return sortChatRoomsLatestFirst(
          reconciled.filter(
            (r) =>
              (r.type !== 'student' && !String(r.roomId || '').toLowerCase().startsWith('student:')) ||
              hasRoomRealMessages(r)
          )
        );
      }

      const res = await chatApi.getRooms();
      queryClient.setQueryData<ChatRoom | null>(
        ['chat-private-room-meta', user?.email],
        res.privateRoom || null
      );
      const groupRooms =
        user?.role === 'admin' && Array.isArray(activeClasses)
          ? reconcileRoomsWithActiveClasses(res.groupRooms || [], activeClasses, true)
          : res.groupRooms || [];
      const all: ChatRoom[] = [];
      const seenRoomIds = new Set<string>();
      const pushUniqueRoom = (room: ChatRoom) => {
        const key = String(room.roomId || '').trim().toUpperCase();
        if (!key || seenRoomIds.has(key)) return;
        const isStudentDirect =
          room.type === 'student' || String(room.roomId || '').toLowerCase().startsWith('student:');
        // 1-1 rooms without real saved messages must not appear in Inbox
        if (isStudentDirect && !hasRoomRealMessages(room)) {
          return;
        }
        seenRoomIds.add(key);
        all.push({
          ...room,
          hasMessages: hasRoomRealMessages(room),
        });
      };
      for (const r of groupRooms) {
        pushUniqueRoom(r);
      }
      if (res.privateRoom) {
        pushUniqueRoom(res.privateRoom);
      }
      if (res.privateThreads && res.privateThreads.length > 0) {
        for (const t of res.privateThreads) {
          pushUniqueRoom(t);
        }
      }
      return sortChatRoomsLatestFirst(all);
    },
    enabled: isEnabled,
    refetchInterval: isEnabled ? effectiveInterval : false,
    refetchIntervalInBackground: false,
    staleTime: effectiveInterval === false || Number(effectiveInterval) >= 15000 ? 8000 : 1000,
  });
}

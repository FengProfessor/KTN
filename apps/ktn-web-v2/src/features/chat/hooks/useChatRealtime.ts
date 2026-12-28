import { useEffect, useState, useCallback, useRef } from 'react';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { ChatConnectionState } from '../types/chat.types';
import { useUiStore } from '@/stores/useUiStore';

const CHANNEL_NAME = 'ktn_v2_chat_realtime_bus';

export interface RealtimeChatBroadcastPayload {
  type: 'NEW_MESSAGE' | 'REACTION_UPDATED' | 'PIN_UPDATED' | 'ROOM_READ';
  roomId: string;
  senderEmail?: string;
  timestamp: number;
}

function isLiveChatMessagesQueryKey(queryKey: readonly unknown[]): boolean {
  const head = queryKey[0];
  if (head === 'chat-messages') {
    return Boolean(queryKey[1]) && queryKey[3] !== true;
  }
  if (head === 'chat-rooms') {
    return queryKey[2] !== true;
  }
  if (head === 'chat-room-members') {
    return Boolean(queryKey[1]) && queryKey[4] !== true;
  }
  if (head === 'chat-read-receipts') {
    return Boolean(queryKey[1]) && queryKey[3] !== true;
  }
  return false;
}

function isChatMessagesMutationVariables(variables: unknown): boolean {
  if (!variables || typeof variables !== 'object') return false;
  const candidate = variables as Record<string, unknown>;
  const roomId = candidate.roomId;
  if (typeof roomId !== 'string' || roomId.trim().length === 0) return false;
  return (
    'content' in candidate ||
    'attachment' in candidate ||
    'messageId' in candidate ||
    'emoji' in candidate ||
    'clientMessageId' in candidate ||
    'pinned' in candidate
  );
}

function isNetworkTransportError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { isNetworkError?: unknown; status?: unknown; code?: unknown };
  return (
    candidate.isNetworkError === true ||
    candidate.status === 0 ||
    candidate.code === 'NETWORK_ERROR' ||
    candidate.code === 'REQUEST_TIMEOUT'
  );
}

export function useChatRealtime(activeRoomId: string | null, isDemoMode: boolean) {
  const queryClient = useQueryClient();
  const isOfflineSimulated = useUiStore((s) => s.isOfflineSimulated);
  const initialOffline =
    typeof navigator !== 'undefined' && (!navigator.onLine || isOfflineSimulated);
  const [connectionState, setConnectionState] = useState<ChatConnectionState>(
    initialOffline ? 'offline' : 'connected'
  );
  const connectionStateRef = useRef<ChatConnectionState>(
    initialOffline ? 'offline' : 'connected'
  );
  const lastOfflineTransitionAtRef = useRef<number>(initialOffline ? Date.now() : 0);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const onlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    connectionStateRef.current = connectionState;
  }, [connectionState]);

  const markConnectedFromLiveMessages200 = useCallback(() => {
    if (isDemoMode || useUiStore.getState().isOfflineSimulated) return;
    if (!onlineManager.isOnline()) {
      onlineManager.setOnline(true);
    }
    connectionStateRef.current = 'connected';
    setConnectionState((prev) => (prev === 'connected' ? prev : 'connected'));
  }, [isDemoMode]);

  const invalidateRoomQueries = useCallback(
    (roomId?: string) => {
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      if (roomId) {
        queryClient.invalidateQueries({ queryKey: ['chat-messages', roomId] });
      } else if (activeRoomId) {
        queryClient.invalidateQueries({ queryKey: ['chat-messages', activeRoomId] });
      }
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
    },
    [queryClient, activeRoomId]
  );

  useEffect(() => {
    if (isOfflineSimulated) {
      lastOfflineTransitionAtRef.current = Date.now();
      connectionStateRef.current = 'offline';
      setConnectionState('offline');
      return;
    }
    if (typeof navigator === 'undefined' || navigator.onLine) {
      connectionStateRef.current = 'connected';
      setConnectionState('connected');
      return;
    }
    if (!isDemoMode) {
      if (!onlineManager.isOnline()) {
        onlineManager.setOnline(true);
      }
      invalidateRoomQueries(activeRoomId || undefined);
    }
  }, [isOfflineSimulated, isDemoMode, activeRoomId, invalidateRoomQueries]);

  const broadcastChatEvent = useCallback(
    (payload: RealtimeChatBroadcastPayload) => {
      markConnectedFromLiveMessages200();
      try {
        if (onlineTimerRef.current) {
          clearTimeout(onlineTimerRef.current);
          onlineTimerRef.current = null;
        }
        if (channelRef.current) {
          channelRef.current.postMessage(payload);
        }
      } catch {
        // Ignore BroadcastChannel errors in restricted contexts
      }
    },
    [markConnectedFromLiveMessages200]
  );

  useEffect(() => {
    if (isDemoMode) return;

    // Allow chat polling to execute even when navigator.onLine or a virtual adapter reports false offline
    queryClient.setQueryDefaults(['chat-messages'], { networkMode: 'always' });
    queryClient.setQueryDefaults(['chat-rooms'], { networkMode: 'always' });
    queryClient.setQueryDefaults(['chat-room-members'], { networkMode: 'always' });
    queryClient.setQueryDefaults(['chat-read-receipts'], { networkMode: 'always' });

    const unsubQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || !isLiveChatMessagesQueryKey(event.query.queryKey)) {
        return;
      }
      const action = (event as { action?: { type?: string; error?: unknown } }).action;
      if (
        action?.type === 'success' ||
        (event.query.state.status === 'success' &&
          event.query.state.fetchStatus === 'idle' &&
          !event.query.state.error &&
          event.query.state.dataUpdatedAt >= lastOfflineTransitionAtRef.current &&
          event.query.state.dataUpdatedAt > 0)
      ) {
        markConnectedFromLiveMessages200();
      } else if (
        action?.type === 'error' &&
        (isNetworkTransportError(action.error) || useUiStore.getState().isOfflineSimulated)
      ) {
        lastOfflineTransitionAtRef.current = Date.now();
        connectionStateRef.current = 'offline';
        setConnectionState('offline');
      }
    });

    const unsubMutations = queryClient.getMutationCache().subscribe((event) => {
      const mutation = event.mutation;
      if (!mutation || !isChatMessagesMutationVariables(mutation.state.variables)) {
        return;
      }
      if (mutation.state.isPaused && !useUiStore.getState().isOfflineSimulated) {
        onlineManager.setOnline(true);
        return;
      }
      if (event.type !== 'updated') return;
      const action = (event as { action?: { type?: string; error?: unknown } }).action;
      if (action?.type === 'success' || mutation.state.status === 'success') {
        markConnectedFromLiveMessages200();
      } else if (
        action?.type === 'error' &&
        (isNetworkTransportError(action.error) || useUiStore.getState().isOfflineSimulated)
      ) {
        lastOfflineTransitionAtRef.current = Date.now();
        connectionStateRef.current = 'offline';
        setConnectionState('offline');
      }
    });

    return () => {
      unsubQueries();
      unsubMutations();
    };
  }, [isDemoMode, queryClient, markConnectedFromLiveMessages200]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = bc;
      bc.onmessage = (event: MessageEvent<RealtimeChatBroadcastPayload>) => {
        const data = event.data;
        if (!data || !data.type) return;
        invalidateRoomQueries(data.roomId);
      };
    }

    const handleOnline = () => {
      if (useUiStore.getState().isOfflineSimulated) return;
      if (onlineTimerRef.current) {
        clearTimeout(onlineTimerRef.current);
      }
      connectionStateRef.current = 'reconnecting';
      setConnectionState('reconnecting');
      invalidateRoomQueries(activeRoomId || undefined);
      onlineTimerRef.current = setTimeout(() => {
        onlineTimerRef.current = null;
        if (
          !useUiStore.getState().isOfflineSimulated &&
          connectionStateRef.current === 'reconnecting'
        ) {
          connectionStateRef.current = 'connected';
          setConnectionState('connected');
        }
      }, 400);
    };

    const handleOffline = () => {
      if (onlineTimerRef.current) {
        clearTimeout(onlineTimerRef.current);
        onlineTimerRef.current = null;
      }
      lastOfflineTransitionAtRef.current = Date.now();
      connectionStateRef.current = 'offline';
      setConnectionState('offline');
    };

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        (navigator.onLine || connectionStateRef.current === 'connected') &&
        !useUiStore.getState().isOfflineSimulated
      ) {
        invalidateRoomQueries(activeRoomId || undefined);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (onlineTimerRef.current) {
        clearTimeout(onlineTimerRef.current);
        onlineTimerRef.current = null;
      }
      if (channelRef.current) {
        channelRef.current.close();
        channelRef.current = null;
      }
    };
  }, [activeRoomId, invalidateRoomQueries, isDemoMode]);

  const refreshNow = useCallback(() => {
    if (!useUiStore.getState().isOfflineSimulated && !onlineManager.isOnline()) {
      onlineManager.setOnline(true);
    }
    invalidateRoomQueries(activeRoomId || undefined);
  }, [activeRoomId, invalidateRoomQueries]);

  return {
    connectionState,
    broadcastChatEvent,
    refreshNow,
  };
}

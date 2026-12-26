import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCheck,
  MessageSquare,
  Award,
  BookOpen,
  Calendar,
  Clock,
  BellRing,
  Check,
  CheckCircle2,
  ExternalLink,
  AlertCircle,
  AlertTriangle,
  Loader2,
  RotateCcw,
  Send,
  SlidersHorizontal,
  ShieldCheck,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { DEMO_NOTIFICATIONS } from '@/lib/demoData';
import { KtnNotification, UserNotificationSettings } from '@/types/ktn.types';
import {
  formatRelativeTime,
  isTeacherUnassignedNotification,
  resolveNotificationLink,
} from '@/lib/utils';
import {
  AppLanguage,
  trStatic,
  translateNotificationItem,
  useI18n,
} from '@/i18n';
import {
  DEFAULT_VAPID_PUBLIC_KEY,
  getActiveBrowserPushEndpoint,
  hasMatchingApplicationServerKey,
  requestNotificationPermissionCompat,
  urlBase64ToUint8Array,
  waitForServiceWorkerReady,
} from '@/lib/webPushHelpers';

function translateNotificationDisplayItem(
  item: KtnNotification,
  lang: AppLanguage
): KtnNotification {
  return translateNotificationItem(item, lang);
}

export const NotificationCenter: React.FC = () => {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const [filterTab, setFilterTab] = useState<
    'all' | 'unread' | 'schedule' | 'homework' | 'chat' | 'important'
  >('all');
  const [showPrefsPanel, setShowPrefsPanel] = useState<boolean>(true);
  const [pushEnabled, setPushEnabled] = useState<boolean>(false);
  const [isSubscribingPush, setIsSubscribingPush] = useState<boolean>(false);
  const [isTestingPush, setIsTestingPush] = useState<boolean>(false);
  const [permSnapshot, setPermSnapshot] = useState<NotificationPermission>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [pushActionFeedback, setPushActionFeedback] = useState<{
    tone: 'info' | 'warning' | 'error' | 'success';
    title: string;
    detail: string;
  } | null>(null);
  const [selfTestState, setSelfTestState] = useState<{
    phase: 'QUEUED' | 'SENT' | 'DELIVERED_ACK' | 'EXPIRED_410' | 'FAILED';
    eventId?: string;
    message: string;
    timedOut?: boolean;
  } | null>(null);
  const testPollCancelRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      testPollCancelRef.current?.();
    };
  }, []);
  const [demoState, setDemoState] = useState<'unread' | 'all_read' | 'empty'>('unread');
  const [demoLocalReadIds, setDemoLocalReadIds] = useState<Record<string, boolean>>({});
  const [demoSettings, setDemoSettings] = useState<UserNotificationSettings>({
    chat: true,
    homework: true,
    grades: true,
    schedule: true,
    important: true,
    reminder10Min: false,
  });

  // Verify real browser PushSubscription on mount and bind to current authenticated user — never assume enabled just from permission
  useEffect(() => {
    let cancelled = false;
    const clearLocalPushFlag = () => {
      try {
        localStorage.removeItem('ktn_push_enabled_v2');
      } catch {
        // ignore
      }
    };
    const onPushSynced = (evt: Event) => {
      const detail = (evt as CustomEvent<{ enabled?: boolean }>)?.detail;
      if (!cancelled) {
        if (typeof Notification !== 'undefined') {
          setPermSnapshot(Notification.permission);
        }
        if (typeof detail?.enabled === 'boolean') {
          setPushEnabled(detail.enabled);
        }
      }
    };
    const onVisibilityChange = () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      if (typeof Notification !== 'undefined') {
        const perm = Notification.permission;
        setPermSnapshot(perm);
        if (perm !== 'granted') {
          setPushEnabled(false);
          clearLocalPushFlag();
        }
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('ktn:push-subscription-synced', onPushSynced);
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      (typeof Notification !== 'undefined' && Notification.permission !== 'granted')
    ) {
      if (typeof Notification !== 'undefined') {
        setPermSnapshot(Notification.permission);
      }
      setPushEnabled(false);
      clearLocalPushFlag();
      return () => {
        if (typeof window !== 'undefined') {
          window.removeEventListener('ktn:push-subscription-synced', onPushSynced);
          document.removeEventListener('visibilitychange', onVisibilityChange);
        }
      };
    }
    Promise.resolve()
      .then(async () => {
        const reg =
          (await navigator.serviceWorker.getRegistration('/')) ||
          (await navigator.serviceWorker.getRegistration());
        return reg?.pushManager?.getSubscription();
      })
      .then(async (sub) => {
        if (cancelled) return;
        if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
          setPermSnapshot(Notification.permission);
          setPushEnabled(false);
          clearLocalPushFlag();
          return;
        }
        const subJson = sub ? sub.toJSON() : null;
        const endpoint = String(subJson?.endpoint || '').trim();
        const p256dh = String(subJson?.keys?.p256dh || '').trim();
        const auth = String(subJson?.keys?.auth || '').trim();
        let expectedKeyBytes = urlBase64ToUint8Array(DEFAULT_VAPID_PUBLIC_KEY);
        if (sub && endpoint && !isDemoMode) {
          try {
            const keyRes = await ktnApi.getVapidPublicKey();
            if (cancelled) return;
            if (keyRes?.publicKey && keyRes.publicKey.length >= 40) {
              expectedKeyBytes = urlBase64ToUint8Array(keyRes.publicKey);
            }
          } catch {
            // Fall back to DEFAULT_VAPID_PUBLIC_KEY when offline
          }
        }
        const keyMatches = hasMatchingApplicationServerKey(sub, expectedKeyBytes);
        const hasRealSub = Boolean(
          endpoint &&
            !endpoint.includes('push.khongtunhi.com/v2/') &&
            p256dh &&
            auth &&
            p256dh !== 'ktn-mobile-web-p256dh' &&
            keyMatches
        );
        if (!hasRealSub) {
          setPushEnabled(false);
          clearLocalPushFlag();
          return;
        }
        if (!isDemoMode && user?.email) {
          try {
            const syncRes = await ktnApi.subscribePush({
              endpoint,
              expirationTime: subJson?.expirationTime ?? null,
              keys: { p256dh, auth },
              userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'ktn-web-v2',
            });
            if (cancelled) return;
            if (!syncRes.ok) {
              setPushEnabled(false);
              return;
            }
          } catch {
            if (!cancelled) setPushEnabled(false);
            return;
          }
        }
        if (cancelled) return;
        setPushEnabled(true);
        try {
          localStorage.setItem('ktn_push_enabled_v2', '1');
        } catch {
          // ignore
        }
      })
      .catch(() => {
        if (!cancelled) setPushEnabled(false);
      });
    return () => {
      cancelled = true;
      window.removeEventListener('ktn:push-subscription-synced', onPushSynced);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user?.email, isDemoMode]);

  const isLocalTestHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname.toLowerCase());

  const notificationsQuery = useQuery<{
    notifications: KtnNotification[];
    readIds: string[];
    settings?: UserNotificationSettings;
  }>({
    queryKey: isDemoMode
      ? ['ktn-notifications', user?.email, isDemoMode, demoState]
      : ['ktn-notifications', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        if (demoState === 'empty') {
          return { notifications: [] as KtnNotification[], readIds: [], settings: demoSettings };
        }
        const list = DEMO_NOTIFICATIONS.map((n) => ({
          ...n,
          read: demoState === 'all_read' ? true : Boolean(n.read || demoLocalReadIds[n.id]),
        }));
        return {
          notifications: list,
          readIds: list.filter((n) => n.read).map((n) => n.id),
          settings: demoSettings,
        };
      }
      return ktnApi.getNotifications({ limit: 50, offset: 0 });
    },
    enabled: Boolean(user) || isDemoMode,
    staleTime: isLocalTestHost ? 10000 : 20000,
    refetchInterval: isDemoMode ? false : isLocalTestHost ? 30000 : 60000,
    refetchIntervalInBackground: false,
  });

  const notifSettingsQuery = useQuery<UserNotificationSettings>({
    queryKey: ['ktn-notification-settings', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return demoSettings;
      return ktnApi.getNotificationSettings();
    },
    enabled: Boolean(user) || isDemoMode,
  });

  const activeSettings: UserNotificationSettings =
    notifSettingsQuery.data ||
    notificationsQuery.data?.settings || {
      chat: true,
      homework: true,
      grades: true,
      schedule: true,
      important: true,
      reminder10Min: false,
    };

  const updateSettingsMutation = useMutation({
    mutationFn: async (patch: Partial<UserNotificationSettings>) => {
      const merged: UserNotificationSettings = {
        ...activeSettings,
        ...patch,
        important: true,
      };
      if (isDemoMode) {
        setDemoSettings(merged);
        return merged;
      }
      return ktnApi.updateNotificationSettings(merged);
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(['ktn-notification-settings', user?.email, isDemoMode], saved);
      queryClient.invalidateQueries({ queryKey: ['ktn-notification-settings'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications-summary'] });
      addToast({
        title: trStatic('Đã lưu tùy chọn thông báo', 'Notification preferences saved'),
        description: trStatic(
          'Cài đặt thông báo của bạn đã được cập nhật.',
          'Your notification settings have been updated.'
        ),
        variant: 'success',
      });
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ['ktn-notification-settings'] });
      addToast({
        title: trStatic('Chưa lưu được tùy chọn thông báo', 'Could not save notification preferences'),
        description: trStatic(
          'Vui lòng kiểm tra kết nối mạng và thử lại.',
          'Please check your network connection and try again.'
        ),
        variant: 'error',
      });
    },
  });

  const notifications = notificationsQuery.data?.notifications || [];
  const unreadCount = notifications.filter((n) => !n.read).length;

  const markReadMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      if (isDemoMode) {
        const nextMap = { ...demoLocalReadIds };
        for (const id of ids) nextMap[id] = true;
        setDemoLocalReadIds(nextMap);
        return { markedCount: ids.length };
      }
      return ktnApi.markNotificationsRead(ids);
    },
    onMutate: (ids: string[]) => {
      const idSet = new Set(ids);
      let markedUnreadDelta = 0;
      const listKey = isDemoMode
        ? ['ktn-notifications', user?.email, isDemoMode, demoState]
        : ['ktn-notifications', user?.email, isDemoMode];
      const summaryKey = ['ktn-notifications-summary', user?.email, isDemoMode];
      const prevList = queryClient.getQueryData<{
        notifications: KtnNotification[];
        readIds: string[];
        settings?: UserNotificationSettings;
      }>(listKey);
      const prevSummary = queryClient.getQueryData<{
        unreadCount: number;
        totalCount: number;
        latestAt?: string | null;
      }>(summaryKey);
      queryClient.setQueryData<{
        notifications: KtnNotification[];
        readIds: string[];
        settings?: UserNotificationSettings;
      }>(listKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          notifications: old.notifications.map((n) => {
            if (idSet.has(n.id) && !n.read) {
              markedUnreadDelta += 1;
              return { ...n, read: true };
            }
            return n;
          }),
          readIds: Array.from(new Set([...(old.readIds || []), ...ids])),
        };
      });
      const dec = markedUnreadDelta > 0 ? markedUnreadDelta : ids.length;
      queryClient.setQueryData<{ unreadCount: number; totalCount: number; latestAt?: string | null }>(
        summaryKey,
        (old) =>
          old
            ? { ...old, unreadCount: Math.max(0, Number(old.unreadCount || 0) - dec) }
            : old
      );
      return { prevList, prevSummary, listKey, summaryKey };
    },
    onError: (_err, _ids, ctx) => {
      if (ctx?.prevList !== undefined) {
        queryClient.setQueryData(ctx.listKey, ctx.prevList);
      }
      if (ctx?.prevSummary !== undefined) {
        queryClient.setQueryData(ctx.summaryKey, ctx.prevSummary);
      }
      addToast({
        title: trStatic('Chưa lưu trạng thái đã đọc', 'Could not mark notifications read'),
        description: trStatic(
          'Vui lòng kiểm tra kết nối mạng và thử lại.',
          'Please check your network connection and try again.'
        ),
        variant: 'error',
      });
    },
    onSuccess: async () => {
      let summaryRefreshed = false;
      if (!isDemoMode) {
        try {
          const fresh = await ktnApi.getNotificationsSummary({ bust: true });
          queryClient.setQueryData(['ktn-notifications-summary', user?.email, isDemoMode], fresh);
          summaryRefreshed = true;
        } catch {
          // ignore and fall back to invalidation below
        }
      }
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
      if (!summaryRefreshed) {
        queryClient.invalidateQueries({ queryKey: ['ktn-notifications-summary'] });
      }
    },
  });

  const filteredList = useMemo(() => {
    return notifications.filter((n) => {
      if (filterTab === 'unread') return !n.read;
      if (filterTab === 'schedule') {
        return (
          n.type === 'class_reminder' ||
          n.type === 'class_schedule_reminder' ||
          n.type === 'schedule_changed' ||
          n.type === 'session_cancelled' ||
          n.type === 'attendance_alert' ||
          n.type === 'class_created' ||
          n.type === 'class_joined' ||
          n.type === 'class_teacher_changed' ||
          n.type === 'teaching_completion_reminder' ||
          String(n.type || '').startsWith('parent_meeting_')
        );
      }
      if (filterTab === 'homework') {
        return (
          n.type === 'homework_graded' ||
          n.type === 'homework_submitted' ||
          n.type === 'homework_assigned' ||
          n.type === 'homework_reminder'
        );
      }
      if (filterTab === 'chat') {
        return (
          n.type === 'chat_message' ||
          n.type === 'chat_group_message' ||
          n.type === 'chat_private_message' ||
          n.type === 'chat_course_message'
        );
      }
      if (filterTab === 'important') {
        const nType = String(n.type || '');
        return (
          nType === 'announcement_pinned' ||
          nType === 'class_announcement' ||
          nType === 'order_pending' ||
          nType === 'order_approved' ||
          nType === 'course_granted' ||
          nType === 'course_unlocked' ||
          nType === 'course_revoked' ||
          nType === 'course_request_pending' ||
          nType === 'course_request_reviewed' ||
          nType === 'forum_question' ||
          nType === 'forum_answer' ||
          nType === 'class_created' ||
          nType === 'class_joined' ||
          nType === 'class_removed' ||
          nType === 'class_closed' ||
          nType === 'class_close_requested' ||
          nType === 'class_close_request' ||
          nType === 'class_close_approved' ||
          nType === 'class_close_rejected' ||
          nType === 'class_teacher_changed' ||
          nType === 'teaching_completion_reminder' ||
          nType.startsWith('tuition_') ||
          nType.startsWith('parent_meeting_') ||
          nType.startsWith('arena_') ||
          nType.startsWith('pvp_')
        );
      }
      return true;
    });
  }, [notifications, filterTab]);

  const handleOpenNotification = async (item: KtnNotification, customTarget?: string) => {
    if (!item.read) {
      try {
        await markReadMutation.mutateAsync([item.id]);
      } catch {
        // Error toast + rollback already handled by markReadMutation.onError; do not block navigation
      }
    }
    const notifType = String(item.type || (item as { eventType?: string }).eventType || '')
      .trim()
      .toLowerCase();
    if (notifType.startsWith('tuition_')) {
      queryClient.invalidateQueries({ queryKey: ['ktn-student-my-tuition'] });
    }
    if (
      notifType === 'class_created' ||
      notifType === 'class_joined' ||
      notifType === 'class_removed' ||
      notifType === 'class_closed' ||
      notifType === 'class_close_requested' ||
      notifType === 'class_close_request' ||
      notifType === 'class_close_approved' ||
      notifType === 'class_close_rejected' ||
      notifType === 'class_teacher_changed' ||
      notifType === 'schedule_changed' ||
      notifType === 'session_cancelled' ||
      notifType === 'course_granted' ||
      notifType === 'course_unlocked' ||
      notifType === 'course_revoked' ||
      notifType === 'order_approved'
    ) {
      queryClient.invalidateQueries({ queryKey: ['ktn-student-me'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes-closed'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-class-close-requests'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-close-requests'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-courses-catalog'] });
      if (
        user?.role === 'student' &&
        !isDemoMode &&
        (notifType === 'class_created' ||
          notifType === 'class_joined' ||
          notifType === 'class_removed' ||
          notifType === 'course_granted' ||
          notifType === 'course_unlocked' ||
          notifType === 'course_revoked' ||
          notifType === 'order_approved')
      ) {
        void useAuthStore.getState().refreshPermissions?.().catch(() => null);
      }
    }
    const target = customTarget || resolveNotificationLink(item, user?.role);
    if (/^https:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
    } else {
      navigate(target);
    }
  };

  const handleMarkAllRead = () => {
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;
    if (isDemoMode) {
      setDemoState('all_read');
    }
    markReadMutation.mutate(unreadIds);
  };

  // Explicit user-initiated Web Push opt-in (NEVER fake subscription, NEVER swallow errors)
  const handleEnableWebPush = async () => {
    if (isSubscribingPush) return;

    if (isDemoMode) {
      setPushEnabled(true);
      addToast({
        title: trStatic(
          'Đã bật thông báo (Chế độ thử)',
          'Alerts enabled (Demo Mode)'
        ),
        description: trStatic(
          'Khi dùng thật, trình duyệt sẽ hỏi quyền gửi thông báo về thiết bị.',
          'In live mode, your browser will ask permission to send alerts.'
        ),
        variant: 'success',
      });
      return;
    }

    setIsSubscribingPush(true);
    setPushActionFeedback(null);
    try {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const isInAppBrowser = /Zalo|FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\//i.test(ua);
      const isIOS =
        /iPad|iPhone|iPod/.test(ua) ||
        (typeof navigator !== 'undefined' &&
          navigator.platform === 'MacIntel' &&
          navigator.maxTouchPoints > 1);
      const isStandalone =
        (typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(display-mode: standalone)').matches) ||
        Boolean((navigator as unknown as { standalone?: boolean }).standalone);

      if (isInAppBrowser) {
        setPushEnabled(false);
        const title = trStatic(
          'Trình duyệt trong Zalo/Facebook không hỏi được quyền Thông báo',
          'In-app Zalo/Facebook browser blocks notification prompts'
        );
        const detail = trStatic(
          'Hãy bấm dấu ⋮ (hoặc Chia sẻ) ở góc màn hình → chọn "Mở bằng Chrome" (Android) hoặc "Mở bằng Safari" (iPhone), rồi bấm bật thông báo lại.',
          'Tap ⋮ (or Share) → choose "Open in Chrome" (Android) or "Open in Safari" (iPhone), then try again.'
        );
        setPushActionFeedback({ tone: 'error', title, detail });
        addToast({ title, description: detail, variant: 'warning' });
        return;
      }

      if (isIOS && !isStandalone) {
        setPushEnabled(false);
        const title = trStatic(
          'iPhone/iPad cần Thêm vào Màn hình chính trước',
          'iPhone/iPad requires Add to Home Screen first'
        );
        const detail = trStatic(
          'Apple chỉ cho hiện hộp thoại hỏi quyền Thông báo khi mở từ biểu tượng Khổng Tử Nhí ngoài Màn hình chính (Safari → Chia sẻ ↑ → Thêm vào Màn hình chính).',
          'Apple only allows notification prompts when launched from your Home Screen (Safari → Share ↑ → Add to Home Screen).'
        );
        setPushActionFeedback({ tone: 'warning', title, detail });
        addToast({ title, description: detail, variant: 'warning' });
        return;
      }

      if (
        typeof window === 'undefined' ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        setPushEnabled(false);
        const title = trStatic(
          'Trình duyệt chưa hỗ trợ thông báo',
          'Browser does not support alerts'
        );
        const detail = trStatic(
          'Hãy dùng Chrome trên Android/máy tính, hoặc Safari (đã thêm ra Màn hình chính) trên iPhone.',
          'Please use Chrome on Android/desktop, or Safari Home Screen app on iPhone.'
        );
        setPushActionFeedback({ tone: 'warning', title, detail });
        addToast({ title, description: detail, variant: 'warning' });
        return;
      }

      const initialPerm = Notification.permission;
      setPermSnapshot(initialPerm);
      if (initialPerm === 'denied') {
        setPushEnabled(false);
        const title = trStatic(
          'Quyền Thông báo đang bị chặn trên thiết bị này',
          'Notification permission is blocked on this device'
        );
        const detail = isIOS
          ? trStatic(
              'Vì đã chặn trước đó nên iPhone không tự hiện lại bảng hỏi. Mở Cài đặt iPhone → Thông báo → Khổng Tử Nhí → bật Cho phép thông báo, rồi quay lại tải lại trang.',
              'iPhone cannot re-prompt after denial. Open iPhone Settings → Notifications → Khổng Tử Nhí → Allow Notifications, then reload.'
            )
          : trStatic(
              'Vì đã từ chối/chặn trước đó nên điện thoại không tự hiện lại bảng hỏi. Bấm biểu tượng Cài đặt/Ổ khóa bên trái thanh địa chỉ Chrome → Quyền → Thông báo → chọn Cho phép, rồi tải lại trang.',
              'Chrome cannot re-prompt after denial. Tap the Settings/Lock icon left of the Chrome address bar → Permissions → Notifications → Allow, then reload.'
            );
        setPushActionFeedback({ tone: 'error', title, detail });
        addToast({ title, description: detail, variant: 'warning' });
        return;
      }

      let perm: NotificationPermission = initialPerm;
      if (perm === 'default') {
        setPushActionFeedback({
          tone: 'info',
          title: trStatic(
            'Đang mở hộp thoại xin quyền Thông báo của điện thoại...',
            'Opening device notification permission prompt...'
          ),
          detail: trStatic(
            'Hãy bấm "Cho phép (Allow)" trên hộp thoại vừa hiện ra.',
            'Tap "Allow" on the system prompt.'
          ),
        });
        perm = await requestNotificationPermissionCompat();
        setPermSnapshot(perm);
      }

      if (perm !== 'granted') {
        setPushEnabled(false);
        const title = trStatic(
          perm === 'denied'
            ? 'Bạn vừa từ chối quyền Thông báo'
            : 'Chưa cấp quyền Thông báo',
          perm === 'denied'
            ? 'Notification permission was denied'
            : 'Notification permission was dismissed'
        );
        const detail =
          perm === 'denied'
            ? trStatic(
                'Để bật lại: bấm biểu tượng Cài đặt/Ổ khóa bên trái thanh địa chỉ → Quyền → Thông báo → Cho phép rồi tải lại trang.',
                'To re-enable: tap the Settings/Lock icon left of the address bar → Permissions → Notifications → Allow, then reload.'
              )
            : trStatic(
                'Hãy bấm lại nút "Bật thông báo trên thiết bị này" và chọn Cho phép khi hộp thoại hiện lên.',
                'Tap "Enable notifications on this device" again and select Allow when prompted.'
              );
        setPushActionFeedback({ tone: 'warning', title, detail });
        addToast({ title, description: detail, variant: 'warning' });
        return;
      }

      const wasAlreadyGranted = initialPerm === 'granted';
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const readyReg = await waitForServiceWorkerReady(reg, 8000);
      if (!readyReg || !readyReg.pushManager) {
        throw new Error(
          trStatic(
            'Trình duyệt chưa sẵn sàng nhận thông báo. Vui lòng thử lại.',
            'Browser is not ready for alerts. Please try again.'
          )
        );
      }

      let vapidPublicKey = DEFAULT_VAPID_PUBLIC_KEY;
      try {
        const keyRes = await ktnApi.getVapidPublicKey();
        if (keyRes.publicKey && keyRes.publicKey.length >= 40) {
          vapidPublicKey = keyRes.publicKey;
        }
      } catch {
        // Fallback to verified P-256 public key
      }

      const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
      const existingSub = await readyReg.pushManager.getSubscription();
      let previousEndpoint = '';
      if (existingSub) {
        const existingJson = existingSub.toJSON();
        const isFakeOrCorrupt =
          !existingJson.endpoint ||
          existingJson.endpoint.includes('push.khongtunhi.com/v2/') ||
          !existingJson.keys?.p256dh ||
          !existingJson.keys?.auth ||
          existingJson.keys.p256dh === 'ktn-mobile-web-p256dh';
        const isVapidKeyMismatch = !hasMatchingApplicationServerKey(existingSub, appServerKey);
        if (isFakeOrCorrupt || isVapidKeyMismatch) {
          if (isVapidKeyMismatch && existingJson.endpoint) {
            previousEndpoint = String(existingJson.endpoint).trim();
          }
          try {
            await existingSub.unsubscribe();
          } catch {
            // ignore unsubscribe error on corrupt/mismatched subscription
          }
        }
      }

      let sub: PushSubscription;
      try {
        sub = await readyReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey as unknown as BufferSource,
        });
      } catch {
        if (existingSub) {
          const prevEp = existingSub.endpoint || '';
          if (prevEp && !previousEndpoint) previousEndpoint = prevEp;
          try {
            await existingSub.unsubscribe();
          } catch {
            // ignore unsubscribe error before re-subscribing with new VAPID key
          }
        }
        sub = await readyReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey as unknown as BufferSource,
        });
      }

      const subJson = sub.toJSON();
      const endpoint = String(subJson.endpoint || '').trim();
      const p256dh = String(subJson.keys?.p256dh || '').trim();
      const auth = String(subJson.keys?.auth || '').trim();

      if (!endpoint || !p256dh || !auth) {
        throw new Error(
          trStatic(
            'Trình duyệt chưa tạo được kết nối thông báo hợp lệ. Vui lòng thử lại.',
            'Could not set up a valid alert connection. Please try again.'
          )
        );
      }

      const saveRes = await ktnApi.subscribePush(
        {
          endpoint,
          expirationTime: subJson.expirationTime ?? null,
          keys: { p256dh, auth },
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'ktn-web-v2',
        },
        previousEndpoint || undefined
      );

      if (!saveRes.ok) {
        throw new Error(
          trStatic(
            'Chưa lưu được cài đặt thông báo. Vui lòng thử lại.',
            'Could not save alert settings. Please try again.'
          )
        );
      }

      try {
        localStorage.setItem('ktn_push_enabled_v2', '1');
        window.dispatchEvent(
          new CustomEvent('ktn:push-subscription-synced', {
            detail: { enabled: true, endpoint },
          })
        );
      } catch {
        // ignore
      }
      setPushEnabled(true);
      setSelfTestState(null);
      const successTitle = trStatic('Đã bật thông báo', 'Notifications enabled');
      const successDetail = wasAlreadyGranted
        ? trStatic(
            'Đã kết nối thiết bị thành công. Bấm "Gửi thử" để kiểm tra.',
            'Device synced! Tap "Test" to verify.'
          )
        : trStatic(
            'Đã kết nối thiết bị thành công! Bấm "Gửi thử" để kiểm tra.',
            'Device connected! Tap "Test" to verify.'
          );
      setPushActionFeedback({ tone: 'success', title: successTitle, detail: successDetail });
      addToast({
        title: successTitle,
        description: trStatic(
          'Bạn sẽ nhận thông báo khi có tin nhắn hoặc bài tập mới.',
          'You will receive alerts for new messages and homework.'
        ),
        variant: 'success',
      });
    } catch (err) {
      setPushEnabled(false);
      try {
        localStorage.removeItem('ktn_push_enabled_v2');
      } catch {
        // ignore
      }
      const errDetail =
        err instanceof Error
          ? err.message
          : trStatic(
              'Không bật được thông báo trên thiết bị này. Bạn vẫn xem được thông báo trong ứng dụng.',
              'Could not enable device alerts. You will still see alerts inside the app.'
            );
      const errTitle = trStatic('Chưa bật được thông báo', 'Could not enable alerts');
      setPushActionFeedback({ tone: 'error', title: errTitle, detail: errDetail });
      addToast({
        title: errTitle,
        description: errDetail,
        variant: 'error',
      });
    } finally {
      setIsSubscribingPush(false);
    }
  };

  const renderIcon = (type: string) => {
    if (
      type === 'class_reminder' ||
      type === 'class_schedule_reminder' ||
      type === 'teaching_completion_reminder'
    ) {
      return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
          <Clock className="h-4 w-4" />
        </div>
      );
    }
    if (
      type === 'schedule_changed' ||
      type === 'session_cancelled' ||
      type === 'attendance_alert' ||
      type === 'class_created' ||
      type === 'class_joined' ||
      type === 'class_removed' ||
      type === 'class_teacher_changed'
    ) {
      return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-800">
          <Calendar className="h-4 w-4" />
        </div>
      );
    }
    if (type === 'homework_graded' || type === 'homework_submitted') {
      return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
          <Award className="h-4 w-4" />
        </div>
      );
    }
    if (
      type === 'chat_message' ||
      type === 'chat_group_message' ||
      type === 'chat_private_message' ||
      type === 'chat_course_message' ||
      type === 'forum_question' ||
      type === 'forum_answer'
    ) {
      return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-800">
          <MessageSquare className="h-4 w-4" />
        </div>
      );
    }
    if (type === 'homework_assigned' || type === 'homework_reminder') {
      return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
          <Calendar className="h-4 w-4" />
        </div>
      );
    }
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-800">
        <BookOpen className="h-4 w-4" />
      </div>
    );
  };

  return (
    <div data-testid="notification-center-page" className="space-y-3">
      {/* Demo Mode State Switcher */}
      {isDemoMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-3 py-1.5 text-xs">
          <span className="font-semibold text-amber-950">
            {tr('Trạng thái Thông báo (Demo):', 'Notification State (Demo):')}
          </span>
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'unread', label: tr('Chưa đọc', 'Unread') },
                { id: 'all_read', label: tr('Đã đọc hết', 'All read') },
                { id: 'empty', label: tr('Trống', 'Empty') },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setDemoLocalReadIds({});
                  setDemoState(st.id);
                }}
                className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                  demoState === st.id
                    ? 'bg-red-800 text-white'
                    : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {!isDemoMode && notificationsQuery.isError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <div className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            <span>
              {tr('Chưa tải được danh sách thông báo.', 'Could not load notifications.')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => notificationsQuery.refetch()}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-red-800"
          >
            <RotateCcw className="h-3 w-3" />
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      )}

      {/* Filter Tabs & List in a Single Compact Card */}
      <div className="rounded-2xl border border-stone-200 bg-white p-3 sm:p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2.5">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'all', label: tr(`Tất cả (${notifications.length})`, `All (${notifications.length})`) },
                { id: 'unread', label: tr(`Chưa đọc (${unreadCount})`, `Unread (${unreadCount})`) },
                { id: 'schedule', label: tr('Lịch học', 'Schedule') },
                { id: 'homework', label: tr('Bài tập', 'Homework') },
                { id: 'chat', label: tr('Tin nhắn', 'Messages') },
                { id: 'important', label: tr('Quan trọng', 'Important') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`notif-filter-${tab.id}`}
                onClick={() => setFilterTab(tab.id)}
                className={`min-h-[38px] shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors sm:min-h-[34px] ${
                  filterTab === tab.id
                    ? 'bg-red-800 text-white'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {unreadCount > 0 && (
              <span
                data-testid="notifications-unread-count-pill"
                className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white"
              >
                {tr(`${unreadCount} mới`, `${unreadCount} new`)}
              </span>
            )}

            <button
              type="button"
              data-testid="toggle-notif-prefs-btn"
              onClick={() => setShowPrefsPanel((v) => !v)}
              className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors sm:min-h-[34px] ${
                showPrefsPanel
                  ? 'border-red-300 bg-red-50 text-red-800'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{tr('Cài đặt', 'Settings')}</span>
            </button>

            <button
              type="button"
              data-testid="mark-all-notifications-read-btn"
              disabled={unreadCount === 0 || markReadMutation.isPending}
              onClick={handleMarkAllRead}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-xs font-bold text-white shadow-2xs hover:bg-red-900 disabled:opacity-40 sm:min-h-[34px]"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>{tr('Đã đọc hết', 'Read all')}</span>
            </button>
          </div>
        </div>

        {/* Compact User Notification Preferences Card */}
        {showPrefsPanel && (
          <div
            data-testid="notification-preferences-card"
            className="mt-2.5 space-y-2 rounded-xl border border-stone-200 bg-stone-50/80 p-2.5"
          >
            {/* Device Push Status & 1-Tap Opt-in Row */}
            {(() => {
              const isPushSupported =
                typeof window !== 'undefined' &&
                'serviceWorker' in navigator &&
                'PushManager' in window &&
                'Notification' in window;
              const isDenied =
                isPushSupported &&
                (permSnapshot === 'denied' ||
                  (typeof Notification !== 'undefined' && Notification.permission === 'denied'));
              const statusLabel = pushEnabled
                ? tr('Đã bật', 'On')
                : !isPushSupported
                ? tr('Chưa hỗ trợ', 'Unsupported')
                : isDenied
                ? tr('Bị chặn', 'Blocked')
                : tr('Chưa bật', 'Off');

              return (
                <div
                  data-testid="device-push-status-row"
                  className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-bold text-stone-900">
                        {tr('Thông báo trên máy này', 'Device alerts')}
                      </p>
                      <span
                        data-testid="device-push-status-badge"
                        className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                          pushEnabled
                            ? 'bg-emerald-100 text-emerald-800'
                            : isDenied
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-500">
                      <span data-testid="iphone-pwa-push-guide">
                        {tr(
                          'iPhone: Safari → Chia sẻ → Màn hình chính',
                          'iPhone: Safari → Share → Home Screen'
                        )}
                      </span>
                      <span className="hidden text-stone-300 sm:inline">·</span>
                      <span data-testid="android-pwa-push-guide">
                        {tr(
                          'Android: Chrome → ⋮ → Cài ứng dụng',
                          'Android: Chrome → ⋮ → Install app'
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="enable-web-push-btn"
                      onClick={handleEnableWebPush}
                      disabled={isSubscribingPush}
                      className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-60 sm:min-h-[34px] ${
                        pushEnabled
                          ? 'border border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'bg-red-800 text-white shadow-2xs hover:bg-red-900'
                      }`}
                    >
                      {isSubscribingPush ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <BellRing className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isSubscribingPush
                          ? tr('Đang bật...', 'Enabling...')
                          : pushEnabled
                          ? tr('Đang bật', 'Enabled')
                          : tr('Bật thông báo', 'Enable alerts')}
                      </span>
                    </button>

                    {pushEnabled && !isDemoMode && (
                      <button
                        type="button"
                        data-testid="test-web-push-btn"
                        disabled={isTestingPush}
                        onClick={async () => {
                          if (isTestingPush) return;
                          testPollCancelRef.current?.();
                          setIsTestingPush(true);
                          setSelfTestState({
                            phase: 'QUEUED',
                            message: tr('Đang gửi thông báo thử...', 'Sending test alert...'),
                          });

                          const currentEndpoint = await getActiveBrowserPushEndpoint();

                          try {
                            const res = await ktnApi.sendSelfTestPush(currentEndpoint);
                            const firstItem = res.deliveryItems?.[0];
                            if (
                              firstItem?.status === 'EXPIRED_410' ||
                              ((res.expiredRemoved ?? 0) > 0 && (res.delivered ?? 0) === 0)
                            ) {
                              setPushEnabled(false);
                              try {
                                localStorage.removeItem('ktn_push_enabled_v2');
                              } catch {
                                // ignore
                              }
                              setSelfTestState({
                                phase: 'EXPIRED_410',
                                eventId: res.eventId,
                                message: tr(
                                  'Kết nối thông báo đã hết hạn. Vui lòng bấm "Bật thông báo" lại.',
                                  'Alert connection expired. Please tap "Enable alerts" again.'
                                ),
                              });
                              return;
                            }

                            if (!res.ok || (res.delivered ?? 0) === 0) {
                              setSelfTestState({
                                phase: 'FAILED',
                                eventId: res.eventId,
                                message:
                                  res.message ||
                                  (res.reason
                                    ? `${tr('Gửi thử thất bại', 'Test failed')}: ${res.reason}`
                                    : tr(
                                        'Chưa tìm thấy thiết bị nhận thông báo.',
                                        'No active device registration found.'
                                      )),
                              });
                              return;
                            }

                            const sentEventId = res.eventId || '';
                            if (res.deviceDisplayConfirmed || firstItem?.status === 'DELIVERED_ACK') {
                              setSelfTestState({
                                phase: 'DELIVERED_ACK',
                                eventId: sentEventId,
                                message: tr(
                                  'Thiết bị đã nhận thông báo thử thành công!',
                                  'Test alert received on this device!'
                                ),
                              });
                              return;
                            }

                            setSelfTestState({
                              phase: 'SENT',
                              eventId: sentEventId,
                              message: tr(
                                'Đã gửi thông báo thử, đang chờ thiết bị nhận...',
                                'Test alert sent, waiting for device...'
                              ),
                            });

                            if (sentEventId && typeof window !== 'undefined') {
                              let stopped = false;
                              let pollTimer: ReturnType<typeof setTimeout> | null = null;
                              const onReceived = (evt: Event) => {
                                const detail = (evt as CustomEvent<{ eventId?: string }>)?.detail;
                                if (detail?.eventId && detail.eventId === sentEventId && !stopped) {
                                  cleanup();
                                  setSelfTestState({
                                    phase: 'DELIVERED_ACK',
                                    eventId: sentEventId,
                                    message: tr(
                                      'Thiết bị đã nhận thông báo thử thành công!',
                                      'Test alert received on this device!'
                                    ),
                                  });
                                }
                              };
                              const cleanup = () => {
                                stopped = true;
                                if (pollTimer) clearTimeout(pollTimer);
                                window.removeEventListener('ktn:push-received', onReceived);
                              };
                              testPollCancelRef.current = cleanup;
                              window.addEventListener('ktn:push-received', onReceived);

                              let attempt = 0;
                              const pollAck = async () => {
                                if (stopped || attempt >= 6) {
                                  cleanup();
                                  return;
                                }
                                attempt += 1;
                                try {
                                  const diag = await ktnApi.getSelfPushDeliveryStatus(sentEventId);
                                  if (stopped) return;
                                  const ackedLog = diag.deliveryLogs?.find(
                                    (l) => l.status === 'DELIVERED_ACK'
                                  );
                                  if (diag.deviceDisplayConfirmed || ackedLog) {
                                    cleanup();
                                    setSelfTestState({
                                      phase: 'DELIVERED_ACK',
                                      eventId: sentEventId,
                                      message: tr(
                                        'Thiết bị đã nhận thông báo thử thành công!',
                                        'Test alert received on this device!'
                                      ),
                                    });
                                    return;
                                  }
                                } catch {
                                  // ignore transient diagnostic polling errors
                                }
                                if (!stopped && attempt < 6) {
                                  pollTimer = setTimeout(pollAck, 1000);
                                } else if (!stopped) {
                                  cleanup();
                                  setSelfTestState((prev) =>
                                    prev && prev.phase === 'SENT'
                                      ? {
                                          ...prev,
                                          timedOut: true,
                                          message: tr(
                                            'Máy chủ đã gửi đi nhưng thiết bị chưa phản hồi. Hãy kiểm tra chế độ Không làm phiền / Cài đặt thông báo của máy rồi thử lại.',
                                            'Alert was accepted by the push service, but this device did not confirm display yet. Check Focus/Do Not Disturb or OS notification settings.'
                                          ),
                                        }
                                      : prev
                                  );
                                }
                              };
                              pollTimer = setTimeout(pollAck, 900);
                            }
                          } catch (err) {
                            const errMsg =
                              err instanceof Error && err.message
                                ? err.message
                                : tr(
                                    'Không kết nối được máy chủ để gửi thử. Vui lòng thử lại.',
                                    'Could not reach server for test alert. Please try again.'
                                  );
                            setSelfTestState({
                              phase: 'FAILED',
                              message: errMsg,
                            });
                          } finally {
                            setIsTestingPush(false);
                          }
                        }}
                        className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-60 sm:min-h-[34px]"
                      >
                        {isTestingPush ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5 text-red-700" />
                        )}
                        <span>{tr('Gửi thử', 'Test')}</span>
                      </button>
                    )}
                  </div>

                  {pushActionFeedback && (
                    <div
                      data-testid="push-action-feedback"
                      role={pushActionFeedback.tone === 'error' ? 'alert' : 'status'}
                      className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${
                        pushActionFeedback.tone === 'success'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                          : pushActionFeedback.tone === 'error'
                          ? 'border-red-200 bg-red-50 text-red-950'
                          : pushActionFeedback.tone === 'info'
                          ? 'border-blue-200 bg-blue-50 text-blue-950'
                          : 'border-amber-200 bg-amber-50 text-amber-950'
                      }`}
                    >
                      {pushActionFeedback.tone === 'success' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                      ) : pushActionFeedback.tone === 'error' ? (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700" />
                      ) : pushActionFeedback.tone === 'info' ? (
                        <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-blue-700" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">{pushActionFeedback.title}</p>
                        <p className="mt-0.5 opacity-90">{pushActionFeedback.detail}</p>
                      </div>
                    </div>
                  )}

                  {selfTestState && (
                    <div
                      data-testid="self-test-push-status"
                      className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                        selfTestState.phase === 'DELIVERED_ACK'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : selfTestState.phase === 'EXPIRED_410' || selfTestState.phase === 'FAILED'
                          ? 'border-red-200 bg-red-50 text-red-900'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      {selfTestState.phase === 'DELIVERED_ACK' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                      ) : selfTestState.phase === 'EXPIRED_410' || selfTestState.phase === 'FAILED' ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-700" />
                      ) : selfTestState.timedOut ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                      ) : (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-700" />
                      )}
                      <span className="sr-only">{selfTestState.phase}</span>
                      <span className="min-w-0 flex-1 leading-snug">{selfTestState.message}</span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Compact Single-Line Topic Toggles */}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
              <label className="flex min-h-[36px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50">
                <span className="truncate">{tr('Tin nhắn', 'Messages')}</span>
                <input
                  type="checkbox"
                  data-testid="notif-pref-chat"
                  checked={activeSettings.chat}
                  onChange={(e) => updateSettingsMutation.mutate({ chat: e.target.checked })}
                  className="h-4 w-4 shrink-0 rounded accent-red-800"
                />
              </label>

              <label className="flex min-h-[36px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50">
                <span className="truncate">{tr('Bài tập', 'Homework')}</span>
                <input
                  type="checkbox"
                  data-testid="notif-pref-homework"
                  checked={activeSettings.homework}
                  onChange={(e) => updateSettingsMutation.mutate({ homework: e.target.checked })}
                  className="h-4 w-4 shrink-0 rounded accent-red-800"
                />
              </label>

              <label className="flex min-h-[36px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50">
                <span className="truncate">{tr('Điểm số', 'Grades')}</span>
                <input
                  type="checkbox"
                  data-testid="notif-pref-grades"
                  checked={activeSettings.grades !== false}
                  onChange={(e) =>
                    updateSettingsMutation.mutate({ grades: e.target.checked })
                  }
                  className="h-4 w-4 shrink-0 rounded accent-red-800"
                />
              </label>

              <label className="flex min-h-[36px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50">
                <span className="truncate">{tr('Lịch học', 'Schedule')}</span>
                <input
                  type="checkbox"
                  data-testid="notif-pref-schedule"
                  checked={activeSettings.schedule}
                  onChange={(e) => updateSettingsMutation.mutate({ schedule: e.target.checked })}
                  className="h-4 w-4 shrink-0 rounded accent-red-800"
                />
              </label>

              <label className="flex min-h-[36px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50">
                <span className="truncate">{tr('Nhắc trước 10p', '10m early')}</span>
                <input
                  type="checkbox"
                  data-testid="notif-pref-reminder-10m"
                  checked={activeSettings.reminder10Min}
                  onChange={(e) =>
                    updateSettingsMutation.mutate({ reminder10Min: e.target.checked })
                  }
                  className="h-4 w-4 shrink-0 rounded accent-red-800"
                />
              </label>

              <div
                data-testid="notif-pref-important"
                title={tr(
                  'Thông báo học vụ quan trọng luôn được bật',
                  'Critical academic notices are always enabled'
                )}
                className="flex min-h-[36px] items-center justify-between gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2 py-1.5 text-xs"
              >
                <span className="flex min-w-0 items-center gap-1 font-semibold text-amber-950">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span className="truncate">{tr('Quan trọng', 'Important')}</span>
                </span>
                <span className="shrink-0 rounded-full bg-amber-200/80 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-950">
                  {tr('Bật', 'On')}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Items */}
        <div className="mt-2.5 space-y-2">
          {filteredList.length === 0 ? (
            <div
              data-testid="notifications-empty-state"
              className="flex flex-col items-center justify-center py-8 text-center"
            >
              <Bell className="h-8 w-8 text-stone-300" />
              <h3 className="mt-2 font-display text-sm font-bold text-stone-800">
                {tr('Chưa có thông báo mới', 'No new notifications')}
              </h3>
              <p className="mt-0.5 text-xs text-stone-500">
                {tr(
                  'Nhắc lịch học, điểm bài tập hoặc tin nhắn lớp mới sẽ hiển thị tại đây.',
                  'Class reminders, homework grades, and new class messages will appear here.'
                )}
              </p>
            </div>
          ) : (
            filteredList.map((item) => {
              const displayItem = translateNotificationDisplayItem(item, lang);
              return (
              <div
                key={item.id}
                data-testid={`notification-item-${item.id}`}
                data-read={item.read ? 'true' : 'false'}
                className={`flex flex-col gap-2 rounded-2xl border p-3 transition-all sm:flex-row sm:items-center sm:justify-between sm:gap-2.5 ${
                  !item.read
                    ? 'border-red-200 bg-red-50/50 shadow-2xs'
                    : 'border-stone-200 bg-white hover:bg-stone-50'
                }`}
              >
                <div
                  onClick={() => handleOpenNotification(item)}
                  className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5"
                >
                  {renderIcon(item.type)}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3
                        className={`text-xs sm:text-sm ${
                          !item.read
                            ? 'font-bold text-stone-950'
                            : 'font-semibold text-stone-800'
                        }`}
                      >
                        {displayItem.title}
                      </h3>
                      {!item.read && (
                        <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                          {tr('MỚI', 'NEW')}
                        </span>
                      )}
                      {item.coalescedCount && item.coalescedCount > 1 && (
                        <span className="rounded-full bg-stone-200 px-1.5 py-0.5 text-[9.5px] font-bold text-stone-700">
                          {tr(`${item.coalescedCount} tin nhắn`, `${item.coalescedCount} messages`)}
                        </span>
                      )}
                      <span className="text-[11px] text-stone-400">
                        • {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>

                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-stone-600">
                      {String(displayItem.body || '').replace(
                        /\[(?:Đã (?:gửi|đính kèm) (?:ảnh|hình ảnh)(?::\s*[^\r\n]*)?|Ảnh đính kèm|(?:Sent|Attached) image(?::\s*[^\r\n]*)?|Image attached)\]/gi,
                        tr('📷 Hình ảnh', '📷 Image')
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {!item.read && (
                    <button
                      type="button"
                      data-testid={`mark-single-notif-read-${item.id}`}
                      onClick={() => markReadMutation.mutate([item.id])}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100 sm:min-h-[34px]"
                    >
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      <span>{tr('Đã đọc', 'Mark read')}</span>
                    </button>
                  )}

                  {(item.type === 'class_created' ||
                    item.type === 'class_joined' ||
                    (item.type === 'class_teacher_changed' &&
                      !isTeacherUnassignedNotification(item))) &&
                    (item.classCode || item.roomId) && (
                      <button
                        type="button"
                        data-testid={`open-notif-chat-${item.id}`}
                        onClick={() => {
                          const room =
                            item.roomId || `class:${String(item.classCode || '').trim().toUpperCase()}`;
                          handleOpenNotification(
                            item,
                            `/chat?room=${encodeURIComponent(room)}`
                          );
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-800 hover:bg-red-100 sm:min-h-[34px]"
                      >
                        <MessageSquare className="h-3 w-3" />
                        <span>{tr('Nhóm lớp', 'Class chat')}</span>
                      </button>
                    )}

                  {Boolean(
                    item.actionUrl ||
                      item.classCode ||
                      item.roomId ||
                      item.courseId ||
                      item.type === 'class_created' ||
                      item.type === 'class_joined' ||
                      item.type === 'class_teacher_changed' ||
                      item.type === 'schedule_changed' ||
                      item.type === 'class_reminder' ||
                      item.type === 'chat_group_message' ||
                      item.type === 'homework_assigned' ||
                      item.type === 'teaching_completion_reminder' ||
                      String(item.type || '').startsWith('tuition_') ||
                      String(item.type || '').startsWith('parent_meeting_') ||
                      String(item.type || '').startsWith('arena_') ||
                      String(item.type || '').startsWith('pvp_')
                  ) && (
                    <button
                      type="button"
                      data-testid={`open-notif-target-${item.id}`}
                      onClick={() => handleOpenNotification(item)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-900 sm:min-h-[34px]"
                    >
                      <span>
                        {displayItem.actionLabel ||
                          (item.type === 'class_created' ||
                          item.type === 'class_joined' ||
                          item.type === 'class_teacher_changed'
                            ? tr('Mở lớp', 'Open class')
                            : item.type === 'chat_group_message' ||
                              item.type === 'chat_message'
                            ? tr('Mở nhóm chat', 'Open chat')
                            : item.type === 'homework_assigned'
                            ? tr('Làm bài tập', 'Do homework')
                            : item.type === 'teaching_completion_reminder'
                            ? tr('Xác nhận buổi dạy', 'Confirm session')
                            : tr('Mở', 'Open'))}
                      </span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
            })
          )}
        </div>
      </div>
    </div>
  );
};

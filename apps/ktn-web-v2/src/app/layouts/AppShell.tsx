import React, { Suspense, useMemo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  LogOut,
  CheckCheck,
  Sparkles,
  KeyRound,
  X,
  Download,
  UserCircle,
} from 'lucide-react';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { DemoControlBar } from '@/components/shared/DemoControlBar';
import { RoleBottomNavigation } from '@/app/navigation/RoleBottomNavigation';
import { RoleDesktopNavigation } from '@/app/navigation/RoleDesktopNavigation';
import { resolveHeaderTitle } from '@/app/navigation/roleRoutes';
import type { NavBadgeKey } from '@/app/navigation/navigationConfig';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { useChatRooms } from '@/hooks/useChatRooms';
import { ktnApi } from '@/services/api/ktnApiClient';
import { DEMO_HOMEWORKS, DEMO_NOTIFICATIONS } from '@/lib/demoData';
import { formatRelativeTime, resolveNotificationLink } from '@/lib/utils';
import { KtnHomework, KtnNotification, KtnOrder } from '@/types/ktn.types';
import { RouteErrorBoundary, SilentErrorBoundary } from '@/components/shared/ErrorBoundary';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { trStatic, translateNotificationItem, useI18n } from '@/i18n';
import {
  DEFAULT_VAPID_PUBLIC_KEY,
  hasMatchingApplicationServerKey,
  urlBase64ToUint8Array,
} from '@/lib/webPushHelpers';
import {
  getStudentIntroStorageKey,
  loadStudentIntroStatus,
  saveStudentIntroAcknowledged,
  type StudentIntroVariant,
} from '@/features/onboarding/studentIntroStorage';

const ChatImageLightbox = lazyWithRetry(() =>
  import('@/features/chat/components/AttachmentPreview').then((m) => ({
    default: m.ChatImageLightbox,
  }))
);
const StudentIntroVideoModal = lazyWithRetry(() =>
  import('@/features/onboarding/StudentIntroVideoModal').then((m) => ({
    default: m.StudentIntroVideoModal,
  }))
);
const WebChatbotWidget = lazyWithRetry(() =>
  import('@/features/consultations/WebChatbotWidget').then((m) => ({
    default: m.WebChatbotWidget,
  }))
);
const StudentTuitionReminderOverlay = lazyWithRetry(() =>
  import('@/features/tuition/StudentTuitionReminderOverlay').then((m) => ({
    default: m.StudentTuitionReminderOverlay,
  }))
);

const INSTALL_BANNER_DISMISS_KEY = 'ktn_install_banner_dismissed_until';

const LIFECYCLE_OR_ACCESS_NOTIF_TYPES = new Set([
  'class_created',
  'class_joined',
  'class_removed',
  'class_teacher_changed',
  'schedule_changed',
  'session_cancelled',
  'course_granted',
  'course_unlocked',
  'course_revoked',
  'order_approved',
]);

const STUDENT_PERMISSION_REFRESH_NOTIF_TYPES = new Set([
  'class_created',
  'class_joined',
  'class_removed',
  'course_granted',
  'course_unlocked',
  'course_revoked',
  'order_approved',
]);

function isLifecycleOrAccessNotifType(rawType?: string): boolean {
  return LIFECYCLE_OR_ACCESS_NOTIF_TYPES.has(String(rawType || '').trim().toLowerCase());
}

function isStudentPermissionRefreshNotifType(rawType?: string): boolean {
  return STUDENT_PERMISSION_REFRESH_NOTIF_TYPES.has(String(rawType || '').trim().toLowerCase());
}

function formatInAppToastTitle(rawTitle: string): string {
  const trimmed = String(rawTitle || '').trim();
  if (!trimmed) return trStatic('🔔 Thông báo mới', '🔔 New notification');
  return /^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(trimmed)
    ? trimmed
    : `🔔 ${trimmed}`;
}

function isChatRoomCurrentlyOpen(
  notif: KtnNotification & { eventType?: string },
  pathname: string,
  search: string
): boolean {
  const nType = String(notif.type || notif.eventType || '').toLowerCase();
  if (
    nType !== 'chat_message' &&
    nType !== 'chat_group_message' &&
    nType !== 'chat_private_message' &&
    nType !== 'chat_course_message'
  ) {
    return false;
  }
  const cleanPath = String(pathname || '').toLowerCase();
  if (!cleanPath.startsWith('/chat') && !cleanPath.startsWith('/messages')) {
    return false;
  }
  const normalizeRoom = (r: string) =>
    r.trim().toLowerCase().replace(/^direct:student:/, 'student:');
  const notifRoom = normalizeRoom(String(notif.roomId || ''));
  if (!notifRoom) return false;
  try {
    const sp = new URLSearchParams(search || '');
    const activeRoom = normalizeRoom(String(sp.get('room') || sp.get('roomId') || ''));
    if (!activeRoom) return false;
    return (
      activeRoom === notifRoom ||
      activeRoom.replace(/^class:/, '') === notifRoom.replace(/^class:/, '')
    );
  } catch {
    return false;
  }
}

function detectMobileInstallEnv() {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isAndroid: false, isInAppBrowser: false };
  }
  const ua = String(navigator.userAgent || '');
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1);
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser = /Zalo|FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\//i.test(ua);
  return { isIOS, isAndroid, isInAppBrowser };
}

function isInstallBannerCurrentlyDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(INSTALL_BANNER_DISMISS_KEY);
    const until = Number(raw || 0);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

export const AppShell: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const isRestoring = useAuthStore((s) => s.isRestoring);
  const logout = useAuthStore((s) => s.logout);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const setDemoMode = useUiStore((s) => s.setDemoMode);
  const notifDropdownOpen = useUiStore((s) => s.notifDropdownOpen);
  const setNotifDropdownOpen = useUiStore((s) => s.setNotifDropdownOpen);
  const studentIntroRewatchOpen = useUiStore((s) => s.studentIntroRewatchOpen);
  const setStudentIntroRewatchOpen = useUiStore((s) => s.setStudentIntroRewatchOpen);
  const activeLightboxAttachment = useUiStore((s) => s.activeLightboxAttachment);
  const resetSessionUiState = useUiStore((s) => s.resetSessionUiState);
  const addToast = useUiStore((s) => s.addToast);
  const { lang, toggleLang, tr } = useI18n();

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const recentSwPushIdsRef = useRef<Map<string, number>>(new Map());
  const locationRef = useRef({ pathname: location.pathname, search: location.search });
  locationRef.current = { pathname: location.pathname, search: location.search };
  const initializedNotifsForUserRef = useRef<string>('');
  const prevSummarySigRef = useRef<string>('');
  const bellButtonRef = useRef<HTMLButtonElement | null>(null);
  const notifDropdownRef = useRef<HTMLDivElement | null>(null);

  const [changePwdModalOpen, setChangePwdModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSubmitting, setPwdSubmitting] = useState(false);
  const [installTab, setInstallTab] = useState<'desktop' | 'android' | 'iphone'>('desktop');
  const [pushFlagEnabled, setPushFlagEnabled] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('ktn_push_enabled_v2') === '1';
    } catch {
      return false;
    }
  });
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(() =>
    isInstallBannerCurrentlyDismissed()
  );
  const [introAckByUserKey, setIntroAckByUserKey] = useState<Record<string, boolean>>({});
  const mobileInstallEnv = detectMobileInstallEnv();
  const {
    canNativeInstall,
    isInstalled: isPwaInstalled,
    installing: isPwaInstalling,
    showGuideModal: pwaGuideOpen,
    setShowGuideModal: setPwaGuideOpen,
    triggerInstall: handleTriggerPwaInstall,
  } = usePwaInstall();

  const handleOpenChangePwdModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwdError(null);
    setChangePwdModalOpen(true);
  };

  const handleSubmitChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    const minLen = effectiveRole === 'admin' ? 8 : 6;
    if (!currentPassword.trim()) {
      setPwdError(tr('Vui lòng nhập mật khẩu hiện tại.', 'Please enter your current password.'));
      return;
    }
    if (newPassword.trim().length < minLen) {
      setPwdError(
        tr(
          `Mật khẩu mới cần tối thiểu ${minLen} ký tự.`,
          `New password must be at least ${minLen} characters.`
        )
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError(tr('Xác nhận mật khẩu mới không khớp.', 'New password confirmation does not match.'));
      return;
    }
    if (newPassword === currentPassword) {
      setPwdError(
        tr(
          'Mật khẩu mới phải khác mật khẩu hiện tại.',
          'New password must be different from your current password.'
        )
      );
      return;
    }
    if (isDemoMode) {
      addToast({
        title: tr('Đã đổi mật khẩu (Demo)', 'Password updated (Demo)'),
        description: tr(
          'Mật khẩu mới đã được ghi nhận trong phiên dùng thử.',
          'Your new password has been saved for this demo session.'
        ),
        variant: 'success',
      });
      setChangePwdModalOpen(false);
      return;
    }
    setPwdSubmitting(true);
    try {
      const res = await ktnApi.changePassword({
        currentPassword,
        newPassword,
      });
      addToast({
        title: tr('Đổi mật khẩu thành công', 'Password changed successfully'),
        description:
          (lang === 'en' ? '' : res.message) ||
          tr(
            'Vui lòng đăng nhập lại bằng mật khẩu mới.',
            'Please sign in again with your new password.'
          ),
        variant: 'success',
      });
      setChangePwdModalOpen(false);
      if (res.requireRelogin || res.sessionRevoked) {
        queryClient.clear();
        try {
          sessionStorage.removeItem('ktn_post_login_redirect');
        } catch {
          // ignore storage errors
        }
        useAuthStore.getState().clearLocalSessionOnly();
        navigate('/login', { replace: true });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr(
              'Không thể đổi mật khẩu. Vui lòng kiểm tra lại.',
              'Unable to change password. Please double-check and try again.'
            );
      setPwdError(msg);
    } finally {
      setPwdSubmitting(false);
    }
  };

  // Redirect away from open-shell routes (e.g. /chat, /notifications) when session expires
  useEffect(() => {
    const onSessionExpired = () => {
      if (useUiStore.getState().isDemoMode) return;
      queryClient.clear();
      if (!location.pathname.startsWith('/login')) {
        const redirect = encodeURIComponent(`${location.pathname}${location.search}`);
        navigate(`/login?redirect=${redirect}`, { replace: true });
      }
    };
    const onAuthCleared = () => {
      if (useUiStore.getState().isDemoMode) return;
      queryClient.clear();
    };
    window.addEventListener('ktn:session-expired', onSessionExpired);
    window.addEventListener('ktn:auth-cleared', onAuthCleared);
    return () => {
      window.removeEventListener('ktn:session-expired', onSessionExpired);
      window.removeEventListener('ktn:auth-cleared', onAuthCleared);
    };
  }, [location.pathname, location.search, navigate, queryClient]);

  // Scope and sync lesson completion progress per user (and hydrate from server)
  useEffect(() => {
    const cleanEmail = String(user?.email || '').trim().toLowerCase();
    useUiStore.getState().setProgressUserEmail(cleanEmail || null);
    if (!cleanEmail || isDemoMode || user?.role === 'advisor' || user?.role === 'writer') return;
    let cancelled = false;
    ktnApi
      .getLearningProgress()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.completedLessons) && res.completedLessons.length > 0) {
          useUiStore.getState().mergeRemoteCompletedLessons(res.completedLessons);
        }
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [user?.email, user?.role, isDemoMode]);

  // Close notification dropdown automatically when navigating to another page
  useEffect(() => {
    setNotifDropdownOpen(false);
  }, [location.pathname, location.search, setNotifDropdownOpen]);

  // Close notification dropdown on outside pointer/touch/click or Escape key
  useEffect(() => {
    if (!notifDropdownOpen) return;

    const handleOutsideInteraction = (event: MouseEvent | TouchEvent | PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (notifDropdownRef.current?.contains(target)) return;
      if (bellButtonRef.current?.contains(target)) return;
      setNotifDropdownOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setNotifDropdownOpen(false);
        bellButtonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handleOutsideInteraction, true);
    document.addEventListener('mousedown', handleOutsideInteraction, true);
    document.addEventListener('touchstart', handleOutsideInteraction, {
      capture: true,
      passive: true,
    });
    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.removeEventListener('pointerdown', handleOutsideInteraction, true);
      document.removeEventListener('mousedown', handleOutsideInteraction, true);
      document.removeEventListener('touchstart', handleOutsideInteraction, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [notifDropdownOpen, setNotifDropdownOpen]);

  const [notifDropdownPos, setNotifDropdownPos] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => {
    if (!notifDropdownOpen || typeof window === 'undefined') {
      setNotifDropdownPos(null);
      return;
    }
    const updatePos = () => {
      const btn = bellButtonRef.current;
      if (!btn || window.innerWidth < 640) {
        setNotifDropdownPos(null);
        return;
      }
      const rect = btn.getBoundingClientRect();
      setNotifDropdownPos({
        top: Math.max(52, Math.round(rect.bottom + 8)),
        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      });
    };
    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [notifDropdownOpen]);

  const isRestoringLiveSession = isRestoring && !isDemoMode && !user;
  const effectiveRole = user?.role || 'student';
  const isAdvisor = effectiveRole === 'advisor';
  const isWriter = effectiveRole === 'writer';
  const isIsolatedRole = isAdvisor || isWriter;
  const onChatRoute = location.pathname === '/chat' || location.pathname.startsWith('/chat/');
  const isLocalTestHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname.toLowerCase());
  const bustNextSummaryRef = useRef(false);
  const summaryPollInterval = useMemo(
    () =>
      isDemoMode
        ? false
        : isLocalTestHost
        ? 30000
        : 90000 + Math.floor(Math.random() * 15000),
    [isDemoMode, isLocalTestHost]
  );

  const { data: chatRooms = [] } = useChatRooms({
    enabled: !isIsolatedRole,
    refetchInterval: onChatRoute ? false : isLocalTestHost ? 60000 : 120000,
  });
  const totalUnreadChat = useMemo(
    () => chatRooms.reduce((sum, r) => sum + (Number(r.unreadCount) || 0), 0),
    [chatRooms]
  );

  const notificationsQuery = useQuery<{
    notifications: KtnNotification[];
    readIds: string[];
  }>({
    queryKey: ['ktn-notifications', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return {
          notifications: DEMO_NOTIFICATIONS,
          readIds: DEMO_NOTIFICATIONS.filter((n) => n.id && n.read).map((n) => n.id),
        };
      }
      return ktnApi.getNotifications({ limit: 50, offset: 0 });
    },
    enabled: !isIsolatedRole && (isDemoMode || (Boolean(user) && notifDropdownOpen)),
    staleTime: 10000,
    refetchInterval: isIsolatedRole || isDemoMode ? false : notifDropdownOpen ? 10000 : false,
    refetchIntervalInBackground: false,
  });

  const notificationsSummaryQuery = useQuery({
    queryKey: ['ktn-notifications-summary', user?.email, isDemoMode],
    queryFn: async () => {
      const bust = bustNextSummaryRef.current;
      bustNextSummaryRef.current = false;
      return ktnApi.getNotificationsSummary(bust ? { bust: true } : undefined);
    },
    enabled: !isIsolatedRole && !isDemoMode && Boolean(user),
    staleTime: isLocalTestHost ? 10000 : 30000,
    refetchInterval: isIsolatedRole ? false : summaryPollInterval,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    prevSummarySigRef.current = '';
  }, [user?.email, isDemoMode]);

  useEffect(() => {
    const d = notificationsSummaryQuery.data;
    if (!d) return;
    const sig = `${d.unreadCount}:${d.totalCount}:${d.latestAt || ''}`;
    if (!prevSummarySigRef.current) {
      prevSummarySigRef.current = sig;
      return;
    }
    if (prevSummarySigRef.current !== sig) {
      prevSummarySigRef.current = sig;
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
    }
  }, [notificationsSummaryQuery.data, queryClient]);

  const teacherHomeworksQuery = useQuery<number>({
    queryKey: ['ktn-homeworks', 'teacher-badge', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_HOMEWORKS.filter((h) => h.status === 'pending').length;
      if (typeof ktnApi.getHomeworkPendingCount === 'function') {
        return ktnApi.getHomeworkPendingCount();
      }
      const rows = await ktnApi.getHomeworks();
      return Array.isArray(rows) ? rows.filter((h) => h.status === 'pending').length : 0;
    },
    enabled: !isRestoringLiveSession && effectiveRole === 'teacher' && (Boolean(user) || isDemoMode),
    staleTime: 45_000,
    refetchIntervalInBackground: false,
    retry: (failureCount, err) => {
      const s = (err as { status?: number })?.status;
      if (s === 401 || s === 403) return false;
      return failureCount < 1;
    },
  });

  const teacherForumSummaryQuery = useQuery<{ openCount: number }>({
    queryKey: ['ktn-teacher-forum-summary', user?.email, effectiveRole, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return { openCount: effectiveRole === 'admin' ? 2 : 1 };
      const res = await ktnApi.getForumQuestions({ status: 'open', summaryOnly: true });
      const count =
        effectiveRole === 'admin'
          ? (res.summary?.unansweredCount ?? res.summary?.openCount ?? res.openCount ?? res.questions?.length ?? 0)
          : (res.summary?.openCount ?? res.openCount ?? res.questions?.length ?? 0);
      return { openCount: Number(count) };
    },
    enabled:
      !isRestoringLiveSession &&
      (effectiveRole === 'teacher' || effectiveRole === 'admin') &&
      (Boolean(user) || isDemoMode),
    staleTime: 45_000,
    refetchIntervalInBackground: false,
    retry: (failureCount, err) => {
      const s = (err as { status?: number })?.status;
      if (s === 401 || s === 403) return false;
      return failureCount < 1;
    },
  });

  const adminOrdersQuery = useQuery<KtnOrder[]>({
    queryKey: ['ktn-admin-orders', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return [];
      return ktnApi.getOrders();
    },
    enabled:
      !isRestoringLiveSession &&
      effectiveRole === 'admin' &&
      user?.adminTier !== 'ops' &&
      (Boolean(user) || isDemoMode),
    staleTime: 15000,
    refetchIntervalInBackground: false,
  });

  const adminBlogBadgeQuery = useQuery<{ pendingReview: number }>({
    queryKey: ['ktn-admin-blog-badge', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return { pendingReview: 1 };
      const res = await ktnApi.listBlogPosts();
      return { pendingReview: Number(res?.counts?.pending_review || 0) };
    },
    enabled:
      !isRestoringLiveSession &&
      effectiveRole === 'admin' &&
      (Boolean(user) || isDemoMode),
    staleTime: 20000,
    refetchIntervalInBackground: false,
  });

  const adminConsultationsBadgeQuery = useQuery<{ waitingCount: number }>({
    queryKey: ['ktn-admin-consultations-alerts', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return { waitingCount: 2 };
      if (typeof ktnApi?.getConsultationAlerts !== 'function') return { waitingCount: 0 };
      const res = await ktnApi.getConsultationAlerts();
      const waiting = Number(res?.waitingCount || 0);
      const unread = Number(res?.unreadCount || 0);
      return { waitingCount: waiting > 0 ? waiting : unread };
    },
    enabled:
      !isRestoringLiveSession &&
      effectiveRole === 'admin' &&
      (Boolean(user) || isDemoMode),
    staleTime: 30000,
    retry: false,
    refetchIntervalInBackground: false,
  });

  const notificationsList = notificationsQuery.data?.notifications || [];
  const unreadNotifications =
    !isDemoMode && notificationsSummaryQuery.data
      ? Number(notificationsSummaryQuery.data.unreadCount || 0)
      : notificationsList.filter((n) => !n.read).length;
  const recentNotifications = notificationsList.slice(0, 5);

  // Register Service Worker (/sw.js), auto-sync existing PushSubscription, and handle deep-links
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !navigator.serviceWorker) return;
    let cancelled = false;
    let lastSyncTs = 0;

    const clearStalePushFlag = () => {
      setPushFlagEnabled(false);
      try {
        localStorage.removeItem('ktn_push_enabled_v2');
        window.dispatchEvent(
          new CustomEvent('ktn:push-subscription-synced', {
            detail: { enabled: false },
          })
        );
      } catch {
        // ignore
      }
    };

    const onExternalPushSync = (evt: Event) => {
      const detail = (evt as CustomEvent<{ enabled?: boolean }>)?.detail;
      if (!cancelled && typeof detail?.enabled === 'boolean') {
        setPushFlagEnabled(detail.enabled);
      }
    };
    window.addEventListener('ktn:push-subscription-synced', onExternalPushSync);

    const syncPushSubscriptionForSession = async (force = false) => {
      if (cancelled || isDemoMode || !user?.email || user.role === 'writer') return;
      try {
        if (!('PushManager' in window)) {
          clearStalePushFlag();
          return;
        }
        if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
          clearStalePushFlag();
          return;
        }
        const now = Date.now();
        if (!force && now - lastSyncTs < 15000) return;
        lastSyncTs = now;
        await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        const readyReg = await navigator.serviceWorker.ready;
        if (cancelled) return;
        if (!readyReg?.pushManager) {
          clearStalePushFlag();
          return;
        }

        let vapidPublicKey = DEFAULT_VAPID_PUBLIC_KEY;
        try {
          const keyRes = await ktnApi.getVapidPublicKey();
          if (keyRes.publicKey && keyRes.publicKey.length >= 40) {
            vapidPublicKey = keyRes.publicKey;
          }
        } catch {
          // fallback to default VAPID public key
        }
        const appServerKey = urlBase64ToUint8Array(vapidPublicKey);

        let sub = await readyReg.pushManager.getSubscription();
        let subJson = sub ? sub.toJSON() : null;
        let previousEndpoint = '';
        const isFakeOrCorrupt =
          subJson &&
          (!subJson.endpoint ||
            subJson.endpoint.includes('push.khongtunhi.com/v2/') ||
            !subJson.keys?.p256dh ||
            !subJson.keys?.auth ||
            subJson.keys.p256dh === 'ktn-mobile-web-p256dh');
        const isVapidKeyMismatch = sub ? !hasMatchingApplicationServerKey(sub, appServerKey) : false;

        if (sub && (isFakeOrCorrupt || isVapidKeyMismatch)) {
          if (isVapidKeyMismatch && subJson?.endpoint) {
            previousEndpoint = String(subJson.endpoint).trim();
          }
          try {
            await sub.unsubscribe();
          } catch {
            // ignore
          }
          sub = null;
          subJson = null;
        }

        if (!sub && 'Notification' in window && Notification.permission === 'granted') {
          sub = await readyReg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey as unknown as BufferSource,
          });
          subJson = sub ? sub.toJSON() : null;
        }

        const endpoint = String(subJson?.endpoint || '').trim();
        const p256dh = String(subJson?.keys?.p256dh || '').trim();
        const auth = String(subJson?.keys?.auth || '').trim();
        if (cancelled) return;
        if (!endpoint || !p256dh || !auth) {
          clearStalePushFlag();
          return;
        }

        const saveRes = await ktnApi.subscribePush(
          {
            endpoint,
            expirationTime: subJson?.expirationTime ?? null,
            keys: { p256dh, auth },
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'ktn-web-v2',
          },
          previousEndpoint || undefined
        );
        if (saveRes.ok) {
          setPushFlagEnabled(true);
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
        } else {
          console.warn('[KTN-PUSH] Đồng bộ PushSubscription chưa được máy chủ xác nhận.');
        }
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        if (
          errName === 'NotAllowedError' ||
          (typeof Notification !== 'undefined' && Notification.permission !== 'granted')
        ) {
          clearStalePushFlag();
        }
        console.warn('[KTN-PUSH] Lỗi tự động đồng bộ PushSubscription:', err);
      }
    };

    try {
      void Promise.resolve(navigator.serviceWorker.register('/sw.js', { scope: '/' })).catch(() => null);
    } catch {
      // ignore synchronous NotSupportedError in restricted WebViews
    }
    void syncPushSubscriptionForSession(true).catch(() => null);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void syncPushSubscriptionForSession(false).catch(() => null);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onSwMessage = (event: MessageEvent) => {
      const payload = event.data || {};
      if (payload.type === 'KTN_NOTIFICATION_CLICKED') {
        const clickedType = String(payload.data?.type || payload.data?.eventType || '').trim();
        if (isLifecycleOrAccessNotifType(clickedType)) {
          queryClient.invalidateQueries({ queryKey: ['ktn-student-me'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
          queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-courses-catalog'] });
          if (user?.role === 'student' && !isDemoMode && isStudentPermissionRefreshNotifType(clickedType)) {
            void useAuthStore.getState().refreshPermissions?.().catch(() => null);
          }
        }
        const rawUrl = String(
          payload.data?.url || payload.data?.action_url || payload.data?.actionUrl || ''
        );
        const target = resolveNotificationLink(
          {
            ...(payload.data || {}),
            actionUrl: rawUrl || payload.data?.actionUrl,
          },
          user?.role
        );
        if (/^https:\/\//i.test(target)) {
          window.open(target, '_blank', 'noopener,noreferrer');
        } else {
          navigate(target);
        }
      } else if (
        (payload.type === 'KTN_PUSH_SUBSCRIPTION_CHANGED' ||
          payload.type === 'KTN_PUSH_SYNC_FAILED') &&
        payload.subscription
      ) {
        if (!isDemoMode && user?.email && user.role !== 'writer') {
          ktnApi
            .subscribePush(payload.subscription, payload.previousEndpoint)
            .then((res) => {
              if (res.ok) {
                try {
                  localStorage.setItem('ktn_push_enabled_v2', '1');
                  window.dispatchEvent(
                    new CustomEvent('ktn:push-subscription-synced', {
                      detail: { enabled: true, endpoint: res.endpoint },
                    })
                  );
                } catch {
                  // ignore
                }
              } else {
                console.warn('[KTN-PUSH] SW retry subscribePush không nhận được ok: true');
              }
            })
            .catch((err) => {
              console.warn('[KTN-PUSH] SW retry subscribePush thất bại:', err);
            });
        }
      } else if (payload.type === 'KTN_PUSH_RECEIVED') {
        const swPushEventId = String(
          payload.eventId || payload.data?.eventId || payload.data?.id || ''
        ).trim();
        if (swPushEventId) {
          const nowMs = Date.now();
          for (const [eid, ts] of recentSwPushIdsRef.current.entries()) {
            if (nowMs - ts > 45_000) recentSwPushIdsRef.current.delete(eid);
          }
          recentSwPushIdsRef.current.set(swPushEventId, nowMs);
        }
        try {
          window.dispatchEvent(new CustomEvent('ktn:push-received', { detail: payload }));
        } catch {
          // ignore
        }
        const pushType = String(
          payload.data?.type || payload.data?.eventType || payload.eventType || ''
        )
          .trim()
          .toLowerCase();
        if (user?.role === 'advisor' || user?.role === 'admin') {
          queryClient.invalidateQueries({ queryKey: ['ktn-consultation-inbox'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-consultation-alerts'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-consultation-thread'] });
        }
        if (user?.role !== 'advisor' && user?.role !== 'writer') {
          bustNextSummaryRef.current = true;
          queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-notifications-summary'] });
          queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
          queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-homeworks'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-student-calendar-sessions'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
        }
        if (pushType === 'forum_question' || pushType === 'forum_answer') {
          queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-summary'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-list'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
        }
        if (
          pushType === 'order_pending' ||
          pushType === 'order_approved' ||
          pushType === 'consultation_order' ||
          pushType === 'course_request_pending' ||
          pushType === 'course_request_reviewed' ||
          pushType.includes('tuition') ||
          pushType.includes('payment')
        ) {
          queryClient.invalidateQueries({ queryKey: ['ktn-admin-orders'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-student-my-tuition'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
        }
        if (pushType === 'course_request_pending' || pushType === 'course_request_reviewed') {
          queryClient.invalidateQueries({ queryKey: ['ktn-admin-course-grant-requests'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-course-grant-requests'] });
        }
        if (isLifecycleOrAccessNotifType(pushType)) {
          queryClient.invalidateQueries({ queryKey: ['ktn-student-me'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-courses-catalog'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
          if (user?.role === 'student' && !isDemoMode) {
            void useAuthStore.getState().refreshPermissions?.().catch(() => null);
          }
        }
      }
    };
    try {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    } catch {
      // ignore restricted WebView serviceWorker listener error
    }
    return () => {
      cancelled = true;
      window.removeEventListener('ktn:push-subscription-synced', onExternalPushSync);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      try {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      } catch {
        // ignore
      }
    };
  }, [navigate, isDemoMode, user?.email, user?.role, queryClient]);

  // Alert user via in-app toast only when genuinely new notifications arrive in foreground (no default startup/demo banner)
  useEffect(() => {
    const activeEmail = user?.email || '';
    if (isIsolatedRole || isDemoMode || !activeEmail || notificationsList.length === 0) return;

    if (initializedNotifsForUserRef.current !== activeEmail) {
      initializedNotifsForUserRef.current = activeEmail;
      seenNotifIdsRef.current = new Set(notificationsList.map((n) => n.id));
      return;
    }

    const newlyArrivedUnread = notificationsList.filter(
      (n) => !seenNotifIdsRef.current.has(n.id) && !n.read
    );
    for (const n of notificationsList) {
      seenNotifIdsRef.current.add(n.id);
    }

    const nowMs = Date.now();
    const eligibleToastNotifs = newlyArrivedUnread.filter((n) => {
      const candidateIds = [n.id, n.eventId]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      const alreadyShownBySw = candidateIds.some((eid) => {
        const pushedAt = recentSwPushIdsRef.current.get(eid);
        return typeof pushedAt === 'number' && nowMs - pushedAt <= 45_000;
      });
      if (alreadyShownBySw) return false;
      if (
        isChatRoomCurrentlyOpen(
          n,
          locationRef.current.pathname,
          locationRef.current.search
        )
      ) {
        return false;
      }
      return true;
    });

    if (eligibleToastNotifs.length > 0) {
      const topNotif = translateNotificationItem(eligibleToastNotifs[0], lang);
      const cleanTopBody = String(topNotif.body || '').replace(
        /\[(?:Đã (?:gửi|đính kèm) (?:ảnh|hình ảnh)(?::\s*[^\r\n]*)?|Ảnh đính kèm|Attached image(?::\s*[^\r\n]*)?)\]/gi,
        tr('📷 Hình ảnh', '📷 Image')
      );
      addToast({
        title: formatInAppToastTitle(topNotif.title || ''),
        description: cleanTopBody,
        variant: 'default',
      });
    }
  }, [isIsolatedRole, notificationsList, user?.email, isDemoMode, addToast, lang, tr]);

  const pendingGradingCount = Number(teacherHomeworksQuery.data || 0);

  const openForumBadgeCount = teacherForumSummaryQuery.data?.openCount || 0;

  const pendingOrdersCount = useMemo(
    () =>
      (adminOrdersQuery.data || []).filter((o) => o.approval_status === 'pending').length,
    [adminOrdersQuery.data]
  );

  const pendingBlogCount = adminBlogBadgeQuery.data?.pendingReview || 0;
  const waitingConsultationsCount = adminConsultationsBadgeQuery.data?.waitingCount || 0;

  const navBadges = useMemo<Partial<Record<NavBadgeKey, number>>>(
    () => ({
      chat: totalUnreadChat,
      notifications: unreadNotifications,
      grading: pendingGradingCount,
      forum: openForumBadgeCount,
      orders: pendingOrdersCount,
      blog: pendingBlogCount,
      consultations: waitingConsultationsCount,
    }),
    [totalUnreadChat, unreadNotifications, pendingGradingCount, openForumBadgeCount, pendingOrdersCount, pendingBlogCount, waitingConsultationsCount]
  );

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      if (isDemoMode) return { markedCount: 0 };
      const unreadIds = notificationsList.filter((n) => !n.read).map((n) => n.id);
      if (unreadIds.length === 0) return { markedCount: 0 };
      return ktnApi.markNotificationsRead(unreadIds);
    },
    onMutate: () => {
      const summaryKey = ['ktn-notifications-summary', user?.email, isDemoMode];
      const listKey = ['ktn-notifications', user?.email, isDemoMode];
      const prevSummary = queryClient.getQueryData<{
        unreadCount: number;
        totalCount: number;
        latestAt?: string | null;
      }>(summaryKey);
      const prevList = queryClient.getQueryData<{
        notifications: KtnNotification[];
        readIds: string[];
      }>(listKey);
      const loadedUnreadCount = (prevList?.notifications || []).filter((n) => !n.read).length;
      if (loadedUnreadCount > 0) {
        queryClient.setQueryData<{ unreadCount: number; totalCount: number; latestAt?: string | null }>(
          summaryKey,
          (old) =>
            old
              ? { ...old, unreadCount: Math.max(0, Number(old.unreadCount || 0) - loadedUnreadCount) }
              : old
        );
        queryClient.setQueryData<{ notifications: KtnNotification[]; readIds: string[] }>(
          listKey,
          (old) =>
            old
              ? {
                  ...old,
                  notifications: old.notifications.map((n) => ({ ...n, read: true })),
                  readIds: Array.from(
                    new Set([...(old.readIds || []), ...old.notifications.map((n) => n.id)])
                  ),
                }
              : old
        );
      }
      return { prevSummary, prevList, summaryKey, listKey };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prevSummary !== undefined) {
        queryClient.setQueryData(ctx.summaryKey, ctx.prevSummary);
      }
      if (ctx?.prevList !== undefined) {
        queryClient.setQueryData(ctx.listKey, ctx.prevList);
      }
      addToast({
        title: tr('Chưa lưu trạng thái đã đọc', 'Could not mark notifications read'),
        description: tr('Vui lòng kiểm tra mạng và thử lại.', 'Please check your connection and try again.'),
        variant: 'error',
      });
    },
    onSuccess: () => {
      bustNextSummaryRef.current = true;
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications-summary'] });
    },
  });

  const markSingleReadMutation = useMutation({
    mutationFn: async (notifId: string) => {
      if (isDemoMode) return { markedCount: 1 };
      return ktnApi.markNotificationsRead([notifId]);
    },
    onMutate: (notifId: string) => {
      const summaryKey = ['ktn-notifications-summary', user?.email, isDemoMode];
      const listKey = ['ktn-notifications', user?.email, isDemoMode];
      const prevSummary = queryClient.getQueryData<{
        unreadCount: number;
        totalCount: number;
        latestAt?: string | null;
      }>(summaryKey);
      const prevList = queryClient.getQueryData<{
        notifications: KtnNotification[];
        readIds: string[];
      }>(listKey);
      let wasUnread = true;
      queryClient.setQueryData<{ notifications: KtnNotification[]; readIds: string[] }>(
        listKey,
        (old) => {
          if (!old) return old;
          const target = old.notifications.find((n) => n.id === notifId);
          if (target) wasUnread = !target.read;
          return {
            ...old,
            notifications: old.notifications.map((n) => (n.id === notifId ? { ...n, read: true } : n)),
            readIds: old.readIds.includes(notifId) ? old.readIds : [...old.readIds, notifId],
          };
        }
      );
      if (wasUnread) {
        queryClient.setQueryData<{ unreadCount: number; totalCount: number; latestAt?: string | null }>(
          summaryKey,
          (old) =>
            old
              ? { ...old, unreadCount: Math.max(0, Number(old.unreadCount || 0) - 1) }
              : old
        );
      }
      return { prevSummary, prevList, summaryKey, listKey };
    },
    onError: (_err, _notifId, ctx) => {
      if (ctx?.prevSummary !== undefined) {
        queryClient.setQueryData(ctx.summaryKey, ctx.prevSummary);
      }
      if (ctx?.prevList !== undefined) {
        queryClient.setQueryData(ctx.listKey, ctx.prevList);
      }
    },
    onSuccess: () => {
      bustNextSummaryRef.current = true;
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications-summary'] });
    },
  });

  const handleLogout = async () => {
    setDemoMode(false);
    resetSessionUiState();
    prevSummarySigRef.current = '';
    queryClient.clear();
    try {
      sessionStorage.removeItem('ktn_post_login_redirect');
      localStorage.removeItem('ktn_push_enabled_v2');
    } catch {
      // ignore
    }
    const logoutPromise = logout();
    navigate('/login', { replace: true });
    await logoutPromise;
    if (!useAuthStore.getState().user) {
      queryClient.clear();
      resetSessionUiState();
      try {
        sessionStorage.removeItem('ktn_post_login_redirect');
        localStorage.removeItem('ktn_push_enabled_v2');
      } catch {
        // ignore
      }
      navigate('/login', { replace: true });
    }
  };

  const headerInfo = isRestoringLiveSession
    ? {
        title: tr('Khổng Tử Nhí', 'Khong Tu Nhi'),
        subtitle: tr('Đang tải...', 'Loading...'),
      }
    : resolveHeaderTitle(location.pathname, effectiveRole, user, lang, location.search);
  const isChatRoute =
    location.pathname === '/chat' || location.pathname.startsWith('/chat/');
  const isFlashcardsRoute =
    location.pathname === '/flashcards' || location.pathname.startsWith('/flashcards/');
  const isRadicalsRoute =
    location.pathname === '/radicals' || location.pathname.startsWith('/radicals/');
  const gamesPath = location.pathname.toLowerCase();
  const isGamesRoute =
    gamesPath === '/games' || gamesPath.startsWith('/games/');
  const isLearningRoute =
    location.pathname === '/learning' || location.pathname.startsWith('/learning/');
  const introUserKey = getStudentIntroStorageKey(user);
  const storedIntroStatus = useMemo(() => loadStudentIntroStatus(user), [user]);
  const completedLessons = useUiStore((s) => s.completedLessons);
  const hasAcknowledgedIntro = Boolean(
    introAckByUserKey[introUserKey] ||
      storedIntroStatus.acknowledged ||
      (!isDemoMode && completedLessons['SYSTEM_INTRO_ACK:1'])
  );
  const introMandatoryOpen =
    !isRestoringLiveSession &&
    Boolean(user) &&
    effectiveRole === 'student' &&
    !isRadicalsRoute &&
    !hasAcknowledgedIntro;
  const studentIntroModalOpen =
    !isRestoringLiveSession &&
    Boolean(user) &&
    effectiveRole === 'student' &&
    (introMandatoryOpen || studentIntroRewatchOpen);

  const syncIntroAckToServer = () => {
    if (!isDemoMode && user?.role === 'student' && user?.email) {
      useUiStore.getState().toggleLessonCompleted('SYSTEM_INTRO_ACK', 1, true);
      void ktnApi
        .saveLearningProgress({
          lessonKey: 'SYSTEM_INTRO_ACK-L1',
          courseId: 'SYSTEM_INTRO_ACK',
          lessonNum: 1,
          completed: true,
        })
        .catch(() => null);
    }
  };

  const handleAcknowledgeIntro = (preferredVariant: StudentIntroVariant) => {
    saveStudentIntroAcknowledged(user, preferredVariant);
    setIntroAckByUserKey((prev) => ({ ...prev, [introUserKey]: true }));
    syncIntroAckToServer();
    setStudentIntroRewatchOpen(false);
  };

  const handleGoToNotificationsFromIntro = (preferredVariant: StudentIntroVariant) => {
    saveStudentIntroAcknowledged(user, preferredVariant);
    setIntroAckByUserKey((prev) => ({ ...prev, [introUserKey]: true }));
    syncIntroAckToServer();
    setStudentIntroRewatchOpen(false);
    navigate('/notifications');
  };

  const showMobileAutoInstallBanner =
    !isRestoringLiveSession &&
    !isPwaInstalled &&
    !installBannerDismissed &&
    !pwaGuideOpen &&
    !isChatRoute &&
    !isFlashcardsRoute &&
    !isRadicalsRoute &&
    !isLearningRoute &&
    !isGamesRoute &&
    (mobileInstallEnv.isAndroid || mobileInstallEnv.isIOS);

  useEffect(() => {
    if (!changePwdModalOpen || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChangePwdModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [changePwdModalOpen]);

  return (
    <div
      className={`flex flex-col bg-[#FAF8F5] text-stone-900 ${
        isChatRoute ? 'h-[100dvh] max-h-[100dvh] overflow-hidden' : 'min-h-screen overflow-x-clip'
      }`}
    >
      <DemoControlBar />

      <div className={`flex flex-1 ${isChatRoute ? 'min-h-0 overflow-hidden' : ''}`}>
        {/* Role-Specific Desktop Navigation (hidden while restoring unverified live session or in Focus Classroom) */}
        {!isRestoringLiveSession && !isLearningRoute && (
          <RoleDesktopNavigation
            role={effectiveRole}
            user={user}
            isDemoMode={isDemoMode}
            badges={navBadges}
            onLogout={handleLogout}
          />
        )}

        {/* Main Content Area */}
        <div
          className={`flex min-w-0 flex-1 flex-col ${
            isChatRoute ? 'min-h-0 overflow-hidden' : ''
          }`}
        >
          {/* Compact Top App Bar (hidden on Radicals studio and Learning Focus Classroom so only its single-row header shows) */}
          {!isRadicalsRoute && !isLearningRoute && (
            <header
              data-testid="compact-top-header"
              className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-stone-200 bg-white/95 px-3 backdrop-blur-md sm:h-[52px] sm:px-5"
            >
            <button
              type="button"
              data-testid="header-home-btn"
              onClick={() => navigate('/')}
              className="flex min-w-0 items-center gap-2 text-left transition-opacity hover:opacity-85 active:opacity-75"
              title={tr('Trang chủ', 'Home')}
              aria-label={tr('Trang chủ', 'Home')}
            >
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-800 font-display text-[11px] font-extrabold text-amber-300 shadow-2xs sm:h-8 sm:w-8 sm:text-xs lg:hidden">
                KTN
              </span>

              <div className="min-w-0">
                <h1
                  data-testid="header-page-title"
                  className="truncate font-display text-[13px] font-bold leading-tight text-stone-900 sm:text-base"
                >
                  {headerInfo.title}
                </h1>
                {headerInfo.subtitle && (
                  <p className="truncate text-[11px] font-medium leading-tight text-stone-500">
                    {headerInfo.subtitle}
                  </p>
                )}
              </div>
            </button>

            {/* Right Header Controls: Minimal Icon Toolbar */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              {!isPwaInstalled && (
                <button
                  type="button"
                  data-testid="header-pwa-install-btn"
                  disabled={isPwaInstalling}
                  onClick={() => {
                    setInstallTab('desktop');
                    setPwaGuideOpen(true);
                  }}
                  title={tr('Cài ứng dụng Khổng Tử Nhí', 'Install Khổng Tử Nhí')}
                  aria-label={tr('Cài Khổng Tử Nhí', 'Install Khổng Tử Nhí')}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-red-800 transition-colors hover:border-red-200 hover:bg-red-50 disabled:opacity-50 sm:h-9 sm:w-9"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span className="sr-only">{tr('Cài Khổng Tử Nhí', 'Install Khổng Tử Nhí')}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="header-lang-toggle"
                onClick={toggleLang}
                title={tr('Chuyển ngôn ngữ (Tiếng Việt / English)', 'Switch language (Vietnamese / English)')}
                aria-label={tr('Chuyển ngôn ngữ', 'Switch language')}
                className="inline-flex h-8 shrink-0 items-center rounded-xl border border-stone-200 bg-stone-50 p-0.5 text-[9.5px] font-extrabold shadow-2xs transition-colors hover:border-amber-300 sm:h-9 sm:text-[11px]"
              >
                <span
                  className={
                    lang === 'vi'
                      ? 'rounded-lg bg-red-800 px-1 py-0.5 text-white sm:px-1.5'
                      : 'px-1 py-0.5 text-stone-500 sm:px-1.5'
                  }
                >
                  VI
                </span>
                <span
                  className={
                    lang === 'en'
                      ? 'rounded-lg bg-red-800 px-1 py-0.5 text-white sm:px-1.5'
                      : 'px-1 py-0.5 text-stone-500 sm:px-1.5'
                  }
                >
                  EN
                </span>
              </button>

              {/* Notification Bell & Dropdown (hidden for consultation-only advisor & writer roles, and hidden on student mobile where bottom nav has Alerts) */}
              {!isIsolatedRole && (
              <div className={`relative ${effectiveRole === 'student' ? 'hidden lg:block' : ''}`}>
                <button
                  ref={bellButtonRef}
                  type="button"
                  data-testid="header-notification-bell"
                  aria-label={tr('Thông báo', 'Notifications')}
                  aria-expanded={notifDropdownOpen}
                  aria-haspopup="dialog"
                  aria-controls="header-notification-dropdown"
                  onClick={() => {
                    const next = !notifDropdownOpen;
                    setNotifDropdownOpen(next);
                    if (next && !isDemoMode) {
                      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
                    }
                  }}
                  className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                    notifDropdownOpen
                      ? 'border-red-300 bg-red-50 text-red-800'
                      : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotifications > 0 && (
                    <span
                      data-testid="header-notification-badge"
                      className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white"
                    >
                      {unreadNotifications}
                    </span>
                  )}
                </button>

                {notifDropdownOpen &&
                  (() => {
                    const dropdownEl = (
                      <div
                        id="header-notification-dropdown"
                        ref={notifDropdownRef}
                        role="dialog"
                        aria-label={tr('Thông báo gần đây', 'Recent notifications')}
                        data-testid="header-notification-dropdown"
                        style={
                          notifDropdownPos
                            ? { top: `${notifDropdownPos.top}px`, right: `${notifDropdownPos.right}px` }
                            : undefined
                        }
                        className={
                          notifDropdownPos
                            ? 'fixed z-[60] w-96 max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl'
                            : 'fixed left-3 right-3 top-[52px] z-[60] max-w-md overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl'
                        }
                      >
                    <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50 px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-xs font-bold text-stone-900">
                          {tr('Thông báo', 'Latest notifications')}
                        </span>
                        {unreadNotifications > 0 && (
                          <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {tr(`${unreadNotifications} mới`, `${unreadNotifications} new`)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        data-testid="header-notif-mark-all-read-btn"
                        disabled={unreadNotifications === 0 || markAllReadMutation.isPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (unreadNotifications > 0) {
                            markAllReadMutation.mutate();
                          }
                        }}
                        title={tr('Đánh dấu đã đọc hết', 'Mark all as read')}
                        aria-label={tr('Đánh dấu đã đọc hết', 'Mark all as read')}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-red-800 transition-colors hover:bg-red-50 disabled:cursor-default disabled:text-stone-400 disabled:hover:bg-transparent"
                      >
                        <CheckCheck className="h-4 w-4" />
                        <span className="sr-only">{tr('Đã đọc hết', 'Mark all as read')}</span>
                      </button>
                    </div>

                    {!isDemoMode &&
                      typeof window !== 'undefined' &&
                      !Boolean((window as unknown as { __KTN_DESKTOP_APP__?: boolean }).__KTN_DESKTOP_APP__) &&
                      (typeof Notification === 'undefined' ||
                        Notification.permission !== 'granted' ||
                        !pushFlagEnabled ||
                        localStorage.getItem('ktn_push_enabled_v2') !== '1') && (
                        <div
                          data-testid="header-notif-enable-push-cta"
                          className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/90 px-3.5 py-2 text-[11px]"
                        >
                          <span className="font-semibold text-amber-950">
                            {tr('Chưa bật thông báo', 'Alerts are off')}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setNotifDropdownOpen(false);
                              navigate('/notifications');
                            }}
                            className="shrink-0 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
                          >
                            {tr('Bật ngay →', 'Enable →')}
                          </button>
                        </div>
                      )}

                    <div
                      data-testid="header-notif-scroll-list"
                      className="max-h-[min(60vh,20rem)] divide-y divide-stone-100 overflow-y-auto overscroll-contain"
                    >
                      {recentNotifications.length === 0 ? (
                        <p className="p-5 text-center text-xs text-stone-500">
                          {tr('Chưa có thông báo mới.', 'No new notifications.')}
                        </p>
                      ) : (
                        recentNotifications.map((rawNotif) => {
                          const n = translateNotificationItem(rawNotif, lang);
                          return (
                          <button
                            key={n.id}
                            type="button"
                            data-testid={`header-notif-item-${n.id}`}
                            onClick={() => {
                              if (!n.read) {
                                markSingleReadMutation.mutate(n.id);
                              }
                              const clickedNotifType =
                                n.type || (rawNotif as { eventType?: string }).eventType;
                              if (isLifecycleOrAccessNotifType(clickedNotifType)) {
                                queryClient.invalidateQueries({ queryKey: ['ktn-student-me'] });
                                queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
                                queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
                                queryClient.invalidateQueries({ queryKey: ['ktn-courses-catalog'] });
                                if (
                                  user?.role === 'student' &&
                                  !isDemoMode &&
                                  isStudentPermissionRefreshNotifType(clickedNotifType)
                                ) {
                                  void useAuthStore.getState().refreshPermissions?.().catch(() => null);
                                }
                              }
                              setNotifDropdownOpen(false);
                              const target = resolveNotificationLink(rawNotif, user?.role);
                              if (/^https:\/\//i.test(target)) {
                                window.open(target, '_blank', 'noopener,noreferrer');
                              } else {
                                navigate(target);
                              }
                            }}
                            className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors ${
                              !n.read ? 'bg-red-50/50 hover:bg-red-50' : 'hover:bg-stone-50'
                            }`}
                          >
                            <span
                              data-testid={`header-notif-dot-${n.id}`}
                              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                !n.read ? 'bg-red-600' : 'bg-stone-300'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-xs font-bold text-stone-900">
                                  {n.title}
                                </p>
                                <span className="shrink-0 text-[10px] font-medium text-stone-400">
                                  {formatRelativeTime(n.createdAt)}
                                </span>
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-stone-600">
                                {n.body}
                              </p>
                              <div className="mt-1 flex items-center justify-between">
                                <span
                                  className={`text-[10px] font-semibold ${
                                    !n.read ? 'text-red-700' : 'text-stone-400'
                                  }`}
                                >
                                  {!n.read ? tr('Chưa đọc', 'Unread') : tr('Đã đọc', 'Read')}
                                </span>
                                {n.actionLabel && (
                                  <span className="text-[10px] font-bold text-red-800">
                                    {n.actionLabel} →
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                          );
                        })
                      )}
                    </div>

                    <div className="border-t border-stone-100 bg-stone-50 p-1.5 text-center">
                      <button
                        type="button"
                        data-testid="header-notif-view-all-btn"
                        onClick={() => {
                          setNotifDropdownOpen(false);
                          navigate('/notifications');
                        }}
                        className="w-full rounded-xl py-1.5 text-xs font-bold text-red-800 hover:bg-red-50"
                      >
                        {tr('Xem tất cả →', 'View all notifications →')}
                      </button>
                    </div>
                  </div>
                    );
                    return typeof document !== 'undefined'
                      ? createPortal(dropdownEl, document.body)
                      : dropdownEl;
                  })()}
              </div>
              )}

              {(user || isDemoMode) ? (
                <>
                  {!isIsolatedRole && (
                    <button
                      type="button"
                      data-testid="header-profile-btn"
                      onClick={() => navigate('/profile')}
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors sm:h-9 sm:w-9 ${
                        effectiveRole === 'admin' ? 'lg:hidden ' : ''
                      }${
                        location.pathname.startsWith('/profile')
                          ? 'border-red-300 bg-red-50 text-red-900'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                      }`}
                      title={tr('Hồ sơ', 'Profile')}
                      aria-label={tr('Hồ sơ', 'Profile')}
                    >
                      <UserCircle className="h-4 w-4 text-red-800 shrink-0" />
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="open-change-password-modal-btn"
                    onClick={handleOpenChangePwdModal}
                    className={`h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 transition-colors hover:bg-stone-100 ${
                      isIsolatedRole
                        ? 'inline-flex'
                        : effectiveRole === 'admin'
                        ? 'hidden sm:inline-flex lg:hidden'
                        : 'hidden sm:inline-flex'
                    }`}
                    title={tr('Đổi mật khẩu', 'Change password')}
                    aria-label={tr('Đổi mật khẩu', 'Change password')}
                  >
                    <KeyRound className="h-3.5 w-3.5 text-red-800" />
                  </button>
                  <button
                    type="button"
                    data-testid="logout-btn"
                    onClick={handleLogout}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-600 transition-colors hover:bg-red-50 hover:text-red-800 sm:h-9 sm:w-9"
                    title={tr('Đăng xuất', 'Sign out')}
                    aria-label={tr('Đăng xuất', 'Sign out')}
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </>
              ) : isRestoringLiveSession ? null : (
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="inline-flex h-9 items-center gap-1 rounded-xl bg-red-800 px-3 text-xs font-bold text-white"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {tr('Đăng nhập', 'Sign in')}
                </button>
              )}
            </div>
            </header>
          )}

          {/* Main Page Outlet */}
          <main
            className={`mx-auto w-full flex-1 ${
              isLearningRoute
                ? 'max-w-[1600px] px-0 pt-0 pb-20 lg:pb-4'
                : isChatRoute
                ? 'max-w-[1440px] flex min-h-0 flex-col overflow-hidden px-2 pt-1.5 pb-[calc(3.75rem+env(safe-area-inset-bottom,0px))] sm:px-4 sm:pt-3 lg:pb-4'
                : isRadicalsRoute
                  ? 'max-w-[1440px] px-2.5 pt-1.5 pb-6 sm:px-4 sm:pt-3'
                  : isAdvisor
                    ? 'max-w-[1440px] px-3 py-2.5 pb-4 sm:px-4 sm:pt-4 lg:pb-6'
                    : showMobileAutoInstallBanner
                      ? 'max-w-[1440px] px-3 py-2.5 pb-[calc(10.5rem+env(safe-area-inset-bottom,0px))] sm:px-4 sm:pt-4 md:pb-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:pb-6'
                      : 'max-w-[1440px] px-3 py-2.5 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] sm:px-4 sm:pt-4 lg:pb-6'
            }`}
          >
            <RouteErrorBoundary key={location.pathname}>
              {!isRestoringLiveSession && effectiveRole === 'student' && (
                <SilentErrorBoundary scope="overlay">
                  <Suspense fallback={null}>
                    <StudentTuitionReminderOverlay suppressed={studentIntroModalOpen} />
                  </Suspense>
                </SilentErrorBoundary>
              )}
              <Outlet />
            </RouteErrorBoundary>
          </main>

          {/* Purposeful Role-Based Mobile Bottom Navigation (hidden for single-view advisor or focus Radicals studio) */}
          {!isRestoringLiveSession && !isAdvisor && !isRadicalsRoute && (
            <RoleBottomNavigation role={effectiveRole} adminTier={user?.adminTier} badges={navBadges} />
          )}

          {/* Auto-Install Mobile Banner (Android 1-tap / iPhone guide / In-App Browser warning) */}
          {showMobileAutoInstallBanner && (
              <div
                data-testid="mobile-auto-install-banner"
                className={`fixed inset-x-3 z-40 flex items-center gap-2.5 rounded-2xl border border-red-200 bg-white/95 p-3 shadow-lg backdrop-blur-md md:hidden ${
                  isAdvisor ? 'bottom-3' : 'bottom-[72px]'
                }`}
              >
                <img
                  src="/icons/icon-192.png"
                  alt={tr('Khổng Tử Nhí', 'Little Kongzi Academy')}
                  className="h-10 w-10 shrink-0 rounded-xl border border-stone-200 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-stone-900">
                    {mobileInstallEnv.isInAppBrowser
                      ? tr('Mở bằng Chrome/Safari để cài app', 'Open in Chrome/Safari to install')
                      : tr('Cài Khổng Tử Nhí ra màn hình chính', 'Add Khổng Tử Nhí to Home Screen')}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-stone-600">
                    {mobileInstallEnv.isInAppBrowser
                      ? tr(
                          'Đang mở trong Zalo/Facebook — bấm ⋮ góc trên chọn Mở bằng Chrome/Safari để nhận thông báo.',
                          'Inside Zalo/Facebook — tap ⋮ at top right to open in Chrome/Safari for alerts.'
                        )
                      : mobileInstallEnv.isIOS
                        ? tr(
                            'Bấm Chia sẻ (↑) ở Safari → Thêm vào Màn hình chính để nhận thông báo.',
                            'Tap Share (↑) in Safari → Add to Home Screen for alerts.'
                          )
                        : isAdvisor
                          ? tr(
                              'Cài 1 chạm ra màn hình chính để nhận thông báo tin nhắn tư vấn mới.',
                              'Install in 1 tap to get instant consultation message alerts.'
                            )
                          : tr(
                              'Cài 1 chạm ra màn hình chính để nhận thông báo bài tập & tin nhắn.',
                              'Install in 1 tap to get homework & message alerts.'
                            )}
                  </p>
                </div>

                {!mobileInstallEnv.isInAppBrowser && (
                  <button
                    type="button"
                    data-testid="mobile-banner-install-btn"
                    disabled={isPwaInstalling}
                    onClick={() => {
                      if (mobileInstallEnv.isAndroid && canNativeInstall) {
                        void handleTriggerPwaInstall();
                        return;
                      }
                      setInstallTab(mobileInstallEnv.isIOS ? 'iphone' : 'android');
                      setPwaGuideOpen(true);
                    }}
                    className="shrink-0 rounded-xl bg-red-800 px-3 py-2 text-[11px] font-extrabold text-white shadow-2xs hover:bg-red-900 disabled:opacity-50"
                  >
                    {mobileInstallEnv.isIOS
                      ? tr('Xem cách cài', 'How to install')
                      : tr('Cài ngay', 'Install')}
                  </button>
                )}

                <button
                  type="button"
                  data-testid="mobile-banner-dismiss-btn"
                  aria-label={tr('Để sau', 'Dismiss')}
                  onClick={() => {
                    setInstallBannerDismissed(true);
                    try {
                      localStorage.setItem(
                        INSTALL_BANNER_DISMISS_KEY,
                        String(Date.now() + 3 * 24 * 60 * 60 * 1000)
                      );
                    } catch {
                      // ignore
                    }
                  }}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

          {/* Global Full-Screen Image Lightbox Portal */}
          {activeLightboxAttachment && (
            <SilentErrorBoundary scope="overlay">
              <Suspense fallback={null}>
                <ChatImageLightbox />
              </Suspense>
            </SilentErrorBoundary>
          )}

          {/* Floating Web Consultation Chatbot (hidden on chat/flashcards/radicals/games/learning/admin so interactive controls stay unobstructed) */}
          {!isRestoringLiveSession &&
            effectiveRole === 'student' &&
            !isChatRoute &&
            !isFlashcardsRoute &&
            !isRadicalsRoute &&
            !isGamesRoute &&
            !location.pathname.startsWith('/learning') &&
            !location.pathname.startsWith('/admin') && (
              <SilentErrorBoundary scope="chatbot">
                <Suspense fallback={null}>
                  <WebChatbotWidget
                    mode="floating"
                    mobileRaised={showMobileAutoInstallBanner}
                  />
                </Suspense>
              </SilentErrorBoundary>
            )}

          {/* Change Password Modal */}
          {changePwdModalOpen && (
            <div
              data-testid="change-password-modal"
              role="dialog"
              aria-modal="true"
              aria-label={tr('Đổi mật khẩu', 'Change password')}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
            >
              <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-red-100 text-red-800">
                      <KeyRound className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="font-display text-sm font-bold text-stone-900">
                        {tr('Đổi mật khẩu tài khoản', 'Change account password')}
                      </h3>
                      <p className="text-[11px] text-stone-500">
                        {user?.code ? `${user.code} · ` : ''}
                        {user?.email || tr('Tài khoản đang đăng nhập', 'Signed-in account')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChangePwdModalOpen(false)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-200/60 hover:text-stone-700"
                    aria-label={tr('Đóng', 'Close')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <form onSubmit={handleSubmitChangePassword} className="space-y-3.5 p-4">
                  {pwdError && (
                    <div
                      data-testid="change-password-error"
                      className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
                    >
                      {pwdError}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-bold text-stone-700">
                      {tr('Mật khẩu hiện tại', 'Current password')}
                    </label>
                    <input
                      type="password"
                      data-testid="change-password-current-input"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder={
                        effectiveRole === 'advisor' || effectiveRole === 'writer' || effectiveRole === 'admin'
                          ? tr('Nhập mật khẩu hiện tại', 'Enter current password')
                          : tr(
                              'Nhập mật khẩu hiện tại (mặc định: 12345678)',
                              'Enter current password (default: 12345678)'
                            )
                      }
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-red-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-stone-700">
                      {tr('Mật khẩu mới', 'New password')}
                    </label>
                    <input
                      type="password"
                      data-testid="change-password-new-input"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={tr(
                        `Tối thiểu ${effectiveRole === 'admin' ? 8 : 6} ký tự`,
                        `At least ${effectiveRole === 'admin' ? 8 : 6} characters`
                      )}
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-red-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-stone-700">
                      {tr('Xác nhận mật khẩu mới', 'Confirm new password')}
                    </label>
                    <input
                      type="password"
                      data-testid="change-password-confirm-input"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={tr('Nhập lại mật khẩu mới', 'Re-enter new password')}
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-red-700 focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setChangePwdModalOpen(false)}
                      className="rounded-xl border border-stone-200 px-3.5 py-2 text-xs font-bold text-stone-600 hover:bg-stone-100"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="submit"
                      data-testid="change-password-submit-btn"
                      disabled={pwdSubmitting}
                      className="rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-red-900 disabled:opacity-50"
                    >
                      {pwdSubmitting
                        ? tr('Đang lưu...', 'Saving...')
                        : tr('Lưu mật khẩu mới', 'Save new password')}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
          {pwaGuideOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              aria-labelledby="pwa-install-modal-title"
              data-testid="pwa-install-guide-modal"
            >
              <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/icons/icon-192.png"
                      alt={tr('Khổng Tử Nhí', 'Little Kongzi Academy')}
                      className="h-10 w-10 rounded-xl border border-stone-200 object-cover"
                    />
                    <div>
                      <h3 id="pwa-install-modal-title" className="font-display text-base font-bold text-stone-900">
                        {tr('Cài đặt Khổng Tử Nhí', 'Install Khổng Tử Nhí')}
                      </h3>
                      <p className="text-xs text-stone-500">
                        {tr('Chọn thiết bị để cài đặt.', 'Choose your device to install.')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPwaGuideOpen(false)}
                    className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                    aria-label={tr('Đóng', 'Close')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div
                  role="tablist"
                  aria-label={tr('Chọn thiết bị cài đặt', 'Select installation device')}
                  className="mb-3 grid grid-cols-3 gap-1.5 rounded-xl bg-stone-100 p-1"
                >
                  {(
                    [
                      { id: 'desktop', label: tr('Máy tính', 'Desktop'), icon: '💻' },
                      { id: 'android', label: 'Android', icon: '🤖' },
                      { id: 'iphone', label: 'iPhone', icon: '🍎' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={installTab === tab.id}
                      data-testid={`install-tab-${tab.id}`}
                      onClick={() => setInstallTab(tab.id)}
                      className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
                        installTab === tab.id
                          ? 'bg-red-800 text-white shadow-2xs'
                          : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'
                      }`}
                    >
                      <span>{tab.icon}</span>
                      <span>{tab.label}</span>
                    </button>
                  ))}
                </div>

                {installTab === 'desktop' && (
                  <div className="space-y-3 text-xs text-stone-700" data-testid="install-panel-desktop">
                    {typeof window !== 'undefined' &&
                      Boolean((window as unknown as { __KTN_DESKTOP_APP__?: boolean }).__KTN_DESKTOP_APP__) && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-900">
                          {tr(
                            'Đang dùng ứng dụng Windows — bấm X cửa sổ app vẫn chạy ngầm ở góc đồng hồ.',
                            'Running Windows Desktop App — closing the window keeps notifications active in the tray.'
                          )}
                        </div>
                      )}

                    <a
                      href="https://khongtunhi.com/tai-app-windows"
                      download="KhongTuNhi-Setup-1.0.2.exe"
                      data-testid="download-windows-exe-btn"
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-800 px-4 py-3 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-red-900"
                    >
                      <Download className="h-4 w-4 shrink-0" />
                      <span>{tr('Tải cho Windows', 'Download for Windows')}</span>
                    </a>
                    <p className="text-center text-[11px] font-medium text-stone-500">
                      {tr(
                        'Bấm mở để cài ra màn hình chính · Tự chạy ngầm nhận thông báo',
                        'Open to install on Desktop · Runs in background for alerts'
                      )}
                    </p>

                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                      <p className="font-bold text-stone-900">
                        {tr('Cách cài trên Windows:', 'Windows Setup:')}
                      </p>
                      <ol className="mt-1 list-decimal space-y-1 pl-4 leading-relaxed text-stone-600">
                        <li>
                          {tr('Tải về rồi mở tệp vừa tải.', 'Download and open the installer above.')}
                        </li>
                        <li>
                          {tr(
                            'Nếu hiện SmartScreen: bấm More info → Run anyway.',
                            'If SmartScreen appears: click More info → Run anyway.'
                          )}
                        </li>
                        <li>
                          {tr('Đăng nhập 1 lần để nhận thông báo tự động.', 'Sign in once for automatic alerts.')}
                        </li>
                      </ol>
                    </div>

                    <div className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-[11px] text-stone-600">
                      <span className="font-bold text-stone-800">macOS: </span>
                      {tr('Safari → File → Add to Dock…', 'Safari → File → Add to Dock…')}
                    </div>

                    {canNativeInstall && (
                      <button
                        type="button"
                        onClick={() => void handleTriggerPwaInstall()}
                        disabled={isPwaInstalling}
                        className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-[11px] font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                      >
                        {tr('Cài nhanh trên trình duyệt', 'Quick install from browser')}
                      </button>
                    )}
                  </div>
                )}

                {installTab === 'android' && (
                  <div className="space-y-3 text-xs text-stone-700" data-testid="install-panel-android">
                    {canNativeInstall && (
                      <button
                        type="button"
                        data-testid="install-android-native-btn"
                        onClick={() => void handleTriggerPwaInstall()}
                        disabled={isPwaInstalling}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-800 px-4 py-3 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-red-900 disabled:opacity-50"
                      >
                        <Download className="h-4 w-4 shrink-0" />
                        <span>{tr('Cài ngay (1 chạm)', 'Install Now')}</span>
                      </button>
                    )}

                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                      <p className="font-bold text-stone-900">
                        {tr('Android (Google Chrome):', 'Android (Google Chrome):')}
                      </p>
                      <ol className="mt-1 list-decimal space-y-1 pl-4 leading-relaxed text-stone-600">
                        <li>{tr('Mở trang bằng Google Chrome.', 'Open in Google Chrome.')}</li>
                        <li>{tr('Bấm ⋮ góc phải → Cài đặt ứng dụng.', 'Tap ⋮ top-right → Install app.')}</li>
                        <li>{tr('Mở app ngoài màn hình chính → Bật thông báo.', 'Open from Home Screen → Enable alerts.')}</li>
                      </ol>
                    </div>
                  </div>
                )}

                {installTab === 'iphone' && (
                  <div className="space-y-3 text-xs text-stone-700" data-testid="install-panel-iphone">
                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                      <p className="font-bold text-stone-900">
                        {tr('iPhone / iPad (Safari):', 'iPhone / iPad (Safari):')}
                      </p>
                      <ol className="mt-1 list-decimal space-y-1 pl-4 leading-relaxed text-stone-600">
                        <li>{tr('Mở trang bằng Safari.', 'Open in Safari.')}</li>
                        <li>{tr('Bấm Chia sẻ (↑) → Thêm vào Màn hình chính.', 'Tap Share (↑) → Add to Home Screen.')}</li>
                        <li>{tr('Mở app ngoài màn hình chính → Bật thông báo.', 'Launch from Home Screen → Enable alerts.')}</li>
                      </ol>
                    </div>
                  </div>
                )}

                <div className="mt-4 flex justify-end gap-2">
                  {!isIsolatedRole && (
                    <button
                      type="button"
                      onClick={() => {
                        setPwaGuideOpen(false);
                        navigate('/notifications');
                      }}
                      className="rounded-xl border border-stone-200 px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
                    >
                      {tr('Mở cài đặt Thông báo', 'Open Notifications')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPwaGuideOpen(false)}
                    className="rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900"
                  >
                    {tr('Đóng', 'Close')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {studentIntroModalOpen && (
            <SilentErrorBoundary scope="overlay">
              <Suspense fallback={null}>
                <StudentIntroVideoModal
                  open={studentIntroModalOpen}
                  mandatory={introMandatoryOpen}
                  initialVariant={storedIntroStatus.preferredVariant}
                  onAcknowledge={handleAcknowledgeIntro}
                  onCloseRewatch={() => setStudentIntroRewatchOpen(false)}
                  onGoToNotifications={handleGoToNotificationsFromIntro}
                />
              </Suspense>
            </SilentErrorBoundary>
          )}
        </div>
      </div>
    </div>
  );
};

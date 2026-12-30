import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Inbox,
  AlertTriangle,
  BarChart3,
  Settings,
  RefreshCw,
  Bell,
  BellOff,
  BellRing,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { ktnApi } from '@/services/api/ktnApiClient';
import {
  enableBrowserWebPushSubscription,
  getActiveBrowserPushEndpoint,
} from '@/lib/webPushHelpers';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type {
  ConsultationAdvisor,
  ConsultationCatalogCourse,
  ConsultationChannel,
  ConsultationEvent,
  ConsultationFlag,
  ConsultationInboxItem,
  ConsultationMessage,
  ConsultationOutcome,
  ConsultationStaffAlertsResponse,
  ConsultationSupportCategory,
  ConsultationThread,
  ConsultationThreadOrderLink,
  ConsultationVerifiedCustomer,
  KtnCourse,
} from '@/types/ktn.types';
import { getSupportCategoryMeta } from './utils/consultationHelpers';
import { ConsultationInboxList } from './components/ConsultationInboxList';
import { ConsultationThreadPane } from './components/ConsultationThreadPane';
import { ConsultationFlagsSection } from './components/ConsultationFlagsSection';
import { ConsultationAnalyticsPanel } from './components/ConsultationAnalyticsPanel';
import { ConsultationSettingsPanel } from './components/ConsultationSettingsPanel';
import {
  CreateConsultationOrderModal,
  LinkStudentCodeModal,
} from './components/ConsultationActionModals';

type CrmSubTab = 'inbox' | 'flags' | 'analytics' | 'settings';

const DEMO_ADVISORS: ConsultationAdvisor[] = [
  { email: 'advisor1@khongtunhi.com', name: 'Tư vấn viên Minh Anh', active: true, role: 'advisor' },
  { email: 'quanly@khongtunhi.com', name: 'Ban Quản Lý KTN', active: true, role: 'manager' },
];

const DEMO_INBOX: ConsultationInboxItem[] = [
  {
    id: 'con-zalo-01',
    channel: 'zalo_oa',
    owner_email: 'advisor1@khongtunhi.com',
    status: 'open',
    created_at: '2026-11-18T01:30:00Z',
    updated_at: '2026-11-18T02:30:00Z',
    reply_pending: true,
    has_paid_pending: false,
    customer_name: 'Anh Hoàng Minh',
    customer_phone: '0909123456',
    zalo_user_id: 'zalo-88990011',
    source_tag: 'ad_963k',
    lead_meta: {
      ad_source: 'ad_963k',
      target_learner: 'Người đi làm',
      goal: 'Giao tiếp công việc',
    },
    student_code: 'KTN-2026-089',
  },
  {
    id: 'con-web-02',
    channel: 'web',
    owner_email: null,
    status: 'waiting',
    created_at: '2026-11-18T02:00:00Z',
    updated_at: '2026-11-18T02:45:00Z',
    reply_pending: true,
    has_paid_pending: false,
    customer_name: 'Chị Thu Hà',
    customer_phone: '0912345678',
    source_tag: 'web_chat',
    lead_meta: { target_learner: 'Bé 8 tuổi' },
  },
];

const DEMO_MESSAGES_MAP: Record<string, ConsultationMessage[]> = {
  'con-zalo-01': [
    {
      id: 'm1',
      sender: 'customer',
      body: 'Chào KTN, mình thấy quảng cáo gói 963k cho người đi làm 1 kèm 1.',
      created_at: '2026-11-18T01:30:00Z',
    },
    {
      id: 'm2',
      sender: 'bot',
      bot_mode: 'scripted',
      body: '[Kịch bản] Em đã ghi nhận nhu cầu học 1:1 cho người đi làm và chuyển thông tin cho tư vấn viên KTN hỗ trợ ngay ạ.',
      created_at: '2026-11-18T01:30:05Z',
    },
    {
      id: 'm3',
      sender: 'note',
      actor_email: 'advisor1@khongtunhi.com',
      body: 'Khách làm xuất nhập khẩu, ưu tiên học tối T3/T5.',
      created_at: '2026-11-18T01:35:00Z',
    },
  ],
  'con-web-02': [
    {
      id: 'm4',
      sender: 'customer',
      body: 'Con chị 8 tuổi cần lớp 1 kèm 1 hoặc nhóm nhỏ.',
      created_at: '2026-11-18T02:00:00Z',
    },
  ],
};

export const ConsultationCrmWorkspace: React.FC = () => {
  const { tr } = useI18n();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const initialThreadParam = searchParams.get('thread');
  const initialChannelParam = searchParams.get('channel');
  const initialTabParam = searchParams.get('tab');
  const [subTab, setSubTab] = useState<CrmSubTab>(() => {
    if (
      user?.role === 'admin' &&
      (initialTabParam === 'settings' ||
        initialTabParam === 'flags' ||
        initialTabParam === 'analytics')
    ) {
      return initialTabParam;
    }
    return 'inbox';
  });
  const [selectedId, setSelectedId] = useState<string | null>(initialThreadParam);
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(Boolean(initialThreadParam));
  const [channelFilter, setChannelFilter] = useState<ConsultationChannel | ''>(
    initialChannelParam === 'web' ||
      initialChannelParam === 'messenger' ||
      initialChannelParam === 'zalo_oa'
      ? initialChannelParam
      : initialThreadParam
        ? ''
        : 'web'
  );
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ConsultationSupportCategory | ''>('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [hasPhoneOnly, setHasPhoneOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const [earlierMessages, setEarlierMessages] = useState<ConsultationMessage[]>([]);
  const [earlierOffset, setEarlierOffset] = useState(0);
  const [hasMoreEarlier, setHasMoreEarlier] = useState<boolean | null>(null);

  const [draftText, setDraftText] = useState('');
  const [composerMode, setComposerMode] = useState<'reply' | 'note'>('reply');
  const [composerFocused, setComposerFocused] = useState(false);

  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [linkStudentOpen, setLinkStudentOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem('ktn_crm_sound_enabled') !== '0' : true;
    } catch {
      return true;
    }
  });
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => {
    try {
      return (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        typeof localStorage !== 'undefined' &&
        localStorage.getItem('ktn_push_enabled_v2') === '1'
      );
    } catch {
      return false;
    }
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const lastAlertStampRef = useRef<string>('');
  const sendingMessageRef = useRef(false);
  const pendingReplyIdRef = useRef<{ key: string; requestId: string } | null>(null);

  const [demoInbox, setDemoInbox] = useState<ConsultationInboxItem[]>(DEMO_INBOX);
  const [demoMessages, setDemoMessages] =
    useState<Record<string, ConsultationMessage[]>>(DEMO_MESSAGES_MAP);

  useEffect(() => {
    setDraftText('');
    setComposerMode('reply');
    setEarlierMessages([]);
    setEarlierOffset(0);
    setHasMoreEarlier(null);
    pendingReplyIdRef.current = null;
  }, [selectedId]);

  const profileQuery = useQuery({
    queryKey: ['ktn-consultation-staff-profile', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return {
          actor: {
            email: user?.email || 'quanly@khongtunhi.com',
            name: user?.name || 'Staff',
            admin: user?.role === 'admin',
            role: user?.role === 'admin' ? ('manager' as const) : ('advisor' as const),
          },
        };
      }
      return ktnApi.getConsultationStaffProfile();
    },
    retry: false,
  });

  const actor = profileQuery.data?.actor;
  const isManager = actor
    ? actor.admin === true || actor.role === 'manager'
    : user?.role === 'admin';
  const isOpsManager = user?.role === 'admin' && user?.adminTier === 'ops';
  const currentEmail = actor?.email || user?.email || '';

  useEffect(() => {
    const t = searchParams.get('thread');
    const ch = searchParams.get('channel');
    const tab = searchParams.get('tab');
    if (t) {
      setSelectedId(t);
      setSubTab('inbox');
      if (ch === 'web' || ch === 'messenger' || ch === 'zalo_oa') {
        setChannelFilter(ch);
      } else {
        setChannelFilter('');
      }
    } else if (
      isManager &&
      (tab === 'settings' || tab === 'flags' || tab === 'analytics' || tab === 'inbox')
    ) {
      setSubTab(tab);
    }
  }, [searchParams, isManager]);

  const advisorsQuery = useQuery({
    queryKey: ['ktn-consultation-advisors', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return { advisors: DEMO_ADVISORS };
      return ktnApi.getConsultationAdvisors();
    },
    enabled: isManager,
    retry: false,
  });

  const coursesQuery = useQuery<KtnCourse[]>({
    queryKey: ['ktn-courses', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return [
          {
            id: '6adadba969897b0002482ca5',
            code: 'HSK1-30',
            title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
            shortTitle: 'HSK1 3.0',
            badge: 'HSK1',
            lessonsCount: 15,
            price: 360000,
            oldPrice: 600000,
          },
          {
            id: '65e7636a0a1b61000825c2ef',
            code: 'MINI-01',
            title: 'Tiếng Trung Trẻ Em Mini 1 (Khóa học cho bé 5 – 6 tuổi)',
            shortTitle: 'Tiếng Trung Trẻ Em Mini 1',
            badge: 'MẦM NON MINI 1',
            lessonsCount: 20,
            price: 360000,
            oldPrice: 600000,
          },
          {
            id: '65e769bd637339000870618f',
            code: 'KIDS-01',
            title: 'Tiếng Trung Trẻ Em 1 (Lộ trình 6 – 11 tuổi)',
            shortTitle: 'Tiếng Trung Trẻ Em 1',
            badge: 'CẤP ĐỘ 01',
            lessonsCount: 20,
            price: 360000,
            oldPrice: 600000,
          },
          {
            id: 'HSK_MINI',
            code: 'HSK-MINI',
            title: 'Khóa học Tiếng Trung Cấp 2–3 HSK Mini',
            shortTitle: 'HSK Mini',
            badge: 'HSK MINI CẤP 2–3',
            lessonsCount: 20,
            price: 360000,
            oldPrice: 600000,
          },
          {
            id: 'BUNDLE_YCT_ALL',
            code: 'COMBO-6',
            title: 'Trọn Bộ 6 Khóa Học Trực Tuyến (Lộ trình 5 – 15 tuổi)',
            shortTitle: 'Trọn Bộ 6 Khóa',
            badge: 'COMBO ƯU ĐÃI 50%',
            lessonsCount: 113,
            price: 2990000,
            oldPrice: 6000000,
            isBundle: true,
          },
        ];
      }
      return ktnApi.getCourses();
    },
    retry: false,
  });

  const shouldPausePolling =
    typeof document !== 'undefined' && document.hidden;

  const inboxQuery = useQuery({
    queryKey: [
      'ktn-consultation-inbox',
      channelFilter,
      statusFilter,
      categoryFilter,
      ownerFilter,
      searchQuery,
      hasPhoneOnly,
      offset,
      isDemoMode,
    ],
    queryFn: async () => {
      if (isDemoMode) {
        const filtered = demoInbox.filter((item) => {
          if (channelFilter && item.channel !== channelFilter) return false;
          if (categoryFilter && (item.category || 'tuyen_sinh') !== categoryFilter) return false;
          if (hasPhoneOnly && !String(item.customer_phone || '').trim()) return false;
          if (statusFilter === 'needs_attention') {
            if (item.status === 'closed') return false;
            if (item.status !== 'waiting' && !item.reply_pending && !item.has_paid_pending) return false;
          } else if (statusFilter === 'overdue') {
            if (!item.is_overdue || item.status === 'closed') return false;
          } else if (statusFilter && item.status !== statusFilter) return false;
          if (ownerFilter === 'unassigned' && item.owner_email) return false;
          if (ownerFilter && ownerFilter !== 'unassigned' && item.owner_email !== ownerFilter)
            return false;
          if (searchQuery.trim()) {
            const q = searchQuery.trim().toLowerCase();
            const hay = `${item.customer_name || ''} ${item.customer_phone || ''} ${item.zalo_user_id || ''} ${item.ticket_code || ''} ${item.id}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        return { conversations: filtered, hasMore: false };
      }
      return ktnApi.getConsultationInbox({
        channel: channelFilter || undefined,
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
        owner: ownerFilter || undefined,
        search: searchQuery.trim() || undefined,
        ...(hasPhoneOnly ? { hasPhone: true } : {}),
        offset,
      });
    },
    refetchInterval: subTab === 'inbox' && !shouldPausePolling ? 7000 : false,
    refetchIntervalInBackground: false,
    retry: false,
  });

  const globalFlagsQuery = useQuery<{ ok: boolean; flags: ConsultationFlag[] }>({
    queryKey: ['ktn-consultation-global-flags', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return { ok: true, flags: [] };
      return ktnApi.getConsultationFlags();
    },
    enabled: Boolean(isManager && subTab === 'flags' && !selectedId),
    retry: false,
  });

  const alertsQuery = useQuery<ConsultationStaffAlertsResponse>({
    queryKey: ['ktn-consultation-alerts', channelFilter, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        const active = demoInbox.filter((c) => c.status !== 'closed');
        return {
          ok: true,
          unreadCount: active.filter((c) => c.reply_pending).length,
          overdueCount: active.filter((c) => c.is_overdue).length,
          waitingCount: active.filter((c) => c.status === 'waiting').length,
          alerts: active.map((c) => ({
            consultationId: c.id,
            channel: c.channel,
            category: c.category || 'tuyen_sinh',
            ticketCode: c.ticket_code || null,
            priority: c.priority || 'normal',
            customerName: c.customer_name || null,
            ownerEmail: c.owner_email || null,
            status: c.status,
            isOverdue: Boolean(c.is_overdue),
            overdueMinutes: Number(c.overdue_minutes || 0),
            waitingMinutes: Number(c.waiting_minutes || 0),
            replyPending: Boolean(c.reply_pending),
            slaDueAt: c.sla_due_at || null,
            type: c.is_overdue ? 'overdue' : c.status === 'waiting' ? 'waiting' : 'unread',
          })),
        };
      }
      return ktnApi.getConsultationAlerts({ channel: channelFilter || undefined });
    },
    refetchInterval: !shouldPausePolling ? 10000 : false,
    refetchIntervalInBackground: false,
    retry: false,
  });

  const threadQuery = useQuery<{
    conversation: ConsultationThread;
    verifiedCustomer?: ConsultationVerifiedCustomer | null;
    messages: ConsultationMessage[];
    hasEarlier: boolean;
    events: ConsultationEvent[];
    flags: ConsultationFlag[];
    orders: ConsultationThreadOrderLink[];
  } | null>({
    queryKey: ['ktn-consultation-thread', selectedId, isDemoMode],
    queryFn: async () => {
      if (!selectedId) return null;
      if (isDemoMode) {
        const found = demoInbox.find((c) => c.id === selectedId);
        if (!found) return null;
        return {
          conversation: found,
          messages: demoMessages[selectedId] || [],
          hasEarlier: false,
          events: [],
          flags: [],
          orders: [],
        };
      }
      return ktnApi.getConsultationThread(selectedId);
    },
    enabled: Boolean(selectedId),
    refetchInterval: subTab === 'inbox' && selectedId && !shouldPausePolling ? 7000 : false,
    refetchIntervalInBackground: false,
    retry: false,
  });

  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => null);
      }
      audioCtxRef.current = null;
    };
  }, []);

  const playConsultationChime = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (audioCtxRef.current && audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = null;
        }
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => null);
        }
        const now = ctx.currentTime;
        const ping = (freq: number, start: number, dur: number) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + start);
          gain.gain.setValueAtTime(0.08, now + start);
          gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.onended = () => {
            try {
              osc.disconnect();
              gain.disconnect();
            } catch {
              // ignore
            }
          };
          osc.start(now + start);
          osc.stop(now + start + dur);
        };
        ping(880, 0, 0.14);
        ping(1174.66, 0.12, 0.22);
      }
    } catch {
      // ignore autoplay/headless blocks
    }
  };

  useEffect(() => {
    const items = inboxQuery.data?.conversations || [];
    const urgentTokens = items
      .filter((c) => c.status === 'waiting' || c.reply_pending)
      .map((c) => `${c.id}:${c.last_customer_at || c.updated_at}`)
      .sort();
    const nextSig = urgentTokens.join('|');
    if (!nextSig) return;
    if (!lastAlertStampRef.current) {
      lastAlertStampRef.current = nextSig;
      return;
    }
    if (nextSig !== lastAlertStampRef.current) {
      const prevSet = new Set(lastAlertStampRef.current.split('|'));
      const hasNewUrgent = urgentTokens.some((tok) => !prevSet.has(tok));
      lastAlertStampRef.current = nextSig;
      if (hasNewUrgent && soundEnabled && subTab === 'inbox') {
        playConsultationChime();
      }
    }
  }, [inboxQuery.data?.conversations, soundEnabled, subTab]);

  useEffect(() => {
    const onPushReceived = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          title?: string;
          body?: string;
          data?: { eventType?: string; type?: string };
        }>
      )?.detail;
      const evType = String(detail?.data?.eventType || detail?.data?.type || '').toLowerCase();
      if (!evType.startsWith('consultation_')) return;
      if (soundEnabled) playConsultationChime();
      void queryClient.invalidateQueries({ queryKey: ['ktn-consultation-inbox'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-consultation-alerts'] });
      if (selectedId) {
        void queryClient.invalidateQueries({ queryKey: ['ktn-consultation-thread', selectedId] });
      }
      addToast({
        title: detail?.title || tr('Có lượt tư vấn mới', 'New consultation alert'),
        description: detail?.body || undefined,
        variant: 'default',
      });
    };
    const onPushSynced = (ev: Event) => {
      const enabled = Boolean((ev as CustomEvent<{ enabled?: boolean }>)?.detail?.enabled);
      setPushEnabled(enabled);
    };
    window.addEventListener('ktn:push-received', onPushReceived);
    window.addEventListener('ktn:push-subscription-synced', onPushSynced);
    return () => {
      window.removeEventListener('ktn:push-received', onPushReceived);
      window.removeEventListener('ktn:push-subscription-synced', onPushSynced);
    };
  }, [soundEnabled, selectedId, queryClient, addToast, tr]);

  useEffect(() => {
    if (
      isDemoMode ||
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      return;
    }
    let cancelled = false;
    void getActiveBrowserPushEndpoint().then((ep) => {
      if (cancelled) return;
      const permGranted =
        typeof Notification !== 'undefined' && Notification.permission === 'granted';
      if (ep && permGranted) {
        setPushEnabled(true);
      } else {
        setPushEnabled(false);
        try {
          localStorage.removeItem('ktn_push_enabled_v2');
        } catch {
          // ignore
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isDemoMode]);

  const handleEnableDevicePush = async () => {
    if (isDemoMode) {
      setPushEnabled(true);
      addToast({
        title: tr('Đã bật thông báo về máy (Demo)', 'Device alerts enabled (Demo)'),
        description: tr(
          'Trên bản thật, máy sẽ rung báo mỗi khi có khách nhắn tư vấn hoặc được giao ca.',
          'On live mode, this device notifies for every consultation turn or assignment.'
        ),
        variant: 'success',
      });
      return;
    }
    setPushBusy(true);
    try {
      const res = await enableBrowserWebPushSubscription();
      if (res.ok) {
        setPushEnabled(true);
        addToast({ title: res.title, description: res.description, variant: 'success' });
      } else {
        setPushEnabled(false);
        addToast({ title: res.title, description: res.description, variant: 'warning' });
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestDevicePush = async () => {
    if (isDemoMode) {
      playConsultationChime();
      addToast({
        title: tr('Đã gửi thử thông báo Tư vấn (Demo)', 'Sent test consultation alert (Demo)'),
        variant: 'success',
      });
      return;
    }
    setTestingPush(true);
    try {
      const currentEndpoint = await getActiveBrowserPushEndpoint();
      const res = await ktnApi.sendSelfTestPush(currentEndpoint, {
        title: tr('🔔 Kiểm tra thông báo Tư vấn KTN', '🔔 KTN Consultation Alerts Ready'),
        body: tr(
          'Máy của bạn đã sẵn sàng nhận thông báo mỗi khi có lượt tư vấn mới!',
          'Your device is ready for every new consultation turn!'
        ),
        actionUrl: '/custom-page/so-lien-lac-test#/admin/consultations',
      });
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
        addToast({
          title: tr('Kết nối thông báo đã hết hạn', 'Notification registration expired'),
          description: tr(
            'Vui lòng bấm "Bật thông báo" lại để đồng bộ thiết bị này.',
            'Please tap "Enable alerts" again to re-register this device.'
          ),
          variant: 'warning',
        });
      } else if (res.ok && (Number(res.pushAccepted || 0) > 0 || Number(res.delivered || 0) > 0)) {
        addToast({
          title: tr('Đã gửi thông báo thử tới máy của bạn', 'Test notification sent to this device'),
          variant: 'success',
        });
      } else {
        addToast({
          title: tr('Chưa gửi được thông báo thử', 'Could not deliver test notification'),
          description: res.message || res.reason,
          variant: 'warning',
        });
      }
    } catch (err) {
      addToast({
        title: tr('Không gửi được thông báo thử', 'Failed to send test notification'),
        description:
          err instanceof Error && err.message
            ? err.message
            : tr('Vui lòng kiểm tra kết nối mạng và thử lại.', 'Please check your connection and try again.'),
        variant: 'error',
      });
    } finally {
      setTestingPush(false);
    }
  };

  const cleanupStaleMutation = useMutation({
    mutationFn: async () => {
      if (isDemoMode) return { ok: true, eligibleCount: 0, archivedCount: 0 };
      return ktnApi.cleanupStaleAnonymousConsultations({ minAgeDays: 7 });
    },
    onSuccess: (res) => {
      const n = Number(res?.archivedCount || 0);
      addToast({
        title:
          n > 0
            ? tr(`Đã dọn ${n} ca ẩn danh cũ (>7 ngày)`, `Archived ${n} stale anonymous threads (>7d)`)
            : tr('Không có ca ẩn danh cũ cần dọn', 'No stale anonymous threads to clean'),
        variant: 'success',
      });
      invalidateInboxAndThread();
    },
    onError: (err) => {
      addToast({
        title: tr('Không dọn được ca ẩn danh cũ', 'Failed to archive stale threads'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const invalidateInboxAndThread = () => {
    void queryClient.invalidateQueries({ queryKey: ['ktn-consultation-inbox'] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-consultation-alerts'] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-consultation-global-flags'] });
    if (selectedId) {
      void queryClient.invalidateQueries({ queryKey: ['ktn-consultation-thread', selectedId] });
    }
  };

  const claimMutation = useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) {
        setDemoInbox((prev) =>
          prev.map((c) =>
            c.id === id ? { ...c, owner_email: currentEmail, status: 'open' } : c
          )
        );
        return { updated: true };
      }
      return ktnApi.operateConsultationThread(id, 'claim');
    },
    onSuccess: (_res, id) => {
      if (selectedId !== id) {
        setDraftText('');
        setComposerMode('reply');
      }
      setSelectedId(id);
      setEarlierMessages([]);
      setEarlierOffset(0);
      setHasMoreEarlier(null);
      addToast({ title: tr('Đã nhận ca tư vấn', 'Claimed consultation'), variant: 'success' });
      invalidateInboxAndThread();
    },
    onError: (err) => {
      addToast({
        title: tr('Không thể nhận ca', 'Claim failed'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const opMutation = useMutation({
    mutationFn: async (vars: {
      op: 'assign' | 'reply' | 'note' | 'follow_up' | 'close' | 'reopen';
      payload?: Record<string, unknown>;
    }) => {
      if (!selectedId) return { updated: false };
      if (isDemoMode) {
        if (vars.op === 'reply' || vars.op === 'note') {
          const msg: ConsultationMessage = {
            id: `demo-m-${Date.now()}`,
            sender: vars.op === 'note' ? 'note' : isManager ? 'manager' : 'advisor',
            actor_email: currentEmail,
            body: String(vars.payload?.body || ''),
            created_at: new Date().toISOString(),
          };
          setDemoMessages((prev) => ({
            ...prev,
            [selectedId]: [...(prev[selectedId] || []), msg],
          }));
        } else if (vars.op === 'assign') {
          const owner = String(vars.payload?.email || vars.payload?.owner_email || '');
          setDemoInbox((prev) =>
            prev.map((c) =>
              c.id === selectedId
                ? { ...c, owner_email: owner || null, status: owner ? 'open' : 'waiting' }
                : c
            )
          );
        } else if (vars.op === 'follow_up') {
          const at = (vars.payload?.at as string | null) ?? null;
          setDemoInbox((prev) =>
            prev.map((c) => (c.id === selectedId ? { ...c, follow_up_at: at } : c))
          );
        } else if (vars.op === 'close') {
          setDemoInbox((prev) =>
            prev.map((c) =>
              c.id === selectedId
                ? {
                    ...c,
                    status: 'closed',
                    outcome: vars.payload?.outcome as ConsultationOutcome,
                  }
                : c
            )
          );
        } else if (vars.op === 'reopen') {
          setDemoInbox((prev) =>
            prev.map((c) => (c.id === selectedId ? { ...c, status: 'open' } : c))
          );
        }
        return { updated: true };
      }
      return ktnApi.operateConsultationThread(selectedId, vars.op, vars.payload);
    },
    onSuccess: (_res, vars) => {
      if (vars.op === 'reply' || vars.op === 'note') {
        setDraftText('');
      }
      invalidateInboxAndThread();
    },
    onError: (err) => {
      addToast({
        title: tr('Thao tác thất bại', 'Operation failed'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const handleSendMessage = async () => {
    const clean = draftText.trim();
    if (!clean || !selectedId || opMutation.isPending || sendingMessageRef.current) return;
    let requestId: string | undefined;
    if (composerMode === 'reply') {
      const replyKey = `${selectedId}::${clean}`;
      if (pendingReplyIdRef.current?.key === replyKey) {
        requestId = pendingReplyIdRef.current.requestId;
      } else {
        requestId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `req-${Date.now()}`;
        pendingReplyIdRef.current = { key: replyKey, requestId };
      }
    }
    sendingMessageRef.current = true;
    try {
      await opMutation.mutateAsync({
        op: composerMode,
        payload:
          composerMode === 'reply'
            ? { body: clean, request_id: requestId }
            : { body: clean },
      });
      if (composerMode === 'reply') {
        pendingReplyIdRef.current = null;
      }
    } catch {
      // handled by opMutation onError toast; draftText preserved
    } finally {
      sendingMessageRef.current = false;
    }
  };

  const catalogCourses: ConsultationCatalogCourse[] = (coursesQuery.data || []).map((c) => ({
    id: c.id,
    title: c.title,
    price: c.price,
    monthlyPrice: c.monthlyPrice ?? null,
    combo3MonthsPrice: c.combo3MonthsPrice ?? null,
    isBundle: c.isBundle,
  }));

  const currentThread = threadQuery.data?.conversation || null;
  const mergedThreadMessages = React.useMemo(() => {
    const latest = threadQuery.data?.messages || [];
    if (earlierMessages.length === 0) return latest;
    const seen = new Set<string>();
    const combined: ConsultationMessage[] = [];
    for (const m of [...earlierMessages, ...latest]) {
      if (!m?.id || seen.has(m.id)) continue;
      seen.add(m.id);
      combined.push(m);
    }
    combined.sort((a, b) => (Date.parse(a.created_at || '') || 0) - (Date.parse(b.created_at || '') || 0));
    return combined;
  }, [earlierMessages, threadQuery.data?.messages]);
  const inboxItems = inboxQuery.data?.conversations || [];
  const allFlags = selectedId
    ? threadQuery.data?.flags || []
    : globalFlagsQuery.data?.flags || [];
  const threadErrorMessage = threadQuery.isError
    ? threadQuery.error instanceof Error
      ? threadQuery.error.message
      : tr('Không thể tải chi tiết hội thoại.', 'Failed to load consultation thread.')
    : null;

  const handleReviewFlag = async (
    consultationId: string,
    messageId: string,
    status: 'confirmed' | 'dismissed',
    note: string
  ) => {
    try {
      if (!isDemoMode) {
        await ktnApi.reviewConsultationFlag(consultationId, {
          message_id: messageId,
          status,
          note: note || undefined,
        });
      }
      invalidateInboxAndThread();
      addToast({
        title: tr('Đã cập nhật mục kiểm duyệt', 'Updated review item'),
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: tr('Không thể cập nhật mục kiểm duyệt', 'Failed to update review item'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
      throw err;
    }
  };

  const overdueCount = Number(alertsQuery.data?.overdueCount || 0);
  const unreadAlertsCount = Number(alertsQuery.data?.unreadCount || 0);
  const staleAnonymousCount = Number(alertsQuery.data?.staleAnonymousCount || 0);
  const totalAlertCount = overdueCount + unreadAlertsCount;
  const alertsList = alertsQuery.data?.alerts || [];

  return (
    <div data-testid="consultation-crm-workspace" className="min-w-0 max-w-full space-y-2 overflow-x-hidden">
      {/* Unified Slim Navigation + Tools Bar (Meta Business Suite style) */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-stone-200 bg-white px-2 py-1.5 shadow-2xs sm:px-2.5">
        <div className="flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl bg-stone-100 p-0.5">
          <button
            type="button"
            data-testid="crm-tab-inbox"
            onClick={() => setSubTab('inbox')}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
              subTab === 'inbox'
                ? 'bg-red-800 text-white shadow-2xs'
                : 'text-stone-700 hover:bg-white/70 hover:text-stone-950'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            <span>{tr('Hộp thư', 'Inbox')}</span>
          </button>

          {isManager && (
            <>
              <button
                type="button"
                data-testid="crm-tab-flags"
                onClick={() => setSubTab('flags')}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  subTab === 'flags'
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-white/70 hover:text-stone-950'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{tr('Kiểm duyệt', 'Review')}</span>
              </button>

              <button
                type="button"
                data-testid="crm-tab-analytics"
                onClick={() => setSubTab('analytics')}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  subTab === 'analytics'
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-white/70 hover:text-stone-950'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>{tr('Báo cáo', 'Reports')}</span>
              </button>

              <button
                type="button"
                data-testid="crm-tab-settings"
                onClick={() => setSubTab('settings')}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  subTab === 'settings'
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-white/70 hover:text-stone-950'
                }`}
              >
                <Settings className="h-3.5 w-3.5" />
                <span>{tr('Tài khoản & Cài đặt', 'Staff & Settings')}</span>
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="crm-overdue-counter"
            onClick={() => {
              setSubTab('inbox');
              setStatusFilter((prev) => (prev === 'overdue' ? '' : 'overdue'));
              setOffset(0);
            }}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors ${
              statusFilter === 'overdue'
                ? 'border-red-800 bg-red-800 text-white'
                : overdueCount > 0
                  ? 'border-red-300 bg-red-50 text-red-900 hover:bg-red-100'
                  : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
            }`}
          >
            <span>
              {tr('Quá hạn', 'Overdue')} ({overdueCount})
            </span>
          </button>

          <button
            type="button"
            data-testid="crm-alerts-bell-btn"
            aria-label={tr('Cảnh báo cần xử lý', 'Pending alerts')}
            title={tr('Cảnh báo cần xử lý', 'Pending alerts')}
            onClick={() => setAlertsOpen((prev) => !prev)}
            className={`relative inline-flex h-8 items-center justify-center gap-1 rounded-xl border text-xs font-bold transition-colors ${
              totalAlertCount > 0 ? 'px-2' : 'w-8'
            } ${
              alertsOpen
                ? 'border-amber-400 bg-amber-50 text-amber-950'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            <Bell className={`h-4 w-4 ${totalAlertCount > 0 ? 'text-red-700' : 'text-stone-500'}`} />
            {totalAlertCount > 0 && (
              <span className="rounded-full bg-red-700 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                {totalAlertCount}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="crm-sound-toggle-btn"
            aria-label={tr('Chuông thông báo', 'Notification sound')}
            title={
              soundEnabled
                ? tr('Chuông thông báo: Đang bật', 'Notification sound: On')
                : tr('Chuông thông báo: Đang tắt', 'Notification sound: Off')
            }
            onClick={() => {
              setSoundEnabled((prev) => {
                const next = !prev;
                try {
                  localStorage.setItem('ktn_crm_sound_enabled', next ? '1' : '0');
                } catch {
                  // ignore storage error
                }
                return next;
              });
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-red-800" /> : <VolumeX className="h-3.5 w-3.5 text-stone-400" />}
          </button>

          <button
            type="button"
            data-testid="crm-push-toggle-btn"
            disabled={pushBusy}
            onClick={() => void handleEnableDevicePush()}
            title={
              pushEnabled
                ? tr('Đã bật thông báo trên máy này', 'Device alerts enabled')
                : tr('Bật thông báo trên máy này', 'Enable device alerts')
            }
            aria-label={
              pushEnabled
                ? tr('Đã bật thông báo trên máy này', 'Device alerts enabled')
                : tr('Bật thông báo trên máy này', 'Enable device alerts')
            }
            className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${
              pushEnabled
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                : 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
            }`}
          >
            {pushEnabled ? (
              <BellRing className="h-4 w-4 text-emerald-700" />
            ) : (
              <BellOff className="h-4 w-4 text-amber-800" />
            )}
            <span className="sr-only">
              {pushBusy
                ? tr('Đang bật...', 'Enabling...')
                : pushEnabled
                  ? tr('Đã bật TB máy', 'Alerts On')
                  : tr('Bật TB máy', 'Enable Alerts')}
            </span>
          </button>

          {pushEnabled && (
            <button
              type="button"
              data-testid="crm-push-test-btn"
              disabled={testingPush}
              onClick={() => void handleSendTestDevicePush()}
              title={tr('Gửi thử 1 thông báo về máy này', 'Send a test notification')}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <Send className="h-3 w-3 text-red-800" />
              <span>{testingPush ? tr('Đang gửi...', 'Sending...') : tr('Gửi thử', 'Test')}</span>
            </button>
          )}

          <button
            type="button"
            aria-label={tr('Làm mới', 'Refresh')}
            title={tr('Làm mới', 'Refresh')}
            onClick={() => invalidateInboxAndThread()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {alertsOpen && (
        <div
          data-testid="crm-alerts-popover"
          className="min-w-0 max-w-full rounded-2xl border border-amber-300 bg-amber-50/90 p-3 text-xs shadow-sm"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="font-bold text-amber-950">
              {tr('Cần xử lý', 'Pending Alerts')} ({alertsList.length})
            </p>
            <button
              type="button"
              onClick={() => setAlertsOpen(false)}
              className="rounded-lg border border-amber-200 bg-white px-2 py-0.5 text-[11px] font-bold text-amber-950"
            >
              {tr('Đóng', 'Close')}
            </button>
          </div>
          {alertsList.length === 0 ? (
            <p className="text-stone-600">{tr('Hiện chưa có ca quá hạn hoặc chờ nhận.', 'No pending alerts.')}</p>
          ) : (
            <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {alertsList.slice(0, 12).map((al) => {
                const catMeta = getSupportCategoryMeta(al.category);
                const needsClaimForAdvisor = !isManager && !al.ownerEmail && al.status !== 'closed';
                return (
                  <button
                    key={al.consultationId}
                    type="button"
                    onClick={() => {
                      setSubTab('inbox');
                      setAlertsOpen(false);
                      if (needsClaimForAdvisor) {
                        void claimMutation.mutateAsync(al.consultationId).catch(() => null);
                      } else {
                        setSelectedId(al.consultationId);
                        setMobileShowThread(true);
                      }
                    }}
                    className="flex min-w-0 flex-col items-start rounded-xl border border-stone-200 bg-white p-2 text-left hover:bg-stone-50"
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-bold text-red-900">
                        {al.ticketCode || `#${al.consultationId.slice(-4)}`}
                      </span>
                      <div className="flex items-center gap-1">
                        {needsClaimForAdvisor && (
                          <span className="rounded bg-red-50 border border-red-200 px-1.5 py-0.5 text-[9px] font-bold text-red-800">
                            {tr('Nhận ca', 'Claim')}
                          </span>
                        )}
                        {al.isOverdue ? (
                          <span className="rounded bg-red-700 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            {tr(`Quá hạn ${al.overdueMinutes}p`, `Overdue ${al.overdueMinutes}m`)}
                          </span>
                        ) : (
                          <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${catMeta.badgeClass}`}>
                            {catMeta.label}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-0.5 w-full truncate font-bold text-stone-900">
                      {al.customerName || tr('Khách hàng', 'Customer')}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {inboxQuery.isError && subTab === 'inbox' && (
        <div
          role="alert"
          data-testid="crm-inbox-error-alert"
          className="flex items-center justify-between gap-2 rounded-2xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-950"
        >
          <span className="font-semibold">
            {inboxQuery.error instanceof Error
              ? inboxQuery.error.message
              : tr('Không thể tải danh sách hộp thư tư vấn.', 'Unable to load consultation inbox.')}
          </span>
          <button
            type="button"
            onClick={() => void inboxQuery.refetch()}
            className="shrink-0 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-900 hover:bg-red-100"
          >
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      )}

      {/* Tab Content */}
      {subTab === 'inbox' && (
        <div className="grid min-h-[560px] grid-cols-1 gap-2.5 lg:h-[calc(100dvh-148px)] lg:min-h-[560px] lg:max-h-[900px] lg:grid-cols-12">
          <div
            className={`min-w-0 h-[calc(100dvh-215px)] min-h-[460px] lg:col-span-4 lg:block lg:h-full lg:max-h-none lg:min-h-0 xl:col-span-3 ${
              mobileShowThread && selectedId ? 'hidden' : ''
            }`}
          >
            <ConsultationInboxList
              items={inboxItems}
              hasMore={Boolean(inboxQuery.data?.hasMore)}
              isLoading={inboxQuery.isLoading}
              selectedId={selectedId}
              channelFilter={channelFilter}
              statusFilter={statusFilter}
              categoryFilter={categoryFilter}
              ownerFilter={ownerFilter}
              searchQuery={searchQuery}
              hasPhoneOnly={hasPhoneOnly}
              staleAnonymousCount={staleAnonymousCount}
              cleaningStale={cleanupStaleMutation.isPending}
              offset={offset}
              isManager={isManager}
              currentEmail={currentEmail}
              advisors={advisorsQuery.data?.advisors || []}
              onChannelChange={(c) => {
                setChannelFilter(c);
                setOffset(0);
              }}
              onStatusChange={(s) => {
                setStatusFilter(s);
                setOffset(0);
              }}
              onCategoryChange={(cat) => {
                setCategoryFilter(cat);
                setOffset(0);
              }}
              onOwnerChange={(o) => {
                setOwnerFilter(o);
                setOffset(0);
              }}
              onSearchChange={(q) => {
                setSearchQuery(q);
                setOffset(0);
              }}
              onHasPhoneOnlyChange={(val) => {
                setHasPhoneOnly(val);
                setOffset(0);
              }}
              onCleanupStaleAnonymous={async () => {
                await cleanupStaleMutation.mutateAsync();
              }}
              onPageChange={(next) => setOffset(next)}
              onSelect={(item) => {
                if (item.id !== selectedId) {
                  setDraftText('');
                  setComposerMode('reply');
                }
                setSelectedId(item.id);
                setEarlierMessages([]);
                setEarlierOffset(0);
                setHasMoreEarlier(null);
                setMobileShowThread(true);
              }}
              onClaim={async (id) => {
                try {
                  await claimMutation.mutateAsync(id);
                } catch {
                  // handled by claimMutation onError toast
                }
              }}
              claimingId={claimMutation.isPending ? claimMutation.variables : null}
            />
          </div>

          <div
            className={`min-w-0 lg:col-span-8 lg:block lg:h-full lg:min-h-0 xl:col-span-9 ${
              mobileShowThread && selectedId ? 'block' : 'hidden lg:block'
            }`}
          >
            {mobileShowThread && selectedId && (
              <div className="mb-2 lg:hidden">
                <button
                  type="button"
                  data-testid="crm-mobile-back-to-inbox"
                  onClick={() => setMobileShowThread(false)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-800 shadow-2xs hover:bg-stone-50"
                >
                  ← {tr('Quay lại danh sách', 'Back to inbox')}
                </button>
              </div>
            )}
            <ConsultationThreadPane
              key={currentThread?.id || selectedId || 'empty'}
              thread={currentThread}
              verifiedCustomer={threadQuery.data?.verifiedCustomer ?? null}
              messages={mergedThreadMessages}
              events={threadQuery.data?.events || []}
              flags={allFlags}
              orders={threadQuery.data?.orders || []}
              hasEarlier={hasMoreEarlier !== null ? hasMoreEarlier : Boolean(threadQuery.data?.hasEarlier)}
              isLoading={threadQuery.isLoading}
              threadError={threadErrorMessage}
              onRetryThread={() => void threadQuery.refetch()}
              isManager={isManager}
              isOpsManager={isOpsManager}
              advisors={advisorsQuery.data?.advisors || []}
              draftText={draftText}
              composerMode={composerMode}
              onDraftChange={setDraftText}
              onComposerModeChange={setComposerMode}
              onComposerFocusChange={setComposerFocused}
              onLoadEarlier={async () => {
                if (!selectedId || isDemoMode) return;
                const nextOffset = earlierOffset + 50;
                try {
                  const res = await ktnApi.getConsultationThread(selectedId, nextOffset);
                  if (res?.messages?.length) {
                    setEarlierMessages((prev) => [...res.messages, ...prev]);
                  }
                  setEarlierOffset(nextOffset);
                  setHasMoreEarlier(Boolean(res?.hasEarlier));
                } catch {
                  // ignore load-earlier failure
                }
              }}
              onSendMessage={handleSendMessage}
              onClaimCurrent={
                currentThread && !currentThread.owner_email && currentThread.status !== 'closed'
                  ? async () => {
                      try {
                        await claimMutation.mutateAsync(currentThread.id);
                      } catch {
                        // handled by claimMutation onError toast
                      }
                    }
                  : !currentThread && selectedId && !isManager && Boolean(threadErrorMessage)
                    ? async () => {
                        try {
                          await claimMutation.mutateAsync(selectedId);
                        } catch {
                          // handled by claimMutation onError toast
                        }
                      }
                    : undefined
              }
              onAssign={async (ownerEmail) => {
                try {
                  await opMutation.mutateAsync({ op: 'assign', payload: { email: ownerEmail } });
                } catch {
                  // handled by opMutation onError toast
                }
              }}
              onFollowUp={async (iso) => {
                try {
                  await opMutation.mutateAsync({ op: 'follow_up', payload: { at: iso } });
                } catch {
                  // handled by opMutation onError toast
                }
              }}
              onCloseThread={async (outcome) => {
                try {
                  await opMutation.mutateAsync({ op: 'close', payload: { outcome } });
                } catch {
                  // handled by opMutation onError toast
                }
              }}
              onReopenThread={async () => {
                try {
                  await opMutation.mutateAsync({ op: 'reopen' });
                } catch {
                  // handled by opMutation onError toast
                }
              }}
              onCreateCheckoutLink={async () => {
                if (!selectedId) return;
                if (isDemoMode) {
                  setDraftText((prev) =>
                    prev ? `${prev}\nhttps://khongtunhi.com/tu-van?checkout=demo` : 'https://khongtunhi.com/tu-van?checkout=demo'
                  );
                  return;
                }
                try {
                  const res = await ktnApi.createConsultationCheckoutLink(selectedId);
                  if (res?.url) {
                    setDraftText((prev) => (prev ? `${prev}\n${res.url}` : res.url));
                    addToast({ title: tr('Đã chèn link thanh toán', 'Checkout link inserted'), variant: 'success' });
                  }
                } catch (err) {
                  addToast({
                    title: tr('Không thể tạo link thanh toán', 'Failed to create checkout link'),
                    description: err instanceof Error ? err.message : undefined,
                    variant: 'error',
                  });
                }
              }}
              onOpenCreateOrder={() => setCreateOrderOpen(true)}
              onOpenLinkStudent={() => setLinkStudentOpen(true)}
              onRetryPayment={async (orderId, txId) => {
                if (!selectedId) return;
                try {
                  await ktnApi.retryConsultationPayment(selectedId, {
                    order_id: orderId,
                    transaction_id: txId,
                  });
                  invalidateInboxAndThread();
                  addToast({ title: tr('Đã thử kích hoạt lại đơn', 'Retried activation'), variant: 'success' });
                } catch (err) {
                  addToast({
                    title: tr('Thử kích hoạt lại thất bại', 'Retry activation failed'),
                    description: err instanceof Error ? err.message : undefined,
                    variant: 'error',
                  });
                }
              }}
              onReportTransfer={async (orderId, note) => {
                if (!selectedId || isDemoMode) return;
                try {
                  await ktnApi.reportConsultationOrderTransfer(selectedId, { orderId, note });
                  invalidateInboxAndThread();
                  addToast({
                    title: tr('Đã báo khách chuyển khoản tới Quản lý', 'Transfer reported to Senior Admin'),
                    variant: 'success',
                  });
                } catch (err) {
                  addToast({
                    title: tr('Chưa báo được chuyển khoản', 'Failed to report transfer'),
                    description: err instanceof Error ? err.message : undefined,
                    variant: 'error',
                  });
                }
              }}
              onSaveTimeslotNote={async (timeslot) => {
                try {
                  await opMutation.mutateAsync({
                    op: 'note',
                    payload: { body: `[Khung giờ rảnh Người đi làm 1:1]: ${timeslot}` },
                  });
                } catch {
                  // handled by opMutation onError toast
                }
              }}
              onReviewFlag={handleReviewFlag}
              onLearnExample={async ({ question, answer }) => {
                if (isDemoMode) {
                  addToast({
                    title: tr('Đã lưu mẫu trả lời (Chế độ thử)', 'Saved Q&A sample (Demo)'),
                    variant: 'success',
                  });
                  return;
                }
                try {
                  const res = await ktnApi.learnConsultationExample({ question, answer });
                  addToast({
                    title: res.added
                      ? tr(
                          `Đã thêm mẫu trả lời mới (${res.total}/${res.maxExamples})`,
                          `Added new Q&A sample (${res.total}/${res.maxExamples})`
                        )
                      : tr(
                          `Đã cập nhật mẫu trả lời (${res.total}/${res.maxExamples})`,
                          `Updated Q&A sample (${res.total}/${res.maxExamples})`
                        ),
                    variant: 'success',
                  });
                } catch (err) {
                  addToast({
                    title: tr('Không lưu được mẫu trả lời', 'Failed to save Q&A sample'),
                    description: err instanceof Error ? err.message : undefined,
                    variant: 'error',
                  });
                }
              }}
              isMutating={opMutation.isPending}
            />
          </div>
        </div>
      )}

      {subTab === 'flags' && isManager && (
        <ConsultationFlagsSection
          flags={allFlags}
          hasSelectedThread={Boolean(selectedId)}
          onGoToInbox={() => setSubTab('inbox')}
          onReviewFlag={handleReviewFlag}
          onOpenThread={(id) => {
            if (id !== selectedId) {
              setDraftText('');
              setComposerMode('reply');
            }
            setSelectedId(id);
            setEarlierMessages([]);
            setEarlierOffset(0);
            setHasMoreEarlier(null);
            setMobileShowThread(true);
            setSubTab('inbox');
          }}
        />
      )}

      {subTab === 'analytics' && isManager && (
        <ConsultationAnalyticsPanel
          isDemoMode={isDemoMode}
          isOpsManager={isOpsManager}
          advisors={advisorsQuery.data?.advisors || []}
          onOpenThread={(id) => {
            if (id !== selectedId) {
              setDraftText('');
              setComposerMode('reply');
            }
            setSelectedId(id);
            setEarlierMessages([]);
            setEarlierOffset(0);
            setHasMoreEarlier(null);
            setMobileShowThread(true);
            setSubTab('inbox');
          }}
        />
      )}

      {subTab === 'settings' && isManager && (
        <ConsultationSettingsPanel
          isDemoMode={isDemoMode}
          isOpsManager={isOpsManager}
          advisors={advisorsQuery.data?.advisors || []}
          courses={coursesQuery.data || []}
          onAdvisorsChanged={() =>
            void queryClient.invalidateQueries({ queryKey: ['ktn-consultation-advisors'] })
          }
          onSandboxEventTriggered={() => {
            invalidateInboxAndThread();
            setSubTab('inbox');
          }}
        />
      )}

      {currentThread && (
        <>
          <CreateConsultationOrderModal
            key={`create-order-${currentThread.id}`}
            open={createOrderOpen}
            thread={currentThread}
            courses={catalogCourses}
            isDemoMode={isDemoMode}
            onClose={() => setCreateOrderOpen(false)}
            onOrderCreated={() => invalidateInboxAndThread()}
            onSendQrToThread={async (qrText) => {
              const requestId =
                typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                  ? crypto.randomUUID()
                  : `req-${Date.now()}`;
              await opMutation.mutateAsync({
                op: 'reply',
                payload: { body: qrText, request_id: requestId },
              });
            }}
          />
          <LinkStudentCodeModal
            key={`link-student-${currentThread.id}`}
            open={linkStudentOpen}
            thread={currentThread}
            isDemoMode={isDemoMode}
            isAdvisor={!isManager}
            onClose={() => setLinkStudentOpen(false)}
            onLinked={(studentCode) => {
              if (isDemoMode) {
                setDemoInbox((prev) =>
                  prev.map((c) =>
                    c.id === currentThread.id ? { ...c, student_code: studentCode } : c
                  )
                );
              }
              invalidateInboxAndThread();
            }}
          />
        </>
      )}
    </div>
  );
};

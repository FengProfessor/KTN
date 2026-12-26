import React, { useEffect, useRef, useState } from 'react';
import {
  MessageCircle,
  X,
  Send,
  QrCode,
  Phone,
  Sparkles,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { getStoredSession, ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { formatVnd } from '@/lib/utils';
import type {
  ConsultationActiveTicket,
  ConsultationCatalogCourse,
  ConsultationLeadMeta,
  ConsultationMessage,
  ConsultationQuickReply,
  ConsultationStatus,
  ConsultationSupportCategory,
  ConsultationVerifiedCustomer,
  KtnVietQrPaymentInfo,
} from '@/types/ktn.types';
import {
  buildQuickReplyMenu,
  getSupportCategoryMeta,
  isSafeVietQrUrl,
  normalizeVnPhone,
  SUPPORT_CATEGORY_OPTIONS,
  validateVnPhone,
  type WebChatbotMenuKey,
} from './utils/consultationHelpers';

const WEB_CHAT_TOKEN_KEY = 'ktn_consult_web';

function dedupeMessagesById(list: ConsultationMessage[]): ConsultationMessage[] {
  const seen = new Set<string>();
  const result: ConsultationMessage[] = [];
  for (const msg of list) {
    if (!msg?.id || seen.has(msg.id)) continue;
    seen.add(msg.id);
    result.push(msg);
  }
  return result;
}

function appendUniqueMessage(
  prev: ConsultationMessage[],
  incoming: ConsultationMessage
): ConsultationMessage[] {
  if (!incoming?.id) return prev;
  if (prev.some((m) => m.id === incoming.id)) return prev;
  return [...prev, incoming];
}

interface WebChatbotWidgetProps {
  mode?: 'floating' | 'page';
  mobileRaised?: boolean;
}

export const WebChatbotWidget: React.FC<WebChatbotWidgetProps> = ({
  mode = 'floating',
  mobileRaised = false,
}) => {
  const { lang, tr } = useI18n();
  const authUser = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const [open, setOpen] = useState(mode === 'page');
  const [webToken, setWebToken] = useState<string>(() => {
    try {
      return localStorage.getItem(WEB_CHAT_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [status, setStatus] = useState<ConsultationStatus>('bot');
  const [messages, setMessages] = useState<ConsultationMessage[]>([]);
  const [quickReplies, setQuickReplies] = useState<ConsultationQuickReply[]>(() =>
    buildQuickReplyMenu('MENU_ROOT', lang)
  );
  const [catalog, setCatalog] = useState<ConsultationCatalogCourse[]>([]);
  const [checkoutEnabled, setCheckoutEnabled] = useState(true);

  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [resettingChat, setResettingChat] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);

  // Verified customer & active support ticket
  const [verifiedCustomer, setVerifiedCustomer] = useState<ConsultationVerifiedCustomer | null>(null);
  const [activeTicket, setActiveTicket] = useState<ConsultationActiveTicket | null>(null);

  // Inline Customer Phone Verification Form
  const [showVerifyForm, setShowVerifyForm] = useState(false);
  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifyingPhone, setVerifyingPhone] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);

  // Inline Support Ticket Form
  const [showTicketForm, setShowTicketForm] = useState(false);
  const [ticketCategory, setTicketCategory] = useState<ConsultationSupportCategory>('nghi_hoc');
  const [ticketSummary, setTicketSummary] = useState('');
  const [ticketPreferredDate, setTicketPreferredDate] = useState('');
  const [ticketClassCode, setTicketClassCode] = useState('');
  const [ticketPhone, setTicketPhone] = useState('');
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);

  // Needs & Phone Capture Form
  const [showNeedPhoneForm, setShowNeedPhoneForm] = useState(false);
  const [needTarget, setNeedTarget] = useState('Lớp cho bé (5-12 tuổi)');
  const [needPhone, setNeedPhone] = useState('');
  const [needNote, setNeedNote] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);

  // VietQR Checkout & Status Form
  const WEB_ACTIVE_ORDER_STORAGE_KEY = 'ktn_web_chat_active_order_v1';
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [orderCourseId, setOrderCourseId] = useState('');
  const [orderDurationPreset, setOrderDurationPreset] = useState<'1m' | '3m'>('1m');
  const [orderName, setOrderName] = useState('');
  const [orderEmail, setOrderEmail] = useState('');
  const [orderPhone, setOrderPhone] = useState('');
  const [orderError, setOrderError] = useState<string | null>(null);
  const [confirmingTransfer, setConfirmingTransfer] = useState(false);
  const [activeOrder, setActiveOrderState] = useState<{
    id: string;
    amount: number;
    paymentStatus: string;
    paymentSubStatus?: string;
    accessStatus: string;
    payment: KtnVietQrPaymentInfo | null;
  } | null>(() => {
    try {
      const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('ktn_web_chat_active_order_v1') : null;
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const setActiveOrder = (
    next:
      | {
          id: string;
          amount: number;
          paymentStatus: string;
          paymentSubStatus?: string;
          accessStatus: string;
          payment: KtnVietQrPaymentInfo | null;
        }
      | null
  ) => {
    setActiveOrderState(next);
    try {
      if (typeof sessionStorage !== 'undefined') {
        if (next) sessionStorage.setItem(WEB_ACTIVE_ORDER_STORAGE_KEY, JSON.stringify(next));
        else sessionStorage.removeItem(WEB_ACTIVE_ORDER_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const msgSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const pendingMenuGuardRef = useRef<{ expectedState: WebChatbotMenuKey | null; setAt: number } | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const creatingOrderRef = useRef(false);
  const submittingPhoneRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  type BotFlowShape = NonNullable<
    Awaited<ReturnType<typeof ktnApi.getWebConsultationCatalog>>['botFlow']
  >;
  const [botFlow, setBotFlow] = useState<BotFlowShape | null>(null);
  const botFlowRef = useRef<BotFlowShape | null>(null);
  const [recommendedCourseId, setRecommendedCourseId] = useState<string>('');
  const [queuedAt, setQueuedAt] = useState<string | null>(null);

  const buildTelegramRootReplies = (flow: BotFlowShape): ConsultationQuickReply[] =>
    [
      { id: 'FLOW_KIDS', label: flow.root_buttons.kids, payload: flow.root_buttons.kids, action: 'FLOW_KIDS' },
      {
        id: 'FLOW_GIASU',
        label: flow.root_buttons.giasu || tr('Gia sư 1:1 (Lớp 1→12)', '1-on-1 Tutoring (Grades 1–12)'),
        payload: flow.root_buttons.giasu || tr('Gia sư 1:1 (Lớp 1→12)', '1-on-1 Tutoring (Grades 1–12)'),
        action: 'FLOW_GIASU',
      },
      { id: 'FLOW_ADULT', label: flow.root_buttons.adult, payload: flow.root_buttons.adult, action: 'FLOW_ADULT' },
      {
        id: 'FLOW_SUPPORT',
        label:
          flow.root_buttons.support ||
          tr('Hỗ trợ học viên (Lịch · Nghỉ · Bù · Học phí)', 'Student Support (Leave · Makeup · Tuition)'),
        payload:
          flow.root_buttons.support ||
          tr('Hỗ trợ học viên (Lịch · Nghỉ · Bù · Học phí)', 'Student Support (Leave · Makeup · Tuition)'),
        action: 'FLOW_SUPPORT',
      },
      { id: 'FLOW_TRIAL', label: flow.root_buttons.trial, payload: flow.root_buttons.trial, action: 'FLOW_TRIAL' },
      { id: 'MENU_HANDOFF', label: flow.root_buttons.handoff, payload: flow.root_buttons.handoff, action: 'MENU_HANDOFF' },
    ].filter((item) => Boolean(item.label));

  const applyThreadSnapshot = (
    threadRes: {
      status: ConsultationStatus;
      messages: ConsultationMessage[];
      lead_meta?: ConsultationLeadMeta;
      menu?: ConsultationQuickReply[];
      advisorAssigned?: boolean;
      queuedAt?: string | null;
      verifiedCustomer?: ConsultationVerifiedCustomer | null;
      activeTicket?: ConsultationActiveTicket | null;
      orders?: Array<{
        id: string;
        orderId: string;
        amount: number;
        paymentStatus: string;
        paymentSubStatus?: string;
        approvalStatus: string;
        payment: KtnVietQrPaymentInfo | null;
      }>;
    },
    token: string,
    allowRetry: boolean
  ) => {
    setStatus(threadRes.status);
    if (Array.isArray(threadRes.orders) && threadRes.orders.length > 0) {
      const latestOrd = threadRes.orders[0];
      if (latestOrd && latestOrd.orderId) {
        setActiveOrder({
          id: latestOrd.orderId,
          amount: latestOrd.amount,
          paymentStatus: latestOrd.paymentStatus,
          paymentSubStatus: latestOrd.paymentSubStatus,
          accessStatus: latestOrd.approvalStatus,
          payment: latestOrd.payment,
        });
      }
    }
    if (threadRes.queuedAt !== undefined) {
      setQueuedAt(threadRes.queuedAt ?? null);
    }
    if (threadRes.verifiedCustomer !== undefined) {
      setVerifiedCustomer(threadRes.verifiedCustomer ?? null);
      if (threadRes.verifiedCustomer?.classes?.[0]?.code) {
        setTicketClassCode((prev) => prev || threadRes.verifiedCustomer!.classes[0].code);
      }
    }
    if (threadRes.activeTicket !== undefined) {
      setActiveTicket(threadRes.activeTicket ?? null);
    }
    if (threadRes.lead_meta?.recommended_course_id) {
      const rec = String(threadRes.lead_meta.recommended_course_id);
      setRecommendedCourseId(rec);
      setOrderCourseId(rec);
    }
    setMessages(dedupeMessagesById(threadRes.messages));
    if (threadRes.status !== 'bot') {
      pendingMenuGuardRef.current = null;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      setQuickReplies([]);
      return;
    }

    if (
      botFlowRef.current &&
      !threadRes.lead_meta?.flow_step &&
      !threadRes.lead_meta?.menu_state &&
      !threadRes.lead_meta?.recommended_course_id &&
      !(Array.isArray(threadRes.menu) && threadRes.menu.length > 0 && threadRes.messages.length > 0)
    ) {
      pendingMenuGuardRef.current = null;
      setQuickReplies(buildTelegramRootReplies(botFlowRef.current));
      return;
    }

    const guard = pendingMenuGuardRef.current;
    if (guard) {
      const elapsed = Date.now() - guard.setAt;
      const expected = guard.expectedState;
      const menu = Array.isArray(threadRes.menu) ? threadRes.menu : [];
      const caughtUp =
        elapsed > 8000 ||
        !expected ||
        (expected === 'MENU_ROOT'
          ? !threadRes.lead_meta?.menu_state &&
            menu.some((m) =>
              m.id === 'MENU_PAYMENT' ||
              m.id === 'root_payment' ||
              m.id === 'FLOW_KIDS' ||
              m.id === 'FLOW_GIASU' ||
              m.id === 'FLOW_ADULT' ||
              m.id === 'FLOW_SUPPORT'
            )
          : threadRes.lead_meta?.menu_state === expected ||
            menu.some(
              (m) =>
                (expected === 'MENU_PAYMENT' &&
                  (m.action === 'FLOW_PRE_CHECKOUT' ||
                    m.id === 'FLOW_PRE_CHECKOUT' ||
                    m.id === 'pay_pre_checkout' ||
                    m.action === 'OPEN_ORDER_FORM' ||
                    m.id === 'OPEN_ORDER_FORM' ||
                    m.id === 'pay_guide')) ||
                (expected === 'MENU_FAQ' && (m.id === 'FAQ_KIDS' || m.id === 'faq_kids')) ||
                (expected === 'MENU_NEED_PHONE' &&
                  (m.id === 'need_kids' ||
                    (m.id === 'MENU_HANDOFF' &&
                      !menu.some(
                        (item) =>
                          item.id === 'MENU_PAYMENT' ||
                          item.id === 'root_payment' ||
                          item.id === 'FLOW_PRE_CHECKOUT' ||
                          item.id === 'pay_pre_checkout' ||
                          item.id === 'OPEN_ORDER_FORM' ||
                          item.id === 'pay_guide'
                      ))))
            ));

      if (!caughtUp) {
        if (allowRetry && !retryTimerRef.current) {
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            if (!mountedRef.current) return;
            void ktnApi
              .getWebConsultationThread(token)
              .then((retryRes) => {
                if (!mountedRef.current) return;
                applyThreadSnapshot(retryRes, token, true);
              })
              .catch(() => {
                // ignore transient retry failure
              });
          }, 350);
        }
        return;
      }
      pendingMenuGuardRef.current = null;
    }

    if (Array.isArray(threadRes.menu) && threadRes.menu.length > 0) {
      setQuickReplies(threadRes.menu);
    }
  };

  const nextSyntheticId = (prefix: string) => {
    msgSeqRef.current += 1;
    const entropy =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : String(Date.now());
    return `${prefix}-${msgSeqRef.current}-${entropy}`;
  };

  useEffect(() => {
    if (!open) return;
    let active = true;

    const init = async () => {
      try {
        if (isDemoMode) {
          setCatalog([
            {
              id: '6adadba969897b0002482ca5',
              title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
              price: 360000,
              monthlyPrice: 360000,
              combo3MonthsPrice: 1080000,
            },
          ]);
          setOrderCourseId('6adadba969897b0002482ca5');
          if (messages.length === 0) {
            setMessages((prev) =>
              prev.length === 0
                ? [
                    {
                      id: 'welcome-demo',
                      sender: 'bot',
                      bot_mode: 'scripted',
                      body: tr(
                        'Chào anh/chị đến với Học Viện Khổng Tử Nhí! Anh/chị có thể chọn nhanh menu bên dưới hoặc nhắn câu hỏi để được hỗ trợ ngay.',
                        'Welcome to Little Kongzi Academy! Pick an option below or send us a question anytime.'
                      ),
                      created_at: new Date().toISOString(),
                    },
                  ]
                : prev
            );
          }
          return;
        }

        const activeSession = authUser || getStoredSession();
        const sessionToken =
          activeSession?.token && activeSession.token !== 'DEMO-MODE-ONLY'
            ? activeSession.token
            : '';
        const sessionStudentCode = (activeSession as { studentCode?: string } | null)?.studentCode;
        const hasStudentSession = Boolean(
          sessionToken &&
            (sessionStudentCode ||
              activeSession?.code ||
              activeSession?.role === 'student' ||
              activeSession?.email)
        );

        let token = webToken;
        if (!token) {
          const started = await ktnApi.startWebConsultation({
            webSessionToken: sessionToken || undefined,
          });
          if (!active) return;
          token = started.token;
          setWebToken(token);
          if (started.verifiedCustomer) {
            setVerifiedCustomer(started.verifiedCustomer);
            if (started.verifiedCustomer.classes?.[0]?.code) {
              setTicketClassCode((prev) => prev || started.verifiedCustomer!.classes[0].code);
            }
          }
          try {
            localStorage.setItem(WEB_CHAT_TOKEN_KEY, token);
          } catch {
            // ignore storage errors
          }
        }

        let [catRes, threadRes] = await Promise.all([
          ktnApi.getWebConsultationCatalog().catch(() => ({ courses: [], checkoutEnabled: true, botFlow: undefined })),
          ktnApi.getWebConsultationThread(token).catch(() => null),
        ]);
        if (!active) return;
        if (!threadRes || (hasStudentSession && !threadRes.verifiedCustomer)) {
          const restarted = await ktnApi
            .startWebConsultation({ webSessionToken: sessionToken || undefined })
            .catch(() => null);
          if (!active) return;
          if (restarted?.token) {
            token = restarted.token;
            setWebToken(token);
            if (restarted.verifiedCustomer) {
              setVerifiedCustomer(restarted.verifiedCustomer);
            }
            try {
              localStorage.setItem(WEB_CHAT_TOKEN_KEY, token);
            } catch {
              // ignore storage errors
            }
            threadRes = await ktnApi.getWebConsultationThread(token).catch(() => null);
            if (!active) return;
          }
        }
        if (!active) return;
        setCatalog(catRes.courses || []);
        setCheckoutEnabled(catRes.checkoutEnabled);
        if (catRes.botFlow) {
          botFlowRef.current = catRes.botFlow;
          setBotFlow(catRes.botFlow);
        }
        if (catRes.courses?.[0]?.id && !orderCourseId) {
          setOrderCourseId(catRes.courses[0].id);
        }
        if (threadRes) {
          applyThreadSnapshot(threadRes, token, false);
        } else if (catRes.botFlow) {
          setQuickReplies(buildTelegramRootReplies(catRes.botFlow));
        }
      } catch {
        // Keep initial quick-reply menu functional even if backend offline
      }
    };

    void init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isDemoMode]);

  useEffect(() => {
    if (!open || !webToken || isDemoMode) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const pollMs = status === 'waiting' || status === 'open' ? 2000 : 4500;
    const tick = () => {
      timer = setTimeout(() => {
        if (cancelled) return;
        if (typeof document !== 'undefined' && document.hidden) {
          tick();
          return;
        }
        void ktnApi
          .getWebConsultationThread(webToken)
          .then((res) => {
            if (cancelled) return;
            applyThreadSnapshot(res, webToken, false);
          })
          .catch(() => {
            // ignore transient poll failure
          })
          .finally(() => {
            if (!cancelled) tick();
          });
      }, pollMs);
    };
    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [open, webToken, isDemoMode, status]);

  const refreshedPaidOrderIdRef = useRef<string | null>(null);
  const applyOrderStatus = (st: {
    id: string;
    paymentStatus: string;
    paymentSubStatus?: string;
    accessStatus?: string;
    amount: number;
    currency?: string;
    courseId?: string;
    orderType?: string;
    payment?: KtnVietQrPaymentInfo | null;
  }) => {
    setActiveOrder({
      id: st.id,
      amount: st.amount,
      paymentStatus: st.paymentStatus,
      paymentSubStatus: st.paymentSubStatus,
      accessStatus: st.accessStatus || '',
      payment: st.payment ?? null,
    });
    if (st.paymentStatus === 'paid' && refreshedPaidOrderIdRef.current !== st.id) {
      refreshedPaidOrderIdRef.current = st.id;
      void useAuthStore.getState().refreshPermissions();
    }
  };

  useEffect(() => {
    if (!open || !webToken || !activeOrder?.id || isDemoMode) return;
    const isPendingStatus =
      activeOrder.paymentStatus === 'pending' ||
      activeOrder.paymentStatus === 'pending_verification';
    if (!isPendingStatus) return;

    let cancelled = false;
    let pollCount = 0;
    const maxPolls = 30;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (pollCount >= maxPolls) {
        clearInterval(timer);
        return;
      }
      pollCount += 1;
      void ktnApi
        .getWebConsultationOrderStatus(webToken, activeOrder.id)
        .then((st) => {
          if (!cancelled) applyOrderStatus(st);
        })
        .catch(() => {
          // ignore transient status poll error
        });
    }, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [open, webToken, activeOrder?.id, activeOrder?.paymentStatus, isDemoMode]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length]);

  const sendMessage = async (
    body: string,
    menuAction?: string,
    lead?: {
      targetGroup?: string;
      phone?: string;
      goal?: string;
      timeslot?: string;
      name?: string;
    }
  ) => {
    const clean = body.trim();
    if (!clean) return;

    if (!menuAction || menuAction === 'MENU_HANDOFF' || Boolean(lead?.phone)) {
      pendingMenuGuardRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    const optimisticUserMsg: ConsultationMessage = {
      id: nextSyntheticId('local'),
      sender: 'customer',
      body: clean,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => appendUniqueMessage(prev, optimisticUserMsg));
    setSending(true);

    try {
      if (isDemoMode) {
        const isHandoff = menuAction === 'MENU_HANDOFF';
        const isPreCheckout = menuAction === 'FLOW_PRE_CHECKOUT';
        if (isHandoff) {
          setStatus('waiting');
          setQuickReplies([]);
        } else if (isPreCheckout) {
          setQuickReplies([
            {
              id: 'MENU_HANDOFF',
              label: tr('Trò chuyện với tư vấn viên trước', 'Talk to advisor first'),
              payload: tr('Trò chuyện với tư vấn viên trước', 'Talk to advisor first'),
              action: 'MENU_HANDOFF',
            },
            {
              id: 'OPEN_ORDER_FORM',
              label: tr('Đã rõ · Gửi mã QR chuyển khoản', 'Ready · Show VietQR'),
              payload: 'OPEN_ORDER_FORM',
              action: 'OPEN_ORDER_FORM',
            },
            {
              id: 'back_root',
              label: tr('Menu chính', 'Main menu'),
              payload: 'MENU_ROOT',
              action: 'MENU_ROOT',
            },
          ]);
        }
        const botMsg: ConsultationMessage = {
          id: nextSyntheticId('demo-bot'),
          sender: 'bot',
          bot_mode: menuAction ? 'scripted' : 'ai',
          ai_mode: menuAction ? 'scripted' : 'simulated',
          body: isHandoff
            ? tr(
                'Em đã chuyển yêu cầu sang tư vấn viên KTN hỗ trợ trực tiếp cho anh/chị ạ.',
                'I have forwarded your request to a Little Kongzi Academy advisor for direct support.'
              )
            : isPreCheckout
            ? tr(
                'Dạ trước khi chuyển khoản đăng ký, anh/chị muốn trò chuyện trực tiếp thêm với tư vấn viên trước khi chuyển khoản, hay anh/chị đã rõ và không còn câu hỏi gì nữa để em gửi mã QR chuyển khoản và đăng ký khóa học tự động luôn ạ?',
                'Before you transfer, would you like to chat with an advisor first, or are you ready to receive the VietQR code and complete registration?'
              )
            : menuAction
            ? tr(
                `KTN đã ghi nhận lựa chọn "${clean}". Anh/chị có thể để lại SĐT hoặc chọn mục tiếp theo.`,
                `Little Kongzi Academy noted your choice "${clean}". You can leave your phone number or pick the next option.`
              )
            : tr(
                'Khổng Tử Nhí có lộ trình cho trẻ em (YCT/Kids) và người đi làm 1:1. Anh/chị có thể để lại SĐT để nhận tư vấn chi tiết.',
                'Little Kongzi Academy offers kids (YCT/Kids) and 1-on-1 adult tracks. Leave your phone number for personalized advice.'
              ),
          created_at: new Date().toISOString(),
        };
        setMessages((prev) => appendUniqueMessage(prev, botMsg));
        return;
      }

      let token = webToken;
      if (!token) {
        const activeSession = authUser || getStoredSession();
        const sessionToken =
          activeSession?.token && activeSession.token !== 'DEMO-MODE-ONLY'
            ? activeSession.token
            : undefined;
        const started = await ktnApi.startWebConsultation({ webSessionToken: sessionToken });
        token = started.token;
        setWebToken(token);
        if (started.verifiedCustomer) setVerifiedCustomer(started.verifiedCustomer);
        try {
          localStorage.setItem(WEB_CHAT_TOKEN_KEY, token);
        } catch {
          // ignore
        }
      }

      const requestId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : nextSyntheticId('req');
      const res = await ktnApi.sendWebConsultationMessage(token, {
        body: clean,
        requestId,
        menuAction,
        lang,
        lead,
      });

      if (res.status) setStatus(res.status);
      if (res.status && res.status !== 'bot') {
        pendingMenuGuardRef.current = null;
        setQuickReplies([]);
      } else if (Array.isArray(res.menu) && res.menu.length > 0) {
        if (res.reply) pendingMenuGuardRef.current = null;
        setQuickReplies(res.menu);
      }
      if (res.reply) {
        pendingMenuGuardRef.current = null;
        setMessages((prev) => appendUniqueMessage(prev, res.reply!));
        if (!Array.isArray(res.menu) || res.menu.length === 0) {
          const threadRes = await ktnApi.getWebConsultationThread(token);
          applyThreadSnapshot(threadRes, token, true);
        }
      } else {
        const threadRes = await ktnApi.getWebConsultationThread(token);
        applyThreadSnapshot(threadRes, token, true);
        const lastMsg = threadRes.messages[threadRes.messages.length - 1];
        if (threadRes.status === 'bot' && (!lastMsg || lastMsg.sender === 'customer')) {
          setTimeout(() => {
            if (!mountedRef.current) return;
            void ktnApi
              .getWebConsultationThread(token)
              .then((r) => {
                if (mountedRef.current) applyThreadSnapshot(r, token, true);
              })
              .catch(() => {});
          }, 550);
        }
      }
    } catch (err) {
      addToast({
        title: tr('Không gửi được tin nhắn', 'Failed to send message'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setSending(false);
    }
  };

  const handleQuickReply = (qr: ConsultationQuickReply) => {
    const action =
      qr.action ||
      (qr.payload === 'OPEN_ORDER_FORM' || qr.id === 'pay_guide'
        ? 'OPEN_ORDER_FORM'
        : qr.id.startsWith('FLOW_')
          ? qr.id
          : qr.payload === 'MENU_ROOT' || qr.id === 'back_root'
            ? 'MENU_ROOT'
            : qr.id.startsWith('MENU_FAQ') || qr.id.startsWith('FAQ_')
              ? 'MENU_FAQ'
              : qr.id);
    if (action === 'OPEN_VERIFY_FORM') {
      setShowVerifyForm(true);
      setShowTicketForm(false);
      return;
    }
    if (action === 'OPEN_TICKET_FORM') {
      setShowTicketForm(true);
      setShowVerifyForm(false);
      return;
    }
    if (action === 'OPEN_ORDER_FORM') {
      if (recommendedCourseId && catalog.some((c) => c.id === recommendedCourseId)) {
        setOrderCourseId(recommendedCourseId);
      }
      setShowOrderForm(true);
      return;
    }
    if (action.startsWith('FLOW_')) {
      pendingMenuGuardRef.current = null;
      void sendMessage(qr.payload || qr.label || action, action);
      return;
    }
    if (action === 'MENU_NEED_PHONE') {
      setShowNeedPhoneForm(true);
    }
    if (
      action === 'MENU_ROOT' ||
      action === 'MENU_FAQ' ||
      action === 'MENU_NEED_PHONE' ||
      action === 'MENU_PAYMENT'
    ) {
      pendingMenuGuardRef.current = { expectedState: action as WebChatbotMenuKey, setAt: Date.now() };
      setQuickReplies(buildQuickReplyMenu(action as WebChatbotMenuKey, lang));
    }
    if (qr.payload && (qr.payload !== 'MENU_ROOT' || (!isDemoMode && action === 'MENU_ROOT'))) {
      void sendMessage(qr.payload, action);
    }
  };

  const handleSubmitNeedPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingPhoneRef.current || sending) return;
    setPhoneError(null);
    if (!validateVnPhone(needPhone)) {
      setPhoneError(
        tr('Số điện thoại Việt Nam chưa hợp lệ (vd: 0901234567).', 'Invalid VN phone number.')
      );
      return;
    }
    submittingPhoneRef.current = true;
    try {
      const normalizedPhone = normalizeVnPhone(needPhone);
      const trimmedGoal = needNote.trim();
      const summary = tr(
        `Nhu cầu: ${needTarget}${trimmedGoal ? ` - ${trimmedGoal}` : ''} | SĐT: ${needPhone.trim()}`,
        `Interest: ${needTarget}${trimmedGoal ? ` - ${trimmedGoal}` : ''} | Phone: ${needPhone.trim()}`
      );
      await sendMessage(summary, 'MENU_NEED_PHONE', {
        targetGroup: needTarget,
        phone: normalizedPhone,
        ...(trimmedGoal ? { goal: trimmedGoal } : {}),
      });
      setShowNeedPhoneForm(false);
    } finally {
      submittingPhoneRef.current = false;
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingOrderRef.current) return;
    setOrderError(null);
    if (!orderName.trim()) {
      setOrderError(tr('Vui lòng nhập họ tên.', 'Please enter your name.'));
      return;
    }
    if (!validateVnPhone(orderPhone)) {
      setOrderError(tr('Số điện thoại Việt Nam chưa hợp lệ.', 'Invalid VN phone number.'));
      return;
    }
    creatingOrderRef.current = true;
    setCreatingOrder(true);
    try {
      const requestId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : nextSyntheticId('req');
      if (isDemoMode) {
        const id = `ORD-${String(Date.now()).slice(-6)}`;
        const demoCourse = catalog.find((c) => c.id === orderCourseId) || catalog[0];
        const demoAmount = demoCourse?.isBundle
          ? (demoCourse.price || 2990000)
          : orderDurationPreset === '3m'
            ? (demoCourse?.combo3MonthsPrice || 1080000)
            : (demoCourse?.monthlyPrice || demoCourse?.price || 360000);
        setActiveOrder({
          id,
          amount: demoAmount,
          paymentStatus: 'pending_verification',
          accessStatus: 'pending',
          payment: {
            bankId: 'MB',
            bankName: 'MB Bank',
            accountNo: '0909123456',
            accountName: 'HOC VIEN KHONG TU NHI',
            amount: demoAmount,
            transferContent: `KTN ${id}`,
            qrUrl: `https://img.vietqr.io/image/MB-0909123456-compact2.png?amount=${demoAmount}&addInfo=KTN%20${id}`,
          },
        });
        setShowOrderForm(false);
        return;
      }

      let token = webToken;
      if (!token) {
        const activeSession = authUser || getStoredSession();
        const sessionToken =
          activeSession?.token && activeSession.token !== 'DEMO-MODE-ONLY'
            ? activeSession.token
            : undefined;
        const started = await ktnApi.startWebConsultation({ webSessionToken: sessionToken });
        token = started.token;
        setWebToken(token);
        if (started.verifiedCustomer) setVerifiedCustomer(started.verifiedCustomer);
        try {
          localStorage.setItem(WEB_CHAT_TOKEN_KEY, token);
        } catch {
          // ignore
        }
      }
      const selectedCat = catalog.find((c) => c.id === orderCourseId) || catalog[0];
      const created = await ktnApi.createWebConsultationOrder(token, {
        courseId: orderCourseId || catalog[0]?.id || '',
        ...(selectedCat && !selectedCat.isBundle ? { durationPreset: orderDurationPreset } : {}),
        name: orderName.trim(),
        email: orderEmail.trim(),
        phone: normalizeVnPhone(orderPhone),
        requestId,
      });
      setActiveOrder({
        id: created.id,
        amount: created.amount,
        paymentStatus: 'pending_verification',
        accessStatus: 'pending',
        payment: created.payment,
      });
      setShowOrderForm(false);
    } catch (err) {
      setOrderError(
        err instanceof Error ? err.message : tr('Không tạo được đơn.', 'Order failed.')
      );
    } finally {
      creatingOrderRef.current = false;
      setCreatingOrder(false);
    }
  };

  const ensureActiveWebToken = async (): Promise<string> => {
    if (webToken) return webToken;
    const activeSession = authUser || getStoredSession();
    const sessionToken =
      activeSession?.token && activeSession.token !== 'DEMO-MODE-ONLY'
        ? activeSession.token
        : undefined;
    const started = await ktnApi.startWebConsultation({ webSessionToken: sessionToken });
    setWebToken(started.token);
    if (started.verifiedCustomer) setVerifiedCustomer(started.verifiedCustomer);
    try {
      localStorage.setItem(WEB_CHAT_TOKEN_KEY, started.token);
    } catch {
      // ignore
    }
    return started.token;
  };

  const handleVerifyCustomerPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyingPhone) return;
    setVerifyFeedback(null);
    if (!validateVnPhone(verifyPhone)) {
      setVerifyFeedback(
        tr('Số điện thoại Việt Nam chưa hợp lệ (vd: 0912345678).', 'Invalid Vietnamese phone number.')
      );
      return;
    }
    if (isDemoMode) {
      setVerifiedCustomer({
        name: 'Bé Nguyễn Hoàng Ngân',
        studentCode: 'KTN-2026-089',
        maskedPhone: `${normalizeVnPhone(verifyPhone).slice(0, 3)}***${normalizeVnPhone(verifyPhone).slice(-4)}`,
        classes: [{ code: 'YCT2-04', name: 'YCT 2 Nhóm 4', scheduleText: 'T3, T6 · 19:30–20:45' }],
        onlineCourses: [],
        recentOrders: [],
      });
      setShowVerifyForm(false);
      return;
    }
    setVerifyingPhone(true);
    try {
      const token = await ensureActiveWebToken();
      const res = await ktnApi.verifyWebConsultationPhone(token, {
        phone: normalizeVnPhone(verifyPhone),
      });
      if (res.verified && res.customer) {
        setVerifiedCustomer(res.customer);
        if (res.customer.classes?.[0]?.code) {
          setTicketClassCode((prev) => prev || res.customer!.classes[0].code);
        }
        setShowVerifyForm(false);
        setVerifyPhone('');
        setVerifyFeedback(null);
      } else {
        setVerifyFeedback(
          res.message ||
            tr(
              'Chưa tìm thấy hồ sơ học viên theo SĐT này.',
              'No student profile matched this phone number.'
            )
        );
      }
    } catch (err) {
      setVerifyFeedback(err instanceof Error ? err.message : tr('Xác minh thất bại.', 'Verification failed.'));
    } finally {
      setVerifyingPhone(false);
    }
  };

  const handleCreateSupportTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingTicket) return;
    setTicketError(null);
    const cleanSummary = ticketSummary.trim();
    if (!cleanSummary) {
      setTicketError(tr('Vui lòng nhập nội dung yêu cầu hỗ trợ.', 'Please enter support summary.'));
      return;
    }
    if (ticketPhone.trim() && !validateVnPhone(ticketPhone)) {
      setTicketError(tr('SĐT liên hệ chưa hợp lệ.', 'Invalid phone number.'));
      return;
    }
    if (isDemoMode) {
      setActiveTicket({
        ticketCode: 'KTN-DEMO01',
        category: ticketCategory,
        priority: ticketCategory === 'khieu_nai' ? 'urgent' : 'normal',
        status: 'waiting',
        slaDueAt: new Date(Date.now() + 240 * 60000).toISOString(),
      });
      setStatus('waiting');
      setShowTicketForm(false);
      setTicketSummary('');
      return;
    }
    setCreatingTicket(true);
    try {
      const token = await ensureActiveWebToken();
      const res = await ktnApi.createWebConsultationTicket(token, {
        category: ticketCategory,
        summary: cleanSummary,
        preferredDate: ticketPreferredDate.trim() || undefined,
        classCode: ticketClassCode.trim() || undefined,
        phone: ticketPhone.trim() ? normalizeVnPhone(ticketPhone) : undefined,
      });
      setActiveTicket(res.ticket);
      setStatus((res.ticket.status as ConsultationStatus) || 'waiting');
      setShowTicketForm(false);
      setTicketSummary('');
      const catMeta = getSupportCategoryMeta(res.ticket.category, lang);
      setMessages((prev) =>
        appendUniqueMessage(prev, {
          id: nextSyntheticId('ticket'),
          sender: 'system',
          body: tr(
            `Đã tạo phiếu hỗ trợ ${res.ticket.ticketCode} (${catMeta.label}): "${cleanSummary}". Tư vấn viên sẽ phản hồi sớm nhất ạ.`,
            `Created support request ${res.ticket.ticketCode} (${catMeta.label}): "${cleanSummary}".`
          ),
          created_at: new Date().toISOString(),
        })
      );
      void ktnApi
        .getWebConsultationThread(token)
        .then((threadRes) => applyThreadSnapshot(threadRes, token, false))
        .catch(() => {});
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : tr('Không gửi được yêu cầu hỗ trợ.', 'Could not submit request.'));
    } finally {
      setCreatingTicket(false);
    }
  };

  const handleStartNewConversation = async () => {
    if (resettingChat || sending) return;
    setResettingChat(true);
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    pendingMenuGuardRef.current = null;
    try {
      try {
        localStorage.removeItem(WEB_CHAT_TOKEN_KEY);
      } catch {
        // ignore
      }
      setWebToken('');
      setMessages([]);
      setStatus('bot');
      setActiveOrder(null);
      setActiveTicket(null);
      setVerifiedCustomer(null);
      setRecommendedCourseId('');
      setQueuedAt(null);
      setShowVerifyForm(false);
      setShowTicketForm(false);
      setShowNeedPhoneForm(false);
      setShowOrderForm(false);
      setVerifyFeedback(null);
      setTicketError(null);
      setPhoneError(null);
      setOrderError(null);
      setQuickReplies(
        botFlowRef.current
          ? buildTelegramRootReplies(botFlowRef.current)
          : buildQuickReplyMenu('MENU_ROOT', lang)
      );

      if (isDemoMode) return;

      const activeSession = authUser || getStoredSession();
      const sessionToken =
        activeSession?.token && activeSession.token !== 'DEMO-MODE-ONLY'
          ? activeSession.token
          : '';
      const started = await ktnApi.startWebConsultation({
        webSessionToken: sessionToken || undefined,
      });
      if (!mountedRef.current) return;
      setWebToken(started.token);
      if (started.verifiedCustomer) {
        setVerifiedCustomer(started.verifiedCustomer);
        if (started.verifiedCustomer.classes?.[0]?.code) {
          setTicketClassCode((prev) => prev || started.verifiedCustomer!.classes[0].code);
        }
      }
      try {
        localStorage.setItem(WEB_CHAT_TOKEN_KEY, started.token);
      } catch {
        // ignore
      }
      const threadRes = await ktnApi.getWebConsultationThread(started.token).catch(() => null);
      if (mountedRef.current && threadRes) {
        applyThreadSnapshot(threadRes, started.token, false);
      }
    } catch (err) {
      addToast({
        title: tr('Không thể tạo hội thoại mới', 'Could not start new conversation'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      if (mountedRef.current) setResettingChat(false);
    }
  };

  const renderBotBadge = (msg: ConsultationMessage) => {
    if (msg.sender !== 'bot') return null;
    if (msg.bot_mode === 'handoff') {
      return (
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-950">
          {tr('Đã chuyển tư vấn viên', 'Transferred to advisor')}
        </span>
      );
    }
    return null;
  };

  const panelBody = (
    <div
      data-testid="web-chatbot-panel"
      className={`flex min-w-0 max-w-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl ${
        mode === 'page'
          ? 'mx-auto h-[calc(100dvh-16px)] max-h-[820px] w-full max-w-2xl'
          : mobileRaised
            ? 'h-[min(540px,calc(100dvh-196px))] lg:h-[min(540px,calc(100dvh-96px))] w-[min(358px,calc(100vw-24px))] sm:w-[390px]'
            : 'h-[min(540px,calc(100dvh-96px))] w-[min(358px,calc(100vw-24px))] sm:w-[390px]'
      }`}
    >
      {/* Header */}
      <div className="flex min-w-0 items-center justify-between gap-2 bg-gradient-to-r from-red-900 to-red-800 px-3.5 py-2.5 text-white">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-400 font-display text-xs font-extrabold text-stone-950">
            KTN
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-xs font-extrabold">
              {tr('Trợ lý Tư vấn & Hỗ trợ KTN', 'KTN Support & Advisory')}
            </p>
            <p className="truncate text-[10px] text-red-100">
              {status === 'waiting' || status === 'open'
                ? tr('Đang kết nối tư vấn viên', 'Connected with advisor')
                : tr('Giờ làm việc · Phản hồi 5–15 phút', 'Working hours · Reply in 5–15m')}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="web-chatbot-new-chat-btn"
            disabled={resettingChat || sending}
            onClick={() => void handleStartNewConversation()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 disabled:opacity-50"
            title={tr('Cuộc trò chuyện mới', 'New conversation')}
            aria-label={tr('Cuộc trò chuyện mới', 'New conversation')}
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${resettingChat ? 'animate-spin' : ''}`} />
            <span className="sr-only">{tr('Mới', 'New')}</span>
          </button>
          <button
            type="button"
            data-testid="web-chatbot-verify-trigger"
            onClick={() => {
              setShowVerifyForm((prev) => !prev);
              setShowTicketForm(false);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2 text-[10px] font-bold text-white hover:bg-white/20"
            title={tr('Xác minh SĐT học viên', 'Verify phone')}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>{verifiedCustomer ? tr('Đã XM', 'Verified') : tr('Xác minh', 'Verify')}</span>
          </button>
          <button
            type="button"
            data-testid="web-chatbot-need-phone-toggle"
            onClick={() => setShowNeedPhoneForm((prev) => !prev)}
            className="rounded-lg p-1.5 text-red-100 hover:bg-white/15"
            aria-label={tr('Để lại SĐT nếu bận', 'Leave phone if busy')}
            title={tr('Để lại SĐT nếu bận', 'Leave phone if busy')}
          >
            <Phone className="h-3.5 w-3.5" />
          </button>
          {mode === 'floating' && (
            <button
              type="button"
              data-testid="web-chatbot-close-btn"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-red-100 hover:bg-white/15"
              aria-label={tr('Đóng', 'Close')}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="min-w-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto bg-[#FAF8F5] p-3 text-xs">
        {verifiedCustomer && (
          <div
            data-testid="web-chatbot-verified-card"
            className="min-w-0 max-w-full rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-[11px] text-emerald-950 [overflow-wrap:anywhere]"
          >
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 font-extrabold text-emerald-900">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>{verifiedCustomer.name}</span>
              </span>
              {verifiedCustomer.studentCode && (
                <span className="rounded border border-emerald-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-900">
                  {verifiedCustomer.studentCode}
                </span>
              )}
            </div>
            {verifiedCustomer.classes?.[0] && (
              <p className="mt-1 text-[10px] font-semibold text-emerald-900">
                {verifiedCustomer.classes[0].code}
                {verifiedCustomer.classes[0].scheduleText ? ` · ${verifiedCustomer.classes[0].scheduleText}` : ''}
              </p>
            )}
          </div>
        )}

        {activeTicket && (
          <div
            data-testid="web-chatbot-active-ticket"
            className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-950 [overflow-wrap:anywhere]"
          >
            <span className="inline-flex items-center gap-1 font-bold">
              <Ticket className="h-3.5 w-3.5 shrink-0 text-amber-800" />
              <span className="font-mono">{activeTicket.ticketCode}</span>
            </span>
            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
              {getSupportCategoryMeta(activeTicket.category, lang).label}
            </span>
          </div>
        )}

        {messages.length === 0 && !activeOrder && !showNeedPhoneForm && !showOrderForm && !showVerifyForm && !showTicketForm && (
          <div className="flex min-w-0 justify-start" data-testid="web-chatbot-welcome">
            <div className="min-w-0 max-w-[88%] rounded-2xl border border-stone-200 bg-white px-3 py-2 text-stone-900 shadow-2xs [overflow-wrap:anywhere]">
              <div className="mb-1 flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-red-700" />
                <span className="text-[10px] font-bold text-stone-600">{tr('Trợ lý KTN', 'KTN Assistant')}</span>
              </div>
              <p className="leading-relaxed">
                {botFlow?.welcome_message ||
                  tr(
                    'Xin chào anh/chị! Anh/chị cần tư vấn khóa học hay hỗ trợ lịch học, nghỉ học, học bù, học phí ạ? Nhắn trực tiếp hoặc dùng nút hỗ trợ ngay bên dưới nhé.',
                    'Hello! Ask about KTN courses or student support directly below.'
                  )}
              </p>
            </div>
          </div>
        )}
        {messages.map((msg) => {
          const isCustomer = msg.sender === 'customer';
          const qrMatch = !isCustomer ? /(https:\/\/img\.vietqr\.io\/[^\s)]+)/.exec(msg.body || '') : null;
          const inlineQrUrl = qrMatch && isSafeVietQrUrl(qrMatch[1]) ? qrMatch[1] : null;
          return (
            <div
              key={msg.id}
              data-testid={`web-chatbot-msg-${msg.id}`}
              className={`flex min-w-0 max-w-full ${isCustomer ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`min-w-0 max-w-[85%] break-words rounded-2xl px-3 py-2 shadow-2xs [overflow-wrap:anywhere] ${
                  isCustomer
                    ? 'bg-red-800 text-white'
                    : 'border border-stone-200 bg-white text-stone-900'
                }`}
              >
                {!isCustomer && (
                  <div className="mb-1 flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-red-700" />
                    <span className="text-[10px] font-bold text-stone-600">
                      {msg.sender === 'bot'
                        ? tr('Trợ lý KTN', 'KTN Assistant')
                        : msg.sender === 'system'
                          ? tr('Thông báo', 'Notice')
                          : tr('Tư vấn viên', 'Advisor')}
                    </span>
                    {renderBotBadge(msg)}
                  </div>
                )}
                <p className="whitespace-pre-wrap break-words leading-relaxed [overflow-wrap:anywhere]">
                  {inlineQrUrl ? msg.body.replace(/VietQR:\s*https:\/\/\S+/gi, '').trim() : msg.body}
                </p>
                {inlineQrUrl && (
                  <div className="mt-2 space-y-1.5 rounded-xl border border-stone-200 bg-white p-2 text-stone-800">
                    <img
                      src={inlineQrUrl}
                      alt={tr('Mã QR chuyển khoản', 'Transfer QR code')}
                      className="h-36 w-36 rounded-lg object-contain"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => { try { void Promise.resolve(navigator.clipboard?.writeText?.(msg.body)).catch(() => undefined); } catch { /* ignore */ } }}
                        className="rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                      >
                        {tr('Sao chép thông tin CK', 'Copy transfer info')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {status === 'waiting' &&
          queuedAt &&
          !messages.some((m) => m.sender === 'advisor' || m.sender === 'manager') &&
          Date.now() - Date.parse(queuedAt) > 60000 &&
          !showNeedPhoneForm && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
              <span>{tr('Tư vấn viên đang bận một chút...', 'Advisors are briefly busy...')}</span>
              <button
                type="button"
                onClick={() => setShowNeedPhoneForm(true)}
                className="rounded-lg bg-amber-700 px-2.5 py-1 font-bold text-white hover:bg-amber-800"
              >
                {tr('Để lại SĐT nếu bận', 'Leave phone')}
              </button>
            </div>
          )}

        {/* Active VietQR Order Status Card */}
        {activeOrder && (
          <div
            data-testid="web-chatbot-order-card"
            className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-xs shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono font-extrabold text-red-900">{activeOrder.id}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                <CheckCircle2 className="h-3 w-3" />
                <span>
                  {activeOrder.paymentStatus === 'paid'
                    ? tr('Đã thanh toán', 'Paid')
                    : activeOrder.paymentStatus === 'pending_verification'
                      ? tr('Chờ chuyển khoản', 'Pending')
                      : activeOrder.paymentStatus === 'refunded'
                        ? tr('Đã hoàn tiền', 'Refunded')
                        : activeOrder.paymentStatus === 'cancelled'
                          ? tr('Đã hủy', 'Cancelled')
                          : activeOrder.paymentStatus}
                </span>
                <span className="sr-only">{activeOrder.paymentStatus}</span>
              </span>
            </div>
            <p className="mt-1 font-bold text-stone-900">{formatVnd(activeOrder.amount)}</p>
            {activeOrder.payment && isSafeVietQrUrl(activeOrder.payment.qrUrl) && (
              <div className="mt-2 flex items-center gap-2.5">
                <img
                  src={activeOrder.payment.qrUrl}
                  alt={tr(`Mã QR ${activeOrder.id}`, `QR ${activeOrder.id}`)}
                  className="h-24 w-24 rounded-xl border border-stone-200 bg-white object-contain p-1"
                />
                <div className="space-y-0.5 text-[11px] text-stone-800">
                  <p className="font-bold">{activeOrder.payment.bankName}</p>
                  <p className="font-mono">
                    {activeOrder.payment.accountNo || activeOrder.payment.accountNumber}
                  </p>
                  <p className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-bold text-amber-950">
                    {activeOrder.payment.transferContent}
                  </p>
                </div>
              </div>
            )}
            {!isDemoMode && webToken && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {activeOrder.paymentStatus !== 'paid' && activeOrder.paymentSubStatus !== 'customer_reported' && (
                  <button
                    type="button"
                    data-testid="web-chatbot-confirm-transfer-btn"
                    disabled={confirmingTransfer}
                    onClick={() => {
                      if (confirmingTransfer) return;
                      setConfirmingTransfer(true);
                      void ktnApi
                        .confirmWebConsultationTransfer(webToken, activeOrder.id)
                        .then((res) => {
                          setActiveOrder({
                            ...activeOrder,
                            paymentSubStatus: res.paymentSubStatus || 'customer_reported',
                          });
                          addToast({
                            title: tr('Đã báo chuyển khoản tới trung tâm', 'Transfer reported'),
                            variant: 'success',
                          });
                        })
                        .catch((err) => {
                          addToast({
                            title: tr('Chưa gửi được xác nhận chuyển khoản', 'Confirm failed'),
                            description: err instanceof Error ? err.message : undefined,
                            variant: 'error',
                          });
                        })
                        .finally(() => setConfirmingTransfer(false));
                    }}
                    className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {confirmingTransfer
                      ? tr('Đang báo...', 'Sending...')
                      : tr('Tôi đã chuyển khoản', 'I have transferred')}
                  </button>
                )}
                {activeOrder.paymentSubStatus === 'customer_reported' && activeOrder.paymentStatus !== 'paid' && (
                  <span className="rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    {tr('Đã báo CK · Chờ đối soát 5–15p', 'Transfer reported')}
                  </span>
                )}
                <button
                  type="button"
                  data-testid="web-chatbot-refresh-order-btn"
                  onClick={() => {
                    void ktnApi
                      .getWebConsultationOrderStatus(webToken, activeOrder.id)
                      .then((st) => applyOrderStatus(st))
                      .catch((err) => {
                        addToast({
                          title: tr(
                            'Không kiểm tra được trạng thái thanh toán',
                            'Failed to refresh payment status'
                          ),
                          description: err instanceof Error ? err.message : undefined,
                          variant: 'error',
                        });
                      });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-900 hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{tr('Kiểm tra trạng thái thanh toán', 'Refresh payment status')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Need & VN Phone Capture Form */}
        {showNeedPhoneForm && (
          <form
            onSubmit={handleSubmitNeedPhone}
            data-testid="web-chatbot-need-phone-form"
            className="space-y-2 rounded-2xl border border-stone-200 bg-white p-3"
          >
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1 font-bold text-stone-900">
                <Phone className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('Để lại nhu cầu & SĐT', 'Leave Need & Phone')}</span>
              </p>
              <button
                type="button"
                onClick={() => setShowNeedPhoneForm(false)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {phoneError && <p className="font-semibold text-red-700">{phoneError}</p>}
            <select
              value={needTarget}
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => setNeedTarget(e.target.value)}
              className="sr-only"
            >
              <option value="Lớp cho bé (5-12 tuổi)">{tr('Lớp cho bé (5-12 tuổi)', 'Kids (5-12y)')}</option>
              <option value="Người đi làm 1:1">{tr('Người đi làm 1:1', 'Working Adults 1:1')}</option>
              <option value="Ôn thi HSK / YCT">{tr('Ôn thi HSK / YCT', 'HSK / YCT Prep')}</option>
            </select>
            <div className="flex flex-wrap gap-1.5">
              {[
                { val: 'Lớp cho bé (5-12 tuổi)', label: tr('Lớp cho bé (5-12 tuổi)', 'Kids (5-12y)') },
                { val: 'Người đi làm 1:1', label: tr('Người đi làm 1:1', 'Adults 1:1') },
                { val: 'Ôn thi HSK / YCT', label: tr('Ôn thi HSK / YCT', 'HSK / YCT') },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setNeedTarget(opt.val)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    needTarget === opt.val
                      ? 'border-red-800 bg-red-800 text-white'
                      : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <input
              type="tel"
              inputMode="numeric"
              data-testid="web-chatbot-phone-input"
              value={needPhone}
              onChange={(e) => setNeedPhone(e.target.value)}
              placeholder="0901234567"
              className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-base sm:text-xs"
            />
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1">
                {[
                  tr('Tối trong tuần', 'Weekday evenings'),
                  tr('Cuối tuần', 'Weekends'),
                  tr('Cần tư vấn ngay', 'Call me soon'),
                ].map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setNeedNote(slot)}
                    className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                      needNote === slot
                        ? 'border-amber-500 bg-amber-50 text-amber-950'
                        : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                    }`}
                  >
                    + {slot}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={needNote}
                onChange={(e) => setNeedNote(e.target.value)}
                placeholder={tr('Mục tiêu hoặc khung giờ mong muốn...', 'Goal or preferred schedule...')}
                className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-base sm:text-xs"
              />
            </div>
            <button
              type="submit"
              data-testid="web-chatbot-phone-submit-btn"
              disabled={sending}
              className="w-full rounded-xl bg-red-800 py-1.5 font-bold text-white hover:bg-red-900 disabled:opacity-50"
            >
              {tr('Gửi thông tin tư vấn', 'Submit Need & Phone')}
            </button>
          </form>
        )}

        {/* VietQR Order Form */}
        {showOrderForm && checkoutEnabled && (
          <form
            onSubmit={handleCreateOrder}
            data-testid="web-chatbot-order-form"
            className="space-y-2 rounded-2xl border border-stone-200 bg-white p-3"
          >
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1 font-bold text-stone-900">
                <QrCode className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('Đăng ký & nhận mã QR chuyển khoản', 'Register & Get Transfer QR')}</span>
              </p>
              <button
                type="button"
                onClick={() => setShowOrderForm(false)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {orderError && <p className="font-semibold text-red-700">{orderError}</p>}
            <select
              value={orderCourseId}
              onChange={(e) => setOrderCourseId(e.target.value)}
              className="w-full rounded-lg border border-stone-200 px-2 py-1.5 text-xs"
            >
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({formatVnd(c.price)})
                </option>
              ))}
            </select>
            {!(catalog.find((c) => c.id === orderCourseId) || catalog[0])?.isBundle && (
              <div className="grid grid-cols-2 gap-1.5" data-testid="web-chatbot-order-duration-picker">
                {(['1m', '3m'] as const).map((preset) => {
                  const selCourse = catalog.find((c) => c.id === orderCourseId) || catalog[0];
                  const m1 = selCourse?.monthlyPrice || selCourse?.price || 360000;
                  const m3 = selCourse?.combo3MonthsPrice || m1 * 3;
                  const pAmount = preset === '3m' ? m3 : m1;
                  return (
                    <button
                      key={preset}
                      type="button"
                      data-testid={`web-chatbot-order-duration-${preset}`}
                      onClick={() => setOrderDurationPreset(preset)}
                      className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-bold ${
                        orderDurationPreset === preset
                          ? 'border-red-800 bg-red-50 text-red-900'
                          : 'border-stone-200 bg-white text-stone-700'
                      }`}
                    >
                      {preset === '3m' ? tr('Gói 3 tháng', '3 months') : tr('Gói 1 tháng', '1 month')} · {formatVnd(pAmount)}
                    </button>
                  );
                })}
              </div>
            )}
            <input
              type="text"
              data-testid="web-chatbot-order-name-input"
              value={orderName}
              onChange={(e) => setOrderName(e.target.value)}
              placeholder={tr('Họ tên học viên / phụ huynh', 'Full name')}
              className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-base sm:text-xs"
            />
            <input
              type="email"
              data-testid="web-chatbot-order-email-input"
              value={orderEmail}
              onChange={(e) => setOrderEmail(e.target.value)}
              placeholder="email@example.com"
              className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-base sm:text-xs"
            />
            <input
              type="tel"
              inputMode="numeric"
              data-testid="web-chatbot-order-phone-input"
              value={orderPhone}
              onChange={(e) => setOrderPhone(e.target.value)}
              placeholder="0901234567"
              className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-base sm:text-xs"
            />
            <button
              type="submit"
              data-testid="web-chatbot-order-submit-btn"
              disabled={creatingOrder}
              className="w-full rounded-xl bg-red-800 py-1.5 font-bold text-white hover:bg-red-900 disabled:opacity-50"
            >
              {tr('Tạo mã QR chuyển khoản', 'Generate Transfer QR')}
            </button>
          </form>
        )}

        {/* Direct Phone Verification Form */}
        {showVerifyForm && (
          <form
            onSubmit={handleVerifyCustomerPhone}
            data-testid="web-chatbot-verify-form"
            className="min-w-0 max-w-full space-y-2 rounded-2xl border border-stone-200 bg-white p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1 font-bold text-stone-900">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                <span>{tr('Xác minh SĐT học viên / phụ huynh', 'Verify Student / Parent Phone')}</span>
              </p>
              <button
                type="button"
                onClick={() => setShowVerifyForm(false)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {verifyFeedback && <p className="font-semibold text-amber-800">{verifyFeedback}</p>}
            <input
              type="tel"
              data-testid="web-chatbot-verify-phone-input"
              value={verifyPhone}
              onChange={(e) => setVerifyPhone(e.target.value)}
              placeholder="0912345678"
              className="min-h-[36px] w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-sm sm:text-xs"
            />
            <button
              type="submit"
              data-testid="web-chatbot-verify-submit"
              disabled={verifyingPhone}
              className="min-h-[36px] w-full rounded-xl bg-emerald-700 py-1.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {verifyingPhone ? tr('Đang kiểm tra...', 'Verifying...') : tr('Xác minh ngay', 'Verify Now')}
            </button>
          </form>
        )}

        {/* Direct Support Ticket Form */}
        {showTicketForm && (
          <form
            onSubmit={handleCreateSupportTicket}
            data-testid="web-chatbot-ticket-form"
            className="min-w-0 max-w-full space-y-2 rounded-2xl border border-stone-200 bg-white p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1 font-bold text-stone-900">
                <Ticket className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('Gửi yêu cầu hỗ trợ', 'Support Request')}</span>
              </p>
              <button
                type="button"
                onClick={() => setShowTicketForm(false)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {ticketError && <p className="font-semibold text-red-700">{ticketError}</p>}
            <select
              data-testid="web-chatbot-ticket-category"
              value={ticketCategory}
              onChange={(e) => setTicketCategory(e.target.value as ConsultationSupportCategory)}
              className="min-h-[36px] w-full rounded-lg border border-stone-200 px-2 py-1.5 text-sm sm:text-xs"
            >
              {SUPPORT_CATEGORY_OPTIONS.filter((c) => c.value !== 'tuyen_sinh').map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {lang === 'en' ? cat.labelEn : cat.labelVi}
                </option>
              ))}
            </select>
            <input
              type="text"
              data-testid="web-chatbot-ticket-summary-input"
              value={ticketSummary}
              onChange={(e) => setTicketSummary(e.target.value)}
              placeholder={tr('Ví dụ: Xin nghỉ học tối thứ 6 / cần học bù...', 'E.g. Absence notice or makeup class...')}
              className="min-h-[36px] w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-sm sm:text-xs"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                value={ticketPreferredDate}
                onChange={(e) => setTicketPreferredDate(e.target.value)}
                className="min-h-[34px] w-full min-w-0 rounded-lg border border-stone-200 px-2 py-1 text-xs"
              />
              <input
                type="text"
                value={ticketClassCode}
                onChange={(e) => setTicketClassCode(e.target.value)}
                placeholder={tr('Mã lớp (nếu có)', 'Class code')}
                className="min-h-[34px] w-full min-w-0 rounded-lg border border-stone-200 px-2 py-1 text-xs"
              />
            </div>
            {!verifiedCustomer && (
              <input
                type="tel"
                value={ticketPhone}
                onChange={(e) => setTicketPhone(e.target.value)}
                placeholder={tr('SĐT liên hệ (không bắt buộc)', 'Contact phone (optional)')}
                className="min-h-[36px] w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-sm sm:text-xs"
              />
            )}
            <button
              type="submit"
              data-testid="web-chatbot-ticket-submit"
              disabled={creatingTicket}
              className="min-h-[36px] w-full rounded-xl bg-red-800 py-1.5 font-bold text-white hover:bg-red-900 disabled:opacity-50"
            >
              {creatingTicket ? tr('Đang gửi...', 'Submitting...') : tr('Tạo phiếu hỗ trợ', 'Submit Request')}
            </button>
          </form>
        )}

        <div ref={listEndRef} />
      </div>

      {status === 'closed' && (
        <div className="flex items-center justify-between gap-2 border-t border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-950">
          <span className="font-medium">{tr('Cuộc trò chuyện trước đã kết thúc.', 'Previous chat ended.')}</span>
          <button
            type="button"
            data-testid="web-chatbot-reopen-new-btn"
            disabled={resettingChat || sending}
            onClick={() => void handleStartNewConversation()}
            className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-full bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900 disabled:opacity-50"
          >
            <RefreshCw className="h-3 w-3 shrink-0" />
            <span>{tr('Bắt đầu cuộc hội thoại mới', 'Start new conversation')}</span>
          </button>
        </div>
      )}

      {/* Compact 1-tap support triggers (Verify & Support Request) */}
      <div className="flex min-w-0 items-center gap-1.5 border-t border-stone-200 bg-stone-50 px-3 py-1.5">
        <button
          type="button"
          data-testid="web-chatbot-verify-btn"
          onClick={() => {
            setShowVerifyForm((prev) => !prev);
            setShowTicketForm(false);
          }}
          className={`inline-flex min-h-[30px] items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
            showVerifyForm
              ? 'border-emerald-700 bg-emerald-700 text-white'
              : 'border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50'
          }`}
        >
          <ShieldCheck className="h-3 w-3 shrink-0" />
          <span>{tr('Xác minh SĐT', 'Verify Phone')}</span>
        </button>
        <button
          type="button"
          data-testid="web-chatbot-ticket-trigger"
          onClick={() => {
            setShowNeedPhoneForm((prev) => !prev);
            setShowTicketForm(false);
            setShowVerifyForm(false);
          }}
          className={`inline-flex min-h-[30px] items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
            showNeedPhoneForm
              ? 'border-red-800 bg-red-800 text-white'
              : 'border-red-200 bg-white text-red-900 hover:bg-red-50'
          }`}
        >
          <Ticket className="h-3 w-3 shrink-0" />
          <span>{tr('Khách mới · Gửi SĐT', 'New Guest · Phone')}</span>
        </button>
      </div>

      {/* Scripted Quick-Reply Menu */}
      {status === 'bot' && quickReplies.length > 0 && (
        <div className="flex min-w-0 flex-wrap gap-1 border-t border-stone-200 bg-stone-50 px-3 py-1.5">
          {quickReplies.map((qr) => (
            <button
              key={qr.id}
              type="button"
              data-testid={`web-chatbot-qr-${qr.id}`}
              onClick={() => handleQuickReply(qr)}
              className="rounded-full border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-900 hover:bg-red-50"
            >
              {qr.label}
            </button>
          ))}
        </div>
      )}

      {/* Free-text Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const text = inputText;
          setInputText('');
          void sendMessage(text);
        }}
        className="flex min-w-0 items-center gap-2 border-t border-stone-200 bg-white p-2.5"
      >
        <input
          type="text"
          data-testid="web-chatbot-input"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          maxLength={4000}
          placeholder={tr('Nhắn câu hỏi của anh/chị...', 'Ask your question...')}
          className="min-h-[38px] min-w-0 flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm sm:text-xs focus:border-red-800 focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          data-testid="web-chatbot-send-btn"
          disabled={sending || !inputText.trim()}
          className="inline-flex h-9 w-9 min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl bg-red-800 text-white hover:bg-red-900 disabled:opacity-40"
          aria-label={tr('Gửi', 'Send')}
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );

  if (mode === 'page') {
    return (
      <div data-testid="web-chatbot-page" className="min-h-[100dvh] w-full max-w-full overflow-x-hidden bg-[#FAF8F5] p-2 sm:px-3 sm:py-6">
        {panelBody}
      </div>
    );
  }

  return (
    <div
      className={`fixed right-3 z-40 sm:right-4 ${
        mobileRaised ? 'bottom-[172px] md:bottom-[72px] lg:bottom-5' : 'bottom-16 lg:bottom-5'
      }`}
    >
      {open ? (
        panelBody
      ) : (
        <button
          type="button"
          data-testid="web-chatbot-launcher-btn"
          onClick={() => setOpen(true)}
          aria-label={tr('Tư vấn KTN', 'KTN Support')}
          title={tr('Tư vấn KTN', 'KTN Support')}
          className="inline-flex h-11 w-11 items-center justify-center gap-2 rounded-full bg-red-800 text-xs font-extrabold text-white shadow-lg transition-transform hover:scale-105 hover:bg-red-900 sm:h-auto sm:w-auto sm:px-4 sm:py-2.5"
        >
          <MessageCircle className="h-5 w-5 text-amber-300 sm:h-4 sm:w-4" />
          <span className="hidden sm:inline">{tr('Tư vấn KTN', 'KTN Support')}</span>
        </button>
      )}
    </div>
  );
};

export const WebChatbotPage: React.FC = () => <WebChatbotWidget mode="page" />;

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Send,
  Lock,
  QrCode,
  Link2,
  UserPlus,
  Clock,
  CheckCircle,
  RotateCcw,
  ExternalLink,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Check,
  X as XIcon,
  UserCheck,
  Zap,
  PanelRight,
  ChevronDown,
  Phone,
  Copy,
  MessageCircle,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { formatVnd } from '@/lib/utils';
import type {
  ConsultationAdvisor,
  ConsultationEvent,
  ConsultationFlag,
  ConsultationMessage,
  ConsultationOutcome,
  ConsultationThread,
  ConsultationThreadOrderLink,
  ConsultationVerifiedCustomer,
} from '@/types/ktn.types';
import {
  buildZaloPhoneUrl,
  detectAdultWorking11Context,
  extractVietQrUrlFromBody,
  formatConsultationEventKind,
  formatConsultationSourceLabel,
  formatVnDateTime,
  fromVnDatetimeLocalValue,
  getPriorityMeta,
  getSupportCategoryMeta,
  normalizeVnPhone,
  toVnDatetimeLocalValue,
} from '../utils/consultationHelpers';
import { AdultScriptHelperCard } from './AdultScriptHelperCard';

function getThreadInitials(name: string): string {
  const words = String(name || '')
    .replace(/[#()\d·_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'KT';
}

function formatBubbleTime(iso?: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function getVnCalendarDayKey(iso?: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(ts));
  } catch {
    return '';
  }
}

function formatBubbleDateLabel(iso: string | null | undefined, lang: 'vi' | 'en'): string {
  const dayKey = getVnCalendarDayKey(iso);
  if (!dayKey) return '';
  const nowKey = getVnCalendarDayKey(new Date().toISOString());
  const yesterdayKey = getVnCalendarDayKey(new Date(Date.now() - 86400_000).toISOString());
  const [y, m, d] = dayKey.split('-');
  const ddmmyyyy = y && m && d ? `${d}/${m}/${y}` : dayKey;
  if (dayKey === nowKey) {
    return lang === 'en' ? `Today · ${ddmmyyyy}` : `Hôm nay · ${ddmmyyyy}`;
  }
  if (dayKey === yesterdayKey) {
    return lang === 'en' ? `Yesterday · ${ddmmyyyy}` : `Hôm qua · ${ddmmyyyy}`;
  }
  return ddmmyyyy;
}

interface ConsultationThreadPaneProps {
  thread: ConsultationThread | null;
  verifiedCustomer?: ConsultationVerifiedCustomer | null;
  messages: ConsultationMessage[];
  events: ConsultationEvent[];
  flags: ConsultationFlag[];
  orders: ConsultationThreadOrderLink[];
  hasEarlier: boolean;
  isLoading: boolean;
  threadError?: string | null;
  onRetryThread?: () => void;
  isManager: boolean;
  isOpsManager?: boolean;
  advisors: ConsultationAdvisor[];
  draftText: string;
  composerMode: 'reply' | 'note';
  onDraftChange: (val: string) => void;
  onComposerModeChange: (mode: 'reply' | 'note') => void;
  onComposerFocusChange: (focused: boolean) => void;
  onLoadEarlier: () => void;
  onSendMessage: () => Promise<void>;
  onClaimCurrent?: () => Promise<void>;
  onAssign: (ownerEmail: string) => Promise<void>;
  onFollowUp: (iso: string) => Promise<void>;
  onCloseThread: (outcome: ConsultationOutcome) => Promise<void>;
  onReopenThread: () => Promise<void>;
  onCreateCheckoutLink: () => Promise<void>;
  onOpenCreateOrder: () => void;
  onOpenLinkStudent: () => void;
  onRetryPayment: (orderId: string, txId: string) => Promise<void>;
  onReportTransfer?: (orderId: string, note?: string) => Promise<void>;
  onSaveTimeslotNote: (timeslot: string) => Promise<void>;
  onReviewFlag?: (
    consultationId: string,
    messageId: string,
    status: 'confirmed' | 'dismissed',
    note: string
  ) => Promise<void>;
  onLearnExample?: (payload: { question: string; answer: string }) => Promise<void>;
  isMutating?: boolean;
}

export const ConsultationThreadPane: React.FC<ConsultationThreadPaneProps> = ({
  thread,
  verifiedCustomer = null,
  messages,
  events,
  flags,
  orders,
  hasEarlier,
  isLoading,
  threadError = null,
  onRetryThread,
  isManager,
  isOpsManager = false,
  advisors,
  draftText,
  composerMode,
  onDraftChange,
  onComposerModeChange,
  onComposerFocusChange,
  onLoadEarlier,
  onSendMessage,
  onClaimCurrent,
  onAssign,
  onFollowUp,
  onCloseThread,
  onReopenThread,
  onCreateCheckoutLink,
  onOpenCreateOrder,
  onOpenLinkStudent,
  onRetryPayment,
  onReportTransfer,
  onSaveTimeslotNote,
  onReviewFlag,
  onLearnExample,
  isMutating = false,
}) => {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const [assignEmail, setAssignEmail] = useState(thread?.owner_email || '');
  const [followUpInput, setFollowUpInput] = useState(
    toVnDatetimeLocalValue(thread?.follow_up_at)
  );
  const [closeOutcome, setCloseOutcome] = useState<ConsultationOutcome>('registered');
  const [showEvents, setShowEvents] = useState(false);
  const [showRightSidebar, setShowRightSidebar] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showAdultScript, setShowAdultScript] = useState(false);
  const [flagNotes, setFlagNotes] = useState<Record<string, string>>({});
  const [reviewingFlagId, setReviewingFlagId] = useState<string | null>(null);
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);
  const [reportingOrderId, setReportingOrderId] = useState<string | null>(null);
  const [expandedQrOrderId, setExpandedQrOrderId] = useState<string | null>(null);
  const retryingOrderIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAssignEmail(thread?.owner_email || '');
    setFollowUpInput(toVnDatetimeLocalValue(thread?.follow_up_at));
    setCloseOutcome('registered');
    setShowEvents(false);
    setShowTemplates(false);
    setShowAdultScript(false);
  }, [thread?.id, thread?.owner_email, thread?.follow_up_at]);

  useEffect(() => {
    if (!showTemplates) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowTemplates(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showTemplates]);

  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ behavior: 'auto', block: 'end' });
    }
  }, [thread?.id, messages.length]);

  const combinedText = useMemo(
    () =>
      [
        thread?.source_tag || '',
        thread?.lead_meta?.ad_source || '',
        thread?.lead_meta?.goal || '',
        ...messages.map((m) => m.body),
      ].join('\n'),
    [thread, messages]
  );

  const adultScriptInfo = useMemo(
    () =>
      detectAdultWorking11Context(
        combinedText,
        thread?.lead_meta || null,
        thread?.source_tag || null
      ),
    [combinedText, thread]
  );

  if (!thread) {
    if (threadError) {
      return (
        <div
          role="alert"
          data-testid="crm-thread-error-alert"
          className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border border-red-300 bg-red-50 p-6 text-center text-xs text-red-950"
        >
          <AlertTriangle className="h-6 w-6 text-red-700" />
          <div className="space-y-1">
            <p className="font-bold text-red-900">
              {tr('Không thể mở hội thoại tư vấn', 'Unable to load consultation thread')}
            </p>
            <p className="text-red-800">{threadError}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onClaimCurrent && (
              <button
                type="button"
                data-testid="crm-thread-error-claim-btn"
                disabled={isMutating}
                onClick={() => void onClaimCurrent()}
                className="inline-flex items-center gap-1 rounded-xl bg-red-800 px-3 py-1.5 font-bold text-white hover:bg-red-900 disabled:opacity-50"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>{tr('Nhận ca ngay', 'Claim now')}</span>
              </button>
            )}
            {onRetryThread && (
              <button
                type="button"
                data-testid="crm-thread-retry-btn"
                onClick={onRetryThread}
                className="inline-flex items-center gap-1 rounded-xl border border-red-300 bg-white px-3 py-1.5 font-bold text-red-900 hover:bg-red-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{tr('Thử tải lại', 'Retry')}</span>
              </button>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className="flex h-full min-h-[360px] items-center justify-center rounded-2xl border border-stone-200 bg-white p-6 text-center text-xs text-stone-500">
        {tr('Chọn một hội thoại để xem.', 'Select a conversation to view.')}
      </div>
    );
  }

  const displayCustomerName =
    thread.customer_name || thread.customer_phone || tr('Khách Web', 'Web Customer');
  const categoryMeta = getSupportCategoryMeta(thread.category || 'tuyen_sinh', lang);
  const cleanPhone = normalizeVnPhone(thread.customer_phone || '');
  const zaloPhoneUrl = buildZaloPhoneUrl(thread.customer_phone);
  const handleCopyPhone = async () => {
    const val = cleanPhone || String(thread.customer_phone || '').trim();
    if (!val) return;
    try {
      await navigator.clipboard?.writeText(val);
    } catch {
      // ignore clipboard errors
    }
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1600);
  };

  const quickReplyChips = [
    {
      label: tr('+ Hỏi tuổi & mức độ', '+ Ask age & level'),
      text: 'Chào anh/chị ạ! Bé nhà mình năm nay mấy tuổi và đã từng làm quen tiếng Trung chưa ạ để em gợi ý đúng lộ trình (5–6t Lộ Mini · từ 7t Lộ 1 · cấp 2–3 HSK Mini) và chọn hình thức Web hay Zoom phù hợp nhất ạ?',
    },
    {
      label: tr('+ So sánh Web 360k & Zoom', '+ Web 360k vs Zoom'),
      text: 'Dạ KTN có 2 hình thức: (1) Học Web tự học linh hoạt 360.000đ/tháng (combo 3 tháng 1.080.000đ) — có video mẫu, giáo trình, tài liệu và bài tập nộp trên hệ thống để cô chấm & nhận xét; (2) Học Zoom trực tiếp cùng cô (nhắc nhở, tương tác & sửa phát âm trực tiếp): Mầm non 5–6t Lộ Mini 2.500.000đ/3 tháng (2 đợt: 1.500.000đ + 1.000.000đ), Tiểu học Lộ 1 2.900.000đ/3 tháng (1.500.000đ + 1.400.000đ), Cấp 2–3 5.000.000đ/40 buổi (2.500.000đ + 2.500.000đ) ạ.',
    },
    {
      label: tr('+ Mời học thử Zoom 0đ', '+ Offer 0đ Zoom trial'),
      text: 'Dạ với bé mới bắt đầu, KTN hỗ trợ 1 buổi học thử Zoom 0đ (kèm đánh giá phát âm/năng khiếu miễn phí). Anh/chị cho em xin khung giờ bé tiện buổi tối hoặc cuối tuần để em xếp lịch ạ.',
    },
    {
      label: tr('+ Test đầu vào (200k)', '+ Placement test 200k'),
      text: 'Dạ nếu bé đã từng học tiếng Trung nơi khác, anh/chị cho em biết bé học giáo trình gì, bao lâu và đã biết đọc Pinyin/nhận chữ hay giao tiếp mức nào rồi ạ? Trung tâm có bài test xếp lớp (phí test 200.000đ) để vào đúng lộ trình ạ.',
    },
    {
      label: tr('+ Nhắc quét VietQR', '+ VietQR guide'),
      text: 'Dạ em đã tạo đơn đăng ký khóa học cho mình rồi ạ, anh/chị quét mã VietQR để hệ thống tự động mở khóa học ngay sau khi chuyển khoản nhé.',
    },
    {
      label: tr('+ Chăm sóc lại', '+ Follow-up'),
      text: 'Anh/chị ơi, mình đã xem qua lộ trình em gửi ở trên chưa ạ? Cần em hỗ trợ thêm thông tin gì anh/chị nhắn lại cho em nhé.',
    },
  ];

  return (
    <div
      data-testid="crm-thread-pane"
      className="grid h-full min-h-[540px] min-w-0 max-w-full grid-cols-1 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xs lg:min-h-0 lg:grid-cols-12"
    >
      {/* Mobile (< lg) 1-tap Switcher between Messages & Customer Profile / Create Order */}
      <div
        data-testid="crm-mobile-pane-tabs"
        className="flex items-center gap-1 border-b border-stone-200 bg-stone-50/90 px-3 py-1.5 lg:hidden"
      >
        <button
          type="button"
          data-testid="crm-mobile-tab-chat"
          onClick={() => setShowRightSidebar(false)}
          className={`flex-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition-colors ${
            !showRightSidebar
              ? 'bg-[#991B1B] text-white shadow-2xs'
              : 'text-stone-700 hover:bg-white'
          }`}
        >
          {tr('Tin nhắn', 'Messages')}
        </button>
        <button
          type="button"
          data-testid="crm-mobile-tab-profile"
          onClick={() => setShowRightSidebar(true)}
          className={`flex-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition-colors ${
            showRightSidebar
              ? 'bg-[#991B1B] text-white shadow-2xs'
              : 'text-stone-700 hover:bg-white'
          }`}
        >
          {tr('Hồ sơ & Tạo đơn', 'Profile & Order')}
        </button>
      </div>

      {/* Center Chat Column */}
      <div
        className={`${
          showRightSidebar ? 'hidden lg:flex lg:col-span-8' : 'flex lg:col-span-12'
        } h-[68vh] min-h-[460px] min-w-0 flex-col overflow-hidden lg:h-full lg:min-h-0`}
      >
        {/* Clean 1-Row Meta-Style Chat Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-200 bg-white px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 text-[11px] font-extrabold text-red-900">
              {getThreadInitials(displayCustomerName)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="truncate font-display text-sm font-extrabold text-stone-900">
                  {displayCustomerName}
                </h3>
                {thread.is_overdue && (
                  <span className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                    {tr(`Quá hạn ${thread.overdue_minutes || 0}p`, `Overdue ${thread.overdue_minutes || 0}m`)}
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-stone-500">
                {[
                  categoryMeta.label,
                  thread.ticket_code,
                  thread.customer_phone,
                  thread.owner_email ? thread.owner_email.split('@')[0] : tr('Chưa nhận', 'Unassigned'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {zaloPhoneUrl && (
              <a
                href={`tel:${cleanPhone}`}
                data-testid="crm-header-call-link"
                title={tr(`Gọi ${cleanPhone}`, `Call ${cleanPhone}`)}
                aria-label={tr(`Gọi ${cleanPhone}`, `Call ${cleanPhone}`)}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
              >
                <Phone className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{tr('Gọi', 'Call')}</span>
              </a>
            )}
            {onClaimCurrent && (
              <button
                type="button"
                data-testid="crm-header-claim-btn"
                disabled={isMutating}
                onClick={() => void onClaimCurrent()}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 text-[11px] font-bold text-red-900 hover:bg-red-100 disabled:opacity-50"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>{tr('Nhận ca', 'Claim')}</span>
              </button>
            )}
            {thread.status !== 'closed' && (
              <button
                type="button"
                data-testid="crm-header-done-btn"
                disabled={isMutating}
                onClick={() => void onCloseThread(closeOutcome)}
                title={tr('Hoàn tất & đóng ca', 'Mark conversation done')}
                aria-label={tr('Hoàn tất & đóng ca', 'Mark conversation done')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stone-200 bg-white text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
              >
                <CheckCircle className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              data-testid="crm-toggle-sidebar-btn"
              onClick={() => setShowRightSidebar((prev) => !prev)}
              title={showRightSidebar ? tr('Ẩn hồ sơ khách', 'Hide profile') : tr('Hiện hồ sơ khách', 'Show profile')}
              aria-label={showRightSidebar ? tr('Ẩn hồ sơ khách', 'Hide profile') : tr('Hiện hồ sơ khách', 'Show profile')}
              className={`inline-flex h-8 items-center justify-center gap-1 rounded-xl border px-2 text-[11px] font-bold transition-colors ${
                showRightSidebar
                  ? 'border-stone-300 bg-stone-100 text-stone-900'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <PanelRight className="h-4 w-4" />
              <span className="lg:hidden">{tr('Hồ sơ', 'Profile')}</span>
            </button>
          </div>
        </div>

        {/* Left-Right Messenger Bubbles Stream */}
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-[#FAF8F5]/70 px-3.5 py-3">
          {threadError && (
            <div
              role="alert"
              data-testid="crm-thread-error-alert"
              className="flex items-center justify-between gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-950"
            >
              <span>{threadError}</span>
              {onRetryThread && (
                <button
                  type="button"
                  data-testid="crm-thread-retry-btn"
                  onClick={onRetryThread}
                  className="rounded-lg border border-red-300 bg-white px-2 py-0.5 text-[11px] font-bold text-red-900 hover:bg-red-100"
                >
                  {tr('Thử lại', 'Retry')}
                </button>
              )}
            </div>
          )}
          {hasEarlier && (
            <div className="text-center">
              <button
                type="button"
                onClick={onLoadEarlier}
                className="rounded-full border border-stone-200 bg-white px-3 py-1 text-[11px] font-bold text-stone-600 hover:bg-stone-50"
              >
                {tr('Tải tin nhắn cũ hơn', 'Load earlier messages')}
              </button>
            </div>
          )}

          {isLoading && messages.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-xs text-stone-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-red-800" />
              {tr('Đang tải hội thoại...', 'Loading thread...')}
            </div>
          ) : (
            messages.map((msg, msgIndex) => {
              const qrUrl = extractVietQrUrlFromBody(msg.body);
              const timeLabel = formatBubbleTime(msg.created_at);
              const msgDateKey = getVnCalendarDayKey(msg.created_at);
              const prevDateKey = msgIndex > 0 ? getVnCalendarDayKey(messages[msgIndex - 1]?.created_at) : '';
              const showDateDivider = Boolean(msgDateKey && msgDateKey !== prevDateKey);
              const dateDividerNode = showDateDivider ? (
                <div
                  data-testid={`crm-msg-date-divider-${msgDateKey}`}
                  className="flex items-center justify-center py-1"
                >
                  <span className="rounded-full border border-stone-200/80 bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-stone-500 shadow-2xs">
                    {formatBubbleDateLabel(msg.created_at, lang)}
                  </span>
                </div>
              ) : null;

              if (msg.sender === 'system') {
                return (
                  <React.Fragment key={msg.id}>
                    {dateDividerNode}
                    <div
                      data-testid={`crm-msg-${msg.id}`}
                      data-sender={msg.sender}
                      className="py-0.5 text-center text-[11px] text-stone-500"
                    >
                      <span>{msg.body}</span>
                      {timeLabel && <span className="ml-1.5 text-[10px] text-stone-400">· {timeLabel}</span>}
                    </div>
                  </React.Fragment>
                );
              }

              if (msg.sender === 'note') {
                return (
                  <React.Fragment key={msg.id}>
                    {dateDividerNode}
                    <div
                      data-testid={`crm-msg-${msg.id}`}
                      data-sender={msg.sender}
                      className="mx-auto max-w-[88%] rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-950"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-amber-800">
                        <span className="inline-flex items-center gap-1">
                          <Lock className="h-3 w-3" />
                          <span>{tr('Ghi chú nội bộ · chỉ nhân viên thấy', 'Internal note · staff only')}</span>
                        </span>
                        <span className="font-normal text-amber-700">{timeLabel}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed [overflow-wrap:anywhere]">
                        {msg.body}
                      </p>
                    </div>
                  </React.Fragment>
                );
              }

              const isCustomer = msg.sender === 'customer' || msg.sender === 'external';
              const isBot = msg.sender === 'bot';
              const prevCustomerMsg = !isCustomer && !isBot && !qrUrl && onLearnExample
                ? [...messages.slice(0, msgIndex)]
                    .reverse()
                    .find((m) => (m.sender === 'customer' || m.sender === 'external') && Boolean(m.body?.trim()))
                : undefined;

              return (
                <React.Fragment key={msg.id}>
                  {dateDividerNode}
                  <div
                    data-testid={`crm-msg-${msg.id}`}
                    data-sender={msg.sender}
                    className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}
                  >
                  <div
                    className={`min-w-0 max-w-[78%] break-words px-3.5 py-2 text-[13px] leading-relaxed [overflow-wrap:anywhere] ${
                      isCustomer
                        ? 'rounded-2xl rounded-tl-sm bg-stone-200/80 text-stone-900'
                        : isBot
                          ? 'rounded-2xl rounded-tr-sm border border-stone-200 bg-white text-stone-800 shadow-2xs'
                          : 'rounded-2xl rounded-tr-sm bg-red-800 text-white'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{qrUrl ? msg.body.replace(/VietQR:\s*https:\/\/\S+/gi, '').trim() : msg.body}</p>
                    {qrUrl && (
                      <div className="mt-2 space-y-1.5 rounded-xl border border-stone-200 bg-white p-2 text-stone-800">
                        <img
                          src={qrUrl}
                          alt="VietQR"
                          className="h-32 w-32 rounded-lg object-contain"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <a
                            href={qrUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                          >
                            {tr('Mở ảnh QR', 'Open QR')}
                          </a>
                          <button
                            type="button"
                            onClick={() => { try { void Promise.resolve(navigator.clipboard?.writeText?.(msg.body)).catch(() => undefined); } catch { /* ignore */ } }}
                            className="rounded border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                          >
                            {tr('Sao chép CK', 'Copy transfer')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 px-1 text-[10px] text-stone-400">
                    <span>
                      {isCustomer
                        ? displayCustomerName
                        : isBot
                          ? tr('Trợ lý KTN', 'KTN Assistant')
                          : msg.actor_email
                            ? msg.actor_email.split('@')[0]
                            : tr('Nhân viên', 'Staff')}
                    </span>
                    {timeLabel && <span>· {timeLabel}</span>}
                    {msg.delivery && msg.delivery !== 'sent' && (
                      <span className="rounded bg-stone-200 px-1 text-[9px] font-semibold text-stone-600">
                        {msg.delivery === 'sending' || msg.delivery === 'queued'
                          ? tr('Đang gửi', 'Sending')
                          : msg.delivery === 'failed'
                            ? tr('Gửi lỗi', 'Failed')
                            : msg.delivery}
                      </span>
                    )}
                    {prevCustomerMsg && onLearnExample && (
                      <button
                        type="button"
                        data-testid={`crm-learn-example-btn-${msg.id}`}
                        disabled={isMutating}
                        onClick={() =>
                          void onLearnExample({
                            question: prevCustomerMsg.body,
                            answer: msg.body,
                          })
                        }
                        title={tr('Lưu cặp hỏi-đáp này vào mẫu trả lời tự động', 'Save this Q&A pair to auto-replies')}
                        className="rounded border border-stone-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-red-900 hover:bg-red-50 disabled:opacity-50"
                      >
                        {tr('+ Lưu mẫu', '+ Save Q&A')}
                      </button>
                    )}
                  </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Minimal 2-Tier Composer with Saved Replies Popover */}
        <div className="relative shrink-0 min-w-0 border-t border-stone-200 bg-white px-3 py-2.5">
          {thread.status === 'bot' && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-950">
              <span className="truncate font-medium">
                {tr('Trợ lý đang tiếp — nhận ca để nhắn trả lời.', 'Assistant active — claim thread to reply.')}
              </span>
              {onClaimCurrent && (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => void onClaimCurrent()}
                  className="shrink-0 rounded-lg bg-red-800 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-red-900 disabled:opacity-50"
                >
                  {tr('Nhận ca ngay', 'Claim now')}
                </button>
              )}
            </div>
          )}

          {showTemplates && (
            <div
              data-testid="crm-saved-replies-popover"
              className="absolute bottom-full left-3 right-3 z-20 mb-1.5 max-w-md rounded-2xl border border-stone-200 bg-white p-2 shadow-lg"
            >
              <div className="mb-1 flex items-center justify-between px-1.5">
                <span className="text-[11px] font-bold text-stone-700">
                  {tr('Mẫu câu trả lời nhanh', 'Saved Replies')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowTemplates(false)}
                  className="rounded p-0.5 text-stone-400 hover:text-stone-700"
                >
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-1">
                {quickReplyChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      onComposerModeChange('reply');
                      onDraftChange(draftText ? `${draftText}\n${chip.text}` : chip.text);
                      setShowTemplates(false);
                    }}
                    className="block w-full rounded-xl px-2.5 py-1.5 text-left hover:bg-stone-50"
                  >
                    <p className="text-[11px] font-bold text-red-900">{chip.label.replace(/^\+\s*/, '')}</p>
                    <p className="truncate text-[11px] text-stone-500">{chip.text}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Tier 1: Compact Mode Switch + Saved Replies + Quick Order */}
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 rounded-lg bg-stone-100 p-0.5">
              <button
                type="button"
                data-testid="crm-mode-reply-btn"
                onClick={() => onComposerModeChange('reply')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  composerMode === 'reply'
                    ? 'bg-white text-red-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {tr('Trả lời', 'Reply')}
              </button>
              <button
                type="button"
                data-testid="crm-mode-note-btn"
                onClick={() => onComposerModeChange('note')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  composerMode === 'note'
                    ? 'bg-amber-100 text-amber-950 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Lock className="h-3 w-3" />
                <span>{tr('Ghi chú nội bộ', 'Note')}</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="crm-templates-toggle-btn"
                onClick={() => setShowTemplates((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                  showTemplates
                    ? 'border-red-300 bg-red-50 text-red-900'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <Zap className="h-3 w-3 text-amber-600" />
                <span>{tr('Mẫu câu', 'Templates')}</span>
              </button>
              <button
                type="button"
                onClick={onOpenCreateOrder}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-50"
              >
                <QrCode className="h-3 w-3 text-red-800" />
                <span>{tr('Tạo đơn QR', 'VietQR')}</span>
              </button>
            </div>
          </div>

          {/* Tier 2: Textarea + Single Primary Send CTA */}
          <div className="flex items-end gap-2">
            <textarea
              data-testid="crm-composer-textarea"
              rows={2}
              maxLength={1900}
              value={draftText}
              onChange={(e) => onDraftChange(e.target.value)}
              onFocus={() => onComposerFocusChange(true)}
              onBlur={() => onComposerFocusChange(false)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && draftText.trim() && !isMutating) {
                  e.preventDefault();
                  void onSendMessage();
                }
              }}
              placeholder={
                composerMode === 'note'
                  ? tr('Ghi chú nội bộ...', 'Internal note...')
                  : tr('Nhập tin nhắn...', 'Type a reply...')
              }
              className={`min-h-[42px] flex-1 resize-none rounded-xl border px-3 py-2 text-base sm:text-xs focus:outline-none ${
                composerMode === 'note'
                  ? 'border-amber-300 bg-amber-50/50 focus:border-amber-600'
                  : 'border-stone-300 bg-stone-50/50 focus:border-red-800 focus:bg-white'
              }`}
            />
            <button
              type="button"
              data-testid="crm-send-btn"
              disabled={!draftText.trim() || isMutating}
              onClick={() => void onSendMessage()}
              className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white disabled:opacity-40 ${
                composerMode === 'note'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-red-800 hover:bg-red-900'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>{composerMode === 'note' ? tr('Lưu', 'Save') : tr('Gửi', 'Send')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right Collapsible Profile & Action Sidebar */}
      {showRightSidebar && (
        <aside
          data-testid="crm-right-sidebar"
          className="min-w-0 min-h-0 space-y-2.5 overflow-y-auto border-t border-stone-200 bg-stone-50/60 p-3 text-xs lg:col-span-4 lg:h-full lg:border-l lg:border-t-0"
        >
          {/* Card 1: Clean Customer Profile & Secondary Actions */}
          <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {thread.category && (
                <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${categoryMeta.badgeClass}`}>
                  {categoryMeta.label}
                </span>
              )}
              {thread.ticket_code && (
                <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-stone-800">
                  {thread.ticket_code}
                </span>
              )}
              {thread.source_tag && (
                <span
                  data-testid="crm-thread-source-tag"
                  title={thread.source_tag}
                  className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                >
                  {formatConsultationSourceLabel(thread.source_tag, lang)}
                </span>
              )}
              {thread.student_code &&
                (isManager ? (
                  <button
                    type="button"
                    data-testid="crm-thread-student-chip"
                    onClick={() =>
                      navigate(`/admin/students?q=${encodeURIComponent(thread.student_code || '')}`)
                    }
                    className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    <span>HV: {thread.student_code}</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                ) : (
                  <span
                    data-testid="crm-thread-student-chip"
                    className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-900"
                  >
                    <span>HV: {thread.student_code}</span>
                  </span>
                ))}
            </div>

            <div className="space-y-1 text-[11px] text-stone-600">
              <p className="flex items-center justify-between gap-2">
                <span>{tr('Số điện thoại', 'Phone')}</span>
                <strong className="font-mono text-stone-900">
                  {thread.customer_phone || tr('Chưa có', 'None')}
                </strong>
              </p>
              {thread.customer_phone && (
                <div className="flex flex-wrap items-center gap-1.5 pb-1">
                  {cleanPhone && (
                    <a
                      href={`tel:${cleanPhone}`}
                      data-testid="crm-call-phone-link"
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-900 hover:bg-emerald-100"
                    >
                      <Phone className="h-3 w-3" />
                      <span>{tr('Gọi', 'Call')}</span>
                    </a>
                  )}
                  {zaloPhoneUrl && (
                    <a
                      href={zaloPhoneUrl}
                      target="_blank"
                      rel="noreferrer"
                      data-testid="crm-zalo-phone-link"
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-900 hover:bg-sky-100"
                    >
                      <MessageCircle className="h-3 w-3" />
                      <span>Zalo</span>
                    </a>
                  )}
                  <button
                    type="button"
                    data-testid="crm-copy-phone-btn"
                    onClick={() => void handleCopyPhone()}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                  >
                    {copiedPhone ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedPhone ? tr('Đã chép', 'Copied') : tr('Chép', 'Copy')}</span>
                  </button>
                </div>
              )}
              <p className="flex items-center justify-between gap-2">
                <span>{tr('Phụ trách', 'Owner')}</span>
                <strong className="truncate text-stone-900">
                  {thread.owner_email || tr('Chưa nhận', 'Unassigned')}
                </strong>
              </p>
              {thread.priority && (
                <p className="flex items-center justify-between gap-2">
                  <span>{tr('Mức ưu tiên', 'Priority')}</span>
                  <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${getPriorityMeta(thread.priority, lang).badgeClass}`}>
                    {getPriorityMeta(thread.priority, lang).label}
                  </span>
                </p>
              )}
              {thread.created_at && (
                <p className="flex items-center justify-between gap-2" data-testid="crm-thread-created-at">
                  <span>{tr('Tạo phiếu', 'Created')}</span>
                  <strong className="text-stone-700">{formatVnDateTime(thread.created_at, lang)}</strong>
                </p>
              )}
              {thread.sla_due_at && (
                <p className="flex items-center justify-between gap-2">
                  <span>{tr('Hạn phản hồi', 'Due by')}</span>
                  <strong className={thread.is_overdue ? 'text-red-700' : 'text-stone-800'}>
                    {formatVnDateTime(thread.sla_due_at, lang)}
                  </strong>
                </p>
              )}
              {thread.resolved_at && (
                <p className="flex items-center justify-between gap-2">
                  <span>{tr('Hoàn tất', 'Resolved')}</span>
                  <strong className="text-stone-800">{formatVnDateTime(thread.resolved_at, lang)}</strong>
                </p>
              )}
            </div>

            {verifiedCustomer && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2 text-[10px] text-emerald-950">
                <p className="font-bold text-emerald-900">
                  {tr('Hồ sơ đã xác minh:', 'Verified:')} {verifiedCustomer.name}
                  {verifiedCustomer.studentCode ? ` (${verifiedCustomer.studentCode})` : ''}
                </p>
                {verifiedCustomer.classes?.[0] && (
                  <p className="mt-0.5 text-emerald-900">
                    {verifiedCustomer.classes[0].code}
                    {verifiedCustomer.classes[0].scheduleText ? ` · ${verifiedCustomer.classes[0].scheduleText}` : ''}
                  </p>
                )}
                {verifiedCustomer.recentOrders?.[0] && (
                  <p className="mt-0.5 font-mono text-emerald-900">
                    {verifiedCustomer.recentOrders[0].orderId} ·{' '}
                    {verifiedCustomer.recentOrders[0].paymentStatus === 'paid'
                      ? tr('Đã thanh toán', 'Paid')
                      : verifiedCustomer.recentOrders[0].paymentStatus === 'pending_verification'
                        ? tr('Chờ xác nhận', 'Pending')
                        : verifiedCustomer.recentOrders[0].paymentStatus === 'unpaid'
                          ? tr('Chưa thanh toán', 'Unpaid')
                          : verifiedCustomer.recentOrders[0].paymentStatus === 'refunded'
                            ? tr('Đã hoàn tiền', 'Refunded')
                            : verifiedCustomer.recentOrders[0].paymentStatus === 'cancelled'
                              ? tr('Đã hủy', 'Cancelled')
                              : verifiedCustomer.recentOrders[0].paymentStatus}
                  </p>
                )}
              </div>
            )}

            {(() => {
              const tm =
                thread.ticket_meta && typeof thread.ticket_meta === 'object'
                  ? (thread.ticket_meta as Record<string, unknown>)
                  : null;
              const tSummary = typeof tm?.summary === 'string' ? tm.summary.trim() : '';
              const tDetails = typeof tm?.details === 'string' ? tm.details.trim() : '';
              const tClassCode = typeof tm?.classCode === 'string' ? tm.classCode.trim() : '';
              const tPreferredDate =
                typeof tm?.preferredDate === 'string' ? tm.preferredDate.trim() : '';
              if (!tSummary && !tDetails && !tClassCode && !tPreferredDate) return null;
              return (
                <div
                  data-testid="crm-ticket-summary-card"
                  className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-[11px] text-amber-950"
                >
                  <p className="font-bold text-amber-900">
                    {tr('Phiếu hỗ trợ', 'Support ticket')}
                    {thread.ticket_code ? ` · ${thread.ticket_code}` : ''}
                  </p>
                  {tSummary && (
                    <p className="whitespace-pre-wrap break-words text-amber-950">{tSummary}</p>
                  )}
                  {tDetails && (
                    <p className="whitespace-pre-wrap break-words text-[10px] text-amber-900">
                      {tDetails}
                    </p>
                  )}
                  {(tClassCode || tPreferredDate) && (
                    <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-amber-900">
                      {tClassCode && (
                        <span>
                          {tr('Mã lớp:', 'Class:')} <strong>{tClassCode}</strong>
                        </span>
                      )}
                      {tPreferredDate && (
                        <span>
                          {tr('Ngày mong muốn:', 'Preferred date:')} <strong>{tPreferredDate}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {thread.lead_meta && Object.keys(thread.lead_meta).length > 0 && (
              <div className="flex flex-wrap gap-1 text-[10px]">
                {thread.lead_meta.target_learner && (
                  <span className="rounded bg-stone-100 px-2 py-0.5 font-semibold text-stone-700">
                    {String(thread.lead_meta.target_learner)}
                  </span>
                )}
                {thread.lead_meta.goal && (
                  <span className="rounded bg-stone-100 px-2 py-0.5 font-semibold text-stone-700">
                    {String(thread.lead_meta.goal)}
                  </span>
                )}
                {thread.lead_meta.background && (
                  <span className="rounded bg-stone-100 px-2 py-0.5 font-semibold text-stone-700">
                    {String(thread.lead_meta.background)}
                  </span>
                )}
                {thread.lead_meta.timeslot && (
                  <span className="rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-900">
                    {String(thread.lead_meta.timeslot)}
                  </span>
                )}
              </div>
            )}

            {/* Secondary Actions (white subtle buttons — keeping Send as sole red CTA) */}
            <div className="grid grid-cols-1 gap-1.5 pt-1">
              <button
                type="button"
                data-testid="crm-open-create-order-btn"
                onClick={onOpenCreateOrder}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-stone-800 hover:border-red-300 hover:bg-red-50/60 hover:text-red-900"
              >
                <QrCode className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('Tạo đơn & VietQR', 'Create Order & QR')}</span>
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="crm-open-link-student-btn"
                  onClick={onOpenLinkStudent}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-stone-200 bg-white px-2 py-1.5 text-[11px] font-bold text-stone-700 hover:bg-stone-50"
                >
                  <Link2 className="h-3.5 w-3.5 text-stone-600" />
                  <span>{tr('Liên kết HV', 'Link HV')}</span>
                </button>
                <button
                  type="button"
                  data-testid="crm-checkout-link-btn"
                  onClick={() => void onCreateCheckoutLink()}
                  disabled={isMutating}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-stone-200 bg-white px-2 py-1.5 text-[11px] font-bold text-stone-700 hover:bg-stone-50"
                >
                  <span>{tr('Link đóng phí', 'Pay Link')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Card 2: Spacious Vertical Workflow Controls (never truncated) */}
          <div className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3 text-[11px]">
            {isManager && (
              <div className="space-y-1">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-stone-500">
                  {tr('Phân công tư vấn viên', 'Assign advisor')}
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    data-testid="crm-assign-select"
                    value={assignEmail}
                    onChange={(e) => setAssignEmail(e.target.value)}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px]"
                  >
                    <option value="">{tr('-- Chọn nhân viên --', '-- Select advisor --')}</option>
                    {advisors
                      .filter((a) => a.active !== false)
                      .map((a) => (
                        <option key={a.email} value={a.email}>
                          {a.name} ({a.email.split('@')[0]})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    data-testid="crm-assign-btn"
                    disabled={!assignEmail || isMutating}
                    onClick={() => void onAssign(assignEmail)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 font-bold text-stone-800 hover:bg-stone-50 disabled:opacity-40"
                  >
                    <UserPlus className="h-3 w-3" />
                    <span>{tr('Giao', 'Assign')}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <span className="block text-[10px] font-bold uppercase tracking-wide text-stone-500">
                {tr('Hẹn lịch chăm sóc', 'Follow-up reminder')}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="datetime-local"
                  value={followUpInput}
                  onChange={(e) => setFollowUpInput(e.target.value)}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px]"
                />
                <button
                  type="button"
                  data-testid="crm-followup-btn"
                  disabled={!followUpInput || isMutating}
                  onClick={() => {
                    const iso = fromVnDatetimeLocalValue(followUpInput);
                    if (iso) void onFollowUp(iso);
                  }}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                >
                  <Clock className="h-3 w-3 text-stone-500" />
                  <span>{tr('Hẹn', 'Set')}</span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <span className="block text-[10px] font-bold uppercase tracking-wide text-stone-500">
                {tr('Kết quả xử lý', 'Resolution')}
              </span>
              {thread.status === 'closed' ? (
                <button
                  type="button"
                  data-testid="crm-reopen-btn"
                  disabled={isMutating}
                  onClick={() => void onReopenThread()}
                  className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{tr('Mở lại hội thoại', 'Reopen thread')}</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <select
                    data-testid="crm-close-outcome-select"
                    value={closeOutcome}
                    onChange={(e) => setCloseOutcome(e.target.value as ConsultationOutcome)}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px]"
                  >
                    <option value="registered">{tr('Đã đăng ký', 'Registered')}</option>
                    <option value="declined">{tr('Từ chối', 'Declined')}</option>
                    <option value="no_response">{tr('Không phản hồi', 'No response')}</option>
                    <option value="other">{tr('Khác', 'Other')}</option>
                  </select>
                  <button
                    type="button"
                    data-testid="crm-close-btn"
                    disabled={isMutating}
                    onClick={() => void onCloseThread(closeOutcome)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-stone-300 bg-stone-800 px-2.5 font-bold text-white hover:bg-stone-900"
                  >
                    <CheckCircle className="h-3 w-3" />
                    <span>{tr('Đóng ca', 'Close')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Collapsible Adult 1:1 Script (only when matched, collapsed by default) */}
          {adultScriptInfo.matched && (
            <div className="overflow-hidden rounded-xl border border-indigo-200 bg-white">
              <button
                type="button"
                data-testid="crm-adult-script-accordion-btn"
                onClick={() => setShowAdultScript((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-bold text-indigo-950 hover:bg-indigo-50/60"
              >
                <span>{tr('Kịch bản 1:1 người đi làm (4 bước)', 'Adult 1:1 Script (4 steps)')}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-indigo-700 transition-transform ${
                    showAdultScript ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {showAdultScript && (
                <div className="border-t border-indigo-100 p-2">
                  <AdultScriptHelperCard
                    key={thread.id}
                    info={adultScriptInfo}
                    initialTimeslot={String(thread.lead_meta?.timeslot || '')}
                    onInsertPrompt={(text) => {
                      onComposerModeChange('reply');
                      onDraftChange(draftText ? `${draftText}\n${text}` : text);
                    }}
                    onSaveTimeslotNote={onSaveTimeslotNote}
                    isSavingNote={isMutating}
                  />
                </div>
              )}
            </div>
          )}

          {/* Linked Orders */}
          {orders.length > 0 && (
            <div className="rounded-xl border border-stone-200 bg-white p-2.5 text-xs">
              <p className="font-bold text-stone-800">
                {tr('Đơn hàng gắn với hội thoại', 'Linked Orders')} ({orders.length})
              </p>
              <div className="mt-1.5 space-y-1.5">
                {orders.map((link) => {
                  const ord = link.ktn_orders;
                  const pInfo = link.payment_info || link.paymentInfo || null;
                  const payLabel =
                    ord?.payment_status === 'paid'
                      ? tr('Đã thanh toán', 'Paid')
                      : ord?.payment_status === 'refunded'
                        ? tr('Đã hoàn tiền', 'Refunded')
                        : tr('Chờ thanh toán', 'Pending payment');
                  const appLabel =
                    ord?.approval_status === 'approved'
                      ? tr('Đã duyệt mở khóa', 'Approved')
                      : ord?.approval_status === 'cancelled' || ord?.approval_status === 'rejected'
                        ? tr('Đã hủy', 'Cancelled')
                        : tr('Chờ duyệt', 'Pending approval');
                  const retryablePayment = ord?.ktn_consultation_payments?.find(
                    (p) => p.status === 'needs_review' || p.error
                  );
                  const isQrExpanded = expandedQrOrderId === link.order_id;
                  return (
                    <div
                      key={link.order_id}
                      className="space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 p-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-red-900">{link.order_id}</span>
                        {ord && (
                          <span className="font-bold text-stone-900">{formatVnd(ord.amount)}</span>
                        )}
                      </div>
                      {ord && (
                        <div className="text-[11px] text-stone-700">
                          {ord.course_name} · {payLabel} · {appLabel}
                        </div>
                      )}
                      {retryablePayment?.error && (
                        <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-900">
                          {retryablePayment.error}
                        </div>
                      )}
                      {isQrExpanded && pInfo && (
                        <div className="space-y-1 rounded-lg border border-stone-200 bg-white p-2 text-[10px] text-stone-800">
                          {pInfo.qrUrl && (
                            <img
                              src={pInfo.qrUrl}
                              alt={`VietQR ${link.order_id}`}
                              className="h-28 w-28 rounded border border-stone-100 object-contain"
                            />
                          )}
                          <p className="font-bold">
                            {pInfo.bankName} · {pInfo.accountNo || pInfo.accountNumber}
                          </p>
                          <p className="font-mono font-bold text-red-900">{pInfo.transferContent}</p>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {pInfo?.qrUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedQrOrderId((prev) =>
                                prev === link.order_id ? null : link.order_id
                              )
                            }
                            className="rounded border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                          >
                            {isQrExpanded ? tr('Ẩn QR', 'Hide QR') : tr('Xem lại QR', 'View QR')}
                          </button>
                        )}
                        {onReportTransfer &&
                          ord &&
                          ord.approval_status === 'pending' &&
                          ord.payment_status !== 'paid' && (
                            <button
                              type="button"
                              data-testid={`crm-report-transfer-btn-${link.order_id}`}
                              disabled={reportingOrderId === link.order_id}
                              onClick={async () => {
                                if (reportingOrderId === link.order_id) return;
                                setReportingOrderId(link.order_id);
                                try {
                                  await onReportTransfer(link.order_id);
                                } finally {
                                  setReportingOrderId((prev) =>
                                    prev === link.order_id ? null : prev
                                  );
                                }
                              }}
                              className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              {reportingOrderId === link.order_id
                                ? tr('Đang báo...', 'Reporting...')
                                : tr('Báo khách đã CK', 'Report transferred')}
                            </button>
                          )}
                        {retryablePayment && isManager && (
                          <button
                            type="button"
                            disabled={retryingOrderId === link.order_id}
                            onClick={async () => {
                              if (retryingOrderIdRef.current === link.order_id) return;
                              retryingOrderIdRef.current = link.order_id;
                              setRetryingOrderId(link.order_id);
                              try {
                                await onRetryPayment(link.order_id, retryablePayment.transaction_id);
                              } catch {
                                // Error toast handled by parent workspace
                              } finally {
                                if (retryingOrderIdRef.current === link.order_id) {
                                  retryingOrderIdRef.current = null;
                                }
                                setRetryingOrderId((prev) => (prev === link.order_id ? null : prev));
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950 hover:bg-amber-200 disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3 w-3 ${retryingOrderId === link.order_id ? 'animate-spin' : ''}`} />
                            <span>{tr('Thử cấp lại', 'Retry activation')}</span>
                          </button>
                        )}
                        {isManager && !isOpsManager && (
                          <button
                            type="button"
                            data-testid={`crm-open-order-btn-${link.order_id}`}
                            onClick={() =>
                              navigate(`/admin/orders?orderId=${encodeURIComponent(link.order_id)}`)
                            }
                            className="rounded border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-bold text-red-800 hover:bg-red-50"
                          >
                            {tr('Mở đơn', 'Open order')}
                          </button>
                        )}
                        {isManager && isOpsManager && ord?.approval_status === 'pending' && (
                          <span
                            data-testid={`crm-order-senior-hint-${link.order_id}`}
                            className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                          >
                            {tr('Chờ Quản lý cấp cao duyệt đơn', 'Awaiting Senior Admin approval')}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Flags */}
          {flags.length > 0 && (
            <div
              data-testid="crm-thread-flags-box"
              className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs"
            >
              <p className="font-bold text-amber-950">
                {tr('Cần kiểm duyệt', 'Needs Review')} ({flags.length})
              </p>
              {flags.map((f) => {
                const noteVal = flagNotes[f.message_id] || '';
                const flagCategoryLabel =
                  f.category === 'price'
                    ? tr('Học phí', 'Pricing')
                    : f.category === 'promotion'
                      ? tr('Ưu đãi', 'Promotion')
                      : f.category === 'fit'
                        ? tr('Nhu cầu', 'Fit')
                        : f.category;
                const flagStatusLabel =
                  f.status === 'pending'
                    ? tr('Chờ duyệt', 'Pending')
                    : f.status === 'confirmed'
                      ? tr('Đã xác nhận', 'Confirmed')
                      : f.status === 'dismissed'
                        ? tr('Đã bỏ qua', 'Dismissed')
                        : f.status;
                return (
                  <div
                    key={f.message_id}
                    data-testid={`crm-thread-flag-item-${f.message_id}`}
                    className="rounded-lg border border-amber-200 bg-white p-2 text-[11px] text-amber-950"
                  >
                    <p>
                      <span className="font-bold">[{flagCategoryLabel}]</span> {f.reason} —{' '}
                      <strong>{flagStatusLabel}</strong>
                    </p>
                    {f.excerpt && (
                      <p className="mt-1 rounded bg-stone-50 px-2 py-1 text-stone-700">
                        {f.excerpt}
                      </p>
                    )}
                    {isManager && f.status === 'pending' && onReviewFlag && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          data-testid={`crm-thread-flag-note-${f.message_id}`}
                          value={noteVal}
                          onChange={(e) =>
                            setFlagNotes((prev) => ({
                              ...prev,
                              [f.message_id]: e.target.value,
                            }))
                          }
                          placeholder={tr('Ghi chú duyệt (tùy chọn)...', 'Review note (optional)...')}
                          className="min-w-[120px] flex-1 rounded-lg border border-stone-200 px-2 py-1 text-[11px]"
                        />
                        <button
                          type="button"
                          data-testid={`crm-thread-flag-confirm-${f.message_id}`}
                          disabled={reviewingFlagId === f.message_id}
                          onClick={async () => {
                            setReviewingFlagId(f.message_id);
                            try {
                              await onReviewFlag(
                                f.consultation_id || thread.id,
                                f.message_id,
                                'confirmed',
                                noteVal
                              );
                            } catch {
                              // parent handleReviewFlag already surfaces error toast
                            } finally {
                              setReviewingFlagId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-800 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-900 disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                          <span>{tr('Xác nhận lỗi', 'Confirm')}</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`crm-thread-flag-dismiss-${f.message_id}`}
                          disabled={reviewingFlagId === f.message_id}
                          onClick={async () => {
                            setReviewingFlagId(f.message_id);
                            try {
                              await onReviewFlag(
                                f.consultation_id || thread.id,
                                f.message_id,
                                'dismissed',
                                noteVal
                              );
                            } catch {
                              // parent handleReviewFlag already surfaces error toast
                            } finally {
                              setReviewingFlagId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[10px] font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                        >
                          <XIcon className="h-3 w-3" />
                          <span>{tr('Bỏ qua', 'Dismiss')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Collapsible Events */}
          {events.length > 0 && (
            <div className="rounded-xl border border-stone-200 bg-white p-2.5">
              <button
                type="button"
                onClick={() => setShowEvents((p) => !p)}
                className="text-[11px] font-bold text-stone-500 hover:text-stone-800"
              >
                {showEvents
                  ? tr('Ẩn lịch sử', 'Hide history')
                  : tr(`Lịch sử (${events.length})`, `History (${events.length})`)}
              </button>
              {showEvents && (
                <div className="mt-1.5 space-y-1 text-[11px] text-stone-600">
                  {events.map((ev) => (
                    <div key={String(ev.id)} className="flex justify-between gap-2">
                      <span>
                        <strong>{formatConsultationEventKind(ev.kind, lang)}</strong> ·{' '}
                        {ev.actor_email || tr('Hệ thống', 'System')}
                      </span>
                      <span>{formatVnDateTime(ev.created_at, lang)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
};

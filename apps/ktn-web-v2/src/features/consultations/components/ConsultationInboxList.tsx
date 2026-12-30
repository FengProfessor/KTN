import React, { useState } from 'react';
import {
  Search,
  UserCheck,
  SlidersHorizontal,
  X,
  ChevronLeft,
  ChevronRight,
  Phone,
  Sparkles,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import type {
  ConsultationAdvisor,
  ConsultationChannel,
  ConsultationInboxItem,
  ConsultationSupportCategory,
} from '@/types/ktn.types';
import {
  formatConsultationSourceLabel,
  getSupportCategoryMeta,
  SUPPORT_CATEGORY_OPTIONS,
} from '../utils/consultationHelpers';

interface ConsultationInboxListProps {
  items: ConsultationInboxItem[];
  hasMore: boolean;
  isLoading: boolean;
  selectedId: string | null;
  channelFilter: ConsultationChannel | '';
  statusFilter: string;
  categoryFilter: ConsultationSupportCategory | '';
  ownerFilter: string;
  searchQuery: string;
  hasPhoneOnly?: boolean;
  staleAnonymousCount?: number;
  cleaningStale?: boolean;
  offset: number;
  isManager: boolean;
  currentEmail: string;
  advisors: ConsultationAdvisor[];
  onChannelChange: (channel: ConsultationChannel | '') => void;
  onStatusChange: (status: string) => void;
  onCategoryChange: (category: ConsultationSupportCategory | '') => void;
  onOwnerChange: (owner: string) => void;
  onSearchChange: (q: string) => void;
  onHasPhoneOnlyChange?: (val: boolean) => void;
  onCleanupStaleAnonymous?: () => Promise<void>;
  onPageChange: (nextOffset: number) => void;
  onSelect: (item: ConsultationInboxItem) => void;
  onClaim: (id: string) => Promise<void>;
  claimingId?: string | null;
}

export function formatConsultationLeadTitle(
  item: Pick<ConsultationInboxItem, 'id' | 'channel' | 'customer_name' | 'customer_phone' | 'zalo_user_id' | 'lead_meta'>
): string {
  if (item.customer_name && item.customer_name.trim()) return item.customer_name.trim();
  if (item.customer_phone && item.customer_phone.trim()) return item.customer_phone.trim();
  if (item.zalo_user_id && item.zalo_user_id.trim()) {
    return `Khách Zalo (${item.zalo_user_id.slice(-6)})`;
  }
  const meta = item.lead_meta;
  const hint = meta?.target_learner || meta?.goal;
  if (hint && String(hint).trim()) {
    const ch = item.channel === 'zalo_oa' ? 'Zalo' : item.channel === 'messenger' ? 'FB' : 'Web';
    return `${ch} · ${String(hint).trim().slice(0, 32)} (#${item.id.slice(-4)})`;
  }
  const chLabel =
    item.channel === 'zalo_oa' ? 'Khách Zalo' : item.channel === 'messenger' ? 'Khách Fanpage' : 'Khách Web';
  return `${chLabel} #${item.id.slice(-4)}`;
}

function getLeadInitials(name: string): string {
  const words = String(name || '')
    .replace(/[#()\d·_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'KW';
}

function formatCompactTime(iso?: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const now = new Date();
  const fmtDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  if (fmtDate.format(d) === fmtDate.format(now)) {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  }
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
  }).format(d);
}

export const ConsultationInboxList: React.FC<ConsultationInboxListProps> = ({
  items,
  hasMore,
  isLoading,
  selectedId,
  channelFilter: _channelFilter,
  statusFilter,
  categoryFilter,
  ownerFilter,
  searchQuery,
  hasPhoneOnly = false,
  staleAnonymousCount = 0,
  cleaningStale = false,
  offset,
  isManager,
  currentEmail,
  advisors,
  onChannelChange: _onChannelChange,
  onStatusChange,
  onCategoryChange,
  onOwnerChange,
  onSearchChange,
  onHasPhoneOnlyChange,
  onCleanupStaleAnonymous,
  onPageChange,
  onSelect,
  onClaim,
  claimingId,
}) => {
  const { lang, tr } = useI18n();
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [confirmCleanup, setConfirmCleanup] = useState(false);

  const advisorNameByEmail = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const adv of advisors) {
      if (adv?.email && adv?.name) {
        map.set(adv.email.trim().toLowerCase(), adv.name.trim());
      }
    }
    return map;
  }, [advisors]);

  const statuses: Array<{ value: string; label: string }> = [
    { value: '', label: tr('Mọi trạng thái', 'All statuses') },
    { value: 'needs_attention', label: tr('Cần xử lý', 'Needs Attention') },
    { value: 'waiting', label: tr('Chờ nhận', 'Waiting') },
    { value: 'unanswered', label: tr('Chưa trả lời', 'Unanswered') },
    { value: 'overdue', label: tr('Quá hạn', 'Overdue') },
    { value: 'open', label: tr('Đang tư vấn', 'Open') },
    { value: 'paid_pending', label: tr('Đã TT · Chờ duyệt', 'Paid pending') },
    { value: 'bot', label: tr('Tự động', 'Auto') },
    { value: 'closed', label: tr('Đã đóng', 'Closed') },
  ];

  const quickStatusPills: Array<{ value: string; label: string }> = [
    { value: 'needs_attention', label: tr('Cần xử lý', 'Action') },
    { value: '', label: tr('Tất cả', 'All') },
    { value: 'bot', label: tr('Tự động', 'Auto') },
    { value: 'closed', label: tr('Đã đóng', 'Done') },
  ];

  const isCustomStatusFilter =
    Boolean(statusFilter) && !quickStatusPills.some((p) => p.value === statusFilter);
  const activeAdvancedCount =
    (categoryFilter ? 1 : 0) + (ownerFilter ? 1 : 0) + (isCustomStatusFilter ? 1 : 0);

  const sortedItems =
    statusFilter === '' || statusFilter === 'needs_attention'
      ? [...items].sort((a, b) => {
          const score = (x: ConsultationInboxItem) =>
            x.status === 'closed'
              ? 0
              : (x.status === 'waiting' ? 5 : 0) +
                (x.is_overdue ? 4 : 0) +
                (x.reply_pending && x.customer_phone ? 4 : x.reply_pending ? 2 : 0) +
                (x.has_paid_pending ? 2 : 0);
          const diff = score(b) - score(a);
          if (diff !== 0) return diff;
          return Date.parse(b.updated_at || '') - Date.parse(a.updated_at || '');
        })
      : items;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xs">
      {/* Meta-style 2-row compact header: Row 1 Search + Có SĐT + Filter button, Row 2 4 Smart Folders */}
      <div className="shrink-0 space-y-2 border-b border-stone-200 p-2.5">
        <div className="flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-stone-400" />
            <input
              type="text"
              data-testid="crm-inbox-search-input"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={tr('Tìm khách, SĐT, mã phiếu...', 'Search name, phone, code...')}
              className="h-8 w-full rounded-xl border border-stone-200 bg-stone-50 pl-8 pr-2.5 text-base sm:text-xs text-stone-900 placeholder:text-stone-400 focus:border-red-800 focus:bg-white focus:outline-none"
            />
          </div>
          {onHasPhoneOnlyChange && (
            <button
              type="button"
              data-testid="crm-has-phone-filter-btn"
              onClick={() => onHasPhoneOnlyChange(!hasPhoneOnly)}
              title={tr('Chỉ xem khách đã để lại số điện thoại', 'Filter leads with phone number')}
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border px-2 text-[11px] font-bold transition-colors ${
                hasPhoneOnly
                  ? 'border-emerald-700 bg-emerald-700 text-white shadow-2xs'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Phone className="h-3 w-3" />
              <span>{tr('Có SĐT', 'Phone')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="crm-toggle-filters-btn"
            onClick={() => setShowAdvancedFilters((prev) => !prev)}
            className={`relative inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl border text-xs font-bold transition-colors ${
              activeAdvancedCount > 0 ? 'px-2' : 'w-8'
            } ${
              showAdvancedFilters || activeAdvancedCount > 0
                ? 'border-red-300 bg-red-50 text-red-900'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
            title={tr('Bộ lọc', 'Filters')}
            aria-label={tr('Bộ lọc', 'Filters')}
          >
            <SlidersHorizontal className="h-4 w-4" />
            {activeAdvancedCount > 0 && (
              <span className="rounded-full bg-red-700 px-1.5 text-[10px] font-extrabold text-white">
                {activeAdvancedCount}
              </span>
            )}
          </button>
        </div>

        {/* 4 Smart Folders (Meta Business Suite style) */}
        <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)_minmax(0,0.95fr)_minmax(0,0.95fr)] gap-0.5 rounded-xl bg-stone-100 p-0.5" data-testid="crm-quick-status-pills">
          {quickStatusPills.map((s) => (
            <button
              key={s.value || 'all-status'}
              type="button"
              data-testid={`crm-quick-status-${s.value || 'all'}`}
              title={s.label}
              onClick={() => onStatusChange(s.value)}
              className={`truncate rounded-lg px-1 py-1 text-[10.5px] font-bold transition-colors ${
                statusFilter === s.value
                  ? 'bg-white text-red-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Active Advanced Filter Chips (when collapsed) */}
        {!showAdvancedFilters && activeAdvancedCount > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[10px]">
            {categoryFilter && (
              <button
                type="button"
                onClick={() => onCategoryChange('')}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 font-semibold text-stone-800 hover:bg-stone-200"
              >
                <span>{getSupportCategoryMeta(categoryFilter, lang).label}</span>
                <X className="h-2.5 w-2.5" />
              </button>
            )}
            {ownerFilter && (
              <button
                type="button"
                onClick={() => onOwnerChange('')}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 font-semibold text-stone-800 hover:bg-stone-200"
              >
                <span className="max-w-[110px] truncate">{ownerFilter === 'unassigned' ? tr('Chưa phân công', 'Unassigned') : ownerFilter}</span>
                <X className="h-2.5 w-2.5" />
              </button>
            )}
            {isCustomStatusFilter && (
              <button
                type="button"
                onClick={() => onStatusChange('')}
                className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 font-semibold text-red-900 hover:bg-red-100"
              >
                <span>{statuses.find((s) => s.value === statusFilter)?.label || statusFilter}</span>
                <X className="h-2.5 w-2.5" />
              </button>
            )}
          </div>
        )}

        {/* Collapsible Advanced Filters */}
        {showAdvancedFilters && (
          <div className="space-y-1.5 rounded-xl border border-stone-200 bg-stone-50 p-2">
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <select
                data-testid="crm-category-filter"
                value={categoryFilter}
                onChange={(e) => onCategoryChange(e.target.value as ConsultationSupportCategory | '')}
                className="w-full min-w-0 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-800"
              >
                <option value="">{tr('Mọi phân loại hỗ trợ', 'All categories')}</option>
                {SUPPORT_CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {lang === 'en' ? c.labelEn : c.labelVi}
                  </option>
                ))}
              </select>

              <select
                data-testid="crm-status-filter"
                value={statusFilter}
                onChange={(e) => onStatusChange(e.target.value)}
                className="w-full min-w-0 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-800"
              >
                {statuses.map((s) => (
                  <option key={s.value || 'all'} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>

              {isManager && (
                <select
                  data-testid="crm-owner-filter"
                  value={ownerFilter}
                  onChange={(e) => onOwnerChange(e.target.value)}
                  className="w-full min-w-0 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-800 sm:col-span-2"
                >
                  <option value="">{tr('Mọi nhân viên', 'All advisors')}</option>
                  <option value="unassigned">{tr('Chưa phân công', 'Unassigned')}</option>
                  {advisors.map((a) => (
                    <option key={a.email} value={a.email}>
                      {a.name || a.email}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {activeAdvancedCount > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onCategoryChange('');
                    onOwnerChange('');
                    if (isCustomStatusFilter) onStatusChange('');
                  }}
                  className="text-[11px] font-bold text-red-800 hover:underline"
                >
                  {tr('Xóa bộ lọc nâng cao', 'Clear filters')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible stale anonymous cleanup prompt for Managers */}
      {isManager && staleAnonymousCount > 0 && onCleanupStaleAnonymous && (
        <div
          data-testid="crm-stale-cleanup-banner"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-950"
        >
          <span className="inline-flex min-w-0 items-center gap-1 truncate font-medium">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span className="truncate">
              {tr(`${staleAnonymousCount} ca ẩn danh cũ (>7 ngày)`, `${staleAnonymousCount} stale anonymous (>7d)`)}
            </span>
          </span>
          {confirmCleanup ? (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                data-testid="crm-cleanup-stale-confirm-btn"
                disabled={cleaningStale}
                onClick={async () => {
                  try {
                    await onCleanupStaleAnonymous();
                  } finally {
                    setConfirmCleanup(false);
                  }
                }}
                className="rounded-lg bg-red-800 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-red-900 disabled:opacity-50"
              >
                {cleaningStale ? tr('Đang dọn...', 'Cleaning...') : tr('Xác nhận', 'Confirm')}
              </button>
              <button
                type="button"
                disabled={cleaningStale}
                onClick={() => setConfirmCleanup(false)}
                className="rounded-lg border border-amber-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
              >
                {tr('Hủy', 'Cancel')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="crm-cleanup-stale-btn"
              onClick={() => setConfirmCleanup(true)}
              className="shrink-0 rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-950 hover:bg-amber-100"
            >
              {tr('Dọn gọn', 'Clean up')}
            </button>
          )}
        </div>
      )}

      {/* Compact Scannable Threads List */}
      <div className="min-h-0 flex-1 divide-y divide-stone-100 overflow-y-auto">
        {isLoading && sortedItems.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            {tr('Đang tải hộp thư...', 'Loading inbox...')}
          </div>
        ) : sortedItems.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            {tr('Chưa có hội thoại nào khớp bộ lọc.', 'No conversations match filters.')}
          </div>
        ) : (
          sortedItems.map((item) => {
            const isSelected = selectedId === item.id;
            const isUnassigned = !item.owner_email;
            const isLockedForAdvisor =
              !isManager &&
              item.owner_email &&
              item.owner_email.toLowerCase() !== currentEmail.toLowerCase();
            const needsClaimFirst =
              !isManager &&
              isUnassigned &&
              (item.status === 'waiting' || item.status === 'bot');
            const displayTitle = formatConsultationLeadTitle(item);
            const initials = getLeadInitials(displayTitle);
            const avatarTone =
              item.is_overdue || item.category === 'khieu_nai'
                ? 'bg-red-100 text-red-900'
                : item.student_code || item.verified_student_code
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-stone-200 text-stone-800';
            const catMeta = getSupportCategoryMeta(item.category || 'tuyen_sinh', lang);

            return (
              <div
                key={item.id}
                data-testid={`crm-inbox-item-${item.id}`}
                onClick={() => {
                  if (!needsClaimFirst && !isLockedForAdvisor) {
                    onSelect(item);
                  }
                }}
                className={`flex items-start gap-2.5 px-3 py-2.5 transition-colors ${
                  needsClaimFirst || isLockedForAdvisor ? 'cursor-default' : 'cursor-pointer'
                } ${
                  isSelected
                    ? 'border-l-4 border-l-red-800 bg-red-50/50'
                    : 'hover:bg-stone-50'
                }`}
              >
                {/* Avatar + Unread/Pending Dot */}
                <div className="relative mt-0.5 shrink-0">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full text-[11px] font-extrabold ${avatarTone}`}
                  >
                    {initials}
                  </div>
                  {item.reply_pending && item.status !== 'closed' && (
                    <span
                      title={tr('Chờ trả lời', 'Pending reply')}
                      className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red-600"
                    />
                  )}
                </div>

                {/* Main Content (3 compact rows) */}
                <div className="min-w-0 flex-1">
                  {/* Row 1: Title + Short Time */}
                  <div className="flex items-baseline justify-between gap-2">
                    <p
                      className={`truncate text-[13px] ${
                        item.reply_pending ? 'font-extrabold text-stone-950' : 'font-semibold text-stone-800'
                      }`}
                    >
                      {displayTitle}
                    </p>
                    <span className="shrink-0 text-[10px] font-medium text-stone-400">
                      {formatCompactTime(item.updated_at)}
                    </span>
                  </div>

                  {/* Row 2: 1-line preview */}
                  <p className="mt-0.5 truncate text-xs text-stone-500">
                    {item.last_message_preview ? (
                      <>
                        <span className="font-medium text-stone-600">
                          {item.last_message_sender === 'customer' || item.last_message_sender === 'external'
                            ? tr('Khách: ', 'Guest: ')
                            : item.last_message_sender === 'bot'
                              ? tr('Trợ lý: ', 'Assistant: ')
                              : item.last_message_sender === 'note'
                                ? tr('Ghi chú: ', 'Note: ')
                                : tr('Bạn: ', 'You: ')}
                        </span>
                        {item.last_message_preview}
                      </>
                    ) : (
                      item.customer_phone || item.owner_email || tr('Hội thoại Web', 'Web conversation')
                    )}
                  </p>

                  {/* Row 3: Category pill + phone + source/owner + ghost claim */}
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-1">
                      <span className={`rounded border px-1.5 py-0 text-[10px] font-bold leading-4 ${catMeta.badgeClass}`}>
                        {catMeta.label}
                      </span>
                      {item.customer_phone && (
                        <span className="inline-flex items-center gap-0.5 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0 font-mono text-[10px] font-semibold text-emerald-900 leading-4">
                          <Phone className="h-2.5 w-2.5" />
                          <span>{item.customer_phone}</span>
                        </span>
                      )}
                      {item.ticket_code && (
                        <span className="rounded bg-stone-100 px-1.5 py-0 font-mono text-[10px] font-semibold text-stone-700 leading-4">
                          {item.ticket_code}
                        </span>
                      )}
                      {!item.ticket_code && item.source_tag && (
                        <span className="rounded bg-stone-100 px-1.5 py-0 text-[9px] font-medium text-stone-600 leading-4">
                          {formatConsultationSourceLabel(item.source_tag, lang)}
                        </span>
                      )}
                      {item.owner_email && (
                        <span className="max-w-[96px] truncate rounded bg-stone-100 px-1.5 py-0 text-[9px] font-medium text-stone-600 leading-4">
                          {advisorNameByEmail.get(item.owner_email.trim().toLowerCase()) || item.owner_email.split('@')[0]}
                        </span>
                      )}
                      {item.is_overdue && (
                        <span className="rounded bg-red-600 px-1.5 py-0 text-[9px] font-bold text-white leading-4">
                          {tr('Quá hạn', 'Overdue')}
                        </span>
                      )}
                      {!item.is_overdue && item.has_paid_pending && (
                        <span className="rounded bg-emerald-600 px-1.5 py-0 text-[9px] font-bold text-white leading-4">
                          {tr('Đã TT', 'Paid')}
                        </span>
                      )}
                      {!item.is_overdue && !item.has_paid_pending && item.status === 'bot' && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0 text-[9px] font-bold text-indigo-800 leading-4">
                          {tr('Tự động', 'Auto')}
                        </span>
                      )}
                    </div>

                    {(isUnassigned || needsClaimFirst) && (
                      <button
                        type="button"
                        data-testid={`crm-claim-btn-${item.id}`}
                        disabled={claimingId === item.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void onClaim(item.id);
                        }}
                        className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-300 bg-white px-2 py-0.5 text-[10px] font-bold text-red-800 hover:bg-red-50 disabled:opacity-50"
                      >
                        <UserCheck className="h-2.5 w-2.5" />
                        <span>{tr('Nhận ca', 'Claim')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {(offset > 0 || hasMore) && (
        <div className="flex items-center justify-between border-t border-stone-200 px-3 py-2 text-xs">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => onPageChange(Math.max(0, offset - 50))}
            aria-label={tr('Trang trước', 'Previous page')}
            title={tr('Trang trước', 'Previous page')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-[11px] text-stone-500">
            {offset + 1} – {offset + items.length}
          </span>
          <button
            type="button"
            disabled={!hasMore}
            onClick={() => onPageChange(offset + 50)}
            aria-label={tr('Trang sau', 'Next page')}
            title={tr('Trang sau', 'Next page')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};

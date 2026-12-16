import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, CheckCircle2, AlertCircle, Save, X } from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import { estimateCourseDurationAmount, formatVnd } from '@/lib/utils';
import type { KtnPaymentConfigRecord } from '@/types/ktn.types';

interface PaymentSettingsPanelProps {
  isDemoMode: boolean;
}

const BANK_OPTIONS: Array<{ id: string; name: string }> = [
  { id: 'MB', name: 'MBBank' },
  { id: 'VCB', name: 'Vietcombank' },
  { id: 'TCB', name: 'Techcombank' },
  { id: 'ACB', name: 'ACB' },
  { id: 'BIDV', name: 'BIDV' },
  { id: 'ICB', name: 'VietinBank' },
  { id: 'VPB', name: 'VPBank' },
  { id: 'TPB', name: 'TPBank' },
  { id: 'STB', name: 'Sacombank' },
];

const DEMO_PAYMENT_CONFIG: KtnPaymentConfigRecord = {
  id: 'default',
  bank_id: 'MB',
  bank_name: 'MBBank',
  account_no: '0988888888',
  account_name: 'HOC VIEN KHONG TU NHI',
  default_amount: 360000,
  auto_approve_webhook: false,
  course_prices: {
    __plans: { three_months: 1080000 },
    BUNDLE_YCT_ALL: { title: 'Trọn bộ 6 khóa YCT', price: 2990000 },
  },
};

function parseDigitsInt(raw: string): number | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  const num = Number(digits);
  return Number.isFinite(num) ? Math.trunc(num) : null;
}

function formatInputVnd(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return '';
  const num = typeof raw === 'number' ? raw : parseDigitsInt(raw);
  if (num === null) return '';
  return num.toLocaleString('vi-VN');
}

interface ChangeDiffItem {
  label: string;
  from: string;
  to: string;
}

export const PaymentSettingsPanel: React.FC<PaymentSettingsPanelProps> = ({ isDemoMode }) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const [demoConfig, setDemoConfig] = useState<KtnPaymentConfigRecord>(DEMO_PAYMENT_CONFIG);

  const configQuery = useQuery<KtnPaymentConfigRecord | null>({
    queryKey: ['ktn-payment-config', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getPaymentConfig !== 'function') {
        return demoConfig;
      }
      return ktnApi.getPaymentConfig();
    },
    staleTime: 30_000,
    retry: false,
  });

  const [bankId, setBankId] = useState('MB');
  const [bankName, setBankName] = useState('MBBank');
  const [customBankMode, setCustomBankMode] = useState(false);
  const [accountNo, setAccountNo] = useState('');
  const [accountName, setAccountName] = useState('');
  const [autoApprove, setAutoApprove] = useState(false);
  const [monthlyInput, setMonthlyInput] = useState('360.000');
  const [threeMonthsInput, setThreeMonthsInput] = useState('');
  const [bundleInput, setBundleInput] = useState('2.990.000');
  const [shortTermMode, setShortTermMode] = useState<'full_month' | 'prorate_daily'>('full_month');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const serverBaseline = useMemo(() => {
    const cfg = configQuery.data;
    const prices = (cfg?.course_prices && typeof cfg.course_prices === 'object') ? cfg.course_prices : {};
    const plansObj = (prices.__plans && typeof prices.__plans === 'object' && !Array.isArray(prices.__plans))
      ? (prices.__plans as {
          three_months?: number;
          threeMonths?: number;
          short_term_mode?: string;
          shortTermMode?: string;
        })
      : {};
    const raw3m = Number(plansObj.three_months ?? plansObj.threeMonths);
    const rawShortTerm = String(plansObj.short_term_mode ?? plansObj.shortTermMode ?? '').trim();
    const resolvedShortTermMode: 'full_month' | 'prorate_daily' =
      rawShortTerm === 'prorate_daily' ? 'prorate_daily' : 'full_month';
    const bundleEntry = prices.BUNDLE_YCT_ALL;
    const rawBundle = Number(
      typeof bundleEntry === 'number' ? bundleEntry : bundleEntry?.price
    );
    return {
      bankId: cfg?.bank_id || 'MB',
      bankName: cfg?.bank_name || 'MBBank',
      accountNo: cfg?.account_no || '',
      accountName: cfg?.account_name || 'HOC VIEN KHONG TU NHI',
      autoApprove: Boolean(cfg?.auto_approve_webhook),
      monthly: Number(cfg?.default_amount) > 0 ? Math.trunc(Number(cfg?.default_amount)) : 360000,
      threeMonths: Number.isFinite(raw3m) && raw3m > 0 ? Math.trunc(raw3m) : null,
      bundle: Number.isFinite(rawBundle) && rawBundle > 0 ? Math.trunc(rawBundle) : 2990000,
      shortTermMode: resolvedShortTermMode,
    };
  }, [configQuery.data]);

  useEffect(() => {
    const known = BANK_OPTIONS.some((b) => b.id === serverBaseline.bankId);
    setBankId(serverBaseline.bankId);
    setBankName(serverBaseline.bankName);
    setCustomBankMode(!known);
    setAccountNo(serverBaseline.accountNo);
    setAccountName(serverBaseline.accountName);
    setAutoApprove(serverBaseline.autoApprove);
    setMonthlyInput(formatInputVnd(serverBaseline.monthly));
    setThreeMonthsInput(serverBaseline.threeMonths ? formatInputVnd(serverBaseline.threeMonths) : '');
    setBundleInput(formatInputVnd(serverBaseline.bundle));
    setShortTermMode(serverBaseline.shortTermMode);
    setFormError(null);
  }, [serverBaseline]);

  const parsedMonthly = parseDigitsInt(monthlyInput) ?? 0;
  const parsedThreeMonths = parseDigitsInt(threeMonthsInput);
  const parsedBundle = parseDigitsInt(bundleInput) ?? 0;
  const effectiveThreeMonthsPreview = parsedThreeMonths && parsedThreeMonths > 0
    ? parsedThreeMonths
    : (parsedMonthly > 0 ? parsedMonthly * 3 : 0);
  const preview10Days = estimateCourseDurationAmount({
    monthlyPrice: parsedMonthly > 0 ? parsedMonthly : 360000,
    threeMonthsPrice: effectiveThreeMonthsPreview,
    preset: '10d',
    shortTermMode,
  });

  const pendingChanges = useMemo<ChangeDiffItem[]>(() => {
    const items: ChangeDiffItem[] = [];
    if (bankId.trim() !== serverBaseline.bankId || bankName.trim() !== serverBaseline.bankName) {
      items.push({
        label: tr('Ngân hàng', 'Bank'),
        from: `${serverBaseline.bankName} (${serverBaseline.bankId})`,
        to: `${bankName.trim()} (${bankId.trim()})`,
      });
    }
    if (accountNo.trim() !== serverBaseline.accountNo) {
      items.push({
        label: tr('Số tài khoản', 'Account number'),
        from: serverBaseline.accountNo || tr('(trống)', '(empty)'),
        to: accountNo.trim(),
      });
    }
    if (accountName.trim() !== serverBaseline.accountName) {
      items.push({
        label: tr('Tên chủ tài khoản', 'Account holder'),
        from: serverBaseline.accountName,
        to: accountName.trim(),
      });
    }
    if (autoApprove !== serverBaseline.autoApprove) {
      items.push({
        label: tr('Tự động duyệt chuyển khoản', 'Auto-approve transfer'),
        from: serverBaseline.autoApprove ? tr('Bật', 'On') : tr('Tắt', 'Off'),
        to: autoApprove ? tr('Bật', 'On') : tr('Tắt', 'Off'),
      });
    }
    if (parsedMonthly !== serverBaseline.monthly) {
      items.push({
        label: tr('Giá chuẩn 1 tháng', 'Standard 1-month price'),
        from: formatVnd(serverBaseline.monthly),
        to: formatVnd(parsedMonthly),
      });
    }
    const base3mDisplay = serverBaseline.threeMonths
      ? formatVnd(serverBaseline.threeMonths)
      : `${formatVnd(serverBaseline.monthly * 3)} (${tr('tự nhân 3', 'auto ×3')})`;
    const next3mDisplay = parsedThreeMonths
      ? formatVnd(parsedThreeMonths)
      : `${formatVnd(parsedMonthly * 3)} (${tr('tự nhân 3', 'auto ×3')})`;
    if ((parsedThreeMonths ?? null) !== serverBaseline.threeMonths) {
      items.push({
        label: tr('Giá chuẩn gói 3 tháng', 'Standard 3-month price'),
        from: base3mDisplay,
        to: next3mDisplay,
      });
    }
    if (parsedBundle !== serverBaseline.bundle) {
      items.push({
        label: tr('Giá gói Trọn bộ 6 khóa', '6-course bundle price'),
        from: formatVnd(serverBaseline.bundle),
        to: formatVnd(parsedBundle),
      });
    }
    if (shortTermMode !== serverBaseline.shortTermMode) {
      const modeLabel = (m: 'full_month' | 'prorate_daily') =>
        m === 'prorate_daily'
          ? tr('Chia theo số ngày', 'Prorate daily')
          : tr('Tính tròn theo tháng', 'Full month');
      items.push({
        label: tr('Cách tính tiền dưới 1 tháng', 'Under-1-month pricing rule'),
        from: modeLabel(serverBaseline.shortTermMode),
        to: modeLabel(shortTermMode),
      });
    }
    return items;
  }, [
    accountName,
    accountNo,
    autoApprove,
    bankId,
    bankName,
    parsedBundle,
    parsedMonthly,
    parsedThreeMonths,
    serverBaseline,
    shortTermMode,
    tr,
  ]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        bankId: bankId.trim(),
        bankName: bankName.trim(),
        accountNo: accountNo.trim(),
        accountName: accountName.trim(),
        defaultAmount: parsedMonthly,
        autoApproveWebhook: autoApprove,
        coursePrices: {
          __plans: {
            three_months: parsedThreeMonths ?? null,
            short_term_mode: shortTermMode,
          },
          BUNDLE_YCT_ALL: {
            title: 'Trọn bộ 6 khóa YCT',
            price: parsedBundle,
          },
        },
      };

      if (isDemoMode || typeof ktnApi?.updatePaymentConfig !== 'function') {
        const nextPlans: { three_months?: number; short_term_mode: 'full_month' | 'prorate_daily' } = {
          short_term_mode: shortTermMode,
        };
        if (parsedThreeMonths) {
          nextPlans.three_months = parsedThreeMonths;
        }
        const nextDemo: KtnPaymentConfigRecord = {
          ...demoConfig,
          bank_id: payload.bankId,
          bank_name: payload.bankName,
          account_no: payload.accountNo,
          account_name: payload.accountName,
          default_amount: payload.defaultAmount,
          auto_approve_webhook: payload.autoApproveWebhook,
          course_prices: {
            ...(demoConfig.course_prices || {}),
            __plans: nextPlans,
            BUNDLE_YCT_ALL: payload.coursePrices.BUNDLE_YCT_ALL,
          },
        };
        setDemoConfig(nextDemo);
        return { ok: true, config: nextDemo };
      }

      return ktnApi.updatePaymentConfig(payload);
    },
    onSuccess: () => {
      setConfirmOpen(false);
      queryClient.invalidateQueries({ queryKey: ['ktn-payment-config'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-course-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-courses'] });
      addToast({
        title: tr('Đã lưu cài đặt thanh toán & bảng giá', 'Saved payment & pricing settings'),
        variant: 'success',
      });
    },
    onError: (err) => {
      setConfirmOpen(false);
      addToast({
        title: tr('Chưa lưu được cài đặt', 'Could not save settings'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const validateAndAskConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!bankId.trim() || bankId.trim().length > 20) {
      setFormError(tr('Vui lòng chọn hoặc nhập mã ngân hàng hợp lệ.', 'Please enter a valid bank code.'));
      return;
    }
    if (!bankName.trim()) {
      setFormError(tr('Vui lòng nhập tên ngân hàng.', 'Please enter bank name.'));
      return;
    }
    if (!/^\d{6,20}$/.test(accountNo.trim())) {
      setFormError(tr('Số tài khoản chỉ gồm chữ số (6 đến 20 số).', 'Account number must be 6–20 digits.'));
      return;
    }
    if (!accountName.trim()) {
      setFormError(tr('Vui lòng nhập tên chủ tài khoản.', 'Please enter account holder name.'));
      return;
    }
    if (parsedMonthly < 10000 || parsedMonthly > 100000000) {
      setFormError(tr('Giá chuẩn 1 tháng phải từ 10.000đ đến 100.000.000đ.', 'Standard monthly price must be between 10,000đ and 100,000,000đ.'));
      return;
    }
    if (parsedThreeMonths !== null && (parsedThreeMonths < 10000 || parsedThreeMonths > 100000000)) {
      setFormError(tr('Giá chuẩn gói 3 tháng phải từ 10.000đ đến 100.000.000đ.', 'Standard 3-month price must be between 10,000đ and 100,000,000đ.'));
      return;
    }
    if (parsedBundle < 10000 || parsedBundle > 100000000) {
      setFormError(tr('Giá gói Trọn bộ 6 khóa phải từ 10.000đ đến 100.000.000đ.', 'Bundle price must be between 10,000đ and 100,000,000đ.'));
      return;
    }
    setConfirmOpen(true);
  };

  return (
    <section
      id="payment-settings"
      data-testid="payment-settings-panel"
      className="space-y-3 rounded-2xl border border-stone-200/90 bg-white p-3.5 shadow-2xs sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-red-900">
            <CreditCard className="h-4 w-4" />
            {tr('Thanh toán & Bảng giá', 'Payment & Pricing')}
          </div>
          <p className="mt-0.5 text-xs text-stone-600">
            {tr(
              'Chỉnh tài khoản nhận tiền, bật/tắt tự duyệt đơn và đổi học phí chuẩn áp dụng toàn hệ thống.',
              'Manage receiving bank account, automatic approval, and center-wide standard pricing.'
            )}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
            autoApprove ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-100 text-stone-700'
          }`}
        >
          {autoApprove ? tr('Đang bật tự duyệt', 'Auto-approve ON') : tr('Duyệt thủ công', 'Manual approval')}
        </span>
      </div>

      <form onSubmit={validateAndAskConfirm} className="space-y-3">
        {/* Bank Account Section */}
        <div className="space-y-2.5 rounded-xl border border-stone-200/80 bg-stone-50/60 p-3">
          <p className="text-xs font-bold text-stone-900">
            {tr('Tài khoản ngân hàng nhận học phí', 'Receiving Bank Account')}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Ngân hàng', 'Bank')}
              </label>
              <select
                data-testid="payment-bank-select"
                value={customBankMode ? '__OTHER__' : bankId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__OTHER__') {
                    setCustomBankMode(true);
                    return;
                  }
                  setCustomBankMode(false);
                  const found = BANK_OPTIONS.find((b) => b.id === val);
                  setBankId(val);
                  if (found) setBankName(found.name);
                }}
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
              >
                {BANK_OPTIONS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.id})
                  </option>
                ))}
                <option value="__OTHER__">{tr('Ngân hàng khác...', 'Other bank...')}</option>
              </select>
            </div>

            {customBankMode && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                    {tr('Mã ngân hàng', 'Bank code')}
                  </label>
                  <input
                    type="text"
                    value={bankId}
                    onChange={(e) => setBankId(e.target.value.toUpperCase())}
                    placeholder="VD: HDB"
                    className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                    {tr('Tên ngân hàng', 'Bank name')}
                  </label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="VD: HDBank"
                    className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Số tài khoản', 'Account number')}
              </label>
              <input
                type="text"
                inputMode="numeric"
                data-testid="payment-account-no-input"
                value={accountNo}
                onChange={(e) => setAccountNo(e.target.value.replace(/\D/g, '').slice(0, 20))}
                placeholder="VD: 0988888888"
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>

            <div className={customBankMode ? 'sm:col-span-2' : ''}>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Tên chủ tài khoản', 'Account holder')}
              </label>
              <input
                type="text"
                data-testid="payment-account-name-input"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="HOC VIEN KHONG TU NHI"
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-stone-200 bg-white p-2.5">
            <input
              type="checkbox"
              data-testid="payment-auto-approve-toggle"
              checked={autoApprove}
              onChange={(e) => setAutoApprove(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 text-red-800 focus:ring-red-700"
            />
            <span className="text-xs leading-relaxed text-stone-700">
              <strong className="block text-stone-900">
                {tr('Tự động duyệt khi khách chuyển khoản đúng', 'Auto-approve matching transfers')}
              </strong>
              {tr(
                'Hệ thống tự mở khóa học ngay khi nhận được tiền đúng mã đơn và đúng số tiền. Tắt nếu muốn quản lý tự kiểm tra rồi duyệt tay.',
                'Unlocks courses automatically as soon as exact transfer arrives.'
              )}
            </span>
          </label>
        </div>

        {/* Standard Pricing Section */}
        <div className="space-y-2.5 rounded-xl border border-stone-200/80 bg-stone-50/60 p-3">
          <p className="text-xs font-bold text-stone-900">
            {tr('Bảng giá chuẩn toàn trung tâm', 'Standard Center Pricing')}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Giá chuẩn 1 tháng (đ)', 'Standard 1-month (VND)')}
              </label>
              <input
                type="text"
                inputMode="numeric"
                data-testid="payment-standard-monthly-input"
                value={monthlyInput}
                onChange={(e) => setMonthlyInput(formatInputVnd(e.target.value))}
                placeholder="360.000"
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Giá chuẩn gói 3 tháng (đ)', 'Standard 3-month (VND)')}
              </label>
              <input
                type="text"
                inputMode="numeric"
                data-testid="payment-standard-3m-input"
                value={threeMonthsInput}
                onChange={(e) => setThreeMonthsInput(formatInputVnd(e.target.value))}
                placeholder={
                  parsedMonthly > 0
                    ? `${formatInputVnd(parsedMonthly * 3)} (${tr('mặc định ×3', 'default ×3')})`
                    : '1.080.000'
                }
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Giá gói Trọn bộ 6 khóa (đ)', '6-course bundle (VND)')}
              </label>
              <input
                type="text"
                inputMode="numeric"
                data-testid="payment-bundle-price-input"
                value={bundleInput}
                onChange={(e) => setBundleInput(formatInputVnd(e.target.value))}
                placeholder="2.990.000"
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-[11px] text-stone-700">
            <span className="font-bold text-stone-900">
              {tr('Gói Kèm 1:1 Người đi làm (cố định):', 'Adult 1:1 Live Packages (fixed):')}
            </span>{' '}
            {tr(
              'Gói Cơ bản 8 buổi: 963.000đ · Gói Tiêu chuẩn / Nhập hàng & Đàm phán 12 buổi: 1.500.000đ.',
              'Basic 8 sessions: 963,000đ · Standard / Sourcing & Negotiation 12 sessions: 1,500,000đ.'
            )}
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-stone-700">
              {tr('Khi cấp dưới 1 tháng (theo ngày/tuần), thu tiền:', 'When granting under 1 month (days/weeks), charge:')}
            </label>
            <select
              data-testid="payment-short-term-mode-select"
              value={shortTermMode}
              onChange={(e) =>
                setShortTermMode(
                  e.target.value === 'prorate_daily' ? 'prorate_daily' : 'full_month'
                )
              }
              className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
            >
              <option value="full_month">
                {tr(
                  'Tính tròn theo tháng (dưới 1 tháng vẫn thu 1 tháng)',
                  'Full month (under 1 month charges 1 month)'
                )}
              </option>
              <option value="prorate_daily">
                {tr(
                  'Chia theo số ngày (giá 1 tháng ÷ 30 × số ngày, làm tròn nghìn)',
                  'Prorate daily (monthly ÷ 30 × days, rounded to 1,000đ)'
                )}
              </option>
            </select>
          </div>

          <div
            data-testid="payment-price-preview"
            className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>{tr('Khách sẽ thấy:', 'Customer sees:')}</strong>{' '}
              {tr('1 tháng', '1m')} {formatVnd(parsedMonthly)} · {tr('3 tháng', '3m')}{' '}
              {formatVnd(effectiveThreeMonthsPreview)} · {tr('Trọn bộ', 'Bundle')}{' '}
              {formatVnd(parsedBundle)} · {tr('10 ngày:', '10 days:')} {formatVnd(preview10Days)}
            </span>
          </div>
        </div>

        {formError && (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-700">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {formError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="submit"
            data-testid="payment-settings-save-btn"
            disabled={saveMutation.isPending || configQuery.isLoading}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-red-800 px-4 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {tr('Lưu thay đổi thanh toán & giá', 'Save payment & pricing')}
          </button>
        </div>
      </form>

      {/* Confirmation Dialog */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-stone-900">
                {tr('Xác nhận cập nhật cài đặt', 'Confirm settings update')}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pendingChanges.length === 0 ? (
              <p className="text-xs text-stone-600">
                {tr(
                  'Không có mục nào thay đổi so với hiện tại. Anh/chị vẫn muốn lưu lại cấu hình này chứ?',
                  'No fields changed. Save anyway?'
                )}
              </p>
            ) : (
              <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-xs">
                {pendingChanges.map((item) => (
                  <div key={item.label} className="rounded-lg bg-white p-2">
                    <p className="font-bold text-stone-800">{item.label}</p>
                    <p className="mt-0.5 text-stone-600">
                      <span className="line-through">{item.from}</span> →{' '}
                      <strong className="text-red-800">{item.to}</strong>
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="min-h-[38px] rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
              >
                {tr('Quay lại', 'Cancel')}
              </button>
              <button
                type="button"
                data-testid="payment-settings-confirm-btn"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
                className="min-h-[38px] rounded-xl bg-red-800 px-4 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-60"
              >
                {saveMutation.isPending ? tr('Đang lưu...', 'Saving...') : tr('Xác nhận lưu', 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

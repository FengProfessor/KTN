import React, { useEffect, useRef, useState } from 'react';
import { QrCode, Link2, X, Copy, Send, Search, Loader2, CheckCircle2 } from 'lucide-react';
import { useI18n } from '@/i18n';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import {
  buildCourseDurationPreset,
  estimateCourseDurationAmount,
  formatCourseDurationPresetLabel,
  formatVnd,
  getCourseDurationUnitOptions,
  parseCourseDurationPreset,
} from '@/lib/utils';
import type {
  ConsultationCatalogCourse,
  ConsultationThread,
  CourseDurationPreset,
  CourseDurationUnit,
  KtnStudentRecord,
  KtnVietQrPaymentInfo,
} from '@/types/ktn.types';
import { isSafeVietQrUrl, validateVnPhone } from '../utils/consultationHelpers';
import { SearchableEntityCombobox } from '@/features/classrooms/components/SearchableEntityCombobox';

const FIXED_ORDER_DURATION_PRESETS = new Set(['1w', '2w', '1m', '2m', '3m', 'unlimited']);

const ADULT_1V1_CONSULT_PACKAGES: ConsultationCatalogCourse[] = [
  {
    id: 'ADULT_1V1_BASIC',
    title: 'Kèm 1:1 Người đi làm — Gói Cơ bản (8 buổi)',
    price: 963000,
    isBundle: false,
  },
  {
    id: 'ADULT_1V1_STANDARD',
    title: 'Kèm 1:1 Người đi làm — Gói Tiêu chuẩn / Nhập hàng & Đàm phán (12 buổi)',
    price: 1500000,
    isBundle: false,
  },
];

function isFixedConsultationPackage(course?: ConsultationCatalogCourse): boolean {
  if (!course) return false;
  const cid = String(course.id || '').toUpperCase();
  return cid === 'BUNDLE_YCT_ALL' || Boolean(course.isBundle) || cid.startsWith('ADULT_1V1');
}

function computeConsultationOrderAmount(
  course: ConsultationCatalogCourse | undefined,
  durationPreset: CourseDurationPreset
): number {
  const isFixed = isFixedConsultationPackage(course);
  const monthlyPrice = course?.monthlyPrice ?? course?.price ?? 360000;
  return estimateCourseDurationAmount({
    monthlyPrice,
    threeMonthsPrice: course?.combo3MonthsPrice,
    isBundle: isFixed,
    bundlePrice: course?.price,
    preset: durationPreset,
    shortTermMode: course?.shortTermMode || 'full_month',
  });
}

interface CreateOrderModalProps {
  open: boolean;
  thread: ConsultationThread;
  courses: ConsultationCatalogCourse[];
  isDemoMode: boolean;
  onClose: () => void;
  onOrderCreated: () => void;
  onSendQrToThread?: (messageText: string) => Promise<void>;
}

export const CreateConsultationOrderModal: React.FC<CreateOrderModalProps> = ({
  open,
  thread,
  courses,
  isDemoMode,
  onClose,
  onOrderCreated,
  onSendQrToThread,
}) => {
  const { tr } = useI18n();
  const addToast = useUiStore((s) => s.addToast);
  const effectiveCourses = React.useMemo(() => {
    const existingIds = new Set(courses.map((c) => c.id));
    return [...courses, ...ADULT_1V1_CONSULT_PACKAGES.filter((p) => !existingIds.has(p.id))];
  }, [courses]);
  const [courseId, setCourseId] = useState(effectiveCourses[0]?.id || '6adadba969897b0002482ca5');
  const [name, setName] = useState(thread.customer_name || '');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState(thread.customer_phone || '');
  const [durationPreset, setDurationPreset] = useState<CourseDurationPreset>('1m');
  const [customDurationOpen, setCustomDurationOpen] = useState(false);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isSendingQr, setIsSendingQr] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    id: string;
    amount: number;
    payment: KtnVietQrPaymentInfo | null;
  } | null>(null);

  useEffect(() => {
    submittingRef.current = false;
    setIsSendingQr(false);
    if (open) {
      setCourseId(effectiveCourses[0]?.id || '6adadba969897b0002482ca5');
      setName(thread.customer_name || '');
      setPhone(thread.customer_phone || '');
      setEmail('');
      setDurationPreset('1m');
      setCustomDurationOpen(false);
      setNote('');
      setError(null);
      setCreatedResult(null);
    } else {
      setError(null);
      setCreatedResult(null);
    }
    // Reset cleanly when modal opens or active thread changes (omit courses array identity)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, thread.id]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const selectedCourse = effectiveCourses.find((c) => c.id === courseId) || effectiveCourses[0];
  const isBundleCourse = isFixedConsultationPackage(selectedCourse);
  const computedAmount = computeConsultationOrderAmount(selectedCourse, durationPreset);
  const unit1m = selectedCourse?.monthlyPrice ?? selectedCourse?.price ?? 360000;
  const unit2m = unit1m * 2;
  const unit3m =
    selectedCourse?.combo3MonthsPrice && selectedCourse.combo3MonthsPrice > 0
      ? selectedCourse.combo3MonthsPrice
      : unit1m * 3;
  const supportsMonthlyScaling = !isBundleCourse;
  const isCustomDurationMode =
    customDurationOpen || !FIXED_ORDER_DURATION_PRESETS.has(String(durationPreset || ''));
  const parsedCustomDuration = parseCourseDurationPreset(durationPreset);
  const customDurationUnit = parsedCustomDuration.unit === 'unlimited' ? 'm' : parsedCustomDuration.unit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;
    setError(null);
    if (!name.trim()) {
      setError(tr('Vui lòng nhập tên học viên / phụ huynh.', 'Please enter customer name.'));
      return;
    }
    if (!validateVnPhone(phone)) {
      setError(
        tr('Số điện thoại Việt Nam chưa hợp lệ (vd: 0901234567).', 'Invalid VN phone number.')
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const requestId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `req-${Date.now()}`;
      if (isDemoMode) {
        const orderId = `ORD-${String(Date.now()).slice(-6)}`;
        const amount = computedAmount;
        setCreatedResult({
          id: orderId,
          amount,
          payment: {
            bankId: 'MB',
            bankName: 'MB Bank',
            accountNo: '0909123456',
            accountName: 'HOC VIEN KHONG TU NHI',
            amount,
            transferContent: `KTN ${orderId}`,
            qrUrl: `https://img.vietqr.io/image/MB-0909123456-compact2.png?amount=${amount}&addInfo=KTN%20${orderId}`,
          },
        });
        onOrderCreated();
        return;
      }

      const res = await ktnApi.createConsultationOrder(thread.id, {
        courseId,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        requestId,
        note: note.trim() || undefined,
        durationPreset,
      });
      setCreatedResult({
        id: res.id,
        amount: res.amount,
        payment: res.payment,
      });
      onOrderCreated();
      addToast({
        title: tr(`Đã tạo đơn ${res.id}`, `Order ${res.id} created`),
        variant: 'success',
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr('Không thể tạo đơn hàng.', 'Failed to create order.')
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const safeQrUrl = isSafeVietQrUrl(createdResult?.payment?.qrUrl)
    ? createdResult!.payment!.qrUrl
    : '';

  const qrSummaryText = createdResult
    ? [
        `Mã đơn: ${createdResult.id}`,
        `Số tiền: ${formatVnd(createdResult.amount)}`,
        createdResult.payment?.bankName
          ? `Ngân hàng: ${createdResult.payment.bankName} - STK: ${createdResult.payment.accountNo || createdResult.payment.accountNumber || ''}`
          : '',
        createdResult.payment?.transferContent
          ? `Nội dung CK: ${createdResult.payment.transferContent}`
          : '',
        safeQrUrl ? `VietQR: ${safeQrUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  return (
    <div
      data-testid="crm-create-order-modal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:p-5">
        <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-extrabold text-stone-900">
            <QrCode className="h-4 w-4 text-red-800" />
            {tr('Tạo đơn & Mã VietQR', 'Create Order & VietQR')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdResult ? (
          <div className="mt-3 space-y-3" data-testid="crm-created-order-result">
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-emerald-950">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                {tr('Đã tạo đơn hàng thành công', 'Order created successfully')}:{' '}
                <span className="font-mono">{createdResult.id}</span>
              </p>
              <p className="mt-1 font-bold text-red-900">{formatVnd(createdResult.amount)}</p>
              {createdResult.payment && (
                <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
                  {isSafeVietQrUrl(createdResult.payment.qrUrl) && (
                    <img
                      src={createdResult.payment.qrUrl}
                      alt={`VietQR ${createdResult.id}`}
                      className="h-32 w-32 rounded-xl border border-stone-200 bg-white object-contain p-1"
                    />
                  )}
                  <div className="space-y-1 text-[11px] text-stone-800">
                    <p>
                      <strong>{createdResult.payment.bankName}</strong> ·{' '}
                      <span className="font-mono">
                        {createdResult.payment.accountNo || createdResult.payment.accountNumber}
                      </span>
                    </p>
                    <p>{createdResult.payment.accountName}</p>
                    <p className="rounded bg-amber-100 px-2 py-0.5 font-mono font-bold text-amber-950">
                      {createdResult.payment.transferContent}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                data-testid="crm-created-order-copy-btn"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(qrSummaryText);
                    addToast({ title: tr('Đã sao chép thông tin QR', 'Copied QR info'), variant: 'success' });
                  } catch {
                    // ignore clipboard errors in restricted contexts
                  }
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-bold text-stone-800 hover:bg-stone-100"
              >
                <Copy className="h-3.5 w-3.5" />
                {tr('Sao chép QR', 'Copy QR')}
              </button>
              {onSendQrToThread && (
                <button
                  type="button"
                  data-testid="crm-created-order-send-thread-btn"
                  disabled={isSendingQr}
                  onClick={async () => {
                    if (isSendingQr) return;
                    setIsSendingQr(true);
                    try {
                      await onSendQrToThread(qrSummaryText);
                      onClose();
                    } catch {
                      // parent opMutation.onError surfaces error toast
                    } finally {
                      setIsSendingQr(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-red-800 px-3 py-2 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
                >
                  {isSendingQr ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  {isSendingQr ? tr('Đang gửi...', 'Sending...') : tr('Gửi QR vào hội thoại', 'Send QR to thread')}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-stone-200 px-3 py-2 text-xs font-bold text-stone-700"
              >
                {tr('Đóng', 'Close')}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-3 space-y-3 text-xs">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-900">
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label className="block font-bold text-stone-700">
                  {tr('Khóa học / Gói đăng ký', 'Course / Package')}
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {(() => {
                    const firstSingle = effectiveCourses.find((c) => !isFixedConsultationPackage(c));
                    const firstBundle = effectiveCourses.find(
                      (c) => Boolean(c.isBundle) || String(c.id).toUpperCase() === 'BUNDLE_YCT_ALL'
                    );
                    const firstAdult = effectiveCourses.find((c) =>
                      String(c.id).toUpperCase().startsWith('ADULT_1V1')
                    );
                    const isAdultSelected = String(courseId).toUpperCase().startsWith('ADULT_1V1');
                    const isBundleSelected =
                      !isAdultSelected && isFixedConsultationPackage(selectedCourse);
                    const isSingleSelected = !isAdultSelected && !isBundleSelected;
                    const selectCourseById = (nextId: string) => {
                      setCourseId(nextId);
                      const nextCourse = effectiveCourses.find((c) => c.id === nextId);
                      const nextIsFixed = isFixedConsultationPackage(nextCourse);
                      if (nextIsFixed) {
                        setCustomDurationOpen(false);
                        setDurationPreset('unlimited');
                      } else if (durationPreset === 'unlimited') {
                        setDurationPreset('1m');
                      }
                    };
                    return (
                      <>
                        {firstSingle && (
                          <button
                            type="button"
                            onClick={() => selectCourseById(firstSingle.id)}
                            className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold transition-colors ${
                              isSingleSelected
                                ? 'border-red-800 bg-red-800 text-white'
                                : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                            }`}
                          >
                            {tr('Khóa video lẻ', 'Single course')}
                          </button>
                        )}
                        {firstBundle && (
                          <button
                            type="button"
                            onClick={() => selectCourseById(firstBundle.id)}
                            className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold transition-colors ${
                              isBundleSelected
                                ? 'border-amber-600 bg-amber-600 text-white'
                                : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                            }`}
                          >
                            {tr('Trọn bộ 6 khóa', '6-course bundle')}
                          </button>
                        )}
                        {firstAdult && (
                          <button
                            type="button"
                            onClick={() => selectCourseById(firstAdult.id)}
                            className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold transition-colors ${
                              isAdultSelected
                                ? 'border-emerald-700 bg-emerald-700 text-white'
                                : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                            }`}
                          >
                            {tr('Kèm 1:1 Người đi làm', 'Adult 1:1')}
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              <SearchableEntityCombobox
                value={courseId}
                onChange={(nextId) => {
                  if (!nextId) return;
                  setCourseId(nextId);
                  const nextCourse = effectiveCourses.find((c) => c.id === nextId);
                  const nextIsFixed = isFixedConsultationPackage(nextCourse);
                  if (nextIsFixed) {
                    setCustomDurationOpen(false);
                    setDurationPreset('unlimited');
                  } else if (durationPreset === 'unlimited') {
                    setDurationPreset('1m');
                  }
                }}
                selectTestId="crm-create-order-course-select"
                ariaLabel={tr('Chọn khóa học hoặc gói đăng ký', 'Select course or package')}
                placeholder={tr('Gõ tên khóa học hoặc gói...', 'Search course or package...')}
                options={effectiveCourses.map((c) => {
                  const cidUpper = String(c.id).toUpperCase();
                  const groupTag = cidUpper.startsWith('ADULT_1V1')
                    ? tr('Kèm 1:1', '1:1')
                    : c.isBundle || cidUpper === 'BUNDLE_YCT_ALL'
                    ? tr('Trọn bộ', 'Bundle')
                    : tr('Khóa lẻ', 'Video');
                  return {
                    value: c.id,
                    label: `${c.title} (${formatVnd(c.price)})`,
                    badge: groupTag,
                    searchText: `${c.id} ${c.title} ${groupTag}`,
                  };
                })}
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="block font-bold text-stone-700">
                  {tr('Tên học viên / Phụ huynh', 'Student / Parent name')}
                </label>
                <input
                  type="text"
                  data-testid="crm-create-order-name-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700">
                  {tr('Số điện thoại', 'Phone')}
                </label>
                <input
                  type="text"
                  data-testid="crm-create-order-phone-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0901234567"
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="block font-bold text-stone-700">
                  {tr('Email nhận khóa học (tùy chọn)', 'Account email (optional)')}
                </label>
                <input
                  type="email"
                  data-testid="crm-create-order-email-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="phuhuynh@example.com"
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
                {!email.trim() && (
                  <p className="mt-1 text-[10px] text-amber-700">
                    {tr(
                      'Nên xin email học viên trước để tự động mở tài khoản ngay khi nhận tiền.',
                      'Recommend entering student email for instant auto-activation.'
                    )}
                  </p>
                )}
              </div>
              <div>
                <label className="block font-bold text-stone-700">
                  {tr('Thời hạn', 'Duration preset')}
                </label>
                <select
                  data-testid="crm-create-order-duration-select"
                  value={isCustomDurationMode ? 'custom' : durationPreset}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'custom') {
                      setCustomDurationOpen(true);
                      if (durationPreset === 'unlimited' || !FIXED_ORDER_DURATION_PRESETS.has(durationPreset)) {
                        setDurationPreset('1m');
                      }
                      return;
                    }
                    setCustomDurationOpen(false);
                    setDurationPreset(val as CourseDurationPreset);
                  }}
                  className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="1w">
                    {supportsMonthlyScaling
                      ? `${tr('1 tuần', '1 wk')} · ${formatVnd(
                          computeConsultationOrderAmount(selectedCourse, '1w')
                        )}`
                      : tr('1 tuần', '1 wk')}
                  </option>
                  <option value="2w">
                    {supportsMonthlyScaling
                      ? `${tr('2 tuần', '2 wks')} · ${formatVnd(
                          computeConsultationOrderAmount(selectedCourse, '2w')
                        )}`
                      : tr('2 tuần', '2 wks')}
                  </option>
                  <option value="1m">
                    {supportsMonthlyScaling ? `1 tháng · ${formatVnd(unit1m)}` : '1 tháng'}
                  </option>
                  <option value="2m">
                    {supportsMonthlyScaling ? `2 tháng · ${formatVnd(unit2m)}` : '2 tháng'}
                  </option>
                  <option value="3m">
                    {supportsMonthlyScaling ? `3 tháng · ${formatVnd(unit3m)}` : '3 tháng'}
                  </option>
                  {isBundleCourse && <option value="unlimited">{tr('Trọn gói', 'Full package')}</option>}
                  <option value="custom">{tr('Tự nhập số ngày/tuần/tháng…', 'Custom duration…')}</option>
                </select>
                {isCustomDurationMode && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200 bg-stone-50 p-2">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      step={1}
                      data-testid="crm-create-order-duration-value-input"
                      value={parsedCustomDuration.unit === 'unlimited' ? 1 : parsedCustomDuration.value}
                      onChange={(e) =>
                        setDurationPreset(buildCourseDurationPreset(e.target.value, customDurationUnit))
                      }
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-900"
                    />
                    <select
                      data-testid="crm-create-order-duration-unit-select"
                      value={customDurationUnit}
                      onChange={(e) =>
                        setDurationPreset(
                          buildCourseDurationPreset(
                            parsedCustomDuration.value || 1,
                            e.target.value as CourseDurationUnit
                          )
                        )
                      }
                      className="w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-bold text-stone-900"
                    >
                      {getCourseDurationUnitOptions()
                        .filter((u) => u.id !== 'unlimited')
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.label}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
                <p
                  data-testid="crm-create-order-computed-amount"
                  className="mt-1 text-[11px] font-semibold text-red-800"
                >
                  {tr('Số tiền VietQR dự kiến:', 'Estimated VietQR amount:')}{' '}
                  {formatVnd(computedAmount)}{' '}
                  <span className="font-normal text-stone-500">
                    ({formatCourseDurationPresetLabel(durationPreset)})
                  </span>
                </p>
              </div>
            </div>

            <div>
              <label className="block font-bold text-stone-700">
                {tr('Ghi chú đơn', 'Order note')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-stone-200 px-3 py-2 font-bold text-stone-700"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="submit"
                data-testid="crm-create-order-submit-btn"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 font-bold text-white hover:bg-red-900 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{tr('Tạo đơn & VietQR', 'Create Order & QR')}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

interface LinkStudentModalProps {
  open: boolean;
  thread: ConsultationThread;
  isDemoMode: boolean;
  isAdvisor?: boolean;
  onClose: () => void;
  onLinked: (studentCode: string) => void;
}

export const LinkStudentCodeModal: React.FC<LinkStudentModalProps> = ({
  open,
  thread,
  isDemoMode,
  isAdvisor,
  onClose,
  onLinked,
}) => {
  const { tr } = useI18n();
  const addToast = useUiStore((s) => s.addToast);
  const userRole = useAuthStore((s) => s.user?.role);
  const requiresMinQuery = isAdvisor ?? userRole === 'advisor';
  const [query, setQuery] = useState(thread.customer_phone || thread.customer_name || '');
  const [studentCode, setStudentCode] = useState(thread.student_code || '');
  const [results, setResults] = useState<KtnStudentRecord[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setQuery(thread.customer_phone || thread.customer_name || '');
      setStudentCode(thread.student_code || '');
      setResults([]);
      setHasSearched(false);
      setError(null);
    } else {
      setResults([]);
      setHasSearched(false);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, thread.id]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSearch = async () => {
    if (searching) return;
    const trimmedQuery = query.trim();
    setError(null);
    setHasSearched(false);
    if (requiresMinQuery && trimmedQuery.length < 2) {
      setResults([]);
      setError(
        tr(
          'Vui lòng nhập ít nhất 2 ký tự (tên, SĐT, email hoặc mã HV) để tìm kiếm học viên.',
          'Please enter at least 2 characters (name, phone, email, or code) to search.'
        )
      );
      return;
    }
    if (isDemoMode) {
      setResults([
        {
          code: 'KTN-2026-089',
          email: 'hoangngan@khongtunhi.com',
          name: 'Bé Nguyễn Hoàng Ngân',
          phone: '0901234567',
          class_code: 'YCT2-04',
          has_live_class: true,
          has_online_courses: true,
          online_courses: [],
          studentCase: 'both',
        },
      ]);
      setHasSearched(true);
      return;
    }
    setSearching(true);
    try {
      const res = await ktnApi.searchStudents({ q: trimmedQuery, limit: 10 });
      setResults(res.items || res.students || []);
      setHasSearched(true);
    } catch (err) {
      setResults([]);
      setError(
        err instanceof Error ? err.message : tr('Không tìm thấy học viên.', 'Search failed.')
      );
    } finally {
      setSearching(false);
    }
  };

  const handleLink = async (codeToLink: string) => {
    const cleanCode = codeToLink.trim();
    if (!cleanCode) {
      setError(tr('Vui lòng nhập mã học viên.', 'Please enter the student code.'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (!isDemoMode) {
        await ktnApi.linkConsultationStudent(thread.id, cleanCode);
      }
      addToast({
        title: tr(`Đã liên kết hồ sơ ${cleanCode}`, `Linked student ${cleanCode}`),
        variant: 'success',
      });
      onLinked(cleanCode);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : tr('Không thể liên kết học viên.', 'Link failed.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="crm-link-student-modal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-extrabold text-stone-900">
            <Link2 className="h-4 w-4 text-red-800" />
            {tr('Liên kết hồ sơ học viên', 'Link Student Profile')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3 text-xs">
          {error && (
            <div
              role="alert"
              data-testid="crm-link-student-error"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-900"
            >
              {error}
            </div>
          )}

          <div className="space-y-1">
            <div className="flex gap-1.5">
              <input
                type="text"
                data-testid="crm-link-student-search-input"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHasSearched(false);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearch();
                  }
                }}
                placeholder={tr('Tìm theo tên, SĐT, email hoặc mã HV...', 'Search name, phone, email, code...')}
                className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                data-testid="crm-link-student-search-btn"
                onClick={handleSearch}
                disabled={searching}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 font-bold text-stone-800 hover:bg-stone-100"
              >
                {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                <span>{tr('Tìm', 'Search')}</span>
              </button>
            </div>
            {requiresMinQuery && (
              <p
                data-testid="crm-link-student-min-chars-hint"
                className="text-[11px] text-stone-500"
              >
                {tr(
                  'Nhập ít nhất 2 ký tự (tên, SĐT, email hoặc mã HV) để tra cứu học viên.',
                  'Enter at least 2 characters (name, phone, email, or student code) to search.'
                )}
              </p>
            )}
          </div>

          {hasSearched && !searching && !error && results.length === 0 && (
            <p
              data-testid="crm-link-student-empty"
              className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-[11px] text-stone-600"
            >
              {tr(
                'Không tìm thấy học viên khớp từ khóa. Bạn có thể nhập trực tiếp mã học viên bên dưới.',
                'No matching students found. You can enter the student code directly below.'
              )}
            </p>
          )}

          {results.length > 0 && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-stone-200 bg-stone-50 p-2">
              {results.map((stu) => (
                <button
                  key={stu.code}
                  type="button"
                  data-testid={`crm-link-student-pick-${stu.code}`}
                  onClick={() => setStudentCode(stu.code)}
                  className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left ${
                    studentCode === stu.code
                      ? 'border-red-400 bg-red-50'
                      : 'border-stone-200 bg-white hover:bg-stone-50'
                  }`}
                >
                  <div>
                    <p className="font-bold text-stone-900">{stu.name}</p>
                    <p className="text-[11px] text-stone-500">
                      <span className="font-mono">{stu.code}</span> · {stu.email}
                    </p>
                  </div>
                  <span className="text-[10px] font-bold text-red-800">{tr('Chọn', 'Pick')}</span>
                </button>
              ))}
            </div>
          )}

          <div>
            <label className="block font-bold text-stone-700">
              {tr('Mã học viên', 'Student Code')}
            </label>
            <input
              type="text"
              data-testid="crm-link-student-code-input"
              value={studentCode}
              onChange={(e) => setStudentCode(e.target.value)}
              placeholder="KTN-2026-089"
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 font-mono text-xs"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-200 px-3 py-2 font-bold text-stone-700"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="button"
              data-testid="crm-link-student-submit-btn"
              disabled={submitting || !studentCode.trim()}
              onClick={() => handleLink(studentCode)}
              className="inline-flex items-center gap-1 rounded-xl bg-red-800 px-4 py-2 font-bold text-white hover:bg-red-900 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{tr('Liên kết hồ sơ', 'Link Student')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

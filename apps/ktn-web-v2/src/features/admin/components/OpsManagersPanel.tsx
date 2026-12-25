import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  UserPlus,
  Lock,
  Unlock,
  KeyRound,
  Copy,
  Check,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import { KtnOpsManagerRecord } from '@/types/ktn.types';

interface OpsManagersPanelProps {
  isDemoMode: boolean;
}

export const OpsManagersPanel: React.FC<OpsManagersPanelProps> = ({ isDemoMode }) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [lastIssuedCredentials, setLastIssuedCredentials] = useState<{
    email: string;
    name: string;
    password: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const opsQuery = useQuery<{ ok: boolean; managers: KtnOpsManagerRecord[] }>({
    queryKey: ['ktn-ops-managers', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.listOpsManagers !== 'function') {
        return {
          ok: true,
          managers: [
            {
              email: 'vanhanh@khongtunhi.com',
              name: 'Quản lý vận hành 01',
              active: true,
              adminTier: 'ops',
              has_custom_password: true,
            },
          ],
        };
      }
      return ktnApi.listOpsManagers();
    },
    staleTime: 30_000,
    retry: false,
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      email: string;
      name: string;
      active?: boolean;
      password?: string;
    }) => {
      if (isDemoMode) {
        return { ok: true };
      }
      return ktnApi.saveOpsManager(payload);
    },
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['ktn-ops-managers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      if (vars.password) {
        setLastIssuedCredentials({
          email: vars.email,
          name: vars.name,
          password: vars.password,
        });
      }
      addToast({
        title: tr('Đã lưu tài khoản Quản lý vận hành.', 'Ops Manager account saved.'),
        variant: 'success',
      });
      setEmail('');
      setName('');
      setPassword('');
      setEditingEmail(null);
    },
    onError: (err) => {
      addToast({
        title:
          err instanceof Error
            ? err.message
            : tr('Chưa lưu được tài khoản.', 'Could not save account.'),
        variant: 'error',
      });
    },
  });

  const managers = opsQuery.data?.managers || [];
  const activeCount = managers.filter((m) => m.active !== false).length;

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#ops-managers') {
      const target = document.getElementById('ops-managers');
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();
    if (!cleanEmail || !cleanName) {
      addToast({
        title: tr('Vui lòng nhập đủ tên và email.', 'Please enter name and email.'),
        variant: 'warning',
      });
      return;
    }
    if (!editingEmail && password.trim().length < 8) {
      addToast({
        title: tr(
          'Mật khẩu ban đầu phải có ít nhất 8 ký tự.',
          'Initial password must be at least 8 characters.'
        ),
        variant: 'warning',
      });
      return;
    }
    if (password.trim() && password.trim().length < 8) {
      addToast({
        title: tr(
          'Mật khẩu mới phải có ít nhất 8 ký tự.',
          'New password must be at least 8 characters.'
        ),
        variant: 'warning',
      });
      return;
    }
    saveMutation.mutate({
      email: cleanEmail,
      name: cleanName,
      active: true,
      ...(password.trim() ? { password: password.trim() } : {}),
    });
  };

  const handleCopyCredentials = async () => {
    if (!lastIssuedCredentials) return;
    const text = `Tài khoản Quản lý vận hành KTN\nHọ tên: ${lastIssuedCredentials.name}\nEmail: ${lastIssuedCredentials.email}\nMật khẩu: ${lastIssuedCredentials.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      addToast({
        title: tr('Hãy sao chép thủ công thông tin bên dưới.', 'Please copy manually.'),
        variant: 'default',
      });
    }
  };

  return (
    <section
      id="ops-managers"
      data-testid="ops-managers-panel"
      className="space-y-2.5 rounded-2xl border border-stone-200/90 bg-white p-3 shadow-2xs sm:p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-red-900">
            <ShieldCheck className="h-4 w-4" />
            {tr('Tài khoản Quản lý vận hành (Cấp dưới)', 'Ops Manager Accounts')}
          </div>
          <p className="mt-0.5 text-xs text-stone-600">
            {tr(
              'Xử lý Tư vấn khách hàng (Hộp thư, tạo đơn QR, kiểm duyệt & quản lý Tư vấn viên), Lớp học (tạo, sửa, xóa lớp), Lịch học, Học viên, Giáo viên, Mở/gia hạn khóa học web, Nhắc học phí & Đề xuất chốt phí. Không xóa tài khoản học viên/giáo viên, không thu hồi khóa học và không xem doanh thu tổng.',
              'Handles consultations (inbox, QR orders, review & advisors), classes (create, edit, delete), schedules, students, teachers, opening/extending web courses, and tuition proposals only.'
            )}
          </p>
        </div>
        <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-bold text-stone-700">
          {activeCount}/{managers.length} {tr('đang hoạt động', 'active')}
        </span>
      </div>

      {lastIssuedCredentials && (
        <div
          data-testid="ops-issued-credentials"
          className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-950"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">
              {tr('Thông tin bàn giao (chỉ hiển thị 1 lần)', 'Handover details (shown once)')}
            </p>
            <button
              type="button"
              onClick={handleCopyCredentials}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-emerald-900 shadow-2xs"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? tr('Đã chép', 'Copied') : tr('Sao chép', 'Copy')}
            </button>
          </div>
          <p className="mt-1">
            {tr('Email', 'Email')}: <strong>{lastIssuedCredentials.email}</strong> ·{' '}
            {tr('Mật khẩu', 'Password')}: <strong>{lastIssuedCredentials.password}</strong>
          </p>
        </div>
      )}

      {/* Existing Ops Managers List */}
      <div className="space-y-2">
        {managers.length === 0 ? (
          <p className="rounded-xl bg-stone-50 px-3 py-2.5 text-xs text-stone-500">
            {tr('Chưa có tài khoản Quản lý vận hành nào.', 'No ops managers created yet.')}
          </p>
        ) : (
          managers.map((m) => (
            <div
              key={m.email}
              data-testid={`ops-manager-row-${m.email}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-stone-50/60 p-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="truncate text-xs font-bold text-stone-900">{m.name}</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      m.active
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-rose-100 text-rose-900'
                    }`}
                  >
                    {m.active ? tr('Đang hoạt động', 'Active') : tr('Đã khóa', 'Locked')}
                  </span>
                </div>
                <p className="truncate text-[11px] text-stone-600">{m.email}</p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEmail(m.email);
                    setEmail(m.email);
                    setName(m.name);
                    setPassword('');
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-bold text-stone-700 hover:bg-stone-100"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {tr('Đổi tên / Mật khẩu', 'Edit / Reset pass')}
                </button>
                <button
                  type="button"
                  data-testid={`ops-toggle-active-${m.email}`}
                  disabled={saveMutation.isPending}
                  onClick={() =>
                    saveMutation.mutate({
                      email: m.email,
                      name: m.name,
                      active: !m.active,
                    })
                  }
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                    m.active
                      ? 'border border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100'
                      : 'border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  }`}
                >
                  {m.active ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                  {m.active ? tr('Khóa tài khoản', 'Lock') : tr('Mở khóa', 'Unlock')}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create / Update Ops Manager Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-2.5 rounded-xl border border-stone-200/80 bg-stone-50/40 p-3"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-900">
            <UserPlus className="h-3.5 w-3.5 text-red-800" />
            {editingEmail
              ? tr(`Cập nhật: ${editingEmail}`, `Editing: ${editingEmail}`)
              : tr('Thêm tài khoản Quản lý vận hành mới', 'Create new Ops Manager')}
          </p>
          {editingEmail && (
            <button
              type="button"
              onClick={() => {
                setEditingEmail(null);
                setEmail('');
                setName('');
                setPassword('');
              }}
              className="text-xs font-semibold text-stone-500 hover:text-stone-800"
            >
              {tr('Hủy sửa', 'Cancel')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr('Họ tên quản lý vận hành', 'Full name')}
            className="min-h-[40px] rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
          />
          <input
            type="email"
            value={email}
            disabled={Boolean(editingEmail)}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={tr('Email đăng nhập', 'Login email')}
            className="min-h-[40px] rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none disabled:bg-stone-100"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              editingEmail
                ? tr('Mật khẩu mới (để trống nếu giữ nguyên)', 'New password (optional)')
                : tr('Mật khẩu ban đầu (>= 8 ký tự)', 'Initial password (>= 8 chars)')
            }
            className="min-h-[40px] rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          data-testid="ops-manager-submit-btn"
          disabled={saveMutation.isPending}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-900 disabled:opacity-60"
        >
          <UserPlus className="h-3.5 w-3.5" />
          {saveMutation.isPending
            ? tr('Đang lưu...', 'Saving...')
            : editingEmail
            ? tr('Lưu thay đổi', 'Save changes')
            : tr('Tạo tài khoản Quản lý vận hành', 'Create Ops Manager')}
        </button>
      </form>
    </section>
  );
};

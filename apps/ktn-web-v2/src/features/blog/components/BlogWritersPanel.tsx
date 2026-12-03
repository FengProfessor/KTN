import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PenTool,
  UserPlus,
  Lock,
  Unlock,
  KeyRound,
  Copy,
  Check,
  FileText,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnBlogWriterRecord } from '@/types/ktn.types';

interface BlogWritersPanelProps {
  isDemoMode: boolean;
}

export const BlogWritersPanel: React.FC<BlogWritersPanelProps> = ({ isDemoMode }) => {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [displayAuthorName, setDisplayAuthorName] = useState('');
  const [authorTitle, setAuthorTitle] = useState('Ban biên tập Học Viện Khổng Tử Nhí');
  const [password, setPassword] = useState('');
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [lastIssuedCredentials, setLastIssuedCredentials] = useState<{
    email: string;
    name: string;
    password: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const writersQuery = useQuery<{ ok: boolean; writers: KtnBlogWriterRecord[] }>({
    queryKey: ['ktn-blog-writers', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.listBlogWriters !== 'function') {
        return {
          ok: true,
          writers: [
            {
              email: 'vietbai@khongtunhi.com',
              name: 'Biên tập viên Lan Anh',
              displayAuthorName: 'ThS. Vũ Thị Ngọc Huyền',
              authorTitle: 'Chuyên gia giáo trình Tiếng Trung trẻ em',
              active: true,
              has_custom_password: true,
            },
          ],
        };
      }
      return ktnApi.listBlogWriters();
    },
    staleTime: 30_000,
    retry: false,
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      email: string;
      name: string;
      displayAuthorName?: string;
      authorTitle?: string;
      active?: boolean;
      password?: string;
    }) => {
      if (isDemoMode) {
        return { ok: true };
      }
      return ktnApi.saveBlogWriter(payload);
    },
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['ktn-blog-writers'] });
      if (vars.password) {
        setLastIssuedCredentials({
          email: vars.email,
          name: vars.name,
          password: vars.password,
        });
      }
      addToast({
        title: tr('Đã lưu tài khoản Người viết bài.', 'Writer account saved.'),
        variant: 'success',
      });
      setEmail('');
      setName('');
      setDisplayAuthorName('');
      setAuthorTitle('Ban biên tập Học Viện Khổng Tử Nhí');
      setPassword('');
      setEditingEmail(null);
    },
    onError: (err) => {
      addToast({
        title:
          err instanceof Error
            ? err.message
            : tr('Chưa lưu được tài khoản.', 'Could not save writer account.'),
        variant: 'error',
      });
    },
  });

  const writers = writersQuery.data?.writers || [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();
    if (!cleanEmail || !cleanName) {
      addToast({
        title: tr('Vui lòng nhập đủ họ tên và email.', 'Please enter name and email.'),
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
      displayAuthorName: displayAuthorName.trim() || cleanName,
      authorTitle: authorTitle.trim() || 'Ban biên tập Học Viện Khổng Tử Nhí',
      active: true,
      ...(password.trim() ? { password: password.trim() } : {}),
    });
  };

  const handleCopyCredentials = async () => {
    if (!lastIssuedCredentials) return;
    const text = `Tài khoản Người viết bài Khổng Tử Nhí\nĐăng nhập tại: https://khongtunhi.com/dang-bai\nHọ tên: ${lastIssuedCredentials.name}\nEmail: ${lastIssuedCredentials.email}\nMật khẩu: ${lastIssuedCredentials.password}`;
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
      id="blog-writers"
      data-testid="blog-writers-panel"
      className="space-y-3 rounded-xl border border-gray-200 bg-white p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-900">
            <PenTool className="h-4 w-4 text-gray-500" />
            {tr('Tài khoản Người viết bài (Báo chí & Cẩm nang)', 'Article Writer Accounts')}
          </div>
          <p className="mt-0.5 text-xs text-gray-600">
            {tr(
              'Toàn quyền quản lý bài viết Cẩm nang (xem, tạo, sửa, đăng bài trực tiếp, sắp xếp bố cục, thống kê & gắn mã đo lường). Không xem được học viên, lớp học, doanh thu hay tin nhắn tư vấn.',
              'Full access to manage blog articles, layout, analytics, and tracking codes. Strictly isolated from student, class, order, and inbox data.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!location.pathname.startsWith('/admin/blog') &&
            !location.pathname.startsWith('/dang-bai') && (
              <button
                type="button"
                onClick={() => navigate('/admin/blog')}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-red-700 px-3 text-xs font-bold text-white hover:bg-red-800"
              >
                <FileText className="h-3.5 w-3.5" />
                {tr('Mở Quản lý Bài viết', 'Open Articles')}
              </button>
            )}
          <span className="rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-bold text-gray-700">
            {writers.length} {tr('tài khoản', 'accounts')}
          </span>
        </div>
      </div>

      {lastIssuedCredentials && (
        <div
          data-testid="writer-issued-credentials"
          className="rounded-xl border border-gray-200 border-l-[3px] border-l-gray-900 bg-gray-50 p-3 text-xs text-gray-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">
              {tr('Thông tin bàn giao cho Người viết bài', 'Writer handover details')}
            </p>
            <button
              type="button"
              onClick={handleCopyCredentials}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-bold text-gray-800 hover:bg-gray-100"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? tr('Đã chép', 'Copied') : tr('Sao chép trọn bộ', 'Copy all')}
            </button>
          </div>
          <p className="mt-1 text-gray-700">
            Email: <strong className="text-gray-900">{lastIssuedCredentials.email}</strong> · Mật khẩu:{' '}
            <strong className="text-gray-900">{lastIssuedCredentials.password}</strong>
          </p>
        </div>
      )}

      <div className="space-y-2">
        {writers.length === 0 ? (
          <p className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-xs text-gray-500">
            {tr('Chưa có tài khoản Người viết bài nào.', 'No writer accounts created yet.')}
          </p>
        ) : (
          writers.map((w) => (
            <div
              key={w.email}
              data-testid={`writer-row-${w.email}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white p-2.5"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-xs font-bold text-gray-900">{w.name}</p>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      w.active
                        ? 'border-gray-200 bg-gray-100 text-gray-800'
                        : 'border-gray-200 bg-white text-red-700'
                    }`}
                  >
                    {w.active ? tr('Đang hoạt động', 'Active') : tr('Đã khóa', 'Locked')}
                  </span>
                </div>
                <p className="truncate text-[11px] text-gray-600">
                  {w.email} · Bút danh: <strong>{w.displayAuthorName || w.name}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEmail(w.email);
                    setEmail(w.email);
                    setName(w.name);
                    setDisplayAuthorName(w.displayAuthorName || w.name);
                    setAuthorTitle(w.authorTitle || 'Ban biên tập Học Viện Khổng Tử Nhí');
                    setPassword('');
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-bold text-gray-700 hover:bg-gray-50"
                >
                  <KeyRound className="h-3.5 w-3.5 text-gray-500" />
                  {tr('Sửa / Đổi mật khẩu', 'Edit / Reset pass')}
                </button>
                <button
                  type="button"
                  data-testid={`writer-toggle-active-${w.email}`}
                  disabled={saveMutation.isPending}
                  onClick={() =>
                    saveMutation.mutate({
                      email: w.email,
                      name: w.name,
                      displayAuthorName: w.displayAuthorName,
                      authorTitle: w.authorTitle,
                      active: !w.active,
                    })
                  }
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-bold hover:bg-gray-50 ${
                    w.active ? 'text-red-700' : 'text-gray-800'
                  }`}
                >
                  {w.active ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                  {w.active ? tr('Khóa tài khoản', 'Lock') : tr('Mở khóa', 'Unlock')}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-900">
            <UserPlus className="h-3.5 w-3.5 text-gray-500" />
            {editingEmail
              ? tr(`Cập nhật: ${editingEmail}`, `Editing: ${editingEmail}`)
              : tr('Thêm tài khoản Người viết bài mới', 'Create new Writer account')}
          </p>
          {editingEmail && (
            <button
              type="button"
              onClick={() => {
                setEditingEmail(null);
                setEmail('');
                setName('');
                setDisplayAuthorName('');
                setAuthorTitle('Ban biên tập Học Viện Khổng Tử Nhí');
                setPassword('');
              }}
              className="text-xs font-semibold text-gray-500 hover:text-gray-800"
            >
              {tr('Hủy sửa', 'Cancel')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr('Họ tên nhân sự / cộng tác viên', 'Full name')}
            className="min-h-[40px] rounded-xl border border-gray-300 bg-white px-3 text-xs text-gray-900 focus:border-gray-900 focus:outline-none"
          />
          <input
            type="email"
            value={email}
            disabled={Boolean(editingEmail)}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={tr('Email đăng nhập', 'Login email')}
            className="min-h-[40px] rounded-xl border border-gray-300 bg-white px-3 text-xs text-gray-900 focus:border-gray-900 focus:outline-none disabled:bg-gray-100"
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
            className="min-h-[40px] rounded-xl border border-gray-300 bg-white px-3 text-xs text-gray-900 focus:border-gray-900 focus:outline-none"
          />
          <input
            type="text"
            value={displayAuthorName}
            onChange={(e) => setDisplayAuthorName(e.target.value)}
            placeholder={tr('Bút danh hiển thị ngoài web (VD: ThS. Huyền)', 'Public pen name')}
            className="min-h-[40px] rounded-xl border border-gray-300 bg-white px-3 text-xs text-gray-900 focus:border-gray-900 focus:outline-none"
          />
          <input
            type="text"
            value={authorTitle}
            onChange={(e) => setAuthorTitle(e.target.value)}
            placeholder={tr('Chức danh ngắn (VD: Chuyên gia giáo trình)', 'Short author title')}
            className="min-h-[40px] rounded-xl border border-gray-300 bg-white px-3 text-xs text-gray-900 focus:border-gray-900 focus:outline-none sm:col-span-1 lg:col-span-2"
          />
        </div>

        <button
          type="submit"
          data-testid="blog-writer-submit-btn"
          disabled={saveMutation.isPending}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
        >
          <UserPlus className="h-3.5 w-3.5" />
          {saveMutation.isPending
            ? tr('Đang lưu...', 'Saving...')
            : editingEmail
            ? tr('Lưu thay đổi', 'Save changes')
            : tr('Tạo tài khoản Người viết bài', 'Create Writer account')}
        </button>
      </form>
    </section>
  );
};

import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  ShieldAlert,
  BookOpen,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { BlogWorkspace } from './BlogWorkspace';
import { BlogEditorPage } from './BlogEditorPage';

const KTN_LOGO_URL =
  'https://d21acfi38wn3iy.cloudfront.net/resource/documents/3529cd2b-7af6-4fda-887c-392a79393d6a/sofl-remake/logo.png';

interface StandaloneBlogDeskPageProps {
  view: 'list' | 'new' | 'edit';
}

export const StandaloneBlogDeskPage: React.FC<StandaloneBlogDeskPageProps> = ({ view }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isRestoring = useAuthStore((s) => s.isRestoring);
  const login = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const setDemoMode = useUiStore((s) => s.setDemoMode);

  useEffect(() => {
    const onAuthCleared = () => {
      queryClient.clear();
    };
    window.addEventListener('ktn:auth-cleared', onAuthCleared);
    return () => window.removeEventListener('ktn:auth-cleared', onAuthCleared);
  }, [queryClient]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setLoginError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }
    setSubmitting(true);
    setLoginError('');
    try {
      setDemoMode(false);
      const session = await login(cleanEmail, password);
      if (session && session.role !== 'writer' && session.role !== 'admin') {
        setLoginError('Tài khoản này chưa được cấp quyền viết hoặc duyệt bài.');
      }
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Email hoặc mật khẩu chưa đúng. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (isRestoring && !isDemoMode) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-6">
        <div className="flex flex-col items-center gap-3 text-gray-600">
          <Loader2 className="h-6 w-6 animate-spin text-red-700" />
          <p className="text-xs font-medium">Đang tải Phòng Đăng Bài...</p>
        </div>
      </div>
    );
  }

  const canAccessDesk = Boolean(user && (user.role === 'writer' || user.role === 'admin'));

  // Khi vào màn hình viết / sửa bài: giao diện 1 thanh top bar phẳng toàn màn hình (không chồng 2 header)
  if (canAccessDesk && (view === 'new' || view === 'edit')) {
    return (
      <div
        data-testid="standalone-blog-desk"
        className="min-h-screen bg-white text-gray-900"
      >
        <BlogEditorPage standaloneBasePath="/dang-bai" />
      </div>
    );
  }

  return (
    <div
      data-testid="standalone-blog-desk"
      className="min-h-screen bg-white text-gray-900"
    >
      <header className="sticky top-0 z-40 h-14 border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/dang-bai" className="flex min-w-0 items-center gap-2.5">
            <img
              src={KTN_LOGO_URL}
              alt="Học Viện Khổng Tử Nhí"
              className="h-7 w-7 shrink-0 rounded-md border border-gray-200 bg-white object-contain p-0.5"
            />
            <span className="truncate text-sm font-bold text-gray-900">
              Cẩm nang · Khổng Tử Nhí
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href="/blog"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <BookOpen className="h-3.5 w-3.5 text-gray-500" />
              <span className="hidden sm:inline">Xem trang web</span>
              <span className="sm:hidden">Trang web</span>
              <ExternalLink className="h-3 w-3 text-gray-400" />
            </a>

            {user && (
              <>
                <Link
                  to="/profile"
                  data-testid="desk-profile-password-link"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  title="Đổi mật khẩu tài khoản"
                >
                  <KeyRound className="h-3.5 w-3.5 text-gray-500" />
                  <span className="hidden sm:inline">Đổi mật khẩu</span>
                </Link>
                <button
                  type="button"
                  data-testid="desk-logout-btn"
                  onClick={async () => {
                    queryClient.clear();
                    await logout();
                    navigate('/dang-bai', { replace: true });
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-100"
                  title="Đăng xuất"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {!user ? (
          <div className="mx-auto mt-8 max-w-sm rounded-xl border border-gray-200 bg-white p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <img
                src={KTN_LOGO_URL}
                alt="Học Viện Khổng Tử Nhí"
                className="h-9 w-9 rounded-lg border border-gray-200 bg-gray-50 object-contain p-0.5"
              />
              <div>
                <h1 className="text-base font-bold text-gray-900">
                  Đăng nhập Phòng Đăng Bài
                </h1>
                <p className="text-xs text-gray-500">
                  Dành cho Người viết bài &amp; Quản lý
                </p>
              </div>
            </div>

            {loginError && (
              <div className="mt-4 rounded-lg border border-gray-300 border-l-2 border-l-red-700 bg-gray-50 px-3 py-2 text-xs font-medium text-gray-900">
                {loginError}
              </div>
            )}

            <form onSubmit={handleSubmitLogin} className="mt-5 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Email đăng nhập
                </label>
                <input
                  type="email"
                  data-testid="desk-login-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vietbai@khongtunhi.com"
                  autoComplete="email"
                  className="h-10 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-[#171412] focus:border-stone-800 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Mật khẩu
                </label>
                <input
                  type="password"
                  data-testid="desk-login-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                  autoComplete="current-password"
                  className="h-10 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-[#171412] focus:border-stone-800 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                data-testid="desk-login-submit"
                disabled={submitting}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-red-800 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-900 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
                {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
              </button>
            </form>

            <p className="mt-4 text-center text-[11px] leading-relaxed text-stone-500">
              Cần cấp mới hoặc quên mật khẩu, vui lòng liên hệ Quản lý học viện.
            </p>
          </div>
        ) : !canAccessDesk ? (
          <div className="mx-auto mt-8 max-w-md rounded-xl border border-gray-200 bg-white p-6 text-center">
            <ShieldAlert className="mx-auto h-9 w-9 text-gray-600" />
            <h1 className="mt-3 text-base font-bold text-gray-900">
              Tài khoản chưa có quyền truy cập
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
              Tài khoản <strong>{user.email}</strong> không thuộc nhóm Người viết bài hoặc Quản lý.
            </p>
            <button
              type="button"
              onClick={async () => {
                queryClient.clear();
                await logout();
              }}
              className="mt-4 inline-flex h-9 items-center justify-center rounded-lg bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800"
            >
              Đăng xuất để dùng tài khoản khác
            </button>
          </div>
        ) : (
          <BlogWorkspace standaloneBasePath="/dang-bai" />
        )}
      </main>
    </div>
  );
};

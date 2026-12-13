import React, { Suspense, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { useI18n } from '@/i18n';

const StudentHome = lazyWithRetry(() =>
  import('@/features/dashboard/components/StudentHome').then((m) => ({ default: m.StudentHome }))
);
const TeacherHome = lazyWithRetry(() =>
  import('@/features/teacher/components/TeacherHome').then((m) => ({ default: m.TeacherHome }))
);
const AdminHome = lazyWithRetry(() =>
  import('@/features/admin/components/AdminHome').then((m) => ({ default: m.AdminHome }))
);
const ConsultationCrmWorkspace = lazyWithRetry(() =>
  import('@/features/consultations/ConsultationCrmWorkspace').then((m) => ({
    default: m.ConsultationCrmWorkspace,
  }))
);
const BlogWorkspace = lazyWithRetry(() =>
  import('@/features/blog/components/BlogWorkspace').then((m) => ({
    default: m.BlogWorkspace,
  }))
);

const HomeLoadingFallback: React.FC = () => (
  <div className="flex min-h-[200px] items-center justify-center p-6">
    <Loader2 className="h-6 w-6 animate-spin text-red-800" />
  </div>
);

export const RoleHome: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const isRestoring = useAuthStore((s) => s.isRestoring);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const { tr } = useI18n();

  const role = user?.role;
  const isKnownRole =
    role === 'teacher' ||
    role === 'admin' ||
    role === 'advisor' ||
    role === 'writer' ||
    role === 'student';

  useEffect(() => {
    if (!isRestoring && !isDemoMode && user && !isKnownRole) {
      useAuthStore.getState().clearLocalSessionOnly();
    }
  }, [isRestoring, isDemoMode, user, isKnownRole]);

  if (isRestoring && !isDemoMode) {
    return (
      <div
        data-testid="session-restoring-loader"
        className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-stone-200 bg-white p-6 text-center"
      >
        <Loader2 className="h-6 w-6 animate-spin text-red-800" />
        <p className="mt-2 text-xs font-semibold text-stone-600">
          {tr('Đang tải...', 'Loading...')}
        </p>
      </div>
    );
  }

  if (!user && !isDemoMode) {
    return <Navigate to="/login" replace />;
  }

  switch (role) {
    case 'teacher':
      return (
        <Suspense fallback={<HomeLoadingFallback />}>
          <TeacherHome />
        </Suspense>
      );
    case 'admin':
      return (
        <Suspense fallback={<HomeLoadingFallback />}>
          <AdminHome />
        </Suspense>
      );
    case 'advisor':
      return (
        <Suspense fallback={<HomeLoadingFallback />}>
          <ConsultationCrmWorkspace />
        </Suspense>
      );
    case 'writer':
      return (
        <Suspense fallback={<HomeLoadingFallback />}>
          <BlogWorkspace />
        </Suspense>
      );
    case 'student':
      return (
        <Suspense fallback={<HomeLoadingFallback />}>
          <StudentHome />
        </Suspense>
      );
    default:
      if (isDemoMode) {
        return (
          <Suspense fallback={<HomeLoadingFallback />}>
            <StudentHome />
          </Suspense>
        );
      }
      return <Navigate to="/login" replace />;
  }
};

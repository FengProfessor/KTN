import React, { useEffect, Suspense } from 'react';
import { Routes, Route, Navigate, useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { ShieldAlert, ArrowLeft, Loader2 } from 'lucide-react';
import { AppShell } from '../layouts/AppShell';
import { RoleHome } from '../navigation/RoleHome';
import { LoginPage } from '@/features/auth/components/LoginPage';
import { useAuthStore, DEMO_USERS } from '@/stores/useAuthStore';
import { useUiStore, isDemoAllowedInEnv } from '@/stores/useUiStore';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { isThienThuEnabled } from '@/lib/featureFlags';
import { resolveNotificationLink } from '@/lib/utils';
import { translateRoleLabel, useI18n } from '@/i18n';
import type { UserRole } from '@/types/ktn.types';

const ClassroomsPage = lazyWithRetry(() =>
  import('@/features/classrooms/components/ClassroomsPage').then((m) => ({
    default: m.ClassroomsPage,
  }))
);
const ChatLayout = lazyWithRetry(() =>
  import('@/features/chat/components/ChatLayout').then((m) => ({ default: m.ChatLayout }))
);
const NotificationCenter = lazyWithRetry(() =>
  import('@/features/notifications/components/NotificationCenter').then((m) => ({
    default: m.NotificationCenter,
  }))
);

const LearningPage = lazyWithRetry(() =>
  import('@/features/learning/components/LearningPage').then((m) => ({ default: m.LearningPage }))
);
const TeacherWorkspace = lazyWithRetry(() =>
  import('@/features/teacher/components/TeacherWorkspace').then((m) => ({ default: m.TeacherWorkspace }))
);
const AdminWorkspace = lazyWithRetry(() =>
  import('@/features/admin/components/AdminWorkspace').then((m) => ({ default: m.AdminWorkspace }))
);
const AdminForumPage = lazyWithRetry(() =>
  import('@/features/admin/components/AdminForumPage').then((m) => ({ default: m.AdminForumPage }))
);
const LectureLibraryPage = lazyWithRetry(() =>
  import('@/features/lectures/LectureLibraryPage').then((m) => ({
    default: m.LectureLibraryPage,
  }))
);
const FlashcardsPage = lazyWithRetry(() =>
  import('@/features/flashcards/components/FlashcardsPage').then((m) => ({ default: m.FlashcardsPage }))
);
const RadicalsPage = lazyWithRetry(() =>
  import('@/features/radicals/components/RadicalsPage').then((m) => ({ default: m.RadicalsPage }))
);
const GamesPage = lazyWithRetry(() =>
  import('@/features/games/components/GamesPage').then((m) => ({ default: m.GamesPage }))
);
const LeaderboardPage = lazyWithRetry(() =>
  import('@/features/games/components/arena/LeaderboardPage').then((m) => ({
    default: m.LeaderboardPage,
  }))
);
const ProfilePage = lazyWithRetry(() =>
  import('@/features/profile/components/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const ConsultationCrmWorkspace = lazyWithRetry(() =>
  import('@/features/consultations/ConsultationCrmWorkspace').then((m) => ({
    default: m.ConsultationCrmWorkspace,
  }))
);
const WebChatbotPage = lazyWithRetry(() =>
  import('@/features/consultations/WebChatbotWidget').then((m) => ({
    default: m.WebChatbotPage,
  }))
);
const BlogWorkspace = lazyWithRetry(() =>
  import('@/features/blog/components/BlogWorkspace').then((m) => ({
    default: m.BlogWorkspace,
  }))
);
const BlogEditorPage = lazyWithRetry(() =>
  import('@/features/blog/components/BlogEditorPage').then((m) => ({
    default: m.BlogEditorPage,
  }))
);
const StandaloneBlogDeskPage = lazyWithRetry(() =>
  import('@/features/blog/components/StandaloneBlogDeskPage').then((m) => ({
    default: m.StandaloneBlogDeskPage,
  }))
);
const DisabledPilotFallback: React.FC = () => <Navigate to="/games" replace />;

const LazyThienThuAdventureGame = lazyWithRetry(() =>
  import.meta.env.VITE_ENABLE_THIEN_THU === 'true' || import.meta.env.DEV
    ? import('@/features/games/thien-thu/components/ThienThuAdventureGame').then((m) => ({
        default: m.ThienThuAdventureGame,
      }))
    : Promise.resolve({ default: DisabledPilotFallback })
);
const LazyThienThuArtifactMuseum = lazyWithRetry(() =>
  import.meta.env.VITE_ENABLE_THIEN_THU === 'true' || import.meta.env.DEV
    ? import('@/features/games/thien-thu/components/ThienThuArtifactMuseum').then((m) => ({
        default: m.ThienThuArtifactMuseum,
      }))
    : Promise.resolve({ default: DisabledPilotFallback })
);
const LazyStory2dAdventureGame = lazyWithRetry(() =>
  import.meta.env.VITE_ENABLE_THIEN_THU === 'true' || import.meta.env.DEV
    ? import('@/features/games/story-2d/components/Story2dAdventureGame').then((m) => ({
        default: m.Story2dAdventureGame,
      }))
    : Promise.resolve({ default: DisabledPilotFallback })
);

const StandaloneThienThuPage: React.FC = () => {
  const navigate = useNavigate();
  if (!isThienThuEnabled()) return <Navigate to="/games" replace />;
  return (
    <LazyThienThuAdventureGame
      levelId="hsk1"
      difficultyTier={2}
      onBack={() => navigate('/games')}
    />
  );
};

const StandaloneThienThuMuseumPage: React.FC = () => {
  const navigate = useNavigate();
  if (!isThienThuEnabled()) return <Navigate to="/games" replace />;
  return (
    <LazyThienThuArtifactMuseum
      onBack={() => navigate('/games')}
      onPlayNow={() => navigate('/thien-thu')}
    />
  );
};

const VALID_STORY2D_IDS = new Set([
  'ep1_baozi',
  'ep2_tadpoles',
  'ep3_kongrong',
  'ep4_simaguang',
]);

const StandaloneStory2dPage: React.FC = () => {
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  if (!isThienThuEnabled()) return <Navigate to="/games" replace />;
  const rawEp = sp.get('ep');
  const epId =
    rawEp && VALID_STORY2D_IDS.has(rawEp)
      ? (rawEp as 'ep1_baozi' | 'ep2_tadpoles' | 'ep3_kongrong' | 'ep4_simaguang')
      : null;
  return (
    <LazyStory2dAdventureGame
      initialEpisodeId={epId}
      onBack={() => navigate('/games')}
    />
  );
};

const RouteLoadingFallback: React.FC = () => (
  <div className="flex min-h-[200px] items-center justify-center p-6">
    <Loader2 className="h-6 w-6 animate-spin text-red-800" />
  </div>
);

function buildLoginRedirectUrl(pathname: string, search: string): string {
  if (useAuthStore.getState().isLoading) {
    return '/login';
  }
  const fullPath = `${pathname || '/'}${search || ''}`;
  if (fullPath && fullPath !== '/' && !fullPath.startsWith('/login')) {
    try {
      sessionStorage.setItem('ktn_post_login_redirect', fullPath);
    } catch {
      // ignore storage errors
    }
    return `/login?redirect=${encodeURIComponent(fullPath)}`;
  }
  return '/login';
}

const LegacyNotificationRedirect: React.FC = () => {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const target = resolveNotificationLink(
    { actionUrl: `${location.pathname}${location.search}` },
    user?.role
  );
  return <Navigate to={target} replace />;
};

const RequireRole: React.FC<{
  allowed: UserRole[];
  allowAssignedCourseTeacher?: boolean;
  seniorAdminOnly?: boolean;
  children: React.ReactNode;
}> = ({ allowed, allowAssignedCourseTeacher = false, seniorAdminOnly = false, children }) => {
  const { tr, lang } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const isRestoring = useAuthStore((s) => s.isRestoring);
  const isDemoMode = useUiStore((s) => s.isDemoMode);

  if (isRestoring && !isDemoMode) {
    return <RouteLoadingFallback />;
  }

  if (!user && !isDemoMode) {
    return <Navigate to={buildLoginRedirectUrl(location.pathname, location.search)} replace />;
  }

  const role: UserRole = user?.role || 'student';
  const targetCourseId = (searchParams.get('courseId') || '').trim().toLowerCase();
  const teacherAssignedCourses = Array.isArray(user?.assignedCourses)
    ? user.assignedCourses
        .map((c) => String(c || '').trim().toLowerCase())
        .filter(Boolean)
    : [];
  const isForumDirectView =
    searchParams.get('tab') === 'forum' || Boolean(searchParams.get('questionId'));
  const isAssignedCourseTeacherAllowed =
    allowAssignedCourseTeacher &&
    role === 'teacher' &&
    (isForumDirectView ||
      (teacherAssignedCourses.length > 0 &&
        (!targetCourseId || teacherAssignedCourses.includes(targetCourseId))));

  const isOpsBlocked =
    seniorAdminOnly && role === 'admin' && user?.adminTier === 'ops';

  if ((!allowed.includes(role) && !isAssignedCourseTeacherAllowed) || isOpsBlocked) {
    return (
      <div
        data-testid="role-forbidden-guard"
        role="alert"
        className="mx-auto my-6 max-w-md rounded-2xl border border-red-200 bg-white p-5 text-center shadow-2xs"
      >
        <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-700">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <h2 className="text-sm font-bold text-slate-900">
          {tr('Không có quyền truy cập khu vực này', 'You do not have access to this section')}
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          {isOpsBlocked
            ? tr(
                'Khu vực này chỉ dành cho Quản lý cấp cao.',
                'This area is restricted to Senior Admins.'
              )
            : role === 'advisor'
            ? tr(
                'Tài khoản Tư vấn viên chỉ được phép truy cập khu vực Tư vấn.',
                'Advisor accounts can only access the Consultation workspace.'
              )
            : role === 'writer'
            ? tr(
                'Tài khoản Người viết bài chỉ được phép truy cập khu vực Bài viết.',
                'Writer accounts can only access the Article Studio.'
              )
            : tr(
                `Khu vực này dành cho vai trò (${allowed.map((r) => translateRoleLabel(r, lang)).join(', ')}).`,
                `This area is restricted to roles: ${allowed.map((r) => translateRoleLabel(r, lang)).join(', ')}.`
              )}
        </p>
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {role === 'advisor'
              ? tr('Về Hộp thư tư vấn', 'Back to Consultation Inbox')
              : role === 'writer'
              ? tr('Về khu vực Bài viết', 'Back to Article Studio')
              : tr('Về Trang chủ', 'Back to Home')}
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export const AppRouter: React.FC = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const isRestoring = useAuthStore((s) => s.isRestoring);
  const restoreSession = useAuthStore((s) => s.restoreSession);
  const setDemoUser = useAuthStore((s) => s.setDemoUser);
  const syncModeUser = useAuthStore((s) => s.syncModeUser);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const setDemoMode = useUiStore((s) => s.setDemoMode);

  // Allow URL query ?demo=1 or ?mode=live to switch seamlessly during automated or manual testing (only when demo is allowed in env)
  useEffect(() => {
    const demoParam = searchParams.get('demo');
    const modeParam = searchParams.get('mode');
    if ((demoParam === '1' || modeParam === 'demo') && isDemoAllowedInEnv()) {
      setDemoMode(true);
      syncModeUser(true);
    } else if (demoParam === '0' || modeParam === 'live') {
      setDemoMode(false);
      syncModeUser(false);
    }
  }, [searchParams, setDemoMode, syncModeUser]);

  // Hydrate real session or populate demo persona
  useEffect(() => {
    if (isDemoMode && isDemoAllowedInEnv()) {
      if (!user) {
        setDemoUser(DEMO_USERS.student_both);
      } else {
        syncModeUser(true);
      }
    } else {
      syncModeUser(false);
      restoreSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemoMode]);

  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/chatbot" element={<WebChatbotPage />} />
        <Route path="/dang-bai" element={<StandaloneBlogDeskPage view="list" />} />
        <Route path="/dang-bai/new" element={<StandaloneBlogDeskPage view="new" />} />
        <Route path="/dang-bai/edit/:id" element={<StandaloneBlogDeskPage view="edit" />} />
        <Route path="/viet-bai" element={<Navigate to="/dang-bai" replace />} />
        <Route
          path="/"
          element={
            !user && !isRestoring && !isDemoMode ? (
              <Navigate to={buildLoginRedirectUrl(location.pathname, location.search)} replace />
            ) : (
              <AppShell />
            )
          }
        >
          <Route
            index
            element={
              searchParams.get('view') === 'groups' ||
              searchParams.get('view') === 'grade' ||
              searchParams.get('view') === 'orders' ? (
                <LegacyNotificationRedirect />
              ) : (
                <RoleHome />
              )
            }
          />
          <Route
            path="learning"
            element={
              <RequireRole allowed={['student', 'admin']} allowAssignedCourseTeacher>
                <LearningPage />
              </RequireRole>
            }
          />
          <Route
            path="flashcards"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <FlashcardsPage />
              </RequireRole>
            }
          />
          <Route
            path="radicals"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <RadicalsPage />
              </RequireRole>
            }
          />
          <Route
            path="games"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <GamesPage />
              </RequireRole>
            }
          />
          <Route
            path="thien-thu"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <StandaloneThienThuPage />
              </RequireRole>
            }
          />
          <Route
            path="bao-tang-thien-thu"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <StandaloneThienThuMuseumPage />
              </RequireRole>
            }
          />
          <Route
            path="truyen-2d"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <StandaloneStory2dPage />
              </RequireRole>
            }
          />
          <Route
            path="leaderboard"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <LeaderboardPage />
              </RequireRole>
            }
          />
          <Route
            path="classrooms"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <ClassroomsPage />
              </RequireRole>
            }
          />
          <Route
            path="chat"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <ChatLayout />
              </RequireRole>
            }
          />
          <Route
            path="notifications"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin']}>
                <NotificationCenter />
              </RequireRole>
            }
          />
          <Route
            path="profile"
            element={
              <RequireRole allowed={['student', 'teacher', 'admin', 'writer']}>
                <ProfilePage />
              </RequireRole>
            }
          />
          <Route
            path="teacher"
            element={
              <RequireRole allowed={['teacher', 'admin']}>
                <TeacherWorkspace />
              </RequireRole>
            }
          />
          <Route
            path="teacher/:section"
            element={
              <RequireRole allowed={['teacher', 'admin']}>
                <TeacherWorkspace />
              </RequireRole>
            }
          />
          <Route
            path="lectures"
            element={
              <RequireRole allowed={['teacher', 'admin']}>
                <LectureLibraryPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/lectures"
            element={
              <RequireRole allowed={['admin']}>
                <LectureLibraryPage />
              </RequireRole>
            }
          />
          <Route
            path="admin"
            element={
              <RequireRole allowed={['admin']}>
                <AdminWorkspace />
              </RequireRole>
            }
          />
          <Route
            path="admin/consultations"
            element={
              <RequireRole allowed={['admin', 'advisor']}>
                <ConsultationCrmWorkspace />
              </RequireRole>
            }
          />
          <Route
            path="consultations"
            element={
              <RequireRole allowed={['admin', 'advisor']}>
                <ConsultationCrmWorkspace />
              </RequireRole>
            }
          />
          <Route
            path="admin/forum"
            element={
              <RequireRole allowed={['admin']}>
                <AdminForumPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/blog"
            element={
              <RequireRole allowed={['admin']}>
                <BlogWorkspace />
              </RequireRole>
            }
          />
          <Route
            path="admin/blog/new"
            element={
              <RequireRole allowed={['admin']}>
                <BlogEditorPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/blog/edit/:id"
            element={
              <RequireRole allowed={['admin']}>
                <BlogEditorPage />
              </RequireRole>
            }
          />
          <Route
            path="writer"
            element={
              <RequireRole allowed={['writer', 'admin']}>
                <BlogWorkspace />
              </RequireRole>
            }
          />
          <Route
            path="writer/new"
            element={
              <RequireRole allowed={['writer', 'admin']}>
                <BlogEditorPage />
              </RequireRole>
            }
          />
          <Route
            path="writer/edit/:id"
            element={
              <RequireRole allowed={['writer', 'admin']}>
                <BlogEditorPage />
              </RequireRole>
            }
          />
          <Route
            path="admin/orders"
            element={
              <RequireRole allowed={['admin']} seniorAdminOnly>
                <AdminWorkspace />
              </RequireRole>
            }
          />
          <Route
            path="admin/more"
            element={
              <RequireRole allowed={['admin']} seniorAdminOnly>
                <AdminWorkspace />
              </RequireRole>
            }
          />
          <Route
            path="admin/parent-meetings"
            element={
              <RequireRole allowed={['admin']}>
                <Navigate to="/admin/classes?view=parent-meetings" replace />
              </RequireRole>
            }
          />
          <Route
            path="admin/:section"
            element={
              <RequireRole allowed={['admin']}>
                <AdminWorkspace />
              </RequireRole>
            }
          />
          <Route path="lop/*" element={<LegacyNotificationRedirect />} />
          <Route path="khoa/*" element={<LegacyNotificationRedirect />} />
          <Route path="nhom-lop" element={<LegacyNotificationRedirect />} />
          <Route path="messages" element={<LegacyNotificationRedirect />} />
          <Route path="messages/*" element={<LegacyNotificationRedirect />} />
          <Route path="dashboard" element={<RoleHome />} />
          <Route path="demo" element={<RoleHome />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};

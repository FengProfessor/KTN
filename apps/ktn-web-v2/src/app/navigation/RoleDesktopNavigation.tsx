import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { getRoleNavigation, NavBadgeKey } from './navigationConfig';
import { UnreadBadge } from '@/components/shared/UnreadBadge';
import { getInitials } from '@/lib/utils';
import { useI18n } from '@/i18n';
import type { KtnUserSession, UserRole } from '@/types/ktn.types';

interface RoleDesktopNavigationProps {
  role: UserRole;
  user: KtnUserSession | null;
  isDemoMode: boolean;
  badges: Partial<Record<NavBadgeKey, number>>;
  onLogout: () => void;
}

export const RoleDesktopNavigation: React.FC<RoleDesktopNavigationProps> = ({
  role,
  user,
  isDemoMode,
  badges,
  onLogout,
}) => {
  const location = useLocation();
  const { lang, tr } = useI18n();
  const config = getRoleNavigation(role, lang, user?.adminTier);

  const studentEnrolledList = Array.from(
    new Set(
      [user?.classCode, ...(Array.isArray(user?.enrolledClasses) ? user.enrolledClasses : [])]
        .map((c) => String(c || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const studentHasCourses =
    Array.isArray(user?.onlineCourses) && user.onlineCourses.length > 0;

  const subtitle =
    role === 'teacher'
      ? tr('Giáo viên chủ nhiệm', 'Homeroom Teacher')
      : role === 'admin'
      ? user?.adminTier === 'ops'
        ? tr('Quản lý vận hành', 'Operations Manager')
        : tr('Quản lý cấp cao', 'Senior Admin')
      : role === 'advisor'
      ? tr('Chuyên viên tư vấn', 'Consultation Advisor')
      : role === 'writer'
      ? tr('Người viết bài', 'Content Writer')
      : studentEnrolledList.length > 1
      ? tr(
          `Lớp ${studentEnrolledList[0]} · +${studentEnrolledList.length - 1}`,
          `Class ${studentEnrolledList[0]} · +${studentEnrolledList.length - 1}`
        )
      : studentEnrolledList.length === 1
      ? tr(`Lớp ${studentEnrolledList[0]}`, `Class ${studentEnrolledList[0]}`)
      : studentHasCourses
      ? tr('Khóa học video', 'Video courses')
      : isDemoMode && !user
      ? tr('Lớp YCT2-04', 'Class YCT2-04')
      : tr('Chưa xếp lớp', 'Unassigned');

  return (
    <aside
      data-testid="desktop-sidebar"
      data-role-sidebar={role}
      className="hidden w-60 shrink-0 flex-col border-r border-stone-200 bg-white lg:flex"
    >
      {/* Brand Logo */}
      <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-800 font-display text-xs font-extrabold text-amber-300 shadow-2xs">
            KTN
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-extrabold text-stone-900">
              {tr('Khổng Tử Nhí', 'Khong Tu Nhi')}
            </p>
            <p className="truncate text-[11px] font-medium text-stone-500">
              {config.roleBadgeLabel}
            </p>
          </div>
        </div>
      </div>

      {/* Role-Specific Nav Links */}
      <nav className="flex-1 space-y-1 p-2.5" aria-label={tr('Điều hướng chính', 'Main navigation')}>
        {config.desktop.map((item) => {
          const Icon = item.icon;
          const badgeCount = item.badgeKey ? badges[item.badgeKey] || 0 : 0;
          const isTeacherForumRoute =
            location.pathname.startsWith('/teacher/forum') ||
            (location.pathname.startsWith('/teacher') &&
              (location.search.includes('tab=forum') || location.search.includes('questionId=')));
          const isPrefixActive = Boolean(
            (item.to === '/teacher?tab=forum' && isTeacherForumRoute) ||
              (item.to === '/teacher' &&
                location.pathname.startsWith('/teacher') &&
                !isTeacherForumRoute) ||
              (item.to !== '/teacher' &&
                item.matchPrefix?.some((p) => location.pathname.startsWith(p))) ||
              (item.to === '/admin/orders' && location.pathname === '/admin')
          );

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              data-testid={item.testId}
              className={({ isActive }) => {
                const active =
                  item.to === '/teacher' || item.to === '/teacher?tab=forum'
                    ? isPrefixActive
                    : isActive || isPrefixActive;
                return `flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-bold transition-all ${
                  active
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`;
              }}
            >
              <div className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </div>
              {badgeCount > 0 ? <UnreadBadge count={badgeCount} /> : null}
            </NavLink>
          );
        })}
      </nav>

      {/* User Profile Footer */}
      <div className="border-t border-stone-200 p-3">
        <div className="flex items-center gap-1.5 rounded-xl border border-stone-200/80 bg-stone-50 p-1.5">
          {role === 'advisor' || role === 'writer' ? (
            <div
              data-testid={role === 'writer' ? 'sidebar-writer-badge' : 'sidebar-advisor-badge'}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-800 text-xs font-bold text-white">
                {getInitials(user?.name || 'KTN')}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  data-testid="sidebar-user-name"
                  className="truncate text-xs font-bold text-stone-900"
                >
                  {user?.name || (role === 'writer' ? tr('Người viết bài', 'Writer') : tr('Tư vấn viên KTN', 'KTN Advisor'))}
                </p>
                <p
                  data-testid="sidebar-user-subtitle"
                  className="truncate text-[11px] text-stone-500"
                >
                  {subtitle}
                </p>
              </div>
            </div>
          ) : (
            <NavLink
              to="/profile"
              data-testid="sidebar-profile-link"
              title={tr('Hồ sơ & Đổi mật khẩu', 'Profile & Password')}
              className={({ isActive }) =>
                `flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 transition-colors ${
                  isActive ? 'bg-red-50' : 'hover:bg-stone-100'
                }`
              }
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-800 text-xs font-bold text-white">
                {getInitials(user?.name || 'KTN')}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  data-testid="sidebar-user-name"
                  className="truncate text-xs font-bold text-stone-900"
                >
                  {user?.name || tr('Thành viên KTN', 'KTN Member')}
                </p>
                <p
                  data-testid="sidebar-user-subtitle"
                  className="truncate text-[11px] text-stone-500"
                >
                  {subtitle}
                </p>
              </div>
            </NavLink>
          )}
          {role !== 'admin' && (
            <button
              type="button"
              onClick={onLogout}
              className="shrink-0 rounded-lg p-1.5 text-stone-500 hover:bg-red-100 hover:text-red-800"
              title={tr('Đăng xuất', 'Sign out')}
              aria-label={tr('Đăng xuất', 'Sign out')}
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};

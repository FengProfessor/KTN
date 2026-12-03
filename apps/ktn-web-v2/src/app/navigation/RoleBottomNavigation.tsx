import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { getRoleNavigation, NavBadgeKey } from './navigationConfig';
import { useI18n } from '@/i18n';
import type { AdminTier, UserRole } from '@/types/ktn.types';

interface RoleBottomNavigationProps {
  role: UserRole;
  adminTier?: AdminTier;
  badges: Partial<Record<NavBadgeKey, number>>;
}

export const RoleBottomNavigation: React.FC<RoleBottomNavigationProps> = ({
  role,
  adminTier,
  badges,
}) => {
  const location = useLocation();
  const { lang, tr } = useI18n();
  const items = getRoleNavigation(role, lang, adminTier).mobile;

  return (
    <nav
      data-testid="mobile-bottom-nav"
      data-role-nav={role}
      aria-label={tr('Điều hướng di động', 'Mobile navigation')}
      className="safe-bottom fixed bottom-0 left-0 right-0 z-30 min-h-14 border-t border-stone-200 bg-white/95 px-1 backdrop-blur-md lg:hidden"
    >
      <div className="flex h-14 w-full items-center justify-around">
      {items.map((item) => {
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
            data-testid={item.mobileTestId || `mobile-${item.testId}`}
            className={({ isActive }) => {
              const active =
                item.to === '/teacher' || item.to === '/teacher?tab=forum'
                  ? isPrefixActive
                  : isActive || isPrefixActive;
              return `relative flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-[10px] font-bold transition-colors sm:text-[11px] ${
                active ? 'text-red-800' : 'text-stone-500 hover:text-stone-900'
              }`;
            }}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="max-w-[70px] truncate leading-tight">{item.label}</span>
            {badgeCount > 0 ? (
              <span className="absolute right-1.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
                {badgeCount > 99 ? '99+' : badgeCount}
              </span>
            ) : null}
          </NavLink>
        );
      })}
      </div>
    </nav>
  );
};

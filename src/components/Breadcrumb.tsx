import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

const staticLabels: Record<string, string> = {
  '/': 'Home',
  '/tournaments': 'Tournaments',
  '/games': 'Games',
  '/organizations': 'Organizations',
  '/leaderboard': 'Leaderboard',
  '/wallet': 'Wallet',
  '/settings': 'Settings',
  '/messages': 'Messages',
  '/teams': 'Teams',
  '/notifications': 'Notifications',
  '/register-organization': 'Register Organization',
  '/create-tournament': 'Create Tournament',
  '/admin': 'Admin',
};

const adminTabLabels: Record<string, string> = {
  dashboard: 'Dashboard',
  health: 'System Health',
  users: 'Users',
  organizations: 'Organizations',
  teams: 'Teams',
  games: 'Games',
  tournaments: 'Tournaments',
  payments: 'Payments',
  announcement: 'Announcement',
  pages: 'Pages',
  content: 'Content',
  disputes: 'Disputes',
  analytics: 'Analytics',
  logs: 'Logs & Audit',
  roles: 'Roles & Permissions',
  settings: 'Settings',
};

const DETAIL_PATTERNS = [
  { prefix: '/tournament/', label: 'Tournament' },
  { prefix: '/game/', label: 'Game' },
  { prefix: '/organization/', label: 'Organization' },
  { prefix: '/team/', label: 'Team' },
  { prefix: '/teams/', label: 'Team' },
  { prefix: '/profile/', label: 'Profile' },
  { prefix: '/edit-tournament/', label: 'Edit Tournament' },
  { prefix: '/invite/', label: 'Team Invite' },
];

interface Crumb {
  label: string;
  href?: string;
}

const Breadcrumb: React.FC = () => {
  const location = useLocation();
  const pathname = location.pathname;

  if (pathname === '/') return null;

  const crumbs: Crumb[] = [{ label: 'Home', href: '/' }];

  if (pathname.startsWith('/admin')) {
    crumbs.push({ label: 'Admin', href: '/admin/dashboard' });
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length >= 2) {
      const tabId = segments[1];
      const tabLabel = adminTabLabels[tabId] || tabId.charAt(0).toUpperCase() + tabId.slice(1);
      crumbs.push({ label: tabLabel });
    }
  } else if (pathname.startsWith('/settings')) {
    crumbs.push({ label: 'Settings' });
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length >= 2) {
      const tabLabel = segments[1].charAt(0).toUpperCase() + segments[1].slice(1);
      crumbs.push({ label: tabLabel });
    }
  } else if (staticLabels[pathname]) {
    crumbs.push({ label: staticLabels[pathname] });
  } else {
    const matched = DETAIL_PATTERNS.find(p => pathname.startsWith(p.prefix));
    if (matched) {
      const parentPath = pathname.substring(0, pathname.lastIndexOf('/'));
      const parentLabel = staticLabels[parentPath];
      if (parentLabel) {
        crumbs.push({ label: parentLabel, href: parentPath });
      }
      const id = pathname.substring(matched.prefix.length);
      crumbs.push({ label: `${matched.label}${id ? ` #${id.slice(0, 8)}` : ''}` });
    }
  }

  if (crumbs.length <= 1) return null;

  return (
    <nav className="flex items-center gap-1.5 text-xs pb-4" aria-label="Breadcrumb">
      {crumbs.map((crumb, i) => (
        <React.Fragment key={i}>
          {i > 0 && <ChevronRight className="w-3 h-3 text-white/20" />}
          {crumb.href ? (
            <Link
              to={crumb.href}
              className="text-white/40 hover:text-emerald-400 transition-colors font-medium"
            >
              {crumb.label}
            </Link>
          ) : (
            <span className="text-white/80 font-bold">{crumb.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
};

export default Breadcrumb;

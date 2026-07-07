import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

const staticLabels: Record<string, string> = {
  '/': 'Home',
  '/tournaments': 'Tournaments',
  '/games': 'Games',
  '/organizations': 'Organizations',
  '/leaderboard': 'Leaderboard',
  '/wallet': 'Wallet',
  '/settings': 'Settings',
  '/messages': 'Messages',
  '/teams': 'My Team',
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

  const [resolvedNames, setResolvedNames] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    // Avoid saving detail/profile paths as back pages
    if (
      pathname.startsWith('/profile') ||
      pathname.startsWith('/team') ||
      pathname.startsWith('/tournament') ||
      pathname.startsWith('/game') ||
      pathname.startsWith('/organization') ||
      pathname.startsWith('/edit-tournament') ||
      pathname.startsWith('/invite')
    ) {
      return;
    }

    let pathLabel = '';
    let pathHref = pathname;

    if (staticLabels[pathname]) {
      pathLabel = staticLabels[pathname];
    } else if (pathname.startsWith('/admin')) {
      const segments = pathname.split('/').filter(Boolean);
      if (segments.length >= 2) {
        const tabId = segments[1];
        pathLabel = adminTabLabels[tabId] || tabId.charAt(0).toUpperCase() + tabId.slice(1);
        pathHref = pathname;
      } else {
        pathLabel = 'Admin';
        pathHref = '/admin/dashboard';
      }
    } else if (pathname.startsWith('/settings')) {
      pathLabel = 'Settings';
      pathHref = '/settings';
    }

    if (pathLabel && pathname !== '/') {
      sessionStorage.setItem('lastBackPagePath', pathHref);
      sessionStorage.setItem('lastBackPageLabel', pathLabel);
    }
  }, [pathname]);

  React.useEffect(() => {
    const fetchDynamicLabel = async () => {
      if (resolvedNames[pathname]) return;

      if (pathname.startsWith('/profile/')) {
        const uid = pathname.split('/profile/')[1];
        if (uid) {
          try {
            const snap = await getDoc(doc(db, 'users', uid));
            if (snap.exists()) {
              const data = snap.data();
              const label = data.username || data.displayName || uid.slice(0, 8);
              setResolvedNames(prev => ({ ...prev, [pathname]: label }));
            }
          } catch (error) {
            console.error('Error fetching user for breadcrumb:', error);
          }
        }
      } else if (pathname.startsWith('/tournament/')) {
        const id = pathname.split('/tournament/')[1]?.split('?')[0];
        if (id) {
          try {
            const snap = await getDoc(doc(db, 'tournaments', id));
            if (snap.exists()) {
              const data = snap.data();
              const label = data.name || data.title || 'Tournament';
              setResolvedNames(prev => ({ ...prev, [pathname]: label }));
            }
          } catch (error) {
            console.error('Error fetching tournament for breadcrumb:', error);
          }
        }
      } else if (pathname.startsWith('/edit-tournament/')) {
        const id = pathname.split('/edit-tournament/')[1];
        if (id) {
          try {
            const snap = await getDoc(doc(db, 'tournaments', id));
            if (snap.exists()) {
              const data = snap.data();
              const label = data.name || data.title || 'Tournament';
              setResolvedNames(prev => ({ ...prev, [pathname]: label }));
            }
          } catch (error) {
            console.error('Error fetching tournament edit for breadcrumb:', error);
          }
        }
      } else if (pathname.startsWith('/game/')) {
        const id = pathname.split('/game/')[1];
        if (id) {
          try {
            const snap = await getDoc(doc(db, 'games', id));
            if (snap.exists()) {
              const data = snap.data();
              const label = data.name || 'Game';
              setResolvedNames(prev => ({ ...prev, [pathname]: label }));
            }
          } catch (error) {
            console.error('Error fetching game for breadcrumb:', error);
          }
        }
      } else if (pathname.startsWith('/organization/')) {
        const id = pathname.split('/organization/')[1];
        if (id) {
          try {
            const snap = await getDoc(doc(db, 'organizations', id));
            if (snap.exists()) {
              const data = snap.data();
              const label = data.name || 'Organization';
              setResolvedNames(prev => ({ ...prev, [pathname]: label }));
            }
          } catch (error) {
            console.error('Error fetching organization for breadcrumb:', error);
          }
        }
      } else if (pathname.startsWith('/team/') || pathname.startsWith('/teams/')) {
        let id = '';
        if (pathname.startsWith('/team/')) {
          id = pathname.split('/team/')[1];
        } else if (pathname.startsWith('/teams/')) {
          id = pathname.split('/teams/')[1]?.split('/')[0];
        }
        if (id) {
          try {
            const snap = await getDoc(doc(db, 'teams', id));
            if (snap.exists()) {
              const data = snap.data();
              const label = data.name || 'Team';
              setResolvedNames(prev => ({ ...prev, [pathname]: label }));
            }
          } catch (error) {
            console.error('Error fetching team for breadcrumb:', error);
          }
        }
      } else if (pathname.startsWith('/invite/')) {
        const id = pathname.split('/invite/')[1];
        if (id) {
          try {
            const snap = await getDoc(doc(db, 'teams', id));
            if (snap.exists()) {
              const data = snap.data();
              const label = data.name || 'Team';
              setResolvedNames(prev => ({ ...prev, [pathname]: label }));
            }
          } catch (error) {
            console.error('Error fetching invite team for breadcrumb:', error);
          }
        }
      }
    };

    fetchDynamicLabel();
  }, [pathname, resolvedNames]);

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
  } else if (pathname.startsWith('/profile/')) {
    const backPath = sessionStorage.getItem('lastBackPagePath') || '';
    if (backPath.startsWith('/admin/')) {
      const tabId = backPath.split('/admin/')[1];
      const tabLabel = adminTabLabels[tabId] || tabId.charAt(0).toUpperCase() + tabId.slice(1);
      crumbs.push({ label: 'Admin', href: '/admin/dashboard' });
      crumbs.push({ label: tabLabel, href: backPath });
    } else if (backPath && backPath !== '/') {
      const backLabel = sessionStorage.getItem('lastBackPageLabel') || 'Back';
      crumbs.push({ label: backLabel, href: backPath });
    } else {
      crumbs.push({ label: 'Leaderboard', href: '/leaderboard' });
    }
    crumbs.push({ label: resolvedNames[pathname] || 'Profile' });
  } else if (pathname.startsWith('/tournament/')) {
    const backPath = sessionStorage.getItem('lastBackPagePath') || '';
    if (backPath.startsWith('/admin')) {
      crumbs.push({ label: 'Admin', href: '/admin/dashboard' });
      crumbs.push({ label: 'Tournaments', href: '/admin/tournaments' });
    } else {
      crumbs.push({ label: 'Tournaments', href: '/tournaments' });
    }
    crumbs.push({ label: resolvedNames[pathname] || 'Tournament' });
  } else if (pathname.startsWith('/edit-tournament/')) {
    const backPath = sessionStorage.getItem('lastBackPagePath') || '';
    const tId = pathname.split('/edit-tournament/')[1];
    if (backPath.startsWith('/admin')) {
      crumbs.push({ label: 'Admin', href: '/admin/dashboard' });
      crumbs.push({ label: 'Tournaments', href: '/admin/tournaments' });
    } else {
      crumbs.push({ label: 'Tournaments', href: '/tournaments' });
    }
    crumbs.push({ label: resolvedNames[pathname] || 'Tournament', href: `/tournament/${tId}` });
    crumbs.push({ label: 'Edit' });
  } else if (pathname.startsWith('/game/')) {
    const backPath = sessionStorage.getItem('lastBackPagePath') || '';
    if (backPath.startsWith('/admin')) {
      crumbs.push({ label: 'Admin', href: '/admin/dashboard' });
      crumbs.push({ label: 'Games', href: '/admin/games' });
    } else {
      crumbs.push({ label: 'Games', href: '/games' });
    }
    crumbs.push({ label: resolvedNames[pathname] || 'Game' });
  } else if (pathname.startsWith('/organization/')) {
    const backPath = sessionStorage.getItem('lastBackPagePath') || '';
    if (backPath.startsWith('/admin')) {
      crumbs.push({ label: 'Admin', href: '/admin/dashboard' });
      crumbs.push({ label: 'Organizations', href: '/admin/organizations' });
    } else {
      crumbs.push({ label: 'Organizations', href: '/organizations' });
    }
    crumbs.push({ label: resolvedNames[pathname] || 'Organization' });
  } else if (pathname.startsWith('/team/') || pathname.startsWith('/teams/')) {
    const backPath = sessionStorage.getItem('lastBackPagePath') || '';
    if (backPath.startsWith('/admin')) {
      crumbs.push({ label: 'Admin', href: '/admin/dashboard' });
      crumbs.push({ label: 'Teams', href: '/admin/teams' });
    } else {
      crumbs.push({ label: 'My Team', href: '/teams' });
    }
    crumbs.push({ label: resolvedNames[pathname] || 'Team' });
  } else if (pathname.startsWith('/invite/')) {
    crumbs.push({ label: 'My Team', href: '/teams' });
    crumbs.push({ label: `Invite to ${resolvedNames[pathname] || 'Team'}` });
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


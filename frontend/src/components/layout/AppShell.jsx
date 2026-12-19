import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  Building2,
  ClipboardCheck,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  Siren,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { fetchNotifications } from '../../api/notificationApi.js';
import { useToast } from '../ui/toast.jsx';
import { StatusIndicator } from '../ui/status-indicator.jsx';
import { cn, getInitials } from '../../lib/utils.js';
import { USER_ROLE_LABELS, VERIFICATION_STATUS_META } from '../../lib/constants.js';

const NAV_GROUPS = [
  {
    heading: 'Operations',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/emergency-requests', label: 'Emergency Requests', icon: Siren },
      { to: '/inventory', label: 'Inventory', icon: Package },
      { to: '/reservations', label: 'Reservations', icon: ClipboardCheck },
      { to: '/lending-agreements', label: 'Lending Agreements', icon: Handshake },
    ],
  },
  {
    heading: 'Organization',
    items: [
      { to: '/organization', label: 'Organization Profile', icon: Building2 },
      {
        to: '/admin/organizations',
        label: 'Verification Queue',
        icon: ShieldCheck,
        roles: ['admin'],
      },
    ],
  },
  {
    heading: 'System',
    items: [
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/system-status', label: 'System Status', icon: Activity },
    ],
  },
];

function SidebarContent({ user, onNavigate }) {
  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-300">
      <div className="flex h-14 items-center gap-2.5 border-b border-slate-800 px-4">
        <div className="flex h-7 w-7 items-center justify-center rounded bg-amber-600 text-xs font-bold text-white">
          TR
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold leading-none tracking-tight text-white">
            Tether
          </div>
          <div className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-400">
            Recovery Network
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.roles || (user && item.roles.includes(user.role))
          );
          if (!visibleItems.length) return null;

          return (
            <div key={group.heading}>
              <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                {group.heading}
              </p>
              <ul className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        onClick={onNavigate}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors',
                            isActive
                              ? 'bg-slate-800 text-white border-l-2 border-amber-500 pl-[8px]'
                              : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                          )
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 px-4 py-3 text-[11px] text-slate-500">
        Hingna MIDC · Nagpur
      </div>
    </div>
  );
}

export function AppShell() {
  const { user, organization, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!user || (!organization && user.role !== 'admin')) {
      setUnreadCount(0);
      return;
    }
    let active = true;
    const refreshBadge = () => {
      fetchNotifications({ unreadOnly: true, limit: 1 })
        .then((res) => {
          if (active && typeof res?.unreadCount === 'number') {
            setUnreadCount(res.unreadCount);
          }
        })
        .catch(() => {
          // Silently ignore badge fetch errors so navigation remains responsive
        });
    };

    refreshBadge();
    window.addEventListener('tether:notifications-updated', refreshBadge);
    return () => {
      active = false;
      window.removeEventListener('tether:notifications-updated', refreshBadge);
    };
  }, [user, organization]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    toast({
      variant: 'info',
      title: 'Signed out',
      description: 'Your session has been ended.',
    });
    navigate('/login', { replace: true });
  };

  const verificationMeta = organization
    ? VERIFICATION_STATUS_META[organization.verificationStatus] || {
        label: organization.verificationStatus,
        variant: 'neutral',
      }
    : null;

  return (
    <div className="flex min-h-screen bg-stone-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-60 lg:flex-col border-r border-slate-800 z-30">
        <SidebarContent user={user} />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden bg-slate-950/50"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <div className="relative w-64 max-w-[85vw]">
            <SidebarContent user={user} onNavigate={() => setMobileOpen(false)} />
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex flex-1 flex-col lg:pl-60 min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <Building2 className="hidden sm:block h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              {organization ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="truncate text-sm font-semibold text-slate-900">
                    {organization.name}
                  </span>
                  {verificationMeta && (
                    <StatusIndicator
                      className="hidden sm:inline-flex"
                      label={verificationMeta.label}
                      variant={verificationMeta.variant}
                    />
                  )}
                </div>
              ) : user?.role === 'admin' ? (
                <span className="text-sm font-semibold text-slate-900">
                  Platform Administration
                </span>
              ) : (
                <Link
                  to="/onboarding/organization"
                  className="text-xs font-medium text-amber-700 hover:underline truncate"
                >
                  Complete organization setup →
                </Link>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/notifications"
              aria-label={
                unreadCount > 0
                  ? `Notifications (${unreadCount} unread)`
                  : 'Notifications'
              }
              className="relative flex h-9 w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 text-[10px] font-semibold leading-none text-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded bg-slate-900 text-[11px] font-semibold text-white">
                  {getInitials(user?.name)}
                </span>
                <span className="hidden sm:block leading-tight">
                  <span className="block text-xs font-medium text-slate-900 max-w-[140px] truncate">
                    {user?.name}
                  </span>
                  <span className="block text-[10px] text-slate-500">
                    {USER_ROLE_LABELS[user?.role] || user?.role}
                  </span>
                </span>
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-56 rounded-md border border-slate-200 bg-white py-1 shadow-md z-30"
                >
                  <div className="border-b border-slate-100 px-3 py-2">
                    <p className="text-xs font-semibold text-slate-900 truncate">{user?.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
                  </div>
                  <Link
                    to="/organization"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    Organization Profile
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

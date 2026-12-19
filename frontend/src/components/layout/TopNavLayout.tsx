import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Bell,
  Building2,
  ChevronDown,
  LogOut,
  Menu,
  Play,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useIntro } from '../../context/IntroContext';
import { TetherLogo } from '../brand/TetherLogo';
import { listNotifications } from '../../api/notificationApi';
import { ORG_TYPE_LABELS } from '../../constants/statuses';
import type { DemoPersonaKey } from '../../api/client';
import { EASE_OUT_EXPO } from '../motion/MotionPrimitives';

export function TopNavLayout({ children }: { children: ReactNode }) {
  const {
    user,
    organization,
    demoMode,
    demoPersona,
    logout,
    switchDemoPersona,
    exitDemoMode,
  } = useAuth();
  const { replayIntro } = useIntro();
  const location = useLocation();
  const navigate = useNavigate();

  const [moreOpen, setMoreOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const moreRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const hasOrganization = Boolean(organization?._id || organization?.id || user?.organizationId);
  const orgType = String(organization?.type || organization?.organizationType || 'factory').toLowerCase();
  const canCreateEmergency = isAdmin || (hasOrganization && orgType === 'factory');

  // Fetch actual unread notification count only once organization onboarding is complete
  useEffect(() => {
    if (!demoMode && !isAdmin && !hasOrganization) {
      setUnreadCount(0);
      return;
    }

    let active = true;
    listNotifications({ unreadOnly: true, limit: 1 })
      .then((res) => {
        if (active) setUnreadCount(res?.unreadCount ?? 0);
      })
      .catch(() => {
        if (active) setUnreadCount(0);
      });

    return () => {
      active = false;
    };
  }, [location.pathname, demoMode, demoPersona, isAdmin, hasOrganization]);

  // Close dropdowns on route change or outside click
  useEffect(() => {
    setMoreOpen(false);
    setProfileOpen(false);
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setProfileOpen(false);
        setMobileOpen(false);
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const navLinks = [
    { label: 'Overview', to: '/', match: (p: string, _s: string) => p === '/' },
    {
      label: 'Emergency Requests',
      to: '/emergency-requests',
      match: (p: string, s: string) =>
        p.startsWith('/emergency-requests') && !s.includes('tab=identify') && !s.includes('tab=suppliers'),
    },
    {
      label: 'AI Identify',
      to: '/ai-identify',
      match: (p: string, s: string) =>
        p === '/ai-identify' || (p.startsWith('/emergency-requests/') && s.includes('tab=identify')),
    },
    {
      label: 'Supplier Network',
      to: '/supplier-network',
      match: (p: string, s: string) =>
        p === '/supplier-network' || (p.startsWith('/emergency-requests/') && s.includes('tab=suppliers')),
    },
    {
      label: 'Inventory',
      to: '/inventory',
      match: (p: string) => p.startsWith('/inventory'),
    },
  ];

  const moreLinks = [
    { label: 'Reservations', to: '/reservations', desc: 'Incoming & outgoing spare holds' },
    { label: 'Lending & Recovery', to: '/lending-agreements', desc: 'Replacement-backed lending agreements' },
    { label: 'Organization', to: '/organization', desc: 'Facility profile, coordinates & verification' },
    { label: 'System Status', to: '/system-status', desc: 'Backend, database & AI service readiness' },
    ...(isAdmin
      ? [
          {
            label: 'Admin Organizations',
            to: '/admin/organizations',
            desc: 'Verify and manage network facilities',
          },
        ]
      : []),
  ];

  const isMoreActive = moreLinks.some((m) => location.pathname.startsWith(m.to));

  const handleQuickSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchOpen(false);
    setSearchQuery('');
    if (!q) return;
    navigate(`/emergency-requests?search=${encodeURIComponent(q)}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F2] text-[#172B3A]">
      {/* Clearly Distinguished Opt-In Demonstration Mode Banner with smooth persona selector */}
      <AnimatePresence initial={false}>
        {demoMode && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="bg-[#172B3A] text-white border-b border-[#172B3A] overflow-hidden"
          >
            <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono font-semibold text-[#E8ECFC]">DEMONSTRATION MODE</span>
                <span className="text-white/40" aria-hidden="true">
                  ·
                </span>
                <span className="text-white/80 truncate">
                  Previewing Hingna MIDC fixtures — no live database mutations.
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-white/65 hidden sm:inline">View as:</span>
                <div className="inline-flex items-center bg-white/10 rounded-md p-0.5 relative">
                  {(['factory', 'supplier', 'admin'] as DemoPersonaKey[]).map((p) => {
                    const selected = demoPersona === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          switchDemoPersona(p);
                          navigate('/');
                        }}
                        className={`relative px-2.5 py-1 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                          selected ? 'text-[#172B3A]' : 'text-white/80 hover:text-white'
                        }`}
                      >
                        {selected && (
                          <motion.span
                            layoutId="demo-persona-active"
                            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                            className="absolute inset-0 bg-white rounded shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{p}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    exitDemoMode();
                    navigate('/login');
                  }}
                  className="ml-1 px-2.5 py-1 text-[11px] font-medium text-white/90 hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Connect Live Backend
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Persistent Full-Width Horizontal Sticky Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0] shrink-0">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 min-h-16 py-2 flex items-center justify-between gap-4">
          {/* Left: Brand Wordmark (target anchor for opening animation handoff) */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/"
              data-tether-nav-logo="true"
              className="focus-visible:outline-2 focus-visible:outline-[#2457E6] rounded-md transition-opacity hover:opacity-90"
            >
              <TetherLogo size="md" />
            </Link>
          </div>

          {/* Centre: Primary Horizontal Navigation with fluid hover surface & active underline */}
          <nav
            aria-label="Main navigation"
            onMouseLeave={() => setHoveredNav(null)}
            className="hidden xl:flex items-center gap-1"
          >
            {navLinks.map((item) => {
              const active = item.match(location.pathname, location.search);
              const hovered = hoveredNav === item.label;
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  onMouseEnter={() => setHoveredNav(item.label)}
                  className={`relative px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 rounded-lg ${
                    active ? 'text-[#2457E6]' : 'text-[#64748B] hover:text-[#172B3A]'
                  }`}
                >
                  {hovered && (
                    <motion.span
                      layoutId="top-nav-hover-bg"
                      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                      className="absolute inset-0 rounded-lg bg-[#F7F7F2]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                  {active && (
                    <motion.span
                      layoutId="top-nav-active-underline"
                      transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                      className="absolute left-3 right-3 -bottom-[13px] h-[2.5px] bg-[#2457E6] rounded-full"
                    />
                  )}
                </Link>
              );
            })}

            {/* More Dropdown */}
            <div ref={moreRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                onMouseEnter={() => setHoveredNav('More')}
                aria-expanded={moreOpen}
                className={`relative inline-flex items-center gap-1 px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 rounded-lg cursor-pointer ${
                  isMoreActive || moreOpen
                    ? 'text-[#2457E6]'
                    : 'text-[#64748B] hover:text-[#172B3A]'
                }`}
              >
                {hoveredNav === 'More' && (
                  <motion.span
                    layoutId="top-nav-hover-bg"
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="absolute inset-0 rounded-lg bg-[#F7F7F2]"
                  />
                )}
                <span className="relative z-10">More</span>
                <ChevronDown
                  className={`relative z-10 w-4 h-4 transition-transform duration-200 ${
                    moreOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
                {isMoreActive && (
                  <motion.span
                    layoutId="top-nav-active-underline"
                    transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                    className="absolute left-3 right-3 -bottom-[13px] h-[2.5px] bg-[#2457E6] rounded-full"
                  />
                )}
              </button>

              <AnimatePresence>
                {moreOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                    style={{ originY: 0 }}
                    className="absolute right-0 mt-3 w-76 bg-white border border-[#E2E8F0] rounded-xl shadow-lg p-1.5 z-40"
                  >
                    {moreLinks.map((link, idx) => (
                      <motion.div
                        key={link.to}
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{
                          duration: 0.2,
                          delay: idx * 0.03,
                          ease: EASE_OUT_EXPO,
                        }}
                      >
                        <NavLink
                          to={link.to}
                          className={({ isActive }) =>
                            `block px-3 py-2.5 rounded-lg transition-colors ${
                              isActive
                                ? 'bg-[#E8ECFC]/70 text-[#2457E6]'
                                : 'text-[#172B3A] hover:bg-[#F7F7F2]'
                            }`
                          }
                        >
                          <div className="text-sm font-medium">{link.label}</div>
                          <div className="text-xs text-[#64748B] mt-0.5">{link.desc}</div>
                        </NavLink>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </nav>

          {/* Right: Search, Notifications, Profile & Emergency CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search emergency requests"
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                searchOpen
                  ? 'bg-[#E8ECFC] text-[#2457E6]'
                  : 'text-[#64748B] hover:text-[#172B3A] hover:bg-[#F7F7F2]'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <Link
              to="/notifications"
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative p-2 text-[#64748B] hover:text-[#172B3A] hover:bg-[#F7F7F2] rounded-lg transition-colors"
            >
              <Bell className="w-4 h-4" />
              <AnimatePresence>
                {unreadCount > 0 && (
                  <motion.span
                    key={unreadCount}
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.5, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                    className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#2457E6] text-white font-mono text-[10px] font-semibold flex items-center justify-center"
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </motion.span>
                )}
              </AnimatePresence>
            </Link>

            {canCreateEmergency && (
              <Link
                to="/emergency-requests/new"
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg shadow-xs hover:shadow-sm whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Emergency Request</span>
              </Link>
            )}

            {/* User & Organization Profile Menu */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-expanded={profileOpen}
                className="flex items-center gap-2.5 pl-2 pr-2.5 py-1.5 rounded-lg border border-[#E2E8F0] hover:border-[#CBD5E1] bg-white transition-colors cursor-pointer"
              >
                <span className="w-7 h-7 rounded-md bg-[#E8ECFC] text-[#2457E6] font-display text-xs font-bold flex items-center justify-center shrink-0">
                  {(user?.name || 'U').slice(0, 1).toUpperCase()}
                </span>
                <div className="hidden md:block text-left min-w-0 max-w-[140px]">
                  <div className="text-xs font-semibold text-[#172B3A] truncate">
                    {user?.name || 'Member'}
                  </div>
                  <div className="text-[11px] text-[#64748B] truncate">
                    {organization?.name || 'No organization'}
                  </div>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#64748B] hidden md:block transition-transform duration-200 ${
                    profileOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                    style={{ originY: 0 }}
                    className="absolute right-0 mt-2.5 w-64 bg-white border border-[#E2E8F0] rounded-xl shadow-lg p-2 z-40"
                  >
                    <div className="px-3 py-2 border-b border-[#E2E8F0]">
                      <div className="text-sm font-semibold text-[#172B3A] truncate">
                        {user?.name}
                      </div>
                      <div className="text-xs text-[#64748B] truncate">{user?.email}</div>
                      {organization && (
                        <div className="mt-1.5 text-[11px] text-[#64748B]">
                          {organization.name} ·{' '}
                          <span className="text-[#172B3A] font-medium">
                            {ORG_TYPE_LABELS[orgType] || orgType}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="py-1">
                      <Link
                        to="/organization"
                        className="flex items-center gap-2.5 px-3 py-2 text-sm text-[#172B3A] hover:bg-[#F7F7F2] rounded-lg transition-colors"
                      >
                        <Building2 className="w-4 h-4 text-[#64748B]" />
                        <span>Organization Profile</span>
                      </Link>
                      {isAdmin && (
                        <Link
                          to="/admin/organizations"
                          className="flex items-center gap-2.5 px-3 py-2 text-sm text-[#172B3A] hover:bg-[#F7F7F2] rounded-lg transition-colors"
                        >
                          <ShieldCheck className="w-4 h-4 text-[#2457E6]" />
                          <span>Admin Verification</span>
                        </Link>
                      )}
                      <Link
                        to="/system-status"
                        className="flex items-center gap-2.5 px-3 py-2 text-sm text-[#172B3A] hover:bg-[#F7F7F2] rounded-lg transition-colors"
                      >
                        <Activity className="w-4 h-4 text-[#64748B]" />
                        <span>System Status</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          replayIntro();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#172B3A] hover:bg-[#F7F7F2] rounded-lg transition-colors cursor-pointer"
                      >
                        <Play className="w-4 h-4 text-[#2457E6]" />
                        <span>Replay Introduction</span>
                      </button>
                    </div>

                    <div className="pt-1 border-t border-[#E2E8F0]">
                      <button
                        type="button"
                        onClick={() => {
                          logout();
                          navigate('/login');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#E76F51] hover:bg-[#E76F51]/8 rounded-lg transition-colors cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Mobile menu toggle */}
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="xl:hidden p-2 text-[#172B3A] hover:bg-[#F7F7F2] rounded-lg cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Inline Expandable Search Bar */}
        <AnimatePresence>
          {searchOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="overflow-hidden border-t border-[#E2E8F0] bg-[#F7F7F2]"
            >
              <form
                onSubmit={handleQuickSearchSubmit}
                className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center gap-3"
              >
                <Search className="w-4 h-4 text-[#64748B] shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search emergency requests by component, part number, or request ID…"
                  className="flex-1 bg-transparent text-sm text-[#172B3A] placeholder:text-[#64748B] outline-none"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg cursor-pointer"
                >
                  Search
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Mobile Expandable Navigation Drawer */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
              className="xl:hidden overflow-hidden border-t border-[#E2E8F0] bg-white"
            >
              <nav className="px-4 py-4 space-y-1">
                {navLinks.map((item) => (
                  <Link
                    key={item.label}
                    to={item.to}
                    className="block px-3 py-2.5 rounded-lg text-sm font-medium text-[#172B3A] hover:bg-[#F7F7F2]"
                  >
                    {item.label}
                  </Link>
                ))}
                <div className="pt-2 mt-2 border-t border-[#E2E8F0] space-y-1">
                  {moreLinks.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      className="block px-3 py-2 rounded-lg text-sm text-[#64748B] hover:text-[#172B3A] hover:bg-[#F7F7F2]"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
                {canCreateEmergency && (
                  <div className="pt-3">
                    <Link
                      to="/emergency-requests/new"
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] rounded-lg"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create Emergency Request</span>
                    </Link>
                  </div>
                )}
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Main Content Canvas */}
      <main className="relative z-0 flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10">
        {children}
      </main>

      {/* Minimal Consistent Brand Footer with Replay Intro control */}
      <footer className="border-t border-[#E2E8F0] bg-white mt-auto">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#64748B]">
          <div className="flex items-center gap-4">
            <TetherLogo size="sm" />
            <span className="hidden sm:inline text-[#E2E8F0]">|</span>
            <span className="hidden sm:inline">Industries never stand alone.</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={replayIntro}
              className="inline-flex items-center gap-1.5 text-[#64748B] hover:text-[#2457E6] transition-colors cursor-pointer"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              <span>Replay Intro</span>
            </button>
            <Link to="/organization" className="hover:text-[#172B3A] transition-colors">
              Organization
            </Link>
            <Link to="/system-status" className="hover:text-[#172B3A] transition-colors">
              System Status
            </Link>
            <Link to="/notifications" className="hover:text-[#172B3A] transition-colors">
              Notifications
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

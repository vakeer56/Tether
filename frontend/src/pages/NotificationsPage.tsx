import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import * as notificationApi from '../api/notificationApi';
import { formatApiError } from '../api/client';
import { formatRelativeTime } from '../constants/statuses';
import { EmptyState, ErrorBanner } from '../components/common/UiFeedback';
import { EASE_OUT_EXPO, StaggerContainer, StaggerItem } from '../components/motion/MotionPrimitives';

export default function NotificationsPage() {
  const prefersReduced = useReducedMotion();
  const [items, setItems] = useState<any[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await notificationApi.listNotifications({
        unreadOnly,
        page,
        limit: 12,
      });
      setItems(res.items || []);
      setTotalPages(Math.max(1, res.totalPages || 1));
      setUnreadCount(res.unreadCount ?? 0);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [unreadOnly, page]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    try {
      await notificationApi.markNotificationRead(id);
      setItems((prev) =>
        unreadOnly
          ? prev.filter((n) => (n._id || n.id) !== id)
          : prev.map((n) => ((n._id || n.id) === id ? { ...n, read: true, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      setError(formatApiError(err).message);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await notificationApi.markAllNotificationsRead();
      await loadNotifications();
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <StaggerContainer className="max-w-4xl space-y-7">
      <StaggerItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#64748B]">
            Operational Alerts &amp; Events
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
            Notifications
          </h1>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Real-time updates for reservation confirmations, emergency matches, and lending replenishment milestones.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={markingAll || unreadCount === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#172B3A] bg-white hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5 text-[#2457E6]" />
            <span>{markingAll ? 'Marking…' : 'Mark All Read'}</span>
          </button>
          <button
            type="button"
            onClick={loadNotifications}
            className="p-2 bg-white border border-[#E2E8F0] rounded-lg text-[#64748B] hover:text-[#172B3A] transition-colors cursor-pointer"
            title="Refresh notifications"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </StaggerItem>

      {/* Filter Switch with gliding active pill */}
      <StaggerItem className="flex items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-[#E2E8F0] rounded-lg p-1 gap-0.5">
          {[
            { key: false, label: 'All Notifications' },
            { key: true, label: `Unread Only (${unreadCount})` },
          ].map((opt) => {
            const active = unreadOnly === opt.key;
            return (
              <button
                key={String(opt.key)}
                type="button"
                onClick={() => {
                  setPage(1);
                  setUnreadOnly(opt.key);
                }}
                className={`relative px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-[#64748B] hover:text-[#172B3A]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="notif-filter-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-md bg-[#2457E6]"
                  />
                )}
                <span className="relative z-10">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </StaggerItem>

      {error && <ErrorBanner message={error} onRetry={loadNotifications} />}

      <AnimatePresence mode="wait">
        {loading ? (
          <motion.div
            key="notif-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]"
          >
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="p-5 space-y-2">
                <div className="h-4 w-64 rounded skeleton-shimmer" />
                <div className="h-3 w-96 rounded skeleton-shimmer" />
              </div>
            ))}
          </motion.div>
        ) : items.length === 0 ? (
          <motion.div
            key={`notif-empty-${String(unreadOnly)}`}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          >
            <EmptyState
              icon={<Bell className="w-5 h-5" />}
              title={unreadOnly ? 'All caught up' : 'No notifications yet'}
              description={
                unreadOnly
                  ? 'You have no unread alerts across your industrial recovery workflows.'
                  : 'Notifications will appear here when emergency matches, reservations, or lending agreements update.'
              }
            />
          </motion.div>
        ) : (
          <motion.div
            key={`notif-list-${String(unreadOnly)}-${page}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] overflow-hidden"
          >
            <AnimatePresence initial={false}>
              {items.map((n, idx) => {
                const id = n._id || n.id;
                const isRead = Boolean(n.read || n.isRead);
                return (
                  <motion.div
                    key={id}
                    layout={!prefersReduced}
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      prefersReduced
                        ? { opacity: 0 }
                        : { opacity: 0, x: 24, height: 0, paddingTop: 0, paddingBottom: 0 }
                    }
                    transition={{
                      duration: prefersReduced ? 0.14 : 0.28,
                      delay: prefersReduced ? 0 : Math.min(idx, 8) * 0.035,
                      ease: EASE_OUT_EXPO,
                    }}
                    className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-colors overflow-hidden ${
                      isRead ? 'bg-white' : 'bg-[#E8ECFC]/35'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {!isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#2457E6] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={`font-semibold uppercase tracking-wide ${
                            isRead ? 'text-[#64748B]' : 'text-[#2457E6]'
                          }`}
                        >
                          {isRead ? 'Read' : 'Unread'}
                        </span>
                        <span className="text-[#CBD5E1]">·</span>
                        <span className="text-[#64748B]">
                          {formatRelativeTime(n.createdAt || n.timestamp)}
                        </span>
                      </div>
                      <h2 className="mt-1 font-display text-sm font-semibold text-[#172B3A]">
                        {n.title || 'Network Notification'}
                      </h2>
                      <p className="mt-1 text-sm text-[#64748B] leading-relaxed">
                        {n.message || n.body}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#172B3A] bg-white hover:bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5 text-[#168A68]" />
                          Mark Read
                        </button>
                      )}
                      {n.link && (
                        <Link
                          to={n.link}
                          className="group inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#2457E6] hover:underline"
                        >
                          Open
                          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                        </Link>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#64748B]">
          <span>
            Page <span className="font-mono text-[#172B3A]">{page}</span> of{' '}
            <span className="font-mono text-[#172B3A]">{totalPages}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg disabled:opacity-45 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg disabled:opacity-45 cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </StaggerContainer>
  );
}

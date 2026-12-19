import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, CheckCheck, ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/notificationApi.js';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { EmptyState } from '../../components/ui/empty-state.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { PageSkeleton } from '../../components/ui/skeleton.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { formatDateTime, formatStatusLabel } from '../../lib/formatters.js';

export function NotificationsPage() {
  const { toast } = useToast();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchNotifications({
        page,
        limit: 20,
        unreadOnly: unreadOnly ? true : undefined,
      });
      setNotifications(res?.notifications || []);
      setUnreadCount(res?.unreadCount || 0);
      setPagination(res?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, unreadOnly]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id) => {
    try {
      await markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, read: true, readAt: new Date().toISOString() } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      window.dispatchEvent(new Event('tether:notifications-updated'));
    } catch (err) {
      toast({ variant: 'error', title: 'Update failed', description: err.message });
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      toast({ variant: 'success', title: 'All notifications marked as read' });
      window.dispatchEvent(new Event('tether:notifications-updated'));
      loadNotifications();
    } catch (err) {
      toast({ variant: 'error', title: 'Update failed', description: err.message });
    }
  };

  if (loading && notifications.length === 0) return <PageSkeleton />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Notifications</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Organization-scoped alerts for lending deadlines, overdue items, disputes, and recovery updates ({unreadCount} unread).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadNotifications}>
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {unreadCount > 0 && (
            <Button size="sm" onClick={handleMarkAllRead}>
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Mark All Read
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setUnreadOnly(false);
            setPage(1);
          }}
          className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
            !unreadOnly
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          All Notifications
        </button>
        <button
          type="button"
          onClick={() => {
            setUnreadOnly(true);
            setPage(1);
          }}
          className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
            unreadOnly
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Unread Only ({unreadCount})
        </button>
      </div>

      {error && (
        <ErrorBanner
          title="Unable to load notifications"
          message={error.message}
          onRetry={loadNotifications}
        />
      )}

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          description="Alerts for lending agreements, replacement deadlines, and disputes will appear here."
        />
      ) : (
        <div className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
          {notifications.map((n) => (
            <div
              key={n._id}
              className={`flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between ${
                n.read ? 'bg-white' : 'bg-amber-50/40'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      n.severity === 'critical'
                        ? 'danger'
                        : n.severity === 'warning'
                          ? 'warning'
                          : 'info'
                    }
                  >
                    {formatStatusLabel(n.type)}
                  </Badge>
                  {!n.read && <Badge variant="warning">Unread</Badge>}
                  {n.agreementCode && (
                    <Link
                      to={`/lending-agreements/${n.lendingAgreementId || n.agreementCode}`}
                      className="font-mono text-[11px] font-semibold text-amber-700 hover:underline"
                    >
                      {n.agreementCode}
                    </Link>
                  )}
                </div>
                <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                <p className="text-xs text-slate-600">{n.message}</p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-[11px] text-slate-500 whitespace-nowrap">
                  {formatDateTime(n.createdAt)}
                </span>
                {!n.read && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleMarkRead(n._id)}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Mark read
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

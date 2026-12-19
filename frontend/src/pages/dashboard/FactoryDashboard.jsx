import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  RotateCw,
  Siren,
} from 'lucide-react';
import {
  fetchDashboardSummary,
  fetchEmergencyRequests,
  fetchRecentActivity,
  fetchRecoveryMetrics,
} from '../../api/dashboardApi.js';
import { fetchNotifications } from '../../api/notificationApi.js';
import { apiClient } from '../../api/client.js';
import { ActivityTable } from '../../components/dashboard/ActivityTable.jsx';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.jsx';
import { EmptyState } from '../../components/ui/empty-state.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { PageSkeleton } from '../../components/ui/skeleton.jsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table.jsx';
import {
  formatHours,
  formatINR,
  formatRelativeTime,
  formatStatusLabel,
  getStatusVariant,
} from '../../lib/formatters.js';

export function FactoryDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summary, activities, recoveryMetrics, reqData, notifData] = await Promise.all([
        fetchDashboardSummary(),
        fetchRecentActivity({ limit: 10 }),
        fetchRecoveryMetrics(),
        fetchEmergencyRequests({ limit: 20, sortBy: 'urgency', sortOrder: 'desc' }),
        fetchNotifications({ page: 1, limit: 5 }),
      ]);

      const requests = reqData?.items || [];
      const activeRequests = requests.filter(
        (r) =>
          r.status !== 'cancelled' &&
          r.productionRestoration?.status !== 'restored'
      );

      // Compute real matching suppliers count for the highest-priority confirmed active request
      let matchingSupplierCount = null;
      let matchingRequestRef = null;
      const confirmedActive = activeRequests.find((r) => r.status === 'confirmed');
      if (confirmedActive) {
        try {
          const { data: supRes } = await apiClient.get(
            `/api/emergency-requests/${confirmedActive._id}/suppliers`,
            { params: { limit: 1 } }
          );
          matchingSupplierCount = supRes?.data?.pagination?.total ?? (supRes?.data?.suppliers?.length || 0);
          matchingRequestRef = confirmedActive.requestId;
        } catch {
          matchingSupplierCount = null;
        }
      }

      setData({
        summary,
        activities,
        recoveryMetrics,
        activeRequests,
        notifications: notifData?.notifications || [],
        unreadCount: notifData?.unreadCount ?? summary.notifications?.unreadNotifications ?? 0,
        matchingSupplierCount,
        matchingRequestRef,
      });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) return <PageSkeleton />;

  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Factory Operations Dashboard
        </h1>
        <ErrorBanner
          title="Unable to load dashboard data"
          message={error.message}
          onRetry={loadDashboard}
        />
      </div>
    );
  }

  const {
    summary,
    activities,
    recoveryMetrics,
    activeRequests,
    notifications,
    unreadCount,
    matchingSupplierCount,
    matchingRequestRef,
  } = data;

  const activeCount = summary.emergencyRequests.activeEmergencyRequests;
  const hasCritical = activeRequests.some((r) => r.urgency === 'critical');

  const totalElapsedHours = activeRequests.reduce(
    (sum, r) => sum + (typeof r.elapsedDowntimeHours === 'number' ? r.elapsedDowntimeHours : 0),
    0
  );

  const exposureValues = activeRequests
    .map((r) => r.estimatedDowntimeExposure)
    .filter((v) => typeof v === 'number');
  const totalDowntimeExposure =
    exposureValues.length > 0 ? exposureValues.reduce((sum, v) => sum + v, 0) : null;

  const emergencyActivities = activities.filter((a) => a.entityType !== 'notification');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Factory Operations Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Monitor active breakdowns, current downtime exposure, and recovery progress.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadDashboard}>
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          <Link to="/emergency-requests">
            <Button size="sm">
              <Siren className="h-3.5 w-3.5" aria-hidden="true" />
              Emergency Requests
            </Button>
          </Link>
        </div>
      </div>

      {/* Prominent Operational Downtime & Recovery Overview */}
      <section
        aria-label="Production downtime overview"
        className={`rounded-md border bg-white overflow-hidden ${
          hasCritical
            ? 'border-red-300'
            : activeCount > 0
              ? 'border-amber-300'
              : 'border-slate-200'
        }`}
      >
        <div
          className={`flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between border-b ${
            hasCritical
              ? 'bg-red-700 text-white border-red-800'
              : activeCount > 0
                ? 'bg-slate-900 text-white border-slate-800'
                : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {activeCount > 0 ? (
              <AlertOctagon
                className={`h-4 w-4 ${hasCritical ? 'text-red-100' : 'text-amber-400'}`}
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            )}
            <span className="text-xs font-semibold uppercase tracking-wider">
              {hasCritical
                ? 'Critical Breakdown Active — Immediate Recovery Required'
                : activeCount > 0
                  ? 'Active Production Breakdown(s) In Recovery'
                  : 'Production Line Status — No Active Breakdowns'}
            </span>
          </div>
          <span className="text-[11px] text-slate-200">
            Restored requests: {summary.emergencyRequests.restoredEmergencyRequests}
          </span>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-2 lg:grid-cols-4 lg:divide-y-0 lg:divide-x">
          <div className="p-5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Active Emergency Requests
            </p>
            <p className={`mt-1 text-3xl font-bold tracking-tight ${activeCount > 0 ? 'text-red-700' : 'text-slate-900'}`}>
              {activeCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {activeCount === 0 ? 'All reported lines operational' : 'Awaiting restoration confirmation'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Current Production Downtime
            </p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
              {activeCount > 0 ? formatHours(totalElapsedHours) : '0 min'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Cumulative elapsed across active requests
            </p>
          </div>

          <div className="p-5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Estimated Downtime Cost
            </p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
              {activeCount === 0
                ? formatINR(0)
                : totalDowntimeExposure !== null
                  ? formatINR(totalDowntimeExposure)
                  : 'Not set'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {totalDowntimeExposure !== null
                ? 'Based on hourly downtime cost & elapsed time'
                : 'No hourly downtime cost configured'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Available Matching Suppliers
            </p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
              {matchingSupplierCount !== null ? matchingSupplierCount : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {matchingRequestRef
                ? `For confirmed request ${matchingRequestRef}`
                : 'Confirm an active request to discover suppliers'}
            </p>
          </div>
        </div>
      </section>

      {/* Compact Secondary Operational Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-md border border-slate-200 bg-white px-5 py-3.5">
        <div>
          <span className="block text-[11px] text-slate-500">Pending Reservations</span>
          <span className="text-lg font-semibold text-slate-900">
            {summary.reservations.outgoingReservations}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Active Lending Agreements</span>
          <span className="text-lg font-semibold text-slate-900">
            {summary.lending.activeLendingAgreements}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Overdue Agreements</span>
          <span
            className={`text-lg font-semibold ${
              summary.lending.overdueAgreements > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {summary.lending.overdueAgreements}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Unread Notifications</span>
          <span className="text-lg font-semibold text-amber-700">{unreadCount}</span>
        </div>
      </div>

      {/* Active Emergency Requests Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Active Emergency Requests</h2>
          <Link
            to="/emergency-requests"
            className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:underline"
          >
            View all requests
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        {activeRequests.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No active emergency requests"
            description="Your facility has no open breakdown requests awaiting spare parts or production restoration."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Request ID</TableHead>
                <TableHead>Machine / Component</TableHead>
                <TableHead>Urgency</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Downtime</TableHead>
                <TableHead className="text-right">Est. Cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {activeRequests.slice(0, 6).map((req) => (
                <TableRow key={req._id}>
                  <TableCell className="font-mono text-xs font-medium whitespace-nowrap">
                    <Link
                      to={`/emergency-requests/${req._id}`}
                      className="text-amber-700 hover:underline font-semibold"
                    >
                      {req.requestId}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Link
                      to={`/emergency-requests/${req._id}`}
                      className="text-xs font-medium text-slate-900 hover:text-amber-700 block"
                    >
                      {req.componentName || 'Component pending identification'}
                    </Link>
                    <div className="text-[11px] text-slate-500 truncate max-w-xs">
                      {req.machineName || req.breakdownDescription}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(req.urgency)}>
                      {formatStatusLabel(req.urgency)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(req.status)}>
                      {formatStatusLabel(req.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-xs text-slate-700 whitespace-nowrap">
                    {formatHours(req.elapsedDowntimeHours)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-medium text-slate-900 whitespace-nowrap">
                    {req.estimatedDowntimeExposure != null
                      ? formatINR(req.estimatedDowntimeExposure)
                      : '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      {/* Lower Split: Recent Activity + Notifications & Recovery Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Recent Emergency Activity</h2>
          <ActivityTable
            activities={emergencyActivities.slice(0, 8)}
            emptyTitle="No emergency activity yet"
            emptyDescription="Recent breakdown updates, reservations, and lending milestones will appear here."
          />
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Recent Notifications</CardTitle>
                <CardDescription>{unreadCount} unread</CardDescription>
              </div>
              <Link to="/notifications" className="text-xs font-medium text-amber-700 hover:underline">
                View all
              </Link>
            </CardHeader>
            <CardContent className="p-0">
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center py-8 px-4 text-center">
                  <Bell className="h-5 w-5 text-slate-300" aria-hidden="true" />
                  <p className="mt-2 text-xs text-slate-500">No notifications yet.</p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {notifications.map((n) => (
                    <li
                      key={n._id}
                      className={`px-4 py-3 ${n.read ? 'bg-white' : 'bg-amber-50/40'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium text-slate-900 leading-snug">{n.title}</p>
                        <span className="text-[10px] text-slate-400 whitespace-nowrap">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-600 line-clamp-2">{n.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Recovery Performance
              </CardTitle>
              <CardDescription>Measured data separated from estimates</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Avg. measured recovery</span>
                <span className="font-semibold text-slate-900">
                  {formatHours(
                    recoveryMetrics?.measuredOperationalSummary?.averageMeasuredRecoveryHours
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Est. downtime avoided</span>
                <span className="font-semibold text-slate-900">
                  {formatHours(
                    recoveryMetrics?.estimatedEconomicSummary?.estimatedTotalDowntimeAvoidedHours
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Est. gross cost avoided</span>
                <span className="font-semibold text-emerald-800">
                  {formatINR(
                    recoveryMetrics?.estimatedEconomicSummary
                      ?.estimatedTotalGrossDowntimeCostAvoidedInr
                  )}
                </span>
              </div>
              {recoveryMetrics?.estimatedEconomicSummary?.disclaimer && (
                <p className="border-t border-slate-100 pt-2 text-[10px] text-slate-500 leading-relaxed">
                  {recoveryMetrics.estimatedEconomicSummary.disclaimer}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

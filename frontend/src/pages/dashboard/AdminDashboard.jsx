import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, RotateCw, ShieldCheck } from 'lucide-react';
import { fetchDashboardSummary, fetchRecentActivity } from '../../api/dashboardApi.js';
import { listOrganizations } from '../../api/organizationApi.js';
import { ActivityTable } from '../../components/dashboard/ActivityTable.jsx';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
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
import { ORGANIZATION_TYPE_LABELS, VERIFICATION_STATUS_META } from '../../lib/constants.js';

const TYPE_COLORS = {
  factory: 'bg-slate-900',
  dealer: 'bg-amber-600',
  warehouse: 'bg-sky-700',
  repair_shop: 'bg-emerald-700',
};

export function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summary, activities, organizations] = await Promise.all([
        fetchDashboardSummary(),
        fetchRecentActivity({ limit: 15 }),
        listOrganizations(),
      ]);

      setData({ summary, activities, organizations });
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
          Platform Administration Dashboard
        </h1>
        <ErrorBanner
          title="Unable to load platform dashboard"
          message={error.message}
          onRetry={loadDashboard}
        />
      </div>
    );
  }

  const { summary, activities, organizations } = data;
  const totalOrgs = organizations.length;
  const verifiedCount = organizations.filter((o) => o.verificationStatus === 'verified').length;
  const pendingCount = organizations.filter((o) => o.verificationStatus === 'pending').length;
  const rejectedCount = organizations.filter((o) => o.verificationStatus === 'rejected').length;

  const typeCounts = organizations.reduce((acc, org) => {
    acc[org.type] = (acc[org.type] || 0) + 1;
    return acc;
  }, {});

  const pendingOrgs = organizations.filter((o) => o.verificationStatus === 'pending');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Platform Administration Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Network-wide overview across organizations, inventory, requests, reservations, and lending.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadDashboard}>
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          <Link to="/admin/organizations">
            <Button size="sm">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Verification Queue
            </Button>
          </Link>
        </div>
      </div>

      {/* Prominent Platform Overview */}
      <section className="rounded-md border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-2 bg-slate-900 px-5 py-3 text-white sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider">
            Network Overview
          </span>
          <span className="text-xs text-slate-300">
            {pendingCount} pending verification · {verifiedCount} verified · {rejectedCount} rejected
          </span>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-3 lg:divide-y-0 lg:divide-x">
          <div className="p-5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Total Organizations
            </p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900">{totalOrgs}</p>
            <p className="mt-1 text-xs text-slate-500">
              {pendingCount > 0
                ? `${pendingCount} awaiting admin review`
                : 'All organizations reviewed'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Registered Users
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-400">
              Unavailable
            </p>
            <p className="mt-1 text-xs text-slate-500">
              No platform user-count API endpoint is exposed by the backend yet.
            </p>
          </div>

          <div className="p-5 space-y-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Organizations by Type
            </p>
            {totalOrgs > 0 ? (
              <>
                <div className="flex h-3 w-full overflow-hidden rounded bg-slate-100">
                  {Object.entries(typeCounts).map(([type, count]) => (
                    <div
                      key={type}
                      className={TYPE_COLORS[type] || 'bg-slate-400'}
                      style={{ width: `${(count / totalOrgs) * 100}%` }}
                      title={`${ORGANIZATION_TYPE_LABELS[type] || type}: ${count}`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                  {Object.entries(typeCounts).map(([type, count]) => (
                    <span key={type} className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-sm ${TYPE_COLORS[type] || 'bg-slate-400'}`}
                        aria-hidden="true"
                      />
                      {ORGANIZATION_TYPE_LABELS[type] || type}: <strong>{count}</strong>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500">No organizations registered yet.</p>
            )}
          </div>
        </div>
      </section>

      {/* Compact Platform Activity Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-md border border-slate-200 bg-white px-5 py-3.5">
        <div>
          <span className="block text-[11px] text-slate-500">Inventory Overview</span>
          <span className="text-lg font-semibold text-slate-900">
            {summary.inventory.totalInventoryItems}
          </span>
          <span className="block text-[11px] text-slate-500">
            {summary.inventory.totalStockUnits} total units ({summary.inventory.reservedInventoryUnits} reserved)
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Emergency Requests</span>
          <span className="text-lg font-semibold text-slate-900">
            {summary.emergencyRequests.activeEmergencyRequests}
            <span className="ml-1 text-xs font-normal text-slate-500">active</span>
          </span>
          <span className="block text-[11px] text-slate-500">
            {summary.emergencyRequests.restoredEmergencyRequests} restored
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Reservation Activity</span>
          <span className="text-lg font-semibold text-slate-900">
            {summary.reservations.incomingReservations}
            <span className="ml-1 text-xs font-normal text-slate-500">active</span>
          </span>
          <span className="block text-[11px] text-slate-500">
            {summary.reservations.pendingSupplierConfirmations} pending confirmation
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Lending Activity</span>
          <span className="text-lg font-semibold text-slate-900">
            {summary.lending.activeLendingAgreements}
            <span className="ml-1 text-xs font-normal text-slate-500">active</span>
          </span>
          <span className="block text-[11px] text-slate-500">
            {summary.lending.overdueAgreements} overdue · {summary.lending.completedAgreements} completed
          </span>
        </div>
      </div>

      {/* Lower Split: Pending Verification Table + Platform Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Pending Verification Queue
            </h2>
            <Link
              to="/admin/organizations"
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:underline"
            >
              Manage all
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>

          {pendingOrgs.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="Verification queue is clear"
              description="There are no organizations currently awaiting verification review."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Organization</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendingOrgs.slice(0, 6).map((org) => {
                  const meta = VERIFICATION_STATUS_META[org.verificationStatus] || {
                    label: org.verificationStatus,
                    variant: 'secondary',
                  };
                  return (
                    <TableRow key={org._id}>
                      <TableCell>
                        <div className="text-xs font-medium text-slate-900">{org.name}</div>
                        <div className="text-[11px] text-slate-500">{org.contact?.email}</div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {ORGANIZATION_TYPE_LABELS[org.type] || org.type}
                      </TableCell>
                      <TableCell>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Platform Activity</h2>
          <ActivityTable
            activities={activities.slice(0, 10)}
            emptyTitle="No platform activity yet"
            emptyDescription="Recent requests, reservations, lending agreements, and notifications will appear here."
          />
        </section>
      </div>
    </div>
  );
}

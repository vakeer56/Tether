import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardCheck, Handshake, Package, RotateCw } from 'lucide-react';
import {
  fetchDashboardSummary,
  fetchIncomingReservations,
  fetchLendingAgreements,
  fetchRecentActivity,
} from '../../api/dashboardApi.js';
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
import {
  formatDate,
  formatStatusLabel,
  getStatusVariant,
} from '../../lib/formatters.js';

export function SupplierDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summary, activities, incomingResData, agreementsData] = await Promise.all([
        fetchDashboardSummary(),
        fetchRecentActivity({ limit: 12 }),
        fetchIncomingReservations({ limit: 8 }),
        fetchLendingAgreements({ limit: 8 }),
      ]);

      setData({
        summary,
        activities,
        incomingReservations: incomingResData?.items || [],
        agreements: agreementsData?.items || [],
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
          Supplier Operations Dashboard
        </h1>
        <ErrorBanner
          title="Unable to load supplier dashboard"
          message={error.message}
          onRetry={loadDashboard}
        />
      </div>
    );
  }

  const { summary, activities, incomingReservations, agreements } = data;
  const inv = summary.inventory;
  const totalUnits = inv.totalStockUnits || 0;
  const availablePct = totalUnits > 0 ? Math.round((inv.availableInventoryUnits / totalUnits) * 100) : 0;
  const reservedPct = totalUnits > 0 ? Math.round((inv.reservedInventoryUnits / totalUnits) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Supplier Operations Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Track available spare parts, incoming emergency confirmations, and lending deadlines.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadDashboard}>
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          <Link to="/inventory">
            <Button size="sm">
              <Package className="h-3.5 w-3.5" aria-hidden="true" />
              Manage Inventory
            </Button>
          </Link>
        </div>
      </div>

      {/* Prominent Inventory Capacity Overview */}
      <section className="rounded-md border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-2 bg-slate-900 px-5 py-3 text-white sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider">
            Inventory Capacity Overview
          </span>
          <span className="text-xs text-slate-300">
            {inv.availableCatalogItems} of {inv.totalInventoryItems} catalog items available
          </span>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Available Units
              </p>
              <p className="mt-0.5 text-3xl font-bold tracking-tight text-slate-900">
                {inv.availableInventoryUnits}
                <span className="ml-1.5 text-sm font-normal text-slate-500">
                  / {inv.totalStockUnits} total units
                </span>
              </p>
            </div>
            <div className="flex items-center gap-6 text-xs">
              <div>
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />
                  Available ({availablePct}%)
                </span>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {inv.availableInventoryUnits} units
                </p>
              </div>
              <div>
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
                  Reserved ({reservedPct}%)
                </span>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {inv.reservedInventoryUnits} units
                </p>
              </div>
            </div>
          </div>

          <div
            className="flex h-3 w-full overflow-hidden rounded bg-slate-100"
            role="img"
            aria-label={`Inventory allocation: ${availablePct}% available, ${reservedPct}% reserved`}
          >
            {availablePct > 0 && (
              <div className="bg-emerald-600 h-full" style={{ width: `${availablePct}%` }} />
            )}
            {reservedPct > 0 && (
              <div className="bg-amber-500 h-full" style={{ width: `${reservedPct}%` }} />
            )}
          </div>
        </div>
      </section>

      {/* Compact Action Counters */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-md border border-slate-200 bg-white px-5 py-3.5">
        <div>
          <span className="block text-[11px] text-slate-500">Pending Confirmations</span>
          <span
            className={`text-lg font-semibold ${
              summary.reservations.pendingSupplierConfirmations > 0
                ? 'text-amber-700'
                : 'text-slate-900'
            }`}
          >
            {summary.reservations.pendingSupplierConfirmations}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Incoming Reservations</span>
          <span className="text-lg font-semibold text-slate-900">
            {summary.reservations.incomingReservations}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Active Lending Agreements</span>
          <span className="text-lg font-semibold text-slate-900">
            {summary.lending.activeLendingAgreements}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Pending Replacements</span>
          <span className="text-lg font-semibold text-slate-900">
            {summary.lending.pendingReplacements}
          </span>
        </div>
      </div>

      {/* Incoming Reservation Requests */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Incoming Reservation Requests</h2>
          <Link
            to="/reservations"
            className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:underline"
          >
            View all reservations
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        {incomingReservations.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No incoming reservation requests"
            description="When factories request spare parts from your inventory, physical verification and approval actions will appear here."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reservation</TableHead>
                <TableHead>Request</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {incomingReservations.slice(0, 6).map((res) => (
                <TableRow key={res._id}>
                  <TableCell className="font-mono text-xs font-medium whitespace-nowrap">
                    <Link
                      to={`/reservations/${res._id}`}
                      className="text-amber-700 hover:underline font-semibold"
                    >
                      {res.reservationCode}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-slate-600">
                    {res.requestCode || '—'}
                  </TableCell>
                  <TableCell className="text-right text-xs font-medium text-slate-900">
                    {res.requestedQuantity}
                  </TableCell>
                  <TableCell className="text-xs text-slate-600">
                    {formatStatusLabel(res.reservationType)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(res.status)}>
                      {formatStatusLabel(res.status)}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      {/* Lower Split: Lending Deadlines + Recent Inventory Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Active Lending &amp; Replacement Deadlines
            </h2>
            <Link
              to="/lending-agreements"
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:underline"
            >
              View all
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>

          {agreements.length === 0 ? (
            <EmptyState
              icon={Handshake}
              title="No lending agreements"
              description="Replacement-backed lending commitments and due dates will appear here."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Agreement</TableHead>
                  <TableHead>Component</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Deadline</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {agreements.slice(0, 6).map((ag) => (
                  <TableRow key={ag._id}>
                    <TableCell className="font-mono text-xs font-medium whitespace-nowrap">
                      <Link
                        to={`/lending-agreements/${ag._id}`}
                        className="text-amber-700 hover:underline font-semibold"
                      >
                        {ag.agreementCode}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs text-slate-700 max-w-[160px] truncate">
                      {ag.componentName || '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={ag.isOverdue ? 'danger' : getStatusVariant(ag.status)}>
                        {ag.isOverdue ? 'Overdue' : formatStatusLabel(ag.status)}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={`text-right text-xs whitespace-nowrap ${
                        ag.isOverdue ? 'font-semibold text-red-700' : 'text-slate-600'
                      }`}
                    >
                      {formatDate(ag.replacementDeadline)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Inventory &amp; Network Activity</h2>
          <ActivityTable
            activities={activities.slice(0, 8)}
            emptyTitle="No recent activity"
            emptyDescription="Stock updates, reservations, and lending actions will appear here."
          />
        </section>
      </div>
    </div>
  );
}

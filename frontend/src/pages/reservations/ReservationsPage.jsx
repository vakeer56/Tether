import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ClipboardCheck, Plus } from 'lucide-react';
import { listReservations } from '../../api/reservationApi.js';
import { CreateReservationDialog } from '../../components/reservations/CreateReservationDialog.jsx';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { EmptyState } from '../../components/ui/empty-state.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Select } from '../../components/ui/select.jsx';
import { TableSkeleton } from '../../components/ui/skeleton.jsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { formatDateTime, formatStatusLabel, getStatusVariant } from '../../lib/formatters.js';

const RESERVATION_STATUSES = ['pending', 'accepted', 'rejected', 'cancelled', 'expired', 'fulfilled'];

export function ReservationsPage() {
  const { toast } = useToast();
  const [scope, setScope] = useState('all');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);

  const loadReservations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listReservations(scope, {
        page,
        limit: 15,
        status: statusFilter || undefined,
      });
      setItems(res?.items || []);
      setPagination(res?.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [scope, page, statusFilter]);

  useEffect(() => {
    loadReservations();
  }, [loadReservations]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Reservations</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Track physical stock confirmations, atomic inventory holds, and reservation expirations.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New Reservation
        </Button>
      </div>

      {/* Scope Tabs + Status Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-3">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'all', label: 'All Reservations' },
            { id: 'incoming', label: 'Incoming (Supplier)' },
            { id: 'outgoing', label: 'Outgoing (Requester)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setScope(tab.id);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                scope === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Select
          aria-label="Filter reservations by status"
          className="w-44"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          {RESERVATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {formatStatusLabel(s)}
            </option>
          ))}
        </Select>
      </div>

      {error && (
        <ErrorBanner
          title="Unable to load reservations"
          message={error.message}
          onRetry={loadReservations}
        />
      )}

      {loading ? (
        <TableSkeleton rows={5} columns={6} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No reservations found"
          description="Create a reservation from a confirmed emergency request to hold spare-part stock."
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              New Reservation
            </Button>
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reservation</TableHead>
                <TableHead>Request</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead>Stock Verified</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Expires</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((res) => (
                <TableRow key={res._id}>
                  <TableCell className="whitespace-nowrap">
                    <Link
                      to={`/reservations/${res._id}`}
                      className="font-mono text-xs font-semibold text-amber-700 hover:underline"
                    >
                      {res.reservationCode}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-slate-600 whitespace-nowrap">
                    {res.requestCode || '—'}
                  </TableCell>
                  <TableCell className="text-xs text-slate-700 whitespace-nowrap">
                    {formatStatusLabel(res.reservationType)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-semibold text-slate-900">
                    {res.reservedQuantity ?? res.requestedQuantity}
                  </TableCell>
                  <TableCell className="text-xs">
                    {res.physicalStockConfirmation?.confirmed ? (
                      <Badge
                        variant={res.physicalStockConfirmation.discrepancyReported ? 'warning' : 'success'}
                      >
                        {res.physicalStockConfirmation.discrepancyReported
                          ? 'Discrepancy'
                          : 'Verified'}
                      </Badge>
                    ) : (
                      <span className="text-slate-400">Pending</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(res.status)}>
                      {formatStatusLabel(res.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-xs text-slate-500 whitespace-nowrap">
                    {res.expiresAt ? formatDateTime(res.expiresAt) : '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-600">
            <span>
              Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
              {pagination.total} total)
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
        </>
      )}

      <CreateReservationDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => {
          toast({
            variant: 'success',
            title: 'Reservation requested',
            description: `${created.reservationCode} is now pending supplier confirmation.`,
          });
          loadReservations();
        }}
      />
    </div>
  );
}

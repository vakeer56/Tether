import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Handshake } from 'lucide-react';
import { listLendingAgreements } from '../../api/lendingApi.js';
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
import { formatDate, formatStatusLabel, getStatusVariant } from '../../lib/formatters.js';

const LENDING_STATUSES = [
  'draft',
  'pending_acceptance',
  'active',
  'dispatched',
  'received',
  'replacement_pending',
  'replacement_dispatched',
  'replacement_received',
  'completed',
  'overdue',
  'disputed',
  'cancelled',
];

export function LendingAgreementsPage() {
  const [scope, setScope] = useState('all');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadAgreements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listLendingAgreements(scope, {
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
    loadAgreements();
  }, [loadAgreements]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Replacement-Backed Lending Agreements
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          Coordinate temporary emergency spare-part lending with tracked replacement commitments, risk assessments, and inventory safety.
        </p>
      </div>

      {/* Scope Tabs + Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'All Agreements' },
            { id: 'incoming', label: 'As Lender' },
            { id: 'outgoing', label: 'As Borrower' },
            { id: 'overdue', label: 'Overdue' },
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
          aria-label="Filter lending agreements by status"
          className="w-48"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          {LENDING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {formatStatusLabel(s)}
            </option>
          ))}
        </Select>
      </div>

      {error && (
        <ErrorBanner
          title="Unable to load lending agreements"
          message={error.message}
          onRetry={loadAgreements}
        />
      )}

      {loading ? (
        <TableSkeleton rows={5} columns={6} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Handshake}
          title="No lending agreements found"
          description="Lending agreements are created from accepted lending-candidate reservations."
          action={
            <Link to="/reservations">
              <Button variant="outline" size="sm">
                View Reservations
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Agreement</TableHead>
                <TableHead>Part Details</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead>Commitment</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Replacement Deadline</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((ag) => (
                <TableRow key={ag._id}>
                  <TableCell className="whitespace-nowrap">
                    <Link
                      to={`/lending-agreements/${ag._id}`}
                      className="font-mono text-xs font-semibold text-amber-700 hover:underline"
                    >
                      {ag.agreementCode}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <div className="text-xs font-medium text-slate-900">{ag.componentName}</div>
                    <div className="text-[11px] text-slate-500">
                      {[ag.manufacturer, ag.partNumber].filter(Boolean).join(' · ') || ag.category}
                    </div>
                  </TableCell>
                  <TableCell className="text-right text-xs font-semibold text-slate-900">
                    {ag.quantity} {ag.unit || 'pcs'}
                  </TableCell>
                  <TableCell className="text-xs text-slate-700">
                    {formatStatusLabel(ag.replacementTerms?.method || 'identical_new')}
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
    </div>
  );
}

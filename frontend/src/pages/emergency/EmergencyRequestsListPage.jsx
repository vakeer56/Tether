import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, ChevronLeft, ChevronRight, Plus, Search, Siren } from 'lucide-react';
import { listEmergencyRequests } from '../../api/emergencyRequestApi.js';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { EmptyState } from '../../components/ui/empty-state.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Input } from '../../components/ui/input.jsx';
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
import { useAuth } from '../../context/AuthContext.jsx';
import {
  EMERGENCY_REQUEST_STATUSES,
  INVENTORY_CATEGORIES,
  URGENCY_LEVELS,
} from '../../lib/constants.js';
import {
  formatHours,
  formatINR,
  formatStatusLabel,
  getStatusVariant,
} from '../../lib/formatters.js';

export function EmergencyRequestsListPage() {
  const { user, organization } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [requests, setRequests] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    status: '',
    urgency: '',
    category: '',
    page: 1,
    limit: 15,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInput.trim()
          ? prev
          : { ...prev, search: searchInput.trim(), page: 1 }
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadRequests = useCallback(async () => {
    if (!isAdmin && !organization) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await listEmergencyRequests(filters);
      setRequests(res.items || []);
      setPagination(res.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [filters, isAdmin, organization]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  if (!isAdmin && !organization) {
    return (
      <div className="py-10">
        <EmptyState
          icon={Building2}
          title="Register an organization first"
          description="Emergency breakdown requests are scoped to your organization."
          action={
            <Link to="/onboarding/organization">
              <Button size="sm">Register Organization</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const hasFilters = Boolean(filters.search || filters.status || filters.urgency || filters.category);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Emergency Requests
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Report production breakdowns, review AI-assisted part identification, and track recovery.
          </p>
        </div>
        <Link to="/emergency-requests/new">
          <Button size="sm">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Report Breakdown
          </Button>
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 rounded-md border border-slate-200 bg-white p-3 lg:flex-row lg:items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <Input
            placeholder="Search request ID, machine, component, or description..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-8"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter by status"
            className="w-40"
            value={filters.status}
            onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value, page: 1 }))}
          >
            <option value="">All statuses</option>
            {EMERGENCY_REQUEST_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatusLabel(s)}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by urgency"
            className="w-36"
            value={filters.urgency}
            onChange={(e) => setFilters((prev) => ({ ...prev, urgency: e.target.value, page: 1 }))}
          >
            <option value="">All urgency</option>
            {URGENCY_LEVELS.map((u) => (
              <option key={u.value} value={u.value}>
                {formatStatusLabel(u.value)}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by category"
            className="w-36"
            value={filters.category}
            onChange={(e) => setFilters((prev) => ({ ...prev, category: e.target.value, page: 1 }))}
          >
            <option value="">All categories</option>
            {INVENTORY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchInput('');
                setFilters({ search: '', status: '', urgency: '', category: '', page: 1, limit: 15 });
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {error && (
        <ErrorBanner
          title="Unable to load emergency requests"
          message={error.message}
          onRetry={loadRequests}
        />
      )}

      {loading ? (
        <TableSkeleton rows={5} columns={7} />
      ) : requests.length === 0 ? (
        <EmptyState
          icon={Siren}
          title={hasFilters ? 'No matching emergency requests' : 'No emergency requests reported'}
          description={
            hasFilters
              ? 'Try clearing or adjusting your filters.'
              : 'When a machine experiences a breakdown, report it here to identify the part and locate nearby inventory.'
          }
          action={
            <Link to="/emergency-requests/new">
              <Button size="sm">Report Breakdown</Button>
            </Link>
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Request ID</TableHead>
                <TableHead>Component / Machine</TableHead>
                <TableHead>Urgency</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>ID Source</TableHead>
                <TableHead className="text-right">Downtime</TableHead>
                <TableHead className="text-right">Est. Cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.map((req) => (
                <TableRow key={req._id}>
                  <TableCell className="whitespace-nowrap">
                    <Link
                      to={`/emergency-requests/${req._id}`}
                      className="font-mono text-xs font-semibold text-amber-700 hover:underline"
                    >
                      {req.requestId}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Link
                      to={`/emergency-requests/${req._id}`}
                      className="block text-xs font-medium text-slate-900 hover:text-amber-700"
                    >
                      {req.componentName || 'Pending identification'}
                    </Link>
                    <div className="text-[11px] text-slate-500 max-w-xs truncate">
                      {req.machineName || req.breakdownDescription}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(req.urgency)}>
                      {formatStatusLabel(req.urgency)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        req.productionRestoration?.status === 'restored'
                          ? 'success'
                          : getStatusVariant(req.status)
                      }
                    >
                      {req.productionRestoration?.status === 'restored'
                        ? 'Restored'
                        : formatStatusLabel(req.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                    {req.identificationSource === 'RULE_BASED' ? (
                      <Badge variant="warning">Fallback</Badge>
                    ) : req.identificationSource === 'AI_PROVIDER' ? (
                      <Badge variant="info">AI</Badge>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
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
                onClick={() => setFilters((prev) => ({ ...prev, page: prev.page - 1 }))}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setFilters((prev) => ({ ...prev, page: prev.page + 1 }))}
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

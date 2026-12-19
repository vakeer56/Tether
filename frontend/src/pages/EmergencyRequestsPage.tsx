import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import { listEmergencyRequests } from '../api/emergencyRequestApi';
import { formatApiError } from '../api/client';
import {
  EMERGENCY_STATUS_LABELS,
  URGENCY_LABELS,
  formatRelativeTime,
  getStatusTone,
  toneTextClass,
} from '../constants/statuses';
import { EmptyState, ErrorBanner, OrganizationSetupBanner } from '../components/common/UiFeedback';
import { useAuth } from '../context/AuthContext';
import {
  AnimatedTableRow,
  EASE_OUT_EXPO,
  StaggerContainer,
  StaggerItem,
} from '../components/motion/MotionPrimitives';

export function EmergencyRequestsPage() {
  const prefersReduced = useReducedMotion();
  const { user, organization, demoMode } = useAuth();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const hasOrganization = Boolean(organization?._id || organization?.id || user?.organizationId);
  const needsOnboarding = !demoMode && !isAdmin && !hasOrganization;
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [status, setStatus] = useState(searchParams.get('status') || 'all');
  const [urgency, setUrgency] = useState(searchParams.get('urgency') || 'all');
  const [page, setPage] = useState(Number(searchParams.get('page') || 1));

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<any[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    if (needsOnboarding) {
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await listEmergencyRequests({
        search: search.trim() || undefined,
        status: status !== 'all' ? status : undefined,
        urgency: urgency !== 'all' ? urgency : undefined,
        page,
        limit: 10,
      });
      setItems(res.items || []);
      setTotalPages(res.totalPages || 1);
      setTotal(res.total || 0);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [search, status, urgency, page, needsOnboarding]);

  useEffect(() => {
    load();
  }, [load]);

  const handleFilterChange = (nextStatus: string, nextUrgency: string) => {
    setStatus(nextStatus);
    setUrgency(nextUrgency);
    setPage(1);
    const next = new URLSearchParams();
    if (search.trim()) next.set('search', search.trim());
    if (nextStatus !== 'all') next.set('status', nextStatus);
    if (nextUrgency !== 'all') next.set('urgency', nextUrgency);
    setSearchParams(next, { replace: true });
  };

  return (
    <StaggerContainer className="space-y-6">
      {/* Header */}
      <StaggerItem className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#172B3A]">
            Emergency Requests
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Track component identification, compatibility matches, and production recovery status.
          </p>
        </div>

        <Link
          to="/emergency-requests/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New Emergency Request</span>
        </Link>
      </StaggerItem>

      {/* Filter & Search Bar */}
      <StaggerItem className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-wrap items-center gap-3 shadow-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by request ID, part number, component, or machinery…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] focus:bg-white focus:border-[#2457E6] rounded-lg text-[#172B3A] outline-none"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => handleFilterChange(e.target.value, urgency)}
          className="px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#172B3A] outline-none cursor-pointer"
        >
          <option value="all">All Statuses</option>
          <option value="submitted">Submitted</option>
          <option value="needs_clarification">Needs Clarification</option>
          <option value="confirmed">Specs Confirmed</option>
          <option value="matched">Matches Available</option>
          <option value="reserved">Reserved</option>
          <option value="restored">Production Restored</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          aria-label="Filter by urgency"
          value={urgency}
          onChange={(e) => handleFilterChange(status, e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#172B3A] outline-none cursor-pointer"
        >
          <option value="all">All Urgencies</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </StaggerItem>

      {needsOnboarding ? (
        <OrganizationSetupBanner />
      ) : (
        <>
          {error && <ErrorBanner message={error} onRetry={load} />}

          {/* Table / List */}
          <AnimatePresence mode="wait">
            {loading ? (
              <motion.div
                key="er-loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-3"
              >
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-14 rounded-lg skeleton-shimmer" />
                ))}
              </motion.div>
            ) : error ? null : items.length === 0 ? (
          <motion.div
            key="er-empty"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          >
            <EmptyState
              icon={<AlertTriangle className="w-5 h-5" />}
              title="No emergency requests found"
              description="Adjust your filters or submit a new emergency request to begin AI component identification and regional supplier matching."
              action={
                <Link
                  to="/emergency-requests/new"
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#2457E6] rounded-lg"
                >
                  Create Emergency Request
                </Link>
              }
            />
          </motion.div>
        ) : (
          <motion.div
            key={`er-table-${status}-${urgency}-${page}`}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
            className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-xs"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F7F7F2]/75 text-xs font-semibold text-[#64748B]">
                    <th className="py-3.5 px-5">Request</th>
                    <th className="py-3.5 px-4">Component & Machinery</th>
                    <th className="py-3.5 px-4">Urgency</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Updated</th>
                    <th className="py-3.5 px-5 text-right">Workflow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {items.map((req, idx) => {
                    const id = req._id || req.id;
                    const tone = getStatusTone(req.status);
                    return (
                      <AnimatedTableRow
                        key={id}
                        index={idx}
                        className="hover:bg-[#F7F7F2]/60 transition-colors"
                      >
                      <td className="py-4 px-5 align-top">
                        <Link
                          to={`/emergency-requests/${id}`}
                          className="font-mono text-xs font-semibold text-[#2457E6] hover:underline"
                        >
                          {req.requestNumber || id}
                        </Link>
                        <div className="mt-0.5 text-xs text-[#64748B]">
                          {req.organizationName || 'Organization'}
                        </div>
                      </td>
                      <td className="py-4 px-4 align-top max-w-md">
                        <Link
                          to={`/emergency-requests/${id}`}
                          className="font-semibold text-[#172B3A] hover:text-[#2457E6]"
                        >
                          {req.componentName}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                          <span className="font-mono text-[#172B3A]">{req.partNumber || 'Unidentified'}</span>
                          <span>·</span>
                          <span>Qty {req.quantity || 1}</span>
                          {req.machineryDetails && (
                            <>
                              <span>·</span>
                              <span className="truncate">{req.machineryDetails}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-4 align-top text-xs whitespace-nowrap">
                        <span
                          className={
                            req.urgency === 'critical'
                              ? 'font-semibold text-[#E76F51]'
                              : req.urgency === 'high'
                              ? 'font-medium text-[#172B3A]'
                              : 'text-[#64748B]'
                          }
                        >
                          {URGENCY_LABELS[req.urgency] || req.urgency}
                        </span>
                      </td>
                      <td className="py-4 px-4 align-top text-xs font-semibold whitespace-nowrap">
                        <span className={toneTextClass(tone)}>
                          {EMERGENCY_STATUS_LABELS[req.status] || req.status}
                        </span>
                      </td>
                      <td className="py-4 px-4 align-top font-mono text-xs text-[#64748B] whitespace-nowrap">
                        {formatRelativeTime(req.updatedAt || req.createdAt)}
                      </td>
                      <td className="py-4 px-5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 text-xs font-medium">
                          <Link
                            to={`/emergency-requests/${id}?tab=identify`}
                            className="text-[#64748B] hover:text-[#2457E6]"
                          >
                            AI ID
                          </Link>
                          <Link
                            to={`/emergency-requests/${id}?tab=suppliers`}
                            className="text-[#64748B] hover:text-[#2457E6]"
                          >
                            Suppliers
                          </Link>
                          <Link
                            to={`/emergency-requests/${id}`}
                            className="text-[#2457E6] hover:underline"
                          >
                            Open →
                          </Link>
                        </div>
                      </td>
                      </AnimatedTableRow>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="px-5 py-3.5 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-mono">
                Showing {items.length} of {total} requests
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg disabled:opacity-40 hover:bg-[#F7F7F2] cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <span className="font-mono text-[#172B3A]">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg disabled:opacity-40 hover:bg-[#F7F7F2] cursor-pointer"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
        </>
      )}
    </StaggerContainer>
  );
}

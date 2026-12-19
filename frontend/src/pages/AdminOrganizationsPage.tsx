import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import * as organizationApi from '../api/organizationApi';
import { formatApiError } from '../api/client';
import {
  getStatusTone,
  ORG_TYPE_LABELS,
  toneTextClass,
} from '../constants/statuses';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import LocationPickerMap from '../components/map/LocationPickerMap';
import { EmptyState, ErrorBanner } from '../components/common/UiFeedback';
import { EASE_OUT_EXPO, StaggerContainer, StaggerItem } from '../components/motion/MotionPrimitives';

export default function AdminOrganizationsPage() {
  const prefersReduced = useReducedMotion();
  const [orgs, setOrgs] = useState<any[]>([]);
  const [selected, setSelected] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [verificationFilter, setVerificationFilter] = useState('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await organizationApi.listOrganizations({
        search: search.trim() || undefined,
        type: typeFilter !== 'all' ? typeFilter : undefined,
        verificationStatus: verificationFilter !== 'all' ? verificationFilter : undefined,
      });
      const list = Array.isArray(data) ? data : [];
      setOrgs(list);
      setSelected((prev: any) => {
        if (!prev) return list[0] || null;
        return list.find((o) => (o._id || o.id) === (prev._id || prev.id)) || list[0] || null;
      });
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, verificationFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      loadOrganizations();
    }, 180);
    return () => window.clearTimeout(t);
  }, [loadOrganizations]);

  const handleSetVerification = async (orgId: string, verificationStatus: 'verified' | 'pending' | 'rejected') => {
    setUpdatingId(orgId);
    setError(null);
    try {
      const updated = await organizationApi.updateOrganization(orgId, { verificationStatus });
      setOrgs((prev) => prev.map((o) => ((o._id || o.id) === orgId ? { ...o, ...updated } : o)));
      setSelected((prev: any) =>
        prev && (prev._id || prev.id) === orgId ? { ...prev, ...updated } : prev
      );
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setUpdatingId(null);
    }
  };

  const selectedCoords: [number, number] | null =
    Array.isArray(selected?.location?.coordinates) && selected.location.coordinates.length === 2
      ? [Number(selected.location.coordinates[0]), Number(selected.location.coordinates[1])]
      : null;

  return (
    <StaggerContainer className="space-y-7">
      <StaggerItem className="border-b border-[#E2E8F0] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#2457E6]">
            Network Administration
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
            Organization Verification Workspace
          </h1>
          <p className="mt-1.5 text-sm text-[#64748B] max-w-2xl">
            Inspect industrial facilities, verify coordinates and contacts, and manage network trust status across factories, suppliers, and depots.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOrganizations}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#172B3A] bg-white hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Registry</span>
        </button>
      </StaggerItem>

      {/* Filters */}
      <StaggerItem className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search organization name or address…"
            className="w-full pl-10 pr-4 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by organization type"
            className="px-3 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
          >
            <option value="all">All Types</option>
            <option value="factory">Factories</option>
            <option value="supplier">Suppliers</option>
            <option value="warehouse">Warehouses</option>
            <option value="distributor">Distributors</option>
          </select>
          <select
            value={verificationFilter}
            onChange={(e) => setVerificationFilter(e.target.value)}
            aria-label="Filter by verification status"
            className="px-3 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
          >
            <option value="all">All Verification States</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending Review</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </StaggerItem>

      {error && <ErrorBanner message={error} onRetry={loadOrganizations} />}

      <AnimatePresence mode="wait">
        {loading ? (
          <motion.div
            key="admin-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <div className="lg:col-span-6 h-80 rounded-xl skeleton-shimmer" />
            <div className="lg:col-span-6 h-80 rounded-xl skeleton-shimmer" />
          </motion.div>
        ) : orgs.length === 0 ? (
          <motion.div
            key="admin-empty"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          >
            <EmptyState
              icon={<Building2 className="w-5 h-5" />}
              title="No organizations match these filters"
              description="Adjust your type or verification filter to view registered industrial members."
            />
          </motion.div>
        ) : (
          <motion.div
            key="admin-grid"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            {/* Organization Directory */}
            <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] overflow-hidden">
              {orgs.map((org, idx) => {
                const id = org._id || org.id;
                const isSelected = selected && (selected._id || selected.id) === id;
                const status = org.verificationStatus || 'pending';
                const tone = getStatusTone(status);
                return (
                  <motion.button
                    key={id}
                    type="button"
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: prefersReduced ? 0.12 : 0.26,
                      delay: prefersReduced ? 0 : Math.min(idx, 10) * 0.035,
                      ease: EASE_OUT_EXPO,
                    }}
                    onClick={() => setSelected(org)}
                    className={`relative w-full text-left p-5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#E8ECFC]/45' : 'hover:bg-[#F7F7F2]/60'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="admin-org-active-bar"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute left-0 top-0 bottom-0 w-1 bg-[#2457E6]"
                      />
                    )}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-display text-sm font-semibold text-[#172B3A]">
                          {org.name}
                        </div>
                        <div className="mt-1 text-xs text-[#64748B]">
                          {ORG_TYPE_LABELS[org.type || org.organizationType] || 'Industrial Member'}
                        </div>
                        <div className="mt-1 text-xs text-[#64748B] truncate">{org.address}</div>
                      </div>
                      <span className={`text-[11px] font-semibold uppercase tracking-wide shrink-0 ${toneTextClass(tone)}`}>
                        {status}
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </div>

            {/* Selected Inspection Panel */}
            <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-6 overflow-hidden">
              <AnimatePresence mode="wait">
                {selected ? (
                  <motion.div
                    key={selected._id || selected.id}
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: 14 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -10 }}
                    transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
                    className="space-y-5"
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
                      <div>
                        <div className="text-xs font-medium text-[#64748B]">
                          {ORG_TYPE_LABELS[selected.type || selected.organizationType] || 'Organization'}
                        </div>
                        <h2 className="mt-1 font-display text-xl font-bold text-[#172B3A]">
                          {selected.name}
                        </h2>
                      </div>
                      <AnimatePresence mode="wait">
                        <motion.span
                          key={selected.verificationStatus || 'pending'}
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 4 }}
                          transition={{ duration: 0.2 }}
                          className={`inline-flex items-center gap-1 text-xs font-semibold uppercase ${toneTextClass(
                            getStatusTone(selected.verificationStatus || 'pending')
                          )}`}
                        >
                          <ShieldCheck className="w-4 h-4" />
                          {selected.verificationStatus || 'pending'}
                        </motion.span>
                      </AnimatePresence>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <div className="text-[#64748B]">Industrial Address</div>
                        <div className="mt-1 text-[#172B3A] font-medium">{selected.address || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[#64748B]">Operations Contact</div>
                        <div className="mt-1 text-[#172B3A] font-medium">
                          {selected.contactPerson || '—'}
                        </div>
                        {selected.contactEmail && (
                          <div className="text-[#64748B]">{selected.contactEmail}</div>
                        )}
                        {selected.contactPhone && (
                          <div className="font-mono text-[#64748B]">{selected.contactPhone}</div>
                        )}
                      </div>
                    </div>

                    {selectedCoords && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[#172B3A]">
                          <MapPin className="w-3.5 h-3.5 text-[#2457E6]" />
                          <span>Registered Facility Location</span>
                        </div>
                        <LocationPickerMap
                          key={selected._id || selected.id}
                          coordinates={selectedCoords}
                          interactive={false}
                          heightClass="h-48"
                        />
                      </div>
                    )}

                    <div className="pt-4 border-t border-[#E2E8F0]">
                      <div className="text-xs font-medium text-[#172B3A] mb-3">
                        Update Verification Status
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          disabled={updatingId === (selected._id || selected.id)}
                          onClick={() => handleSetVerification(selected._id || selected.id, 'verified')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#168A68] hover:bg-[#127356] rounded-lg disabled:opacity-55 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve &amp; Verify
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === (selected._id || selected.id)}
                          onClick={() => handleSetVerification(selected._id || selected.id, 'pending')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#172B3A] bg-[#F7F7F2] hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg disabled:opacity-55 transition-colors cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          Mark Pending
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === (selected._id || selected.id)}
                          onClick={() => handleSetVerification(selected._id || selected.id, 'rejected')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#E76F51] bg-white hover:bg-[#E76F51]/10 border border-[#E76F51]/40 rounded-lg disabled:opacity-55 transition-colors cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <p className="text-sm text-[#64748B]">Select an organization to inspect its details.</p>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </StaggerContainer>
  );
}

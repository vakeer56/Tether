import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Compass,
  Package,
  Repeat2,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  getDashboardSummary,
  getRecentActivity,
  getRecoveryMetrics,
} from '../api/dashboardApi';
import { listEmergencyRequests } from '../api/emergencyRequestApi';
import { listIncomingReservations } from '../api/reservationApi';
import { listLendingAgreements } from '../api/lendingApi';
import { listOrganizations } from '../api/organizationApi';
import { formatApiError } from '../api/client';
import {
  EMERGENCY_STATUS_LABELS,
  LENDING_STATUS_LABELS,
  RESERVATION_STATUS_LABELS,
  formatRelativeTime,
  getStatusTone,
  toneTextClass,
} from '../constants/statuses';
import { LivingIndustrialCampus } from '../components/dashboard/LivingIndustrialCampus';
import { EmptyState, ErrorBanner, OrganizationSetupBanner } from '../components/common/UiFeedback';
import {
  EASE_OUT_EXPO,
  ScrollReveal,
  StaggerContainer,
  StaggerItem,
} from '../components/motion/MotionPrimitives';

function AnimatedNumber({ value }: { value: number | undefined | null }) {
  const [display, setDisplay] = useState<number>(typeof value === 'number' ? value : 0);

  useEffect(() => {
    if (typeof value !== 'number') return;
    let frame = 0;
    const start = performance.now();
    const from = 0;
    const duration = 520;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  if (typeof value !== 'number') return <span>—</span>;
  return <span className="tabular">{display}</span>;
}

export function DashboardPage() {
  const { user, organization, demoMode, demoPersona } = useAuth();

  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const hasOrganization = Boolean(organization?._id || organization?.id || user?.organizationId);
  const needsOnboarding = !demoMode && !isAdmin && !hasOrganization;
  const orgType = String(organization?.type || organization?.organizationType || 'factory').toLowerCase();
  const isSupplierOrWarehouse =
    !isAdmin &&
    (orgType === 'dealer' ||
      orgType === 'warehouse' ||
      orgType === 'repair_shop' ||
      orgType === 'supplier' ||
      orgType === 'distributor');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [activity, setActivity] = useState<any[]>([]);
  const [recovery, setRecovery] = useState<any>(null);
  const [requests, setRequests] = useState<any[]>([]);
  const [incomingReservations, setIncomingReservations] = useState<any[]>([]);
  const [lendingList, setLendingList] = useState<any[]>([]);
  const [organizations, setOrganizations] = useState<any[]>([]);

  const loadDashboard = useCallback(async () => {
    if (needsOnboarding) {
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    const orgId = organization?._id || organization?.id || user?.organizationId;
    const params = orgId ? { organizationId: orgId } : undefined;

    try {
      const [sumRes, actRes, recRes, reqRes, resvRes, lendRes] = await Promise.allSettled([
        getDashboardSummary(params),
        getRecentActivity({ ...params, limit: 7 }),
        getRecoveryMetrics(params),
        listEmergencyRequests({ limit: 5 }),
        listIncomingReservations(),
        listLendingAgreements(),
      ]);

      const allFailed = [sumRes, actRes, recRes, reqRes].every((r) => r.status === 'rejected');
      if (allFailed && sumRes.status === 'rejected') {
        setError(formatApiError(sumRes.reason).message);
      }

      if (sumRes.status === 'fulfilled') setSummary(sumRes.value);
      if (actRes.status === 'fulfilled') setActivity(Array.isArray(actRes.value) ? actRes.value : []);
      if (recRes.status === 'fulfilled') setRecovery(recRes.value);
      if (reqRes.status === 'fulfilled') setRequests(reqRes.value?.items || []);
      if (resvRes.status === 'fulfilled') {
        setIncomingReservations(Array.isArray(resvRes.value) ? resvRes.value : []);
      }
      if (lendRes.status === 'fulfilled') {
        setLendingList(Array.isArray(lendRes.value) ? lendRes.value : []);
      }

      if (isAdmin) {
        try {
          const orgs = await listOrganizations();
          setOrganizations(orgs);
        } catch {
          setOrganizations([]);
        }
      }
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [organization, user, isAdmin, needsOnboarding]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, demoMode, demoPersona]);

  const firstActiveReqId = requests[0]?._id || requests[0]?.id;
  const exploreSuppliersLink = firstActiveReqId
    ? `/supplier-network?requestId=${firstActiveReqId}`
    : '/supplier-network';

  const metricCards = isAdmin
    ? [
        {
          label: 'Network Organizations',
          value: summary?.totalOrganizations ?? organizations.length,
          context: 'Registered industrial facilities',
        },
        {
          label: 'Verified Facilities',
          value: summary?.verifiedOrganizations,
          context: 'Cleared for mutual-aid lending',
          tone: 'green' as const,
        },
        {
          label: 'Pending Verification',
          value: summary?.pendingVerificationOrganizations,
          context: 'Awaiting administrative review',
          tone: 'cobalt' as const,
        },
        {
          label: 'Active Emergency Cases',
          value: summary?.activeEmergencyRequests,
          context: 'Open breakdown requests network-wide',
        },
      ]
    : isSupplierOrWarehouse
    ? [
        {
          label: 'Incoming Reservations',
          value: incomingReservations.filter(
            (r) => r.status !== 'fulfilled' && r.status !== 'cancelled'
          ).length,
          context: 'Awaiting confirmation or dispatch',
          tone: 'cobalt' as const,
        },
        {
          label: 'Lendable Surplus Units',
          value: summary?.lendableInventoryUnits,
          context: 'Units safely above minimum buffer',
          tone: 'green' as const,
        },
        {
          label: 'Active Lending Agreements',
          value: summary?.activeLendingAgreements,
          context: 'Components currently out on loan',
        },
        {
          label: 'Overdue Replacements',
          value: summary?.overdueLendingAgreements,
          context: 'Agreements past due window',
          tone: (summary?.overdueLendingAgreements || 0) > 0 ? ('coral' as const) : undefined,
        },
      ]
    : [
        {
          label: 'Active Emergency Requests',
          value: summary?.activeEmergencyRequests,
          context: 'Open production breakdown incidents',
          tone: (summary?.activeEmergencyRequests || 0) > 0 ? ('coral' as const) : undefined,
        },
        {
          label: 'Pending Identification',
          value: summary?.pendingIdentification,
          context: 'Awaiting AI or engineer clarification',
          tone: 'cobalt' as const,
        },
        {
          label: 'Open Reservations',
          value: summary?.openReservations,
          context: 'Verified holds at partner facilities',
        },
        {
          label: 'Restored Incidents',
          value: recovery?.restoredIncidents,
          context: 'Completed production recoveries',
          tone: 'green' as const,
        },
      ];

  return (
    <StaggerContainer stagger={0.07} delayChildren={0.04} className="space-y-6">
      {/* SIGNATURE HERO: Slightly more compact height so operational metrics stay clearly visible */}
      <StaggerItem y={16}>
        <section className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-5">
          <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-5 shadow-xs">
            <div>
              <div className="text-xs font-medium text-[#2457E6]">
                {isAdmin
                  ? 'Network Administration Overview'
                  : isSupplierOrWarehouse
                  ? 'Supplier & Warehouse Fulfilment Hub'
                  : organization?.name || 'Factory Operations Hub'}
              </div>

              <h1 className="mt-2.5 font-display text-2xl sm:text-[2.15rem] font-bold leading-[1.12] text-[#172B3A] [text-wrap:balance]">
                Industries never stand alone.
              </h1>

              <p className="mt-2.5 text-sm sm:text-base font-medium text-[#64748B]">
                Connecting resources. Restoring production.
              </p>

              <p className="mt-2.5 text-sm text-[#64748B] leading-relaxed">
                {isSupplierOrWarehouse
                  ? 'Confirm emergency spare availability, protect your minimum safety stock, and coordinate replacement-backed lending with neighboring plants.'
                  : isAdmin
                  ? 'Oversee organization verification, network readiness, and cross-facility mutual-aid continuity across the industrial corridor.'
                  : 'Identify failed machinery components, discover verified compatible spares nearby, and coordinate rapid lending before downtime compounds.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {isSupplierOrWarehouse ? (
                <>
                  <Link
                    to="/reservations"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg shadow-xs hover:shadow-sm whitespace-nowrap"
                  >
                    <span>Review Incoming Reservations</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/inventory"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#172B3A] bg-[#F7F7F2] hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg whitespace-nowrap"
                  >
                    <Package className="w-4 h-4 text-[#64748B]" />
                    <span>Manage Inventory</span>
                  </Link>
                </>
              ) : isAdmin ? (
                <>
                  <Link
                    to="/admin/organizations"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg shadow-xs hover:shadow-sm whitespace-nowrap"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Manage Organizations</span>
                  </Link>
                  <Link
                    to="/system-status"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#172B3A] bg-[#F7F7F2] hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg whitespace-nowrap"
                  >
                    <span>System Readiness</span>
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    to="/emergency-requests/new"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg shadow-xs hover:shadow-sm whitespace-nowrap"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    <span>Create emergency request</span>
                  </Link>
                  <Link
                    to={exploreSuppliersLink}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#172B3A] bg-[#F7F7F2] hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg whitespace-nowrap"
                  >
                    <Compass className="w-4 h-4 text-[#64748B]" />
                    <span>Explore supplier network</span>
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 flex">
            <LivingIndustrialCampus />
          </div>
        </section>
      </StaggerItem>

      {needsOnboarding ? (
        <StaggerItem>
          <OrganizationSetupBanner />
        </StaggerItem>
      ) : error ? (
        <StaggerItem>
          <ErrorBanner
            title="Unable to load dashboard metrics"
            message={error}
            onRetry={loadDashboard}
          />
        </StaggerItem>
      ) : null}

      {/* COMPACT OPERATIONAL METRICS STRIP — visible right below hero */}
      <StaggerItem y={14}>
        <section aria-label="Operational summary metrics">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0] shadow-xs overflow-hidden">
            {metricCards.map((m, idx) => (
              <div
                key={m.label}
                className="p-5 sm:px-6 transition-colors hover:bg-[#F7F7F2]/50"
              >
                <div className="text-xs font-medium text-[#64748B]">{m.label}</div>
                <AnimatePresence mode="wait">
                  {loading ? (
                    <motion.div
                      key="skel"
                      initial={{ opacity: 0.4 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      className="mt-3 space-y-2"
                    >
                      <div className="h-8 w-16 rounded skeleton-shimmer" />
                      <div className="h-3.5 w-36 rounded skeleton-shimmer" />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="val"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.3,
                        delay: idx * 0.05,
                        ease: EASE_OUT_EXPO,
                      }}
                    >
                      <div
                        className={`mt-2 font-mono text-3xl font-semibold tracking-tight ${
                          m.tone ? toneTextClass(m.tone) : 'text-[#172B3A]'
                        }`}
                      >
                        <AnimatedNumber value={m.value} />
                      </div>
                      <div className="mt-1.5 text-xs text-[#64748B]">{m.context}</div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}
          </div>
        </section>
      </StaggerItem>

      {/* ASYMMETRIC MAIN OPERATIONAL BAND (7/5 Split) */}
      <ScrollReveal>
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Primary Operational Queue (7 cols) */}
          <div className="xl:col-span-7 space-y-6">
            {isSupplierOrWarehouse ? (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#172B3A]">
                      Incoming Emergency Reservations
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Pending stock confirmations and fulfilment holds
                    </p>
                  </div>
                  <Link
                    to="/reservations"
                    className="text-xs font-medium text-[#2457E6] hover:underline inline-flex items-center gap-1"
                  >
                    <span>All reservations</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {loading ? (
                  <div className="p-6 space-y-3">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-14 rounded-lg skeleton-shimmer" />
                    ))}
                  </div>
                ) : incomingReservations.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No incoming reservations"
                      description="When a nearby factory reserves spare stock from your facility, it will appear here for physical stock confirmation."
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {incomingReservations.map((resv, idx) => {
                      const tone = getStatusTone(resv.status);
                      return (
                        <motion.div
                          key={resv._id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.28,
                            delay: Math.min(idx, 6) * 0.04,
                            ease: EASE_OUT_EXPO,
                          }}
                        >
                          <Link
                            to={`/reservations/${resv._id}`}
                            className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-[#F7F7F2]/80 transition-colors group"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-mono font-semibold text-[#2457E6]">
                                  {resv.reservationNumber || resv._id}
                                </span>
                                <span className="text-[#CBD5E1]">·</span>
                                <span className="font-mono text-[#64748B]">{resv.partNumber}</span>
                                <span className="text-[#CBD5E1]">·</span>
                                <span className="text-[#64748B]">Qty {resv.requestedQuantity}</span>
                              </div>
                              <div className="mt-1 text-sm font-semibold text-[#172B3A] group-hover:text-[#2457E6] transition-colors truncate">
                                {resv.componentName}
                              </div>
                              <div className="mt-0.5 text-xs text-[#64748B]">
                                Requested by {resv.requestingOrganizationName}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className={`text-xs font-semibold ${toneTextClass(tone)}`}>
                                {RESERVATION_STATUS_LABELS[resv.status] || resv.status}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                                {formatRelativeTime(resv.updatedAt || resv.createdAt)}
                              </div>
                            </div>
                          </Link>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : isAdmin ? (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#172B3A]">
                      Organization Verification Overview
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Registered factories, suppliers, and regional warehouses
                    </p>
                  </div>
                  <Link
                    to="/admin/organizations"
                    className="text-xs font-medium text-[#2457E6] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open verification console</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
                <div className="divide-y divide-[#E2E8F0]">
                  {organizations.length === 0 ? (
                    <div className="p-6 text-sm text-[#64748B]">No organizations returned yet.</div>
                  ) : (
                    organizations.map((org, idx) => {
                      const tone = getStatusTone(org.verificationStatus);
                      return (
                        <motion.div
                          key={org._id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.28,
                            delay: Math.min(idx, 6) * 0.04,
                            ease: EASE_OUT_EXPO,
                          }}
                          className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-[#F7F7F2]/70 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#172B3A] truncate">
                              {org.name}
                            </div>
                            <div className="mt-0.5 text-xs text-[#64748B] truncate">
                              {org.address}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className={`text-xs font-semibold capitalize ${toneTextClass(tone)}`}>
                              {org.verificationStatus || 'pending'}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#64748B] capitalize">
                              {org.type || org.organizationType}
                            </div>
                          </div>
                        </motion.div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#172B3A]">
                      Active Emergency Requests
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Component identification, supplier matches, and recovery status
                    </p>
                  </div>
                  <Link
                    to="/emergency-requests"
                    className="text-xs font-medium text-[#2457E6] hover:underline inline-flex items-center gap-1"
                  >
                    <span>View all</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {loading ? (
                  <div className="p-6 space-y-3">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-16 rounded-lg skeleton-shimmer" />
                    ))}
                  </div>
                ) : requests.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={<AlertTriangle className="w-5 h-5" />}
                      title="No emergency requests yet"
                      description="Create an emergency request when machinery fails to run AI component identification and discover verified nearby spares."
                      action={
                        <Link
                          to="/emergency-requests/new"
                          className="px-4 py-2 text-sm font-semibold text-white bg-[#2457E6] rounded-lg"
                        >
                          Create Emergency Request
                        </Link>
                      }
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {requests.map((req, idx) => {
                      const statusTone = getStatusTone(req.status);
                      const isCritical = req.urgency === 'critical';
                      return (
                        <motion.div
                          key={req._id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.28,
                            delay: Math.min(idx, 6) * 0.04,
                            ease: EASE_OUT_EXPO,
                          }}
                        >
                          <Link
                            to={`/emergency-requests/${req._id}`}
                            className="flex items-start sm:items-center justify-between gap-4 px-6 py-4 hover:bg-[#F7F7F2]/80 transition-colors group"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                <span className="font-mono font-semibold text-[#2457E6]">
                                  {req.requestNumber || req._id}
                                </span>
                                <span className="text-[#CBD5E1]">·</span>
                                <span className="font-mono text-[#172B3A]">{req.partNumber}</span>
                                <span className="text-[#CBD5E1]">·</span>
                                <span
                                  className={
                                    isCritical ? 'font-semibold text-[#E76F51]' : 'text-[#64748B]'
                                  }
                                >
                                  {isCritical ? 'Critical' : req.urgency}
                                </span>
                              </div>
                              <div className="mt-1 text-sm font-semibold text-[#172B3A] group-hover:text-[#2457E6] transition-colors truncate">
                                {req.componentName}
                              </div>
                              <div className="mt-0.5 text-xs text-[#64748B] truncate">
                                {req.machineryDetails}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className={`text-xs font-semibold ${toneTextClass(statusTone)}`}>
                                {EMERGENCY_STATUS_LABELS[req.status] || req.status}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                                {formatRelativeTime(req.updatedAt || req.createdAt)}
                              </div>
                            </div>
                          </Link>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Replacement-Backed Lending & Recovery Summary */}
            <ScrollReveal delay={0.05}>
              <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Repeat2 className="w-4 h-4 text-[#2457E6]" />
                    <h2 className="font-display text-base font-bold text-[#172B3A]">
                      Replacement-Backed Lending &amp; Replenishment
                    </h2>
                  </div>
                  <Link
                    to="/lending-agreements"
                    className="text-xs font-medium text-[#2457E6] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Manage agreements</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {loading ? (
                  <div className="p-6 space-y-3">
                    <div className="h-14 rounded-lg skeleton-shimmer" />
                    <div className="h-14 rounded-lg skeleton-shimmer" />
                  </div>
                ) : lendingList.length === 0 ? (
                  <div className="p-6 text-sm text-[#64748B]">
                    No active lending agreements recorded for this organization.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {lendingList.slice(0, 3).map((item) => {
                      const tone = getStatusTone(item.status);
                      return (
                        <Link
                          key={item._id}
                          to={`/lending-agreements/${item._id}`}
                          className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-[#F7F7F2]/80 transition-colors group"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-[#172B3A]">
                                {item.agreementNumber || item._id}
                              </span>
                              <span className="text-[#CBD5E1]">·</span>
                              <span className="font-mono text-[#64748B]">{item.partNumber}</span>
                            </div>
                            <div className="mt-1 text-sm font-medium text-[#172B3A] group-hover:text-[#2457E6] transition-colors truncate">
                              {item.componentName}
                            </div>
                            <div className="mt-0.5 text-xs text-[#64748B] truncate">
                              {item.lenderOrganizationName} → {item.borrowerOrganizationName}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className={`text-xs font-semibold ${toneTextClass(tone)}`}>
                              {LENDING_STATUS_LABELS[item.status] || item.status}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                              Qty {item.quantity}
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </ScrollReveal>
          </div>

          {/* Right Column: Recent Activity & Organization Identity (5 cols) */}
          <div className="xl:col-span-5 space-y-6">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
              <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-bold text-[#172B3A]">
                    Recent Network Activity
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Latest identification, reservation, and recovery events
                  </p>
                </div>
                <Link
                  to="/notifications"
                  className="text-xs font-medium text-[#2457E6] hover:underline"
                >
                  Alerts
                </Link>
              </div>

              {loading ? (
                <div className="p-6 space-y-3">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-12 rounded skeleton-shimmer" />
                  ))}
                </div>
              ) : activity.length === 0 ? (
                <div className="p-6 text-sm text-[#64748B]">
                  No recent activity returned by the backend service.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {activity.map((ev, idx) => (
                    <motion.div
                      key={ev.id || idx}
                      initial={{ opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: Math.min(idx, 6) * 0.04,
                        ease: EASE_OUT_EXPO,
                      }}
                      className="px-6 py-3.5 hover:bg-[#F7F7F2]/50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#172B3A]">{ev.title}</span>
                        <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                          {formatRelativeTime(ev.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#64748B] leading-relaxed">{ev.description}</p>
                      {ev.link && (
                        <Link
                          to={ev.link}
                          className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] text-[#2457E6] hover:underline"
                        >
                          <span>{ev.reference || 'Inspect record'}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </Link>
                      )}
                    </motion.div>
                  ))}
                </div>
              )}
            </div>

            <ScrollReveal delay={0.08}>
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-[#E8ECFC] text-[#2457E6] flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-[#172B3A]">
                        {organization?.name || 'Complete Organization Setup'}
                      </h3>
                      <div className="text-xs text-[#64748B]">
                        {organization?.verificationStatus === 'verified' ? (
                          <span className="inline-flex items-center gap-1 text-[#168A68] font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verified Network Partner
                          </span>
                        ) : (
                          <span>
                            Verification status: {organization?.verificationStatus || 'Unassigned'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {organization?.address && (
                  <p className="mt-3 text-xs text-[#64748B] leading-relaxed">
                    {organization.address}
                  </p>
                )}

                <div className="mt-4 pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <Link
                    to={organization ? '/organization' : '/onboarding/organization'}
                    className="font-medium text-[#2457E6] hover:underline"
                  >
                    {organization ? 'View organization profile' : 'Register your facility'}
                  </Link>
                  <Link to="/system-status" className="text-[#64748B] hover:text-[#172B3A]">
                    Check system readiness →
                  </Link>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </ScrollReveal>
    </StaggerContainer>
  );
}

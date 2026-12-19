import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  Compass,
  FileText,
  ScanSearch,
  XCircle,
} from 'lucide-react';
import {
  cancelEmergencyRequest,
  getEmergencyRequest,
  getEmergencyRequestTimeline,
  restoreProduction,
} from '../api/emergencyRequestApi';
import { formatApiError } from '../api/client';
import {
  EMERGENCY_STATUS_LABELS,
  URGENCY_LABELS,
  formatDateTime,
  getStatusTone,
  toneTextClass,
} from '../constants/statuses';
import { AiIdentificationPanel } from '../components/AiIdentificationPanel';
import { SupplierDiscoveryPanel } from '../components/SupplierDiscoveryPanel';
import { ConfirmDialog, ErrorBanner } from '../components/common/UiFeedback';
import { EASE_OUT_EXPO } from '../components/motion/MotionPrimitives';

type DetailTab = 'overview' | 'identify' | 'suppliers';

const TAB_ORDER: DetailTab[] = ['overview', 'identify', 'suppliers'];

export function EmergencyRequestDetailPage() {
  const { id = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as DetailTab) || 'overview';

  const [activeTab, setActiveTab] = useState<DetailTab>(
    TAB_ORDER.includes(initialTab) ? initialTab : 'overview'
  );
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [request, setRequest] = useState<any | null>(null);
  const [timelineData, setTimelineData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [restoreOpen, setRestoreOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [actionNotes, setActionNotes] = useState('');
  const [restoreOutcome, setRestoreOutcome] = useState<'restored' | 'failed_to_restore'>('restored');
  const [failureReason, setFailureReason] = useState('');
  const [baselineHours, setBaselineHours] = useState('24');
  const [baselineSource, setBaselineSource] = useState<'user_provided' | 'historical_average' | 'synthetic_demo_baseline'>('user_provided');
  const [baselineNotes, setBaselineNotes] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    const qTab = searchParams.get('tab') as DetailTab | null;
    if (qTab && TAB_ORDER.includes(qTab) && qTab !== activeTab) {
      setTabDirection(TAB_ORDER.indexOf(qTab) >= TAB_ORDER.indexOf(activeTab) ? 1 : -1);
      setActiveTab(qTab);
    }
  }, [searchParams, activeTab]);

  const selectTab = (tab: DetailTab) => {
    setTabDirection(TAB_ORDER.indexOf(tab) >= TAB_ORDER.indexOf(activeTab) ? 1 : -1);
    setActiveTab(tab);
    setSearchParams(tab === 'overview' ? {} : { tab }, { replace: true });
  };

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [reqData, tlData] = await Promise.allSettled([
        getEmergencyRequest(id),
        getEmergencyRequestTimeline(id),
      ]);
      if (reqData.status === 'fulfilled') {
        setRequest(reqData.value);
        if (tlData.status === 'fulfilled') {
          setTimelineData(tlData.value || null);
        } else {
          setTimelineData(null);
        }
      } else {
        setError(formatApiError(reqData.reason, 'Unable to load emergency request.').message);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRestore = async () => {
    setActionBusy(true);
    setError(null);
    try {
      const parsedBaseline = baselineHours.trim() ? Number(baselineHours) : null;
      await restoreProduction(id, {
        humanConfirmation: true,
        outcome: restoreOutcome,
        restorationNotes: actionNotes.trim() || undefined,
        failureReason: restoreOutcome === 'failed_to_restore' ? failureReason.trim() : undefined,
        baselineRecoveryHours:
          parsedBaseline !== null && Number.isFinite(parsedBaseline) && parsedBaseline >= 0
            ? parsedBaseline
            : null,
        baselineSource:
          parsedBaseline !== null && Number.isFinite(parsedBaseline) ? baselineSource : null,
        baselineNotes: baselineNotes.trim() || undefined,
      });
      setRestoreOpen(false);
      setActionNotes('');
      setFailureReason('');
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Could not record production restoration.').message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancel = async () => {
    setActionBusy(true);
    setError(null);
    try {
      await cancelEmergencyRequest(id, {
        reason: actionNotes.trim() || undefined,
      });
      setCancelOpen(false);
      setActionNotes('');
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Could not cancel request.').message);
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 bg-white border border-[#E2E8F0] rounded-2xl skeleton-shimmer" />
        <div className="h-80 bg-white border border-[#E2E8F0] rounded-2xl skeleton-shimmer" />
      </div>
    );
  }

  if (!request) {
    return (
      <div className="space-y-4">
        <Link
          to="/emergency-requests"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172B3A]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Emergency Requests
        </Link>
        <ErrorBanner message={error || 'Emergency request not found.'} onRetry={load} />
      </div>
    );
  }

  const tone = getStatusTone(request.status);
  const canModify = request.status !== 'restored' && request.status !== 'cancelled';

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={load} />}

      {/* Editorial Request Header */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <Link
              to="/emergency-requests"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172B3A]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Emergency Requests</span>
            </Link>

            <div className="mt-3 flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-mono font-bold text-[#2457E6]">
                {request.requestNumber || id}
              </span>
              <span className="text-[#CBD5E1]">·</span>
              <span className="font-mono text-[#172B3A]">{request.partNumber}</span>
              <span className="text-[#CBD5E1]">·</span>
              <AnimatePresence mode="wait">
                <motion.span
                  key={request.status}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className={`font-semibold ${toneTextClass(tone)}`}
                >
                  {EMERGENCY_STATUS_LABELS[request.status] || request.status}
                </motion.span>
              </AnimatePresence>
              <span className="text-[#CBD5E1]">·</span>
              <span
                className={
                  request.urgency === 'critical'
                    ? 'font-semibold text-[#E76F51]'
                    : 'text-[#64748B]'
                }
              >
                {URGENCY_LABELS[request.urgency] || request.urgency}
              </span>
            </div>

            <h1 className="mt-1.5 font-display text-2xl font-bold text-[#172B3A]">
              {request.componentName}
            </h1>
            <p className="mt-1 text-sm text-[#64748B]">
              {request.machineryDetails} · Qty {request.quantity || 1}
            </p>
          </div>

          {canModify && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setRestoreOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#168A68] hover:bg-[#127356] rounded-lg shadow-xs cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Mark Production Restored</span>
              </button>
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#E76F51] bg-[#E76F51]/8 hover:bg-[#E76F51]/15 rounded-lg cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancel Request</span>
              </button>
            </div>
          )}
        </div>

        {/* Workflow Tabs with gliding active background indicator */}
        <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'overview', label: 'Summary & Timeline', icon: FileText },
              { id: 'identify', label: 'AI Component Identification', icon: ScanSearch },
              { id: 'suppliers', label: 'Intelligent Supplier Discovery', icon: Compass },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTab(t.id)}
                className={`relative inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  active ? 'text-[#2457E6]' : 'text-[#64748B] hover:text-[#172B3A]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="req-detail-active-tab"
                    transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                    className="absolute inset-0 bg-[#E8ECFC] rounded-lg"
                  />
                )}
                <Icon className="relative z-10 w-4 h-4" />
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Directional Tab Content Transitions */}
      <AnimatePresence mode="wait">
        {activeTab === 'overview' && (
          <motion.div
            key="overview"
            initial={{ opacity: 0, x: tabDirection * 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: tabDirection * -14 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
                <h2 className="font-display text-base font-bold text-[#172B3A]">
                  Failure Context &amp; Description
                </h2>
                <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
                  {request.description || 'No description provided.'}
                </p>

                {request.technicalSpecifications &&
                  Object.keys(request.technicalSpecifications).length > 0 && (
                    <div className="mt-5 pt-5 border-t border-[#E2E8F0]">
                      <h3 className="text-xs font-semibold text-[#172B3A] mb-3">
                        Technical Specifications
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {Object.entries(request.technicalSpecifications).map(([k, v], idx) => (
                          <motion.div
                            key={k}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.26,
                              delay: idx * 0.04,
                              ease: EASE_OUT_EXPO,
                            }}
                            className="px-3.5 py-2.5 bg-[#F7F7F2] rounded-lg border border-[#E2E8F0] flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-[#64748B]">{k}</span>
                            <span className="font-mono font-semibold text-[#172B3A]">
                              {String(v)}
                            </span>
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5">
              {/* Phase 7 Measured Recovery & Estimated Economic Impact */}
              {timelineData?.recoveryMetrics && (
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#172B3A]">
                      Recovery & Economic Impact
                    </h2>
                    <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-[#F7F7F2] border border-[#E2E8F0] text-[#64748B]">
                      {timelineData.stages?.productionRecovery?.status === 'restored'
                        ? 'Restored'
                        : 'In Progress'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-[#F7F7F2] border border-[#E2E8F0]">
                      <div className="text-[11px] text-[#64748B]">Measured Downtime</div>
                      <div className="mt-1 font-mono text-lg font-bold text-[#172B3A]">
                        {timelineData.recoveryMetrics.measuredOperationalMetrics?.actualDowntimeHours !== null &&
                        timelineData.recoveryMetrics.measuredOperationalMetrics?.actualDowntimeHours !== undefined
                          ? `${Number(timelineData.recoveryMetrics.measuredOperationalMetrics.actualDowntimeHours).toFixed(2)} hrs`
                          : `${Number(timelineData.recoveryMetrics.measuredOperationalMetrics?.elapsedDowntimeHours ?? request.elapsedDowntimeHours ?? 0).toFixed(2)} hrs`}
                      </div>
                      <div className="text-[10px] text-[#64748B]">
                        {timelineData.recoveryMetrics.measuredOperationalMetrics?.actualDowntimeStatus === 'measured'
                          ? 'Measured operational data'
                          : 'Elapsed (active)'}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-[#168A68]/5 border border-[#168A68]/25">
                      <div className="text-[11px] text-[#168A68] font-medium">Est. Gross Cost Avoided</div>
                      <div className="mt-1 font-mono text-lg font-bold text-[#168A68]">
                        {timelineData.recoveryMetrics.estimatedEconomicImpact?.estimatedGrossDowntimeCostAvoidedInr !== null &&
                        timelineData.recoveryMetrics.estimatedEconomicImpact?.estimatedGrossDowntimeCostAvoidedInr !== undefined
                          ? `₹${Number(timelineData.recoveryMetrics.estimatedEconomicImpact.estimatedGrossDowntimeCostAvoidedInr).toLocaleString('en-IN')}`
                          : 'Unavailable'}
                      </div>
                      <div className="text-[10px] text-[#64748B]">
                        {timelineData.recoveryMetrics.estimatedEconomicImpact?.estimatedDowntimeAvoidedHours !== null &&
                        timelineData.recoveryMetrics.estimatedEconomicImpact?.estimatedDowntimeAvoidedHours !== undefined
                          ? `${Number(timelineData.recoveryMetrics.estimatedEconomicImpact.estimatedDowntimeAvoidedHours).toFixed(2)}h vs ${timelineData.recoveryMetrics.estimatedEconomicImpact.estimatedConventionalProcurementHours}h baseline`
                          : 'Confirm restoration + baseline'}
                      </div>
                    </div>
                  </div>

                  {timelineData.recoveryMetrics.estimatedEconomicImpact?.baselineSource && (
                    <div className="text-[11px] text-[#64748B] border-t border-[#E2E8F0] pt-2.5">
                      Baseline source:{' '}
                      <span className="font-mono text-[#172B3A]">
                        {timelineData.recoveryMetrics.estimatedEconomicImpact.baselineSource}
                      </span>
                      {' · '}Estimated impact is separated from measured operational timestamps.
                    </div>
                  )}

                  {timelineData.stages && (
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E2E8F0] text-center">
                      <div className="p-2 rounded-lg bg-[#F7F7F2]">
                        <div className="text-[10px] text-[#64748B]">Matches</div>
                        <div className="font-mono text-sm font-bold text-[#172B3A]">
                          {timelineData.stages.matching?.totalCandidates ?? 0}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-[#F7F7F2]">
                        <div className="text-[10px] text-[#64748B]">Reservations</div>
                        <div className="font-mono text-sm font-bold text-[#172B3A]">
                          {timelineData.stages.supplierSelectionAndReservations?.totalAttempts ?? 0}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-[#F7F7F2]">
                        <div className="text-[10px] text-[#64748B]">Lending</div>
                        <div className="font-mono text-xs font-bold text-[#172B3A] truncate">
                          {timelineData.stages.lendingObligation?.status || 'none'}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
                <h2 className="font-display text-base font-bold text-[#172B3A]">
                  Recovery Timeline
                </h2>
                <div className="mt-4 space-y-4">
                  {!timelineData?.events?.length ? (
                    <p className="text-sm text-[#64748B]">No timeline events logged yet.</p>
                  ) : (
                    timelineData.events.map((ev: any, idx: number) => (
                      <motion.div
                        key={`${ev.eventType}-${ev.timestamp}-${idx}`}
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{
                          duration: 0.28,
                          delay: Math.min(idx, 8) * 0.045,
                          ease: EASE_OUT_EXPO,
                        }}
                        className="relative pl-5 pb-4 border-l border-[#E2E8F0] last:pb-0"
                      >
                        <span className="absolute -left-[5px] top-1 w-2.5 h-2.5 rounded-full bg-[#2457E6] border-2 border-white" />
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#172B3A]">
                            {String(ev.eventType || ev.event || 'EVENT').replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono text-[11px] text-[#64748B]">
                            {formatDateTime(ev.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#64748B] leading-relaxed">
                          {ev.summary || ev.detail || ''}
                        </p>
                        {(ev.stage || ev.referenceCode) && (
                          <div className="mt-1 text-[11px] font-mono text-[#94A3B8]">
                            {[ev.stage, ev.referenceCode].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </motion.div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'identify' && (
          <motion.div
            key="identify"
            initial={{ opacity: 0, x: tabDirection * 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: tabDirection * -14 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
          >
            <AiIdentificationPanel
              request={request}
              onUpdated={(next) => {
                setRequest(next);
                void load();
              }}
              onProceedToSuppliers={() => selectTab('suppliers')}
            />
          </motion.div>
        )}

        {activeTab === 'suppliers' && (
          <motion.div
            key="suppliers"
            initial={{ opacity: 0, x: tabDirection * 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: tabDirection * -14 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
          >
            <SupplierDiscoveryPanel request={request} />
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={restoreOpen}
        title="Confirm Production Restoration"
        description="Explicit human confirmation is required. Record whether the component restored machine operation and optionally supply a conventional procurement baseline (hours) for estimated INR impact."
        confirmLabel={restoreOutcome === 'restored' ? 'Confirm Production Restored' : 'Record Restoration Failure'}
        tone={restoreOutcome === 'restored' ? 'green' : 'coral'}
        busy={actionBusy}
        onCancel={() => setRestoreOpen(false)}
        onConfirm={handleRestore}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRestoreOutcome('restored')}
              className={`px-3 py-2 text-xs font-medium rounded-lg border ${
                restoreOutcome === 'restored'
                  ? 'border-[#168A68] bg-[#168A68]/10 text-[#168A68]'
                  : 'border-[#E2E8F0] text-[#64748B]'
              }`}
            >
              Production Restored
            </button>
            <button
              type="button"
              onClick={() => setRestoreOutcome('failed_to_restore')}
              className={`px-3 py-2 text-xs font-medium rounded-lg border ${
                restoreOutcome === 'failed_to_restore'
                  ? 'border-[#E76F51] bg-[#E76F51]/10 text-[#E76F51]'
                  : 'border-[#E2E8F0] text-[#64748B]'
              }`}
            >
              Failed to Restore
            </button>
          </div>
          {restoreOutcome === 'failed_to_restore' && (
            <input
              type="text"
              value={failureReason}
              onChange={(e) => setFailureReason(e.target.value)}
              placeholder="Explain why the machine did not restart (min 5 chars)"
              className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg outline-none focus:border-[#E76F51]"
            />
          )}
          {restoreOutcome === 'restored' && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={0}
                step="0.5"
                value={baselineHours}
                onChange={(e) => setBaselineHours(e.target.value)}
                placeholder="Baseline hours (e.g. 24)"
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg outline-none focus:border-[#168A68]"
              />
              <select
                value={baselineSource}
                onChange={(e) => setBaselineSource(e.target.value as any)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-lg outline-none focus:border-[#168A68]"
              >
                <option value="user_provided">User Provided Baseline</option>
                <option value="historical_average">Historical Average</option>
                <option value="synthetic_demo_baseline">Synthetic Demo Baseline</option>
              </select>
            </div>
          )}
          <textarea
            rows={2}
            value={actionNotes}
            onChange={(e) => setActionNotes(e.target.value)}
            placeholder="Verification notes (e.g., spindle runout tested at full RPM)"
            className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg outline-none focus:border-[#168A68]"
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel Emergency Request"
        description="Cancel this emergency request if the part was sourced internally or is no longer required."
        confirmLabel="Cancel Request"
        tone="coral"
        busy={actionBusy}
        onCancel={() => setCancelOpen(false)}
        onConfirm={handleCancel}
      >
        <textarea
          rows={2}
          value={actionNotes}
          onChange={(e) => setActionNotes(e.target.value)}
          placeholder="Optional reason for cancellation"
          className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg outline-none focus:border-[#E76F51]"
        />
      </ConfirmDialog>
    </div>
  );
}

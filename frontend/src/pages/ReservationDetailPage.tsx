import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { createLendingAgreement } from '../api/lendingApi';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  GitBranch,
  PackageCheck,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import * as reservationApi from '../api/reservationApi';
import { formatApiError } from '../api/client';
import {
  formatDateTime,
  getStatusTone,
  RESERVATION_STATUS_LABELS,
  toneTextClass,
} from '../constants/statuses';
import { ConfirmDialog, ErrorBanner } from '../components/common/UiFeedback';
import {
  EASE_OUT_EXPO,
  StaggerContainer,
  StaggerItem,
} from '../components/motion/MotionPrimitives';

type PendingAction =
  | null
  | {
      key: 'confirm_stock' | 'accept' | 'reject' | 'cancel' | 'suggest' | 'fulfill';
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'cobalt' | 'coral' | 'green';
      inputLabel?: string;
      inputPlaceholder?: string;
      requireInput?: boolean;
    };

export default function ReservationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [reservation, setReservation] = useState<any | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [actionText, setActionText] = useState('');
  const [creatingLending, setCreatingLending] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, hist] = await Promise.all([
        reservationApi.getReservation(id),
        reservationApi.getReservationHistory(id).catch(() => []),
      ]);
      setReservation(detail);
      setHistory(Array.isArray(hist) ? hist : detail?.history || []);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const executeAction = async () => {
    if (!id || !pendingAction) return;
    if (pendingAction.requireInput && !actionText.trim()) {
      setActionError(`Please enter ${pendingAction.inputLabel?.toLowerCase() || 'a note'}.`);
      return;
    }

    setBusy(true);
    setActionError(null);
    try {
      switch (pendingAction.key) {
        case 'confirm_stock':
          await reservationApi.confirmReservationStock(id, {
            isAvailable: true,
            confirmedAvailableQuantity: Number(reservation?.requestedQuantity || 1),
            notes: actionText.trim() || undefined,
          });
          break;
        case 'accept':
          await reservationApi.acceptReservation(id, { note: actionText.trim() || undefined });
          break;
        case 'reject':
          await reservationApi.rejectReservation(id, { reason: actionText.trim() || undefined });
          break;
        case 'cancel':
          await reservationApi.cancelReservation(id, { reason: actionText.trim() || undefined });
          break;
        case 'suggest':
          await reservationApi.suggestReservationAlternative(id, {
            suggestion: actionText.trim(),
          });
          break;
        case 'fulfill':
          await reservationApi.fulfillReservation(id, { note: actionText.trim() || undefined });
          break;
      }
      setPendingAction(null);
      setActionText('');
      await loadData();
    } catch (err) {
      setActionError(formatApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-7 w-64 rounded skeleton-shimmer" />
        <div className="h-44 rounded-xl skeleton-shimmer" />
        <div className="h-56 rounded-xl skeleton-shimmer" />
      </div>
    );
  }

  if (error || !reservation) {
    return (
      <div className="space-y-4">
        <Link
          to="/reservations"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172B3A]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Reservations
        </Link>
        <ErrorBanner message={error || 'Reservation record not found.'} onRetry={loadData} />
      </div>
    );
  }

  const status = reservation.status || 'pending';
  const tone = getStatusTone(status);
  const isTerminal = ['fulfilled', 'rejected', 'cancelled'].includes(status);

  return (
    <StaggerContainer stagger={0.06} className="space-y-8">
      <StaggerItem>
        <Link
          to="/reservations"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172B3A]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Reservations
        </Link>

        <div className="mt-3 flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-6">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-mono font-semibold text-[#172B3A]">
                {reservation.reservationNumber || reservation._id}
              </span>
              {/* Animates strictly when a confirmed status change is returned */}
              <AnimatePresence mode="wait">
                <motion.span
                  key={status}
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
                  className={`font-semibold uppercase tracking-wide ${toneTextClass(tone)}`}
                >
                  {RESERVATION_STATUS_LABELS[status] || status}
                </motion.span>
              </AnimatePresence>
            </div>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
              {reservation.componentName || 'Spare-Part Reservation'}
            </h1>
            <p className="mt-1 text-sm text-[#64748B]">
              Part Number:{' '}
              <span className="font-mono text-[#172B3A]">{reservation.partNumber || '—'}</span> ·
              Quantity:{' '}
              <span className="font-mono font-semibold text-[#172B3A]">
                {reservation.requestedQuantity ?? reservation.quantity ?? 1}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#172B3A] bg-white hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg cursor-pointer self-start lg:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh State</span>
          </button>
        </div>
      </StaggerItem>

      {actionError && <ErrorBanner title="Action Could Not Complete" message={actionError} />}

      <StaggerItem>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: Details & Transition Actions */}
          <div className="lg:col-span-7 space-y-6">
            <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-5 shadow-xs">
              <h2 className="font-display text-base font-semibold text-[#172B3A]">
                Coordination Parties &amp; Linked Request
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
                <div>
                  <div className="text-xs text-[#64748B]">Requesting Facility</div>
                  <div className="mt-1 font-semibold text-[#172B3A]">
                    {reservation.requestingOrganizationName ||
                      reservation.requestingOrganizationId ||
                      '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">Supplying Organization</div>
                  <div className="mt-1 font-semibold text-[#172B3A]">
                    {reservation.supplierOrganizationName ||
                      reservation.supplierOrganizationId ||
                      '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">Emergency Request</div>
                  <div className="mt-1">
                    {reservation.emergencyRequestId ? (
                      <Link
                        to={`/emergency-requests/${reservation.emergencyRequestId}`}
                        className="font-mono text-sm text-[#2457E6] hover:underline"
                      >
                        {reservation.emergencyRequestNumber || reservation.emergencyRequestId}
                      </Link>
                    ) : (
                      <span className="text-[#64748B]">—</span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">Created / Last Updated</div>
                  <div className="mt-1 font-mono text-xs text-[#172B3A]">
                    {formatDateTime(reservation.createdAt)} · {formatDateTime(reservation.updatedAt)}
                  </div>
                </div>
              </div>

              {reservation.notes && (
                <div className="pt-4 border-t border-[#E2E8F0]">
                  <div className="text-xs text-[#64748B]">Operational Notes</div>
                  <p className="mt-1 text-sm text-[#172B3A] leading-relaxed">{reservation.notes}</p>
                </div>
              )}
            </section>

            {/* State Transition Controls */}
            <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
              <h2 className="font-display text-base font-semibold text-[#172B3A]">
                Reservation Lifecycle Actions
              </h2>
              <p className="mt-1 text-xs text-[#64748B]">
                Every transition is confirmed explicitly and recorded in the reservation audit
                history.
              </p>

              <AnimatePresence mode="wait">
                {isTerminal ? (
                  <motion.div
                    key="terminal"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
                    className="mt-4 p-4 rounded-lg bg-[#F7F7F2] border border-[#E2E8F0] text-sm text-[#64748B]"
                  >
                    This reservation is in a terminal state (
                    <span className="font-semibold text-[#172B3A]">
                      {RESERVATION_STATUS_LABELS[status] || status}
                    </span>
                    ). No further transitions are available.
                  </motion.div>
                ) : (
                  <motion.div
                    key={status}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                    className="mt-5 flex flex-wrap gap-2.5"
                  >
                    {status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionText('');
                          setPendingAction({
                            key: 'confirm_stock',
                            title: 'Confirm Physical Stock Availability',
                            description:
                              'Confirm that the requested units have been physically checked on shelf and held for this breakdown.',
                            confirmLabel: 'Confirm Stock',
                            tone: 'cobalt',
                            inputLabel: 'Shelf / inspection note (optional)',
                            inputPlaceholder: 'e.g. 2 sealed units verified in Bay B-12',
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg shadow-xs cursor-pointer"
                      >
                        <PackageCheck className="w-4 h-4" />
                        Confirm Stock
                      </button>
                    )}

                    {(status === 'pending' ||
                      status === 'stock_confirmed' ||
                      status === 'alternative_suggested') && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionText('');
                          setPendingAction({
                            key: 'accept',
                            title: 'Accept Reservation',
                            description:
                              'Accept this spare-part reservation and lock stock for emergency dispatch or pickup.',
                            confirmLabel: 'Accept Reservation',
                            tone: 'green',
                            inputLabel: 'Acceptance note (optional)',
                            inputPlaceholder: 'e.g. Ready at Gate 2 dispatch desk',
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#168A68] hover:bg-[#127356] rounded-lg shadow-xs cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Accept
                      </button>
                    )}

                    {status === 'accepted' && !reservation.linkedLendingAgreementId && (
                      <button
                        type="button"
                        disabled={creatingLending}
                        onClick={async () => {
                          if (!id) return;
                          setCreatingLending(true);
                          setActionError(null);
                          try {
                            const ag = await createLendingAgreement({
                              reservationId: id,
                              replacementDeadline: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
                            });
                            navigate(`/lending-agreements/${ag._id || ag.id}`);
                          } catch (err) {
                            setActionError(formatApiError(err, 'Could not create lending agreement.').message);
                          } finally {
                            setCreatingLending(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg shadow-xs cursor-pointer disabled:opacity-60"
                      >
                        <GitBranch className="w-4 h-4" />
                        {creatingLending ? 'Creating Agreement...' : 'Create Lending Agreement'}
                      </button>
                    )}

                    {reservation.linkedLendingAgreementId && (
                      <Link
                        to={`/lending-agreements/${reservation.linkedLendingAgreementId}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#2457E6] bg-[#E8ECFC] hover:bg-[#DCE3FA] rounded-lg"
                      >
                        View Linked Lending Agreement →
                      </Link>
                    )}

                    {status === 'accepted' && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionText('');
                          setPendingAction({
                            key: 'fulfill',
                            title: 'Mark Reservation Fulfilled',
                            description:
                              'Confirm that the spare part has been handed over / delivered to the requesting plant.',
                            confirmLabel: 'Mark Fulfilled',
                            tone: 'green',
                            inputLabel: 'Handoff reference (optional)',
                            inputPlaceholder: 'e.g. Courier dispatch slip #HNG-8841',
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#168A68] hover:bg-[#127356] rounded-lg shadow-xs cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Fulfill Reservation
                      </button>
                    )}

                    {(status === 'pending' || status === 'stock_confirmed') && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionText('');
                          setPendingAction({
                            key: 'suggest',
                            title: 'Suggest Compatible Alternative',
                            description:
                              'Propose an equivalent cross-referenced component from your warehouse if the exact SKU is unavailable.',
                            confirmLabel: 'Send Suggestion',
                            tone: 'cobalt',
                            inputLabel: 'Alternative part number & compatibility note *',
                            inputPlaceholder:
                              'e.g. FAG 7214-B-MP identical bore/OD and 40° contact angle',
                            requireInput: true,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#172B3A] bg-[#F7F7F2] hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg cursor-pointer"
                      >
                        <GitBranch className="w-4 h-4 text-[#2457E6]" />
                        Suggest Alternative
                      </button>
                    )}

                    {(status === 'pending' || status === 'stock_confirmed') && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionText('');
                          setPendingAction({
                            key: 'reject',
                            title: 'Reject Reservation',
                            description:
                              'Decline this reservation request so the requesting factory can immediately engage the next supplier.',
                            confirmLabel: 'Reject Reservation',
                            tone: 'coral',
                            inputLabel: 'Reason for rejection',
                            inputPlaceholder: 'e.g. Stock already committed to local breakdown',
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#E76F51] bg-white hover:bg-[#E76F51]/10 border border-[#E76F51]/40 rounded-lg cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setActionText('');
                        setPendingAction({
                          key: 'cancel',
                          title: 'Cancel Reservation',
                          description: 'Cancel this reservation and release any reserved stock hold.',
                          confirmLabel: 'Cancel Reservation',
                          tone: 'coral',
                          inputLabel: 'Cancellation reason (optional)',
                          inputPlaceholder: 'e.g. Sourced closer spare part',
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#64748B] hover:text-[#172B3A] bg-white border border-[#E2E8F0] rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          </div>

          {/* Right: History Timeline with staggered milestones */}
          <div className="lg:col-span-5">
            <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#2457E6]" />
                <h2 className="font-display text-base font-semibold text-[#172B3A]">
                  Reservation Timeline
                </h2>
              </div>

              {history.length === 0 ? (
                <p className="mt-4 text-sm text-[#64748B]">No timeline entries recorded yet.</p>
              ) : (
                <ol className="mt-5 space-y-5 relative before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-[#E2E8F0]">
                  {history.map((entry, idx) => (
                    <motion.li
                      key={entry.id || entry._id || idx}
                      initial={{ opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: Math.min(idx, 8) * 0.05,
                        ease: EASE_OUT_EXPO,
                      }}
                      className="relative pl-6"
                    >
                      <span className="absolute left-0 top-1.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-[#2457E6]" />
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-[#172B3A]">
                          {entry.action ||
                            entry.event ||
                            RESERVATION_STATUS_LABELS[entry.status] ||
                            'Status Update'}
                        </span>
                        <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                          {formatDateTime(entry.timestamp || entry.createdAt)}
                        </span>
                      </div>
                      {entry.note && (
                        <p className="mt-1 text-xs text-[#64748B] leading-relaxed">{entry.note}</p>
                      )}
                      {entry.actor && (
                        <div className="mt-1 text-[11px] text-[#64748B]">
                          Recorded by {entry.actor}
                        </div>
                      )}
                    </motion.li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      </StaggerItem>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction?.title || ''}
        description={pendingAction?.description || ''}
        confirmLabel={pendingAction?.confirmLabel || 'Confirm'}
        tone={pendingAction?.tone || 'cobalt'}
        busy={busy}
        onCancel={() => {
          setPendingAction(null);
          setActionError(null);
        }}
        onConfirm={executeAction}
      >
        {pendingAction?.inputLabel && (
          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              {pendingAction.inputLabel}
            </label>
            <textarea
              rows={3}
              value={actionText}
              onChange={(e) => setActionText(e.target.value)}
              placeholder={pendingAction.inputPlaceholder}
              className="w-full px-3 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
            />
          </div>
        )}
      </ConfirmDialog>
    </StaggerContainer>
  );
}

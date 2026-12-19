import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import * as lendingApi from '../api/lendingApi';
import { formatApiError } from '../api/client';
import {
  formatDateTime,
  getStatusTone,
  LENDING_JOURNEY_STEPS,
  LENDING_STATUS_LABELS,
  toneTextClass,
} from '../constants/statuses';
import { ConfirmDialog, ErrorBanner } from '../components/common/UiFeedback';
import {
  EASE_EMPHASIS,
  EASE_OUT_EXPO,
  StaggerContainer,
  StaggerItem,
} from '../components/motion/MotionPrimitives';

const STATUS_TO_STEP_INDEX: Record<string, number> = {
  draft: -1,
  pending_acceptance: -1,
  pending: -1,
  active: 0,
  accepted: 0,
  dispatched: 1,
  received: 2,
  replacement_pending: 3,
  replacement_committed: 3,
  replacement_dispatched: 4,
  replacement_received: 4,
  completed: 5,
};

type LendingDialogConfig =
  | null
  | {
      key:
        | 'accept'
        | 'reject'
        | 'cancel'
        | 'dispatch'
        | 'confirm_receipt'
        | 'commit_replacement'
        | 'dispatch_replacement'
        | 'confirm_replacement_receipt'
        | 'verify_replacement'
        | 'create_dispute'
        | 'resolve_dispute';
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'cobalt' | 'coral' | 'green';
    };

export default function LendingAgreementDetailPage() {
  const prefersReduced = useReducedMotion();
  const { id } = useParams<{ id: string }>();
  const [agreement, setAgreement] = useState<any | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [risk, setRisk] = useState<any | null>(null);
  const [safety, setSafety] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [dialog, setDialog] = useState<LendingDialogConfig>(null);
  const [busy, setBusy] = useState(false);

  // Dialog form fields
  const [note, setNote] = useState('');
  const [trackingRef, setTrackingRef] = useState('');
  const [poNumber, setPoNumber] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [disputeReason, setDisputeReason] = useState('');

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, hist, riskRes, safetyRes] = await Promise.all([
        lendingApi.getLendingAgreement(id),
        lendingApi.getLendingHistory(id).catch(() => []),
        lendingApi.getLendingRiskAssessment(id).catch(() => null),
        lendingApi.getLendingInventorySafety(id).catch(() => null),
      ]);
      setAgreement(detail);
      setHistory(Array.isArray(hist) ? hist : detail?.history || []);
      setRisk(riskRes || detail?.riskAssessment || null);
      setSafety(safetyRes || detail?.inventorySafety || null);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openDialog = (cfg: NonNullable<LendingDialogConfig>) => {
    setActionError(null);
    setNote('');
    setTrackingRef('');
    setPoNumber(agreement?.replacementPurchaseOrder || '');
    setExpectedDate(
      agreement?.expectedReplacementDate
        ? String(agreement.expectedReplacementDate).slice(0, 10)
        : ''
    );
    setDisputeReason('');
    setDialog(cfg);
  };

  const handleConfirmDialog = async () => {
    if (!id || !dialog) return;

    if (dialog.key === 'commit_replacement' && !poNumber.trim()) {
      setActionError('Please provide the OEM / vendor Purchase Order reference.');
      return;
    }
    if (dialog.key === 'create_dispute' && !disputeReason.trim()) {
      setActionError('Please enter the reason for opening this dispute.');
      return;
    }
    if (dialog.key === 'resolve_dispute' && !note.trim()) {
      setActionError('Please enter the dispute resolution summary.');
      return;
    }

    setBusy(true);
    setActionError(null);
    try {
      const deliveries = Array.isArray(agreement?.replacementDeliveries)
        ? agreement.replacementDeliveries
        : [];
      const dispatchedDelivery = [...deliveries]
        .reverse()
        .find((d: any) => d.verificationStatus === 'dispatched');
      const receivedDelivery = [...deliveries]
        .reverse()
        .find((d: any) => d.verificationStatus === 'received_pending_verification');

      switch (dialog.key) {
        case 'accept':
          await lendingApi.acceptLending(id, {
            agreementVersion: agreement?.agreementVersion,
            acknowledgementNote: note.trim() || undefined,
          });
          break;
        case 'reject':
          await lendingApi.rejectLending(id, { reason: note.trim() || undefined });
          break;
        case 'cancel':
          await lendingApi.cancelLending(id, { reason: note.trim() || undefined });
          break;
        case 'dispatch':
          await lendingApi.dispatchLending(id, {
            dispatchReference: trackingRef.trim() || undefined,
            notes: note.trim() || undefined,
          });
          break;
        case 'confirm_receipt':
          await lendingApi.confirmLendingReceipt(id, {
            receivedQuantity: agreement?.quantity,
            receiptNotes: note.trim() || undefined,
          });
          break;
        case 'commit_replacement':
          await lendingApi.submitReplacementCommitment(id, {
            purchaseReference: poNumber.trim(),
            expectedDeliveryDate: expectedDate || undefined,
            note: note.trim() || undefined,
          });
          break;
        case 'dispatch_replacement': {
          const remaining = Math.max(
            1,
            Number(agreement?.quantity || 1) - Number(agreement?.totalReplacementAcceptedQuantity || 0)
          );
          await lendingApi.dispatchReplacement(id, {
            quantity: remaining,
            componentName: agreement?.componentName || 'Replacement Component',
            manufacturer: agreement?.manufacturer || '',
            partNumber: agreement?.partNumber || '',
            category: agreement?.category || 'Bearing',
            specifications: agreement?.componentSpecifications || {},
            trackingReference: trackingRef.trim() || undefined,
            dispatchReference: trackingRef.trim() || undefined,
            note: note.trim() || undefined,
          });
          break;
        }
        case 'confirm_replacement_receipt':
          await lendingApi.confirmReplacementReceipt(id, {
            deliveryId: dispatchedDelivery?.deliveryId,
            receivedQuantity: dispatchedDelivery?.quantity ?? agreement?.quantity,
            receiptNotes: note.trim() || undefined,
          });
          break;
        case 'verify_replacement':
          await lendingApi.verifyReplacement(id, {
            deliveryId: receivedDelivery?.deliveryId || dispatchedDelivery?.deliveryId,
            decision: 'accept',
            verificationNotes: note.trim() || undefined,
          });
          break;
        case 'create_dispute':
          await lendingApi.createLendingDispute(id, {
            reason: disputeReason.trim(),
            explanation: note.trim() || disputeReason.trim(),
          });
          break;
        case 'resolve_dispute': {
          const openDispute = (agreement?.disputes || []).find((d: any) => d.status !== 'resolved');
          await lendingApi.resolveLendingDispute(id, {
            disputeId: openDispute?.disputeId,
            resolutionOutcome: 'mutual_settlement',
            resolutionNotes: note.trim(),
          });
          break;
        }
      }
      setDialog(null);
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
        <div className="h-8 w-72 rounded skeleton-shimmer" />
        <div className="h-44 rounded-xl skeleton-shimmer" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-52 rounded-xl skeleton-shimmer" />
          <div className="h-52 rounded-xl skeleton-shimmer" />
        </div>
      </div>
    );
  }

  if (error || !agreement) {
    return (
      <div className="space-y-4">
        <Link
          to="/lending-agreements"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172B3A]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Lending &amp; Recovery
        </Link>
        <ErrorBanner message={error || 'Lending agreement not found.'} onRetry={loadData} />
      </div>
    );
  }

  const status = agreement.status || 'pending';
  const tone = getStatusTone(status);
  const currentStepIdx = STATUS_TO_STEP_INDEX[status] ?? -1;
  const progressPct =
    currentStepIdx < 0
      ? 0
      : Math.min(100, Math.round((currentStepIdx / (LENDING_JOURNEY_STEPS.length - 1)) * 100));
  const isTerminal = ['completed', 'rejected', 'cancelled'].includes(status);
  const isDisputed = status === 'disputed';
  const disputes: any[] = Array.isArray(agreement.disputes) ? agreement.disputes : [];

  return (
    <StaggerContainer className="space-y-8">
      {/* Header */}
      <StaggerItem>
        <Link
          to="/lending-agreements"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172B3A] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Lending &amp; Recovery
        </Link>

        <div className="mt-3 flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-6">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-mono font-semibold text-[#172B3A]">
                {agreement.agreementNumber || agreement._id}
              </span>
              <AnimatePresence mode="wait">
                <motion.span
                  key={status}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                  className={`font-semibold uppercase tracking-wide ${toneTextClass(tone)}`}
                >
                  {LENDING_STATUS_LABELS[status] || status}
                </motion.span>
              </AnimatePresence>
              {agreement.dueDate && (
                <span className="font-mono text-[#64748B]">
                  Due {formatDateTime(agreement.dueDate)}
                </span>
              )}
            </div>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
              {agreement.componentName || 'Replacement-Backed Lending Agreement'}
            </h1>
            <p className="mt-1 text-sm text-[#64748B]">
              Part <span className="font-mono text-[#172B3A]">{agreement.partNumber || '—'}</span> ·
              Qty{' '}
              <span className="font-mono font-semibold text-[#172B3A]">
                {agreement.quantity ?? 1}
              </span>{' '}
              · Lender{' '}
              <span className="font-medium text-[#172B3A]">
                {agreement.lenderOrganizationName || 'Partner Facility'}
              </span>{' '}
              → Borrower{' '}
              <span className="font-medium text-[#172B3A]">
                {agreement.borrowerOrganizationName || 'Requesting Plant'}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#172B3A] bg-white hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg transition-colors cursor-pointer self-start lg:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Agreement</span>
          </button>
        </div>
      </StaggerItem>

      {actionError && <ErrorBanner title="Action Error" message={actionError} />}

      {/* Signature Recovery Journey Visualization (strictly driven by actual backend status) */}
      <StaggerItem>
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2457E6]">
                Replacement-Backed Recovery Loop
              </p>
              <h2 className="mt-1 font-display text-lg font-bold text-[#172B3A]">
                Agreement Lifecycle Journey
              </h2>
            </div>
            <div className="text-xs text-[#64748B] flex items-center gap-1.5">
              <span>Current backend state:</span>
              <AnimatePresence mode="wait">
                <motion.span
                  key={`state-${status}`}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                  className={`font-semibold ${toneTextClass(tone)}`}
                >
                  {LENDING_STATUS_LABELS[status] || status}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>

          <AnimatePresence>
            {(status === 'rejected' || status === 'cancelled' || status === 'disputed' || status === 'overdue') && (
              <motion.div
                key={`alert-${status}`}
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6, height: 0 }}
                animate={{ opacity: 1, y: 0, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                className="overflow-hidden"
              >
                <div className="mb-6 p-3.5 rounded-lg border border-[#E76F51]/35 bg-[#E76F51]/5 flex items-center gap-2.5 text-xs text-[#172B3A]">
                  <AlertTriangle className="w-4 h-4 text-[#E76F51] shrink-0" />
                  <span>
                    {status === 'disputed'
                      ? 'This agreement currently has an open dispute. Resolve the dispute below to resume replenishment verification.'
                      : status === 'overdue'
                      ? 'Replenishment due date has passed. Submit replacement PO tracking or coordinate with the lending facility.'
                      : `This agreement was ${status}. The standard replenishment journey is halted.`}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Horizontal Journey Track */}
          <div className="relative pt-2 pb-1">
            {/* Base track */}
            <div className="hidden md:block absolute left-8 right-8 top-6 h-[3px] rounded-full bg-[#E2E8F0]" />
            {/* Animated progress fill strictly bound to backend status */}
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: progressPct / 100 }}
              transition={{ duration: prefersReduced ? 0.15 : 0.72, ease: EASE_EMPHASIS }}
              style={{ originX: 0 }}
              className={`hidden md:block absolute left-8 right-8 top-6 h-[3px] rounded-full ${
                status === 'completed' ? 'bg-[#168A68]' : 'bg-[#2457E6]'
              }`}
            />

            <div className="grid grid-cols-1 md:grid-cols-6 gap-4 relative">
              {LENDING_JOURNEY_STEPS.map((step, idx) => {
                const isDone = currentStepIdx > idx || status === 'completed';
                const isActive = currentStepIdx === idx && status !== 'completed';
                return (
                  <motion.div
                    key={step.key}
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: prefersReduced ? 0.12 : 0.34,
                      delay: prefersReduced ? 0 : idx * 0.065,
                      ease: EASE_OUT_EXPO,
                    }}
                    className="flex md:flex-col items-start md:items-center gap-3 md:text-center"
                  >
                    <div className="relative flex items-center justify-center shrink-0">
                      {/* Subtle pulsing halo strictly on the active stage */}
                      {isActive && !prefersReduced && (
                        <motion.span
                          aria-hidden="true"
                          initial={{ scale: 0.9, opacity: 0.55 }}
                          animate={{ scale: [1, 1.55, 1.55], opacity: [0.5, 0, 0] }}
                          transition={{
                            duration: 2.2,
                            repeat: Infinity,
                            ease: 'easeOut',
                          }}
                          className="absolute inset-0 rounded-full border-2 border-[#2457E6]"
                        />
                      )}
                      <motion.div
                        layout
                        animate={
                          isDone
                            ? { scale: [0.85, 1.06, 1] }
                            : isActive
                            ? { scale: 1.04 }
                            : { scale: 1 }
                        }
                        transition={{
                          duration: prefersReduced ? 0.12 : 0.38,
                          delay: isDone && !prefersReduced ? idx * 0.07 : 0,
                          ease: EASE_OUT_EXPO,
                        }}
                        className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-xs font-mono font-semibold border-2 transition-colors ${
                          isDone
                            ? 'bg-[#168A68] border-[#168A68] text-white shadow-xs'
                            : isActive
                            ? 'bg-[#2457E6] border-[#2457E6] text-white shadow-sm'
                            : 'bg-white border-[#CBD5E1] text-[#64748B]'
                        }`}
                      >
                        {isDone ? (
                          <motion.span
                            key={`check-${step.key}`}
                            initial={prefersReduced ? false : { scale: 0.4, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{
                              duration: 0.28,
                              delay: prefersReduced ? 0 : idx * 0.06,
                              ease: EASE_OUT_EXPO,
                            }}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </motion.span>
                        ) : (
                          idx + 1
                        )}
                      </motion.div>
                    </div>
                    <div>
                      <div
                        className={`text-xs font-semibold transition-colors ${
                          isDone || isActive ? 'text-[#172B3A]' : 'text-[#64748B]'
                        }`}
                      >
                        {step.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#64748B] leading-snug">
                        {step.desc}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>
      </StaggerItem>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left column: Actions, Risk & Inventory Safety, Disputes */}
        <div className="lg:col-span-7 space-y-6">
          {/* Lifecycle Action Bar */}
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-[#172B3A]">
              Agreement Actions
            </h2>
            <p className="mt-1 text-xs text-[#64748B]">
              Available actions reflect the current agreement state and mutual-aid replenishment rules.
            </p>

            {isTerminal ? (
              <div className="mt-4 p-4 rounded-lg bg-[#F7F7F2] border border-[#E2E8F0] text-sm text-[#64748B]">
                Agreement closed in state{' '}
                <span className="font-semibold text-[#172B3A]">
                  {LENDING_STATUS_LABELS[status] || status}
                </span>
                .
              </div>
            ) : (
              <div className="mt-5 flex flex-wrap gap-2.5">
                {(status === 'pending' || status === 'pending_acceptance' || status === 'draft') && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        openDialog({
                          key: 'accept',
                          title: 'Accept Lending Agreement',
                          description:
                            'Confirm your facility approves releasing this spare part under replacement-backed terms.',
                          confirmLabel: 'Accept Agreement',
                          tone: 'green',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#168A68] hover:bg-[#127356] rounded-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Accept Agreement
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openDialog({
                          key: 'reject',
                          title: 'Reject Lending Request',
                          description: 'Decline this lending request if operational buffers do not permit release.',
                          confirmLabel: 'Reject Request',
                          tone: 'coral',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#E76F51] bg-white hover:bg-[#E76F51]/10 border border-[#E76F51]/40 rounded-lg cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                  </>
                )}

                {(status === 'active' || status === 'accepted') && (
                  <button
                    type="button"
                    onClick={() =>
                      openDialog({
                        key: 'dispatch',
                        title: 'Dispatch Borrowed Component',
                        description:
                          'Record physical handover or courier dispatch of the spare part to the requesting factory.',
                        confirmLabel: 'Confirm Dispatch',
                        tone: 'cobalt',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg cursor-pointer"
                  >
                    <Truck className="w-4 h-4" />
                    Dispatch Component
                  </button>
                )}

                {status === 'dispatched' && (
                  <button
                    type="button"
                    onClick={() =>
                      openDialog({
                        key: 'confirm_receipt',
                        title: 'Confirm Factory Receipt',
                        description:
                          'Confirm the borrowed spare part arrived at the requesting facility and passed inspection.',
                        confirmLabel: 'Confirm Receipt',
                        tone: 'green',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#168A68] hover:bg-[#127356] rounded-lg cursor-pointer"
                  >
                    <PackageCheck className="w-4 h-4" />
                    Confirm Receipt
                  </button>
                )}

                {(status === 'received' || status === 'replacement_pending' || status === 'overdue') && (
                  <button
                    type="button"
                    onClick={() =>
                      openDialog({
                        key: 'commit_replacement',
                        title: 'Submit Replacement Commitment',
                        description:
                          'Provide the OEM / vendor Purchase Order reference and expected delivery date to replenish the lender.',
                        confirmLabel: 'Submit Commitment',
                        tone: 'cobalt',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg cursor-pointer"
                  >
                    Commit Replacement PO
                  </button>
                )}

                {(status === 'received' || status === 'replacement_pending' || status === 'replacement_committed' || status === 'overdue') && (
                  <button
                    type="button"
                    onClick={() =>
                      openDialog({
                        key: 'dispatch_replacement',
                        title: 'Dispatch Replacement Part',
                        description:
                          'Record courier or shipment tracking for the new replacement part heading back to the lender.',
                        confirmLabel: 'Confirm Replacement Dispatch',
                        tone: 'cobalt',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg cursor-pointer"
                  >
                    <Truck className="w-4 h-4" />
                    Dispatch Replacement
                  </button>
                )}

                {status === 'replacement_dispatched' && (
                  <button
                    type="button"
                    onClick={() =>
                      openDialog({
                        key: 'confirm_replacement_receipt',
                        title: 'Confirm Replacement Receipt',
                        description: 'Confirm the replacement component has arrived at the lender facility.',
                        confirmLabel: 'Confirm Arrival',
                        tone: 'green',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#168A68] hover:bg-[#127356] rounded-lg cursor-pointer"
                  >
                    <PackageCheck className="w-4 h-4" />
                    Confirm Replacement Receipt
                  </button>
                )}

                {(status === 'replacement_received' || status === 'replacement_dispatched') && (
                  <button
                    type="button"
                    onClick={() =>
                      openDialog({
                        key: 'verify_replacement',
                        title: 'Verify Replacement & Close Loop',
                        description:
                          'Confirm the replacement matches OEM specifications and restore lender inventory to close this agreement.',
                        confirmLabel: 'Verify & Close',
                        tone: 'green',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#168A68] hover:bg-[#127356] rounded-lg cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Verify &amp; Complete
                  </button>
                )}

                {isDisputed ? (
                  <button
                    type="button"
                    onClick={() =>
                      openDialog({
                        key: 'resolve_dispute',
                        title: 'Resolve Open Dispute',
                        description:
                          'Record the agreed operational resolution so the lending recovery loop can proceed.',
                        confirmLabel: 'Resolve Dispute',
                        tone: 'green',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#168A68] hover:bg-[#127356] rounded-lg cursor-pointer"
                  >
                    Resolve Dispute
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      openDialog({
                        key: 'create_dispute',
                        title: 'Raise Agreement Dispute',
                        description:
                          'Flag a discrepancy in component condition, part specification, or replenishment timeline.',
                        confirmLabel: 'Open Dispute',
                        tone: 'coral',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#E76F51] bg-white hover:bg-[#E76F51]/10 border border-[#E76F51]/40 rounded-lg cursor-pointer"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    Raise Dispute
                  </button>
                )}

                {(status === 'pending' || status === 'accepted') && (
                  <button
                    type="button"
                    onClick={() =>
                      openDialog({
                        key: 'cancel',
                        title: 'Cancel Lending Agreement',
                        description: 'Cancel this agreement before dispatch occurs.',
                        confirmLabel: 'Cancel Agreement',
                        tone: 'coral',
                      })
                    }
                    className="px-4 py-2 text-sm font-medium text-[#64748B] hover:text-[#172B3A] bg-white border border-[#E2E8F0] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            )}

            {/* Replenishment metadata summary */}
            {(agreement.replacementPurchaseOrder || agreement.expectedReplacementDate) && (
              <div className="mt-5 pt-4 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-[#64748B]">Replacement Purchase Order</span>
                  <div className="mt-0.5 font-mono font-semibold text-[#172B3A]">
                    {agreement.replacementPurchaseOrder || '—'}
                  </div>
                </div>
                <div>
                  <span className="text-[#64748B]">Expected Replenishment Date</span>
                  <div className="mt-0.5 font-mono font-semibold text-[#172B3A]">
                    {formatDateTime(agreement.expectedReplacementDate || agreement.dueDate)}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Risk Assessment & Inventory Safety */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#2457E6]" />
                <h3 className="font-display text-sm font-semibold text-[#172B3A]">
                  Risk Assessment
                </h3>
              </div>
              {risk ? (
                <div className="mt-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Risk Level</span>
                    <span
                      className={`font-mono font-semibold uppercase ${
                        String(risk.level || risk.riskLevel || '').toLowerCase() === 'high'
                          ? 'text-[#E76F51]'
                          : String(risk.level || risk.riskLevel || '').toLowerCase() === 'low'
                          ? 'text-[#168A68]'
                          : 'text-[#2457E6]'
                      }`}
                    >
                      {risk.level || risk.riskLevel || 'Evaluated'}
                    </span>
                  </div>
                  {risk.summary && (
                    <p className="text-[#64748B] leading-relaxed">{risk.summary}</p>
                  )}
                  {Array.isArray(risk.factors) && risk.factors.length > 0 && (
                    <ul className="pt-2 border-t border-[#E2E8F0] space-y-1 text-[#172B3A]">
                      {risk.factors.map((f: string, idx: number) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-[#2457E6]">•</span>
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#64748B]">
                  No risk assessment payload returned for this agreement.
                </p>
              )}
            </section>

            <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#168A68]" />
                <h3 className="font-display text-sm font-semibold text-[#172B3A]">
                  Lender Inventory Safety
                </h3>
              </div>
              {safety ? (
                <div className="mt-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Buffer Check</span>
                    <span
                      className={`font-semibold ${
                        safety.safeToLend === false ? 'text-[#E76F51]' : 'text-[#168A68]'
                      }`}
                    >
                      {safety.safeToLend === false ? 'Buffer Warning' : 'Safe to Lend'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E2E8F0] text-center">
                    <div className="p-2 rounded-lg bg-[#F7F7F2]">
                      <div className="text-[10px] text-[#64748B]">Stock</div>
                      <div className="font-mono font-semibold text-[#172B3A]">
                        {safety.currentStock ?? '—'}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-[#F7F7F2]">
                      <div className="text-[10px] text-[#64748B]">Safety Min</div>
                      <div className="font-mono font-semibold text-[#172B3A]">
                        {safety.minimumSafetyStock ?? '—'}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-[#F7F7F2]">
                      <div className="text-[10px] text-[#64748B]">Post-Lend</div>
                      <div className="font-mono font-semibold text-[#168A68]">
                        {safety.postLendBuffer ?? '—'}
                      </div>
                    </div>
                  </div>
                  {safety.explanation && (
                    <p className="text-[#64748B] leading-relaxed">{safety.explanation}</p>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#64748B]">
                  No lender safety-stock readout available.
                </p>
              )}
            </section>
          </div>

          {/* Disputes Record */}
          {disputes.length > 0 && (
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
              <h3 className="font-display text-base font-semibold text-[#172B3A]">
                Dispute Log ({disputes.length})
              </h3>
              <div className="mt-4 space-y-3">
                {disputes.map((d, idx) => (
                  <div
                    key={d.id || d._id || idx}
                    className="p-4 rounded-lg bg-[#F7F7F2] border border-[#E2E8F0] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#172B3A]">{d.reason}</span>
                      <span
                        className={`font-mono uppercase font-semibold ${
                          d.status === 'resolved' ? 'text-[#168A68]' : 'text-[#E76F51]'
                        }`}
                      >
                        {d.status || 'open'}
                      </span>
                    </div>
                    {d.details && <p className="text-[#64748B]">{d.details}</p>}
                    {d.resolution && (
                      <p className="text-[#168A68] pt-1">Resolution: {d.resolution}</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right column: Audit History */}
        <div className="lg:col-span-5">
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#2457E6]" />
              <h2 className="font-display text-base font-semibold text-[#172B3A]">
                Agreement Audit History
              </h2>
            </div>

            {history.length === 0 ? (
              <p className="mt-4 text-sm text-[#64748B]">No agreement events logged yet.</p>
            ) : (
              <ol className="mt-5 space-y-5 relative before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-[#E2E8F0]">
                {history.map((entry, idx) => (
                  <motion.li
                    key={entry.id || entry._id || idx}
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                      duration: prefersReduced ? 0.12 : 0.3,
                      delay: prefersReduced ? 0 : Math.min(idx, 10) * 0.045,
                      ease: EASE_OUT_EXPO,
                    }}
                    className="relative pl-6"
                  >
                    <span className="absolute left-0 top-1.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-[#2457E6]" />
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-[#172B3A]">
                        {entry.action || entry.event || LENDING_STATUS_LABELS[entry.status] || 'Update'}
                      </span>
                      <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                        {formatDateTime(entry.timestamp || entry.createdAt)}
                      </span>
                    </div>
                    {entry.note && (
                      <p className="mt-1 text-xs text-[#64748B] leading-relaxed">{entry.note}</p>
                    )}
                    {entry.actor && (
                      <div className="mt-1 text-[11px] text-[#64748B]">By {entry.actor}</div>
                    )}
                  </motion.li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      {/* Action Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(dialog)}
        title={dialog?.title || ''}
        description={dialog?.description || ''}
        confirmLabel={dialog?.confirmLabel || 'Confirm'}
        tone={dialog?.tone || 'cobalt'}
        busy={busy}
        onCancel={() => {
          setDialog(null);
          setActionError(null);
        }}
        onConfirm={handleConfirmDialog}
      >
        <div className="space-y-3">
          {(dialog?.key === 'dispatch' || dialog?.key === 'dispatch_replacement') && (
            <div>
              <label className="block text-xs font-medium text-[#172B3A] mb-1">
                Courier / Gate Pass Reference
              </label>
              <input
                type="text"
                value={trackingRef}
                onChange={(e) => setTrackingRef(e.target.value)}
                placeholder="e.g. MIDC-COURIER-4410"
                className="w-full px-3 py-2 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
              />
            </div>
          )}

          {dialog?.key === 'commit_replacement' && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#172B3A] mb-1">
                  OEM / Vendor Purchase Order Number *
                </label>
                <input
                  type="text"
                  required
                  value={poNumber}
                  onChange={(e) => setPoNumber(e.target.value)}
                  placeholder="e.g. PO-NAG-2026-9081"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172B3A] mb-1">
                  Expected Delivery Date
                </label>
                <input
                  type="date"
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
                />
              </div>
            </>
          )}

          {dialog?.key === 'create_dispute' && (
            <div>
              <label className="block text-xs font-medium text-[#172B3A] mb-1">
                Dispute Reason *
              </label>
              <input
                type="text"
                required
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="e.g. Part tolerance mismatch on delivered replacement"
                className="w-full px-3 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1">
              {dialog?.key === 'resolve_dispute' ? 'Resolution Summary *' : 'Operational Note'}
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                dialog?.key === 'resolve_dispute'
                  ? 'Describe how both facilities resolved the issue…'
                  : 'Optional note for the audit trail…'
              }
              className="w-full px-3 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>
        </div>
      </ConfirmDialog>
    </StaggerContainer>
  );
}

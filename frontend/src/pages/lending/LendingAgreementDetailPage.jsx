import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  acceptLendingAgreement,
  cancelLendingAgreement,
  confirmLendingReceipt,
  dispatchLendingAgreement,
  dispatchReplacementDelivery,
  getLendingAgreement,
  getLendingHistory,
  getLendingInventorySafety,
  getLendingRiskAssessment,
  receiveReplacementDelivery,
  recordReplacementCommitment,
  rejectLendingAgreement,
  verifyReplacementDelivery,
} from '../../api/lendingApi.js';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.jsx';
import { Dialog } from '../../components/ui/dialog.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Input } from '../../components/ui/input.jsx';
import { Label } from '../../components/ui/label.jsx';
import { PageSkeleton } from '../../components/ui/skeleton.jsx';
import { Textarea } from '../../components/ui/textarea.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  formatDate,
  formatDateTime,
  formatINR,
  formatStatusLabel,
  getStatusVariant,
} from '../../lib/formatters.js';

export function LendingAgreementDetailPage() {
  const { id } = useParams();
  const { user, organization } = useAuth();
  const { toast } = useToast();

  const [agreement, setAgreement] = useState(null);
  const [history, setHistory] = useState([]);
  const [risk, setRisk] = useState(null);
  const [safety, setSafety] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [acting, setActing] = useState(false);

  // Action modals
  const [rejectModal, setRejectModal] = useState(null); // 'reject' | 'cancel'
  const [reasonText, setReasonText] = useState('');
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poRef, setPoRef] = useState('');
  const [dealerRef, setDealerRef] = useState('');
  const [repDispatchOpen, setRepDispatchOpen] = useState(false);
  const [repQty, setRepQty] = useState('1');
  const [repTracking, setRepTracking] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [agDoc, hist, riskRes, safetyRes] = await Promise.all([
        getLendingAgreement(id),
        getLendingHistory(id).catch(() => []),
        getLendingRiskAssessment(id).catch(() => null),
        getLendingInventorySafety(id).catch(() => null),
      ]);
      setAgreement(agDoc);
      setHistory(hist);
      setRisk(riskRes || agDoc.riskAssessmentSnapshot || null);
      setSafety(safetyRes || agDoc.inventorySafetySnapshot || null);
      setRepQty(String(agDoc.quantity || 1));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <PageSkeleton />;

  if (error || !agreement) {
    return (
      <div className="space-y-4">
        <Link
          to="/lending-agreements"
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Lending Agreements
        </Link>
        <ErrorBanner
          title="Unable to load lending agreement"
          message={error?.message || 'Agreement not found'}
          onRetry={loadData}
        />
      </div>
    );
  }

  const userOrgId = organization?._id;
  const lenderOrg =
    typeof agreement.lenderOrganizationId === 'object' ? agreement.lenderOrganizationId : null;
  const borrowerOrg =
    typeof agreement.borrowerOrganizationId === 'object' ? agreement.borrowerOrganizationId : null;
  const lenderOrgId = lenderOrg?._id || agreement.lenderOrganizationId;
  const borrowerOrgId = borrowerOrg?._id || agreement.borrowerOrganizationId;

  const isLender = user?.role === 'admin' || (userOrgId && userOrgId === lenderOrgId);
  const isBorrower = user?.role === 'admin' || (userOrgId && userOrgId === borrowerOrgId);

  const runAction = async (fn, successMsg) => {
    setActing(true);
    try {
      await fn();
      toast({ variant: 'success', title: successMsg });
      loadData();
    } catch (err) {
      toast({ variant: 'error', title: 'Action failed', description: err.message });
    } finally {
      setActing(false);
    }
  };

  const lenderAccepted = Boolean(agreement.lenderAcceptance?.accepted);
  const borrowerAccepted = Boolean(agreement.borrowerAcceptance?.accepted);
  const canLenderAccept =
    isLender && agreement.status === 'pending_acceptance' && !lenderAccepted;
  const canBorrowerAccept =
    isBorrower && agreement.status === 'pending_acceptance' && !borrowerAccepted;

  const deliveries = agreement.replacementDeliveries || [];

  const riskClass = String(risk?.riskClassification || 'UNKNOWN').toUpperCase();
  const riskVariant =
    riskClass === 'LOW'
      ? 'success'
      : riskClass === 'HIGH' || riskClass === 'CRITICAL'
        ? 'danger'
        : 'warning';

  const safetyClass = String(safety?.safetyClassification || 'UNKNOWN').toUpperCase();
  const safetyVariant =
    safetyClass === 'SAFE'
      ? 'success'
      : safetyClass === 'UNSAFE'
        ? 'danger'
        : 'warning';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link
            to="/lending-agreements"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Lending Agreements
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-semibold tracking-tight text-slate-900">
              {agreement.agreementCode}
            </h1>
            <Badge variant={agreement.isOverdue ? 'danger' : getStatusVariant(agreement.status)}>
              {agreement.isOverdue ? 'Overdue' : formatStatusLabel(agreement.status)}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {agreement.componentName} ({agreement.quantity} {agreement.unit || 'pcs'}) · Est. value:{' '}
            {formatINR(agreement.estimatedReplacementValue)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData}>
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>

          {canLenderAccept && (
            <Button
              size="sm"
              disabled={acting}
              onClick={() =>
                runAction(
                  () =>
                    acceptLendingAgreement(agreement._id, {
                      agreementVersion: agreement.agreementVersion,
                      party: 'lender',
                    }),
                  'Lender acceptance recorded'
                )
              }
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Accept as Lender
            </Button>
          )}

          {canBorrowerAccept && (
            <Button
              size="sm"
              disabled={acting}
              onClick={() =>
                runAction(
                  () =>
                    acceptLendingAgreement(agreement._id, {
                      agreementVersion: agreement.agreementVersion,
                      party: 'borrower',
                    }),
                  'Borrower acceptance recorded'
                )
              }
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Accept as Borrower
            </Button>
          )}

          {agreement.status === 'pending_acceptance' && (
            <>
              <Button variant="destructive" size="sm" onClick={() => setRejectModal('reject')}>
                Reject
              </Button>
              <Button variant="outline" size="sm" onClick={() => setRejectModal('cancel')}>
                Cancel
              </Button>
            </>
          )}

          {isLender && agreement.status === 'active' && (
            <Button
              size="sm"
              disabled={acting}
              onClick={() =>
                runAction(() => dispatchLendingAgreement(agreement._id, {}), 'Component dispatched')
              }
            >
              Mark Dispatched
            </Button>
          )}

          {isBorrower && agreement.status === 'dispatched' && (
            <Button
              size="sm"
              disabled={acting}
              onClick={() =>
                runAction(
                  () =>
                    confirmLendingReceipt(agreement._id, {
                      receivedQuantity: agreement.quantity,
                      condition: 'good',
                    }),
                  'Physical receipt confirmed'
                )
              }
            >
              Confirm Receipt
            </Button>
          )}

          {isBorrower &&
            ['received', 'replacement_pending', 'overdue'].includes(agreement.status) && (
              <>
                <Button variant="outline" size="sm" onClick={() => setPoModalOpen(true)}>
                  Record Replacement PO
                </Button>
                <Button size="sm" onClick={() => setRepDispatchOpen(true)}>
                  Dispatch Replacement
                </Button>
              </>
            )}
        </div>
      </div>

      {/* Prominent Replacement Commitment Banner */}
      <section className="rounded-md border border-amber-300 bg-amber-50/70 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
              Replacement Commitment
            </p>
            <h2 className="mt-0.5 text-base font-semibold text-slate-900">
              {formatStatusLabel(agreement.replacementTerms?.method || 'identical_new')} · Due{' '}
              {formatDate(agreement.replacementDeadline)}
            </h2>
            <p className="mt-1 text-xs text-slate-700">
              {agreement.replacementTerms?.requireOriginalPackaging
                ? 'Original manufacturer packaging required. '
                : ''}
              {agreement.replacementTerms?.allowApprovedEquivalent
                ? 'Approved equivalent permitted. '
                : ''}
              {agreement.replacementTerms?.notes || ''}
            </p>
          </div>
          <div className="text-left sm:text-right text-xs">
            <span className="block text-slate-500">Mutual Acceptance</span>
            <span className="font-medium text-slate-900">
              Lender: {lenderAccepted ? 'Accepted' : 'Pending'} · Borrower:{' '}
              {borrowerAccepted ? 'Accepted' : 'Pending'}
            </span>
          </div>
        </div>
      </section>

      {/* Rejection / Cancellation Reason if present */}
      {(agreement.rejectionReason || agreement.cancellationReason) && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <p className="font-semibold">
            {agreement.rejectionReason ? 'Rejection Reason' : 'Cancellation Reason'}
          </p>
          <p className="mt-0.5">{agreement.rejectionReason || agreement.cancellationReason}</p>
        </div>
      )}

      {/* Parties, Risk Assessment & Inventory Safety */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Parties &amp; Part Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <span className="text-slate-500 block">Lender Organization</span>
              <span className="font-semibold text-slate-900">{lenderOrg?.name || lenderOrgId}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Borrower Organization</span>
              <span className="font-semibold text-slate-900">
                {borrowerOrg?.name || borrowerOrgId}
              </span>
            </div>
            <div className="border-t border-slate-100 pt-2.5 grid grid-cols-2 gap-2">
              <div>
                <span className="text-slate-500 block">Category</span>
                <span className="font-medium text-slate-900">{agreement.category}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Part Number</span>
                <span className="font-mono font-medium text-slate-900">
                  {agreement.partNumber || '—'}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 text-slate-600" aria-hidden="true" />
                Explainable Lending Risk
              </span>
              {risk && (
                <Badge variant={riskVariant}>
                  {formatStatusLabel(riskClass)}
                  {typeof risk.riskScore === 'number' ? ` (${risk.riskScore}/100)` : ''}
                </Badge>
              )}
            </CardTitle>
            <CardDescription>Deterministic rules-based borrower risk evaluation.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {!risk ? (
              <p className="text-slate-500">Risk assessment unavailable.</p>
            ) : (
              <>
                {risk.dataConfidence && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Data confidence</span>
                    <span className="font-medium text-slate-900">
                      {formatStatusLabel(risk.dataConfidence)} ({risk.completedAgreementsCount ?? 0} completed)
                    </span>
                  </div>
                )}
                {Array.isArray(risk.positiveFactors) && risk.positiveFactors.length > 0 && (
                  <ul className="space-y-1 border-t border-slate-100 pt-2">
                    {risk.positiveFactors.map((f, i) => (
                      <li key={`pos-${i}`} className="text-[11px] text-emerald-800">
                        • {f.description} ({f.impact})
                      </li>
                    ))}
                  </ul>
                )}
                {Array.isArray(risk.negativeFactors) && risk.negativeFactors.length > 0 && (
                  <ul className="space-y-1 border-t border-slate-100 pt-2">
                    {risk.negativeFactors.map((f, i) => (
                      <li key={`neg-${i}`} className="text-[11px] text-amber-900">
                        • {f.description} (+{f.impact})
                      </li>
                    ))}
                  </ul>
                )}
                {Array.isArray(risk.recommendedSafeguards) && risk.recommendedSafeguards.length > 0 && (
                  <div className="rounded bg-slate-50 border border-slate-200 p-2 text-[11px] text-slate-700 space-y-1">
                    <span className="font-semibold text-slate-800 block">Recommended Safeguards:</span>
                    {risk.recommendedSafeguards.map((s, idx) => (
                      <p key={idx}>• {s}</p>
                    ))}
                  </div>
                )}
                {risk.heuristicNotice && (
                  <p className="text-[10px] text-slate-500 italic">{risk.heuristicNotice}</p>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-slate-600" aria-hidden="true" />
                Lender Inventory Safety
              </span>
              {safety && <Badge variant={safetyVariant}>{formatStatusLabel(safetyClass)}</Badge>}
            </CardTitle>
            <CardDescription>Checks lender safety stock before dispatch.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {!safety ? (
              <p className="text-slate-500">Safety evaluation unavailable.</p>
            ) : (
              <>
                {safety.blocksActivation && (
                  <div className="rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-800">
                    Activation blocked by hard safety stock limit.
                  </div>
                )}
                {safety.projectedUnreservedAfterDispatch !== undefined && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Projected unreserved after dispatch</span>
                    <span className="font-semibold text-slate-900">
                      {safety.projectedUnreservedAfterDispatch}
                    </span>
                  </div>
                )}
                {safety.minimumSafetyStock !== undefined && safety.minimumSafetyStock !== null && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Minimum safety stock</span>
                    <span className="font-semibold text-slate-900">{safety.minimumSafetyStock}</span>
                  </div>
                )}
                {safety.explanation && <p className="text-[11px] text-slate-600">{safety.explanation}</p>}
                {safety.recommendedAction && (
                  <p className="rounded bg-slate-50 border border-slate-200 p-2 text-[11px] text-slate-700">
                    {safety.recommendedAction}
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Replacement Deliveries & Audit History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Replacement Deliveries ({deliveries.length})</CardTitle>
            <CardDescription>
              Lender receives and verifies compatibility before inventory is credited.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {deliveries.length === 0 ? (
              <p className="text-slate-500">No replacement deliveries dispatched yet.</p>
            ) : (
              deliveries.map((del) => (
                <div
                  key={del.deliveryId}
                  className="rounded-md border border-slate-200 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {del.deliveryId} · {del.quantity} {agreement.unit || 'pcs'}
                    </span>
                    <Badge variant={getStatusVariant(del.verificationStatus)}>
                      {formatStatusLabel(del.verificationStatus)}
                    </Badge>
                  </div>
                  <p className="text-slate-600">
                    {del.componentName} {del.partNumber ? `(${del.partNumber})` : ''}
                  </p>

                  {isLender && del.verificationStatus === 'dispatched' && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={acting}
                      onClick={() =>
                        runAction(
                          () =>
                            receiveReplacementDelivery(agreement._id, {
                              deliveryId: del.deliveryId,
                              receivedQuantity: del.quantity,
                            }),
                          'Replacement delivery marked received'
                        )
                      }
                    >
                      Confirm Physical Receipt
                    </Button>
                  )}

                  {isLender && del.verificationStatus === 'received_pending_verification' && (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={acting}
                        onClick={() =>
                          runAction(
                            () =>
                              verifyReplacementDelivery(agreement._id, {
                                deliveryId: del.deliveryId,
                                decision: 'accept',
                              }),
                            'Replacement verified & inventory credited'
                          )
                        }
                      >
                        Verify &amp; Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={acting}
                        onClick={() =>
                          runAction(
                            () =>
                              verifyReplacementDelivery(agreement._id, {
                                deliveryId: del.deliveryId,
                                decision: 'reject',
                                rejectionReason: 'Rejected during lender inspection',
                              }),
                            'Replacement rejected'
                          )
                        }
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Agreement Audit History ({history.length})</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {history.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No history recorded.</p>
            ) : (
              <ol className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {history.map((entry, idx) => (
                  <li key={idx} className="flex items-start justify-between gap-4 px-5 py-3 text-xs">
                    <div>
                      <p className="font-medium text-slate-900">
                        {formatStatusLabel(entry.eventType)}
                      </p>
                      {(entry.reason || entry.note) && (
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {entry.reason || entry.note}
                        </p>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateTime(entry.timestamp)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Reject / Cancel Dialog */}
      <Dialog
        open={Boolean(rejectModal)}
        onClose={() => !acting && setRejectModal(null)}
        title={rejectModal === 'reject' ? 'Reject Agreement' : 'Cancel Agreement'}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setRejectModal(null)}>
              Back
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={acting}
              onClick={() =>
                runAction(
                  () =>
                    rejectModal === 'reject'
                      ? rejectLendingAgreement(agreement._id, reasonText.trim() || 'Rejected by participant')
                      : cancelLendingAgreement(agreement._id, reasonText.trim() || 'Cancelled prior to dispatch'),
                  rejectModal === 'reject' ? 'Agreement rejected' : 'Agreement cancelled'
                ).then(() => {
                  setRejectModal(null);
                  setReasonText('');
                })
              }
            >
              Confirm
            </Button>
          </>
        }
      >
        <div className="space-y-1.5">
          <Label htmlFor="ag-reason" required>
            Reason
          </Label>
          <Textarea
            id="ag-reason"
            rows={2}
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
          />
        </div>
      </Dialog>

      {/* Record Replacement PO Modal */}
      <Dialog
        open={poModalOpen}
        onClose={() => !acting && setPoModalOpen(false)}
        title="Record Replacement Commitment"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setPoModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={acting}
              onClick={() =>
                runAction(
                  () =>
                    recordReplacementCommitment(agreement._id, {
                      purchaseReference: poRef.trim(),
                      supplierOrDealerReference: dealerRef.trim(),
                    }),
                  'Replacement commitment recorded'
                ).then(() => setPoModalOpen(false))
              }
            >
              Save Commitment
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="po-ref">Purchase Order / Reference</Label>
            <Input
              id="po-ref"
              placeholder="e.g., PO-2026-0412"
              value={poRef}
              onChange={(e) => setPoRef(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dealer-ref">Dealer / Supplier Name</Label>
            <Input
              id="dealer-ref"
              placeholder="e.g., Central India Bearings"
              value={dealerRef}
              onChange={(e) => setDealerRef(e.target.value)}
            />
          </div>
        </div>
      </Dialog>

      {/* Dispatch Replacement Modal */}
      <Dialog
        open={repDispatchOpen}
        onClose={() => !acting && setRepDispatchOpen(false)}
        title="Dispatch Replacement Delivery"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setRepDispatchOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={acting}
              onClick={() =>
                runAction(
                  () =>
                    dispatchReplacementDelivery(agreement._id, {
                      quantity: Number(repQty),
                      componentName: agreement.componentName,
                      manufacturer: agreement.manufacturer,
                      partNumber: agreement.partNumber,
                      category: agreement.category,
                      trackingReference: repTracking.trim(),
                    }),
                  'Replacement dispatched to lender'
                ).then(() => setRepDispatchOpen(false))
              }
            >
              {acting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Dispatch Replacement
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="rep-qty" required>
              Quantity dispatched
            </Label>
            <Input
              id="rep-qty"
              type="number"
              min="1"
              step="1"
              value={repQty}
              onChange={(e) => setRepQty(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rep-track">Tracking / Challan Reference</Label>
            <Input
              id="rep-track"
              placeholder="Optional delivery reference"
              value={repTracking}
              onChange={(e) => setRepTracking(e.target.value)}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}

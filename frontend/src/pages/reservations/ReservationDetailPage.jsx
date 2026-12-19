import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Handshake, Loader2, RotateCw, XCircle } from 'lucide-react';
import {
  acceptReservation,
  cancelReservation,
  confirmReservationStock,
  fulfillReservation,
  getReservation,
  getReservationHistory,
  rejectReservation,
} from '../../api/reservationApi.js';
import { CreateLendingDialog } from '../../components/lending/CreateLendingDialog.jsx';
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
import { formatDateTime, formatStatusLabel, getStatusVariant } from '../../lib/formatters.js';

export function ReservationDetailPage() {
  const { id } = useParams();
  const { user, organization } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [reservation, setReservation] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [acting, setActing] = useState(false);

  // Supplier physical confirmation modal
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockQty, setStockQty] = useState('0');
  const [stockAvailable, setStockAvailable] = useState(true);
  const [stockNotes, setStockNotes] = useState('');

  // Reject / Cancel modal
  const [reasonModal, setReasonModal] = useState(null); // { mode: 'reject' | 'cancel' }
  const [reasonText, setReasonText] = useState('');

  // Create Lending Agreement modal
  const [lendingModalOpen, setLendingModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [resDoc, hist] = await Promise.all([
        getReservation(id),
        getReservationHistory(id).catch(() => []),
      ]);
      setReservation(resDoc);
      setHistory(hist);
      setStockQty(String(resDoc.requestedQuantity || 1));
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

  if (error || !reservation) {
    return (
      <div className="space-y-4">
        <Link
          to="/reservations"
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Reservations
        </Link>
        <ErrorBanner
          title="Unable to load reservation"
          message={error?.message || 'Reservation not found'}
          onRetry={loadData}
        />
      </div>
    );
  }

  const userOrgId = organization?._id;
  const supplierOrgId =
    typeof reservation.supplierOrganizationId === 'object'
      ? reservation.supplierOrganizationId?._id
      : reservation.supplierOrganizationId;
  const requesterOrgId =
    typeof reservation.requesterOrganizationId === 'object'
      ? reservation.requesterOrganizationId?._id
      : reservation.requesterOrganizationId;

  const isSupplier = user?.role === 'admin' || (userOrgId && userOrgId === supplierOrgId);
  const isParticipant =
    user?.role === 'admin' || (userOrgId && (userOrgId === supplierOrgId || userOrgId === requesterOrgId));

  const isPending = reservation.status === 'pending';
  const isAccepted = reservation.status === 'accepted';
  const stockConfirmed = Boolean(reservation.physicalStockConfirmation?.confirmed);
  const hasDiscrepancy = Boolean(reservation.physicalStockConfirmation?.discrepancyReported);

  const handleConfirmStock = async (e) => {
    e.preventDefault();
    setActing(true);
    try {
      await confirmReservationStock(reservation._id, {
        isAvailable: stockAvailable,
        confirmedAvailableQuantity: Number(stockQty),
        notes: stockNotes.trim(),
      });
      toast({
        variant: 'success',
        title: 'Physical stock verified',
        description: 'Stock verification recorded on the reservation.',
      });
      setStockModalOpen(false);
      loadData();
    } catch (err) {
      toast({ variant: 'error', title: 'Confirmation failed', description: err.message });
    } finally {
      setActing(false);
    }
  };

  const handleAccept = async () => {
    setActing(true);
    try {
      await acceptReservation(reservation._id, {});
      toast({
        variant: 'success',
        title: 'Reservation accepted',
        description: 'Inventory has been atomically reserved.',
      });
      loadData();
    } catch (err) {
      toast({ variant: 'error', title: 'Cannot accept reservation', description: err.message });
    } finally {
      setActing(false);
    }
  };

  const handleFulfill = async () => {
    setActing(true);
    try {
      await fulfillReservation(reservation._id, {});
      toast({
        variant: 'success',
        title: 'Reservation fulfilled',
        description: 'Stock has been deducted and the reservation is complete.',
      });
      loadData();
    } catch (err) {
      toast({ variant: 'error', title: 'Cannot fulfill reservation', description: err.message });
    } finally {
      setActing(false);
    }
  };

  const handleReasonSubmit = async (e) => {
    e.preventDefault();
    if (!reasonModal) return;
    setActing(true);
    try {
      if (reasonModal.mode === 'reject') {
        await rejectReservation(reservation._id, { reason: reasonText.trim() });
        toast({ variant: 'info', title: 'Reservation rejected' });
      } else {
        await cancelReservation(reservation._id, {
          reason: reasonText.trim() || 'Cancelled by participant',
        });
        toast({ variant: 'info', title: 'Reservation cancelled & hold released' });
      }
      setReasonModal(null);
      setReasonText('');
      loadData();
    } catch (err) {
      toast({ variant: 'error', title: 'Action failed', description: err.message });
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link
            to="/reservations"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Reservations
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-semibold tracking-tight text-slate-900">
              {reservation.reservationCode}
            </h1>
            <Badge variant={getStatusVariant(reservation.status)}>
              {formatStatusLabel(reservation.status)}
            </Badge>
            <Badge variant="secondary">{formatStatusLabel(reservation.reservationType)}</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Emergency Request: <span className="font-mono">{reservation.requestCode || '—'}</span> ·
            Hold State: {formatStatusLabel(reservation.inventoryHoldState || 'none')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData}>
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>

          {isSupplier && isPending && (
            <>
              <Button variant="outline" size="sm" onClick={() => setStockModalOpen(true)}>
                Confirm Physical Stock
              </Button>
              <Button
                size="sm"
                onClick={handleAccept}
                disabled={acting || !stockConfirmed || hasDiscrepancy}
                title={
                  !stockConfirmed
                    ? 'Confirm physical stock first'
                    : hasDiscrepancy
                      ? 'Resolve stock discrepancy first'
                      : undefined
                }
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Accept &amp; Reserve
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setReasonModal({ mode: 'reject' })}
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Reject
              </Button>
            </>
          )}

          {isAccepted && reservation.reservationType === 'lending_candidate' && (
            <Button size="sm" onClick={() => setLendingModalOpen(true)}>
              <Handshake className="h-3.5 w-3.5" aria-hidden="true" />
              Create Lending Agreement
            </Button>
          )}

          {isSupplier && isAccepted && reservation.reservationType !== 'lending_candidate' && (
            <Button size="sm" onClick={handleFulfill} disabled={acting}>
              Fulfill &amp; Deduct Stock
            </Button>
          )}

          {isParticipant && (isPending || isAccepted) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReasonModal({ mode: 'cancel' })}
            >
              Cancel Reservation
            </Button>
          )}
        </div>
      </div>

      {/* Details & Expiration */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Reservation Details</CardTitle>
            <CardDescription>Quantity, hold window, and physical confirmation status.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-slate-500">Requested Quantity</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {reservation.requestedQuantity}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Reserved Quantity</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {reservation.reservedQuantity ?? 0}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Created At</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {formatDateTime(reservation.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Expires At</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {reservation.expiresAt ? formatDateTime(reservation.expiresAt) : 'No active expiry'}
                </dd>
              </div>
            </dl>

            <div className="border-t border-slate-100 pt-3">
              <p className="font-semibold text-slate-700 mb-1">Physical Stock Verification</p>
              {stockConfirmed ? (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 space-y-1">
                  <p>
                    Status:{' '}
                    <Badge variant={hasDiscrepancy ? 'warning' : 'success'}>
                      {hasDiscrepancy ? 'Discrepancy Reported' : 'Verified Available'}
                    </Badge>
                  </p>
                  <p className="text-slate-600">
                    Confirmed available quantity:{' '}
                    <strong>{reservation.physicalStockConfirmation.confirmedAvailableQuantity}</strong>
                  </p>
                  {reservation.physicalStockConfirmation.notes && (
                    <p className="text-slate-500">{reservation.physicalStockConfirmation.notes}</p>
                  )}
                </div>
              ) : (
                <p className="text-slate-500">
                  Awaiting supplier physical rack verification before reservation can be accepted.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Audit History ({history.length})</CardTitle>
            <CardDescription>Immutable backend state transitions for this reservation.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {history.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No history events recorded.</p>
            ) : (
              <ol className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {history.map((entry, idx) => (
                  <li key={idx} className="flex items-start justify-between gap-4 px-5 py-3 text-xs">
                    <div>
                      <p className="font-medium text-slate-900">
                        {formatStatusLabel(entry.eventType)}
                      </p>
                      {entry.reason && <p className="mt-0.5 text-[11px] text-slate-600">{entry.reason}</p>}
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

      {/* Confirm Stock Modal */}
      <Dialog
        open={stockModalOpen}
        onClose={() => !acting && setStockModalOpen(false)}
        title="Confirm Physical Stock"
        description="Verify the actual physical quantity on the shelf before accepting this reservation."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setStockModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" type="submit" form="confirm-stock-form" disabled={acting}>
              {acting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Confirm Stock
            </Button>
          </>
        }
      >
        <form id="confirm-stock-form" onSubmit={handleConfirmStock} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="conf-qty" required>
              Physically available quantity
            </Label>
            <Input
              id="conf-qty"
              type="number"
              min="0"
              step="1"
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={stockAvailable}
              onChange={(e) => setStockAvailable(e.target.checked)}
              className="h-4 w-4 accent-amber-600"
            />
            Item is physically in good condition and available
          </label>
          <div className="space-y-1.5">
            <Label htmlFor="conf-notes">Verification notes</Label>
            <Textarea
              id="conf-notes"
              rows={2}
              placeholder="e.g., Verified rack B4, original SKF packaging intact"
              value={stockNotes}
              onChange={(e) => setStockNotes(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      {/* Reject / Cancel Modal */}
      <Dialog
        open={Boolean(reasonModal)}
        onClose={() => !acting && setReasonModal(null)}
        title={reasonModal?.mode === 'reject' ? 'Reject Reservation' : 'Cancel Reservation'}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setReasonModal(null)}>
              Back
            </Button>
            <Button
              variant="destructive"
              size="sm"
              type="submit"
              form="reason-form"
              disabled={acting}
            >
              {acting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Confirm
            </Button>
          </>
        }
      >
        <form id="reason-form" onSubmit={handleReasonSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="res-reason" required={reasonModal?.mode === 'reject'}>
              Reason
            </Label>
            <Textarea
              id="res-reason"
              rows={2}
              placeholder="Provide reason..."
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <CreateLendingDialog
        open={lendingModalOpen}
        onClose={() => setLendingModalOpen(false)}
        reservation={reservation}
        onCreated={(agreement) => {
          toast({
            variant: 'success',
            title: 'Lending agreement created',
            description: `${agreement.agreementCode} is now pending mutual acceptance.`,
          });
          navigate(`/lending-agreements/${agreement._id}`);
        }}
      />
    </div>
  );
}

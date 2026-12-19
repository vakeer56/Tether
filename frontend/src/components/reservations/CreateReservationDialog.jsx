import { useEffect, useState } from 'react';
import { Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import { listEmergencyRequests } from '../../api/emergencyRequestApi.js';
import {
  createReservation,
  generateMatches,
  listMatches,
} from '../../api/reservationApi.js';
import { Badge } from '../ui/badge.jsx';
import { Button } from '../ui/button.jsx';
import { Dialog } from '../ui/dialog.jsx';
import { ErrorBanner } from '../ui/error-banner.jsx';
import { Input } from '../ui/input.jsx';
import { Label } from '../ui/label.jsx';
import { Select } from '../ui/select.jsx';
import { Textarea } from '../ui/textarea.jsx';
import { formatINR, formatStatusLabel } from '../../lib/formatters.js';

function getMatchClassification(match) {
  return match?.compatibilityClassification || match?.classification || '';
}

function getMatchSupplierName(match) {
  return match?.supplierName || match?.organizationName || match?.supplierSnapshot?.name || 'Supplier';
}

function getMatchPartName(match) {
  return (
    match?.partName ||
    match?.component?.partName ||
    match?.inventorySnapshot?.partName ||
    'Component'
  );
}

function getMatchAvailableQty(match) {
  return (
    match?.availableShareableQuantity ??
    match?.availableQuantity ??
    match?.inventorySnapshot?.availableQuantity ??
    null
  );
}

function getMatchPrice(match) {
  return match?.price ?? match?.component?.price ?? match?.inventorySnapshot?.price ?? null;
}

export function CreateReservationDialog({
  open,
  onClose,
  onCreated,
  initialRequest = null,
  initialSupplier = null,
}) {
  const isPrepopulated = Boolean(initialRequest && initialSupplier);

  const [requests, setRequests] = useState([]);
  const [selectedRequestId, setSelectedRequestId] = useState('');
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [reservationType, setReservationType] = useState('lending_candidate');
  const [requestedQuantity, setRequestedQuantity] = useState('1');
  const [engineeringApprovalConfirmed, setEngineeringApprovalConfirmed] = useState(false);
  const [engineeringApprovalNotes, setEngineeringApprovalNotes] = useState('');
  const [requesterNotes, setRequesterNotes] = useState('');

  const [loadingRequests, setLoadingRequests] = useState(false);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setEngineeringApprovalConfirmed(false);
    setEngineeringApprovalNotes('');
    setRequesterNotes('');

    if (isPrepopulated) {
      setSelectedRequestId(initialRequest._id);
      setSelectedMatchId(String(initialSupplier.matchResultId || ''));
      const defaultQty =
        initialRequest.confirmedRequirements?.quantity ||
        initialRequest.quantity ||
        initialSupplier.requiredQuantity ||
        1;
      setRequestedQuantity(String(defaultQty));
      // Default to purchase for dealers, lending_candidate for factories
      setReservationType(
        initialSupplier.organizationType === 'dealer' ? 'purchase' : 'lending_candidate'
      );
      return;
    }

    setMatches([]);
    setSelectedMatchId('');
    setLoadingRequests(true);

    listEmergencyRequests({ status: 'confirmed', limit: 50 })
      .then((res) => {
        const items = res?.items || [];
        setRequests(items);
        if (items.length > 0) {
          setSelectedRequestId(items[0]._id);
          setRequestedQuantity(String(items[0].quantity || 1));
        } else {
          setSelectedRequestId('');
        }
      })
      .catch((err) => setError(err))
      .finally(() => setLoadingRequests(false));
  }, [open, isPrepopulated, initialRequest, initialSupplier]);

  useEffect(() => {
    if (!open || isPrepopulated || !selectedRequestId) return;
    setLoadingMatches(true);
    setError(null);

    listMatches(selectedRequestId, { limit: 20 })
      .then(async (res) => {
        let list = [
          ...(res?.matches || []),
          ...(res?.unverifiedAlternatives || []),
        ];
        if (list.length === 0) {
          const gen = await generateMatches(selectedRequestId, {});
          list = [
            ...(gen?.matches || []),
            ...(gen?.unverifiedAlternatives || []),
          ];
        }
        setMatches(list);
        setSelectedMatchId(list[0]?._id || '');
      })
      .catch((err) => setError(err))
      .finally(() => setLoadingMatches(false));
  }, [open, isPrepopulated, selectedRequestId]);

  const activeCandidate = isPrepopulated
    ? initialSupplier
    : matches.find((m) => m._id === selectedMatchId);

  const activeClassification = getMatchClassification(activeCandidate);
  const requiresEngApproval = Boolean(
    activeCandidate &&
      (activeCandidate.requiresEngineeringApproval ||
        ['compatible_alternative', 'unverified_alternative'].includes(activeClassification))
  );

  const handleRefreshMatches = async () => {
    if (!selectedRequestId) return;
    setLoadingMatches(true);
    setError(null);
    try {
      const gen = await generateMatches(selectedRequestId, {});
      const list = [
        ...(gen?.matches || []),
        ...(gen?.unverifiedAlternatives || []),
      ];
      setMatches(list);
      setSelectedMatchId(list[0]?._id || '');
    } catch (err) {
      setError(err);
    } finally {
      setLoadingMatches(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (!selectedRequestId || !selectedMatchId) {
      setError({ message: 'Select a confirmed emergency request and a matching supplier.' });
      return;
    }

    const qty = Number(requestedQuantity);
    if (!Number.isInteger(qty) || qty < 1) {
      setError({ message: 'Requested quantity must be a positive integer.' });
      return;
    }

    if (requiresEngApproval && !engineeringApprovalConfirmed) {
      setError({
        message: 'Engineering approval confirmation is required for alternative components.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `res-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const result = await createReservation(
        {
          emergencyRequestId: selectedRequestId,
          matchResultId: selectedMatchId,
          requestedQuantity: qty,
          reservationType,
          engineeringApprovalConfirmed,
          engineeringApprovalNotes: engineeringApprovalNotes.trim(),
          requesterNotes: requesterNotes.trim(),
        },
        idempotencyKey
      );
      onCreated?.(result.reservation);
      onClose?.();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => !submitting && onClose?.()}
      title="Request Supplier Reservation"
      description={
        isPrepopulated
          ? `Reserve inventory from ${getMatchSupplierName(initialSupplier)} for ${initialRequest.requestId}.`
          : 'Select a confirmed emergency request and a compatible supplier match.'
      }
      className="max-w-2xl"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            size="sm"
            type="submit"
            form="create-reservation-form"
            disabled={submitting || !selectedRequestId || !selectedMatchId}
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Submit Reservation Request
          </Button>
        </>
      }
    >
      <form
        id="create-reservation-form"
        onSubmit={handleSubmit}
        className="max-h-[68vh] overflow-y-auto pr-1 space-y-4"
      >
        {error && (
          <ErrorBanner
            title="Cannot create reservation"
            message={error.message}
            details={error.details}
          />
        )}

        {isPrepopulated ? (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-semibold text-slate-900">
                {initialRequest.requestId}
              </span>
              <Badge variant={activeClassification === 'exact' ? 'success' : 'warning'}>
                {formatStatusLabel(activeClassification)}
              </Badge>
            </div>
            <div>
              <p className="font-semibold text-slate-900">
                {getMatchPartName(initialSupplier)}
                {initialSupplier.component?.partNumber
                  ? ` (${initialSupplier.component.partNumber})`
                  : ''}
              </p>
              <p className="text-slate-600 mt-0.5">
                Supplier: <strong>{getMatchSupplierName(initialSupplier)}</strong>
                {initialSupplier.distanceKm != null
                  ? ` · ${Number(initialSupplier.distanceKm).toFixed(1)} km`
                  : ''}
                {getMatchAvailableQty(initialSupplier) != null
                  ? ` · Available: ${getMatchAvailableQty(initialSupplier)} ${initialSupplier.component?.unit || 'pcs'}`
                  : ''}
                {getMatchPrice(initialSupplier) != null
                  ? ` · ${formatINR(getMatchPrice(initialSupplier))}`
                  : ''}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="res-req" required>
                Confirmed Emergency Request
              </Label>
              {loadingRequests ? (
                <p className="text-xs text-slate-500">Loading confirmed requests...</p>
              ) : requests.length === 0 ? (
                <p className="rounded border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                  No confirmed emergency requests found. Confirm an emergency request first before creating a reservation.
                </p>
              ) : (
                <Select
                  id="res-req"
                  value={selectedRequestId}
                  onChange={(e) => {
                    const req = requests.find((r) => r._id === e.target.value);
                    setSelectedRequestId(e.target.value);
                    if (req?.quantity) setRequestedQuantity(String(req.quantity));
                  }}
                >
                  {requests.map((req) => (
                    <option key={req._id} value={req._id}>
                      {req.requestId} — {req.componentName || req.machineName} (qty: {req.quantity})
                    </option>
                  ))}
                </Select>
              )}
            </div>

            {selectedRequestId && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label required>Matched Supplier Candidates</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleRefreshMatches}
                    disabled={loadingMatches}
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${loadingMatches ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Refresh Matches
                  </Button>
                </div>

                {loadingMatches ? (
                  <p className="text-xs text-slate-500">Finding compatible nearby suppliers...</p>
                ) : matches.length === 0 ? (
                  <p className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                    No compatible matches found within the configured search radius.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {matches.map((match) => {
                      const cls = getMatchClassification(match);
                      return (
                        <label
                          key={match._id}
                          className={`flex items-start gap-2.5 rounded-md border p-3 text-xs cursor-pointer transition-colors ${
                            selectedMatchId === match._id
                              ? 'border-amber-600 bg-amber-50/40'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="matchResultId"
                            checked={selectedMatchId === match._id}
                            onChange={() => setSelectedMatchId(match._id)}
                            className="mt-0.5 accent-amber-600"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {getMatchSupplierName(match)} — {getMatchPartName(match)}
                              </span>
                              <Badge variant={cls === 'exact' ? 'success' : 'warning'}>
                                {formatStatusLabel(cls)}
                              </Badge>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-600">
                              {match.distanceKm != null ? `${Number(match.distanceKm).toFixed(1)} km · ` : ''}
                              Available: {getMatchAvailableQty(match) ?? '—'} · Price:{' '}
                              {getMatchPrice(match) != null ? formatINR(getMatchPrice(match)) : 'Not listed'}
                            </p>
                            {match.explanation && (
                              <p className="mt-0.5 text-[11px] text-slate-500">{match.explanation}</p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="res-type" required>
              Reservation type
            </Label>
            <Select
              id="res-type"
              value={reservationType}
              onChange={(e) => setReservationType(e.target.value)}
            >
              <option value="lending_candidate">Replacement-Backed Lending</option>
              <option value="emergency_hold">Emergency Hold</option>
              <option value="purchase">Direct Purchase</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="res-qty" required>
              Requested quantity
            </Label>
            <Input
              id="res-qty"
              type="number"
              min="1"
              max={getMatchAvailableQty(activeCandidate) ?? undefined}
              step="1"
              value={requestedQuantity}
              onChange={(e) => setRequestedQuantity(e.target.value)}
            />
          </div>
        </div>

        {requiresEngApproval && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 space-y-2.5 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <p className="font-medium">
                {activeCandidate?.engineeringApprovalNotice ||
                  'This candidate is not an exact match. Engineering verification is required before reserving.'}
              </p>
            </div>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={engineeringApprovalConfirmed}
                onChange={(e) => setEngineeringApprovalConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-600"
              />
              <span>
                I confirm engineering approval to use this alternative component for the breakdown repair.
              </span>
            </label>
            <Input
              placeholder="Optional engineering approval notes (e.g., tolerance/seal verified)"
              value={engineeringApprovalNotes}
              onChange={(e) => setEngineeringApprovalNotes(e.target.value)}
            />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="res-notes">Notes to supplier</Label>
          <Textarea
            id="res-notes"
            rows={2}
            placeholder="Optional pickup or urgency notes"
            value={requesterNotes}
            onChange={(e) => setRequesterNotes(e.target.value)}
          />
        </div>
      </form>
    </Dialog>
  );
}

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { restoreProduction } from '../../api/emergencyRequestApi.js';
import { BASELINE_SOURCES } from '../../lib/constants.js';
import { Button } from '../ui/button.jsx';
import { Dialog } from '../ui/dialog.jsx';
import { ErrorBanner } from '../ui/error-banner.jsx';
import { Input } from '../ui/input.jsx';
import { Label } from '../ui/label.jsx';
import { Select } from '../ui/select.jsx';
import { Textarea } from '../ui/textarea.jsx';

export function RestoreProductionDialog({ open, onClose, requestDoc, onRestored }) {
  const [outcome, setOutcome] = useState('restored');
  const [humanConfirmation, setHumanConfirmation] = useState(false);
  const [restorationNotes, setRestorationNotes] = useState('');
  const [failureReason, setFailureReason] = useState('');
  const [baselineRecoveryHours, setBaselineRecoveryHours] = useState('');
  const [baselineSource, setBaselineSource] = useState('user_provided');
  const [baselineNotes, setBaselineNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  if (!requestDoc) return null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (!humanConfirmation) {
      setError({ message: 'You must explicitly confirm the restoration status before submitting.' });
      return;
    }

    if (outcome === 'failed_to_restore' && failureReason.trim().length < 5) {
      setError({ message: 'Provide a failure reason (at least 5 characters).' });
      return;
    }

    const payload = {
      humanConfirmation: true,
      outcome,
      restorationNotes: restorationNotes.trim(),
      failureReason: outcome === 'failed_to_restore' ? failureReason.trim() : '',
    };

    if (baselineRecoveryHours.trim() !== '') {
      const hours = Number(baselineRecoveryHours);
      if (Number.isNaN(hours) || hours < 0) {
        setError({ message: 'Baseline recovery hours must be a non-negative number.' });
        return;
      }
      payload.baselineRecoveryHours = hours;
      payload.baselineSource = baselineSource;
      payload.baselineNotes = baselineNotes.trim();
    }

    setSubmitting(true);
    try {
      const result = await restoreProduction(requestDoc._id, payload);
      onRestored?.(result);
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
      title="Confirm Production Restoration"
      description={`Record operational outcome for ${requestDoc.requestId} (${requestDoc.machineName || 'Machine'}).`}
      className="max-w-lg"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            size="sm"
            type="submit"
            form="restore-production-form"
            disabled={submitting || !humanConfirmation}
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Submit Confirmation
          </Button>
        </>
      }
    >
      <form id="restore-production-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <ErrorBanner title="Could not record restoration" message={error.message} details={error.details} />
        )}

        <div className="space-y-1.5">
          <Label htmlFor="restore-outcome" required>
            Outcome
          </Label>
          <Select
            id="restore-outcome"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          >
            <option value="restored">Production Restored</option>
            <option value="failed_to_restore">Failed to Restore (keep request open)</option>
          </Select>
        </div>

        {outcome === 'restored' ? (
          <div className="space-y-1.5">
            <Label htmlFor="restore-notes">Restoration notes</Label>
            <Textarea
              id="restore-notes"
              rows={2}
              placeholder="e.g., Spindle bearing installed and tested under load."
              value={restorationNotes}
              onChange={(e) => setRestorationNotes(e.target.value)}
            />
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="restore-failure" required>
              Failure reason
            </Label>
            <Textarea
              id="restore-failure"
              rows={2}
              placeholder="Explain why production could not be restored."
              value={failureReason}
              onChange={(e) => setFailureReason(e.target.value)}
            />
          </div>
        )}

        {outcome === 'restored' && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              Optional Comparison Baseline (for recovery metrics)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="baseline-hours">Conventional procurement (hours)</Label>
                <Input
                  id="baseline-hours"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="e.g., 24"
                  value={baselineRecoveryHours}
                  onChange={(e) => setBaselineRecoveryHours(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="baseline-source">Baseline source</Label>
                <Select
                  id="baseline-source"
                  value={baselineSource}
                  onChange={(e) => setBaselineSource(e.target.value)}
                >
                  {BASELINE_SOURCES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="baseline-notes">Baseline notes</Label>
              <Input
                id="baseline-notes"
                placeholder="e.g., Typical distributor lead time"
                value={baselineNotes}
                onChange={(e) => setBaselineNotes(e.target.value)}
              />
            </div>
          </div>
        )}

        <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 cursor-pointer">
          <input
            type="checkbox"
            checked={humanConfirmation}
            onChange={(e) => setHumanConfirmation(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-amber-400 accent-amber-600"
          />
          <span>
            I explicitly confirm that this production restoration outcome has been physically verified on the shop floor.
          </span>
        </label>
      </form>
    </Dialog>
  );
}

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { createLendingAgreement } from '../../api/lendingApi.js';
import { Button } from '../ui/button.jsx';
import { Dialog } from '../ui/dialog.jsx';
import { ErrorBanner } from '../ui/error-banner.jsx';
import { Input } from '../ui/input.jsx';
import { Label } from '../ui/label.jsx';
import { Select } from '../ui/select.jsx';
import { Textarea } from '../ui/textarea.jsx';

export function CreateLendingDialog({ open, onClose, reservation, onCreated }) {
  const defaultDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);

  const [deadline, setDeadline] = useState(defaultDeadline);
  const [method, setMethod] = useState('identical_new');
  const [allowEquivalent, setAllowEquivalent] = useState(false);
  const [requirePackaging, setRequirePackaging] = useState(true);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  if (!reservation) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const parsedDate = new Date(deadline);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
      setError({ message: 'Replacement deadline must be a valid future date.' });
      return;
    }

    setSubmitting(true);
    try {
      const agreement = await createLendingAgreement({
        reservationId: reservation._id,
        replacementDeadline: parsedDate.toISOString(),
        replacementTerms: {
          method,
          allowApprovedEquivalent: allowEquivalent,
          requireOriginalPackaging: requirePackaging,
          notes: notes.trim(),
        },
        status: 'pending_acceptance',
      });
      onCreated?.(agreement);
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
      title="Create Replacement-Backed Lending Agreement"
      description={`Linked to reservation ${reservation.reservationCode}`}
      className="max-w-lg"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button size="sm" type="submit" form="create-lending-form" disabled={submitting}>
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Propose Agreement
          </Button>
        </>
      }
    >
      <form id="create-lending-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <ErrorBanner
            title="Cannot create lending agreement"
            message={error.message}
            details={error.details}
          />
        )}

        <div className="space-y-1.5">
          <Label htmlFor="la-deadline" required>
            Replacement deadline
          </Label>
          <Input
            id="la-deadline"
            type="datetime-local"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="la-method" required>
            Replacement method
          </Label>
          <Select id="la-method" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="identical_new">Identical New Part</option>
            <option value="approved_equivalent">Approved Equivalent</option>
            <option value="original_return">Original Part Return (Reusable)</option>
          </Select>
        </div>

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={requirePackaging}
              onChange={(e) => setRequirePackaging(e.target.checked)}
              className="h-4 w-4 accent-amber-600"
            />
            Require original manufacturer packaging
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allowEquivalent}
              onChange={(e) => setAllowEquivalent(e.target.checked)}
              className="h-4 w-4 accent-amber-600"
            />
            Allow lender-approved equivalent replacement
          </label>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="la-notes">Commitment notes</Label>
          <Textarea
            id="la-notes"
            rows={2}
            placeholder="Terms for replacement procurement and return"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </form>
    </Dialog>
  );
}

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { updateInventoryStock } from '../../api/inventoryApi.js';
import { Button } from '../ui/button.jsx';
import { Dialog } from '../ui/dialog.jsx';
import { ErrorBanner } from '../ui/error-banner.jsx';
import { Input } from '../ui/input.jsx';
import { Label } from '../ui/label.jsx';

export function StockUpdateDialog({ open, onClose, item, onUpdated }) {
  const [mode, setMode] = useState('delta');
  const [delta, setDelta] = useState('0');
  const [quantity, setQuantity] = useState('0');
  const [availability, setAvailability] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open && item) {
      setMode('delta');
      setDelta('0');
      setQuantity(String(item.quantity ?? 0));
      setAvailability(Boolean(item.availability));
      setError(null);
    }
  }, [open, item]);

  if (!item) return null;

  const currentTotal = item.quantity ?? 0;
  const reserved = item.reservedQuantity ?? 0;
  const parsedValue = mode === 'delta' ? Number(delta) : Number(quantity);
  const resultingTotal = Number.isInteger(parsedValue)
    ? mode === 'delta'
      ? currentTotal + parsedValue
      : parsedValue
    : NaN;
  const resultingAvailable = Number.isNaN(resultingTotal) ? NaN : resultingTotal - reserved;
  const isInvalid =
    Number.isNaN(resultingTotal) || resultingTotal < 0 || resultingTotal < reserved;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (isInvalid) {
      setError({
        message: `Resulting total quantity must be an integer ≥ ${reserved} (currently reserved).`,
      });
      return;
    }

    const payload = { availability };
    if (mode === 'delta') {
      if (parsedValue !== 0) {
        payload.delta = parsedValue;
      }
    } else {
      payload.quantity = parsedValue;
    }

    setSubmitting(true);
    try {
      const updated = await updateInventoryStock(item._id, payload);
      onUpdated?.(updated);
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
      title="Update Stock Quantity"
      description={`${item.partName}${item.partNumber ? ` (${item.partNumber})` : ''}`}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            size="sm"
            type="submit"
            form="stock-update-form"
            disabled={submitting || isInvalid}
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Apply Stock Update
          </Button>
        </>
      }
    >
      <form id="stock-update-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <ErrorBanner title="Stock update blocked" message={error.message} details={error.details} />
        )}

        <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-center text-xs">
          <div>
            <span className="block text-[11px] text-slate-500">Total</span>
            <span className="font-semibold text-slate-900">{currentTotal}</span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Reserved</span>
            <span className="font-semibold text-amber-700">{reserved}</span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Available</span>
            <span className="font-semibold text-emerald-700">{currentTotal - reserved}</span>
          </div>
        </div>

        <div className="flex rounded-md border border-slate-200 p-0.5 bg-slate-100">
          <button
            type="button"
            onClick={() => setMode('delta')}
            className={`flex-1 rounded py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              mode === 'delta' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Adjust by Delta (+/-)
          </button>
          <button
            type="button"
            onClick={() => setMode('set')}
            className={`flex-1 rounded py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              mode === 'set' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Set Exact Total
          </button>
        </div>

        {mode === 'delta' ? (
          <div className="space-y-1.5">
            <Label htmlFor="stock-delta">Quantity adjustment</Label>
            <Input
              id="stock-delta"
              type="number"
              step="1"
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
            />
            <p className="text-[11px] text-slate-500">
              Use positive values to restock (e.g., 5) or negative values to deduct (e.g., -2).
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="stock-total">New total quantity</Label>
            <Input
              id="stock-total"
              type="number"
              min={reserved}
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            <p className="text-[11px] text-slate-500">
              Cannot be lower than reserved quantity ({reserved}).
            </p>
          </div>
        )}

        <div
          className={`rounded-md border px-3 py-2 text-xs ${
            isInvalid
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          {isInvalid ? (
            <span>Invalid stock value: total cannot drop below {reserved} reserved units.</span>
          ) : (
            <span>
              Resulting stock: <strong>{resultingTotal}</strong> total ·{' '}
              <strong>{resultingAvailable}</strong> available ({item.unit || 'pcs'})
            </span>
          )}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={availability}
            onChange={(e) => setAvailability(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-amber-600"
          />
          Mark item as available in network discovery
        </label>
      </form>
    </Dialog>
  );
}

import { Badge } from '../ui/badge.jsx';
import { Button } from '../ui/button.jsx';
import { Dialog } from '../ui/dialog.jsx';
import { INVENTORY_CONDITION_LABELS } from '../../lib/constants.js';
import { formatDateTime, formatINR } from '../../lib/formatters.js';

export function InventoryDetailDialog({
  open,
  onClose,
  item,
  organizationName,
  onEdit,
  onAdjustStock,
}) {
  if (!item) return null;

  const available = item.availableQuantity ?? Math.max(0, (item.quantity || 0) - (item.reservedQuantity || 0));
  const specEntries = Object.entries(item.specifications || {});

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={item.partName}
      description={`${item.manufacturer || 'Unknown manufacturer'}${item.partNumber ? ` · ${item.partNumber}` : ''}`}
      className="max-w-xl"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
          {onAdjustStock && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose?.();
                onAdjustStock(item);
              }}
            >
              Adjust Stock
            </Button>
          )}
          {onEdit && (
            <Button
              size="sm"
              onClick={() => {
                onClose?.();
                onEdit(item);
              }}
            >
              Edit Item
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-center">
          <div>
            <span className="block text-[11px] text-slate-500">Available</span>
            <span className="text-base font-semibold text-emerald-700">
              {available} {item.unit || 'pcs'}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Reserved</span>
            <span className="text-base font-semibold text-amber-700">
              {item.reservedQuantity ?? 0} {item.unit || 'pcs'}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Total</span>
            <span className="text-base font-semibold text-slate-900">
              {item.quantity ?? 0} {item.unit || 'pcs'}
            </span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-b border-slate-100 pb-4">
          <div>
            <dt className="text-slate-500">Category</dt>
            <dd className="mt-0.5 font-medium text-slate-900">{item.category}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Condition</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {INVENTORY_CONDITION_LABELS[item.condition] || item.condition}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Unit Price</dt>
            <dd className="mt-0.5 font-medium text-slate-900">{formatINR(item.price)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Estimated Value</dt>
            <dd className="mt-0.5 font-medium text-slate-900">{formatINR(item.estimatedValue)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Safety Stock</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {item.minimumSafetyStock !== null && item.minimumSafetyStock !== undefined
                ? `${item.minimumSafetyStock} ${item.unit || 'pcs'}${item.enforceSafetyStockHardLimit ? ' (hard limit)' : ''}`
                : 'Not configured'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Criticality</dt>
            <dd className="mt-0.5">
              {item.criticality ? (
                <Badge variant={item.criticality === 'critical' ? 'danger' : item.criticality === 'high' ? 'warning' : 'secondary'}>
                  {item.criticality}
                </Badge>
              ) : (
                <span className="text-slate-400">Not set</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Organization</dt>
            <dd className="mt-0.5 font-medium text-slate-900">{organizationName || '—'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Last Updated</dt>
            <dd className="mt-0.5 font-medium text-slate-900">{formatDateTime(item.updatedAt)}</dd>
          </div>
        </dl>

        {item.description && (
          <div>
            <h4 className="font-semibold text-slate-700 mb-1">Description</h4>
            <p className="text-slate-600 leading-relaxed">{item.description}</p>
          </div>
        )}

        <div>
          <h4 className="font-semibold text-slate-700 mb-1.5">Technical Specifications</h4>
          {specEntries.length === 0 ? (
            <p className="text-slate-400">No structured specifications recorded.</p>
          ) : (
            <div className="rounded-md border border-slate-200 divide-y divide-slate-100">
              {specEntries.map(([key, value]) => (
                <div key={key} className="flex items-center justify-between px-3 py-1.5 gap-4">
                  <span className="font-mono text-[11px] text-slate-500">{key}</span>
                  <span className="font-medium text-slate-900 text-right">
                    {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}

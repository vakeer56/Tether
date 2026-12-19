import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { createInventoryItem, updateInventoryItem } from '../../api/inventoryApi.js';
import { Button } from '../ui/button.jsx';
import { Dialog } from '../ui/dialog.jsx';
import { ErrorBanner } from '../ui/error-banner.jsx';
import { Input } from '../ui/input.jsx';
import { Label } from '../ui/label.jsx';
import { Select } from '../ui/select.jsx';
import { Textarea } from '../ui/textarea.jsx';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_CONDITIONS,
  INVENTORY_CRITICALITY_LEVELS,
} from '../../lib/constants.js';
import { getFieldErrors } from '../../lib/utils.js';

function getInitialForm(item, defaultOrgId = '') {
  if (!item) {
    return {
      organizationId: defaultOrgId,
      partName: '',
      partNumber: '',
      manufacturer: '',
      category: 'Bearing',
      description: '',
      specificationsText: '{}',
      condition: 'new',
      quantity: '0',
      unit: 'pcs',
      price: '0',
      estimatedValue: '0',
      availability: true,
      minimumSafetyStock: '',
      criticality: '',
      enforceSafetyStockHardLimit: true,
    };
  }

  return {
    organizationId:
      typeof item.organizationId === 'object' ? item.organizationId._id : item.organizationId || '',
    partName: item.partName || '',
    partNumber: item.partNumber || '',
    manufacturer: item.manufacturer || '',
    category: item.category || 'Bearing',
    description: item.description || '',
    specificationsText: JSON.stringify(item.specifications || {}, null, 2),
    condition: item.condition || 'new',
    quantity: String(item.quantity ?? 0),
    unit: item.unit || 'pcs',
    price: String(item.price ?? 0),
    estimatedValue: String(item.estimatedValue ?? 0),
    availability: Boolean(item.availability),
    minimumSafetyStock:
      item.minimumSafetyStock !== null && item.minimumSafetyStock !== undefined
        ? String(item.minimumSafetyStock)
        : '',
    criticality: item.criticality || '',
    enforceSafetyStockHardLimit:
      item.enforceSafetyStockHardLimit !== undefined ? Boolean(item.enforceSafetyStockHardLimit) : true,
  };
}

export function InventoryFormDialog({
  open,
  onClose,
  item,
  onSaved,
  isAdmin = false,
  organizations = [],
}) {
  const isEditing = Boolean(item);
  const [form, setForm] = useState(() => getInitialForm(item, organizations[0]?._id || ''));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (open) {
      setForm(getInitialForm(item, organizations[0]?._id || ''));
      setError(null);
      setFieldErrors({});
    }
  }, [open, item, organizations]);

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const nextErrors = {};
    if (form.partName.trim().length < 2) {
      nextErrors.partName = 'Part name must be at least 2 characters';
    }
    if (isAdmin && !isEditing && !form.organizationId) {
      nextErrors.organizationId = 'Select an organization';
    }

    let parsedSpecs = {};
    try {
      const raw = form.specificationsText.trim() || '{}';
      const parsed = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        nextErrors.specificationsText = 'Specifications must be a JSON object';
      } else {
        parsedSpecs = parsed;
      }
    } catch {
      nextErrors.specificationsText = 'Invalid JSON format';
    }

    const quantityNum = Number(form.quantity);
    if (!isEditing && (!Number.isInteger(quantityNum) || quantityNum < 0)) {
      nextErrors.quantity = 'Quantity must be a non-negative integer';
    }

    const priceNum = Number(form.price);
    if (Number.isNaN(priceNum) || priceNum < 0) {
      nextErrors.price = 'Price cannot be negative';
    }

    const estValNum = Number(form.estimatedValue);
    if (Number.isNaN(estValNum) || estValNum < 0) {
      nextErrors.estimatedValue = 'Estimated value cannot be negative';
    }

    const safetyStockVal =
      form.minimumSafetyStock.trim() === '' ? null : Number(form.minimumSafetyStock);
    if (safetyStockVal !== null && (!Number.isInteger(safetyStockVal) || safetyStockVal < 0)) {
      nextErrors.minimumSafetyStock = 'Must be a non-negative integer or blank';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    const payload = {
      partName: form.partName.trim(),
      partNumber: form.partNumber.trim(),
      manufacturer: form.manufacturer.trim(),
      category: form.category,
      description: form.description.trim(),
      specifications: parsedSpecs,
      condition: form.condition,
      unit: form.unit.trim() || 'pcs',
      price: priceNum,
      estimatedValue: estValNum,
      availability: form.availability,
      minimumSafetyStock: safetyStockVal,
      criticality: form.criticality || null,
      enforceSafetyStockHardLimit: form.enforceSafetyStockHardLimit,
    };

    if (!isEditing) {
      payload.quantity = quantityNum;
      if (isAdmin && form.organizationId) {
        payload.organizationId = form.organizationId;
      }
    }

    setSubmitting(true);
    try {
      const saved = isEditing
        ? await updateInventoryItem(item._id, payload)
        : await createInventoryItem(payload);
      onSaved?.(saved, isEditing);
      onClose?.();
    } catch (err) {
      setError(err);
      setFieldErrors(getFieldErrors(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => !submitting && onClose?.()}
      title={isEditing ? 'Edit Inventory Item' : 'Add Inventory Item'}
      description={
        isEditing
          ? 'Update part metadata and safety settings. Use Adjust Stock for quantity changes.'
          : 'Add a spare part to your organization catalog.'
      }
      className="max-w-2xl"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button size="sm" type="submit" form="inventory-item-form" disabled={submitting}>
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {isEditing ? 'Save Changes' : 'Add Item'}
          </Button>
        </>
      }
    >
      <form
        id="inventory-item-form"
        onSubmit={handleSubmit}
        className="max-h-[68vh] overflow-y-auto pr-1 space-y-4"
        noValidate
      >
        {error && (
          <ErrorBanner
            title={isEditing ? 'Failed to update item' : 'Failed to create item'}
            message={error.message}
            details={error.details}
          />
        )}

        {isAdmin && !isEditing && (
          <div className="space-y-1.5">
            <Label htmlFor="inv-org" required>
              Organization
            </Label>
            <Select
              id="inv-org"
              name="organizationId"
              value={form.organizationId}
              onChange={handleChange}
              error={fieldErrors.organizationId}
            >
              <option value="">Select organization...</option>
              {organizations.map((org) => (
                <option key={org._id} value={org._id}>
                  {org.name} ({org.type})
                </option>
              ))}
            </Select>
            {fieldErrors.organizationId && (
              <p className="text-xs text-red-700">{fieldErrors.organizationId}</p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="inv-name" required>
              Part name
            </Label>
            <Input
              id="inv-name"
              name="partName"
              placeholder="e.g., SKF 6205-2RS1 Deep Groove Ball Bearing"
              value={form.partName}
              onChange={handleChange}
              error={fieldErrors.partName}
            />
            {fieldErrors.partName && <p className="text-xs text-red-700">{fieldErrors.partName}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-number">Part number</Label>
            <Input
              id="inv-number"
              name="partNumber"
              placeholder="e.g., 6205-2RS1"
              value={form.partNumber}
              onChange={handleChange}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-manufacturer">Manufacturer</Label>
            <Input
              id="inv-manufacturer"
              name="manufacturer"
              placeholder="e.g., SKF"
              value={form.manufacturer}
              onChange={handleChange}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-category" required>
              Category
            </Label>
            <Select
              id="inv-category"
              name="category"
              value={form.category}
              onChange={handleChange}
            >
              {INVENTORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-condition" required>
              Condition
            </Label>
            <Select
              id="inv-condition"
              name="condition"
              value={form.condition}
              onChange={handleChange}
            >
              {INVENTORY_CONDITIONS.map((cond) => (
                <option key={cond.value} value={cond.value}>
                  {cond.label}
                </option>
              ))}
            </Select>
          </div>

          {!isEditing && (
            <div className="space-y-1.5">
              <Label htmlFor="inv-qty" required>
                Initial quantity
              </Label>
              <Input
                id="inv-qty"
                name="quantity"
                type="number"
                min="0"
                step="1"
                value={form.quantity}
                onChange={handleChange}
                error={fieldErrors.quantity}
              />
              {fieldErrors.quantity && (
                <p className="text-xs text-red-700">{fieldErrors.quantity}</p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="inv-unit">Unit</Label>
            <Input
              id="inv-unit"
              name="unit"
              placeholder="pcs, units, sets"
              value={form.unit}
              onChange={handleChange}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-price">Unit price (INR)</Label>
            <Input
              id="inv-price"
              name="price"
              type="number"
              min="0"
              step="any"
              value={form.price}
              onChange={handleChange}
              error={fieldErrors.price}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-est-value">Estimated replacement value (INR)</Label>
            <Input
              id="inv-est-value"
              name="estimatedValue"
              type="number"
              min="0"
              step="any"
              value={form.estimatedValue}
              onChange={handleChange}
              error={fieldErrors.estimatedValue}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-safety">Minimum safety stock</Label>
            <Input
              id="inv-safety"
              name="minimumSafetyStock"
              type="number"
              min="0"
              step="1"
              placeholder="Optional threshold"
              value={form.minimumSafetyStock}
              onChange={handleChange}
              error={fieldErrors.minimumSafetyStock}
            />
            {fieldErrors.minimumSafetyStock && (
              <p className="text-xs text-red-700">{fieldErrors.minimumSafetyStock}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-criticality">Criticality</Label>
            <Select
              id="inv-criticality"
              name="criticality"
              value={form.criticality}
              onChange={handleChange}
            >
              <option value="">Not specified</option>
              {INVENTORY_CRITICALITY_LEVELS.map((lvl) => (
                <option key={lvl.value} value={lvl.value}>
                  {lvl.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="inv-desc">Description</Label>
            <Textarea
              id="inv-desc"
              name="description"
              rows={2}
              placeholder="Optional notes, machine compatibility, or storage location"
              value={form.description}
              onChange={handleChange}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="inv-specs">Technical specifications (JSON object)</Label>
            <Textarea
              id="inv-specs"
              name="specificationsText"
              rows={3}
              className="font-mono text-xs"
              placeholder='{"inner_diameter": "25mm", "outer_diameter": "52mm"}'
              value={form.specificationsText}
              onChange={handleChange}
              error={fieldErrors.specificationsText}
            />
            {fieldErrors.specificationsText && (
              <p className="text-xs text-red-700">{fieldErrors.specificationsText}</p>
            )}
          </div>

          <div className="flex flex-wrap gap-6 sm:col-span-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                name="availability"
                checked={form.availability}
                onChange={handleChange}
                className="h-4 w-4 rounded border-slate-300 accent-amber-600"
              />
              Available for discovery &amp; requests
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                name="enforceSafetyStockHardLimit"
                checked={form.enforceSafetyStockHardLimit}
                onChange={handleChange}
                className="h-4 w-4 rounded border-slate-300 accent-amber-600"
              />
              Enforce safety stock hard limit for lending
            </label>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

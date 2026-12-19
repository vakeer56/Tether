import apiClient, { isDemoMode, unwrapData } from './client';
import { delayDemo, getCurrentDemoUser, getDemoStore } from '../demo/demoAdapter';

export const BACKEND_INVENTORY_CATEGORIES = [
  'Bearing',
  'Motor',
  'Sensor',
  'Belt',
  'Valve',
  'Switch',
  'Other',
] as const;

function normalizeCategory(cat?: string): string {
  if (!cat) return 'Other';
  if ((BACKEND_INVENTORY_CATEGORIES as readonly string[]).includes(cat)) return cat;
  const lower = cat.toLowerCase();
  if (lower.includes('bearing')) return 'Bearing';
  if (lower.includes('motor')) return 'Motor';
  if (lower.includes('sensor')) return 'Sensor';
  if (lower.includes('belt') || lower.includes('transmission')) return 'Belt';
  if (lower.includes('valve') || lower.includes('hydraulic') || lower.includes('pneumatic')) return 'Valve';
  if (lower.includes('switch') || lower.includes('relay') || lower.includes('contactor')) return 'Switch';
  return 'Other';
}

export function normalizeInventoryItem(raw: any) {
  if (!raw || typeof raw !== 'object') return raw;
  const item = raw.item || raw;
  const qty = Number(item.quantity ?? item.quantityAvailable ?? 0);
  const reserved = Number(item.reservedQuantity ?? 0);
  const available = item.availableQuantity !== undefined ? Number(item.availableQuantity) : Math.max(0, qty - reserved);
  const safety = item.minimumSafetyStock !== null && item.minimumSafetyStock !== undefined ? Number(item.minimumSafetyStock) : 0;
  const status =
    item.availability === false
      ? 'unavailable'
      : available === 0
        ? 'out_of_stock'
        : safety > 0 && available <= safety
          ? 'low_stock'
          : 'available';

  return {
    ...item,
    name: item.partName || item.name || 'Unnamed Component',
    partName: item.partName || item.name || 'Unnamed Component',
    sku: item.partNumber || item.sku || '',
    partNumber: item.partNumber || item.sku || '',
    quantity: qty,
    reservedQuantity: reserved,
    availableQuantity: available,
    quantityAvailable: available,
    minimumSafetyStock: item.minimumSafetyStock ?? 0,
    lendableQuantity: Math.max(0, available - safety),
    status,
    technicalSpecifications: item.specifications || item.technicalSpecifications || {},
    specifications: item.specifications || item.technicalSpecifications || {},
    unitLocation: item.description || item.unitLocation || item.unit || 'pcs',
  };
}

export async function listInventory(params?: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    let items = [...s.inventory];
    if (params?.category && params.category !== 'all') {
      items = items.filter((i) => i.category === params.category);
    }
    if (params?.status && params.status !== 'all') {
      items = items.filter((i) => i.status === params.status);
    }
    if (params?.search) {
      const q = String(params.search).toLowerCase();
      items = items.filter(
        (i) =>
          i.name?.toLowerCase().includes(q) ||
          i.partNumber?.toLowerCase().includes(q) ||
          i.sku?.toLowerCase().includes(q) ||
          i.organizationName?.toLowerCase().includes(q)
      );
    }
    return delayDemo(items);
  }
  const backendParams: Record<string, any> = { limit: 100 };
  if (params?.page) backendParams.page = params.page;
  if (params?.limit) backendParams.limit = params.limit;
  if (params?.search) backendParams.search = params.search;
  if (params?.category && params.category !== 'all') {
    backendParams.category = normalizeCategory(params.category);
  }
  if (params?.manufacturer) backendParams.manufacturer = params.manufacturer;
  if (params?.condition) backendParams.condition = params.condition;
  if (params?.availability !== undefined) backendParams.availability = params.availability;

  const res = await apiClient.get('/api/inventory', { params: backendParams });
  const data = unwrapData<any>(res.data);
  const rawList = Array.isArray(data) ? data : data?.items || data?.inventory || [];
  let normalized = rawList.map(normalizeInventoryItem);
  if (params?.status && params.status !== 'all') {
    normalized = normalized.filter((i: any) => i.status === params.status);
  }
  return normalized;
}

export async function createInventoryItem(payload: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const user = getCurrentDemoUser();
    const qty = Number(payload.quantity ?? payload.quantityAvailable ?? 0);
    const safety = Number(payload.minimumSafetyStock ?? 1);
    const item = {
      _id: `inv-${Date.now()}`,
      organizationId: user.organizationId,
      organizationName: user.organization?.name || 'Demo Organization',
      sku: payload.sku || payload.partNumber,
      partNumber: payload.partNumber,
      name: payload.partName || payload.name,
      partName: payload.partName || payload.name,
      category: normalizeCategory(payload.category),
      quantity: qty,
      reservedQuantity: 0,
      quantityAvailable: qty,
      minimumSafetyStock: safety,
      lendableQuantity: Math.max(0, qty - safety),
      status: qty === 0 ? 'out_of_stock' : qty <= safety ? 'low_stock' : 'available',
      unitLocation: payload.unitLocation || 'Warehouse Shelf A-01',
      technicalSpecifications: payload.specifications || payload.technicalSpecifications || {},
      updatedAt: new Date().toISOString(),
    };
    s.inventory.unshift(item);
    return delayDemo(item, 300);
  }
  const backendPayload: Record<string, any> = {
    partName: String(payload.partName || payload.name || '').trim(),
    partNumber: String(payload.partNumber || payload.sku || '').trim(),
    manufacturer: String(payload.manufacturer || '').trim(),
    category: normalizeCategory(payload.category),
    description: String(payload.description || payload.unitLocation || '').trim(),
    specifications: payload.specifications || payload.technicalSpecifications || {},
    condition: payload.condition || 'new',
    quantity: Math.max(0, Math.round(Number(payload.quantity ?? payload.quantityAvailable ?? 0))),
    unit: payload.unit || 'pcs',
    price: Number(payload.price ?? 0),
    estimatedValue: Number(payload.estimatedValue ?? payload.price ?? 0),
    availability: payload.availability !== undefined ? Boolean(payload.availability) : true,
    minimumSafetyStock:
      payload.minimumSafetyStock !== undefined && payload.minimumSafetyStock !== ''
        ? Math.max(0, Math.round(Number(payload.minimumSafetyStock)))
        : null,
  };
  if (payload.criticality) backendPayload.criticality = payload.criticality;
  if (payload.enforceSafetyStockHardLimit !== undefined) {
    backendPayload.enforceSafetyStockHardLimit = Boolean(payload.enforceSafetyStockHardLimit);
  }

  const res = await apiClient.post('/api/inventory', backendPayload);
  return normalizeInventoryItem(unwrapData<any>(res.data));
}

export async function getInventoryItem(id: string) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const found = s.inventory.find((i) => i._id === id);
    if (!found) throw new Error('Inventory item not found.');
    return delayDemo({ ...found });
  }
  const res = await apiClient.get(`/api/inventory/${id}`);
  return normalizeInventoryItem(unwrapData<any>(res.data));
}

export async function updateInventoryItem(id: string, payload: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const idx = s.inventory.findIndex((i) => i._id === id);
    if (idx === -1) throw new Error('Inventory item not found.');
    const updated = { ...s.inventory[idx], ...payload, updatedAt: new Date().toISOString() };
    s.inventory[idx] = updated;
    return delayDemo(updated, 250);
  }
  const backendPayload: Record<string, any> = {};
  if (payload.partName || payload.name) backendPayload.partName = String(payload.partName || payload.name).trim();
  if (payload.partNumber !== undefined || payload.sku !== undefined) {
    backendPayload.partNumber = String(payload.partNumber ?? payload.sku ?? '').trim();
  }
  if (payload.manufacturer !== undefined) backendPayload.manufacturer = String(payload.manufacturer).trim();
  if (payload.category !== undefined) backendPayload.category = normalizeCategory(payload.category);
  if (payload.description !== undefined || payload.unitLocation !== undefined) {
    backendPayload.description = String(payload.description ?? payload.unitLocation ?? '').trim();
  }
  if (payload.specifications !== undefined || payload.technicalSpecifications !== undefined) {
    backendPayload.specifications = payload.specifications || payload.technicalSpecifications || {};
  }
  if (payload.condition !== undefined) backendPayload.condition = payload.condition;
  if (payload.unit !== undefined) backendPayload.unit = payload.unit;
  if (payload.price !== undefined) backendPayload.price = Number(payload.price);
  if (payload.estimatedValue !== undefined) backendPayload.estimatedValue = Number(payload.estimatedValue);
  if (payload.availability !== undefined) backendPayload.availability = Boolean(payload.availability);
  if (payload.minimumSafetyStock !== undefined) {
    backendPayload.minimumSafetyStock =
      payload.minimumSafetyStock === '' || payload.minimumSafetyStock === null
        ? null
        : Math.max(0, Math.round(Number(payload.minimumSafetyStock)));
  }
  if (payload.criticality !== undefined) backendPayload.criticality = payload.criticality || null;

  const res = await apiClient.patch(`/api/inventory/${id}`, backendPayload);
  return normalizeInventoryItem(unwrapData<any>(res.data));
}

export async function updateInventoryStock(
  id: string,
  payload: { quantity?: number; quantityAvailable?: number; delta?: number; minimumSafetyStock?: number; availability?: boolean }
) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const idx = s.inventory.findIndex((i) => i._id === id);
    if (idx === -1) throw new Error('Inventory item not found.');
    const cur = s.inventory[idx];
    const qty = Number(payload.quantity ?? payload.quantityAvailable ?? cur.quantityAvailable ?? 0);
    const safety = Number(payload.minimumSafetyStock ?? cur.minimumSafetyStock ?? 1);
    const updated = {
      ...cur,
      quantity: qty,
      quantityAvailable: qty,
      minimumSafetyStock: safety,
      lendableQuantity: Math.max(0, qty - safety),
      status: qty === 0 ? 'out_of_stock' : qty <= safety ? 'low_stock' : 'available',
      updatedAt: new Date().toISOString(),
    };
    s.inventory[idx] = updated;
    return delayDemo(updated, 250);
  }

  const stockBody: Record<string, any> = {};
  if (payload.delta !== undefined) {
    stockBody.delta = Math.round(Number(payload.delta));
  } else {
    stockBody.quantity = Math.max(0, Math.round(Number(payload.quantity ?? payload.quantityAvailable ?? 0)));
  }
  if (payload.availability !== undefined) {
    stockBody.availability = Boolean(payload.availability);
  }

  const res = await apiClient.patch(`/api/inventory/${id}/stock`, stockBody);
  let item = normalizeInventoryItem(unwrapData<any>(res.data));

  if (payload.minimumSafetyStock !== undefined) {
    const metaRes = await apiClient.patch(`/api/inventory/${id}`, {
      minimumSafetyStock: Math.max(0, Math.round(Number(payload.minimumSafetyStock))),
    });
    item = normalizeInventoryItem(unwrapData<any>(metaRes.data));
  }

  return item;
}

export async function deleteInventoryItem(id: string) {
  if (isDemoMode()) {
    const s = getDemoStore();
    s.inventory = s.inventory.filter((i) => i._id !== id);
    return delayDemo({ deleted: true, id }, 220);
  }
  const res = await apiClient.delete(`/api/inventory/${id}`);
  return unwrapData<any>(res.data);
}

export async function previewInventoryImport(formData: FormData) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const file = formData.get('file') as File | null;
    const text = file ? await file.text() : '';
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const previewId = `prev-${Date.now()}`;
    const rows: any[] = [];
    const header = lines[0]?.split(',').map((h) => h.trim().toLowerCase()) || [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const rowObj: Record<string, string> = {};
      header.forEach((h, idx) => {
        rowObj[h] = cols[idx] || '';
      });
      const partNumber = rowObj.partnumber || rowObj.part_number || cols[0] || '';
      const name = rowObj.partname || rowObj.name || rowObj.component || cols[1] || '';
      const qtyRaw = rowObj.quantity || rowObj.quantityavailable || cols[2] || '';
      const qty = Number(qtyRaw);
      const errors: string[] = [];
      if (!partNumber) errors.push('Missing partNumber');
      if (!name) errors.push('Missing partName');
      if (Number.isNaN(qty) || qty < 0) errors.push('Invalid quantity');

      rows.push({
        rowNumber: i + 1,
        partNumber,
        name,
        category: normalizeCategory(rowObj.category || cols[3] || 'Other'),
        quantityAvailable: Number.isNaN(qty) ? 0 : qty,
        minimumSafetyStock: Number(rowObj.minimumsafetystock || cols[4] || 1) || 1,
        valid: errors.length === 0,
        errors,
      });
    }

    const preview = {
      previewId,
      filename: file?.name || 'inventory.csv',
      totalRows: rows.length,
      validRows: rows.filter((r) => r.valid).length,
      invalidRows: rows.filter((r) => !r.valid).length,
      rows,
    };
    s.csvPreviews[previewId] = preview;
    return delayDemo(preview, 400);
  }

  const res = await apiClient.post('/api/inventory/import/preview', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  const raw = unwrapData<any>(res.data);

  // Normalize backend CSV preview shape ({ previewId, summary, validRows[], invalidRows[] })
  const validRowsList = Array.isArray(raw?.validRows) ? raw.validRows : [];
  const invalidRowsList = Array.isArray(raw?.invalidRows) ? raw.invalidRows : [];
  const combinedRows = [
    ...validRowsList.map((r: any) => ({
      rowNumber: r.rowNumber,
      partNumber: r.data?.partNumber || '',
      name: r.data?.partName || '',
      category: r.data?.category || '',
      quantityAvailable: r.data?.quantity ?? 0,
      minimumSafetyStock: r.data?.minimumSafetyStock ?? 0,
      valid: true,
      errors: [],
    })),
    ...invalidRowsList.map((r: any) => ({
      rowNumber: r.rowNumber,
      partNumber: r.raw?.partNumber || r.raw?.part_number || '',
      name: r.raw?.partName || r.raw?.name || '',
      category: r.raw?.category || '',
      quantityAvailable: Number(r.raw?.quantity ?? 0) || 0,
      minimumSafetyStock: Number(r.raw?.minimumSafetyStock ?? 0) || 0,
      valid: false,
      errors: Array.isArray(r.errors)
        ? r.errors.map((e: any) => (e?.field ? `${e.field}: ${e.message}` : String(e?.message || e)))
        : ['Validation failed'],
    })),
  ].sort((a, b) => (a.rowNumber || 0) - (b.rowNumber || 0));

  return {
    ...raw,
    previewId: raw?.previewId,
    totalRows: raw?.summary?.totalRows ?? combinedRows.length,
    validRows: raw?.summary?.validCount ?? validRowsList.length,
    invalidRows: raw?.summary?.invalidCount ?? invalidRowsList.length,
    rows: raw?.rows || combinedRows,
  };
}

export async function confirmInventoryImport(payload: { previewId: string; organizationId?: string }) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const user = getCurrentDemoUser();
    const preview = s.csvPreviews[payload.previewId];
    if (!preview) throw new Error('CSV preview session expired.');
    const valid = preview.rows.filter((r: any) => r.valid);
    valid.forEach((r: any, idx: number) => {
      s.inventory.unshift({
        _id: `inv-csv-${Date.now()}-${idx}`,
        organizationId: payload.organizationId || user.organizationId,
        organizationName: user.organization?.name || 'Demo Organization',
        sku: r.partNumber,
        partNumber: r.partNumber,
        name: r.name,
        category: r.category,
        quantityAvailable: r.quantityAvailable,
        minimumSafetyStock: r.minimumSafetyStock,
        lendableQuantity: Math.max(0, r.quantityAvailable - r.minimumSafetyStock),
        status: r.quantityAvailable > r.minimumSafetyStock ? 'available' : 'low_stock',
        unitLocation: 'CSV Imported Stock',
        technicalSpecifications: {},
        updatedAt: new Date().toISOString(),
      });
    });
    return delayDemo({
      importedCount: valid.length,
      skippedCount: preview.invalidRows,
      previewId: payload.previewId,
    }, 350);
  }

  const res = await apiClient.post('/api/inventory/import/confirm', { previewId: payload.previewId });
  const raw = unwrapData<any>(res.data);
  return {
    ...raw,
    importedCount: raw?.importedCount ?? 0,
    skippedCount: raw?.failedCount ?? raw?.skippedCount ?? 0,
  };
}

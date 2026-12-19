import apiClient, { isDemoMode, unwrapData } from './client';
import { delayDemo, getCurrentDemoUser, getDemoStore } from '../demo/demoAdapter';
import { generateIdempotencyKey } from '../constants/statuses';

export function normalizeReservation(raw: any) {
  if (!raw || typeof raw !== 'object') return raw;
  const r = raw.reservation || raw;
  const reqOrg = typeof r.requesterOrganizationId === 'object' ? r.requesterOrganizationId : null;
  const supOrg = typeof r.supplierOrganizationId === 'object' ? r.supplierOrganizationId : null;
  const snap = r.componentSnapshot || {};
  const invItem = typeof r.inventoryItemId === 'object' ? r.inventoryItemId : null;

  return {
    ...r,
    reservationNumber: r.reservationCode || r.reservationNumber,
    reservationCode: r.reservationCode || r.reservationNumber,
    emergencyRequestNumber: r.requestCode || r.emergencyRequestNumber || r.emergencyRequestId,
    componentName: snap.partName || invItem?.partName || r.componentName || 'Spare Component',
    partNumber: snap.partNumber || invItem?.partNumber || r.partNumber || '',
    manufacturer: snap.manufacturer || invItem?.manufacturer || '',
    requestingOrganizationId: reqOrg?._id || r.requesterOrganizationId || r.requestingOrganizationId,
    requestingOrganizationName: reqOrg?.name || r.requestingOrganizationName || 'Requesting Facility',
    supplierOrganizationId: supOrg?._id || r.supplierOrganizationId,
    supplierOrganizationName: supOrg?.name || r.supplierOrganizationName || 'Partner Facility',
    notes: r.requesterNotes ?? r.notes ?? '',
    physicalStockConfirmed: Boolean(r.physicalStockConfirmation?.confirmed),
    discrepancyReported: Boolean(r.physicalStockConfirmation?.discrepancyReported),
  };
}

function normalizeReservationHistory(raw: any) {
  const list = Array.isArray(raw) ? raw : raw?.history || [];
  return list.map((h: any, idx: number) => ({
    ...h,
    id: h.id || `${h.eventType || 'ev'}-${idx}-${h.timestamp || idx}`,
    action: h.action || String(h.eventType || 'EVENT').replace(/_/g, ' '),
    status: h.newStatus || h.status || '',
    actor: h.actor || (h.actorType === 'system_worker' ? 'System Worker' : 'Organization User'),
    note: h.reason || h.note || '',
  }));
}

export async function createReservation(
  payload: Record<string, any>,
  idempotencyKey?: string
) {
  const key = idempotencyKey || generateIdempotencyKey('res');
  if (isDemoMode()) {
    const s = getDemoStore();
    const user = getCurrentDemoUser();
    const num = 4110 + s.reservations.length;
    const created = {
      _id: `res-${num}`,
      reservationNumber: `RES-2026-${num}`,
      emergencyRequestId: payload.emergencyRequestId,
      emergencyRequestNumber: payload.emergencyRequestNumber || payload.emergencyRequestId,
      inventoryItemId: payload.inventoryItemId,
      componentName: payload.componentName || 'Matched Industrial Spare',
      partNumber: payload.partNumber || 'PART-MATCH',
      requestedQuantity: Number(payload.requestedQuantity || payload.quantity || 1),
      requestingOrganizationId: user.organizationId,
      requestingOrganizationName: user.organization?.name || 'Requesting Facility',
      supplierOrganizationId: payload.supplierOrganizationId,
      supplierOrganizationName: payload.supplierOrganizationName || 'Partner Facility',
      status: 'pending',
      notes: payload.notes || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      history: [
        {
          id: `rh-${Date.now()}`,
          action: 'Reservation Created',
          status: 'pending',
          actor: user.name,
          note: payload.notes || 'Emergency stock hold submitted.',
          timestamp: new Date().toISOString(),
        },
      ],
    };
    s.reservations.unshift(created);
    return delayDemo(created, 350);
  }

  const backendPayload: Record<string, any> = {
    emergencyRequestId: payload.emergencyRequestId,
    matchResultId: payload.matchResultId || payload.matchId,
    requestedQuantity: Math.max(1, Math.round(Number(payload.requestedQuantity ?? payload.quantity ?? 1))),
    reservationType: payload.reservationType || 'lending_candidate',
    requesterNotes: payload.requesterNotes ?? payload.notes ?? '',
  };
  if (payload.engineeringApprovalConfirmed !== undefined) {
    backendPayload.engineeringApprovalConfirmed = Boolean(payload.engineeringApprovalConfirmed);
  }
  if (payload.engineeringApprovalNotes) {
    backendPayload.engineeringApprovalNotes = payload.engineeringApprovalNotes;
  }

  const res = await apiClient.post('/api/reservations', backendPayload, {
    headers: { 'Idempotency-Key': key },
  });
  return normalizeReservation(unwrapData<any>(res.data));
}

export async function listReservations(params?: Record<string, any>) {
  if (isDemoMode()) return delayDemo([...getDemoStore().reservations]);
  const res = await apiClient.get('/api/reservations', { params });
  const data = unwrapData<any>(res.data);
  const list = Array.isArray(data) ? data : data?.reservations || data?.items || [];
  return list.map(normalizeReservation);
}

export async function listIncomingReservations(params?: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const user = getCurrentDemoUser();
    return delayDemo(
      s.reservations.filter(
        (r) => user.role === 'admin' || r.supplierOrganizationId === user.organizationId
      )
    );
  }
  const res = await apiClient.get('/api/reservations/incoming', { params });
  const data = unwrapData<any>(res.data);
  const list = Array.isArray(data) ? data : data?.reservations || data?.items || [];
  return list.map(normalizeReservation);
}

export async function listOutgoingReservations(params?: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const user = getCurrentDemoUser();
    return delayDemo(
      s.reservations.filter(
        (r) => user.role === 'admin' || r.requestingOrganizationId === user.organizationId
      )
    );
  }
  const res = await apiClient.get('/api/reservations/outgoing', { params });
  const data = unwrapData<any>(res.data);
  const list = Array.isArray(data) ? data : data?.reservations || data?.items || [];
  return list.map(normalizeReservation);
}

export async function getReservation(id: string) {
  if (isDemoMode()) {
    const found = getDemoStore().reservations.find((r) => r._id === id);
    if (!found) throw new Error('Reservation not found.');
    return delayDemo({ ...found });
  }
  const res = await apiClient.get(`/api/reservations/${id}`);
  return normalizeReservation(unwrapData<any>(res.data));
}

export async function getReservationHistory(id: string) {
  if (isDemoMode()) {
    const found = getDemoStore().reservations.find((r) => r._id === id);
    return delayDemo(found?.history || []);
  }
  const res = await apiClient.get(`/api/reservations/${id}/history`);
  return normalizeReservationHistory(unwrapData<any>(res.data));
}

function transitionDemoReservation(id: string, status: string, actionLabel: string, note?: string) {
  const s = getDemoStore();
  const item = s.reservations.find((r) => r._id === id);
  if (!item) throw new Error('Reservation not found.');
  item.status = status;
  item.updatedAt = new Date().toISOString();
  item.history.push({
    id: `rh-${Date.now()}`,
    action: actionLabel,
    status,
    actor: getCurrentDemoUser().name,
    note: note || `${actionLabel} recorded.`,
    timestamp: new Date().toISOString(),
  });
  return delayDemo({ ...item }, 280);
}

export async function confirmReservationStock(id: string, payload?: Record<string, any>) {
  if (isDemoMode()) {
    return transitionDemoReservation(id, 'pending', 'Stock Confirmed', payload?.notes || payload?.note);
  }
  const confirmedQty = Math.max(0, Math.round(Number(payload?.confirmedAvailableQuantity ?? payload?.requestedQuantity ?? 1)));
  const isAvailable = payload?.isAvailable !== undefined ? Boolean(payload.isAvailable) : confirmedQty > 0;
  const backendPayload: Record<string, any> = {
    isAvailable,
    confirmedAvailableQuantity: confirmedQty,
    notes: payload?.notes ?? payload?.note ?? '',
  };
  if (payload?.discrepancyReported !== undefined) {
    backendPayload.discrepancyReported = Boolean(payload.discrepancyReported);
  }
  if (payload?.discrepancyNotes) {
    backendPayload.discrepancyNotes = payload.discrepancyNotes;
  }
  const res = await apiClient.post(`/api/reservations/${id}/confirm-stock`, backendPayload);
  return normalizeReservation(unwrapData<any>(res.data));
}

export async function acceptReservation(id: string, payload?: Record<string, any>) {
  if (isDemoMode()) {
    return transitionDemoReservation(id, 'accepted', 'Reservation Accepted', payload?.message || payload?.note);
  }
  const backendPayload: Record<string, any> = {
    message: payload?.message ?? payload?.note ?? '',
  };
  if (payload?.reservedQuantity !== undefined) {
    backendPayload.reservedQuantity = Math.round(Number(payload.reservedQuantity));
  }
  const res = await apiClient.post(`/api/reservations/${id}/accept`, backendPayload);
  return normalizeReservation(unwrapData<any>(res.data));
}

export async function rejectReservation(id: string, payload?: { reason?: string; message?: string }) {
  if (isDemoMode()) {
    return transitionDemoReservation(id, 'rejected', 'Reservation Rejected', payload?.reason);
  }
  const res = await apiClient.post(`/api/reservations/${id}/reject`, {
    reason: payload?.reason || 'Rejected by supplier',
    message: payload?.message || '',
  });
  return normalizeReservation(unwrapData<any>(res.data));
}

export async function cancelReservation(id: string, payload?: { reason?: string }) {
  if (isDemoMode()) {
    return transitionDemoReservation(id, 'cancelled', 'Reservation Cancelled', payload?.reason);
  }
  const res = await apiClient.post(`/api/reservations/${id}/cancel`, {
    reason: payload?.reason || 'Cancelled by participant',
  });
  return normalizeReservation(unwrapData<any>(res.data));
}

export async function suggestReservationAlternative(
  id: string,
  payload: { suggestion?: string; partName?: string; partNumber?: string; manufacturer?: string; availableQuantity?: number; notes?: string }
) {
  if (isDemoMode()) {
    return transitionDemoReservation(
      id,
      'pending',
      'Alternative Suggested',
      payload.suggestion || payload.partName
    );
  }
  const backendPayload: Record<string, any> = {
    partName: payload.partName || payload.suggestion || 'Alternative Component',
    partNumber: payload.partNumber || '',
    manufacturer: payload.manufacturer || '',
    notes: payload.notes || payload.suggestion || '',
  };
  if (payload.availableQuantity !== undefined) {
    backendPayload.availableQuantity = Number(payload.availableQuantity);
  }
  const res = await apiClient.post(`/api/reservations/${id}/suggest-alternative`, backendPayload);
  return normalizeReservation(unwrapData<any>(res.data));
}

export async function fulfillReservation(id: string, payload?: Record<string, any>) {
  if (isDemoMode()) {
    return transitionDemoReservation(id, 'fulfilled', 'Reservation Fulfilled', payload?.notes || payload?.note);
  }
  const res = await apiClient.post(`/api/reservations/${id}/fulfill`, {
    notes: payload?.notes ?? payload?.note ?? '',
  });
  return normalizeReservation(unwrapData<any>(res.data));
}

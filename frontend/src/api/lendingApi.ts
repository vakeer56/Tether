import apiClient, { isDemoMode, unwrapData } from './client';
import { delayDemo, getCurrentDemoUser, getDemoStore } from '../demo/demoAdapter';

export function normalizeLendingAgreement(raw: any) {
  if (!raw || typeof raw !== 'object') return raw;
  const a = raw.agreement || raw;
  const lenderOrg = typeof a.lenderOrganizationId === 'object' ? a.lenderOrganizationId : null;
  const borrowerOrg = typeof a.borrowerOrganizationId === 'object' ? a.borrowerOrganizationId : null;

  return {
    ...a,
    agreementNumber: a.agreementCode || a.agreementNumber,
    agreementCode: a.agreementCode || a.agreementNumber,
    lenderOrganizationId: lenderOrg?._id || a.lenderOrganizationId,
    lenderOrganizationName: lenderOrg?.name || a.lenderOrganizationName || 'Lending Facility',
    borrowerOrganizationId: borrowerOrg?._id || a.borrowerOrganizationId,
    borrowerOrganizationName: borrowerOrg?.name || a.borrowerOrganizationName || 'Borrowing Facility',
    dueDate: a.replacementDeadline || a.dueDate,
    replacementPurchaseOrder: a.replacementCommitment?.purchaseReference || a.replacementPurchaseOrder || '',
    expectedReplacementDate: a.replacementCommitment?.expectedDeliveryDate || a.expectedReplacementDate || null,
  };
}

function normalizeRisk(raw: any) {
  const r = raw?.riskAssessment || raw;
  if (!r) return null;
  const cls = String(r.riskClassification || r.level || 'medium').toLowerCase();
  const level = cls.includes('low') ? 'low' : cls.includes('high') ? 'high' : 'medium';
  const factors = [
    ...(Array.isArray(r.positiveFactors) ? r.positiveFactors.map((f: any) => f.description || f.code) : []),
    ...(Array.isArray(r.negativeFactors) ? r.negativeFactors.map((f: any) => f.description || f.code) : []),
    ...(Array.isArray(r.factors) ? r.factors : []),
  ];
  return {
    ...r,
    level,
    summary:
      r.summary ||
      `${r.riskClassification || level.toUpperCase()} (score ${r.riskScore ?? 'N/A'}/100, confidence: ${r.dataConfidence || 'standard'}). ${r.heuristicNotice || ''}`.trim(),
    factors,
  };
}

function normalizeSafety(raw: any) {
  const s = raw?.inventorySafety || raw;
  if (!s) return null;
  const cls = String(s.safetyClassification || '').toUpperCase();
  return {
    ...s,
    safeToLend: s.safeToLend !== undefined ? Boolean(s.safeToLend) : !s.blocksActivation && cls !== 'UNSAFE',
    postLendBuffer: s.projectedUnreservedAfterDispatch ?? s.postLendBuffer ?? 0,
  };
}

function normalizeHistory(raw: any) {
  const list = Array.isArray(raw) ? raw : raw?.history || [];
  return list.map((h: any, idx: number) => ({
    ...h,
    id: h.id || `${h.eventType || 'ev'}-${idx}-${h.timestamp || idx}`,
    action: h.action || String(h.eventType || 'EVENT').replace(/_/g, ' '),
    status: h.newState || h.status || '',
    actor: h.actor || (h.actorType === 'system_worker' ? 'System Worker' : 'Organization User'),
    note: h.reason || h.note || '',
  }));
}

export async function createLendingAgreement(payload: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const user = getCurrentDemoUser();
    const num = 205 + s.lendingAgreements.length;
    const created = {
      _id: `la-${num}`,
      agreementNumber: `LA-2026-${num}`,
      emergencyRequestId: payload.emergencyRequestId,
      reservationId: payload.reservationId,
      componentName: payload.componentName || 'Borrowed Industrial Spare',
      partNumber: payload.partNumber || 'PART-LEND',
      quantity: Number(payload.quantity || 1),
      borrowerOrganizationId: user.organizationId,
      borrowerOrganizationName: user.organization?.name || 'Requesting Factory',
      lenderOrganizationId: payload.lenderOrganizationId,
      lenderOrganizationName: payload.lenderOrganizationName || 'Lending Partner',
      status: 'pending_acceptance',
      dueDate: payload.replacementDeadline || payload.dueDate || new Date(Date.now() + 7 * 86400000).toISOString(),
      disputes: [],
      history: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    s.lendingAgreements.unshift(created);
    return delayDemo(created, 350);
  }
  const backendPayload: Record<string, any> = {
    reservationId: payload.reservationId,
    replacementDeadline:
      payload.replacementDeadline ||
      payload.dueDate ||
      new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
  };
  if (payload.quantity !== undefined) backendPayload.quantity = Number(payload.quantity);
  if (payload.replacementTerms) backendPayload.replacementTerms = payload.replacementTerms;
  if (payload.estimatedReplacementValue !== undefined) {
    backendPayload.estimatedReplacementValue = Number(payload.estimatedReplacementValue);
  }
  const res = await apiClient.post('/api/lending-agreements', backendPayload);
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function listLendingAgreements(params?: Record<string, any>) {
  if (isDemoMode()) return delayDemo([...getDemoStore().lendingAgreements]);
  const res = await apiClient.get('/api/lending-agreements', { params });
  const data = unwrapData<any>(res.data);
  const list = Array.isArray(data) ? data : data?.agreements || data?.items || [];
  return list.map(normalizeLendingAgreement);
}

export async function listIncomingLending(params?: Record<string, any>) {
  if (isDemoMode()) {
    const user = getCurrentDemoUser();
    return delayDemo(
      getDemoStore().lendingAgreements.filter(
        (l) => user.role === 'admin' || l.lenderOrganizationId === user.organizationId
      )
    );
  }
  const res = await apiClient.get('/api/lending-agreements/incoming', { params });
  const data = unwrapData<any>(res.data);
  const list = Array.isArray(data) ? data : data?.agreements || data?.items || [];
  return list.map(normalizeLendingAgreement);
}

export async function listOutgoingLending(params?: Record<string, any>) {
  if (isDemoMode()) {
    const user = getCurrentDemoUser();
    return delayDemo(
      getDemoStore().lendingAgreements.filter(
        (l) => user.role === 'admin' || l.borrowerOrganizationId === user.organizationId
      )
    );
  }
  const res = await apiClient.get('/api/lending-agreements/outgoing', { params });
  const data = unwrapData<any>(res.data);
  const list = Array.isArray(data) ? data : data?.agreements || data?.items || [];
  return list.map(normalizeLendingAgreement);
}

export async function listOverdueLending(params?: Record<string, any>) {
  if (isDemoMode()) {
    return delayDemo(getDemoStore().lendingAgreements.filter((l) => l.status === 'overdue'));
  }
  const res = await apiClient.get('/api/lending-agreements/overdue', { params });
  const data = unwrapData<any>(res.data);
  const list = Array.isArray(data) ? data : data?.agreements || data?.items || [];
  return list.map(normalizeLendingAgreement);
}

export async function getLendingAgreement(id: string) {
  if (isDemoMode()) {
    const found = getDemoStore().lendingAgreements.find((l) => l._id === id);
    if (!found) throw new Error('Lending agreement not found.');
    return delayDemo({ ...found });
  }
  const res = await apiClient.get(`/api/lending-agreements/${id}`);
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function getLendingHistory(id: string) {
  if (isDemoMode()) {
    const found = getDemoStore().lendingAgreements.find((l) => l._id === id);
    return delayDemo(found?.history || []);
  }
  const res = await apiClient.get(`/api/lending-agreements/${id}/history`);
  return normalizeHistory(unwrapData<any>(res.data));
}

export async function getLendingRiskAssessment(id: string) {
  if (isDemoMode()) {
    const found = getDemoStore().lendingAgreements.find((l) => l._id === id);
    return delayDemo(found?.riskAssessment || null);
  }
  const res = await apiClient.get(`/api/lending-agreements/${id}/risk-assessment`);
  return normalizeRisk(unwrapData<any>(res.data));
}

export async function getLendingInventorySafety(id: string) {
  if (isDemoMode()) {
    const found = getDemoStore().lendingAgreements.find((l) => l._id === id);
    return delayDemo(found?.inventorySafety || null);
  }
  const res = await apiClient.get(`/api/lending-agreements/${id}/inventory-safety`);
  return normalizeSafety(unwrapData<any>(res.data));
}

function transitionDemoLending(id: string, status: string, action: string, note?: string, patch?: Record<string, any>) {
  const s = getDemoStore();
  const item = s.lendingAgreements.find((l) => l._id === id);
  if (!item) throw new Error('Lending agreement not found.');
  Object.assign(item, patch || {});
  item.status = status;
  item.updatedAt = new Date().toISOString();
  item.history.push({
    id: `lh-${Date.now()}`,
    action,
    status,
    actor: getCurrentDemoUser().name,
    note: note || `${action} recorded.`,
    timestamp: new Date().toISOString(),
  });
  return delayDemo({ ...item }, 280);
}

export async function acceptLending(id: string, payload?: Record<string, any>) {
  if (isDemoMode()) return transitionDemoLending(id, 'active', 'Agreement Accepted', payload?.acknowledgementNote || payload?.note);
  const backendPayload: Record<string, any> = {
    acknowledgementNote: payload?.acknowledgementNote ?? payload?.note ?? '',
  };
  if (payload?.agreementVersion !== undefined) backendPayload.agreementVersion = Number(payload.agreementVersion);
  const res = await apiClient.post(`/api/lending-agreements/${id}/accept`, backendPayload);
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function rejectLending(id: string, payload?: { reason?: string }) {
  if (isDemoMode()) return transitionDemoLending(id, 'cancelled', 'Agreement Rejected', payload?.reason);
  const res = await apiClient.post(`/api/lending-agreements/${id}/reject`, {
    reason: payload?.reason && payload.reason.trim().length >= 3 ? payload.reason.trim() : 'Rejected by participant',
  });
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function cancelLending(id: string, payload?: { reason?: string }) {
  if (isDemoMode()) return transitionDemoLending(id, 'cancelled', 'Agreement Cancelled', payload?.reason);
  const res = await apiClient.post(`/api/lending-agreements/${id}/cancel`, {
    reason: payload?.reason || 'Cancelled by participant',
  });
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function dispatchLending(id: string, payload?: { dispatchReference?: string; trackingReference?: string; carrierOrCourier?: string; notes?: string; note?: string }) {
  if (isDemoMode()) {
    return transitionDemoLending(id, 'dispatched', 'Component Dispatched', payload?.notes || payload?.note || payload?.trackingReference);
  }
  const res = await apiClient.post(`/api/lending-agreements/${id}/dispatch`, {
    dispatchReference: payload?.dispatchReference || payload?.trackingReference || '',
    carrierOrCourier: payload?.carrierOrCourier || '',
    notes: payload?.notes ?? payload?.note ?? '',
  });
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function confirmLendingReceipt(id: string, payload?: { receivedQuantity?: number; receiptCondition?: string; receiptNotes?: string; note?: string }) {
  if (isDemoMode()) return transitionDemoLending(id, 'received', 'Factory Receipt Confirmed', payload?.receiptNotes || payload?.note);
  const backendPayload: Record<string, any> = {
    receiptNotes: payload?.receiptNotes ?? payload?.note ?? '',
    receiptCondition: payload?.receiptCondition || 'new_sealed',
  };
  if (payload?.receivedQuantity !== undefined) backendPayload.receivedQuantity = Number(payload.receivedQuantity);
  const res = await apiClient.post(`/api/lending-agreements/${id}/confirm-receipt`, backendPayload);
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function submitReplacementCommitment(
  id: string,
  payload: {
    purchaseReference?: string;
    purchaseOrderNumber?: string;
    expectedDeliveryDate?: string;
    expectedDate?: string;
    supplierOrDealerReference?: string;
    method?: string;
    note?: string;
  }
) {
  if (isDemoMode()) {
    return transitionDemoLending(
      id,
      'replacement_pending',
      'Replacement Commitment Recorded',
      payload.note || `PO ${payload.purchaseOrderNumber || 'confirmed'}`,
      {
        replacementPurchaseOrder: payload.purchaseReference || payload.purchaseOrderNumber,
        expectedReplacementDate: payload.expectedDeliveryDate || payload.expectedDate,
      }
    );
  }
  const backendPayload: Record<string, any> = {
    method: payload.method || 'identical_new',
    purchaseReference: payload.purchaseReference || payload.purchaseOrderNumber || '',
    supplierOrDealerReference: payload.supplierOrDealerReference || '',
    replacementEvidence: payload.note || '',
  };
  const dt = payload.expectedDeliveryDate || payload.expectedDate;
  if (dt) backendPayload.expectedDeliveryDate = new Date(dt).toISOString();
  const res = await apiClient.post(`/api/lending-agreements/${id}/replacement`, backendPayload);
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function dispatchReplacement(
  id: string,
  payload?: {
    quantity?: number;
    componentName?: string;
    manufacturer?: string;
    partNumber?: string;
    category?: string;
    specifications?: Record<string, any>;
    dispatchReference?: string;
    trackingReference?: string;
    note?: string;
  }
) {
  if (isDemoMode()) {
    return transitionDemoLending(
      id,
      'replacement_dispatched',
      'Replacement Dispatched',
      payload?.note || payload?.trackingReference
    );
  }
  const backendPayload: Record<string, any> = {
    quantity: Math.max(1, Math.round(Number(payload?.quantity ?? 1))),
    componentName: payload?.componentName || 'Replacement Component',
    manufacturer: payload?.manufacturer || '',
    partNumber: payload?.partNumber || '',
    category: payload?.category || 'Bearing',
    condition: 'new',
    specifications: payload?.specifications || {},
    dispatchReference: payload?.dispatchReference || payload?.trackingReference || '',
    trackingReference: payload?.trackingReference || '',
  };
  const res = await apiClient.post(`/api/lending-agreements/${id}/replacement-dispatch`, backendPayload);
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function confirmReplacementReceipt(
  id: string,
  payload?: { deliveryId?: string; receivedQuantity?: number; receiptNotes?: string; note?: string }
) {
  if (isDemoMode()) {
    return transitionDemoLending(id, 'replacement_received', 'Replacement Received by Lender', payload?.receiptNotes || payload?.note);
  }
  const backendPayload: Record<string, any> = {
    receiptNotes: payload?.receiptNotes ?? payload?.note ?? '',
  };
  if (payload?.deliveryId) backendPayload.deliveryId = payload.deliveryId;
  if (payload?.receivedQuantity !== undefined) backendPayload.receivedQuantity = Number(payload.receivedQuantity);
  const res = await apiClient.post(`/api/lending-agreements/${id}/replacement-receipt`, backendPayload);
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function verifyReplacement(
  id: string,
  payload?: { deliveryId?: string; decision?: 'accept' | 'reject'; verificationNotes?: string; note?: string; rejectionReason?: string }
) {
  if (isDemoMode()) {
    return transitionDemoLending(id, 'completed', 'Replacement Verified & Closed', payload?.verificationNotes || payload?.note);
  }
  const backendPayload: Record<string, any> = {
    decision: payload?.decision || 'accept',
    verificationNotes: payload?.verificationNotes ?? payload?.note ?? '',
  };
  if (payload?.deliveryId) backendPayload.deliveryId = payload.deliveryId;
  if (payload?.decision === 'reject' && payload?.rejectionReason) {
    backendPayload.rejectionReason = payload.rejectionReason;
  }
  const res = await apiClient.post(`/api/lending-agreements/${id}/verify-replacement`, backendPayload);
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function createLendingDispute(id: string, payload: { reason: string; explanation?: string; details?: string }) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const item = s.lendingAgreements.find((l) => l._id === id);
    if (!item) throw new Error('Agreement not found.');
    const dispute = {
      id: `dsp-${Date.now()}`,
      reason: payload.reason,
      details: payload.explanation || payload.details || '',
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    item.disputes = [...(item.disputes || []), dispute];
    return transitionDemoLending(id, 'disputed', 'Dispute Opened', payload.reason);
  }
  const validReasons = [
    'replacement_not_received',
    'incorrect_component',
    'incorrect_quantity',
    'damaged_replacement',
    'unauthorized_substitution',
    'missed_deadline',
    'other',
  ];
  const reasonEnum = validReasons.includes(payload.reason) ? payload.reason : 'other';
  const explanation = (payload.explanation || payload.details || payload.reason || 'Dispute opened by participant').trim();
  const res = await apiClient.post(`/api/lending-agreements/${id}/disputes`, {
    reason: reasonEnum,
    explanation: explanation.length >= 5 ? explanation : `${explanation} (details logged)`,
  });
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

export async function resolveLendingDispute(
  id: string,
  payload: { disputeId?: string; resolutionOutcome?: string; resolutionNotes?: string; resolution?: string }
) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const item = s.lendingAgreements.find((l) => l._id === id);
    if (!item) throw new Error('Agreement not found.');
    item.disputes = (item.disputes || []).map((d: any) => ({
      ...d,
      status: 'resolved',
      resolution: payload.resolutionNotes || payload.resolution,
    }));
    return transitionDemoLending(id, 'replacement_pending', 'Dispute Resolved', payload.resolutionNotes || payload.resolution);
  }
  const notes = (payload.resolutionNotes || payload.resolution || 'Resolved by mutual agreement').trim();
  const backendPayload: Record<string, any> = {
    resolutionOutcome: payload.resolutionOutcome || 'mutual_settlement',
    resolutionNotes: notes.length >= 3 ? notes : 'Resolved by participant',
  };
  if (payload.disputeId) backendPayload.disputeId = payload.disputeId;
  const res = await apiClient.post(`/api/lending-agreements/${id}/resolve-dispute`, backendPayload);
  return normalizeLendingAgreement(unwrapData<any>(res.data));
}

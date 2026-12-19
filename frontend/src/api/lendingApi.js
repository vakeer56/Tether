import { apiClient } from './client.js';

export async function createLendingAgreement(payload) {
  const { data } = await apiClient.post('/api/lending-agreements', payload);
  return data.data.agreement;
}

export async function listLendingAgreements(scope = 'all', params = {}) {
  const cleanParams = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleanParams[k] = v;
  }
  const path =
    scope === 'incoming'
      ? '/api/lending-agreements/incoming'
      : scope === 'outgoing'
        ? '/api/lending-agreements/outgoing'
        : scope === 'overdue'
          ? '/api/lending-agreements/overdue'
          : '/api/lending-agreements';
  const { data } = await apiClient.get(path, { params: cleanParams });
  return data.data;
}

export async function getLendingAgreement(id) {
  const { data } = await apiClient.get(`/api/lending-agreements/${id}`);
  return data.data.agreement;
}

export async function getLendingHistory(id) {
  const { data } = await apiClient.get(`/api/lending-agreements/${id}/history`);
  return data.data.history || [];
}

export async function getLendingRiskAssessment(id, refresh = false) {
  const { data } = await apiClient.get(`/api/lending-agreements/${id}/risk-assessment`, {
    params: refresh ? { refresh: true } : {},
  });
  return data.data.riskAssessment;
}

export async function getLendingInventorySafety(id) {
  const { data } = await apiClient.get(`/api/lending-agreements/${id}/inventory-safety`);
  return data.data.inventorySafety;
}

export async function acceptLendingAgreement(id, payload = {}) {
  const { data } = await apiClient.post(`/api/lending-agreements/${id}/accept`, payload);
  return data.data.agreement;
}

export async function rejectLendingAgreement(id, reason) {
  const { data } = await apiClient.post(`/api/lending-agreements/${id}/reject`, { reason });
  return data.data.agreement;
}

export async function cancelLendingAgreement(id, reason) {
  const { data } = await apiClient.post(`/api/lending-agreements/${id}/cancel`, { reason });
  return data.data.agreement;
}

export async function dispatchLendingAgreement(id, payload = {}) {
  const { data } = await apiClient.post(`/api/lending-agreements/${id}/dispatch`, payload);
  return data.data.agreement;
}

export async function confirmLendingReceipt(id, payload = {}) {
  const { data } = await apiClient.post(`/api/lending-agreements/${id}/confirm-receipt`, payload);
  return data.data.agreement;
}

export async function recordReplacementCommitment(id, payload) {
  const { data } = await apiClient.post(`/api/lending-agreements/${id}/replacement`, payload);
  return data.data.agreement;
}

export async function dispatchReplacementDelivery(id, payload) {
  const { data } = await apiClient.post(
    `/api/lending-agreements/${id}/replacement-dispatch`,
    payload
  );
  return data.data.agreement;
}

export async function receiveReplacementDelivery(id, payload) {
  const { data } = await apiClient.post(
    `/api/lending-agreements/${id}/replacement-receipt`,
    payload
  );
  return data.data.agreement;
}

export async function verifyReplacementDelivery(id, payload) {
  const { data } = await apiClient.post(
    `/api/lending-agreements/${id}/verify-replacement`,
    payload
  );
  return data.data.agreement;
}

export async function openLendingDispute(id, payload) {
  const { data } = await apiClient.post(`/api/lending-agreements/${id}/disputes`, payload);
  return data.data.agreement;
}

export async function resolveLendingDispute(id, payload) {
  const { data } = await apiClient.post(`/api/lending-agreements/${id}/resolve-dispute`, payload);
  return data.data.agreement;
}

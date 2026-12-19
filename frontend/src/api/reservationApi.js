import { apiClient } from './client.js';

/**
 * Matching helpers for selecting a match when creating a reservation
 */
export async function generateMatches(requestId, payload = {}) {
  const { data } = await apiClient.post(`/api/emergency-requests/${requestId}/matches`, payload);
  return data.data;
}

export async function listMatches(requestId, params = {}) {
  const { data } = await apiClient.get(`/api/emergency-requests/${requestId}/matches`, { params });
  return data.data;
}

/**
 * POST /api/reservations
 */
export async function createReservation(payload, idempotencyKey) {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const { data } = await apiClient.post('/api/reservations', payload, { headers });
  return data.data;
}

export async function listReservations(scope = 'all', params = {}) {
  const cleanParams = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleanParams[k] = v;
  }
  const path =
    scope === 'incoming'
      ? '/api/reservations/incoming'
      : scope === 'outgoing'
        ? '/api/reservations/outgoing'
        : '/api/reservations';
  const { data } = await apiClient.get(path, { params: cleanParams });
  return data.data;
}

export async function getReservation(id) {
  const { data } = await apiClient.get(`/api/reservations/${id}`);
  return data.data.reservation;
}

export async function getReservationHistory(id) {
  const { data } = await apiClient.get(`/api/reservations/${id}/history`);
  return data.data.history || [];
}

export async function confirmReservationStock(id, payload) {
  const { data } = await apiClient.post(`/api/reservations/${id}/confirm-stock`, payload);
  return data.data.reservation;
}

export async function acceptReservation(id, payload = {}) {
  const { data } = await apiClient.post(`/api/reservations/${id}/accept`, payload);
  return data.data.reservation;
}

export async function rejectReservation(id, payload) {
  const { data } = await apiClient.post(`/api/reservations/${id}/reject`, payload);
  return data.data.reservation;
}

export async function cancelReservation(id, payload = {}) {
  const { data } = await apiClient.post(`/api/reservations/${id}/cancel`, payload);
  return data.data.reservation;
}

export async function suggestReservationAlternative(id, payload) {
  const { data } = await apiClient.post(`/api/reservations/${id}/suggest-alternative`, payload);
  return data.data.reservation;
}

export async function fulfillReservation(id, payload = {}) {
  const { data } = await apiClient.post(`/api/reservations/${id}/fulfill`, payload);
  return data.data.reservation;
}

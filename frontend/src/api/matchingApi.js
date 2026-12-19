import { apiClient } from './client.js';

function cleanQueryParams(params = {}) {
  const clean = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      clean[key] = value;
    }
  }
  return clean;
}

/**
 * POST /api/emergency-requests/:id/matches
 */
export async function generateMatches(requestId, payload = {}) {
  const { data } = await apiClient.post(
    `/api/emergency-requests/${requestId}/matches`,
    payload
  );
  return data.data;
}

/**
 * POST /api/emergency-requests/:id/matches/refresh
 */
export async function refreshMatches(requestId, payload = {}) {
  const { data } = await apiClient.post(
    `/api/emergency-requests/${requestId}/matches/refresh`,
    payload
  );
  return data.data;
}

/**
 * GET /api/emergency-requests/:id/matches
 */
export async function listMatches(requestId, params = {}) {
  const { data } = await apiClient.get(
    `/api/emergency-requests/${requestId}/matches`,
    { params: cleanQueryParams(params) }
  );
  return data.data;
}

/**
 * GET /api/emergency-requests/:id/matches/:matchId
 */
export async function getMatchDetail(requestId, matchId) {
  const { data } = await apiClient.get(
    `/api/emergency-requests/${requestId}/matches/${matchId}`
  );
  return data.data;
}

/**
 * GET /api/emergency-requests/:id/suppliers
 */
export async function discoverSuppliers(requestId, params = {}) {
  const { data } = await apiClient.get(
    `/api/emergency-requests/${requestId}/suppliers`,
    { params: cleanQueryParams(params) }
  );
  return data.data;
}

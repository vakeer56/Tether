import { apiClient } from './client.js';

/**
 * GET /api/dashboard/summary?organizationId=
 */
export async function fetchDashboardSummary(params = {}) {
  const { data } = await apiClient.get('/api/dashboard/summary', { params });
  return data.data.summary;
}

/**
 * GET /api/dashboard/recent-activity?limit=&organizationId=
 */
export async function fetchRecentActivity(params = { limit: 15 }) {
  const { data } = await apiClient.get('/api/dashboard/recent-activity', { params });
  return data.data.activities || [];
}

/**
 * GET /api/dashboard/recovery-metrics?organizationId=
 */
export async function fetchRecoveryMetrics(params = {}) {
  const { data } = await apiClient.get('/api/dashboard/recovery-metrics', { params });
  return data.data.recoveryMetrics;
}

/**
 * Supporting list calls for dashboard tables (existing backend routes)
 */
export async function fetchEmergencyRequests(params = { limit: 8 }) {
  const { data } = await apiClient.get('/api/emergency-requests', { params });
  return data.data;
}

export async function fetchIncomingReservations(params = { limit: 8 }) {
  const { data } = await apiClient.get('/api/reservations/incoming', { params });
  return data.data;
}

export async function fetchLendingAgreements(params = { limit: 8 }) {
  const { data } = await apiClient.get('/api/lending-agreements', { params });
  return data.data;
}

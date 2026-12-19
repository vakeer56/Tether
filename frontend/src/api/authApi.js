import { apiClient } from './client.js';

/**
 * Matches backend contract:
 * POST /api/auth/register -> { success, message, data: { user, token } }
 */
export async function register({ name, email, password, organizationId }) {
  const payload = { name, email, password };
  if (organizationId) payload.organizationId = organizationId;
  const { data } = await apiClient.post('/api/auth/register', payload);
  return data.data;
}

/**
 * Matches backend contract:
 * POST /api/auth/login -> { success, message, data: { user, token } }
 */
export async function login({ email, password }) {
  const { data } = await apiClient.post('/api/auth/login', { email, password });
  return data.data;
}

/**
 * Matches backend contract:
 * GET /api/auth/me -> { success, message, data: { user } }
 */
export async function fetchCurrentUser() {
  const { data } = await apiClient.get('/api/auth/me');
  return data.data.user;
}

/**
 * Matches backend contract:
 * GET /health/readiness
 */
export async function fetchSystemReadiness() {
  const { data } = await apiClient.get('/health/readiness');
  return data;
}

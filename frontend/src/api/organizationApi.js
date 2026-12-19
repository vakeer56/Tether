import { apiClient } from './client.js';

/**
 * GET /api/organizations?type=&verificationStatus=
 */
export async function listOrganizations(params = {}) {
  const cleanParams = {};
  if (params.type) cleanParams.type = params.type;
  if (params.verificationStatus) cleanParams.verificationStatus = params.verificationStatus;
  const { data } = await apiClient.get('/api/organizations', { params: cleanParams });
  return data.data.organizations;
}

/**
 * GET /api/organizations/:id
 */
export async function getOrganizationById(id) {
  const { data } = await apiClient.get(`/api/organizations/${id}`);
  return data.data.organization;
}

/**
 * POST /api/organizations
 * Payload: { name, type, address, location: { type: 'Point', coordinates: [lng, lat] }, contact: { phone, email, contactPerson } }
 */
export async function createOrganization(payload) {
  const { data } = await apiClient.post('/api/organizations', payload);
  return data.data.organization;
}

/**
 * PATCH /api/organizations/:id
 */
export async function updateOrganization(id, payload) {
  const { data } = await apiClient.patch(`/api/organizations/${id}`, payload);
  return data.data.organization;
}

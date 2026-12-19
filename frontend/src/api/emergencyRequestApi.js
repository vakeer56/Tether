import { apiClient } from './client.js';

/**
 * GET /api/emergency-requests
 */
export async function listEmergencyRequests(params = {}) {
  const cleanParams = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      cleanParams[key] = value;
    }
  }
  const { data } = await apiClient.get('/api/emergency-requests', { params: cleanParams });
  return data.data;
}

/**
 * POST /api/emergency-requests (JSON or multipart/form-data when images attached)
 */
export async function createEmergencyRequest(payload, imageFiles = [], imagePurposes = []) {
  if (imageFiles.length > 0) {
    const formData = new FormData();
    for (const [key, value] of Object.entries(payload)) {
      if (value === undefined || value === null || value === '') continue;
      if (typeof value === 'object') {
        formData.append(key, JSON.stringify(value));
      } else {
        formData.append(key, String(value));
      }
    }
    if (imagePurposes.length > 0) {
      formData.append('imagePurposes', JSON.stringify(imagePurposes));
    }
    for (const file of imageFiles) {
      formData.append('images', file);
    }
    const { data } = await apiClient.post('/api/emergency-requests', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data.request;
  }

  const { data } = await apiClient.post('/api/emergency-requests', payload);
  return data.data.request;
}

/**
 * GET /api/emergency-requests/:id
 */
export async function getEmergencyRequest(id) {
  const { data } = await apiClient.get(`/api/emergency-requests/${id}`);
  return data.data.request;
}

/**
 * POST /api/emergency-requests/:id/identify
 */
export async function identifyEmergencyRequest(id, imageFiles = [], imagePurposes = []) {
  if (imageFiles.length > 0) {
    const formData = new FormData();
    if (imagePurposes.length > 0) {
      formData.append('imagePurposes', JSON.stringify(imagePurposes));
    }
    for (const file of imageFiles) {
      formData.append('images', file);
    }
    const { data } = await apiClient.post(`/api/emergency-requests/${id}/identify`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data.request;
  }

  const { data } = await apiClient.post(`/api/emergency-requests/${id}/identify`, {});
  return data.data.request;
}

/**
 * POST /api/emergency-requests/:id/clarify
 * Payload: { answers: [{ questionId, field, answer }] }
 */
export async function clarifyEmergencyRequest(id, answers) {
  const { data } = await apiClient.post(`/api/emergency-requests/${id}/clarify`, { answers });
  return data.data.request;
}

/**
 * POST /api/emergency-requests/:id/confirm
 */
export async function confirmEmergencyRequest(id, payload) {
  const { data } = await apiClient.post(`/api/emergency-requests/${id}/confirm`, payload);
  return data.data.request;
}

/**
 * POST /api/emergency-requests/:id/cancel
 */
export async function cancelEmergencyRequest(id, reason) {
  const { data } = await apiClient.post(`/api/emergency-requests/${id}/cancel`, { reason });
  return data.data.request;
}

/**
 * GET /api/emergency-requests/:id/timeline
 */
export async function getEmergencyRequestTimeline(id) {
  const { data } = await apiClient.get(`/api/emergency-requests/${id}/timeline`);
  return data.data.timeline;
}

/**
 * POST /api/emergency-requests/:id/restore-production
 */
export async function restoreProduction(id, payload) {
  const { data } = await apiClient.post(
    `/api/emergency-requests/${id}/restore-production`,
    payload
  );
  return data.data;
}

/**
 * GET /api/emergency-requests/:id/images/:imageId (private authorized binary stream)
 */
export async function fetchRequestImageBlobUrl(requestId, imageId) {
  const response = await apiClient.get(
    `/api/emergency-requests/${requestId}/images/${imageId}`,
    { responseType: 'blob' }
  );
  return URL.createObjectURL(response.data);
}

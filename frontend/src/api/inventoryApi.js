import { apiClient } from './client.js';

/**
 * GET /api/inventory?page=&limit=&search=&category=&manufacturer=&condition=&availability=&organizationId=
 */
export async function listInventory(params = {}) {
  const cleanParams = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      cleanParams[key] = value;
    }
  }
  const { data } = await apiClient.get('/api/inventory', { params: cleanParams });
  return data.data;
}

/**
 * GET /api/inventory/:id
 */
export async function getInventoryById(id) {
  const { data } = await apiClient.get(`/api/inventory/${id}`);
  return data.data.item;
}

/**
 * POST /api/inventory
 */
export async function createInventoryItem(payload) {
  const { data } = await apiClient.post('/api/inventory', payload);
  return data.data.item;
}

/**
 * PATCH /api/inventory/:id
 */
export async function updateInventoryItem(id, payload) {
  const { data } = await apiClient.patch(`/api/inventory/${id}`, payload);
  return data.data.item;
}

/**
 * PATCH /api/inventory/:id/stock
 * Payload: { quantity } OR { delta }, plus optional { availability }
 */
export async function updateInventoryStock(id, payload) {
  const { data } = await apiClient.patch(`/api/inventory/${id}/stock`, payload);
  return data.data.item;
}

/**
 * DELETE /api/inventory/:id
 */
export async function deleteInventoryItem(id) {
  const { data } = await apiClient.delete(`/api/inventory/${id}`);
  return data.data;
}

/**
 * POST /api/inventory/import/preview (multipart/form-data, field name: file)
 */
export async function previewCsvImport(file, organizationId) {
  const formData = new FormData();
  formData.append('file', file);
  if (organizationId) {
    formData.append('organizationId', organizationId);
  }
  const { data } = await apiClient.post('/api/inventory/import/preview', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data;
}

/**
 * POST /api/inventory/import/confirm
 */
export async function confirmCsvImport(previewId) {
  const { data } = await apiClient.post('/api/inventory/import/confirm', { previewId });
  return data.data;
}

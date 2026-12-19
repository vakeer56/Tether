import { apiClient } from './client.js';

/**
 * GET /api/notifications?page=&limit=&unreadOnly=&organizationId=
 */
export async function fetchNotifications(params = { page: 1, limit: 10 }) {
  const { data } = await apiClient.get('/api/notifications', { params });
  return data.data;
}

/**
 * PATCH /api/notifications/:id/read
 */
export async function markNotificationRead(id) {
  const { data } = await apiClient.patch(`/api/notifications/${id}/read`);
  return data.data.notification;
}

/**
 * POST /api/notifications/mark-all-read
 */
export async function markAllNotificationsRead(organizationId) {
  const payload = organizationId ? { organizationId } : {};
  const { data } = await apiClient.post('/api/notifications/mark-all-read', payload);
  return data.data;
}

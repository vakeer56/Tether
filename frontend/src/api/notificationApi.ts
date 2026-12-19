import apiClient, { isDemoMode, unwrapData } from './client';
import { delayDemo, getDemoStore } from '../demo/demoAdapter';

export async function listNotifications(params?: { unreadOnly?: boolean; page?: number; limit?: number }) {
  if (isDemoMode()) {
    const s = getDemoStore();
    let list = [...s.notifications];
    const unreadCount = list.filter((n) => !n.read).length;
    if (params?.unreadOnly) {
      list = list.filter((n) => !n.read);
    }
    const page = Number(params?.page || 1);
    const limit = Number(params?.limit || 15);
    const start = (page - 1) * limit;
    return delayDemo({
      items: list.slice(start, start + limit),
      total: list.length,
      unreadCount,
      page,
      totalPages: Math.max(1, Math.ceil(list.length / limit)),
    });
  }
  const res = await apiClient.get('/api/notifications', { params });
  const raw = unwrapData<any>(res.data);
  if (Array.isArray(raw)) {
    return {
      items: raw,
      total: raw.length,
      unreadCount: raw.filter((n) => !n.read && !n.isRead).length,
      page: 1,
      totalPages: 1,
    };
  }
  const items = raw?.items || raw?.notifications || [];
  const pagination = raw?.pagination || {};
  return {
    items,
    total: pagination.total ?? raw?.total ?? items.length,
    unreadCount: raw?.unreadCount ?? items.filter((n: any) => !n.read && !n.isRead).length,
    page: pagination.page ?? raw?.page ?? 1,
    totalPages: pagination.totalPages ?? raw?.totalPages ?? 1,
  };
}

export async function markNotificationRead(id: string) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const found = s.notifications.find((n) => n._id === id);
    if (found) found.read = true;
    return delayDemo(found, 150);
  }
  const res = await apiClient.patch(`/api/notifications/${id}/read`);
  const data = unwrapData<any>(res.data);
  return data?.notification || data;
}

export async function markAllNotificationsRead() {
  if (isDemoMode()) {
    getDemoStore().notifications.forEach((n) => {
      n.read = true;
    });
    return delayDemo({ success: true }, 180);
  }
  const res = await apiClient.post('/api/notifications/mark-all-read');
  return unwrapData<any>(res.data);
}

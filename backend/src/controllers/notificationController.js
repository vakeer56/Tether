import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function getNotifications(req, res) {
  const result = await listNotifications(req.user, req.validatedQuery || req.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Notifications fetched successfully',
    data: result,
  });
}

export async function readNotification(req, res) {
  const notification = await markNotificationRead(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Notification marked as read',
    data: { notification },
  });
}

export async function readAllNotifications(req, res) {
  const result = await markAllNotificationsRead(req.user, req.body?.organizationId);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'All unread notifications marked as read',
    data: result,
  });
}

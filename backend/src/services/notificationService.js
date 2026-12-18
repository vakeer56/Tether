import mongoose from 'mongoose';
import { Notification } from '../models/Notification.js';
import { AppError } from '../utils/AppError.js';

function getUserOrgIdString(user) {
  if (!user?.organizationId) return null;
  if (typeof user.organizationId === 'object' && user.organizationId._id) {
    return user.organizationId._id.toString();
  }
  return user.organizationId.toString();
}

export async function listNotifications(user, query = {}) {
  const userOrgId = getUserOrgIdString(user);
  if (!userOrgId && user.role !== 'admin') {
    throw new AppError('User must belong to an organization', 403, 'FORBIDDEN');
  }

  const filter = {};
  if (user.role !== 'admin') {
    filter.organizationId = userOrgId;
  } else if (query.organizationId) {
    if (!mongoose.Types.ObjectId.isValid(query.organizationId)) {
      throw new AppError('Invalid organizationId filter', 400, 'INVALID_ID');
    }
    filter.organizationId = query.organizationId;
  }

  if (query.unreadOnly) {
    filter.read = false;
  }

  const unreadFilter = { ...filter, read: false };
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments(unreadFilter),
  ]);

  return {
    notifications,
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function markNotificationRead(user, notificationId) {
  if (!mongoose.Types.ObjectId.isValid(notificationId)) {
    throw new AppError(`Invalid notification ID: ${notificationId}`, 400, 'INVALID_ID');
  }

  const notification = await Notification.findById(notificationId);
  if (!notification) {
    throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  }

  const userOrgId = getUserOrgIdString(user);
  if (
    user.role !== 'admin' &&
    (!userOrgId || notification.organizationId.toString() !== userOrgId)
  ) {
    throw new AppError(
      'You are not authorized to modify this notification',
      403,
      'FORBIDDEN'
    );
  }

  if (!notification.read) {
    notification.read = true;
    notification.readAt = new Date();
    await notification.save();
  }

  return notification;
}

export async function markAllNotificationsRead(user, organizationId = null) {
  const userOrgId = getUserOrgIdString(user);
  if (!userOrgId && user.role !== 'admin') {
    throw new AppError('User must belong to an organization', 403, 'FORBIDDEN');
  }

  const filter = { read: false };
  if (user.role !== 'admin') {
    filter.organizationId = userOrgId;
  } else if (organizationId) {
    if (!mongoose.Types.ObjectId.isValid(organizationId)) {
      throw new AppError('Invalid organizationId', 400, 'INVALID_ID');
    }
    filter.organizationId = organizationId;
  }

  const now = new Date();
  const result = await Notification.updateMany(filter, {
    $set: { read: true, readAt: now },
  });

  return {
    modifiedCount: result.modifiedCount || 0,
    markedAt: now,
  };
}

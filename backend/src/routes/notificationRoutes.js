import { Router } from 'express';
import { z } from 'zod';
import {
  getNotifications,
  readAllNotifications,
  readNotification,
} from '../controllers/notificationController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  organizationId: z.string().regex(objectIdRegex, 'Invalid organization ID').optional(),
});

const router = Router();
router.use(authenticate);

router.get('/', validate(listNotificationsQuerySchema, 'query'), getNotifications);
router.post('/mark-all-read', readAllNotifications);
router.patch('/:id/read', readNotification);

export default router;

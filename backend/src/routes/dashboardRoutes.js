import { Router } from 'express';
import { z } from 'zod';
import {
  dashboardRecentActivity,
  dashboardRecoveryMetrics,
  dashboardSummary,
} from '../controllers/dashboardController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

const dashboardQuerySchema = z.object({
  organizationId: z.string().regex(objectIdRegex, 'Invalid organization ID').optional(),
});

const recentActivityQuerySchema = z.object({
  organizationId: z.string().regex(objectIdRegex, 'Invalid organization ID').optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const router = Router();
router.use(authenticate);

router.get('/summary', validate(dashboardQuerySchema, 'query'), dashboardSummary);
router.get(
  '/recent-activity',
  validate(recentActivityQuerySchema, 'query'),
  dashboardRecentActivity
);
router.get(
  '/recovery-metrics',
  validate(dashboardQuerySchema, 'query'),
  dashboardRecoveryMetrics
);

export default router;

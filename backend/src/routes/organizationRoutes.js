import { Router } from 'express';
import {
  createOrganization,
  getOrganizationById,
  listOrganizations,
  updateOrganization,
} from '../controllers/organizationController.js';
import { getOrganizationReliability } from '../controllers/lendingAgreementController.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createOrganizationSchema,
  listOrganizationsQuerySchema,
  updateOrganizationSchema,
} from '../validators/organizationValidator.js';

const router = Router();

router.get('/', validate(listOrganizationsQuerySchema, 'query'), listOrganizations);
router.get('/:id/reliability', authenticate, getOrganizationReliability);
router.get('/:id', getOrganizationById);
router.post('/', authenticate, validate(createOrganizationSchema), createOrganization);
router.patch(
  '/:id',
  authenticate,
  authorize('admin', 'org_admin'),
  validate(updateOrganizationSchema),
  updateOrganization
);

export default router;

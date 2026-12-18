import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import {
  cancelRequest,
  clarifyRequest,
  confirmRequest,
  createRequest,
  deleteRequest,
  getRequest,
  identifyRequest,
  listRequests,
  serveRequestImage,
  updateRequest,
} from '../controllers/emergencyRequestController.js';
import { listEligibleSuppliers } from '../controllers/supplierDiscoveryController.js';
import { getTimeline, restoreProduction } from '../controllers/recoveryController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  cancelEmergencyRequestSchema,
  clarifyEmergencyRequestSchema,
  confirmEmergencyRequestSchema,
  createEmergencyRequestSchema,
  identifyEmergencyRequestSchema,
  listEmergencyRequestsQuerySchema,
  updateEmergencyRequestSchema,
} from '../validators/emergencyRequestValidator.js';
import { restoreProductionSchema } from '../validators/recoveryValidator.js';
import { listSuppliersQuerySchema } from '../validators/supplierDiscoveryValidator.js';
import matchRoutes from './matchRoutes.js';

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.uploadMaxFileSizeBytes,
    files: env.uploadMaxFiles,
  },
});

/**
 * Runs multer array('images') only when Content-Type is multipart/form-data,
 * allowing endpoints to accept either application/json or multipart/form-data seamlessly.
 */
function optionalImagesUpload(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (contentType.toLowerCase().includes('multipart/form-data')) {
    return imageUpload.array('images', env.uploadMaxFiles)(req, res, next);
  }
  return next();
}

const router = Router();

router.use(authenticate);

router.get('/', validate(listEmergencyRequestsQuerySchema, 'query'), listRequests);
router.post('/', optionalImagesUpload, validate(createEmergencyRequestSchema), createRequest);

router.get('/:id/images/:imageId', serveRequestImage);
router.get('/:id', getRequest);
router.patch('/:id', optionalImagesUpload, validate(updateEmergencyRequestSchema), updateRequest);
router.delete('/:id', deleteRequest);

router.post(
  '/:id/identify',
  optionalImagesUpload,
  validate(identifyEmergencyRequestSchema),
  identifyRequest
);
router.post(
  '/:id/clarify',
  optionalImagesUpload,
  validate(clarifyEmergencyRequestSchema),
  clarifyRequest
);
router.post('/:id/confirm', validate(confirmEmergencyRequestSchema), confirmRequest);
router.post('/:id/cancel', validate(cancelEmergencyRequestSchema), cancelRequest);
router.get('/:id/timeline', getTimeline);
router.post(
  '/:id/restore-production',
  validate(restoreProductionSchema),
  restoreProduction
);
router.get('/:id/suppliers', validate(listSuppliersQuerySchema, 'query'), listEligibleSuppliers);
router.use('/:id/matches', matchRoutes);

export default router;

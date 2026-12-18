import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import {
  acceptAgreement,
  cancelAgreement,
  confirmReceipt,
  createAgreement,
  dispatchAgreement,
  dispatchReplacementDelivery,
  getAgreement,
  getAgreementHistory,
  getInventorySafety,
  getOrganizationReliability,
  getRiskAssessment,
  listAgreements,
  listAlerts,
  listIncomingAgreements,
  listOutgoingAgreements,
  listOverdueAgreements,
  openDispute,
  receiveReplacementDelivery,
  recordReplacement,
  rejectAgreement,
  resolveDispute,
  reviseAgreement,
  verifyReplacement,
} from '../controllers/lendingAgreementController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  acceptAgreementSchema,
  cancelAgreementSchema,
  confirmReceiptSchema,
  createLendingAgreementSchema,
  dispatchAgreementSchema,
  listAlertsQuerySchema,
  listLendingAgreementsQuerySchema,
  openDisputeSchema,
  rejectAgreementSchema,
  replacementCommitmentSchema,
  replacementDispatchSchema,
  replacementReceiptSchema,
  resolveDisputeSchema,
  reviseLendingAgreementSchema,
  verifyReplacementSchema,
} from '../validators/lendingAgreementValidator.js';

const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.uploadMaxFileSizeBytes,
    files: env.uploadMaxFiles,
  },
});

function optionalEvidenceUpload(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (contentType.toLowerCase().includes('multipart/form-data')) {
    return evidenceUpload.array('evidence', env.uploadMaxFiles)(req, res, next);
  }
  return next();
}

const router = Router();

router.use(authenticate);

// Static routes MUST be registered before dynamic /:id routes
router.post('/', validate(createLendingAgreementSchema), createAgreement);
router.get('/', validate(listLendingAgreementsQuerySchema, 'query'), listAgreements);
router.get('/incoming', validate(listLendingAgreementsQuerySchema, 'query'), listIncomingAgreements);
router.get('/outgoing', validate(listLendingAgreementsQuerySchema, 'query'), listOutgoingAgreements);
router.get('/overdue', validate(listLendingAgreementsQuerySchema, 'query'), listOverdueAgreements);
router.get('/alerts', validate(listAlertsQuerySchema, 'query'), listAlerts);
router.get('/reliability/:organizationId', getOrganizationReliability);

// Dynamic agreement routes
router.get('/:id', getAgreement);
router.patch('/:id', validate(reviseLendingAgreementSchema), reviseAgreement);
router.post('/:id/accept', validate(acceptAgreementSchema), acceptAgreement);
router.post('/:id/reject', validate(rejectAgreementSchema), rejectAgreement);
router.post('/:id/cancel', validate(cancelAgreementSchema), cancelAgreement);
router.post('/:id/dispatch', validate(dispatchAgreementSchema), dispatchAgreement);
router.post('/:id/confirm-receipt', validate(confirmReceiptSchema), confirmReceipt);
router.post('/:id/replacement', validate(replacementCommitmentSchema), recordReplacement);
router.post(
  '/:id/replacement-dispatch',
  validate(replacementDispatchSchema),
  dispatchReplacementDelivery
);
router.post(
  '/:id/replacement-receipt',
  validate(replacementReceiptSchema),
  receiveReplacementDelivery
);
router.post('/:id/verify-replacement', validate(verifyReplacementSchema), verifyReplacement);
router.post('/:id/disputes', optionalEvidenceUpload, validate(openDisputeSchema), openDispute);
router.post('/:id/resolve-dispute', validate(resolveDisputeSchema), resolveDispute);
router.get('/:id/history', getAgreementHistory);
router.get('/:id/risk-assessment', getRiskAssessment);
router.get('/:id/inventory-safety', getInventorySafety);

export default router;

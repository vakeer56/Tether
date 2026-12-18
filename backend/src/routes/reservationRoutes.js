import { Router } from 'express';
import {
  acceptReservation,
  cancelReservation,
  confirmStock,
  createReservation,
  fulfillReservation,
  getReservation,
  getReservationHistory,
  listAllReservations,
  listIncomingReservations,
  listOutgoingReservations,
  rejectReservation,
  suggestAlternative,
} from '../controllers/reservationController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  acceptReservationSchema,
  cancelReservationSchema,
  confirmStockSchema,
  createReservationSchema,
  fulfillReservationSchema,
  listReservationsQuerySchema,
  rejectReservationSchema,
  suggestAlternativeSchema,
} from '../validators/reservationValidator.js';

const router = Router();

router.use(authenticate);

router.post('/', validate(createReservationSchema), createReservation);
router.get('/', validate(listReservationsQuerySchema, 'query'), listAllReservations);
router.get('/incoming', validate(listReservationsQuerySchema, 'query'), listIncomingReservations);
router.get('/outgoing', validate(listReservationsQuerySchema, 'query'), listOutgoingReservations);

router.get('/:id', getReservation);
router.get('/:id/history', getReservationHistory);
router.post('/:id/confirm-stock', validate(confirmStockSchema), confirmStock);
router.post('/:id/accept', validate(acceptReservationSchema), acceptReservation);
router.post('/:id/reject', validate(rejectReservationSchema), rejectReservation);
router.post('/:id/cancel', validate(cancelReservationSchema), cancelReservation);
router.post('/:id/suggest-alternative', validate(suggestAlternativeSchema), suggestAlternative);
router.post('/:id/fulfill', validate(fulfillReservationSchema), fulfillReservation);

export default router;

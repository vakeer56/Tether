import {
  acceptReservation as acceptReservationService,
  cancelReservation as cancelReservationService,
  confirmPhysicalStock as confirmPhysicalStockService,
  createReservation as createReservationService,
  fulfillReservation as fulfillReservationService,
  getReservationById as getReservationByIdService,
  getReservationHistory as getReservationHistoryService,
  listReservations as listReservationsService,
  rejectReservation as rejectReservationService,
  suggestAlternative as suggestAlternativeService,
} from '../services/reservationService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function createReservation(req, res) {
  const headerIdempotencyKey = req.headers['idempotency-key'];
  const { reservation, idempotentReplay } = await createReservationService(
    req.user,
    req.body,
    typeof headerIdempotencyKey === 'string' ? headerIdempotencyKey : null
  );

  return sendSuccess(res, {
    statusCode: idempotentReplay ? 200 : 201,
    message: idempotentReplay
      ? 'Existing reservation returned (idempotent replay)'
      : 'Reservation request created successfully',
    data: { reservation, idempotentReplay },
  });
}

export async function listAllReservations(req, res) {
  const result = await listReservationsService(req.user, req.validatedQuery || req.query, 'all');
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Reservations fetched successfully',
    data: result,
  });
}

export async function listIncomingReservations(req, res) {
  const result = await listReservationsService(
    req.user,
    req.validatedQuery || req.query,
    'incoming'
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Incoming reservations fetched successfully',
    data: result,
  });
}

export async function listOutgoingReservations(req, res) {
  const result = await listReservationsService(
    req.user,
    req.validatedQuery || req.query,
    'outgoing'
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Outgoing reservations fetched successfully',
    data: result,
  });
}

export async function getReservation(req, res) {
  const reservation = await getReservationByIdService(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Reservation fetched successfully',
    data: { reservation },
  });
}

export async function getReservationHistory(req, res) {
  const result = await getReservationHistoryService(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Reservation audit history fetched successfully',
    data: result,
  });
}

export async function confirmStock(req, res) {
  const reservation = await confirmPhysicalStockService(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Physical stock availability recorded successfully',
    data: { reservation },
  });
}

export async function acceptReservation(req, res) {
  const reservation = await acceptReservationService(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Reservation accepted and inventory held successfully',
    data: { reservation },
  });
}

export async function rejectReservation(req, res) {
  const reservation = await rejectReservationService(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Reservation rejected successfully',
    data: { reservation },
  });
}

export async function cancelReservation(req, res) {
  const reservation = await cancelReservationService(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Reservation cancelled successfully',
    data: { reservation },
  });
}

export async function suggestAlternative(req, res) {
  const reservation = await suggestAlternativeService(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Alternative component suggestion recorded successfully',
    data: { reservation },
  });
}

export async function fulfillReservation(req, res) {
  const reservation = await fulfillReservationService(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Reservation fulfilled and stock deducted successfully',
    data: { reservation },
  });
}

import { env } from '../config/env.js';
import { EmergencyRequest } from '../models/EmergencyRequest.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { MatchResult } from '../models/MatchResult.js';
import { Organization } from '../models/Organization.js';
import {
  ACTIVE_RESERVATION_STATUSES,
  Reservation,
  generateReservationCode,
} from '../models/Reservation.js';
import { AppError } from '../utils/AppError.js';
import { expireSingleReservationIfDue } from './reservationExpirationWorker.js';

const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;
const RESERVATION_CODE_RE = /^RES-\d{8}-[A-F0-9]{6}$/i;
const REQUEST_CODE_RE = /^ER-\d{8}-[A-F0-9]{6}$/i;
const MATCH_CODE_RE = /^MR-[A-F0-9]{8}$/i;

function getUserOrgIdString(user) {
  if (!user?.organizationId) return null;
  if (typeof user.organizationId === 'object' && user.organizationId._id) {
    return user.organizationId._id.toString();
  }
  return user.organizationId.toString();
}

async function findReservationByIdOrCode(idOrCode) {
  const filter = {};
  if (OBJECT_ID_RE.test(idOrCode)) {
    filter._id = idOrCode;
  } else if (RESERVATION_CODE_RE.test(idOrCode)) {
    filter.reservationCode = idOrCode.toUpperCase();
  } else {
    throw new AppError(`Invalid reservation identifier: ${idOrCode}`, 400, 'INVALID_ID');
  }

  const doc = await Reservation.findOne(filter);
  if (!doc) {
    throw new AppError('Reservation not found', 404, 'RESERVATION_NOT_FOUND');
  }
  return doc;
}

function assertParticipantAccess(user, reservation) {
  if (user.role === 'admin') return;
  const userOrgId = getUserOrgIdString(user);
  if (
    !userOrgId ||
    (userOrgId !== reservation.requesterOrganizationId.toString() &&
      userOrgId !== reservation.supplierOrganizationId.toString())
  ) {
    throw new AppError(
      'You are not authorized to access this reservation',
      403,
      'FORBIDDEN'
    );
  }
}

function assertRequesterAccess(user, reservation) {
  if (user.role === 'admin') return;
  const userOrgId = getUserOrgIdString(user);
  if (!userOrgId || userOrgId !== reservation.requesterOrganizationId.toString()) {
    throw new AppError(
      'Only the requesting organization can perform this action',
      403,
      'FORBIDDEN'
    );
  }
}

function assertSupplierAccess(user, reservation) {
  if (user.role === 'admin') return;
  const userOrgId = getUserOrgIdString(user);
  if (!userOrgId || userOrgId !== reservation.supplierOrganizationId.toString()) {
    throw new AppError(
      'Only the supplying organization can perform this action',
      403,
      'FORBIDDEN'
    );
  }
}

async function resolveEmergencyRequest(idOrCode) {
  const filter = { isDeleted: false };
  if (OBJECT_ID_RE.test(idOrCode)) filter._id = idOrCode;
  else if (REQUEST_CODE_RE.test(idOrCode)) filter.requestId = idOrCode.toUpperCase();
  else throw new AppError(`Invalid emergency request identifier: ${idOrCode}`, 400, 'INVALID_ID');

  const doc = await EmergencyRequest.findOne(filter);
  if (!doc) {
    throw new AppError('Emergency request not found', 404, 'REQUEST_NOT_FOUND');
  }
  return doc;
}

async function resolveMatchResult(matchIdOrCode, emergencyRequestId) {
  const filter = { emergencyRequestId };
  if (OBJECT_ID_RE.test(matchIdOrCode)) filter._id = matchIdOrCode;
  else if (MATCH_CODE_RE.test(matchIdOrCode)) filter.matchId = matchIdOrCode.toUpperCase();
  else throw new AppError(`Invalid match identifier: ${matchIdOrCode}`, 400, 'INVALID_ID');

  const doc = await MatchResult.findOne(filter);
  if (!doc) {
    throw new AppError('Match result not found for this emergency request', 404, 'MATCH_NOT_FOUND');
  }
  return doc;
}

/**
 * POST /api/reservations
 * Creates a pending reservation without locking stock yet.
 */
export async function createReservation(user, payload, headerIdempotencyKey = null) {
  const requesterOrgId = getUserOrgIdString(user);
  if (!requesterOrgId && user.role !== 'admin') {
    throw new AppError(
      'User must belong to an organization to create a reservation',
      403,
      'FORBIDDEN'
    );
  }

  const effectiveIdempotencyKey =
    payload.idempotencyKey?.trim() || headerIdempotencyKey?.trim() || undefined;

  const reqDoc = await resolveEmergencyRequest(payload.emergencyRequestId);

  if (user.role !== 'admin' && reqDoc.requesterOrganizationId.toString() !== requesterOrgId) {
    throw new AppError(
      "You are not authorized to create a reservation for another organization's emergency request",
      403,
      'FORBIDDEN'
    );
  }

  if (
    reqDoc.status !== 'confirmed' ||
    !reqDoc.confirmedRequirements ||
    reqDoc.confirmedRequirements.eligibleForCompatibilityMatching !== true
  ) {
    throw new AppError(
      'Emergency request must be confirmed before creating a reservation',
      409,
      'REQUEST_NOT_CONFIRMED'
    );
  }

  // Idempotency check before creating
  if (effectiveIdempotencyKey) {
    const existingIdempotent = await Reservation.findOne({
      requesterOrganizationId: reqDoc.requesterOrganizationId,
      idempotencyKey: effectiveIdempotencyKey,
    });
    if (existingIdempotent) {
      return { reservation: existingIdempotent, idempotentReplay: true };
    }
  }

  const matchDoc = await resolveMatchResult(payload.matchResultId, reqDoc._id);

  if (matchDoc.compatibilityClassification === 'incompatible') {
    throw new AppError(
      'Cannot create a reservation for an incompatible component match',
      400,
      'INCOMPATIBLE_COMPONENT'
    );
  }

  if (
    matchDoc.compatibilityClassification === 'unverified_alternative' &&
    payload.engineeringApprovalConfirmed !== true
  ) {
    throw new AppError(
      'Unverified alternative matches require explicit engineeringApprovalConfirmed=true before reservation',
      400,
      'ENGINEERING_APPROVAL_REQUIRED'
    );
  }

  // Prevent self-reservations
  if (matchDoc.supplierOrganizationId.toString() === reqDoc.requesterOrganizationId.toString()) {
    throw new AppError(
      'An organization cannot reserve inventory from itself',
      400,
      'SELF_RESERVATION_NOT_ALLOWED'
    );
  }

  const [supplierOrg, item] = await Promise.all([
    Organization.findById(matchDoc.supplierOrganizationId).lean(),
    InventoryItem.findById(matchDoc.inventoryItemId).lean(),
  ]);

  if (!supplierOrg || supplierOrg.verificationStatus !== 'verified') {
    throw new AppError(
      'Supplier organization is not verified or eligible for reservations',
      409,
      'SUPPLIER_INELIGIBLE'
    );
  }

  if (!item || item.isDeleted === true || item.availability !== true || item.isShareable === false) {
    throw new AppError(
      'Target inventory item is no longer available or shareable',
      409,
      'INVENTORY_UNAVAILABLE'
    );
  }

  const requestedQuantity = Number(
    payload.requestedQuantity ?? reqDoc.confirmedRequirements?.quantity ?? reqDoc.quantity ?? 1
  );
  const availableQuantity = Math.max(0, (item.quantity || 0) - (item.reservedQuantity || 0));

  if (requestedQuantity < 1 || requestedQuantity > availableQuantity) {
    throw new AppError(
      `Insufficient available inventory (${availableQuantity} available, ${requestedQuantity} requested)`,
      409,
      'INSUFFICIENT_STOCK'
    );
  }

  // Check duplicate active reservation cleanly (also enforced by partial unique index)
  const existingActive = await Reservation.findOne({
    requesterOrganizationId: reqDoc.requesterOrganizationId,
    emergencyRequestId: reqDoc._id,
    inventoryItemId: item._id,
    status: { $in: ACTIVE_RESERVATION_STATUSES },
  });

  if (existingActive) {
    // Expire on-the-fly if overdue before rejecting as duplicate
    const expired = await expireSingleReservationIfDue(existingActive._id);
    if (!expired) {
      throw new AppError(
        'An active reservation already exists for this emergency request and inventory item',
        409,
        'DUPLICATE_ACTIVE_RESERVATION'
      );
    }
  }

  const now = new Date();
  const pendingMinutes = Number(
    process.env.RESERVATION_PENDING_TIMEOUT_MINUTES || env.reservationPendingTimeoutMinutes || 15
  );
  const pendingExpiresAt = new Date(now.getTime() + pendingMinutes * 60_000);

  try {
    const reservation = await Reservation.create({
      reservationCode: generateReservationCode(now),
      emergencyRequestId: reqDoc._id,
      requestCode: reqDoc.requestId,
      matchResultId: matchDoc._id,
      matchCode: matchDoc.matchId,
      inventoryItemId: item._id,
      requesterOrganizationId: reqDoc.requesterOrganizationId,
      supplierOrganizationId: supplierOrg._id,
      createdBy: user._id,
      reservationType: payload.reservationType || 'emergency_hold',
      componentSnapshot: {
        partName: item.partName,
        partNumber: item.partNumber || '',
        manufacturer: item.manufacturer || '',
        category: item.category,
        unit: item.unit || 'pcs',
        compatibilityClassification: matchDoc.compatibilityClassification,
        engineeringApprovalConfirmed: Boolean(payload.engineeringApprovalConfirmed),
        engineeringApprovalNotes: payload.engineeringApprovalNotes || '',
      },
      requestedQuantity,
      reservedQuantity: 0,
      status: 'pending',
      inventoryHoldState: 'none',
      requesterNotes: payload.requesterNotes || '',
      pendingExpiresAt,
      expiresAt: pendingExpiresAt,
      idempotencyKey: effectiveIdempotencyKey,
      lendingAgreementEligible: payload.reservationType === 'lending_candidate',
      isDemo: Boolean(reqDoc.isDemo),
      statusHistory: [
        {
          eventType: 'RESERVATION_CREATED',
          actorId: user._id,
          actorType: 'user',
          actorOrganizationId: reqDoc.requesterOrganizationId,
          previousStatus: null,
          newStatus: 'pending',
          quantityAffected: requestedQuantity,
          reason:
            payload.requesterNotes ||
            `Pending reservation requested for ${requestedQuantity} ${item.unit || 'pcs'}`,
          metadata: {
            matchCode: matchDoc.matchId,
            compatibilityClassification: matchDoc.compatibilityClassification,
          },
          timestamp: now,
        },
      ],
    });

    await MatchResult.updateOne(
      { _id: matchDoc._id },
      { $set: { stockConfirmationStatus: 'pending' } }
    );

    return { reservation, idempotentReplay: false };
  } catch (err) {
    if (err?.code === 11000) {
      if (effectiveIdempotencyKey) {
        const replayed = await Reservation.findOne({
          requesterOrganizationId: reqDoc.requesterOrganizationId,
          idempotencyKey: effectiveIdempotencyKey,
        });
        if (replayed) {
          return { reservation: replayed, idempotentReplay: true };
        }
      }
      throw new AppError(
        'An active reservation already exists for this emergency request and inventory item',
        409,
        'DUPLICATE_ACTIVE_RESERVATION'
      );
    }
    throw err;
  }
}

export async function listReservations(user, query = {}, scope = 'all') {
  const userOrgId = getUserOrgIdString(user);
  if (!userOrgId && user.role !== 'admin') {
    throw new AppError('User must belong to an organization', 403, 'FORBIDDEN');
  }

  const filter = {};

  if (user.role === 'admin') {
    if (scope === 'incoming' && userOrgId) {
      filter.supplierOrganizationId = userOrgId;
    } else if (scope === 'outgoing' && userOrgId) {
      filter.requesterOrganizationId = userOrgId;
    }
  } else {
    if (scope === 'incoming') {
      filter.supplierOrganizationId = userOrgId;
    } else if (scope === 'outgoing') {
      filter.requesterOrganizationId = userOrgId;
    } else {
      filter.$or = [
        { requesterOrganizationId: userOrgId },
        { supplierOrganizationId: userOrgId },
      ];
    }
  }

  if (query.status) {
    filter.status = query.status;
  }
  if (query.emergencyRequestId) {
    if (OBJECT_ID_RE.test(query.emergencyRequestId)) {
      filter.emergencyRequestId = query.emergencyRequestId;
    } else {
      filter.requestCode = query.emergencyRequestId.toUpperCase();
    }
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  // Enforce expiry on due candidate items before returning filtered view
  const dueDocs = await Reservation.find({
    ...filter,
    status: { $in: ACTIVE_RESERVATION_STATUSES },
    expiresAt: { $lte: new Date() },
  })
    .select('_id')
    .lean();

  for (const d of dueDocs) {
    await expireSingleReservationIfDue(d._id);
  }

  const [items, total] = await Promise.all([
    Reservation.find(filter)
      .populate('requesterOrganizationId', 'name type address verificationStatus')
      .populate('supplierOrganizationId', 'name type address verificationStatus')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Reservation.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getReservationById(user, idOrCode) {
  let doc = await findReservationByIdOrCode(idOrCode);
  assertParticipantAccess(user, doc);

  const expired = await expireSingleReservationIfDue(doc._id);
  if (expired) {
    doc = expired;
  }

  await doc.populate([
    { path: 'requesterOrganizationId', select: 'name type address verificationStatus' },
    { path: 'supplierOrganizationId', select: 'name type address verificationStatus' },
    { path: 'inventoryItemId', select: 'partName partNumber manufacturer category quantity reservedQuantity availability unit price' },
  ]);

  return doc;
}

export async function getReservationHistory(user, idOrCode) {
  let doc = await findReservationByIdOrCode(idOrCode);
  assertParticipantAccess(user, doc);

  const expired = await expireSingleReservationIfDue(doc._id);
  if (expired) {
    doc = expired;
  }

  return {
    reservationId: doc._id,
    reservationCode: doc.reservationCode,
    status: doc.status,
    history: doc.statusHistory,
  };
}

/**
 * POST /api/reservations/:id/confirm-stock
 * Explicit supplier physical warehouse/shelf stock confirmation.
 * NEVER mutates InventoryItem.quantity on discrepancy reports.
 */
export async function confirmPhysicalStock(user, idOrCode, payload) {
  const existing = await findReservationByIdOrCode(idOrCode);
  assertSupplierAccess(user, existing);

  const expired = await expireSingleReservationIfDue(existing._id);
  if (expired) {
    throw new AppError('Reservation has already expired', 409, 'RESERVATION_EXPIRED');
  }

  if (existing.status !== 'pending') {
    throw new AppError(
      `Physical stock confirmation is only allowed on 'pending' reservations (current: '${existing.status}')`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const now = new Date();
  const confirmed = Boolean(payload.isAvailable) && payload.confirmedAvailableQuantity > 0;
  const discrepancyDetected =
    Boolean(payload.discrepancyReported) ||
    !payload.isAvailable ||
    payload.confirmedAvailableQuantity < existing.requestedQuantity;

  const updated = await Reservation.findOneAndUpdate(
    { _id: existing._id, status: 'pending' },
    {
      $set: {
        physicalStockConfirmation: {
          confirmed,
          isAvailable: payload.isAvailable,
          confirmedAvailableQuantity: payload.confirmedAvailableQuantity,
          confirmedBy: user._id,
          confirmedAt: now,
          discrepancyReported: discrepancyDetected,
          discrepancyNotes: payload.discrepancyNotes || '',
          notes: payload.notes || '',
        },
        supplierResponse: {
          message: payload.notes || existing.supplierResponse?.message || '',
          respondedBy: user._id,
          respondedAt: now,
        },
      },
      $push: {
        statusHistory: {
          eventType: 'STOCK_PHYSICALLY_CONFIRMED',
          actorId: user._id,
          actorType: 'user',
          actorOrganizationId: existing.supplierOrganizationId,
          previousStatus: 'pending',
          newStatus: 'pending',
          quantityAffected: payload.confirmedAvailableQuantity,
          reason: payload.discrepancyReported
            ? `Physical stock checked with discrepancy reported (${payload.discrepancyNotes})`
            : `Physical stock confirmed: available=${payload.isAvailable}, qty=${payload.confirmedAvailableQuantity}`,
          metadata: {
            isAvailable: payload.isAvailable,
            confirmedAvailableQuantity: payload.confirmedAvailableQuantity,
            discrepancyReported: Boolean(payload.discrepancyReported),
          },
          timestamp: now,
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError('Reservation status changed concurrently', 409, 'INVALID_STATUS_TRANSITION');
  }

  await MatchResult.updateOne(
    { _id: updated.matchResultId },
    {
      $set: {
        stockConfirmationStatus:
          confirmed && payload.confirmedAvailableQuantity >= updated.requestedQuantity
            ? 'confirmed'
            : 'rejected',
      },
    }
  );

  return updated;
}

/**
 * POST /api/reservations/:id/accept
 * Requires explicit physical confirmation and atomically locks InventoryItem.reservedQuantity.
 */
export async function acceptReservation(user, idOrCode, payload = {}) {
  const existing = await findReservationByIdOrCode(idOrCode);
  assertSupplierAccess(user, existing);

  const expired = await expireSingleReservationIfDue(existing._id);
  if (expired) {
    throw new AppError('Cannot accept an expired reservation', 409, 'RESERVATION_EXPIRED');
  }

  if (existing.status !== 'pending') {
    throw new AppError(
      `Cannot accept reservation in '${existing.status}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const phys = existing.physicalStockConfirmation;
  if (!phys || !phys.confirmedAt) {
    throw new AppError(
      'Supplier must physically confirm stock availability before accepting a reservation',
      409,
      'PHYSICAL_CONFIRMATION_REQUIRED'
    );
  }

  const qtyToReserve = Number(payload.reservedQuantity ?? existing.requestedQuantity);
  if (qtyToReserve < 1 || qtyToReserve > existing.requestedQuantity) {
    throw new AppError(
      `Reserved quantity (${qtyToReserve}) must be between 1 and requested quantity (${existing.requestedQuantity})`,
      400,
      'INVALID_QUANTITY'
    );
  }

  if (phys.isAvailable !== true || (phys.confirmedAvailableQuantity ?? 0) < qtyToReserve) {
    throw new AppError(
      `Physically confirmed quantity (${phys.confirmedAvailableQuantity ?? 0}) is insufficient to reserve ${qtyToReserve}`,
      409,
      'INSUFFICIENT_CONFIRMED_STOCK'
    );
  }

  const now = new Date();

  // Step 1: Atomically claim the pending reservation transition so concurrent accept calls serialize safely
  const claimed = await Reservation.findOneAndUpdate(
    {
      _id: existing._id,
      status: 'pending',
      inventoryHoldState: 'none',
      expiresAt: { $gt: now },
    },
    {
      $set: {
        inventoryHoldState: 'holding',
        holdTransitionAt: now,
      },
    },
    { new: true }
  );

  if (!claimed) {
    const latest = await Reservation.findById(existing._id).lean();
    if (latest && latest.expiresAt <= now) {
      await expireSingleReservationIfDue(existing._id, now);
      throw new AppError('Cannot accept an expired reservation', 409, 'RESERVATION_EXPIRED');
    }
    throw new AppError(
      'Reservation could not be accepted because it is already processed or transitioning concurrently',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  // Step 2: Atomic single-document conditional stock lock on InventoryItem
  const lockedItem = await InventoryItem.findOneAndUpdate(
    {
      _id: claimed.inventoryItemId,
      availability: true,
      isDeleted: { $ne: true },
      isShareable: { $ne: false },
      $expr: {
        $gte: [{ $subtract: ['$quantity', '$reservedQuantity'] }, qtyToReserve],
      },
    },
    {
      $inc: { reservedQuantity: qtyToReserve },
    },
    { new: true, runValidators: true }
  );

  if (!lockedItem) {
    await Reservation.updateOne(
      { _id: claimed._id, inventoryHoldState: 'holding' },
      { $set: { inventoryHoldState: 'none', holdTransitionAt: null } }
    );
    throw new AppError(
      'Insufficient available stock to accept this reservation',
      409,
      'INSUFFICIENT_STOCK'
    );
  }

  // Step 3: Finalize Reservation state (with compensation rollback if persistence fails)
  const holdMinutes = Number(
    process.env.RESERVATION_HOLD_MINUTES || env.reservationHoldMinutes || 30
  );
  const holdExpiresAt = new Date(now.getTime() + holdMinutes * 60_000);

  try {
    const accepted = await Reservation.findOneAndUpdate(
      { _id: claimed._id, status: 'pending', inventoryHoldState: 'holding' },
      {
        $set: {
          status: 'accepted',
          inventoryHoldState: 'held',
          holdTransitionAt: null,
          reservedQuantity: qtyToReserve,
          acceptedBy: user._id,
          acceptedAt: now,
          holdExpiresAt,
          expiresAt: holdExpiresAt,
          supplierResponse: {
            message: payload.message || 'Reservation accepted and stock held',
            respondedBy: user._id,
            respondedAt: now,
          },
        },
        $push: {
          statusHistory: {
            $each: [
              {
                eventType: 'INVENTORY_RESERVED',
                actorId: user._id,
                actorType: 'user',
                actorOrganizationId: claimed.supplierOrganizationId,
                previousStatus: 'pending',
                newStatus: 'pending',
                quantityAffected: qtyToReserve,
                reason: `Atomically locked ${qtyToReserve} unit(s) in inventory`,
                metadata: {
                  inventoryItemId: lockedItem._id,
                  resultingReservedQuantity: lockedItem.reservedQuantity,
                  resultingAvailableQuantity: Math.max(
                    0,
                    lockedItem.quantity - lockedItem.reservedQuantity
                  ),
                },
                timestamp: now,
              },
              {
                eventType: 'RESERVATION_ACCEPTED',
                actorId: user._id,
                actorType: 'user',
                actorOrganizationId: claimed.supplierOrganizationId,
                previousStatus: 'pending',
                newStatus: 'accepted',
                quantityAffected: qtyToReserve,
                reason: payload.message || 'Supplier accepted reservation',
                metadata: { holdExpiresAt },
                timestamp: now,
              },
            ],
          },
        },
      },
      { new: true }
    );

    if (!accepted) {
      throw new AppError('Failed to finalize reservation acceptance', 500, 'RESERVATION_SYNC_ERROR');
    }

    return accepted;
  } catch (err) {
    // Compensate inventory hold immediately on failure
    await InventoryItem.findOneAndUpdate(
      { _id: claimed.inventoryItemId, reservedQuantity: { $gte: qtyToReserve } },
      { $inc: { reservedQuantity: -qtyToReserve } }
    );
    await Reservation.updateOne(
      { _id: claimed._id, inventoryHoldState: 'holding' },
      { $set: { inventoryHoldState: 'none', holdTransitionAt: null } }
    );
    throw err;
  }
}

/**
 * POST /api/reservations/:id/reject
 * Supplier rejects a pending reservation (never deducts inventory).
 */
export async function rejectReservation(user, idOrCode, payload) {
  const existing = await findReservationByIdOrCode(idOrCode);
  assertSupplierAccess(user, existing);

  const expired = await expireSingleReservationIfDue(existing._id);
  if (expired) {
    throw new AppError('Reservation has already expired', 409, 'RESERVATION_EXPIRED');
  }

  if (existing.status !== 'pending') {
    throw new AppError(
      `Only 'pending' reservations can be rejected (current: '${existing.status}')`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const now = new Date();
  const updated = await Reservation.findOneAndUpdate(
    { _id: existing._id, status: 'pending', inventoryHoldState: 'none' },
    {
      $set: {
        status: 'rejected',
        rejectionReason: payload.reason,
        supplierResponse: {
          message: payload.message || payload.reason,
          respondedBy: user._id,
          respondedAt: now,
        },
      },
      $push: {
        statusHistory: {
          eventType: 'RESERVATION_REJECTED',
          actorId: user._id,
          actorType: 'user',
          actorOrganizationId: existing.supplierOrganizationId,
          previousStatus: 'pending',
          newStatus: 'rejected',
          quantityAffected: 0,
          reason: payload.reason,
          timestamp: now,
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError('Reservation status changed concurrently', 409, 'INVALID_STATUS_TRANSITION');
  }

  await MatchResult.updateOne(
    { _id: updated.matchResultId },
    { $set: { stockConfirmationStatus: 'rejected' } }
  );

  return updated;
}

/**
 * POST /api/reservations/:id/suggest-alternative
 * Supplier proposes an alternative inventory item or part without auto-approving or locking stock.
 */
export async function suggestAlternative(user, idOrCode, payload) {
  const existing = await findReservationByIdOrCode(idOrCode);
  assertSupplierAccess(user, existing);

  const expired = await expireSingleReservationIfDue(existing._id);
  if (expired) {
    throw new AppError('Reservation has already expired', 409, 'RESERVATION_EXPIRED');
  }

  if (existing.status !== 'pending') {
    throw new AppError(
      `Alternatives can only be suggested on 'pending' reservations (current: '${existing.status}')`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  let suggestionPayload = {
    suggestedInventoryItemId: null,
    partName: payload.partName || '',
    partNumber: payload.partNumber || '',
    manufacturer: payload.manufacturer || '',
    availableQuantity: payload.availableQuantity ?? null,
    unit: payload.unit || 'pcs',
    price: payload.price ?? null,
    notes: payload.notes || '',
    suggestedBy: user._id,
    suggestedAt: new Date(),
  };

  if (payload.suggestedInventoryItemId) {
    const altItem = await InventoryItem.findById(payload.suggestedInventoryItemId).lean();
    if (!altItem || altItem.isDeleted === true) {
      throw new AppError('Suggested inventory item not found', 404, 'INVENTORY_NOT_FOUND');
    }
    if (altItem.organizationId.toString() !== existing.supplierOrganizationId.toString()) {
      throw new AppError(
        'Suggested inventory item must belong to the supplying organization',
        403,
        'FORBIDDEN'
      );
    }
    suggestionPayload = {
      ...suggestionPayload,
      suggestedInventoryItemId: altItem._id,
      partName: payload.partName || altItem.partName,
      partNumber: payload.partNumber || altItem.partNumber || '',
      manufacturer: payload.manufacturer || altItem.manufacturer || '',
      availableQuantity:
        payload.availableQuantity ??
        Math.max(0, (altItem.quantity || 0) - (altItem.reservedQuantity || 0)),
      unit: payload.unit || altItem.unit || 'pcs',
      price: payload.price ?? (altItem.price > 0 ? altItem.price : null),
    };
  }

  if (!suggestionPayload.partName) {
    throw new AppError(
      'partName or suggestedInventoryItemId is required when suggesting an alternative',
      400,
      'VALIDATION_ERROR'
    );
  }

  const now = new Date();
  const updated = await Reservation.findOneAndUpdate(
    { _id: existing._id, status: 'pending' },
    {
      $push: {
        alternativeSuggestions: suggestionPayload,
        statusHistory: {
          eventType: 'ALTERNATIVE_SUGGESTED',
          actorId: user._id,
          actorType: 'user',
          actorOrganizationId: existing.supplierOrganizationId,
          previousStatus: 'pending',
          newStatus: 'pending',
          quantityAffected: suggestionPayload.availableQuantity,
          reason:
            payload.notes ||
            `Supplier suggested alternative component: ${suggestionPayload.partName} (${suggestionPayload.partNumber || 'N/A'})`,
          metadata: {
            suggestedInventoryItemId: suggestionPayload.suggestedInventoryItemId,
            partName: suggestionPayload.partName,
            partNumber: suggestionPayload.partNumber,
            autoApproved: false,
          },
          timestamp: now,
        },
      },
      $set: {
        'supplierResponse.message':
          payload.notes || `Suggested alternative: ${suggestionPayload.partName}`,
        'supplierResponse.respondedBy': user._id,
        'supplierResponse.respondedAt': now,
      },
    },
    { new: true }
  );

  return updated;
}

/**
 * POST /api/reservations/:id/cancel
 * Requester cancels a pending or accepted reservation. Releases held stock exactly once.
 */
export async function cancelReservation(user, idOrCode, payload = {}) {
  const existing = await findReservationByIdOrCode(idOrCode);
  assertRequesterAccess(user, existing);

  const expired = await expireSingleReservationIfDue(existing._id);
  if (expired) {
    throw new AppError(
      'Cannot cancel reservation because it has already expired',
      409,
      'RESERVATION_EXPIRED'
    );
  }

  const now = new Date();
  const reason = payload.reason || 'Cancelled by requesting organization';

  if (existing.status === 'pending') {
    const cancelledPending = await Reservation.findOneAndUpdate(
      { _id: existing._id, status: 'pending', inventoryHoldState: 'none' },
      {
        $set: {
          status: 'cancelled',
          cancellationReason: reason,
          cancelledBy: user._id,
          cancelledAt: now,
        },
        $push: {
          statusHistory: {
            eventType: 'RESERVATION_CANCELLED',
            actorId: user._id,
            actorType: 'user',
            actorOrganizationId: existing.requesterOrganizationId,
            previousStatus: 'pending',
            newStatus: 'cancelled',
            quantityAffected: 0,
            reason,
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (!cancelledPending) {
      throw new AppError(
        'Reservation status changed concurrently and could not be cancelled',
        409,
        'INVALID_STATUS_TRANSITION'
      );
    }

    await MatchResult.updateOne(
      { _id: cancelledPending.matchResultId },
      { $set: { stockConfirmationStatus: 'not_requested' } }
    );

    return cancelledPending;
  }

  if (existing.status === 'accepted') {
    // Atomically claim the release lock (`held -> releasing`) to prevent double stock release!
    const claimed = await Reservation.findOneAndUpdate(
      {
        _id: existing._id,
        status: 'accepted',
        inventoryHoldState: 'held',
      },
      {
        $set: {
          inventoryHoldState: 'releasing',
          holdTransitionAt: now,
        },
      },
      { new: true }
    );

    if (!claimed) {
      throw new AppError(
        'Reservation is already cancelled, expired, fulfilled, or releasing concurrently',
        409,
        'INVALID_STATUS_TRANSITION'
      );
    }

    const qtyToRelease = claimed.reservedQuantity || 0;

    if (qtyToRelease > 0) {
      const releasedItem = await InventoryItem.findOneAndUpdate(
        {
          _id: claimed.inventoryItemId,
          reservedQuantity: { $gte: qtyToRelease },
        },
        {
          $inc: { reservedQuantity: -qtyToRelease },
        },
        { new: true }
      );

      if (!releasedItem) {
        await Reservation.updateOne(
          { _id: claimed._id, inventoryHoldState: 'releasing' },
          { $set: { inventoryHoldState: 'held', holdTransitionAt: null } }
        );
        throw new AppError(
          'Failed to release inventory hold cleanly',
          500,
          'INVENTORY_RELEASE_ERROR'
        );
      }
    }

    const cancelledAccepted = await Reservation.findOneAndUpdate(
      { _id: claimed._id, inventoryHoldState: 'releasing' },
      {
        $set: {
          status: 'cancelled',
          inventoryHoldState: 'released',
          holdTransitionAt: null,
          cancellationReason: reason,
          cancelledBy: user._id,
          cancelledAt: now,
          releasedAt: now,
        },
        $push: {
          statusHistory: {
            $each: [
              {
                eventType: 'INVENTORY_RELEASED',
                actorId: user._id,
                actorType: 'user',
                actorOrganizationId: claimed.requesterOrganizationId,
                previousStatus: 'accepted',
                newStatus: 'accepted',
                quantityAffected: qtyToRelease,
                reason: `Released ${qtyToRelease} held unit(s) back to available inventory`,
                timestamp: now,
              },
              {
                eventType: 'RESERVATION_CANCELLED',
                actorId: user._id,
                actorType: 'user',
                actorOrganizationId: claimed.requesterOrganizationId,
                previousStatus: 'accepted',
                newStatus: 'cancelled',
                quantityAffected: qtyToRelease,
                reason,
                timestamp: now,
              },
            ],
          },
        },
      },
      { new: true }
    );

    await MatchResult.updateOne(
      { _id: claimed.matchResultId },
      { $set: { stockConfirmationStatus: 'not_requested' } }
    );

    return cancelledAccepted;
  }

  throw new AppError(
    `Cannot cancel reservation in '${existing.status}' status`,
    409,
    'INVALID_STATUS_TRANSITION'
  );
}

/**
 * POST /api/reservations/:id/fulfill
 * Supplier completes fulfillment of an accepted reservation, atomically deducting
 * both total `quantity` and `reservedQuantity` exactly once.
 */
export async function fulfillReservation(user, idOrCode, payload = {}) {
  const existing = await findReservationByIdOrCode(idOrCode);
  assertSupplierAccess(user, existing);

  const expired = await expireSingleReservationIfDue(existing._id);
  if (expired) {
    throw new AppError('Cannot fulfill an expired reservation', 409, 'RESERVATION_EXPIRED');
  }

  if (existing.status !== 'accepted') {
    throw new AppError(
      `Only 'accepted' reservations can be fulfilled (current: '${existing.status}')`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const now = new Date();
  const claimed = await Reservation.findOneAndUpdate(
    {
      _id: existing._id,
      status: 'accepted',
      inventoryHoldState: 'held',
      expiresAt: { $gt: now },
    },
    {
      $set: {
        inventoryHoldState: 'fulfilling',
        holdTransitionAt: now,
      },
    },
    { new: true }
  );

  if (!claimed) {
    const latest = await Reservation.findById(existing._id).lean();
    if (latest && latest.expiresAt <= now) {
      await expireSingleReservationIfDue(existing._id, now);
      throw new AppError('Cannot fulfill an expired reservation', 409, 'RESERVATION_EXPIRED');
    }
    throw new AppError(
      'Reservation could not be fulfilled because it is already finalized or transitioning',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const qtyToDeduct = claimed.reservedQuantity || 0;

  const updatedItem = await InventoryItem.findOneAndUpdate(
    {
      _id: claimed.inventoryItemId,
      quantity: { $gte: qtyToDeduct },
      reservedQuantity: { $gte: qtyToDeduct },
    },
    {
      $inc: {
        quantity: -qtyToDeduct,
        reservedQuantity: -qtyToDeduct,
      },
    },
    { new: true }
  );

  if (!updatedItem) {
    await Reservation.updateOne(
      { _id: claimed._id, inventoryHoldState: 'fulfilling' },
      { $set: { inventoryHoldState: 'held', holdTransitionAt: null } }
    );
    throw new AppError(
      'Inventory consistency check failed while deducting fulfilled stock',
      409,
      'STOCK_CONFLICT'
    );
  }

  const fulfilled = await Reservation.findOneAndUpdate(
    { _id: claimed._id, inventoryHoldState: 'fulfilling' },
    {
      $set: {
        status: 'fulfilled',
        inventoryHoldState: 'consumed',
        holdTransitionAt: null,
        fulfilledBy: user._id,
        fulfilledAt: now,
        supplierResponse: {
          message: payload.notes || 'Reservation fulfilled and stock dispatched',
          respondedBy: user._id,
          respondedAt: now,
        },
      },
      $push: {
        statusHistory: {
          $each: [
            {
              eventType: 'INVENTORY_DEDUCTED',
              actorId: user._id,
              actorType: 'user',
              actorOrganizationId: claimed.supplierOrganizationId,
              previousStatus: 'accepted',
              newStatus: 'accepted',
              quantityAffected: qtyToDeduct,
              reason: `Deducted ${qtyToDeduct} unit(s) from total and reserved inventory`,
              metadata: {
                remainingTotalQuantity: updatedItem.quantity,
                remainingReservedQuantity: updatedItem.reservedQuantity,
              },
              timestamp: now,
            },
            {
              eventType: 'RESERVATION_FULFILLED',
              actorId: user._id,
              actorType: 'user',
              actorOrganizationId: claimed.supplierOrganizationId,
              previousStatus: 'accepted',
              newStatus: 'fulfilled',
              quantityAffected: qtyToDeduct,
              reason: payload.notes || 'Supplier completed reservation fulfillment',
              timestamp: now,
            },
          ],
        },
      },
    },
    { new: true }
  );

  return fulfilled;
}

import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { EmergencyRequest } from '../../models/EmergencyRequest.js';
import { InventoryItem } from '../../models/InventoryItem.js';
import {
  ACTIVE_LENDING_STATUSES,
  LendingAgreement,
  generateAgreementCode,
} from '../../models/LendingAgreement.js';
import { MatchResult } from '../../models/MatchResult.js';
import { Notification } from '../../models/Notification.js';
import { Reservation } from '../../models/Reservation.js';
import { AppError } from '../../utils/AppError.js';
import { cleanupStoredImages, storeUploadedImages } from '../imageStorageService.js';
import { evaluateTechnicalCompatibility } from '../matching/compatibilityEngine.js';
import { expireSingleReservationIfDue } from '../reservationExpirationWorker.js';
import { assessLenderInventorySafety } from './inventorySafetyService.js';
import { assessBorrowerRisk } from './riskAssessmentService.js';

const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;
const AGREEMENT_CODE_RE = /^LA-\d{8}-[A-F0-9]{6}$/i;
const RESERVATION_CODE_RE = /^RES-\d{8}-[A-F0-9]{6}$/i;

function getUserOrgIdString(user) {
  if (!user?.organizationId) return null;
  if (typeof user.organizationId === 'object' && user.organizationId._id) {
    return user.organizationId._id.toString();
  }
  return user.organizationId.toString();
}

async function findAgreementByIdOrCode(idOrCode) {
  const filter = {};
  if (OBJECT_ID_RE.test(idOrCode)) {
    filter._id = idOrCode;
  } else if (AGREEMENT_CODE_RE.test(idOrCode)) {
    filter.agreementCode = idOrCode.toUpperCase();
  } else {
    throw new AppError(`Invalid lending agreement identifier: ${idOrCode}`, 400, 'INVALID_ID');
  }

  const doc = await LendingAgreement.findOne(filter);
  if (!doc) {
    throw new AppError('Lending agreement not found', 404, 'AGREEMENT_NOT_FOUND');
  }
  return doc;
}

function assertParticipant(user, agreement) {
  if (user.role === 'admin') return;
  const orgId = getUserOrgIdString(user);
  if (
    !orgId ||
    (orgId !== agreement.lenderOrganizationId.toString() &&
      orgId !== agreement.borrowerOrganizationId.toString())
  ) {
    throw new AppError(
      'You are not authorized to access this lending agreement',
      403,
      'FORBIDDEN'
    );
  }
}

function assertLender(user, agreement) {
  if (user.role === 'admin') return;
  const orgId = getUserOrgIdString(user);
  if (!orgId || orgId !== agreement.lenderOrganizationId.toString()) {
    throw new AppError(
      'Only the lending organization can perform this action',
      403,
      'FORBIDDEN'
    );
  }
}

function assertBorrower(user, agreement) {
  if (user.role === 'admin') return;
  const orgId = getUserOrgIdString(user);
  if (!orgId || orgId !== agreement.borrowerOrganizationId.toString()) {
    throw new AppError(
      'Only the borrowing organization can perform this action',
      403,
      'FORBIDDEN'
    );
  }
}

function buildTermsSnapshot(agreement) {
  return {
    agreementVersion: agreement.agreementVersion,
    componentName: agreement.componentName,
    manufacturer: agreement.manufacturer,
    partNumber: agreement.partNumber,
    category: agreement.category,
    quantity: agreement.quantity,
    unit: agreement.unit,
    estimatedReplacementValue: agreement.estimatedReplacementValue,
    currency: agreement.currency,
    replacementDeadline: agreement.replacementDeadline,
    replacementTerms: agreement.replacementTerms,
    isReusableComponent: agreement.isReusableComponent,
  };
}

async function createNotificationSafe(doc) {
  try {
    await Notification.create(doc);
  } catch (err) {
    // Ignore duplicate dedupeKey notifications
    if (err?.code !== 11000) {
      console.warn('Notification persistence warning:', err?.message);
    }
  }
}

async function resolveReservation(idOrCode) {
  const filter = {};
  if (OBJECT_ID_RE.test(idOrCode)) filter._id = idOrCode;
  else if (RESERVATION_CODE_RE.test(idOrCode)) filter.reservationCode = idOrCode.toUpperCase();
  else throw new AppError(`Invalid reservation identifier: ${idOrCode}`, 400, 'INVALID_ID');

  const resv = await Reservation.findOne(filter);
  if (!resv) {
    throw new AppError('Reservation not found', 404, 'RESERVATION_NOT_FOUND');
  }
  return resv;
}

/**
 * POST /api/lending-agreements
 * Creates a replacement-backed lending agreement from a valid, accepted, physically confirmed Phase 5 reservation.
 */
export async function createLendingAgreement(user, payload) {
  const userOrgId = getUserOrgIdString(user);
  if (!userOrgId && user.role !== 'admin') {
    throw new AppError('User must belong to an organization', 403, 'FORBIDDEN');
  }

  const reservation = await resolveReservation(payload.reservationId);

  // Enforce immediate expiry check — never silently extend an expired reservation
  const expired = await expireSingleReservationIfDue(reservation._id);
  if (expired || reservation.status === 'expired') {
    throw new AppError(
      'Cannot create a lending agreement from an expired reservation',
      409,
      'RESERVATION_EXPIRED'
    );
  }

  if (reservation.status === 'cancelled' || reservation.status === 'rejected') {
    throw new AppError(
      `Cannot create a lending agreement from a '${reservation.status}' reservation`,
      409,
      'RESERVATION_NOT_ELIGIBLE'
    );
  }

  if (reservation.status !== 'accepted' || reservation.inventoryHoldState !== 'held') {
    throw new AppError(
      'Lending agreement requires an accepted reservation with an active inventory hold',
      409,
      'RESERVATION_NOT_ACCEPTED'
    );
  }

  if (
    !reservation.physicalStockConfirmation?.confirmed ||
    !reservation.physicalStockConfirmation?.confirmedAt
  ) {
    throw new AppError(
      'Lending agreement cannot bypass physical stock confirmation',
      409,
      'PHYSICAL_CONFIRMATION_REQUIRED'
    );
  }

  const lenderOrgId = reservation.supplierOrganizationId.toString();
  const borrowerOrgId = reservation.requesterOrganizationId.toString();

  if (lenderOrgId === borrowerOrgId) {
    throw new AppError('An organization cannot lend inventory to itself', 400, 'SELF_LENDING_NOT_ALLOWED');
  }

  if (user.role !== 'admin' && userOrgId !== lenderOrgId && userOrgId !== borrowerOrgId) {
    throw new AppError(
      'Only the lender or borrower organization can create a lending agreement for this reservation',
      403,
      'FORBIDDEN'
    );
  }

  // Validate emergency request, match result, and authoritative inventory item
  const [reqDoc, matchDoc, itemDoc] = await Promise.all([
    EmergencyRequest.findById(reservation.emergencyRequestId).lean(),
    MatchResult.findById(reservation.matchResultId).lean(),
    InventoryItem.findById(reservation.inventoryItemId).lean(),
  ]);

  if (!reqDoc || reqDoc.isDeleted) {
    throw new AppError('Referenced emergency request not found', 404, 'REQUEST_NOT_FOUND');
  }
  if (!matchDoc || matchDoc.compatibilityClassification === 'incompatible') {
    throw new AppError(
      'Cannot create a lending agreement for an incompatible component match',
      400,
      'INCOMPATIBLE_COMPONENT'
    );
  }
  if (!itemDoc) {
    throw new AppError('Referenced inventory item not found', 404, 'INVENTORY_NOT_FOUND');
  }

  const quantity = Number(payload.quantity ?? reservation.reservedQuantity);
  if (quantity < 1 || quantity > reservation.reservedQuantity) {
    throw new AppError(
      `Lending quantity (${quantity}) must be between 1 and reserved quantity (${reservation.reservedQuantity})`,
      400,
      'INVALID_QUANTITY'
    );
  }

  const method = payload.replacementTerms?.method || 'identical_new';
  const isReusableComponent = Boolean(payload.isReusableComponent);
  if (method === 'original_return' && !isReusableComponent) {
    throw new AppError(
      'Consumable or installed components cannot use original_return unless explicitly marked isReusableComponent=true',
      400,
      'NON_RETURNABLE_COMPONENT'
    );
  }

  const existingActive = await LendingAgreement.findOne({
    reservationId: reservation._id,
    status: { $in: ACTIVE_LENDING_STATUSES },
  }).lean();
  if (existingActive) {
    throw new AppError(
      'An active lending agreement already exists for this reservation',
      409,
      'DUPLICATE_ACTIVE_AGREEMENT'
    );
  }

  const unitValue =
    itemDoc.estimatedValue > 0
      ? itemDoc.estimatedValue
      : itemDoc.price > 0
        ? itemDoc.price
        : 0;
  const estimatedReplacementValue =
    payload.estimatedReplacementValue !== undefined
      ? Number(payload.estimatedReplacementValue)
      : Number((unitValue * quantity).toFixed(2));

  const replacementDeadline = new Date(payload.replacementDeadline);
  const now = new Date();

  const [riskSnapshot, safetySnapshot] = await Promise.all([
    assessBorrowerRisk(reservation.requesterOrganizationId, {
      estimatedReplacementValue,
    }),
    assessLenderInventorySafety({
      inventoryItemId: itemDoc._id,
      lendingQuantity: quantity,
      alreadyReservedForThisAgreement: reservation.reservedQuantity,
      replacementDeadline,
    }),
  ]);

  const initialStatus = payload.status === 'draft' ? 'draft' : 'pending_acceptance';

  try {
    const agreement = await LendingAgreement.create({
      agreementCode: generateAgreementCode(now),
      agreementVersion: 1,
      emergencyRequestId: reservation.emergencyRequestId,
      reservationId: reservation._id,
      matchResultId: reservation.matchResultId,
      inventoryItemId: itemDoc._id,
      lenderOrganizationId: reservation.supplierOrganizationId,
      borrowerOrganizationId: reservation.requesterOrganizationId,
      createdBy: user._id,
      componentName: itemDoc.partName,
      manufacturer: itemDoc.manufacturer || '',
      partNumber: itemDoc.partNumber || '',
      category: itemDoc.category,
      componentSpecifications: itemDoc.specifications || {},
      isReusableComponent,
      quantity,
      unit: itemDoc.unit || 'pcs',
      estimatedReplacementValue,
      currency: payload.currency || 'INR',
      replacementDeadline,
      replacementTerms: {
        method,
        allowApprovedEquivalent: Boolean(payload.replacementTerms?.allowApprovedEquivalent),
        requireOriginalPackaging: payload.replacementTerms?.requireOriginalPackaging !== false,
        notes: payload.replacementTerms?.notes || '',
      },
      riskAssessmentSnapshot: riskSnapshot,
      inventorySafetySnapshot: safetySnapshot,
      status: initialStatus,
      isDemo: Boolean(reservation.isDemo),
      statusHistory: [
        {
          eventType: 'AGREEMENT_CREATED',
          actorId: user._id,
          actorType: 'user',
          actorOrganizationId: userOrgId || reservation.requesterOrganizationId,
          previousState: null,
          newState: initialStatus,
          reason: `Replacement-backed lending agreement created from reservation ${reservation.reservationCode}`,
          metadata: {
            reservationCode: reservation.reservationCode,
            quantity,
            replacementDeadline,
          },
          timestamp: now,
        },
        {
          eventType: 'RISK_ASSESSED',
          actorId: user._id,
          actorType: 'user',
          actorOrganizationId: userOrgId || reservation.requesterOrganizationId,
          previousState: initialStatus,
          newState: initialStatus,
          reason: `Borrower risk assessed: ${riskSnapshot.riskClassification} (${riskSnapshot.riskScore}/100)`,
          metadata: {
            riskScore: riskSnapshot.riskScore,
            riskClassification: riskSnapshot.riskClassification,
            riskModelVersion: riskSnapshot.riskModelVersion,
          },
          timestamp: now,
        },
        {
          eventType: 'SAFETY_ASSESSED',
          actorId: user._id,
          actorType: 'user',
          actorOrganizationId: userOrgId || reservation.requesterOrganizationId,
          previousState: initialStatus,
          newState: initialStatus,
          reason: `Lender inventory safety assessed: ${safetySnapshot.safetyClassification}`,
          metadata: {
            safetyClassification: safetySnapshot.safetyClassification,
            projectedUnreservedAfterDispatch: safetySnapshot.projectedUnreservedAfterDispatch,
            minimumSafetyStock: safetySnapshot.minimumSafetyStock,
          },
          timestamp: now,
        },
      ],
    });

    await Reservation.updateOne(
      { _id: reservation._id },
      { $set: { linkedLendingAgreementId: agreement._id, lendingAgreementEligible: true } }
    );

    return agreement;
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(
        'An active lending agreement already exists for this reservation',
        409,
        'DUPLICATE_ACTIVE_AGREEMENT'
      );
    }
    throw err;
  }
}

/**
 * PATCH /api/lending-agreements/:id
 * Revises material terms before activation, incrementing agreementVersion and resetting prior acceptances.
 */
export async function reviseLendingAgreementTerms(user, idOrCode, payload) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);

  if (!['draft', 'pending_acceptance'].includes(agreement.status)) {
    throw new AppError(
      `Cannot revise agreement terms once status is '${agreement.status}'`,
      409,
      'TERMS_LOCKED'
    );
  }

  const reservation = await Reservation.findById(agreement.reservationId);
  if (!reservation) {
    throw new AppError('Linked reservation not found', 404, 'RESERVATION_NOT_FOUND');
  }
  const expired = await expireSingleReservationIfDue(reservation._id);
  if (expired || reservation.status !== 'accepted') {
    throw new AppError('Linked reservation has expired or is no longer active', 409, 'RESERVATION_EXPIRED');
  }

  const prevVersion = agreement.agreementVersion;
  const now = new Date();

  if (payload.replacementDeadline !== undefined) {
    agreement.replacementDeadline = new Date(payload.replacementDeadline);
  }
  if (payload.estimatedReplacementValue !== undefined) {
    agreement.estimatedReplacementValue = Number(payload.estimatedReplacementValue);
  }
  if (payload.isReusableComponent !== undefined) {
    agreement.isReusableComponent = Boolean(payload.isReusableComponent);
  }
  if (payload.replacementTerms) {
    const mergedTerms = {
      ...(agreement.replacementTerms?.toObject?.() || agreement.replacementTerms || {}),
      ...payload.replacementTerms,
    };
    if (mergedTerms.method === 'original_return' && !agreement.isReusableComponent) {
      throw new AppError(
        'Consumable or installed components cannot use original_return unless isReusableComponent=true',
        400,
        'NON_RETURNABLE_COMPONENT'
      );
    }
    agreement.replacementTerms = mergedTerms;
  }
  if (payload.quantity !== undefined) {
    if (payload.quantity < 1 || payload.quantity > reservation.reservedQuantity) {
      throw new AppError(
        `Lending quantity must be between 1 and reserved quantity (${reservation.reservedQuantity})`,
        400,
        'INVALID_QUANTITY'
      );
    }
    agreement.quantity = payload.quantity;
  }

  // Material terms changed -> bump version and invalidate prior acceptances
  agreement.agreementVersion = prevVersion + 1;
  agreement.borrowerAcceptance = { accepted: false };
  agreement.lenderAcceptance = { accepted: false };
  if (agreement.status === 'draft' && payload.submitForAcceptance) {
    agreement.status = 'pending_acceptance';
  }

  const [riskSnapshot, safetySnapshot] = await Promise.all([
    assessBorrowerRisk(agreement.borrowerOrganizationId, {
      excludeAgreementId: agreement._id,
      estimatedReplacementValue: agreement.estimatedReplacementValue,
    }),
    assessLenderInventorySafety({
      inventoryItemId: agreement.inventoryItemId,
      lendingQuantity: agreement.quantity,
      alreadyReservedForThisAgreement: reservation.reservedQuantity,
      replacementDeadline: agreement.replacementDeadline,
      excludeAgreementId: agreement._id,
    }),
  ]);

  agreement.riskAssessmentSnapshot = riskSnapshot;
  agreement.inventorySafetySnapshot = safetySnapshot;
  agreement.markModified('riskAssessmentSnapshot');
  agreement.markModified('inventorySafetySnapshot');

  agreement.statusHistory.push({
    eventType: 'TERMS_REVISED',
    actorId: user._id,
    actorType: 'user',
    actorOrganizationId: getUserOrgIdString(user),
    previousState: agreement.status,
    newState: agreement.status,
    reason: payload.revisionNotes || `Agreement terms revised to version ${agreement.agreementVersion}; prior acceptances invalidated`,
    metadata: {
      previousVersion: prevVersion,
      newVersion: agreement.agreementVersion,
    },
    timestamp: now,
  });

  await agreement.save();
  return agreement;
}

/**
 * POST /api/lending-agreements/:id/accept
 * Mutual digital acknowledgement. Both borrower and lender must accept the same agreementVersion.
 * Upon dual acceptance, verifies lender hard safety limit and transfers Phase 5 reservation hold to `agreement_controlled`.
 */
export async function acceptLendingAgreement(user, idOrCode, payload = {}) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);

  if (!['draft', 'pending_acceptance'].includes(agreement.status)) {
    throw new AppError(
      `Cannot accept lending agreement in '${agreement.status}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  if (
    payload.agreementVersion !== undefined &&
    Number(payload.agreementVersion) !== agreement.agreementVersion
  ) {
    throw new AppError(
      `Agreement version mismatch (expected v${agreement.agreementVersion}, received v${payload.agreementVersion})`,
      409,
      'AGREEMENT_VERSION_MISMATCH'
    );
  }

  const reservation = await Reservation.findById(agreement.reservationId);
  if (!reservation) {
    throw new AppError('Linked reservation not found', 404, 'RESERVATION_NOT_FOUND');
  }
  const expired = await expireSingleReservationIfDue(reservation._id);
  if (expired || reservation.status !== 'accepted' || reservation.inventoryHoldState !== 'held') {
    throw new AppError(
      'Linked reservation has expired or its stock hold is no longer active',
      409,
      'RESERVATION_EXPIRED'
    );
  }

  const userOrgId = getUserOrgIdString(user);
  const isLender = userOrgId === agreement.lenderOrganizationId.toString();
  const isBorrower = userOrgId === agreement.borrowerOrganizationId.toString();

  let actingSide = null;
  if (isLender) actingSide = 'lender';
  else if (isBorrower) actingSide = 'borrower';
  else if (user.role === 'admin' && ['lender', 'borrower'].includes(payload.party)) {
    actingSide = payload.party;
  } else {
    throw new AppError('Only borrower or lender organization can accept terms', 403, 'FORBIDDEN');
  }

  const now = new Date();
  const termsSnapshot = buildTermsSnapshot(agreement);

  // Refresh live safety assessment before lender acceptance or activation
  const liveSafety = await assessLenderInventorySafety({
    inventoryItemId: agreement.inventoryItemId,
    lendingQuantity: agreement.quantity,
    alreadyReservedForThisAgreement: reservation.reservedQuantity,
    replacementDeadline: agreement.replacementDeadline,
    excludeAgreementId: agreement._id,
  });

  if (actingSide === 'lender' && liveSafety.blocksActivation) {
    agreement.inventorySafetySnapshot = liveSafety;
    agreement.markModified('inventorySafetySnapshot');
    await agreement.save();
    throw new AppError(
      `Lending blocked by lender inventory safety hard limit: ${liveSafety.explanation}`,
      409,
      'UNSAFE_INVENTORY_BUFFER'
    );
  }

  if (actingSide === 'borrower') {
    if (
      agreement.borrowerAcceptance?.accepted &&
      agreement.borrowerAcceptance?.agreementVersion === agreement.agreementVersion
    ) {
      throw new AppError('Borrower has already accepted the current agreement version', 409, 'ALREADY_ACCEPTED');
    }
    agreement.borrowerAcceptance = {
      accepted: true,
      acceptedBy: user._id,
      organizationId: agreement.borrowerOrganizationId,
      acceptedAt: now,
      agreementVersion: agreement.agreementVersion,
      acceptedTermsSnapshot: termsSnapshot,
      acknowledgementNote: payload.acknowledgementNote || '',
    };
    agreement.statusHistory.push({
      eventType: 'BORROWER_ACCEPTED',
      actorId: user._id,
      actorType: 'user',
      actorOrganizationId: agreement.borrowerOrganizationId,
      previousState: agreement.status,
      newState: 'pending_acceptance',
      reason: `Borrower digitally acknowledged agreement v${agreement.agreementVersion}`,
      metadata: { agreementVersion: agreement.agreementVersion },
      timestamp: now,
    });
  } else {
    if (
      agreement.lenderAcceptance?.accepted &&
      agreement.lenderAcceptance?.agreementVersion === agreement.agreementVersion
    ) {
      throw new AppError('Lender has already accepted the current agreement version', 409, 'ALREADY_ACCEPTED');
    }
    agreement.lenderAcceptance = {
      accepted: true,
      acceptedBy: user._id,
      organizationId: agreement.lenderOrganizationId,
      acceptedAt: now,
      agreementVersion: agreement.agreementVersion,
      acceptedTermsSnapshot: termsSnapshot,
      acknowledgementNote: payload.acknowledgementNote || '',
    };
    agreement.statusHistory.push({
      eventType: 'LENDER_ACCEPTED',
      actorId: user._id,
      actorType: 'user',
      actorOrganizationId: agreement.lenderOrganizationId,
      previousState: agreement.status,
      newState: 'pending_acceptance',
      reason: `Lender digitally acknowledged agreement v${agreement.agreementVersion}`,
      metadata: { agreementVersion: agreement.agreementVersion },
      timestamp: now,
    });
  }

  agreement.inventorySafetySnapshot = liveSafety;
  agreement.markModified('inventorySafetySnapshot');

  const bothAccepted =
    agreement.borrowerAcceptance?.accepted &&
    agreement.borrowerAcceptance?.agreementVersion === agreement.agreementVersion &&
    agreement.lenderAcceptance?.accepted &&
    agreement.lenderAcceptance?.agreementVersion === agreement.agreementVersion;

  if (bothAccepted) {
    if (liveSafety.blocksActivation) {
      throw new AppError(
        `Activation blocked by lender inventory safety hard limit: ${liveSafety.explanation}`,
        409,
        'UNSAFE_INVENTORY_BUFFER'
      );
    }

    // Atomically transfer Phase 5 temporary hold -> agreement_controlled hold!
    const dispatchWindowHrs = Number(
      process.env.LENDING_DISPATCH_WINDOW_HOURS || env.lendingDispatchWindowHours || 12
    );
    const dispatchDeadline = new Date(now.getTime() + dispatchWindowHrs * 3_600_000);

    const transferred = await Reservation.findOneAndUpdate(
      {
        _id: reservation._id,
        status: 'accepted',
        inventoryHoldState: 'held',
        expiresAt: { $gt: now },
      },
      {
        $set: {
          inventoryHoldState: 'agreement_controlled',
          linkedLendingAgreementId: agreement._id,
          holdTransitionAt: null,
        },
        $push: {
          statusHistory: {
            eventType: 'AGREEMENT_HOLD_TRANSFERRED',
            actorId: user._id,
            actorType: 'user',
            actorOrganizationId: userOrgId,
            previousStatus: 'accepted',
            newStatus: 'accepted',
            quantityAffected: reservation.reservedQuantity,
            reason: `Hold control transferred to lending agreement ${agreement.agreementCode}`,
            metadata: { agreementCode: agreement.agreementCode, dispatchDeadline },
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (!transferred) {
      throw new AppError(
        'Linked reservation expired or changed state before agreement activation',
        409,
        'RESERVATION_EXPIRED'
      );
    }

    const prevStatus = agreement.status;
    agreement.status = 'active';
    agreement.dispatchDeadline = dispatchDeadline;
    agreement.statusHistory.push({
      eventType: 'AGREEMENT_ACTIVATED',
      actorId: user._id,
      actorType: 'user',
      actorOrganizationId: userOrgId,
      previousState: prevStatus,
      newState: 'active',
      reason: `Both parties accepted v${agreement.agreementVersion}; reservation hold transferred to agreement`,
      metadata: { agreementVersion: agreement.agreementVersion, dispatchDeadline },
      timestamp: now,
    });

    await agreement.save();

    await Promise.all([
      createNotificationSafe({
        organizationId: agreement.lenderOrganizationId,
        lendingAgreementId: agreement._id,
        agreementCode: agreement.agreementCode,
        title: `Lending Agreement ${agreement.agreementCode} Activated`,
        message: `Both parties accepted v${agreement.agreementVersion}. Please dispatch ${agreement.quantity} ${agreement.unit} of ${agreement.componentName}.`,
        type: 'LENDING_AGREEMENT_ACTIVATED',
        severity: 'info',
        dedupeKey: `activated:${agreement._id}:${agreement.lenderOrganizationId}`,
      }),
      createNotificationSafe({
        organizationId: agreement.borrowerOrganizationId,
        lendingAgreementId: agreement._id,
        agreementCode: agreement.agreementCode,
        title: `Lending Agreement ${agreement.agreementCode} Activated`,
        message: `Agreement v${agreement.agreementVersion} is active. Replacement due by ${agreement.replacementDeadline.toISOString()}.`,
        type: 'LENDING_AGREEMENT_ACTIVATED',
        severity: 'info',
        dedupeKey: `activated:${agreement._id}:${agreement.borrowerOrganizationId}`,
      }),
    ]);

    return agreement;
  }

  agreement.status = 'pending_acceptance';
  await agreement.save();
  return agreement;
}

/**
 * POST /api/lending-agreements/:id/reject
 */
export async function rejectLendingAgreement(user, idOrCode, payload) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);

  if (!['draft', 'pending_acceptance'].includes(agreement.status)) {
    throw new AppError(
      `Only 'draft' or 'pending_acceptance' agreements can be rejected (current: '${agreement.status}')`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const prev = agreement.status;
  const now = new Date();
  agreement.status = 'cancelled';
  agreement.cancelledBy = user._id;
  agreement.cancelledAt = now;
  agreement.cancellationReason = payload.reason;
  agreement.statusHistory.push({
    eventType: 'AGREEMENT_REJECTED',
    actorId: user._id,
    actorType: 'user',
    actorOrganizationId: getUserOrgIdString(user),
    previousState: prev,
    newState: 'cancelled',
    reason: payload.reason,
    timestamp: now,
  });

  await agreement.save();
  return agreement;
}

/**
 * POST /api/lending-agreements/:id/cancel
 * Cancels agreement before dispatch; if `active`, releases the agreement-controlled reservation hold exactly once.
 */
export async function cancelLendingAgreement(user, idOrCode, payload = {}) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);

  if (!['draft', 'pending_acceptance', 'active'].includes(agreement.status)) {
    throw new AppError(
      `Cannot cancel lending agreement once status is '${agreement.status}'`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const now = new Date();
  const reason = payload.reason || 'Cancelled prior to dispatch';

  if (agreement.status === 'active') {
    const claimedResv = await Reservation.findOneAndUpdate(
      {
        _id: agreement.reservationId,
        status: 'accepted',
        inventoryHoldState: 'agreement_controlled',
      },
      {
        $set: { inventoryHoldState: 'releasing', holdTransitionAt: now },
      },
      { new: true }
    );

    if (claimedResv) {
      const qtyToRelease = claimedResv.reservedQuantity || 0;
      if (qtyToRelease > 0) {
        await InventoryItem.findOneAndUpdate(
          { _id: claimedResv.inventoryItemId, reservedQuantity: { $gte: qtyToRelease } },
          { $inc: { reservedQuantity: -qtyToRelease } }
        );
      }
      await Reservation.updateOne(
        { _id: claimedResv._id, inventoryHoldState: 'releasing' },
        {
          $set: {
            status: 'cancelled',
            inventoryHoldState: 'released',
            holdTransitionAt: null,
            cancelledBy: user._id,
            cancelledAt: now,
            releasedAt: now,
            cancellationReason: `Released upon lending agreement ${agreement.agreementCode} cancellation`,
          },
          $push: {
            statusHistory: {
              eventType: 'INVENTORY_RELEASED',
              actorId: user._id,
              actorType: 'user',
              actorOrganizationId: getUserOrgIdString(user),
              previousStatus: 'accepted',
              newStatus: 'cancelled',
              quantityAffected: qtyToRelease,
              reason: `Released hold from cancelled lending agreement ${agreement.agreementCode}`,
              timestamp: now,
            },
          },
        }
      );
    }
  }

  const prev = agreement.status;
  agreement.status = 'cancelled';
  agreement.cancelledBy = user._id;
  agreement.cancelledAt = now;
  agreement.cancellationReason = reason;
  agreement.statusHistory.push({
    eventType: 'AGREEMENT_CANCELLED',
    actorId: user._id,
    actorType: 'user',
    actorOrganizationId: getUserOrgIdString(user),
    previousState: prev,
    newState: 'cancelled',
    reason,
    timestamp: now,
  });

  await agreement.save();
  return agreement;
}

/**
 * POST /api/lending-agreements/:id/dispatch
 * Consumes the existing Phase 5 reservation hold EXACTLY ONCE (quantity -= qty, reservedQuantity -= qty).
 * Protected against duplicate concurrent dispatch via atomic `dispatchState: 'none' -> 'dispatching'`.
 */
export async function dispatchLentComponent(user, idOrCode, payload = {}) {
  const existing = await findAgreementByIdOrCode(idOrCode);
  assertLender(user, existing);

  if (existing.status !== 'active') {
    throw new AppError(
      `Only 'active' agreements can be dispatched (current: '${existing.status}')`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const now = new Date();
  if (existing.dispatchDeadline && new Date(existing.dispatchDeadline).getTime() <= now.getTime()) {
    throw new AppError(
      'Agreement dispatch deadline has expired; component can no longer be dispatched',
      409,
      'DISPATCH_DEADLINE_EXPIRED'
    );
  }
  const opId = payload.operationId || `DSP-${crypto.randomBytes(6).toString('hex')}`;

  // Step 1: Atomic single-document claim on LendingAgreement
  const claimed = await LendingAgreement.findOneAndUpdate(
    {
      _id: existing._id,
      status: 'active',
      dispatchState: 'none',
    },
    {
      $set: {
        dispatchState: 'dispatching',
        dispatchTransitionAt: now,
        dispatchOperationId: opId,
      },
    },
    { new: true }
  );

  if (!claimed) {
    throw new AppError(
      'Agreement component has already been dispatched or dispatch is in progress',
      409,
      'DUPLICATE_DISPATCH'
    );
  }

  // Step 2: Claim the linked Phase 5 reservation hold (`agreement_controlled -> fulfilling`)
  const claimedResv = await Reservation.findOneAndUpdate(
    {
      _id: claimed.reservationId,
      status: 'accepted',
      inventoryHoldState: 'agreement_controlled',
    },
    {
      $set: {
        inventoryHoldState: 'fulfilling',
        holdTransitionAt: now,
      },
    },
    { new: true }
  );

  if (!claimedResv) {
    await LendingAgreement.updateOne(
      { _id: claimed._id, dispatchState: 'dispatching' },
      { $set: { dispatchState: 'none', dispatchTransitionAt: null, dispatchOperationId: null } }
    );
    throw new AppError(
      'Linked reservation hold is not in agreement_controlled state',
      409,
      'HOLD_NOT_AVAILABLE'
    );
  }

  const qtyToDeduct = claimed.quantity;
  const excessReserved = Math.max(0, (claimedResv.reservedQuantity || 0) - qtyToDeduct);

  // Step 3: Atomically deduct total quantity (qtyToDeduct) and release full reservation hold (reservedQuantity)
  const updatedItem = await InventoryItem.findOneAndUpdate(
    {
      _id: claimed.inventoryItemId,
      quantity: { $gte: qtyToDeduct },
      reservedQuantity: { $gte: qtyToDeduct + excessReserved },
    },
    {
      $inc: {
        quantity: -qtyToDeduct,
        reservedQuantity: -(qtyToDeduct + excessReserved),
      },
    },
    { new: true }
  );

  if (!updatedItem) {
    await Reservation.updateOne(
      { _id: claimedResv._id, inventoryHoldState: 'fulfilling' },
      { $set: { inventoryHoldState: 'agreement_controlled', holdTransitionAt: null } }
    );
    await LendingAgreement.updateOne(
      { _id: claimed._id, dispatchState: 'dispatching' },
      { $set: { dispatchState: 'none', dispatchTransitionAt: null, dispatchOperationId: null } }
    );
    throw new AppError(
      'Inventory consistency check failed during lending dispatch',
      409,
      'STOCK_CONFLICT'
    );
  }

  // Step 4: Finalize Reservation -> fulfilled/consumed AND LendingAgreement -> dispatched
  await Reservation.updateOne(
    { _id: claimedResv._id, inventoryHoldState: 'fulfilling' },
    {
      $set: {
        status: 'fulfilled',
        inventoryHoldState: 'consumed',
        holdTransitionAt: null,
        fulfilledBy: user._id,
        fulfilledAt: now,
      },
      $push: {
        statusHistory: {
          $each: [
            {
              eventType: 'INVENTORY_DEDUCTED',
              actorId: user._id,
              actorType: 'user',
              actorOrganizationId: claimed.lenderOrganizationId,
              previousStatus: 'accepted',
              newStatus: 'accepted',
              quantityAffected: qtyToDeduct,
              reason: `Consumed hold for lending agreement ${claimed.agreementCode} dispatch`,
              timestamp: now,
            },
            {
              eventType: 'RESERVATION_FULFILLED',
              actorId: user._id,
              actorType: 'user',
              actorOrganizationId: claimed.lenderOrganizationId,
              previousStatus: 'accepted',
              newStatus: 'fulfilled',
              quantityAffected: qtyToDeduct,
              reason: `Dispatched under lending agreement ${claimed.agreementCode}`,
              timestamp: now,
            },
          ],
        },
      },
    }
  );

  const dispatched = await LendingAgreement.findOneAndUpdate(
    { _id: claimed._id, dispatchState: 'dispatching' },
    {
      $set: {
        status: 'dispatched',
        dispatchState: 'dispatched',
        dispatchTransitionAt: null,
        'dispatchInfo.dispatchedBy': user._id,
        'dispatchInfo.dispatchedAt': now,
        'dispatchInfo.dispatchReference': payload.dispatchReference || '',
        'dispatchInfo.carrierOrCourier': payload.carrierOrCourier || '',
        'dispatchInfo.notes': payload.notes || '',
      },
      $push: {
        statusHistory: {
          eventType: 'INVENTORY_DISPATCHED',
          actorId: user._id,
          actorType: 'user',
          actorOrganizationId: claimed.lenderOrganizationId,
          previousState: 'active',
          newState: 'dispatched',
          reason: `Lender dispatched ${qtyToDeduct} ${claimed.unit} (remaining total stock: ${updatedItem.quantity})`,
          metadata: {
            operationId: opId,
            quantityDispatched: qtyToDeduct,
            remainingTotalQuantity: updatedItem.quantity,
            remainingReservedQuantity: updatedItem.reservedQuantity,
            dispatchReference: payload.dispatchReference || '',
          },
          timestamp: now,
        },
      },
    },
    { new: true }
  );

  return dispatched;
}

/**
 * POST /api/lending-agreements/:id/confirm-receipt
 * Borrower confirms physical receipt of the lent component.
 */
export async function confirmBorrowerReceipt(user, idOrCode, payload = {}) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertBorrower(user, agreement);

  if (agreement.status !== 'dispatched') {
    throw new AppError(
      `Borrower receipt can only be confirmed when status is 'dispatched' (current: '${agreement.status}')`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const now = new Date();
  const receivedQty = payload.receivedQuantity ?? agreement.quantity;

  agreement.status = 'received';
  agreement.dispatchInfo.receivedBy = user._id;
  agreement.dispatchInfo.receivedAt = now;
  agreement.dispatchInfo.receivedQuantity = receivedQty;
  agreement.dispatchInfo.receiptCondition = payload.condition || 'good';
  agreement.dispatchInfo.receiptNotes = payload.notes || '';
  agreement.statusHistory.push({
    eventType: 'BORROWER_RECEIPT_CONFIRMED',
    actorId: user._id,
    actorType: 'user',
    actorOrganizationId: agreement.borrowerOrganizationId,
    previousState: 'dispatched',
    newState: 'received',
    reason: payload.notes || `Borrower confirmed receipt of ${receivedQty} ${agreement.unit}`,
    metadata: { receivedQuantity: receivedQty, condition: payload.condition || 'good' },
    timestamp: now,
  });

  await agreement.save();
  return agreement;
}

/**
 * POST /api/lending-agreements/:id/replacement
 * Borrower records structured replacement commitment (distinct from a confirmed dealer-backed order).
 */
export async function recordReplacementCommitment(user, idOrCode, payload) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertBorrower(user, agreement);

  const allowed = ['received', 'replacement_pending', 'overdue', 'replacement_dispatched'];
  if (!allowed.includes(agreement.status)) {
    throw new AppError(
      `Cannot record replacement commitment in '${agreement.status}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const method = payload.method || agreement.replacementTerms?.method || 'identical_new';
  if (method === 'original_return' && !agreement.isReusableComponent) {
    throw new AppError(
      'Original return is not permitted for non-reusable components',
      400,
      'NON_RETURNABLE_COMPONENT'
    );
  }

  const now = new Date();
  const prevStatus = agreement.status;

  agreement.replacementCommitment = {
    commitmentStatus:
      agreement.totalReplacementAcceptedQuantity > 0 ? 'partially_fulfilled' : 'committed',
    isDealerBackedOrder: Boolean(payload.isDealerBackedOrder && payload.purchaseReference),
    method,
    expectedManufacturer: payload.expectedManufacturer || agreement.manufacturer,
    expectedPartNumber: payload.expectedPartNumber || agreement.partNumber,
    requiredSpecifications: payload.requiredSpecifications || agreement.componentSpecifications || {},
    requiredQuantity: payload.requiredQuantity ?? agreement.quantity,
    expectedDeliveryDate: payload.expectedDeliveryDate
      ? new Date(payload.expectedDeliveryDate)
      : agreement.replacementDeadline,
    supplierOrDealerReference: payload.supplierOrDealerReference || '',
    purchaseReference: payload.purchaseReference || '',
    replacementEvidence: payload.replacementEvidence || '',
    committedBy: user._id,
    committedAt: now,
    externalProcurementHook: payload.externalProcurementHook || null,
  };

  if (agreement.status === 'received') {
    agreement.status = 'replacement_pending';
  }

  agreement.statusHistory.push({
    eventType: 'REPLACEMENT_COMMITMENT_RECORDED',
    actorId: user._id,
    actorType: 'user',
    actorOrganizationId: agreement.borrowerOrganizationId,
    previousState: prevStatus,
    newState: agreement.status,
    reason: `Replacement commitment recorded (${method}, dealer-backed: ${agreement.replacementCommitment.isDealerBackedOrder})`,
    metadata: {
      method,
      purchaseReference: payload.purchaseReference || '',
      expectedDeliveryDate: agreement.replacementCommitment.expectedDeliveryDate,
    },
    timestamp: now,
  });

  await agreement.save();
  return agreement;
}

/**
 * POST /api/lending-agreements/:id/replacement-dispatch
 * Borrower dispatches full or partial replacement components and runs Phase 4 compatibility pre-evaluation.
 */
export async function dispatchReplacement(user, idOrCode, payload) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertBorrower(user, agreement);

  const allowed = [
    'received',
    'replacement_pending',
    'replacement_dispatched',
    'replacement_received',
    'overdue',
  ];
  if (!allowed.includes(agreement.status)) {
    throw new AppError(
      `Cannot dispatch replacement in '${agreement.status}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const remainingObligation = Math.max(
    0,
    agreement.quantity - (agreement.totalReplacementAcceptedQuantity || 0)
  );
  if (payload.quantity > remainingObligation) {
    throw new AppError(
      `Replacement dispatch quantity (${payload.quantity}) exceeds remaining obligation (${remainingObligation})`,
      400,
      'EXCESS_REPLACEMENT_QUANTITY'
    );
  }

  const deliveryComponent = {
    partName: payload.componentName || agreement.componentName,
    manufacturer: payload.manufacturer ?? agreement.manufacturer,
    partNumber: payload.partNumber ?? agreement.partNumber,
    category: payload.category || agreement.category,
    condition: payload.condition || 'new',
    specifications: payload.specifications || agreement.componentSpecifications || {},
  };

  // Reuse Phase 4 compatibility engine!
  const compatEval = evaluateTechnicalCompatibility(
    {
      category: agreement.category,
      manufacturer: agreement.manufacturer,
      partNumber: agreement.partNumber,
      specifications: agreement.componentSpecifications || {},
    },
    deliveryComponent
  );

  const now = new Date();
  const deliveryId = `RD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  agreement.replacementDeliveries.push({
    deliveryId,
    operationId: payload.operationId || null,
    quantity: payload.quantity,
    componentName: deliveryComponent.partName,
    manufacturer: deliveryComponent.manufacturer,
    partNumber: deliveryComponent.partNumber,
    category: deliveryComponent.category,
    condition: deliveryComponent.condition,
    specifications: deliveryComponent.specifications,
    dispatchReference: payload.dispatchReference || '',
    trackingReference: payload.trackingReference || '',
    dispatchedBy: user._id,
    dispatchedAt: now,
    compatibilityEvaluation: {
      classification: compatEval.compatibilityClassification,
      matchedSpecifications: compatEval.matchedSpecifications,
      missingSpecifications: compatEval.missingSpecifications,
      conflictingSpecifications: compatEval.conflictingSpecifications,
      explanation: compatEval.explanation,
      requiresEngineeringApproval: compatEval.requiresEngineeringApproval,
      safetyNotice:
        'Compatibility score alone is not proof of physical condition, authenticity, or engineering suitability.',
    },
    verificationStatus: 'dispatched',
    creditState: 'none',
  });

  const prevStatus = agreement.status;
  if (!['overdue', 'disputed'].includes(agreement.status)) {
    agreement.status = 'replacement_dispatched';
  }

  agreement.statusHistory.push({
    eventType: 'REPLACEMENT_DISPATCHED',
    actorId: user._id,
    actorType: 'user',
    actorOrganizationId: agreement.borrowerOrganizationId,
    previousState: prevStatus,
    newState: agreement.status,
    reason: `Borrower dispatched ${payload.quantity} ${agreement.unit} replacement (${deliveryComponent.manufacturer} ${deliveryComponent.partNumber})`,
    metadata: {
      deliveryId,
      quantity: payload.quantity,
      compatibilityClassification: compatEval.compatibilityClassification,
      dispatchReference: payload.dispatchReference || '',
    },
    timestamp: now,
  });

  await agreement.save();
  return agreement;
}

/**
 * POST /api/lending-agreements/:id/replacement-receipt
 * Lender confirms physical arrival of a replacement delivery prior to inspection/verification.
 */
export async function confirmReplacementReceipt(user, idOrCode, payload = {}) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertLender(user, agreement);

  const delivery = payload.deliveryId
    ? agreement.replacementDeliveries.find((d) => d.deliveryId === payload.deliveryId)
    : [...agreement.replacementDeliveries]
        .reverse()
        .find((d) => d.verificationStatus === 'dispatched');

  if (!delivery) {
    throw new AppError('Dispatched replacement delivery not found', 404, 'DELIVERY_NOT_FOUND');
  }
  if (delivery.verificationStatus !== 'dispatched') {
    throw new AppError(
      `Replacement delivery '${delivery.deliveryId}' is already in '${delivery.verificationStatus}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const now = new Date();
  const receivedQty = payload.receivedQuantity ?? delivery.quantity;

  delivery.receivedQuantity = receivedQty;
  delivery.receivedBy = user._id;
  delivery.receivedAt = now;
  delivery.receiptNotes = payload.notes || '';
  delivery.verificationStatus = 'received_pending_verification';

  const prevStatus = agreement.status;
  if (!['overdue', 'disputed'].includes(agreement.status)) {
    agreement.status = 'replacement_received';
  }

  agreement.statusHistory.push({
    eventType: 'REPLACEMENT_RECEIPT_CONFIRMED',
    actorId: user._id,
    actorType: 'user',
    actorOrganizationId: agreement.lenderOrganizationId,
    previousState: prevStatus,
    newState: agreement.status,
    reason: `Lender confirmed physical receipt of replacement delivery ${delivery.deliveryId} (qty: ${receivedQty})`,
    metadata: { deliveryId: delivery.deliveryId, receivedQuantity: receivedQty },
    timestamp: now,
  });

  await agreement.save();

  await createNotificationSafe({
    organizationId: agreement.borrowerOrganizationId,
    lendingAgreementId: agreement._id,
    agreementCode: agreement.agreementCode,
    title: `Replacement Delivery Received (${agreement.agreementCode})`,
    message: `Lender confirmed arrival of delivery ${delivery.deliveryId} (${receivedQty} ${agreement.unit}); pending inspection & verification.`,
    type: 'LENDING_REPLACEMENT_RECEIVED',
    severity: 'info',
    dedupeKey: `repl_rcvd:${agreement._id}:${delivery.deliveryId}`,
  });

  return agreement;
}

/**
 * POST /api/lending-agreements/:id/verify-replacement
 * Lender inspects and verifies or rejects a received replacement delivery.
 * Credits lender inventory EXACTLY ONCE via atomic `creditState: 'none' -> 'crediting' -> 'credited'`.
 * Credits an approved alternative SKU item (instead of original SKU) if the replacement is a different SKU.
 */
export async function verifyReplacementDelivery(user, idOrCode, payload) {
  const existing = await findAgreementByIdOrCode(idOrCode);
  assertLender(user, existing);

  const delivery = payload.deliveryId
    ? existing.replacementDeliveries.find((d) => d.deliveryId === payload.deliveryId)
    : [...existing.replacementDeliveries]
        .reverse()
        .find((d) => d.verificationStatus === 'received_pending_verification');

  if (!delivery) {
    throw new AppError(
      'Replacement delivery awaiting verification not found',
      404,
      'DELIVERY_NOT_FOUND'
    );
  }
  if (delivery.verificationStatus !== 'received_pending_verification') {
    throw new AppError(
      `Delivery '${delivery.deliveryId}' cannot be verified in '${delivery.verificationStatus}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  // Re-evaluate compatibility via Phase 4 engine
  const compatEval = evaluateTechnicalCompatibility(
    {
      category: existing.category,
      manufacturer: existing.manufacturer,
      partNumber: existing.partNumber,
      specifications: existing.componentSpecifications || {},
    },
    {
      partName: delivery.componentName,
      manufacturer: delivery.manufacturer,
      partNumber: delivery.partNumber,
      category: delivery.category,
      condition: delivery.condition,
      specifications: delivery.specifications || {},
    }
  );

  const now = new Date();

  // REJECT path (never credits inventory)
  if (payload.decision === 'reject') {
    delivery.verificationStatus = 'rejected';
    delivery.verifiedBy = user._id;
    delivery.verifiedAt = now;
    delivery.verificationNotes = payload.notes || '';
    delivery.rejectionReason =
      payload.rejectionReason ||
      (compatEval.compatibilityClassification === 'incompatible'
        ? compatEval.explanation
        : 'Rejected during lender physical verification');
    delivery.damageReported = Boolean(payload.damageReported);
    delivery.quantityDiscrepancyReported = Boolean(payload.quantityDiscrepancyReported);
    delivery.compatibilityEvaluation = {
      ...(delivery.compatibilityEvaluation || {}),
      classification: compatEval.compatibilityClassification,
      conflictingSpecifications: compatEval.conflictingSpecifications,
      explanation: compatEval.explanation,
    };

    const prevStatus = existing.status;
    if (!['overdue', 'disputed'].includes(existing.status)) {
      existing.status = 'replacement_pending';
    }

    existing.statusHistory.push({
      eventType: 'REPLACEMENT_REJECTED',
      actorId: user._id,
      actorType: 'user',
      actorOrganizationId: existing.lenderOrganizationId,
      previousState: prevStatus,
      newState: existing.status,
      reason: delivery.rejectionReason,
      metadata: {
        deliveryId: delivery.deliveryId,
        compatibilityClassification: compatEval.compatibilityClassification,
        damageReported: delivery.damageReported,
        quantityDiscrepancyReported: delivery.quantityDiscrepancyReported,
      },
      timestamp: now,
    });

    await existing.save();
    return existing;
  }

  // ACCEPT path — strict safety guards
  if (compatEval.compatibilityClassification === 'incompatible') {
    throw new AppError(
      `Cannot accept an incompatible replacement component: ${compatEval.explanation}`,
      400,
      'INCOMPATIBLE_REPLACEMENT'
    );
  }

  if (
    compatEval.compatibilityClassification !== 'exact' &&
    payload.explicitAlternativeApproved !== true
  ) {
    throw new AppError(
      `Replacement classified as '${compatEval.compatibilityClassification}' requires explicit lender approval (explicitAlternativeApproved=true)`,
      400,
      'ALTERNATIVE_APPROVAL_REQUIRED'
    );
  }

  const acceptedQty = Number(
    payload.acceptedQuantity ?? delivery.receivedQuantity ?? delivery.quantity
  );
  const remainingObligation = Math.max(
    0,
    existing.quantity - (existing.totalReplacementAcceptedQuantity || 0)
  );
  if (acceptedQty < 1 || acceptedQty > remainingObligation) {
    throw new AppError(
      `Accepted quantity (${acceptedQty}) must be between 1 and remaining obligation (${remainingObligation})`,
      400,
      'INVALID_QUANTITY'
    );
  }

  // Step 1: Atomic single-document claim on this delivery's creditState (`none -> crediting`)
  const claimed = await LendingAgreement.findOneAndUpdate(
    {
      _id: existing._id,
      replacementDeliveries: {
        $elemMatch: {
          deliveryId: delivery.deliveryId,
          verificationStatus: 'received_pending_verification',
          creditState: 'none',
        },
      },
    },
    {
      $set: {
        'replacementDeliveries.$.creditState': 'crediting',
        'replacementDeliveries.$.creditTransitionAt': now,
      },
    },
    { new: true }
  );

  if (!claimed) {
    throw new AppError(
      'Replacement delivery has already been credited or verification is in progress',
      409,
      'DUPLICATE_REPLACEMENT_CREDIT'
    );
  }

  // Step 2: Credit the correct InventoryItem SKU (original SKU for exact match; alternative SKU for approved equivalent)
  let creditedItemId = existing.inventoryItemId;
  try {
    if (compatEval.compatibilityClassification === 'exact') {
      const credited = await InventoryItem.findOneAndUpdate(
        { _id: existing.inventoryItemId },
        { $inc: { quantity: acceptedQty } },
        { new: true }
      );
      if (!credited) {
        throw new AppError('Original lender inventory item not found', 404, 'INVENTORY_NOT_FOUND');
      }
      creditedItemId = credited._id;
    } else if (payload.targetInventoryItemId) {
      const targetItem = await InventoryItem.findOneAndUpdate(
        {
          _id: payload.targetInventoryItemId,
          organizationId: existing.lenderOrganizationId,
        },
        { $inc: { quantity: acceptedQty } },
        { new: true }
      );
      if (!targetItem) {
        throw new AppError(
          'Target alternative inventory item not found under lender organization',
          404,
          'INVENTORY_NOT_FOUND'
        );
      }
      creditedItemId = targetItem._id;
    } else {
      // Find existing matching SKU under lender org or create a separate InventoryItem for the approved alternative SKU
      const existingAltSku = await InventoryItem.findOneAndUpdate(
        {
          organizationId: existing.lenderOrganizationId,
          category: delivery.category,
          partNumber: delivery.partNumber,
          manufacturer: delivery.manufacturer,
        },
        { $inc: { quantity: acceptedQty } },
        { new: true }
      );

      if (existingAltSku) {
        creditedItemId = existingAltSku._id;
      } else {
        const createdAltSku = await InventoryItem.create({
          organizationId: existing.lenderOrganizationId,
          partName: delivery.componentName,
          partNumber: delivery.partNumber || '',
          manufacturer: delivery.manufacturer || '',
          category: delivery.category,
          description: `Credited approved alternative replacement from lending agreement ${existing.agreementCode}`,
          specifications: delivery.specifications || {},
          condition: delivery.condition || 'new',
          quantity: acceptedQty,
          reservedQuantity: 0,
          unit: existing.unit || 'pcs',
          availability: true,
          isDemo: Boolean(existing.isDemo),
        });
        creditedItemId = createdAltSku._id;
      }
    }
  } catch (err) {
    // Roll back creditState lock if crediting failed
    await LendingAgreement.updateOne(
      { _id: existing._id, 'replacementDeliveries.deliveryId': delivery.deliveryId },
      {
        $set: {
          'replacementDeliveries.$.creditState': 'none',
          'replacementDeliveries.$.creditTransitionAt': null,
        },
      }
    );
    throw err;
  }

  // Step 3: Finalize delivery verification, update cumulative accepted quantity, and complete agreement if full obligation satisfied
  const newTotalAccepted = (claimed.totalReplacementAcceptedQuantity || 0) + acceptedQty;
  const fullySatisfied = newTotalAccepted >= claimed.quantity;

  const delayMs = now.getTime() - new Date(claimed.replacementDeadline).getTime();
  const completedOnTime = fullySatisfied ? delayMs <= 0 : null;
  const delayHours = fullySatisfied
    ? delayMs > 0
      ? Number((delayMs / 3_600_000).toFixed(2))
      : 0
    : null;

  const nextStatus = fullySatisfied
    ? 'completed'
    : claimed.isOverdue
      ? 'overdue'
      : 'replacement_pending';

  const eventsToPush = [
    {
      eventType: 'REPLACEMENT_VERIFIED',
      actorId: user._id,
      actorType: 'user',
      actorOrganizationId: claimed.lenderOrganizationId,
      previousState: claimed.status,
      newState: claimed.status,
      reason:
        payload.notes ||
        `Lender verified and accepted ${acceptedQty} ${claimed.unit} (${compatEval.compatibilityClassification})`,
      metadata: {
        deliveryId: delivery.deliveryId,
        acceptedQuantity: acceptedQty,
        compatibilityClassification: compatEval.compatibilityClassification,
      },
      timestamp: now,
    },
    {
      eventType: 'REPLACEMENT_STOCK_CREDITED',
      actorId: user._id,
      actorType: 'user',
      actorOrganizationId: claimed.lenderOrganizationId,
      previousState: claimed.status,
      newState: nextStatus,
      reason: `Credited ${acceptedQty} ${claimed.unit} to lender inventory item ${creditedItemId}`,
      metadata: {
        deliveryId: delivery.deliveryId,
        creditedInventoryItemId: creditedItemId,
        creditedQuantity: acceptedQty,
      },
      timestamp: now,
    },
  ];

  if (fullySatisfied) {
    eventsToPush.push({
      eventType: 'AGREEMENT_COMPLETED',
      actorId: user._id,
      actorType: 'user',
      actorOrganizationId: claimed.lenderOrganizationId,
      previousState: claimed.status,
      newState: 'completed',
      reason: completedOnTime
        ? 'Full replacement obligation verified and completed on time'
        : `Full replacement obligation verified and completed (${delayHours}h past deadline)`,
      metadata: {
        totalAcceptedQuantity: newTotalAccepted,
        completedOnTime,
        delayHours,
      },
      timestamp: now,
    });
  }

  const setUpdate = {
    'replacementDeliveries.$.verificationStatus': 'accepted',
    'replacementDeliveries.$.verifiedBy': user._id,
    'replacementDeliveries.$.verifiedAt': now,
    'replacementDeliveries.$.verificationNotes': payload.notes || '',
    'replacementDeliveries.$.explicitAlternativeApproved': Boolean(
      payload.explicitAlternativeApproved
    ),
    'replacementDeliveries.$.creditState': 'credited',
    'replacementDeliveries.$.creditTransitionAt': null,
    'replacementDeliveries.$.creditedInventoryItemId': creditedItemId,
    'replacementDeliveries.$.creditedQuantity': acceptedQty,
    'replacementDeliveries.$.creditedAt': now,
    totalReplacementAcceptedQuantity: newTotalAccepted,
    status: nextStatus,
    'replacementCommitment.commitmentStatus': fullySatisfied
      ? 'fulfilled'
      : 'partially_fulfilled',
  };

  if (fullySatisfied) {
    setUpdate.completedAt = now;
    setUpdate.completedOnTime = completedOnTime;
    setUpdate.delayHours = delayHours;
    setUpdate.isOverdue = false;
  }

  const finalized = await LendingAgreement.findOneAndUpdate(
    {
      _id: claimed._id,
      'replacementDeliveries.deliveryId': delivery.deliveryId,
    },
    {
      $set: setUpdate,
      $push: { statusHistory: { $each: eventsToPush } },
    },
    { new: true }
  );

  if (fullySatisfied) {
    await createNotificationSafe({
      organizationId: finalized.borrowerOrganizationId,
      lendingAgreementId: finalized._id,
      agreementCode: finalized.agreementCode,
      title: `Lending Agreement ${finalized.agreementCode} Completed`,
      message: `Full replacement of ${finalized.quantity} ${finalized.unit} has been verified and credited.`,
      type: 'LENDING_COMPLETED',
      severity: 'info',
      dedupeKey: `completed:${finalized._id}`,
    });
  }

  return finalized;
}

/**
 * POST /api/lending-agreements/:id/disputes
 * Opens a dispute with optional private evidence uploads. Does NOT auto-penalize borrower risk.
 */
export async function openLendingDispute(user, idOrCode, payload, files = []) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);

  if (['draft', 'pending_acceptance', 'cancelled', 'completed'].includes(agreement.status)) {
    throw new AppError(
      `Cannot open a dispute when agreement is in '${agreement.status}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const actorOrgId = getUserOrgIdString(user) || agreement.lenderOrganizationId;
  const storedEvidence = await storeUploadedImages({
    files,
    organizationId: actorOrgId,
    uploadedBy: user._id,
    purposes: files.map(() => 'context'),
  });

  try {
    const now = new Date();
    const disputeId = `DSP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const prevStatus = agreement.status;

    if (!agreement.hasActiveDispute) {
      agreement.preDisputeStatus = prevStatus;
    }
    agreement.hasActiveDispute = true;
    agreement.status = 'disputed';

    agreement.disputes.push({
      disputeId,
      reason: payload.reason,
      explanation: payload.explanation,
      status: 'open',
      openedBy: user._id,
      openedByOrganizationId: actorOrgId,
      openedAt: now,
      evidence: storedEvidence.map((img) => ({
        imageId: img.imageId,
        originalName: img.originalName,
        storageKey: img.storageKey,
        mimeType: img.mimeType,
        sizeBytes: img.sizeBytes,
        uploadedBy: user._id,
        uploadedAt: now,
      })),
    });

    agreement.statusHistory.push({
      eventType: 'DISPUTE_OPENED',
      actorId: user._id,
      actorType: 'user',
      actorOrganizationId: actorOrgId,
      previousState: prevStatus,
      newState: 'disputed',
      reason: `${payload.reason}: ${payload.explanation}`,
      metadata: { disputeId, evidenceCount: storedEvidence.length },
      timestamp: now,
    });

    await agreement.save();

    await Promise.all([
      createNotificationSafe({
        organizationId: agreement.lenderOrganizationId,
        lendingAgreementId: agreement._id,
        agreementCode: agreement.agreementCode,
        title: `Dispute Opened on ${agreement.agreementCode}`,
        message: `Reason: ${payload.reason}. ${payload.explanation}`,
        type: 'LENDING_DISPUTE_OPENED',
        severity: 'warning',
        dedupeKey: `dispute_open:${disputeId}:${agreement.lenderOrganizationId}`,
      }),
      createNotificationSafe({
        organizationId: agreement.borrowerOrganizationId,
        lendingAgreementId: agreement._id,
        agreementCode: agreement.agreementCode,
        title: `Dispute Opened on ${agreement.agreementCode}`,
        message: `Reason: ${payload.reason}. ${payload.explanation}`,
        type: 'LENDING_DISPUTE_OPENED',
        severity: 'warning',
        dedupeKey: `dispute_open:${disputeId}:${agreement.borrowerOrganizationId}`,
      }),
    ]);

    return agreement;
  } catch (err) {
    await cleanupStoredImages(storedEvidence.map((s) => s.storageKey));
    throw err;
  }
}

/**
 * POST /api/lending-agreements/:id/resolve-dispute
 * Restricted to platform `admin` or authorized `org_admin` of participating organizations.
 */
export async function resolveLendingDispute(user, idOrCode, payload) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);

  if (user.role !== 'admin' && user.role !== 'org_admin') {
    throw new AppError(
      'Only platform administrators or organization administrators can resolve disputes',
      403,
      'FORBIDDEN'
    );
  }

  const dispute = payload.disputeId
    ? agreement.disputes.find((d) => d.disputeId === payload.disputeId)
    : [...agreement.disputes].reverse().find((d) => d.status !== 'resolved');

  if (!dispute) {
    throw new AppError('Open dispute not found on this lending agreement', 404, 'DISPUTE_NOT_FOUND');
  }
  if (dispute.status === 'resolved') {
    throw new AppError('Dispute is already resolved', 409, 'DISPUTE_ALREADY_RESOLVED');
  }

  const now = new Date();
  dispute.status = 'resolved';
  dispute.resolutionOutcome = payload.resolutionOutcome;
  dispute.resolutionNotes = payload.resolutionNotes;
  dispute.resolvedBy = user._id;
  dispute.resolvedAt = now;

  if (payload.resolutionOutcome === 'lender_fault') {
    agreement.lenderCausedDelay = true;
  }

  const remainingOpen = agreement.disputes.some((d) => d.status !== 'resolved');
  const prevStatus = agreement.status;
  agreement.hasActiveDispute = remainingOpen;

  if (!remainingOpen) {
    if (payload.nextStatus && ['replacement_pending', 'overdue', 'completed', 'cancelled'].includes(payload.nextStatus)) {
      agreement.status = payload.nextStatus;
    } else if (agreement.isOverdue) {
      agreement.status = 'overdue';
    } else {
      agreement.status = agreement.preDisputeStatus || 'replacement_pending';
    }
    agreement.preDisputeStatus = null;
  }

  agreement.statusHistory.push({
    eventType: 'DISPUTE_RESOLVED',
    actorId: user._id,
    actorType: 'user',
    actorOrganizationId: getUserOrgIdString(user),
    previousState: prevStatus,
    newState: agreement.status,
    reason: `Dispute ${dispute.disputeId} resolved (${payload.resolutionOutcome}): ${payload.resolutionNotes}`,
    metadata: { disputeId: dispute.disputeId, resolutionOutcome: payload.resolutionOutcome },
    timestamp: now,
  });

  await agreement.save();
  return agreement;
}

export async function listLendingAgreements(user, query = {}, scope = 'all') {
  const userOrgId = getUserOrgIdString(user);
  if (!userOrgId && user.role !== 'admin') {
    throw new AppError('User must belong to an organization', 403, 'FORBIDDEN');
  }

  const filter = {};
  if (user.role === 'admin') {
    if (scope === 'incoming' && userOrgId) filter.lenderOrganizationId = userOrgId;
    else if (scope === 'outgoing' && userOrgId) filter.borrowerOrganizationId = userOrgId;
  } else if (scope === 'incoming') {
    filter.lenderOrganizationId = userOrgId;
  } else if (scope === 'outgoing') {
    filter.borrowerOrganizationId = userOrgId;
  } else {
    filter.$or = [{ lenderOrganizationId: userOrgId }, { borrowerOrganizationId: userOrgId }];
  }

  if (query.status) filter.status = query.status;
  if (scope === 'overdue' || query.overdueOnly) {
    filter.isOverdue = true;
    filter.status = { $nin: ['completed', 'cancelled'] };
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    LendingAgreement.find(filter)
      .populate('lenderOrganizationId', 'name type address verificationStatus')
      .populate('borrowerOrganizationId', 'name type address verificationStatus')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    LendingAgreement.countDocuments(filter),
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

export async function getLendingAgreementById(user, idOrCode) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);
  await agreement.populate([
    { path: 'lenderOrganizationId', select: 'name type address verificationStatus' },
    { path: 'borrowerOrganizationId', select: 'name type address verificationStatus' },
  ]);
  return agreement;
}

export async function getLendingAgreementHistory(user, idOrCode) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);
  return {
    agreementId: agreement._id,
    agreementCode: agreement.agreementCode,
    status: agreement.status,
    agreementVersion: agreement.agreementVersion,
    history: agreement.statusHistory,
  };
}

export async function getLendingAgreementRiskAssessment(user, idOrCode, { refresh = false } = {}) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);

  if (refresh || !agreement.riskAssessmentSnapshot) {
    const liveRisk = await assessBorrowerRisk(agreement.borrowerOrganizationId, {
      excludeAgreementId: agreement._id,
      estimatedReplacementValue: agreement.estimatedReplacementValue,
    });
    return {
      agreementId: agreement._id,
      agreementCode: agreement.agreementCode,
      riskAssessment: liveRisk,
      isLiveRefresh: true,
    };
  }

  return {
    agreementId: agreement._id,
    agreementCode: agreement.agreementCode,
    riskAssessment: agreement.riskAssessmentSnapshot,
    isLiveRefresh: false,
  };
}

export async function getLendingAgreementInventorySafety(user, idOrCode) {
  const agreement = await findAgreementByIdOrCode(idOrCode);
  assertParticipant(user, agreement);

  const reservation = await Reservation.findById(agreement.reservationId).lean();
  const stillHeld =
    reservation &&
    ['held', 'agreement_controlled'].includes(reservation.inventoryHoldState)
      ? reservation.reservedQuantity || 0
      : 0;

  const liveSafety = await assessLenderInventorySafety({
    inventoryItemId: agreement.inventoryItemId,
    lendingQuantity: agreement.quantity,
    alreadyReservedForThisAgreement: stillHeld,
    replacementDeadline: agreement.replacementDeadline,
    excludeAgreementId: agreement._id,
  });

  return {
    agreementId: agreement._id,
    agreementCode: agreement.agreementCode,
    inventorySafety: liveSafety,
    creationSnapshot: agreement.inventorySafetySnapshot,
  };
}

export async function listLendingAlerts(user, query = {}) {
  const userOrgId = getUserOrgIdString(user);
  if (!userOrgId && user.role !== 'admin') {
    throw new AppError('User must belong to an organization', 403, 'FORBIDDEN');
  }

  const filter = {};
  if (user.role !== 'admin') {
    filter.organizationId = userOrgId;
  } else if (query.organizationId) {
    filter.organizationId = query.organizationId;
  }
  if (query.unreadOnly) {
    filter.read = false;
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [alerts, total] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
  ]);

  return {
    alerts,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

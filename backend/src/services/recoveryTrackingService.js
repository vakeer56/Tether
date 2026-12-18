import {
  EmergencyRequest,
  computeDowntimeMetrics,
} from '../models/EmergencyRequest.js';
import { LendingAgreement } from '../models/LendingAgreement.js';
import { MatchResult } from '../models/MatchResult.js';
import { Reservation } from '../models/Reservation.js';
import { AppError } from '../utils/AppError.js';

const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;
const REQUEST_CODE_RE = /^ER-\d{8}-[A-F0-9]{6}$/i;

function getUserOrgIdString(user) {
  if (!user?.organizationId) return null;
  if (typeof user.organizationId === 'object' && user.organizationId._id) {
    return user.organizationId._id.toString();
  }
  return user.organizationId.toString();
}

function buildRequestLookup(idOrCode) {
  const filter = { isDeleted: false };
  if (OBJECT_ID_RE.test(idOrCode)) {
    filter._id = idOrCode;
  } else if (REQUEST_CODE_RE.test(idOrCode)) {
    filter.requestId = idOrCode.toUpperCase();
  } else {
    throw new AppError(`Invalid emergency request identifier: ${idOrCode}`, 400, 'INVALID_ID');
  }
  return filter;
}

function diffMinutes(start, end) {
  if (!start || !end) return null;
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return null;
  return Number(((e - s) / 60_000).toFixed(2));
}

function diffHours(start, end) {
  if (!start || !end) return null;
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return null;
  return Number(((e - s) / 3_600_000).toFixed(4));
}

function pickPrimaryFulfillment(reservations = [], agreements = []) {
  const activeOrCompletedAg =
    agreements.find((a) => !['cancelled'].includes(a.status)) || agreements[agreements.length - 1] || null;
  const acceptedOrFulfilledRes =
    reservations.find((r) => ['accepted', 'fulfilled'].includes(r.status)) ||
    reservations[reservations.length - 1] ||
    null;
  return { primaryReservation: acceptedOrFulfilledRes, primaryAgreement: activeOrCompletedAg };
}

/**
 * Computes measured operational recovery metrics separately from estimated economic impact.
 * Never fabricates missing timestamps, baseline durations, or hourly costs.
 */
export function computeRecoveryMetrics(requestDoc, reservations = [], agreements = [], { includeFinancials = true } = {}) {
  const { primaryReservation, primaryAgreement } = pickPrimaryFulfillment(reservations, agreements);

  const breakdownAt = requestDoc.breakdownTimestamp ? new Date(requestDoc.breakdownTimestamp) : null;
  const requestCreatedAt = requestDoc.createdAt ? new Date(requestDoc.createdAt) : null;
  const identifiedAt = requestDoc.extractedRequirements?.extractedAt
    ? new Date(requestDoc.extractedRequirements.extractedAt)
    : null;
  const confirmedAt = requestDoc.confirmedAt ? new Date(requestDoc.confirmedAt) : null;

  const supplierConfirmedAt =
    primaryReservation?.physicalStockConfirmation?.confirmedAt
      ? new Date(primaryReservation.physicalStockConfirmation.confirmedAt)
      : null;
  const reservationCreatedAt = primaryReservation?.createdAt
    ? new Date(primaryReservation.createdAt)
    : null;
  const reservationAcceptedAt = primaryReservation?.acceptedAt
    ? new Date(primaryReservation.acceptedAt)
    : null;

  const dispatchedAt = primaryAgreement?.dispatchInfo?.dispatchedAt
    ? new Date(primaryAgreement.dispatchInfo.dispatchedAt)
    : null;

  const componentReceivedAt = primaryAgreement?.dispatchInfo?.receivedAt
    ? new Date(primaryAgreement.dispatchInfo.receivedAt)
    : primaryReservation?.fulfilledAt
      ? new Date(primaryReservation.fulfilledAt)
      : null;

  const isRestored =
    requestDoc.productionRestoration?.status === 'restored' &&
    Boolean(requestDoc.productionRestoration?.restoredAt);
  const restoredAt = isRestored ? new Date(requestDoc.productionRestoration.restoredAt) : null;

  const liveDowntime = computeDowntimeMetrics(requestDoc);

  const actualDowntimeHours = isRestored ? diffHours(breakdownAt, restoredAt) : null;
  const componentIdentificationMinutes = diffMinutes(requestCreatedAt, identifiedAt);
  const supplierResponseMinutes = diffMinutes(
    reservationCreatedAt,
    supplierConfirmedAt || reservationAcceptedAt
  );
  const reservationDurationMinutes = diffMinutes(
    reservationCreatedAt,
    reservationAcceptedAt || primaryReservation?.fulfilledAt
  );
  const timeToComponentReceiptHours = diffHours(breakdownAt, componentReceivedAt);
  const timeToProductionRestorationHours = actualDowntimeHours;

  const measuredOperationalMetrics = {
    dataCategory: 'MEASURED_OPERATIONAL_DATA',
    timestamps: {
      breakdownTimestamp: breakdownAt,
      emergencyRequestCreatedAt: requestCreatedAt,
      componentIdentifiedAt: identifiedAt,
      requirementsConfirmedAt: confirmedAt,
      supplierConfirmedAt,
      reservationAcceptedAt,
      dispatchedAt,
      componentReceivedAt,
      productionRestoredAt: restoredAt,
    },
    actualDowntimeHours,
    actualDowntimeStatus: actualDowntimeHours !== null ? 'measured' : 'unavailable',
    elapsedDowntimeHours: liveDowntime.elapsedDowntimeHours,
    componentIdentificationMinutes,
    componentIdentificationStatus: componentIdentificationMinutes !== null ? 'measured' : 'unavailable',
    supplierResponseMinutes,
    supplierResponseStatus: supplierResponseMinutes !== null ? 'measured' : 'unavailable',
    reservationDurationMinutes,
    reservationDurationStatus: reservationDurationMinutes !== null ? 'measured' : 'unavailable',
    timeToComponentReceiptHours,
    timeToComponentReceiptStatus: timeToComponentReceiptHours !== null ? 'measured' : 'unavailable',
    timeToProductionRestorationHours,
    timeToProductionRestorationStatus:
      timeToProductionRestorationHours !== null ? 'measured' : 'unavailable',
  };

  if (!includeFinancials) {
    return {
      measuredOperationalMetrics,
      estimatedEconomicImpact: {
        dataCategory: 'ESTIMATED_ECONOMIC_IMPACT',
        visibility: 'redacted_for_supplier',
      },
    };
  }

  const hourlyCost =
    requestDoc.hourlyDowntimeCost !== null &&
    requestDoc.hourlyDowntimeCost !== undefined &&
    Number.isFinite(Number(requestDoc.hourlyDowntimeCost))
      ? Number(requestDoc.hourlyDowntimeCost)
      : null;

  const baselineHours =
    requestDoc.productionRestoration?.baselineRecoveryHours !== null &&
    requestDoc.productionRestoration?.baselineRecoveryHours !== undefined &&
    Number.isFinite(Number(requestDoc.productionRestoration.baselineRecoveryHours))
      ? Number(requestDoc.productionRestoration.baselineRecoveryHours)
      : null;

  const baselineSource = requestDoc.productionRestoration?.baselineSource || null;

  let estimatedDowntimeAvoidedHours = null;
  let additionalDelayHours = null;
  let estimatedGrossDowntimeCostAvoidedInr = null;
  let estimatedAdditionalDowntimeCostInr = null;
  let comparisonStatus = 'unavailable';

  if (actualDowntimeHours !== null && baselineHours !== null) {
    const deltaHours = Number((baselineHours - actualDowntimeHours).toFixed(4));
    if (deltaHours >= 0) {
      estimatedDowntimeAvoidedHours = deltaHours;
      additionalDelayHours = 0;
      comparisonStatus = 'faster_than_baseline';
      if (hourlyCost !== null) {
        estimatedGrossDowntimeCostAvoidedInr = Number((deltaHours * hourlyCost).toFixed(2));
        estimatedAdditionalDowntimeCostInr = 0;
      }
    } else {
      estimatedDowntimeAvoidedHours = deltaHours; // negative reported honestly
      additionalDelayHours = Number(Math.abs(deltaHours).toFixed(4));
      comparisonStatus = 'slower_than_baseline';
      if (hourlyCost !== null) {
        estimatedGrossDowntimeCostAvoidedInr = Number((deltaHours * hourlyCost).toFixed(2));
        estimatedAdditionalDowntimeCostInr = Number((additionalDelayHours * hourlyCost).toFixed(2));
      }
    }
  }

  const estimatedEconomicImpact = {
    dataCategory: 'ESTIMATED_ECONOMIC_IMPACT',
    disclaimer:
      'Estimated economic impact is derived from user-provided or clearly labelled baseline recovery durations and hourly downtime costs; it is separate from measured operational timestamps.',
    currency: 'INR',
    hourlyDowntimeCostInr: hourlyCost,
    hourlyDowntimeCostStatus: hourlyCost !== null ? 'provided' : 'unavailable',
    estimatedDowntimeExposureInr: liveDowntime.estimatedDowntimeExposure,
    estimatedConventionalProcurementHours: baselineHours,
    baselineSource,
    baselineNotes: requestDoc.productionRestoration?.baselineNotes || '',
    baselineStatus: baselineHours !== null ? 'available' : 'unavailable',
    comparisonStatus,
    estimatedDowntimeAvoidedHours,
    additionalDelayHours,
    estimatedGrossDowntimeCostAvoidedInr,
    estimatedAdditionalDowntimeCostInr,
  };

  return {
    measuredOperationalMetrics,
    estimatedEconomicImpact,
  };
}

/**
 * POST /api/emergency-requests/:id/restore-production
 * Records explicit human confirmation of production restoration (or restoration failure).
 */
export async function recordProductionRestoration(user, idOrCode, payload) {
  const filter = buildRequestLookup(idOrCode);
  const requestDoc = await EmergencyRequest.findOne(filter);
  if (!requestDoc) {
    throw new AppError('Emergency request not found', 404, 'REQUEST_NOT_FOUND');
  }

  const userOrgId = getUserOrgIdString(user);
  if (
    user.role !== 'admin' &&
    (!userOrgId || userOrgId !== requestDoc.requesterOrganizationId.toString())
  ) {
    throw new AppError(
      'Only the requesting organization can confirm production restoration',
      403,
      'FORBIDDEN'
    );
  }

  if (requestDoc.status === 'cancelled') {
    throw new AppError(
      'Cannot record production restoration for a cancelled emergency request',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  if (requestDoc.productionRestoration?.status === 'restored') {
    throw new AppError(
      'Production restoration has already been confirmed for this emergency request',
      409,
      'ALREADY_RESTORED'
    );
  }

  const now = new Date();
  const outcome = payload.outcome || 'restored';
  const restoredAt = outcome === 'restored' ? new Date(payload.restoredAt || now) : null;

  // Fetch linked reservations and lending agreements for chronological validation
  const [reservations, agreements] = await Promise.all([
    Reservation.find({ emergencyRequestId: requestDoc._id }).sort({ createdAt: 1 }).lean(),
    LendingAgreement.find({ emergencyRequestId: requestDoc._id }).sort({ createdAt: 1 }).lean(),
  ]);

  let linkedAgreement = null;
  let linkedReservation = null;

  if (payload.linkedAgreementId) {
    linkedAgreement = agreements.find((a) => a._id.toString() === payload.linkedAgreementId);
    if (!linkedAgreement) {
      throw new AppError(
        'Specified lending agreement does not belong to this emergency request',
        400,
        'INVALID_LINKED_AGREEMENT'
      );
    }
  } else {
    linkedAgreement =
      agreements.find((a) => Boolean(a.dispatchInfo?.receivedAt)) ||
      agreements.find((a) => !['cancelled'].includes(a.status)) ||
      null;
  }

  if (payload.linkedReservationId) {
    linkedReservation = reservations.find((r) => r._id.toString() === payload.linkedReservationId);
    if (!linkedReservation) {
      throw new AppError(
        'Specified reservation does not belong to this emergency request',
        400,
        'INVALID_LINKED_RESERVATION'
      );
    }
  } else if (linkedAgreement) {
    linkedReservation =
      reservations.find((r) => r._id.toString() === linkedAgreement.reservationId.toString()) || null;
  } else {
    linkedReservation =
      reservations.find((r) => r.status === 'fulfilled') ||
      reservations.find((r) => r.status === 'accepted') ||
      null;
  }

  // Chronological validation for restoration timestamp
  if (outcome === 'restored') {
    if (restoredAt.getTime() > now.getTime() + 5000) {
      throw new AppError(
        'Production restoration timestamp cannot be in the future',
        400,
        'INVALID_CHRONOLOGY'
      );
    }

    if (
      requestDoc.breakdownTimestamp &&
      restoredAt.getTime() < new Date(requestDoc.breakdownTimestamp).getTime()
    ) {
      throw new AppError(
        'Production restoration timestamp cannot be earlier than breakdownTimestamp',
        400,
        'INVALID_CHRONOLOGY'
      );
    }

    if (requestDoc.createdAt && restoredAt.getTime() < new Date(requestDoc.createdAt).getTime()) {
      throw new AppError(
        'Production restoration timestamp cannot be earlier than emergency request creation time',
        400,
        'INVALID_CHRONOLOGY'
      );
    }

    const receiptAt =
      linkedAgreement?.dispatchInfo?.receivedAt || linkedReservation?.fulfilledAt || null;
    if (receiptAt && restoredAt.getTime() < new Date(receiptAt).getTime()) {
      throw new AppError(
        'Production restoration timestamp cannot be earlier than component receipt time',
        400,
        'INVALID_CHRONOLOGY'
      );
    }
  }

  const attemptEntry = {
    outcome,
    recordedAt: now,
    restoredAt,
    confirmedBy: user._id,
    linkedReservationId: linkedReservation?._id || null,
    linkedAgreementId: linkedAgreement?._id || null,
    notes: payload.restorationNotes || '',
    failureReason: outcome === 'failed_to_restore' ? payload.failureReason || '' : '',
  };

  if (!requestDoc.productionRestoration) {
    requestDoc.productionRestoration = {
      status: 'not_restored',
      attempts: [],
    };
  }

  requestDoc.productionRestoration.attempts.push(attemptEntry);
  requestDoc.productionRestoration.linkedReservationId = linkedReservation?._id || null;
  requestDoc.productionRestoration.linkedAgreementId = linkedAgreement?._id || null;
  requestDoc.productionRestoration.confirmedBy = user._id;
  requestDoc.productionRestoration.confirmedAt = now;
  requestDoc.productionRestoration.humanConfirmed = true;
  requestDoc.productionRestoration.restorationNotes = payload.restorationNotes || '';

  if (payload.baselineRecoveryHours !== undefined) {
    requestDoc.productionRestoration.baselineRecoveryHours = payload.baselineRecoveryHours;
    requestDoc.productionRestoration.baselineSource = payload.baselineSource || null;
    requestDoc.productionRestoration.baselineNotes = payload.baselineNotes || '';
  }

  if (outcome === 'restored') {
    requestDoc.productionRestoration.status = 'restored';
    requestDoc.productionRestoration.restoredAt = restoredAt;
    requestDoc.productionRestoration.actualDowntimeHours = diffHours(
      requestDoc.breakdownTimestamp,
      restoredAt
    );
  } else {
    requestDoc.productionRestoration.status = 'failed_to_restore';
  }

  requestDoc.markModified('productionRestoration');
  await requestDoc.save();

  const recoveryMetrics = computeRecoveryMetrics(requestDoc, reservations, agreements, {
    includeFinancials: true,
  });

  return {
    requestId: requestDoc.requestId,
    emergencyRequestId: requestDoc._id,
    productionRestoration: requestDoc.productionRestoration,
    recoveryMetrics,
  };
}

/**
 * GET /api/emergency-requests/:id/timeline
 * Unified, single-source-of-truth tracking view reusing existing collections.
 * Strictly separates production recovery from lending replacement obligation,
 * supports multiple supplier attempts, and redacts confidential counterparty data.
 */
export async function getEmergencyRequestTimeline(user, idOrCode) {
  const filter = buildRequestLookup(idOrCode);
  const requestDoc = await EmergencyRequest.findOne(filter);
  if (!requestDoc) {
    throw new AppError('Emergency request not found', 404, 'REQUEST_NOT_FOUND');
  }

  const userOrgId = getUserOrgIdString(user);
  const isAdmin = user.role === 'admin';
  const isRequester =
    Boolean(userOrgId) && userOrgId === requestDoc.requesterOrganizationId.toString();

  const [allMatches, allReservations, allAgreements] = await Promise.all([
    MatchResult.find({ emergencyRequestId: requestDoc._id, isLatest: true })
      .sort({ rankingScore: -1 })
      .lean(),
    Reservation.find({ emergencyRequestId: requestDoc._id })
      .populate('supplierOrganizationId', 'name type verificationStatus')
      .sort({ createdAt: 1 })
      .lean(),
    LendingAgreement.find({ emergencyRequestId: requestDoc._id })
      .populate('lenderOrganizationId', 'name type verificationStatus')
      .populate('borrowerOrganizationId', 'name type verificationStatus')
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  const isParticipatingSupplier =
    !isRequester &&
    !isAdmin &&
    Boolean(userOrgId) &&
    (allReservations.some(
      (r) =>
        (r.supplierOrganizationId?._id?.toString() || r.supplierOrganizationId?.toString()) ===
        userOrgId
    ) ||
      allAgreements.some(
        (a) =>
          (a.lenderOrganizationId?._id?.toString() || a.lenderOrganizationId?.toString()) ===
          userOrgId
      ));

  if (!isAdmin && !isRequester && !isParticipatingSupplier) {
    throw new AppError(
      'You are not authorized to view the timeline for this emergency request',
      403,
      'FORBIDDEN'
    );
  }

  const fullVisibility = isAdmin || isRequester;

  // Scope visible reservations and agreements for participating suppliers (confidentiality protection)
  const visibleReservations = fullVisibility
    ? allReservations
    : allReservations.filter(
        (r) =>
          (r.supplierOrganizationId?._id?.toString() || r.supplierOrganizationId?.toString()) ===
          userOrgId
      );

  const visibleAgreements = fullVisibility
    ? allAgreements
    : allAgreements.filter(
        (a) =>
          (a.lenderOrganizationId?._id?.toString() || a.lenderOrganizationId?.toString()) ===
          userOrgId
      );

  const { primaryReservation, primaryAgreement } = pickPrimaryFulfillment(
    visibleReservations,
    visibleAgreements
  );

  // Build unified chronological audit events
  const events = [];

  events.push({
    timestamp: requestDoc.breakdownTimestamp,
    stage: 'breakdown',
    eventType: 'BREAKDOWN_REPORTED',
    summary: `Machine breakdown reported${requestDoc.machineName ? ` on ${requestDoc.machineName}` : ''}`,
    actorType: 'user',
  });

  for (const h of requestDoc.statusHistory || []) {
    events.push({
      timestamp: h.changedAt,
      stage: 'request_lifecycle',
      eventType: `REQUEST_STATUS_${String(h.toStatus || '').toUpperCase()}`,
      summary: h.note || `Request status changed to ${h.toStatus}`,
      fromState: h.fromStatus,
      toState: h.toStatus,
      actorType: 'user',
    });
  }

  if (fullVisibility && allMatches.length > 0) {
    const latestMatchAt = allMatches.reduce(
      (latest, m) => (new Date(m.generatedAt) > latest ? new Date(m.generatedAt) : latest),
      new Date(allMatches[0].generatedAt)
    );
    events.push({
      timestamp: latestMatchAt,
      stage: 'matching',
      eventType: 'MATCHING_COMPLETED',
      summary: `Generated ${allMatches.length} ranked candidate match(es)`,
      actorType: 'system',
    });
  }

  for (const resv of visibleReservations) {
    for (const h of resv.statusHistory || []) {
      events.push({
        timestamp: h.timestamp,
        stage: 'reservation',
        referenceCode: resv.reservationCode,
        eventType: h.eventType,
        summary: h.reason || `${resv.reservationCode}: ${h.eventType}`,
        fromState: h.previousStatus,
        toState: h.newStatus,
        actorType: h.actorType || 'user',
      });
    }
  }

  for (const ag of visibleAgreements) {
    for (const h of ag.statusHistory || []) {
      events.push({
        timestamp: h.timestamp,
        stage: 'lending',
        referenceCode: ag.agreementCode,
        eventType: h.eventType,
        summary: h.reason || `${ag.agreementCode}: ${h.eventType}`,
        fromState: h.previousState,
        toState: h.newState,
        actorType: h.actorType || 'user',
      });
    }
  }

  for (const attempt of requestDoc.productionRestoration?.attempts || []) {
    events.push({
      timestamp: attempt.restoredAt || attempt.recordedAt,
      stage: 'production_recovery',
      eventType:
        attempt.outcome === 'restored'
          ? 'PRODUCTION_RESTORED'
          : 'PRODUCTION_RESTORATION_FAILED',
      summary:
        attempt.outcome === 'restored'
          ? attempt.notes || 'Production restoration explicitly confirmed by requesting factory'
          : `Component did not restore machine: ${attempt.failureReason}`,
      actorType: 'user',
    });
  }

  events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const recoveryMetrics = computeRecoveryMetrics(requestDoc, visibleReservations, visibleAgreements, {
    includeFinancials: fullVisibility,
  });

  const pendingClarifications = (requestDoc.clarificationQuestions || []).filter(
    (q) => q.status === 'pending'
  ).length;
  const answeredClarifications = (requestDoc.clarificationQuestions || []).filter(
    (q) => q.status === 'answered'
  ).length;

  return {
    visibility: fullVisibility ? 'full' : 'participating_supplier_redacted',
    emergencyRequest: {
      _id: requestDoc._id,
      requestId: requestDoc.requestId,
      status: requestDoc.status,
      machineName: requestDoc.machineName,
      machineModel: requestDoc.machineModel,
      componentName: requestDoc.componentName,
      manufacturer: requestDoc.manufacturer,
      partNumber: requestDoc.partNumber,
      category: requestDoc.category,
      quantity: requestDoc.quantity,
      urgency: requestDoc.urgency,
      breakdownTimestamp: requestDoc.breakdownTimestamp,
      createdAt: requestDoc.createdAt,
      ...(fullVisibility
        ? {
            breakdownDescription: requestDoc.breakdownDescription,
            hourlyDowntimeCost: requestDoc.hourlyDowntimeCost,
            maximumDistanceKm: requestDoc.maximumDistanceKm,
          }
        : {}),
    },
    stages: {
      identification: {
        status: requestDoc.extractedRequirements ? 'completed' : 'pending',
        source: requestDoc.identificationSource,
        confidence: requestDoc.identificationConfidence,
        extractedAt: requestDoc.extractedRequirements?.extractedAt || null,
        missingInformation: requestDoc.missingInformation || [],
      },
      clarification: {
        status:
          pendingClarifications > 0
            ? 'pending_answers'
            : answeredClarifications > 0
              ? 'completed'
              : 'not_required',
        pendingCount: pendingClarifications,
        answeredCount: answeredClarifications,
      },
      humanConfirmation: {
        confirmed: Boolean(requestDoc.confirmedAt),
        confirmedAt: requestDoc.confirmedAt,
        confirmedBy: fullVisibility ? requestDoc.confirmedBy : undefined,
        confirmedRequirements: requestDoc.confirmedRequirements
          ? {
              componentName: requestDoc.confirmedRequirements.componentName,
              category: requestDoc.confirmedRequirements.category,
              manufacturer: requestDoc.confirmedRequirements.manufacturer,
              partNumber: requestDoc.confirmedRequirements.partNumber,
              quantity: requestDoc.confirmedRequirements.quantity,
            }
          : null,
      },
      matching: fullVisibility
        ? {
            status: allMatches.length > 0 ? 'completed' : 'not_run',
            totalCandidates: allMatches.length,
            exactMatches: allMatches.filter((m) => m.compatibilityClassification === 'exact').length,
            compatibleAlternatives: allMatches.filter(
              (m) => m.compatibilityClassification === 'compatible_alternative'
            ).length,
            unverifiedAlternatives: allMatches.filter(
              (m) => m.compatibilityClassification === 'unverified_alternative'
            ).length,
          }
        : { status: 'redacted_for_supplier' },
      supplierSelectionAndReservations: {
        totalAttempts: visibleReservations.length,
        failedOrCancelledAttempts: visibleReservations.filter((r) =>
          ['rejected', 'cancelled', 'expired'].includes(r.status)
        ).length,
        selectedSupplier: primaryReservation
          ? {
              organizationId:
                primaryReservation.supplierOrganizationId?._id ||
                primaryReservation.supplierOrganizationId,
              name: primaryReservation.supplierOrganizationId?.name || null,
              type: primaryReservation.supplierOrganizationId?.type || null,
              reservationCode: primaryReservation.reservationCode,
              reservationStatus: primaryReservation.status,
              inventoryHoldState: primaryReservation.inventoryHoldState,
              physicalStockConfirmed: Boolean(
                primaryReservation.physicalStockConfirmation?.confirmed
              ),
              physicalStockConfirmedAt:
                primaryReservation.physicalStockConfirmation?.confirmedAt || null,
              acceptedAt: primaryReservation.acceptedAt || null,
              fulfilledAt: primaryReservation.fulfilledAt || null,
            }
          : null,
        attempts: visibleReservations.map((r) => ({
          reservationId: r._id,
          reservationCode: r.reservationCode,
          supplierName: r.supplierOrganizationId?.name || null,
          status: r.status,
          inventoryHoldState: r.inventoryHoldState,
          requestedQuantity: r.requestedQuantity,
          reservedQuantity: r.reservedQuantity,
          physicalStockConfirmed: Boolean(r.physicalStockConfirmation?.confirmed),
          discrepancyReported: Boolean(r.physicalStockConfirmation?.discrepancyReported),
          rejectionReason: r.rejectionReason || null,
          cancellationReason: r.cancellationReason || null,
          createdAt: r.createdAt,
          acceptedAt: r.acceptedAt,
          expiredAt: r.expiredAt,
        })),
      },
      lendingAndDispatch: primaryAgreement
        ? {
            agreementId: primaryAgreement._id,
            agreementCode: primaryAgreement.agreementCode,
            status: primaryAgreement.status,
            lenderName: primaryAgreement.lenderOrganizationId?.name || null,
            borrowerAccepted: Boolean(primaryAgreement.borrowerAcceptance?.accepted),
            lenderAccepted: Boolean(primaryAgreement.lenderAcceptance?.accepted),
            dispatchedAt: primaryAgreement.dispatchInfo?.dispatchedAt || null,
            dispatchReference: primaryAgreement.dispatchInfo?.dispatchReference || '',
            receivedAt: primaryAgreement.dispatchInfo?.receivedAt || null,
            receivedQuantity: primaryAgreement.dispatchInfo?.receivedQuantity ?? null,
          }
        : null,
      // Explicitly separated from lending obligation completion!
      productionRecovery: {
        status: requestDoc.productionRestoration?.status || 'not_restored',
        humanConfirmed: Boolean(requestDoc.productionRestoration?.humanConfirmed),
        restoredAt: requestDoc.productionRestoration?.restoredAt || null,
        actualDowntimeHours: requestDoc.productionRestoration?.actualDowntimeHours ?? null,
        restorationNotes: requestDoc.productionRestoration?.restorationNotes || '',
        attemptCount: (requestDoc.productionRestoration?.attempts || []).length,
        attempts: requestDoc.productionRestoration?.attempts || [],
      },
      lendingObligation: primaryAgreement
        ? {
            agreementCode: primaryAgreement.agreementCode,
            status: primaryAgreement.status,
            isOverdue: Boolean(primaryAgreement.isOverdue),
            hasActiveDispute: Boolean(primaryAgreement.hasActiveDispute),
            replacementDeadline: primaryAgreement.replacementDeadline,
            replacementCommitmentStatus:
              primaryAgreement.replacementCommitment?.commitmentStatus || 'not_recorded',
            totalRequiredQuantity: primaryAgreement.quantity,
            totalReplacementAcceptedQuantity:
              primaryAgreement.totalReplacementAcceptedQuantity || 0,
            replacementDeliveriesCount: (primaryAgreement.replacementDeliveries || []).length,
            completedAt: primaryAgreement.completedAt || null,
            completedOnTime: primaryAgreement.completedOnTime ?? null,
          }
        : null,
    },
    recoveryMetrics,
    events,
  };
}

import { EmergencyRequest } from '../models/EmergencyRequest.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { MatchResult } from '../models/MatchResult.js';
import { Organization } from '../models/Organization.js';
import { ACTIVE_RESERVATION_STATUSES, Reservation } from '../models/Reservation.js';
import { AppError } from '../utils/AppError.js';
import { normalizeManufacturer } from './matching/componentNormalizer.js';
import { generateEmergencyRequestMatches } from './matching/matchingService.js';
import { CLASSIFICATION_RANK_PRIORITY } from './matching/rankingEngine.js';

const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;
const REQUEST_CODE_RE = /^ER-\d{8}-[A-F0-9]{6}$/i;

function getUserOrgIdString(user) {
  if (!user?.organizationId) return null;
  if (typeof user.organizationId === 'object' && user.organizationId._id) {
    return user.organizationId._id.toString();
  }
  return user.organizationId.toString();
}

async function resolveAuthorizedConfirmedRequest(user, idOrCode) {
  const filter = { isDeleted: false };
  if (OBJECT_ID_RE.test(idOrCode)) {
    filter._id = idOrCode;
  } else if (REQUEST_CODE_RE.test(idOrCode)) {
    filter.requestId = idOrCode.toUpperCase();
  } else {
    throw new AppError(`Invalid emergency request identifier: ${idOrCode}`, 400, 'INVALID_ID');
  }

  const reqDoc = await EmergencyRequest.findOne(filter);
  if (!reqDoc) {
    throw new AppError('Emergency request not found', 404, 'REQUEST_NOT_FOUND');
  }

  if (user.role !== 'admin') {
    const userOrgId = getUserOrgIdString(user);
    if (!userOrgId || userOrgId !== reqDoc.requesterOrganizationId.toString()) {
      throw new AppError(
        "You are not authorized to discover suppliers for another organization's emergency request",
        403,
        'FORBIDDEN'
      );
    }
  }

  if (
    reqDoc.status !== 'confirmed' ||
    !reqDoc.confirmedRequirements ||
    reqDoc.confirmedRequirements.eligibleForCompatibilityMatching !== true
  ) {
    throw new AppError(
      'Emergency request requirements must be confirmed before discovering suppliers',
      409,
      'REQUEST_NOT_CONFIRMED'
    );
  }

  return reqDoc;
}

/**
 * Discovers eligible suppliers for a confirmed emergency request by combining Phase 4
 * match results with live inventory quantities and physical confirmation states.
 */
export async function discoverEligibleSuppliers(user, idOrCode, query = {}) {
  const reqDoc = await resolveAuthorizedConfirmedRequest(user, idOrCode);
  const requiredQuantity = Number(reqDoc.confirmedRequirements?.quantity || reqDoc.quantity || 1);

  let latestMatches = await MatchResult.find({
    emergencyRequestId: reqDoc._id,
    isLatest: true,
    compatibilityClassification: { $ne: 'incompatible' },
  }).lean();

  const lastSnapshot = reqDoc.get('lastMatchSnapshot');
  if (latestMatches.length === 0 && !lastSnapshot) {
    const generated = await generateEmergencyRequestMatches(user, idOrCode, {
      radiusKm: query.maxDistanceKm,
    });
    latestMatches = [
      ...generated.matches.map((m) => (m.toObject ? m.toObject() : m)),
      ...generated.unverifiedAlternatives.map((m) => (m.toObject ? m.toObject() : m)),
    ];
  }

  if (latestMatches.length === 0) {
    return {
      emergencyRequestId: reqDoc._id,
      requestCode: reqDoc.requestId,
      requiredQuantity,
      suppliers: [],
      unverifiedSuppliers: [],
      pagination: {
        page: query.page || 1,
        limit: query.limit || 20,
        total: 0,
        totalPages: 1,
      },
    };
  }

  // Hydrate live InventoryItem, Organization verification, and active Reservation confirmation state
  const itemIds = [...new Set(latestMatches.map((m) => m.inventoryItemId.toString()))];
  const orgIds = [...new Set(latestMatches.map((m) => m.supplierOrganizationId.toString()))];

  const [liveItems, liveOrgs, activeReservations] = await Promise.all([
    InventoryItem.find({ _id: { $in: itemIds } })
      .select(
        '_id organizationId partName partNumber manufacturer category condition specifications quantity reservedQuantity unit price availability isDeleted isShareable updatedAt'
      )
      .lean(),
    Organization.find({ _id: { $in: orgIds } })
      .select('_id name type verificationStatus location address')
      .lean(),
    Reservation.find({
      emergencyRequestId: reqDoc._id,
      inventoryItemId: { $in: itemIds },
      status: { $in: ACTIVE_RESERVATION_STATUSES },
    })
      .select('_id reservationCode inventoryItemId status physicalStockConfirmation reservedQuantity requestedQuantity expiresAt')
      .lean(),
  ]);

  const itemMap = new Map(liveItems.map((i) => [i._id.toString(), i]));
  const orgMap = new Map(liveOrgs.map((o) => [o._id.toString(), o]));
  const resByItemMap = new Map(activeReservations.map((r) => [r.inventoryItemId.toString(), r]));

  const allEntries = [];

  for (const match of latestMatches) {
    const liveItem = itemMap.get(match.inventoryItemId.toString());
    const liveOrg = orgMap.get(match.supplierOrganizationId.toString());

    // Enforce live eligibility: verified org, active shareable item, sufficient live available stock
    if (!liveOrg || liveOrg.verificationStatus !== 'verified') continue;
    if (!liveItem || liveItem.isDeleted === true || liveItem.availability !== true || liveItem.isShareable === false) {
      continue;
    }

    const liveAvailableQuantity = Math.max(
      0,
      (liveItem.quantity || 0) - (liveItem.reservedQuantity || 0)
    );

    const activeReservation = resByItemMap.get(liveItem._id.toString()) || null;
    // Exclude items that can no longer satisfy full requested quantity (unless requester already holds an accepted reservation on it)
    const heldForThisRequest =
      activeReservation?.status === 'accepted' ? activeReservation.reservedQuantity || 0 : 0;

    if (liveAvailableQuantity + heldForThisRequest < requiredQuantity) {
      continue;
    }

    let physicalConfirmationStatus = 'unconfirmed';
    let confirmedAvailableQuantity = null;
    let confirmedAt = null;
    if (activeReservation?.physicalStockConfirmation?.confirmedAt) {
      physicalConfirmationStatus = activeReservation.physicalStockConfirmation.isAvailable
        ? 'physically_confirmed'
        : 'unavailable_reported';
      confirmedAvailableQuantity =
        activeReservation.physicalStockConfirmation.confirmedAvailableQuantity;
      confirmedAt = activeReservation.physicalStockConfirmation.confirmedAt;
    }

    const entry = {
      matchId: match.matchId,
      matchResultId: match._id,
      inventoryItemId: liveItem._id,
      supplierOrganizationId: liveOrg._id,
      organizationName: liveOrg.name,
      organizationType: liveOrg.type,
      industrialArea: match.supplierApproximateArea || '',
      location: {
        type: 'Point',
        coordinates: liveOrg.location?.coordinates || match.supplierLocation?.coordinates,
      },
      distanceKm: match.distanceKm,
      distanceType: match.distanceType || 'straight_line_haversine',
      deliveryEta: null,
      deliveryEtaStatus: 'unavailable',
      component: {
        partName: liveItem.partName,
        partNumber: liveItem.partNumber || '',
        manufacturer: liveItem.manufacturer || '',
        category: liveItem.category,
        condition: liveItem.condition,
        unit: liveItem.unit || 'pcs',
        price:
          typeof liveItem.price === 'number' && liveItem.price > 0 ? liveItem.price : null,
        specifications: liveItem.specifications || {},
      },
      availableShareableQuantity: liveAvailableQuantity,
      requiredQuantity,
      compatibilityClassification: match.compatibilityClassification,
      requiresEngineeringApproval: Boolean(match.requiresEngineeringApproval),
      matchScore: match.rankingScore,
      rankingInfo: {
        rankingScore: match.rankingScore,
        scoringFactors: match.scoringFactors || [],
        factorCoverage: match.factorCoverage || null,
        heuristicNotice:
          match.rankingHeuristicNotice ||
          'Ranking score is a heuristic score, not a statistical probability of compatibility.',
      },
      physicalConfirmationStatus,
      physicalConfirmation: {
        status: physicalConfirmationStatus,
        confirmedAvailableQuantity,
        confirmedAt,
      },
      activeReservation: activeReservation
        ? {
            reservationId: activeReservation._id,
            reservationCode: activeReservation.reservationCode,
            status: activeReservation.status,
            requestedQuantity: activeReservation.requestedQuantity,
            reservedQuantity: activeReservation.reservedQuantity,
            expiresAt: activeReservation.expiresAt,
          }
        : null,
      explanation: match.explanation,
      inventoryUpdatedAt: liveItem.updatedAt,
      snapshotVersion: match.snapshotVersion,
      snapshotGeneratedAt: match.generatedAt,
    };

    allEntries.push(entry);
  }

  // Apply discovery filters
  let filtered = allEntries;

  if (query.maxDistanceKm !== undefined) {
    filtered = filtered.filter((s) => s.distanceKm <= query.maxDistanceKm);
  }
  if (query.supplierType) {
    filtered = filtered.filter((s) => s.organizationType === query.supplierType);
  }
  if (query.minAvailableQuantity !== undefined) {
    filtered = filtered.filter(
      (s) => s.availableShareableQuantity >= query.minAvailableQuantity
    );
  }
  if (query.manufacturer) {
    const targetMfr = normalizeManufacturer(query.manufacturer).toLowerCase();
    filtered = filtered.filter(
      (s) => normalizeManufacturer(s.component.manufacturer).toLowerCase() === targetMfr
    );
  }
  if (query.compatibility) {
    filtered = filtered.filter((s) => s.compatibilityClassification === query.compatibility);
  }

  // Sort deterministically
  const sortBy = query.sortBy || 'matchScore';
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'distance') {
      cmp = a.distanceKm - b.distanceKm;
    } else if (sortBy === 'availableQuantity') {
      cmp = a.availableShareableQuantity - b.availableShareableQuantity;
    } else if (sortBy === 'compatibility') {
      cmp =
        (CLASSIFICATION_RANK_PRIORITY[a.compatibilityClassification] || 0) -
        (CLASSIFICATION_RANK_PRIORITY[b.compatibilityClassification] || 0);
    } else {
      cmp = a.matchScore - b.matchScore;
    }
    if (cmp !== 0) return cmp * sortOrder;
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    return String(a.inventoryItemId).localeCompare(String(b.inventoryItemId));
  });

  // Separate recommended suppliers from unverified suppliers unless explicitly filtered
  let primarySuppliers;
  let unverifiedSuppliers;
  if (query.compatibility) {
    primarySuppliers = filtered;
    unverifiedSuppliers = [];
  } else {
    primarySuppliers = filtered.filter(
      (s) =>
        s.compatibilityClassification === 'exact' ||
        s.compatibilityClassification === 'compatible_alternative'
    );
    unverifiedSuppliers = filtered.filter(
      (s) => s.compatibilityClassification === 'unverified_alternative'
    );
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const total = primarySuppliers.length;
  const skip = (page - 1) * limit;
  const paginatedSuppliers = primarySuppliers.slice(skip, skip + limit);

  return {
    emergencyRequestId: reqDoc._id,
    requestCode: reqDoc.requestId,
    requiredQuantity,
    suppliers: paginatedSuppliers,
    unverifiedSuppliers,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

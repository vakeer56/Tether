import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { EmergencyRequest } from '../../models/EmergencyRequest.js';
import { InventoryItem } from '../../models/InventoryItem.js';
import { MatchResult, generateMatchCode } from '../../models/MatchResult.js';
import { Organization } from '../../models/Organization.js';
import { AppError } from '../../utils/AppError.js';
import { evaluateTechnicalCompatibility } from './compatibilityEngine.js';
import { normalizeManufacturer } from './componentNormalizer.js';
import { calculateHaversineDistanceKm, extractApproximateArea } from './geoUtils.js';
import { rankCompatibleCandidates } from './rankingEngine.js';

const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;
const REQUEST_CODE_RE = /^ER-\d{8}-[A-F0-9]{6}$/i;
const MATCH_CODE_RE = /^MR-[A-F0-9]{8}$/i;

function getUserOrgIdString(user) {
  if (!user?.organizationId) return null;
  if (typeof user.organizationId === 'object' && user.organizationId._id) {
    return user.organizationId._id.toString();
  }
  return user.organizationId.toString();
}

async function findAuthorizedEmergencyRequest(user, idOrCode) {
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
        "You are not authorized to access matches for another organization's emergency request",
        403,
        'FORBIDDEN'
      );
    }
  }

  return reqDoc;
}

function assertConfirmedRequest(reqDoc) {
  if (
    reqDoc.status !== 'confirmed' ||
    !reqDoc.confirmedRequirements ||
    reqDoc.confirmedRequirements.eligibleForCompatibilityMatching !== true
  ) {
    throw new AppError(
      'Emergency request requirements must be explicitly confirmed by an authorized user before running compatibility matching',
      409,
      'REQUEST_NOT_CONFIRMED'
    );
  }
}

function computeConfirmedRequirementsHash(reqDoc) {
  const payload = {
    confirmedRequirements: reqDoc.confirmedRequirements || null,
    location: reqDoc.location?.coordinates || null,
    quantity: reqDoc.quantity,
    maximumDistanceKm: reqDoc.maximumDistanceKm,
  };
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

async function computeEligibleInventoryHash(requesterOrgId) {
  const verifiedOrgs = await Organization.find({
    _id: { $ne: requesterOrgId },
    verificationStatus: 'verified',
  })
    .select('_id')
    .sort({ _id: 1 })
    .lean();

  const orgIds = verifiedOrgs.map((o) => o._id);
  if (orgIds.length === 0) {
    return crypto.createHash('sha256').update('empty').digest('hex');
  }

  const items = await InventoryItem.find({
    organizationId: { $in: orgIds },
  })
    .select('_id organizationId quantity reservedQuantity availability price updatedAt')
    .sort({ _id: 1 })
    .lean();

  const fingerprint = items.map((i) => ({
    id: i._id.toString(),
    q: i.quantity,
    r: i.reservedQuantity || 0,
    a: i.availability,
    p: i.price ?? null,
    u: i.updatedAt ? new Date(i.updatedAt).getTime() : 0,
  }));

  return crypto.createHash('sha256').update(JSON.stringify(fingerprint)).digest('hex');
}

async function detectStaleness(reqDoc, latestSnapshotDocs) {
  if (!latestSnapshotDocs || latestSnapshotDocs.length === 0) {
    return { isStale: false, staleReasons: [] };
  }

  const sample = latestSnapshotDocs[0];
  const reasons = [];

  const currentReqHash = computeConfirmedRequirementsHash(reqDoc);
  if (sample.confirmedRequirementsHash && currentReqHash !== sample.confirmedRequirementsHash) {
    reasons.push('Confirmed emergency request requirements changed since matches were generated');
  }

  const currentInvHash = await computeEligibleInventoryHash(reqDoc.requesterOrganizationId);
  if (sample.eligibleInventoryHash && currentInvHash !== sample.eligibleInventoryHash) {
    reasons.push('Participating supplier inventory changed since matches were generated');
  }

  return {
    isStale: reasons.length > 0,
    staleReasons: reasons,
  };
}

function buildMatchCandidateSummary(item, org, distanceKm, evalResult, requiredQuantity) {
  const availableQuantity = Math.max(0, (item.quantity || 0) - (item.reservedQuantity || 0));
  const priceValue =
    typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0
      ? item.price
      : null;

  return {
    inventoryItemId: item._id,
    supplierOrganizationId: org._id,
    supplierName: org.name,
    supplierType: org.type,
    supplierVerificationStatus: org.verificationStatus,
    supplierLocation: org.location,
    supplierApproximateArea: extractApproximateArea(org.address),
    partName: item.partName,
    partNumber: item.partNumber || '',
    manufacturer: item.manufacturer || '',
    category: item.category,
    condition: item.condition,
    specifications: item.specifications || {},
    compatibilityClassification: evalResult.compatibilityClassification,
    isRecommended:
      evalResult.compatibilityClassification === 'exact' ||
      evalResult.compatibilityClassification === 'compatible_alternative',
    requiresEngineeringApproval: evalResult.requiresEngineeringApproval,
    engineeringApprovalNotice: evalResult.requiresEngineeringApproval
      ? 'Engineering verification is required before using or reserving an alternative or unverified part.'
      : 'Exact specification match; still confirm physical condition prior to dispatch.',
    technicalFitScore: evalResult.technicalFitScore,
    distanceKm,
    distanceType: 'straight_line_haversine',
    deliveryEta: null,
    deliveryEtaStatus: 'unavailable',
    availableQuantity,
    requiredQuantity,
    unit: item.unit || 'pcs',
    price: priceValue,
    stockConfirmationStatus: 'not_requested',
    matchedSpecifications: evalResult.matchedSpecifications,
    missingSpecifications: evalResult.missingSpecifications,
    conflictingSpecifications: evalResult.conflictingSpecifications,
    explanation: `${evalResult.explanation} Straight-line distance: ${distanceKm} km (road ETA unavailable). Available stock: ${availableQuantity} ${item.unit || 'pcs'} for ${requiredQuantity} required.`,
    itemFingerprint: {
      quantity: item.quantity,
      reservedQuantity: item.reservedQuantity || 0,
      availability: item.availability,
      price: priceValue,
      updatedAt: item.updatedAt,
    },
  };
}

/**
 * Generates and stores a versioned match snapshot for a confirmed EmergencyRequest.
 */
export async function generateEmergencyRequestMatches(user, idOrCode, options = {}) {
  const reqDoc = await findAuthorizedEmergencyRequest(user, idOrCode);
  assertConfirmedRequest(reqDoc);

  const confirmedReq = reqDoc.confirmedRequirements;
  const requiredQuantity = Number(confirmedReq.quantity || reqDoc.quantity || 1);
  const radiusKm = Number(options.radiusKm || reqDoc.maximumDistanceKm || 50);
  const requesterCoords = reqDoc.location?.coordinates;

  // 1. Discover verified participating organizations within max distance using MongoDB 2dsphere $geoNear
  const maxDistanceMeters = radiusKm * 1000;
  const runGeoNear = () =>
    Organization.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: requesterCoords },
          distanceField: 'distanceMeters',
          maxDistance: maxDistanceMeters,
          spherical: true,
          query: {
            _id: { $ne: reqDoc.requesterOrganizationId },
            verificationStatus: 'verified',
          },
        },
      },
    ]);

  let nearbyOrgs;
  try {
    nearbyOrgs = await runGeoNear();
  } catch (err) {
    if (err?.code === 291 || String(err?.message || '').includes('2dsphere')) {
      await Organization.createIndexes();
      nearbyOrgs = await runGeoNear();
    } else {
      throw err;
    }
  }

  const orgMap = new Map();
  for (const org of nearbyOrgs) {
    // Cross-check distance with tested Haversine helper (kilometers, straight-line)
    const haversineKm = calculateHaversineDistanceKm(requesterCoords, org.location.coordinates);
    if (haversineKm <= radiusKm) {
      orgMap.set(org._id.toString(), { ...org, distanceKm: haversineKm });
    }
  }

  // Count excluded organizations outside radius / unverified for transparent summary
  const allOtherOrgsCount = await Organization.countDocuments({
    _id: { $ne: reqDoc.requesterOrganizationId },
  });

  const eligibleOrgIds = [...orgMap.keys()].map((id) => new mongoose.Types.ObjectId(id));

  let candidateItems = [];
  if (eligibleOrgIds.length > 0) {
    candidateItems = await InventoryItem.find({
      organizationId: { $in: eligibleOrgIds },
    }).lean();
  }

  let excludedUnavailableCount = 0;
  let excludedInsufficientStockCount = 0;
  let incompatibleCount = 0;

  const eligibleCandidates = [];

  for (const item of candidateItems) {
    // Exclude deleted, unavailable, or non-shareable items
    if (item.isDeleted === true || item.availability !== true || item.isShareable === false) {
      excludedUnavailableCount += 1;
      continue;
    }

    // Exclude insufficient available quantity for full fulfilment (quantity - reservedQuantity)
    const availableQuantity = Math.max(0, (item.quantity || 0) - (item.reservedQuantity || 0));
    if (availableQuantity < requiredQuantity) {
      excludedInsufficientStockCount += 1;
      continue;
    }

    const org = orgMap.get(item.organizationId.toString());
    if (!org) continue;

    // Stage A: Technical Compatibility Filtering
    const evalResult = evaluateTechnicalCompatibility(confirmedReq, item);
    if (evalResult.compatibilityClassification === 'incompatible') {
      incompatibleCount += 1;
      continue;
    }

    eligibleCandidates.push(
      buildMatchCandidateSummary(item, org, org.distanceKm, evalResult, requiredQuantity)
    );
  }

  // Stage B: Weighted Ranking (recommended + unverified ranked separately or together, scored deterministically)
  const rankedAll = rankCompatibleCandidates(eligibleCandidates, {
    radiusKm,
    requiredQuantity,
    weights: options.weights,
  });

  const confirmedRequirementsHash = computeConfirmedRequirementsHash(reqDoc);
  const eligibleInventoryHash = await computeEligibleInventoryHash(reqDoc.requesterOrganizationId);

  const prevLatest = await MatchResult.findOne({
    emergencyRequestId: reqDoc._id,
    isLatest: true,
  })
    .select('snapshotVersion')
    .lean();

  const nextVersion = (prevLatest?.snapshotVersion || 0) + 1;
  const now = new Date();

  const summary = {
    snapshotVersion: nextVersion,
    radiusKm,
    requiredQuantity,
    totalNearbyVerifiedOrgs: orgMap.size,
    totalOtherOrganizations: allOtherOrgsCount,
    totalInventoryEvaluated: candidateItems.length,
    excludedUnavailableCount,
    excludedInsufficientStockCount,
    incompatibleCount,
    exactCount: rankedAll.filter((m) => m.compatibilityClassification === 'exact').length,
    compatibleAlternativeCount: rankedAll.filter(
      (m) => m.compatibilityClassification === 'compatible_alternative'
    ).length,
    unverifiedAlternativeCount: rankedAll.filter(
      (m) => m.compatibilityClassification === 'unverified_alternative'
    ).length,
    recommendedCount: rankedAll.filter((m) => m.isRecommended).length,
  };

  // Mark any prior snapshots as no longer latest
  await MatchResult.updateMany(
    { emergencyRequestId: reqDoc._id, isLatest: true },
    { $set: { isLatest: false } }
  );

  let persistedDocs = [];
  if (rankedAll.length > 0) {
    const docsToInsert = rankedAll.map((cand) => ({
      matchId: generateMatchCode(),
      emergencyRequestId: reqDoc._id,
      requestCode: reqDoc.requestId,
      requesterOrganizationId: reqDoc.requesterOrganizationId,
      inventoryItemId: cand.inventoryItemId,
      supplierOrganizationId: cand.supplierOrganizationId,
      supplierName: cand.supplierName,
      supplierType: cand.supplierType,
      supplierVerificationStatus: cand.supplierVerificationStatus,
      supplierLocation: cand.supplierLocation,
      supplierApproximateArea: cand.supplierApproximateArea,
      partName: cand.partName,
      partNumber: cand.partNumber,
      manufacturer: cand.manufacturer,
      category: cand.category,
      condition: cand.condition,
      specifications: cand.specifications,
      compatibilityClassification: cand.compatibilityClassification,
      isRecommended: cand.isRecommended,
      requiresEngineeringApproval: cand.requiresEngineeringApproval,
      engineeringApprovalNotice: cand.engineeringApprovalNotice,
      rankingScore: cand.rankingScore,
      scoringFactors: cand.scoringFactors,
      factorCoverage: cand.factorCoverage,
      distanceKm: cand.distanceKm,
      distanceType: cand.distanceType,
      deliveryEta: cand.deliveryEta,
      deliveryEtaStatus: cand.deliveryEtaStatus,
      availableQuantity: cand.availableQuantity,
      requiredQuantity: cand.requiredQuantity,
      unit: cand.unit,
      price: cand.price,
      priceAvailable: cand.priceAvailable,
      stockConfirmationStatus: cand.stockConfirmationStatus,
      matchedSpecifications: cand.matchedSpecifications,
      missingSpecifications: cand.missingSpecifications,
      conflictingSpecifications: cand.conflictingSpecifications,
      explanation: cand.explanation,
      snapshotVersion: nextVersion,
      isLatest: true,
      confirmedRequirementsHash,
      eligibleInventoryHash,
      itemFingerprint: cand.itemFingerprint,
      snapshotSummary: summary,
      generatedBy: user._id,
      generatedAt: now,
      isDemo: Boolean(reqDoc.isDemo),
    }));

    persistedDocs = await MatchResult.insertMany(docsToInsert);
  }

  // Persist snapshot metadata on EmergencyRequest for empty-result staleness & audit tracking
  reqDoc.set('lastMatchSnapshot', {
    snapshotVersion: nextVersion,
    generatedAt: now,
    radiusKm,
    confirmedRequirementsHash,
    eligibleInventoryHash,
    summary,
  });
  await reqDoc.save();

  const matches = persistedDocs.filter((d) => d.isRecommended);
  const unverifiedAlternatives = persistedDocs.filter(
    (d) => d.compatibilityClassification === 'unverified_alternative'
  );

  return {
    emergencyRequestId: reqDoc._id,
    requestCode: reqDoc.requestId,
    snapshotVersion: nextVersion,
    generatedAt: now,
    isStale: false,
    staleReasons: [],
    summary,
    matches,
    unverifiedAlternatives,
  };
}

function applyMatchFiltersAndSort(docs, query) {
  let filtered = [...docs];

  if (query.maxDistanceKm !== undefined) {
    filtered = filtered.filter((d) => d.distanceKm <= query.maxDistanceKm);
  }
  if (query.manufacturer) {
    const targetMfr = normalizeManufacturer(query.manufacturer).toLowerCase();
    filtered = filtered.filter(
      (d) => normalizeManufacturer(d.manufacturer).toLowerCase() === targetMfr
    );
  }
  if (query.condition) {
    filtered = filtered.filter((d) => d.condition === query.condition);
  }
  if (query.minPrice !== undefined) {
    filtered = filtered.filter((d) => d.priceAvailable && d.price >= query.minPrice);
  }
  if (query.maxPrice !== undefined) {
    filtered = filtered.filter((d) => d.priceAvailable && d.price <= query.maxPrice);
  }

  const sortBy = query.sortBy || 'rankingScore';
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'distanceKm') {
      cmp = a.distanceKm - b.distanceKm;
    } else if (sortBy === 'price') {
      const pA = a.priceAvailable ? a.price : Number.MAX_SAFE_INTEGER;
      const pB = b.priceAvailable ? b.price : Number.MAX_SAFE_INTEGER;
      cmp = pA - pB;
    } else if (sortBy === 'availableQuantity') {
      cmp = a.availableQuantity - b.availableQuantity;
    } else {
      cmp = a.rankingScore - b.rankingScore;
    }

    if (cmp !== 0) return cmp * sortOrder;
    // Deterministic tie-breakers
    if (b.rankingScore !== a.rankingScore) return b.rankingScore - a.rankingScore;
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    return String(a.inventoryItemId).localeCompare(String(b.inventoryItemId));
  });

  return filtered;
}

export async function listEmergencyRequestMatches(user, idOrCode, query = {}) {
  const reqDoc = await findAuthorizedEmergencyRequest(user, idOrCode);
  assertConfirmedRequest(reqDoc);

  // If no match run has ever been executed yet, automatically generate the initial snapshot
  // or return empty if a run already happened and yielded 0 matches.
  let latestDocs = await MatchResult.find({
    emergencyRequestId: reqDoc._id,
    isLatest: true,
  });

  const lastSnapshot = reqDoc.get('lastMatchSnapshot');
  if (latestDocs.length === 0 && !lastSnapshot) {
    const generated = await generateEmergencyRequestMatches(user, idOrCode, {
      radiusKm: query.maxDistanceKm,
    });
    latestDocs = [...generated.matches, ...generated.unverifiedAlternatives];
  }

  // Filter out any incompatible docs as a defensive safeguard
  const safeDocs = latestDocs.filter(
    (d) => d.compatibilityClassification !== 'incompatible'
  );

  // Stale detection against current confirmedRequirements & verified inventory
  let staleInfo = { isStale: false, staleReasons: [] };
  if (safeDocs.length > 0) {
    staleInfo = await detectStaleness(reqDoc, safeDocs);
  } else if (lastSnapshot) {
    const currentReqHash = computeConfirmedRequirementsHash(reqDoc);
    const currentInvHash = await computeEligibleInventoryHash(reqDoc.requesterOrganizationId);
    const reasons = [];
    if (currentReqHash !== lastSnapshot.confirmedRequirementsHash) {
      reasons.push('Confirmed emergency request requirements changed since matches were generated');
    }
    if (currentInvHash !== lastSnapshot.eligibleInventoryHash) {
      reasons.push('Participating supplier inventory changed since matches were generated');
    }
    staleInfo = { isStale: reasons.length > 0, staleReasons: reasons };
  }

  // Separate recommended (`exact` + `compatible_alternative`) from `unverified_alternative`
  // unless caller explicitly filtered by a specific `classification`.
  let primaryPool;
  let unverifiedPool;

  if (query.classification) {
    primaryPool = safeDocs.filter(
      (d) => d.compatibilityClassification === query.classification
    );
    unverifiedPool = [];
  } else {
    primaryPool = safeDocs.filter(
      (d) =>
        d.compatibilityClassification === 'exact' ||
        d.compatibilityClassification === 'compatible_alternative'
    );
    unverifiedPool = safeDocs.filter(
      (d) => d.compatibilityClassification === 'unverified_alternative'
    );
  }

  const filteredPrimary = applyMatchFiltersAndSort(primaryPool, query);
  const filteredUnverified = applyMatchFiltersAndSort(unverifiedPool, query);

  const page = query.page || 1;
  const limit = query.limit || 20;
  const total = filteredPrimary.length;
  const skip = (page - 1) * limit;
  const paginatedMatches = filteredPrimary.slice(skip, skip + limit);

  const snapshotMeta = safeDocs[0]?.snapshotSummary || lastSnapshot?.summary || {
    snapshotVersion: lastSnapshot?.snapshotVersion || 1,
    exactCount: 0,
    compatibleAlternativeCount: 0,
    unverifiedAlternativeCount: 0,
    recommendedCount: 0,
  };

  return {
    emergencyRequestId: reqDoc._id,
    requestCode: reqDoc.requestId,
    snapshotVersion: safeDocs[0]?.snapshotVersion || lastSnapshot?.snapshotVersion || 1,
    generatedAt: safeDocs[0]?.generatedAt || lastSnapshot?.generatedAt || null,
    isStale: staleInfo.isStale,
    staleReasons: staleInfo.staleReasons,
    summary: snapshotMeta,
    matches: paginatedMatches,
    unverifiedAlternatives: filteredUnverified,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getEmergencyRequestMatchById(user, idOrCode, matchIdOrCode) {
  const reqDoc = await findAuthorizedEmergencyRequest(user, idOrCode);
  assertConfirmedRequest(reqDoc);

  const filter = { emergencyRequestId: reqDoc._id };
  if (OBJECT_ID_RE.test(matchIdOrCode)) {
    filter._id = matchIdOrCode;
  } else if (MATCH_CODE_RE.test(matchIdOrCode)) {
    filter.matchId = matchIdOrCode.toUpperCase();
  } else {
    throw new AppError(`Invalid match identifier: ${matchIdOrCode}`, 400, 'INVALID_ID');
  }

  const matchDoc = await MatchResult.findOne(filter);
  if (!matchDoc) {
    throw new AppError('Match result not found', 404, 'MATCH_NOT_FOUND');
  }

  const staleInfo = await detectStaleness(reqDoc, [matchDoc]);

  return {
    match: matchDoc,
    isStale: staleInfo.isStale,
    staleReasons: staleInfo.staleReasons,
  };
}

export async function refreshEmergencyRequestMatches(user, idOrCode, options = {}) {
  return generateEmergencyRequestMatches(user, idOrCode, options);
}

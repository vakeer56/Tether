import mongoose from 'mongoose';
import { EmergencyRequest } from '../models/EmergencyRequest.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { ACTIVE_LENDING_STATUSES, LendingAgreement } from '../models/LendingAgreement.js';
import { Notification } from '../models/Notification.js';
import { ACTIVE_RESERVATION_STATUSES, Reservation } from '../models/Reservation.js';
import { AppError } from '../utils/AppError.js';
import { computeRecoveryMetrics } from './recoveryTrackingService.js';

function getUserOrgIdString(user) {
  if (!user?.organizationId) return null;
  if (typeof user.organizationId === 'object' && user.organizationId._id) {
    return user.organizationId._id.toString();
  }
  return user.organizationId.toString();
}

function resolveOrgScope(user, requestedOrgId) {
  const userOrgId = getUserOrgIdString(user);

  if (user.role === 'admin') {
    if (requestedOrgId) {
      if (!mongoose.Types.ObjectId.isValid(requestedOrgId)) {
        throw new AppError('Invalid organizationId filter', 400, 'INVALID_ID');
      }
      return new mongoose.Types.ObjectId(requestedOrgId);
    }
    return userOrgId ? new mongoose.Types.ObjectId(userOrgId) : null;
  }

  if (!userOrgId) {
    throw new AppError('User must belong to an organization to view dashboard metrics', 403, 'FORBIDDEN');
  }

  if (requestedOrgId && requestedOrgId !== userOrgId) {
    throw new AppError(
      "You are not authorized to view another organization's dashboard",
      403,
      'FORBIDDEN'
    );
  }

  return new mongoose.Types.ObjectId(userOrgId);
}

/**
 * Computes organization-scoped recovery metrics across restored emergency requests.
 * Clearly separates measured operational data from estimated savings.
 */
export async function getDashboardRecoveryMetrics(user, query = {}) {
  const orgId = resolveOrgScope(user, query.organizationId);
  const reqFilter = { isDeleted: false };
  if (orgId) {
    reqFilter.requesterOrganizationId = orgId;
  }

  const requests = await EmergencyRequest.find(reqFilter)
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();

  const requestIds = requests.map((r) => r._id);
  const [reservations, agreements] =
    requestIds.length > 0
      ? await Promise.all([
          Reservation.find({ emergencyRequestId: { $in: requestIds } }).lean(),
          LendingAgreement.find({ emergencyRequestId: { $in: requestIds } }).lean(),
        ])
      : [[], []];

  const resByReq = new Map();
  for (const r of reservations) {
    const key = r.emergencyRequestId.toString();
    if (!resByReq.has(key)) resByReq.set(key, []);
    resByReq.get(key).push(r);
  }

  const agByReq = new Map();
  for (const a of agreements) {
    const key = a.emergencyRequestId.toString();
    if (!agByReq.has(key)) agByReq.set(key, []);
    agByReq.get(key).push(a);
  }

  let measuredCount = 0;
  let totalActualDowntimeHours = 0;
  let totalIdMinutes = 0;
  let idSamples = 0;
  let totalSupplierRespMinutes = 0;
  let supplierRespSamples = 0;

  let baselineComparableCount = 0;
  let totalEstimatedDowntimeAvoidedHours = 0;
  let financialComparableCount = 0;
  let totalEstimatedGrossCostAvoidedInr = 0;

  const perRequest = [];

  for (const reqDoc of requests) {
    const key = reqDoc._id.toString();
    const metrics = computeRecoveryMetrics(
      reqDoc,
      resByReq.get(key) || [],
      agByReq.get(key) || [],
      { includeFinancials: true }
    );

    const m = metrics.measuredOperationalMetrics;
    const e = metrics.estimatedEconomicImpact;

    if (m.actualDowntimeHours !== null) {
      measuredCount += 1;
      totalActualDowntimeHours += m.actualDowntimeHours;
    }
    if (m.componentIdentificationMinutes !== null) {
      idSamples += 1;
      totalIdMinutes += m.componentIdentificationMinutes;
    }
    if (m.supplierResponseMinutes !== null) {
      supplierRespSamples += 1;
      totalSupplierRespMinutes += m.supplierResponseMinutes;
    }
    if (e.estimatedDowntimeAvoidedHours !== null) {
      baselineComparableCount += 1;
      totalEstimatedDowntimeAvoidedHours += e.estimatedDowntimeAvoidedHours;
    }
    if (e.estimatedGrossDowntimeCostAvoidedInr !== null) {
      financialComparableCount += 1;
      totalEstimatedGrossCostAvoidedInr += e.estimatedGrossDowntimeCostAvoidedInr;
    }

    if (reqDoc.productionRestoration?.status === 'restored') {
      perRequest.push({
        emergencyRequestId: reqDoc._id,
        requestId: reqDoc.requestId,
        machineName: reqDoc.machineName,
        componentName: reqDoc.componentName,
        restoredAt: reqDoc.productionRestoration.restoredAt,
        actualDowntimeHours: m.actualDowntimeHours,
        estimatedConventionalProcurementHours: e.estimatedConventionalProcurementHours,
        baselineSource: e.baselineSource,
        estimatedDowntimeAvoidedHours: e.estimatedDowntimeAvoidedHours,
        estimatedGrossDowntimeCostAvoidedInr: e.estimatedGrossDowntimeCostAvoidedInr,
        currency: 'INR',
      });
    }
  }

  return {
    scope: orgId ? { organizationId: orgId } : { platformWide: true },
    measuredOperationalSummary: {
      dataCategory: 'MEASURED_OPERATIONAL_DATA',
      totalRequestsEvaluated: requests.length,
      restoredRequestsCount: measuredCount,
      averageMeasuredRecoveryHours:
        measuredCount > 0 ? Number((totalActualDowntimeHours / measuredCount).toFixed(4)) : null,
      averageComponentIdentificationMinutes:
        idSamples > 0 ? Number((totalIdMinutes / idSamples).toFixed(2)) : null,
      averageSupplierResponseMinutes:
        supplierRespSamples > 0
          ? Number((totalSupplierRespMinutes / supplierRespSamples).toFixed(2))
          : null,
    },
    estimatedEconomicSummary: {
      dataCategory: 'ESTIMATED_ECONOMIC_IMPACT',
      currency: 'INR',
      disclaimer:
        'Estimated downtime avoided and gross INR cost avoided are calculated only from requests with explicit user-provided, historical, or labelled demo baselines and hourly downtime costs.',
      baselineComparableRequestsCount: baselineComparableCount,
      estimatedTotalDowntimeAvoidedHours:
        baselineComparableCount > 0
          ? Number(totalEstimatedDowntimeAvoidedHours.toFixed(4))
          : null,
      financialComparableRequestsCount: financialComparableCount,
      estimatedTotalGrossDowntimeCostAvoidedInr:
        financialComparableCount > 0
          ? Number(totalEstimatedGrossCostAvoidedInr.toFixed(2))
          : null,
    },
    restoredRequests: perRequest,
  };
}

/**
 * GET /api/dashboard/summary
 * Organization-scoped operational summary without double-counting.
 */
export async function getDashboardSummary(user, query = {}) {
  const orgId = resolveOrgScope(user, query.organizationId);

  const invMatch = orgId ? { organizationId: orgId } : {};
  const reqBase = orgId ? { requesterOrganizationId: orgId, isDeleted: false } : { isDeleted: false };
  const incomingResFilter = orgId ? { supplierOrganizationId: orgId } : {};
  const outgoingResFilter = orgId ? { requesterOrganizationId: orgId } : {};
  const lendingScopeFilter = orgId
    ? { $or: [{ lenderOrganizationId: orgId }, { borrowerOrganizationId: orgId }] }
    : {};
  const notifFilter = orgId ? { organizationId: orgId, read: false } : { read: false };

  const REPLACEMENT_PENDING_STATUSES = [
    'dispatched',
    'received',
    'replacement_pending',
    'replacement_dispatched',
    'replacement_received',
    'overdue',
  ];

  const [
    inventoryAgg,
    activeEmergencyRequests,
    restoredEmergencyRequests,
    pendingSupplierConfirmations,
    incomingReservations,
    outgoingReservations,
    activeLendingAgreements,
    pendingReplacements,
    overdueAgreements,
    completedAgreements,
    unreadNotifications,
    recoveryMetrics,
  ] = await Promise.all([
    InventoryItem.aggregate([
      { $match: invMatch },
      {
        $group: {
          _id: null,
          totalInventoryItems: { $sum: 1 },
          totalStockUnits: { $sum: '$quantity' },
          reservedInventoryUnits: { $sum: '$reservedQuantity' },
          availableInventoryUnits: {
            $sum: {
              $max: [0, { $subtract: ['$quantity', '$reservedQuantity'] }],
            },
          },
          availableCatalogItems: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$availability', true] },
                    { $gt: [{ $subtract: ['$quantity', '$reservedQuantity'] }, 0] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    EmergencyRequest.countDocuments({
      ...reqBase,
      status: { $ne: 'cancelled' },
      'productionRestoration.status': { $ne: 'restored' },
    }),
    EmergencyRequest.countDocuments({
      ...reqBase,
      'productionRestoration.status': 'restored',
    }),
    Reservation.countDocuments({
      ...incomingResFilter,
      status: 'pending',
      'physicalStockConfirmation.confirmed': { $ne: true },
    }),
    Reservation.countDocuments({
      ...incomingResFilter,
      status: { $in: ACTIVE_RESERVATION_STATUSES },
    }),
    Reservation.countDocuments({
      ...outgoingResFilter,
      status: { $in: ACTIVE_RESERVATION_STATUSES },
    }),
    LendingAgreement.countDocuments({
      ...lendingScopeFilter,
      status: { $in: ACTIVE_LENDING_STATUSES },
    }),
    LendingAgreement.countDocuments({
      ...lendingScopeFilter,
      status: { $in: REPLACEMENT_PENDING_STATUSES },
    }),
    LendingAgreement.countDocuments({
      ...lendingScopeFilter,
      $or: [{ isOverdue: true }, { status: 'overdue' }],
      status: { $nin: ['completed', 'cancelled'] },
    }),
    LendingAgreement.countDocuments({
      ...lendingScopeFilter,
      status: 'completed',
    }),
    Notification.countDocuments(notifFilter),
    getDashboardRecoveryMetrics(user, query),
  ]);

  const inv = inventoryAgg[0] || {
    totalInventoryItems: 0,
    totalStockUnits: 0,
    availableInventoryUnits: 0,
    reservedInventoryUnits: 0,
    availableCatalogItems: 0,
  };

  return {
    scope: orgId ? { organizationId: orgId } : { platformWide: true },
    inventory: {
      totalInventoryItems: inv.totalInventoryItems,
      availableCatalogItems: inv.availableCatalogItems,
      totalStockUnits: inv.totalStockUnits,
      availableInventoryUnits: inv.availableInventoryUnits,
      reservedInventoryUnits: inv.reservedInventoryUnits,
    },
    emergencyRequests: {
      activeEmergencyRequests,
      restoredEmergencyRequests,
    },
    reservations: {
      pendingSupplierConfirmations,
      incomingReservations,
      outgoingReservations,
    },
    lending: {
      activeLendingAgreements,
      pendingReplacements,
      overdueAgreements,
      completedAgreements,
    },
    notifications: {
      unreadNotifications,
    },
    recovery: {
      averageMeasuredRecoveryHours:
        recoveryMetrics.measuredOperationalSummary.averageMeasuredRecoveryHours,
      estimatedDowntimeAvoidedHours:
        recoveryMetrics.estimatedEconomicSummary.estimatedTotalDowntimeAvoidedHours,
      estimatedFinancialImpactInr:
        recoveryMetrics.estimatedEconomicSummary.estimatedTotalGrossDowntimeCostAvoidedInr,
      currency: 'INR',
    },
    generatedAt: new Date().toISOString(),
  };
}

/**
 * GET /api/dashboard/recent-activity
 * Organization-scoped chronological feed of recent operational events.
 */
export async function getDashboardRecentActivity(user, query = {}) {
  const orgId = resolveOrgScope(user, query.organizationId);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));

  const reqFilter = orgId ? { requesterOrganizationId: orgId, isDeleted: false } : { isDeleted: false };
  const resFilter = orgId
    ? { $or: [{ requesterOrganizationId: orgId }, { supplierOrganizationId: orgId }] }
    : {};
  const agFilter = orgId
    ? { $or: [{ lenderOrganizationId: orgId }, { borrowerOrganizationId: orgId }] }
    : {};
  const notifFilter = orgId ? { organizationId: orgId } : {};

  const [requests, reservations, agreements, notifications] = await Promise.all([
    EmergencyRequest.find(reqFilter)
      .select('requestId status componentName machineName productionRestoration.status updatedAt createdAt')
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean(),
    Reservation.find(resFilter)
      .select('reservationCode requestCode status requestedQuantity reservedQuantity updatedAt createdAt')
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean(),
    LendingAgreement.find(agFilter)
      .select('agreementCode componentName quantity status isOverdue updatedAt createdAt')
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean(),
    Notification.find(notifFilter)
      .select('title message type severity read agreementCode createdAt')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
  ]);

  const activities = [
    ...requests.map((r) => ({
      entityType: 'emergency_request',
      entityId: r._id,
      referenceCode: r.requestId,
      status: r.status,
      title: `Emergency request ${r.requestId} (${r.componentName || r.machineName || 'Component'})`,
      subtitle:
        r.productionRestoration?.status === 'restored'
          ? 'Production restored'
          : `Request status: ${r.status}`,
      timestamp: r.updatedAt || r.createdAt,
    })),
    ...reservations.map((r) => ({
      entityType: 'reservation',
      entityId: r._id,
      referenceCode: r.reservationCode,
      status: r.status,
      title: `Reservation ${r.reservationCode} for ${r.requestCode}`,
      subtitle: `Status: ${r.status} (qty: ${r.requestedQuantity})`,
      timestamp: r.updatedAt || r.createdAt,
    })),
    ...agreements.map((a) => ({
      entityType: 'lending_agreement',
      entityId: a._id,
      referenceCode: a.agreementCode,
      status: a.status,
      title: `Lending agreement ${a.agreementCode} (${a.componentName})`,
      subtitle: a.isOverdue ? `Status: ${a.status} (OVERDUE)` : `Status: ${a.status}`,
      timestamp: a.updatedAt || a.createdAt,
    })),
    ...notifications.map((n) => ({
      entityType: 'notification',
      entityId: n._id,
      referenceCode: n.agreementCode || null,
      status: n.read ? 'read' : 'unread',
      title: n.title,
      subtitle: n.message,
      severity: n.severity,
      timestamp: n.createdAt,
    })),
  ];

  activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return {
    scope: orgId ? { organizationId: orgId } : { platformWide: true },
    activities: activities.slice(0, limit),
  };
}

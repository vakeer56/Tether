import apiClient, { isDemoMode, unwrapData } from './client';
import { delayDemo, getDemoStore } from '../demo/demoAdapter';

export async function getDashboardSummary(params?: { organizationId?: string }) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const activeRequests = s.emergencyRequests.filter(
      (r) => r.status !== 'restored' && r.status !== 'cancelled'
    ).length;
    const pendingIdentification = s.emergencyRequests.filter(
      (r) => r.status === 'needs_clarification' || r.status === 'identifying'
    ).length;
    const openReservations = s.reservations.filter(
      (r) => r.status !== 'fulfilled' && r.status !== 'cancelled' && r.status !== 'rejected'
    ).length;
    const activeLending = s.lendingAgreements.filter(
      (l) => l.status !== 'completed' && l.status !== 'cancelled' && l.status !== 'rejected'
    ).length;
    const overdueLending = s.lendingAgreements.filter((l) => l.status === 'overdue').length;
    const verifiedOrgs = s.organizations.filter((o) => o.verificationStatus === 'verified').length;

    return delayDemo({
      activeEmergencyRequests: activeRequests,
      pendingIdentification,
      availableMatches: Object.values(s.matchesByRequest).reduce((a, b) => a + b.length, 0),
      openReservations,
      activeLendingAgreements: activeLending,
      overdueLendingAgreements: overdueLending,
      totalInventoryItems: s.inventory.length,
      lendableInventoryUnits: s.inventory.reduce((acc, i) => acc + (i.lendableQuantity || 0), 0),
      totalOrganizations: s.organizations.length,
      verifiedOrganizations: verifiedOrgs,
      pendingVerificationOrganizations: s.organizations.length - verifiedOrgs,
    });
  }

  const res = await apiClient.get('/api/dashboard/summary', { params });
  const raw = unwrapData<any>(res.data);
  const s = raw?.summary || raw || {};
  return {
    ...s,
    activeEmergencyRequests: s.emergencyRequests?.activeEmergencyRequests ?? s.activeEmergencyRequests ?? 0,
    restoredEmergencyRequests: s.emergencyRequests?.restoredEmergencyRequests ?? 0,
    openReservations:
      (s.reservations?.incomingReservations ?? 0) + (s.reservations?.outgoingReservations ?? 0),
    incomingReservations: s.reservations?.incomingReservations ?? 0,
    outgoingReservations: s.reservations?.outgoingReservations ?? 0,
    pendingSupplierConfirmations: s.reservations?.pendingSupplierConfirmations ?? 0,
    activeLendingAgreements: s.lending?.activeLendingAgreements ?? s.activeLendingAgreements ?? 0,
    pendingReplacements: s.lending?.pendingReplacements ?? 0,
    overdueLendingAgreements: s.lending?.overdueAgreements ?? s.overdueLendingAgreements ?? 0,
    completedLendingAgreements: s.lending?.completedAgreements ?? 0,
    totalInventoryItems: s.inventory?.totalInventoryItems ?? s.totalInventoryItems ?? 0,
    lendableInventoryUnits: s.inventory?.availableInventoryUnits ?? s.lendableInventoryUnits ?? 0,
    reservedInventoryUnits: s.inventory?.reservedInventoryUnits ?? 0,
    unreadNotifications: s.notifications?.unreadNotifications ?? 0,
    averageMeasuredRecoveryHours: s.recovery?.averageMeasuredRecoveryHours ?? null,
    estimatedDowntimeAvoidedHours: s.recovery?.estimatedDowntimeAvoidedHours ?? null,
    estimatedFinancialImpactInr: s.recovery?.estimatedFinancialImpactInr ?? null,
  };
}

export async function getRecentActivity(params?: { organizationId?: string; limit?: number }) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const events = [
      ...s.emergencyRequests.flatMap((r) =>
        (r.timeline || []).map((t: any) => ({
          id: `${r._id}-${t.id}`,
          category: 'emergency_request',
          title: t.event,
          description: t.detail,
          reference: r.requestNumber,
          link: `/emergency-requests/${r._id}`,
          timestamp: t.timestamp,
        }))
      ),
      ...s.reservations.flatMap((r) =>
        (r.history || []).map((h: any) => ({
          id: `${r._id}-${h.id}`,
          category: 'reservation',
          title: h.action,
          description: h.note,
          reference: r.reservationNumber,
          link: `/reservations/${r._id}`,
          timestamp: h.timestamp,
        }))
      ),
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const limit = params?.limit || 8;
    return delayDemo(events.slice(0, limit));
  }

  const res = await apiClient.get('/api/dashboard/recent-activity', { params });
  const raw = unwrapData<any>(res.data);
  const list = Array.isArray(raw) ? raw : raw?.activities || [];
  return list.map((ev: any, idx: number) => {
    const link =
      ev.link ||
      (ev.entityType === 'emergency_request' && ev.entityId
        ? `/emergency-requests/${ev.entityId}`
        : ev.entityType === 'reservation' && ev.entityId
          ? `/reservations/${ev.entityId}`
          : ev.entityType === 'lending_agreement' && ev.entityId
            ? `/lending-agreements/${ev.entityId}`
            : ev.entityType === 'notification'
              ? '/notifications'
              : null);
    return {
      ...ev,
      id: ev.id || `${ev.entityType || 'ev'}-${ev.entityId || idx}-${ev.timestamp || idx}`,
      category: ev.category || ev.entityType || 'activity',
      description: ev.description || ev.subtitle || '',
      reference: ev.reference || ev.referenceCode || '',
      link,
    };
  });
}

export async function getRecoveryMetrics(params?: { organizationId?: string }) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const restoredCount = s.emergencyRequests.filter((r) => r.status === 'restored').length;
    return delayDemo({
      restoredIncidents: restoredCount,
      totalIncidents: s.emergencyRequests.length,
      activeLendingRecoveries: s.lendingAgreements.filter((l) => l.status !== 'completed').length,
      replenishedLendingAgreements: s.lendingAgreements.filter((l) => l.status === 'completed').length,
    });
  }

  const res = await apiClient.get('/api/dashboard/recovery-metrics', { params });
  const raw = unwrapData<any>(res.data);
  const m = raw?.recoveryMetrics || raw || {};
  return {
    ...m,
    restoredIncidents: m.measuredOperationalSummary?.restoredRequestsCount ?? m.restoredIncidents ?? 0,
    totalIncidents: m.measuredOperationalSummary?.totalRequestsEvaluated ?? m.totalIncidents ?? 0,
    averageMeasuredRecoveryHours: m.measuredOperationalSummary?.averageMeasuredRecoveryHours ?? null,
    estimatedTotalDowntimeAvoidedHours:
      m.estimatedEconomicSummary?.estimatedTotalDowntimeAvoidedHours ?? null,
    estimatedTotalGrossDowntimeCostAvoidedInr:
      m.estimatedEconomicSummary?.estimatedTotalGrossDowntimeCostAvoidedInr ?? null,
  };
}

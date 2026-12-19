import apiClient, { isDemoMode, unwrapData } from './client';
import { delayDemo, getDemoStore } from '../demo/demoAdapter';

export function normalizeMatchCandidate(raw: any, index = 0) {
  if (!raw || typeof raw !== 'object') return raw;
  const comp = raw.component || {};
  const location = raw.supplierLocation || raw.location || null;
  const explanationText =
    typeof raw.explanation === 'string'
      ? raw.explanation
      : typeof raw.matchExplanation === 'string'
        ? raw.matchExplanation
        : raw.explanation?.summary || '';

  return {
    ...raw,
    _id: raw._id || raw.matchResultId,
    matchResultId: raw.matchResultId || raw._id,
    supplierOrganizationId: raw.supplierOrganizationId,
    supplierName: raw.supplierName || raw.organizationName || 'Partner Facility',
    supplierType: raw.supplierType || raw.organizationType || 'factory',
    verificationStatus: raw.supplierVerificationStatus || raw.verificationStatus || 'verified',
    componentName: raw.partName || comp.partName || raw.componentName || 'Component',
    partNumber: raw.partNumber || comp.partNumber || '',
    manufacturer: raw.manufacturer || comp.manufacturer || '',
    category: raw.category || comp.category || '',
    quantityAvailable:
      raw.availableShareableQuantity ?? raw.availableQuantity ?? raw.quantityAvailable ?? 0,
    compatibilityScore: raw.rankingScore ?? raw.matchScore ?? raw.compatibilityScore ?? 0,
    compatibilityClassification: raw.compatibilityClassification || 'exact',
    requiresEngineeringApproval: Boolean(raw.requiresEngineeringApproval),
    distanceKm: raw.distanceKm ?? null,
    address: raw.supplierApproximateArea || raw.industrialArea || raw.address || '',
    location,
    matchExplanation: explanationText,
    matchRank: raw.matchRank ?? index + 1,
    compatibleSpecs: raw.matchedSpecifications || raw.compatibleSpecs || [],
    missingSpecifications: raw.missingSpecifications || [],
    conflictingSpecifications: raw.conflictingSpecifications || [],
    price: raw.price ?? comp.price ?? null,
    physicalConfirmationStatus: raw.physicalConfirmationStatus || raw.stockConfirmationStatus || 'not_requested',
  };
}

function extractMatchList(raw: any) {
  if (Array.isArray(raw)) return raw.map((m, i) => normalizeMatchCandidate(m, i));
  const recommended = Array.isArray(raw?.matches) ? raw.matches : Array.isArray(raw?.items) ? raw.items : [];
  const unverified = Array.isArray(raw?.unverifiedAlternatives) ? raw.unverifiedAlternatives : [];
  return [...recommended, ...unverified].map((m, i) => normalizeMatchCandidate(m, i));
}

export async function generateMatches(requestId: string, body?: { radiusKm?: number }) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const existing = s.matchesByRequest[requestId] || s.matchesByRequest['er-8402'] || [];
    const cloned = existing.map((m, idx) => ({
      ...m,
      _id: `match-${requestId}-${idx + 1}`,
      emergencyRequestId: requestId,
    }));
    s.matchesByRequest[requestId] = cloned;
    return delayDemo(cloned, 550);
  }
  const res = await apiClient.post(`/api/emergency-requests/${requestId}/matches`, body || {});
  return extractMatchList(unwrapData<any>(res.data));
}

export async function refreshMatches(requestId: string, body?: { radiusKm?: number }) {
  if (isDemoMode()) {
    return generateMatches(requestId);
  }
  const res = await apiClient.post(`/api/emergency-requests/${requestId}/matches/refresh`, body || {});
  return extractMatchList(unwrapData<any>(res.data));
}

export async function listMatches(requestId: string, params?: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    let list = s.matchesByRequest[requestId] || [];
    if (params?.verifiedOnly) {
      list = list.filter((m) => m.verificationStatus === 'verified');
    }
    return delayDemo(list);
  }
  const backendParams: Record<string, any> = {};
  if (params?.maxDistanceKm) backendParams.maxDistanceKm = params.maxDistanceKm;
  if (params?.classification) backendParams.classification = params.classification;
  if (params?.sortBy) backendParams.sortBy = params.sortBy;
  const res = await apiClient.get(`/api/emergency-requests/${requestId}/matches`, { params: backendParams });
  let list = extractMatchList(unwrapData<any>(res.data));
  if (params?.verifiedOnly) {
    list = list.filter((m: any) => m.verificationStatus === 'verified');
  }
  return list;
}

export async function getMatchDetail(requestId: string, matchId: string) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const list = s.matchesByRequest[requestId] || [];
    const found = list.find((m) => m._id === matchId);
    if (!found) throw new Error('Match record not found.');
    return delayDemo(found);
  }
  const res = await apiClient.get(`/api/emergency-requests/${requestId}/matches/${matchId}`);
  const data = unwrapData<any>(res.data);
  return normalizeMatchCandidate(data?.match || data);
}

export async function listSuppliers(requestId: string, params?: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const matches = s.matchesByRequest[requestId] || [];
    return delayDemo(matches);
  }
  const res = await apiClient.get(`/api/emergency-requests/${requestId}/suppliers`, { params });
  const data = unwrapData<any>(res.data);
  const suppliers = Array.isArray(data) ? data : data?.suppliers || data?.items || [];
  return suppliers.map((s: any, i: number) => normalizeMatchCandidate(s, i));
}

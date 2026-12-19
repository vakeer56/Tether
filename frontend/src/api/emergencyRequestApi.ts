import apiClient, { isDemoMode, unwrapData } from './client';
import { delayDemo, getCurrentDemoUser, getDemoStore } from '../demo/demoAdapter';

export function normalizeEmergencyRequest(raw: any) {
  if (!raw || typeof raw !== 'object') return raw;
  const req = raw.request || raw;
  const extracted = req.extractedRequirements || null;
  const confirmed = req.confirmedRequirements || null;

  // Build normalized aiIdentification projection from real backend fields so AiIdentificationPanel renders real Gemini / RULE_BASED data
  const candidates = [];
  if (extracted) {
    candidates.push({
      componentName: extracted.componentName || req.componentName || 'Unidentified Component',
      partNumber: extracted.partNumber || req.partNumber || null,
      manufacturer: extracted.manufacturer || req.manufacturer || null,
      category: extracted.category || req.category || null,
      confidence: extracted.confidence ?? req.identificationConfidence ?? 0,
      extractedSpecs: extracted.specifications || req.specifications || {},
      evidence: extracted.evidence || [],
    });
    if (Array.isArray(extracted.alternativeCandidates)) {
      for (const alt of extracted.alternativeCandidates) {
        candidates.push({
          componentName: alt.componentName,
          partNumber: alt.partNumber || null,
          manufacturer: alt.manufacturer || null,
          category: alt.category || null,
          confidence: alt.confidence ?? 0,
          rationale: alt.rationale || '',
          extractedSpecs: {},
        });
      }
    }
  }

  const clarificationQuestions = Array.isArray(req.clarificationQuestions)
    ? req.clarificationQuestions.map((q: any) => ({
        ...q,
        id: q.questionId || q.id,
        questionId: q.questionId || q.id,
        answered: q.status === 'answered' || Boolean(q.answered),
      }))
    : [];

  const isRestored = req.productionRestoration?.status === 'restored';
  const displayStatus = isRestored ? 'restored' : req.status;

  return {
    ...req,
    requestNumber: req.requestId || req.requestNumber,
    requestId: req.requestId || req.requestNumber,
    machineryDetails:
      [req.machineName, req.machineModel].filter(Boolean).join(' · ') ||
      req.machineryDetails ||
      '',
    description: req.breakdownDescription || req.description || '',
    breakdownDescription: req.breakdownDescription || req.description || '',
    technicalSpecifications:
      confirmed?.specifications || req.specifications || req.technicalSpecifications || {},
    specifications:
      confirmed?.specifications || req.specifications || req.technicalSpecifications || {},
    status: displayStatus,
    rawStatus: req.status,
    aiIdentification:
      req.aiIdentification ||
      (extracted
        ? {
            status: req.status,
            source: req.identificationSource || extracted.identificationSource || 'RULE_BASED',
            providerStatus: extracted.providerStatus || 'ok',
            providerName: extracted.providerName || null,
            modelName: extracted.modelName || null,
            fallbackUsed:
              (req.identificationSource || extracted.identificationSource) === 'RULE_BASED',
            fallbackReason: extracted.fallbackReason || null,
            missingInformation: req.missingInformation || extracted.missingSpecifications || [],
            candidates,
            clarificationQuestions,
            safetyNotice: extracted.safetyNotice || '',
          }
        : null),
    images: Array.isArray(req.images)
      ? req.images.map((img: any) => ({
          ...img,
          id: img.imageId || img.id,
          imageId: img.imageId || img.id,
          filename: img.originalName || img.filename || 'attachment',
          url: img.url || (req._id && img.imageId ? `/api/emergency-requests/${req._id}/images/${img.imageId}` : ''),
        }))
      : [],
  };
}

export async function listEmergencyRequests(params?: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    let items = [...s.emergencyRequests];
    if (params?.status && params.status !== 'all') {
      items = items.filter((r) => r.status === params.status);
    }
    if (params?.urgency && params.urgency !== 'all') {
      items = items.filter((r) => r.urgency === params.urgency);
    }
    if (params?.search) {
      const q = String(params.search).toLowerCase();
      items = items.filter(
        (r) =>
          r.requestNumber?.toLowerCase().includes(q) ||
          r.componentName?.toLowerCase().includes(q) ||
          r.partNumber?.toLowerCase().includes(q) ||
          r.machineryDetails?.toLowerCase().includes(q)
      );
    }
    const page = Number(params?.page || 1);
    const limit = Number(params?.limit || 10);
    const start = (page - 1) * limit;
    return delayDemo({
      items: items.slice(start, start + limit),
      total: items.length,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(items.length / limit)),
    });
  }

  const backendParams: Record<string, any> = {};
  if (params?.page) backendParams.page = params.page;
  if (params?.limit) backendParams.limit = params.limit;
  if (params?.search) backendParams.search = params.search;
  if (params?.urgency && params.urgency !== 'all') backendParams.urgency = params.urgency;
  if (params?.category && params.category !== 'all') backendParams.category = params.category;
  if (params?.status && params.status !== 'all' && params.status !== 'restored') {
    backendParams.status = params.status;
  }

  const res = await apiClient.get('/api/emergency-requests', { params: backendParams });
  const raw = unwrapData<any>(res.data);
  if (Array.isArray(raw)) {
    const normalized = raw.map(normalizeEmergencyRequest);
    return { items: normalized, total: normalized.length, page: 1, limit: normalized.length || 10, totalPages: 1 };
  }
  const rawItems = raw?.requests || raw?.items || [];
  let items = rawItems.map(normalizeEmergencyRequest);
  if (params?.status === 'restored') {
    items = items.filter((r: any) => r.productionRestoration?.status === 'restored');
  }
  const pagination = raw?.pagination || {};
  return {
    items,
    total: pagination.total ?? raw?.total ?? items.length,
    page: pagination.page ?? raw?.page ?? 1,
    limit: pagination.limit ?? raw?.limit ?? 10,
    totalPages: pagination.totalPages ?? raw?.totalPages ?? 1,
  };
}

export async function createEmergencyRequest(
  payload: Record<string, any> | FormData,
  onUploadProgress?: (pct: number) => void
) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const user = getCurrentDemoUser();
    const isForm = payload instanceof FormData;
    const obj: Record<string, any> = {};
    const uploadedImages: any[] = [];

    if (isForm) {
      payload.forEach((val, key) => {
        if ((key === 'images' || key === 'imageFiles') && val instanceof File) {
          uploadedImages.push({
            id: `img-${Date.now()}-${uploadedImages.length}`,
            url: URL.createObjectURL(val),
            filename: val.name,
            purpose: 'component',
          });
        } else if ((key === 'specifications' || key === 'technicalSpecifications') && typeof val === 'string') {
          try {
            obj.technicalSpecifications = JSON.parse(val);
          } catch {
            obj.technicalSpecifications = {};
          }
        } else {
          obj[key] = val;
        }
      });
    } else {
      Object.assign(obj, payload);
    }

    if (onUploadProgress) onUploadProgress(100);

    const idNum = 8405 + s.emergencyRequests.length;
    const created = {
      _id: `er-${idNum}`,
      requestNumber: `ER-2026-${idNum}`,
      organizationId: user.organizationId,
      organizationName: user.organization?.name || 'Demo Facility',
      organizationLocation: user.organization?.location,
      componentName: obj.componentName || obj.breakdownDescription?.slice(0, 48) || 'Industrial Component',
      partNumber: obj.partNumber || 'PENDING-ID',
      category: obj.category || 'Other',
      machineryDetails: obj.machineName || obj.machineryDetails || 'Production Line Equipment',
      description: obj.breakdownDescription || obj.description || '',
      urgency: obj.urgency || 'high',
      quantity: Number(obj.quantity || 1),
      status: 'submitted',
      technicalSpecifications: obj.technicalSpecifications || {},
      images: uploadedImages,
      timeline: [
        {
          id: `tl-${Date.now()}`,
          event: 'Emergency Request Created',
          detail: 'Submitted in Demonstration Mode.',
          actor: user.name,
          timestamp: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    s.emergencyRequests.unshift(created);
    return delayDemo(created, 380);
  }

  const isForm = payload instanceof FormData;
  const res = await apiClient.post('/api/emergency-requests', payload, {
    headers: isForm ? { 'Content-Type': 'multipart/form-data' } : undefined,
    onUploadProgress: (evt) => {
      if (onUploadProgress && evt.total) {
        onUploadProgress(Math.round((evt.loaded * 100) / evt.total));
      }
    },
  });
  return normalizeEmergencyRequest(unwrapData<any>(res.data));
}

export async function getEmergencyRequest(id: string) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const found = s.emergencyRequests.find((r) => r._id === id || r.id === id);
    if (!found) throw new Error('Emergency request not found in demonstration store.');
    return delayDemo({ ...found });
  }
  const res = await apiClient.get(`/api/emergency-requests/${id}`);
  return normalizeEmergencyRequest(unwrapData<any>(res.data));
}

export async function identifyEmergencyRequest(id: string) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const req = s.emergencyRequests.find((r) => r._id === id);
    if (!req) throw new Error('Request not found.');
    const existing = req.aiIdentification;
    req.aiIdentification = existing || {
      status: 'needs_clarification',
      source: 'RULE_BASED',
      fallbackUsed: true,
      candidates: [
        {
          componentName: req.componentName || 'Precision Bearing Cartridge',
          partNumber: req.partNumber !== 'PENDING-ID' ? req.partNumber : '6205-2RS1',
          category: req.category || 'Bearing',
          confidence: 0.89,
          extractedSpecs: req.technicalSpecifications || { innerDiameter: '25 mm' },
        },
      ],
      clarificationQuestions: [
        {
          id: 'q-demo-1',
          questionId: 'q-demo-1',
          field: 'specifications.sealType',
          question: 'Confirm seal type (2RS1 rubber contact seals vs 2Z metal shields).',
          answered: false,
          answer: '',
        },
      ],
    };
    req.status = 'needs_clarification';
    return delayDemo({ ...req }, 1250);
  }

  const res = await apiClient.post(`/api/emergency-requests/${id}/identify`, {});
  return normalizeEmergencyRequest(unwrapData<any>(res.data));
}

export async function clarifyEmergencyRequest(id: string, payload: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const req = s.emergencyRequests.find((r) => r._id === id);
    if (!req) throw new Error('Request not found.');
    const answersList = Array.isArray(payload.answers) ? payload.answers : [];
    const answersMap: Record<string, string> = {};
    for (const a of answersList) {
      if (a.questionId) answersMap[a.questionId] = a.answer;
    }
    if (req.aiIdentification?.clarificationQuestions) {
      req.aiIdentification.clarificationQuestions = req.aiIdentification.clarificationQuestions.map(
        (q: any) => ({
          ...q,
          answered: true,
          answer: answersMap[q.id] || q.answer || 'Confirmed by plant engineer',
        })
      );
      req.aiIdentification.status = 'identified';
    }
    return delayDemo({ ...req }, 350);
  }

  // Convert Record<questionId, string> to backend array format [{ questionId, field, answer }] if needed
  let body = payload;
  if (payload?.answers && !Array.isArray(payload.answers) && typeof payload.answers === 'object') {
    const entries = Object.entries(payload.answers)
      .filter(([, ans]) => String(ans || '').trim().length > 0)
      .map(([questionId, ans]) => ({
        questionId,
        answer: String(ans).trim(),
      }));
    body = { answers: entries };
  }

  const res = await apiClient.post(`/api/emergency-requests/${id}/clarify`, body);
  return normalizeEmergencyRequest(unwrapData<any>(res.data));
}

export async function confirmEmergencyRequest(id: string, payload?: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const req = s.emergencyRequests.find((r) => r._id === id);
    if (!req) throw new Error('Request not found.');
    req.status = 'confirmed';
    req.confirmedSpecs = {
      ...(req.technicalSpecifications || {}),
      ...(payload || {}),
      componentName: payload?.componentName || req.componentName,
      partNumber: payload?.partNumber || req.partNumber,
    };
    return delayDemo({ ...req }, 300);
  }

  const backendBody: Record<string, any> = {};
  if (payload?.componentName) backendBody.componentName = payload.componentName;
  if (payload?.category) backendBody.category = payload.category;
  if (payload?.manufacturer !== undefined) backendBody.manufacturer = payload.manufacturer || null;
  if (payload?.partNumber !== undefined) backendBody.partNumber = payload.partNumber || null;
  if (payload?.quantity !== undefined) backendBody.quantity = Number(payload.quantity);
  if (payload?.specifications || payload?.technicalSpecifications) {
    backendBody.specifications = payload.specifications || payload.technicalSpecifications;
  }
  if (payload?.notes) backendBody.notes = payload.notes;

  const res = await apiClient.post(`/api/emergency-requests/${id}/confirm`, backendBody);
  return normalizeEmergencyRequest(unwrapData<any>(res.data));
}

export async function cancelEmergencyRequest(id: string, payload?: { reason?: string }) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const req = s.emergencyRequests.find((r) => r._id === id);
    if (!req) throw new Error('Request not found.');
    req.status = 'cancelled';
    return delayDemo({ ...req }, 250);
  }

  const res = await apiClient.post(`/api/emergency-requests/${id}/cancel`, payload || {});
  return normalizeEmergencyRequest(unwrapData<any>(res.data));
}

export async function getEmergencyRequestTimeline(id: string) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const req = s.emergencyRequests.find((r) => r._id === id);
    const events = (req?.timeline || []).map((t: any) => ({
      stage: 'demo',
      eventType: t.event,
      summary: t.detail,
      actorType: 'user',
      timestamp: t.timestamp,
    }));
    return delayDemo({
      visibility: 'full',
      stages: {
        identification: { status: req?.aiIdentification ? 'completed' : 'pending', source: 'RULE_BASED' },
        clarification: { status: 'completed', pendingCount: 0, answeredCount: 1 },
        humanConfirmation: { confirmed: req?.status === 'confirmed' || req?.status === 'restored' },
        matching: { status: 'completed', totalCandidates: 2, exactMatches: 1 },
        supplierSelectionAndReservations: { totalAttempts: 1, failedOrCancelledAttempts: 0, selectedSupplier: null, attempts: [] },
        lendingAndDispatch: null,
        productionRecovery: { status: req?.status === 'restored' ? 'restored' : 'not_restored', humanConfirmed: req?.status === 'restored' },
        lendingObligation: null,
      },
      recoveryMetrics: {
        measuredOperationalMetrics: { actualDowntimeHours: null, elapsedDowntimeHours: 1.5 },
        estimatedEconomicImpact: { currency: 'INR', comparisonStatus: 'unavailable' },
      },
      events,
    });
  }
  const res = await apiClient.get(`/api/emergency-requests/${id}/timeline`);
  const data = unwrapData<any>(res.data);
  return data?.timeline || data;
}

export interface RestoreProductionPayload {
  humanConfirmation?: boolean;
  outcome?: 'restored' | 'failed_to_restore';
  restoredAt?: string;
  restorationNotes?: string;
  notes?: string;
  failureReason?: string;
  baselineRecoveryHours?: number | null;
  baselineSource?: 'user_provided' | 'historical_average' | 'synthetic_demo_baseline' | null;
  baselineNotes?: string;
}

export async function restoreProduction(id: string, payload?: RestoreProductionPayload) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const req = s.emergencyRequests.find((r) => r._id === id);
    if (!req) throw new Error('Request not found.');
    if ((payload?.outcome || 'restored') === 'restored') {
      req.status = 'restored';
    }
    return delayDemo({ productionRestoration: { status: payload?.outcome || 'restored' }, recoveryMetrics: null }, 300);
  }

  const backendBody: Record<string, any> = {
    humanConfirmation: true,
    outcome: payload?.outcome || 'restored',
    restorationNotes: payload?.restorationNotes ?? payload?.notes ?? '',
  };
  if (payload?.restoredAt) backendBody.restoredAt = payload.restoredAt;
  if (payload?.outcome === 'failed_to_restore' && payload?.failureReason) {
    backendBody.failureReason = payload.failureReason;
  }
  if (payload?.baselineRecoveryHours !== undefined && payload?.baselineRecoveryHours !== null) {
    backendBody.baselineRecoveryHours = Number(payload.baselineRecoveryHours);
    backendBody.baselineSource = payload.baselineSource || 'user_provided';
    if (payload.baselineNotes) backendBody.baselineNotes = payload.baselineNotes;
  }

  const res = await apiClient.post(`/api/emergency-requests/${id}/restore-production`, backendBody);
  return unwrapData<any>(res.data);
}

/**
 * Preserves authenticated image loading for protected backend image endpoints.
 */
export async function fetchRequestImageBlobUrl(imageUrl: string): Promise<string> {
  if (!imageUrl) return '';
  if (imageUrl.startsWith('blob:') || imageUrl.startsWith('/src/assets/')) {
    return imageUrl;
  }
  if (isDemoMode()) {
    return imageUrl;
  }
  const res = await apiClient.get(imageUrl, { responseType: 'blob' });
  return URL.createObjectURL(res.data);
}

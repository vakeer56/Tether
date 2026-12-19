import apiClient, { isDemoMode, unwrapData } from './client';
import { delayDemo, getCurrentDemoUser, getDemoStore } from '../demo/demoAdapter';

function normalizeOrganization(raw: any) {
  if (!raw || typeof raw !== 'object') return raw;
  const org = raw.organization || raw;
  const contact = org.contact || {};
  return {
    ...org,
    organizationType: org.type || org.organizationType,
    contactPerson: contact.contactPerson ?? org.contactPerson ?? '',
    contactEmail: contact.email ?? org.contactEmail ?? '',
    contactPhone: contact.phone ?? org.contactPhone ?? '',
    contact: {
      phone: contact.phone ?? org.contactPhone ?? '',
      email: contact.email ?? org.contactEmail ?? '',
      contactPerson: contact.contactPerson ?? org.contactPerson ?? '',
    },
  };
}

function toBackendOrgPayload(payload: Record<string, any>) {
  const out: Record<string, any> = {};
  if (payload.name !== undefined) out.name = payload.name;
  const orgType = payload.type ?? payload.organizationType;
  if (orgType !== undefined) {
    out.type =
      orgType === 'supplier' || orgType === 'distributor' ? 'dealer' : orgType;
  }
  if (payload.address !== undefined) out.address = payload.address;
  if (payload.location !== undefined) out.location = payload.location;
  if (payload.verificationStatus !== undefined) out.verificationStatus = payload.verificationStatus;

  const phone = payload.contact?.phone ?? payload.contactPhone;
  const email = payload.contact?.email ?? payload.contactEmail;
  const contactPerson = payload.contact?.contactPerson ?? payload.contactPerson;
  if (phone !== undefined || email !== undefined || contactPerson !== undefined) {
    out.contact = {};
    if (phone !== undefined) out.contact.phone = phone;
    if (email !== undefined) out.contact.email = email;
    if (contactPerson !== undefined) out.contact.contactPerson = contactPerson;
  }
  return out;
}

export async function listOrganizations(params?: Record<string, any>) {
  if (isDemoMode()) {
    let list = [...getDemoStore().organizations];
    if (params?.type && params.type !== 'all') {
      list = list.filter((o) => (o.type || o.organizationType) === params.type);
    }
    if (params?.verificationStatus && params.verificationStatus !== 'all') {
      list = list.filter((o) => o.verificationStatus === params.verificationStatus);
    }
    if (params?.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter(
        (o) => o.name?.toLowerCase().includes(q) || o.address?.toLowerCase().includes(q)
      );
    }
    return delayDemo(list);
  }
  const backendParams: Record<string, any> = {};
  if (params?.type && params.type !== 'all') backendParams.type = params.type;
  if (params?.verificationStatus && params.verificationStatus !== 'all') {
    backendParams.verificationStatus = params.verificationStatus;
  }
  const res = await apiClient.get('/api/organizations', { params: backendParams });
  const data = unwrapData<any>(res.data);
  const rawList = Array.isArray(data) ? data : data?.organizations || data?.items || [];
  let normalized = rawList.map(normalizeOrganization);
  if (params?.search) {
    const q = String(params.search).toLowerCase();
    normalized = normalized.filter(
      (o: any) =>
        o.name?.toLowerCase().includes(q) ||
        o.address?.toLowerCase().includes(q) ||
        o.contactEmail?.toLowerCase().includes(q)
    );
  }
  return normalized;
}

export async function createOrganization(payload: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const created = {
      _id: `org-${Date.now()}`,
      ...payload,
      verificationStatus: 'pending',
      createdAt: new Date().toISOString(),
    };
    s.organizations.unshift(created);
    const user = getCurrentDemoUser();
    user.organizationId = created._id;
    user.organization = created;
    return delayDemo(created, 320);
  }
  const res = await apiClient.post('/api/organizations', toBackendOrgPayload(payload));
  return normalizeOrganization(unwrapData<any>(res.data));
}

export async function getOrganization(id: string) {
  if (isDemoMode()) {
    const found = getDemoStore().organizations.find((o) => o._id === id);
    if (!found) throw new Error('Organization not found.');
    return delayDemo({ ...found });
  }
  const res = await apiClient.get(`/api/organizations/${id}`);
  return normalizeOrganization(unwrapData<any>(res.data));
}

export async function updateOrganization(id: string, payload: Record<string, any>) {
  if (isDemoMode()) {
    const s = getDemoStore();
    const idx = s.organizations.findIndex((o) => o._id === id);
    if (idx === -1) throw new Error('Organization not found.');
    const updated = { ...s.organizations[idx], ...payload };
    s.organizations[idx] = updated;
    Object.values(s.users).forEach((u) => {
      if (u.organizationId === id) {
        u.organization = updated;
      }
    });
    return delayDemo(updated, 280);
  }
  const res = await apiClient.patch(`/api/organizations/${id}`, toBackendOrgPayload(payload));
  return normalizeOrganization(unwrapData<any>(res.data));
}

export async function getOrganizationReliability(id: string) {
  if (isDemoMode()) {
    return delayDemo({
      organizationId: id,
      totalAgreements: 3,
      completedAgreements: 3,
      onTimeReplacementPercentage: 100,
      hasSufficientHistory: true,
    });
  }
  const res = await apiClient.get(`/api/organizations/${id}/reliability`);
  const data = unwrapData<any>(res.data);
  return data?.reliability || data;
}

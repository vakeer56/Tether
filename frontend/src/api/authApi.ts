import apiClient, {
  isDemoMode,
  setAuthToken,
  unwrapData,
} from './client';
import { delayDemo, getCurrentDemoUser } from '../demo/demoAdapter';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  organizationId?: string;
}

export function normalizeAuthUser(rawUser: any) {
  if (!rawUser || typeof rawUser !== 'object') return rawUser;
  const populatedOrg =
    rawUser.organizationId && typeof rawUser.organizationId === 'object'
      ? rawUser.organizationId
      : rawUser.organization && typeof rawUser.organization === 'object'
        ? rawUser.organization
        : null;
  const orgId = populatedOrg?._id || populatedOrg?.id || (typeof rawUser.organizationId === 'string' ? rawUser.organizationId : null);
  return {
    ...rawUser,
    organizationId: orgId,
    organization: populatedOrg,
  };
}

export async function login(payload: LoginPayload) {
  const res = await apiClient.post('/api/auth/login', payload);
  const data = unwrapData<any>(res.data);
  const token = data?.token || data?.accessToken || res.data?.token;
  if (token) {
    setAuthToken(token);
  }
  return {
    ...data,
    user: data?.user ? normalizeAuthUser(data.user) : data?.user,
  };
}

export async function register(payload: RegisterPayload) {
  const body: Record<string, any> = {
    name: payload.name,
    email: payload.email,
    password: payload.password,
  };
  if (payload.organizationId && payload.organizationId.trim()) {
    body.organizationId = payload.organizationId.trim();
  }
  const res = await apiClient.post('/api/auth/register', body);
  const data = unwrapData<any>(res.data);
  const token = data?.token || data?.accessToken || res.data?.token;
  if (token) {
    setAuthToken(token);
  }
  return {
    ...data,
    user: data?.user ? normalizeAuthUser(data.user) : data?.user,
  };
}

export async function getMe() {
  if (isDemoMode()) {
    return delayDemo(getCurrentDemoUser(), 120);
  }
  const res = await apiClient.get('/api/auth/me');
  const data = unwrapData<any>(res.data);
  return normalizeAuthUser(data?.user || data);
}

export async function getHealthReadiness() {
  if (isDemoMode()) {
    return delayDemo(
      {
        status: 'demo_mode',
        checkedAt: new Date().toISOString(),
        backend: { status: 'demonstration', detail: 'Previewing via local Demonstration Adapter' },
        database: { status: 'not_connected', detail: 'MongoDB not queried in Demonstration Mode' },
        aiService: { status: 'demonstration', detail: 'Sample vision fixtures active (no live FastAPI call)' },
        fallbackMode: 'Demonstration Fixture Adapter',
      },
      260
    );
  }
  // Backend returns 503 with full JSON readiness payload when MongoDB is disconnected
  const res = await apiClient.get('/health/readiness', {
    validateStatus: (status) => status === 200 || status === 503,
  });
  const raw = unwrapData<any>(res.data);
  const deps = raw?.dependencies || {};
  const mongo = deps.mongodb || raw?.database || {};
  const ai = deps.aiService || raw?.aiService || {};
  const workers = deps.workers || {};

  return {
    ...raw,
    checkedAt: raw?.timestamp || raw?.checkedAt || new Date().toISOString(),
    backend: {
      status: raw?.status || 'healthy',
      detail: `Express API (${raw?.service || 'tether-backend'}) responding`,
    },
    database: {
      status: mongo.status || mongo.state || 'unknown',
      detail: mongo.state ? `MongoDB state: ${mongo.state}` : 'MongoDB connection status',
    },
    aiService: {
      status: ai.status || 'unknown',
      provider: ai.provider || null,
      model: ai.model || null,
      geminiApiKeyConfigured: Boolean(ai.geminiApiKeyConfigured),
      fallbackActive: Boolean(ai.fallbackActive),
      detail: ai.model
        ? `${ai.provider || 'AI'} · ${ai.model} (key ${ai.geminiApiKeyConfigured ? 'configured' : 'missing'})`
        : ai.fallbackActive
          ? 'FastAPI unavailable — deterministic RULE_BASED fallback active'
          : 'FastAPI AI microservice',
    },
    workers,
    fallbackMode: ai.fallbackActive
      ? 'Deterministic RULE_BASED extraction active'
      : 'Live AI Provider (Gemini) active',
  };
}

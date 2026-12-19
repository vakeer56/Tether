import axios, { AxiosError } from 'axios';

export const TOKEN_STORAGE_KEY = 'tether_token';
const LEGACY_TOKEN_STORAGE_KEY = 'tether_access_token';
export const DEMO_MODE_STORAGE_KEY = 'tether_demo_mode';
export const DEMO_PERSONA_STORAGE_KEY = 'tether_demo_persona';
export const UNAUTHORIZED_EVENT = 'tether:unauthorized';

const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '').replace(/\/api$/, '');

// In local Vite dev mode, route localhost:4000 requests through Vite's same-origin /api proxy
// to avoid port-mismatch CORS preflight failures (e.g. 5173 vs 5174) while preserving remote/prod URLs.
const isLocalDefaultBackend = /^https?:\/\/(localhost|127\.0\.0\.1):4000$/i.test(API_BASE_URL);
const effectiveBaseUrl = import.meta.env.DEV && isLocalDefaultBackend ? '' : API_BASE_URL || '';

export function getAuthToken(): string | null {
  try {
    return (
      window.localStorage.getItem(TOKEN_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_TOKEN_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      window.localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

/**
 * Demonstration mode is strictly opt-in and clearly separated from Connected Mode.
 * API failures in Connected Mode NEVER silently flip into Demonstration Mode.
 */
export function isDemoMode(): boolean {
  try {
    return window.sessionStorage.getItem(DEMO_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDemoMode(enabled: boolean): void {
  try {
    if (enabled) {
      window.sessionStorage.setItem(DEMO_MODE_STORAGE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(DEMO_MODE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

export type DemoPersonaKey = 'factory' | 'supplier' | 'admin';

export function getDemoPersona(): DemoPersonaKey {
  try {
    const val = window.sessionStorage.getItem(DEMO_PERSONA_STORAGE_KEY);
    if (val === 'supplier' || val === 'admin') return val;
    return 'factory';
  } catch {
    return 'factory';
  }
}

export function setDemoPersona(persona: DemoPersonaKey): void {
  try {
    window.sessionStorage.setItem(DEMO_PERSONA_STORAGE_KEY, persona);
  } catch {
    // Ignore
  }
}

export const apiClient = axios.create({
  baseURL: effectiveBaseUrl,
  timeout: 20000,
  headers: {
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const reqUrl = String(error.config?.url || '');
    const isAuthEndpoint = reqUrl.includes('/api/auth/login') || reqUrl.includes('/api/auth/register');
    if (error.response?.status === 401 && !isDemoMode() && !isAuthEndpoint) {
      setAuthToken(null);
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    return Promise.reject(error);
  }
);

/**
 * Preserves backend response envelope unwrapping (`response.data.data ?? response.data`).
 */
export function unwrapData<T = any>(responseData: any): T {
  if (responseData && typeof responseData === 'object' && 'data' in responseData) {
    return responseData.data as T;
  }
  return responseData as T;
}

export interface NormalizedApiError {
  message: string;
  status?: number;
  isNetworkError: boolean;
  details?: any;
}

export function formatApiError(err: unknown, fallback = 'Unable to reach Tether services.'): NormalizedApiError {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const payload = err.response?.data as any;
    const isNetworkError = !err.response || err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED';

    if (isNetworkError) {
      return {
        message:
          'Unable to connect to the Tether backend API. Check VITE_API_BASE_URL or start the local Express server.',
        isNetworkError: true,
      };
    }

    const serverMsg =
      payload?.error?.message ||
      payload?.message ||
      (typeof payload?.error === 'string' ? payload.error : null);

    const details = payload?.error?.details || payload?.errors || payload?.details;
    const detailSummary =
      Array.isArray(details) && details.length > 0
        ? details
            .map((d: any) => (d?.field ? `${d.field}: ${d.message}` : d?.message || String(d)))
            .join('; ')
        : null;

    return {
      message: detailSummary ? `${serverMsg || fallback} (${detailSummary})` : serverMsg || fallback,
      status,
      isNetworkError: false,
      details,
    };
  }

  if (err instanceof Error) {
    return {
      message: err.message || fallback,
      isNetworkError: false,
    };
  }

  return {
    message: fallback,
    isNetworkError: false,
  };
}

export default apiClient;

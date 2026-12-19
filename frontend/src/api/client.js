import axios from 'axios';
import { TOKEN_STORAGE_KEY } from '../lib/constants.js';

export class ApiError extends Error {
  constructor({ message, status = 0, code = 'NETWORK_ERROR', details = null }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (e.g. restricted private mode)
  }
}

export function clearStoredToken() {
  setStoredToken(null);
}

const baseURL = import.meta.env.VITE_API_BASE_URL || '';

export const apiClient = axios.create({
  baseURL,
  timeout: 15000,
  headers: {
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

function normalizeAxiosError(error) {
  if (error instanceof ApiError) return error;

  const response = error?.response;
  if (response) {
    const payload = response.data;
    const apiErr = payload?.error;
    return new ApiError({
      message: apiErr?.message || payload?.message || `Request failed (${response.status})`,
      status: response.status,
      code: apiErr?.code || `HTTP_${response.status}`,
      details: apiErr?.details || null,
    });
  }

  if (error?.code === 'ECONNABORTED') {
    return new ApiError({
      message: 'The request timed out. Please verify the backend server is reachable.',
      status: 0,
      code: 'TIMEOUT',
    });
  }

  return new ApiError({
    message: 'Unable to reach the server. Check your connection and try again.',
    status: 0,
    code: 'NETWORK_ERROR',
  });
}

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const normalized = normalizeAxiosError(error);
    const requestUrl = error?.config?.url || '';
    const isAuthAttempt =
      requestUrl.includes('/api/auth/login') || requestUrl.includes('/api/auth/register');

    if (normalized.status === 401 && !isAuthAttempt) {
      clearStoredToken();
      window.dispatchEvent(new CustomEvent('tether:unauthorized', { detail: normalized }));
    }

    return Promise.reject(normalized);
  }
);

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  fetchCurrentUser,
  login as loginApi,
  register as registerApi,
} from '../api/authApi.js';
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(getStoredToken()));
  const [sessionExpired, setSessionExpired] = useState(false);

  const clearSession = useCallback((expired = false) => {
    clearStoredToken();
    setToken(null);
    setUser(null);
    if (expired) {
      setSessionExpired(true);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      setUser(null);
      setIsLoading(false);
      return null;
    }

    try {
      const currentUser = await fetchCurrentUser();
      setUser(currentUser);
      setToken(activeToken);
      return currentUser;
    } catch (error) {
      if (error?.status === 401) {
        clearSession(true);
      }
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession(true);
    };
    window.addEventListener('tether:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('tether:unauthorized', handleUnauthorized);
  }, [clearSession]);

  const login = useCallback(async (credentials) => {
    const result = await loginApi(credentials);
    setStoredToken(result.token);
    setToken(result.token);
    setUser(result.user);
    setSessionExpired(false);
    return result.user;
  }, []);

  const register = useCallback(async (payload) => {
    const result = await registerApi(payload);
    setStoredToken(result.token);
    setToken(result.token);
    setUser(result.user);
    setSessionExpired(false);
    return result.user;
  }, []);

  const logout = useCallback(() => {
    clearSession(false);
    setSessionExpired(false);
  }, [clearSession]);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const organization = useMemo(() => {
    if (!user?.organizationId) return null;
    return typeof user.organizationId === 'object' ? user.organizationId : null;
  }, [user]);

  const value = useMemo(
    () => ({
      user,
      token,
      organization,
      isAuthenticated: Boolean(user && token),
      isLoading,
      sessionExpired,
      login,
      register,
      logout,
      refreshUser,
      clearSessionExpired,
    }),
    [
      user,
      token,
      organization,
      isLoading,
      sessionExpired,
      login,
      register,
      logout,
      refreshUser,
      clearSessionExpired,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

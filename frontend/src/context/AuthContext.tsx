import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getAuthToken,
  getDemoPersona,
  isDemoMode,
  setAuthToken,
  setDemoMode,
  setDemoPersona,
  UNAUTHORIZED_EVENT,
  formatApiError,
  type DemoPersonaKey,
} from '../api/client';
import * as authApi from '../api/authApi';
import { getCurrentDemoUser, resetDemoStore } from '../demo/demoAdapter';

export interface AuthContextValue {
  user: any | null;
  organization: any | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  demoMode: boolean;
  demoPersona: DemoPersonaKey;
  sessionMessage: string | null;
  clearSessionMessage: () => void;
  login: (payload: authApi.LoginPayload) => Promise<void>;
  register: (payload: authApi.RegisterPayload) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  enterDemoMode: (persona?: DemoPersonaKey) => void;
  switchDemoPersona: (persona: DemoPersonaKey) => void;
  exitDemoMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [demoMode, setDemoModeState] = useState<boolean>(() => isDemoMode());
  const [demoPersona, setDemoPersonaState] = useState<DemoPersonaKey>(() => getDemoPersona());
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);

  const hydrateSession = useCallback(async () => {
    setIsLoading(true);
    try {
      if (isDemoMode()) {
        setDemoModeState(true);
        setUser(getCurrentDemoUser());
        return;
      }

      const token = getAuthToken();
      if (!token) {
        setUser(null);
        return;
      }

      const me = await authApi.getMe();
      setUser(me || null);
    } catch (err) {
      const normalized = formatApiError(err);
      if (normalized.status === 401) {
        setAuthToken(null);
        setUser(null);
        setSessionMessage('Your session has expired. Please sign in again.');
      } else if (normalized.isNetworkError) {
        // Keep token intact? Clear user safely and inform the user cleanly.
        setUser(null);
        setSessionMessage(normalized.message);
      } else {
        setUser(null);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    hydrateSession();
  }, [hydrateSession]);

  // Listen for global 401 unauthorized events from Axios client
  useEffect(() => {
    const handleUnauthorized = () => {
      if (isDemoMode()) return;
      setAuthToken(null);
      setUser(null);
      setSessionMessage('Your session expired or became unauthorized. Please sign in again.');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  const login = useCallback(async (payload: authApi.LoginPayload) => {
    setDemoMode(false);
    setDemoModeState(false);
    setSessionMessage(null);
    const data = await authApi.login(payload);
    if (data?.user) {
      setUser(data.user);
    } else {
      const me = await authApi.getMe();
      setUser(me);
    }
  }, []);

  const register = useCallback(async (payload: authApi.RegisterPayload) => {
    setDemoMode(false);
    setDemoModeState(false);
    setSessionMessage(null);
    const data = await authApi.register(payload);
    if (data?.user) {
      setUser(data.user);
    } else {
      const me = await authApi.getMe();
      setUser(me);
    }
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setDemoMode(false);
    setDemoModeState(false);
    setUser(null);
    setSessionMessage(null);
  }, []);

  const enterDemoMode = useCallback((persona: DemoPersonaKey = 'factory') => {
    resetDemoStore();
    setDemoPersona(persona);
    setDemoMode(true);
    setDemoPersonaState(persona);
    setDemoModeState(true);
    setSessionMessage(null);
    setUser(getCurrentDemoUser());
  }, []);

  const switchDemoPersona = useCallback((persona: DemoPersonaKey) => {
    setDemoPersona(persona);
    setDemoPersonaState(persona);
    if (isDemoMode()) {
      setUser(getCurrentDemoUser());
    }
  }, []);

  const exitDemoMode = useCallback(() => {
    setDemoMode(false);
    setDemoModeState(false);
    setUser(null);
  }, []);

  const organization = useMemo(() => {
    if (!user) return null;
    return user.organization || (typeof user.organizationId === 'object' ? user.organizationId : null);
  }, [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      organization,
      isAuthenticated: Boolean(user),
      isLoading,
      demoMode,
      demoPersona,
      sessionMessage,
      clearSessionMessage: () => setSessionMessage(null),
      login,
      register,
      logout,
      refreshUser: hydrateSession,
      enterDemoMode,
      switchDemoPersona,
      exitDemoMode,
    }),
    [
      user,
      organization,
      isLoading,
      demoMode,
      demoPersona,
      sessionMessage,
      login,
      register,
      logout,
      hydrateSession,
      enterDemoMode,
      switchDemoPersona,
      exitDemoMode,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

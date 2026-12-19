import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Cpu,
  Database,
  RefreshCw,
  Server,
  ShieldAlert,
} from 'lucide-react';
import * as authApi from '../api/authApi';
import { API_BASE_URL, formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../constants/statuses';
import { TetherLogo } from '../components/brand/TetherLogo';
import { StaggerContainer, StaggerItem } from '../components/motion/MotionPrimitives';

function statusColor(val?: string): string {
  const s = String(val || '').toLowerCase();
  if (s === 'ok' || s === 'healthy' || s === 'ready' || s === 'connected' || s === 'up') {
    return 'text-[#168A68]';
  }
  if (s === 'demonstration' || s === 'demo_mode' || s === 'degraded' || s === 'fallback') {
    return 'text-[#2457E6]';
  }
  return 'text-[#E76F51]';
}

export default function SystemStatusPage() {
  const { isAuthenticated, demoMode } = useAuth();
  const [health, setHealth] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    setLoading(true);
    setOfflineError(null);
    try {
      const data = await authApi.getHealthReadiness();
      setHealth(data);
      setCheckedAt(data?.checkedAt || new Date().toISOString());
    } catch (err) {
      setHealth(null);
      setOfflineError(formatApiError(err).message);
      setCheckedAt(new Date().toISOString());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const backendStatus = offlineError
    ? 'Unavailable'
    : health?.backend?.status || health?.status || 'Unknown';
  const dbStatus = offlineError
    ? 'Unknown (Backend Unreachable)'
    : health?.database?.status || health?.services?.database || health?.db || 'Unknown';
  const aiStatus = offlineError
    ? 'Unknown (Backend Unreachable)'
    : health?.aiService?.status || health?.services?.ai || health?.ai || 'Unknown';
  const fallbackMode = offlineError
    ? 'None — Live API Offline'
    : health?.fallbackMode || health?.services?.fallbackMode || (demoMode ? 'Demonstration Fixture Adapter' : 'Standard Live Routing');

  const content = (
    <StaggerContainer className="max-w-4xl mx-auto space-y-8">
      <StaggerItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#64748B]">
            Platform Connectivity &amp; Readiness
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
            System Status
          </h1>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Live readiness check against <span className="font-mono text-[#172B3A]">/health/readiness</span>{' '}
            ({API_BASE_URL ? API_BASE_URL : 'relative Vite /api & /health proxy'}).
          </p>
        </div>
        <button
          type="button"
          onClick={checkHealth}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#172B3A] bg-white hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Checking…' : 'Retry Readiness Check'}</span>
        </button>
      </StaggerItem>

      {demoMode && (
        <StaggerItem className="p-4 rounded-xl bg-white border border-[#2457E6]/35 flex items-start gap-3 text-sm text-[#172B3A]">
          <Activity className="w-5 h-5 text-[#2457E6] shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Demonstration Mode Active</div>
            <p className="mt-0.5 text-xs text-[#64748B] leading-relaxed">
              The interface is currently using local sample fixtures rather than querying a live Express / MongoDB / FastAPI backend. Exit Demonstration Mode to inspect live backend connectivity.
            </p>
          </div>
        </StaggerItem>
      )}

      {offlineError && (
        <StaggerItem className="p-5 rounded-xl bg-white border border-[#E76F51]/40 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#E76F51] shrink-0 mt-0.5" />
          <div>
            <div className="font-display text-sm font-semibold text-[#172B3A]">
              Live Backend Unreachable
            </div>
            <p className="mt-1 text-xs text-[#64748B] leading-relaxed">{offlineError}</p>
            <p className="mt-1.5 text-xs text-[#64748B]">
              Service states below are honestly reported as unavailable or unknown rather than assumed healthy.
            </p>
          </div>
        </StaggerItem>
      )}

      {/* Readiness Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <StaggerItem className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <Server className="w-4 h-4 text-[#2457E6]" />
              <span>Express API Backend</span>
            </div>
            <span className={`font-mono text-xs font-semibold uppercase ${statusColor(backendStatus)}`}>
              {backendStatus}
            </span>
          </div>
          <p className="text-xs text-[#64748B] leading-relaxed">
            {offlineError
              ? 'No response from /health/readiness.'
              : health?.backend?.detail || 'Core REST orchestration endpoint responded.'}
          </p>
        </StaggerItem>

        <StaggerItem className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <Database className="w-4 h-4 text-[#2457E6]" />
              <span>MongoDB Database</span>
            </div>
            <span className={`font-mono text-xs font-semibold uppercase ${statusColor(dbStatus)}`}>
              {String(dbStatus)}
            </span>
          </div>
          <p className="text-xs text-[#64748B] leading-relaxed">
            {offlineError
              ? 'Cannot verify MongoDB readiness while API server is unreachable.'
              : health?.database?.detail || 'Primary persistence and geospatial index readiness.'}
          </p>
        </StaggerItem>

        <StaggerItem className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <Cpu className="w-4 h-4 text-[#2457E6]" />
              <span>FastAPI AI Vision Service</span>
            </div>
            <span className={`font-mono text-xs font-semibold uppercase ${statusColor(aiStatus)}`}>
              {String(aiStatus)}
            </span>
          </div>
          <p className="text-xs text-[#64748B] leading-relaxed">
            {offlineError
              ? 'Cannot verify AI identification pipeline while API server is unreachable.'
              : health?.aiService?.detail || 'Component identification and clarification engine.'}
          </p>
        </StaggerItem>

        <StaggerItem className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <Activity className="w-4 h-4 text-[#2457E6]" />
              <span>Operational Mode</span>
            </div>
            <span className="font-mono text-xs font-semibold text-[#172B3A]">
              {demoMode ? 'DEMO' : offlineError ? 'OFFLINE' : 'CONNECTED'}
            </span>
          </div>
          <p className="text-xs text-[#64748B] leading-relaxed">{fallbackMode}</p>
        </StaggerItem>
      </div>

      <StaggerItem className="text-xs text-[#64748B] flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
        <span>
          Last checked:{' '}
          <span className="font-mono text-[#172B3A]">
            {checkedAt ? formatDateTime(checkedAt) : '—'}
          </span>
        </span>
        <span>Endpoint: /health/readiness</span>
      </StaggerItem>
    </StaggerContainer>
  );

  if (isAuthenticated) {
    return content;
  }

  return (
    <div className="min-h-screen bg-[#F7F7F2] text-[#172B3A]">
      <header className="bg-white border-b border-[#E2E8F0] px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <TetherLogo size="sm" />
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2457E6] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to Sign In
          </Link>
        </div>
      </header>
      <main className="px-6 py-10">{content}</main>
    </div>
  );
}

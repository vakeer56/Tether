import { useCallback, useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { fetchSystemReadiness } from '../../api/authApi.js';
import { Button } from '../../components/ui/button.jsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Skeleton } from '../../components/ui/skeleton.jsx';
import { StatusIndicator } from '../../components/ui/status-indicator.jsx';

function statusToVariant(status) {
  if (status === 'healthy' || status === 'ok' || status === 'connected') return 'success';
  if (status === 'degraded') return 'warning';
  if (status === 'unavailable' || status === 'disconnected') return 'danger';
  return 'neutral';
}

export function SystemStatusPage() {
  const [readiness, setReadiness] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSystemReadiness();
      setReadiness(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            System Status
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Live readiness check from the Tether backend (`/health/readiness`).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadStatus} disabled={loading}>
          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {error && (
        <ErrorBanner
          title="Unable to reach backend readiness endpoint"
          message={error.message}
          onRetry={loadStatus}
        />
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-28 w-full rounded-md" />
          <Skeleton className="h-28 w-full rounded-md" />
          <Skeleton className="h-28 w-full rounded-md" />
        </div>
      ) : readiness ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Backend API</CardTitle>
              <CardDescription>{readiness.service}</CardDescription>
            </CardHeader>
            <CardContent>
              <StatusIndicator
                label={readiness.status}
                variant={statusToVariant(readiness.status)}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>MongoDB</CardTitle>
              <CardDescription>Primary data store</CardDescription>
            </CardHeader>
            <CardContent>
              <StatusIndicator
                label={readiness.dependencies?.mongodb?.state || 'unknown'}
                variant={statusToVariant(readiness.dependencies?.mongodb?.status)}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>AI Service</CardTitle>
              <CardDescription>
                {readiness.dependencies?.aiService?.provider || 'FastAPI extractor'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-1">
              <StatusIndicator
                label={readiness.dependencies?.aiService?.status || 'unavailable'}
                variant={statusToVariant(readiness.dependencies?.aiService?.status)}
              />
              {readiness.dependencies?.aiService?.fallbackActive && (
                <p className="text-[11px] text-slate-500">Rule-based fallback active</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

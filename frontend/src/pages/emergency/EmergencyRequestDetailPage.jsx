import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCw,
} from 'lucide-react';
import {
  cancelEmergencyRequest,
  getEmergencyRequest,
  getEmergencyRequestTimeline,
} from '../../api/emergencyRequestApi.js';
import { IdentificationReviewPanel } from '../../components/emergency/IdentificationReviewPanel.jsx';
import { RestoreProductionDialog } from '../../components/emergency/RestoreProductionDialog.jsx';
import { MatchingAndDiscoveryPanel } from '../../components/matching/MatchingAndDiscoveryPanel.jsx';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.jsx';
import { Dialog } from '../../components/ui/dialog.jsx';
import { EmptyState } from '../../components/ui/empty-state.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Label } from '../../components/ui/label.jsx';
import { PageSkeleton } from '../../components/ui/skeleton.jsx';
import { Textarea } from '../../components/ui/textarea.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import {
  formatDateTime,
  formatHours,
  formatINR,
  formatStatusLabel,
  getStatusVariant,
} from '../../lib/formatters.js';

export function EmergencyRequestDetailPage() {
  const { id } = useParams();
  const { toast } = useToast();

  const [requestDoc, setRequestDoc] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [activeTab, setActiveTab] = useState('identification');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [restoreOpen, setRestoreOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reqData, tlData] = await Promise.all([
        getEmergencyRequest(id),
        getEmergencyRequestTimeline(id).catch(() => null),
      ]);
      setRequestDoc(reqData);
      setTimeline(tlData);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      const updated = await cancelEmergencyRequest(
        requestDoc._id,
        cancelReason.trim() || 'Cancelled by organization user'
      );
      setRequestDoc(updated);
      setCancelOpen(false);
      toast({
        variant: 'info',
        title: 'Request cancelled',
        description: `${updated.requestId} has been cancelled.`,
      });
      loadData();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Cannot cancel request',
        description: err.message,
      });
    } finally {
      setCancelling(false);
    }
  };

  if (loading) return <PageSkeleton />;

  if (error || !requestDoc) {
    return (
      <div className="space-y-4">
        <Link
          to="/emergency-requests"
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Emergency Requests
        </Link>
        <ErrorBanner
          title="Unable to load emergency request"
          message={error?.message || 'Request not found'}
          onRetry={loadData}
        />
      </div>
    );
  }

  const isRestored = requestDoc.productionRestoration?.status === 'restored';
  const isCancelled = requestDoc.status === 'cancelled';

  const events = timeline?.events || [];

  // Derive only milestones that actually occurred from real backend data
  const recoveryMilestones = [
    {
      label: 'Emergency reported',
      timestamp: requestDoc.createdAt,
      present: Boolean(requestDoc.createdAt),
    },
    {
      label: 'Component identified',
      timestamp:
        requestDoc.confirmedAt ||
        events.find((e) => e.eventType === 'AI_IDENTIFIED' || e.toStatus === 'identified')?.timestamp,
      present: Boolean(
        requestDoc.identificationSource ||
          requestDoc.confirmedAt ||
          ['identified', 'confirmed'].includes(requestDoc.status)
      ),
    },
    {
      label: 'Supplier discovered',
      timestamp: events.find((e) => String(e.eventType || '').includes('MATCH'))?.timestamp,
      present: Boolean(
        timeline?.matchingSummary?.totalMatches > 0 ||
          events.some((e) => String(e.eventType || '').includes('MATCH'))
      ),
    },
    {
      label: 'Reservation requested',
      timestamp: events.find((e) => e.eventType === 'RESERVATION_CREATED')?.timestamp,
      present: Boolean(
        timeline?.summary?.totalReservations > 0 ||
          events.some((e) => e.eventType === 'RESERVATION_CREATED')
      ),
    },
    {
      label: 'Reservation confirmed',
      timestamp: events.find((e) => e.eventType === 'RESERVATION_ACCEPTED')?.timestamp,
      present: events.some((e) => e.eventType === 'RESERVATION_ACCEPTED'),
    },
    {
      label: 'Component received',
      timestamp: events.find((e) => e.eventType === 'BORROWER_RECEIPT_CONFIRMED')?.timestamp,
      present: events.some(
        (e) =>
          e.eventType === 'BORROWER_RECEIPT_CONFIRMED' || e.eventType === 'RESERVATION_FULFILLED'
      ),
    },
    {
      label: 'Production restored',
      timestamp: requestDoc.productionRestoration?.restoredAt,
      present: requestDoc.productionRestoration?.status === 'restored',
    },
    {
      label: 'Replacement completed',
      timestamp: events.find((e) => e.eventType === 'AGREEMENT_COMPLETED')?.timestamp,
      present:
        timeline?.lendingObligation?.status === 'completed' ||
        events.some((e) => e.eventType === 'AGREEMENT_COMPLETED'),
    },
  ].filter((m) => m.present);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link
            to="/emergency-requests"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Emergency Requests
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-semibold tracking-tight text-slate-900">
              {requestDoc.requestId}
            </h1>
            <Badge variant={getStatusVariant(requestDoc.urgency)}>
              {formatStatusLabel(requestDoc.urgency)}
            </Badge>
            <Badge variant={isRestored ? 'success' : getStatusVariant(requestDoc.status)}>
              {isRestored ? 'Production Restored' : formatStatusLabel(requestDoc.status)}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-600 max-w-3xl">
            {requestDoc.machineName ? `${requestDoc.machineName}: ` : ''}
            {requestDoc.breakdownDescription}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={loadData}>
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {!isRestored && !isCancelled && (
            <>
              <Button variant="outline" size="sm" onClick={() => setCancelOpen(true)}>
                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </Button>
              <Button size="sm" onClick={() => setRestoreOpen(true)}>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Confirm Restoration
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Operational Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-md border border-slate-200 bg-white px-5 py-3.5 text-xs">
        <div>
          <span className="block text-[11px] text-slate-500">Elapsed Downtime</span>
          <span className="text-base font-semibold text-slate-900">
            {formatHours(requestDoc.elapsedDowntimeHours)}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Est. Downtime Exposure</span>
          <span className="text-base font-semibold text-slate-900">
            {requestDoc.estimatedDowntimeExposure != null
              ? formatINR(requestDoc.estimatedDowntimeExposure)
              : 'Not set'}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Required Quantity</span>
          <span className="text-base font-semibold text-slate-900">{requestDoc.quantity}</span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Reported At</span>
          <span className="text-sm font-medium text-slate-900">
            {formatDateTime(requestDoc.breakdownTimestamp || requestDoc.createdAt)}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 gap-6 text-xs font-medium">
        {[
          { id: 'identification', label: 'Overview & AI Identification' },
          { id: 'matching', label: 'Matching & Suppliers' },
          { id: 'timeline', label: `Timeline & Progress (${events.length})` },
          { id: 'restoration', label: 'Production Restoration' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`pb-2.5 border-b-2 transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'border-amber-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'identification' && (
        <IdentificationReviewPanel
          requestDoc={requestDoc}
          onUpdated={(updated) => {
            setRequestDoc(updated);
            getEmergencyRequestTimeline(updated._id).then(setTimeline).catch(() => {});
          }}
          toast={toast}
        />
      )}

      {activeTab === 'matching' && (
        <MatchingAndDiscoveryPanel
          requestDoc={requestDoc}
          onMatchesUpdated={() => {
            getEmergencyRequestTimeline(requestDoc._id).then(setTimeline).catch(() => {});
          }}
          toast={toast}
        />
      )}

      {activeTab === 'timeline' && (
        <div className="space-y-4">
          {recoveryMilestones.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Recovery Milestones</CardTitle>
                <CardDescription>
                  Verified milestones recorded for this breakdown request.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {recoveryMilestones.map((m) => (
                    <li
                      key={m.label}
                      className="rounded-md border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>{m.label}</span>
                      </div>
                      {m.timestamp && (
                        <p className="mt-0.5 text-[11px] text-emerald-800">
                          {formatDateTime(m.timestamp)}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}

          {timeline?.summary && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-md border border-slate-200 bg-white px-5 py-3.5 text-xs">
              <div>
                <span className="block text-[11px] text-slate-500">Matching Progress</span>
                <span className="font-semibold text-slate-900">
                  {timeline.matchingSummary?.totalMatches != null
                    ? `${timeline.matchingSummary.totalMatches} match(es)`
                    : requestDoc.status === 'confirmed'
                      ? 'Ready for matching'
                      : 'Awaiting requirement confirmation'}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Reservation Status</span>
                <span className="font-semibold text-slate-900">
                  {timeline.summary.activeReservationsCount != null
                    ? `${timeline.summary.activeReservationsCount} active reservation(s)`
                    : formatStatusLabel(timeline.productionRecovery?.status || 'none')}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Lending Obligation</span>
                <span className="font-semibold text-slate-900">
                  {formatStatusLabel(timeline.lendingObligation?.status || 'none')}
                </span>
              </div>
            </div>
          )}

          {events.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No timeline events recorded yet"
              description="Identification, matching, reservations, lending, and restoration milestones will appear chronologically here."
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Chronological Audit Timeline</CardTitle>
                <CardDescription>
                  Unified lifecycle history across request, matching, reservation, lending, and restoration.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ol className="divide-y divide-slate-100">
                  {events.map((evt, idx) => (
                    <li key={`${evt.eventType || idx}-${evt.timestamp}`} className="flex items-start justify-between gap-4 px-5 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">
                          {evt.title || formatStatusLabel(evt.eventType || evt.status)}
                        </p>
                        {evt.description && (
                          <p className="mt-0.5 text-[11px] text-slate-600">{evt.description}</p>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                        {formatDateTime(evt.timestamp)}
                      </span>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {activeTab === 'restoration' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Production Restoration Status</CardTitle>
              <CardDescription>
                Separates physical machine recovery from replacement-backed lending obligations.
              </CardDescription>
            </div>
            {!isRestored && !isCancelled && (
              <Button size="sm" onClick={() => setRestoreOpen(true)}>
                Confirm Restoration
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-slate-500">Restoration Status</dt>
                <dd className="mt-1">
                  <Badge variant={isRestored ? 'success' : 'warning'}>
                    {formatStatusLabel(requestDoc.productionRestoration?.status || 'not_restored')}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Restored At</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {formatDateTime(requestDoc.productionRestoration?.restoredAt)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Measured Total Downtime</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {formatHours(requestDoc.elapsedDowntimeHours)}
                </dd>
              </div>
            </dl>

            {requestDoc.productionRestoration?.restorationNotes && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold text-slate-700 mb-0.5">Restoration Notes</p>
                <p className="text-slate-600">{requestDoc.productionRestoration.restorationNotes}</p>
              </div>
            )}

            {requestDoc.productionRestoration?.failureReason && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3">
                <p className="font-semibold text-red-800 mb-0.5">Failure Reason</p>
                <p className="text-red-700">{requestDoc.productionRestoration.failureReason}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Dialogs */}
      <RestoreProductionDialog
        open={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        requestDoc={requestDoc}
        onRestored={() => {
          toast({
            variant: 'success',
            title: 'Restoration recorded',
            description: 'Production restoration status and recovery metrics have been updated.',
          });
          loadData();
        }}
      />

      <Dialog
        open={cancelOpen}
        onClose={() => !cancelling && setCancelOpen(false)}
        title="Cancel emergency request?"
        description="Requests with active reservations or lending agreements cannot be cancelled."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelOpen(false)}
              disabled={cancelling}
            >
              Keep Open
            </Button>
            <Button variant="destructive" size="sm" onClick={handleCancel} disabled={cancelling}>
              {cancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Cancel Request
            </Button>
          </>
        }
      >
        <div className="space-y-1.5">
          <Label htmlFor="cancel-reason">Cancellation reason</Label>
          <Textarea
            id="cancel-reason"
            rows={2}
            placeholder="Optional reason for cancelling this request"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
        </div>
      </Dialog>
    </div>
  );
}

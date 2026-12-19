import { useCallback, useEffect, useState } from 'react';
import { Building2, Loader2 } from 'lucide-react';
import { listOrganizations, updateOrganization } from '../../api/organizationApi.js';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { Dialog } from '../../components/ui/dialog.jsx';
import { EmptyState } from '../../components/ui/empty-state.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Select } from '../../components/ui/select.jsx';
import { TableSkeleton } from '../../components/ui/skeleton.jsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import {
  ORGANIZATION_TYPE_LABELS,
  ORGANIZATION_TYPES,
  VERIFICATION_STATUS_META,
} from '../../lib/constants.js';

export function AdminOrganizationsPage() {
  const { toast } = useToast();
  const [organizations, setOrganizations] = useState([]);
  const [filters, setFilters] = useState({ type: '', verificationStatus: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedAction, setSelectedAction] = useState(null);
  const [updating, setUpdating] = useState(false);

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listOrganizations(filters);
      setOrganizations(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadOrganizations();
  }, [loadOrganizations]);

  const handleConfirmStatus = async () => {
    if (!selectedAction) return;
    setUpdating(true);
    try {
      const updated = await updateOrganization(selectedAction.org._id, {
        verificationStatus: selectedAction.nextStatus,
      });
      setOrganizations((prev) =>
        prev.map((item) => (item._id === updated._id ? updated : item))
      );
      toast({
        variant: 'success',
        title: 'Verification updated',
        description: `${updated.name} is now marked as ${selectedAction.nextStatus}.`,
      });
      setSelectedAction(null);
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Update failed',
        description: err.message,
      });
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Organization Verification Queue
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Review registered organizations and manage network verification status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter by organization type"
            className="w-44"
            value={filters.type}
            onChange={(e) => setFilters((prev) => ({ ...prev, type: e.target.value }))}
          >
            <option value="">All types</option>
            {ORGANIZATION_TYPES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by verification status"
            className="w-44"
            value={filters.verificationStatus}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, verificationStatus: e.target.value }))
            }
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
          </Select>
        </div>
      </div>

      {error && (
        <ErrorBanner
          title="Unable to load organizations"
          message={error.message}
          onRetry={loadOrganizations}
        />
      )}

      {loading ? (
        <TableSkeleton rows={5} columns={5} />
      ) : organizations.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No organizations match these filters"
          description="Try clearing the type or status filter to view all registered organizations."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Organization</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {organizations.map((org) => {
              const statusMeta = VERIFICATION_STATUS_META[org.verificationStatus] || {
                label: org.verificationStatus,
                variant: 'secondary',
              };
              return (
                <TableRow key={org._id}>
                  <TableCell>
                    <div className="font-medium text-slate-900">{org.name}</div>
                    <div className="text-xs text-slate-500 max-w-xs truncate">{org.address}</div>
                  </TableCell>
                  <TableCell className="text-xs text-slate-600">
                    {ORGANIZATION_TYPE_LABELS[org.type] || org.type}
                  </TableCell>
                  <TableCell>
                    <div className="text-xs text-slate-800">{org.contact?.contactPerson || '—'}</div>
                    <div className="text-[11px] text-slate-500">{org.contact?.email}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {org.verificationStatus !== 'verified' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedAction({ org, nextStatus: 'verified' })}
                        >
                          Verify
                        </Button>
                      )}
                      {org.verificationStatus !== 'rejected' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-700 hover:bg-red-50 hover:text-red-800"
                          onClick={() => setSelectedAction({ org, nextStatus: 'rejected' })}
                        >
                          Reject
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <Dialog
        open={Boolean(selectedAction)}
        onClose={() => !updating && setSelectedAction(null)}
        title={`Mark organization as ${selectedAction?.nextStatus || ''}?`}
        description={
          selectedAction
            ? `This will update ${selectedAction.org.name}'s verification status to "${selectedAction.nextStatus}".`
            : ''
        }
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedAction(null)}
              disabled={updating}
            >
              Cancel
            </Button>
            <Button
              variant={selectedAction?.nextStatus === 'rejected' ? 'destructive' : 'default'}
              size="sm"
              onClick={handleConfirmStatus}
              disabled={updating}
            >
              {updating && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600">
          Verification status affects organization trust badges across matching and replacement-backed lending workflows.
        </p>
      </Dialog>
    </div>
  );
}

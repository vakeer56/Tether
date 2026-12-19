import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpDown,
  Building2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { deleteInventoryItem, listInventory } from '../../api/inventoryApi.js';
import { listOrganizations } from '../../api/organizationApi.js';
import { InventoryDetailDialog } from '../../components/inventory/InventoryDetailDialog.jsx';
import { InventoryFormDialog } from '../../components/inventory/InventoryFormDialog.jsx';
import { StockUpdateDialog } from '../../components/inventory/StockUpdateDialog.jsx';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { Dialog } from '../../components/ui/dialog.jsx';
import { EmptyState } from '../../components/ui/empty-state.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Input } from '../../components/ui/input.jsx';
import { Select } from '../../components/ui/select.jsx';
import { TableSkeleton } from '../../components/ui/skeleton.jsx';
import { StatusIndicator } from '../../components/ui/status-indicator.jsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_CONDITION_LABELS,
  INVENTORY_CONDITIONS,
  VERIFICATION_STATUS_META,
} from '../../lib/constants.js';

function getStockStatus(item) {
  const available = item.availableQuantity ?? Math.max(0, (item.quantity || 0) - (item.reservedQuantity || 0));
  if (!item.availability) {
    return { label: 'Unavailable', variant: 'neutral' };
  }
  if (available === 0) {
    return { label: 'Out of Stock', variant: 'danger' };
  }
  if (
    item.minimumSafetyStock !== null &&
    item.minimumSafetyStock !== undefined &&
    available <= item.minimumSafetyStock
  ) {
    return { label: 'Low Stock', variant: 'warning' };
  }
  return { label: 'In Stock', variant: 'success' };
}

export function InventoryPage() {
  const { user, organization } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [organizations, setOrganizations] = useState([]);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });

  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    category: '',
    condition: '',
    availability: '',
    organizationId: '',
    page: 1,
    limit: 15,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [detailItem, setDetailItem] = useState(null);
  const [stockItem, setStockItem] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInput.trim()
          ? prev
          : { ...prev, search: searchInput.trim(), page: 1 }
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!isAdmin) return;
    listOrganizations()
      .then((orgs) => setOrganizations(orgs || []))
      .catch(() => {});
  }, [isAdmin]);

  const orgMap = useMemo(() => {
    const map = {};
    if (organization?._id) {
      map[organization._id] = organization;
    }
    for (const org of organizations) {
      map[org._id] = org;
    }
    return map;
  }, [organization, organizations]);

  const loadInventory = useCallback(async () => {
    if (!isAdmin && !organization) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await listInventory(filters);
      setItems(res.items || []);
      setPagination(res.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [filters, isAdmin, organization]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  if (!isAdmin && !organization) {
    return (
      <div className="py-10">
        <EmptyState
          icon={Building2}
          title="Register an organization first"
          description="Inventory is strictly scoped to your organization. Complete onboarding to manage spare parts."
          action={
            <Link to="/onboarding/organization">
              <Button size="sm">Register Organization</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const handleResetFilters = () => {
    setSearchInput('');
    setFilters({
      search: '',
      category: '',
      condition: '',
      availability: '',
      organizationId: '',
      page: 1,
      limit: 15,
    });
  };

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.category ||
      filters.condition ||
      filters.availability ||
      filters.organizationId
  );

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteInventoryItem(deleteTarget._id);
      toast({
        variant: 'success',
        title: 'Item deleted',
        description: `${deleteTarget.partName} was removed from inventory.`,
      });
      setDeleteTarget(null);
      loadInventory();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Cannot delete item',
        description: err.message,
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Inventory Management
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {isAdmin
              ? 'Platform-wide spare-part inventory catalog.'
              : `Manage spare parts and stock availability for ${organization.name}.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/inventory/import">
            <Button variant="outline" size="sm">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import CSV
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={() => {
              setEditingItem(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Part
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-2.5 rounded-md border border-slate-200 bg-white p-3 lg:flex-row lg:items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <Input
            aria-label="Search inventory by part name, part number, or manufacturer"
            placeholder="Search part name, part number, or manufacturer..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-8"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter by category"
            className="w-36"
            value={filters.category}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, category: e.target.value, page: 1 }))
            }
          >
            <option value="">All categories</option>
            {INVENTORY_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by condition"
            className="w-36"
            value={filters.condition}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, condition: e.target.value, page: 1 }))
            }
          >
            <option value="">All conditions</option>
            {INVENTORY_CONDITIONS.map((cond) => (
              <option key={cond.value} value={cond.value}>
                {cond.label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by availability"
            className="w-36"
            value={filters.availability}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, availability: e.target.value, page: 1 }))
            }
          >
            <option value="">All availability</option>
            <option value="true">Available</option>
            <option value="false">Unavailable</option>
          </Select>

          {isAdmin && organizations.length > 0 && (
            <Select
              aria-label="Filter by organization"
              className="w-48"
              value={filters.organizationId}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, organizationId: e.target.value, page: 1 }))
              }
            >
              <option value="">All organizations</option>
              {organizations.map((org) => (
                <option key={org._id} value={org._id}>
                  {org.name}
                </option>
              ))}
            </Select>
          )}

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={handleResetFilters}>
              Clear
            </Button>
          )}
        </div>
      </div>

      {error && (
        <ErrorBanner
          title="Unable to load inventory"
          message={error.message}
          onRetry={loadInventory}
        />
      )}

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={6} columns={8} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Package}
          title={hasActiveFilters ? 'No matching inventory items' : 'No spare parts listed yet'}
          description={
            hasActiveFilters
              ? 'Try adjusting or clearing your search and filters.'
              : 'Add your first spare part manually or import a CSV catalog to get started.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={handleResetFilters}>
                Clear filters
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/inventory/import">
                  <Button variant="outline" size="sm">
                    Import CSV
                  </Button>
                </Link>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingItem(null);
                    setFormOpen(true);
                  }}
                >
                  Add Part
                </Button>
              </div>
            )
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Part Name</TableHead>
                <TableHead>Part Number</TableHead>
                <TableHead>Manufacturer</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Available</TableHead>
                <TableHead className="text-right">Reserved</TableHead>
                <TableHead>Condition</TableHead>
                <TableHead>Organization</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const orgId =
                  typeof item.organizationId === 'object'
                    ? item.organizationId._id
                    : item.organizationId;
                const orgRecord = orgMap[orgId] || (typeof item.organizationId === 'object' ? item.organizationId : null);
                const verMeta = orgRecord?.verificationStatus
                  ? VERIFICATION_STATUS_META[orgRecord.verificationStatus]
                  : null;
                const available =
                  item.availableQuantity ??
                  Math.max(0, (item.quantity || 0) - (item.reservedQuantity || 0));
                const stockStatus = getStockStatus(item);

                return (
                  <TableRow key={item._id}>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => setDetailItem(item)}
                        className="text-left text-xs font-semibold text-slate-900 hover:text-amber-700 hover:underline cursor-pointer max-w-[200px] truncate block"
                      >
                        {item.partName}
                      </button>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-600 whitespace-nowrap">
                      {item.partNumber || '—'}
                    </TableCell>
                    <TableCell className="text-xs text-slate-700 whitespace-nowrap">
                      {item.manufacturer || '—'}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                      {item.category}
                    </TableCell>
                    <TableCell className="text-right text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {available} <span className="font-normal text-slate-400">{item.unit || 'pcs'}</span>
                    </TableCell>
                    <TableCell className="text-right text-xs text-slate-600 whitespace-nowrap">
                      {item.reservedQuantity ?? 0}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                      {INVENTORY_CONDITION_LABELS[item.condition] || item.condition}
                    </TableCell>
                    <TableCell>
                      <div className="text-xs text-slate-800 max-w-[160px] truncate">
                        {orgRecord?.name || '—'}
                      </div>
                      {verMeta && (
                        <span className="text-[10px] text-slate-500">{verMeta.label}</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <StatusIndicator label={stockStatus.label} variant={stockStatus.variant} />
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          aria-label={`View details for ${item.partName}`}
                          onClick={() => setDetailItem(item)}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          aria-label={`Adjust stock for ${item.partName}`}
                          onClick={() => setStockItem(item)}
                        >
                          <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          aria-label={`Edit ${item.partName}`}
                          onClick={() => {
                            setEditingItem(item);
                            setFormOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-red-600 hover:bg-red-50 hover:text-red-700"
                          aria-label={`Delete ${item.partName}`}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {/* Pagination */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-600">
            <span>
              Showing page <strong>{pagination.page}</strong> of{' '}
              <strong>{pagination.totalPages}</strong> ({pagination.total} total items)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => setFilters((prev) => ({ ...prev, page: prev.page - 1 }))}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setFilters((prev) => ({ ...prev, page: prev.page + 1 }))}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Dialogs */}
      <InventoryFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        item={editingItem}
        isAdmin={isAdmin}
        organizations={organizations}
        onSaved={(_saved, isEdit) => {
          toast({
            variant: 'success',
            title: isEdit ? 'Item updated' : 'Item added',
            description: isEdit
              ? 'Inventory record has been updated.'
              : 'New spare part added to your inventory.',
          });
          loadInventory();
        }}
      />

      <StockUpdateDialog
        open={Boolean(stockItem)}
        onClose={() => setStockItem(null)}
        item={stockItem}
        onUpdated={(updated) => {
          toast({
            variant: 'success',
            title: 'Stock updated',
            description: `${updated.partName}: ${updated.quantity} total (${updated.availableQuantity ?? updated.quantity - updated.reservedQuantity} available).`,
          });
          loadInventory();
        }}
      />

      <InventoryDetailDialog
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        item={detailItem}
        organizationName={
          detailItem
            ? orgMap[
                typeof detailItem.organizationId === 'object'
                  ? detailItem.organizationId._id
                  : detailItem.organizationId
              ]?.name
            : ''
        }
        onEdit={(target) => {
          setEditingItem(target);
          setFormOpen(true);
        }}
        onAdjustStock={(target) => setStockItem(target)}
      />

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete inventory item?"
        description={
          deleteTarget
            ? `Permanently remove "${deleteTarget.partName}" from your catalog. Items with active reservations or lending agreements cannot be deleted.`
            : ''
        }
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteConfirm}
              disabled={deleting}
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Delete
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600">
          This action cannot be undone.
        </p>
      </Dialog>
    </div>
  );
}

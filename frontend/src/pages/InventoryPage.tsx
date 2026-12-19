import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  Edit3,
  Layers,
  Package,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import * as inventoryApi from '../api/inventoryApi';
import { formatApiError } from '../api/client';
import {
  formatRelativeTime,
  GENERATED_ASSETS,
  getStatusTone,
  toneTextClass,
} from '../constants/statuses';
import { ConfirmDialog, EmptyState, ErrorBanner } from '../components/common/UiFeedback';
import {
  AnimatedTableRow,
  EASE_OUT_EXPO,
  RevealImage,
  StaggerContainer,
  StaggerItem,
} from '../components/motion/MotionPrimitives';

interface InventoryFormState {
  name: string;
  partNumber: string;
  sku: string;
  category: string;
  quantityAvailable: string;
  minimumSafetyStock: string;
  unitLocation: string;
  specText: string;
}

const EMPTY_FORM: InventoryFormState = {
  name: '',
  partNumber: '',
  sku: '',
  category: 'Bearing',
  quantityAvailable: '1',
  minimumSafetyStock: '1',
  unitLocation: '',
  specText: '',
};

const CATEGORIES = [
  'all',
  'Bearing',
  'Motor',
  'Sensor',
  'Belt',
  'Valve',
  'Switch',
  'Other',
];

function getIllustrativeThumbnail(item: any): { src: string; caption: string } | null {
  if (item.imageUrl && !item.imageIsIllustrative) {
    return { src: item.imageUrl, caption: 'Catalog photograph' };
  }
  const cat = `${item.category || ''} ${item.name || ''}`.toLowerCase();
  if (cat.includes('bearing') || cat.includes('spindle')) {
    return { src: GENERATED_ASSETS.inspectionBearing, caption: 'Illustrative category image' };
  }
  if (cat.includes('hydraulic') || cat.includes('valve') || cat.includes('manifold')) {
    return { src: GENERATED_ASSETS.inventoryHydraulic, caption: 'Illustrative category image' };
  }
  if (
    cat.includes('gear') ||
    cat.includes('drive') ||
    cat.includes('transmission') ||
    cat.includes('motor')
  ) {
    return { src: GENERATED_ASSETS.inventoryGearbox, caption: 'Illustrative category image' };
  }
  return null;
}

function parseSpecLines(specText: string): Record<string, string> {
  const result: Record<string, string> = {};
  specText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k && v) result[k] = v;
      }
    });
  return result;
}

function formatSpecLines(specs?: Record<string, any>): string {
  if (!specs || typeof specs !== 'object') return '';
  return Object.entries(specs)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join('\n');
}

export default function InventoryPage() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [form, setForm] = useState<InventoryFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [stockItem, setStockItem] = useState<any | null>(null);
  const [stockQty, setStockQty] = useState('');
  const [stockSafety, setStockSafety] = useState('');
  const [stockSaving, setStockSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await inventoryApi.listInventory({
        category: category !== 'all' ? category : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        search: search.trim() || undefined,
      });
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [category, statusFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadInventory();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadInventory]);

  const summary = useMemo(() => {
    let totalUnits = 0;
    let lendableUnits = 0;
    let lowStockCount = 0;
    items.forEach((item) => {
      const qty = Number(item.quantityAvailable ?? 0);
      const safety = Number(item.minimumSafetyStock ?? 0);
      const lendable =
        item.lendableQuantity !== undefined
          ? Number(item.lendableQuantity)
          : Math.max(0, qty - safety);
      totalUnits += qty;
      lendableUnits += lendable;
      if (item.status === 'low_stock' || item.status === 'out_of_stock' || qty <= safety) {
        lowStockCount += 1;
      }
    });
    return { skus: items.length, totalUnits, lendableUnits, lowStockCount };
  }, [items]);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalMode('create');
  };

  const openEditModal = (item: any) => {
    setEditingItem(item);
    setForm({
      name: item.name || '',
      partNumber: item.partNumber || '',
      sku: item.sku || '',
      category: item.category || 'Mechanical Components',
      quantityAvailable: String(item.quantityAvailable ?? 0),
      minimumSafetyStock: String(item.minimumSafetyStock ?? 1),
      unitLocation: item.unitLocation || '',
      specText: formatSpecLines(item.technicalSpecifications),
    });
    setFormError(null);
    setModalMode('edit');
  };

  const openStockModal = (item: any) => {
    setStockItem(item);
    setStockQty(String(item.quantityAvailable ?? 0));
    setStockSafety(String(item.minimumSafetyStock ?? 1));
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.partNumber.trim()) {
      setFormError('Component name and part number are required.');
      return;
    }
    const qty = Number(form.quantityAvailable);
    const safety = Number(form.minimumSafetyStock);
    if (Number.isNaN(qty) || qty < 0 || Number.isNaN(safety) || safety < 0) {
      setFormError('Available quantity and minimum safety stock must be non-negative numbers.');
      return;
    }

    setSaving(true);
    setFormError(null);
    const payload = {
      name: form.name.trim(),
      partNumber: form.partNumber.trim(),
      sku: form.sku.trim() || form.partNumber.trim(),
      category: form.category,
      quantityAvailable: qty,
      minimumSafetyStock: safety,
      unitLocation: form.unitLocation.trim() || undefined,
      technicalSpecifications: parseSpecLines(form.specText),
    };

    try {
      if (modalMode === 'edit' && editingItem) {
        await inventoryApi.updateInventoryItem(editingItem._id || editingItem.id, payload);
      } else {
        await inventoryApi.createInventoryItem(payload);
      }
      setModalMode(null);
      setEditingItem(null);
      await loadInventory();
    } catch (err) {
      setFormError(formatApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleStockUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockItem) return;
    const qty = Number(stockQty);
    const safety = Number(stockSafety);
    if (Number.isNaN(qty) || qty < 0 || Number.isNaN(safety) || safety < 0) return;
    setStockSaving(true);
    try {
      await inventoryApi.updateInventoryStock(stockItem._id || stockItem.id, {
        quantityAvailable: qty,
        minimumSafetyStock: safety,
      });
      setStockItem(null);
      await loadInventory();
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setStockSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await inventoryApi.deleteInventoryItem(deleteTarget._id || deleteTarget.id);
      setDeleteTarget(null);
      await loadInventory();
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <StaggerContainer stagger={0.055} className="space-y-7">
      {/* Header */}
      <StaggerItem>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#64748B]">
              Spare-Part Catalog &amp; Safety Buffers
            </p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
              Inventory Management
            </h1>
            <p className="mt-1.5 text-sm text-[#64748B] max-w-2xl">
              Maintain verified spare-part stock, reserve safety buffers, and expose lendable surplus
              to nearby facilities during breakdowns.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/inventory/import"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#172B3A] bg-white hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg"
            >
              <Upload className="w-4 h-4 text-[#2457E6]" />
              <span>CSV Import</span>
            </Link>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Spare Part</span>
            </button>
          </div>
        </div>
      </StaggerItem>

      {/* Operational summary bar */}
      <StaggerItem>
        <div className="bg-white border border-[#E2E8F0] rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x divide-[#E2E8F0] shadow-xs overflow-hidden">
          <div className="p-5">
            <div className="text-xs font-medium text-[#64748B]">Catalog SKUs</div>
            <div className="mt-2 font-mono text-2xl font-semibold text-[#172B3A] tabular">
              {summary.skus}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-[#64748B]">Units on Hand</div>
            <div className="mt-2 font-mono text-2xl font-semibold text-[#172B3A] tabular">
              {summary.totalUnits}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-[#64748B]">Lendable Above Safety</div>
            <div className="mt-2 font-mono text-2xl font-semibold text-[#168A68] tabular">
              {summary.lendableUnits}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-[#64748B]">At / Below Buffer</div>
            <div
              className={`mt-2 font-mono text-2xl font-semibold tabular ${
                summary.lowStockCount > 0 ? 'text-[#E76F51]' : 'text-[#172B3A]'
              }`}
            >
              {summary.lowStockCount}
            </div>
          </div>
        </div>
      </StaggerItem>

      {/* Search & Filters */}
      <StaggerItem>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between shadow-xs">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by component name, part number, SKU, or organization..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg text-[#172B3A] placeholder:text-[#64748B] focus:bg-white focus:outline-none focus:border-[#2457E6] transition-colors"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filter:</span>
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by category"
              className="px-3 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg text-[#172B3A] focus:outline-none focus:border-[#2457E6] cursor-pointer"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'all' ? 'All Categories' : c}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by stock status"
              className="px-3 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg text-[#172B3A] focus:outline-none focus:border-[#2457E6] cursor-pointer"
            >
              <option value="all">All Stock States</option>
              <option value="available">Available</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>
            <button
              type="button"
              onClick={loadInventory}
              className="p-2 text-[#64748B] hover:text-[#172B3A] bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg cursor-pointer"
              title="Refresh inventory"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </StaggerItem>

      {error && <ErrorBanner message={error} onRetry={loadInventory} />}

      {/* Inventory Table / Catalog with smooth skeleton-to-content transition */}
      <AnimatePresence mode="wait">
        {loading ? (
          <motion.div
            key="inv-loading"
            initial={{ opacity: 0.4 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]"
          >
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-lg skeleton-shimmer shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-56 rounded skeleton-shimmer" />
                  <div className="h-3 w-40 rounded skeleton-shimmer" />
                </div>
                <div className="h-6 w-24 rounded skeleton-shimmer" />
              </div>
            ))}
          </motion.div>
        ) : error ? null : items.length === 0 ? (
          <motion.div
            key="inv-empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <EmptyState
              icon={<Package className="w-5 h-5" />}
              title="No spare parts match your current filters"
              description="Add individual industrial components or import your plant's spare-part spreadsheet via CSV to make surplus stock discoverable."
              action={
                <div className="flex items-center gap-3">
                  <Link
                    to="/inventory/import"
                    className="px-4 py-2 text-sm font-medium text-[#172B3A] bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg hover:bg-[#E8ECFC]"
                  >
                    Import CSV
                  </Link>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg cursor-pointer"
                  >
                    Add Spare Part
                  </button>
                </div>
              }
            />
          </motion.div>
        ) : (
          <motion.div
            key={`inv-list-${category}-${statusFilter}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
            className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-xs"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F7F7F2]/70 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="py-3.5 pl-5 pr-3">Component &amp; Part ID</th>
                    <th className="py-3.5 px-3">Category &amp; Bin</th>
                    <th className="py-3.5 px-3 text-right">On Hand</th>
                    <th className="py-3.5 px-3 text-right">Safety Buffer</th>
                    <th className="py-3.5 px-3 text-right">Lendable</th>
                    <th className="py-3.5 px-3">Status</th>
                    <th className="py-3.5 pl-3 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {items.map((item, idx) => {
                    const id = item._id || item.id;
                    const isExpanded = expandedId === id;
                    const qty = Number(item.quantityAvailable ?? 0);
                    const safety = Number(item.minimumSafetyStock ?? 0);
                    const lendable =
                      item.lendableQuantity !== undefined
                        ? Number(item.lendableQuantity)
                        : Math.max(0, qty - safety);
                    const statusStr =
                      item.status ||
                      (qty === 0 ? 'out_of_stock' : qty <= safety ? 'low_stock' : 'available');
                    const tone = getStatusTone(statusStr);
                    const thumb = getIllustrativeThumbnail(item);
                    const specs = item.technicalSpecifications || {};
                    const specEntries = Object.entries(specs);

                    return (
                      <AnimatedTableRow
                        key={id}
                        index={idx}
                        className="group hover:bg-[#F7F7F2]/70 transition-colors align-top"
                      >
                        <td className="py-4 pl-5 pr-3">
                          <div className="flex items-start gap-3.5">
                            {thumb ? (
                              <RevealImage
                                src={thumb.src}
                                alt={item.name}
                                containerClassName="w-12 h-12 rounded-lg border border-[#E2E8F0] bg-[#F7F7F2] shrink-0"
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-lg border border-[#E2E8F0] bg-[#F7F7F2] flex items-center justify-center text-[#64748B] shrink-0">
                                <Layers className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-[#172B3A] leading-snug">
                                {item.name}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                                <span className="font-mono text-[#172B3A]">{item.partNumber}</span>
                                {item.sku && item.sku !== item.partNumber && (
                                  <span className="font-mono">SKU {item.sku}</span>
                                )}
                                {thumb?.caption && (
                                  <span className="text-[11px] text-[#64748B]">
                                    · {thumb.caption}
                                  </span>
                                )}
                              </div>

                              {specEntries.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedId(isExpanded ? null : id)}
                                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#2457E6] hover:underline cursor-pointer"
                                >
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                      isExpanded ? 'rotate-180' : ''
                                    }`}
                                  />
                                  <span>
                                    {isExpanded
                                      ? 'Hide technical specs'
                                      : `${specEntries.length} technical specs`}
                                  </span>
                                </button>
                              )}

                              <AnimatePresence initial={false}>
                                {isExpanded && specEntries.length > 0 && (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                                    className="overflow-hidden"
                                  >
                                    <div className="mt-3 pt-3 border-t border-[#E2E8F0] grid grid-cols-2 gap-x-5 gap-y-2 text-xs">
                                      {specEntries.map(([k, v]) => (
                                        <div key={k}>
                                          <div className="text-[#64748B] capitalize">{k}</div>
                                          <div className="font-mono text-[#172B3A]">{String(v)}</div>
                                        </div>
                                      ))}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-3 text-xs text-[#64748B]">
                          <div className="font-medium text-[#172B3A]">
                            {item.category || 'Mechanical Components'}
                          </div>
                          <div className="mt-0.5">{item.unitLocation || 'Location unspecified'}</div>
                          <div className="mt-0.5 text-[11px]">
                            Updated {formatRelativeTime(item.updatedAt)}
                          </div>
                        </td>

                        <td className="py-4 px-3 text-right font-mono font-semibold text-[#172B3A]">
                          {qty}
                        </td>
                        <td className="py-4 px-3 text-right font-mono text-[#64748B]">{safety}</td>
                        <td className="py-4 px-3 text-right font-mono font-semibold text-[#168A68]">
                          {lendable}
                        </td>

                        <td className="py-4 px-3">
                          <span
                            className={`text-xs font-semibold uppercase tracking-wide ${toneTextClass(
                              tone
                            )}`}
                          >
                            {statusStr.replace(/_/g, ' ')}
                          </span>
                        </td>

                        <td className="py-4 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openStockModal(item)}
                              className="px-2.5 py-1.5 text-xs font-medium text-[#2457E6] bg-[#E8ECFC]/70 hover:bg-[#E8ECFC] rounded-md cursor-pointer"
                            >
                              Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="p-1.5 text-[#64748B] hover:text-[#172B3A] rounded-md cursor-pointer"
                              title="Edit item"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="p-1.5 text-[#64748B] hover:text-[#E76F51] rounded-md cursor-pointer"
                              title="Delete item"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </AnimatedTableRow>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add / Edit Modal */}
      <AnimatePresence>
        {modalMode && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => !saving && setModalMode(null)}
              className="fixed inset-0 bg-[#172B3A]/42 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
              className="relative z-10 w-full max-w-xl bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#172B3A]">
                  {modalMode === 'edit' ? 'Edit Spare Part' : 'Add Industrial Spare Part'}
                </h2>
                <button
                  type="button"
                  onClick={() => !saving && setModalMode(null)}
                  className="p-1 text-[#64748B] hover:text-[#172B3A] rounded-md hover:bg-[#F7F7F2] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveForm} className="p-6 overflow-y-auto space-y-4">
                {formError && (
                  <div className="p-3 rounded-lg border border-[#E76F51]/35 bg-[#E76F51]/5 text-xs text-[#E76F51]">
                    {formError}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                      Component Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="e.g. SKF 7214 BECBP Angular Contact Bearing"
                      className="w-full px-3.5 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                      Part Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.partNumber}
                      onChange={(e) => setForm({ ...form, partNumber: e.target.value })}
                      placeholder="e.g. 7214-BECBP"
                      className="w-full px-3.5 py-2 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                      Internal SKU
                    </label>
                    <input
                      type="text"
                      value={form.sku}
                      onChange={(e) => setForm({ ...form, sku: e.target.value })}
                      placeholder="Optional internal SKU"
                      className="w-full px-3.5 py-2 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                      Category
                    </label>
                    <select
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                    >
                      {CATEGORIES.filter((c) => c !== 'all').map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                      Warehouse Bin / Rack
                    </label>
                    <input
                      type="text"
                      value={form.unitLocation}
                      onChange={(e) => setForm({ ...form, unitLocation: e.target.value })}
                      placeholder="e.g. Bay 3 · Rack B-14"
                      className="w-full px-3.5 py-2 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                      Quantity Available *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.quantityAvailable}
                      onChange={(e) => setForm({ ...form, quantityAvailable: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                      Minimum Safety Stock *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.minimumSafetyStock}
                      onChange={(e) => setForm({ ...form, minimumSafetyStock: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                      Technical Specifications (one `Key: Value` per line)
                    </label>
                    <textarea
                      rows={3}
                      value={form.specText}
                      onChange={(e) => setForm({ ...form, specText: e.target.value })}
                      placeholder={'Bore Diameter: 70 mm\nOuter Diameter: 125 mm\nContact Angle: 40 deg'}
                      className="w-full px-3.5 py-2 text-xs font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                    />
                  </div>
                </div>
                <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalMode(null)}
                    disabled={saving}
                    className="px-4 py-2 text-sm font-medium text-[#64748B] bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg disabled:opacity-60 cursor-pointer"
                  >
                    {saving ? 'Saving…' : modalMode === 'edit' ? 'Save Changes' : 'Create Component'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Quick Stock Update Modal */}
      <AnimatePresence>
        {stockItem && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => !stockSaving && setStockItem(null)}
              className="fixed inset-0 bg-[#172B3A]/42 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
              className="relative z-10 w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-2xl"
            >
              <h2 className="font-display text-lg font-bold text-[#172B3A]">Update Stock Count</h2>
              <p className="mt-1 text-xs text-[#64748B]">
                {stockItem.name} (<span className="font-mono">{stockItem.partNumber}</span>)
              </p>
              <form onSubmit={handleStockUpdate} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                    Quantity Available
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                    Minimum Safety Stock Buffer
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={stockSafety}
                    onChange={(e) => setStockSafety(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:outline-none focus:border-[#2457E6]"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStockItem(null)}
                    disabled={stockSaving}
                    className="px-4 py-2 text-sm font-medium text-[#64748B] bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={stockSaving}
                    className="px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg disabled:opacity-60 cursor-pointer"
                  >
                    {stockSaving ? 'Updating…' : 'Update Stock'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Inventory Record?"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.name} (${deleteTarget.partNumber}) from your facility's active spare-part catalog? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Component"
        tone="coral"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </StaggerContainer>
  );
}

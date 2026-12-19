import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Filter,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { discoverSuppliers, listMatches, refreshMatches } from '../../api/matchingApi.js';
import { CreateReservationDialog } from '../reservations/CreateReservationDialog.jsx';
import { Badge } from '../ui/badge.jsx';
import { Button } from '../ui/button.jsx';
import { Card, CardContent } from '../ui/card.jsx';
import { EmptyState } from '../ui/empty-state.jsx';
import { ErrorBanner } from '../ui/error-banner.jsx';
import { Input } from '../ui/input.jsx';
import { Select } from '../ui/select.jsx';
import {
  COMPATIBILITY_META,
  INVENTORY_CONDITIONS,
  INVENTORY_CONDITION_LABELS,
  ORGANIZATION_TYPE_LABELS,
  PHYSICAL_CONFIRMATION_META,
} from '../../lib/constants.js';
import { formatINR, formatStatusLabel } from '../../lib/formatters.js';
import { SupplierMap } from './SupplierMap.jsx';

function hasValidCoordinates(location) {
  const coords = location?.coordinates;
  return (
    Array.isArray(coords) &&
    coords.length === 2 &&
    Number.isFinite(coords[0]) &&
    Number.isFinite(coords[1])
  );
}

function SupplierResultCard({
  supplier,
  matchDetails,
  isSelected,
  onSelect,
  onReserve,
  canReserve,
  cardRef,
}) {
  const [expanded, setExpanded] = useState(false);

  const comp = supplier.component || {};
  const compatMeta = COMPATIBILITY_META[supplier.compatibilityClassification] || {
    label: formatStatusLabel(supplier.compatibilityClassification),
    variant: 'secondary',
  };
  const stockMeta = PHYSICAL_CONFIRMATION_META[supplier.physicalConfirmationStatus] || {
    label: formatStatusLabel(supplier.physicalConfirmationStatus),
    variant: 'secondary',
  };

  const matchedSpecs = matchDetails?.matchedSpecifications || [];
  const missingSpecs = matchDetails?.missingSpecifications || [];
  const conflictingSpecs = matchDetails?.conflictingSpecifications || [];
  const engineeringNotice = matchDetails?.engineeringApprovalNotice || '';
  const scoringFactors = supplier.rankingInfo?.scoringFactors || [];
  const coordsValid = hasValidCoordinates(supplier.location);

  return (
    <div
      ref={cardRef}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`rounded-md border bg-white p-4 transition-all cursor-pointer text-left ${
        isSelected
          ? 'border-amber-500 ring-2 ring-amber-500/20 shadow-sm'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      {/* Top row: Part & Match Score */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-900 truncate">
              {comp.partName}
            </h4>
            <Badge variant={compatMeta.variant}>{compatMeta.label}</Badge>
            <Badge variant={stockMeta.variant}>{stockMeta.label}</Badge>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            {comp.partNumber && (
              <span className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded">
                PN: {comp.partNumber}
              </span>
            )}
            <span>
              Mfr: <strong className="font-medium text-slate-800">{comp.manufacturer || 'Not specified'}</strong>
            </span>
            <span>
              Condition:{' '}
              <strong className="font-medium text-slate-800">
                {INVENTORY_CONDITION_LABELS[comp.condition] || formatStatusLabel(comp.condition)}
              </strong>
            </span>
          </div>
        </div>

        {supplier.matchScore != null && (
          <div className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-center">
            <span className="block text-[10px] uppercase tracking-wide text-slate-500">
              Rank Score
            </span>
            <span className="text-sm font-bold text-slate-900">
              {Math.round(supplier.matchScore)}
              <span className="text-[11px] font-normal text-slate-500">/100</span>
            </span>
          </div>
        )}
      </div>

      {/* Organization & Metrics Strip */}
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-md bg-slate-50 border border-slate-100 px-3 py-2 text-xs">
        <div className="min-w-0">
          <span className="block text-[10px] text-slate-500">Supplier</span>
          <span className="flex items-center gap-1 font-medium text-slate-900 truncate">
            <Building2 className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="truncate">{supplier.organizationName}</span>
          </span>
          <span className="block text-[10px] text-slate-500 truncate">
            {ORGANIZATION_TYPE_LABELS[supplier.organizationType] || supplier.organizationType}
            {supplier.industrialArea ? ` · ${supplier.industrialArea}` : ''}
          </span>
        </div>

        <div>
          <span className="block text-[10px] text-slate-500">Available Stock</span>
          <span className="font-semibold text-slate-900">
            {supplier.availableShareableQuantity} {comp.unit || 'pcs'}
          </span>
          <span className="block text-[10px] text-slate-500">
            Req: {supplier.requiredQuantity} {comp.unit || 'pcs'}
          </span>
        </div>

        <div>
          <span className="block text-[10px] text-slate-500">Distance</span>
          <span className="flex items-center gap-1 font-semibold text-slate-900">
            <MapPin className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
            {supplier.distanceKm != null ? `${Number(supplier.distanceKm).toFixed(1)} km` : 'Unavailable'}
          </span>
          <span className="block text-[10px] text-slate-500">
            {coordsValid ? 'Straight-line' : 'No map coords'}
          </span>
        </div>

        <div>
          <span className="block text-[10px] text-slate-500">Unit Price</span>
          <span className="font-semibold text-slate-900">
            {comp.price != null ? formatINR(comp.price) : 'Not listed'}
          </span>
          <span className="block text-[10px] text-slate-500">
            {supplier.deliveryEtaStatus === 'unavailable'
              ? 'ETA unavailable'
              : supplier.deliveryEta || 'ETA unavailable'}
          </span>
        </div>
      </div>

      {/* Compatibility Explanation */}
      <div className="mt-3 text-xs text-slate-700">
        <p className="leading-relaxed">{supplier.explanation}</p>
      </div>

      {/* Warnings */}
      {(supplier.requiresEngineeringApproval ||
        supplier.compatibilityClassification === 'unverified_alternative' ||
        !coordsValid) && (
        <div className="mt-2.5 space-y-1.5">
          {(supplier.requiresEngineeringApproval ||
            supplier.compatibilityClassification === 'unverified_alternative') && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" aria-hidden="true" />
              <span>
                {engineeringNotice ||
                  (supplier.compatibilityClassification === 'unverified_alternative'
                    ? 'Unverified alternative: missing specifications or part number prevent confirming technical compatibility. Engineering verification required.'
                    : 'Compatible alternative: verify tolerances and mounting dimensions before installation.')}
              </span>
            </div>
          )}
          {!coordsValid && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" aria-hidden="true" />
              <span>Location coordinates unavailable — displayed in list only (not plotted on map).</span>
            </div>
          )}
        </div>
      )}

      {/* Expandable Technical Compatibility & Ranking Details + Reserve Action */}
      <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((prev) => !prev);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                Hide technical & ranking breakdown
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                View technical & ranking breakdown
              </>
            )}
          </button>

          {supplier.physicalConfirmation?.confirmedAvailableQuantity != null && (
            <span className="text-[11px] text-emerald-700 font-medium">
              Confirmed qty: {supplier.physicalConfirmation.confirmedAvailableQuantity}
            </span>
          )}
        </div>

        {canReserve && supplier.matchResultId && (
          <Button
            type="button"
            size="sm"
            variant={supplier.compatibilityClassification === 'exact' ? 'default' : 'outline'}
            disabled={(supplier.availableShareableQuantity ?? 0) <= 0}
            onClick={(e) => {
              e.stopPropagation();
              onReserve?.(supplier);
            }}
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {(supplier.availableShareableQuantity ?? 0) <= 0
              ? 'Out of Stock'
              : supplier.compatibilityClassification === 'exact'
                ? 'Reserve'
                : 'Request Reservation'}
          </Button>
        )}
      </div>

      {expanded && (
        <div
          className="mt-3 space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-[11px]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Specifications */}
          {comp.specifications && Object.keys(comp.specifications).length > 0 && (
            <div>
              <p className="font-semibold text-slate-700 mb-1">Item Specifications</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {Object.entries(comp.specifications).map(([k, v]) => (
                  <div key={k} className="rounded bg-white border border-slate-200 px-2 py-1">
                    <span className="text-slate-500">{k}: </span>
                    <span className="font-medium text-slate-900">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Compatibility Spec Breakdown */}
          {(matchedSpecs.length > 0 || missingSpecs.length > 0 || conflictingSpecs.length > 0) && (
            <div className="space-y-1.5">
              <p className="font-semibold text-slate-700">Compatibility Checks</p>
              {matchedSpecs.length > 0 && (
                <p className="text-emerald-800">
                  <strong>Matched:</strong>{' '}
                  {matchedSpecs
                    .map((m) => (typeof m === 'string' ? m : `${m.field || m.key}: ${m.value ?? m.candidateValue ?? 'match'}`))
                    .join(', ')}
                </p>
              )}
              {missingSpecs.length > 0 && (
                <p className="text-amber-800">
                  <strong>Missing / Unverified:</strong> {missingSpecs.join(', ')}
                </p>
              )}
              {conflictingSpecs.length > 0 && (
                <p className="text-red-700">
                  <strong>Conflicts:</strong>{' '}
                  {conflictingSpecs
                    .map((c) => (typeof c === 'string' ? c : `${c.field || c.key}: ${c.candidateValue} vs ${c.requiredValue}`))
                    .join(', ')}
                </p>
              )}
            </div>
          )}

          {/* Scoring Factors */}
          {scoringFactors.length > 0 && (
            <div>
              <p className="font-semibold text-slate-700 mb-1">Ranking Factors</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {scoringFactors.map((f, idx) => {
                  const factorName = f.label || formatStatusLabel(f.key);
                  const hasRaw = typeof f.rawScore === 'number' && !Number.isNaN(f.rawScore);
                  const hasWeighted =
                    typeof f.weightedContribution === 'number' &&
                    !Number.isNaN(f.weightedContribution);

                  return (
                    <div
                      key={f.key || idx}
                      className="rounded bg-white border border-slate-200 px-2.5 py-1.5 space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-600">{factorName}</span>
                        <span className="font-medium text-slate-900 whitespace-nowrap">
                          {f.available === false || !hasRaw
                            ? 'N/A'
                            : `${Math.round(f.rawScore * 100)}%`}
                          {f.available !== false && hasWeighted ? (
                            <span className="ml-1 text-[10px] font-normal text-slate-500">
                              (+{f.weightedContribution.toFixed(1)})
                            </span>
                          ) : null}
                        </span>
                      </div>
                      {f.note && <p className="text-[10px] text-slate-500">{f.note}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {supplier.rankingInfo?.heuristicNotice && (
            <p className="text-[10px] text-slate-500 italic">
              {supplier.rankingInfo.heuristicNotice}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function MatchingAndDiscoveryPanel({ requestDoc, onMatchesUpdated, toast }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [discoveryData, setDiscoveryData] = useState(null);
  const [matchesMeta, setMatchesMeta] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [reserveSupplier, setReserveSupplier] = useState(null);

  // Filters
  const [maxDistanceKm, setMaxDistanceKm] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('sufficient'); // 'all' | 'sufficient' | 'in_stock'
  const [conditionFilter, setConditionFilter] = useState('');
  const [manufacturerFilter, setManufacturerFilter] = useState('');
  const [compatibilityFilter, setCompatibilityFilter] = useState('');
  const [sortBy, setSortBy] = useState('matchScore');

  const cardRefs = useRef(new Map());

  const isConfirmed =
    requestDoc?.status === 'confirmed' &&
    requestDoc?.confirmedRequirements?.eligibleForCompatibilityMatching === true;

  const canReserve =
    isConfirmed &&
    requestDoc?.status !== 'cancelled' &&
    requestDoc?.productionRestoration?.status !== 'restored';

  const fetchDiscovery = useCallback(async () => {
    if (!requestDoc?._id || !isConfirmed) return;
    setLoading(true);
    setError(null);
    try {
      const reqQty = Number(requestDoc.confirmedRequirements?.quantity || requestDoc.quantity || 1);
      const supplierParams = {
        limit: 50,
        sortBy,
        maxDistanceKm: maxDistanceKm ? Number(maxDistanceKm) : undefined,
        minAvailableQuantity:
          availabilityFilter === 'sufficient'
            ? reqQty
            : availabilityFilter === 'in_stock'
              ? 1
              : undefined,
        manufacturer: manufacturerFilter.trim() || undefined,
        compatibility: compatibilityFilter || undefined,
      };

      const [suppliersRes, matchesRes] = await Promise.all([
        discoverSuppliers(requestDoc._id, supplierParams),
        listMatches(requestDoc._id, { limit: 100 }).catch(() => null),
      ]);

      setDiscoveryData(suppliersRes);
      setMatchesMeta(matchesRes);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [
    requestDoc?._id,
    requestDoc?.confirmedRequirements?.quantity,
    requestDoc?.quantity,
    isConfirmed,
    sortBy,
    maxDistanceKm,
    availabilityFilter,
    manufacturerFilter,
    compatibilityFilter,
  ]);

  useEffect(() => {
    fetchDiscovery();
  }, [fetchDiscovery]);

  const handleRefreshMatches = async () => {
    setRefreshing(true);
    try {
      await refreshMatches(requestDoc._id, {
        radiusKm: maxDistanceKm ? Number(maxDistanceKm) : undefined,
      });
      await fetchDiscovery();
      onMatchesUpdated?.();
      toast?.({
        variant: 'success',
        title: 'Matches recomputed',
        description: 'Supplier compatibility and ranking snapshot updated from live inventory.',
      });
    } catch (err) {
      toast?.({
        variant: 'error',
        title: 'Failed to refresh matches',
        description: err.message,
      });
    } finally {
      setRefreshing(false);
    }
  };

  // Map matchResultId -> match details from /matches (for spec breakdown & warnings)
  const matchDetailsMap = useMemo(() => {
    const map = new Map();
    const allMatches = [
      ...(matchesMeta?.matches || []),
      ...(matchesMeta?.unverifiedAlternatives || []),
    ];
    for (const m of allMatches) {
      if (m._id) map.set(String(m._id), m);
    }
    return map;
  }, [matchesMeta]);

  // Apply client-side condition filter so both list and map stay synchronized
  const filteredRecommended = useMemo(() => {
    const list = discoveryData?.suppliers || [];
    if (!conditionFilter) return list;
    return list.filter((s) => s.component?.condition === conditionFilter);
  }, [discoveryData, conditionFilter]);

  const filteredUnverified = useMemo(() => {
    const list = discoveryData?.unverifiedSuppliers || [];
    if (!conditionFilter) return list;
    return list.filter((s) => s.component?.condition === conditionFilter);
  }, [discoveryData, conditionFilter]);

  const allVisibleForMap = useMemo(
    () => [...filteredRecommended, ...filteredUnverified],
    [filteredRecommended, filteredUnverified]
  );

  // Extract unique manufacturers from current results for quick hint/reset
  const handleSelectSupplier = useCallback((id) => {
    setSelectedId(id);
    const el = cardRefs.current.get(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, []);

  if (!isConfirmed) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Confirm component requirements first"
        description="Review and confirm the extracted component specifications in the Overview & AI Identification tab before running compatibility matching and nearby supplier discovery."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Action & Staleness Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-md border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-slate-900">
            {filteredRecommended.length} compatible match{filteredRecommended.length === 1 ? '' : 'es'}
          </span>
          {filteredUnverified.length > 0 && (
            <span className="text-amber-700">
              · {filteredUnverified.length} unverified alternative{filteredUnverified.length === 1 ? '' : 's'}
            </span>
          )}
          {matchesMeta?.isStale && (
            <Badge variant="warning">Snapshot stale — inventory or requirements changed</Badge>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRefreshMatches}
          disabled={refreshing || loading}
        >
          {refreshing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Recompute Matches
        </Button>
      </div>

      {/* Synchronized Filters */}
      <Card>
        <CardContent className="p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
            <Filter className="h-3 w-3" aria-hidden="true" />
            Filter & Sort Suppliers
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label htmlFor="filter-distance" className="block text-[11px] text-slate-500 mb-1">
                Max Distance
              </label>
              <Select
                id="filter-distance"
                value={maxDistanceKm}
                onChange={(e) => setMaxDistanceKm(e.target.value)}
              >
                <option value="">Any distance</option>
                <option value="5">Within 5 km</option>
                <option value="10">Within 10 km</option>
                <option value="25">Within 25 km</option>
                <option value="50">Within 50 km</option>
                <option value="100">Within 100 km</option>
              </Select>
            </div>

            <div>
              <label htmlFor="filter-availability" className="block text-[11px] text-slate-500 mb-1">
                Availability
              </label>
              <Select
                id="filter-availability"
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value)}
              >
                <option value="sufficient">Sufficient for request</option>
                <option value="in_stock">Any in stock (&ge; 1)</option>
                <option value="all">All listed</option>
              </Select>
            </div>

            <div>
              <label htmlFor="filter-condition" className="block text-[11px] text-slate-500 mb-1">
                Condition
              </label>
              <Select
                id="filter-condition"
                value={conditionFilter}
                onChange={(e) => setConditionFilter(e.target.value)}
              >
                <option value="">All conditions</option>
                {INVENTORY_CONDITIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label htmlFor="filter-manufacturer" className="block text-[11px] text-slate-500 mb-1">
                Manufacturer
              </label>
              <Input
                id="filter-manufacturer"
                placeholder="e.g. SKF, FAG"
                value={manufacturerFilter}
                onChange={(e) => setManufacturerFilter(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="filter-compatibility" className="block text-[11px] text-slate-500 mb-1">
                Compatibility
              </label>
              <Select
                id="filter-compatibility"
                value={compatibilityFilter}
                onChange={(e) => setCompatibilityFilter(e.target.value)}
              >
                <option value="">Recommended (Exact & Alt)</option>
                <option value="exact">Exact Match only</option>
                <option value="compatible_alternative">Compatible Alt only</option>
                <option value="unverified_alternative">Unverified Alt only</option>
              </Select>
            </div>

            <div>
              <label htmlFor="filter-sort" className="block text-[11px] text-slate-500 mb-1">
                Sort By
              </label>
              <Select
                id="filter-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="matchScore">Best Match Score</option>
                <option value="distance">Nearest Distance</option>
                <option value="availableQuantity">Highest Stock</option>
                <option value="compatibility">Compatibility Tier</option>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {error && (
        <ErrorBanner
          title="Unable to load matching suppliers"
          message={error.message}
          onRetry={fetchDiscovery}
        />
      )}

      {/* Split View: Results List (left) + Interactive Map (right) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center rounded-md border border-slate-200 bg-white py-12 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin mr-2 text-amber-600" aria-hidden="true" />
              Searching verified supplier inventory…
            </div>
          ) : allVisibleForMap.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No matching suppliers found"
              description="No verified organizations currently match your active filters. Try widening the distance radius or clearing manufacturer/condition filters."
            />
          ) : (
            <>
              {filteredRecommended.length > 0 && (
                <div className="space-y-3">
                  {filteredRecommended.map((supplier) => {
                    const id = String(supplier.matchResultId || supplier.inventoryItemId);
                    return (
                      <SupplierResultCard
                        key={id}
                        supplier={supplier}
                        matchDetails={matchDetailsMap.get(String(supplier.matchResultId))}
                        isSelected={selectedId === id}
                        onSelect={() => setSelectedId(id)}
                        canReserve={canReserve}
                        onReserve={(target) => setReserveSupplier(target)}
                        cardRef={(el) => {
                          if (el) cardRefs.current.set(id, el);
                          else cardRefs.current.delete(id);
                        }}
                      />
                    );
                  })}
                </div>
              )}

              {filteredUnverified.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    <div>
                      <span className="font-semibold">
                        Unverified Alternatives ({filteredUnverified.length})
                      </span>
                      <span className="block text-[11px] text-amber-800">
                        These items share a category or partial attributes but lack confirmed technical compatibility. Do not treat as drop-in replacements without engineering review.
                      </span>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {filteredUnverified.map((supplier) => {
                      const id = String(supplier.matchResultId || supplier.inventoryItemId);
                      return (
                        <SupplierResultCard
                          key={id}
                          supplier={supplier}
                          matchDetails={matchDetailsMap.get(String(supplier.matchResultId))}
                          isSelected={selectedId === id}
                          onSelect={() => setSelectedId(id)}
                          canReserve={canReserve}
                          onReserve={(target) => setReserveSupplier(target)}
                          cardRef={(el) => {
                            if (el) cardRefs.current.set(id, el);
                            else cardRefs.current.delete(id);
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="lg:col-span-5 lg:sticky lg:top-4">
          <SupplierMap
            suppliers={allVisibleForMap}
            requesterLocation={requestDoc.location}
            selectedId={selectedId}
            onSelectSupplier={handleSelectSupplier}
            loading={loading}
          />
        </div>
      </div>

      <CreateReservationDialog
        open={Boolean(reserveSupplier)}
        onClose={() => setReserveSupplier(null)}
        initialRequest={requestDoc}
        initialSupplier={reserveSupplier}
        onCreated={(reservation) => {
          toast?.({
            variant: 'success',
            title: 'Reservation requested',
            description: `${reservation.reservationCode} sent to supplier for physical stock confirmation.`,
          });
          onMatchesUpdated?.();
          navigate(`/reservations/${reservation._id}`);
        }}
      />
    </div>
  );
}

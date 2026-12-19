import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import L from 'leaflet';
import {
  CheckCircle2,
  Compass,
  Loader2,
  MapPin,
  RefreshCw,
  Repeat2,
  ShieldCheck,
} from 'lucide-react';
import { generateMatches, listMatches, refreshMatches } from '../api/matchingApi';
import { createReservation } from '../api/reservationApi';
import { createLendingAgreement } from '../api/lendingApi';
import { formatApiError } from '../api/client';
import { generateIdempotencyKey } from '../constants/statuses';
import { ConfirmDialog, EmptyState, ErrorBanner } from './common/UiFeedback';
import { EASE_OUT_EXPO } from './motion/MotionPrimitives';

interface SupplierDiscoveryPanelProps {
  request: any;
}

const DEFAULT_CENTER: [number, number] = [21.1155, 78.9835]; // Hingna MIDC, Nagpur

function extractLatLng(loc: any): [number, number] | null {
  const coords = loc?.coordinates;
  if (Array.isArray(coords) && coords.length === 2) {
    const [lng, lat] = coords;
    if (typeof lat === 'number' && typeof lng === 'number') {
      return [lat, lng];
    }
  }
  return null;
}

export function SupplierDiscoveryPanel({ request }: SupplierDiscoveryPanelProps) {
  const navigate = useNavigate();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [matches, setMatches] = useState<any[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<any | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [actionMode, setActionMode] = useState<'reserve' | 'lend' | null>(null);
  const [actionQty, setActionQty] = useState(request?.quantity || 1);
  const [actionNotes, setActionNotes] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey('res'));

  const requestId = request._id || request.id;

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listMatches(requestId, { verifiedOnly: verifiedOnly || undefined });
      setMatches(data);
      setSelectedMatch((prev: any) => {
        if (prev && data.some((d: any) => d._id === prev._id)) return prev;
        return data[0] || null;
      });
    } catch (err) {
      setError(formatApiError(err, 'Unable to load supplier matches.').message);
    } finally {
      setLoading(false);
    }
  }, [requestId, verifiedOnly]);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  const handleGenerateOrRefresh = async (isRefresh: boolean) => {
    setRefreshing(true);
    setError(null);
    try {
      const data = isRefresh
        ? await refreshMatches(requestId)
        : await generateMatches(requestId);
      setMatches(data || []);
      setSelectedMatch(data?.[0] || null);
    } catch (err) {
      setError(formatApiError(err, 'Unable to generate supplier matches.').message);
    } finally {
      setRefreshing(false);
    }
  };

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const origin = extractLatLng(request?.organizationLocation) || DEFAULT_CENTER;

    const map = L.map(mapContainerRef.current, {
      center: origin,
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 18,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Update markers & connecting corridors with smooth pop-in & fly-to transitions
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const origin = extractLatLng(request?.organizationLocation) || DEFAULT_CENTER;

    // Requesting Factory Marker
    const factoryIcon = L.divIcon({
      className: '',
      html: `<div class="tether-map-pin" style="position:relative;width:18px;height:18px;border-radius:50%;background:#E76F51;border:3px solid #FFFFFF;box-shadow:0 2px 10px rgba(23,43,58,0.28);"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
    L.marker(origin, { icon: factoryIcon })
      .bindPopup(
        `<strong>${request.organizationName || 'Requesting Factory'}</strong><br/>Affected Facility`
      )
      .addTo(layer);

    const bounds = L.latLngBounds([origin]);

    matches.forEach((m, idx) => {
      const pos = extractLatLng(m.location);
      if (!pos) return;
      bounds.extend(pos);
      const isSelected = selectedMatch?._id === m._id;

      // Connecting corridor line
      L.polyline([origin, pos], {
        color: isSelected ? '#2457E6' : '#94A3B8',
        weight: isSelected ? 2.8 : 1.4,
        dashArray: isSelected ? undefined : '5, 6',
        opacity: isSelected ? 0.9 : 0.42,
      }).addTo(layer);

      const pinColor = isSelected ? '#2457E6' : '#168A68';
      const size = isSelected ? 24 : 18;
      const pulseRing = isSelected
        ? `<span class="tether-map-pulse" style="position:absolute;inset:-4px;border-radius:50%;border:2px solid #2457E6;"></span>`
        : '';

      const supplierIcon = L.divIcon({
        className: '',
        html: `<div class="tether-map-pin" style="animation-delay:${Math.min(
          idx * 45,
          240
        )}ms;position:relative;width:${size}px;height:${size}px;border-radius:50%;background:${pinColor};border:3px solid #FFFFFF;box-shadow:0 3px 12px rgba(23,43,58,0.28);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:700;font-family:JetBrains Mono,monospace;">${pulseRing}${
          m.matchRank || ''
        }</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker(pos, { icon: supplierIcon }).addTo(layer);
      marker.on('click', () => setSelectedMatch(m));
      marker.bindTooltip(`${m.supplierName} (${m.distanceKm ?? '—'} km)`, {
        direction: 'top',
        offset: [0, -10],
      });
    });

    const selectedPos = selectedMatch ? extractLatLng(selectedMatch.location) : null;
    if (selectedPos) {
      map.flyTo(selectedPos, 13, { duration: 0.78, easeLinearity: 0.25 });
    } else if (matches.length > 0) {
      map.fitBounds(bounds.pad(0.28), { maxZoom: 13 });
    }
  }, [matches, selectedMatch, request]);

  const handleConfirmAction = async () => {
    if (!selectedMatch || !actionMode) return;
    setActionBusy(true);
    setError(null);
    try {
      if (actionMode === 'reserve' || actionMode === 'lend') {
        const resv = await createReservation(
          {
            emergencyRequestId: requestId,
            emergencyRequestNumber: request.requestNumber,
            matchResultId: selectedMatch._id,
            inventoryItemId: selectedMatch.inventoryItemId,
            supplierOrganizationId: selectedMatch.supplierOrganizationId,
            supplierOrganizationName: selectedMatch.supplierName,
            componentName: selectedMatch.componentName,
            partNumber: selectedMatch.partNumber,
            requestedQuantity: actionQty,
            reservationType: actionMode === 'lend' ? 'lending_candidate' : 'emergency_hold',
            engineeringApprovalConfirmed: Boolean(selectedMatch.requiresEngineeringApproval),
            engineeringApprovalNotes: selectedMatch.requiresEngineeringApproval
              ? 'Confirmed by engineer during supplier selection'
              : undefined,
            notes: actionNotes.trim() || undefined,
          },
          idempotencyKey
        );
        setActionMode(null);
        setIdempotencyKey(generateIdempotencyKey('res'));
        navigate(`/reservations/${resv._id || resv.id}`);
      }
    } catch (err) {
      setError(formatApiError(err, 'Unable to submit request to partner facility.').message);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172B3A] cursor-pointer">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
              className="accent-[#2457E6] rounded"
            />
            <span>Verified partner organizations only</span>
          </label>
          <span className="font-mono text-xs text-[#64748B]">
            {matches.length} matching {matches.length === 1 ? 'facility' : 'facilities'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => handleGenerateOrRefresh(matches.length > 0)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] disabled:opacity-60 rounded-lg shadow-xs cursor-pointer"
        >
          {refreshing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          <span>{matches.length > 0 ? 'Refresh Matches' : 'Generate Matches'}</span>
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadMatches} />}

      {/* Map + Contextual Detail Panel (Map ALWAYS stays visible & unobstructed) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
            <div ref={mapContainerRef} className="w-full h-[360px] sm:h-[410px]" />
            <div className="px-4 py-2.5 border-t border-[#E2E8F0] bg-[#F7F7F2] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#E76F51]" />
                  Requesting Factory
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2457E6]" />
                  Selected Supplier
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#168A68]" />
                  Compatible Facility
                </span>
              </div>
              <span>Click any marker to inspect match details</span>
            </div>
          </div>

          {/* Ranked Supplier List with smooth highlight indicator */}
          {loading ? (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
              <div className="h-16 rounded-lg skeleton-shimmer" />
              <div className="h-16 rounded-lg skeleton-shimmer" />
            </div>
          ) : matches.length === 0 ? (
            <EmptyState
              icon={<Compass className="w-5 h-5" />}
              title="No supplier matches generated yet"
              description="Generate compatibility matches against verified regional factories, suppliers, and warehouses."
              action={
                <button
                  type="button"
                  onClick={() => handleGenerateOrRefresh(false)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#2457E6] rounded-lg cursor-pointer"
                >
                  Generate Matches
                </button>
              }
            />
          ) : (
            <div className="bg-white border border-[#E2E8F0] rounded-2xl divide-y divide-[#E2E8F0] overflow-hidden shadow-xs">
              {matches.map((m, idx) => {
                const active = selectedMatch?._id === m._id;
                return (
                  <motion.button
                    key={m._id}
                    type="button"
                    onClick={() => setSelectedMatch(m)}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.28,
                      delay: Math.min(idx, 8) * 0.04,
                      ease: EASE_OUT_EXPO,
                    }}
                    className={`relative w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                      active ? 'bg-[#E8ECFC]/50' : 'hover:bg-[#F7F7F2]/80'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="supplier-match-active"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="pointer-events-none absolute inset-y-2 left-1.5 w-1 rounded-full bg-[#2457E6]"
                      />
                    )}
                    <div className="flex items-start justify-between gap-3 pl-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-[#2457E6]">
                            #{m.matchRank || '—'}
                          </span>
                          <span className="font-semibold text-[#172B3A] truncate">
                            {m.supplierName}
                          </span>
                          {m.verificationStatus === 'verified' && (
                            <ShieldCheck className="w-3.5 h-3.5 text-[#168A68] shrink-0" />
                          )}
                        </div>
                        <div className="mt-1 font-mono text-xs text-[#64748B]">
                          {m.partNumber} · {m.componentName}
                        </div>
                      </div>

                      <div className="text-right shrink-0 font-mono text-xs">
                        <div className="font-semibold text-[#172B3A]">
                          {m.distanceKm != null ? `${m.distanceKm} km` : '—'}
                        </div>
                        {typeof m.compatibilityScore === 'number' && (
                          <div className="text-[#168A68]">{m.compatibilityScore}% fit</div>
                        )}
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Contextual Match Detail Panel (5 cols) — Smooth AnimatePresence transitions */}
        <div className="lg:col-span-5">
          <AnimatePresence mode="wait">
            {selectedMatch ? (
              <motion.div
                key={selectedMatch._id}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#2457E6]">
                      RANK #{selectedMatch.matchRank || 1}
                    </span>
                    <span
                      className={
                        selectedMatch.verificationStatus === 'verified'
                          ? 'text-[#168A68] font-medium inline-flex items-center gap-1'
                          : 'text-[#64748B]'
                      }
                    >
                      {selectedMatch.verificationStatus === 'verified' && (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      {selectedMatch.verificationStatus || 'Unverified'}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-[#172B3A]">
                    {selectedMatch.supplierName}
                  </h3>
                  {selectedMatch.address && (
                    <p className="mt-1 text-xs text-[#64748B] flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#94A3B8]" />
                      <span>{selectedMatch.address}</span>
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-3 p-3.5 bg-[#F7F7F2] rounded-xl border border-[#E2E8F0] text-center">
                  <div>
                    <div className="text-[11px] text-[#64748B]">Distance</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-[#172B3A]">
                      {selectedMatch.distanceKm != null ? `${selectedMatch.distanceKm} km` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">Available Stock</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-[#168A68]">
                      {selectedMatch.quantityAvailable ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">Risk Level</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-[#172B3A] capitalize">
                      {selectedMatch.riskLevel || '—'}
                    </div>
                  </div>
                </div>

                {selectedMatch.matchExplanation && (
                  <div>
                    <div className="text-xs font-semibold text-[#172B3A]">Match Explanation</div>
                    <p className="mt-1 text-xs text-[#64748B] leading-relaxed">
                      {selectedMatch.matchExplanation}
                    </p>
                  </div>
                )}

                {Array.isArray(selectedMatch.compatibleSpecs) &&
                  selectedMatch.compatibleSpecs.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold text-[#172B3A] mb-2">
                        Engineering Compatibility Check
                      </div>
                      <div className="border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] text-xs">
                        {selectedMatch.compatibleSpecs.map((spec: any, idx: number) => (
                          <motion.div
                            key={idx}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.24,
                              delay: idx * 0.04,
                              ease: EASE_OUT_EXPO,
                            }}
                            className="px-3.5 py-2 flex items-center justify-between gap-2"
                          >
                            <span className="text-[#64748B]">{spec.field}</span>
                            <span
                              className={`font-mono font-medium ${
                                spec.exact === false ? 'text-[#E76F51]' : 'text-[#172B3A]'
                              }`}
                            >
                              {spec.matched}
                            </span>
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  )}

                <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActionQty(request?.quantity || 1);
                      setActionNotes('');
                      setActionMode('reserve');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg shadow-xs cursor-pointer"
                  >
                    <span>Reserve Component</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionQty(request?.quantity || 1);
                      setActionNotes('');
                      setActionMode('lend');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#172B3A] bg-[#F7F7F2] hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg cursor-pointer"
                  >
                    <Repeat2 className="w-3.5 h-3.5 text-[#2457E6]" />
                    <span>Request Lending</span>
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="empty-supplier"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <EmptyState
                  title="Select a matching facility"
                  description="Choose a supplier pin on the map or from the ranked list to inspect compatibility tolerances and initiate a reservation or lending request."
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Reservation / Lending Action Dialog */}
      <ConfirmDialog
        open={Boolean(actionMode)}
        title={
          actionMode === 'reserve'
            ? 'Create Emergency Stock Reservation'
            : 'Request Replacement-Backed Lending'
        }
        description={
          selectedMatch
            ? `Submit a ${
                actionMode === 'reserve' ? 'reservation hold' : 'lending request'
              } for ${selectedMatch.partNumber} with ${selectedMatch.supplierName}.`
            : ''
        }
        confirmLabel={actionMode === 'reserve' ? 'Submit Reservation' : 'Submit Lending Request'}
        busy={actionBusy}
        onCancel={() => setActionMode(null)}
        onConfirm={handleConfirmAction}
      >
        <div className="space-y-3">
          <div>
            <label
              htmlFor="match-action-qty"
              className="block text-xs font-medium text-[#172B3A] mb-1"
            >
              Quantity
            </label>
            <input
              id="match-action-qty"
              type="number"
              min={1}
              value={actionQty}
              onChange={(e) => setActionQty(Math.max(1, Number(e.target.value) || 1))}
              className="w-28 px-3 py-2 text-sm font-mono border border-[#E2E8F0] rounded-lg outline-none focus:border-[#2457E6]"
            />
          </div>
          <div>
            <label
              htmlFor="match-action-notes"
              className="block text-xs font-medium text-[#172B3A] mb-1"
            >
              Dispatch / Handover Notes
            </label>
            <textarea
              id="match-action-notes"
              rows={2}
              value={actionNotes}
              onChange={(e) => setActionNotes(e.target.value)}
              placeholder="Optional courier dock instructions or tolerance notes"
              className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg outline-none focus:border-[#2457E6]"
            />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}

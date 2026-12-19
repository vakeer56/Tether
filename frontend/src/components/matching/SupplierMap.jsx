import { useCallback, useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2, LocateFixed, MapPinOff } from 'lucide-react';
import { Button } from '../ui/button.jsx';
import { COMPATIBILITY_META, ORGANIZATION_TYPE_LABELS } from '../../lib/constants.js';
import { formatINR } from '../../lib/formatters.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getValidLatLng(location) {
  const coords = location?.coordinates;
  if (!Array.isArray(coords) || coords.length !== 2) return null;
  const [lng, lat] = coords;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return null;
  return [lat, lng];
}

function buildMarkerIcon(classification, isSelected) {
  let fill = '#0284c7'; // compatible_alternative -> sky-600
  if (classification === 'exact') fill = '#059669'; // emerald-600
  if (classification === 'unverified_alternative') fill = '#d97706'; // amber-600

  const size = isSelected ? 22 : 16;
  const ring = isSelected
    ? 'box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.38), 0 2px 6px rgba(15, 23, 42, 0.35);'
    : 'box-shadow: 0 1px 4px rgba(15, 23, 42, 0.35);';

  return L.divIcon({
    className: 'tether-supplier-marker',
    html: `<div style="
      width:${size}px;
      height:${size}px;
      border-radius:9999px;
      background:${fill};
      border:2.5px solid #ffffff;
      ${ring}
      transition: transform 0.15s ease;
    "></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2) - 4],
  });
}

function buildOriginIcon() {
  return L.divIcon({
    className: 'tether-origin-marker',
    html: `<div style="
      width:18px;
      height:18px;
      border-radius:4px;
      transform:rotate(45deg);
      background:#0f172a;
      border:2.5px solid #ffffff;
      box-shadow:0 2px 6px rgba(15,23,42,0.4);
    "></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -12],
  });
}

function buildPopupHtml(supplier) {
  const comp = supplier.component || {};
  const compatLabel =
    COMPATIBILITY_META[supplier.compatibilityClassification]?.label ||
    supplier.compatibilityClassification;
  const orgType =
    ORGANIZATION_TYPE_LABELS[supplier.organizationType] || supplier.organizationType || '';
  const distanceText =
    supplier.distanceKm != null ? `${Number(supplier.distanceKm).toFixed(1)} km` : 'Distance unavailable';
  const priceText = comp.price != null ? formatINR(comp.price) : 'Price not listed';

  return `
    <div style="min-width:210px;font-family:system-ui,-apple-system,sans-serif;font-size:12px;line-height:1.4;color:#0f172a;">
      <div style="font-weight:600;font-size:13px;">${escapeHtml(supplier.organizationName)}</div>
      <div style="color:#64748b;font-size:11px;margin-bottom:6px;">
        ${escapeHtml(orgType)}${supplier.industrialArea ? ` · ${escapeHtml(supplier.industrialArea)}` : ''}
      </div>
      <div style="border-top:1px solid #e2e8f0;padding-top:6px;margin-top:4px;">
        <div style="font-weight:600;">${escapeHtml(comp.partName)}</div>
        ${comp.partNumber ? `<div style="font-family:monospace;font-size:11px;color:#475569;">PN: ${escapeHtml(comp.partNumber)}</div>` : ''}
      </div>
      <div style="display:flex;justify-content:space-between;gap:8px;margin-top:6px;font-size:11px;">
        <span><strong>${escapeHtml(supplier.availableShareableQuantity)}</strong> ${escapeHtml(comp.unit || 'pcs')} avail</span>
        <span>${escapeHtml(distanceText)}</span>
      </div>
      <div style="display:flex;justify-content:space-between;gap:8px;margin-top:4px;font-size:11px;color:#475569;">
        <span>${escapeHtml(compatLabel)}</span>
        <span>${escapeHtml(priceText)}</span>
      </div>
    </div>
  `;
}

export function SupplierMap({
  suppliers = [],
  requesterLocation = null,
  selectedId = null,
  onSelectSupplier,
  loading = false,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const markersByIdRef = useRef(new Map());

  const mappableSuppliers = useMemo(
    () =>
      suppliers
        .map((s) => ({ supplier: s, latLng: getValidLatLng(s.location) }))
        .filter((entry) => entry.latLng !== null),
    [suppliers]
  );

  const unmappableCount = suppliers.length - mappableSuppliers.length;
  const originLatLng = useMemo(() => getValidLatLng(requesterLocation), [requesterLocation]);

  const fitToResults = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const points = mappableSuppliers.map((m) => m.latLng);
    if (originLatLng) {
      points.push(originLatLng);
    }

    if (points.length === 0) return;

    if (points.length === 1) {
      map.setView(points[0], 14, { animate: true });
      return;
    }

    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14, animate: true });
  }, [mappableSuppliers, originLatLng]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter = originLatLng || [21.0955, 78.9902];
    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markersByIdRef.current.clear();
    };
  }, []);

  // Render markers whenever suppliers or origin change
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    markersByIdRef.current.clear();

    if (originLatLng) {
      L.marker(originLatLng, { icon: buildOriginIcon(), zIndexOffset: 500 })
        .bindPopup(
          '<div style="font-family:system-ui,sans-serif;font-size:12px;"><strong>Breakdown Location</strong><div style="color:#64748b;font-size:11px;">Requesting factory</div></div>'
        )
        .addTo(layerGroup);
    }

    for (const { supplier, latLng } of mappableSuppliers) {
      const id = String(supplier.matchResultId || supplier.inventoryItemId);
      const isSelected = selectedId === id;
      const marker = L.marker(latLng, {
        icon: buildMarkerIcon(supplier.compatibilityClassification, isSelected),
        zIndexOffset: isSelected ? 1000 : 100,
      });

      marker.bindPopup(buildPopupHtml(supplier), { maxWidth: 260 });
      marker.on('click', () => {
        onSelectSupplier?.(id);
      });

      marker.addTo(layerGroup);
      markersByIdRef.current.set(id, marker);
    }

    fitToResults();
  }, [mappableSuppliers, originLatLng, fitToResults, onSelectSupplier]);

  // Update selected marker highlight & open popup when selectedId changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const { supplier } of mappableSuppliers) {
      const id = String(supplier.matchResultId || supplier.inventoryItemId);
      const marker = markersByIdRef.current.get(id);
      if (!marker) continue;

      const isSelected = selectedId === id;
      marker.setIcon(buildMarkerIcon(supplier.compatibilityClassification, isSelected));
      marker.setZIndexOffset(isSelected ? 1000 : 100);

      if (isSelected) {
        map.panTo(marker.getLatLng(), { animate: true });
        marker.openPopup();
      }
    }
  }, [selectedId, mappableSuppliers]);

  return (
    <div className="rounded-md border border-slate-200 bg-white overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 bg-slate-50">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">Supplier Discovery Map</h3>
          <p className="text-[11px] text-slate-500">
            {mappableSuppliers.length} mapped supplier{mappableSuppliers.length === 1 ? '' : 's'}
            {originLatLng ? ' · Breakdown origin shown' : ''}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={fitToResults}
          disabled={mappableSuppliers.length === 0 && !originLatLng}
          className="h-7 px-2.5 text-[11px]"
        >
          <LocateFixed className="h-3 w-3" aria-hidden="true" />
          Fit to results
        </Button>
      </div>

      <div className="relative h-[360px] lg:h-[480px] w-full bg-slate-100">
        <div ref={containerRef} className="h-full w-full z-0" />

        {loading && (
          <div className="absolute inset-0 z-[400] flex items-center justify-center bg-white/75 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" aria-hidden="true" />
              Loading supplier locations…
            </div>
          </div>
        )}

        {!loading && mappableSuppliers.length === 0 && (
          <div className="absolute inset-0 z-[350] flex flex-col items-center justify-center bg-slate-50/90 px-6 text-center pointer-events-none">
            <MapPinOff className="h-6 w-6 text-slate-400 mb-2" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-700">
              {suppliers.length === 0
                ? 'No matching suppliers to display on map'
                : 'No supplier coordinates available'}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 max-w-xs">
              {suppliers.length === 0
                ? 'Adjust your filters or refresh matching to search eligible nearby inventory.'
                : 'Suppliers without verified coordinates remain listed on the left without a map pin.'}
            </p>
          </div>
        )}
      </div>

      {/* Compact legend + unmappable notice */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3.5 py-2 text-[11px] text-slate-600 bg-white">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            Exact
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
            Compatible Alt
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
            Unverified
          </span>
          {originLatLng && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rotate-45 bg-slate-900" />
              Origin
            </span>
          )}
        </div>
        {unmappableCount > 0 && (
          <span className="text-amber-700">
            {unmappableCount} supplier{unmappableCount === 1 ? '' : 's'} without coordinates (list only)
          </span>
        )}
      </div>
    </div>
  );
}

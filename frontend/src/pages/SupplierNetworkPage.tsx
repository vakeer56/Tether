import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Building2, Compass, MapPin, Plus, ShieldCheck } from 'lucide-react';
import { listEmergencyRequests, getEmergencyRequest } from '../api/emergencyRequestApi';
import { listOrganizations } from '../api/organizationApi';
import { formatApiError } from '../api/client';
import { SupplierDiscoveryPanel } from '../components/SupplierDiscoveryPanel';
import { ErrorBanner } from '../components/common/UiFeedback';
import { StaggerContainer, StaggerItem } from '../components/motion/MotionPrimitives';
import { EMERGENCY_STATUS_LABELS, ORG_TYPE_LABELS } from '../constants/statuses';

function RegionalNetworkMap({ organizations }: { organizations: any[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [21.0955, 78.9902], // Hingna MIDC, Nagpur
      zoom: 11,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds = L.latLngBounds([]);

    organizations.forEach((org) => {
      const coords = org.location?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const latLng: [number, number] = [Number(coords[1]), Number(coords[0])];
      if (!Number.isFinite(latLng[0]) || !Number.isFinite(latLng[1])) return;

      bounds.extend(latLng);
      const color =
        org.type === 'dealer'
          ? '#168A68'
          : org.type === 'repair_shop'
            ? '#E76F51'
            : '#2457E6';

      const marker = L.circleMarker(latLng, {
        radius: 8,
        fillColor: color,
        color: '#FFFFFF',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      });
      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;font-size:12px;">
          <strong>${org.name}</strong><br/>
          <span>${ORG_TYPE_LABELS[org.type] || org.type}</span><br/>
          <span style="color:#64748B;">${org.address || ''}</span>
        </div>`
      );
      marker.addTo(layer);
    });

    if (bounds.isValid()) {
      map.fitBounds(bounds.pad(0.25), { maxZoom: 13 });
    }
  }, [organizations]);

  return (
    <div
      ref={containerRef}
      className="w-full h-80 rounded-xl border border-[#E2E8F0] overflow-hidden z-0"
    />
  );
}

export default function SupplierNetworkPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get('requestId') || '';

  const [requests, setRequests] = useState<any[]>([]);
  const [selectedRequest, setSelectedRequest] = useState<any | null>(null);
  const [organizations, setOrganizations] = useState<any[]>([]);
  const [orgTypeFilter, setOrgTypeFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reqRes, orgRes] = await Promise.all([
        listEmergencyRequests({ limit: 30 }),
        listOrganizations({ verificationStatus: 'verified' }),
      ]);
      const reqItems = reqRes.items || [];
      setRequests(reqItems);
      setOrganizations(Array.isArray(orgRes) ? orgRes : []);

      if (reqItems.length > 0) {
        const target =
          reqItems.find((r: any) => (r._id || r.id) === requestedId) ||
          reqItems.find((r: any) => r.status === 'confirmed' || r.rawStatus === 'confirmed') ||
          reqItems[0];
        const full = await getEmergencyRequest(target._id || target.id);
        setSelectedRequest(full);
      } else {
        setSelectedRequest(null);
      }
    } catch (err) {
      setError(formatApiError(err, 'Unable to load supplier network data.').message);
    } finally {
      setLoading(false);
    }
  }, [requestedId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectRequest = async (id: string) => {
    if (!id) {
      setSelectedRequest(null);
      return;
    }
    setSearchParams({ requestId: id }, { replace: true });
    try {
      const full = await getEmergencyRequest(id);
      setSelectedRequest(full);
    } catch (err) {
      setError(formatApiError(err, 'Unable to load selected emergency request.').message);
    }
  };

  const isSelectedConfirmed = Boolean(
    selectedRequest &&
      (selectedRequest.rawStatus === 'confirmed' ||
        selectedRequest.status === 'confirmed' ||
        selectedRequest.confirmedAt)
  );

  const filteredOrgs = organizations.filter(
    (o) => orgTypeFilter === 'all' || (o.type || o.organizationType) === orgTypeFilter
  );

  return (
    <StaggerContainer className="space-y-6">
      {/* Header */}
      <StaggerItem className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2E8F0] pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-[#2457E6]">
            <Compass className="w-3.5 h-3.5" />
            <span>Regional Recovery &amp; Compatibility Network</span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A]">
            Supplier Network &amp; Discovery
          </h1>
          <p className="mt-1 text-sm text-[#64748B] max-w-2xl">
            Discover nearby verified factories, spare-part dealers, warehouses, and repair shops,
            or run two-stage compatibility matching for a confirmed emergency request.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {requests.length > 0 && (
            <select
              aria-label="Select emergency request for supplier matching"
              value={selectedRequest?._id || ''}
              onChange={(e) => handleSelectRequest(e.target.value)}
              className="px-3.5 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#172B3A] outline-none focus:border-[#2457E6] max-w-xs"
            >
              {requests.map((r) => (
                <option key={r._id || r.id} value={r._id || r.id}>
                  {r.requestNumber || r.requestId} · {r.componentName || r.machineName || 'Request'} (
                  {EMERGENCY_STATUS_LABELS[r.status] || r.status})
                </option>
              ))}
            </select>
          )}
          <Link
            to="/emergency-requests/new"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Emergency Request</span>
          </Link>
        </div>
      </StaggerItem>

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
          <div className="h-6 w-64 rounded skeleton-shimmer" />
          <div className="h-72 rounded-xl skeleton-shimmer" />
        </div>
      ) : selectedRequest && isSelectedConfirmed ? (
        <StaggerItem className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#64748B]">
              Matching for Confirmed Request:{' '}
              <span className="font-mono font-semibold text-[#172B3A]">
                {selectedRequest.requestNumber || selectedRequest.requestId}
              </span>
              {' · '}
              <span className="text-[#172B3A] font-medium">
                {selectedRequest.componentName || 'Component'} ({selectedRequest.partNumber || 'Spec match'})
              </span>
            </div>
            <Link
              to={`/emergency-requests/${selectedRequest._id || selectedRequest.id}`}
              className="text-xs font-semibold text-[#2457E6] hover:underline"
            >
              View Request Timeline →
            </Link>
          </div>
          <SupplierDiscoveryPanel request={selectedRequest} />
        </StaggerItem>
      ) : (
        <>
          {/* Clear guidance when no confirmed emergency request is selected yet */}
          <StaggerItem>
            <div className="bg-white border border-[#2457E6]/30 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4 shadow-xs">
              <div>
                <h2 className="font-display text-base font-bold text-[#172B3A]">
                  {selectedRequest
                    ? 'Confirm component specifications to unlock compatibility matching'
                    : 'Create & confirm an emergency request to match compatible stock'}
                </h2>
                <p className="mt-1 text-sm text-[#64748B] max-w-2xl">
                  To protect private industrial inventories, Tether only queries and ranks partner
                  spare stock for human-confirmed emergency requests. You can browse verified
                  network facilities below right now.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {selectedRequest ? (
                  <Link
                    to={`/ai-identify?requestId=${selectedRequest._id || selectedRequest.id}`}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg"
                  >
                    <span>Review &amp; Confirm in AI Identify →</span>
                  </Link>
                ) : (
                  <Link
                    to="/ai-identify"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg"
                  >
                    <span>Start AI Identification →</span>
                  </Link>
                )}
              </div>
            </div>
          </StaggerItem>

          {/* Verified Regional Facility Directory & Interactive Leaflet Map */}
          <StaggerItem className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#172B3A]">
                  Verified Regional Network Facilities ({filteredOrgs.length})
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Authorized partner facilities on the Tether network (private inventory quantities
                  are never exposed without a confirmed match).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'factory', label: 'Factories' },
                  { id: 'dealer', label: 'Dealers' },
                  { id: 'warehouse', label: 'Warehouses' },
                  { id: 'repair_shop', label: 'Repair Shops' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrgTypeFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      orgTypeFilter === tab.id
                        ? 'bg-[#2457E6] text-white border-[#2457E6]'
                        : 'bg-[#F7F7F2] text-[#64748B] border-[#E2E8F0] hover:text-[#172B3A]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <RegionalNetworkMap organizations={filteredOrgs} />

            {filteredOrgs.length === 0 ? (
              <p className="text-sm text-[#64748B] text-center py-6">
                No verified partner organizations match this filter yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredOrgs.map((org) => (
                  <div
                    key={org._id || org.id}
                    className="p-4 rounded-xl border border-[#E2E8F0] bg-[#F7F7F2]/50 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-display text-sm font-semibold text-[#172B3A]">
                        {org.name}
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#168A68] shrink-0">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verified
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs text-[#2457E6] font-medium">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{ORG_TYPE_LABELS[org.type] || org.type}</span>
                    </div>
                    <div className="flex items-start gap-1.5 text-xs text-[#64748B]">
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{org.address}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </StaggerItem>
        </>
      )}
    </StaggerContainer>
  );
}

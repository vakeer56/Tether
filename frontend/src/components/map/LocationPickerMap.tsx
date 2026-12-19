import { useEffect, useRef } from 'react';
import L from 'leaflet';

interface LocationPickerMapProps {
  /** GeoJSON order: [longitude, latitude] */
  coordinates: [number, number];
  interactive?: boolean;
  onChange?: (coords: [number, number]) => void;
  heightClass?: string;
}

export default function LocationPickerMap({
  coordinates,
  interactive = true,
  onChange,
  heightClass = 'h-64',
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  const [lng, lat] = coordinates;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 13,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.circleMarker([lat, lng], {
      radius: 9,
      color: '#2457E6',
      weight: 3,
      fillColor: '#FFFFFF',
      fillOpacity: 1,
    }).addTo(map);

    if (interactive && onChange) {
      map.on('click', (ev: L.LeafletMouseEvent) => {
        const nextLng = Number(ev.latlng.lng.toFixed(6));
        const nextLat = Number(ev.latlng.lat.toFixed(6));
        marker.setLatLng([nextLat, nextLng]);
        onChange([nextLng, nextLat]);
      });
    }

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Initialize once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      markerRef.current.setLatLng([lat, lng]);
      mapRef.current.panTo([lat, lng], { animate: true, duration: 0.35 });
    }
  }, [lat, lng]);

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        className={`w-full ${heightClass} rounded-xl border border-[#E2E8F0] overflow-hidden z-0`}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
        <span>
          {interactive
            ? 'Click anywhere on the map to position your industrial facility.'
            : 'Registered industrial facility location.'}
        </span>
        <span className="font-mono text-[#172B3A]">
          GeoJSON [{lng.toFixed(4)}, {lat.toFixed(4)}]
        </span>
      </div>
    </div>
  );
}

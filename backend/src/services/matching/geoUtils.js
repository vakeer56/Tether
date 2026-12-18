const EARTH_RADIUS_KM = 6371.0088;

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Validates GeoJSON [longitude, latitude] coordinates.
 */
export function isValidGeoJsonCoordinates(coords) {
  return (
    Array.isArray(coords) &&
    coords.length === 2 &&
    Number.isFinite(coords[0]) &&
    Number.isFinite(coords[1]) &&
    coords[0] >= -180 &&
    coords[0] <= 180 &&
    coords[1] >= -90 &&
    coords[1] <= 90
  );
}

/**
 * Calculates great-circle straight-line distance in kilometers between two GeoJSON
 * [longitude, latitude] coordinate pairs using the Haversine formula.
 * Note: This is straight-line geographic distance, NOT road distance or delivery ETA.
 */
export function calculateHaversineDistanceKm(coordsA, coordsB) {
  if (!isValidGeoJsonCoordinates(coordsA) || !isValidGeoJsonCoordinates(coordsB)) {
    throw new Error('Invalid GeoJSON [longitude, latitude] coordinates');
  }

  const [lon1, lat1] = coordsA;
  const [lon2, lat2] = coordsB;

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(3));
}

/**
 * Extracts a coarse non-private area label (e.g. "Hingna MIDC, Nagpur") from an
 * organization's address without exposing exact internal bay/plot contact details.
 */
export function extractApproximateArea(address = '') {
  const parts = String(address)
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) return parts[0] || '';
  return parts.slice(1).join(', ');
}

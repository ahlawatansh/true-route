import type { PlacePoint } from '../types';

interface PhotonFeature {
  properties: {
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    suburb?: string;
    city?: string;
    county?: string;
    state?: string;
    postcode?: string;
    country?: string;
  };
  geometry: {
    coordinates: [number, number]; // [lng, lat]
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

const INDIA_BBOX = '68.0,6.5,97.5,37.2';
const searchCache = new Map<string, PlacePoint[]>();

function formatPhotonFeature(f: PhotonFeature): PlacePoint {
  const p = f.properties;
  const [lng, lat] = f.geometry.coordinates;

  const primaryParts = [
    p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.name || p.street,
    p.district || p.suburb,
  ].filter(Boolean) as string[];

  const city = p.city || p.county || p.district || p.name;
  const label = Array.from(
    new Set(
      [
        primaryParts[0],
        city && primaryParts[0]?.toLowerCase() !== city.toLowerCase() ? city : undefined,
      ].filter(Boolean)
    )
  ).join(', ');

  const subParts = [
    p.district && p.district !== primaryParts[0] && p.district !== city
      ? p.district
      : undefined,
    p.state,
    p.postcode,
  ].filter(Boolean);

  return {
    label: label || p.name || city || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    sublabel: subParts.join(', ') || p.country || undefined,
    city,
    state: p.state,
    lat,
    lng,
  };
}

/**
 * Free, keyless address autocomplete powered by Photon (OpenStreetMap).
 */
export async function searchAddresses(
  query: string,
  signal?: AbortSignal
): Promise<PlacePoint[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const cacheKey = trimmed.toLowerCase();
  if (searchCache.has(cacheKey)) {
    return searchCache.get(cacheKey)!;
  }

  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
    trimmed
  )}&limit=6&lang=en&bbox=${INDIA_BBOX}`;

  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as PhotonResponse;
  const points = (data.features ?? []).map(formatPhotonFeature);

  // Deduplicate identical labels close together
  const unique: PlacePoint[] = [];
  for (const pt of points) {
    const exists = unique.some(
      (u) =>
        u.label.toLowerCase() === pt.label.toLowerCase() &&
        u.sublabel === pt.sublabel
    );
    if (!exists) unique.push(pt);
  }

  searchCache.set(cacheKey, unique);
  return unique;
}

/**
 * Free, keyless reverse geocoding when dropping or dragging a pin on the map.
 */
export async function reverseGeocode(
  lat: number,
  lng: number
): Promise<PlacePoint> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en&limit=1`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Reverse HTTP ${res.status}`);
    const data = (await res.json()) as PhotonResponse;
    const first = data.features?.[0];
    if (!first) throw new Error('No address found');
    const pt = formatPhotonFeature(first);
    return { ...pt, lat, lng };
  } catch {
    return {
      label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      sublabel: 'Pinned location',
      lat,
      lng,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

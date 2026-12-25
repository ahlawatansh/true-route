import citiesData from '../data/cities.json';
import type { City, PlacePoint } from '../types';

const CITIES: City[] = citiesData as City[];

interface NominatimAddress {
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  quarter?: string;
  city_district?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
  country?: string;
}

interface NominatimResult {
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  address?: NominatimAddress;
}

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
    coordinates: [number, number];
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

const INDIA_BBOX = '68.0,6.5,97.5,37.2';
const searchCache = new Map<string, PlacePoint[]>();

function formatNominatim(r: NominatimResult): PlacePoint {
  const lat = Number(r.lat);
  const lng = Number(r.lon);
  const a = r.address ?? {};

  const primary =
    r.name ||
    a.road ||
    a.neighbourhood ||
    a.suburb ||
    a.quarter ||
    a.city ||
    a.town ||
    a.village ||
    r.display_name?.split(',')[0]?.trim() ||
    `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

  const city = a.city || a.town || a.village || a.state_district || a.county || primary;

  const labelParts = [
    primary,
    city && city.toLowerCase() !== primary.toLowerCase() ? city : undefined,
  ].filter(Boolean) as string[];

  const subParts = [
    a.suburb && a.suburb.toLowerCase() !== primary.toLowerCase() && a.suburb.toLowerCase() !== city.toLowerCase()
      ? a.suburb
      : undefined,
    a.state,
    a.postcode,
  ].filter(Boolean);

  return {
    label: labelParts.join(', ') || primary,
    sublabel: subParts.join(', ') || a.country || undefined,
    city,
    state: a.state,
    lat,
    lng,
  };
}

function formatPhotonFeature(f: PhotonFeature): PlacePoint {
  const p = f.properties;
  const [lng, lat] = f.geometry.coordinates;

  const primary =
    (p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.name || p.street) ||
    p.district ||
    p.suburb ||
    p.city;
  const city = p.city || p.county || p.district || p.name;

  const label = Array.from(
    new Set(
      [
        primary,
        city && primary?.toLowerCase() !== city.toLowerCase() ? city : undefined,
      ].filter(Boolean)
    )
  ).join(', ');

  const subParts = [
    p.district && p.district !== primary && p.district !== city ? p.district : undefined,
    p.state,
    p.postcode,
  ].filter(Boolean);

  return {
    label: label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    sublabel: subParts.join(', ') || p.country || undefined,
    city,
    state: p.state,
    lat,
    lng,
  };
}

function matchLocalCities(query: string): PlacePoint[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return CITIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.state.toLowerCase().includes(q) ||
      c.airportCode.toLowerCase() === q
  )
    .slice(0, 3)
    .map((c) => ({
      label: c.name,
      sublabel: `${c.state} · ${c.airportCode}`,
      city: c.name,
      state: c.state,
      lat: c.lat,
      lng: c.lng,
    }));
}

function dedupe(points: PlacePoint[]): PlacePoint[] {
  const unique: PlacePoint[] = [];
  for (const pt of points) {
    const exists = unique.some(
      (u) =>
        u.label.toLowerCase() === pt.label.toLowerCase() &&
        (u.sublabel ?? '') === (pt.sublabel ?? '')
    );
    if (!exists) unique.push(pt);
  }
  return unique.slice(0, 6);
}

/**
 * Address autocomplete powered primarily by Nominatim (OpenStreetMap),
 * with Photon fallback and local major-city matching so searches always work.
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

  // 1. Primary: Nominatim (OpenStreetMap)
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
      trimmed
    )}&format=jsonv2&addressdetails=1&countrycodes=in&limit=6&accept-language=en`;
    const res = await fetch(url, { signal });
    if (res.ok) {
      const data = (await res.json()) as NominatimResult[];
      const hits = dedupe(data.map(formatNominatim));
      if (hits.length > 0) {
        searchCache.set(cacheKey, hits);
        return hits;
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  // 2. Fallback: Photon
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      trimmed
    )}&limit=6&lang=en&bbox=${INDIA_BBOX}`;
    const res = await fetch(url, { signal });
    if (res.ok) {
      const data = (await res.json()) as PhotonResponse;
      const hits = dedupe((data.features ?? []).map(formatPhotonFeature));
      if (hits.length > 0) {
        searchCache.set(cacheKey, hits);
        return hits;
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  // 3. Final instant fallback: local major Indian cities
  const local = matchLocalCities(trimmed);
  if (local.length > 0) {
    searchCache.set(cacheKey, local);
  }
  return local;
}

/**
 * Reverse geocoding powered primarily by Nominatim (OpenStreetMap),
 * with Photon fallback.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<PlacePoint> {
  // 1. Primary: Nominatim reverse
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1&accept-language=en`;
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as NominatimResult;
      if (data?.address || data?.display_name) {
        return { ...formatNominatim(data), lat, lng };
      }
    }
  } catch {
    // Fall through to Photon
  }

  // 2. Fallback: Photon reverse
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en&limit=1`;
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as PhotonResponse;
      const first = data.features?.[0];
      if (first) {
        return { ...formatPhotonFeature(first), lat, lng };
      }
    }
  } catch {
    // Ignore
  }

  return {
    label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    sublabel: 'Pinned location',
    lat,
    lng,
  };
}

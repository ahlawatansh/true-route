import citiesData from '../data/cities.json';
import type { City, PlacePoint } from '../types';

const CITIES: City[] = citiesData as City[];

interface ArcGisCandidate {
  address: string;
  location: { x: number; y: number };
  score: number;
  attributes?: {
    Place_addr?: string;
    City?: string;
    Region?: string;
    Postal?: string;
  };
}

interface ArcGisResponse {
  candidates?: ArcGisCandidate[];
}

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

const searchCache = new Map<string, PlacePoint[]>();

function formatArcGis(c: ArcGisCandidate): PlacePoint {
  const lat = c.location.y;
  const lng = c.location.x;
  const full = c.address || c.attributes?.Place_addr || '';
  const parts = full
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const label =
    parts.length >= 2 ? `${parts[0]}, ${parts[1]}` : parts[0] || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  const sublabel = parts.length > 2 ? parts.slice(2).join(', ') : c.attributes?.Region || undefined;

  return {
    label,
    sublabel,
    city: c.attributes?.City || parts[parts.length - 2] || parts[0],
    state: c.attributes?.Region,
    lat,
    lng,
  };
}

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
    a.suburb &&
    a.suburb.toLowerCase() !== primary.toLowerCase() &&
    a.suburb.toLowerCase() !== city.toLowerCase()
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

function matchLocalCities(query: string): PlacePoint[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return CITIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.state.toLowerCase().includes(q) ||
      c.airportCode.toLowerCase() === q
  ).map((c) => ({
    label: c.name,
    sublabel: `${c.state} · ${c.airportCode}`,
    city: c.name,
    state: c.state,
    lat: c.lat,
    lng: c.lng,
  }));
}

function dedupe(points: PlacePoint[], maxItems = 10): PlacePoint[] {
  const unique: PlacePoint[] = [];
  for (const pt of points) {
    const duplicate = unique.some((u) => {
      const sameLabel =
        u.label.toLowerCase() === pt.label.toLowerCase() &&
        (u.sublabel ?? '').toLowerCase() === (pt.sublabel ?? '').toLowerCase();
      const veryClose =
        Math.abs(u.lat - pt.lat) < 0.002 &&
        Math.abs(u.lng - pt.lng) < 0.002 &&
        u.label.toLowerCase() === pt.label.toLowerCase();
      return sameLabel || veryClose;
    });
    if (!duplicate) unique.push(pt);
    if (unique.length >= maxItems) break;
  }
  return unique;
}

/**
 * Multi-provider global & Indian address autocomplete:
 * Queries ArcGIS World Geocoder + Nominatim (OpenStreetMap) in parallel
 * so streets, sectors, colonies, landmarks, and cities all return rich results.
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

  const arcGisPromise = fetch(
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(
      trimmed
    )}&maxLocations=10&f=json&outFields=Place_addr,City,Region,Postal&sourceCountry=IND`,
    { signal }
  )
    .then(async (res) => {
      if (!res.ok) return [] as PlacePoint[];
      const data = (await res.json()) as ArcGisResponse;
      return (data.candidates ?? [])
        .filter((c) => c.score >= 60)
        .map(formatArcGis);
    })
    .catch(() => [] as PlacePoint[]);

  const nominatimPromise = fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
      trimmed
    )}&format=jsonv2&addressdetails=1&limit=8&dedupe=0&accept-language=en`,
    { signal }
  )
    .then(async (res) => {
      if (!res.ok) return [] as PlacePoint[];
      const data = (await res.json()) as NominatimResult[];
      return data.map(formatNominatim);
    })
    .catch(() => [] as PlacePoint[]);

  const [arcHits, nomHits] = await Promise.all([arcGisPromise, nominatimPromise]);
  if (signal?.aborted) return [];

  const merged = dedupe([...arcHits, ...nomHits, ...matchLocalCities(trimmed)], 10);
  if (merged.length > 0) {
    searchCache.set(cacheKey, merged);
  }
  return merged;
}

/**
 * Reverse geocoding via Nominatim (OpenStreetMap) with ArcGIS fallback.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<PlacePoint> {
  // 1. Primary: Nominatim reverse
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1&accept-language=en`,
      { signal: controller.signal }
    );
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as NominatimResult;
      if (data?.address || data?.display_name) {
        return { ...formatNominatim(data), lat, lng };
      }
    }
  } catch {
    // Fall through
  }

  // 2. Fallback: ArcGIS reverse
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?location=${lng},${lat}&f=json`,
      { signal: controller.signal }
    );
    window.clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const addr = data?.address?.Match_addr || data?.address?.LongLabel;
      if (addr) {
        const parts = String(addr)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          label: parts.slice(0, 2).join(', ') || addr,
          sublabel: parts.slice(2).join(', ') || undefined,
          city: data?.address?.City,
          state: data?.address?.Region,
          lat,
          lng,
        };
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

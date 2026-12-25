import citiesData from '../data/cities.json';
import type { City, PlacePoint } from '../types';

const CITIES: City[] = citiesData as City[];

interface ArcGisSuggestion {
  text: string;
  magicKey: string;
  isCollection?: boolean;
}

interface ArcGisSuggestResponse {
  suggestions?: ArcGisSuggestion[];
}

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

function splitLabelAndSub(text: string): { label: string; sublabel?: string; city?: string; state?: string } {
  const cleaned = text.replace(/,\s*IND$/i, '').replace(/,\s*India$/i, '').trim();
  const parts = cleaned
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const label = parts.length >= 2 ? `${parts[0]}, ${parts[1]}` : parts[0] || cleaned;
  const sublabel = parts.length > 2 ? parts.slice(2).join(', ') : undefined;
  // Heuristic for Indian addresses: "... City, State, Pincode"
  const withoutPin = parts.filter((p) => !/^\d{6}$/.test(p));
  const state = withoutPin.length >= 2 ? withoutPin[withoutPin.length - 1] : undefined;
  const city = withoutPin.length >= 3 ? withoutPin[withoutPin.length - 2] : withoutPin[0];
  return { label, sublabel, city, state };
}

function formatArcGisCandidate(c: ArcGisCandidate): PlacePoint {
  const lat = c.location.y;
  const lng = c.location.x;
  const parsed = splitLabelAndSub(c.address || c.attributes?.Place_addr || '');

  return {
    label: parsed.label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    sublabel: parsed.sublabel || c.attributes?.Region || undefined,
    city: c.attributes?.City || parsed.city,
    state: c.attributes?.Region || parsed.state,
    lat,
    lng,
  };
}

function formatArcGisSuggestion(s: ArcGisSuggestion): PlacePoint {
  const parsed = splitLabelAndSub(s.text);
  return {
    label: parsed.label,
    sublabel: parsed.sublabel,
    city: parsed.city,
    state: parsed.state,
    lat: NaN,
    lng: NaN,
    magicKey: s.magicKey,
    fullText: s.text,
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

function dedupe(points: PlacePoint[], maxItems = 12): PlacePoint[] {
  const unique: PlacePoint[] = [];
  for (const pt of points) {
    const duplicate = unique.some(
      (u) =>
        u.label.toLowerCase() === pt.label.toLowerCase() &&
        (u.sublabel ?? '').toLowerCase() === (pt.sublabel ?? '').toLowerCase()
    );
    if (!duplicate) unique.push(pt);
    if (unique.length >= maxItems) break;
  }
  return unique;
}

/**
 * Resolves exact lat/lng coordinates for an ArcGIS suggestion using its magicKey.
 */
export async function resolvePlacePoint(place: PlacePoint): Promise<PlacePoint> {
  if (Number.isFinite(place.lat) && Number.isFinite(place.lng) && !place.magicKey) {
    return place;
  }
  if (!place.magicKey) return place;

  const params = new URLSearchParams({
    SingleLine: place.fullText || place.label,
    magicKey: place.magicKey,
    maxLocations: '1',
    f: 'json',
    outFields: 'Place_addr,City,Region,Postal',
  });

  const res = await fetch(
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?${params.toString()}`
  );
  if (!res.ok) throw new Error(`ArcGIS resolve HTTP ${res.status}`);
  const data = (await res.json()) as ArcGisResponse;
  const first = data.candidates?.[0];
  if (!first) throw new Error('Could not resolve address coordinates');
  return formatArcGisCandidate(first);
}

/**
 * Triple-source address autocomplete:
 *   1. ArcGIS Suggest (best fuzzy phonetic matching for Indian villages, post offices, schools, sectors)
 *   2. ArcGIS findAddressCandidates (exact addresses & localities)
 *   3. Nominatim (OpenStreetMap global & India)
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

  const suggestPromise = fetch(
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/suggest?text=${encodeURIComponent(
      trimmed
    )}&maxSuggestions=10&f=json&countryCode=IND`,
    { signal }
  )
    .then(async (res) => {
      if (!res.ok) return [] as PlacePoint[];
      const data = (await res.json()) as ArcGisSuggestResponse;
      return (data.suggestions ?? [])
        .filter((s) => !s.isCollection && s.magicKey)
        .map(formatArcGisSuggestion);
    })
    .catch(() => [] as PlacePoint[]);

  const arcGisPromise = fetch(
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(
      trimmed
    )}&maxLocations=8&f=json&outFields=Place_addr,City,Region,Postal&sourceCountry=IND`,
    { signal }
  )
    .then(async (res) => {
      if (!res.ok) return [] as PlacePoint[];
      const data = (await res.json()) as ArcGisResponse;
      return (data.candidates ?? [])
        .filter((c) => c.score >= 60)
        .map(formatArcGisCandidate);
    })
    .catch(() => [] as PlacePoint[]);

  const nominatimPromise = fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
      trimmed
    )}&format=jsonv2&addressdetails=1&limit=6&dedupe=0&accept-language=en`,
    { signal }
  )
    .then(async (res) => {
      if (!res.ok) return [] as PlacePoint[];
      const data = (await res.json()) as NominatimResult[];
      return data.map(formatNominatim);
    })
    .catch(() => [] as PlacePoint[]);

  const [suggestHits, arcHits, nomHits] = await Promise.all([
    suggestPromise,
    arcGisPromise,
    nominatimPromise,
  ]);
  if (signal?.aborted) return [];

  const merged = dedupe([...suggestHits, ...arcHits, ...nomHits, ...matchLocalCities(trimmed)], 12);
  if (merged.length > 0) {
    searchCache.set(cacheKey, merged);
  }
  return merged;
}

/**
 * Reverse geocoding via Nominatim (OpenStreetMap) with ArcGIS fallback.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<PlacePoint> {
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
        const parsed = splitLabelAndSub(String(addr));
        return {
          label: parsed.label,
          sublabel: parsed.sublabel,
          city: data?.address?.City || parsed.city,
          state: data?.address?.Region || parsed.state,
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

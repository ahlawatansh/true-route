import type { City, OsrmRoute, PlacePoint, ResolvedLegMetrics } from '../types';
import { generateCurvedArc, haversineKm } from './geo';

const CACHE_PREFIX = 'trueroute_osrm_v2_';
const TIMEOUT_MS = 4000;

function coordKey(profile: 'driving' | 'foot', lat1: number, lng1: number, lat2: number, lng2: number): string {
  const r = (n: number) => n.toFixed(3);
  return `${CACHE_PREFIX}${profile}_${r(lat1)},${r(lng1)}_${r(lat2)},${r(lng2)}`;
}

function readCache(key: string): OsrmRoute | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OsrmRoute;
    if (
      Array.isArray(parsed.coordinates) &&
      parsed.coordinates.length >= 2 &&
      typeof parsed.distanceKm === 'number' &&
      typeof parsed.durationMin === 'number'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCache(key: string, route: OsrmRoute): void {
  try {
    localStorage.setItem(key, JSON.stringify(route));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchOsrmSegment(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  includeFullGeometry = true,
  profile: 'driving' | 'foot' = 'driving'
): Promise<OsrmRoute> {
  const key = coordKey(profile, lat1, lng1, lat2, lng2);
  const cached = readCache(key);
  if (cached) return cached;

  const straightKm = haversineKm(lat1, lng1, lat2, lng2);
  if (straightKm < 0.15) {
    return {
      coordinates: [
        [lat1, lng1],
        [lat2, lng2],
      ],
      distanceKm: Math.round(straightKm * 10) / 10,
      durationMin: profile === 'foot' ? 3 : 2,
      source: 'osrm',
    };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const overview = includeFullGeometry ? 'full' : 'simplified';
    const url = `https://router.project-osrm.org/route/v1/${profile}/${lng1},${lat1};${lng2},${lat2}?overview=${overview}&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);

    const data = await res.json();
    const first = data?.routes?.[0];
    const coords: [number, number][] | undefined = first?.geometry?.coordinates;
    if (!coords || coords.length < 2) throw new Error('Invalid OSRM geometry');

    const step = coords.length > 260 ? Math.ceil(coords.length / 220) : 1;
    const latLngs: [number, number][] = [];
    for (let i = 0; i < coords.length; i += step) {
      latLngs.push([coords[i][1], coords[i][0]]);
    }
    const last = coords[coords.length - 1];
    if (
      latLngs[latLngs.length - 1][0] !== last[1] ||
      latLngs[latLngs.length - 1][1] !== last[0]
    ) {
      latLngs.push([last[1], last[0]]);
    }

    const distanceKm = Math.round((first.distance / 1000) * 10) / 10;
    const durationMin =
      profile === 'foot'
        ? Math.max(2, Math.round((distanceKm / 4.8) * 60))
        : Math.max(2, Math.round(first.duration / 60));

    const route: OsrmRoute = {
      coordinates: latLngs,
      distanceKm,
      durationMin,
      source: 'osrm',
    };
    writeCache(key, route);
    return route;
  } catch {
    const distanceKm = Math.round(straightKm * 1.24 * 10) / 10;
    const avgKmh = profile === 'foot' ? 4.8 : straightKm > 80 ? 58 : 26;
    const durationMin = Math.max(2, Math.round((distanceKm / avgKmh) * 60));
    return {
      coordinates: generateCurvedArc([lat1, lng1], [lat2, lng2], profile === 'foot' ? 0.05 : -0.08, 28),
      distanceKm,
      durationMin,
      source: 'fallback',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function findNearestHub(lat: number, lng: number, cities: City[]): City {
  let best = cities[0];
  let bestDist = Infinity;
  for (const c of cities) {
    const d = haversineKm(lat, lng, c.lat, c.lng);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

/**
 * Fetches all 5 real door-to-door driving legs in parallel:
 *   1. Exact From → To car route
 *   2. From → Origin Airport cab
 *   3. Dest Airport → To cab
 *   4. From → Origin Main Station cab
 *   5. Dest Main Station → To cab
 */
export async function fetchAllLegMetrics(
  from: PlacePoint,
  to: PlacePoint,
  cities: City[]
): Promise<ResolvedLegMetrics> {
  const originHub = findNearestHub(from.lat, from.lng, cities);
  const destHub = findNearestHub(to.lat, to.lng, cities);
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);

  const walkPromise: Promise<OsrmRoute> =
    straightKm <= 45
      ? fetchOsrmSegment(from.lat, from.lng, to.lat, to.lng, true, 'foot')
      : Promise.resolve({
          coordinates: [
            [from.lat, from.lng],
            [to.lat, to.lng],
          ],
          distanceKm: Math.round(straightKm * 1.22),
          durationMin: Math.round((straightKm * 1.22 / 4.8) * 60),
          source: 'fallback',
        });

  const [
    mainDrive,
    walkRoute,
    originAirportCab,
    destAirportCab,
    originStationCab,
    destStationCab,
  ] = await Promise.all([
    fetchOsrmSegment(from.lat, from.lng, to.lat, to.lng, true, 'driving'),
    walkPromise,
    fetchOsrmSegment(
      from.lat,
      from.lng,
      originHub.airportLat,
      originHub.airportLng,
      false,
      'driving'
    ),
    fetchOsrmSegment(
      destHub.airportLat,
      destHub.airportLng,
      to.lat,
      to.lng,
      false,
      'driving'
    ),
    fetchOsrmSegment(from.lat, from.lng, originHub.lat, originHub.lng, false, 'driving'),
    fetchOsrmSegment(destHub.lat, destHub.lng, to.lat, to.lng, false, 'driving'),
  ]);

  return {
    mainDrive,
    walkRoute,
    originAirportCab,
    destAirportCab,
    originStationCab,
    destStationCab,
    originHub,
    destHub,
  };
}

import type { PlacePoint } from '../types';

export interface UrlPinState {
  from: PlacePoint | null;
  to: PlacePoint | null;
}

function parseCoordPair(raw: string | null): [number, number] | null {
  if (!raw) return null;
  const parts = raw.split(',');
  if (parts.length !== 2) return null;
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lat, lng];
}

export function decodeUrlState(search: string): UrlPinState {
  const params = new URLSearchParams(search);
  const fCoord = parseCoordPair(params.get('f'));
  const tCoord = parseCoordPair(params.get('t'));

  const from: PlacePoint | null = fCoord
    ? {
        lat: fCoord[0],
        lng: fCoord[1],
        label: params.get('fn') || `${fCoord[0].toFixed(4)}, ${fCoord[1].toFixed(4)}`,
        city: params.get('fc') || undefined,
      }
    : null;

  const to: PlacePoint | null = tCoord
    ? {
        lat: tCoord[0],
        lng: tCoord[1],
        label: params.get('tn') || `${tCoord[0].toFixed(4)}, ${tCoord[1].toFixed(4)}`,
        city: params.get('tc') || undefined,
      }
    : null;

  return { from, to };
}

export function encodeUrlState(from: PlacePoint | null, to: PlacePoint | null): string {
  const params = new URLSearchParams();
  if (from) {
    params.set('f', `${from.lat.toFixed(5)},${from.lng.toFixed(5)}`);
    params.set('fn', from.label);
    if (from.city) params.set('fc', from.city);
  }
  if (to) {
    params.set('t', `${to.lat.toFixed(5)},${to.lng.toFixed(5)}`);
    params.set('tn', to.label);
    if (to.city) params.set('tc', to.city);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

import { describe, expect, it } from 'vitest';
import citiesData from '../data/cities.json';
import type { City, FuelPriceInfo, PlacePoint, ResolvedLegMetrics } from '../types';
import {
  calculateComparison,
  estimateCabFare,
  formatDuration,
  formatINR,
} from './calculator';
import { decodeUrlState, encodeUrlState } from './urlState';

const CITIES = citiesData as City[];
const cityById = (id: string): City => {
  const c = CITIES.find((x) => x.id === id);
  if (!c) throw new Error(`Missing city ${id}`);
  return c;
};

function mockLegs(
  fromId: string,
  toId: string,
  roadKm: number,
  driveMin: number,
  walkKm = roadKm
): ResolvedLegMetrics {
  const originHub = cityById(fromId);
  const destHub = cityById(toId);
  return {
    originHub,
    destHub,
    mainDrive: {
      coordinates: [
        [originHub.lat, originHub.lng],
        [destHub.lat, destHub.lng],
      ],
      distanceKm: roadKm,
      durationMin: driveMin,
      source: 'osrm',
    },
    walkRoute: {
      coordinates: [
        [originHub.lat, originHub.lng],
        [destHub.lat, destHub.lng],
      ],
      distanceKm: walkKm,
      durationMin: Math.round((walkKm / 4.8) * 60),
      source: 'osrm',
    },
    originAirportCab: {
      coordinates: [
        [originHub.lat, originHub.lng],
        [originHub.airportLat, originHub.airportLng],
      ],
      distanceKm: 18,
      durationMin: 42,
      source: 'osrm',
    },
    destAirportCab: {
      coordinates: [
        [destHub.airportLat, destHub.airportLng],
        [destHub.lat, destHub.lng],
      ],
      distanceKm: 12,
      durationMin: 28,
      source: 'osrm',
    },
    originStationCab: {
      coordinates: [
        [originHub.lat, originHub.lng],
        [originHub.lat, originHub.lng],
      ],
      distanceKm: 6,
      durationMin: 20,
      source: 'osrm',
    },
    destStationCab: {
      coordinates: [
        [destHub.lat, destHub.lng],
        [destHub.lat, destHub.lng],
      ],
      distanceKm: 5,
      durationMin: 16,
      source: 'osrm',
    },
  };
}

const LIVE_FUEL: FuelPriceInfo = {
  pricePerL: 102.12,
  cityName: 'Delhi',
  updatedDate: '2026-12-25',
  source: 'live',
};

const NORMAL_TRAFFIC = {
  isPeak: false,
  label: 'Normal traffic',
  cityMultiplier: 1.0,
  highwayMultiplier: 1.0,
};

describe('True Route door-to-door calculator', () => {
  it('computes Flight, Train, Bus, and Car on intercity trips', () => {
    const from: PlacePoint = {
      label: 'Connaught Place, New Delhi',
      city: 'Delhi',
      lat: 28.6315,
      lng: 77.2167,
    };
    const to: PlacePoint = {
      label: 'Hawa Mahal, Jaipur',
      city: 'Jaipur',
      lat: 26.9239,
      lng: 75.8267,
    };
    const result = calculateComparison(
      from,
      to,
      mockLegs('DEL', 'JAI', 285, 290),
      LIVE_FUEL,
      NORMAL_TRAFFIC
    );

    expect(result.results.map((r) => r.mode).sort()).toEqual([
      'bus',
      'car',
      'flight',
      'train',
    ]);
    for (const r of result.results) {
      expect(r.segments.reduce((s, x) => s + x.minutes, 0)).toBe(r.totalMinutes);
      expect(r.costs.reduce((s, x) => s + x.amount, 0)).toBe(r.totalCost);
    }
    expect(estimateCabFare(10, 25, false)).toBeGreaterThan(200);
  });

  it('includes Walk as a Free door-to-door option on short trips', () => {
    const from: PlacePoint = {
      label: 'India Gate, New Delhi',
      city: 'Delhi',
      lat: 28.6129,
      lng: 77.2295,
    };
    const to: PlacePoint = {
      label: 'Connaught Place, New Delhi',
      city: 'Delhi',
      lat: 28.6315,
      lng: 77.2167,
    };
    const result = calculateComparison(
      from,
      to,
      mockLegs('DEL', 'DEL', 3.2, 12, 2.7),
      LIVE_FUEL,
      NORMAL_TRAFFIC
    );

    const walk = result.results.find((r) => r.mode === 'walk');
    expect(walk).toBeDefined();
    expect(walk!.totalCost).toBe(0);
    expect(formatINR(0)).toBe('Free');
  });

  it('encodes and decodes exact pinned lat/lng URL state without passengers', () => {
    const from: PlacePoint = {
      label: 'India Gate, New Delhi',
      city: 'Delhi',
      lat: 28.6129,
      lng: 77.2295,
    };
    const to: PlacePoint = {
      label: 'Connaught Place, New Delhi',
      city: 'Delhi',
      lat: 28.6315,
      lng: 77.2167,
    };
    const qs = encodeUrlState(from, to);
    expect(qs).not.toContain('p=');
    const decoded = decodeUrlState(qs);
    expect(decoded.from?.label).toBe('India Gate, New Delhi');
    expect(decoded.to?.label).toBe('Connaught Place, New Delhi');
    expect(formatDuration(125)).toBe('2h 5m');
  });
});

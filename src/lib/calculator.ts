import type {
  City,
  ComparisonResult,
  Corridor,
  FuelPriceInfo,
  ModeResult,
  PlacePoint,
  ResolvedLegMetrics,
  TimeSegment,
  TrafficInfo,
  TravelMode,
  WinnerBadge,
} from '../types';
import { haversineKm } from './geo';
import corridorsData from '../data/corridors.json';

const CORRIDORS: Corridor[] = corridorsData as Corridor[];
const DEFAULT_CAR_MILEAGE_KMPL = 16;

export const MODE_COLORS: Record<TravelMode, string> = {
  car: '#38bdf8',
  train: '#22d3ee',
  flight: '#f8fafc',
  bus: '#a78bfa',
  walk: '#34d399',
};

// High-contrast route line colors for the light OpenStreetMap basemap
export const MAP_ROUTE_COLORS: Record<TravelMode, string> = {
  car: '#2563eb',
  train: '#0284c7',
  flight: '#0f172a',
  bus: '#6366f1',
  walk: '#059669',
};

export function formatINR(amount: number): string {
  if (amount <= 0) return 'Free';
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatDuration(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function findCorridor(fromId: string, toId: string): Corridor | undefined {
  return CORRIDORS.find(
    (c) => (c.from === fromId && c.to === toId) || (c.from === toId && c.to === fromId)
  );
}

/**
 * Automatically detects weekday peak traffic using current IST time.
 */
export function detectCurrentTraffic(now = new Date()): TrafficInfo {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      hour: 'numeric',
      hour12: false,
    }).formatToParts(now);
    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
    const isWeekend = weekday === 'Sat' || weekday === 'Sun';
    const isRush =
      !isWeekend && ((hour >= 8 && hour < 11) || (hour >= 17 && hour < 21));

    if (isRush) {
      return {
        isPeak: true,
        label: 'Peak hour (IST)',
        cityMultiplier: 1.35,
        highwayMultiplier: 1.15,
      };
    }
    return {
      isPeak: false,
      label: 'Normal traffic',
      cityMultiplier: 1.0,
      highwayMultiplier: 1.0,
    };
  } catch {
    return {
      isPeak: false,
      label: 'Normal traffic',
      cityMultiplier: 1.0,
      highwayMultiplier: 1.0,
    };
  }
}

export function estimateCabFare(
  distanceKm: number,
  durationMin: number,
  isPeak: boolean
): number {
  const base = 65;
  const distCost = Math.max(0, distanceKm) * 14.5;
  const timeCost = Math.max(0, durationMin) * 1.4;
  const surge = isPeak ? 1.15 : 1.0;
  return Math.max(120, Math.round(((base + distCost + timeCost) * surge) / 10) * 10);
}

function roundTo10(n: number): number {
  return Math.round(n / 10) * 10;
}

function roundTo50(n: number): number {
  return Math.round(n / 50) * 50;
}

export function buildFallbackCorridor(
  from: PlacePoint,
  to: PlacePoint,
  originHub: City,
  destHub: City,
  roadKmOverride?: number,
  driveMinOverride?: number
): Corridor {
  const airKm = Math.max(40, haversineKm(from.lat, from.lng, to.lat, to.lng));
  const roadKm = roadKmOverride ?? Math.round(airKm * 1.28);
  const driveMin = driveMinOverride ?? Math.round((roadKm / 56) * 60);

  return {
    from: originHub.id,
    to: destHub.id,
    flightMin: Math.round(35 + (airKm / 730) * 60),
    flightFare: Math.max(2800, roundTo50(2450 + airKm * 2.55)),
    trainName: 'Express / 3AC Est.',
    trainMin: Math.round((roadKm / 66) * 60 + 25),
    trainFare: Math.max(380, roundTo10(260 + roadKm * 1.85)),
    busMin: Math.round((roadKm / 48) * 60 + 20),
    busFare: Math.max(320, roundTo10(220 + roadKm * 1.75)),
    roadKm,
    driveMin,
    tollCost: roundTo10(roadKm * 1.35),
  };
}

export function calculateComparison(
  from: PlacePoint,
  to: PlacePoint,
  legs: ResolvedLegMetrics,
  fuel: FuelPriceInfo,
  traffic: TrafficInfo = detectCurrentTraffic()
): ComparisonResult {
  const { originHub, destHub } = legs;
  const sameHub = originHub.id === destHub.id;
  const curated = !sameHub ? findCorridor(originHub.id, destHub.id) : undefined;
  const estimateSource: 'typical' | 'estimated' = curated ? 'typical' : 'estimated';

  const roadKm = Math.max(0.1, Math.round(legs.mainDrive.distanceKm * 10) / 10);
  const rawDriveMin = Math.max(2, Math.round(legs.mainDrive.durationMin));
  const baseCorridor =
    curated ??
    buildFallbackCorridor(from, to, originHub, destHub, Math.round(roadKm), rawDriveMin);

  const originAirMin = Math.max(
    5,
    Math.round(legs.originAirportCab.durationMin * traffic.cityMultiplier)
  );
  const destAirMin = Math.max(
    5,
    Math.round(legs.destAirportCab.durationMin * traffic.cityMultiplier)
  );
  const originAirFare = estimateCabFare(
    legs.originAirportCab.distanceKm,
    originAirMin,
    traffic.isPeak
  );
  const destAirFare = estimateCabFare(
    legs.destAirportCab.distanceKm,
    destAirMin,
    traffic.isPeak
  );

  const originStnMin = Math.max(
    4,
    Math.round(legs.originStationCab.durationMin * traffic.cityMultiplier)
  );
  const destStnMin = Math.max(
    4,
    Math.round(legs.destStationCab.durationMin * traffic.cityMultiplier)
  );
  const originStnFare = estimateCabFare(
    legs.originStationCab.distanceKm,
    originStnMin,
    traffic.isPeak
  );
  const destStnFare = estimateCabFare(
    legs.destStationCab.distanceKm,
    destStnMin,
    traffic.isPeak
  );

  // --- FLIGHT ---
  const flightAvailable = !sameHub && roadKm >= 110;
  const flightSegments: TimeSegment[] = [
    { key: 'access', label: `Cab to ${originHub.airportCode}`, minutes: originAirMin, kind: 'cab' },
    { key: 'buffer', label: 'Airport', minutes: 75, kind: 'wait' },
    { key: 'transit', label: 'Flight', minutes: baseCorridor.flightMin, kind: 'travel' },
    { key: 'exit', label: 'Exit', minutes: 15, kind: 'wait' },
    { key: 'egress', label: `Cab from ${destHub.airportCode}`, minutes: destAirMin, kind: 'cab' },
  ];
  const flightTotalMin = flightSegments.reduce((s, x) => s + x.minutes, 0);
  const flightTotalCost = baseCorridor.flightFare + originAirFare + destAirFare;

  const flightResult: ModeResult = {
    mode: 'flight',
    title: 'Flight',
    subtitle: `${originHub.airportCode} → ${destHub.airportCode} · Economy`,
    available: flightAvailable,
    totalMinutes: flightTotalMin,
    totalCost: flightTotalCost,
    score: 0,
    segments: flightSegments,
    costs: [
      { label: 'Flight ticket', detail: 'Economy typical', amount: baseCorridor.flightFare },
      { label: `Cab to ${originHub.airportCode}`, detail: `${legs.originAirportCab.distanceKm.toFixed(1)} km`, amount: originAirFare },
      { label: `Cab from ${destHub.airportCode}`, detail: `${legs.destAirportCab.distanceKm.toFixed(1)} km`, amount: destAirFare },
    ],
    badges: [],
    color: MODE_COLORS.flight,
  };

  // --- TRAIN ---
  const trainAvailable = !sameHub && roadKm >= 35;
  const trainSegments: TimeSegment[] = [
    { key: 'access', label: 'Cab to station', minutes: originStnMin, kind: 'cab' },
    { key: 'buffer', label: 'Station', minutes: 25, kind: 'wait' },
    { key: 'transit', label: 'Train', minutes: baseCorridor.trainMin, kind: 'travel' },
    { key: 'egress', label: 'Cab from station', minutes: destStnMin, kind: 'cab' },
  ];
  const trainTotalMin = trainSegments.reduce((s, x) => s + x.minutes, 0);
  const trainTotalCost = baseCorridor.trainFare + originStnFare + destStnFare;

  const trainResult: ModeResult = {
    mode: 'train',
    title: 'Train',
    subtitle: baseCorridor.trainName,
    available: trainAvailable,
    totalMinutes: trainTotalMin,
    totalCost: trainTotalCost,
    score: 0,
    segments: trainSegments,
    costs: [
      { label: 'Train fare', detail: 'Typical AC', amount: baseCorridor.trainFare },
      { label: 'Cab to station', detail: `${legs.originStationCab.distanceKm.toFixed(1)} km`, amount: originStnFare },
      { label: 'Cab from station', detail: `${legs.destStationCab.distanceKm.toFixed(1)} km`, amount: destStnFare },
    ],
    badges: [],
    color: MODE_COLORS.train,
  };

  // --- BUS ---
  const busAvailable = !sameHub && roadKm >= 25;
  const busAccessMin = Math.max(4, Math.round(originStnMin * 0.9));
  const busEgressMin = Math.max(4, Math.round(destStnMin * 0.9));
  const busSegments: TimeSegment[] = [
    { key: 'access', label: 'Boarding cab', minutes: busAccessMin, kind: 'cab' },
    { key: 'buffer', label: 'Boarding', minutes: 20, kind: 'wait' },
    { key: 'transit', label: 'AC Bus', minutes: baseCorridor.busMin, kind: 'travel' },
    { key: 'egress', label: 'Drop cab', minutes: busEgressMin, kind: 'cab' },
  ];
  const busTotalMin = busSegments.reduce((s, x) => s + x.minutes, 0);
  const busOriginFare = roundTo10(originStnFare * 0.85);
  const busDestFare = roundTo10(destStnFare * 0.85);
  const busTotalCost = baseCorridor.busFare + busOriginFare + busDestFare;

  const busResult: ModeResult = {
    mode: 'bus',
    title: 'Bus',
    subtitle: 'AC Volvo / Sleeper',
    available: busAvailable,
    totalMinutes: busTotalMin,
    totalCost: busTotalCost,
    score: 0,
    segments: busSegments,
    costs: [
      { label: 'Bus fare', detail: 'AC Volvo', amount: baseCorridor.busFare },
      { label: 'Boarding cab', detail: 'Est.', amount: busOriginFare },
      { label: 'Drop cab', detail: 'Est.', amount: busDestFare },
    ],
    badges: [],
    color: MODE_COLORS.bus,
  };

  // --- CAR (DOOR-TO-DOOR) ---
  const driveTimeMin = Math.round(rawDriveMin * traffic.highwayMultiplier);
  const restStopsCount = roadKm >= 250 ? Math.floor(roadKm / 250) : 0;
  const restStopsMin = restStopsCount * 20;
  const carSegments: TimeSegment[] = [
    { key: 'transit', label: 'Drive door-to-door', minutes: driveTimeMin, kind: 'travel' },
  ];
  if (restStopsMin > 0) {
    carSegments.push({
      key: 'stops',
      label: `${restStopsCount} rest stop${restStopsCount > 1 ? 's' : ''}`,
      minutes: restStopsMin,
      kind: 'wait',
    });
  }
  const carTotalMin = carSegments.reduce((s, x) => s + x.minutes, 0);
  const fuelLitres = roadKm / DEFAULT_CAR_MILEAGE_KMPL;
  const fuelCost = Math.round(fuelLitres * fuel.pricePerL);
  const tollCost = roadKm >= 40 ? Math.round(baseCorridor.tollCost) : 0;
  const carTotalCost = fuelCost + tollCost;

  const carResult: ModeResult = {
    mode: 'car',
    title: 'Car',
    subtitle: `${roadKm >= 10 ? Math.round(roadKm) : roadKm.toFixed(1)} km · ${fuel.cityName} petrol ₹${fuel.pricePerL.toFixed(2)}/L`,
    available: true,
    totalMinutes: carTotalMin,
    totalCost: carTotalCost,
    score: 0,
    segments: carSegments,
    costs: [
      {
        label: 'Fuel',
        detail: `${fuelLitres.toFixed(1)} L @ ₹${fuel.pricePerL.toFixed(2)}/L`,
        amount: fuelCost,
      },
      ...(tollCost > 0
        ? [{ label: 'Highway tolls', detail: 'FASTag est.', amount: tollCost }]
        : []),
    ],
    badges: [],
    color: MODE_COLORS.car,
  };

  // --- WALK (DOOR-TO-DOOR) ---
  const walkKm = Math.round(legs.walkRoute.distanceKm * 10) / 10;
  const walkMin = Math.max(2, Math.round(legs.walkRoute.durationMin));
  const walkAvailable = walkKm <= 35;
  const walkResult: ModeResult = {
    mode: 'walk',
    title: 'Walk',
    subtitle: `${walkKm >= 10 ? Math.round(walkKm) : walkKm.toFixed(1)} km · 4.8 km/h pace`,
    available: walkAvailable,
    totalMinutes: walkMin,
    totalCost: 0,
    score: 0,
    segments: [
      { key: 'transit', label: 'Walk door-to-door', minutes: walkMin, kind: 'travel' },
    ],
    costs: [{ label: 'Zero fare', detail: 'No fuel or tickets', amount: 0 }],
    badges: [],
    color: MODE_COLORS.walk,
    note: walkKm <= 4 ? 'Great walkable distance' : undefined,
  };

  const results = [flightResult, trainResult, busResult, carResult, walkResult].filter(
    (r) => r.available
  );

  const cheapest = results.reduce((a, b) => (b.totalCost < a.totalCost ? b : a));
  const fastest = results.reduce((a, b) => (b.totalMinutes < a.totalMinutes ? b : a));

  const minCost = Math.min(...results.map((r) => r.totalCost));
  const maxCost = Math.max(...results.map((r) => r.totalCost));
  const minTime = Math.min(...results.map((r) => r.totalMinutes));
  const maxTime = Math.max(...results.map((r) => r.totalMinutes));
  const costSpan = Math.max(1, maxCost - minCost);
  const timeSpan = Math.max(1, maxTime - minTime);

  for (const r of results) {
    // Slightly penalize extremely long walks (>8 km) so short trips favor Walk honestly
    const walkPenalty = r.mode === 'walk' && walkKm > 8 ? 0.45 : 0;
    r.score =
      0.5 * ((r.totalCost - minCost) / costSpan) +
      0.5 * ((r.totalMinutes - minTime) / timeSpan) +
      walkPenalty;
  }

  const bestValue = results.reduce((a, b) => (b.score < a.score ? b : a));

  for (const r of results) {
    const badges: WinnerBadge[] = [];
    if (results.length > 1 && r.mode === bestValue.mode) badges.push('best-value');
    if (results.length > 1 && r.mode === fastest.mode) badges.push('fastest');
    if (results.length > 1 && r.mode === cheapest.mode) badges.push('cheapest');
    r.badges = badges;
  }

  results.sort((a, b) => {
    const aBest = a.mode === bestValue.mode ? -1 : 0;
    const bBest = b.mode === bestValue.mode ? -1 : 0;
    if (aBest !== bBest) return aBest - bBest;
    return a.score - b.score;
  });

  const verdict = buildVerdict(bestValue, flightResult, fastest, cheapest);

  return {
    from,
    to,
    originHub,
    destHub,
    distanceKm: roadKm >= 10 ? Math.round(roadKm) : roadKm,
    estimateSource,
    fuel,
    traffic,
    results,
    cheapestMode: cheapest.mode,
    fastestMode: fastest.mode,
    bestValueMode: bestValue.mode,
    verdict,
  };
}

function buildVerdict(
  best: ModeResult,
  flight: ModeResult,
  fastest: ModeResult,
  cheapest: ModeResult
): string {
  if (best.mode === 'walk') {
    return `Walk is the most effective choice — free and takes ${formatDuration(best.totalMinutes)} door-to-door.`;
  }
  if (!flight.available) {
    return `${best.title} is most effective — ${formatDuration(best.totalMinutes)} door-to-door for ${formatINR(best.totalCost)}.`;
  }
  if (best.mode === 'flight') {
    return `Flight wins on time — ${formatDuration(cheapest.totalMinutes - flight.totalMinutes)} faster than ${cheapest.title} for ${formatINR(flight.totalCost - cheapest.totalCost)} more.`;
  }
  const savings = flight.totalCost - best.totalCost;
  const timeDiff = best.totalMinutes - flight.totalMinutes;
  if (timeDiff <= 0 && savings > 0) {
    return `${best.title} beats flying on both fronts — saves ${formatINR(savings)} and arrives ${formatDuration(Math.abs(timeDiff))} faster.`;
  }
  if (savings > 0) {
    return `${best.title} saves ${formatINR(savings)} vs flying and takes ${formatDuration(timeDiff)} longer door-to-door.`;
  }
  return `${fastest.title} is fastest (${formatDuration(fastest.totalMinutes)}) and ${cheapest.title} is cheapest (${formatINR(cheapest.totalCost)}).`;
}

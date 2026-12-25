import type { FuelPriceInfo, PlacePoint } from '../types';

const FUEL_API_URL = 'https://fuelrate.in/widget/data.json';
const CACHE_KEY = 'trueroute_fuelrate_v1';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

interface FuelRateCity {
  name: string;
  slug: string;
  state: string;
  fuels?: {
    petrol?: {
      price?: number;
      as_of?: string;
    };
  };
}

interface FuelRatePayload {
  generated: string;
  cities: Record<string, FuelRateCity>;
}

interface CachedFuel {
  savedAt: number;
  payload: FuelRatePayload;
}

const CITY_ALIASES: Record<string, string> = {
  'new delhi': 'delhi',
  bangalore: 'bengaluru',
  bombay: 'mumbai',
  calcutta: 'kolkata',
  madras: 'chennai',
  gurgaon: 'gurugram',
  goa: 'panjim',
  panaji: 'panjim',
  mysore: 'mysore',
  mysuru: 'mysore',
  thiruvananthapuram: 'trivandrum',
  trivandrum: 'trivandrum',
  cochin: 'kochi',
  ernakulam: 'kochi',
  allahabad: 'prayagraj',
  benares: 'varanasi',
  vizag: 'visakhapatnam',
};

let memoryCache: FuelRatePayload | null = null;

function readStorageCache(): FuelRatePayload | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedFuel;
    if (Date.now() - parsed.savedAt < CACHE_TTL_MS && parsed.payload?.cities) {
      return parsed.payload;
    }
    return null;
  } catch {
    return null;
  }
}

function writeStorageCache(payload: FuelRatePayload): void {
  try {
    const entry: CachedFuel = { savedAt: Date.now(), payload };
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore quota errors
  }
}

export async function loadFuelRates(): Promise<FuelRatePayload | null> {
  if (memoryCache) return memoryCache;
  const stored = readStorageCache();
  if (stored) {
    memoryCache = stored;
    return stored;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(FUEL_API_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`Fuel API HTTP ${res.status}`);
    const payload = (await res.json()) as FuelRatePayload;
    if (!payload?.cities) throw new Error('Invalid fuel payload');
    memoryCache = payload;
    writeStorageCache(payload);
    return payload;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function normalize(text?: string): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveFuelPriceForPlace(
  payload: FuelRatePayload | null,
  place: PlacePoint | null,
  fallbackCityName?: string
): FuelPriceInfo {
  if (!payload || !payload.cities) {
    return {
      pricePerL: 102.0,
      cityName: fallbackCityName || place?.city || 'India avg',
      updatedDate: 'Est.',
      source: 'fallback',
    };
  }

  const entries = Object.values(payload.cities);
  const candidates = [
    normalize(place?.city),
    normalize(fallbackCityName),
    normalize(place?.label),
  ].filter(Boolean);

  // 1. Exact city / alias match
  for (const raw of candidates) {
    const mapped = CITY_ALIASES[raw] ?? raw;
    const direct = payload.cities[mapped];
    if (direct?.fuels?.petrol?.price) {
      return {
        pricePerL: direct.fuels.petrol.price,
        cityName: direct.name,
        updatedDate: direct.fuels.petrol.as_of ?? payload.generated,
        source: 'live',
      };
    }
    const found = entries.find(
      (c) =>
        c.name.toLowerCase() === mapped ||
        raw.includes(c.name.toLowerCase()) ||
        (CITY_ALIASES[c.name.toLowerCase()] &&
          raw.includes(CITY_ALIASES[c.name.toLowerCase()]))
    );
    if (found?.fuels?.petrol?.price) {
      return {
        pricePerL: found.fuels.petrol.price,
        cityName: found.name,
        updatedDate: found.fuels.petrol.as_of ?? payload.generated,
        source: 'live',
      };
    }
  }

  // 2. State match
  const stateNorm = normalize(place?.state);
  if (stateNorm) {
    const stateMatch = entries.find(
      (c) =>
        normalize(c.state) === stateNorm &&
        typeof c.fuels?.petrol?.price === 'number'
    );
    if (stateMatch?.fuels?.petrol?.price) {
      return {
        pricePerL: stateMatch.fuels.petrol.price,
        cityName: stateMatch.name,
        updatedDate: stateMatch.fuels.petrol.as_of ?? payload.generated,
        source: 'live',
      };
    }
  }

  // 3. Default to Delhi live price or median of available cities
  const delhi = payload.cities['delhi'];
  if (delhi?.fuels?.petrol?.price) {
    return {
      pricePerL: delhi.fuels.petrol.price,
      cityName: 'Delhi',
      updatedDate: delhi.fuels.petrol.as_of ?? payload.generated,
      source: 'live',
    };
  }

  const allPrices = entries
    .map((c) => c.fuels?.petrol?.price)
    .filter((p): p is number => typeof p === 'number')
    .sort((a, b) => a - b);

  return {
    pricePerL: allPrices[Math.floor(allPrices.length / 2)] ?? 102.0,
    cityName: 'India avg',
    updatedDate: payload.generated,
    source: allPrices.length > 0 ? 'live' : 'fallback',
  };
}

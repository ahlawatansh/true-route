export type TravelMode = 'flight' | 'train' | 'bus' | 'car' | 'walk';
export type PinTarget = 'from' | 'to' | null;

export interface PlacePoint {
  label: string;        // Short display address (e.g. "Connaught Place, New Delhi")
  sublabel?: string;    // State / postcode / extra context
  city?: string;        // Detected city for fuel price lookup
  state?: string;       // Detected state for fuel price fallback
  lat: number;
  lng: number;
  magicKey?: string;    // Optional ArcGIS suggest magicKey for pinpoint coordinate lookup
  fullText?: string;    // Original suggest text paired with magicKey
}

export interface City {
  id: string;
  name: string;
  state: string;
  lat: number;
  lng: number;
  airportCode: string;
  airportLat: number;
  airportLng: number;
  airportCabMin: number;
  airportCabCost: number;
  stationName: string;
  stationCabMin: number;
  stationCabCost: number;
}

export interface Corridor {
  from: string;
  to: string;
  flightMin: number;
  flightFare: number;
  trainName: string;
  trainMin: number;
  trainFare: number;
  busMin: number;
  busFare: number;
  roadKm: number;
  driveMin: number;
  tollCost: number;
}

export interface FuelPriceInfo {
  pricePerL: number;
  cityName: string;
  updatedDate: string;
  source: 'live' | 'fallback';
}

export interface TrafficInfo {
  isPeak: boolean;
  label: string;
  cityMultiplier: number;
  highwayMultiplier: number;
}

export interface OsrmRoute {
  coordinates: [number, number][]; // [lat, lng]
  distanceKm: number;
  durationMin: number;
  source: 'osrm' | 'fallback';
}

export interface ResolvedLegMetrics {
  mainDrive: OsrmRoute;
  walkRoute: OsrmRoute;
  originAirportCab: OsrmRoute;
  destAirportCab: OsrmRoute;
  originStationCab: OsrmRoute;
  destStationCab: OsrmRoute;
  originHub: City;
  destHub: City;
}

export interface TimeSegment {
  key: 'access' | 'buffer' | 'transit' | 'exit' | 'egress' | 'stops';
  label: string;
  minutes: number;
  kind: 'cab' | 'wait' | 'travel';
}

export interface CostItem {
  label: string;
  detail: string;
  amount: number;
}

export type WinnerBadge = 'fastest' | 'cheapest' | 'best-value';

export interface ModeResult {
  mode: TravelMode;
  title: string;
  subtitle: string;
  available: boolean;
  totalMinutes: number;
  totalCost: number;
  score: number;
  segments: TimeSegment[];
  costs: CostItem[];
  badges: WinnerBadge[];
  color: string;
  note?: string;
}

export interface ComparisonResult {
  from: PlacePoint;
  to: PlacePoint;
  originHub: City;
  destHub: City;
  distanceKm: number;
  estimateSource: 'typical' | 'estimated';
  fuel: FuelPriceInfo;
  traffic: TrafficInfo;
  results: ModeResult[];
  cheapestMode: TravelMode;
  fastestMode: TravelMode;
  bestValueMode: TravelMode;
  verdict: string;
}

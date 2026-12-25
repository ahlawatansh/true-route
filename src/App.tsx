import { useCallback, useEffect, useMemo, useState } from 'react';
import citiesData from './data/cities.json';
import type {
  City,
  FuelPriceInfo,
  PinTarget,
  PlacePoint,
  ResolvedLegMetrics,
  TravelMode,
} from './types';
import { calculateComparison, detectCurrentTraffic } from './lib/calculator';
import { loadFuelRates, resolveFuelPriceForPlace } from './lib/fuelApi';
import { reverseGeocode } from './lib/geocoding';
import { fetchAllLegMetrics } from './lib/osrm';
import { decodeUrlState, encodeUrlState } from './lib/urlState';
import { LogoMark } from './components/LogoMark';
import { AddressInput } from './components/AddressInput';
import { RouteMap } from './components/RouteMap';
import { ModeCard } from './components/ModeCard';
import { ShareVerdict } from './components/ShareVerdict';

const CITIES: City[] = citiesData as City[];

const QUICK_ROUTES: { label: string; from: PlacePoint; to: PlacePoint }[] = [
  {
    label: 'India Gate → Connaught Place',
    from: { label: 'India Gate, New Delhi', city: 'Delhi', state: 'Delhi', lat: 28.6129, lng: 77.2295 },
    to: { label: 'Connaught Place, New Delhi', city: 'Delhi', state: 'Delhi', lat: 28.6315, lng: 77.2167 },
  },
  {
    label: 'Delhi → Jaipur',
    from: { label: 'Connaught Place, New Delhi', city: 'Delhi', state: 'Delhi', lat: 28.6315, lng: 77.2167 },
    to: { label: 'Hawa Mahal, Jaipur', city: 'Jaipur', state: 'Rajasthan', lat: 26.9239, lng: 75.8267 },
  },
  {
    label: 'Mumbai → Pune',
    from: { label: 'Bandra Kurla Complex, Mumbai', city: 'Mumbai', state: 'Maharashtra', lat: 19.0653, lng: 72.8687 },
    to: { label: 'Shivajinagar, Pune', city: 'Pune', state: 'Maharashtra', lat: 18.5308, lng: 73.8475 },
  },
  {
    label: 'Bengaluru → Goa',
    from: { label: 'Indiranagar, Bengaluru', city: 'Bengaluru', state: 'Karnataka', lat: 12.9784, lng: 77.6408 },
    to: { label: 'Panaji, Goa', city: 'Panaji', state: 'Goa', lat: 15.4909, lng: 73.8278 },
  },
];

const HERO_FEATURES = [
  {
    icon: 'route',
    title: 'Real door-to-door',
    desc: 'Includes cab legs to airports and stations — not just terminal-to-terminal time.',
  },
  {
    icon: 'local_gas_station',
    title: 'Live fuel & traffic',
    desc: 'Pulls daily city petrol rates and adjusts automatically for IST rush hours.',
  },
  {
    icon: 'commute',
    title: '5 modes compared',
    desc: 'Walk, Car, Bus, Train, and Flight ranked clearly by time and total cost.',
  },
];

function getInitial() {
  return decodeUrlState(window.location.search);
}

export default function App() {
  const initial = useMemo(() => getInitial(), []);

  const [fromPlace, setFromPlace] = useState<PlacePoint | null>(initial.from);
  const [toPlace, setToPlace] = useState<PlacePoint | null>(initial.to);
  const [pinTarget, setPinTarget] = useState<PinTarget>(null);
  const [legs, setLegs] = useState<ResolvedLegMetrics | null>(null);
  const [routing, setRouting] = useState(false);
  const [fuelPayload, setFuelPayload] = useState<Awaited<ReturnType<typeof loadFuelRates>>>(null);
  const [hoveredMode, setHoveredMode] = useState<TravelMode | null>(null);
  const [selectedMode, setSelectedMode] = useState<TravelMode | null>(null);

  const traffic = useMemo(() => detectCurrentTraffic(), []);
  const hasBothPins = Boolean(fromPlace && toPlace);

  useEffect(() => {
    let active = true;
    loadFuelRates().then((data) => {
      if (active) setFuelPayload(data);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const qs = encodeUrlState(fromPlace, toPlace);
    window.history.replaceState(null, '', `${window.location.pathname}${qs}`);
  }, [fromPlace, toPlace]);

  useEffect(() => {
    if (!fromPlace || !toPlace) {
      setLegs(null);
      setRouting(false);
      return;
    }

    let cancelled = false;
    setRouting(true);
    fetchAllLegMetrics(fromPlace, toPlace, CITIES)
      .then((res) => {
        if (!cancelled) setLegs(res);
      })
      .finally(() => {
        if (!cancelled) setRouting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fromPlace?.lat, fromPlace?.lng, toPlace?.lat, toPlace?.lng]);

  const fuel: FuelPriceInfo = useMemo(
    () => resolveFuelPriceForPlace(fuelPayload, fromPlace, legs?.originHub.name),
    [fuelPayload, fromPlace, legs?.originHub.name]
  );

  const comparison = useMemo(() => {
    if (!fromPlace || !toPlace || !legs) return null;
    return calculateComparison(fromPlace, toPlace, legs, fuel, traffic);
  }, [fromPlace, toPlace, legs, fuel, traffic]);

  const maxMinutes = useMemo(() => {
    if (!comparison) return 1;
    return Math.max(...comparison.results.map((r) => r.totalMinutes), 1);
  }, [comparison]);

  const handleMapPick = useCallback(
    async (lat: number, lng: number) => {
      if (!pinTarget) return;
      const target = pinTarget;
      setPinTarget(null);
      const placeholder: PlacePoint = {
        label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        sublabel: 'Resolving address…',
        lat,
        lng,
      };
      if (target === 'from') setFromPlace(placeholder);
      else setToPlace(placeholder);

      const resolved = await reverseGeocode(lat, lng);
      if (target === 'from') setFromPlace(resolved);
      else setToPlace(resolved);
    },
    [pinTarget]
  );

  const handleDragPin = useCallback(async (which: 'from' | 'to', lat: number, lng: number) => {
    const temp: PlacePoint = {
      label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      lat,
      lng,
    };
    if (which === 'from') setFromPlace(temp);
    else setToPlace(temp);

    const resolved = await reverseGeocode(lat, lng);
    if (which === 'from') setFromPlace(resolved);
    else setToPlace(resolved);
  }, []);

  const handleSwap = () => {
    setFromPlace(toPlace);
    setToPlace(fromPlace);
  };

  const handleReset = () => {
    setFromPlace(null);
    setToPlace(null);
    setPinTarget(null);
    setSelectedMode(null);
  };

  const buildShareUrl = useCallback(() => {
    const qs = encodeUrlState(fromPlace, toPlace);
    return `${window.location.origin}${window.location.pathname}${qs}`;
  }, [fromPlace, toPlace]);

  const mapActiveMode = hoveredMode ?? selectedMode;

  const searchControls = (
    <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
      <AddressInput
        placeholder="From exact address or place"
        ariaLabel="Origin address"
        value={fromPlace}
        onChange={setFromPlace}
        pinActive={pinTarget === 'from'}
        onPinClick={() => setPinTarget((t) => (t === 'from' ? null : 'from'))}
        pinTitle="Drop From pin on map"
      />

      <button
        type="button"
        onClick={handleSwap}
        title="Swap origin and destination"
        aria-label="Swap origin and destination"
        className="hidden sm:flex items-center justify-center w-11 h-11 rounded-xl bg-[#080c18]/75 backdrop-blur-md border border-white/[0.08] text-slate-400 hover:border-white/[0.16] hover:text-white transition-all shrink-0"
      >
        <span className="material-symbols-rounded text-[14px]">swap_horiz</span>
      </button>

      <AddressInput
        placeholder="To exact address or place"
        ariaLabel="Destination address"
        value={toPlace}
        onChange={setToPlace}
        pinActive={pinTarget === 'to'}
        onPinClick={() => setPinTarget((t) => (t === 'to' ? null : 'to'))}
        pinTitle="Drop To pin on map"
      />
    </div>
  );

  return (
    <div className="relative min-h-screen flex flex-col bg-[#03050a] bg-texture text-slate-100 overflow-x-clip">
      {/* Soft top ambient halo — moves smoothly with page scroll */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[960px] h-[520px] rounded-full opacity-70 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(59,130,246,0.18) 0%, rgba(14,165,233,0.06) 45%, transparent 72%)',
        }}
      />

      {hasBothPins ? (
        /* Sticky Compact Header for Active Results */
        <header className="sticky top-0 z-40 border-b border-white/8 bg-[#03050a]/88 backdrop-blur-xl">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
            <div className="flex items-center justify-between lg:justify-start shrink-0 lg:mr-3">
              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset True Route"
                className="focus:outline-none"
              >
                <LogoMark />
              </button>
              <div className="flex lg:hidden items-center">
                <ShareVerdict onShareUrl={buildShareUrl} />
              </div>
            </div>

            {searchControls}

            <div className="hidden lg:flex items-center shrink-0">
              <ShareVerdict onShareUrl={buildShareUrl} />
            </div>
          </div>
        </header>
      ) : (
        /* Clean Minimal Hero Navigation */
        <header className="relative z-40">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between">
            <button
              type="button"
              onClick={handleReset}
              aria-label="True Route Home"
              className="focus:outline-none"
            >
              <LogoMark />
            </button>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className="relative z-10 flex-1">
        {!hasBothPins ? (
          /* Modern Attractive Hero Section */
          <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-16 space-y-9 sm:space-y-11">
            {/* Hero Headline Block */}
            <div className="max-w-3xl mx-auto text-center space-y-5">
              <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-[-0.03em] text-white leading-[1.06]">
                Compare every route
                <span className="block bg-gradient-to-r from-sky-300 via-blue-400 to-cyan-300 bg-clip-text text-transparent">
                  door to door
                </span>
              </h1>

              <p className="text-sm sm:text-base text-slate-400 max-w-2xl mx-auto leading-relaxed">
                Enter exact addresses or drop pins on the map to compare modes
                <br className="hidden sm:block" /> with real taxi fares, highway distance, and live petrol rates.
              </p>
            </div>

            {/* Unified Search Row */}
            <div className="relative z-50 max-w-3xl mx-auto space-y-3.5">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                {searchControls}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {QUICK_ROUTES.map((r) => (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => {
                      setFromPlace(r.from);
                      setToPlace(r.to);
                      setSelectedMode(null);
                    }}
                    className="h-8 px-3.5 rounded-full bg-[#080c18]/70 border border-white/[0.08] hover:border-white/[0.18] hover:bg-white/[0.05] text-[11px] font-medium text-slate-300 hover:text-white backdrop-blur-md transition-all"
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Map Showcase */}
            <div className="relative z-0 max-w-5xl mx-auto">
              <RouteMap
                from={fromPlace}
                to={toPlace}
                legs={legs}
                activeMode={mapActiveMode}
                pinTarget={pinTarget}
                onMapPick={handleMapPick}
                onDragPin={handleDragPin}
                onUseLiveLocation={(lat, lng) => handleDragPin('from', lat, lng)}
                onSelectMode={(m) =>
                  setSelectedMode((prev) => (prev === m ? null : m))
                }
                className="h-[340px] sm:h-[430px] w-full"
              />
            </div>

            {/* Minimal 3-Column Feature Row */}
            <div className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8 pt-6 border-t border-white/[0.06]">
              {HERO_FEATURES.map((item) => (
                <div key={item.title} className="flex items-start gap-3">
                  <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#080c18]/75 border border-white/[0.08] text-blue-400/90 shrink-0 mt-0.5">
                    <span className="material-symbols-rounded text-[14px]">
                      {item.icon}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-display text-sm font-semibold text-white">
                      {item.title}
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : (
          /* Active Split Results View */
          <section className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-5 space-y-4 order-2 lg:order-1">
                {routing && !comparison ? (
                  <div className="flex items-center gap-2.5 py-12 text-sm text-slate-300">
                    <span className="material-symbols-rounded text-[16px] text-blue-400 tr-spin">
                      progress_activity
                    </span>
                    <span>Calculating real door-to-door routes…</span>
                  </div>
                ) : comparison ? (
                  <>
                    <div className="space-y-1.5 pb-1">
                      <p className="text-[15px] font-medium text-white leading-snug">
                        {comparison.verdict}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 tabular-nums">
                        <span>{comparison.distanceKm} km road</span>
                        {routing && (
                          <span className="inline-flex items-center gap-1 text-blue-400">
                            <span className="material-symbols-rounded text-[13px] tr-spin">
                              progress_activity
                            </span>
                            Updating
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {comparison.results.map((res) => (
                        <ModeCard
                          key={res.mode}
                          result={res}
                          maxMinutes={maxMinutes}
                          isSelected={selectedMode === res.mode}
                          onHover={setHoveredMode}
                          onSelect={(m) =>
                            setSelectedMode((prev) => (prev === m ? null : m))
                          }
                        />
                      ))}
                    </div>
                  </>
                ) : null}
              </div>

              <div className="lg:col-span-7 lg:sticky lg:top-[76px] order-1 lg:order-2">
                <RouteMap
                  from={fromPlace}
                  to={toPlace}
                  legs={legs}
                  activeMode={mapActiveMode}
                  pinTarget={pinTarget}
                  onMapPick={handleMapPick}
                  onDragPin={handleDragPin}
                  onUseLiveLocation={(lat, lng) => handleDragPin('from', lat, lng)}
                  onSelectMode={(m) =>
                    setSelectedMode((prev) => (prev === m ? null : m))
                  }
                  className="h-[320px] sm:h-[420px] lg:h-[calc(100vh-120px)] min-h-[300px] lg:min-h-[500px] w-full"
                />
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="relative z-10 border-t border-white/6 py-3.5 px-4 text-center text-[11px] text-slate-500">
        Live fuel via FuelRate • Addresses via OpenStreetMap • Routes via OSRM
      </footer>
    </div>
  );
}

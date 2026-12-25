import React, { useEffect, useMemo, useState } from 'react';
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { City, PinTarget, PlacePoint, ResolvedLegMetrics, TravelMode } from '../types';
import { generateCurvedArc } from '../lib/geo';

interface RouteMapProps {
  from: PlacePoint | null;
  to: PlacePoint | null;
  legs: ResolvedLegMetrics | null;
  activeMode: TravelMode | null;
  pinTarget: PinTarget;
  onMapPick: (lat: number, lng: number) => void;
  onDragPin: (which: 'from' | 'to', lat: number, lng: number) => void;
  onUseLiveLocation: (lat: number, lng: number) => void;
  onSelectMode: (mode: TravelMode) => void;
  className?: string;
}

const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const INDIA_CENTER: [number, number] = [22.5, 79.0];

// Bright luminous colors for dark map (default) and high-contrast colors for light map
const DARK_ROUTE_COLORS: Record<TravelMode, string> = {
  car: '#38bdf8',
  train: '#22d3ee',
  flight: '#f8fafc',
  bus: '#a78bfa',
  walk: '#34d399',
};

const LIGHT_ROUTE_COLORS: Record<TravelMode, string> = {
  car: '#2563eb',
  train: '#0284c7',
  flight: '#0f172a',
  bus: '#7c3aed',
  walk: '#059669',
};

function createPinIcon(
  coreColor: string,
  ringColor: string,
  textColor: string,
  borderColor: string,
  label: string
): L.DivIcon {
  return L.divIcon({
    className: 'tr-hub-marker',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `<div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;cursor:grab;">
      <span class="tr-pin-grow" style="position:absolute;width:24px;height:24px;border-radius:9999px;background:${ringColor};"></span>
      <span style="position:relative;width:20px;height:20px;border-radius:9999px;background:${coreColor};border:2.5px solid ${borderColor};display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:800;color:${textColor};font-family:Outfit,Inter,sans-serif;">${label}</span>
    </div>`,
  });
}

function createLiveGpsIcon(): L.DivIcon {
  return L.divIcon({
    className: 'tr-hub-marker',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <span class="tr-pin-grow" style="position:absolute;width:20px;height:20px;border-radius:9999px;background:rgba(56,189,248,0.45);"></span>
      <span style="position:relative;width:11px;height:11px;border-radius:9999px;background:#38bdf8;border:2px solid #ffffff;"></span>
    </div>`,
  });
}

function createHubDot(dark: boolean): L.DivIcon {
  return L.divIcon({
    className: 'tr-hub-marker',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<div style="width:14px;height:14px;display:flex;align-items:center;justify-content:center;">
      <span style="width:8px;height:8px;border-radius:9999px;background:${dark ? '#f8fafc' : '#0f172a'};border:2px solid ${dark ? '#020308' : '#ffffff'};"></span>
    </div>`,
  });
}

interface GlowingRouteProps {
  positions: [number, number][];
  color: string;
  opacity: number;
  dashArray?: string;
  isHighlighted: boolean;
  onClick?: () => void;
}

const GlowingRoute: React.FC<GlowingRouteProps> = ({
  positions,
  color,
  opacity,
  dashArray,
  isHighlighted,
  onClick,
}) => {
  if (positions.length < 2) return null;
  return (
    <>
      <Polyline
        positions={positions}
        interactive={false}
        pathOptions={{
          color,
          weight: isHighlighted ? 11 : 7,
          opacity: opacity * (isHighlighted ? 0.36 : 0.24),
          lineCap: 'round',
          lineJoin: 'round',
        }}
      />
      <Polyline
        positions={positions}
        pathOptions={{
          color,
          weight: isHighlighted ? 3.2 : 2.3,
          opacity,
          dashArray,
          lineCap: 'round',
          lineJoin: 'round',
        }}
        eventHandlers={onClick ? { click: onClick } : undefined}
      />
    </>
  );
};

const MapClickHandler: React.FC<{
  pinTarget: PinTarget;
  onPick: (lat: number, lng: number) => void;
}> = ({ pinTarget, onPick }) => {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    container.style.cursor = pinTarget ? 'crosshair' : '';
    return () => {
      container.style.cursor = '';
    };
  }, [map, pinTarget]);

  useMapEvents({
    click(e) {
      if (pinTarget) {
        onPick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
};

const MapViewportSync: React.FC<{
  from: PlacePoint | null;
  to: PlacePoint | null;
}> = ({ from, to }) => {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
      if (from && to) {
        const bounds = L.latLngBounds([
          [from.lat, from.lng],
          [to.lat, to.lng],
        ]);
        map.fitBounds(bounds, {
          padding: [56, 56],
          maxZoom: 15,
          animate: true,
          duration: 0.45,
        });
      } else if (from) {
        map.setView([from.lat, from.lng], Math.max(map.getZoom(), 12), {
          animate: true,
        });
      } else if (to) {
        map.setView([to.lat, to.lng], Math.max(map.getZoom(), 12), {
          animate: true,
        });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [map, from?.lat, from?.lng, to?.lat, to?.lng]);

  return null;
};

export const RouteMap: React.FC<RouteMapProps> = ({
  from,
  to,
  legs,
  activeMode,
  pinTarget,
  onMapPick,
  onDragPin,
  onUseLiveLocation,
  onSelectMode,
  className = '',
}) => {
  // Default: Dark OSM; toggleable to Light OSM
  const [mapTheme, setMapTheme] = useState<'dark' | 'light'>('dark');
  const [locating, setLocating] = useState(false);
  const [liveCoords, setLiveCoords] = useState<[number, number] | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const isDark = mapTheme === 'dark';
  const palette = isDark ? DARK_ROUTE_COLORS : LIGHT_ROUTE_COLORS;

  const liveIcon = useMemo(() => createLiveGpsIcon(), []);

  const resolveIpLocation = async (): Promise<boolean> => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch('https://ipwho.is/', { signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) return false;
      const data = await res.json();
      if (!data?.success) return false;
      const lat = Number(data.latitude);
      const lng = Number(data.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
      setLiveCoords([lat, lng]);
      onUseLiveLocation(lat, lng);
      setLocError('Approximate location — drag pin to fine-tune');
      window.setTimeout(() => setLocError(null), 4000);
      return true;
    } catch {
      return false;
    }
  };

  const handleLiveLocation = async () => {
    setLocError(null);
    setLocating(true);

    if (!navigator.geolocation) {
      const ok = await resolveIpLocation();
      setLocating(false);
      if (!ok) {
        setLocError('Location unavailable — drop your pin on the map');
        window.setTimeout(() => setLocError(null), 4000);
      }
      return;
    }

    let finished = false;
    let watchId: number | null = null;
    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    const fail = async (msg: string, allowIpFallback: boolean) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (allowIpFallback) {
        const ok = await resolveIpLocation();
        setLocating(false);
        if (ok) return;
      }
      setLocating(false);
      setLocError(msg);
      window.setTimeout(() => setLocError(null), 4500);
    };

    const succeed = (pos: GeolocationPosition) => {
      if (finished) return;
      finished = true;
      cleanup();
      const { latitude, longitude } = pos.coords;
      setLiveCoords([latitude, longitude]);
      setLocating(false);
      onUseLiveLocation(latitude, longitude);
    };

    // Tier 2: browser Wi-Fi/network watchPosition
    const startWifiWatch = () => {
      const hardTimer = window.setTimeout(() => {
        void fail('Location unavailable — drop your pin on the map', true);
      }, 5000);

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          window.clearTimeout(hardTimer);
          succeed(pos);
        },
        (watchErr) => {
          if (watchErr.code === watchErr.PERMISSION_DENIED) {
            window.clearTimeout(hardTimer);
            void fail('Location permission denied — allow in site settings', false);
          }
        },
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
      );
    };

    // Tier 1: exact browser GPS
    navigator.geolocation.getCurrentPosition(
      succeed,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          void fail('Location permission denied — allow in site settings', false);
          return;
        }
        startWifiWatch();
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 }
    );
  };

  const fromIcon = useMemo(
    () =>
      createPinIcon(
        isDark ? '#38bdf8' : '#2563eb',
        isDark ? 'rgba(56, 189, 248, 0.45)' : 'rgba(37, 99, 235, 0.35)',
        isDark ? '#020308' : '#ffffff',
        isDark ? '#020308' : '#ffffff',
        'A'
      ),
    [isDark]
  );

  const toIcon = useMemo(
    () =>
      createPinIcon(
        isDark ? '#38bdf8' : '#2563eb',
        isDark ? 'rgba(56, 189, 248, 0.45)' : 'rgba(37, 99, 235, 0.35)',
        isDark ? '#020308' : '#ffffff',
        isDark ? '#020308' : '#ffffff',
        'B'
      ),
    [isDark]
  );

  const hubIcon = useMemo(() => createHubDot(isDark), [isDark]);

  const originHub: City | undefined = legs?.originHub;
  const destHub: City | undefined = legs?.destHub;

  const flightArc = useMemo(() => {
    if (!from || !to) return [];
    const a: [number, number] = originHub
      ? [originHub.airportLat, originHub.airportLng]
      : [from.lat, from.lng];
    const b: [number, number] = destHub
      ? [destHub.airportLat, destHub.airportLng]
      : [to.lat, to.lng];
    return generateCurvedArc(a, b, 0.22, 52);
  }, [from, to, originHub, destHub]);

  const trainArc = useMemo(() => {
    if (!from || !to) return [];
    const a: [number, number] = originHub
      ? [originHub.lat, originHub.lng]
      : [from.lat, from.lng];
    const b: [number, number] = destHub
      ? [destHub.lat, destHub.lng]
      : [to.lat, to.lng];
    return generateCurvedArc(a, b, -0.14, 48);
  }, [from, to, originHub, destHub]);

  const roadCoords = useMemo(() => {
    if (legs?.mainDrive.coordinates) return legs.mainDrive.coordinates;
    if (from && to) {
      return generateCurvedArc([from.lat, from.lng], [to.lat, to.lng], 0.06, 36);
    }
    return [];
  }, [legs, from, to]);

  const busCoords = useMemo<[number, number][]>(() => {
    if (roadCoords.length < 2) return roadCoords;
    return roadCoords.map(([lat, lng], i) =>
      i === 0 || i === roadCoords.length - 1 ? [lat, lng] : [lat - 0.012, lng + 0.012]
    );
  }, [roadCoords]);

  const walkCoords = useMemo(() => {
    if (!legs?.walkRoute.coordinates) return [];
    return legs.walkRoute.coordinates;
  }, [legs]);

  const opacityFor = (mode: TravelMode) => {
    if (!activeMode) return mode === 'bus' ? 0.72 : 0.94;
    return activeMode === mode ? 1.0 : 0.16;
  };

  const showAirAndRail = Boolean(
    from &&
      to &&
      originHub &&
      destHub &&
      originHub.id !== destHub.id &&
      (legs?.mainDrive.distanceKm ?? 0) >= 25
  );
  const showWalk = Boolean(legs && legs.walkRoute.distanceKm <= 35);

  const legendItems = [
    ...(showAirAndRail
      ? ([
          { mode: 'flight' as const, label: 'Flight', dashed: true },
          { mode: 'train' as const, label: 'Train', dashed: false },
          { mode: 'bus' as const, label: 'Bus', dashed: false },
        ] as const)
      : []),
    { mode: 'car' as const, label: 'Car', dashed: false },
    ...(showWalk ? ([{ mode: 'walk' as const, label: 'Walk', dashed: true }] as const) : []),
  ];

  return (
    <div
      className={`relative rounded-2xl overflow-hidden transition-colors ${
        isDark
          ? 'tr-map-dark tr-map-osm-dark bg-[#03050a]'
          : 'tr-map-light bg-slate-100'
      } ${className}`}
    >
      <div className={`w-full h-full ${isDark ? 'tr-map-blend-dark' : ''}`}>
        <MapContainer
          center={INDIA_CENTER}
          zoom={5}
          scrollWheelZoom={true}
          zoomControl={false}
          className="w-full h-full z-0"
        >
          <ZoomControl position="topright" />
          <TileLayer
            url={OSM_TILES}
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            maxZoom={19}
            updateWhenIdle={false}
            updateWhenZooming={false}
            keepBuffer={4}
          />

          <MapClickHandler pinTarget={pinTarget} onPick={onMapPick} />
          <MapViewportSync from={from} to={to} />

          {showAirAndRail && busCoords.length >= 2 && (
            <GlowingRoute
              positions={busCoords}
              color={palette.bus}
              opacity={opacityFor('bus')}
              dashArray="3 7"
              isHighlighted={activeMode === 'bus'}
              onClick={() => onSelectMode('bus')}
            />
          )}

          {roadCoords.length >= 2 && (
            <GlowingRoute
              positions={roadCoords}
              color={palette.car}
              opacity={opacityFor('car')}
              isHighlighted={activeMode === 'car'}
              onClick={() => onSelectMode('car')}
            />
          )}

          {showWalk && walkCoords.length >= 2 && (
            <GlowingRoute
              positions={walkCoords}
              color={palette.walk}
              opacity={opacityFor('walk')}
              dashArray="5 6"
              isHighlighted={activeMode === 'walk'}
              onClick={() => onSelectMode('walk')}
            />
          )}

          {showAirAndRail && trainArc.length >= 2 && (
            <>
              <GlowingRoute
                positions={trainArc}
                color={palette.train}
                opacity={opacityFor('train')}
                isHighlighted={activeMode === 'train'}
                onClick={() => onSelectMode('train')}
              />
              {legs?.originStationCab.coordinates && (
                <Polyline
                  positions={legs.originStationCab.coordinates}
                  pathOptions={{
                    color: palette.train,
                    weight: 1.8,
                    opacity: opacityFor('train') * 0.72,
                    dashArray: '3 5',
                  }}
                />
              )}
              {legs?.destStationCab.coordinates && (
                <Polyline
                  positions={legs.destStationCab.coordinates}
                  pathOptions={{
                    color: palette.train,
                    weight: 1.8,
                    opacity: opacityFor('train') * 0.72,
                    dashArray: '3 5',
                  }}
                />
              )}
            </>
          )}

          {showAirAndRail && flightArc.length >= 2 && (
            <>
              <GlowingRoute
                positions={flightArc}
                color={palette.flight}
                opacity={opacityFor('flight')}
                dashArray="6 8"
                isHighlighted={activeMode === 'flight'}
                onClick={() => onSelectMode('flight')}
              />
              {legs?.originAirportCab.coordinates && (
                <Polyline
                  positions={legs.originAirportCab.coordinates}
                  pathOptions={{
                    color: palette.flight,
                    weight: 1.8,
                    opacity: opacityFor('flight') * 0.72,
                    dashArray: '3 5',
                  }}
                />
              )}
              {legs?.destAirportCab.coordinates && (
                <Polyline
                  positions={legs.destAirportCab.coordinates}
                  pathOptions={{
                    color: palette.flight,
                    weight: 1.8,
                    opacity: opacityFor('flight') * 0.72,
                    dashArray: '3 5',
                  }}
                />
              )}
              {originHub && (
                <Marker position={[originHub.airportLat, originHub.airportLng]} icon={hubIcon}>
                  <Tooltip direction="top" offset={[0, -6]} className="tr-tooltip">
                    {originHub.airportCode} Airport
                  </Tooltip>
                </Marker>
              )}
              {destHub && (
                <Marker position={[destHub.airportLat, destHub.airportLng]} icon={hubIcon}>
                  <Tooltip direction="top" offset={[0, -6]} className="tr-tooltip">
                    {destHub.airportCode} Airport
                  </Tooltip>
                </Marker>
              )}
            </>
          )}

          {liveCoords && (
            <Marker position={liveCoords} icon={liveIcon}>
              <Tooltip direction="top" offset={[0, -8]} className="tr-tooltip">
                Your live location
              </Tooltip>
            </Marker>
          )}

          {from && (
            <Marker
              position={[from.lat, from.lng]}
              icon={fromIcon}
              draggable={true}
              eventHandlers={{
                dragend(e) {
                  const pos = e.target.getLatLng();
                  onDragPin('from', pos.lat, pos.lng);
                },
              }}
            >
              <Tooltip direction="top" offset={[0, -14]} className="tr-tooltip">
                <div className="font-medium text-white">From: {from.label}</div>
                <div className="text-[11px] text-slate-300">Drag pin to adjust</div>
              </Tooltip>
            </Marker>
          )}

          {to && (
            <Marker
              position={[to.lat, to.lng]}
              icon={toIcon}
              draggable={true}
              eventHandlers={{
                dragend(e) {
                  const pos = e.target.getLatLng();
                  onDragPin('to', pos.lat, pos.lng);
                },
              }}
            >
              <Tooltip direction="top" offset={[0, -14]} className="tr-tooltip">
                <div className="font-medium text-white">To: {to.label}</div>
                <div className="text-[11px] text-slate-300">Drag pin to adjust</div>
              </Tooltip>
            </Marker>
          )}
        </MapContainer>
      </div>

      {/* Soft minimalist dissolve vignette into #03050a */}
      {isDark && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[350] tr-map-vignette"
        />
      )}

      {/* Top-left minimalist Dark / Light + Locate me pills */}
      <div className="absolute top-3.5 left-3.5 z-[400] flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMapTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          aria-label={isDark ? 'Switch to light map' : 'Switch to dark map'}
          title={isDark ? 'Switch to light map' : 'Switch to dark map'}
          className={`inline-flex items-center justify-center gap-1.5 rounded-full border backdrop-blur-md px-3 py-1.5 text-[11px] font-medium shadow-lg transition-colors ${
            isDark
              ? 'bg-[#080c18]/90 border-white/12 text-slate-200 hover:bg-[#0c1222]'
              : 'bg-white/92 border-slate-900/12 text-slate-800 hover:bg-white'
          }`}
        >
          <span className="material-symbols-rounded" style={{ fontSize: '11px' }}>
            {isDark ? 'light_mode' : 'dark_mode'}
          </span>
          <span>{isDark ? 'Light map' : 'Dark map'}</span>
        </button>

        <button
          type="button"
          onClick={handleLiveLocation}
          aria-label="Use my live location"
          title="Use my live location"
          className={`inline-flex items-center justify-center gap-1.5 rounded-full border backdrop-blur-md px-3 py-1.5 text-[11px] font-medium shadow-lg transition-colors ${
            isDark
              ? 'bg-[#080c18]/90 border-white/12 text-slate-200 hover:bg-[#0c1222]'
              : 'bg-white/92 border-slate-900/12 text-slate-800 hover:bg-white'
          }`}
        >
          <span
            className={`material-symbols-rounded text-blue-400 ${locating ? 'tr-spin' : ''}`}
            style={{ fontSize: '11px' }}
          >
            {locating ? 'progress_activity' : 'my_location'}
          </span>
          <span>{locating ? 'Locating…' : 'Locate me'}</span>
        </button>

        {pinTarget && (
          <div className="pointer-events-none inline-flex items-center gap-1.5 rounded-full bg-[#080c18]/90 border border-white/12 backdrop-blur-md text-slate-200 px-3 py-1.5 text-[11px] font-medium shadow-lg">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
            <span>Click map to drop {pinTarget === 'from' ? 'A' : 'B'} pin</span>
          </div>
        )}

        {locError && (
          <div className="pointer-events-none inline-flex items-center gap-1.5 rounded-full bg-[#080c18]/92 border border-white/12 backdrop-blur-md text-slate-200 px-3 py-1.5 text-[11px] font-medium shadow-lg">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            <span>{locError}</span>
          </div>
        )}
      </div>

      {/* Route mode legend */}
      {from && to && (
        <div
          className={`absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-1 rounded-xl border shadow-lg backdrop-blur-md p-1 ${
            isDark
              ? 'bg-[#080c18]/88 border-white/12'
              : 'bg-white/92 border-slate-900/12'
          }`}
        >
          {legendItems.map((item) => {
            const isSelected = activeMode === item.mode;
            return (
              <button
                key={item.mode}
                type="button"
                onClick={() => onSelectMode(item.mode)}
                className={`inline-flex items-center gap-1.5 h-7 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                  isSelected
                    ? isDark
                      ? 'bg-white/16 text-white'
                      : 'bg-slate-900 text-white'
                    : isDark
                    ? 'text-slate-300 hover:bg-white/8 hover:text-white'
                    : 'text-slate-700 hover:bg-slate-900/8 hover:text-slate-950'
                }`}
              >
                <span
                  className="inline-block w-3 h-0.5 rounded-full"
                  style={{
                    backgroundColor: item.dashed ? 'transparent' : palette[item.mode],
                    borderTop: item.dashed
                      ? `2px dashed ${palette[item.mode]}`
                      : undefined,
                    boxShadow: isDark ? `0 0 6px ${palette[item.mode]}` : undefined,
                  }}
                />
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

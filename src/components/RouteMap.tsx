import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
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

const MapLibre3DView = lazy(() => import('./MapLibre3DView'));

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

type MapStyleId = 'esri-dark' | 'satellite' | 'vector-3d' | 'osm-dark';

interface MapStyleConfig {
  id: MapStyleId;
  label: string;
  baseUrl?: string;
  labelsUrl?: string;
  attribution?: string;
  maxZoom: number;
  isDarkUi: boolean;
  swatch: string;
}

const MAP_STYLES: MapStyleConfig[] = [
  {
    id: 'esri-dark',
    label: 'Esri Dark',
    baseUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    labelsUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 16,
    isDarkUi: true,
    swatch: 'linear-gradient(135deg, #1e293b 0%, #090d16 100%)',
  },
  {
    id: 'satellite',
    label: 'Satellite',
    baseUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    labelsUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 18,
    isDarkUi: true,
    swatch: 'linear-gradient(135deg, #14532d 0%, #1e3a8a 100%)',
  },
  {
    id: 'vector-3d',
    label: '3D Vector',
    maxZoom: 19,
    isDarkUi: false,
    swatch: 'linear-gradient(135deg, #dbeafe 0%, #60a5fa 100%)',
  },
  {
    id: 'osm-dark',
    label: 'Dark OSM',
    baseUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap',
    maxZoom: 19,
    isDarkUi: true,
    swatch: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%)',
  },
];
const INDIA_CENTER: [number, number] = [22.5, 79.0];

// Bright luminous colors for dark map (default) and high-contrast colors for light map
const DARK_ROUTE_COLORS: Record<TravelMode, string> = {
  car: '#38bdf8',    // Bright electric sky-blue
  train: '#22d3ee',  // Vivid neon cyan
  flight: '#f8fafc', // Crisp glowing white
  bus: '#a78bfa',    // Bright violet-indigo
  walk: '#34d399',   // Neon mint emerald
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
      <span class="tr-pin-grow" style="position:absolute;width:20px;height:20px;border-radius:9999px;background:rgba(56,189,248,0.5);"></span>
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
      <span style="width:8px;height:8px;border-radius:9999px;background:${dark ? '#f8fafc' : '#0f172a'};border:2px solid ${dark ? '#020308' : '#ffffff'};box-shadow:0 0 8px ${dark ? 'rgba(248,250,252,0.75)' : 'rgba(15,23,42,0.4)'};"></span>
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
      {/* Soft glowing outer halo */}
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
      {/* Crisp bright core line */}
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
  // Default: Esri Dark Gray Canvas; 4 styles: Esri Dark, Satellite, 3D Vector (MapLibre), Dark OSM
  const [mapStyleId, setMapStyleId] = useState<MapStyleId>('esri-dark');
  const [layersOpen, setLayersOpen] = useState(false);
  const layersRef = useRef<HTMLDivElement>(null);
  const [locating, setLocating] = useState(false);
  const [liveCoords, setLiveCoords] = useState<[number, number] | null>(null);
  const [locError, setLocError] = useState<string | null>(null);

  const activeStyle = useMemo(
    () => MAP_STYLES.find((s) => s.id === mapStyleId) ?? MAP_STYLES[0],
    [mapStyleId]
  );
  const isDark = activeStyle.isDarkUi;
  const palette = isDark ? DARK_ROUTE_COLORS : LIGHT_ROUTE_COLORS;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (layersRef.current && !layersRef.current.contains(e.target as Node)) {
        setLayersOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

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

  const liveIcon = useMemo(() => createLiveGpsIcon(), []);

  const handleLiveLocation = () => {
    if (!navigator.geolocation) {
      setLocError('Location unavailable — drop your pin on the map');
      window.setTimeout(() => setLocError(null), 4000);
      return;
    }

    setLocError(null);
    setLocating(true);

    let finished = false;
    let watchId: number | null = null;
    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    const fail = (msg: string) => {
      if (finished) return;
      finished = true;
      cleanup();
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

    const fallbackWatch = () => {
      const hardTimer = window.setTimeout(() => {
        fail('Location unavailable — drop your pin on the map');
      }, 10000);

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          window.clearTimeout(hardTimer);
          succeed(pos);
        },
        (watchErr) => {
          if (watchErr.code === watchErr.PERMISSION_DENIED) {
            window.clearTimeout(hardTimer);
            fail('Location permission denied — allow in site settings');
          }
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    };

    navigator.geolocation.getCurrentPosition(
      succeed,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          fail('Location permission denied — allow in site settings');
          return;
        }
        // On macOS Chrome, getCurrentPosition can return POSITION_UNAVAILABLE on a cold fix;
        // watchPosition gives CoreLocation a short window to deliver the first Wi-Fi fix.
        fallbackWatch();
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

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
    from && to && originHub && destHub && originHub.id !== destHub.id && (legs?.mainDrive.distanceKm ?? 0) >= 25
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

  const showDarkEdgeBlend = mapStyleId === 'esri-dark' || mapStyleId === 'osm-dark';

  return (
    <div
      className={`relative rounded-2xl overflow-hidden transition-colors ${
        mapStyleId === 'osm-dark'
          ? 'tr-map-dark tr-map-osm-dark bg-[#03050a]'
          : isDark
          ? 'tr-map-dark bg-[#03050a]'
          : 'tr-map-light bg-slate-100'
      } ${className}`}
    >
      {mapStyleId === 'vector-3d' ? (
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center bg-[#080c18] text-xs text-slate-400">
              Loading 3D vector map…
            </div>
          }
        >
          <MapLibre3DView
            from={from}
            to={to}
            legs={legs}
            pinTarget={pinTarget}
            onMapPick={onMapPick}
          />
        </Suspense>
      ) : (
      <div
        className={`w-full h-full ${showDarkEdgeBlend ? 'tr-map-blend-dark' : ''}`}
      >
        <MapContainer
        center={INDIA_CENTER}
        zoom={5}
        scrollWheelZoom={true}
        zoomControl={false}
        className="w-full h-full z-0"
      >
        <ZoomControl position="topright" />
        {activeStyle.baseUrl && (
          <TileLayer
            key={`base-${activeStyle.id}`}
            url={activeStyle.baseUrl}
            attribution={activeStyle.attribution ?? ''}
            maxZoom={activeStyle.maxZoom}
            updateWhenIdle={false}
            updateWhenZooming={false}
            keepBuffer={4}
          />
        )}
        {activeStyle.labelsUrl && (
          <TileLayer
            key={`labels-${activeStyle.id}`}
            url={activeStyle.labelsUrl}
            maxZoom={activeStyle.maxZoom}
            updateWhenIdle={false}
            updateWhenZooming={false}
            keepBuffer={4}
          />
        )}

        <MapClickHandler pinTarget={pinTarget} onPick={onMapPick} />
        <MapViewportSync from={from} to={to} />

        {/* Bus glowing route */}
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

        {/* Car glowing door-to-door route */}
        {roadCoords.length >= 2 && (
          <GlowingRoute
            positions={roadCoords}
            color={palette.car}
            opacity={opacityFor('car')}
            isHighlighted={activeMode === 'car'}
            onClick={() => onSelectMode('car')}
          />
        )}

        {/* Walk glowing route (layered above Car so both show clearly on short trips) */}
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

        {/* Train glowing route + cab connectors */}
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

        {/* Flight glowing arc + airport cab connectors */}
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

        {/* Live GPS Dot Marker */}
        {liveCoords && (
          <Marker position={liveCoords} icon={liveIcon}>
            <Tooltip direction="top" offset={[0, -8]} className="tr-tooltip">
              Your live location
            </Tooltip>
          </Marker>
        )}

        {/* Draggable Origin Pin (A) */}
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

        {/* Glowing Draggable Destination Pin (B) */}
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
      )}

      {/* Soft minimalist inner vignette dissolving map edges into #03050a */}
      {showDarkEdgeBlend && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[350] tr-map-vignette"
        />
      )}

      {/* Top-left circular Live Location button */}
      <div className="absolute top-3.5 left-3.5 z-[400] flex items-center gap-2.5">
        <button
          type="button"
          onClick={handleLiveLocation}
          aria-label="Use my live location"
          title="Use my live location"
          className={`flex items-center justify-center w-9 h-9 p-2.5 rounded-full border backdrop-blur-md shadow-lg opacity-75 hover:opacity-100 transition-all ${
            isDark
              ? 'bg-[#080c18]/85 border-white/12 hover:bg-white/10'
              : 'bg-white/90 border-slate-900/12 hover:bg-slate-100'
          }`}
        >
          <span
            className={`material-symbols-rounded text-[13px] tr-icon-grad ${
              locating ? 'tr-spin' : ''
            }`}
            style={{
              backgroundImage: 'linear-gradient(to right, #7dd3fc, #60a5fa, #67e8f9)',
            }}
          >
            {locating ? 'progress_activity' : 'my_location'}
          </span>
        </button>

        {pinTarget && (
          <div className="pointer-events-none rounded-full bg-sky-400 text-[#020308] px-3 py-1.5 text-xs font-semibold shadow-lg">
            Click map to drop {pinTarget === 'from' ? 'A' : 'B'} pin
          </div>
        )}

        {locError && (
          <div className="pointer-events-none rounded-full bg-rose-500 text-white px-3 py-1.5 text-xs font-medium shadow-lg">
            {locError}
          </div>
        )}
      </div>

      {/* Bottom-right Google Maps-style 4-map Layers Toggle */}
      <div ref={layersRef} className="absolute bottom-7 right-3 z-[400] flex flex-col items-end gap-2">
        {layersOpen && (
          <div
            className={`flex items-center gap-1.5 p-1.5 rounded-2xl border backdrop-blur-md shadow-xl ${
              isDark
                ? 'bg-[#080c18]/92 border-white/14'
                : 'bg-white/95 border-slate-900/12'
            }`}
          >
            {MAP_STYLES.map((style) => {
              const selected = style.id === mapStyleId;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => {
                    setMapStyleId(style.id);
                    setLayersOpen(false);
                  }}
                  className={`flex flex-col items-center gap-1 p-1.5 rounded-xl transition-all ${
                    selected
                      ? isDark
                        ? 'bg-white/12 text-white ring-1 ring-blue-400/70'
                        : 'bg-blue-50 text-blue-700 ring-1 ring-blue-500/60'
                      : isDark
                      ? 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                      : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className="w-9 h-7 rounded-lg border border-white/15 block"
                    style={{ background: style.swatch }}
                  />
                  <span className="text-[10px] font-medium leading-none">
                    {style.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => setLayersOpen((v) => !v)}
          aria-label="Change map style"
          title="Map layers"
          className={`flex items-center justify-center w-9 h-9 rounded-full border backdrop-blur-md shadow-lg opacity-80 hover:opacity-100 transition-all ${
            layersOpen
              ? 'bg-blue-500 border-blue-400 text-[#020308]'
              : isDark
              ? 'bg-[#080c18]/88 border-white/12 text-slate-200 hover:bg-white/10'
              : 'bg-white/92 border-slate-900/12 text-slate-800 hover:bg-slate-100'
          }`}
        >
          <span className="material-symbols-rounded text-[15px]">layers</span>
        </button>
      </div>

      {/* Mode legend matching active map theme */}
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

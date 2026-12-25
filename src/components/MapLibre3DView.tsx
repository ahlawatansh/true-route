import React, { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { PlacePoint, ResolvedLegMetrics } from '../types';
import { generateCurvedArc } from '../lib/geo';

interface MapLibre3DViewProps {
  from: PlacePoint | null;
  to: PlacePoint | null;
  legs: ResolvedLegMetrics | null;
  pinTarget: 'from' | 'to' | null;
  onMapPick: (lat: number, lng: number) => void;
}

const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

function toGeoJsonCoords(pts: [number, number][]): [number, number][] {
  return pts.map(([lat, lng]) => [lng, lat]);
}

export const MapLibre3DView: React.FC<MapLibre3DViewProps> = ({
  from,
  to,
  legs,
  pinTarget,
  onMapPick,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const pinTargetRef = useRef(pinTarget);
  const onMapPickRef = useRef(onMapPick);

  pinTargetRef.current = pinTarget;
  onMapPickRef.current = onMapPick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OPENFREEMAP_STYLE,
      center: [79.0, 22.5],
      zoom: 4.6,
      pitch: 42,
      bearing: -8,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      if (pinTargetRef.current) {
        onMapPickRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    });

    mapRef.current = map;
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = pinTarget ? 'crosshair' : '';
  }, [pinTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const syncLayers = () => {
      // Remove previous markers
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      const createEl = (label: string) => {
        const el = document.createElement('div');
        el.style.cssText =
          'width:22px;height:22px;border-radius:9999px;background:#2563eb;border:2.5px solid #fff;color:#fff;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(37,99,235,0.55);font-family:Outfit,Inter,sans-serif;';
        el.textContent = label;
        return el;
      };

      if (from) {
        const m = new maplibregl.Marker({ element: createEl('A') })
          .setLngLat([from.lng, from.lat])
          .addTo(map);
        markersRef.current.push(m);
      }
      if (to) {
        const m = new maplibregl.Marker({ element: createEl('B') })
          .setLngLat([to.lng, to.lat])
          .addTo(map);
        markersRef.current.push(m);
      }

      const roadCoords =
        legs?.mainDrive.coordinates ??
        (from && to ? generateCurvedArc([from.lat, from.lng], [to.lat, to.lng], 0.06, 36) : []);

      const data: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features:
          roadCoords.length >= 2
            ? [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: {
                    type: 'LineString',
                    coordinates: toGeoJsonCoords(roadCoords),
                  },
                },
              ]
            : [],
      };

      const source = map.getSource('tr-main-route') as maplibregl.GeoJSONSource | undefined;
      if (source) {
        source.setData(data);
      } else {
        map.addSource('tr-main-route', { type: 'geojson', data });
        map.addLayer({
          id: 'tr-main-route-halo',
          type: 'line',
          source: 'tr-main-route',
          paint: {
            'line-color': '#38bdf8',
            'line-width': 10,
            'line-opacity': 0.32,
          },
        });
        map.addLayer({
          id: 'tr-main-route-core',
          type: 'line',
          source: 'tr-main-route',
          paint: {
            'line-color': '#2563eb',
            'line-width': 3.5,
            'line-opacity': 0.95,
          },
        });
      }

      if (from && to) {
        const bounds = new maplibregl.LngLatBounds();
        bounds.extend([from.lng, from.lat]);
        bounds.extend([to.lng, to.lat]);
        map.fitBounds(bounds, { padding: 64, maxZoom: 15, pitch: 48, duration: 700 });
      } else if (from) {
        map.flyTo({ center: [from.lng, from.lat], zoom: 13, pitch: 50, duration: 700 });
      } else if (to) {
        map.flyTo({ center: [to.lng, to.lat], zoom: 13, pitch: 50, duration: 700 });
      }
    };

    if (map.isStyleLoaded()) {
      syncLayers();
    } else {
      map.once('load', syncLayers);
    }
  }, [from?.lat, from?.lng, to?.lat, to?.lng, legs]);

  return <div ref={containerRef} className="w-full h-full" />;
};

export default MapLibre3DView;

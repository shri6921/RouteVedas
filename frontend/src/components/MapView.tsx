import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, Polyline, Marker, Popup, Circle, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { Activity, BatteryCharging, CircleDot, Layers, LocateFixed } from 'lucide-react';
import { ChargingStation, RoutePlanResponse } from '../types/route';

function makeBadgeIcon(bg: string, border: string, label: string, size = 28) {
  return L.divIcon({
    className: 'custom-ev-marker',
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:9999px;
      background:${bg};border:2px solid ${border};color:#fff;
      display:flex;align-items:center;justify-content:center;
      font-weight:700;font-size:11px;box-shadow:0 4px 12px rgba(0,0,0,0.45);
    ">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

const originIcon = makeBadgeIcon('#10b981', '#ecfdf5', 'A', 28);
const destIcon = makeBadgeIcon('#f43f5e', '#fff1f2', 'B', 28);
const stopChargerIcon = (idx: number) => makeBadgeIcon('#f59e0b', '#fef3c7', `⚡${idx + 1}`, 30);

function getChargerStatusIcon(s: ChargingStation) {
  if (s.available_ports === 0 || s.queue_length > 0) {
    return makeBadgeIcon('#e11d48', '#ffe4e6', '⚡', 24); // Red: Full / Queue
  }
  if (s.available_ports <= 1 || s.predicted_wait_min >= 5) {
    return makeBadgeIcon('#d97706', '#fef3c7', '⚡', 24); // Amber: Moderate / Busy
  }
  return makeBadgeIcon('#059669', '#d1fae5', '⚡', 24); // Green: Available / Low wait
}

function FitBounds({
  plan,
  selectedRouteId,
  recenterNonce,
}: {
  plan: RoutePlanResponse | null;
  selectedRouteId?: string | null;
  recenterNonce: number;
}) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    const timer = setTimeout(() => map.invalidateSize(), 150);
    if (plan) {
      const pts: [number, number][] = [
        [plan.origin.lat, plan.origin.lon],
        [plan.destination.lat, plan.destination.lon],
      ];
      const active = plan.routes.find((r) => r.id === selectedRouteId) || plan.routes.find((r) => r.is_recommended);
      active?.geometry.forEach(([lon, lat]) => pts.push([lat, lon]));
      if (pts.length >= 2) {
        map.fitBounds(pts, { padding: [45, 45] });
      }
    }
    return () => clearTimeout(timer);
  }, [plan, selectedRouteId, recenterNonce, map]);
  return null;
}

type MapStyle = 'street' | 'satellite';

const TILE_URLS: Record<MapStyle, { url: string; attribution: string; label: string }> = {
  street: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap',
    label: 'Street',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
    label: 'Satellite',
  },
};

export default function MapView({
  plan,
  selectedRouteId,
  onSelectRoute,
  tomtomTileKey = '',
  standaloneStations = [],
  onUseStationAsDest,
  onExcludeStation,
  heightClass = 'h-[540px]',
}: {
  plan: RoutePlanResponse | null;
  selectedRouteId?: string | null;
  onSelectRoute?: (id: string) => void;
  tomtomTileKey?: string;
  standaloneStations?: ChargingStation[];
  onUseStationAsDest?: (stn: ChargingStation) => void;
  onExcludeStation?: (id: string) => void;
  heightClass?: string;
}) {
  const [showTrafficLayer, setShowTrafficLayer] = useState(true);
  const [showAllChargers, setShowAllChargers] = useState(true);
  const [showRangeRing, setShowRangeRing] = useState(true);
  const [mapStyle, setMapStyle] = useState<MapStyle>('street');
  const [recenterNonce, setRecenterNonce] = useState(0);

  const center: [number, number] = plan
    ? [plan.origin.lat, plan.origin.lon]
    : [18.798, 73.367];

  const activeRoute =
    plan?.routes.find((r) => r.id === selectedRouteId) ||
    plan?.routes.find((r) => r.is_recommended);

  const stopIds = useMemo(() => new Set((activeRoute?.charging_stops || []).map((s) => s.id)), [activeRoute]);

  const extraChargers = useMemo(() => {
    const list = activeRoute?.nearby_stations?.length ? activeRoute.nearby_stations : standaloneStations;
    return list.filter((s) => !stopIds.has(s.id));
  }, [activeRoute, standaloneStations, stopIds]);

  const trafficDensity = activeRoute?.traffic_density ?? 0.35;
  const trafficBadge =
    trafficDensity >= 0.65
      ? { label: 'Heavy Traffic', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' }
      : trafficDensity >= 0.4
      ? { label: 'Moderate Traffic', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' }
      : { label: 'Smooth Traffic', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' };

  return (
    <div className="space-y-2">
      <div className={`relative ${heightClass} w-full rounded-2xl overflow-hidden border border-slate-800 shadow-2xl`}>
        {/* Floating Map Controls */}
        <div className="absolute top-3 left-14 right-3 z-[1000] flex flex-wrap justify-end items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowTrafficLayer((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold backdrop-blur-md border shadow transition ${
              showTrafficLayer
                ? activeRoute?.traffic_status === 'live'
                  ? 'bg-emerald-500/90 text-slate-950 border-emerald-400'
                  : 'bg-amber-500/90 text-slate-950 border-amber-400'
                : 'bg-slate-900/85 text-slate-200 border-slate-700 hover:bg-slate-800'
            }`}
            title="Toggle Traffic Overlay"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{activeRoute?.traffic_status === 'live' ? 'Live traffic' : 'Estimated traffic'}</span>
          </button>

          {plan && (
            <button
              type="button"
              onClick={() => setShowRangeRing((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold backdrop-blur-md border shadow transition ${
                showRangeRing
                  ? 'bg-sky-500/90 text-slate-950 border-sky-400'
                  : 'bg-slate-900/85 text-slate-200 border-slate-700 hover:bg-slate-800'
              }`}
              title="Toggle Current Battery Range Circle"
            >
              <CircleDot className="w-3.5 h-3.5" />
              <span>Range ({plan.available_range_km} km)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAllChargers((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold backdrop-blur-md border shadow transition ${
              showAllChargers
                ? 'bg-teal-500/90 text-slate-950 border-teal-400'
                : 'bg-slate-900/85 text-slate-200 border-slate-700 hover:bg-slate-800'
            }`}
            title="Show All EV Charging Stations"
          >
            <BatteryCharging className="w-3.5 h-3.5" />
            <span>EV Chargers ({(activeRoute?.charging_stops.length || 0) + extraChargers.length})</span>
          </button>

          <div className="flex items-center rounded-lg bg-slate-900/85 backdrop-blur-md border border-slate-700 p-0.5 shadow">
            <Layers className="w-3.5 h-3.5 text-slate-300 mx-1.5" />
            {(['street', 'satellite'] as MapStyle[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setMapStyle(st)}
                className={`px-2 py-1 rounded text-[11px] font-medium transition ${
                  mapStyle === st ? 'bg-slate-700 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {TILE_URLS[st].label}
              </button>
            ))}
          </div>

          {plan && (
            <button
              type="button"
              onClick={() => setRecenterNonce((n) => n + 1)}
              className="p-1.5 rounded-lg bg-slate-900/85 backdrop-blur-md border border-slate-700 text-slate-200 hover:bg-slate-800 shadow"
              title="Recenter Route"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Live Traffic Status Pill on Map */}
        {activeRoute && (
          <div className="absolute bottom-3 left-3 z-[1000] flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/85 backdrop-blur-md border border-slate-800 text-xs shadow-lg">
            <span className={`px-2 py-0.5 rounded-md border font-semibold ${trafficBadge.cls}`}>
              {trafficBadge.label}
            </span>
            <span className="text-slate-200">
              +{activeRoute.traffic_delay_min ?? 0} min delay · {activeRoute.traffic_status === 'live' ? 'Live traffic' : 'Estimated traffic'}
            </span>
          </div>
        )}

        <div className="isolate z-0 w-full h-full"><MapContainer center={center} zoom={9} style={{ height: '100%', width: '100%' }}>
          <TileLayer attribution={TILE_URLS[mapStyle].attribution} url={TILE_URLS[mapStyle].url} />

          {showTrafficLayer && tomtomTileKey && (
            <TileLayer
              url={`https://api.tomtom.com/traffic/map/4/tile/flow/relative/{z}/{x}/{y}.png?key=${tomtomTileKey}`}
              opacity={0.78}
              zIndex={300}
            />
          )}

          <FitBounds plan={plan} selectedRouteId={selectedRouteId} recenterNonce={recenterNonce} />

          {plan?.routes
            .filter((r) => r.id !== activeRoute?.id)
            .map((r) => (
              <Polyline
                key={r.id}
                positions={r.geometry.map(([lon, lat]) => [lat, lon])}
                eventHandlers={{
                  click: () => onSelectRoute?.(r.id),
                }}
                pathOptions={{
                  color: '#64748b',
                  weight: 4,
                  opacity: 0.55,
                }}
              />
            ))}
          {activeRoute && (
            <>
              <Polyline
                key={`${activeRoute.id}-casing`}
                positions={activeRoute.geometry.map(([lon, lat]) => [lat, lon])}
                pathOptions={{
                  color: '#ffffff',
                  weight: 10,
                  opacity: 0.9,
                  lineCap: 'round',
                  lineJoin: 'round',
                }}
              />
              <Polyline
                key={activeRoute.id}
                positions={activeRoute.geometry.map(([lon, lat]) => [lat, lon])}
                eventHandlers={{
                  click: () => onSelectRoute?.(activeRoute.id),
                }}
                pathOptions={{
                  color: '#2563eb',
                  weight: 6,
                  opacity: 1,
                  lineCap: 'round',
                  lineJoin: 'round',
                }}
              />
            </>
          )}

          {plan && (
            <>
              {showRangeRing && plan.available_range_km > 0 && (
                <Circle
                  center={[plan.origin.lat, plan.origin.lon]}
                  radius={plan.available_range_km * 1000}
                  pathOptions={{
                    color: '#38bdf8',
                    fillColor: '#38bdf8',
                    fillOpacity: 0.08,
                    weight: 1.5,
                    dashArray: '6 6',
                  }}
                />
              )}
              <Marker position={[plan.origin.lat, plan.origin.lon]} icon={originIcon}>
                <Popup>
                  <strong>Origin:</strong> {plan.origin.name}
                </Popup>
              </Marker>
              <Marker position={[plan.destination.lat, plan.destination.lon]} icon={destIcon}>
                <Popup>
                  <strong>Destination:</strong> {plan.destination.name}
                </Popup>
              </Marker>
            </>
          )}

          {/* Recommended Charging Stops */}
          {activeRoute?.charging_stops.map((s, idx) => (
            <Marker key={s.id} position={[s.lat, s.lon]} icon={stopChargerIcon(idx)}>
              <Popup>
                <div className="space-y-1 text-xs min-w-[190px]">
                  <div className="font-bold text-amber-700">⚡ Recommended Stop #{idx + 1}</div>
                  <div className="font-semibold text-slate-900">{s.name}</div>
                  <div>Power: <strong>{s.power_kw} kW</strong> · Ports: {s.available_ports}/{s.total_ports}</div>
                  <div>ML Wait: <strong>{s.predicted_wait_min} min</strong> · Charge: {s.charge_time_min ?? '—'} min</div>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}&travelmode=driving`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 block text-center w-full py-1 px-2 rounded bg-sky-600 text-white font-semibold hover:bg-sky-500"
                  >
                    Open in Google Maps
                  </a>
                  {onExcludeStation && (
                    <button
                      type="button"
                      onClick={() => onExcludeStation(s.id)}
                      className="mt-1 w-full py-1 px-2 rounded bg-rose-600 text-white font-semibold hover:bg-rose-500"
                    >
                      Avoid & Replan
                    </button>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Status-Coded Visible EV Charging Stations */}
          {showAllChargers &&
            extraChargers.map((s) => (
              <Marker key={s.id} position={[s.lat, s.lon]} icon={getChargerStatusIcon(s)}>
                <Popup>
                  <div className="space-y-1 text-xs min-w-[195px]">
                    <div className="font-bold text-emerald-700">
                      ⚡ {s.available_ports === 0 ? 'Busy / Queue' : s.predicted_wait_min >= 5 ? 'Moderate Load' : 'Available Hub'}
                    </div>
                    <div className="font-semibold text-slate-900">{s.name}</div>
                    <div>Power: <strong>{s.power_kw} kW</strong> · Ports: {s.available_ports}/{s.total_ports}</div>
                    <div>ML Wait: <strong>{s.predicted_wait_min} min</strong> {s.route_km ? `· @ ${s.route_km} km` : ''}</div>
                    <div className="flex gap-1 mt-1">
                      {onUseStationAsDest && (
                        <button
                          type="button"
                          onClick={() => onUseStationAsDest(s)}
                          className="flex-1 py-1 px-2 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-500"
                        >
                          Use This Stop
                        </button>
                      )}
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}&travelmode=driving`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 text-center py-1 px-2 rounded bg-sky-600 text-white font-semibold hover:bg-sky-500"
                      >
                        Google Maps
                      </a>
                    </div>
                  </div>
                </Popup>
              </Marker>
            ))}
        </MapContainer></div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300 px-1">
        <div className="flex flex-wrap gap-3.5">
          <span><span className="inline-block w-3 h-1.5 rounded bg-emerald-500 mr-1.5 align-middle" />Smooth / Recommended</span>
          <span><span className="inline-block w-3 h-1.5 rounded bg-amber-400 mr-1.5 align-middle" />Moderate Traffic</span>
          <span><span className="inline-block w-3 h-1.5 rounded bg-rose-500 mr-1.5 align-middle" />Heavy Traffic</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 mr-1 align-middle" />Planned Stop</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-600 mr-1 align-middle" />Available</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-600 mr-1 align-middle" />Moderate</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-rose-600 mr-1 align-middle" />Full / Queue</span>
        </div>
        {!tomtomTileKey && (
          <span className="text-slate-400">Congestion overlay reflects live TomTom data when connected, otherwise estimated time-of-day traffic</span>
        )}
      </div>
    </div>
  );
}

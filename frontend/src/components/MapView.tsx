import { useEffect } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { RoutePlanResponse } from '../types/route';

function FitBounds({ plan, selectedRouteId }: { plan: RoutePlanResponse | null; selectedRouteId?: string | null }) {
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
        map.fitBounds(pts, { padding: [35, 35] });
      }
    }
    return () => clearTimeout(timer);
  }, [plan, selectedRouteId, map]);
  return null;
}

export default function MapView({
  plan,
  selectedRouteId,
  onSelectRoute,
}: {
  plan: RoutePlanResponse | null;
  selectedRouteId?: string | null;
  onSelectRoute?: (id: string) => void;
}) {
  const center: [number, number] = plan
    ? [plan.origin.lat, plan.origin.lon]
    : [18.798, 73.367];

  const activeRoute =
    plan?.routes.find((r) => r.id === selectedRouteId) ||
    plan?.routes.find((r) => r.is_recommended);

  return (
    <div className="space-y-2">
      <div className="h-[420px] w-full rounded-xl overflow-hidden border border-slate-800">
        <MapContainer center={center} zoom={9} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution="&copy; OpenStreetMap"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds plan={plan} selectedRouteId={selectedRouteId} />
          {plan?.routes.map((r) => {
            const isSelected = r.id === activeRoute?.id;
            return (
              <Polyline
                key={r.id}
                positions={r.geometry.map(([lon, lat]) => [lat, lon])}
                eventHandlers={{
                  click: () => onSelectRoute?.(r.id),
                }}
                pathOptions={{
                  color: r.is_recommended ? '#10b981' : isSelected ? '#38bdf8' : '#64748b',
                  weight: isSelected ? 6 : 3,
                  opacity: isSelected ? 0.95 : 0.45,
                }}
              />
            );
          })}
          {plan && (
            <>
              <Marker position={[plan.origin.lat, plan.origin.lon]}>
                <Popup>Origin: {plan.origin.name}</Popup>
              </Marker>
              <Marker position={[plan.destination.lat, plan.destination.lon]}>
                <Popup>Destination: {plan.destination.name}</Popup>
              </Marker>
            </>
          )}
          {activeRoute?.charging_stops.map((s, idx) => (
            <Marker key={s.id} position={[s.lat, s.lon]}>
              <Popup>
                <strong>Stop #{idx + 1}: {s.name}</strong> ({s.power_kw} kW)<br />
                Ports (Simulated): {s.available_ports}/{s.total_ports} · Queue: {s.queue_length}<br />
                ML Wait: {s.predicted_wait_min} min
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
      <div className="flex flex-wrap gap-4 text-[11px] text-slate-400 px-1">
        <span><span className="inline-block w-3 h-1 bg-emerald-500 mr-1.5 align-middle" />Recommended Route</span>
        <span><span className="inline-block w-3 h-1 bg-sky-400 mr-1.5 align-middle" />Selected Alternative</span>
        <span><span className="inline-block w-3 h-1 bg-slate-500 mr-1.5 align-middle" />Other Alternatives</span>
      </div>
    </div>
  );
}

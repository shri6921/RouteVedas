import { useState } from 'react';
import { API_BASE } from '../api/client';
import { ChargingStation } from '../types/route';
import { Activity, Cpu, Loader2, Radio } from 'lucide-react';

export interface InjectedTelemetry {
  label: string;
  soc_pct: number;
  battery_temp_c: number;
  voltage_v: number;
  current_a?: number;
  power_kw: number;
  health_note: string;
}

interface OcppAndTelemetryPanelProps {
  stations: ChargingStation[];
  onOcppUpdate?: (stationId: string, freePorts: number, queueLen: number) => void;
  onApplyTelemetry?: (telemetry: InjectedTelemetry) => void;
}

const SAMPLE_TELEMETRY = JSON.stringify(
  { soc_pct: 38.5, battery_temp_c: 34.2, voltage_v: 392.4, current_a: -68.0 },
  null,
  2
);

export default function OcppAndTelemetryPanel({
  stations,
  onOcppUpdate,
  onApplyTelemetry,
}: OcppAndTelemetryPanelProps) {
  const [selectedId, setSelectedId] = useState(stations[0]?.id || 'sim-2');
  const [freePorts, setFreePorts] = useState(0);
  const [queueLen, setQueueLen] = useState(4);
  const [ocppMsg, setOcppMsg] = useState('');
  const [ocppBusy, setOcppBusy] = useState(false);

  const [telemetryJson, setTelemetryJson] = useState(SAMPLE_TELEMETRY);
  const [telemetryResult, setTelemetryResult] = useState<InjectedTelemetry | null>(null);
  const [telBusy, setTelBusy] = useState(false);
  const [telError, setTelError] = useState('');

  const sendOcppWebhook = async () => {
    setOcppBusy(true);
    setOcppMsg('');
    const targetName = stations.find((s) => s.id === selectedId)?.name || selectedId;
    try {
      const res = await fetch(`${API_BASE}/ocpp/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          station_id: selectedId,
          available_ports: freePorts,
          queue_length: queueLen,
          status: freePorts === 0 ? 'Busy' : 'Available',
        }),
      });
      if (!res.ok) throw new Error('Webhook failed');
      const data = await res.json();
      setOcppMsg(
        `${data.label}: ${targetName} updated live to ${freePorts} free port(s), queue ${queueLen}.`
      );
      onOcppUpdate?.(selectedId, freePorts, queueLen);
    } catch {
      // Apply local digital twin update so demo stays responsive even if webhook unreachable
      onOcppUpdate?.(selectedId, freePorts, queueLen);
      setOcppMsg(
        `Digital Twin updated locally for ${targetName} (${freePorts} free port(s), queue ${queueLen}). Backend webhook offline.`
      );
    } finally {
      setOcppBusy(false);
    }
  };

  const injectTelemetry = async () => {
    setTelError('');
    setTelBusy(true);
    try {
      const parsed = JSON.parse(telemetryJson);
      const res = await fetch(`${API_BASE}/telemetry/inject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      if (!res.ok) throw new Error('Invalid telemetry payload');
      const data: InjectedTelemetry = await res.json();
      setTelemetryResult(data);
      onApplyTelemetry?.(data);
    } catch (e) {
      setTelError(e instanceof Error ? e.message : 'Invalid JSON format');
    } finally {
      setTelBusy(false);
    }
  };

  return (
    <div className="grid md:grid-cols-2 gap-4">
      {/* OCPP 2.0.1 Webhook Simulator */}
      <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-white text-sm flex items-center gap-2">
            <Radio className="w-4 h-4 text-sky-400" />
            OCPP 2.0.1 Webhook Simulator
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
            Digital Twin
          </span>
        </div>
        <p className="text-xs text-slate-400">
          Updates station card occupancy, queue length, and status badge immediately — synced with the planner.
        </p>
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-3 sm:col-span-1">
            Station
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
            >
              {stations.slice(0, 15).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Free Ports
            <input
              type="number"
              min={0}
              max={12}
              value={freePorts}
              onChange={(e) => setFreePorts(+e.target.value)}
              className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            />
          </label>
          <label>
            Queue Len
            <input
              type="number"
              min={0}
              max={12}
              value={queueLen}
              onChange={(e) => setQueueLen(+e.target.value)}
              className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
            />
          </label>
        </div>
        <button
          type="button"
          onClick={sendOcppWebhook}
          disabled={ocppBusy}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-400 text-slate-950 font-semibold hover:bg-sky-300 transition disabled:opacity-60"
        >
          {ocppBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {ocppBusy ? 'Updating...' : 'POST Simulated OCPP Status'}
        </button>
        {ocppMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
            {ocppMsg}
          </div>
        )}
      </div>

      {/* BMS / OBD-II Telemetry Injector */}
      <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-white text-sm flex items-center gap-2">
            <Cpu className="w-4 h-4 text-amber-400" />
            BMS / OBD-II Telemetry Injector
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            Simulated
          </span>
        </div>
        <p className="text-xs text-slate-400">
          Injects SOC, pack temperature, and voltage directly into Journey Planner as a persistent telemetry banner.
        </p>
        <textarea
          value={telemetryJson}
          onChange={(e) => setTelemetryJson(e.target.value)}
          rows={3}
          className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-200 outline-none focus:border-amber-400"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={injectTelemetry}
            disabled={telBusy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 transition disabled:opacity-60"
          >
            {telBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            {telBusy ? 'Injecting...' : 'Inject Telemetry into Planner'}
          </button>
          <button
            type="button"
            onClick={() => setTelemetryJson(SAMPLE_TELEMETRY)}
            className="px-3 py-2 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700"
          >
            Reset Sample
          </button>
        </div>
        {telError && <div className="text-xs text-rose-300">{telError}</div>}
        {telemetryResult && (
          <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-200 text-xs">
            <b>{telemetryResult.label}:</b> Applied <b>{telemetryResult.soc_pct}% SOC</b> · {telemetryResult.battery_temp_c}°C · {telemetryResult.voltage_v}V · {telemetryResult.power_kw} kW ({telemetryResult.health_note})
          </div>
        )}
      </div>
    </div>
  );
}

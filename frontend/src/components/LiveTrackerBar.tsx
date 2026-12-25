import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Copy, ExternalLink, Pause, Play, Radio, Share2, Square, X } from 'lucide-react';

interface LiveTrackerBarProps {
  routeGeometry: [number, number][];
  originName: string;
  destinationName: string;
  startBatteryPct: number;
  kwhPerKm?: number;
  batteryCapacityKwh?: number;
  onSaveLiveTrip: (trip: {
    title: string;
    origin: string;
    destination: string;
    mode: 'live' | 'simulated';
    distance_km: number;
    duration_min: number;
    avg_speed_kmh: number;
    energy_kwh: number;
    fuel_saved_inr: number;
    co2_saved_kg: number;
    notes: string;
    geometry: [number, number][];
  }) => void;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function safeCopyText(text: string): boolean {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).catch(() => {});
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function LiveTrackerBar({
  routeGeometry,
  originName,
  destinationName,
  startBatteryPct,
  kwhPerKm,
  batteryCapacityKwh,
  onSaveLiveTrip,
}: LiveTrackerBarProps) {
  const [mode, setMode] = useState<'idle' | 'live' | 'simulated'>('idle');
  const [paused, setPaused] = useState(false);
  const [distanceKm, setDistanceKm] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [coords, setCoords] = useState<[number, number][]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [sosOpen, setSosOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const watchRef = useRef<number | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const clockRef = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const lastPointRef = useRef<[number, number] | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    return () => {
      if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
      if (simTimerRef.current !== null) window.clearInterval(simTimerRef.current);
      if (clockRef.current !== null) window.clearInterval(clockRef.current);
    };
  }, []);

  const startClock = () => {
    if (clockRef.current !== null) window.clearInterval(clockRef.current);
    clockRef.current = window.setInterval(() => {
      if (!pausedRef.current) setElapsedSec((s) => s + 1);
    }, 1000);
  };

  const startLiveGps = () => {
    if (!navigator.geolocation) {
      setStatusMsg('GPS unavailable — try Demo Live Track!');
      return;
    }
    setMode('live');
    setPaused(false);
    setDistanceKm(0);
    setSpeedKmh(0);
    setElapsedSec(0);
    setCoords([]);
    lastPointRef.current = null;
    setStatusMsg('Live GPS active');
    startClock();

    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (pausedRef.current) return;
        const pt: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        if (lastPointRef.current) {
          const d = haversineKm(lastPointRef.current[0], lastPointRef.current[1], pt[0], pt[1]);
          if (d >= 0.004) setDistanceKm((prev) => prev + d);
        }
        lastPointRef.current = pt;
        setCoords((prev) => [...prev, pt]);
        setSpeedKmh(pos.coords.speed !== null ? Math.round(pos.coords.speed * 3.6) : 0);
      },
      (err) => {
        setStatusMsg(`GPS blocked: ${err.message}`);
        setMode('idle');
        if (clockRef.current !== null) window.clearInterval(clockRef.current);
      },
      { enableHighAccuracy: true, maximumAge: 3000 }
    );
  };

  const startSimulation = () => {
    const fallback: [number, number][] = [
      [18.6069, 73.8752],
      [18.5941, 73.8774],
      [18.5721, 73.8781],
      [18.5564, 73.8721],
      [18.5314, 73.8506],
    ];
    // Backend routeGeometry uses [lon, lat]; convert to [lat, lon] if present
    const normalized: [number, number][] =
      routeGeometry.length >= 2
        ? routeGeometry.map(([a, b]) => (a > 50 ? [b, a] : [a, b]))
        : fallback;

    const step = Math.max(1, Math.floor(normalized.length / 45));
    const sampled = normalized.filter((_, i) => i % step === 0);
    let idx = 0;

    setMode('simulated');
    setPaused(false);
    setDistanceKm(0);
    setSpeedKmh(48);
    setElapsedSec(0);
    setCoords([sampled[0]]);
    lastPointRef.current = sampled[0];
    setStatusMsg('Demo Live Simulation running');
    startClock();

    simTimerRef.current = window.setInterval(() => {
      if (pausedRef.current) return;
      idx += 1;
      if (idx >= sampled.length) {
        if (simTimerRef.current !== null) window.clearInterval(simTimerRef.current);
        setStatusMsg('Demo route finished — click Stop & Save!');
        return;
      }
      const next = sampled[idx];
      if (lastPointRef.current) {
        setDistanceKm((prev) => prev + haversineKm(lastPointRef.current![0], lastPointRef.current![1], next[0], next[1]));
      }
      lastPointRef.current = next;
      setCoords((prev) => [...prev, next]);
      setSpeedKmh(Math.round(44 + Math.sin(idx * 0.5) * 14));
    }, 550);
  };

  const stopAndSave = () => {
    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    if (clockRef.current !== null) {
      window.clearInterval(clockRef.current);
      clockRef.current = null;
    }

    const durMin = Math.max(0.5, elapsedSec / 60);
    const avgSpd = distanceKm / Math.max(durMin / 60, 0.01);
    const energy = Number((kwhPerKm && kwhPerKm > 0 ? distanceKm * kwhPerKm : distanceKm * 0.15).toFixed(2));
    if (mode !== 'idle' && distanceKm > 0.01) {
      onSaveLiveTrip({
        title: `${originName} → ${destinationName} (${mode === 'live' ? 'Live GPS' : 'Demo Live'})`,
        origin: originName,
        destination: destinationName,
        mode,
        distance_km: Number(distanceKm.toFixed(2)),
        duration_min: Number(durMin.toFixed(1)),
        avg_speed_kmh: Number(avgSpd.toFixed(1)),
        energy_kwh: energy,
        fuel_saved_inr: Math.round(distanceKm * 5.2),
        co2_saved_kg: Number((distanceKm * 0.15).toFixed(1)),
        notes: `Recorded via ${mode === 'live' ? 'Live GPS' : 'Demo Simulation'}.`,
        geometry: coords,
      });
      setStatusMsg('Saved to Journey History!');
    }
    setMode('idle');
    setPaused(false);
  };

  const curPt = lastPointRef.current || [18.6069, 73.8752];
  const shareUrl = `https://www.google.com/maps?q=${curPt[0].toFixed(5)},${curPt[1].toFixed(5)}`;
  const usedSocPct =
    kwhPerKm && kwhPerKm > 0 && batteryCapacityKwh && batteryCapacityKwh > 0
      ? ((distanceKm * kwhPerKm) / batteryCapacityKwh) * 100
      : distanceKm * 0.35;
  const estSoc = Math.max(5, Math.round(startBatteryPct - usedSocPct));
  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');
  const shareMessage = `Track my EV trip (${originName} → ${destinationName}) · Battery: ${estSoc}% SOC · Live location: ${shareUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;

  const handleCopy = (text: string) => {
    safeCopyText(text);
    setCopied(true);
    setStatusMsg('Live tracking link copied!');
    window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <>
      <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold ${
              mode !== 'idle'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                : 'bg-slate-950 border-slate-700 text-slate-300'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${mode !== 'idle' && !paused ? 'animate-pulse' : ''}`} />
            {mode === 'idle' ? 'Live Tracker Ready' : mode === 'live' ? 'Live GPS Active' : 'Demo Sim Running'}
          </span>

          <span className="text-slate-300">
            <b className="text-white">{distanceKm.toFixed(2)}</b> km
          </span>
          <span className="text-slate-300">
            <b className="text-white">{speedKmh}</b> km/h
          </span>
          <span className="text-slate-300">
            <b className="text-white">{mm}:{ss}</b>
          </span>
          <span className="text-slate-300">
            SOC <b className="text-emerald-400">{estSoc}%</b>
          </span>
          {statusMsg && <span className="text-[11px] text-amber-300">{statusMsg}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {mode === 'idle' ? (
            <>
              <button
                type="button"
                onClick={startLiveGps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition"
              >
                <Play className="w-3.5 h-3.5" />
                Start Live GPS
              </button>
              <button
                type="button"
                onClick={startSimulation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 font-semibold transition"
              >
                Demo Live Track
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold"
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={stopAndSave}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold"
              >
                <Square className="w-3 h-3" />
                Stop &amp; Save
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setCopied(false);
              setShareOpen(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-300 hover:text-white hover:border-emerald-500/60 transition"
            title="Share your live location link"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>
          <button
            type="button"
            onClick={() => setSosOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30 font-bold"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            SOS
          </button>
        </div>
      </div>

      {/* SHARE LIVE LOCATION MODAL (Portal z-[9999] so it stays ABOVE Leaflet map) */}
      {shareOpen &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl text-slate-100">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-base font-bold text-white flex items-center gap-2">
                    <Share2 className="w-4 h-4 text-emerald-400" />
                    Share Live Location
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Send your current EV coordinates &amp; battery % to family, friends, or judges.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
                <div className="text-slate-400">
                  Route: <b className="text-white">{originName} → {destinationName}</b>
                </div>
                <div className="text-slate-400">
                  Coords: <b className="text-white">{curPt[0].toFixed(5)}, {curPt[1].toFixed(5)}</b> · Battery: <b className="text-emerald-400">{estSoc}% SOC</b>
                </div>
                <input
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-emerald-300 outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(shareMessage)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied!' : 'Copy Live Link'}
                </button>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold"
                >
                  WhatsApp ↗
                </a>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Maps
                </a>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* SOS EMERGENCY MODAL (Portal z-[9999] so it stays ABOVE Leaflet map) */}
      {sosOpen &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-rose-500/40 p-5 space-y-4 shadow-2xl text-slate-100">
              <div className="flex items-start justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-bold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  EMERGENCY LOCATION COPY
                </div>
                <button
                  type="button"
                  onClick={() => setSosOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <h4 className="text-base font-bold text-white">Copy Emergency Location</h4>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1.5">
                <div className="text-slate-400">
                  Coords: <b className="text-white">{curPt[0].toFixed(5)}, {curPt[1].toFixed(5)}</b>
                </div>
                <div className="text-slate-400">
                  Battery: <b className="text-emerald-400">{estSoc}% SOC</b>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSosOpen(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleCopy(`Emergency location: ${shareMessage}`);
                    setStatusMsg('Emergency location copied. Send it to your contact.');
                    setSosOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold"
                >
                  Copy emergency location
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

interface DemoSelectorProps {
  activeScenario: string;
  onSelect: (scenario: string, batteryPct: number) => void;
}

const SCENARIOS = [
  { id: 'normal', label: 'Normal (80%)', battery: 80 },
  { id: 'low_battery', label: 'Low Battery (20%)', battery: 20 },
  { id: 'heavy_traffic', label: 'High Traffic', battery: 65 },
  { id: 'busy_station', label: 'Busy Stations', battery: 35 },
  { id: 'charging_required', label: 'Charging Stop Req.', battery: 30 },
  { id: 'no_feasible', label: 'No Feasible (10%)', battery: 10 },
];

export default function DemoSelector({ activeScenario, onSelect }: DemoSelectorProps) {
  return (
    <div className="flex flex-wrap gap-2">
      {SCENARIOS.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onSelect(s.id, s.battery)}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            activeScenario === s.id
              ? 'bg-emerald-500 text-slate-950'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

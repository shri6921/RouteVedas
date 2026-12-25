import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LabelList } from 'recharts';
import { RouteOption } from '../types/route';
import { formatDuration, formatDurationCompact } from '../utils/format';

export default function ComparisonChart({
  routes,
  theme = 'dark',
}: {
  routes: RouteOption[];
  theme?: 'dark' | 'light';
}) {
  const data = routes.map((r) => ({
    name: r.name.replace(' Route', ''),
    energy: r.predicted_energy_kwh,
    time: r.total_time_min,
  }));

  const axisColor = theme === 'light' ? '#334155' : '#cbd5e1';
  const labelColor = theme === 'light' ? '#334155' : '#e2e8f0';
  const tooltipStyle =
    theme === 'light'
      ? { backgroundColor: '#ffffff', borderColor: '#cbd5e1', color: '#0f172a', fontSize: '12px' }
      : { backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' };

  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
        <h3 className="text-xs font-semibold text-slate-200 mb-3">Total Journey Duration (minutes)</h3>
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 20, right: 12, left: 0, bottom: 0 }}>
              <XAxis dataKey="name" stroke={axisColor} tick={{ fill: axisColor }} fontSize={11} />
              <YAxis stroke={axisColor} tick={{ fill: axisColor }} fontSize={11} tickFormatter={(v: number) => formatDurationCompact(v)} width={52} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatDuration(v)} />
              <Bar dataKey="time" name="Total Time" fill="#10b981" radius={[4, 4, 0, 0]}>
                <LabelList dataKey="time" position="top" formatter={(v: number) => formatDurationCompact(v)} fill={labelColor} fontSize={11} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
        <h3 className="text-xs font-semibold text-slate-200 mb-3">ML-Predicted Energy Consumption (kWh)</h3>
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 20, right: 12, left: 0, bottom: 0 }}>
              <XAxis dataKey="name" stroke={axisColor} tick={{ fill: axisColor }} fontSize={11} />
              <YAxis stroke={axisColor} tick={{ fill: axisColor }} fontSize={11} unit=" kWh" />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="energy" name="Energy (kWh)" fill="#38bdf8" radius={[4, 4, 0, 0]}>
                <LabelList dataKey="energy" position="top" formatter={(v: number) => `${v} kWh`} fill={labelColor} fontSize={11} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

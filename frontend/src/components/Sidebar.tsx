import { LayoutDashboard, Navigation, BatteryCharging, BarChart3, Info, Zap } from 'lucide-react';

export type NavPage = 'overview' | 'planner' | 'stations' | 'analytics' | 'about';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
}

const NAV_ITEMS: { id: NavPage; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'planner', label: 'Journey Planner', icon: Navigation },
  { id: 'stations', label: 'Charging Stations', icon: BatteryCharging },
  { id: 'analytics', label: 'AI Analytics', icon: BarChart3 },
  { id: 'about', label: 'About', icon: Info },
];

export default function Sidebar({ activePage, onNavigate }: SidebarProps) {
  return (
    <aside className="w-full md:w-64 shrink-0 bg-slate-900 border-b md:border-b-0 md:border-r border-slate-800 flex flex-col">
      <div className="p-5 border-b border-slate-800 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
          <Zap className="w-5 h-5" />
        </div>
        <div>
          <div className="font-bold text-white text-sm tracking-tight">EV SmartRoute AI</div>
          <div className="text-[11px] text-slate-400">Intelligent EV Mobility</div>
        </div>
      </div>

      <nav className="p-3 flex md:flex-col gap-1 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition whitespace-nowrap ${
                active
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

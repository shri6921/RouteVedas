import { useState } from 'react';
import {
  LayoutDashboard,
  Navigation,
  BatteryCharging,
  BarChart3,
  Info,
  Zap,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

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
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={`w-full ${
        collapsed ? 'md:w-[72px]' : 'md:w-60'
      } shrink-0 bg-slate-900/95 border-b md:border-b-0 md:border-r border-slate-800 flex flex-col md:h-screen md:sticky md:top-0 transition-all duration-200 z-30`}
    >
      <div
        className={`h-[65px] px-4 border-b border-slate-800 flex items-center ${
          collapsed ? 'justify-center' : 'justify-between'
        } gap-2`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400/25 to-teal-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0 shadow-sm">
            <Zap className="w-5 h-5" />
          </div>
          {!collapsed && (
            <div className="truncate">
              <div className="font-bold text-white text-sm tracking-tight truncate">RouteVedas</div>
              <div className="text-[11px] text-emerald-400 font-medium truncate">Live Traffic & EV Maps</div>
            </div>
          )}
        </div>
        {!collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Collapse sidebar"
            className="hidden md:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <div className="hidden md:flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            title="Expand sidebar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      <nav className="p-2.5 flex md:flex-col gap-1 overflow-x-auto flex-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              title={collapsed ? item.label : undefined}
              className={`flex items-center ${
                collapsed ? 'md:justify-center md:px-0' : 'px-3'
              } gap-2.5 py-2.5 rounded-xl text-sm font-medium transition whitespace-nowrap ${
                active
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="hidden md:block p-3 m-2.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-[11px] text-slate-400">
          <div className="font-semibold text-slate-200 mb-0.5">RouteVedas Live</div>
          <div>Real-time routing, traffic & EV charging corridor discovery.</div>
        </div>
      )}
    </aside>
  );
}

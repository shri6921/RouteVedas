import { useState } from 'react';
import {
  LayoutDashboard,
  Navigation,
  BatteryCharging,
  BarChart3,
  History,
  Info,
  Zap,
  PanelLeftClose,
  PanelLeftOpen,
  LogIn,
  LogOut,
} from 'lucide-react';
import { AuthUser } from '../api/client';

export type NavPage = 'overview' | 'planner' | 'stations' | 'history' | 'analytics' | 'about';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  user?: AuthUser | null;
  onOpenAuth?: () => void;
  onLogout?: () => void;
}

const NAV_ITEMS: { id: NavPage; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'planner', label: 'Journey Planner', icon: Navigation },
  { id: 'stations', label: 'Charging Stations', icon: BatteryCharging },
  { id: 'history', label: 'Journey History', icon: History },
  { id: 'analytics', label: 'AI Analytics', icon: BarChart3 },
  { id: 'about', label: 'About', icon: Info },
];

export default function Sidebar({ activePage, onNavigate, user, onOpenAuth, onLogout }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={`rv-sidebar-navy w-full ${
        collapsed ? 'md:w-[74px]' : 'md:w-64'
      } shrink-0 border-b md:border-b-0 md:border-r flex flex-col md:h-screen md:sticky md:top-0 transition-all duration-200 z-30`}
    >
      {/* Brand header */}
      <div
        className={`h-[68px] px-4 border-b border-white/10 flex items-center ${
          collapsed ? 'justify-center' : 'justify-between'
        } gap-2`}
      >
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="flex items-center gap-3 min-w-0 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
        >
          <div className="rv-brand-icon w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
            <Zap className="w-5 h-5" />
          </div>
          {!collapsed && (
            <div className="truncate">
              <div className="rv-brand-title font-bold text-sm tracking-tight truncate">RouteVedas</div>
              <div className="rv-brand-sub text-[10px] font-semibold uppercase tracking-[0.14em] truncate">
                EV Route Intelligence
              </div>
            </div>
          )}
        </button>
        {!collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Collapse sidebar"
            className="rv-nav-muted hidden md:flex p-1.5 rounded-lg hover:bg-white/10 transition shrink-0"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <div className="hidden md:flex justify-center pt-3">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            title="Expand sidebar"
            className="rv-nav-muted p-1.5 rounded-lg hover:bg-white/10 transition"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation */}
      <nav className="p-3 flex md:flex-col gap-1.5 overflow-x-auto flex-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              title={collapsed ? item.label : undefined}
              className={`flex items-center ${
                collapsed ? 'md:justify-center md:px-0' : 'px-3.5'
              } gap-3 py-2.5 rounded-xl text-sm font-medium transition whitespace-nowrap ${
                active ? 'rv-nav-active' : 'rv-nav-item'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Live status + User card */}
      {!collapsed && (
        <div className="hidden md:block p-3 m-3 rounded-xl bg-white/5 border border-white/10 space-y-2.5">
          <div className="flex items-center gap-2 text-[11px] font-medium text-teal-300">
            <span className="h-2 w-2 rounded-full bg-teal-400 animate-pulse" />
            <span>Network: Online</span>
          </div>
          {user ? (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{user.name}</div>
                <div className="text-[10px] text-slate-300 truncate">
                  {user.is_demo ? 'Demo Judge' : user.email}
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                className="rv-nav-muted p-1.5 rounded-lg hover:bg-white/10 transition shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rv-auth-btn w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In / Demo Mode
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
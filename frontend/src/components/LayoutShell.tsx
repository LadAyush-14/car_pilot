import { ReactNode, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeCheck,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  Handshake,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Search,
  Settings2,
  ShieldCheck,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useDebounce } from '../hooks/useDebounce';
import { ActiveModule, AuthUser } from '../types';
import { formatInr } from '../utils/inr';

interface LayoutShellProps {
  user: AuthUser;
  activeModule: ActiveModule;
  onSelectModule: (mod: ActiveModule) => void;
  onInspectVehicle?: (vehicleId: string) => void;
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: ActiveModule;
  label: string;
  section: 'lifecycle' | 'operations';
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}> = [
  { id: 'overview', label: 'Operations Overview', section: 'lifecycle', icon: LayoutDashboard, adminOnly: true },
  { id: 'purchase', label: 'Purchase Sourcing', section: 'lifecycle', icon: CarFront },
  { id: 'refurbishment', label: 'Refurbishment', section: 'lifecycle', icon: Wrench },
  { id: 'sales_ready', label: 'Sales-Ready & Profit', section: 'lifecycle', icon: BadgeCheck, adminOnly: true },
  { id: 'crm', label: 'CRM Leads', section: 'lifecycle', icon: Users },
  { id: 'closing', label: 'Final Deal & Closing', section: 'lifecycle', icon: FileCheck2, adminOnly: true },
  { id: 'profit_ledger', label: 'Profit & GST Ledger', section: 'operations', icon: TrendingUp, adminOnly: true },
  { id: 'vouchers', label: 'Expenses & Vouchers', section: 'operations', icon: ReceiptText },
  { id: 'agents', label: 'Agents & Commissions', section: 'operations', icon: Handshake, adminOnly: true },
  { id: 'rto_insurance', label: 'RF, RTO & Insurance', section: 'operations', icon: ShieldCheck },
  { id: 'dealer_admin', label: 'Dealer Menu Admin', section: 'operations', icon: Settings2, adminOnly: true },
];

export function LayoutShell({
  user,
  activeModule,
  onSelectModule,
  onInspectVehicle,
  primaryAction,
  onLogout,
  children,
}: LayoutShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [carSearch, setCarSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const debouncedCarSearch = useDebounce(carSearch.trim(), 250);

  const searchQuery = useQuery({
    queryKey: ['topbar-vehicle-search', debouncedCarSearch],
    enabled: debouncedCarSearch.length >= 2,
    queryFn: async () =>
      (
        await apiClient.get<{
          vehicles: Array<{
            id: string;
            carNumber: string;
            make: string;
            model: string;
            year: number;
            stage: string;
            purchasePrice?: number;
          }>;
        }>('/api/vehicles', {
          params: { search: debouncedCarSearch, pageSize: 8 },
        })
      ).data.vehicles,
  });

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user.role === 'Admin'
  );
  const lifecycleItems = visibleItems.filter((i) => i.section === 'lifecycle');
  const operationsItems = visibleItems.filter((i) => i.section === 'operations');

  const handleBrandClick = () => {
    onSelectModule(user.role === 'Admin' ? 'overview' : 'purchase');
  };

  return (
    <div className="w-screen h-screen overflow-hidden flex bg-slate-50 text-slate-900">
      {/* Carbon Graphite Sidebar (Independent Scroll) */}
      <aside
        className={`${
          collapsed ? 'w-20' : 'w-64'
        } no-print h-full shrink-0 bg-slate-900 text-slate-100 border-r border-slate-800 flex flex-col transition-all duration-200`}
      >
        <div className="h-14 px-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBrandClick}
            title={user.role === 'Admin' ? 'Go to Operations Overview' : 'Go to Purchase Sourcing'}
            className="flex items-center gap-2.5 text-left overflow-hidden cursor-pointer"
          >
            <ClipboardList className="h-5 w-5 text-blue-400 shrink-0" />
            {!collapsed && (
              <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
                MotorLedger
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-6 overflow-y-auto">
          <div>
            {!collapsed && (
              <p className="px-2.5 pb-2 text-xs font-medium text-slate-400">
                Vehicle Lifecycle
              </p>
            )}
            <div className="space-y-1">
              {lifecycleItems.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectModule(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`w-full flex items-center ${
                      collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
                    } py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            {!collapsed && (
              <p className="px-2.5 pb-2 text-xs font-medium text-slate-400">
                Operations & Compliance
              </p>
            )}
            <div className="space-y-1">
              {operationsItems.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectModule(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`w-full flex items-center ${
                      collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
                    } py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </nav>
      </aside>

      {/* Warm Alabaster Workspace (Independent Scroll) */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="no-print h-14 shrink-0 px-6 border-b border-slate-200 bg-white flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="search"
              value={carSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setCarSearch(e.target.value)}
              placeholder="Search car number, make, model, owner..."
              aria-label="Global car search"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 py-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white"
            />

            {searchFocused && debouncedCarSearch.length >= 2 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
                {searchQuery.isLoading ? (
                  <div className="p-3 text-xs text-slate-500">Searching vehicles...</div>
                ) : (searchQuery.data ?? []).length === 0 ? (
                  <div className="p-3 text-xs text-slate-500">No matching vehicles found.</div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {(searchQuery.data ?? []).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onInspectVehicle?.(v.id);
                          setCarSearch('');
                          setSearchFocused(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div>
                          <div className="font-mono text-xs font-bold text-slate-900">{v.carNumber}</div>
                          <div className="text-xs text-slate-600">{v.make} {v.model} ({v.year})</div>
                        </div>
                        <div className="text-right">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200 uppercase">
                            {v.stage.replace('_', ' ')}
                          </span>
                          {user.role === 'Admin' && v.purchasePrice !== undefined && (
                            <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                              {formatInr(v.purchasePrice)}
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {primaryAction && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="inline-flex items-center justify-center rounded-md bg-blue-700 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
              >
                {primaryAction.label}
              </button>
            )}
            <div className="relative pl-3 border-l border-slate-200">
              <button
                type="button"
                onClick={() => setUserMenuOpen((o) => !o)}
                onBlur={() => setTimeout(() => setUserMenuOpen(false), 180)}
                className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-100 transition cursor-pointer text-left"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-900 font-display text-xs font-semibold text-white">
                  {user.name
                    .split(' ')
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </span>
                <div className="hidden md:block leading-tight">
                  <p className="text-xs font-semibold text-slate-900">{user.name}</p>
                  <p className="text-[11px] text-slate-500">{user.role} · {user.branch}</p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-slate-200 bg-white shadow-xl z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100">
                    <p className="text-xs font-semibold text-slate-900 truncate">{user.name}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">@{user.userId}</p>
                  </div>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setUserMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="flex-1 p-6 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}

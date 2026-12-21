import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient } from '../../api/client';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Pagination } from '../../components/Pagination';
import { ActiveModule } from '../../types';
import { formatCompactInr, formatInr } from '../../utils/inr';

interface CostVsSellingDatum {
  id: string;
  carNumber: string;
  fullName: string;
  cost: number;
  selling: number;
  costLakhs: number;
  sellingLakhs: number;
  netProfit: number;
  marginPct: number;
}

interface OverviewResponse {
  kpis: {
    activeStockCapital: number;
    purchaseBalancePayable: number;
    refurbishmentAndVouchers: number;
    closedDealNetProfit: number;
  };
  charts: {
    costVsSelling: CostVsSellingDatum[];
    stockDistribution: Array<{ rawStage: string; stage: string; count: number; capital: number }>;
    refurbByCategory: Array<{ category: string; total: number }>;
    crmFunnel: Array<{ stage: string; count: number }>;
  };
  pendingQueue: {
    pendingApprovals: Array<{ id: string; carNumber: string; make: string; model: string }>;
    pendingRto: Array<{ id: string; workType: string; status: string; vehicle: { carNumber: string } }>;
    expiringInsurance: Array<{ id: string; policyNumber: string; expiryDate: string; vehicle: { carNumber: string } }>;
  };
  lifecycleLedger: {
    items: Array<{
      id: string;
      carNumber: string;
      vehicle: string;
      stage: string;
      approvalStatus: string;
      purchasePrice: number;
      refurbTotal: number;
      targetSellingPrice: number;
    }>;
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  };
}

const STAGE_META: Record<string, { label: string; color: string; module: ActiveModule }> = {
  purchased: { label: 'Purchased', color: '#334155', module: 'purchase' },
  refurbishment: { label: 'Refurbishment', color: '#d97706', module: 'refurbishment' },
  sales_ready: { label: 'Sales-Ready', color: '#0f766e', module: 'sales_ready' },
  sold: { label: 'Sold & Closed', color: '#179186', module: 'closing' },
};

export function OverviewPage({
  onNavigate,
}: {
  onNavigate?: (mod: ActiveModule) => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [stageFilter, setStageFilter] = useState<string>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-overview', page, pageSize],
    queryFn: async () =>
      (await apiClient.get<OverviewResponse>('/api/dashboard/overview', { params: { page, pageSize } })).data,
  });

  if (isLoading || !data) {
    return <div className="text-sm text-slate-500">Loading operations overview...</div>;
  }

  const filteredLedger =
    stageFilter === 'all'
      ? data.lifecycleLedger.items
      : data.lifecycleLedger.items.filter((i) => i.stage === stageFilter);

  const lifecycleCols: ColumnDef<OverviewResponse['lifecycleLedger']['items'][0]>[] = [
    {
      key: 'car',
      header: 'Reg No',
      render: (r) => (
        <button
          type="button"
          onClick={() => onNavigate?.('purchase')}
          className="font-mono font-semibold text-blue-700 hover:underline cursor-pointer"
        >
          {r.carNumber}
        </button>
      ),
    },
    { key: 'veh', header: 'Vehicle', render: (r) => r.vehicle },
    {
      key: 'stage',
      header: 'Stage',
      render: (r) => (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 uppercase">
          {r.stage.replace('_', ' ')}
        </span>
      ),
    },
    { key: 'purchase', header: 'Purchase', render: (r) => formatInr(r.purchasePrice) },
    { key: 'refurb', header: 'Refurb', render: (r) => formatInr(r.refurbTotal) },
    { key: 'target', header: 'Target Selling', render: (r) => formatInr(r.targetSellingPrice) },
  ];

  return (
    <div className="space-y-6">
      {/* 4 Clickable SQL-Aggregated KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate?.('purchase')}
          className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-blue-600 shadow-xs transition group cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Stock Capital</span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {formatCompactInr(data.kpis.activeStockCapital)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('purchase')}
          className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-blue-600 shadow-xs transition group cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Purchase Balance Payable</span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600" />
          </div>
          <div className="text-xl font-bold text-amber-700 mt-1 tabular-nums">
            {formatCompactInr(data.kpis.purchaseBalancePayable)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('refurbishment')}
          className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-blue-600 shadow-xs transition group cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Refurbishment & Vouchers</span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600" />
          </div>
          <div className="text-xl font-bold text-blue-600 mt-1 tabular-nums">
            {formatCompactInr(data.kpis.refurbishmentAndVouchers)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('profit_ledger')}
          className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-blue-600 shadow-xs transition group cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Closed Deal Net Profit</span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600" />
          </div>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {formatCompactInr(data.kpis.closedDealNetProfit)}
          </div>
        </button>
      </div>

      {/* 4 Interactive Recharts with Prototype Custom White-Card Tooltips */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-slate-900">Vehicle Cost vs Selling Value</h3>
            <span className="text-[11px] text-slate-500">Click bar to open Purchase Sourcing</span>
          </div>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.charts.costVsSelling}
                margin={{ top: 10, right: 12, left: -6, bottom: 4 }}
                barGap={4}
                onClick={() => onNavigate?.('purchase')}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dddad0" />
                <XAxis dataKey="carNumber" tick={{ fontSize: 11, fill: '#4b4a45' }} axisLine={{ stroke: '#dddad0' }} tickLine={false} />
                <YAxis tickFormatter={(v: number) => `₹${v}L`} tick={{ fontSize: 11, fill: '#65635d' }} axisLine={false} tickLine={false} width={52} />
                <Tooltip
                  cursor={{ fill: '#f4f3ef' }}
                  wrapperStyle={{ zIndex: 50, pointerEvents: 'none', outline: 'none' }}
                  allowEscapeViewBox={{ x: true, y: true }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0].payload as CostVsSellingDatum;
                    return (
                      <div className="rounded-md border border-slate-200 bg-white p-3 text-xs shadow-md whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{item.fullName}</p>
                        <p className="font-mono text-[11px] text-slate-500">{item.carNumber}</p>
                        <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-600">Landed Cost</span>
                            <span className="font-mono font-medium text-slate-900 tabular-nums">{formatInr(item.cost)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-600">Selling Value</span>
                            <span className="font-mono font-medium text-blue-700 tabular-nums">{formatInr(item.selling)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1">
                            <span className="font-medium text-slate-700">Est. Profit</span>
                            <span className={`font-mono font-semibold tabular-nums ${item.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                              {formatInr(item.netProfit)} ({item.marginPct}%)
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="costLakhs" name="Landed Cost" fill="#334155" radius={[4, 4, 0, 0]} maxBarSize={24} className="cursor-pointer" />
                <Bar dataKey="sellingLakhs" name="Selling Value" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={24} className="cursor-pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-slate-900">Stock Distribution</h3>
            <span className="text-[11px] text-slate-500">Click stage to open module</span>
          </div>
          {(() => {
            const totalVehicles = data.charts.stockDistribution.reduce((s, d) => s + d.count, 0);
            const totalCapital = data.charts.stockDistribution.reduce((s, d) => s + d.capital, 0);
            const stageOrder = ['purchased', 'refurbishment', 'sales_ready', 'sold'];
            const distMap = new Map(data.charts.stockDistribution.map((d) => [d.rawStage, d]));
            const ordered = stageOrder.map((key) => {
              const found = distMap.get(key);
              const meta = STAGE_META[key];
              const count = found?.count ?? 0;
              const capital = found?.capital ?? 0;
              const sharePct = totalVehicles > 0 ? Math.round((count / totalVehicles) * 100) : 0;
              return {
                stage: key,
                label: meta.label,
                color: meta.color,
                module: meta.module,
                count,
                capital,
                sharePct,
              };
            });
            const nonZero = ordered.filter((d) => d.count > 0);

            return (
              <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
                <div className="relative h-[196px] w-full sm:col-span-5 min-w-0">
                  {nonZero.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-xs text-slate-500">
                      No active vehicles
                    </div>
                  ) : (
                    <>
                      <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center text-center">
                        <span className="font-mono text-xl font-bold text-slate-900 tabular-nums leading-none">
                          {totalVehicles}
                        </span>
                        <span className="mt-1 text-[10px] font-medium text-slate-500">
                          {formatCompactInr(totalCapital)}
                        </span>
                      </div>
                      <div className="relative z-10 h-full w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={nonZero}
                              dataKey="count"
                              nameKey="label"
                              cx="50%"
                              cy="50%"
                              innerRadius={54}
                              outerRadius={80}
                              paddingAngle={3}
                              strokeWidth={0}
                              isAnimationActive={false}
                            >
                              {nonZero.map((entry) => (
                                <Cell
                                  key={entry.stage}
                                  fill={entry.color}
                                  className="cursor-pointer"
                                  onClick={() => onNavigate?.(entry.module)}
                                />
                              ))}
                            </Pie>
                            <Tooltip
                              offset={16}
                              wrapperStyle={{ zIndex: 50, pointerEvents: 'none', outline: 'none' }}
                              allowEscapeViewBox={{ x: true, y: true }}
                              content={({ active, payload }) => {
                                if (!active || !payload || payload.length === 0) return null;
                                const item = payload[0].payload as (typeof ordered)[0];
                                return (
                                  <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-md whitespace-nowrap">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        aria-hidden="true"
                                        className="h-2 w-2 shrink-0 rounded-xs"
                                        style={{ backgroundColor: item.color }}
                                      />
                                      <p className="font-semibold text-slate-900">{item.label}</p>
                                    </div>
                                    <p className="mt-1 font-mono text-slate-700 tabular-nums">
                                      {item.count} car{item.count === 1 ? '' : 's'} ({item.sharePct}%)
                                    </p>
                                    <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                                      Capital: {formatInr(item.capital)}
                                    </p>
                                  </div>
                                );
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </>
                  )}
                </div>

                <div className="sm:col-span-7 divide-y divide-slate-200 rounded-md border border-slate-200">
                  {ordered.map((item) => (
                    <button
                      key={item.stage}
                      type="button"
                      onClick={() => onNavigate?.(item.module)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="font-medium text-slate-800 truncate">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                        <span className="text-slate-600">{item.count} ({item.sharePct}%)</span>
                        <span className="font-semibold text-slate-900">{formatCompactInr(item.capital)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-slate-900">Refurbishment Spend by Category</h3>
            <span className="text-[11px] text-slate-500">Click bar to open Refurbishment</span>
          </div>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.refurbByCategory} onClick={() => onNavigate?.('refurbishment')}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dddad0" />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#4b4a45' }} axisLine={{ stroke: '#dddad0' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#65635d' }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#f4f3ef' }}
                  wrapperStyle={{ zIndex: 50, pointerEvents: 'none', outline: 'none' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0].payload as { category: string; total: number };
                    return (
                      <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                        <p className="font-semibold text-slate-900">{item.category}</p>
                        <p className="font-mono font-semibold text-blue-700">{formatInr(item.total)}</p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="total" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={32} className="cursor-pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-slate-900">CRM Funnel</h3>
            <span className="text-[11px] text-slate-500">Click bar to open CRM Leads</span>
          </div>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.crmFunnel} onClick={() => onNavigate?.('crm')}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dddad0" />
                <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#4b4a45' }} axisLine={{ stroke: '#dddad0' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#65635d' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: '#f4f3ef' }}
                  wrapperStyle={{ zIndex: 50, pointerEvents: 'none', outline: 'none' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0].payload as { stage: string; count: number };
                    return (
                      <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                        <p className="font-semibold text-slate-900 capitalize">{item.stage}</p>
                        <p className="font-mono font-semibold text-blue-700">{item.count} lead(s)</p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="count" fill="#179186" radius={[4, 4, 0, 0]} maxBarSize={32} className="cursor-pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Clickable Pending Operations Queue */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate?.('sales_ready')}
          className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-blue-600 shadow-xs text-xs space-y-2 transition cursor-pointer"
        >
          <div className="font-semibold text-slate-900 flex items-center justify-between">
            <span>Pending Sales-Ready Approvals</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </div>
          {data.pendingQueue.pendingApprovals.length === 0 ? (
            <div className="text-slate-500">No pending approvals</div>
          ) : (
            data.pendingQueue.pendingApprovals.map((a) => (
              <div key={a.id} className="text-slate-700">{a.carNumber} · {a.make} {a.model}</div>
            ))
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('rto_insurance')}
          className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-blue-600 shadow-xs text-xs space-y-2 transition cursor-pointer"
        >
          <div className="font-semibold text-slate-900 flex items-center justify-between">
            <span>Pending RTO Queue</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </div>
          {data.pendingQueue.pendingRto.length === 0 ? (
            <div className="text-slate-500">No pending RTO items</div>
          ) : (
            data.pendingQueue.pendingRto.map((r) => (
              <div key={r.id} className="text-slate-700">{r.vehicle.carNumber} · {r.workType} ({r.status})</div>
            ))
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('rto_insurance')}
          className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-blue-600 shadow-xs text-xs space-y-2 transition cursor-pointer"
        >
          <div className="font-semibold text-slate-900 flex items-center justify-between">
            <span>Expiring Insurance (30d)</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </div>
          {data.pendingQueue.expiringInsurance.length === 0 ? (
            <div className="text-slate-500">No expiring policies</div>
          ) : (
            data.pendingQueue.expiringInsurance.map((i) => (
              <div key={i.id} className="text-amber-700 font-medium">{i.vehicle.carNumber} · {i.policyNumber}</div>
            ))
          )}
        </button>
      </div>

      {/* Paginated Vehicle Lifecycle Ledger with Stage Filter Pills */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Vehicle Lifecycle Ledger</h3>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'purchased', 'refurbishment', 'sales_ready', 'sold'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStageFilter(st)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  stageFilter === st
                    ? 'bg-blue-600 text-white'
                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {st === 'all' ? 'All' : st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>
        <DataTable
          columns={lifecycleCols}
          data={filteredLedger}
          keyExtractor={(r) => r.id}
          footer={
            <Pagination
              page={data.lifecycleLedger.pagination.page}
              totalPages={data.lifecycleLedger.pagination.totalPages}
              total={data.lifecycleLedger.pagination.total}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(1);
              }}
            />
          }
        />
      </div>
    </div>
  );
}

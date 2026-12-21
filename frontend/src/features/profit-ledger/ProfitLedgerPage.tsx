import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, Search } from 'lucide-react';
import { apiClient, getAuthToken } from '../../api/client';
import { Modal } from '../../components/Modals';
import { Pagination } from '../../components/Pagination';
import { useDebounce } from '../../hooks/useDebounce';
import { formatInr } from '../../utils/inr';

interface ProfitRow {
  vehicleId: string;
  carNumber: string;
  vehicleLabel: string;
  year: number;
  stage: string;
  invoiceNumber: string | null;
  dealDate: string | null;
  buyerName: string | null;
  purchasePrice: number;
  refurbCost: number;
  otherExpenses: number;
  agentCommission: number;
  totalLandedCost: number;
  sellingPrice: number;
  profitAmount: number;
  gstAmount: number;
  profitNetIncome: number;
}

interface ProfitLedgerResponse {
  gstRate: number;
  summary: {
    totalCount: number;
    totalSellingPrice: number;
    totalProfitAmount: number;
    totalGstAmount: number;
    totalProfitNetIncome: number;
    portfolioNetMarginPct: number;
  };
  ledger: ProfitRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export function ProfitLedgerPage() {
  const [filter, setFilter] = useState<'all' | 'sold' | 'active'>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [gstRate, setGstRate] = useState<number>(18);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [breakdownRow, setBreakdownRow] = useState<ProfitRow | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['profit-ledger', filter, debouncedSearch, gstRate, page, pageSize],
    queryFn: async () =>
      (
        await apiClient.get<ProfitLedgerResponse>('/api/profit-ledger', {
          params: { filter, search: debouncedSearch, gstRate, page, pageSize },
        })
      ).data,
  });

  const handleExportCsv = async () => {
    const baseUrl = apiClient.defaults.baseURL || 'http://127.0.0.1:4545';
    const token = getAuthToken();
    const res = await fetch(`${baseUrl}/api/profit-ledger/export.csv?gstRate=${gstRate}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'motorledger-profit-ledger.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary;

  return (
    <div className="space-y-5">
      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white border border-slate-200">
          <div className="text-xs text-slate-500">Original Profit Net Income</div>
          <div className="text-xl font-bold text-emerald-700 mt-1">
            {formatInr(summary?.totalProfitNetIncome ?? 0)}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-slate-200">
          <div className="text-xs text-slate-500">Gross Profit Amount</div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {formatInr(summary?.totalProfitAmount ?? 0)}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-slate-200">
          <div className="text-xs text-slate-500">
            GST Amount ({gstRate} / {100 + gstRate})
          </div>
          <div className="text-xl font-bold text-amber-700 mt-1">
            {formatInr(summary?.totalGstAmount ?? 0)}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-slate-200">
          <div className="text-xs text-slate-500">Portfolio Net Margin %</div>
          <div className="text-xl font-bold text-blue-600 mt-1">
            {summary?.portfolioNetMarginPct ?? 0}%
          </div>
        </div>
      </div>

      {/* Filters, Search & Editable GST % */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg bg-white border border-slate-200 p-1">
          {(
            [
              { id: 'all', label: 'All Cars' },
              { id: 'sold', label: 'Sold & Closed' },
              { id: 'active', label: 'Active Stock' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => {
                setFilter(f.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                filter === f.id ? 'bg-blue-600 text-white' : 'text-slate-700 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search car no, make, model..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900"
          />
        </div>

        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
          <span className="text-xs text-slate-500">GST % Rate:</span>
          <input
            type="number"
            min={0}
            max={50}
            value={gstRate}
            onChange={(e) => {
              const val = Math.max(0, Math.min(50, Number(e.target.value) || 0));
              setGstRate(val);
            }}
            className="w-16 px-2 py-1 rounded bg-slate-50 border border-slate-200 text-xs text-slate-900 text-right"
          />
        </div>

        <button
          onClick={handleExportCsv}
          className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-900 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>

      {/* Ledger Table with Server-Computed Totals Footer */}
      {isLoading ? (
        <div className="text-sm text-slate-500">Loading profit ledger...</div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-white text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Car</th>
                  <th className="px-4 py-3 font-medium">Profit Net Income</th>
                  <th className="px-4 py-3 font-medium">Profit Amount</th>
                  <th className="px-4 py-3 font-medium">GST Amount ({gstRate}%)</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {(data?.ledger ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500 text-xs">
                      No matching vehicles found.
                    </td>
                  </tr>
                ) : (
                  (data?.ledger ?? []).map((row) => (
                    <tr key={row.vehicleId} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900">{row.carNumber}</div>
                        <div className="text-xs text-slate-500">
                          {row.vehicleLabel} ({row.year}) · {row.stage.replace('_', ' ')}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-emerald-700">
                        {formatInr(row.profitNetIncome)}
                      </td>
                      <td className="px-4 py-3 text-slate-800">{formatInr(row.profitAmount)}</td>
                      <td className="px-4 py-3 text-amber-700">{formatInr(row.gstAmount)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => setBreakdownRow(row)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Breakdown
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {summary && (
                <tfoot className="bg-white border-t-2 border-slate-300 text-xs font-semibold text-slate-900">
                  <tr>
                    <td className="px-4 py-3">Filtered Totals ({summary.totalCount} cars)</td>
                    <td className="px-4 py-3 text-emerald-700">{formatInr(summary.totalProfitNetIncome)}</td>
                    <td className="px-4 py-3">{formatInr(summary.totalProfitAmount)}</td>
                    <td className="px-4 py-3 text-amber-700">{formatInr(summary.totalGstAmount)}</td>
                    <td className="px-4 py-3 text-right text-slate-500">
                      Margin: {summary.portfolioNetMarginPct}%
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
            {data?.pagination && (
              <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2.5">
                <Pagination
                  page={data.pagination.page}
                  totalPages={data.pagination.totalPages}
                  total={data.pagination.total}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={(sz) => {
                    setPageSize(sz);
                    setPage(1);
                  }}
                />
              </div>
            )}
          </div>
        </>
      )}

      {/* Strictly Read-Only Breakdown Modal */}
      <Modal
        title={breakdownRow ? `Profit Breakdown — ${breakdownRow.carNumber}` : ''}
        open={Boolean(breakdownRow)}
        onClose={() => setBreakdownRow(null)}
      >
        {breakdownRow && (
          <div className="space-y-3 text-xs">
            <div className="text-slate-500">
              {breakdownRow.vehicleLabel} ({breakdownRow.year})
              {breakdownRow.invoiceNumber ? ` · Invoice ${breakdownRow.invoiceNumber}` : ''}
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Vehicle Selling Price</span>
                <span className="font-semibold text-slate-900">{formatInr(breakdownRow.sellingPrice)}</span>
              </div>
              <div className="border-t border-slate-200 my-1" />
              <div className="flex justify-between">
                <span className="text-slate-500">Purchase Price</span>
                <span className="text-slate-800">{formatInr(breakdownRow.purchasePrice)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Refurbishment Vouchers</span>
                <span className="text-slate-800">{formatInr(breakdownRow.refurbCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Other Car Expenses</span>
                <span className="text-slate-800">{formatInr(breakdownRow.otherExpenses)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sourcing Agent Commission</span>
                <span className="text-slate-800">{formatInr(breakdownRow.agentCommission)}</span>
              </div>
              <div className="flex justify-between font-semibold text-slate-900 border-t border-slate-200 pt-2">
                <span>Total Landed Cost</span>
                <span>{formatInr(breakdownRow.totalLandedCost)}</span>
              </div>
              <div className="flex justify-between font-semibold text-slate-900 border-t border-slate-200 pt-2">
                <span>Gross Profit Amount</span>
                <span>{formatInr(breakdownRow.profitAmount)}</span>
              </div>
              <div className="flex justify-between text-amber-700">
                <span>Less Margin GST ({gstRate}/{100 + gstRate})</span>
                <span>-{formatInr(breakdownRow.gstAmount)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-emerald-700 border-t border-slate-200 pt-2">
                <span>Original Profit Net Income</span>
                <span>{formatInr(breakdownRow.profitNetIncome)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

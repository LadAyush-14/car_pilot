import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Search } from 'lucide-react';
import { apiClient } from '../../api/client';
import { Modal } from '../../components/Modals';
import { useToast } from '../../components/Toast';
import { useDebounce } from '../../hooks/useDebounce';
import { formatInr } from '../../utils/inr';

interface SalesReadyRow {
  id: string;
  carNumber: string;
  make: string;
  model: string;
  variant: string;
  year: number;
  stage: string;
  approvalStatus: string;
  approvedBy?: string | null;
  approvalNotes?: string | null;
  purchasePrice: number;
  refurbTotal: number;
  allocatedExpenses: number;
  agentCommission: number;
  landedCost: number;
  targetSellingPrice: number;
  estimatedProfit: number;
  marginPercent: number;
}

interface SalesReadyResponse {
  items: SalesReadyRow[];
  approvers: Array<{ id: string; name: string }>;
}

export function SalesReadyPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [selected, setSelected] = useState<SalesReadyRow | null>(null);
  const [targetPrice, setTargetPrice] = useState<number>(0);
  const [approvedBy, setApprovedBy] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 200);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['sales-ready'],
    queryFn: async () => (await apiClient.get<SalesReadyResponse>('/api/sales-ready')).data,
  });

  const openReview = (row: SalesReadyRow) => {
    setSelected(row);
    setTargetPrice(row.targetSellingPrice || row.landedCost + 50000);
    setApprovedBy(row.approvedBy || data?.approvers[0]?.name || '');
    setNotes(row.approvalNotes || '');
  };

  const submitMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/api/sales-ready/${selected!.id}/submit`, {
        targetSellingPrice: Number(targetPrice),
        approvalNotes: notes,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-ready'] });
      toast.info('Submitted for manager approval');
      setSelected(null);
    },
  });

  const approveMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/api/sales-ready/${selected!.id}/approve`, {
        targetSellingPrice: Number(targetPrice),
        approvedBy,
        approvalNotes: notes,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-ready'] });
      toast.success('Vehicle approved & marked Sales-Ready');
      setSelected(null);
    },
  });

  const filteredItems = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return (data?.items ?? []).filter((item) => {
      if (statusFilter !== 'all' && item.approvalStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        item.carNumber.toLowerCase().includes(q) ||
        item.make.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.variant.toLowerCase().includes(q) ||
        String(item.year).includes(q)
      );
    });
  }, [data?.items, debouncedSearch, statusFilter]);

  if (isLoading) return <div className="text-sm text-slate-500">Loading sales-ready stock...</div>;

  const liveProfit = selected ? targetPrice - selected.landedCost : 0;
  const liveMarginPct = targetPrice > 0 ? Math.round((liveProfit / targetPrice) * 10000) / 100 : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Sales-Ready & Profitability Sign-Off</h3>
          <p className="text-xs text-slate-500">
            Landed Cost = Purchase + Refurbishment + Non-Commission Vouchers + Agent Commission
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search car no, make, model..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="not_submitted">Not Submitted</option>
            <option value="pending_approval">Pending Approval</option>
            <option value="approved">Approved</option>
          </select>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          No vehicles match your search or approval status filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredItems.map((item) => (
          <div key={item.id} className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono text-sm font-bold text-slate-900">{item.carNumber}</div>
                <div className="text-xs text-slate-500">
                  {item.make} {item.model} {item.variant} ({item.year})
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-medium flex items-center gap-1 ${
                  item.approvalStatus === 'approved'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                {item.approvalStatus === 'approved' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                {item.approvalStatus.replace('_', ' ')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>Purchase: <span className="text-slate-900">{formatInr(item.purchasePrice)}</span></div>
              <div>Refurb: <span className="text-slate-900">{formatInr(item.refurbTotal)}</span></div>
              <div>Expenses: <span className="text-slate-900">{formatInr(item.allocatedExpenses)}</span></div>
              <div>Commission: <span className="text-slate-900">{formatInr(item.agentCommission)}</span></div>
              <div className="col-span-2 pt-1.5 border-t border-slate-200 flex justify-between font-semibold">
                <span>Landed Cost: {formatInr(item.landedCost)}</span>
                <span className="text-emerald-700">
                  Target: {formatInr(item.targetSellingPrice)} ({item.marginPercent}%)
                </span>
              </div>
            </div>

            <button
              onClick={() => openReview(item)}
              className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-medium text-white cursor-pointer"
            >
              Review Pricing & Sign-Off
            </button>
          </div>
          ))}
        </div>
      )}

      <Modal
        title={selected ? `Review & Approve — ${selected.carNumber}` : ''}
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Total Landed Cost</span>
                <span className="font-semibold text-slate-900">{formatInr(selected.landedCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Estimated Net Profit</span>
                <span className={liveProfit >= 0 ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>
                  {formatInr(liveProfit)} ({liveMarginPct}%)
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-700 mb-1">Target Selling Price (₹)</label>
              <input
                type="number"
                value={targetPrice}
                onChange={(e) => setTargetPrice(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-700 mb-1">Approver Authority</label>
              <select
                value={approvedBy}
                onChange={(e) => setApprovedBy(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900"
              >
                {(data?.approvers ?? []).map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-700 mb-1">Inspection & Pricing Remarks</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => submitMutation.mutate()}
                disabled={submitMutation.isPending}
                className="py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-medium text-white cursor-pointer"
              >
                Submit Pending Approval
              </button>
              <button
                type="button"
                onClick={() => approveMutation.mutate()}
                disabled={approveMutation.isPending}
                className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer"
              >
                Approve for Showroom
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

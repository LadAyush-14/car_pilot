import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiClient } from '../../api/client';
import { Modal } from '../../components/Modals';
import { Pagination } from '../../components/Pagination';
import { useToast } from '../../components/Toast';
import { useDebounce } from '../../hooks/useDebounce';
import { formatInr } from '../../utils/inr';

const REFURB_CATEGORIES = [
  'Colour / Paint',
  'Mechanic',
  'A/C',
  'Accessories',
  'Tyres',
] as const;

interface RefurbRow {
  id: string;
  vehicleId: string;
  voucherNo: string;
  category: string;
  amount: number;
  entryDate: string;
  isOutsideRepair: boolean;
  externalWorkshop?: string;
  externalMechanicName?: string;
  externalMechanicPhone?: string;
  paymentMode: string;
  bankName?: string;
  description: string;
  vehicle: { id: string; carNumber: string; make: string; model: string; stage: string };
}

interface RefurbFormValues {
  vehicleId: string;
  category: 'Colour / Paint' | 'Mechanic' | 'A/C' | 'Accessories' | 'Tyres';
  amount: number;
  entryDate: string;
  isOutsideRepair: boolean;
  externalWorkshop: string;
  externalMechanicName: string;
  externalMechanicPhone: string;
  description: string;
  paymentMode: 'Cash' | 'Cheque';
  bankName: string;
}

export function RefurbishmentPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<RefurbRow | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [repairTypeFilter, setRepairTypeFilter] = useState<'all' | 'in_house' | 'outside'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: refurbData, isLoading } = useQuery({
    queryKey: ['refurbishments', selectedVehicleId, debouncedSearch, categoryFilter, repairTypeFilter, page, pageSize],
    queryFn: async () =>
      (
        await apiClient.get<{
          entries: RefurbRow[];
          pagination: { page: number; pageSize: number; total: number; totalPages: number };
        }>('/api/refurbishments', {
          params: {
            page,
            pageSize,
            ...(selectedVehicleId ? { vehicleId: selectedVehicleId } : {}),
            ...(debouncedSearch ? { search: debouncedSearch } : {}),
            ...(categoryFilter !== 'all' ? { category: categoryFilter } : {}),
            ...(repairTypeFilter !== 'all' ? { repairType: repairTypeFilter } : {}),
          },
        })
      ).data,
  });

  const entries = refurbData?.entries ?? [];

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles-dropdown'],
    queryFn: async () =>
      (
        await apiClient.get<{
          vehicles: Array<{ id: string; carNumber: string; make: string; model: string; year: number; stage: string }>;
        }>('/api/vehicles?pageSize=100')
      ).data.vehicles,
  });

  const vehicles = vehiclesQuery.data ?? [];
  const activeVehicleId = selectedVehicleId || vehicles[0]?.id || '';
  const activeVehicle = vehicles.find((v) => v.id === activeVehicleId);

  const vehicleEntries = useMemo(
    () => entries.filter((e) => !activeVehicleId || e.vehicleId === activeVehicleId),
    [entries, activeVehicleId]
  );

  const categoryTotals = useMemo(() => {
    const map: Record<string, number> = {
      'Colour / Paint': 0,
      Mechanic: 0,
      'A/C': 0,
      Accessories: 0,
      Tyres: 0,
    };
    for (const e of vehicleEntries) {
      map[e.category] = (map[e.category] ?? 0) + e.amount;
    }
    return map;
  }, [vehicleEntries]);

  const totalVehicleRefurb = useMemo(
    () => vehicleEntries.reduce((sum, e) => sum + e.amount, 0),
    [vehicleEntries]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicleEntries.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (repairTypeFilter === 'in_house' && r.isOutsideRepair) return false;
      if (repairTypeFilter === 'outside' && !r.isOutsideRepair) return false;
      if (!q) return true;
      return (
        r.voucherNo.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        (r.externalWorkshop?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [vehicleEntries, searchQuery, categoryFilter, repairTypeFilter]);

  const { register, handleSubmit, watch, reset } = useForm<RefurbFormValues>({
    defaultValues: {
      category: 'Colour / Paint',
      entryDate: new Date().toISOString().slice(0, 10),
      paymentMode: 'Cash',
      isOutsideRepair: false,
    },
  });

  const isOutside = watch('isOutsideRepair');
  const paymentMode = watch('paymentMode');

  const createMutation = useMutation({
    mutationFn: (vals: RefurbFormValues) => {
      const payload = {
        ...vals,
        vehicleId: vals.vehicleId || activeVehicleId,
        amount: Number(vals.amount),
      };
      return editingEntry
        ? apiClient.put(`/api/refurbishments/${editingEntry.id}`, payload)
        : apiClient.post('/api/refurbishments', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['refurbishments'] });
      toast.success(editingEntry ? 'Refurbishment voucher updated' : 'Refurbishment voucher generated');
      setModalOpen(false);
      setEditingEntry(null);
      reset();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to save refurbishment';
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/refurbishments/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['refurbishments'] });
      toast.info('Voucher soft-deleted');
    },
  });

  return (
    <div className="space-y-6">
      {/* Prototype-Matched Vehicle Selector & 5-Category Spend Summary */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="w-full md:max-w-md">
            <label className="block text-xs font-medium text-slate-600">
              Active Vehicle in Workshop / Yard
            </label>
            <select
              value={activeVehicleId}
              onChange={(e) => setSelectedVehicleId(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.carNumber} — {v.year} {v.make} {v.model} ({v.stage.replace('_', ' ')})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div>
              <p className="text-xs text-slate-500">Total Refurbishment</p>
              <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {formatInr(totalVehicleRefurb)}
              </p>
            </div>
            <button
              onClick={() => {
                setEditingEntry(null);
                reset({
                  vehicleId: activeVehicleId,
                  category: 'Colour / Paint',
                  entryDate: new Date().toISOString().slice(0, 10),
                  paymentMode: 'Cash',
                  isOutsideRepair: false,
                });
                setModalOpen(true);
              }}
              className="rounded-md bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Log Refurbishment
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-5">
          {REFURB_CATEGORIES.map((cat) => (
            <div key={cat} className="rounded-md bg-slate-50 px-3.5 py-2.5 border border-slate-200">
              <p className="text-[11px] font-medium text-slate-500 truncate">{cat}</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatInr(categoryTotals[cat] ?? 0)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Full-Width Refurbishment Vouchers List */}
      <section className="rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Vehicle Refurbishment Vouchers ({filteredEntries.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              In-house jobs and external workshop / mechanic vouchers for{' '}
              <span className="font-mono text-slate-700">{activeVehicle?.carNumber ?? '—'}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search voucher, work, workshop..."
                className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Categories</option>
              {REFURB_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>

            <select
              value={repairTypeFilter}
              onChange={(e) => setRepairTypeFilter(e.target.value as 'all' | 'in_house' | 'outside')}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Jobs</option>
              <option value="in_house">In-House Only</option>
              <option value="outside">Outside Repair</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading refurbishment vouchers...</div>
        ) : filteredEntries.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No refurbishment vouchers match the selected vehicle or filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Voucher No</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Workshop / Job</th>
                  <th className="px-4 py-3 font-semibold">Payment</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredEntries.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">{r.voucherNo}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{String(r.entryDate).slice(0, 10)}</td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-800">{r.category}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <div className="font-medium text-slate-900">
                        {r.isOutsideRepair ? r.externalWorkshop || 'Outside Workshop' : 'In-House Workshop'}
                      </div>
                      <div className="text-slate-500">{r.description}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.paymentMode === 'Cheque' ? `Cheque (${r.bankName})` : 'Cash'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {formatInr(r.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingEntry(r);
                            reset({
                              vehicleId: r.vehicleId,
                              category: r.category as RefurbFormValues['category'],
                              amount: r.amount,
                              entryDate: String(r.entryDate).slice(0, 10),
                              isOutsideRepair: r.isOutsideRepair,
                              externalWorkshop: r.externalWorkshop ?? '',
                              externalMechanicName: r.externalMechanicName ?? '',
                              externalMechanicPhone: r.externalMechanicPhone ?? '',
                              description: r.description,
                              paymentMode: r.paymentMode as 'Cash' | 'Cheque',
                              bankName: r.bankName ?? '',
                            });
                            setModalOpen(true);
                          }}
                          className="p-1.5 rounded text-slate-500 hover:text-blue-600 cursor-pointer"
                          title="Edit Voucher"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => deleteMutation.mutate(r.id)}
                          className="p-1.5 rounded text-slate-500 hover:text-red-600 cursor-pointer"
                          title="Soft Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {refurbData?.pagination && (
          <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2.5">
            <Pagination
              page={refurbData.pagination.page}
              totalPages={refurbData.pagination.totalPages}
              total={refurbData.pagination.total}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(1);
              }}
            />
          </div>
        )}
      </section>

      <Modal title="Log Refurbishment Voucher" open={modalOpen} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="space-y-3">
          <select {...register('vehicleId', { required: true })} className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900">
            <option value="">Select Vehicle...</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.carNumber} — {v.make} {v.model}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-3">
            <select {...register('category')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900">
              {REFURB_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <input {...register('amount', { valueAsNumber: true, required: true })} type="number" placeholder="Amount (INR)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900" />
            <input {...register('entryDate')} type="date" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900" />
            <select {...register('paymentMode')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900">
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
            </select>
          </div>

          {paymentMode === 'Cheque' && (
            <input {...register('bankName', { required: true })} placeholder="Bank Name (Required for Cheque)" className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900" />
          )}

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" {...register('isOutsideRepair')} />
            Outside Workshop Repair
          </label>

          {isOutside && (
            <div className="grid grid-cols-3 gap-2">
              <input {...register('externalWorkshop')} placeholder="Workshop Name" className="px-2.5 py-1.5 rounded bg-slate-50 border border-slate-300 text-xs text-slate-900" />
              <input {...register('externalMechanicName')} placeholder="Mechanic Name" className="px-2.5 py-1.5 rounded bg-slate-50 border border-slate-300 text-xs text-slate-900" />
              <input {...register('externalMechanicPhone')} placeholder="Mechanic Phone" className="px-2.5 py-1.5 rounded bg-slate-50 border border-slate-300 text-xs text-slate-900" />
            </div>
          )}

          <input {...register('description', { required: true })} placeholder="Work Description" className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900" />

          <button type="submit" disabled={createMutation.isPending} className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white cursor-pointer">
            {createMutation.isPending ? 'Generating Voucher...' : 'Save & Generate Voucher'}
          </button>
        </form>
      </Modal>
    </div>
  );
}

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Eye, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { apiClient } from '../../api/client';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modals';
import { Pagination } from '../../components/Pagination';
import { useToast } from '../../components/Toast';
import { formatInr } from '../../utils/inr';

interface UnifiedVoucherRow {
  id: string;
  sourceType: 'general' | 'refurbishment';
  voucherNo: string;
  date: string;
  category: string;
  payee: string;
  amount: number;
  paymentMode: string;
  bankName?: string | null;
  vehicleId?: string | null;
  carNumber?: string | null;
  description: string;
}

interface VouchersResponse {
  vouchers: UnifiedVoucherRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

interface CreateVoucherForm {
  voucherDate: string;
  category: string;
  payee: string;
  amount: number;
  paymentMode: 'Cash' | 'Cheque';
  bankName: string;
  vehicleId: string;
  description: string;
}

export function VouchersPage() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<UnifiedVoucherRow | null>(null);
  const [viewVoucher, setViewVoucher] = useState<UnifiedVoucherRow | null>(null);
  const [isCarRelated, setIsCarRelated] = useState(false);
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['vouchers', page, pageSize, search, typeFilter, sortBy],
    queryFn: async () =>
      (
        await apiClient.get<VouchersResponse>('/api/vouchers', {
          params: { page, pageSize, search, type: typeFilter, sortBy, sortDir: 'desc' },
        })
      ).data,
  });

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles-dropdown'],
    queryFn: async () =>
      (
        await apiClient.get<{
          vehicles: Array<{ id: string; carNumber: string; make: string; model: string; year: number; stage: string }>;
        }>('/api/vehicles?pageSize=100')
      ).data.vehicles,
  });

  const { register, handleSubmit, watch, reset } = useForm<CreateVoucherForm>({
    defaultValues: {
      voucherDate: new Date().toISOString().slice(0, 10),
      category: 'Showroom Rent',
      paymentMode: 'Cash',
      vehicleId: '',
    },
  });

  const paymentMode = watch('paymentMode');

  const createMutation = useMutation({
    mutationFn: (vals: CreateVoucherForm) => {
      const payload = {
        ...vals,
        vehicleId: isCarRelated && vals.vehicleId ? vals.vehicleId : null,
        amount: Number(vals.amount),
      };
      return editingVoucher
        ? apiClient.put(`/api/vouchers/${editingVoucher.id}`, payload)
        : apiClient.post('/api/vouchers', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vouchers'] });
      toast.success(editingVoucher ? 'Expense voucher updated' : 'Expense voucher created');
      setModalOpen(false);
      setEditingVoucher(null);
      reset();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to save voucher';
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (row: UnifiedVoucherRow) =>
      apiClient.delete(`/api/vouchers/${row.id}?sourceType=${row.sourceType}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vouchers'] });
      toast.info('Voucher soft-deleted');
    },
  });

  const openCreate = () => {
    setEditingVoucher(null);
    setIsCarRelated(false);
    reset({
      voucherDate: new Date().toISOString().slice(0, 10),
      category: 'Showroom Rent',
      payee: '',
      amount: 0,
      paymentMode: 'Cash',
      bankName: '',
      vehicleId: '',
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (v: UnifiedVoucherRow) => {
    setEditingVoucher(v);
    setIsCarRelated(Boolean(v.vehicleId));
    reset({
      voucherDate: v.date.slice(0, 10),
      category: v.category,
      payee: v.payee,
      amount: v.amount,
      paymentMode: v.paymentMode as 'Cash' | 'Cheque',
      bankName: v.bankName ?? '',
      vehicleId: v.vehicleId ?? '',
      description: v.description,
    });
    setModalOpen(true);
  };

  const columns: ColumnDef<UnifiedVoucherRow>[] = [
    { key: 'voucherNo', header: 'Voucher No', render: (v) => <span className="font-mono font-semibold">{v.voucherNo}</span> },
    { key: 'date', header: 'Date', render: (v) => v.date.slice(0, 10) },
    { key: 'category', header: 'Category', render: (v) => v.category },
    { key: 'payee', header: 'Payee / Workshop', render: (v) => v.payee },
    { key: 'car', header: 'Vehicle', render: (v) => v.carNumber ?? '—' },
    { key: 'amount', header: 'Amount', render: (v) => <span className="font-mono font-semibold">{formatInr(v.amount)}</span> },
    { key: 'mode', header: 'Mode', render: (v) => (v.paymentMode === 'Cheque' ? `Cheque (${v.bankName})` : 'Cash') },
    {
      key: 'actions',
      header: 'Actions',
      render: (v) => (
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setViewVoucher(v)}
            className="p-1.5 rounded text-slate-500 hover:text-blue-600 cursor-pointer"
            title="View Voucher"
          >
            <Eye className="w-4 h-4" />
          </button>
          {v.sourceType === 'general' && (
            <button
              onClick={() => openEdit(v)}
              className="p-1.5 rounded text-slate-500 hover:text-blue-600 cursor-pointer"
              title="Edit Voucher"
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => deleteMutation.mutate(v)}
            className="p-1.5 rounded text-slate-500 hover:text-red-600 cursor-pointer"
            title="Soft Delete"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Expenses & Vouchers</h3>
          <p className="text-xs text-slate-500">Unified Refurbishment + General Overhead + Commission Payouts</p>
        </div>
        <button
          onClick={openCreate}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Expense Voucher
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search voucher no, payee, car..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900"
        >
          <option value="all">All Vouchers</option>
          <option value="general">General Expenses</option>
          <option value="refurbishment">Refurbishment</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900"
        >
          <option value="date">Sort by Date</option>
          <option value="amount">Sort by Amount</option>
          <option value="voucherNo">Sort by Voucher No</option>
        </select>
      </div>

      {isLoading ? (
        <div className="text-sm text-slate-500">Loading vouchers...</div>
      ) : (
        <DataTable
          columns={columns}
          data={data?.vouchers ?? []}
          keyExtractor={(v) => `${v.sourceType}-${v.id}`}
          footer={
            data?.pagination && (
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
            )
          }
        />
      )}

      {/* View / Print Voucher Modal */}
      <Modal
        title={viewVoucher ? `Payment Voucher — ${viewVoucher.voucherNo}` : ''}
        open={Boolean(viewVoucher)}
        onClose={() => setViewVoucher(null)}
      >
        {viewVoucher && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Voucher No:</span>
                <span className="font-mono font-bold text-slate-900">{viewVoucher.voucherNo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date:</span>
                <span className="text-slate-900">{viewVoucher.date.slice(0, 10)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Category:</span>
                <span className="font-medium text-slate-900">{viewVoucher.category}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payee / Workshop:</span>
                <span className="font-medium text-slate-900">{viewVoucher.payee}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Linked Vehicle:</span>
                <span className="font-mono text-slate-900">{viewVoucher.carNumber ?? 'General Overhead'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Mode:</span>
                <span className="text-slate-900">
                  {viewVoucher.paymentMode === 'Cheque' ? `Cheque (${viewVoucher.bankName})` : 'Cash'}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200">
                <span className="text-slate-500 block mb-1">Description:</span>
                <p className="text-slate-800">{viewVoucher.description}</p>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-200 pt-2">
                <span>Total Amount</span>
                <span className="font-mono">{formatInr(viewVoucher.amount)}</span>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => window.motorledgerElectron?.printPage() ?? window.print()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print Voucher
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit General Expense Voucher Modal */}
      <Modal
        title={editingVoucher ? `Edit Voucher — ${editingVoucher.voucherNo}` : 'New General Expense Voucher'}
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingVoucher(null);
        }}
      >
        <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <input {...register('voucherDate')} type="date" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900" />
            <select {...register('category')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900">
              <option value="Showroom Rent">Showroom Rent</option>
              <option value="Fuel & Towing">Fuel & Towing</option>
              <option value="Detailing Supplies">Detailing Supplies</option>
              <option value="Staff Conveyance">Staff Conveyance</option>
              <option value="RTO & Legal Fee">RTO & Legal Fee</option>
              <option value="Other Expense">Other Expense</option>
            </select>
            <input {...register('payee', { required: true })} placeholder="Payee Name" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900" />
            <input {...register('amount', { valueAsNumber: true, required: true })} type="number" placeholder="Amount (INR)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900" />
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isCarRelated}
                onChange={(e) => setIsCarRelated(e.target.checked)}
              />
              Related to a specific car in inventory
            </label>

            {isCarRelated && (
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  Select Car ({vehiclesQuery.data?.length ?? 0} cars loaded from system)
                </label>
                <select
                  {...register('vehicleId', { required: isCarRelated })}
                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
                >
                  <option value="">Choose a vehicle...</option>
                  {(vehiclesQuery.data ?? []).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.carNumber} — {v.make} {v.model} ({v.year}) · {v.stage.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <select {...register('paymentMode')} className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900">
            <option value="Cash">Cash</option>
            <option value="Cheque">Cheque</option>
          </select>
          {paymentMode === 'Cheque' && (
            <input {...register('bankName', { required: true })} placeholder="Bank Name (Required)" className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900" />
          )}
          <input {...register('description', { required: true })} placeholder="Description" className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900" />
          <button type="submit" disabled={createMutation.isPending} className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white cursor-pointer">
            {createMutation.isPending ? 'Saving...' : editingVoucher ? 'Update Voucher' : 'Create Voucher'}
          </button>
        </form>
      </Modal>
    </div>
  );
}

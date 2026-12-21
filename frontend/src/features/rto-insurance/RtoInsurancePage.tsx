import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { AlertTriangle, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiClient } from '../../api/client';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modals';
import { Pagination } from '../../components/Pagination';
import { useToast } from '../../components/Toast';
import { formatInr } from '../../utils/inr';

type TabKey = 'references' | 'rto' | 'insurance';

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function RtoInsurancePage() {
  const [tab, setTab] = useState<TabKey>('references');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<Record<string, any> | null>(null);
  const queryClient = useQueryClient();
  const toast = useToast();

  const endpoint =
    tab === 'references'
      ? '/api/rto-insurance/references'
      : tab === 'rto'
        ? '/api/rto-insurance/rto'
        : '/api/rto-insurance/insurance';

  const { data, isLoading } = useQuery({
    queryKey: ['rto-insurance', tab, page, pageSize, search, statusFilter],
    queryFn: async () =>
      (
        await apiClient.get<{ items: Array<Record<string, any>>; pagination: PaginationMeta }>(
          endpoint,
          { params: { page, pageSize, search, status: statusFilter } }
        )
      ).data,
  });

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles-dropdown'],
    queryFn: async () =>
      (
        await apiClient.get<{
          vehicles: Array<{ id: string; carNumber: string; make: string; model: string }>;
        }>('/api/vehicles?pageSize=100')
      ).data.vehicles,
  });

  const { register, handleSubmit, reset } = useForm<Record<string, any>>();

  const saveMutation = useMutation({
    mutationFn: async (vals: Record<string, any>) => {
      let payload = { ...vals };
      if (tab === 'references') {
        payload = {
          referrerName: vals.referrerName,
          referrerPhone: vals.referrerPhone,
          context: vals.context || 'Purchase Sourcing',
          linkedVehicleId: vals.linkedVehicleId || null,
          referralFee: Number(vals.referralFee || 0),
          status: vals.status || 'Pending',
          recordDate: vals.recordDate || new Date().toISOString().slice(0, 10),
          notes: vals.notes || '',
        };
      } else if (tab === 'rto') {
        payload = {
          vehicleId: vals.vehicleId,
          workType: vals.workType || 'RC Name Transfer',
          rtoOffice: vals.rtoOffice,
          rtoAgentName: vals.rtoAgentName,
          govtFee: Number(vals.govtFee || 0),
          serviceCharge: Number(vals.serviceCharge || 0),
          status: vals.status || 'Pending',
          submittedDate: vals.submittedDate || new Date().toISOString().slice(0, 10),
          notes: vals.notes || '',
        };
      } else {
        payload = {
          vehicleId: vals.vehicleId,
          workType: vals.workType || 'Policy Renewal',
          insurer: vals.insurer,
          policyNumber: vals.policyNumber,
          expiryDate: vals.expiryDate || new Date().toISOString().slice(0, 10),
          premiumAmount: Number(vals.premiumAmount || 0),
          status: vals.status || 'Pending',
          notes: vals.notes || '',
        };
      }

      return editingRow
        ? apiClient.put(`${endpoint}/${editingRow.id}`, payload)
        : apiClient.post(endpoint, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rto-insurance', tab] });
      toast.success(editingRow ? 'Record updated' : 'Record added');
      setModalOpen(false);
      setEditingRow(null);
      reset();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to save record';
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`${endpoint}/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rto-insurance', tab] });
      toast.info('Record soft-deleted');
    },
  });

  const switchTab = (nextTab: TabKey) => {
    setTab(nextTab);
    setPage(1);
    setSearch('');
    setStatusFilter('');
    setModalOpen(false);
    setEditingRow(null);
  };

  const openCreate = () => {
    setEditingRow(null);
    const today = new Date().toISOString().slice(0, 10);
    if (tab === 'references') {
      reset({ context: 'Purchase Sourcing', status: 'Pending', recordDate: today, referralFee: 0 });
    } else if (tab === 'rto') {
      reset({ workType: 'RC Name Transfer', status: 'Pending', submittedDate: today, govtFee: 0, serviceCharge: 0 });
    } else {
      reset({ workType: 'Policy Renewal', status: 'Pending', expiryDate: today, premiumAmount: 0 });
    }
    setModalOpen(true);
  };

  const openEdit = (row: Record<string, any>) => {
    setEditingRow(row);
    if (tab === 'references') {
      reset({
        ...row,
        recordDate: String(row.recordDate).slice(0, 10),
        linkedVehicleId: row.linkedVehicleId ?? '',
      });
    } else if (tab === 'rto') {
      reset({
        ...row,
        submittedDate: String(row.submittedDate).slice(0, 10),
      });
    } else {
      reset({
        ...row,
        expiryDate: String(row.expiryDate).slice(0, 10),
      });
    }
    setModalOpen(true);
  };

  const actionCol: ColumnDef<Record<string, any>> = {
    key: 'actions',
    header: 'Actions',
    render: (r) => (
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => openEdit(r)}
          className="p-1 text-slate-500 hover:text-blue-600 cursor-pointer"
          title="Edit"
        >
          <Pencil className="w-4 h-4" />
        </button>
        <button
          onClick={() => deleteMutation.mutate(r.id)}
          className="p-1 text-slate-500 hover:text-red-600 cursor-pointer"
          title="Soft Delete"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    ),
  };

  const refCols: ColumnDef<Record<string, any>>[] = [
    { key: 'rfCode', header: 'RF Code', render: (r) => <span className="font-mono font-semibold">{r.rfCode}</span> },
    { key: 'name', header: 'Referrer', render: (r) => `${r.referrerName} (${r.referrerPhone})` },
    { key: 'context', header: 'Context', render: (r) => r.context },
    { key: 'fee', header: 'Fee', render: (r) => formatInr(r.referralFee) },
    { key: 'status', header: 'Status', render: (r) => r.status },
    actionCol,
  ];

  const rtoCols: ColumnDef<Record<string, any>>[] = [
    { key: 'car', header: 'Vehicle', render: (r) => <span className="font-mono font-semibold">{r.vehicle?.carNumber ?? '—'}</span> },
    { key: 'type', header: 'Work Type', render: (r) => r.workType },
    { key: 'office', header: 'RTO Office', render: (r) => `${r.rtoOffice} · ${r.rtoAgentName}` },
    { key: 'fee', header: 'Govt + Service', render: (r) => formatInr(r.govtFee + r.serviceCharge) },
    { key: 'status', header: 'Status', render: (r) => r.status },
    actionCol,
  ];

  const insCols: ColumnDef<Record<string, any>>[] = [
    { key: 'car', header: 'Vehicle', render: (r) => <span className="font-mono font-semibold">{r.vehicle?.carNumber ?? '—'}</span> },
    { key: 'type', header: 'Policy Type', render: (r) => r.workType },
    { key: 'insurer', header: 'Insurer / Policy', render: (r) => `${r.insurer} · ${r.policyNumber}` },
    {
      key: 'expiry',
      header: 'Expiry',
      render: (r) => (
        <span className="flex items-center gap-1.5">
          {String(r.expiryDate).slice(0, 10)}
          {r.isExpiringSoon && (
            <span title="Expiring within 30 days" className="text-amber-600">
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
          )}
        </span>
      ),
    },
    { key: 'premium', header: 'Premium', render: (r) => formatInr(r.premiumAmount) },
    { key: 'status', header: 'Status', render: (r) => r.status },
    actionCol,
  ];

  const activeCols = tab === 'references' ? refCols : tab === 'rto' ? rtoCols : insCols;
  const addLabel =
    tab === 'references'
      ? 'Add Reference'
      : tab === 'rto'
        ? 'Add RTO Task'
        : 'Add Insurance Policy';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          {(
            [
              { id: 'references', label: 'References (RF)' },
              { id: 'rto', label: 'RTO Work Queue' },
              { id: 'insurance', label: 'Insurance Queue' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => switchTab(t.id)}
              className={`px-4 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                tab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          onClick={openCreate}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {addLabel}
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
            placeholder="Search..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900"
        >
          <option value="">All Statuses</option>
          <option value="Pending">Pending</option>
          {tab === 'references' && <option value="Paid">Paid</option>}
          {tab === 'rto' && (
            <>
              <option value="Submitted">Submitted</option>
              <option value="Completed">Completed</option>
            </>
          )}
          {tab === 'insurance' && (
            <>
              <option value="In Progress">In Progress</option>
              <option value="Active">Active</option>
            </>
          )}
        </select>
      </div>

      {isLoading ? (
        <div className="text-sm text-slate-500">Loading {tab} records...</div>
      ) : (
        <DataTable
          columns={activeCols}
          data={data?.items ?? []}
          keyExtractor={(r) => r.id}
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

      <Modal
        title={`${editingRow ? 'Edit' : 'Add'} ${tab === 'references' ? 'Reference (RF)' : tab === 'rto' ? 'RTO Work Item' : 'Insurance Policy'}`}
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingRow(null);
        }}
      >
        <form onSubmit={handleSubmit((v) => saveMutation.mutate(v))} className="space-y-3 text-xs">
          {tab === 'references' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <input {...register('referrerName', { required: true })} placeholder="Referrer Name" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <input {...register('referrerPhone', { required: true })} placeholder="10-digit Phone" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <select {...register('context')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900">
                  <option value="Purchase Sourcing">Purchase Sourcing</option>
                  <option value="Buyer Referral">Buyer Referral</option>
                </select>
                <select {...register('linkedVehicleId')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900">
                  <option value="">Linked Vehicle (Optional)</option>
                  {(vehiclesQuery.data ?? []).map((v) => (
                    <option key={v.id} value={v.id}>{v.carNumber} — {v.make} {v.model}</option>
                  ))}
                </select>
                <input {...register('referralFee', { valueAsNumber: true })} type="number" placeholder="Referral Fee (₹)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <select {...register('status')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900">
                  <option value="Pending">Pending</option>
                  <option value="Paid">Paid</option>
                </select>
                <input {...register('recordDate')} type="date" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
              </div>
              <input {...register('notes')} placeholder="Notes" className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
            </>
          )}

          {tab === 'rto' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <select {...register('vehicleId', { required: true })} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900">
                  <option value="">Select Vehicle...</option>
                  {(vehiclesQuery.data ?? []).map((v) => (
                    <option key={v.id} value={v.id}>{v.carNumber} — {v.make} {v.model}</option>
                  ))}
                </select>
                <select {...register('workType')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900">
                  <option value="RC Name Transfer">RC Name Transfer</option>
                  <option value="HP Termination (Form 35)">HP Termination (Form 35)</option>
                  <option value="NOC Issuance">NOC Issuance</option>
                  <option value="Duplicate RC">Duplicate RC</option>
                  <option value="Re-registration">Re-registration</option>
                </select>
                <input {...register('rtoOffice', { required: true })} placeholder="RTO Office (e.g. Pune RTO)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <input {...register('rtoAgentName', { required: true })} placeholder="RTO Agent Name" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <input {...register('govtFee', { valueAsNumber: true })} type="number" placeholder="Govt Fee (₹)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <input {...register('serviceCharge', { valueAsNumber: true })} type="number" placeholder="Service Charge (₹)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <select {...register('status')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900">
                  <option value="Pending">Pending</option>
                  <option value="Submitted">Submitted</option>
                  <option value="Completed">Completed</option>
                </select>
                <input {...register('submittedDate')} type="date" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
              </div>
              <input {...register('notes')} placeholder="Notes" className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
            </>
          )}

          {tab === 'insurance' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <select {...register('vehicleId', { required: true })} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900">
                  <option value="">Select Vehicle...</option>
                  {(vehiclesQuery.data ?? []).map((v) => (
                    <option key={v.id} value={v.id}>{v.carNumber} — {v.make} {v.model}</option>
                  ))}
                </select>
                <select {...register('workType')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900">
                  <option value="Policy Renewal">Policy Renewal</option>
                  <option value="Name Transfer">Name Transfer</option>
                  <option value="New Comprehensive">New Comprehensive</option>
                  <option value="Third-Party Only">Third-Party Only</option>
                </select>
                <input {...register('insurer', { required: true })} placeholder="Insurer Name" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <input {...register('policyNumber', { required: true })} placeholder="Policy Number" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <input {...register('expiryDate')} type="date" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <input {...register('premiumAmount', { valueAsNumber: true })} type="number" placeholder="Premium Amount (₹)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
                <select {...register('status')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900">
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Active">Active</option>
                </select>
              </div>
              <input {...register('notes')} placeholder="Notes" className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-slate-900" />
            </>
          )}

          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white cursor-pointer"
          >
            {saveMutation.isPending ? 'Saving...' : editingRow ? 'Update Record' : 'Save Record'}
          </button>
        </form>
      </Modal>
    </div>
  );
}

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { CheckCircle2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiClient } from '../../api/client';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modals';
import { Pagination } from '../../components/Pagination';
import { useToast } from '../../components/Toast';
import { formatInr } from '../../utils/inr';

interface AgentVehicle {
  id: string;
  carNumber: string;
  make: string;
  model: string;
  agentCommission: number;
  agentCommissionPaid: boolean;
  agentCommissionVoucherNo?: string | null;
}

interface AgentRow {
  id: string;
  name: string;
  agencyName: string;
  phone: string;
  city: string;
  pan: string;
  totalBrokerage: number;
  totalPaid: number;
  totalOwed: number;
  vehicles: AgentVehicle[];
}

interface AgentsResponse {
  agents: AgentRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

interface AgentForm {
  name: string;
  agencyName: string;
  phone: string;
  city: string;
  pan: string;
  defaultCommissionNote: string;
}

export function AgentsPage() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AgentRow | null>(null);
  const [selectedAgent, setSelectedAgent] = useState<AgentRow | null>(null);
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['agents', page, pageSize, search],
    queryFn: async () =>
      (
        await apiClient.get<AgentsResponse>('/api/agents', {
          params: { page, pageSize, search },
        })
      ).data,
  });

  const { register, handleSubmit, reset } = useForm<AgentForm>();

  const createMutation = useMutation({
    mutationFn: (vals: AgentForm) =>
      editingAgent
        ? apiClient.put(`/api/agents/${editingAgent.id}`, vals)
        : apiClient.post('/api/agents', vals),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agents'] });
      toast.success(editingAgent ? 'Agent updated' : 'Agent added');
      setCreateOpen(false);
      setEditingAgent(null);
      reset();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to add agent';
      toast.error(msg);
    },
  });

  const settleMutation = useMutation({
    mutationFn: (vehicleId: string) =>
      apiClient.post(`/api/agents/payout/${vehicleId}`, { paymentMode: 'Cash' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agents'] });
      queryClient.invalidateQueries({ queryKey: ['vouchers'] });
      toast.success('Commission settled & Commission Payout voucher generated');
      setSelectedAgent(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/agents/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agents'] });
      toast.info('Agent soft-deleted');
    },
  });

  const columns: ColumnDef<AgentRow>[] = [
    { key: 'name', header: 'Agent', render: (a) => `${a.name} (${a.agencyName})` },
    { key: 'phone', header: 'Phone', render: (a) => a.phone },
    { key: 'city', header: 'City', render: (a) => a.city },
    { key: 'pan', header: 'PAN', render: (a) => <span className="font-mono">{a.pan || '—'}</span> },
    { key: 'owed', header: 'Owed / Paid', render: (a) => `${formatInr(a.totalOwed)} / ${formatInr(a.totalPaid)}` },
    {
      key: 'cars',
      header: 'Cars',
      render: (a) => (
        <button
          onClick={() => setSelectedAgent(a)}
          className="text-xs text-blue-600 hover:underline cursor-pointer"
        >
          {a.vehicles.length} Car(s)
        </button>
      ),
    },
    {
      key: 'del',
      header: '',
      render: (a) => (
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              setEditingAgent(a);
              reset({
                name: a.name,
                agencyName: a.agencyName,
                phone: a.phone,
                city: a.city,
                pan: a.pan,
                defaultCommissionNote: '',
              });
              setCreateOpen(true);
            }}
            className="p-1 text-slate-500 hover:text-blue-600 cursor-pointer"
            title="Edit Agent"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button onClick={() => deleteMutation.mutate(a.id)} className="p-1 text-slate-500 hover:text-red-600 cursor-pointer" title="Delete Agent">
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
          <h3 className="text-base font-semibold text-slate-900">Agents & Commissions</h3>
          <p className="text-xs text-slate-500">Admin-only brokerage ledger with 1-click Commission Payout settlement</p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Agent
        </button>
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search name, agency, PAN, city..."
          className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900"
        />
      </div>

      {isLoading ? (
        <div className="text-sm text-slate-500">Loading agents...</div>
      ) : (
        <DataTable
          columns={columns}
          data={data?.agents ?? []}
          keyExtractor={(a) => a.id}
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

      <Modal title="Add Sourcing Agent" open={createOpen} onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input {...register('name', { required: true })} placeholder="Agent Name" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
            <input {...register('agencyName', { required: true })} placeholder="Agency Name" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
            <input {...register('phone', { required: true })} placeholder="10-digit Mobile" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
            <input {...register('city', { required: true })} placeholder="City" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
            <input {...register('pan')} placeholder="PAN (ABCDE1234F)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
            <input {...register('defaultCommissionNote')} placeholder="Default Note" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          </div>
          <button type="submit" disabled={createMutation.isPending} className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white cursor-pointer">
            Save Agent
          </button>
        </form>
      </Modal>

      <Modal
        title={selectedAgent ? `${selectedAgent.name} — Linked Vehicles` : ''}
        open={Boolean(selectedAgent)}
        onClose={() => setSelectedAgent(null)}
      >
        <div className="space-y-2">
          {selectedAgent?.vehicles.map((v) => (
            <div key={v.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
              <div>
                <div className="font-semibold text-slate-900">{v.carNumber} · {v.make} {v.model}</div>
                <div className="text-slate-500">Commission: {formatInr(v.agentCommission)}</div>
              </div>
              {v.agentCommissionPaid ? (
                <span className="text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Settled ({v.agentCommissionVoucherNo})
                </span>
              ) : (
                <button
                  onClick={() => settleMutation.mutate(v.id)}
                  disabled={settleMutation.isPending}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                >
                  Settle Commission
                </button>
              )}
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

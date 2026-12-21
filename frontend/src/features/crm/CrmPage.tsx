import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { ArrowLeft, Handshake, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { StaffRole } from '@motorledger/shared';
import { apiClient } from '../../api/client';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Pagination } from '../../components/Pagination';
import { useToast } from '../../components/Toast';
import { formatInr } from '../../utils/inr';

interface LeadRow {
  id: string;
  name: string;
  phone: string;
  source: string;
  stage: string;
  budget: number;
  assignedTo: string;
  nextFollowUpDate: string;
  visitDate?: string | null;
  notes?: string;
  interestedVehicles: Array<{
    vehicleId: string;
    vehicle: { id: string; carNumber: string; make: string; model: string; stage: string };
  }>;
}

interface CrmResponse {
  leads: LeadRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

interface LeadForm {
  name: string;
  phone: string;
  source: 'Walk-in' | 'Referral' | 'Call' | 'Online Portal' | 'WhatsApp';
  stage: 'lead_generation' | 'follow_up' | 'final_visit' | 'closed_won' | 'dropped';
  budget: number;
  nextFollowUpDate: string;
  visitDate: string;
  assignedTo: string;
  notes: string;
}

export function CrmPage({
  userRole = 'Admin',
  onCloseDeal,
}: {
  userRole?: StaffRole;
  onCloseDeal?: (leadId: string) => void;
}) {
  const isAdmin = userRole === 'Admin';
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingLead, setEditingLead] = useState<LeadRow | null>(null);
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<string[]>([]);
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['crm-leads', page, pageSize, search, stageFilter, sourceFilter],
    queryFn: async () =>
      (
        await apiClient.get<CrmResponse>('/api/crm', {
          params: { page, pageSize, search, stage: stageFilter, source: sourceFilter },
        })
      ).data,
  });

  const vehiclesQuery = useQuery({
    queryKey: ['crm-available-vehicles'],
    queryFn: async () =>
      (
        await apiClient.get<{
          vehicles: Array<{ id: string; carNumber: string; make: string; model: string; stage: string }>;
        }>('/api/vehicles?pageSize=100')
      ).data.vehicles.filter((v) => v.stage !== 'sold'),
  });

  const { register, handleSubmit, reset } = useForm<LeadForm>({
    defaultValues: {
      source: 'Walk-in',
      stage: 'lead_generation',
      nextFollowUpDate: new Date().toISOString().slice(0, 10),
      visitDate: '',
      assignedTo: '',
      notes: '',
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (vals: LeadForm) => {
      const payload = {
        name: vals.name,
        phone: vals.phone,
        source: vals.source,
        stage: vals.stage,
        budget: Number(vals.budget || 0),
        nextFollowUpDate: vals.nextFollowUpDate,
        visitDate: vals.visitDate || null,
        assignedTo: vals.assignedTo,
        notes: vals.notes || '',
        interestedVehicleIds: selectedVehicleIds,
      };
      return editingLead
        ? apiClient.put(`/api/crm/${editingLead.id}`, payload)
        : apiClient.post('/api/crm', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['crm-leads'] });
      toast.success(editingLead ? 'CRM Lead updated' : 'CRM Lead added');
      setShowForm(false);
      setEditingLead(null);
      setSelectedVehicleIds([]);
      reset();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to save lead';
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/crm/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['crm-leads'] });
      toast.info('Lead soft-deleted');
    },
  });

  const openCreate = () => {
    setEditingLead(null);
    setSelectedVehicleIds([]);
    reset({
      name: '',
      phone: '',
      source: 'Walk-in',
      stage: 'lead_generation',
      budget: 0,
      nextFollowUpDate: new Date().toISOString().slice(0, 10),
      visitDate: '',
      assignedTo: '',
      notes: '',
    });
    setShowForm(true);
  };

  const openEdit = (l: LeadRow) => {
    setEditingLead(l);
    setSelectedVehicleIds(l.interestedVehicles.map((iv) => iv.vehicleId));
    reset({
      name: l.name,
      phone: l.phone,
      source: l.source as LeadForm['source'],
      stage: l.stage as LeadForm['stage'],
      budget: l.budget,
      nextFollowUpDate: String(l.nextFollowUpDate).slice(0, 10),
      visitDate: l.visitDate ? String(l.visitDate).slice(0, 10) : '',
      assignedTo: l.assignedTo,
      notes: l.notes ?? '',
    });
    setShowForm(true);
  };

  const toggleVehicle = (id: string) => {
    setSelectedVehicleIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  if (showForm) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {editingLead ? 'Edit CRM Lead' : 'Add New CRM Lead'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Record buyer details, lead source, pipeline stage, and linked vehicle(s) of interest
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowForm(false);
              setEditingLead(null);
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to CRM Leads
          </button>
        </div>

        <form
          onSubmit={handleSubmit((v) => {
            if (selectedVehicleIds.length === 0) {
              toast.error('Please select at least one Interested Car');
              return;
            }
            saveMutation.mutate(v);
          })}
          className="space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Buyer Name *</label>
              <input
                {...register('name', { required: true })}
                placeholder="Siddhesh Kulkarni"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Phone Number *</label>
              <input
                {...register('phone', { required: true })}
                placeholder="+91 98220 55110"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Lead Source</label>
              <select
                {...register('source')}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              >
                <option value="Walk-in">Walk-in</option>
                <option value="Referral">Referral</option>
                <option value="Call">Call</option>
                <option value="Online Portal">Online Portal</option>
                <option value="WhatsApp">WhatsApp</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Pipeline Stage</label>
              <select
                {...register('stage')}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              >
                <option value="lead_generation">Lead Generation</option>
                <option value="follow_up">Follow-Up</option>
                <option value="final_visit">Final Visit</option>
                {isAdmin && <option value="closed_won">Closed Won</option>}
                <option value="dropped">Dropped</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Buyer Budget (₹)</label>
              <input
                {...register('budget', { valueAsNumber: true })}
                type="number"
                placeholder="1150000"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Next Follow-Up Date *</label>
              <input
                {...register('nextFollowUpDate', { required: true })}
                type="date"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Final Visit Date (optional)</label>
              <input
                {...register('visitDate')}
                type="date"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Assigned Executive</label>
              <input
                {...register('assignedTo', { required: true })}
                placeholder="Rohan Kulkarni"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-2">
              Interested Car(s) — select one or more *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(vehiclesQuery.data ?? []).map((v) => {
                const checked = selectedVehicleIds.includes(v.id);
                return (
                  <label
                    key={v.id}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border cursor-pointer transition ${
                      checked
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleVehicle(v.id)}
                      className="rounded"
                    />
                    <span className="font-mono font-semibold text-slate-900">{v.carNumber}</span>
                    <span className="text-slate-600">— {v.make} {v.model}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Follow-up Notes</label>
            <textarea
              {...register('notes')}
              rows={3}
              placeholder="Test drive feedback, loan requirement, exchange inquiry..."
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingLead(null);
              }}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white cursor-pointer"
            >
              {saveMutation.isPending ? 'Saving...' : editingLead ? 'Update Lead' : 'Save Lead'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const columns: ColumnDef<LeadRow>[] = [
    { key: 'name', header: 'Buyer Name', render: (l) => <span className="font-semibold text-slate-900">{l.name}</span> },
    { key: 'phone', header: 'Phone', render: (l) => <span className="font-mono">{l.phone}</span> },
    { key: 'source', header: 'Source', render: (l) => l.source },
    {
      key: 'cars',
      header: 'Interested Cars',
      render: (l) =>
        l.interestedVehicles.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {l.interestedVehicles.map((iv) => (
              <span
                key={iv.vehicleId}
                className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-800"
              >
                {iv.vehicle.carNumber}
              </span>
            ))}
          </div>
        ) : (
          '—'
        ),
    },
    { key: 'budget', header: 'Budget', render: (l) => formatInr(l.budget) },
    { key: 'followUp', header: 'Follow-Up', render: (l) => String(l.nextFollowUpDate).slice(0, 10) },
    {
      key: 'stage',
      header: 'Stage',
      render: (l) => (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 uppercase">
          {l.stage.replace('_', ' ')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (l) => (
        <div className="flex items-center gap-1.5">
          {isAdmin && l.stage !== 'closed_won' && onCloseDeal && (
            <button
              onClick={() => onCloseDeal(l.id)}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs text-white flex items-center gap-1 cursor-pointer"
            >
              <Handshake className="w-3.5 h-3.5" /> Close Deal
            </button>
          )}
          <button
            onClick={() => openEdit(l)}
            className="p-1 text-slate-500 hover:text-blue-600 cursor-pointer"
            title="Edit Lead"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            onClick={() => deleteMutation.mutate(l.id)}
            className="p-1 text-slate-500 hover:text-red-600 cursor-pointer"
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
          <h3 className="text-base font-semibold text-slate-900">CRM Leads Pipeline</h3>
          <p className="text-xs text-slate-500">Buyer inquiries, follow-ups & multi-vehicle interests</p>
        </div>
        <button
          onClick={openCreate}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add New CRM Lead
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
            placeholder="Search buyer, phone, staff..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900"
          />
        </div>
        <select
          value={stageFilter}
          onChange={(e) => {
            setStageFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900"
        >
          <option value="">All Stages</option>
          <option value="lead_generation">Lead Generation</option>
          <option value="follow_up">Follow-Up</option>
          <option value="final_visit">Final Visit</option>
          <option value="closed_won">Closed Won</option>
          <option value="dropped">Dropped</option>
        </select>
        <select
          value={sourceFilter}
          onChange={(e) => {
            setSourceFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900"
        >
          <option value="">All Sources</option>
          <option value="Walk-in">Walk-in</option>
          <option value="Referral">Referral</option>
          <option value="Call">Call</option>
          <option value="Online Portal">Online Portal</option>
          <option value="WhatsApp">WhatsApp</option>
        </select>
      </div>

      {isLoading ? (
        <div className="text-sm text-slate-500">Loading CRM leads...</div>
      ) : (
        <DataTable
          columns={columns}
          data={data?.leads ?? []}
          keyExtractor={(l) => l.id}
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
    </div>
  );
}

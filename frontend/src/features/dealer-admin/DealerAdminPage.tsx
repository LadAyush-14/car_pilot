import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { DatabaseBackup, Plus, Shield, UploadCloud } from 'lucide-react';
import { apiClient } from '../../api/client';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modals';
import { useToast } from '../../components/Toast';

interface StaffRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  role: 'Admin' | 'Employee';
  accessScope: string;
  branch: string;
  status: 'Active' | 'Suspended';
  canApproveSalesReady: boolean;
}

interface StaffForm {
  userId: string;
  name: string;
  email: string;
  phone: string;
  role: 'Admin' | 'Employee';
  branch: string;
  password: string;
  canApproveSalesReady: boolean;
}

export function DealerAdminPage() {
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const queryClient = useQueryClient();
  const toast = useToast();

  const profileQuery = useQuery({
    queryKey: ['admin-profile'],
    queryFn: async () =>
      (
        await apiClient.get<{
          profile: {
            name: string;
            gstin: string;
            address: string;
            phone: string;
            defaultGstRate: number;
            approvers: Array<{ id: string; name: string }>;
          } | null;
        }>('/api/admin/profile')
      ).data.profile,
  });

  const staffQuery = useQuery({
    queryKey: ['admin-staff'],
    queryFn: async () =>
      (await apiClient.get<{ staff: StaffRow[] }>('/api/admin/staff')).data.staff,
  });

  const { register, handleSubmit, reset } = useForm<StaffForm>({
    defaultValues: { role: 'Employee', branch: 'Mumbai Main Showroom', canApproveSalesReady: false },
  });

  const createStaffMutation = useMutation({
    mutationFn: (vals: StaffForm) => apiClient.post('/api/admin/staff', vals),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
      toast.success('Staff user created');
      setStaffModalOpen(false);
      reset();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to create staff';
      toast.error(msg);
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (row: StaffRow) =>
      apiClient.patch(`/api/admin/staff/${row.id}/status`, {
        status: row.status === 'Active' ? 'Suspended' : 'Active',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
      toast.success('Staff status updated');
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Action blocked';
      toast.error(msg);
    },
  });

  const handleBackup = async () => {
    const targetPath = await window.motorledgerElectron?.pickBackupSavePath();
    if (!targetPath) return;
    try {
      await apiClient.post('/api/admin/backup', { targetPath });
      toast.success(`Backup saved to ${targetPath}`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Backup failed';
      toast.error(msg);
    }
  };

  const handleRestore = async () => {
    const sourcePath = await window.motorledgerElectron?.pickFile([
      { name: 'SQL Backup', extensions: ['sql'] },
    ]);
    if (!sourcePath) return;
    try {
      await apiClient.post('/api/admin/restore', { sourcePath });
      toast.success('Database restored successfully');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Restore failed';
      toast.error(msg);
    }
  };

  const columns: ColumnDef<StaffRow>[] = [
    { key: 'userId', header: 'User ID', render: (s) => <span className="font-mono font-semibold">{s.userId}</span> },
    { key: 'name', header: 'Name', render: (s) => s.name },
    { key: 'email', header: 'Email', render: (s) => s.email },
    { key: 'role', header: 'Role', render: (s) => `${s.role} (${s.accessScope})` },
    { key: 'branch', header: 'Branch', render: (s) => s.branch },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <span className={s.status === 'Active' ? 'text-emerald-700' : 'text-red-600'}>
          {s.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (s) => (
        <button
          onClick={() => toggleStatusMutation.mutate(s)}
          className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-xs text-slate-800 cursor-pointer"
        >
          {s.status === 'Active' ? 'Suspend' : 'Activate'}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {profileQuery.data && (
        <div className="p-5 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-base font-semibold text-slate-900">{profileQuery.data.name}</div>
            <div className="text-xs text-slate-500">
              GSTIN: {profileQuery.data.gstin} · Default GST: {profileQuery.data.defaultGstRate}%
            </div>
            <div className="text-xs text-slate-500">{profileQuery.data.address}</div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleBackup}
              className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-900 flex items-center gap-1.5 cursor-pointer"
            >
              <DatabaseBackup className="w-4 h-4" /> Backup DB
            </button>
            <button
              onClick={handleRestore}
              className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-900 flex items-center gap-1.5 cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" /> Restore DB
            </button>
          </div>
        </div>
      )}

      {/* Role Permission Descriptions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-1">
          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-blue-600" /> Full Admin
          </div>
          <p className="text-slate-500">
            Full access to Overview, Purchase Pricing, Sales-Ready Approval, Final Closing, Profit & Margin GST Ledger, Agents, and Staff/DB Admin.
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-1">
          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-emerald-700" /> Employee Entry
          </div>
          <p className="text-slate-500">
            Operational entry for Purchase Sourcing (pricing stripped server-side), Refurbishment, CRM Leads (no deal closing), Vouchers, and RTO/Insurance.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">Staff Directory</h3>
        <button
          onClick={() => setStaffModalOpen(true)}
          className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Staff User
        </button>
      </div>

      <DataTable columns={columns} data={staffQuery.data ?? []} keyExtractor={(s) => s.id} />

      <Modal title="Add Staff User" open={staffModalOpen} onClose={() => setStaffModalOpen(false)}>
        <form onSubmit={handleSubmit((v) => createStaffMutation.mutate(v))} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <input {...register('userId', { required: true })} placeholder="User ID (e.g. rahul)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('name', { required: true })} placeholder="Full Name" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('email', { required: true })} type="email" placeholder="Email" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('phone', { required: true })} placeholder="Phone" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('branch', { required: true })} placeholder="Branch" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <select {...register('role')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900">
              <option value="Employee">Employee</option>
              <option value="Admin">Admin</option>
            </select>
            <input {...register('password', { required: true })} type="password" placeholder="Password (min 6 chars)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
          </div>
          <label className="flex items-center gap-2 text-slate-700">
            <input type="checkbox" {...register('canApproveSalesReady')} /> Can Approve Sales-Ready
          </label>
          <button type="submit" disabled={createStaffMutation.isPending} className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white cursor-pointer">
            Create Staff Account
          </button>
        </form>
      </Modal>
    </div>
  );
}

import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2, Upload } from 'lucide-react';
import { StaffRole } from '@motorledger/shared';
import { apiClient } from '../../api/client';
import { useToast } from '../../components/Toast';

const DOC_LABELS: Array<{ key: 'rcBook' | 'insurance' | 'puc' | 'bankNoc' | 'form35' | 'rtoSet'; label: string }> = [
  { key: 'rcBook', label: 'RC Book' },
  { key: 'insurance', label: 'Insurance' },
  { key: 'puc', label: 'PUC' },
  { key: 'bankNoc', label: 'Bank NOC' },
  { key: 'form35', label: 'Form 35' },
  { key: 'rtoSet', label: 'RTO Set' },
];

export interface PurchaseFormValues {
  carNumber: string;
  make: string;
  model: string;
  variant: string;
  year: number;
  fuelType: 'Petrol' | 'Diesel' | 'CNG' | 'Electric' | 'Hybrid';
  color: string;
  odometerKm: number;
  isHypothecated: boolean;
  purchaseDate: string;
  purchaseSource: 'direct' | 'agent';
  purchasePrice?: number;
  targetSellingPrice?: number;
  agentCommission?: number;
  photoFileId?: string | null;
  owners: Array<{
    ownerOrder: number;
    name: string;
    contact: string;
    pan: string;
    aadhaar: string;
    address: string;
    transferPapers?: {
      status: 'received' | 'pending';
      referenceNo: string;
      transferDate: string;
      notes: string;
      fileId?: string | null;
    };
  }>;
  documents: Array<{
    docType: 'rcBook' | 'insurance' | 'puc' | 'bankNoc' | 'form35' | 'rtoSet';
    status: 'received' | 'pending';
    fileId?: string | null;
  }>;
  outgoingPayments: Array<{
    stageLabel: string;
    amount: number;
    paymentDate: string;
    mode: 'Cash' | 'Cheque';
    bankName: string;
    referenceNo: string;
  }>;
}

interface PurchaseFormPageProps {
  userRole: StaffRole;
  vehicleId?: string;
  initialData?: Partial<PurchaseFormValues>;
  onBack: () => void;
}

export function PurchaseFormPage({
  userRole,
  vehicleId,
  initialData,
  onBack,
}: PurchaseFormPageProps) {
  const isAdmin = userRole === 'Admin';
  const toast = useToast();
  const queryClient = useQueryClient();
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  const { register, control, handleSubmit, setValue, watch } = useForm<PurchaseFormValues>({
    defaultValues: {
      carNumber: initialData?.carNumber ?? '',
      make: initialData?.make ?? '',
      model: initialData?.model ?? '',
      variant: initialData?.variant ?? '',
      year: initialData?.year ?? new Date().getFullYear() - 2,
      fuelType: initialData?.fuelType ?? 'Petrol',
      color: initialData?.color ?? '',
      odometerKm: initialData?.odometerKm ?? 0,
      isHypothecated: initialData?.isHypothecated ?? false,
      purchaseDate: initialData?.purchaseDate ?? new Date().toISOString().slice(0, 10),
      purchaseSource: initialData?.purchaseSource ?? 'direct',
      purchasePrice: initialData?.purchasePrice ?? 0,
      targetSellingPrice: initialData?.targetSellingPrice ?? 0,
      agentCommission: initialData?.agentCommission ?? 0,
      photoFileId: initialData?.photoFileId ?? null,
      owners: initialData?.owners ?? [
        { ownerOrder: 1, name: '', contact: '', pan: '', aadhaar: '', address: '' },
      ],
      documents:
        initialData?.documents ??
        DOC_LABELS.map((d) => ({ docType: d.key, status: 'pending', fileId: null })),
      outgoingPayments: initialData?.outgoingPayments ?? [],
    },
  });

  const ownersArray = useFieldArray({ control, name: 'owners' });
  const paymentsArray = useFieldArray({ control, name: 'outgoingPayments' });
  const photoFileId = watch('photoFileId');
  const docsWatch = watch('documents');

  const uploadFile = async (file: File, moduleName: string): Promise<string> => {
    const form = new FormData();
    form.append('file', file);
    form.append('module', moduleName);
    if (vehicleId) form.append('vehicleId', vehicleId);
    const res = await apiClient.post<{ file: { id: string } }>('/api/uploads', form);
    return res.data.file.id;
  };

  const handleFileInput = async (
    key: string,
    moduleName: string,
    file: File | undefined,
    onDone: (fileId: string) => void
  ) => {
    if (!file) return;
    setUploadingKey(key);
    try {
      const id = await uploadFile(file, moduleName);
      onDone(id);
      toast.success('File uploaded');
    } catch {
      toast.error('Upload failed (max 10 MB PDF/JPG/PNG/WebP)');
    } finally {
      setUploadingKey(null);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (vals: PurchaseFormValues) => {
      const payload = {
        ...vals,
        year: Number(vals.year),
        odometerKm: Number(vals.odometerKm),
        owners: vals.owners.map((o, idx) => ({ ...o, ownerOrder: idx + 1 })),
        ...(isAdmin
          ? {
              purchasePrice: Number(vals.purchasePrice || 0),
              targetSellingPrice: Number(vals.targetSellingPrice || 0),
              agentCommission: Number(vals.agentCommission || 0),
              outgoingPayments: vals.outgoingPayments.map((p) => ({
                ...p,
                amount: Number(p.amount || 0),
              })),
            }
          : {}),
      };
      if (vehicleId) {
        return apiClient.put(`/api/vehicles/${vehicleId}`, payload);
      }
      return apiClient.post('/api/vehicles', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      toast.success(vehicleId ? 'Vehicle updated' : 'Vehicle saved');
      onBack();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to save vehicle';
      toast.error(msg);
    },
  });

  return (
    <form onSubmit={handleSubmit((v) => saveMutation.mutate(v))} className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">
            {vehicleId ? 'Edit Vehicle Purchase' : 'New Vehicle Purchase'}
          </h3>
          <p className="text-xs text-slate-500">
            Atomic save across vehicle, multi-owner KYC, 6-doc checklist & payments
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-800 flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to List
        </button>
      </div>

      {/* Car Details & Photo */}
      <div className="p-5 rounded-xl bg-white border border-slate-200 space-y-4">
        <h4 className="text-sm font-semibold text-slate-900">Vehicle Details</h4>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <input {...register('carNumber', { required: true })} placeholder="Reg No (MH 12 AB 4567)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          <input {...register('make', { required: true })} placeholder="Make" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          <input {...register('model', { required: true })} placeholder="Model" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          <input {...register('variant')} placeholder="Variant" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          <input {...register('year', { valueAsNumber: true })} type="number" placeholder="Year" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          <select {...register('fuelType')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900">
            <option value="Petrol">Petrol</option>
            <option value="Diesel">Diesel</option>
            <option value="CNG">CNG</option>
            <option value="Electric">Electric</option>
            <option value="Hybrid">Hybrid</option>
          </select>
          <input {...register('color', { required: true })} placeholder="Color" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          <input {...register('odometerKm', { valueAsNumber: true })} type="number" placeholder="Odometer (km)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          <input {...register('purchaseDate')} type="date" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          <select {...register('purchaseSource')} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900">
            <option value="direct">Direct Seller</option>
            <option value="agent">Via Agent</option>
          </select>
          <label className="flex items-center gap-2 text-xs text-slate-700 px-2">
            <input type="checkbox" {...register('isHypothecated')} className="rounded" />
            Hypothecated (Loan)
          </label>
          <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-800 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {uploadingKey === 'photo' ? 'Uploading...' : photoFileId ? 'Photo Uploaded' : 'Upload Car Photo'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) =>
                handleFileInput('photo', 'vehicle_photo', e.target.files?.[0], (id) =>
                  setValue('photoFileId', id)
                )
              }
            />
          </label>
        </div>

        {isAdmin && (
          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-200">
            <input {...register('purchasePrice', { valueAsNumber: true })} type="number" placeholder="Purchase Price (INR)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
            <input {...register('targetSellingPrice', { valueAsNumber: true })} type="number" placeholder="Target Selling Price (INR)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
            <input {...register('agentCommission', { valueAsNumber: true })} type="number" placeholder="Agent Commission (INR)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900" />
          </div>
        )}
      </div>

      {/* Multi-Owner Chain */}
      <div className="p-5 rounded-xl bg-white border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-slate-900">Ownership Chain (1st, 2nd, 3rd, 4th+)</h4>
          <button
            type="button"
            onClick={() =>
              ownersArray.append({
                ownerOrder: ownersArray.fields.length + 1,
                name: '',
                contact: '',
                pan: '',
                aadhaar: '',
                address: '',
                transferPapers: { status: 'pending', referenceNo: '', transferDate: '', notes: '' },
              })
            }
            className="text-xs text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Owner {ownersArray.fields.length + 1}
          </button>
        </div>
        {ownersArray.fields.map((field, idx) => (
          <div key={field.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex justify-between text-xs text-slate-500">
              <span>Owner #{idx + 1}</span>
              {ownersArray.fields.length > 1 && (
                <button type="button" onClick={() => ownersArray.remove(idx)} className="text-red-600 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              <input {...register(`owners.${idx}.name`, { required: true })} placeholder="Full Name" className="px-2.5 py-1.5 rounded bg-white border border-slate-200 text-xs text-slate-900" />
              <input {...register(`owners.${idx}.contact`, { required: true })} placeholder="10-digit Mobile" className="px-2.5 py-1.5 rounded bg-white border border-slate-200 text-xs text-slate-900" />
              <input {...register(`owners.${idx}.pan`)} placeholder="PAN (ABCDE1234F)" className="px-2.5 py-1.5 rounded bg-white border border-slate-200 text-xs text-slate-900" />
              <input {...register(`owners.${idx}.aadhaar`)} placeholder="12-digit Aadhaar" className="px-2.5 py-1.5 rounded bg-white border border-slate-200 text-xs text-slate-900" />
              <input {...register(`owners.${idx}.address`)} placeholder="Address" className="px-2.5 py-1.5 rounded bg-white border border-slate-200 text-xs text-slate-900 col-span-2" />
            </div>
            {idx > 0 && (
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200">
                <select {...register(`owners.${idx}.transferPapers.status`)} className="px-2 py-1.5 rounded bg-white border border-slate-200 text-xs text-slate-900">
                  <option value="pending">Transfer Papers: Pending</option>
                  <option value="received">Transfer Papers: Received</option>
                </select>
                <input {...register(`owners.${idx}.transferPapers.referenceNo`)} placeholder="Transfer Ref No" className="px-2 py-1.5 rounded bg-white border border-slate-200 text-xs text-slate-900" />
                <label className="px-2 py-1.5 rounded bg-slate-100 text-xs text-slate-800 text-center cursor-pointer">
                  Upload Transfer Paper
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    className="hidden"
                    onChange={(e) =>
                      handleFileInput(`owner-${idx}`, 'transfer_paper', e.target.files?.[0], (id) =>
                        setValue(`owners.${idx}.transferPapers.fileId`, id)
                      )
                    }
                  />
                </label>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* 6-Item Document Checklist */}
      <div className="p-5 rounded-xl bg-white border border-slate-200 space-y-3">
        <h4 className="text-sm font-semibold text-slate-900">6-Item Document Checklist</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {DOC_LABELS.map((doc, idx) => (
            <div key={doc.key} className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 gap-2">
              <span className="text-xs font-medium text-slate-800">{doc.label}</span>
              <div className="flex items-center gap-2">
                <select {...register(`documents.${idx}.status`)} className="px-2 py-1 rounded bg-white border border-slate-200 text-xs text-slate-900">
                  <option value="pending">Pending</option>
                  <option value="received">Received</option>
                </select>
                <label className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-xs text-slate-800 cursor-pointer">
                  {docsWatch?.[idx]?.fileId ? 'Uploaded' : 'Upload'}
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    className="hidden"
                    onChange={(e) =>
                      handleFileInput(`doc-${doc.key}`, 'vehicle_doc', e.target.files?.[0], (id) => {
                        setValue(`documents.${idx}.fileId`, id);
                        setValue(`documents.${idx}.status`, 'received');
                      })
                    }
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Staged Outgoing Payments (Admin Only) */}
      {isAdmin && (
        <div className="p-5 rounded-xl bg-white border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">Staged Outgoing Payments</h4>
            <button
              type="button"
              onClick={() =>
                paymentsArray.append({
                  stageLabel: 'Token / Advance',
                  amount: 0,
                  paymentDate: new Date().toISOString().slice(0, 10),
                  mode: 'Cash',
                  bankName: '',
                  referenceNo: '',
                })
              }
              className="text-xs text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Payment
            </button>
          </div>
          {paymentsArray.fields.map((field, idx) => (
            <div key={field.id} className="grid grid-cols-5 gap-2">
              <input {...register(`outgoingPayments.${idx}.stageLabel`)} placeholder="Stage" className="px-2 py-1.5 rounded bg-slate-50 border border-slate-200 text-xs text-slate-900" />
              <input {...register(`outgoingPayments.${idx}.amount`, { valueAsNumber: true })} type="number" placeholder="Amount" className="px-2 py-1.5 rounded bg-slate-50 border border-slate-200 text-xs text-slate-900" />
              <input {...register(`outgoingPayments.${idx}.paymentDate`)} type="date" className="px-2 py-1.5 rounded bg-slate-50 border border-slate-200 text-xs text-slate-900" />
              <select {...register(`outgoingPayments.${idx}.mode`)} className="px-2 py-1.5 rounded bg-slate-50 border border-slate-200 text-xs text-slate-900">
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
              </select>
              <input {...register(`outgoingPayments.${idx}.bankName`)} placeholder="Bank / Ref" className="px-2 py-1.5 rounded bg-slate-50 border border-slate-200 text-xs text-slate-900" />
            </div>
          ))}
        </div>
      )}

      <button
        type="submit"
        disabled={saveMutation.isPending}
        className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white cursor-pointer"
      >
        {saveMutation.isPending ? 'Saving...' : vehicleId ? 'Update Vehicle' : 'Save Vehicle'}
      </button>
    </form>
  );
}

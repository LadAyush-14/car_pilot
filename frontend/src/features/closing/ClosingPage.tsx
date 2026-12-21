import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFieldArray, useForm } from 'react-hook-form';
import { CheckCircle2, Eye, FileDown, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { apiClient } from '../../api/client';
import { Modal } from '../../components/Modals';
import { Pagination } from '../../components/Pagination';
import { useToast } from '../../components/Toast';
import { useDebounce } from '../../hooks/useDebounce';
import { formatInr } from '../../utils/inr';

interface DealProfile {
  name: string;
  gstin: string;
  address: string;
  phone: string;
}

interface DealRow {
  id: string;
  invoiceNumber: string;
  dealDate: string;
  buyerName: string;
  buyerPhone: string;
  buyerPan: string;
  buyerAadhaar: string;
  buyerAddress: string;
  agreedSellingPrice: number;
  discount: number;
  gstRate: number;
  appliedGstAmount: number | null;
  computedGstAmount: number;
  grandTotal: number;
  tokenAmount: number;
  isFinanced: boolean;
  vehicle: {
    id: string;
    carNumber: string;
    make: string;
    model: string;
    variant: string;
    year: number;
  };
  paymentEntries: Array<{ id: string; mode: string; amount: number; reference?: string | null }>;
  bankLoan?: { bankName: string; loanAmount: number; downPayment: number; sanctionStatus?: string; dsaName?: string; loanRefNo?: string } | null;
  ownershipTransfer?: { status: string; rtoOffice: string; rtoApplicationNo: string } | null;
}

interface DealsResponse {
  profile: DealProfile | null;
  deals: DealRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

interface ClosingFormValues {
  vehicleId: string;
  leadId: string;
  dealDate: string;
  buyerName: string;
  buyerPhone: string;
  buyerPan: string;
  buyerAadhaar: string;
  buyerAddress: string;
  agreedSellingPrice: number;
  discount: number;
  // Ephemeral UI-only field; NEVER persisted to DB or printed on invoice
  gstApplicableAmount?: number | '';
  gstRate: number;
  tokenAmount: number;
  isFinanced: boolean;
  paymentEntries: Array<{
    mode: 'Cash' | 'UPI' | 'Netbanking' | 'Bank Transfer' | 'Cheque' | 'Card';
    amount: number;
    reference: string;
  }>;
  bankLoan: {
    bankName: string;
    loanAmount: number;
    downPayment: number;
    sanctionStatus: 'Applied' | 'Sanctioned' | 'Disbursed';
    dsaName: string;
    loanRefNo: string;
  };
  rtoOffice: string;
  rtoApplicationNo: string;
}

export function ClosingPage() {
  const [formOpen, setFormOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<DealRow | null>(null);
  const [detailDeal, setDetailDeal] = useState<DealRow | null>(null);
  const [invoiceDeal, setInvoiceDeal] = useState<DealRow | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [financingFilter, setFinancingFilter] = useState<'all' | 'financed' | 'cash'>('all');
  const [transferFilter, setTransferFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['deals', page, pageSize, debouncedSearch, financingFilter, transferFilter],
    queryFn: async () =>
      (
        await apiClient.get<DealsResponse>('/api/deals', {
          params: {
            page,
            pageSize,
            ...(debouncedSearch ? { search: debouncedSearch } : {}),
            financing: financingFilter,
            transferStatus: transferFilter,
          },
        })
      ).data,
  });

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles-for-closing'],
    queryFn: async () =>
      (
        await apiClient.get<{
          vehicles: Array<{
            id: string;
            carNumber: string;
            make: string;
            model: string;
            stage: string;
            targetSellingPrice?: number;
          }>;
        }>('/api/vehicles?pageSize=100')
      ).data.vehicles.filter((v) => v.stage !== 'sold'),
  });

  const { register, control, handleSubmit, watch, reset } = useForm<ClosingFormValues>({
    defaultValues: {
      dealDate: new Date().toISOString().slice(0, 10),
      agreedSellingPrice: 0,
      discount: 0,
      gstApplicableAmount: '',
      gstRate: 18,
      tokenAmount: 0,
      isFinanced: false,
      paymentEntries: [{ mode: 'UPI', amount: 0, reference: '' }],
      bankLoan: {
        bankName: '',
        loanAmount: 0,
        downPayment: 0,
        sanctionStatus: 'Sanctioned',
        dsaName: '',
        loanRefNo: '',
      },
      rtoOffice: '',
      rtoApplicationNo: '',
    },
  });

  const paymentsArray = useFieldArray({ control, name: 'paymentEntries' });

  const agreedPrice = Number(watch('agreedSellingPrice') || 0);
  const discount = Number(watch('discount') || 0);
  const netSellingExclGst = Math.max(0, agreedPrice - discount);
  const rawGstApplicable = watch('gstApplicableAmount');
  const hasCustomGstBasis =
    rawGstApplicable !== '' && rawGstApplicable !== undefined && Number(rawGstApplicable) > 0;
  const gstBasis = hasCustomGstBasis ? Number(rawGstApplicable) : netSellingExclGst;
  const gstRate = Number(watch('gstRate') || 0);
  const appliedGstAmount = Math.round(((gstBasis * gstRate) / 100) * 100) / 100;
  const cgstAmount = Math.round((appliedGstAmount / 2) * 100) / 100;
  const sgstAmount = Math.round((appliedGstAmount - cgstAmount) * 100) / 100;
  const grandTotal = Math.round((netSellingExclGst + appliedGstAmount) * 100) / 100;

  const tokenAmount = Number(watch('tokenAmount') || 0);
  const isFinanced = watch('isFinanced');
  const loanAmount = isFinanced ? Number(watch('bankLoan.loanAmount') || 0) : 0;
  const entriesSum = (watch('paymentEntries') || []).reduce(
    (acc, e) => acc + Number(e.amount || 0),
    0
  );
  const totalAllocated = Math.round((tokenAmount + entriesSum + loanAmount) * 100) / 100;
  const reconciliationDiff = Math.round((netSellingExclGst - totalAllocated) * 100) / 100;
  const isReconciled = netSellingExclGst > 0 && reconciliationDiff === 0;

  const createMutation = useMutation({
    mutationFn: (vals: ClosingFormValues) => {
      // Strip ephemeral gstApplicableAmount before sending to API
      const payload = {
        vehicleId: vals.vehicleId,
        leadId: vals.leadId || null,
        dealDate: vals.dealDate,
        buyerName: vals.buyerName,
        buyerPhone: vals.buyerPhone,
        buyerPan: vals.buyerPan,
        buyerAadhaar: vals.buyerAadhaar,
        buyerAddress: vals.buyerAddress,
        agreedSellingPrice: Number(vals.agreedSellingPrice),
        discount: Number(vals.discount || 0),
        gstRate: Number(vals.gstRate),
        appliedGstAmount: hasCustomGstBasis ? appliedGstAmount : null,
        tokenAmount: Number(vals.tokenAmount || 0),
        isFinanced: vals.isFinanced,
        paymentEntries: vals.paymentEntries
          .filter((p) => Number(p.amount) > 0)
          .map((p) => ({ ...p, amount: Number(p.amount) })),
        bankLoan: vals.isFinanced
          ? {
              ...vals.bankLoan,
              loanAmount: Number(vals.bankLoan.loanAmount),
              downPayment: Number(vals.bankLoan.downPayment || 0),
            }
          : null,
        ownershipTransfer: {
          status: 'not_started',
          rtoOffice: vals.rtoOffice,
          rtoApplicationNo: vals.rtoApplicationNo,
          submittedDate: vals.dealDate,
          notes: '',
        },
      };
      return editingDeal
        ? apiClient.put(`/api/deals/${editingDeal.id}`, payload)
        : apiClient.post('/api/deals', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deals'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['rto-insurance'] });
      toast.success(
        editingDeal
          ? 'Deal updated successfully'
          : 'Deal closed, invoice generated & RTO RC transfer synced'
      );
      setFormOpen(false);
      setEditingDeal(null);
      reset();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to close deal';
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/deals/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deals'] });
      toast.info('Deal soft-deleted');
    },
  });

  const openEditDeal = (d: DealRow) => {
    setEditingDeal(d);
    reset({
      vehicleId: d.vehicle.id,
      leadId: '',
      dealDate: String(d.dealDate).slice(0, 10),
      buyerName: d.buyerName,
      buyerPhone: d.buyerPhone,
      buyerPan: d.buyerPan,
      buyerAadhaar: d.buyerAadhaar,
      buyerAddress: d.buyerAddress,
      agreedSellingPrice: d.agreedSellingPrice,
      discount: d.discount,
      gstApplicableAmount: '',
      gstRate: d.gstRate,
      tokenAmount: d.tokenAmount,
      isFinanced: d.isFinanced,
      paymentEntries:
        d.paymentEntries.length > 0
          ? d.paymentEntries.map((p) => ({
              mode: p.mode as ClosingFormValues['paymentEntries'][0]['mode'],
              amount: p.amount,
              reference: p.reference ?? '',
            }))
          : [{ mode: 'Cash', amount: 0, reference: '' }],
      bankLoan: {
        bankName: d.bankLoan?.bankName ?? '',
        loanAmount: d.bankLoan?.loanAmount ?? 0,
        downPayment: d.bankLoan?.downPayment ?? 0,
        sanctionStatus:
          (d.bankLoan?.sanctionStatus as 'Applied' | 'Sanctioned' | 'Disbursed') ?? 'Sanctioned',
        dsaName: d.bankLoan?.dsaName ?? '',
        loanRefNo: d.bankLoan?.loanRefNo ?? '',
      },
      rtoOffice: d.ownershipTransfer?.rtoOffice ?? '',
      rtoApplicationNo: d.ownershipTransfer?.rtoApplicationNo ?? '',
    });
    setFormOpen(true);
  };

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.deals ?? []).filter((d) => {
      if (financingFilter === 'financed' && !d.isFinanced) return false;
      if (financingFilter === 'cash' && d.isFinanced) return false;
      if (transferFilter !== 'all' && (d.ownershipTransfer?.status ?? 'not_started') !== transferFilter) {
        return false;
      }
      if (!q) return true;
      return (
        d.invoiceNumber.toLowerCase().includes(q) ||
        d.buyerName.toLowerCase().includes(q) ||
        d.buyerPan.toLowerCase().includes(q) ||
        d.vehicle.carNumber.toLowerCase().includes(q)
      );
    });
  }, [data?.deals, searchQuery, financingFilter, transferFilter]);

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Closed Deals, 18% GST Bills &amp; Ownership Transfers ({filteredDeals.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Final billing with CGST/SGST breakdown, buyer financing details, and RTO transfer tracking
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoice, buyer, PAN, car..."
                className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900"
              />
            </div>

            <select
              value={financingFilter}
              onChange={(e) => setFinancingFilter(e.target.value as 'all' | 'financed' | 'cash')}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Payment Types</option>
              <option value="financed">Bank Loan Financed</option>
              <option value="cash">Cash / Direct</option>
            </select>

            <select
              value={transferFilter}
              onChange={(e) => setTransferFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Transfer Status</option>
              <option value="not_started">Not Started</option>
              <option value="rto_submitted">RTO Submitted</option>
              <option value="in_process">In Process</option>
              <option value="transferred">Transferred to Buyer</option>
            </select>

            <button
              onClick={() => {
                setEditingDeal(null);
                reset();
                setFormOpen(true);
              }}
              className="rounded-md bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Close New Deal
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading closed deals...</div>
        ) : filteredDeals.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No closed deals match your search or filters.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredDeals.map((d) => (
              <div key={d.id} className="p-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between hover:bg-slate-50">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900">{d.invoiceNumber}</span>
                    <span className="text-xs text-slate-500">· {String(d.dealDate).slice(0, 10)}</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                      {d.isFinanced ? `Financed (${d.bankLoan?.bankName || 'Bank'})` : 'Direct / Cash'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                      RTO: {(d.ownershipTransfer?.status ?? 'not_started').replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    {d.vehicle.carNumber} — {d.vehicle.make} {d.vehicle.model} ({d.vehicle.year})
                  </div>
                  <div className="text-xs text-slate-600">
                    Buyer: <span className="font-medium text-slate-800">{d.buyerName}</span> ({d.buyerPhone})
                    {d.buyerPan ? ` · PAN: ${d.buyerPan}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right text-xs">
                    <div className="text-slate-500">
                      Net: {formatInr(d.agreedSellingPrice - d.discount)} + GST {formatInr(d.computedGstAmount)}
                    </div>
                    <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                      {formatInr(d.grandTotal)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setDetailDeal(d)}
                      className="p-2 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                      title="View Deal Details"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => openEditDeal(d)}
                      className="p-2 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                      title="Edit Deal"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setInvoiceDeal(d)}
                      className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium text-slate-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> GST Invoice
                    </button>
                    <button
                      onClick={() => deleteMutation.mutate(d.id)}
                      className="p-2 rounded-md border border-slate-300 bg-white hover:bg-red-50 text-slate-500 hover:text-red-600 cursor-pointer"
                      title="Soft Delete Deal"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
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
      </section>

      {/* Closing Form Modal */}
      <Modal
        title={editingDeal ? `Edit Final Deal — ${editingDeal.invoiceNumber}` : 'Close Vehicle Deal & Generate GST Invoice'}
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingDeal(null);
        }}
      >
        <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <select
              {...register('vehicleId', { required: true })}
              disabled={Boolean(editingDeal)}
              className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 disabled:opacity-60"
            >
              {editingDeal ? (
                <option value={editingDeal.vehicle.id}>
                  {editingDeal.vehicle.carNumber} — {editingDeal.vehicle.make} {editingDeal.vehicle.model}
                </option>
              ) : (
                <>
                  <option value="">Select Active Vehicle...</option>
                  {(vehiclesQuery.data ?? []).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.carNumber} — {v.make} {v.model}
                    </option>
                  ))}
                </>
              )}
            </select>
            <input {...register('dealDate')} type="date" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('buyerName', { required: true })} placeholder="Buyer Full Name" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('buyerPhone', { required: true })} placeholder="Buyer 10-digit Mobile" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('buyerPan')} placeholder="Buyer PAN" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('buyerAadhaar')} placeholder="Buyer Aadhaar" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('buyerAddress')} placeholder="Buyer Address" className="col-span-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
          </div>

          {/* Pricing & Custom GST Rule */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-500 mb-1">Agreed Selling Price (₹)</label>
                <input {...register('agreedSellingPrice', { valueAsNumber: true })} type="number" className="w-full px-2.5 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Discount (₹)</label>
                <input {...register('discount', { valueAsNumber: true })} type="number" className="w-full px-2.5 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">GST Applicable Amount (₹, optional)</label>
                <input {...register('gstApplicableAmount')} type="number" placeholder="Leave blank for standard" className="w-full px-2.5 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">GST Rate (%)</label>
                <input {...register('gstRate', { valueAsNumber: true })} type="number" className="w-full px-2.5 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
              </div>
            </div>

            {hasCustomGstBasis && (
              <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 space-y-1 text-[11px]">
                <div className="font-semibold text-blue-800">Separate GST Preview (Basis NOT stored/printed)</div>
                <div className="flex justify-between"><span>GST Applicable Amount:</span><span>{formatInr(gstBasis)}</span></div>
                <div className="flex justify-between"><span>CGST ({gstRate / 2}%):</span><span>{formatInr(cgstAmount)}</span></div>
                <div className="flex justify-between"><span>SGST ({gstRate / 2}%):</span><span>{formatInr(sgstAmount)}</span></div>
                <div className="flex justify-between"><span>Applied GST Total:</span><span>{formatInr(appliedGstAmount)}</span></div>
                <div className="flex justify-between font-semibold text-slate-900 border-t border-blue-200 pt-1">
                  <span>GST Applicable + GST Amount:</span>
                  <span>{formatInr(gstBasis + appliedGstAmount)}</span>
                </div>
              </div>
            )}

            <div className="flex justify-between font-semibold text-slate-900 pt-1 border-t border-slate-200">
              <span>Invoice Grand Total:</span>
              <span>{formatInr(grandTotal)}</span>
            </div>
          </div>

          {/* Payment Mode Reconciliation (Excl. GST) */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">Payment Reconciliation (Excl. GST: {formatInr(netSellingExclGst)})</span>
              <span className={isReconciled ? 'text-emerald-700 flex items-center gap-1' : 'text-amber-700'}>
                {isReconciled ? <><CheckCircle2 className="w-3.5 h-3.5" /> Reconciled</> : `Diff: ${formatInr(reconciliationDiff)}`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input {...register('tokenAmount', { valueAsNumber: true })} type="number" placeholder="Token Amount (₹)" className="px-2.5 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
              <label className="flex items-center gap-2 text-slate-700 px-2">
                <input type="checkbox" {...register('isFinanced')} /> Financed via Bank Loan
              </label>
            </div>

            {isFinanced && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                <input {...register('bankLoan.bankName')} placeholder="Bank Name" className="px-2 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
                <input {...register('bankLoan.loanAmount', { valueAsNumber: true })} type="number" placeholder="Loan Amount" className="px-2 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
                <input {...register('bankLoan.loanRefNo')} placeholder="Loan Ref No" className="px-2 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Split Payment Entries</span>
                <button
                  type="button"
                  onClick={() => paymentsArray.append({ mode: 'Cash', amount: 0, reference: '' })}
                  className="text-blue-600 hover:underline cursor-pointer"
                >
                  + Add Mode
                </button>
              </div>
              {paymentsArray.fields.map((f, idx) => (
                <div key={f.id} className="grid grid-cols-7 gap-1.5 items-center">
                  <select {...register(`paymentEntries.${idx}.mode`)} className="col-span-2 px-2 py-1.5 rounded bg-white border border-slate-200 text-slate-900">
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Netbanking">Netbanking</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Card">Card</option>
                  </select>
                  <input {...register(`paymentEntries.${idx}.amount`, { valueAsNumber: true })} type="number" placeholder="Amount" className="col-span-2 px-2 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
                  <input {...register(`paymentEntries.${idx}.reference`)} placeholder="Reference" className="col-span-2 px-2 py-1.5 rounded bg-white border border-slate-200 text-slate-900" />
                  <button type="button" onClick={() => paymentsArray.remove(idx)} className="text-red-600 justify-self-center cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input {...register('rtoOffice')} placeholder="Buyer RTO Office (for RC Transfer)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
            <input {...register('rtoApplicationNo')} placeholder="RTO Application No (optional)" className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900" />
          </div>

          <button
            type="submit"
            disabled={!isReconciled || createMutation.isPending}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-sm font-medium text-white cursor-pointer"
          >
            {createMutation.isPending ? 'Closing Deal...' : 'Confirm & Generate GST Invoice'}
          </button>
        </form>
      </Modal>

      {/* Deal Detail Modal */}
      <Modal
        title={detailDeal ? `Deal Dossier — ${detailDeal.invoiceNumber}` : ''}
        open={Boolean(detailDeal)}
        onClose={() => setDetailDeal(null)}
      >
        {detailDeal && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div><span className="text-slate-500">Vehicle:</span> <span className="font-semibold text-slate-900">{detailDeal.vehicle.carNumber} · {detailDeal.vehicle.make} {detailDeal.vehicle.model}</span></div>
              <div><span className="text-slate-500">Deal Date:</span> {String(detailDeal.dealDate).slice(0, 10)}</div>
              <div><span className="text-slate-500">Buyer:</span> {detailDeal.buyerName} ({detailDeal.buyerPhone})</div>
              <div><span className="text-slate-500">PAN / Aadhaar:</span> {detailDeal.buyerPan || '—'} / {detailDeal.buyerAadhaar || '—'}</div>
              <div className="col-span-2"><span className="text-slate-500">Address:</span> {detailDeal.buyerAddress || '—'}</div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-semibold text-slate-900 mb-1">Billing & Payment Reconciliation</div>
              <div className="flex justify-between"><span>Agreed Selling Price:</span><span>{formatInr(detailDeal.agreedSellingPrice)}</span></div>
              <div className="flex justify-between"><span>Discount:</span><span>-{formatInr(detailDeal.discount)}</span></div>
              <div className="flex justify-between"><span>Applied GST ({detailDeal.gstRate}%):</span><span>{formatInr(detailDeal.computedGstAmount)}</span></div>
              <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1"><span>Grand Total:</span><span>{formatInr(detailDeal.grandTotal)}</span></div>
              <div className="pt-2 text-slate-600">Token: {formatInr(detailDeal.tokenAmount)}</div>
              {detailDeal.paymentEntries.map((p) => (
                <div key={p.id} className="flex justify-between text-slate-700">
                  <span>{p.mode} {p.reference ? `(${p.reference})` : ''}</span>
                  <span>{formatInr(p.amount)}</span>
                </div>
              ))}
              {detailDeal.isFinanced && detailDeal.bankLoan && (
                <div className="flex justify-between text-blue-700 font-medium pt-1">
                  <span>Bank Loan ({detailDeal.bankLoan.bankName} · {detailDeal.bankLoan.sanctionStatus || 'Sanctioned'})</span>
                  <span>{formatInr(detailDeal.bankLoan.loanAmount)}</span>
                </div>
              )}
            </div>

            {detailDeal.ownershipTransfer && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-semibold text-slate-900">RTO Ownership Transfer</div>
                <div>Status: {detailDeal.ownershipTransfer.status.replace('_', ' ')}</div>
                <div>RTO Office: {detailDeal.ownershipTransfer.rtoOffice || '—'} · App No: {detailDeal.ownershipTransfer.rtoApplicationNo || '—'}</div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Print-ready GST Invoice Modal */}
      <Modal
        title={invoiceDeal ? `Tax Invoice — ${invoiceDeal.invoiceNumber}` : ''}
        open={Boolean(invoiceDeal)}
        onClose={() => setInvoiceDeal(null)}
      >
        {invoiceDeal && (
          <div className="space-y-4 text-xs">
            <div className="p-5 rounded-xl bg-white text-slate-900 space-y-4 print:p-0">
              <div className="flex justify-between border-b border-slate-300 pb-3">
                <div>
                  <div className="text-base font-bold">{data?.profile?.name || 'MotorLedger Dealership'}</div>
                  <div>GSTIN: {data?.profile?.gstin || '—'}</div>
                  <div>{data?.profile?.address}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-bold text-sm">{invoiceDeal.invoiceNumber}</div>
                  <div>Date: {String(invoiceDeal.dealDate).slice(0, 10)}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="font-semibold text-slate-600">Billed To</div>
                  <div className="font-semibold">{invoiceDeal.buyerName}</div>
                  <div>Phone: {invoiceDeal.buyerPhone}</div>
                  {invoiceDeal.buyerPan && <div>PAN: {invoiceDeal.buyerPan}</div>}
                  <div>{invoiceDeal.buyerAddress}</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-600">Vehicle Details</div>
                  <div className="font-semibold">{invoiceDeal.vehicle.carNumber}</div>
                  <div>{invoiceDeal.vehicle.make} {invoiceDeal.vehicle.model} {invoiceDeal.vehicle.variant}</div>
                  <div>Year: {invoiceDeal.vehicle.year}</div>
                </div>
              </div>

              <table className="w-full border-t border-b border-slate-300 py-2">
                <tbody>
                  <tr>
                    <td className="py-1">Agreed Selling Price</td>
                    <td className="py-1 text-right">{formatInr(invoiceDeal.agreedSellingPrice)}</td>
                  </tr>
                  {invoiceDeal.discount > 0 && (
                    <tr>
                      <td className="py-1">Dealer Discount</td>
                      <td className="py-1 text-right">-{formatInr(invoiceDeal.discount)}</td>
                    </tr>
                  )}
                  <tr>
                    <td className="py-1">CGST ({invoiceDeal.gstRate / 2}%)</td>
                    <td className="py-1 text-right">{formatInr(invoiceDeal.computedGstAmount / 2)}</td>
                  </tr>
                  <tr>
                    <td className="py-1">SGST ({invoiceDeal.gstRate / 2}%)</td>
                    <td className="py-1 text-right">{formatInr(invoiceDeal.computedGstAmount / 2)}</td>
                  </tr>
                  <tr className="font-bold text-sm border-t border-slate-300">
                    <td className="pt-2">Invoice Grand Total</td>
                    <td className="pt-2 text-right">{formatInr(invoiceDeal.grandTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => window.motorledgerElectron?.printPage() ?? window.print()}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print Invoice
              </button>
              {window.motorledgerElectron?.printToPdf && (
                <button
                  onClick={async () => {
                    const saved = await window.motorledgerElectron?.printToPdf(
                      `${invoiceDeal.invoiceNumber}.pdf`
                    );
                    if (saved) toast.success(`Saved PDF to ${saved}`);
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-4 h-4" /> Save PDF
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

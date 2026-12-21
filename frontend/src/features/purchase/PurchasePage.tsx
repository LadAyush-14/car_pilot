import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, Pencil, Plus, Search } from 'lucide-react';
import { StaffRole } from '@motorledger/shared';
import { apiClient } from '../../api/client';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Pagination } from '../../components/Pagination';
import { useDebounce } from '../../hooks/useDebounce';
import { formatInr } from '../../utils/inr';
import { PurchaseFormPage } from './PurchaseFormPage';
import { VehicleDetailModal } from './VehicleDetailModal';

interface VehicleRow {
  id: string;
  carNumber: string;
  make: string;
  model: string;
  variant: string;
  year: number;
  fuelType: string;
  color: string;
  odometerKm: number;
  stage: string;
  purchaseSource: string;
  purchasePrice?: number;
  paidAmount?: number;
  balanceDue?: number;
  photoFile?: { id: string } | null;
  owners: Array<{ id: string; ownerOrder: number; name: string; contact: string }>;
  documents: Array<{ id: string; docType: string; status: string; fileId?: string | null }>;
}

interface VehiclesResponse {
  vehicles: VehicleRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export function PurchasePage({
  userRole = 'Admin',
  openCreateSignal = 0,
}: {
  userRole?: StaffRole;
  openCreateSignal?: number;
}) {
  const isAdmin = userRole === 'Admin';
  const [showForm, setShowForm] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<VehicleRow | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleRow | null>(null);

  useEffect(() => {
    if (openCreateSignal > 0) {
      setEditingVehicle(null);
      setShowForm(true);
    }
  }, [openCreateSignal]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [stageFilter, setStageFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['vehicles', page, pageSize, debouncedSearch, stageFilter, sourceFilter, balanceFilter],
    queryFn: async () =>
      (
        await apiClient.get<VehiclesResponse>('/api/vehicles', {
          params: {
            page,
            pageSize,
            ...(debouncedSearch ? { search: debouncedSearch } : {}),
            ...(stageFilter ? { stage: stageFilter } : {}),
            ...(sourceFilter ? { source: sourceFilter } : {}),
            ...(isAdmin && balanceFilter ? { balance_due: balanceFilter } : {}),
          },
        })
      ).data,
  });

  if (showForm) {
    return (
      <PurchaseFormPage
        userRole={userRole}
        vehicleId={editingVehicle?.id}
        initialData={
          editingVehicle
            ? {
                carNumber: editingVehicle.carNumber,
                make: editingVehicle.make,
                model: editingVehicle.model,
                variant: editingVehicle.variant,
                year: editingVehicle.year,
                fuelType: editingVehicle.fuelType as 'Petrol' | 'Diesel' | 'CNG' | 'Electric' | 'Hybrid',
                color: editingVehicle.color,
                odometerKm: editingVehicle.odometerKm,
                purchaseSource: editingVehicle.purchaseSource as 'direct' | 'agent',
                purchasePrice: editingVehicle.purchasePrice,
                owners: editingVehicle.owners.map((o) => ({
                  ownerOrder: o.ownerOrder,
                  name: o.name,
                  contact: o.contact,
                  pan: '',
                  aadhaar: '',
                  address: '',
                })),
              }
            : undefined
        }
        onBack={() => {
          setShowForm(false);
          setEditingVehicle(null);
        }}
      />
    );
  }

  const columns: ColumnDef<VehicleRow>[] = [
    {
      key: 'carNumber',
      header: 'Reg No.',
      render: (v) => <span className="font-mono font-semibold">{v.carNumber}</span>,
    },
    { key: 'vehicle', header: 'Vehicle', render: (v) => `${v.make} ${v.model} (${v.year})` },
    { key: 'fuel', header: 'Fuel', render: (v) => v.fuelType },
    {
      key: 'owners',
      header: 'Owners',
      render: (v) => `${v.owners.length} Owner(s)`,
    },
    ...(isAdmin
      ? [
          {
            key: 'price',
            header: 'Purchase Price',
            render: (v: VehicleRow) => formatInr(v.purchasePrice),
          },
          {
            key: 'balance',
            header: 'Paid / Balance',
            render: (v: VehicleRow) =>
              `${formatInr(v.paidAmount)} / ${formatInr(v.balanceDue)}`,
          },
        ]
      : []),
    {
      key: 'stage',
      header: 'Stage',
      render: (v) => (
        <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-800 uppercase">
          {v.stage.replace('_', ' ')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (v) => (
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSelectedVehicle(v)}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
            title="View Dossier"
          >
            <Eye className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setEditingVehicle(v);
              setShowForm(true);
            }}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
            title="Edit Vehicle"
          >
            <Pencil className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Vehicle Purchase Sourcing</h3>
          <p className="text-xs text-slate-500">
            Supports unlimited 1st, 2nd, 3rd, 4th+ owners & 6-doc checklist
          </p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Vehicle Purchase
        </button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search car no, make, model, owner..."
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
          <option value="purchased">Purchased</option>
          <option value="refurbishment">Refurbishment</option>
          <option value="sales_ready">Sales-Ready</option>
          <option value="sold">Sold</option>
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
          <option value="direct">Direct</option>
          <option value="agent">Agent</option>
        </select>
        {isAdmin && (
          <select
            value={balanceFilter}
            onChange={(e) => {
              setBalanceFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900"
          >
            <option value="">All Balances</option>
            <option value="due">Balance Due</option>
            <option value="settled">Settled</option>
          </select>
        )}
      </div>

      {isLoading ? (
        <div className="text-sm text-slate-500">Loading inventory...</div>
      ) : (
        <DataTable
          columns={columns}
          data={data?.vehicles ?? []}
          keyExtractor={(v) => v.id}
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

      <VehicleDetailModal
        open={Boolean(selectedVehicle)}
        onClose={() => setSelectedVehicle(null)}
        userRole={userRole}
        vehicle={selectedVehicle}
      />
    </div>
  );
}

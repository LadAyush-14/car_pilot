import { StaffRole } from '@motorledger/shared';
import { apiClient } from '../../api/client';
import { Modal } from '../../components/Modals';
import { formatInr } from '../../utils/inr';

interface VehicleDetailModalProps {
  open: boolean;
  onClose: () => void;
  userRole: StaffRole;
  vehicle: {
    id: string;
    carNumber: string;
    make: string;
    model: string;
    variant?: string;
    year: number;
    fuelType: string;
    color: string;
    odometerKm: number;
    stage: string;
    isHypothecated?: boolean;
    purchasePrice?: number;
    targetSellingPrice?: number;
    paidAmount?: number;
    balanceDue?: number;
    photoFile?: { id: string } | null;
    owners?: Array<{ id: string; ownerOrder: number; name: string; contact: string }>;
    documents?: Array<{ id: string; docType: string; status: string; fileId?: string | null }>;
    refurbishments?: Array<{
      id: string;
      voucherNo: string;
      category: string;
      amount: number;
      description: string;
    }>;
  } | null;
}

export function VehicleDetailModal({
  open,
  onClose,
  userRole,
  vehicle,
}: VehicleDetailModalProps) {
  if (!vehicle) return null;
  const isAdmin = userRole === 'Admin';
  const baseUrl = apiClient.defaults.baseURL || 'http://127.0.0.1:4545';

  return (
    <Modal title={`${vehicle.carNumber} — ${vehicle.make} ${vehicle.model}`} open={open} onClose={onClose}>
      <div className="space-y-4 text-sm">
        {vehicle.photoFile && (
          <img
            src={`${baseUrl}/api/uploads/${vehicle.photoFile.id}`}
            alt={vehicle.carNumber}
            className="w-full h-48 object-cover rounded-xl border border-slate-200"
          />
        )}

        <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
          <div><span className="text-slate-500">Year / Fuel:</span> {vehicle.year} · {vehicle.fuelType}</div>
          <div><span className="text-slate-500">Color / ODO:</span> {vehicle.color} · {vehicle.odometerKm} km</div>
          <div><span className="text-slate-500">Stage:</span> <span className="uppercase font-medium">{vehicle.stage.replace('_', ' ')}</span></div>
          <div><span className="text-slate-500">Hypothecated:</span> {vehicle.isHypothecated ? 'Yes' : 'No'}</div>
          {isAdmin && (
            <>
              <div><span className="text-slate-500">Purchase Price:</span> <span className="font-semibold">{formatInr(vehicle.purchasePrice)}</span></div>
              <div><span className="text-slate-500">Target Selling:</span> <span className="font-semibold">{formatInr(vehicle.targetSellingPrice)}</span></div>
              <div className="col-span-2"><span className="text-slate-500">Paid / Balance:</span> {formatInr(vehicle.paidAmount)} / {formatInr(vehicle.balanceDue)}</div>
            </>
          )}
        </div>

        {(vehicle.owners?.length ?? 0) > 0 && (
          <div>
            <h4 className="text-xs font-semibold text-slate-700 mb-1.5">Ownership History</h4>
            <div className="space-y-1">
              {vehicle.owners!.map((o) => (
                <div key={o.id} className="text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
                  #{o.ownerOrder} · {o.name} ({o.contact})
                </div>
              ))}
            </div>
          </div>
        )}

        {(vehicle.documents?.length ?? 0) > 0 && (
          <div>
            <h4 className="text-xs font-semibold text-slate-700 mb-1.5">Document Checklist</h4>
            <div className="grid grid-cols-2 gap-2">
              {vehicle.documents!.map((d) => (
                <div key={d.id} className="text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 flex justify-between">
                  <span>{d.docType}</span>
                  <span className={d.status === 'received' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                    {d.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {(vehicle.refurbishments?.length ?? 0) > 0 && (
          <div>
            <h4 className="text-xs font-semibold text-slate-700 mb-1.5">Refurbishment Vouchers</h4>
            <div className="space-y-1">
              {vehicle.refurbishments!.map((r) => (
                <div key={r.id} className="text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 flex justify-between">
                  <span>
                    <span className="font-mono font-semibold">{r.voucherNo}</span> · {r.category} ({r.description})
                  </span>
                  <span className="font-mono font-semibold">{formatInr(Number(r.amount))}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

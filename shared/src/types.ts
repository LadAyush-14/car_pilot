export type StaffRole = 'Admin' | 'Employee';
export type StaffAccessScope = 'Full Admin' | 'Employee Entry';
export type StaffAccountStatus = 'Active' | 'Suspended';

export type PurchaseSource = 'direct' | 'agent';
export type DocumentStatus = 'received' | 'pending';
export type PaymentMode = 'Cash' | 'Cheque';
export type DealPaymentMode =
  | 'Cash'
  | 'UPI'
  | 'Netbanking'
  | 'Bank Transfer'
  | 'Cheque'
  | 'Card';

export type VehicleStage = 'purchased' | 'refurbishment' | 'sales_ready' | 'sold';
export type ApprovalStatus = 'not_submitted' | 'pending_approval' | 'approved';
export type FuelType = 'Petrol' | 'Diesel' | 'CNG' | 'Electric' | 'Hybrid';

export type RefurbishmentCategory =
  | 'Colour / Paint'
  | 'Mechanic'
  | 'A/C'
  | 'Accessories'
  | 'Tyres';

export type LeadStage =
  | 'lead_generation'
  | 'follow_up'
  | 'final_visit'
  | 'closed_won'
  | 'dropped';

export type LeadSource =
  | 'Walk-in'
  | 'Referral'
  | 'Call'
  | 'Online Portal'
  | 'WhatsApp';

export type OwnershipTransferStatus =
  | 'not_started'
  | 'rto_submitted'
  | 'in_process'
  | 'transferred';

export type DocumentChecklistKey =
  | 'rcBook'
  | 'insurance'
  | 'puc'
  | 'bankNoc'
  | 'form35'
  | 'rtoSet';

export type ExpenseCategory =
  | 'Showroom Rent'
  | 'Fuel & Towing'
  | 'Detailing Supplies'
  | 'Staff Conveyance'
  | 'RTO & Legal Fee'
  | 'Commission Payout'
  | 'Other Expense';

export type RtoWorkType =
  | 'RC Name Transfer'
  | 'HP Termination (Form 35)'
  | 'NOC Issuance'
  | 'Duplicate RC'
  | 'Re-registration';

export type InsuranceWorkType =
  | 'Policy Renewal'
  | 'Name Transfer'
  | 'New Comprehensive'
  | 'Third-Party Only';

export interface AuthUserDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  accessScope: StaffAccessScope;
  branch: string;
  status: StaffAccountStatus;
  canApproveSalesReady: boolean;
}

export interface HealthStatusDTO {
  status: 'ok' | 'degraded';
  api: 'up';
  database: 'connected' | 'disconnected';
  databaseError?: string;
  timestamp: string;
  uptimeSeconds: number;
}

import type { AuthUserDTO } from '@motorledger/shared';

export type ActiveModule =
  | 'overview'
  | 'purchase'
  | 'refurbishment'
  | 'sales_ready'
  | 'crm'
  | 'closing'
  | 'profit_ledger'
  | 'vouchers'
  | 'agents'
  | 'rto_insurance'
  | 'dealer_admin';

export interface ElectronBridge {
  getApiBaseUrl: () => Promise<string>;
  checkHealth: () => Promise<{
    reachable: boolean;
    databaseConnected: boolean;
    databaseError?: string;
  }>;
  pickFile: (filters?: { name: string; extensions: string[] }[]) => Promise<string | null>;
  pickBackupSavePath: () => Promise<string | null>;
  printPage: () => Promise<void>;
  printToPdf: (defaultFileName?: string) => Promise<string | null>;
}

declare global {
  interface Window {
    motorledgerElectron?: ElectronBridge;
  }
}

export type AuthUser = AuthUserDTO;

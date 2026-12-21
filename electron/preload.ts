import { contextBridge, ipcRenderer } from 'electron';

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

const bridge: ElectronBridge = {
  getApiBaseUrl: () => ipcRenderer.invoke('motorledger:get-api-url'),
  checkHealth: () => ipcRenderer.invoke('motorledger:check-health'),
  pickFile: (filters) => ipcRenderer.invoke('motorledger:pick-file', filters),
  pickBackupSavePath: () => ipcRenderer.invoke('motorledger:pick-backup-path'),
  printPage: () => ipcRenderer.invoke('motorledger:print'),
  printToPdf: (defaultFileName) => ipcRenderer.invoke('motorledger:print-to-pdf', defaultFileName),
};

contextBridge.exposeInMainWorld('motorledgerElectron', bridge);

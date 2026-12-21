import { app } from 'electron';
import dotenv from 'dotenv';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { HealthStatusDTO } from '@motorledger/shared';

export interface ElectronAppConfig {
  isDev: boolean;
  apiHost: string;
  apiPort: number;
  apiBaseUrl: string;
  databaseUrl: string;
  uploadDir: string;
  sessionSecret: string;
  viteDevUrl: string;
  backendEntryPath: string;
  frontendIndexPath: string;
}

export function loadElectronConfig(): ElectronAppConfig {
  const isDev = !app.isPackaged;
  const rootDir = isDev ? path.resolve(__dirname, '../..') : process.resourcesPath;

  const envPath = path.join(rootDir, '.env');
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }

  const userDataDir = app.getPath('userData');
  const defaultUploadDir = path.join(userDataDir, 'uploads');
  if (!fs.existsSync(defaultUploadDir)) {
    fs.mkdirSync(defaultUploadDir, { recursive: true });
  }

  const apiHost = process.env.API_HOST || '127.0.0.1';
  const apiPort = Number(process.env.API_PORT || 4545);

  return {
    isDev,
    apiHost,
    apiPort,
    apiBaseUrl: `http://${apiHost}:${apiPort}`,
    databaseUrl:
      process.env.DATABASE_URL || 'postgresql://postgres:password@localhost:5432/motorledger',
    uploadDir: process.env.UPLOAD_DIR || defaultUploadDir,
    sessionSecret:
      process.env.SESSION_SECRET || 'motorledger-dev-session-secret-change-me-32chars',
    viteDevUrl: process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173',
    backendEntryPath: isDev
      ? path.resolve(__dirname, '../../backend/dist/server.js')
      : path.join(app.getAppPath(), 'backend/dist/server.js'),
    frontendIndexPath: isDev
      ? path.resolve(__dirname, '../../frontend/dist/index.html')
      : path.join(app.getAppPath(), 'frontend/dist/index.html'),
  };
}

export function fetchApiHealth(apiBaseUrl: string): Promise<{
  reachable: boolean;
  health?: HealthStatusDTO;
  error?: string;
}> {
  return new Promise((resolve) => {
    const req = http.get(`${apiBaseUrl}/api/health`, { timeout: 2500 }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body) as HealthStatusDTO;
          resolve({ reachable: true, health: parsed });
        } catch {
          resolve({ reachable: false, error: 'Invalid JSON response from local API' });
        }
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ reachable: false, error: 'Local API health check timed out' });
    });

    req.on('error', (err) => {
      resolve({ reachable: false, error: err.message });
    });
  });
}

export async function waitForApiReady(
  apiBaseUrl: string,
  maxAttempts = 20,
  delayMs = 500
): Promise<{
  apiReady: boolean;
  databaseConnected: boolean;
  databaseError?: string;
}> {
  for (let i = 0; i < maxAttempts; i++) {
    const result = await fetchApiHealth(apiBaseUrl);
    if (result.reachable && result.health) {
      return {
        apiReady: true,
        databaseConnected: result.health.database === 'connected',
        databaseError: result.health.databaseError,
      };
    }
    await new Promise((r) => setTimeout(r, delayMs));
  }

  return {
    apiReady: false,
    databaseConnected: false,
    databaseError: 'Local API server did not respond in time.',
  };
}

import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { ChildProcess, execFile, fork } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  ElectronAppConfig,
  fetchApiHealth,
  loadElectronConfig,
  waitForApiReady,
} from './config';

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;
let appConfig: ElectronAppConfig;
let dailyBackupTimer: NodeJS.Timeout | null = null;

function runAutomaticDailyBackup(config: ElectronAppConfig) {
  const backupDir = path.join(app.getPath('userData'), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filePath = path.join(backupDir, `motorledger-auto-${dateStamp}.sql`);

  if (!fs.existsSync(filePath)) {
    execFile(
      'pg_dump',
      ['--dbname', config.databaseUrl, '--file', filePath, '--clean', '--if-exists'],
      (err) => {
        if (err) {
          console.warn('[Electron] Daily auto-backup skipped/failed:', err.message);
          return;
        }
        // Retain only the last 7 daily copies
        const files = fs
          .readdirSync(backupDir)
          .filter((f) => f.startsWith('motorledger-auto-') && f.endsWith('.sql'))
          .sort()
          .reverse();
        for (const old of files.slice(7)) {
          fs.unlink(path.join(backupDir, old), () => {});
        }
      }
    );
  }
}

function spawnLocalBackend(config: ElectronAppConfig) {
  if (!fs.existsSync(config.backendEntryPath)) {
    console.warn(
      `[Electron] Backend entry not found at ${config.backendEntryPath}. Assuming external dev API.`
    );
    return;
  }

  backendProcess = fork(config.backendEntryPath, [], {
    env: {
      ...process.env,
      NODE_ENV: config.isDev ? 'development' : 'production',
      API_HOST: config.apiHost,
      API_PORT: String(config.apiPort),
      DATABASE_URL: config.databaseUrl,
      UPLOAD_DIR: config.uploadDir,
      SESSION_SECRET: config.sessionSecret,
    },
    stdio: 'pipe',
  });

  backendProcess.stdout?.on('data', (chunk) => {
    console.log(`[API] ${chunk.toString().trim()}`);
  });

  backendProcess.stderr?.on('data', (chunk) => {
    console.error(`[API:ERR] ${chunk.toString().trim()}`);
  });

  backendProcess.on('exit', (code, signal) => {
    console.log(`[Electron] Backend process exited (code=${code}, signal=${signal})`);
    backendProcess = null;
  });
}

function stopLocalBackend() {
  if (backendProcess && !backendProcess.killed) {
    console.log('[Electron] Stopping local API server...');
    backendProcess.kill('SIGTERM');
  }
}

async function createMainWindow() {
  appConfig = loadElectronConfig();

  // In dev mode, concurrently may already be running backend via tsx; only fork if not reachable
  const preCheck = await fetchApiHealth(appConfig.apiBaseUrl);
  if (!preCheck.reachable) {
    spawnLocalBackend(appConfig);
    await waitForApiReady(appConfig.apiBaseUrl, 15, 400);
  }

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: 'MotorLedger Desktop',
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (appConfig.isDev) {
    await mainWindow.loadURL(appConfig.viteDevUrl);
  } else {
    await mainWindow.loadFile(appConfig.frontendIndexPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle('motorledger:get-api-url', () => appConfig.apiBaseUrl);

  ipcMain.handle('motorledger:check-health', async () => {
    const res = await fetchApiHealth(appConfig.apiBaseUrl);
    return {
      reachable: res.reachable,
      databaseConnected: res.health?.database === 'connected',
      databaseError: res.health?.databaseError ?? res.error,
    };
  });

  ipcMain.handle(
    'motorledger:pick-file',
    async (_event, filters?: { name: string; extensions: string[] }[]) => {
      if (!mainWindow) return null;
      const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile'],
        filters: filters ?? [
          { name: 'Documents & Images', extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp'] },
        ],
      });
      return result.canceled ? null : result.filePaths[0] ?? null;
    }
  );

  ipcMain.handle('motorledger:pick-backup-path', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save MotorLedger PostgreSQL Backup',
      defaultPath: `motorledger-backup-${new Date().toISOString().slice(0, 10)}.sql`,
      filters: [{ name: 'SQL Backup', extensions: ['sql'] }],
    });
    return result.canceled ? null : result.filePath ?? null;
  });

  ipcMain.handle('motorledger:print', async () => {
    if (!mainWindow) return;
    mainWindow.webContents.print({ silent: false, printBackground: true });
  });

  ipcMain.handle('motorledger:print-to-pdf', async (_event, defaultFileName?: string) => {
    if (!mainWindow) return null;
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save GST Invoice as PDF',
      defaultPath: defaultFileName || `invoice-${Date.now()}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) return null;
    const pdfBuffer = await mainWindow.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
    });
    fs.writeFileSync(result.filePath, pdfBuffer);
    return result.filePath;
  });
}

app.whenReady().then(async () => {
  registerIpcHandlers();
  await createMainWindow();

  // Run daily automatic local backup and schedule every 24h (retaining last 7 copies)
  runAutomaticDailyBackup(appConfig);
  dailyBackupTimer = setInterval(
    () => runAutomaticDailyBackup(appConfig),
    24 * 60 * 60 * 1000
  );
  dailyBackupTimer.unref();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  if (dailyBackupTimer) clearInterval(dailyBackupTimer);
  stopLocalBackend();
});

app.on('window-all-closed', () => {
  stopLocalBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import http from 'http';
import { HealthStatusDTO } from '@motorledger/shared';
import { checkDatabaseHealth, closeDatabaseConnections } from './config/db';
import { env } from './config/env';
import { ensureUploadDir } from './config/upload';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { adminRouter } from './modules/admin/admin.routes';
import { agentsRouter } from './modules/agents/agents.routes';
import { authRouter } from './modules/auth/auth.routes';
import { crmRouter } from './modules/crm/crm.routes';
import { dashboardRouter } from './modules/dashboard/dashboard.routes';
import { dealsRouter } from './modules/deals/deals.routes';
import { profitLedgerRouter } from './modules/profit-ledger/profitLedger.routes';
import { refurbishmentsRouter } from './modules/refurbishments/refurbishments.routes';
import { rtoInsuranceRouter } from './modules/rto-insurance/rtoInsurance.routes';
import { salesReadyRouter } from './modules/sales-ready/salesReady.routes';
import { uploadsRouter } from './modules/uploads/uploads.routes';
import { vehiclesRouter } from './modules/vehicles/vehicles.routes';
import { vouchersRouter } from './modules/vouchers/vouchers.routes';
import { logger } from './utils/logger';

export function createApp() {
  ensureUploadDir();

  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (Electron file:// or curl health checks)
        if (!origin || origin === 'null' || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));

  // Structured request logging
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      logger.info('HTTP request', {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  });

  // Health endpoint (used by Electron main process on startup)
  app.get('/api/health', async (_req, res) => {
    const db = await checkDatabaseHealth();
    const payload: HealthStatusDTO = {
      status: db.connected ? 'ok' : 'degraded',
      api: 'up',
      database: db.connected ? 'connected' : 'disconnected',
      ...(db.error ? { databaseError: db.error } : {}),
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
    res.status(db.connected ? 200 : 503).json(payload);
  });

  // Feature API routes
  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/vehicles', vehiclesRouter);
  app.use('/api/refurbishments', refurbishmentsRouter);
  app.use('/api/sales-ready', salesReadyRouter);
  app.use('/api/crm', crmRouter);
  app.use('/api/deals', dealsRouter);
  app.use('/api/profit-ledger', profitLedgerRouter);
  app.use('/api/vouchers', vouchersRouter);
  app.use('/api/agents', agentsRouter);
  app.use('/api/rto-insurance', rtoInsuranceRouter);
  app.use('/api/uploads', uploadsRouter);
  app.use('/api/admin', adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

function startServer() {
  const app = createApp();
  const server: http.Server = app.listen(env.API_PORT, env.API_HOST, () => {
    logger.info('MotorLedger local API server started', {
      host: env.API_HOST,
      port: env.API_PORT,
      uploadDir: env.UPLOAD_DIR,
    });
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down local API server', { signal });

    server.close(async () => {
      try {
        await closeDatabaseConnections();
        logger.info('Database connections closed cleanly');
        process.exit(0);
      } catch (err) {
        logger.error('Error closing database connections', {
          error: err instanceof Error ? err.message : String(err),
        });
        process.exit(1);
      }
    });

    setTimeout(() => {
      logger.warn('Forcing server shutdown after timeout');
      process.exit(1);
    }, 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  startServer();
}

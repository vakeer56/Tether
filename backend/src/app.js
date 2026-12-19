import cors from 'cors';
import express from 'express';
import { getDatabaseStatus } from './config/db.js';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import emergencyRequestRoutes from './routes/emergencyRequestRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import lendingAgreementRoutes from './routes/lendingAgreementRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import organizationRoutes from './routes/organizationRoutes.js';
import reservationRoutes from './routes/reservationRoutes.js';
import { getLendingWorkerStatus } from './services/lending/lendingDeadlineWorker.js';
import { getReservationWorkerStatus } from './services/reservationExpirationWorker.js';

export function createApp() {
  const app = express();

  const allowedOrigins = (env.corsOrigin || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (env.nodeEnv !== 'production') {
    for (const devOrigin of [
      'http://localhost:5173',
      'http://localhost:5174',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:5174',
    ]) {
      if (!allowedOrigins.includes(devOrigin)) {
        allowedOrigins.push(devOrigin);
      }
    }
  }

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS origin not allowed: ${origin}`));
      },
      credentials: true,
    })
  );
  app.use(express.json());

  app.get('/health', (_req, res) => {
    const dbStatus = getDatabaseStatus();
    const isConnected = dbStatus === 'connected';
    res.status(isConnected ? 200 : 503).json({
      status: isConnected ? 'ok' : 'unavailable',
      service: 'tether-backend',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/health/readiness', async (_req, res) => {
    const dbStatus = getDatabaseStatus();
    const dbHealthy = dbStatus === 'connected';

    let aiDependency = {
      status: 'unavailable',
      provider: null,
      model: null,
      geminiApiKeyConfigured: false,
      fallbackActive: true,
    };

    try {
      const aiBaseUrl = (process.env.AI_SERVICE_URL || env.aiServiceUrl).replace(/\/+$/, '');
      const aiRes = await fetch(`${aiBaseUrl}/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(2500),
      });
      if (aiRes.ok) {
        const aiJson = await aiRes.json();
        const keyConfigured = Boolean(aiJson.api_key_configured);
        aiDependency = {
          status: keyConfigured ? 'healthy' : 'degraded',
          provider: aiJson.provider || null,
          model: aiJson.model || null,
          geminiApiKeyConfigured: keyConfigured,
          fallbackActive: !keyConfigured,
        };
      }
    } catch {
      aiDependency = {
        status: 'unavailable',
        provider: null,
        model: null,
        geminiApiKeyConfigured: false,
        fallbackActive: true,
      };
    }

    const reservationWorker = getReservationWorkerStatus();
    const lendingDeadlineWorker = getLendingWorkerStatus();

    let overallStatus = 'healthy';
    if (!dbHealthy) {
      overallStatus = 'unavailable';
    } else if (aiDependency.status !== 'healthy') {
      overallStatus = 'degraded';
    }

    res.status(dbHealthy ? 200 : 503).json({
      status: overallStatus,
      service: 'tether-backend',
      dependencies: {
        mongodb: {
          status: dbHealthy ? 'healthy' : 'unavailable',
          state: dbStatus,
        },
        aiService: aiDependency,
        workers: {
          reservationExpiration: reservationWorker,
          lendingDeadline: lendingDeadlineWorker,
        },
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/organizations', organizationRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/emergency-requests', emergencyRequestRoutes);
  app.use('/api/reservations', reservationRoutes);
  app.use('/api/lending-agreements', lendingAgreementRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/dashboard', dashboardRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

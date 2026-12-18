import cors from 'cors';
import express from 'express';
import { getDatabaseStatus } from './config/db.js';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import emergencyRequestRoutes from './routes/emergencyRequestRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import lendingAgreementRoutes from './routes/lendingAgreementRoutes.js';
import organizationRoutes from './routes/organizationRoutes.js';
import reservationRoutes from './routes/reservationRoutes.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'tether-backend',
      database: getDatabaseStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/organizations', organizationRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/emergency-requests', emergencyRequestRoutes);
  app.use('/api/reservations', reservationRoutes);
  app.use('/api/lending-agreements', lendingAgreementRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

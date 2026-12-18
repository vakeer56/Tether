import cors from 'cors';
import express from 'express';
import { getDatabaseStatus } from './config/db.js';
import { env } from './config/env.js';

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

  return app;
}

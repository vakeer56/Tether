import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import {
  startLendingDeadlineWorker,
  stopLendingDeadlineWorker,
} from './services/lending/lendingDeadlineWorker.js';
import {
  startReservationExpirationWorker,
  stopReservationExpirationWorker,
} from './services/reservationExpirationWorker.js';

async function bootstrap() {
  try {
    await connectDatabase();
    startReservationExpirationWorker();
    startLendingDeadlineWorker();
    const app = createApp();

    const server = app.listen(env.port, () => {
      console.log(`Tether backend listening on http://localhost:${env.port}`);
    });

    const shutdown = () => {
      stopReservationExpirationWorker();
      stopLendingDeadlineWorker();
      server.close(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (error) {
    console.error('Failed to start backend server:', error);
    process.exit(1);
  }
}

bootstrap();

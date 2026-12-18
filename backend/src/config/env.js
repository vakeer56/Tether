import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tether',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  aiServiceTimeoutMs: Number(process.env.AI_SERVICE_TIMEOUT_MS || 15000),
  aiServiceMaxRetries: Number(process.env.AI_SERVICE_MAX_RETRIES ?? 1),
  uploadMaxFileSizeBytes: Number(process.env.UPLOAD_MAX_FILE_SIZE_MB || 5) * 1024 * 1024,
  uploadMaxFiles: Number(process.env.UPLOAD_MAX_FILES || 5),
  uploadStorageDir:
    process.env.UPLOAD_STORAGE_DIR || path.resolve(process.cwd(), 'storage', 'emergency-requests'),
  reservationPendingTimeoutMinutes: Number(process.env.RESERVATION_PENDING_TIMEOUT_MINUTES || 15),
  reservationHoldMinutes: Number(process.env.RESERVATION_HOLD_MINUTES || 30),
  reservationCleanupIntervalSeconds: Number(process.env.RESERVATION_CLEANUP_INTERVAL_SECONDS || 60),
  lendingReminderHours: Number(process.env.LENDING_REMINDER_HOURS || 24),
  lendingOverdueCheckIntervalSeconds: Number(
    process.env.LENDING_OVERDUE_CHECK_INTERVAL_SECONDS || 60
  ),
  lendingDispatchWindowHours: Number(process.env.LENDING_DISPATCH_WINDOW_HOURS || 12),
  jwtSecret: process.env.JWT_SECRET || 'tether-dev-jwt-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
};

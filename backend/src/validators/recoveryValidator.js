import { z } from 'zod';
import { BASELINE_SOURCES } from '../models/EmergencyRequest.js';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

export const restoreProductionSchema = z
  .object({
    humanConfirmation: z.literal(true, {
      errorMap: () => ({
        message: 'Explicit humanConfirmation: true is required to record production restoration',
      }),
    }),
    outcome: z.enum(['restored', 'failed_to_restore']).optional().default('restored'),
    restoredAt: z.coerce.date().optional(),
    restorationNotes: z.string().trim().max(1500).optional().default(''),
    failureReason: z.string().trim().max(1000).optional().default(''),
    linkedReservationId: z.string().regex(objectIdRegex, 'Invalid reservation ID').optional(),
    linkedAgreementId: z.string().regex(objectIdRegex, 'Invalid lending agreement ID').optional(),
    baselineRecoveryHours: z.number().min(0).max(8760).nullable().optional(),
    baselineSource: z.enum(BASELINE_SOURCES).nullable().optional(),
    baselineNotes: z.string().trim().max(500).optional().default(''),
  })
  .refine(
    (data) => {
      if (data.outcome === 'failed_to_restore') {
        return Boolean(data.failureReason && data.failureReason.trim().length >= 5);
      }
      return true;
    },
    {
      message: 'failureReason (at least 5 characters) is required when outcome is failed_to_restore',
      path: ['failureReason'],
    }
  )
  .refine(
    (data) => {
      if (data.baselineRecoveryHours !== undefined && data.baselineRecoveryHours !== null) {
        return Boolean(data.baselineSource);
      }
      return true;
    },
    {
      message: 'baselineSource is required when baselineRecoveryHours is provided',
      path: ['baselineSource'],
    }
  );

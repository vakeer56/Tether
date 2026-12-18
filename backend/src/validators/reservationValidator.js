import { z } from 'zod';
import { RESERVATION_STATUSES, RESERVATION_TYPES } from '../models/Reservation.js';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;
const requestIdentifierRegex = /^(?:[a-fA-F0-9]{24}|ER-\d{8}-[A-F0-9]{6})$/i;
const matchIdentifierRegex = /^(?:[a-fA-F0-9]{24}|MR-[A-F0-9]{8})$/i;

export const createReservationSchema = z.object({
  emergencyRequestId: z
    .string()
    .trim()
    .regex(requestIdentifierRegex, 'Invalid emergencyRequestId'),
  matchResultId: z
    .string()
    .trim()
    .regex(matchIdentifierRegex, 'Invalid matchResultId'),
  requestedQuantity: z.coerce.number().int().min(1).max(100000).optional(),
  reservationType: z.enum(RESERVATION_TYPES).optional().default('emergency_hold'),
  engineeringApprovalConfirmed: z.boolean().optional().default(false),
  engineeringApprovalNotes: z.string().trim().max(1000).optional().default(''),
  requesterNotes: z.string().trim().max(1000).optional().default(''),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export const listReservationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  status: z.enum(RESERVATION_STATUSES).optional(),
  emergencyRequestId: z
    .string()
    .trim()
    .regex(requestIdentifierRegex, 'Invalid emergencyRequestId')
    .optional(),
});

export const confirmStockSchema = z
  .object({
    isAvailable: z.boolean(),
    confirmedAvailableQuantity: z.coerce.number().int().min(0).max(100000),
    discrepancyReported: z.boolean().optional().default(false),
    discrepancyNotes: z.string().trim().max(1000).optional().default(''),
    notes: z.string().trim().max(1000).optional().default(''),
  })
  .refine((data) => !(data.discrepancyReported && !data.discrepancyNotes), {
    message: 'discrepancyNotes is required when discrepancyReported is true',
    path: ['discrepancyNotes'],
  });

export const acceptReservationSchema = z.object({
  reservedQuantity: z.coerce.number().int().min(1).max(100000).optional(),
  message: z.string().trim().max(1000).optional().default(''),
});

export const rejectReservationSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason must be at least 3 characters').max(1000),
  message: z.string().trim().max(1000).optional().default(''),
});

export const cancelReservationSchema = z.object({
  reason: z.string().trim().min(2).max(1000).optional().default('Cancelled by requesting organization'),
});

export const suggestAlternativeSchema = z
  .object({
    suggestedInventoryItemId: z
      .string()
      .trim()
      .regex(objectIdRegex, 'Invalid suggestedInventoryItemId')
      .optional(),
    partName: z.string().trim().min(2).max(200).optional(),
    partNumber: z.string().trim().max(100).optional().default(''),
    manufacturer: z.string().trim().max(120).optional().default(''),
    availableQuantity: z.coerce.number().int().min(0).max(100000).optional(),
    unit: z.string().trim().min(1).max(30).optional().default('pcs'),
    price: z.coerce.number().min(0).optional(),
    notes: z.string().trim().max(1000).optional().default(''),
  })
  .refine((data) => Boolean(data.suggestedInventoryItemId || data.partName), {
    message: 'Provide either suggestedInventoryItemId or partName',
    path: ['partName'],
  });

export const fulfillReservationSchema = z.object({
  notes: z.string().trim().max(1000).optional().default(''),
});

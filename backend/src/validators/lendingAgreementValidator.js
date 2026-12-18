import { z } from 'zod';
import { INVENTORY_CATEGORIES, INVENTORY_CONDITIONS } from '../models/InventoryItem.js';
import {
  DISPUTE_REASONS,
  LENDING_AGREEMENT_STATUSES,
  REPLACEMENT_METHODS,
} from '../models/LendingAgreement.js';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;
const reservationIdentifierRegex = /^(?:[a-fA-F0-9]{24}|RES-\d{8}-[A-F0-9]{6})$/i;

const replacementTermsSchema = z.object({
  method: z.enum(REPLACEMENT_METHODS).optional().default('identical_new'),
  allowApprovedEquivalent: z.boolean().optional().default(false),
  requireOriginalPackaging: z.boolean().optional().default(true),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const createLendingAgreementSchema = z.object({
  reservationId: z
    .string()
    .trim()
    .regex(reservationIdentifierRegex, 'Invalid reservationId'),
  quantity: z.coerce.number().int().min(1).max(100000).optional(),
  estimatedReplacementValue: z.coerce.number().min(0).max(100_000_000).optional(),
  currency: z.string().trim().min(3).max(10).optional().default('INR'),
  replacementDeadline: z.coerce
    .date({ invalid_type_error: 'Invalid replacementDeadline date' })
    .refine((d) => d.getTime() > Date.now(), {
      message: 'replacementDeadline must be in the future',
    }),
  isReusableComponent: z.boolean().optional().default(false),
  replacementTerms: replacementTermsSchema.optional().default({}),
  status: z.enum(['draft', 'pending_acceptance']).optional().default('pending_acceptance'),
});

export const reviseLendingAgreementSchema = z
  .object({
    quantity: z.coerce.number().int().min(1).max(100000).optional(),
    estimatedReplacementValue: z.coerce.number().min(0).max(100_000_000).optional(),
    replacementDeadline: z.coerce
      .date({ invalid_type_error: 'Invalid replacementDeadline date' })
      .refine((d) => d.getTime() > Date.now(), {
        message: 'replacementDeadline must be in the future',
      })
      .optional(),
    isReusableComponent: z.boolean().optional(),
    replacementTerms: replacementTermsSchema.partial().optional(),
    submitForAcceptance: z.boolean().optional(),
    revisionNotes: z.string().trim().max(1000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for revision',
  });

export const listLendingAgreementsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  status: z.enum(LENDING_AGREEMENT_STATUSES).optional(),
  overdueOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const listAlertsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  organizationId: z.string().regex(objectIdRegex, 'Invalid organizationId').optional(),
});

export const acceptAgreementSchema = z.object({
  agreementVersion: z.coerce.number().int().min(1).optional(),
  acknowledgementNote: z.string().trim().max(1000).optional().default(''),
  party: z.enum(['lender', 'borrower']).optional(),
});

export const rejectAgreementSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason must be at least 3 characters').max(1000),
});

export const cancelAgreementSchema = z.object({
  reason: z.string().trim().min(2).max(1000).optional().default('Cancelled prior to dispatch'),
});

export const dispatchAgreementSchema = z.object({
  dispatchReference: z.string().trim().max(200).optional().default(''),
  carrierOrCourier: z.string().trim().max(200).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
  operationId: z.string().trim().min(4).max(128).optional(),
});

export const confirmReceiptSchema = z.object({
  receivedQuantity: z.coerce.number().int().min(1).max(100000).optional(),
  condition: z.string().trim().max(100).optional().default('good'),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const replacementCommitmentSchema = z.object({
  method: z.enum(REPLACEMENT_METHODS).optional(),
  isDealerBackedOrder: z.boolean().optional().default(false),
  expectedManufacturer: z.string().trim().max(120).optional(),
  expectedPartNumber: z.string().trim().max(100).optional(),
  requiredSpecifications: z.record(z.any()).optional(),
  requiredQuantity: z.coerce.number().int().min(1).max(100000).optional(),
  expectedDeliveryDate: z.coerce.date().optional(),
  supplierOrDealerReference: z.string().trim().max(200).optional().default(''),
  purchaseReference: z.string().trim().max(200).optional().default(''),
  replacementEvidence: z.string().trim().max(1000).optional().default(''),
  externalProcurementHook: z.record(z.any()).nullable().optional(),
});

export const replacementDispatchSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(100000),
  componentName: z.string().trim().min(2).max(200).optional(),
  manufacturer: z.string().trim().max(120).optional(),
  partNumber: z.string().trim().max(100).optional(),
  category: z.enum(INVENTORY_CATEGORIES).optional(),
  condition: z.enum(INVENTORY_CONDITIONS).optional().default('new'),
  specifications: z.record(z.any()).optional(),
  dispatchReference: z.string().trim().max(200).optional().default(''),
  trackingReference: z.string().trim().max(200).optional().default(''),
  operationId: z.string().trim().min(4).max(128).optional(),
});

export const replacementReceiptSchema = z.object({
  deliveryId: z.string().trim().max(50).optional(),
  receivedQuantity: z.coerce.number().int().min(0).max(100000).optional(),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const verifyReplacementSchema = z
  .object({
    deliveryId: z.string().trim().max(50).optional(),
    decision: z.enum(['accept', 'reject']),
    acceptedQuantity: z.coerce.number().int().min(1).max(100000).optional(),
    explicitAlternativeApproved: z.boolean().optional().default(false),
    targetInventoryItemId: z.string().regex(objectIdRegex, 'Invalid targetInventoryItemId').optional(),
    rejectionReason: z.string().trim().max(1000).optional(),
    damageReported: z.boolean().optional().default(false),
    quantityDiscrepancyReported: z.boolean().optional().default(false),
    notes: z.string().trim().max(1000).optional().default(''),
  })
  .refine((d) => !(d.decision === 'reject' && !d.rejectionReason && !d.notes), {
    message: 'Provide rejectionReason or notes when rejecting a replacement delivery',
    path: ['rejectionReason'],
  });

export const openDisputeSchema = z.object({
  reason: z.enum(DISPUTE_REASONS),
  explanation: z.string().trim().min(5, 'Dispute explanation must be at least 5 characters').max(2000),
});

export const resolveDisputeSchema = z.object({
  disputeId: z.string().trim().max(50).optional(),
  resolutionOutcome: z.enum(['borrower_fault', 'lender_fault', 'mutual_settlement', 'no_fault']),
  resolutionNotes: z.string().trim().min(3, 'Resolution notes must be at least 3 characters').max(2000),
  nextStatus: z.enum(['replacement_pending', 'overdue', 'completed', 'cancelled']).optional(),
});

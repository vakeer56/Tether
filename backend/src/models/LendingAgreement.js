import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { INVENTORY_CATEGORIES, INVENTORY_CONDITIONS } from './InventoryItem.js';

export const LENDING_AGREEMENT_STATUSES = [
  'draft',
  'pending_acceptance',
  'active',
  'dispatched',
  'received',
  'replacement_pending',
  'replacement_dispatched',
  'replacement_received',
  'completed',
  'overdue',
  'disputed',
  'cancelled',
];

export const ACTIVE_LENDING_STATUSES = [
  'draft',
  'pending_acceptance',
  'active',
  'dispatched',
  'received',
  'replacement_pending',
  'replacement_dispatched',
  'replacement_received',
  'overdue',
  'disputed',
];

export const REPLACEMENT_METHODS = [
  'identical_new',
  'approved_equivalent',
  'original_return',
];

export const DISPUTE_REASONS = [
  'replacement_not_received',
  'incorrect_component',
  'incorrect_quantity',
  'damaged_replacement',
  'unauthorized_substitution',
  'missed_deadline',
  'other',
];

export const DISPUTE_STATUSES = ['open', 'under_review', 'resolved'];

export const LENDING_EVENT_TYPES = [
  'AGREEMENT_CREATED',
  'RISK_ASSESSED',
  'SAFETY_ASSESSED',
  'TERMS_REVISED',
  'BORROWER_ACCEPTED',
  'LENDER_ACCEPTED',
  'AGREEMENT_ACTIVATED',
  'AGREEMENT_REJECTED',
  'AGREEMENT_CANCELLED',
  'INVENTORY_DISPATCHED',
  'BORROWER_RECEIPT_CONFIRMED',
  'REPLACEMENT_COMMITMENT_RECORDED',
  'REPLACEMENT_DISPATCHED',
  'REPLACEMENT_RECEIPT_CONFIRMED',
  'REPLACEMENT_VERIFIED',
  'REPLACEMENT_REJECTED',
  'REPLACEMENT_STOCK_CREDITED',
  'DEADLINE_REMINDER_TRIGGERED',
  'OVERDUE_DETECTED',
  'DISPUTE_OPENED',
  'DISPUTE_UPDATED',
  'DISPUTE_RESOLVED',
  'AGREEMENT_COMPLETED',
  'OPERATION_RECONCILED',
];

export function generateAgreementCode(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `LA-${y}${m}${d}-${suffix}`;
}

const partyAcceptanceSchema = new mongoose.Schema(
  {
    accepted: { type: Boolean, default: false },
    acceptedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    acceptedAt: { type: Date, default: null },
    agreementVersion: { type: Number, default: null },
    acceptedTermsSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    acknowledgementNote: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const replacementDeliverySchema = new mongoose.Schema(
  {
    deliveryId: {
      type: String,
      required: true,
      default: () => `RD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    },
    operationId: {
      type: String,
      trim: true,
      default: null,
    },
    quantity: { type: Number, required: true, min: 1 },
    componentName: { type: String, trim: true, required: true },
    manufacturer: { type: String, trim: true, default: '' },
    partNumber: { type: String, trim: true, default: '' },
    category: { type: String, enum: INVENTORY_CATEGORIES, required: true },
    condition: { type: String, enum: INVENTORY_CONDITIONS, default: 'new' },
    specifications: { type: mongoose.Schema.Types.Mixed, default: {} },
    dispatchReference: { type: String, trim: true, default: '' },
    trackingReference: { type: String, trim: true, default: '' },
    dispatchedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    dispatchedAt: { type: Date, default: null },
    receivedQuantity: { type: Number, min: 0, default: null },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    receivedAt: { type: Date, default: null },
    receiptNotes: { type: String, trim: true, default: '' },
    compatibilityEvaluation: { type: mongoose.Schema.Types.Mixed, default: null },
    verificationStatus: {
      type: String,
      enum: ['dispatched', 'received_pending_verification', 'accepted', 'rejected'],
      default: 'dispatched',
    },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    verificationNotes: { type: String, trim: true, default: '' },
    rejectionReason: { type: String, trim: true, default: null },
    damageReported: { type: Boolean, default: false },
    quantityDiscrepancyReported: { type: Boolean, default: false },
    explicitAlternativeApproved: { type: Boolean, default: false },
    creditState: {
      type: String,
      enum: ['none', 'crediting', 'credited'],
      default: 'none',
    },
    creditTransitionAt: { type: Date, default: null },
    creditedInventoryItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryItem',
      default: null,
    },
    creditedQuantity: { type: Number, default: 0, min: 0 },
    creditedAt: { type: Date, default: null },
  },
  { _id: false }
);

const disputeEvidenceSchema = new mongoose.Schema(
  {
    imageId: { type: String, required: true },
    originalName: { type: String, required: true },
    storageKey: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const disputeRecordSchema = new mongoose.Schema(
  {
    disputeId: {
      type: String,
      required: true,
      default: () => `DSP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    },
    reason: { type: String, enum: DISPUTE_REASONS, required: true },
    explanation: { type: String, required: true, trim: true },
    status: { type: String, enum: DISPUTE_STATUSES, default: 'open' },
    openedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    openedByOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    openedAt: { type: Date, default: Date.now },
    evidence: { type: [disputeEvidenceSchema], default: [] },
    resolutionNotes: { type: String, trim: true, default: '' },
    resolutionOutcome: {
      type: String,
      enum: ['borrower_fault', 'lender_fault', 'mutual_settlement', 'no_fault', null],
      default: null,
    },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
  },
  { _id: false }
);

const auditHistoryEntrySchema = new mongoose.Schema(
  {
    eventType: { type: String, enum: LENDING_EVENT_TYPES, required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorType: { type: String, enum: ['user', 'system_worker'], default: 'user' },
    actorOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    previousState: { type: String, default: null },
    newState: { type: String, default: null },
    reason: { type: String, trim: true, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: null },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const lendingAgreementSchema = new mongoose.Schema(
  {
    agreementCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => generateAgreementCode(),
    },
    agreementVersion: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    emergencyRequestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmergencyRequest',
      required: true,
      index: true,
    },
    reservationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Reservation',
      required: true,
    },
    matchResultId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MatchResult',
      required: true,
    },
    inventoryItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryItem',
      required: true,
      index: true,
    },
    lenderOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    borrowerOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    componentName: { type: String, required: true, trim: true },
    manufacturer: { type: String, trim: true, default: '' },
    partNumber: { type: String, trim: true, default: '' },
    category: { type: String, enum: INVENTORY_CATEGORIES, required: true },
    componentSpecifications: { type: mongoose.Schema.Types.Mixed, default: {} },
    isReusableComponent: { type: Boolean, default: false },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'Lending quantity must be at least 1'],
    },
    unit: { type: String, trim: true, default: 'pcs' },
    estimatedReplacementValue: {
      type: Number,
      required: true,
      min: [0, 'Estimated replacement value cannot be negative'],
    },
    currency: { type: String, trim: true, default: 'INR' },
    replacementDeadline: {
      type: Date,
      required: true,
      index: true,
    },
    dispatchDeadline: {
      type: Date,
      default: null,
    },
    replacementTerms: {
      method: {
        type: String,
        enum: REPLACEMENT_METHODS,
        default: 'identical_new',
      },
      allowApprovedEquivalent: { type: Boolean, default: false },
      requireOriginalPackaging: { type: Boolean, default: true },
      notes: { type: String, trim: true, default: '' },
    },
    digitalAcknowledgementNotice: {
      type: String,
      default:
        'Internal digital operational acknowledgement only; not a legally certified electronic signature.',
    },
    borrowerAcceptance: {
      type: partyAcceptanceSchema,
      default: () => ({}),
    },
    lenderAcceptance: {
      type: partyAcceptanceSchema,
      default: () => ({}),
    },
    riskAssessmentSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    inventorySafetySnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    status: {
      type: String,
      enum: LENDING_AGREEMENT_STATUSES,
      default: 'pending_acceptance',
      index: true,
    },
    // Track overdue & dispute cleanly alongside underlying workflow phase
    isOverdue: { type: Boolean, default: false, index: true },
    overdueDetectedAt: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    hasActiveDispute: { type: Boolean, default: false, index: true },
    preDisputeStatus: { type: String, default: null },
    // Atomic inventory operation state machines (for standalone MongoDB safety)
    dispatchState: {
      type: String,
      enum: ['none', 'dispatching', 'dispatched'],
      default: 'none',
      index: true,
    },
    dispatchTransitionAt: { type: Date, default: null },
    dispatchOperationId: { type: String, default: null },
    dispatchInfo: {
      dispatchedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      dispatchedAt: { type: Date, default: null },
      dispatchReference: { type: String, trim: true, default: '' },
      carrierOrCourier: { type: String, trim: true, default: '' },
      notes: { type: String, trim: true, default: '' },
      receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      receivedAt: { type: Date, default: null },
      receivedQuantity: { type: Number, default: null },
      receiptCondition: { type: String, trim: true, default: '' },
      receiptNotes: { type: String, trim: true, default: '' },
    },
    replacementCommitment: {
      commitmentStatus: {
        type: String,
        enum: ['not_recorded', 'committed', 'partially_fulfilled', 'fulfilled'],
        default: 'not_recorded',
      },
      isDealerBackedOrder: { type: Boolean, default: false },
      method: { type: String, enum: [...REPLACEMENT_METHODS, null], default: null },
      expectedManufacturer: { type: String, trim: true, default: '' },
      expectedPartNumber: { type: String, trim: true, default: '' },
      requiredSpecifications: { type: mongoose.Schema.Types.Mixed, default: {} },
      requiredQuantity: { type: Number, default: null },
      expectedDeliveryDate: { type: Date, default: null },
      supplierOrDealerReference: { type: String, trim: true, default: '' },
      purchaseReference: { type: String, trim: true, default: '' },
      replacementEvidence: { type: String, trim: true, default: '' },
      committedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      committedAt: { type: Date, default: null },
      // Hook for future automated replacement procurement (not implemented in Phase 6)
      externalProcurementHook: { type: mongoose.Schema.Types.Mixed, default: null },
    },
    replacementDeliveries: {
      type: [replacementDeliverySchema],
      default: [],
    },
    totalReplacementAcceptedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    disputes: {
      type: [disputeRecordSchema],
      default: [],
    },
    completedAt: { type: Date, default: null },
    completedOnTime: { type: Boolean, default: null },
    delayHours: { type: Number, default: null },
    lenderCausedDelay: { type: Boolean, default: false },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, trim: true, default: null },
    statusHistory: {
      type: [auditHistoryEntrySchema],
      default: [],
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        if (Array.isArray(ret.disputes)) {
          ret.disputes = ret.disputes.map((d) => ({
            ...d,
            evidence: Array.isArray(d.evidence)
              ? d.evidence.map((ev) => ({
                  imageId: ev.imageId,
                  originalName: ev.originalName,
                  mimeType: ev.mimeType,
                  sizeBytes: ev.sizeBytes,
                  uploadedBy: ev.uploadedBy,
                  uploadedAt: ev.uploadedAt,
                }))
              : [],
          }));
        }
        delete ret.__v;
        return ret;
      },
    },
  }
);

lendingAgreementSchema.index({ lenderOrganizationId: 1, status: 1, createdAt: -1 });
lendingAgreementSchema.index({ borrowerOrganizationId: 1, status: 1, createdAt: -1 });
lendingAgreementSchema.index({ emergencyRequestId: 1, createdAt: 1 });
lendingAgreementSchema.index({ status: 1, replacementDeadline: 1 });
lendingAgreementSchema.index({ isOverdue: 1, status: 1 });
lendingAgreementSchema.index(
  { reservationId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ACTIVE_LENDING_STATUSES } },
  }
);

export const LendingAgreement = mongoose.model('LendingAgreement', lendingAgreementSchema);

import crypto from 'node:crypto';
import mongoose from 'mongoose';

export const RESERVATION_STATUSES = [
  'pending',
  'accepted',
  'rejected',
  'cancelled',
  'expired',
  'fulfilled',
];

export const ACTIVE_RESERVATION_STATUSES = ['pending', 'accepted'];

export const INVENTORY_HOLD_STATES = [
  'none',
  'holding',
  'held',
  'agreement_controlled',
  'releasing',
  'released',
  'fulfilling',
  'consumed',
];

export const RESERVATION_TYPES = ['purchase', 'emergency_hold', 'lending_candidate'];

export const RESERVATION_EVENT_TYPES = [
  'RESERVATION_CREATED',
  'STOCK_PHYSICALLY_CONFIRMED',
  'RESERVATION_ACCEPTED',
  'INVENTORY_RESERVED',
  'AGREEMENT_HOLD_TRANSFERRED',
  'RESERVATION_REJECTED',
  'ALTERNATIVE_SUGGESTED',
  'RESERVATION_CANCELLED',
  'RESERVATION_EXPIRED',
  'INVENTORY_RELEASED',
  'RESERVATION_FULFILLED',
  'INVENTORY_DEDUCTED',
  'HOLD_RECONCILED',
];

export function generateReservationCode(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RES-${y}${m}${d}-${suffix}`;
}

const physicalConfirmationSchema = new mongoose.Schema(
  {
    confirmed: { type: Boolean, default: false },
    isAvailable: { type: Boolean, default: null },
    confirmedAvailableQuantity: { type: Number, default: null, min: 0 },
    confirmedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    confirmedAt: { type: Date, default: null },
    discrepancyReported: { type: Boolean, default: false },
    discrepancyNotes: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const alternativeSuggestionSchema = new mongoose.Schema(
  {
    suggestedInventoryItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryItem',
      default: null,
    },
    partName: { type: String, trim: true, required: true },
    partNumber: { type: String, trim: true, default: '' },
    manufacturer: { type: String, trim: true, default: '' },
    availableQuantity: { type: Number, min: 0, default: null },
    unit: { type: String, trim: true, default: 'pcs' },
    price: { type: Number, min: 0, default: null },
    notes: { type: String, trim: true, default: '' },
    suggestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    suggestedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const auditHistoryEntrySchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      enum: RESERVATION_EVENT_TYPES,
      required: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorType: {
      type: String,
      enum: ['user', 'system_worker'],
      default: 'user',
    },
    actorOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    previousStatus: {
      type: String,
      enum: [...RESERVATION_STATUSES, null],
      default: null,
    },
    newStatus: {
      type: String,
      enum: [...RESERVATION_STATUSES, null],
      default: null,
    },
    quantityAffected: {
      type: Number,
      default: null,
    },
    reason: {
      type: String,
      trim: true,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const reservationSchema = new mongoose.Schema(
  {
    reservationCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => generateReservationCode(),
    },
    emergencyRequestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmergencyRequest',
      required: true,
      index: true,
    },
    requestCode: {
      type: String,
      required: true,
      trim: true,
    },
    matchResultId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MatchResult',
      required: true,
      index: true,
    },
    matchCode: {
      type: String,
      required: true,
      trim: true,
    },
    inventoryItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryItem',
      required: true,
      index: true,
    },
    requesterOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    supplierOrganizationId: {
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
    reservationType: {
      type: String,
      enum: RESERVATION_TYPES,
      default: 'emergency_hold',
    },
    componentSnapshot: {
      partName: { type: String, required: true, trim: true },
      partNumber: { type: String, trim: true, default: '' },
      manufacturer: { type: String, trim: true, default: '' },
      category: { type: String, trim: true, default: '' },
      unit: { type: String, trim: true, default: 'pcs' },
      compatibilityClassification: { type: String, required: true },
      engineeringApprovalConfirmed: { type: Boolean, default: false },
      engineeringApprovalNotes: { type: String, trim: true, default: '' },
    },
    requestedQuantity: {
      type: Number,
      required: true,
      min: [1, 'Requested quantity must be at least 1'],
    },
    reservedQuantity: {
      type: Number,
      default: 0,
      min: [0, 'Reserved quantity cannot be negative'],
    },
    status: {
      type: String,
      enum: RESERVATION_STATUSES,
      default: 'pending',
      index: true,
    },
    inventoryHoldState: {
      type: String,
      enum: INVENTORY_HOLD_STATES,
      default: 'none',
      index: true,
    },
    holdTransitionAt: {
      type: Date,
      default: null,
    },
    physicalStockConfirmation: {
      type: physicalConfirmationSchema,
      default: () => ({}),
    },
    supplierResponse: {
      message: { type: String, trim: true, default: '' },
      respondedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      respondedAt: { type: Date, default: null },
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: null,
    },
    alternativeSuggestions: {
      type: [alternativeSuggestionSchema],
      default: [],
    },
    requesterNotes: {
      type: String,
      trim: true,
      default: '',
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: null,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    acceptedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    fulfilledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    fulfilledAt: {
      type: Date,
      default: null,
    },
    expiredAt: {
      type: Date,
      default: null,
    },
    releasedAt: {
      type: Date,
      default: null,
    },
    pendingExpiresAt: {
      type: Date,
      required: true,
    },
    holdExpiresAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: undefined,
    },
    statusHistory: {
      type: [auditHistoryEntrySchema],
      default: [],
    },
    // Phase 6 lending agreement link
    lendingAgreementEligible: {
      type: Boolean,
      default: false,
    },
    linkedLendingAgreementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LendingAgreement',
      default: null,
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
        delete ret.__v;
        return ret;
      },
    },
  }
);

reservationSchema.index({ requesterOrganizationId: 1, status: 1, createdAt: -1 });
reservationSchema.index({ supplierOrganizationId: 1, status: 1, createdAt: -1 });
reservationSchema.index({ emergencyRequestId: 1, createdAt: 1 });
reservationSchema.index({ status: 1, expiresAt: 1 });
reservationSchema.index({ inventoryHoldState: 1, holdTransitionAt: 1 });
reservationSchema.index(
  { requesterOrganizationId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  }
);
reservationSchema.index(
  { requesterOrganizationId: 1, emergencyRequestId: 1, inventoryItemId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ACTIVE_RESERVATION_STATUSES } },
  }
);

export const Reservation = mongoose.model('Reservation', reservationSchema);

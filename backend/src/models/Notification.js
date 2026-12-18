import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = [
  'LENDING_DEADLINE_REMINDER',
  'LENDING_OVERDUE',
  'LENDING_DISPUTE_OPENED',
  'LENDING_DISPUTE_RESOLVED',
  'LENDING_AGREEMENT_ACTIVATED',
  'LENDING_REPLACEMENT_RECEIVED',
  'LENDING_COMPLETED',
];

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    lendingAgreementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LendingAgreement',
      default: null,
      index: true,
    },
    agreementCode: {
      type: String,
      trim: true,
      default: '',
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ['info', 'warning', 'critical'],
      default: 'info',
    },
    dedupeKey: {
      type: String,
      trim: true,
      default: undefined,
    },
    read: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    isDemo: {
      type: Boolean,
      default: false,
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

notificationSchema.index({ organizationId: 1, read: 1, createdAt: -1 });
notificationSchema.index(
  { dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupeKey: { $type: 'string' } },
  }
);

export const Notification = mongoose.model('Notification', notificationSchema);

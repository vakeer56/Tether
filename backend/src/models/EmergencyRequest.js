import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { INVENTORY_CATEGORIES } from './InventoryItem.js';

export const REQUEST_CATEGORIES = INVENTORY_CATEGORIES;

export const URGENCY_LEVELS = ['critical', 'high', 'medium', 'low'];

export const EMERGENCY_REQUEST_STATUSES = [
  'draft',
  'submitted',
  'identifying',
  'needs_clarification',
  'identified',
  'confirmed',
  'cancelled',
];

export const IDENTIFICATION_SOURCES = ['AI_PROVIDER', 'RULE_BASED', 'MANUAL'];

export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_PURPOSES = ['component', 'marking', 'nameplate', 'context'];
export const PRODUCTION_RESTORATION_STATUSES = ['not_restored', 'restored', 'failed_to_restore'];
export const BASELINE_SOURCES = ['user_provided', 'historical_average', 'synthetic_demo_baseline'];

export function generateRequestCode(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ER-${y}${m}${d}-${suffix}`;
}

export function computeDowntimeMetrics(doc, now = new Date()) {
  if (!doc?.breakdownTimestamp) {
    return {
      elapsedDowntimeHours: 0,
      estimatedDowntimeExposure: null,
    };
  }

  const startMs = new Date(doc.breakdownTimestamp).getTime();
  let endRef = now;
  if (doc.productionRestoration?.status === 'restored' && doc.productionRestoration?.restoredAt) {
    endRef = new Date(doc.productionRestoration.restoredAt);
  } else if (doc.status === 'cancelled' && doc.cancelledAt) {
    endRef = new Date(doc.cancelledAt);
  }
  const elapsedMs = Math.max(0, endRef.getTime() - startMs);
  const elapsedHoursRaw = elapsedMs / 3_600_000;
  const elapsedDowntimeHours = Number(elapsedHoursRaw.toFixed(4));

  const hasCost =
    doc.hourlyDowntimeCost !== null &&
    doc.hourlyDowntimeCost !== undefined &&
    Number.isFinite(Number(doc.hourlyDowntimeCost));

  const estimatedDowntimeExposure = hasCost
    ? Number((Number(doc.hourlyDowntimeCost) * elapsedHoursRaw).toFixed(2))
    : null;

  return {
    elapsedDowntimeHours,
    estimatedDowntimeExposure,
  };
}

const imageReferenceSchema = new mongoose.Schema(
  {
    imageId: {
      type: String,
      required: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
    },
    storedFilename: {
      type: String,
      required: true,
    },
    storageKey: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      enum: IMAGE_MIME_TYPES,
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    purpose: {
      type: String,
      enum: IMAGE_PURPOSES,
      default: 'component',
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const clarificationItemSchema = new mongoose.Schema(
  {
    questionId: {
      type: String,
      required: true,
    },
    field: {
      type: String,
      required: true,
    },
    question: {
      type: String,
      required: true,
    },
    reason: {
      type: String,
      default: '',
    },
    priority: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
    },
    status: {
      type: String,
      enum: ['pending', 'answered', 'skipped'],
      default: 'pending',
    },
    answer: {
      type: String,
      default: null,
    },
    answeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    answeredAt: {
      type: Date,
      default: null,
    },
    round: {
      type: Number,
      default: 1,
    },
    askedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    fromStatus: {
      type: String,
      default: null,
    },
    toStatus: {
      type: String,
      enum: EMERGENCY_REQUEST_STATUSES,
      required: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
    note: {
      type: String,
      default: '',
    },
  },
  { _id: false }
);

const emergencyRequestSchema = new mongoose.Schema(
  {
    requestId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => generateRequestCode(),
    },
    requesterOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    machineName: {
      type: String,
      trim: true,
      default: '',
    },
    machineModel: {
      type: String,
      trim: true,
      default: '',
    },
    breakdownDescription: {
      type: String,
      required: true,
      trim: true,
    },
    originalSubmission: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    componentName: {
      type: String,
      trim: true,
      default: null,
    },
    manufacturer: {
      type: String,
      trim: true,
      default: null,
    },
    partNumber: {
      type: String,
      trim: true,
      default: null,
    },
    category: {
      type: String,
      enum: [...REQUEST_CATEGORIES, null],
      default: null,
      index: true,
    },
    specifications: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'Required quantity must be at least 1'],
      default: 1,
    },
    urgency: {
      type: String,
      enum: URGENCY_LEVELS,
      default: 'high',
      index: true,
    },
    maximumDistanceKm: {
      type: Number,
      min: [1, 'Maximum distance must be at least 1 km'],
      max: [500, 'Maximum distance cannot exceed 500 km'],
      default: 50,
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true,
        validate: {
          validator(coords) {
            return (
              Array.isArray(coords) &&
              coords.length === 2 &&
              coords[0] >= -180 &&
              coords[0] <= 180 &&
              coords[1] >= -90 &&
              coords[1] <= 90
            );
          },
          message: 'Location coordinates must be [longitude, latitude]',
        },
      },
    },
    breakdownTimestamp: {
      type: Date,
      required: true,
      default: Date.now,
      validate: {
        validator(val) {
          return val instanceof Date && val.getTime() <= Date.now() + 5000;
        },
        message: 'Breakdown timestamp cannot be in the future',
      },
    },
    hourlyDowntimeCost: {
      type: Number,
      default: null,
      min: [0, 'Hourly downtime cost cannot be negative'],
    },
    images: {
      type: [imageReferenceSchema],
      default: [],
    },
    extractedRequirements: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    userCorrectedRequirements: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    confirmedRequirements: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    confirmedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
    identificationConfidence: {
      type: Number,
      min: 0,
      max: 1,
      default: null,
    },
    identificationSource: {
      type: String,
      enum: [...IDENTIFICATION_SOURCES, null],
      default: null,
    },
    missingInformation: {
      type: [String],
      default: [],
    },
    clarificationQuestions: {
      type: [clarificationItemSchema],
      default: [],
    },
    identificationInProgress: {
      type: Boolean,
      default: false,
    },
    identificationLockAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: EMERGENCY_REQUEST_STATUSES,
      default: 'submitted',
      index: true,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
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
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lastMatchSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    productionRestoration: {
      status: {
        type: String,
        enum: PRODUCTION_RESTORATION_STATUSES,
        default: 'not_restored',
      },
      restoredAt: {
        type: Date,
        default: null,
      },
      confirmedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      confirmedAt: {
        type: Date,
        default: null,
      },
      humanConfirmed: {
        type: Boolean,
        default: false,
      },
      restorationNotes: {
        type: String,
        trim: true,
        default: '',
      },
      actualDowntimeHours: {
        type: Number,
        min: 0,
        default: null,
      },
      linkedReservationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Reservation',
        default: null,
      },
      linkedAgreementId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'LendingAgreement',
        default: null,
      },
      baselineRecoveryHours: {
        type: Number,
        min: 0,
        default: null,
      },
      baselineSource: {
        type: String,
        enum: [...BASELINE_SOURCES, null],
        default: null,
      },
      baselineNotes: {
        type: String,
        trim: true,
        default: '',
      },
      attempts: {
        type: [
          new mongoose.Schema(
            {
              outcome: {
                type: String,
                enum: ['restored', 'failed_to_restore'],
                required: true,
              },
              recordedAt: { type: Date, default: Date.now },
              restoredAt: { type: Date, default: null },
              confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
              linkedReservationId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'Reservation',
                default: null,
              },
              linkedAgreementId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'LendingAgreement',
                default: null,
              },
              notes: { type: String, trim: true, default: '' },
              failureReason: { type: String, trim: true, default: '' },
            },
            { _id: false }
          ),
        ],
        default: [],
      },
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
      virtuals: true,
      transform(doc, ret) {
        const metrics = computeDowntimeMetrics(doc);
        ret.elapsedDowntimeHours = metrics.elapsedDowntimeHours;
        ret.estimatedDowntimeExposure = metrics.estimatedDowntimeExposure;

        if (Array.isArray(ret.images)) {
          ret.images = ret.images.map((img) => ({
            imageId: img.imageId,
            originalName: img.originalName,
            mimeType: img.mimeType,
            sizeBytes: img.sizeBytes,
            purpose: img.purpose,
            uploadedBy: img.uploadedBy,
            uploadedAt: img.uploadedAt,
            url: `/api/emergency-requests/${ret._id}/images/${img.imageId}`,
          }));
        }

        delete ret.identificationInProgress;
        delete ret.identificationLockAt;
        delete ret.lastMatchSnapshot;
        delete ret.__v;
        delete ret.id;
        return ret;
      },
    },
  }
);

emergencyRequestSchema.virtual('elapsedDowntimeHours').get(function () {
  return computeDowntimeMetrics(this).elapsedDowntimeHours;
});

emergencyRequestSchema.virtual('estimatedDowntimeExposure').get(function () {
  return computeDowntimeMetrics(this).estimatedDowntimeExposure;
});

emergencyRequestSchema.index({ requesterOrganizationId: 1, isDeleted: 1, status: 1, createdAt: -1 });
emergencyRequestSchema.index({ requesterOrganizationId: 1, isDeleted: 1, 'productionRestoration.status': 1 });
emergencyRequestSchema.index({ requesterOrganizationId: 1, urgency: 1, createdAt: -1 });
emergencyRequestSchema.index({ requesterOrganizationId: 1, category: 1 });
emergencyRequestSchema.index({ breakdownTimestamp: -1 });
emergencyRequestSchema.index({ location: '2dsphere' });

export const EmergencyRequest = mongoose.model('EmergencyRequest', emergencyRequestSchema);

import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { INVENTORY_CATEGORIES, INVENTORY_CONDITIONS } from './InventoryItem.js';
import { ORGANIZATION_TYPES } from './Organization.js';

export const COMPATIBILITY_CLASSIFICATIONS = [
  'exact',
  'compatible_alternative',
  'unverified_alternative',
  'incompatible',
];

export const MATCH_RECOMMENDATION_CLASSIFICATIONS = [
  'exact',
  'compatible_alternative',
  'unverified_alternative',
];

export const STOCK_CONFIRMATION_STATUSES = [
  'not_requested',
  'pending',
  'confirmed',
  'rejected',
];

export function generateMatchCode() {
  return `MR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

const scoringFactorSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    weight: { type: Number, required: true },
    rawScore: { type: Number, required: true },
    weightedContribution: { type: Number, required: true },
    available: { type: Boolean, required: true },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const matchResultSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => generateMatchCode(),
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
    },
    requesterOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    inventoryItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryItem',
      required: true,
      index: true,
    },
    supplierOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    supplierName: {
      type: String,
      required: true,
      trim: true,
    },
    supplierType: {
      type: String,
      enum: ORGANIZATION_TYPES,
      required: true,
    },
    supplierVerificationStatus: {
      type: String,
      required: true,
    },
    supplierLocation: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number],
        required: true,
      },
    },
    supplierApproximateArea: {
      type: String,
      trim: true,
      default: '',
    },
    partName: {
      type: String,
      required: true,
      trim: true,
    },
    partNumber: {
      type: String,
      trim: true,
      default: '',
    },
    manufacturer: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      enum: INVENTORY_CATEGORIES,
      required: true,
    },
    condition: {
      type: String,
      enum: INVENTORY_CONDITIONS,
      required: true,
    },
    specifications: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    compatibilityClassification: {
      type: String,
      enum: COMPATIBILITY_CLASSIFICATIONS,
      required: true,
      index: true,
    },
    isRecommended: {
      type: Boolean,
      required: true,
      index: true,
    },
    requiresEngineeringApproval: {
      type: Boolean,
      required: true,
    },
    engineeringApprovalNotice: {
      type: String,
      default: '',
    },
    rankingScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    rankingHeuristicNotice: {
      type: String,
      default:
        'Ranking score is a deterministic weighted heuristic, not a statistical probability of mechanical compatibility.',
    },
    scoringFactors: {
      type: [scoringFactorSchema],
      default: [],
    },
    factorCoverage: {
      type: mongoose.Schema.Types.Mixed,
      default: { availableFactors: 0, totalFactors: 6, missingFactors: [] },
    },
    distanceKm: {
      type: Number,
      required: true,
      min: 0,
    },
    distanceType: {
      type: String,
      default: 'straight_line_haversine',
    },
    deliveryEta: {
      type: String,
      default: null,
    },
    deliveryEtaStatus: {
      type: String,
      default: 'unavailable',
    },
    availableQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    requiredQuantity: {
      type: Number,
      required: true,
      min: 1,
    },
    unit: {
      type: String,
      default: 'pcs',
    },
    price: {
      type: Number,
      default: null,
    },
    priceAvailable: {
      type: Boolean,
      default: false,
    },
    stockConfirmationStatus: {
      type: String,
      enum: STOCK_CONFIRMATION_STATUSES,
      default: 'not_requested',
    },
    matchedSpecifications: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    missingSpecifications: {
      type: [String],
      default: [],
    },
    conflictingSpecifications: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    explanation: {
      type: String,
      required: true,
    },
    snapshotVersion: {
      type: Number,
      required: true,
      default: 1,
      index: true,
    },
    isLatest: {
      type: Boolean,
      default: true,
      index: true,
    },
    confirmedRequirementsHash: {
      type: String,
      required: true,
    },
    eligibleInventoryHash: {
      type: String,
      required: true,
    },
    itemFingerprint: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    snapshotSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    generatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    generatedAt: {
      type: Date,
      required: true,
      default: Date.now,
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
        delete ret.confirmedRequirementsHash;
        delete ret.eligibleInventoryHash;
        delete ret.itemFingerprint;
        delete ret.snapshotSummary;
        delete ret.__v;
        return ret;
      },
    },
  }
);

matchResultSchema.index({ emergencyRequestId: 1, isLatest: 1, compatibilityClassification: 1 });
matchResultSchema.index({ emergencyRequestId: 1, isLatest: 1, rankingScore: -1 });
matchResultSchema.index({ emergencyRequestId: 1, isLatest: 1, distanceKm: 1 });

export const MatchResult = mongoose.model('MatchResult', matchResultSchema);

import mongoose from 'mongoose';

export const INVENTORY_CATEGORIES = [
  'Bearing',
  'Motor',
  'Sensor',
  'Belt',
  'Valve',
  'Switch',
  'Other',
];

export const INVENTORY_CONDITIONS = ['new', 'refurbished', 'used_good'];
export const INVENTORY_CRITICALITY_LEVELS = ['critical', 'high', 'standard'];

const inventoryItemSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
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
      index: true,
    },
    manufacturer: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    category: {
      type: String,
      enum: INVENTORY_CATEGORIES,
      required: true,
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    specifications: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    condition: {
      type: String,
      enum: INVENTORY_CONDITIONS,
      default: 'new',
    },
    quantity: {
      type: Number,
      required: true,
      min: [0, 'Quantity cannot be negative'],
    },
    reservedQuantity: {
      type: Number,
      default: 0,
      min: [0, 'Reserved quantity cannot be negative'],
      validate: {
        validator(val) {
          return val <= this.quantity;
        },
        message: 'Reserved quantity cannot exceed total quantity',
      },
    },
    unit: {
      type: String,
      trim: true,
      default: 'pcs',
    },
    price: {
      type: Number,
      min: [0, 'Price cannot be negative'],
      default: 0,
    },
    estimatedValue: {
      type: Number,
      min: [0, 'Estimated value cannot be negative'],
      default: 0,
    },
    availability: {
      type: Boolean,
      default: true,
    },
    minimumSafetyStock: {
      type: Number,
      min: [0, 'Minimum safety stock cannot be negative'],
      default: null,
    },
    enforceSafetyStockHardLimit: {
      type: Boolean,
      default: true,
    },
    criticality: {
      type: String,
      enum: [...INVENTORY_CRITICALITY_LEVELS, null],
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
      virtuals: true,
      transform(_doc, ret) {
        delete ret.__v;
        delete ret.id;
        return ret;
      },
    },
  }
);

inventoryItemSchema.virtual('availableQuantity').get(function () {
  return Math.max(0, (this.quantity || 0) - (this.reservedQuantity || 0));
});

inventoryItemSchema.index({ organizationId: 1, category: 1 });
inventoryItemSchema.index({ organizationId: 1, availability: 1, updatedAt: -1 });
inventoryItemSchema.index({ availability: 1, category: 1 });

export const InventoryItem = mongoose.model('InventoryItem', inventoryItemSchema);

import { z } from 'zod';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_CONDITIONS,
  INVENTORY_CRITICALITY_LEVELS,
} from '../models/InventoryItem.js';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

export const createInventorySchema = z.object({
  organizationId: z.string().regex(objectIdRegex, 'Invalid organization ID').optional(),
  partName: z.string().trim().min(2, 'Part name must be at least 2 characters').max(200),
  partNumber: z.string().trim().max(100).optional().default(''),
  manufacturer: z.string().trim().max(120).optional().default(''),
  category: z.enum(INVENTORY_CATEGORIES),
  description: z.string().trim().max(1000).optional().default(''),
  specifications: z.record(z.any()).optional().default({}),
  condition: z.enum(INVENTORY_CONDITIONS).optional().default('new'),
  quantity: z.number().int().min(0, 'Quantity cannot be negative'),
  unit: z.string().trim().min(1).max(30).optional().default('pcs'),
  price: z.number().min(0, 'Price cannot be negative').optional().default(0),
  estimatedValue: z.number().min(0, 'Estimated value cannot be negative').optional().default(0),
  availability: z.boolean().optional().default(true),
  minimumSafetyStock: z.number().int().min(0).nullable().optional(),
  enforceSafetyStockHardLimit: z.boolean().optional(),
  criticality: z.enum(INVENTORY_CRITICALITY_LEVELS).nullable().optional(),
});

export const updateInventorySchema = z
  .object({
    partName: z.string().trim().min(2).max(200).optional(),
    partNumber: z.string().trim().max(100).optional(),
    manufacturer: z.string().trim().max(120).optional(),
    category: z.enum(INVENTORY_CATEGORIES).optional(),
    description: z.string().trim().max(1000).optional(),
    specifications: z.record(z.any()).optional(),
    condition: z.enum(INVENTORY_CONDITIONS).optional(),
    unit: z.string().trim().min(1).max(30).optional(),
    price: z.number().min(0).optional(),
    estimatedValue: z.number().min(0).optional(),
    availability: z.boolean().optional(),
    minimumSafetyStock: z.number().int().min(0).nullable().optional(),
    enforceSafetyStockHardLimit: z.boolean().optional(),
    criticality: z.enum(INVENTORY_CRITICALITY_LEVELS).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const stockUpdateSchema = z
  .object({
    quantity: z.number().int().min(0, 'Quantity cannot be negative').optional(),
    delta: z.number().int().optional(),
    availability: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.quantity !== undefined ||
      data.delta !== undefined ||
      data.availability !== undefined,
    {
      message: 'Provide quantity, delta, or availability',
    }
  )
  .refine(
    (data) => !(data.quantity !== undefined && data.delta !== undefined),
    {
      message: 'Provide either quantity or delta, not both',
    }
  );

export const listInventoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  search: z.string().trim().max(200).optional(),
  category: z.enum(INVENTORY_CATEGORIES).optional(),
  manufacturer: z.string().trim().max(120).optional(),
  condition: z.enum(INVENTORY_CONDITIONS).optional(),
  availability: z
    .enum(['true', 'false'])
    .transform((val) => val === 'true')
    .optional(),
  organizationId: z.string().regex(objectIdRegex, 'Invalid organization ID').optional(),
});

export const csvConfirmSchema = z.object({
  previewId: z.string().uuid('Invalid previewId'),
});

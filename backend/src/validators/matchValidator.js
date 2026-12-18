import { z } from 'zod';
import { INVENTORY_CONDITIONS } from '../models/InventoryItem.js';
import { MATCH_RECOMMENDATION_CLASSIFICATIONS } from '../models/MatchResult.js';

const weightsSchema = z
  .object({
    technicalCompatibility: z.number().min(0).max(1).optional(),
    geographicProximity: z.number().min(0).max(1).optional(),
    stockAvailability: z.number().min(0).max(1).optional(),
    supplierConfirmation: z.number().min(0).max(1).optional(),
    price: z.number().min(0).max(1).optional(),
    supplierReliability: z.number().min(0).max(1).optional(),
  })
  .optional();

export const generateMatchesSchema = z.object({
  radiusKm: z.coerce.number().min(1, 'radiusKm must be at least 1').max(500).optional(),
  weights: weightsSchema,
});

export const listMatchesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    maxDistanceKm: z.coerce.number().min(1).max(500).optional(),
    radiusKm: z.coerce.number().min(1).max(500).optional(),
    manufacturer: z.string().trim().max(120).optional(),
    condition: z.enum(INVENTORY_CONDITIONS).optional(),
    classification: z.enum(MATCH_RECOMMENDATION_CLASSIFICATIONS).optional(),
    minPrice: z.coerce.number().min(0).optional(),
    maxPrice: z.coerce.number().min(0).optional(),
    sortBy: z
      .enum(['rankingScore', 'distanceKm', 'price', 'availableQuantity'])
      .optional()
      .default('rankingScore'),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  })
  .transform(({ radiusKm, maxDistanceKm, sortBy, sortOrder, ...rest }) => ({
    ...rest,
    maxDistanceKm: maxDistanceKm ?? radiusKm,
    sortBy,
    sortOrder: sortOrder || (sortBy === 'distanceKm' || sortBy === 'price' ? 'asc' : 'desc'),
  }))
  .refine((q) => !(q.minPrice !== undefined && q.maxPrice !== undefined && q.minPrice > q.maxPrice), {
    message: 'minPrice cannot exceed maxPrice',
    path: ['minPrice'],
  });

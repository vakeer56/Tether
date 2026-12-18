import { z } from 'zod';
import { MATCH_RECOMMENDATION_CLASSIFICATIONS } from '../models/MatchResult.js';
import { ORGANIZATION_TYPES } from '../models/Organization.js';

export const listSuppliersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    maxDistanceKm: z.coerce.number().min(1).max(500).optional(),
    radiusKm: z.coerce.number().min(1).max(500).optional(),
    compatibility: z.enum(MATCH_RECOMMENDATION_CLASSIFICATIONS).optional(),
    supplierType: z.enum(ORGANIZATION_TYPES).optional(),
    minAvailableQuantity: z.coerce.number().int().min(0).optional(),
    manufacturer: z.string().trim().max(120).optional(),
    sortBy: z
      .enum(['matchScore', 'distance', 'availableQuantity', 'compatibility'])
      .optional()
      .default('matchScore'),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  })
  .transform(({ radiusKm, maxDistanceKm, sortBy, sortOrder, ...rest }) => ({
    ...rest,
    maxDistanceKm: maxDistanceKm ?? radiusKm,
    sortBy,
    sortOrder: sortOrder || (sortBy === 'distance' ? 'asc' : 'desc'),
  }));

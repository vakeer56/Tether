import { z } from 'zod';
import {
  EMERGENCY_REQUEST_STATUSES,
  IMAGE_PURPOSES,
  REQUEST_CATEGORIES,
  URGENCY_LEVELS,
} from '../models/EmergencyRequest.js';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

function parseJsonIfString(val) {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return val;
  }
}

function emptyStringToNull(val) {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  return val;
}

function emptyStringToUndefined(val) {
  if (typeof val === 'string' && val.trim() === '') return undefined;
  return val;
}

const locationSchema = z.preprocess(
  parseJsonIfString,
  z.object({
    type: z.literal('Point').default('Point'),
    coordinates: z
      .tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
      .describe('[longitude, latitude]'),
  })
);

const specificationsSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === '') return {};
    return parseJsonIfString(val);
  },
  z.record(z.any()).refine((v) => v !== null && !Array.isArray(v), {
    message: 'specifications must be a JSON object',
  })
);

const breakdownTimestampSchema = z
  .preprocess(
    emptyStringToUndefined,
    z.coerce.date({ invalid_type_error: 'Invalid breakdownTimestamp date format' })
  )
  .refine((date) => date.getTime() <= Date.now() + 5000, {
    message: 'breakdownTimestamp cannot be in the future',
  });

const optionalDowntimeCostSchema = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    const num = Number(val);
    return Number.isNaN(num) ? val : num;
  },
  z.number().min(0, 'hourlyDowntimeCost cannot be negative').max(100_000_000).nullable().optional()
);

const imagePurposesSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === '') return undefined;
    if (Array.isArray(val)) return val;
    const parsed = parseJsonIfString(val);
    if (Array.isArray(parsed)) return parsed;
    if (typeof val === 'string') return [val.trim()];
    return val;
  },
  z.array(z.enum(IMAGE_PURPOSES)).max(5).optional()
);

export const createEmergencyRequestSchema = z
  .object({
    requesterOrganizationId: z
      .string()
      .regex(objectIdRegex, 'Invalid requesterOrganizationId')
      .optional(),
    machineName: z.string().trim().max(150).optional().default(''),
    machineModel: z.string().trim().max(150).optional().default(''),
    breakdownDescription: z
      .string()
      .trim()
      .min(10, 'breakdownDescription must be at least 10 characters')
      .max(5000)
      .optional(),
    description: z
      .string()
      .trim()
      .min(10, 'description must be at least 10 characters')
      .max(5000)
      .optional(),
    componentName: z.preprocess(
      emptyStringToNull,
      z.string().trim().min(2).max(200).nullable().optional()
    ),
    manufacturer: z.preprocess(
      emptyStringToNull,
      z.string().trim().max(150).nullable().optional()
    ),
    partNumber: z.preprocess(
      emptyStringToNull,
      z.string().trim().max(150).nullable().optional()
    ),
    category: z.preprocess(
      emptyStringToNull,
      z.enum(REQUEST_CATEGORIES).nullable().optional()
    ),
    specifications: specificationsSchema.optional().default({}),
    quantity: z.preprocess(
      emptyStringToUndefined,
      z.coerce.number().int().min(1, 'quantity must be at least 1').max(100000).optional()
    ),
    urgency: z.enum(URGENCY_LEVELS).optional().default('high'),
    maximumDistanceKm: z.preprocess(
      emptyStringToUndefined,
      z.coerce.number().min(1).max(500).optional().default(50)
    ),
    location: locationSchema.optional(),
    breakdownTimestamp: breakdownTimestampSchema.optional(),
    hourlyDowntimeCost: optionalDowntimeCostSchema,
    status: z.enum(['draft', 'submitted']).optional().default('submitted'),
    imagePurposes: imagePurposesSchema,
  })
  .refine((data) => Boolean(data.breakdownDescription || data.description), {
    message: 'breakdownDescription is required',
    path: ['breakdownDescription'],
  })
  .transform(({ description, breakdownDescription, ...rest }) => ({
    ...rest,
    breakdownDescription: breakdownDescription || description,
  }));

const userCorrectedRequirementsSchema = z.preprocess(
  parseJsonIfString,
  z
    .object({
      componentName: z.preprocess(
        emptyStringToNull,
        z.string().trim().min(2).max(200).nullable().optional()
      ),
      category: z.preprocess(
        emptyStringToNull,
        z.enum(REQUEST_CATEGORIES).nullable().optional()
      ),
      manufacturer: z.preprocess(
        emptyStringToNull,
        z.string().trim().max(150).nullable().optional()
      ),
      partNumber: z.preprocess(
        emptyStringToNull,
        z.string().trim().max(150).nullable().optional()
      ),
      quantity: z.coerce.number().int().min(1).max(100000).optional(),
      specifications: z.record(z.any()).optional(),
      notes: z.string().trim().max(1000).optional(),
    })
    .strict()
);

export const updateEmergencyRequestSchema = z
  .object({
    machineName: z.string().trim().max(150).optional(),
    machineModel: z.string().trim().max(150).optional(),
    breakdownDescription: z.string().trim().min(10).max(5000).optional(),
    componentName: z.preprocess(
      emptyStringToNull,
      z.string().trim().min(2).max(200).nullable().optional()
    ),
    manufacturer: z.preprocess(
      emptyStringToNull,
      z.string().trim().max(150).nullable().optional()
    ),
    partNumber: z.preprocess(
      emptyStringToNull,
      z.string().trim().max(150).nullable().optional()
    ),
    category: z.preprocess(
      emptyStringToNull,
      z.enum(REQUEST_CATEGORIES).nullable().optional()
    ),
    specifications: z.preprocess(parseJsonIfString, z.record(z.any())).optional(),
    quantity: z.coerce.number().int().min(1).max(100000).optional(),
    urgency: z.enum(URGENCY_LEVELS).optional(),
    maximumDistanceKm: z.coerce.number().min(1).max(500).optional(),
    location: locationSchema.optional(),
    breakdownTimestamp: breakdownTimestampSchema.optional(),
    hourlyDowntimeCost: optionalDowntimeCostSchema,
    userCorrectedRequirements: userCorrectedRequirementsSchema.optional(),
    status: z.enum(['draft', 'submitted']).optional(),
    imagePurposes: imagePurposesSchema,
  })
  .strict();

export const listEmergencyRequestsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    search: z.string().trim().max(200).optional(),
    urgency: z.enum(URGENCY_LEVELS).optional(),
    status: z.enum(EMERGENCY_REQUEST_STATUSES).optional(),
    category: z.enum(REQUEST_CATEGORIES).optional(),
    fromDate: z.coerce.date().optional(),
    toDate: z.coerce.date().optional(),
    sortBy: z
      .enum(['createdAt', 'updatedAt', 'breakdownTimestamp', 'urgency', 'hourlyDowntimeCost'])
      .optional()
      .default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
    organizationId: z.string().regex(objectIdRegex, 'Invalid organizationId').optional(),
    includeDeleted: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
  })
  .refine((q) => !(q.fromDate && q.toDate && q.fromDate.getTime() > q.toDate.getTime()), {
    message: 'fromDate cannot be after toDate',
    path: ['fromDate'],
  });

export const identifyEmergencyRequestSchema = z.object({
  imagePurposes: imagePurposesSchema,
});

export const clarifyEmergencyRequestSchema = z.object({
  answers: z.preprocess(
    parseJsonIfString,
    z
      .array(
        z.object({
          questionId: z.string().trim().min(1).max(100).optional(),
          field: z.string().trim().min(1).max(120).optional(),
          answer: z.string().trim().min(1, 'Answer cannot be empty').max(2000),
        })
      )
      .min(1, 'At least one clarification answer is required')
      .max(20)
  ),
  imagePurposes: imagePurposesSchema,
});

export const confirmEmergencyRequestSchema = z.object({
  componentName: z.string().trim().min(2, 'componentName must be at least 2 characters').max(200).optional(),
  category: z.enum(REQUEST_CATEGORIES).optional(),
  manufacturer: z.preprocess(emptyStringToNull, z.string().trim().max(150).nullable().optional()),
  partNumber: z.preprocess(emptyStringToNull, z.string().trim().max(150).nullable().optional()),
  quantity: z.coerce.number().int().min(1, 'quantity must be at least 1').max(100000).optional(),
  specifications: z.record(z.any()).optional(),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const cancelEmergencyRequestSchema = z.object({
  reason: z.string().trim().min(2).max(500).optional().default('Cancelled by organization user'),
});

import { z } from 'zod';
import { ORGANIZATION_TYPES, VERIFICATION_STATUSES } from '../models/Organization.js';

const locationSchema = z.object({
  type: z.literal('Point').default('Point'),
  coordinates: z
    .tuple([
      z.number().min(-180).max(180),
      z.number().min(-90).max(90),
    ])
    .describe('[longitude, latitude]'),
});

const contactSchema = z.object({
  phone: z.string().trim().min(5, 'Phone number is required').max(30),
  email: z.string().trim().email('Invalid contact email').toLowerCase(),
  contactPerson: z.string().trim().max(100).optional().default(''),
});

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, 'Organization name must be at least 2 characters').max(150),
  type: z.enum(ORGANIZATION_TYPES),
  address: z.string().trim().min(5, 'Address must be at least 5 characters').max(300),
  location: locationSchema,
  contact: contactSchema,
});

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    type: z.enum(ORGANIZATION_TYPES).optional(),
    address: z.string().trim().min(5).max(300).optional(),
    location: locationSchema.optional(),
    contact: contactSchema.partial().optional(),
    verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const listOrganizationsQuerySchema = z.object({
  type: z.enum(ORGANIZATION_TYPES).optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
});

import crypto from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_CONDITIONS,
  InventoryItem,
} from '../models/InventoryItem.js';
import { AppError } from '../utils/AppError.js';

const PREVIEW_TTL_MS = 30 * 60 * 1000;
const previewStore = new Map();

const csvRowSchema = z.object({
  partName: z.string().trim().min(2, 'partName must be at least 2 characters').max(200),
  partNumber: z.string().trim().max(100).optional().default(''),
  manufacturer: z.string().trim().max(120).optional().default(''),
  category: z.enum(INVENTORY_CATEGORIES, {
    errorMap: () => ({
      message: `category must be one of: ${INVENTORY_CATEGORIES.join(', ')}`,
    }),
  }),
  description: z.string().trim().max(1000).optional().default(''),
  condition: z.enum(INVENTORY_CONDITIONS).optional().default('new'),
  quantity: z.coerce.number().int().min(0, 'quantity must be a non-negative integer'),
  unit: z.string().trim().min(1).max(30).optional().default('pcs'),
  price: z.coerce.number().min(0, 'price must be >= 0').optional().default(0),
  estimatedValue: z.coerce.number().min(0, 'estimatedValue must be >= 0').optional().default(0),
  availability: z
    .union([z.boolean(), z.string()])
    .optional()
    .default(true)
    .transform((val) => {
      if (typeof val === 'boolean') return val;
      const normalized = val.trim().toLowerCase();
      if (['false', '0', 'no', 'n'].includes(normalized)) return false;
      return true;
    }),
  specifications: z
    .union([z.record(z.any()), z.string()])
    .optional()
    .default({})
    .transform((val, ctx) => {
      if (typeof val === 'object' && val !== null) return val;
      const trimmed = val.trim();
      if (!trimmed) return {};
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'specifications must be a JSON object',
          });
          return z.NEVER;
        }
        return parsed;
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'specifications must be valid JSON',
        });
        return z.NEVER;
      }
    }),
});

function normalizeRowKeys(rawRow) {
  const keyMap = {
    partname: 'partName',
    part_name: 'partName',
    partnumber: 'partNumber',
    part_number: 'partNumber',
    manufacturer: 'manufacturer',
    category: 'category',
    description: 'description',
    condition: 'condition',
    quantity: 'quantity',
    unit: 'unit',
    price: 'price',
    estimatedvalue: 'estimatedValue',
    estimated_value: 'estimatedValue',
    availability: 'availability',
    specifications: 'specifications',
  };

  const normalized = {};
  for (const [key, value] of Object.entries(rawRow)) {
    const mapped = keyMap[key.trim().toLowerCase()] || key.trim();
    normalized[mapped] = value;
  }
  return normalized;
}

function purgeExpiredPreviews() {
  const now = Date.now();
  for (const [id, entry] of previewStore.entries()) {
    if (now - entry.createdAt > PREVIEW_TTL_MS) {
      previewStore.delete(id);
    }
  }
}

export function previewCsvImport(user, fileBuffer, requestedOrgId) {
  purgeExpiredPreviews();

  let organizationId = user.organizationId?.toString();
  if (user.role === 'admin' && requestedOrgId) {
    organizationId = requestedOrgId;
  } else if (requestedOrgId && requestedOrgId !== organizationId) {
    throw new AppError(
      "You are not authorized to import into another organization's inventory",
      403,
      'FORBIDDEN'
    );
  }

  if (!organizationId) {
    throw new AppError('User must belong to an organization to import inventory', 403, 'FORBIDDEN');
  }

  if (!fileBuffer || fileBuffer.length === 0) {
    throw new AppError('CSV file is empty or missing', 400, 'EMPTY_CSV');
  }

  let records;
  try {
    records = parse(fileBuffer.toString('utf-8'), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
  } catch (err) {
    throw new AppError(`Invalid CSV format: ${err.message}`, 400, 'INVALID_CSV');
  }

  if (!records.length) {
    throw new AppError('CSV file contains no data rows', 400, 'EMPTY_CSV');
  }

  const validRows = [];
  const invalidRows = [];

  records.forEach((rawRow, index) => {
    const rowNumber = index + 2; // +1 for header, +1 for 1-based indexing
    const normalized = normalizeRowKeys(rawRow);
    const parsed = csvRowSchema.safeParse(normalized);

    if (parsed.success) {
      validRows.push({
        rowNumber,
        data: parsed.data,
      });
    } else {
      invalidRows.push({
        rowNumber,
        raw: rawRow,
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
  });

  const previewId = crypto.randomUUID();
  previewStore.set(previewId, {
    previewId,
    organizationId,
    validRows,
    invalidRows,
    createdAt: Date.now(),
  });

  return {
    previewId,
    summary: {
      totalRows: records.length,
      validCount: validRows.length,
      invalidCount: invalidRows.length,
    },
    validRows,
    invalidRows,
  };
}

export async function confirmCsvImport(user, previewId) {
  purgeExpiredPreviews();

  const preview = previewStore.get(previewId);
  if (!preview) {
    throw new AppError('CSV import preview not found or expired', 404, 'PREVIEW_NOT_FOUND');
  }

  if (
    user.role !== 'admin' &&
    (!user.organizationId || user.organizationId.toString() !== preview.organizationId)
  ) {
    throw new AppError(
      'You are not authorized to confirm this CSV import',
      403,
      'FORBIDDEN'
    );
  }

  const importedItems = [];
  const errors = [...preview.invalidRows];

  for (const row of preview.validRows) {
    try {
      const created = await InventoryItem.create({
        ...row.data,
        organizationId: preview.organizationId,
        reservedQuantity: 0,
      });
      importedItems.push(created);
    } catch (err) {
      errors.push({
        rowNumber: row.rowNumber,
        raw: row.data,
        errors: [{ field: 'database', message: err.message }],
      });
    }
  }

  previewStore.delete(previewId);

  return {
    importedCount: importedItems.length,
    failedCount: errors.length,
    importedItems,
    errors,
  };
}

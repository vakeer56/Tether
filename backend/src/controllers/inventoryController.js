import { confirmCsvImport, previewCsvImport } from '../services/csvImportService.js';
import {
  createInventoryItem,
  deleteInventoryItem,
  getInventoryItemById,
  listInventoryItems,
  updateInventoryItem,
  updateInventoryStock,
} from '../services/inventoryService.js';
import { AppError } from '../utils/AppError.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function createInventory(req, res) {
  const item = await createInventoryItem(req.user, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Inventory item created successfully',
    data: { item },
  });
}

export async function listInventory(req, res) {
  const result = await listInventoryItems(req.user, req.validatedQuery || req.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Inventory items fetched successfully',
    data: result,
  });
}

export async function getInventory(req, res) {
  const item = await getInventoryItemById(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Inventory item fetched successfully',
    data: { item },
  });
}

export async function updateInventory(req, res) {
  const item = await updateInventoryItem(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Inventory item updated successfully',
    data: { item },
  });
}

export async function patchInventoryStock(req, res) {
  const item = await updateInventoryStock(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Inventory stock updated successfully',
    data: { item },
  });
}

export async function removeInventory(req, res) {
  const result = await deleteInventoryItem(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Inventory item deleted successfully',
    data: result,
  });
}

export async function previewImport(req, res) {
  if (!req.file) {
    throw new AppError('CSV file is required (field name: file)', 400, 'FILE_REQUIRED');
  }

  const result = previewCsvImport(
    req.user,
    req.file.buffer,
    req.body?.organizationId
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: 'CSV import preview generated successfully',
    data: result,
  });
}

export async function confirmImport(req, res) {
  const result = await confirmCsvImport(req.user, req.body.previewId);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'CSV inventory import completed',
    data: result,
  });
}

import { InventoryItem } from '../models/InventoryItem.js';
import { ACTIVE_LENDING_STATUSES, LendingAgreement } from '../models/LendingAgreement.js';
import { Organization } from '../models/Organization.js';
import { ACTIVE_RESERVATION_STATUSES, Reservation } from '../models/Reservation.js';
import { AppError } from '../utils/AppError.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveOrganizationScope(user, requestedOrgId, { required = true } = {}) {
  if (user.role === 'admin') {
    if (requestedOrgId) return requestedOrgId;
    if (user.organizationId) return user.organizationId.toString();
    if (required) {
      throw new AppError(
        'organizationId is required for platform admin when no organization is linked',
        400,
        'ORGANIZATION_REQUIRED'
      );
    }
    return null;
  }

  if (!user.organizationId) {
    throw new AppError('User must belong to an organization', 403, 'FORBIDDEN');
  }

  const userOrgId = user.organizationId.toString();
  if (requestedOrgId && requestedOrgId !== userOrgId) {
    throw new AppError(
      "You are not authorized to access another organization's inventory",
      403,
      'FORBIDDEN'
    );
  }

  return userOrgId;
}

function assertItemOwnership(user, item) {
  if (user.role === 'admin') return;

  if (!user.organizationId || item.organizationId.toString() !== user.organizationId.toString()) {
    throw new AppError(
      "You are not authorized to access or modify another organization's inventory",
      403,
      'FORBIDDEN'
    );
  }
}

export async function createInventoryItem(user, payload) {
  const organizationId = resolveOrganizationScope(user, payload.organizationId, {
    required: true,
  });

  const org = await Organization.findById(organizationId);
  if (!org) {
    throw new AppError('Organization not found', 404, 'ORGANIZATION_NOT_FOUND');
  }

  const item = await InventoryItem.create({
    ...payload,
    organizationId,
    reservedQuantity: 0,
  });

  return item;
}

export async function listInventoryItems(user, query) {
  const organizationId = resolveOrganizationScope(user, query.organizationId, {
    required: false,
  });

  const filter = {};
  if (organizationId) {
    filter.organizationId = organizationId;
  }
  if (query.category) {
    filter.category = query.category;
  }
  if (query.manufacturer) {
    filter.manufacturer = new RegExp(`^${escapeRegex(query.manufacturer)}$`, 'i');
  }
  if (query.condition) {
    filter.condition = query.condition;
  }
  if (query.availability !== undefined) {
    filter.availability = query.availability;
  }
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [
      { partName: regex },
      { partNumber: regex },
      { manufacturer: regex },
      { description: regex },
    ];
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    InventoryItem.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit),
    InventoryItem.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getInventoryItemById(user, itemId) {
  const item = await InventoryItem.findById(itemId);
  if (!item) {
    throw new AppError('Inventory item not found', 404, 'INVENTORY_NOT_FOUND');
  }

  assertItemOwnership(user, item);
  return item;
}

export async function updateInventoryItem(user, itemId, payload) {
  const item = await InventoryItem.findById(itemId);
  if (!item) {
    throw new AppError('Inventory item not found', 404, 'INVENTORY_NOT_FOUND');
  }

  assertItemOwnership(user, item);

  const updatableFields = [
    'partName',
    'partNumber',
    'manufacturer',
    'category',
    'description',
    'specifications',
    'condition',
    'unit',
    'price',
    'estimatedValue',
    'availability',
    'minimumSafetyStock',
    'enforceSafetyStockHardLimit',
    'criticality',
  ];

  for (const field of updatableFields) {
    if (payload[field] !== undefined) {
      item[field] = payload[field];
    }
  }

  await item.save();
  return item;
}

export async function updateInventoryStock(user, itemId, { quantity, delta, availability }) {
  const existing = await InventoryItem.findById(itemId);
  if (!existing) {
    throw new AppError('Inventory item not found', 404, 'INVENTORY_NOT_FOUND');
  }

  assertItemOwnership(user, existing);

  if (quantity !== undefined) {
    const update = { $set: { quantity } };
    if (availability !== undefined) {
      update.$set.availability = availability;
    }

    const updated = await InventoryItem.findOneAndUpdate(
      { _id: itemId, reservedQuantity: { $lte: quantity } },
      update,
      { new: true, runValidators: true }
    );

    if (!updated) {
      throw new AppError(
        'Stock quantity cannot be less than reserved quantity',
        409,
        'STOCK_CONFLICT'
      );
    }

    return updated;
  }

  if (delta !== undefined) {
    const update = { $inc: { quantity: delta } };
    if (availability !== undefined) {
      update.$set = { availability };
    }

    const updated = await InventoryItem.findOneAndUpdate(
      {
        _id: itemId,
        $expr: {
          $and: [
            { $gte: [{ $add: ['$quantity', delta] }, 0] },
            { $gte: [{ $add: ['$quantity', delta] }, '$reservedQuantity'] },
          ],
        },
      },
      update,
      { new: true, runValidators: true }
    );

    if (!updated) {
      throw new AppError(
        'Insufficient stock: resulting quantity cannot be negative or less than reserved quantity',
        409,
        'STOCK_CONFLICT'
      );
    }

    return updated;
  }

  const updated = await InventoryItem.findByIdAndUpdate(
    itemId,
    { $set: { availability } },
    { new: true, runValidators: true }
  );
  return updated;
}

export async function deleteInventoryItem(user, itemId) {
  const item = await InventoryItem.findById(itemId);
  if (!item) {
    throw new AppError('Inventory item not found', 404, 'INVENTORY_NOT_FOUND');
  }

  assertItemOwnership(user, item);

  if (item.reservedQuantity > 0) {
    throw new AppError(
      'Cannot delete inventory item with active reservations',
      409,
      'ACTIVE_RESERVATIONS'
    );
  }

  const [hasActiveReservation, hasActiveAgreement] = await Promise.all([
    Reservation.exists({
      inventoryItemId: item._id,
      status: { $in: ACTIVE_RESERVATION_STATUSES },
    }),
    LendingAgreement.exists({
      inventoryItemId: item._id,
      status: { $in: ACTIVE_LENDING_STATUSES },
    }),
  ]);

  if (hasActiveReservation) {
    throw new AppError(
      'Cannot delete inventory item with active reservations',
      409,
      'ACTIVE_RESERVATIONS'
    );
  }

  if (hasActiveAgreement) {
    throw new AppError(
      'Cannot delete inventory item with active lending agreements',
      409,
      'ACTIVE_LENDING_AGREEMENTS'
    );
  }

  await item.deleteOne();
  return { deletedId: itemId };
}

import { InventoryItem } from '../../models/InventoryItem.js';
import {
  ACTIVE_LENDING_STATUSES,
  LendingAgreement,
} from '../../models/LendingAgreement.js';
import { AppError } from '../../utils/AppError.js';

/**
 * Evaluates lender operational inventory safety for a lending agreement.
 * Critically avoids double-counting units already reserved by the current Phase 5 reservation!
 *
 * Example:
 *   Total stock = 10, Reserved stock = 3 (including 2 for current reservation),
 *   Minimum safety stock = 4:
 *   Available unreserved stock = 10 - 3 = 7.
 *   Projected stock after dispatching current reservation (2) = 10 - 2 = 8 (or unreserved remaining = 7).
 *   Safety margin = unreserved remaining (7) - minimumSafetyStock (4) = +3 -> SAFE.
 */
export async function assessLenderInventorySafety({
  inventoryItemId,
  lendingQuantity,
  alreadyReservedForThisAgreement = 0,
  replacementDeadline = null,
  excludeAgreementId = null,
}) {
  const item = await InventoryItem.findById(inventoryItemId).lean();
  if (!item) {
    throw new AppError('Inventory item not found for safety assessment', 404, 'INVENTORY_NOT_FOUND');
  }

  const totalStock = Number(item.quantity || 0);
  const totalReserved = Number(item.reservedQuantity || 0);
  const availableUnreservedStock = Math.max(0, totalStock - totalReserved);

  // Additional units needed beyond what this reservation already holds
  const effectiveAlreadyReserved = Math.min(
    totalReserved,
    Math.max(0, Number(alreadyReservedForThisAgreement || 0))
  );
  const additionalUnitsNeeded = Math.max(0, lendingQuantity - effectiveAlreadyReserved);

  // Projected physical total after dispatching this agreement's lendingQuantity
  const projectedTotalStockAfterDispatch = Math.max(0, totalStock - lendingQuantity);
  // Projected unreserved stock remaining for lender's own operations (no double-counting!)
  const projectedUnreservedAfterDispatch = Math.max(
    0,
    availableUnreservedStock - additionalUnitsNeeded
  );

  // Count existing active lending obligations on this SKU (excluding current agreement)
  const activeObligationQuery = {
    inventoryItemId: item._id,
    status: { $in: ACTIVE_LENDING_STATUSES },
  };
  if (excludeAgreementId) {
    activeObligationQuery._id = { $ne: excludeAgreementId };
  }
  const activeObligations = await LendingAgreement.find(activeObligationQuery)
    .select('quantity status')
    .lean();
  const activeLendingObligationUnits = activeObligations.reduce(
    (sum, ag) => sum + (ag.quantity || 0),
    0
  );

  const minimumSafetyStock =
    item.minimumSafetyStock !== null && item.minimumSafetyStock !== undefined
      ? Number(item.minimumSafetyStock)
      : null;

  const enforceHardLimit = item.enforceSafetyStockHardLimit !== false;
  const criticality = item.criticality || null;

  let safetyMargin = null;
  let safetyClassification = 'INSUFFICIENT_DATA';
  let blocksActivation = false;
  let explanation = '';
  let recommendedAction = '';

  if (projectedUnreservedAfterDispatch === 0 && additionalUnitsNeeded > availableUnreservedStock) {
    safetyClassification = 'UNSAFE';
    blocksActivation = true;
    explanation = `Insufficient stock: ${availableUnreservedStock} unreserved unit(s) available, cannot cover ${additionalUnitsNeeded} additional unit(s).`;
    recommendedAction = 'Reduce lending quantity or replenish inventory before activating.';
  } else if (minimumSafetyStock === null) {
    safetyClassification = projectedUnreservedAfterDispatch === 0 ? 'CAUTION' : 'INSUFFICIENT_DATA';
    blocksActivation = false;
    explanation =
      projectedUnreservedAfterDispatch === 0
        ? `No minimum safety stock is configured on this SKU, and dispatching ${lendingQuantity} unit(s) will leave 0 unreserved units for internal breakdown protection.`
        : `No minimum safety stock is configured on this SKU. Current stock: ${totalStock}, unreserved available: ${availableUnreservedStock}, projected unreserved after dispatch: ${projectedUnreservedAfterDispatch}.`;
    recommendedAction =
      'Configure minimumSafetyStock on this inventory item and manually confirm internal maintenance buffer before approving.';
  } else {
    safetyMargin = projectedUnreservedAfterDispatch - minimumSafetyStock;

    if (safetyMargin < 0) {
      safetyClassification = 'UNSAFE';
      blocksActivation = enforceHardLimit;
      explanation = `Dispatching ${lendingQuantity} unit(s) leaves ${projectedUnreservedAfterDispatch} unreserved unit(s), which is ${Math.abs(safetyMargin)} unit(s) below the configured minimum safety stock of ${minimumSafetyStock}.`;
      recommendedAction = enforceHardLimit
        ? 'Blocked by configured hard safety stock limit. Reduce lending quantity or adjust safety stock threshold.'
        : 'Unsafe buffer breach: do not approve unless backup supply is immediately available.';
    } else if (safetyMargin === 0 || (criticality === 'critical' && safetyMargin <= 1)) {
      safetyClassification = 'CAUTION';
      blocksActivation = false;
      explanation = `Dispatching ${lendingQuantity} unit(s) leaves ${projectedUnreservedAfterDispatch} unreserved unit(s) against minimum safety stock of ${minimumSafetyStock} (margin: ${safetyMargin}${criticality ? `, criticality: ${criticality}` : ''}).`;
      recommendedAction =
        'Proceed with caution: verify replacement deadline and confirm no upcoming preventive maintenance requires this SKU.';
    } else {
      safetyClassification = 'SAFE';
      blocksActivation = false;
      explanation = `Dispatching ${lendingQuantity} unit(s) leaves ${projectedUnreservedAfterDispatch} unreserved unit(s), maintaining a +${safetyMargin} unit margin above minimum safety stock (${minimumSafetyStock}).`;
      recommendedAction = 'Operational safety buffer is maintained; safe to proceed with lending.';
    }
  }

  return {
    inventoryItemId: item._id,
    currentStock: totalStock,
    reservedStock: totalReserved,
    alreadyReservedForThisAgreement: effectiveAlreadyReserved,
    availableStock: availableUnreservedStock,
    lendingQuantity,
    projectedStockAfterDispatch: projectedTotalStockAfterDispatch,
    projectedUnreservedAfterDispatch,
    minimumSafetyStock,
    enforceSafetyStockHardLimit: enforceHardLimit,
    safetyMargin,
    activeLendingObligationsCount: activeObligations.length,
    activeLendingObligationUnits,
    criticality,
    replacementDeadline: replacementDeadline ? new Date(replacementDeadline) : null,
    consumptionHistoryAvailable: false,
    safetyClassification,
    blocksActivation,
    explanation,
    recommendedAction,
    assessedAt: new Date(),
  };
}

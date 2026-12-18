import { env } from '../config/env.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { MatchResult } from '../models/MatchResult.js';
import { Reservation } from '../models/Reservation.js';

const STALE_TRANSITION_MS = 60 * 1000;

let workerTimer = null;
let workerRunning = false;
let lastRunAt = null;
let lastError = null;

export function getReservationWorkerStatus() {
  return {
    scheduled: Boolean(workerTimer),
    running: workerRunning,
    intervalSeconds: Math.max(5, Number(env.reservationCleanupIntervalSeconds || 60)),
    lastRunAt,
    lastError,
  };
}

/**
 * Atomically releases reserved inventory for an accepted reservation and marks it expired.
 * Safe under concurrent execution (single-document claim `held -> releasing` prevents double release).
 */
async function expireAcceptedReservation(reservationId, now = new Date()) {
  const claimed = await Reservation.findOneAndUpdate(
    {
      _id: reservationId,
      status: 'accepted',
      inventoryHoldState: 'held',
      expiresAt: { $lte: now },
    },
    {
      $set: {
        inventoryHoldState: 'releasing',
        holdTransitionAt: now,
      },
    },
    { new: true }
  );

  if (!claimed) {
    return null;
  }

  const qtyToRelease = claimed.reservedQuantity || 0;

  if (qtyToRelease > 0) {
    const releasedItem = await InventoryItem.findOneAndUpdate(
      {
        _id: claimed.inventoryItemId,
        reservedQuantity: { $gte: qtyToRelease },
      },
      {
        $inc: { reservedQuantity: -qtyToRelease },
      },
      { new: true }
    );

    if (!releasedItem) {
      // Revert releasing claim if inventory record was missing or inconsistent so reconciliation can inspect
      await Reservation.updateOne(
        { _id: claimed._id, inventoryHoldState: 'releasing' },
        { $set: { inventoryHoldState: 'held', holdTransitionAt: null } }
      );
      return null;
    }
  }

  const updated = await Reservation.findOneAndUpdate(
    { _id: claimed._id, inventoryHoldState: 'releasing' },
    {
      $set: {
        status: 'expired',
        inventoryHoldState: 'released',
        holdTransitionAt: null,
        expiredAt: now,
        releasedAt: now,
      },
      $push: {
        statusHistory: {
          $each: [
            {
              eventType: 'INVENTORY_RELEASED',
              actorId: null,
              actorType: 'system_worker',
              previousStatus: 'accepted',
              newStatus: 'accepted',
              quantityAffected: qtyToRelease,
              reason: 'Held stock released upon reservation hold expiration',
              timestamp: now,
            },
            {
              eventType: 'RESERVATION_EXPIRED',
              actorId: null,
              actorType: 'system_worker',
              previousStatus: 'accepted',
              newStatus: 'expired',
              quantityAffected: qtyToRelease,
              reason: 'Accepted reservation hold window expired',
              timestamp: now,
            },
          ],
        },
      },
    },
    { new: true }
  );

  await MatchResult.updateOne(
    { _id: claimed.matchResultId },
    { $set: { stockConfirmationStatus: 'not_requested' } }
  );

  return updated;
}

/**
 * Atomically expires an overdue pending reservation (no inventory held to release).
 */
async function expirePendingReservation(reservationId, now = new Date()) {
  const updated = await Reservation.findOneAndUpdate(
    {
      _id: reservationId,
      status: 'pending',
      inventoryHoldState: 'none',
      expiresAt: { $lte: now },
    },
    {
      $set: {
        status: 'expired',
        expiredAt: now,
      },
      $push: {
        statusHistory: {
          eventType: 'RESERVATION_EXPIRED',
          actorId: null,
          actorType: 'system_worker',
          previousStatus: 'pending',
          newStatus: 'expired',
          quantityAffected: 0,
          reason: 'Pending reservation timed out before supplier acceptance',
          timestamp: now,
        },
      },
    },
    { new: true }
  );

  if (updated) {
    await MatchResult.updateOne(
      { _id: updated.matchResultId },
      { $set: { stockConfirmationStatus: 'not_requested' } }
    );
  }

  return updated;
}

/**
 * Enforces immediate expiry for a single reservation if its deadline has passed.
 */
export async function expireSingleReservationIfDue(reservationId, now = new Date()) {
  const candidate = await Reservation.findOne({
    _id: reservationId,
    status: { $in: ['pending', 'accepted'] },
    inventoryHoldState: { $ne: 'agreement_controlled' },
    expiresAt: { $lte: now },
  })
    .select('_id status')
    .lean();

  if (!candidate) return null;

  if (candidate.status === 'pending') {
    return expirePendingReservation(candidate._id, now);
  }
  return expireAcceptedReservation(candidate._id, now);
}

/**
 * Reconciles any intermediate `holding` / `releasing` / `fulfilling` transition locks
 * left behind if the server crashed mid-operation before restart.
 */
export async function reconcileInterruptedHolds(now = new Date()) {
  const staleCutoff = new Date(now.getTime() - STALE_TRANSITION_MS);

  const stuckHolding = await Reservation.find({
    status: 'pending',
    inventoryHoldState: 'holding',
    holdTransitionAt: { $lte: staleCutoff },
  }).lean();

  let reconciledCount = 0;

  for (const resv of stuckHolding) {
    const claimed = await Reservation.findOneAndUpdate(
      { _id: resv._id, status: 'pending', inventoryHoldState: 'holding' },
      {
        $set: { inventoryHoldState: 'none', holdTransitionAt: null },
        $push: {
          statusHistory: {
            eventType: 'HOLD_RECONCILED',
            actorId: null,
            actorType: 'system_worker',
            previousStatus: 'pending',
            newStatus: 'pending',
            quantityAffected: 0,
            reason: 'Recovered stale pending hold transition lock after worker/server restart',
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (claimed) {
      // Check if an orphaned reservedQuantity increment survived a crash during accept
      const heldAgg = await Reservation.aggregate([
        {
          $match: {
            inventoryItemId: resv.inventoryItemId,
            status: 'accepted',
            inventoryHoldState: { $in: ['held', 'agreement_controlled'] },
          },
        },
        { $group: { _id: null, totalHeld: { $sum: '$reservedQuantity' } } },
      ]);
      const expectedHeld = heldAgg[0]?.totalHeld || 0;
      const item = await InventoryItem.findById(resv.inventoryItemId).lean();
      if (item && item.reservedQuantity > expectedHeld) {
        const excess = item.reservedQuantity - expectedHeld;
        await InventoryItem.findOneAndUpdate(
          { _id: item._id, reservedQuantity: { $gte: excess } },
          { $inc: { reservedQuantity: -excess } }
        );
      }
      reconciledCount += 1;
    }
  }

  // Also recover stale 'releasing' or 'fulfilling' locks left by mid-transition crashes
  const stuckTransitions = await Reservation.find({
    status: 'accepted',
    inventoryHoldState: { $in: ['releasing', 'fulfilling'] },
    holdTransitionAt: { $lte: staleCutoff },
  }).lean();

  for (const resv of stuckTransitions) {
    const recovered = await Reservation.findOneAndUpdate(
      { _id: resv._id, status: 'accepted', inventoryHoldState: resv.inventoryHoldState },
      {
        $set: { inventoryHoldState: 'held', holdTransitionAt: null },
        $push: {
          statusHistory: {
            eventType: 'HOLD_RECONCILED',
            actorId: null,
            actorType: 'system_worker',
            previousStatus: 'accepted',
            newStatus: 'accepted',
            quantityAffected: 0,
            reason: `Recovered stale '${resv.inventoryHoldState}' lock after worker/server restart`,
            timestamp: now,
          },
        },
      },
      { new: true }
    );
    if (recovered) {
      reconciledCount += 1;
    }
  }

  return { reconciledCount };
}

/**
 * Batch cleanup pass: expires all overdue pending and accepted reservations safely.
 */
export async function expireOverdueReservations(now = new Date()) {
  const overdueList = await Reservation.find({
    status: { $in: ['pending', 'accepted'] },
    inventoryHoldState: { $ne: 'agreement_controlled' },
    expiresAt: { $lte: now },
  })
    .select('_id status')
    .lean();

  let expiredPendingCount = 0;
  let expiredAcceptedCount = 0;

  for (const entry of overdueList) {
    if (entry.status === 'pending') {
      const res = await expirePendingReservation(entry._id, now);
      if (res) expiredPendingCount += 1;
    } else if (entry.status === 'accepted') {
      const res = await expireAcceptedReservation(entry._id, now);
      if (res) expiredAcceptedCount += 1;
    }
  }

  return {
    expiredPendingCount,
    expiredAcceptedCount,
    totalExpired: expiredPendingCount + expiredAcceptedCount,
  };
}

/**
 * Startup recovery pass: reconciles interrupted holds and expires all overdue reservations.
 */
export async function recoverExpiredReservations(now = new Date()) {
  const reconciled = await reconcileInterruptedHolds(now);
  const expired = await expireOverdueReservations(now);
  return {
    ...reconciled,
    ...expired,
  };
}

export function startReservationExpirationWorker() {
  if (workerTimer) return workerTimer;

  const intervalMs = Math.max(5, Number(env.reservationCleanupIntervalSeconds || 60)) * 1000;

  const runTick = async () => {
    if (workerRunning) return;
    workerRunning = true;
    try {
      await recoverExpiredReservations(new Date());
      lastRunAt = new Date().toISOString();
      lastError = null;
    } catch (err) {
      lastError = err?.message || String(err);
      console.error('Reservation expiration worker error:', err?.message || err);
    } finally {
      workerRunning = false;
    }
  };

  // Run immediate startup recovery without blocking HTTP server bind
  void runTick();

  workerTimer = setInterval(() => {
    void runTick();
  }, intervalMs);

  // Do not prevent graceful process exit / test runner completion
  workerTimer.unref?.();
  return workerTimer;
}

export function stopReservationExpirationWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

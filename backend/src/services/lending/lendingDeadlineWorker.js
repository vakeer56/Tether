import { env } from '../../config/env.js';
import { InventoryItem } from '../../models/InventoryItem.js';
import { LendingAgreement } from '../../models/LendingAgreement.js';
import { Notification } from '../../models/Notification.js';
import { Reservation } from '../../models/Reservation.js';

const STALE_OP_MS = 60 * 1000;
const MONITORABLE_REPLACEMENT_STATUSES = [
  'dispatched',
  'received',
  'replacement_pending',
  'replacement_dispatched',
  'replacement_received',
];

let deadlineWorkerTimer = null;
let deadlineWorkerRunning = false;
let lastRunAt = null;
let lastError = null;

export function getLendingWorkerStatus() {
  return {
    scheduled: Boolean(deadlineWorkerTimer),
    running: deadlineWorkerRunning,
    intervalSeconds: Math.max(5, Number(env.lendingOverdueCheckIntervalSeconds || 60)),
    lastRunAt,
    lastError,
  };
}

async function persistAlertIdempotent(payload) {
  try {
    await Notification.create(payload);
    return true;
  } catch (err) {
    if (err?.code === 11000) return false;
    console.warn('Lending alert persistence warning:', err?.message);
    return false;
  }
}

/**
 * Reconciles interrupted dispatch or replacement credit locks left by a process crash.
 */
export async function reconcileInterruptedLendingOperations(now = new Date()) {
  const staleCutoff = new Date(now.getTime() - STALE_OP_MS);
  let reconciledCount = 0;

  // 1. Reconcile stuck 'dispatching' locks
  const stuckDispatch = await LendingAgreement.find({
    status: 'active',
    dispatchState: 'dispatching',
    dispatchTransitionAt: { $lte: staleCutoff },
  }).lean();

  for (const ag of stuckDispatch) {
    const recovered = await LendingAgreement.findOneAndUpdate(
      { _id: ag._id, status: 'active', dispatchState: 'dispatching' },
      {
        $set: { dispatchState: 'none', dispatchTransitionAt: null, dispatchOperationId: null },
        $push: {
          statusHistory: {
            eventType: 'OPERATION_RECONCILED',
            actorId: null,
            actorType: 'system_worker',
            previousState: 'active',
            newState: 'active',
            reason: 'Recovered interrupted lending dispatch lock after server restart',
            timestamp: now,
          },
        },
      },
      { new: true }
    );
    if (recovered) reconciledCount += 1;
  }

  // 2. Reconcile stuck replacement 'crediting' locks
  const stuckCredits = await LendingAgreement.find({
    replacementDeliveries: {
      $elemMatch: {
        creditState: 'crediting',
        creditTransitionAt: { $lte: staleCutoff },
      },
    },
  }).lean();

  for (const ag of stuckCredits) {
    for (const del of ag.replacementDeliveries || []) {
      if (
        del.creditState === 'crediting' &&
        del.creditTransitionAt &&
        new Date(del.creditTransitionAt) <= staleCutoff
      ) {
        const recovered = await LendingAgreement.findOneAndUpdate(
          {
            _id: ag._id,
            replacementDeliveries: {
              $elemMatch: { deliveryId: del.deliveryId, creditState: 'crediting' },
            },
          },
          {
            $set: {
              'replacementDeliveries.$.creditState': 'none',
              'replacementDeliveries.$.creditTransitionAt': null,
            },
            $push: {
              statusHistory: {
                eventType: 'OPERATION_RECONCILED',
                actorId: null,
                actorType: 'system_worker',
                previousState: ag.status,
                newState: ag.status,
                reason: `Recovered interrupted replacement credit lock for delivery ${del.deliveryId}`,
                timestamp: now,
              },
            },
          },
          { new: true }
        );
        if (recovered) reconciledCount += 1;
      }
    }
  }

  return { reconciledCount };
}

/**
 * Checks approaching replacement deadlines (reminder alerts) and overdue agreements.
 * Idempotent and safe when executed concurrently across multiple workers or restarts.
 */
export async function processLendingDeadlines(now = new Date()) {
  const reminderHours = Number(process.env.LENDING_REMINDER_HOURS || env.lendingReminderHours || 24);
  const reminderCutoff = new Date(now.getTime() + reminderHours * 3_600_000);

  let remindersSent = 0;
  let overdueMarked = 0;
  let expiredUndispatched = 0;

  // 0. Agreement-controlled inventory hold expiry before dispatch (dispatchDeadline passed)
  const undispatchedExpired = await LendingAgreement.find({
    status: 'active',
    dispatchState: 'none',
    dispatchDeadline: { $ne: null, $lte: now },
  })
    .select('_id agreementCode reservationId inventoryItemId quantity lenderOrganizationId borrowerOrganizationId isDemo')
    .lean();

  for (const ag of undispatchedExpired) {
    // Atomically claim the active agreement so concurrent workers cannot double-release
    const claimedAg = await LendingAgreement.findOneAndUpdate(
      {
        _id: ag._id,
        status: 'active',
        dispatchState: 'none',
        dispatchDeadline: { $ne: null, $lte: now },
      },
      {
        $set: {
          status: 'cancelled',
          cancelledAt: now,
          cancellationReason: 'Agreement dispatch window expired before component dispatch',
        },
        $push: {
          statusHistory: {
            eventType: 'AGREEMENT_CANCELLED',
            actorId: null,
            actorType: 'system_worker',
            previousState: 'active',
            newState: 'cancelled',
            reason: 'Dispatch deadline passed without dispatch; agreement-controlled inventory hold released',
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (!claimedAg) continue;

    // Atomically release the agreement_controlled reservation hold back to available inventory
    const claimedResv = await Reservation.findOneAndUpdate(
      {
        _id: ag.reservationId,
        status: 'accepted',
        inventoryHoldState: 'agreement_controlled',
      },
      {
        $set: { inventoryHoldState: 'releasing', holdTransitionAt: now },
      },
      { new: true }
    );

    if (claimedResv) {
      const qtyToRelease = claimedResv.reservedQuantity || 0;
      if (qtyToRelease > 0) {
        await InventoryItem.findOneAndUpdate(
          { _id: claimedResv.inventoryItemId, reservedQuantity: { $gte: qtyToRelease } },
          { $inc: { reservedQuantity: -qtyToRelease } }
        );
      }

      await Reservation.updateOne(
        { _id: claimedResv._id, inventoryHoldState: 'releasing' },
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
                  reason: `Released agreement-controlled hold after ${ag.agreementCode} dispatch deadline expired`,
                  timestamp: now,
                },
                {
                  eventType: 'RESERVATION_EXPIRED',
                  actorId: null,
                  actorType: 'system_worker',
                  previousStatus: 'accepted',
                  newStatus: 'expired',
                  quantityAffected: qtyToRelease,
                  reason: `Linked lending agreement ${ag.agreementCode} expired before dispatch`,
                  timestamp: now,
                },
              ],
            },
          },
        }
      );
    }

    expiredUndispatched += 1;
  }

  // 1. Approaching deadlines (within reminderHours, not yet overdue, not yet reminded)
  const approaching = await LendingAgreement.find({
    status: { $in: MONITORABLE_REPLACEMENT_STATUSES },
    isOverdue: false,
    reminderSentAt: null,
    replacementDeadline: { $gt: now, $lte: reminderCutoff },
  })
    .select('_id agreementCode componentName quantity unit replacementDeadline borrowerOrganizationId lenderOrganizationId status isDemo')
    .lean();

  for (const ag of approaching) {
    const claimed = await LendingAgreement.findOneAndUpdate(
      { _id: ag._id, reminderSentAt: null, isOverdue: false },
      {
        $set: { reminderSentAt: now },
        $push: {
          statusHistory: {
            eventType: 'DEADLINE_REMINDER_TRIGGERED',
            actorId: null,
            actorType: 'system_worker',
            previousState: ag.status,
            newState: ag.status,
            reason: `Replacement deadline approaching within ${reminderHours}h (${new Date(ag.replacementDeadline).toISOString()})`,
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (claimed) {
      await persistAlertIdempotent({
        organizationId: ag.borrowerOrganizationId,
        lendingAgreementId: ag._id,
        agreementCode: ag.agreementCode,
        title: `Replacement Deadline Approaching (${ag.agreementCode})`,
        message: `Replacement of ${ag.quantity} ${ag.unit} (${ag.componentName}) is due by ${new Date(ag.replacementDeadline).toISOString()}.`,
        type: 'LENDING_DEADLINE_REMINDER',
        severity: 'warning',
        dedupeKey: `reminder:${ag._id}:borrower`,
        isDemo: Boolean(ag.isDemo),
      });
      remindersSent += 1;
    }
  }

  // 2. Overdue replacement obligations (past deadline, not yet marked overdue)
  const overdueCandidates = await LendingAgreement.find({
    status: { $in: [...MONITORABLE_REPLACEMENT_STATUSES, 'disputed'] },
    isOverdue: false,
    replacementDeadline: { $lte: now },
  })
    .select('_id agreementCode componentName quantity unit replacementDeadline borrowerOrganizationId lenderOrganizationId status isDemo')
    .lean();

  for (const ag of overdueCandidates) {
    const nextStatus = ag.status === 'disputed' ? 'disputed' : 'overdue';
    const claimed = await LendingAgreement.findOneAndUpdate(
      { _id: ag._id, isOverdue: false, replacementDeadline: { $lte: now } },
      {
        $set: {
          isOverdue: true,
          overdueDetectedAt: now,
          status: nextStatus,
        },
        $push: {
          statusHistory: {
            eventType: 'OVERDUE_DETECTED',
            actorId: null,
            actorType: 'system_worker',
            previousState: ag.status,
            newState: nextStatus,
            reason: `Replacement deadline (${new Date(ag.replacementDeadline).toISOString()}) passed without verified completion`,
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (claimed) {
      await Promise.all([
        persistAlertIdempotent({
          organizationId: ag.borrowerOrganizationId,
          lendingAgreementId: ag._id,
          agreementCode: ag.agreementCode,
          title: `Overdue Replacement Obligation (${ag.agreementCode})`,
          message: `Replacement of ${ag.quantity} ${ag.unit} (${ag.componentName}) passed its deadline.`,
          type: 'LENDING_OVERDUE',
          severity: 'critical',
          dedupeKey: `overdue:${ag._id}:borrower`,
          isDemo: Boolean(ag.isDemo),
        }),
        persistAlertIdempotent({
          organizationId: ag.lenderOrganizationId,
          lendingAgreementId: ag._id,
          agreementCode: ag.agreementCode,
          title: `Borrower Replacement Overdue (${ag.agreementCode})`,
          message: `Replacement of ${ag.quantity} ${ag.unit} (${ag.componentName}) is overdue.`,
          type: 'LENDING_OVERDUE',
          severity: 'critical',
          dedupeKey: `overdue:${ag._id}:lender`,
          isDemo: Boolean(ag.isDemo),
        }),
      ]);
      overdueMarked += 1;
    }
  }

  return { remindersSent, overdueMarked, expiredUndispatched };
}

export async function recoverLendingMonitoring(now = new Date()) {
  const reconciled = await reconcileInterruptedLendingOperations(now);
  const deadlines = await processLendingDeadlines(now);
  return { ...reconciled, ...deadlines };
}

export function startLendingDeadlineWorker() {
  if (deadlineWorkerTimer) return deadlineWorkerTimer;

  const intervalMs =
    Math.max(5, Number(env.lendingOverdueCheckIntervalSeconds || 60)) * 1000;

  const runTick = async () => {
    if (deadlineWorkerRunning) return;
    deadlineWorkerRunning = true;
    try {
      await recoverLendingMonitoring(new Date());
      lastRunAt = new Date().toISOString();
      lastError = null;
    } catch (err) {
      lastError = err?.message || String(err);
      console.error('Lending deadline worker error:', err?.message || err);
    } finally {
      deadlineWorkerRunning = false;
    }
  };

  void runTick();

  deadlineWorkerTimer = setInterval(() => {
    void runTick();
  }, intervalMs);

  deadlineWorkerTimer.unref?.();
  return deadlineWorkerTimer;
}

export function stopLendingDeadlineWorker() {
  if (deadlineWorkerTimer) {
    clearInterval(deadlineWorkerTimer);
    deadlineWorkerTimer = null;
  }
}

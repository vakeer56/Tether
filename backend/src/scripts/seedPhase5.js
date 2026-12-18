import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { EmergencyRequest } from '../models/EmergencyRequest.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { MatchResult } from '../models/MatchResult.js';
import { Organization } from '../models/Organization.js';
import { Reservation, generateReservationCode } from '../models/Reservation.js';
import { User } from '../models/User.js';
import { generateEmergencyRequestMatches } from '../services/matching/matchingService.js';

async function seedPhase5() {
  try {
    await connectDatabase();

    const vidarbhaOrg = await Organization.findOne({
      name: 'Vidarbha Precision CNC Works',
      isDemo: true,
    });
    const centralBearingsOrg = await Organization.findOne({
      name: 'Central India Bearings & Spares',
      isDemo: true,
    });
    const hingnaDepotOrg = await Organization.findOne({
      name: 'Hingna Logistics & MRO Depot',
      isDemo: true,
    });

    if (!vidarbhaOrg || !centralBearingsOrg || !hingnaDepotOrg) {
      throw new Error('Base demo organizations not found. Run `npm run seed` first.');
    }

    const ananya = await User.findOne({ email: 'ananya@vidarbhacnc.local' });
    const vikram = await User.findOne({ email: 'vikram@centralbearings.local' });
    const meera = await User.findOne({ email: 'meera@hingnadepot.local' });

    if (!ananya || !vikram || !meera) {
      throw new Error('Base demo users not found. Run `npm run seed` first.');
    }

    const confirmedBearingReq = await EmergencyRequest.findOne({
      requesterOrganizationId: vidarbhaOrg._id,
      'confirmedRequirements.partNumber': '6205-2RS1',
      isDemo: true,
      isDeleted: false,
    });

    const confirmedMotorReq = await EmergencyRequest.findOne({
      requesterOrganizationId: vidarbhaOrg._id,
      'confirmedRequirements.partNumber': '1LE1001-1CB23-4AA4',
      isDemo: true,
      isDeleted: false,
    });

    if (!confirmedBearingReq || !confirmedMotorReq) {
      throw new Error(
        'Phase 3/4 confirmed demo requests not found. Run `npm run seed:phase3` and `npm run seed:phase4` first.'
      );
    }

    // Release any previous Phase 5 demo reservations cleanly before re-seeding demo reservations
    const prevDemoAccepted = await Reservation.find({
      isDemo: true,
      status: 'accepted',
      inventoryHoldState: 'held',
    }).lean();

    for (const oldResv of prevDemoAccepted) {
      if (oldResv.reservedQuantity > 0) {
        await InventoryItem.findOneAndUpdate(
          { _id: oldResv.inventoryItemId, reservedQuantity: { $gte: oldResv.reservedQuantity } },
          { $inc: { reservedQuantity: -oldResv.reservedQuantity } }
        );
      }
    }
    await Reservation.deleteMany({ isDemo: true });

    // Ensure Phase 4 matches exist for both confirmed requests
    let bearingMatches = await MatchResult.find({
      emergencyRequestId: confirmedBearingReq._id,
      isLatest: true,
    });
    if (bearingMatches.length === 0) {
      const gen = await generateEmergencyRequestMatches(ananya, confirmedBearingReq._id.toString(), {
        radiusKm: 25,
      });
      bearingMatches = [...gen.matches, ...gen.unverifiedAlternatives];
    }

    let motorMatches = await MatchResult.find({
      emergencyRequestId: confirmedMotorReq._id,
      isLatest: true,
    });
    if (motorMatches.length === 0) {
      const gen = await generateEmergencyRequestMatches(ananya, confirmedMotorReq._id.toString(), {
        radiusKm: 40,
      });
      motorMatches = [...gen.matches, ...gen.unverifiedAlternatives];
    }

    const skfCentralMatch = bearingMatches.find(
      (m) =>
        m.supplierOrganizationId.toString() === centralBearingsOrg._id.toString() &&
        m.partNumber === '6205-2RS1'
    );
    const fagAltMatch = bearingMatches.find(
      (m) =>
        m.supplierOrganizationId.toString() === centralBearingsOrg._id.toString() &&
        m.partNumber === '6205-2RSR'
    );
    const motorMatch = motorMatches.find(
      (m) => m.supplierOrganizationId.toString() === hingnaDepotOrg._id.toString()
    );

    if (!skfCentralMatch || !fagAltMatch || !motorMatch) {
      throw new Error('Expected demo matches were not found for Phase 5 demo seed.');
    }

    const now = new Date();
    const minutesFromNow = (m) => new Date(now.getTime() + m * 60_000);
    const minutesAgo = (m) => new Date(now.getTime() - m * 60_000);

    // 1. Accepted & physically confirmed demo reservation (holds 2 units at Central India Bearings)
    const heldQty = 2;
    const lockedBearingItem = await InventoryItem.findOneAndUpdate(
      {
        _id: skfCentralMatch.inventoryItemId,
        $expr: { $gte: [{ $subtract: ['$quantity', '$reservedQuantity'] }, heldQty] },
      },
      { $inc: { reservedQuantity: heldQty } },
      { new: true }
    );

    if (!lockedBearingItem) {
      throw new Error('Insufficient demo inventory to seed accepted bearing reservation.');
    }

    await Reservation.create({
      reservationCode: generateReservationCode(now),
      emergencyRequestId: confirmedBearingReq._id,
      requestCode: confirmedBearingReq.requestId,
      matchResultId: skfCentralMatch._id,
      matchCode: skfCentralMatch.matchId,
      inventoryItemId: skfCentralMatch.inventoryItemId,
      requesterOrganizationId: vidarbhaOrg._id,
      supplierOrganizationId: centralBearingsOrg._id,
      createdBy: ananya._id,
      reservationType: 'emergency_hold',
      componentSnapshot: {
        partName: skfCentralMatch.partName,
        partNumber: skfCentralMatch.partNumber,
        manufacturer: skfCentralMatch.manufacturer,
        category: skfCentralMatch.category,
        unit: skfCentralMatch.unit,
        compatibilityClassification: skfCentralMatch.compatibilityClassification,
        engineeringApprovalConfirmed: false,
      },
      requestedQuantity: heldQty,
      reservedQuantity: heldQty,
      status: 'accepted',
      inventoryHoldState: 'held',
      physicalStockConfirmation: {
        confirmed: true,
        isAvailable: true,
        confirmedAvailableQuantity: lockedBearingItem.quantity,
        confirmedBy: vikram._id,
        confirmedAt: minutesAgo(6),
        discrepancyReported: false,
        notes: 'Checked Rack B-2: sealed SKF boxes verified.',
      },
      supplierResponse: {
        message: 'Confirmed 2 pcs ready at dispatch counter.',
        respondedBy: vikram._id,
        respondedAt: minutesAgo(5),
      },
      acceptedBy: vikram._id,
      acceptedAt: minutesAgo(5),
      pendingExpiresAt: minutesFromNow(10),
      holdExpiresAt: minutesFromNow(25),
      expiresAt: minutesFromNow(25),
      isDemo: true,
      statusHistory: [
        {
          eventType: 'RESERVATION_CREATED',
          actorId: ananya._id,
          actorType: 'user',
          actorOrganizationId: vidarbhaOrg._id,
          previousStatus: null,
          newStatus: 'pending',
          quantityAffected: heldQty,
          reason: 'Urgent CNC spindle bearing hold requested',
          timestamp: minutesAgo(8),
        },
        {
          eventType: 'STOCK_PHYSICALLY_CONFIRMED',
          actorId: vikram._id,
          actorType: 'user',
          actorOrganizationId: centralBearingsOrg._id,
          previousStatus: 'pending',
          newStatus: 'pending',
          quantityAffected: lockedBearingItem.quantity,
          reason: 'Physical shelf check passed',
          timestamp: minutesAgo(6),
        },
        {
          eventType: 'INVENTORY_RESERVED',
          actorId: vikram._id,
          actorType: 'user',
          actorOrganizationId: centralBearingsOrg._id,
          previousStatus: 'pending',
          newStatus: 'pending',
          quantityAffected: heldQty,
          reason: 'Atomically reserved 2 pcs in inventory',
          timestamp: minutesAgo(5),
        },
        {
          eventType: 'RESERVATION_ACCEPTED',
          actorId: vikram._id,
          actorType: 'user',
          actorOrganizationId: centralBearingsOrg._id,
          previousStatus: 'pending',
          newStatus: 'accepted',
          quantityAffected: heldQty,
          reason: 'Reservation accepted by Central India Bearings & Spares',
          timestamp: minutesAgo(5),
        },
      ],
    });

    await MatchResult.updateOne(
      { _id: skfCentralMatch._id },
      { $set: { stockConfirmationStatus: 'confirmed' } }
    );

    // 2. Pending reservation on Siemens Motor at Hingna Logistics & MRO Depot (no stock locked yet)
    await Reservation.create({
      reservationCode: generateReservationCode(now),
      emergencyRequestId: confirmedMotorReq._id,
      requestCode: confirmedMotorReq.requestId,
      matchResultId: motorMatch._id,
      matchCode: motorMatch.matchId,
      inventoryItemId: motorMatch.inventoryItemId,
      requesterOrganizationId: vidarbhaOrg._id,
      supplierOrganizationId: hingnaDepotOrg._id,
      createdBy: ananya._id,
      reservationType: 'emergency_hold',
      componentSnapshot: {
        partName: motorMatch.partName,
        partNumber: motorMatch.partNumber,
        manufacturer: motorMatch.manufacturer,
        category: motorMatch.category,
        unit: motorMatch.unit,
        compatibilityClassification: motorMatch.compatibilityClassification,
        engineeringApprovalConfirmed: false,
      },
      requestedQuantity: 1,
      reservedQuantity: 0,
      status: 'pending',
      inventoryHoldState: 'none',
      requesterNotes: 'Please confirm crate availability for immediate pickup.',
      pendingExpiresAt: minutesFromNow(15),
      expiresAt: minutesFromNow(15),
      isDemo: true,
      statusHistory: [
        {
          eventType: 'RESERVATION_CREATED',
          actorId: ananya._id,
          actorType: 'user',
          actorOrganizationId: vidarbhaOrg._id,
          previousStatus: null,
          newStatus: 'pending',
          quantityAffected: 1,
          reason: 'Pending motor hold awaiting warehouse physical confirmation',
          timestamp: minutesAgo(2),
        },
      ],
    });

    await MatchResult.updateOne(
      { _id: motorMatch._id },
      { $set: { stockConfirmationStatus: 'pending' } }
    );

    // 3. Rejected reservation with alternative suggestion on FAG 6205-2RSR
    await Reservation.create({
      reservationCode: generateReservationCode(now),
      emergencyRequestId: confirmedBearingReq._id,
      requestCode: confirmedBearingReq.requestId,
      matchResultId: fagAltMatch._id,
      matchCode: fagAltMatch.matchId,
      inventoryItemId: fagAltMatch.inventoryItemId,
      requesterOrganizationId: vidarbhaOrg._id,
      supplierOrganizationId: centralBearingsOrg._id,
      createdBy: ananya._id,
      reservationType: 'emergency_hold',
      componentSnapshot: {
        partName: fagAltMatch.partName,
        partNumber: fagAltMatch.partNumber,
        manufacturer: fagAltMatch.manufacturer,
        category: fagAltMatch.category,
        unit: fagAltMatch.unit,
        compatibilityClassification: fagAltMatch.compatibilityClassification,
        engineeringApprovalConfirmed: true,
        engineeringApprovalNotes: 'FAG equivalent reviewed by maintenance lead',
      },
      requestedQuantity: 2,
      reservedQuantity: 0,
      status: 'rejected',
      inventoryHoldState: 'none',
      rejectionReason: 'Primary SKF stock already confirmed for this request',
      supplierResponse: {
        message: 'Using SKF 6205-2RS1 reservation instead; FAG lot held for another order.',
        respondedBy: vikram._id,
        respondedAt: minutesAgo(3),
      },
      pendingExpiresAt: minutesFromNow(10),
      expiresAt: minutesFromNow(10),
      isDemo: true,
      statusHistory: [
        {
          eventType: 'RESERVATION_CREATED',
          actorId: ananya._id,
          actorType: 'user',
          actorOrganizationId: vidarbhaOrg._id,
          previousStatus: null,
          newStatus: 'pending',
          quantityAffected: 2,
          reason: 'Backup alternative inquiry',
          timestamp: minutesAgo(7),
        },
        {
          eventType: 'RESERVATION_REJECTED',
          actorId: vikram._id,
          actorType: 'user',
          actorOrganizationId: centralBearingsOrg._id,
          previousStatus: 'pending',
          newStatus: 'rejected',
          quantityAffected: 0,
          reason: 'Primary SKF stock already confirmed for this request',
          timestamp: minutesAgo(3),
        },
      ],
    });

    console.log(
      'Phase 5 demo seed complete: created 3 demo reservations (1 accepted holding 2 pcs, 1 pending, 1 rejected) with synchronized inventory.'
    );
  } catch (error) {
    console.error('Phase 5 seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

seedPhase5();

import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { EmergencyRequest } from '../models/EmergencyRequest.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { LendingAgreement, generateAgreementCode } from '../models/LendingAgreement.js';
import { MatchResult } from '../models/MatchResult.js';
import { Notification } from '../models/Notification.js';
import { Organization } from '../models/Organization.js';
import { Reservation } from '../models/Reservation.js';
import { User } from '../models/User.js';

async function seedPhase6() {
  try {
    await connectDatabase();

    const vidarbhaOrg = await Organization.findOne({
      name: 'Vidarbha Precision CNC Works',
      isDemo: true,
    });
    const nagpurAutoOrg = await Organization.findOne({
      name: 'Nagpur Industrial Automation Pvt Ltd',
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

    if (!vidarbhaOrg || !nagpurAutoOrg || !centralBearingsOrg || !hingnaDepotOrg) {
      throw new Error('Base demo organizations not found. Run `npm run seed` first.');
    }

    const ananya = await User.findOne({ email: 'ananya@vidarbhacnc.local' });
    const rohan = await User.findOne({ email: 'rohan@nagpurauto.local' });
    const vikram = await User.findOne({ email: 'vikram@centralbearings.local' });

    if (!ananya || !rohan || !vikram) {
      throw new Error('Base demo users not found. Run `npm run seed` first.');
    }

    // Create a clean demo "New Borrower Factory" for Scenario 3 (Insufficient History) if not already present
    let newBorrowerOrg = await Organization.findOne({
      name: 'Kalmeshwar Tooling & Fabrication (Demo)',
      isDemo: true,
    });
    if (!newBorrowerOrg) {
      newBorrowerOrg = await Organization.create({
        name: 'Kalmeshwar Tooling & Fabrication (Demo)',
        type: 'factory',
        address: 'Plot K-03, Hingna Extension, Nagpur, Maharashtra 440016',
        location: { type: 'Point', coordinates: [78.981, 21.102] },
        contact: {
          phone: '+91-712-2345808',
          email: 'ops@kalmeshwartooling.local',
          contactPerson: 'Devendra Kale',
        },
        verificationStatus: 'verified',
        isDemo: true,
      });
    }

    // Clean only previous Phase 6 demo lending agreements & demo notifications (never touch real user data!)
    await LendingAgreement.deleteMany({ isDemo: true });
    await Notification.deleteMany({ isDemo: true });

    // Grab existing demo inventory items & emergency requests (or synthesize safe ObjectId refs for historical demo snapshots)
    const bearingItem = await InventoryItem.findOne({
      organizationId: centralBearingsOrg._id,
      partNumber: '6205-2RS1',
      isDemo: true,
    });
    const lowSafetyItem = await InventoryItem.findOneAndUpdate(
      {
        organizationId: nagpurAutoOrg._id,
        category: 'Bearing',
        isDemo: true,
      },
      {
        $set: {
          minimumSafetyStock: 5,
          enforceSafetyStockHardLimit: true,
          criticality: 'critical',
        },
      },
      { new: true }
    );

    const anyReq = await EmergencyRequest.findOne({ isDemo: true, isDeleted: false });
    const anyMatch = await MatchResult.findOne({ isDemo: true });
    const anyResv = await Reservation.findOne({ isDemo: true });

    const fallbackReqId = anyReq?._id || new mongoose.Types.ObjectId();
    const fallbackMatchId = anyMatch?._id || new mongoose.Types.ObjectId();
    const fallbackItemId = bearingItem?._id || new mongoose.Types.ObjectId();
    const unsafeItemId = lowSafetyItem?._id || fallbackItemId;

    const now = new Date();
    const daysAgo = (d) => new Date(now.getTime() - d * 86_400_000);
    const daysFromNow = (d) => new Date(now.getTime() + d * 86_400_000);
    const uniqueResvId = () => new mongoose.Types.ObjectId();

    const scenarios = [
      // 1 & 2a. Reliable borrower completed history #1 (Vidarbha CNC on-time completion)
      {
        agreementCode: generateAgreementCode(daysAgo(20)),
        agreementVersion: 1,
        emergencyRequestId: fallbackReqId,
        reservationId: uniqueResvId(),
        matchResultId: fallbackMatchId,
        inventoryItemId: fallbackItemId,
        lenderOrganizationId: centralBearingsOrg._id,
        borrowerOrganizationId: vidarbhaOrg._id,
        createdBy: ananya._id,
        componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        category: 'Bearing',
        componentSpecifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
        quantity: 2,
        unit: 'pcs',
        estimatedReplacementValue: 2900,
        currency: 'INR',
        replacementDeadline: daysAgo(12),
        replacementTerms: { method: 'identical_new', allowApprovedEquivalent: false, notes: 'Demo Scenario 2a: Reliable borrower history #1' },
        borrowerAcceptance: { accepted: true, acceptedBy: ananya._id, organizationId: vidarbhaOrg._id, acceptedAt: daysAgo(20), agreementVersion: 1 },
        lenderAcceptance: { accepted: true, acceptedBy: vikram._id, organizationId: centralBearingsOrg._id, acceptedAt: daysAgo(20), agreementVersion: 1 },
        status: 'completed',
        dispatchState: 'dispatched',
        totalReplacementAcceptedQuantity: 2,
        completedAt: daysAgo(14),
        completedOnTime: true,
        delayHours: 0,
        statusHistory: [
          { eventType: 'AGREEMENT_CREATED', actorId: ananya._id, previousState: null, newState: 'pending_acceptance', reason: 'Historical completed lending #1', timestamp: daysAgo(20) },
          { eventType: 'AGREEMENT_COMPLETED', actorId: vikram._id, previousState: 'replacement_received', newState: 'completed', reason: 'Replaced on time (2 days early)', timestamp: daysAgo(14) },
        ],
        isDemo: true,
      },

      // 8 & 2b. Successfully completed replacement #2 (gives Vidarbha CNC 2/2 on-time -> LOW risk)
      {
        agreementCode: generateAgreementCode(daysAgo(10)),
        agreementVersion: 1,
        emergencyRequestId: fallbackReqId,
        reservationId: uniqueResvId(),
        matchResultId: fallbackMatchId,
        inventoryItemId: fallbackItemId,
        lenderOrganizationId: centralBearingsOrg._id,
        borrowerOrganizationId: vidarbhaOrg._id,
        createdBy: ananya._id,
        componentName: 'FAG 7206-B-TVP Angular Contact Spindle Bearing',
        manufacturer: 'FAG',
        partNumber: '7206-B-TVP',
        category: 'Bearing',
        componentSpecifications: { inner_diameter: '30mm', outer_diameter: '62mm', width: '16mm' },
        quantity: 1,
        unit: 'pcs',
        estimatedReplacementValue: 2800,
        currency: 'INR',
        replacementDeadline: daysAgo(3),
        replacementTerms: { method: 'identical_new', allowApprovedEquivalent: false, notes: 'Demo Scenario 8: Successfully completed replacement' },
        borrowerAcceptance: { accepted: true, acceptedBy: ananya._id, organizationId: vidarbhaOrg._id, acceptedAt: daysAgo(10), agreementVersion: 1 },
        lenderAcceptance: { accepted: true, acceptedBy: vikram._id, organizationId: centralBearingsOrg._id, acceptedAt: daysAgo(10), agreementVersion: 1 },
        replacementDeliveries: [
          {
            deliveryId: `RD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            quantity: 1,
            componentName: 'FAG 7206-B-TVP Angular Contact Spindle Bearing',
            manufacturer: 'FAG',
            partNumber: '7206-B-TVP',
            category: 'Bearing',
            condition: 'new',
            receivedQuantity: 1,
            verificationStatus: 'accepted',
            creditState: 'credited',
            creditedInventoryItemId: fallbackItemId,
            creditedQuantity: 1,
            creditedAt: daysAgo(4),
          },
        ],
        status: 'completed',
        dispatchState: 'dispatched',
        totalReplacementAcceptedQuantity: 1,
        completedAt: daysAgo(4),
        completedOnTime: true,
        delayHours: 0,
        statusHistory: [
          { eventType: 'AGREEMENT_CREATED', actorId: ananya._id, previousState: null, newState: 'pending_acceptance', reason: 'Demo completed replacement agreement', timestamp: daysAgo(10) },
          { eventType: 'REPLACEMENT_STOCK_CREDITED', actorId: vikram._id, previousState: 'replacement_received', newState: 'completed', reason: '1 unit verified and credited', timestamp: daysAgo(4) },
          { eventType: 'AGREEMENT_COMPLETED', actorId: vikram._id, previousState: 'replacement_received', newState: 'completed', reason: 'Completed on time', timestamp: daysAgo(4) },
        ],
        isDemo: true,
      },

      // 1. Successful active lending agreement (Vidarbha CNC borrowing from Central Bearings)
      {
        agreementCode: generateAgreementCode(daysAgo(1)),
        agreementVersion: 1,
        emergencyRequestId: fallbackReqId,
        reservationId: anyResv?._id || uniqueResvId(),
        matchResultId: fallbackMatchId,
        inventoryItemId: fallbackItemId,
        lenderOrganizationId: centralBearingsOrg._id,
        borrowerOrganizationId: vidarbhaOrg._id,
        createdBy: ananya._id,
        componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        category: 'Bearing',
        componentSpecifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
        quantity: 2,
        unit: 'pcs',
        estimatedReplacementValue: 2900,
        currency: 'INR',
        replacementDeadline: daysFromNow(5),
        replacementTerms: { method: 'identical_new', allowApprovedEquivalent: true, notes: 'Demo Scenario 1: Active lending agreement' },
        borrowerAcceptance: { accepted: true, acceptedBy: ananya._id, organizationId: vidarbhaOrg._id, acceptedAt: daysAgo(1), agreementVersion: 1 },
        lenderAcceptance: { accepted: true, acceptedBy: vikram._id, organizationId: centralBearingsOrg._id, acceptedAt: daysAgo(1), agreementVersion: 1 },
        riskAssessmentSnapshot: { riskScore: 10, riskClassification: 'LOW', dataConfidence: 'medium', riskModelVersion: 'heuristic-v1.0' },
        inventorySafetySnapshot: { safetyClassification: 'SAFE', currentStock: 10, availableStock: 8, projectedUnreservedAfterDispatch: 8 },
        status: 'active',
        dispatchState: 'none',
        statusHistory: [
          { eventType: 'AGREEMENT_CREATED', actorId: ananya._id, previousState: null, newState: 'pending_acceptance', reason: 'Demo Scenario 1: Active lending', timestamp: daysAgo(1) },
          { eventType: 'AGREEMENT_ACTIVATED', actorId: vikram._id, previousState: 'pending_acceptance', newState: 'active', reason: 'Both parties accepted v1', timestamp: daysAgo(1) },
        ],
        isDemo: true,
      },

      // 3. New borrower with insufficient history (Kalmeshwar Tooling)
      {
        agreementCode: generateAgreementCode(now),
        agreementVersion: 1,
        emergencyRequestId: fallbackReqId,
        reservationId: uniqueResvId(),
        matchResultId: fallbackMatchId,
        inventoryItemId: fallbackItemId,
        lenderOrganizationId: centralBearingsOrg._id,
        borrowerOrganizationId: newBorrowerOrg._id,
        createdBy: vikram._id,
        componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        category: 'Bearing',
        quantity: 1,
        unit: 'pcs',
        estimatedReplacementValue: 1450,
        currency: 'INR',
        replacementDeadline: daysFromNow(7),
        replacementTerms: { method: 'identical_new', notes: 'Demo Scenario 3: New borrower with INSUFFICIENT_HISTORY' },
        riskAssessmentSnapshot: {
          riskScore: 30,
          riskClassification: 'INSUFFICIENT_HISTORY',
          dataConfidence: 'low',
          reasonCodes: ['INSUFFICIENT_BORROWING_HISTORY'],
          recommendedSafeguards: ['New or limited lending history: perform manual lender review before dispatch.'],
          riskModelVersion: 'heuristic-v1.0',
        },
        status: 'pending_acceptance',
        statusHistory: [
          { eventType: 'AGREEMENT_CREATED', actorId: vikram._id, previousState: null, newState: 'pending_acceptance', reason: 'Demo Scenario 3: New borrower', timestamp: now },
        ],
        isDemo: true,
      },

      // 4. Overdue replacement (Nagpur Auto overdue by 2 days)
      {
        agreementCode: generateAgreementCode(daysAgo(9)),
        agreementVersion: 1,
        emergencyRequestId: fallbackReqId,
        reservationId: uniqueResvId(),
        matchResultId: fallbackMatchId,
        inventoryItemId: fallbackItemId,
        lenderOrganizationId: hingnaDepotOrg._id,
        borrowerOrganizationId: nagpurAutoOrg._id,
        createdBy: rohan._id,
        componentName: 'Siemens 1LE1 5.5 kW 3-Phase Induction Motor',
        manufacturer: 'Siemens',
        partNumber: '1LE1001-1CB23-4AA4',
        category: 'Motor',
        quantity: 1,
        unit: 'units',
        estimatedReplacementValue: 34500,
        currency: 'INR',
        replacementDeadline: daysAgo(2),
        replacementTerms: { method: 'identical_new', notes: 'Demo Scenario 4: Overdue replacement' },
        status: 'overdue',
        isOverdue: true,
        overdueDetectedAt: daysAgo(1),
        dispatchState: 'dispatched',
        statusHistory: [
          { eventType: 'AGREEMENT_CREATED', actorId: rohan._id, previousState: null, newState: 'pending_acceptance', reason: 'Demo Scenario 4: Overdue replacement', timestamp: daysAgo(9) },
          { eventType: 'OVERDUE_DETECTED', actorType: 'system_worker', previousState: 'replacement_pending', newState: 'overdue', reason: 'Replacement deadline passed 2 days ago', timestamp: daysAgo(1) },
        ],
        isDemo: true,
      },

      // 5. Unsafe lender inventory (blocked by hard safety stock limit on Nagpur Auto bearing)
      {
        agreementCode: generateAgreementCode(now),
        agreementVersion: 1,
        emergencyRequestId: fallbackReqId,
        reservationId: uniqueResvId(),
        matchResultId: fallbackMatchId,
        inventoryItemId: unsafeItemId,
        lenderOrganizationId: nagpurAutoOrg._id,
        borrowerOrganizationId: vidarbhaOrg._id,
        createdBy: ananya._id,
        componentName: 'SKF 6207-2RS Deep Groove Ball Bearing',
        manufacturer: 'SKF',
        partNumber: '6207-2RS1',
        category: 'Bearing',
        quantity: 4,
        unit: 'pcs',
        estimatedReplacementValue: 5800,
        currency: 'INR',
        replacementDeadline: daysFromNow(4),
        replacementTerms: { method: 'identical_new', notes: 'Demo Scenario 5: Unsafe lender inventory buffer' },
        inventorySafetySnapshot: {
          safetyClassification: 'UNSAFE',
          blocksActivation: true,
          minimumSafetyStock: 5,
          safetyMargin: -3,
          explanation: 'Dispatching 4 units breaches configured minimumSafetyStock of 5.',
        },
        status: 'pending_acceptance',
        statusHistory: [
          { eventType: 'AGREEMENT_CREATED', actorId: ananya._id, previousState: null, newState: 'pending_acceptance', reason: 'Demo Scenario 5: Unsafe inventory buffer', timestamp: now },
        ],
        isDemo: true,
      },

      // 6. Rejected incompatible replacement (borrower sent 6205-ZZ instead of 6205-2RS1)
      {
        agreementCode: generateAgreementCode(daysAgo(5)),
        agreementVersion: 1,
        emergencyRequestId: fallbackReqId,
        reservationId: uniqueResvId(),
        matchResultId: fallbackMatchId,
        inventoryItemId: fallbackItemId,
        lenderOrganizationId: centralBearingsOrg._id,
        borrowerOrganizationId: nagpurAutoOrg._id,
        createdBy: rohan._id,
        componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        category: 'Bearing',
        componentSpecifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
        quantity: 2,
        unit: 'pcs',
        estimatedReplacementValue: 2900,
        currency: 'INR',
        replacementDeadline: daysFromNow(2),
        replacementDeliveries: [
          {
            deliveryId: `RD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            quantity: 2,
            componentName: 'SKF 6205-ZZ Shielded Ball Bearing',
            manufacturer: 'SKF',
            partNumber: '6205-ZZ',
            category: 'Bearing',
            condition: 'new',
            specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: 'ZZ' },
            receivedQuantity: 2,
            verificationStatus: 'rejected',
            rejectionReason: 'Incompatible bearing sealing suffix (contact_rubber_seal vs metal_shield)',
            compatibilityEvaluation: { classification: 'incompatible' },
            verifiedBy: vikram._id,
            verifiedAt: daysAgo(1),
            creditState: 'none',
          },
        ],
        status: 'replacement_pending',
        dispatchState: 'dispatched',
        statusHistory: [
          { eventType: 'REPLACEMENT_REJECTED', actorId: vikram._id, previousState: 'replacement_received', newState: 'replacement_pending', reason: 'Rejected incompatible 6205-ZZ bearing', timestamp: daysAgo(1) },
        ],
        isDemo: true,
      },

      // 7. Active dispute (damaged replacement reported)
      {
        agreementCode: generateAgreementCode(daysAgo(6)),
        agreementVersion: 1,
        emergencyRequestId: fallbackReqId,
        reservationId: uniqueResvId(),
        matchResultId: fallbackMatchId,
        inventoryItemId: fallbackItemId,
        lenderOrganizationId: hingnaDepotOrg._id,
        borrowerOrganizationId: nagpurAutoOrg._id,
        createdBy: rohan._id,
        componentName: 'Yuken DSG-01 Hydraulic Directional Control Valve',
        manufacturer: 'Yuken',
        partNumber: 'DSG-01-3C2-D24-N1-50',
        category: 'Valve',
        quantity: 1,
        unit: 'pcs',
        estimatedReplacementValue: 7800,
        currency: 'INR',
        replacementDeadline: daysFromNow(1),
        status: 'disputed',
        hasActiveDispute: true,
        preDisputeStatus: 'replacement_received',
        dispatchState: 'dispatched',
        disputes: [
          {
            disputeId: `DSP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            reason: 'damaged_replacement',
            explanation: 'Replacement solenoid coil connector arrived cracked in transit.',
            status: 'open',
            openedBy: vikram._id,
            openedByOrganizationId: hingnaDepotOrg._id,
            openedAt: daysAgo(1),
          },
        ],
        statusHistory: [
          { eventType: 'DISPUTE_OPENED', actorId: vikram._id, previousState: 'replacement_received', newState: 'disputed', reason: 'damaged_replacement: Solenoid coil connector cracked', timestamp: daysAgo(1) },
        ],
        isDemo: true,
      },
    ];

    const inserted = await LendingAgreement.insertMany(scenarios);

    // Seed an overdue alert notification linked to Scenario 4
    const overdueDoc = inserted.find((d) => d.status === 'overdue');
    if (overdueDoc) {
      await Notification.create({
        organizationId: nagpurAutoOrg._id,
        lendingAgreementId: overdueDoc._id,
        agreementCode: overdueDoc.agreementCode,
        title: `Overdue Replacement Obligation (${overdueDoc.agreementCode})`,
        message: `Replacement of 1 units (${overdueDoc.componentName}) passed its deadline.`,
        type: 'LENDING_OVERDUE',
        severity: 'critical',
        dedupeKey: `demo_overdue:${overdueDoc._id}`,
        isDemo: true,
      });
    }

    console.log(
      `Phase 6 demo seed complete: created ${inserted.length} lending agreement demo records covering all 8 scenarios (isDemo: true).`
    );
  } catch (error) {
    console.error('Phase 6 seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

seedPhase6();

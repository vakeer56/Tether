import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tether_reservations_test';
process.env.JWT_SECRET = 'tether-phase5-test-secret';

const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { Organization } = await import('../src/models/Organization.js');
const { InventoryItem } = await import('../src/models/InventoryItem.js');
const { EmergencyRequest } = await import('../src/models/EmergencyRequest.js');
const { MatchResult } = await import('../src/models/MatchResult.js');
const { Reservation } = await import('../src/models/Reservation.js');
const {
  expireOverdueReservations,
  recoverExpiredReservations,
} = await import('../src/services/reservationExpirationWorker.js');

const app = createApp();

describe('Phase 5 — Supplier Discovery, Physical Confirmation & Smart Reservations', () => {
  let factoryAToken;
  let factoryBToken;
  let supplierToken;
  let thirdPartyToken;

  let factoryAOrg;
  let factoryBOrg;
  let supplierOrg;
  let thirdPartyOrg;

  let factoryAUser;
  let factoryBUser;
  let supplierUser;

  let bearingItem;
  let altBearingItem;
  let unverifiedBearingItem;

  let reqAId;
  let reqBId;
  let exactMatchAId;
  let unverifiedMatchAId;
  let exactMatchBId;

  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    await Promise.all([Organization.createIndexes(), Reservation.createIndexes()]);

    factoryAOrg = await Organization.create({
      name: 'Factory A Precision',
      type: 'factory',
      address: 'Plot A-1, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [78.9902, 21.0955] },
      contact: { phone: '+91-712-1000001', email: 'a@tether.test' },
      verificationStatus: 'verified',
    });

    factoryBOrg = await Organization.create({
      name: 'Factory B Machining',
      type: 'factory',
      address: 'Plot B-2, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [78.9975, 21.0992] },
      contact: { phone: '+91-712-1000002', email: 'b@tether.test' },
      verificationStatus: 'verified',
    });

    supplierOrg = await Organization.create({
      name: 'Supplier Bearings Co',
      type: 'dealer',
      address: 'Shop 7, MIDC Road, Hingna, Nagpur',
      location: { type: 'Point', coordinates: [78.9854, 21.0918] },
      contact: { phone: '+91-712-1000003', email: 'supplier@tether.test' },
      verificationStatus: 'verified',
    });

    thirdPartyOrg = await Organization.create({
      name: 'Third Party Warehouse',
      type: 'warehouse',
      address: 'Plot W-9, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [79.0031, 21.0884] },
      contact: { phone: '+91-712-1000004', email: 'third@tether.test' },
      verificationStatus: 'verified',
    });

    const hash = await bcrypt.hash('Password123!', 10);
    factoryAUser = await User.create({
      name: 'User A',
      email: 'a@tether.test',
      passwordHash: hash,
      role: 'org_admin',
      organizationId: factoryAOrg._id,
    });
    factoryBUser = await User.create({
      name: 'User B',
      email: 'b@tether.test',
      passwordHash: hash,
      role: 'org_admin',
      organizationId: factoryBOrg._id,
    });
    supplierUser = await User.create({
      name: 'Supplier User',
      email: 'supplier@tether.test',
      passwordHash: hash,
      role: 'org_admin',
      organizationId: supplierOrg._id,
    });
    await User.create({
      name: 'Third User',
      email: 'third@tether.test',
      passwordHash: hash,
      role: 'org_admin',
      organizationId: thirdPartyOrg._id,
    });

    factoryAToken = (
      await request(app).post('/api/auth/login').send({ email: 'a@tether.test', password: 'Password123!' })
    ).body.data.token;
    factoryBToken = (
      await request(app).post('/api/auth/login').send({ email: 'b@tether.test', password: 'Password123!' })
    ).body.data.token;
    supplierToken = (
      await request(app).post('/api/auth/login').send({ email: 'supplier@tether.test', password: 'Password123!' })
    ).body.data.token;
    thirdPartyToken = (
      await request(app).post('/api/auth/login').send({ email: 'third@tether.test', password: 'Password123!' })
    ).body.data.token;

    // Supplier inventory: 5 exact bearings, 3 FAG alternatives, 4 unverified bearings
    bearingItem = await InventoryItem.create({
      organizationId: supplierOrg._id,
      partName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      condition: 'new',
      quantity: 5,
      reservedQuantity: 0,
      unit: 'pcs',
      price: 1450,
      availability: true,
    });

    altBearingItem = await InventoryItem.create({
      organizationId: supplierOrg._id,
      partName: 'FAG 6205-2RSR Deep Groove Ball Bearing',
      partNumber: '6205-2RSR',
      manufacturer: 'FAG',
      category: 'Bearing',
      specifications: {
        inner_diameter: '25mm',
        outer_diameter: '52mm',
        width: '15mm',
        seal_type: '2RSR',
        compatible_part_numbers: ['6205-2RS1'],
      },
      condition: 'new',
      quantity: 3,
      reservedQuantity: 0,
      unit: 'pcs',
      price: 1350,
      availability: true,
    });

    unverifiedBearingItem = await InventoryItem.create({
      organizationId: supplierOrg._id,
      partName: 'NSK 6205 Unverified Bearing',
      partNumber: '6205',
      manufacturer: 'NSK',
      category: 'Bearing',
      specifications: {},
      condition: 'new',
      quantity: 4,
      reservedQuantity: 0,
      unit: 'pcs',
      price: 980,
      availability: true,
    });

    // Confirmed emergency requests for Factory A (qty 2) and Factory B (qty 2)
    const reqA = await EmergencyRequest.create({
      requesterOrganizationId: factoryAOrg._id,
      createdBy: factoryAUser._id,
      breakdownDescription: 'Factory A spindle bearing SKF 6205-2RS1 failed, need 2.',
      category: 'Bearing',
      componentName: 'Spindle Bearing',
      manufacturer: 'SKF',
      partNumber: '6205-2RS1',
      quantity: 2,
      maximumDistanceKm: 25,
      location: factoryAOrg.location,
      status: 'confirmed',
      confirmedBy: factoryAUser._id,
      confirmedAt: new Date(),
      confirmedRequirements: {
        componentName: 'Spindle Bearing',
        category: 'Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        quantity: 2,
        specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
        eligibleForCompatibilityMatching: true,
      },
    });
    reqAId = reqA._id.toString();

    const reqB = await EmergencyRequest.create({
      requesterOrganizationId: factoryBOrg._id,
      createdBy: factoryBUser._id,
      breakdownDescription: 'Factory B spindle bearing SKF 6205-2RS1 failed, need 2.',
      category: 'Bearing',
      componentName: 'Spindle Bearing',
      manufacturer: 'SKF',
      partNumber: '6205-2RS1',
      quantity: 2,
      maximumDistanceKm: 25,
      location: factoryBOrg.location,
      status: 'confirmed',
      confirmedBy: factoryBUser._id,
      confirmedAt: new Date(),
      confirmedRequirements: {
        componentName: 'Spindle Bearing',
        category: 'Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        quantity: 2,
        specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
        eligibleForCompatibilityMatching: true,
      },
    });
    reqBId = reqB._id.toString();

    // Generate Phase 4 matches for both requests
    const matchARes = await request(app)
      .post(`/api/emergency-requests/${reqAId}/matches`)
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({ radiusKm: 25 });
    assert.equal(matchARes.status, 201);
    exactMatchAId = matchARes.body.data.matches.find((m) => m.partNumber === '6205-2RS1')._id;
    unverifiedMatchAId = matchARes.body.data.unverifiedAlternatives[0]._id;

    const matchBRes = await request(app)
      .post(`/api/emergency-requests/${reqBId}/matches`)
      .set('Authorization', `Bearer ${factoryBToken}`)
      .send({ radiusKm: 25 });
    assert.equal(matchBRes.status, 201);
    exactMatchBId = matchBRes.body.data.matches.find((m) => m.partNumber === '6205-2RS1')._id;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it('discovers eligible suppliers with live quantities, filtering, sorting, and no fabricated ETA', async () => {
    const res = await request(app)
      .get(`/api/emergency-requests/${reqAId}/suppliers?supplierType=dealer&sortBy=distance&sortOrder=asc`)
      .set('Authorization', `Bearer ${factoryAToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.suppliers.length, 2); // SKF exact + FAG compatible_alternative
    assert.equal(res.body.data.unverifiedSuppliers.length, 1);
    const s0 = res.body.data.suppliers[0];
    assert.equal(s0.organizationName, 'Supplier Bearings Co');
    assert.equal(s0.deliveryEtaStatus, 'unavailable');
    assert.equal(s0.physicalConfirmationStatus, 'unconfirmed');
    assert.equal(s0.location.coordinates.length, 2);

    // Cross-org supplier discovery is forbidden
    const crossRes = await request(app)
      .get(`/api/emergency-requests/${reqAId}/suppliers`)
      .set('Authorization', `Bearer ${supplierToken}`);
    assert.equal(crossRes.status, 403);
  });

  it('rejects unauthenticated, incompatible, unverified-without-approval, self, and over-quantity reservations', async () => {
    const noAuth = await request(app).post('/api/reservations').send({});
    assert.equal(noAuth.status, 401);

    // Unverified alternative requires explicit engineeringApprovalConfirmed: true
    const unverifiedFail = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({
        emergencyRequestId: reqAId,
        matchResultId: unverifiedMatchAId,
        requestedQuantity: 1,
      });
    assert.equal(unverifiedFail.status, 400);
    assert.equal(unverifiedFail.body.error.code, 'ENGINEERING_APPROVAL_REQUIRED');

    // Incompatible match record rejected
    const badMatch = await MatchResult.create({
      emergencyRequestId: reqAId,
      requestCode: 'ER-20261218-TEST00',
      requesterOrganizationId: factoryAOrg._id,
      inventoryItemId: bearingItem._id,
      supplierOrganizationId: supplierOrg._id,
      supplierName: supplierOrg.name,
      supplierType: supplierOrg.type,
      supplierVerificationStatus: 'verified',
      supplierLocation: supplierOrg.location,
      partName: 'Bad Match',
      category: 'Bearing',
      condition: 'new',
      compatibilityClassification: 'incompatible',
      isRecommended: false,
      requiresEngineeringApproval: false,
      rankingScore: 0,
      distanceKm: 1,
      availableQuantity: 5,
      requiredQuantity: 2,
      explanation: 'Incompatible',
      confirmedRequirementsHash: 'h',
      eligibleInventoryHash: 'h',
    });
    const incRes = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({
        emergencyRequestId: reqAId,
        matchResultId: badMatch._id.toString(),
        requestedQuantity: 1,
      });
    assert.equal(incRes.status, 400);
    assert.equal(incRes.body.error.code, 'INCOMPATIBLE_COMPONENT');
    await MatchResult.deleteOne({ _id: badMatch._id });

    // Self-reservation blocked
    const selfMatch = await MatchResult.create({
      emergencyRequestId: reqAId,
      requestCode: 'ER-20261218-TEST01',
      requesterOrganizationId: factoryAOrg._id,
      inventoryItemId: bearingItem._id,
      supplierOrganizationId: factoryAOrg._id,
      supplierName: factoryAOrg.name,
      supplierType: factoryAOrg.type,
      supplierVerificationStatus: 'verified',
      supplierLocation: factoryAOrg.location,
      partName: 'Self Item',
      category: 'Bearing',
      condition: 'new',
      compatibilityClassification: 'exact',
      isRecommended: true,
      requiresEngineeringApproval: false,
      rankingScore: 90,
      distanceKm: 0,
      availableQuantity: 5,
      requiredQuantity: 2,
      explanation: 'Self',
      confirmedRequirementsHash: 'h',
      eligibleInventoryHash: 'h',
    });
    const selfRes = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({
        emergencyRequestId: reqAId,
        matchResultId: selfMatch._id.toString(),
        requestedQuantity: 1,
      });
    assert.equal(selfRes.status, 400);
    assert.equal(selfRes.body.error.code, 'SELF_RESERVATION_NOT_ALLOWED');
    await MatchResult.deleteOne({ _id: selfMatch._id });

    // Insufficient stock rejected (5 available, 9 requested)
    const overQty = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({
        emergencyRequestId: reqAId,
        matchResultId: exactMatchAId,
        requestedQuantity: 9,
      });
    assert.equal(overQty.status, 409);
    assert.equal(overQty.body.error.code, 'INSUFFICIENT_STOCK');
  });

  it('enforces idempotency, duplicate prevention, physical confirmation gate, discrepancy safety, and atomic accept/cancel release', async () => {
    // 1. Create reservation with idempotency key (pending does NOT lock stock)
    const create1 = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .set('Idempotency-Key', 'idem-key-001')
      .send({
        emergencyRequestId: reqAId,
        matchResultId: exactMatchAId,
        requestedQuantity: 2,
        requesterNotes: 'Need 2 bearings',
      });
    assert.equal(create1.status, 201);
    const resvId = create1.body.data.reservation._id;
    assert.equal(create1.body.data.reservation.status, 'pending');
    assert.equal(create1.body.data.reservation.reservedQuantity, 0);

    // Stock must still have reservedQuantity === 0 while pending
    let itemDoc = await InventoryItem.findById(bearingItem._id);
    assert.equal(itemDoc.reservedQuantity, 0);

    // Replay with same Idempotency-Key returns same reservation with 200
    const replay = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .set('Idempotency-Key', 'idem-key-001')
      .send({
        emergencyRequestId: reqAId,
        matchResultId: exactMatchAId,
        requestedQuantity: 2,
      });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.data.idempotentReplay, true);
    assert.equal(replay.body.data.reservation._id, resvId);

    // Duplicate active reservation without matching idempotency key -> 409
    const dupRes = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({
        emergencyRequestId: reqAId,
        matchResultId: exactMatchAId,
        requestedQuantity: 2,
      });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_ACTIVE_RESERVATION');

    // Acceptance BEFORE physical confirmation must be blocked
    const prematureAccept = await request(app)
      .post(`/api/reservations/${resvId}/accept`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({});
    assert.equal(prematureAccept.status, 409);
    assert.equal(prematureAccept.body.error.code, 'PHYSICAL_CONFIRMATION_REQUIRED');

    // Cross-organization RBAC checks
    const requesterConfirm = await request(app)
      .post(`/api/reservations/${resvId}/confirm-stock`)
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({ isAvailable: true, confirmedAvailableQuantity: 5 });
    assert.equal(requesterConfirm.status, 403);

    const thirdView = await request(app)
      .get(`/api/reservations/${resvId}`)
      .set('Authorization', `Bearer ${thirdPartyToken}`);
    assert.equal(thirdView.status, 403);

    const supplierCancel = await request(app)
      .post(`/api/reservations/${resvId}/cancel`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ reason: 'Unauthorized supplier cancel' });
    assert.equal(supplierCancel.status, 403);

    // Supplier physically confirms stock with discrepancy flag -> InventoryItem.quantity MUST NOT auto-change!
    const confirmRes = await request(app)
      .post(`/api/reservations/${resvId}/confirm-stock`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({
        isAvailable: true,
        confirmedAvailableQuantity: 4,
        discrepancyReported: true,
        discrepancyNotes: '1 box appears open; 4 sealed boxes confirmed',
      });
    assert.equal(confirmRes.status, 200);
    itemDoc = await InventoryItem.findById(bearingItem._id);
    assert.equal(itemDoc.quantity, 5); // Unchanged!

    // Supplier accepts -> atomically reserves 2 of 5 (3 left available)
    const acceptRes = await request(app)
      .post(`/api/reservations/${resvId}/accept`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ reservedQuantity: 2 });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.body.data.reservation.status, 'accepted');
    assert.equal(acceptRes.body.data.reservation.reservedQuantity, 2);

    itemDoc = await InventoryItem.findById(bearingItem._id);
    assert.equal(itemDoc.quantity, 5);
    assert.equal(itemDoc.reservedQuantity, 2);

    // Repeated acceptance must fail with 409
    const repeatAccept = await request(app)
      .post(`/api/reservations/${resvId}/accept`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({});
    assert.equal(repeatAccept.status, 409);

    // Existing Phase 2 inventory API cannot reduce quantity below reservedQuantity (2)
    const unsafeReduce = await request(app)
      .patch(`/api/inventory/${bearingItem._id}/stock`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ quantity: 1 });
    assert.equal(unsafeReduce.status, 409);

    // Requester cancels concurrently twice -> only ONE succeeds, stock released exactly once!
    const [cancel1, cancel2] = await Promise.all([
      request(app)
        .post(`/api/reservations/${resvId}/cancel`)
        .set('Authorization', `Bearer ${factoryAToken}`)
        .send({ reason: 'Found spare' }),
      request(app)
        .post(`/api/reservations/${resvId}/cancel`)
        .set('Authorization', `Bearer ${factoryAToken}`)
        .send({ reason: 'Duplicate cancel' }),
    ]);

    const cancelStatuses = [cancel1.status, cancel2.status].sort();
    assert.deepEqual(cancelStatuses, [200, 409]);

    itemDoc = await InventoryItem.findById(bearingItem._id);
    assert.equal(itemDoc.quantity, 5);
    assert.equal(itemDoc.reservedQuantity, 0);

    // Verify immutable audit history recorded creation, physical confirm, reserve, accept, release, cancel
    const histRes = await request(app)
      .get(`/api/reservations/${resvId}/history`)
      .set('Authorization', `Bearer ${factoryAToken}`);
    assert.equal(histRes.status, 200);
    const events = histRes.body.data.history.map((h) => h.eventType);
    assert.ok(events.includes('RESERVATION_CREATED'));
    assert.ok(events.includes('STOCK_PHYSICALLY_CONFIRMED'));
    assert.ok(events.includes('INVENTORY_RESERVED'));
    assert.ok(events.includes('RESERVATION_ACCEPTED'));
    assert.ok(events.includes('INVENTORY_RELEASED'));
    assert.ok(events.includes('RESERVATION_CANCELLED'));
  });

  it('prevents concurrent overbooking when two requesters compete for remaining stock', async () => {
    // Temporarily set supplier item stock to 2 (0 reserved -> 2 available)
    await InventoryItem.findByIdAndUpdate(bearingItem._id, { quantity: 2, reservedQuantity: 0 });

    const rA = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({ emergencyRequestId: reqAId, matchResultId: exactMatchAId, requestedQuantity: 2 });
    const rB = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryBToken}`)
      .send({ emergencyRequestId: reqBId, matchResultId: exactMatchBId, requestedQuantity: 2 });

    assert.equal(rA.status, 201);
    assert.equal(rB.status, 201);
    const idA = rA.body.data.reservation._id;
    const idB = rB.body.data.reservation._id;

    // Supplier physically confirms both
    await request(app)
      .post(`/api/reservations/${idA}/confirm-stock`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ isAvailable: true, confirmedAvailableQuantity: 2 });
    await request(app)
      .post(`/api/reservations/${idB}/confirm-stock`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ isAvailable: true, confirmedAvailableQuantity: 2 });

    // Accept both concurrently -> strictly ONE may succeed!
    const [accA, accB] = await Promise.all([
      request(app)
        .post(`/api/reservations/${idA}/accept`)
        .set('Authorization', `Bearer ${supplierToken}`)
        .send({ reservedQuantity: 2 }),
      request(app)
        .post(`/api/reservations/${idB}/accept`)
        .set('Authorization', `Bearer ${supplierToken}`)
        .send({ reservedQuantity: 2 }),
    ]);

    const sortedStatuses = [accA.status, accB.status].sort();
    assert.deepEqual(sortedStatuses, [200, 409]);

    const itemAfter = await InventoryItem.findById(bearingItem._id);
    assert.equal(itemAfter.quantity, 2);
    assert.equal(itemAfter.reservedQuantity, 2);

    // Fulfill the winning reservation -> quantity becomes 0, reservedQuantity becomes 0
    const winnerId = accA.status === 200 ? idA : idB;
    const loserId = accA.status === 200 ? idB : idA;

    const fulfillRes = await request(app)
      .post(`/api/reservations/${winnerId}/fulfill`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ notes: 'Dispatched 2 pcs' });
    assert.equal(fulfillRes.status, 200);
    assert.equal(fulfillRes.body.data.reservation.status, 'fulfilled');

    const itemAfterFulfill = await InventoryItem.findById(bearingItem._id);
    assert.equal(itemAfterFulfill.quantity, 0);
    assert.equal(itemAfterFulfill.reservedQuantity, 0);

    // Phase 4 refresh must now exclude the depleted item!
    const refreshA = await request(app)
      .post(`/api/emergency-requests/${reqAId}/matches/refresh`)
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({ radiusKm: 25 });
    assert.equal(refreshA.status, 200);
    assert.equal(
      refreshA.body.data.matches.some((m) => m.inventoryItemId === bearingItem._id.toString()),
      false
    );

    // Clean up loser pending reservation via supplier rejection
    const rejectLoser = await request(app)
      .post(`/api/reservations/${loserId}/reject`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ reason: 'Stock allocated to earlier emergency' });
    assert.equal(rejectLoser.status, 200);

    // Restore stock to 5 for subsequent tests
    await InventoryItem.findByIdAndUpdate(bearingItem._id, { quantity: 5, reservedQuantity: 0 });
    // Refresh matches so exactMatchAId points to latest MatchResult including bearingItem
    const refreshed = await request(app)
      .post(`/api/emergency-requests/${reqAId}/matches/refresh`)
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({ radiusKm: 25 });
    exactMatchAId = refreshed.body.data.matches.find((m) => m.partNumber === '6205-2RS1')._id;
  });

  it('supports suggest-alternative without auto-approval, handles expiration & worker restart recovery without double release', async () => {
    const createRes = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({
        emergencyRequestId: reqAId,
        matchResultId: exactMatchAId,
        requestedQuantity: 2,
      });
    assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
    const resvId = createRes.body.data.reservation._id;

    // Supplier suggests FAG alternative -> status stays pending, stock NOT locked
    const altRes = await request(app)
      .post(`/api/reservations/${resvId}/suggest-alternative`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({
        suggestedInventoryItemId: altBearingItem._id.toString(),
        notes: 'FAG 6205-2RSR available immediately',
      });
    assert.equal(altRes.status, 200);
    assert.equal(altRes.body.data.reservation.status, 'pending');
    assert.equal(altRes.body.data.reservation.alternativeSuggestions.length, 1);

    // Confirm and accept reservation (holds 2 of 5 -> 3 left)
    await request(app)
      .post(`/api/reservations/${resvId}/confirm-stock`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ isAvailable: true, confirmedAvailableQuantity: 5 });
    await request(app)
      .post(`/api/reservations/${resvId}/accept`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ reservedQuantity: 2 });

    // Force hold expiration in the past and run two expiration workers concurrently -> releases once!
    await Reservation.findByIdAndUpdate(resvId, {
      expiresAt: new Date(Date.now() - 10_000),
      holdExpiresAt: new Date(Date.now() - 10_000),
    });

    const [w1, w2] = await Promise.all([
      expireOverdueReservations(new Date()),
      expireOverdueReservations(new Date()),
    ]);
    assert.equal(w1.expiredAcceptedCount + w2.expiredAcceptedCount, 1);

    const itemAfterExp = await InventoryItem.findById(bearingItem._id);
    assert.equal(itemAfterExp.reservedQuantity, 0);

    const expiredDoc = await Reservation.findById(resvId);
    assert.equal(expiredDoc.status, 'expired');
    assert.equal(expiredDoc.inventoryHoldState, 'released');

    // Create an expired pending reservation and verify accept is rejected as expired
    const pendingRes = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({
        emergencyRequestId: reqAId,
        matchResultId: exactMatchAId,
        requestedQuantity: 1,
      });
    const pendingId = pendingRes.body.data.reservation._id;
    await request(app)
      .post(`/api/reservations/${pendingId}/confirm-stock`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ isAvailable: true, confirmedAvailableQuantity: 5 });
    await Reservation.findByIdAndUpdate(pendingId, {
      expiresAt: new Date(Date.now() - 5_000),
    });
    const expAccept = await request(app)
      .post(`/api/reservations/${pendingId}/accept`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({});
    assert.equal(expAccept.status, 409);
    assert.equal(expAccept.body.error.code, 'RESERVATION_EXPIRED');

    // Simulate a server crash during 'holding' transition and verify worker restart recovery
    const crashResv = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${factoryAToken}`)
      .send({
        emergencyRequestId: reqAId,
        matchResultId: exactMatchAId,
        requestedQuantity: 2,
      });
    const crashId = crashResv.body.data.reservation._id;
    await Reservation.findByIdAndUpdate(crashId, {
      inventoryHoldState: 'holding',
      holdTransitionAt: new Date(Date.now() - 120_000),
    });
    await InventoryItem.findByIdAndUpdate(bearingItem._id, { reservedQuantity: 2 });

    const recovered = await recoverExpiredReservations(new Date());
    assert.ok(recovered.reconciledCount >= 1);
    const recoveredDoc = await Reservation.findById(crashId);
    assert.equal(recoveredDoc.inventoryHoldState, 'none');
    const reconciledItem = await InventoryItem.findById(bearingItem._id);
    assert.equal(reconciledItem.reservedQuantity, 0);
  });
});

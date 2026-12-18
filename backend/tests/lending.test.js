import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tether_lending_test';
process.env.JWT_SECRET = 'tether-phase6-test-secret';

const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { Organization } = await import('../src/models/Organization.js');
const { InventoryItem } = await import('../src/models/InventoryItem.js');
const { EmergencyRequest } = await import('../src/models/EmergencyRequest.js');
const { Reservation } = await import('../src/models/Reservation.js');
const { LendingAgreement } = await import('../src/models/LendingAgreement.js');
const { Notification } = await import('../src/models/Notification.js');
const { expireOverdueReservations } = await import('../src/services/reservationExpirationWorker.js');
const {
  processLendingDeadlines,
  reconcileInterruptedLendingOperations,
} = await import('../src/services/lending/lendingDeadlineWorker.js');
const { assessLenderInventorySafety } = await import(
  '../src/services/lending/inventorySafetyService.js'
);

const app = createApp();

describe('Phase 6 — Replacement-Backed Lending, Risk Engine & Inventory Safety', () => {
  let borrowerToken;
  let lenderToken;
  let thirdToken;
  let adminToken;

  let borrowerOrg;
  let lenderOrg;
  let thirdOrg;

  let borrowerUser;
  let lenderUser;

  let bearingItem;
  let emergencyReqId;
  let exactMatchId;

  async function createAcceptedReservation(qty = 2, itemDoc = bearingItem) {
    // Ensure fresh match exists
    const mRes = await request(app)
      .post(`/api/emergency-requests/${emergencyReqId}/matches/refresh`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ radiusKm: 25 });
    const match = mRes.body.data.matches.find(
      (m) => m.inventoryItemId === itemDoc._id.toString()
    );
    assert.ok(match, 'Expected matching supplier item');

    const rCreate = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        emergencyRequestId: emergencyReqId,
        matchResultId: match._id,
        requestedQuantity: qty,
        reservationType: 'lending_candidate',
      });
    assert.equal(rCreate.status, 201, JSON.stringify(rCreate.body));
    const resvId = rCreate.body.data.reservation._id;

    const conf = await request(app)
      .post(`/api/reservations/${resvId}/confirm-stock`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ isAvailable: true, confirmedAvailableQuantity: itemDoc.quantity });
    assert.equal(conf.status, 200);

    const acc = await request(app)
      .post(`/api/reservations/${resvId}/accept`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ reservedQuantity: qty });
    assert.equal(acc.status, 200);

    return resvId;
  }

  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    await Promise.all([
      Organization.createIndexes(),
      Reservation.createIndexes(),
      LendingAgreement.createIndexes(),
      Notification.createIndexes(),
    ]);

    borrowerOrg = await Organization.create({
      name: 'Factory A Borrower',
      type: 'factory',
      address: 'Plot A-10, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [78.9902, 21.0955] },
      contact: { phone: '+91-712-1000010', email: 'borrower@tether.test' },
      verificationStatus: 'verified',
    });

    lenderOrg = await Organization.create({
      name: 'Factory B Lender',
      type: 'factory',
      address: 'Plot B-20, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [78.9854, 21.0918] },
      contact: { phone: '+91-712-1000020', email: 'lender@tether.test' },
      verificationStatus: 'verified',
    });

    thirdOrg = await Organization.create({
      name: 'Third Party Factory',
      type: 'factory',
      address: 'Plot C-30, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [79.0031, 21.0884] },
      contact: { phone: '+91-712-1000030', email: 'third@tether.test' },
      verificationStatus: 'verified',
    });

    const hash = await bcrypt.hash('Password123!', 10);
    borrowerUser = await User.create({
      name: 'Borrower Admin',
      email: 'borrower@tether.test',
      passwordHash: hash,
      role: 'org_admin',
      organizationId: borrowerOrg._id,
    });
    lenderUser = await User.create({
      name: 'Lender Admin',
      email: 'lender@tether.test',
      passwordHash: hash,
      role: 'org_admin',
      organizationId: lenderOrg._id,
    });
    await User.create({
      name: 'Third Admin',
      email: 'third@tether.test',
      passwordHash: hash,
      role: 'org_admin',
      organizationId: thirdOrg._id,
    });
    await User.create({
      name: 'Platform Admin',
      email: 'admin@tether.test',
      passwordHash: hash,
      role: 'admin',
      organizationId: null,
    });

    borrowerToken = (
      await request(app).post('/api/auth/login').send({ email: 'borrower@tether.test', password: 'Password123!' })
    ).body.data.token;
    lenderToken = (
      await request(app).post('/api/auth/login').send({ email: 'lender@tether.test', password: 'Password123!' })
    ).body.data.token;
    thirdToken = (
      await request(app).post('/api/auth/login').send({ email: 'third@tether.test', password: 'Password123!' })
    ).body.data.token;
    adminToken = (
      await request(app).post('/api/auth/login').send({ email: 'admin@tether.test', password: 'Password123!' })
    ).body.data.token;

    // Lender has 5 matching SKF 6205-2RS1 bearings, minimumSafetyStock = 2
    bearingItem = await InventoryItem.create({
      organizationId: lenderOrg._id,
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
      estimatedValue: 1450,
      availability: true,
      minimumSafetyStock: 2,
      enforceSafetyStockHardLimit: true,
      criticality: 'standard',
    });

    const reqDoc = await EmergencyRequest.create({
      requesterOrganizationId: borrowerOrg._id,
      createdBy: borrowerUser._id,
      breakdownDescription: 'Need 2 SKF 6205-2RS1 spindle bearings urgently.',
      category: 'Bearing',
      componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
      manufacturer: 'SKF',
      partNumber: '6205-2RS1',
      quantity: 2,
      maximumDistanceKm: 25,
      location: borrowerOrg.location,
      status: 'confirmed',
      confirmedBy: borrowerUser._id,
      confirmedAt: new Date(),
      confirmedRequirements: {
        componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
        category: 'Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        quantity: 2,
        specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
        eligibleForCompatibilityMatching: true,
      },
    });
    emergencyReqId = reqDoc._id.toString();

    const mRes = await request(app)
      .post(`/api/emergency-requests/${emergencyReqId}/matches`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ radiusKm: 25 });
    exactMatchId = mRes.body.data.matches[0]._id;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it('evaluates lender inventory safety accurately without double-counting the current reservation', async () => {
    // Total = 10, Reserved = 3 (including 2 for this agreement), minSafetyStock = 4 -> available = 7, margin = +3 (SAFE)
    const testItem = await InventoryItem.create({
      organizationId: lenderOrg._id,
      partName: 'Safety Math Test Bearing',
      partNumber: '6208-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      quantity: 10,
      reservedQuantity: 3,
      minimumSafetyStock: 4,
      enforceSafetyStockHardLimit: true,
    });

    const safety = await assessLenderInventorySafety({
      inventoryItemId: testItem._id,
      lendingQuantity: 2,
      alreadyReservedForThisAgreement: 2,
    });

    assert.equal(safety.currentStock, 10);
    assert.equal(safety.availableStock, 7);
    assert.equal(safety.projectedUnreservedAfterDispatch, 7);
    assert.equal(safety.safetyMargin, 3);
    assert.equal(safety.safetyClassification, 'SAFE');
    assert.equal(safety.blocksActivation, false);

    await InventoryItem.deleteOne({ _id: testItem._id });
  });

  it('rejects unaccepted reservations, duplicates, unauthorized access, revision version mismatch, and unsafe hard limits', async () => {
    // Pending (unaccepted) reservation cannot create lending agreement
    const pendingResv = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        emergencyRequestId: emergencyReqId,
        matchResultId: exactMatchId,
        requestedQuantity: 2,
      });
    const pendingId = pendingResv.body.data.reservation._id;

    const failCreate = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        reservationId: pendingId,
        replacementDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      });
    assert.equal(failCreate.status, 409);
    assert.equal(failCreate.body.error.code, 'RESERVATION_NOT_ACCEPTED');

    // Clean up pending reservation
    await request(app)
      .post(`/api/reservations/${pendingId}/cancel`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({});

    // Create accepted reservation (holds 2 of 5 -> 3 unreserved left; minSafetyStock = 2 -> SAFE)
    const resvId = await createAcceptedReservation(2);

    // Non-reusable component cannot use original_return
    const badMethod = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        reservationId: resvId,
        replacementDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        isReusableComponent: false,
        replacementTerms: { method: 'original_return' },
      });
    assert.equal(badMethod.status, 400);
    assert.equal(badMethod.body.error.code, 'NON_RETURNABLE_COMPONENT');

    // Valid agreement creation
    const created = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        reservationId: resvId,
        replacementDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        replacementTerms: { method: 'identical_new', allowApprovedEquivalent: true },
      });
    assert.equal(created.status, 201);
    const agId = created.body.data.agreement._id;

    // New borrower with 0 history must get INSUFFICIENT_HISTORY with neutral score & low confidence
    const riskSnap = created.body.data.agreement.riskAssessmentSnapshot;
    assert.equal(riskSnap.riskClassification, 'INSUFFICIENT_HISTORY');
    assert.equal(riskSnap.dataConfidence, 'low');
    assert.equal(riskSnap.historicalAgreementsCount, 0);
    assert.ok(riskSnap.riskScore >= 30 && riskSnap.riskScore <= 45);
    assert.ok(riskSnap.recommendedSafeguards.length > 0);

    // Duplicate active agreement for same reservation -> 409
    const dupAg = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        reservationId: resvId,
        replacementDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      });
    assert.equal(dupAg.status, 409);
    assert.equal(dupAg.body.error.code, 'DUPLICATE_ACTIVE_AGREEMENT');

    // Third party cross-organization access forbidden across read & mutation endpoints
    for (const [method, urlPath, body] of [
      ['get', `/api/lending-agreements/${agId}`, null],
      ['post', `/api/lending-agreements/${agId}/accept`, { agreementVersion: 1 }],
      ['post', `/api/lending-agreements/${agId}/dispatch`, {}],
      ['post', `/api/lending-agreements/${agId}/verify-replacement`, { decision: 'accept' }],
      ['post', `/api/lending-agreements/${agId}/disputes`, { reason: 'other', explanation: 'Unauthorized dispute' }],
    ]) {
      const r = await request(app)[method](urlPath).set('Authorization', `Bearer ${thirdToken}`).send(body || undefined);
      assert.equal(r.status, 403, `Expected 403 for third-party ${method.toUpperCase()} ${urlPath}`);
    }
    // Borrower cannot invoke lender-only dispatch
    const borrowerDispatch = await request(app)
      .post(`/api/lending-agreements/${agId}/dispatch`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({});
    assert.equal(borrowerDispatch.status, 403);

    // Borrower accepts v1 -> then revises terms -> v2 invalidates borrower acceptance!
    const bAcc = await request(app)
      .post(`/api/lending-agreements/${agId}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ agreementVersion: 1 });
    assert.equal(bAcc.status, 200);
    assert.equal(bAcc.body.data.agreement.borrowerAcceptance.accepted, true);

    const rev = await request(app)
      .patch(`/api/lending-agreements/${agId}`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({
        replacementDeadline: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        revisionNotes: 'Extended deadline to 7 days',
      });
    assert.equal(rev.status, 200);
    assert.equal(rev.body.data.agreement.agreementVersion, 2);
    assert.equal(rev.body.data.agreement.borrowerAcceptance.accepted, false);

    // Stale version acceptance rejected
    const staleAcc = await request(app)
      .post(`/api/lending-agreements/${agId}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ agreementVersion: 1 });
    assert.equal(staleAcc.status, 409);
    assert.equal(staleAcc.body.error.code, 'AGREEMENT_VERSION_MISMATCH');

    // Raise minimumSafetyStock to 4 (projected unreserved is 3 < 4 -> UNSAFE hard limit blocks lender accept!)
    await InventoryItem.findByIdAndUpdate(bearingItem._id, { minimumSafetyStock: 4 });
    const unsafeAcc = await request(app)
      .post(`/api/lending-agreements/${agId}/accept`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ agreementVersion: 2 });
    assert.equal(unsafeAcc.status, 409);
    assert.equal(unsafeAcc.body.error.code, 'UNSAFE_INVENTORY_BUFFER');

    // Restore safe minimumSafetyStock = 2 and cancel agreement + reservation cleanly
    await InventoryItem.findByIdAndUpdate(bearingItem._id, { minimumSafetyStock: 2 });
    await request(app)
      .post(`/api/lending-agreements/${agId}/cancel`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ reason: 'Cleanup test agreement' });
    await request(app)
      .post(`/api/reservations/${resvId}/cancel`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ reason: 'Cleanup test reservation' });
  });

  it('handles full lifecycle: mutual acceptance, hold protection, atomic dispatch, partial replacement, incompatible rejection, stock restoration, and duplicate credit prevention', async () => {
    const resvId = await createAcceptedReservation(2);

    const created = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        reservationId: resvId,
        replacementDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        replacementTerms: { method: 'identical_new', allowApprovedEquivalent: true },
      });
    const agId = created.body.data.agreement._id;

    // Mutual acceptance activates agreement & transfers reservation hold to `agreement_controlled`
    await request(app)
      .post(`/api/lending-agreements/${agId}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ agreementVersion: 1 });
    const activated = await request(app)
      .post(`/api/lending-agreements/${agId}/accept`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ agreementVersion: 1 });
    assert.equal(activated.status, 200);
    assert.equal(activated.body.data.agreement.status, 'active');

    // Verify Phase 5 expiry worker does NOT release `agreement_controlled` hold even if reservation expiresAt passes!
    await Reservation.findByIdAndUpdate(resvId, { expiresAt: new Date(Date.now() - 10_000) });
    const p5Exp = await expireOverdueReservations(new Date());
    assert.equal(p5Exp.expiredAcceptedCount, 0);
    const resvStillActive = await Reservation.findById(resvId);
    assert.equal(resvStillActive.inventoryHoldState, 'agreement_controlled');

    // Concurrent duplicate dispatch -> strictly ONE succeeds, stock becomes total=3, reserved=0!
    const [d1, d2] = await Promise.all([
      request(app)
        .post(`/api/lending-agreements/${agId}/dispatch`)
        .set('Authorization', `Bearer ${lenderToken}`)
        .send({ dispatchReference: 'CH-1' }),
      request(app)
        .post(`/api/lending-agreements/${agId}/dispatch`)
        .set('Authorization', `Bearer ${lenderToken}`)
        .send({ dispatchReference: 'CH-2' }),
    ]);
    assert.deepEqual([d1.status, d2.status].sort(), [200, 409]);

    let item = await InventoryItem.findById(bearingItem._id);
    assert.equal(item.quantity, 3);
    assert.equal(item.reservedQuantity, 0);

    // Borrower confirms receipt & records replacement commitment
    const rcpt = await request(app)
      .post(`/api/lending-agreements/${agId}/confirm-receipt`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ receivedQuantity: 2 });
    assert.equal(rcpt.status, 200);
    assert.equal(rcpt.body.data.agreement.status, 'received');

    const comm = await request(app)
      .post(`/api/lending-agreements/${agId}/replacement`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        method: 'identical_new',
        purchaseReference: 'PO-1001',
        supplierOrDealerReference: 'SKF Dealer',
      });
    assert.equal(comm.status, 200);
    assert.equal(comm.body.data.agreement.status, 'replacement_pending');

    // 1) Incompatible replacement (6205-ZZ) -> cannot be accepted; must be rejected!
    const badRepl = await request(app)
      .post(`/api/lending-agreements/${agId}/replacement-dispatch`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        quantity: 1,
        componentName: 'SKF 6205-ZZ',
        manufacturer: 'SKF',
        partNumber: '6205-ZZ',
        category: 'Bearing',
        specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: 'ZZ' },
      });
    const badDelId = badRepl.body.data.agreement.replacementDeliveries.slice(-1)[0].deliveryId;
    await request(app)
      .post(`/api/lending-agreements/${agId}/replacement-receipt`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ deliveryId: badDelId, receivedQuantity: 1 });

    const attemptAcceptBad = await request(app)
      .post(`/api/lending-agreements/${agId}/verify-replacement`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ deliveryId: badDelId, decision: 'accept' });
    assert.equal(attemptAcceptBad.status, 400);
    assert.equal(attemptAcceptBad.body.error.code, 'INCOMPATIBLE_REPLACEMENT');

    const rejectBad = await request(app)
      .post(`/api/lending-agreements/${agId}/verify-replacement`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ deliveryId: badDelId, decision: 'reject', rejectionReason: 'Wrong seal suffix ZZ' });
    assert.equal(rejectBad.status, 200);
    item = await InventoryItem.findById(bearingItem._id);
    assert.equal(item.quantity, 3); // Unchanged!

    // 2) Partial delivery #1 (1 exact SKF 6205-2RS1) -> concurrent verify credits ONCE -> total=4, status remains replacement_pending
    const part1 = await request(app)
      .post(`/api/lending-agreements/${agId}/replacement-dispatch`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        quantity: 1,
        componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        category: 'Bearing',
        specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      });
    const del1Id = part1.body.data.agreement.replacementDeliveries.slice(-1)[0].deliveryId;
    await request(app)
      .post(`/api/lending-agreements/${agId}/replacement-receipt`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ deliveryId: del1Id, receivedQuantity: 1 });

    const [v1a, v1b] = await Promise.all([
      request(app)
        .post(`/api/lending-agreements/${agId}/verify-replacement`)
        .set('Authorization', `Bearer ${lenderToken}`)
        .send({ deliveryId: del1Id, decision: 'accept', acceptedQuantity: 1 }),
      request(app)
        .post(`/api/lending-agreements/${agId}/verify-replacement`)
        .set('Authorization', `Bearer ${lenderToken}`)
        .send({ deliveryId: del1Id, decision: 'accept', acceptedQuantity: 1 }),
    ]);
    assert.deepEqual([v1a.status, v1b.status].sort(), [200, 409]);

    item = await InventoryItem.findById(bearingItem._id);
    assert.equal(item.quantity, 4);

    // 3) Partial delivery #2 (1 exact SKF 6205-2RS1) -> total returns to 5, agreement completes!
    const part2 = await request(app)
      .post(`/api/lending-agreements/${agId}/replacement-dispatch`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        quantity: 1,
        componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        category: 'Bearing',
        specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      });
    const del2Id = part2.body.data.agreement.replacementDeliveries.slice(-1)[0].deliveryId;
    await request(app)
      .post(`/api/lending-agreements/${agId}/replacement-receipt`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ deliveryId: del2Id, receivedQuantity: 1 });

    const v2 = await request(app)
      .post(`/api/lending-agreements/${agId}/verify-replacement`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ deliveryId: del2Id, decision: 'accept', acceptedQuantity: 1 });
    assert.equal(v2.status, 200);
    assert.equal(v2.body.data.agreement.status, 'completed');
    assert.equal(v2.body.data.agreement.completedOnTime, true);

    item = await InventoryItem.findById(bearingItem._id);
    assert.equal(item.quantity, 5);
    assert.equal(item.reservedQuantity, 0);

    // Verify borrower reliability history reflects 1 completed on-time agreement
    const relRes = await request(app)
      .get(`/api/organizations/${borrowerOrg._id}/reliability`)
      .set('Authorization', `Bearer ${lenderToken}`);
    assert.equal(relRes.status, 200);
    assert.equal(relRes.body.data.reliability.completedAgreements, 1);
    assert.equal(relRes.body.data.reliability.onTimeReplacementCount, 1);
  });

  it('handles deadline reminders, overdue detection, dispute lifecycle, reservation expiry during negotiation, and interrupted operation recovery', async () => {
    // 1. Reservation expiry during agreement negotiation
    const expResvId = await createAcceptedReservation(1);
    const expAg = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        reservationId: expResvId,
        replacementDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      });
    const expAgId = expAg.body.data.agreement._id;
    await Reservation.findByIdAndUpdate(expResvId, { expiresAt: new Date(Date.now() - 5000) });
    const acceptExpiredResv = await request(app)
      .post(`/api/lending-agreements/${expAgId}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ agreementVersion: 1 });
    assert.equal(acceptExpiredResv.status, 409);
    assert.equal(acceptExpiredResv.body.error.code, 'RESERVATION_EXPIRED');

    // Clean up cancelled negotiation agreement
    await request(app)
      .post(`/api/lending-agreements/${expAgId}/cancel`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({});

    // 2. Active dispatched agreement -> reminder -> overdue -> dispute -> resolve -> interrupted lock recovery
    const resvId = await createAcceptedReservation(1);
    const agRes = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        reservationId: resvId,
        replacementDeadline: new Date(Date.now() + 10 * 3_600_000).toISOString(), // 10h away (< 24h reminder window)
      });
    const agId = agRes.body.data.agreement._id;
    await request(app)
      .post(`/api/lending-agreements/${agId}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ agreementVersion: 1 });
    await request(app)
      .post(`/api/lending-agreements/${agId}/accept`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ agreementVersion: 1 });
    await request(app)
      .post(`/api/lending-agreements/${agId}/dispatch`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({});

    // Run deadline worker twice concurrently -> reminder sent strictly once
    const [rem1, rem2] = await Promise.all([
      processLendingDeadlines(new Date()),
      processLendingDeadlines(new Date()),
    ]);
    assert.equal(rem1.remindersSent + rem2.remindersSent, 1);

    // Move deadline into the past and run worker TWICE concurrently -> marked overdue strictly once, no duplicate alerts!
    await LendingAgreement.findByIdAndUpdate(agId, {
      replacementDeadline: new Date(Date.now() - 3_600_000),
    });
    const [ov1, ov2] = await Promise.all([
      processLendingDeadlines(new Date()),
      processLendingDeadlines(new Date()),
    ]);
    assert.equal(ov1.overdueMarked + ov2.overdueMarked, 1);

    const overdueAlertsForAg = await Notification.countDocuments({
      lendingAgreementId: agId,
      type: 'LENDING_OVERDUE',
    });
    assert.equal(overdueAlertsForAg, 2); // Exactly 1 borrower + 1 lender alert

    const overdueList = await request(app)
      .get('/api/lending-agreements/overdue')
      .set('Authorization', `Bearer ${lenderToken}`);
    assert.equal(overdueList.status, 200);
    assert.ok(overdueList.body.data.items.some((a) => a._id === agId));

    const alertsRes = await request(app)
      .get('/api/lending-agreements/alerts')
      .set('Authorization', `Bearer ${borrowerToken}`);
    assert.equal(alertsRes.status, 200);
    assert.ok(alertsRes.body.data.alerts.length >= 2);

    // Open dispute & resolve
    const openD = await request(app)
      .post(`/api/lending-agreements/${agId}/disputes`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({
        reason: 'missed_deadline',
        explanation: 'Replacement shipment did not arrive on time',
      });
    assert.equal(openD.status, 201);
    assert.equal(openD.body.data.agreement.status, 'disputed');

    const resolveD = await request(app)
      .post(`/api/lending-agreements/${agId}/resolve-dispute`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        resolutionOutcome: 'lender_fault',
        resolutionNotes: 'Lender dock closure delayed receipt',
      });
    assert.equal(resolveD.status, 200);
    assert.equal(resolveD.body.data.agreement.hasActiveDispute, false);
    assert.equal(resolveD.body.data.agreement.lenderCausedDelay, true);

    // Simulate interrupted 'dispatching' AND interrupted replacement 'crediting' lock recovery after restart
    await LendingAgreement.findByIdAndUpdate(agId, {
      status: 'active',
      dispatchState: 'dispatching',
      dispatchTransitionAt: new Date(Date.now() - 120_000),
      replacementDeliveries: [
        {
          deliveryId: 'RD-STUCK-01',
          quantity: 1,
          componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
          manufacturer: 'SKF',
          partNumber: '6205-2RS1',
          category: 'Bearing',
          verificationStatus: 'received_pending_verification',
          creditState: 'crediting',
          creditTransitionAt: new Date(Date.now() - 120_000),
        },
      ],
    });
    const rec = await reconcileInterruptedLendingOperations(new Date());
    assert.equal(rec.reconciledCount, 2);
    const afterRec = await LendingAgreement.findById(agId);
    assert.equal(afterRec.dispatchState, 'none');
    assert.equal(afterRec.replacementDeliveries[0].creditState, 'none');

    // Clean up test agreement and restore stock to 5
    await LendingAgreement.findByIdAndUpdate(agId, { status: 'cancelled' });
    await InventoryItem.findByIdAndUpdate(bearingItem._id, { quantity: 5, reservedQuantity: 0 });
  });

  it('expires agreement-controlled inventory hold before dispatch and credits approved alternative SKU separately', async () => {
    // Part A: Agreement-controlled inventory hold expiry before dispatch
    const resvExpId = await createAcceptedReservation(2);
    const agExp = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        reservationId: resvExpId,
        replacementDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      });
    const agExpId = agExp.body.data.agreement._id;
    await request(app)
      .post(`/api/lending-agreements/${agExpId}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ agreementVersion: 1 });
    await request(app)
      .post(`/api/lending-agreements/${agExpId}/accept`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ agreementVersion: 1 });

    // Force dispatchDeadline into the past: late dispatch API blocked (409), concurrent workers release hold ONCE!
    await LendingAgreement.findByIdAndUpdate(agExpId, {
      dispatchDeadline: new Date(Date.now() - 5_000),
    });
    const lateDispatch = await request(app)
      .post(`/api/lending-agreements/${agExpId}/dispatch`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({});
    assert.equal(lateDispatch.status, 409);
    assert.equal(lateDispatch.body.error.code, 'DISPATCH_DEADLINE_EXPIRED');

    const [e1, e2] = await Promise.all([
      processLendingDeadlines(new Date()),
      processLendingDeadlines(new Date()),
    ]);
    assert.equal(e1.expiredUndispatched + e2.expiredUndispatched, 1);

    const releasedItem = await InventoryItem.findById(bearingItem._id);
    assert.equal(releasedItem.quantity, 5);
    assert.equal(releasedItem.reservedQuantity, 0);
    const expiredResv = await Reservation.findById(resvExpId);
    assert.equal(expiredResv.status, 'expired');
    assert.equal(expiredResv.inventoryHoldState, 'released');

    // Part B: Approved alternative SKU (FAG 6205-2RSR) credits a separate SKU item, NOT original SKF 6205-2RS1!
    const resvAltId = await createAcceptedReservation(1);
    const agAlt = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        reservationId: resvAltId,
        replacementDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        replacementTerms: { method: 'approved_equivalent', allowApprovedEquivalent: true },
      });
    const agAltId = agAlt.body.data.agreement._id;
    await request(app)
      .post(`/api/lending-agreements/${agAltId}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ agreementVersion: 1 });
    await request(app)
      .post(`/api/lending-agreements/${agAltId}/accept`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ agreementVersion: 1 });
    await request(app)
      .post(`/api/lending-agreements/${agAltId}/dispatch`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({});
    await request(app)
      .post(`/api/lending-agreements/${agAltId}/confirm-receipt`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ receivedQuantity: 1 });

    // Dispatch compatible alternative FAG 6205-2RSR
    const altDisp = await request(app)
      .post(`/api/lending-agreements/${agAltId}/replacement-dispatch`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({
        quantity: 1,
        componentName: 'FAG 6205-2RSR Deep Groove Ball Bearing',
        manufacturer: 'FAG',
        partNumber: '6205-2RSR',
        category: 'Bearing',
        specifications: {
          inner_diameter: '25mm',
          outer_diameter: '52mm',
          width: '15mm',
          seal_type: '2RSR',
          compatible_part_numbers: ['6205-2RS1'],
        },
      });
    const altDelId = altDisp.body.data.agreement.replacementDeliveries[0].deliveryId;
    await request(app)
      .post(`/api/lending-agreements/${agAltId}/replacement-receipt`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ deliveryId: altDelId, receivedQuantity: 1 });

    // Accepting without explicitAlternativeApproved=true must fail with 400
    const noApproval = await request(app)
      .post(`/api/lending-agreements/${agAltId}/verify-replacement`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ deliveryId: altDelId, decision: 'accept', acceptedQuantity: 1 });
    assert.equal(noApproval.status, 400);
    assert.equal(noApproval.body.error.code, 'ALTERNATIVE_APPROVAL_REQUIRED');

    // Accepting WITH explicitAlternativeApproved=true credits separate FAG SKU (original SKF stays 4, FAG gets 1!)
    const withApproval = await request(app)
      .post(`/api/lending-agreements/${agAltId}/verify-replacement`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({
        deliveryId: altDelId,
        decision: 'accept',
        acceptedQuantity: 1,
        explicitAlternativeApproved: true,
      });
    assert.equal(withApproval.status, 200);
    assert.equal(withApproval.body.data.agreement.status, 'completed');

    const origSkf = await InventoryItem.findById(bearingItem._id);
    assert.equal(origSkf.quantity, 4); // Dispatched 1 SKF, NOT credited back to SKF SKU!

    const creditedFag = await InventoryItem.findOne({
      organizationId: lenderOrg._id,
      partNumber: '6205-2RSR',
      manufacturer: 'FAG',
    });
    assert.ok(creditedFag);
    assert.equal(creditedFag.quantity, 1);
  });
});

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tether_phase7_integration_test';
process.env.JWT_SECRET = 'tether-phase7-test-secret';

const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/db.js');
const { EmergencyRequest } = await import('../src/models/EmergencyRequest.js');
const { InventoryItem } = await import('../src/models/InventoryItem.js');
const { LendingAgreement } = await import('../src/models/LendingAgreement.js');
const { Notification } = await import('../src/models/Notification.js');
const { Organization } = await import('../src/models/Organization.js');
const { Reservation } = await import('../src/models/Reservation.js');
const { User } = await import('../src/models/User.js');
const { recoverExpiredReservations } = await import('../src/services/reservationExpirationWorker.js');
const { recoverLendingMonitoring } = await import('../src/services/lending/lendingDeadlineWorker.js');

const app = createApp();

// Controlled local mock AI server for deterministic failure testing (never disrupts real Gemini)
let mockAiMode = 'unavailable'; // 'unavailable' | 'missing_key' | 'wrong_id'
let mockAiServer;
let originalAiUrl;

function startMockAiServer() {
  return new Promise((resolve) => {
    mockAiServer = http.createServer((req, res) => {
      if (req.url === '/health') {
        if (mockAiMode === 'unavailable') {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ status: 'unavailable' }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            status: 'ok',
            service: 'tether-ai-service',
            provider: 'gemini',
            model: 'gemini-3.5-flash-lite',
            api_key_configured: mockAiMode !== 'missing_key',
          })
        );
      }

      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        if (mockAiMode === 'unavailable') {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ detail: 'Simulated Gemini / FastAPI outage' }));
        }

        if (mockAiMode === 'missing_key') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(
            JSON.stringify({
              identification_source: 'RULE_BASED',
              provider_status: 'missing_api_key',
              provider_name: 'gemini',
              model_name: null,
              fallback_reason: 'AI_PROVIDER_API_KEY not configured; fell back to deterministic rules.',
              component_name: 'Industrial Bearing',
              category: 'Bearing',
              manufacturer: null,
              part_number: null,
              quantity: 1,
              extracted_specifications: {},
              missing_specifications: ['Part number', 'Inner diameter', 'Outer diameter', 'Seal type'],
              confidence: 0.45,
              evidence: [],
              alternative_candidates: [],
              clarification_questions: [
                {
                  question_id: 'q_pn',
                  field: 'part_number',
                  question: 'What is the engraved part number on the bearing?',
                  reason: 'Needed for exact matching',
                  priority: 'high',
                },
              ],
            })
          );
        }

        if (mockAiMode === 'wrong_id') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(
            JSON.stringify({
              identification_source: 'AI_PROVIDER',
              provider_status: 'ok',
              provider_name: 'gemini',
              model_name: 'gemini-3.5-flash-lite',
              component_name: 'Wrongly Identified Motor',
              category: 'Motor',
              manufacturer: 'ABB',
              part_number: 'WRONG-999',
              quantity: 1,
              extracted_specifications: {},
              missing_specifications: ['Voltage'],
              confidence: 0.55,
              evidence: [],
              alternative_candidates: [],
              clarification_questions: [],
            })
          );
        }

        res.writeHead(500);
        res.end();
      });
    });

    mockAiServer.listen(0, '127.0.0.1', () => {
      const { port } = mockAiServer.address();
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

describe('Phase 7 — End-to-End Integration, Failure Scenarios, Timeline & Dashboard', () => {
  let orgA, orgB, orgC, orgD;
  let tokenA, tokenB, tokenC, tokenD;
  let itemBExact, itemBUnsafe;

  before(async () => {
    originalAiUrl = process.env.AI_SERVICE_URL;
    process.env.AI_SERVICE_URL = await startMockAiServer();
    process.env.AI_SERVICE_MAX_RETRIES = '0';

    await connectDatabase(process.env.MONGODB_URI);
    await mongoose.connection.dropDatabase();

    const passwordHash = await bcrypt.hash('TestPass123!', 10);

    orgA = await Organization.create({
      name: 'Factory Alpha (Test)',
      type: 'factory',
      address: 'Plot 1, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [78.9902, 21.0955] },
      contact: { phone: '+91-712-1000001', email: 'a@test.local', contactPerson: 'Alpha' },
      verificationStatus: 'verified',
    });
    orgB = await Organization.create({
      name: 'Factory Beta Lender (Test)',
      type: 'factory',
      address: 'Plot 2, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [78.9975, 21.0992] },
      contact: { phone: '+91-712-1000002', email: 'b@test.local', contactPerson: 'Beta' },
      verificationStatus: 'verified',
    });
    orgC = await Organization.create({
      name: 'Factory Gamma Competitor (Test)',
      type: 'factory',
      address: 'Plot 3, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [79.001, 21.093] },
      contact: { phone: '+91-712-1000003', email: 'c@test.local', contactPerson: 'Gamma' },
      verificationStatus: 'verified',
    });
    orgD = await Organization.create({
      name: 'Factory Delta Bystander (Test)',
      type: 'factory',
      address: 'Plot 4, MIHAN, Nagpur',
      location: { type: 'Point', coordinates: [79.05, 21.05] },
      contact: { phone: '+91-712-1000004', email: 'd@test.local', contactPerson: 'Delta' },
      verificationStatus: 'verified',
    });

    await User.insertMany([
      { name: 'User A', email: 'a@test.local', passwordHash, role: 'org_admin', organizationId: orgA._id },
      { name: 'User B', email: 'b@test.local', passwordHash, role: 'org_admin', organizationId: orgB._id },
      { name: 'User C', email: 'c@test.local', passwordHash, role: 'org_admin', organizationId: orgC._id },
      { name: 'User D', email: 'd@test.local', passwordHash, role: 'org_admin', organizationId: orgD._id },
    ]);

    tokenA = (await request(app).post('/api/auth/login').send({ email: 'a@test.local', password: 'TestPass123!' })).body.data.token;
    tokenB = (await request(app).post('/api/auth/login').send({ email: 'b@test.local', password: 'TestPass123!' })).body.data.token;
    tokenC = (await request(app).post('/api/auth/login').send({ email: 'c@test.local', password: 'TestPass123!' })).body.data.token;
    tokenD = (await request(app).post('/api/auth/login').send({ email: 'd@test.local', password: 'TestPass123!' })).body.data.token;

    itemBExact = await InventoryItem.create({
      organizationId: orgB._id,
      partName: 'Deep Groove Ball Bearing 6205-2RS1',
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2RS1' },
      condition: 'new',
      quantity: 5,
      reservedQuantity: 0,
      price: 850,
      estimatedValue: 850,
      availability: true,
      minimumSafetyStock: 1,
      enforceSafetyStockHardLimit: true,
    });

    itemBUnsafe = await InventoryItem.create({
      organizationId: orgB._id,
      partName: 'Critical Spindle Bearing 6206-2RS1',
      partNumber: '6206-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { innerDiameter: '30 mm', outerDiameter: '62 mm', width: '16 mm', sealType: '2RS1' },
      condition: 'new',
      quantity: 2,
      reservedQuantity: 0,
      price: 1200,
      estimatedValue: 1200,
      availability: true,
      minimumSafetyStock: 2,
      enforceSafetyStockHardLimit: true,
      criticality: 'critical',
    });
  });

  after(async () => {
    process.env.AI_SERVICE_URL = originalAiUrl;
    if (mockAiServer) {
      await new Promise((resolve) => mockAiServer.close(resolve));
    }
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  async function createConfirmedRequest(token, overrides = {}) {
    const createRes = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${token}`)
      .send({
        machineName: 'CNC-1',
        breakdownDescription: overrides.description || 'Need SKF 6205-2RS1 bearing urgently',
        quantity: overrides.quantity || 2,
        urgency: 'critical',
        maximumDistanceKm: 50,
        breakdownTimestamp: overrides.breakdownTimestamp || new Date(Date.now() - 3_600_000).toISOString(),
        hourlyDowntimeCost: overrides.hourlyDowntimeCost !== undefined ? overrides.hourlyDowntimeCost : 10000,
      });
    assert.equal(createRes.status, 201);
    const id = createRes.body.data.request._id;

    const confirmRes = await request(app)
      .post(`/api/emergency-requests/${id}/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        componentName: overrides.componentName || 'Deep Groove Ball Bearing 6205-2RS1',
        category: overrides.category || 'Bearing',
        manufacturer: overrides.manufacturer || 'SKF',
        partNumber: overrides.partNumber || '6205-2RS1',
        quantity: overrides.quantity || 2,
        specifications: overrides.specifications || {
          innerDiameter: '25 mm',
          outerDiameter: '52 mm',
          width: '15 mm',
          sealType: '2RS1',
        },
      });
    assert.equal(confirmRes.status, 200);
    return confirmRes.body.data.request;
  }

  it('1-5 & Readiness: handles Gemini unavailable, missing AI credentials, incomplete description, wrong AI ID override, missing specs, and readiness states', async () => {
    // Readiness when AI service is unavailable -> degraded
    mockAiMode = 'unavailable';
    const readyDegraded = await request(app).get('/health/readiness');
    assert.equal(readyDegraded.status, 200);
    assert.equal(readyDegraded.body.status, 'degraded');
    assert.equal(readyDegraded.body.dependencies.mongodb.status, 'healthy');
    assert.equal(readyDegraded.body.dependencies.aiService.status, 'unavailable');

    // 1. Gemini / AI service unavailable -> deterministic fallback
    const r1 = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        machineName: 'Lathe-2',
        breakdownDescription: 'Spindle bearing failed, machine stopped completely',
        quantity: 2,
      });
    assert.equal(r1.status, 201);
    const id1 = r1.body.data.request._id;

    const idRes1 = await request(app)
      .post(`/api/emergency-requests/${id1}/identify`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    assert.equal(idRes1.status, 200);
    assert.equal(idRes1.body.data.request.identificationSource, 'RULE_BASED');
    assert.equal(idRes1.body.data.request.status, 'needs_clarification'); // incomplete desc & missing specs

    // 2. Missing AI credentials -> degraded readiness & RULE_BASED fallback with missing specs
    mockAiMode = 'missing_key';
    const readyMissingKey = await request(app).get('/health/readiness');
    assert.equal(readyMissingKey.body.dependencies.aiService.status, 'degraded');
    assert.equal(readyMissingKey.body.dependencies.aiService.geminiApiKeyConfigured, false);

    const idRes2 = await request(app)
      .post(`/api/emergency-requests/${id1}/identify`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    assert.equal(idRes2.status, 200);
    assert.equal(idRes2.body.data.request.extractedRequirements.providerStatus, 'missing_api_key');
    assert.ok(idRes2.body.data.request.missingInformation.length > 0);

    // 4. Incorrect AI identification -> human overrides and confirms correct component
    mockAiMode = 'wrong_id';
    const idRes3 = await request(app)
      .post(`/api/emergency-requests/${id1}/identify`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    assert.equal(idRes3.status, 200);
    assert.equal(idRes3.body.data.request.partNumber, 'WRONG-999');

    const humanConfirm = await request(app)
      .post(`/api/emergency-requests/${id1}/confirm`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        componentName: 'Deep Groove Ball Bearing 6205-2RS1',
        category: 'Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        quantity: 2,
        specifications: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2RS1' },
      });
    assert.equal(humanConfirm.status, 200);
    assert.equal(humanConfirm.body.data.request.partNumber, '6205-2RS1');
    assert.equal(humanConfirm.body.data.request.category, 'Bearing');
  });

  it('6-10: handles no matching inventory, supplier rejection, physical discrepancy, reservation expiry, concurrent contention, and request/inventory delete guards', async () => {
    // 6. No matching inventory
    const noMatchReq = await createConfirmedRequest(tokenA, {
      componentName: 'Exotic Ceramic Turbine Blade',
      category: 'Other',
      manufacturer: 'NonExistentOEM',
      partNumber: 'NO-SUCH-PART-999',
      quantity: 1,
      specifications: { alloy: 'Inconel-718' },
    });
    const noMatchRes = await request(app)
      .post(`/api/emergency-requests/${noMatchReq._id}/matches`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ radiusKm: 50 });
    assert.equal(noMatchRes.status, 201);
    assert.equal(noMatchRes.body.data.summary.recommendedCount, 0);

    // Create bearing request for reservation failure tests
    const reqA = await createConfirmedRequest(tokenA, { quantity: 2 });
    const matchA = await request(app)
      .post(`/api/emergency-requests/${reqA._id}/matches`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ radiusKm: 50 });
    const matchIdB = matchA.body.data.matches[0]._id;

    // 7. Supplier rejects reservation -> zero stock locked
    const rReject = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ emergencyRequestId: reqA._id, matchResultId: matchIdB, requestedQuantity: 2 });
    assert.equal(rReject.status, 201);
    const resvRejectId = rReject.body.data.reservation._id;

    // Guard check: cannot cancel EmergencyRequest or delete InventoryItem while pending reservation exists
    const blockedCancel = await request(app)
      .post(`/api/emergency-requests/${reqA._id}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Try cancel with active reservation' });
    assert.equal(blockedCancel.status, 409);
    assert.equal(blockedCancel.body.error.code, 'ACTIVE_FULFILLMENT_EXISTS');

    const blockedInvDel = await request(app)
      .delete(`/api/inventory/${itemBExact._id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(blockedInvDel.status, 409);

    const rejRes = await request(app)
      .post(`/api/reservations/${resvRejectId}/reject`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ reason: 'Needed for our own line maintenance today' });
    assert.equal(rejRes.status, 200);
    assert.equal((await InventoryItem.findById(itemBExact._id)).reservedQuantity, 0);

    // 8. Physical inventory discrepancy blocks acceptance
    const rDisc = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ emergencyRequestId: reqA._id, matchResultId: matchIdB, requestedQuantity: 2 });
    assert.equal(rDisc.status, 201);
    const resvDiscId = rDisc.body.data.reservation._id;

    const discConfirm = await request(app)
      .post(`/api/reservations/${resvDiscId}/confirm-stock`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ isAvailable: true, confirmedAvailableQuantity: 1, discrepancyNotes: 'Only 1 found in bin' });
    assert.equal(discConfirm.status, 200);
    assert.equal(discConfirm.body.data.reservation.physicalStockConfirmation.discrepancyReported, true);

    const acceptBlocked = await request(app)
      .post(`/api/reservations/${resvDiscId}/accept`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({});
    assert.equal(acceptBlocked.status, 409);

    await request(app)
      .post(`/api/reservations/${resvDiscId}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Cancel discrepant reservation' });

    // 9. Reservation expiry releases held stock
    const rExp = await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ emergencyRequestId: reqA._id, matchResultId: matchIdB, requestedQuantity: 2 });
    const resvExpId = rExp.body.data.reservation._id;
    await request(app)
      .post(`/api/reservations/${resvExpId}/confirm-stock`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ isAvailable: true, confirmedAvailableQuantity: 5 });
    await request(app)
      .post(`/api/reservations/${resvExpId}/accept`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({});
    assert.equal((await InventoryItem.findById(itemBExact._id)).reservedQuantity, 2);

    await Reservation.updateOne(
      { _id: resvExpId },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } }
    );
    const expResult = await recoverExpiredReservations(new Date());
    assert.ok(expResult.expiredAcceptedCount >= 1);
    assert.equal((await InventoryItem.findById(itemBExact._id)).reservedQuantity, 0);

    // 10. Two factories competing for limited inventory (qty=4 requested by both when only 5 exist)
    const reqA4 = await createConfirmedRequest(tokenA, { quantity: 4 });
    const reqC4 = await createConfirmedRequest(tokenC, { quantity: 4 });
    const mA4 = (await request(app).post(`/api/emergency-requests/${reqA4._id}/matches`).set('Authorization', `Bearer ${tokenA}`).send({ radiusKm: 50 })).body.data.matches[0]._id;
    const mC4 = (await request(app).post(`/api/emergency-requests/${reqC4._id}/matches`).set('Authorization', `Bearer ${tokenC}`).send({ radiusKm: 50 })).body.data.matches[0]._id;

    const r1 = (await request(app).post('/api/reservations').set('Authorization', `Bearer ${tokenA}`).send({ emergencyRequestId: reqA4._id, matchResultId: mA4, requestedQuantity: 4 })).body.data.reservation._id;
    const r2 = (await request(app).post('/api/reservations').set('Authorization', `Bearer ${tokenC}`).send({ emergencyRequestId: reqC4._id, matchResultId: mC4, requestedQuantity: 4 })).body.data.reservation._id;

    await Promise.all([
      request(app).post(`/api/reservations/${r1}/confirm-stock`).set('Authorization', `Bearer ${tokenB}`).send({ isAvailable: true, confirmedAvailableQuantity: 5 }),
      request(app).post(`/api/reservations/${r2}/confirm-stock`).set('Authorization', `Bearer ${tokenB}`).send({ isAvailable: true, confirmedAvailableQuantity: 5 }),
    ]);

    const [acc1, acc2] = await Promise.all([
      request(app).post(`/api/reservations/${r1}/accept`).set('Authorization', `Bearer ${tokenB}`).send({}),
      request(app).post(`/api/reservations/${r2}/accept`).set('Authorization', `Bearer ${tokenB}`).send({}),
    ]);
    const statuses = [acc1.status, acc2.status].sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal((await InventoryItem.findById(itemBExact._id)).reservedQuantity, 4);

    // Cleanup winning reservation
    const winnerId = acc1.status === 200 ? r1 : r2;
    const winnerToken = acc1.status === 200 ? tokenA : tokenC;
    await request(app).post(`/api/reservations/${winnerId}/cancel`).set('Authorization', `Bearer ${winnerToken}`).send({ reason: 'Cleanup' });
    assert.equal((await InventoryItem.findById(itemBExact._id)).reservedQuantity, 0);
  });

  it('11-18: handles unsafe lender inventory, insufficient borrower history, supplier withdrawal before dispatch, incompatible/partial/duplicate replacement, overdue, and dispute', async () => {
    // 12. Unsafe lender inventory (minimumSafetyStock hard limit)
    const reqUnsafe = await createConfirmedRequest(tokenA, {
      componentName: 'Critical Spindle Bearing 6206-2RS1',
      category: 'Bearing',
      manufacturer: 'SKF',
      partNumber: '6206-2RS1',
      quantity: 1,
      specifications: { innerDiameter: '30 mm', outerDiameter: '62 mm', width: '16 mm', sealType: '2RS1' },
    });
    const mUnsafe = (await request(app).post(`/api/emergency-requests/${reqUnsafe._id}/matches`).set('Authorization', `Bearer ${tokenA}`).send({ radiusKm: 50 })).body.data.matches[0]._id;
    const rUnsafe = (await request(app).post('/api/reservations').set('Authorization', `Bearer ${tokenA}`).send({ emergencyRequestId: reqUnsafe._id, matchResultId: mUnsafe, requestedQuantity: 1, reservationType: 'lending_candidate' })).body.data.reservation._id;
    await request(app).post(`/api/reservations/${rUnsafe}/confirm-stock`).set('Authorization', `Bearer ${tokenB}`).send({ isAvailable: true, confirmedAvailableQuantity: 2 });
    await request(app).post(`/api/reservations/${rUnsafe}/accept`).set('Authorization', `Bearer ${tokenB}`).send({});

    const unsafeAgRes = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reservationId: rUnsafe, replacementDeadline: new Date(Date.now() + 72 * 3_600_000).toISOString() });
    assert.equal(unsafeAgRes.status, 201);
    assert.equal(unsafeAgRes.body.data.agreement.inventorySafetySnapshot.safetyClassification, 'UNSAFE');
    assert.equal(unsafeAgRes.body.data.agreement.inventorySafetySnapshot.blocksActivation, true);
    const unsafeAgId = unsafeAgRes.body.data.agreement._id;
    const unsafeAccept = await request(app)
      .post(`/api/lending-agreements/${unsafeAgId}/accept`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ agreementVersion: 1 });
    assert.equal(unsafeAccept.status, 409);
    await request(app).post(`/api/lending-agreements/${unsafeAgId}/cancel`).set('Authorization', `Bearer ${tokenA}`).send({ reason: 'Cleanup unsafe' });
    await request(app).post(`/api/reservations/${rUnsafe}/cancel`).set('Authorization', `Bearer ${tokenA}`).send({ reason: 'Cleanup' });

    // 11 & 13. Insufficient borrower history (orgC has 0 agreements) + supplier withdraws before dispatch
    const reqWithdraw = await createConfirmedRequest(tokenC, { quantity: 2 });
    const mW = (await request(app).post(`/api/emergency-requests/${reqWithdraw._id}/matches`).set('Authorization', `Bearer ${tokenC}`).send({ radiusKm: 50 })).body.data.matches[0]._id;
    const rW = (await request(app).post('/api/reservations').set('Authorization', `Bearer ${tokenC}`).send({ emergencyRequestId: reqWithdraw._id, matchResultId: mW, requestedQuantity: 2, reservationType: 'lending_candidate' })).body.data.reservation._id;
    await request(app).post(`/api/reservations/${rW}/confirm-stock`).set('Authorization', `Bearer ${tokenB}`).send({ isAvailable: true, confirmedAvailableQuantity: 5 });
    await request(app).post(`/api/reservations/${rW}/accept`).set('Authorization', `Bearer ${tokenB}`).send({});

    const agWRes = await request(app)
      .post('/api/lending-agreements')
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ reservationId: rW, replacementDeadline: new Date(Date.now() + 72 * 3_600_000).toISOString() });
    assert.equal(agWRes.status, 201);
    assert.equal(agWRes.body.data.agreement.riskAssessmentSnapshot.riskClassification, 'INSUFFICIENT_HISTORY');
    const agWId = agWRes.body.data.agreement._id;

    // Activate then supplier withdraws before dispatch
    await request(app).post(`/api/lending-agreements/${agWId}/accept`).set('Authorization', `Bearer ${tokenC}`).send({ agreementVersion: 1 });
    await request(app).post(`/api/lending-agreements/${agWId}/accept`).set('Authorization', `Bearer ${tokenB}`).send({ agreementVersion: 1 });
    const withdrawRes = await request(app)
      .post(`/api/lending-agreements/${agWId}/cancel`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ reason: 'Unexpected internal breakdown requires stock' });
    assert.equal(withdrawRes.status, 200);
    assert.equal((await InventoryItem.findById(itemBExact._id)).reservedQuantity, 0);

    // 14-18. Full lending flow for incompatible replacement, partial replacement, duplicate verification, overdue, and dispute
    const reqFlow = await createConfirmedRequest(tokenA, { quantity: 2 });
    const mF = (await request(app).post(`/api/emergency-requests/${reqFlow._id}/matches`).set('Authorization', `Bearer ${tokenA}`).send({ radiusKm: 50 })).body.data.matches[0]._id;
    const rF = (await request(app).post('/api/reservations').set('Authorization', `Bearer ${tokenA}`).send({ emergencyRequestId: reqFlow._id, matchResultId: mF, requestedQuantity: 2, reservationType: 'lending_candidate' })).body.data.reservation._id;
    await request(app).post(`/api/reservations/${rF}/confirm-stock`).set('Authorization', `Bearer ${tokenB}`).send({ isAvailable: true, confirmedAvailableQuantity: 5 });
    await request(app).post(`/api/reservations/${rF}/accept`).set('Authorization', `Bearer ${tokenB}`).send({});

    const agF = (await request(app).post('/api/lending-agreements').set('Authorization', `Bearer ${tokenA}`).send({
      reservationId: rF,
      replacementDeadline: new Date(Date.now() + 72 * 3_600_000).toISOString(),
    })).body.data.agreement;
    await request(app).post(`/api/lending-agreements/${agF._id}/accept`).set('Authorization', `Bearer ${tokenA}`).send({ agreementVersion: 1 });
    await request(app).post(`/api/lending-agreements/${agF._id}/accept`).set('Authorization', `Bearer ${tokenB}`).send({ agreementVersion: 1 });
    await request(app).post(`/api/lending-agreements/${agF._id}/dispatch`).set('Authorization', `Bearer ${tokenB}`).send({ dispatchReference: 'GP-100' });
    await request(app).post(`/api/lending-agreements/${agF._id}/confirm-receipt`).set('Authorization', `Bearer ${tokenA}`).send({ receivedQuantity: 2 });

    // 14. Incompatible replacement component (wrong OD 6305-2RS1) -> acceptance blocked
    const badRep = await request(app)
      .post(`/api/lending-agreements/${agF._id}/replacement-dispatch`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        quantity: 1,
        componentName: 'Wrong Bearing 6305-2RS1',
        manufacturer: 'SKF',
        partNumber: '6305-2RS1',
        category: 'Bearing',
        specifications: { innerDiameter: '25 mm', outerDiameter: '62 mm', width: '17 mm', sealType: '2RS1' },
      });
    assert.equal(badRep.status, 200);
    const badDelId = badRep.body.data.agreement.replacementDeliveries[0].deliveryId;
    await request(app).post(`/api/lending-agreements/${agF._id}/replacement-receipt`).set('Authorization', `Bearer ${tokenB}`).send({ deliveryId: badDelId, receivedQuantity: 1 });
    const badAccept = await request(app)
      .post(`/api/lending-agreements/${agF._id}/verify-replacement`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ deliveryId: badDelId, decision: 'accept' });
    assert.equal(badAccept.status, 400);
    assert.equal(badAccept.body.error.code, 'INCOMPATIBLE_REPLACEMENT');

    // Reject the incompatible delivery cleanly
    await request(app)
      .post(`/api/lending-agreements/${agF._id}/verify-replacement`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ deliveryId: badDelId, decision: 'reject', rejectionReason: 'Incompatible 62mm OD' });

    // 15. Partial replacement (1 of 2) -> credits 1 unit, stays open
    const part1 = await request(app)
      .post(`/api/lending-agreements/${agF._id}/replacement-dispatch`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        quantity: 1,
        componentName: 'Deep Groove Ball Bearing 6205-2RS1',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        category: 'Bearing',
        specifications: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2RS1' },
      });
    const part1Id = part1.body.data.agreement.replacementDeliveries.at(-1).deliveryId;
    await request(app).post(`/api/lending-agreements/${agF._id}/replacement-receipt`).set('Authorization', `Bearer ${tokenB}`).send({ deliveryId: part1Id, receivedQuantity: 1 });
    const verify1 = await request(app)
      .post(`/api/lending-agreements/${agF._id}/verify-replacement`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ deliveryId: part1Id, decision: 'accept' });
    assert.equal(verify1.status, 200);
    assert.equal(verify1.body.data.agreement.totalReplacementAcceptedQuantity, 1);
    assert.notEqual(verify1.body.data.agreement.status, 'completed');
    assert.equal((await InventoryItem.findById(itemBExact._id)).quantity, 4); // 5 - 2 + 1

    // 16. Duplicate replacement verification blocked (no double credit)
    const dupVerify = await request(app)
      .post(`/api/lending-agreements/${agF._id}/verify-replacement`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ deliveryId: part1Id, decision: 'accept' });
    assert.equal(dupVerify.status, 409);
    assert.equal((await InventoryItem.findById(itemBExact._id)).quantity, 4);

    // 17. Overdue replacement detection + notification creation & Notification Read API
    await LendingAgreement.updateOne(
      { _id: agF._id },
      { $set: { replacementDeadline: new Date(Date.now() - 3_600_000) } }
    );
    const overdueRun = await recoverLendingMonitoring(new Date());
    assert.ok(overdueRun.overdueMarked >= 1);
    assert.equal((await LendingAgreement.findById(agF._id)).status, 'overdue');

    const notifsRes = await request(app)
      .get('/api/notifications?unreadOnly=true')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(notifsRes.status, 200);
    assert.ok(notifsRes.body.data.unreadCount >= 1);
    const notifId = notifsRes.body.data.notifications[0]._id;

    // Cross-org notification read blocked
    const crossNotif = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${tokenD}`);
    assert.equal(crossNotif.status, 403);

    const readOne = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(readOne.status, 200);
    assert.equal(readOne.body.data.notification.read, true);

    // 18. Lending dispute open & resolve
    const dispOpen = await request(app)
      .post(`/api/lending-agreements/${agF._id}/disputes`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ reason: 'missed_deadline', explanation: 'Remaining 1 unit overdue beyond deadline' });
    assert.equal(dispOpen.status, 201);
    const dispId = dispOpen.body.data.agreement.disputes[0].disputeId;

    const dispResolve = await request(app)
      .post(`/api/lending-agreements/${agF._id}/resolve-dispute`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ disputeId: dispId, resolutionOutcome: 'mutual_settlement', resolutionNotes: 'Borrower delivered final unit' });
    assert.equal(dispResolve.status, 200);
  });

  it('19-20 & Restoration/Timeline/Dashboard: handles worker restart recovery, failed-to-restore then restored, chronological checks, slower-than-baseline delay, timeline redaction, unauthorized access, and dashboard summary', async () => {
    // 19. Worker restart recovery for stuck lending dispatch lock
    const reqRec = await createConfirmedRequest(tokenA, {
      quantity: 1,
      breakdownTimestamp: new Date(Date.now() - 10 * 3_600_000).toISOString(),
      hourlyDowntimeCost: 5000,
    });
    const mR = (await request(app).post(`/api/emergency-requests/${reqRec._id}/matches`).set('Authorization', `Bearer ${tokenA}`).send({ radiusKm: 50 })).body.data.matches[0]._id;
    const rR = (await request(app).post('/api/reservations').set('Authorization', `Bearer ${tokenA}`).send({ emergencyRequestId: reqRec._id, matchResultId: mR, requestedQuantity: 1, reservationType: 'lending_candidate' })).body.data.reservation._id;
    await request(app).post(`/api/reservations/${rR}/confirm-stock`).set('Authorization', `Bearer ${tokenB}`).send({ isAvailable: true, confirmedAvailableQuantity: 4 });
    await request(app).post(`/api/reservations/${rR}/accept`).set('Authorization', `Bearer ${tokenB}`).send({});

    const agR = (await request(app).post('/api/lending-agreements').set('Authorization', `Bearer ${tokenA}`).send({
      reservationId: rR,
      replacementDeadline: new Date(Date.now() + 72 * 3_600_000).toISOString(),
    })).body.data.agreement;
    await request(app).post(`/api/lending-agreements/${agR._id}/accept`).set('Authorization', `Bearer ${tokenA}`).send({ agreementVersion: 1 });
    await request(app).post(`/api/lending-agreements/${agR._id}/accept`).set('Authorization', `Bearer ${tokenB}`).send({ agreementVersion: 1 });

    // Simulate process crash mid-dispatch (>60s stale)
    await LendingAgreement.updateOne(
      { _id: agR._id },
      { $set: { dispatchState: 'dispatching', dispatchTransitionAt: new Date(Date.now() - 120_000) } }
    );
    const recResult = await recoverLendingMonitoring(new Date());
    assert.ok(recResult.reconciledCount >= 1);
    assert.equal((await LendingAgreement.findById(agR._id)).dispatchState, 'none');

    // Now dispatch & confirm receipt cleanly
    await request(app).post(`/api/lending-agreements/${agR._id}/dispatch`).set('Authorization', `Bearer ${tokenB}`).send({});
    await request(app).post(`/api/lending-agreements/${agR._id}/confirm-receipt`).set('Authorization', `Bearer ${tokenA}`).send({ receivedQuantity: 1 });

    // Production restoration validation: rejects missing humanConfirmation
    const noConfirmRes = await request(app)
      .post(`/api/emergency-requests/${reqRec._id}/restore-production`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ humanConfirmation: false });
    assert.equal(noConfirmRes.status, 400);

    // Rejects chronologically invalid restoration time (before breakdownTimestamp)
    const badChronRes = await request(app)
      .post(`/api/emergency-requests/${reqRec._id}/restore-production`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        humanConfirmation: true,
        restoredAt: new Date(Date.now() - 20 * 3_600_000).toISOString(),
      });
    assert.equal(badChronRes.status, 400);
    assert.equal(badChronRes.body.error.code, 'INVALID_CHRONOLOGY');

    // Supports case where component was received but failed to restore machine
    const failRestore = await request(app)
      .post(`/api/emergency-requests/${reqRec._id}/restore-production`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        humanConfirmation: true,
        outcome: 'failed_to_restore',
        failureReason: 'Spindle shaft alignment also required shimming before restart',
      });
    assert.equal(failRestore.status, 200);
    assert.equal(failRestore.body.data.productionRestoration.status, 'failed_to_restore');

    // Subsequent restoration succeeds; test honest reporting when actual (10h) > baseline (6h)
    const okRestore = await request(app)
      .post(`/api/emergency-requests/${reqRec._id}/restore-production`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        humanConfirmation: true,
        outcome: 'restored',
        restorationNotes: 'Shimming completed and CNC spindle restarted',
        baselineRecoveryHours: 6,
        baselineSource: 'user_provided',
      });
    assert.equal(okRestore.status, 200);
    assert.equal(okRestore.body.data.productionRestoration.status, 'restored');
    assert.equal(okRestore.body.data.recoveryMetrics.estimatedEconomicImpact.comparisonStatus, 'slower_than_baseline');
    assert.ok(okRestore.body.data.recoveryMetrics.estimatedEconomicImpact.additionalDelayHours > 0);
    assert.ok(okRestore.body.data.recoveryMetrics.estimatedEconomicImpact.estimatedDowntimeAvoidedHours < 0);

    // Duplicate restoration blocked
    const dupRestore = await request(app)
      .post(`/api/emergency-requests/${reqRec._id}/restore-production`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ humanConfirmation: true, outcome: 'restored' });
    assert.equal(dupRestore.status, 409);
    assert.equal(dupRestore.body.error.code, 'ALREADY_RESTORED');

    // 20. Unauthorized organization access & Supplier timeline redaction
    const unauthTimeline = await request(app)
      .get(`/api/emergency-requests/${reqRec._id}/timeline`)
      .set('Authorization', `Bearer ${tokenD}`);
    assert.equal(unauthTimeline.status, 403);

    const unauthRestore = await request(app)
      .post(`/api/emergency-requests/${reqRec._id}/restore-production`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ humanConfirmation: true });
    assert.equal(unauthRestore.status, 403);

    const unauthDash = await request(app)
      .get(`/api/dashboard/summary?organizationId=${orgA._id}`)
      .set('Authorization', `Bearer ${tokenD}`);
    assert.equal(unauthDash.status, 403);

    // Participating supplier (orgB) gets redacted timeline (no requester hourlyDowntimeCost)
    const supplierTimeline = await request(app)
      .get(`/api/emergency-requests/${reqRec._id}/timeline`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(supplierTimeline.status, 200);
    assert.equal(supplierTimeline.body.data.timeline.visibility, 'participating_supplier_redacted');
    assert.equal(supplierTimeline.body.data.timeline.emergencyRequest.hourlyDowntimeCost, undefined);
    assert.equal(
      supplierTimeline.body.data.timeline.recoveryMetrics.estimatedEconomicImpact.visibility,
      'redacted_for_supplier'
    );

    // Requester (orgA) gets full timeline with separated productionRecovery & lendingObligation
    const fullTimeline = await request(app)
      .get(`/api/emergency-requests/${reqRec._id}/timeline`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(fullTimeline.status, 200);
    assert.equal(fullTimeline.body.data.timeline.stages.productionRecovery.status, 'restored');
    assert.notEqual(fullTimeline.body.data.timeline.stages.lendingObligation.status, 'completed');

    // Dashboard endpoints return organization-scoped accurate data
    const [sumA, actA, recA] = await Promise.all([
      request(app).get('/api/dashboard/summary').set('Authorization', `Bearer ${tokenA}`),
      request(app).get('/api/dashboard/recent-activity').set('Authorization', `Bearer ${tokenA}`),
      request(app).get('/api/dashboard/recovery-metrics').set('Authorization', `Bearer ${tokenA}`),
    ]);
    assert.equal(sumA.status, 200);
    assert.equal(actA.status, 200);
    assert.equal(recA.status, 200);
    assert.ok(sumA.body.data.summary.emergencyRequests.restoredEmergencyRequests >= 1);
    assert.ok(actA.body.data.activities.length > 0);
    assert.ok(recA.body.data.recoveryMetrics.measuredOperationalSummary.restoredRequestsCount >= 1);
  });
});

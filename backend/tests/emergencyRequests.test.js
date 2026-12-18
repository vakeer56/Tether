import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';

const TEST_UPLOAD_DIR = path.join(os.tmpdir(), `tether-phase3-uploads-${Date.now()}`);

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tether_requests_test';
process.env.JWT_SECRET = 'tether-phase3-test-secret';
process.env.UPLOAD_STORAGE_DIR = TEST_UPLOAD_DIR;
process.env.AI_SERVICE_TIMEOUT_MS = '3000';
process.env.AI_SERVICE_MAX_RETRIES = '1';

const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/db.js');
const { EmergencyRequest } = await import('../src/models/EmergencyRequest.js');

const app = createApp();

// Valid binary image headers
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
const VALID_WEBP = Buffer.from('RIFF\x1a\x00\x00\x00WEBPVP8 \x0e\x00\x00\x00', 'binary');

describe('Phase 3 — Emergency Requests & AI Identification APIs', () => {
  let orgAToken;
  let orgAId;
  let orgBToken;
  let mockAiServer;
  let mockAiMode = 'ai_incomplete';
  let mockAiPort;

  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();

    // Start configurable mock FastAPI server for deterministic backend tests
    mockAiServer = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        if (mockAiMode === 'unavailable_503') {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ detail: 'AI temporarily unavailable' }));
          return;
        }
        if (mockAiMode === 'malformed_json') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('{invalid-json');
          return;
        }
        if (mockAiMode === 'malformed_schema') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ unexpected: 'shape', confidence: 'not-a-number' }));
          return;
        }

        if (req.url === '/identify' && req.method === 'POST') {
          if (mockAiMode === 'ai_incomplete') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                identification_source: 'AI_PROVIDER',
                provider_status: 'ok',
                provider_name: 'gemini',
                model_name: 'gemini-2.5-flash',
                fallback_reason: null,
                component_name: 'CNC Spindle Bearing',
                category: 'Bearing',
                manufacturer: 'SKF',
                part_number: '6205',
                quantity: 2,
                extracted_specifications: { inner_diameter: '25mm' },
                missing_specifications: ['Seal/shield and clearance suffix (e.g., 2RS, ZZ, C3)'],
                confidence: 0.78,
                evidence: [
                  {
                    field: 'part_number',
                    value: '6205',
                    source: 'VISUAL_EXTRACTION',
                    confidence: 0.88,
                    rationale: 'Visible marking SKF 6205 on outer bearing ring.',
                  },
                ],
                alternative_candidates: [
                  {
                    component_name: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
                    category: 'Bearing',
                    manufacturer: 'SKF',
                    part_number: '6205-2RS1',
                    confidence: 0.72,
                    rationale: 'Common sealed CNC spindle bearing variant.',
                  },
                ],
                clarification_questions: [
                  {
                    question_id: 'q_seal_or_suffix',
                    field: 'specifications.seal_or_suffix',
                    question: 'What is the complete model suffix (e.g. 2RS1, ZZ, C3)?',
                    reason: 'Required to match sealing and internal clearance.',
                    priority: 'high',
                  },
                ],
              })
            );
            return;
          }

          if (mockAiMode === 'missing_key_rule_based') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                identification_source: 'RULE_BASED',
                provider_status: 'missing_api_key',
                provider_name: null,
                model_name: null,
                fallback_reason: 'AI_PROVIDER_API_KEY is not configured; used deterministic rule-based extraction.',
                component_name: 'Induction Motor',
                category: 'Motor',
                manufacturer: 'Siemens',
                part_number: '1LE1001-1CB23-4AA4',
                quantity: 1,
                extracted_specifications: { power_kw: 5.5, rpm: 1440, voltage: '415VAC' },
                missing_specifications: [],
                confidence: 0.86,
                evidence: [],
                alternative_candidates: [],
                clarification_questions: [],
              })
            );
            return;
          }
        }

        if (req.url === '/clarify' && req.method === 'POST') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              identification_source: 'AI_PROVIDER',
              provider_status: 'ok',
              provider_name: 'gemini',
              model_name: 'gemini-2.5-flash',
              fallback_reason: null,
              component_name: 'CNC Spindle Bearing',
              category: 'Bearing',
              manufacturer: 'SKF',
              part_number: '6205',
              quantity: 2,
              extracted_specifications: {
                inner_diameter: '25mm',
                seal_or_suffix: '2RS1',
              },
              missing_specifications: [],
              confidence: 0.94,
              evidence: [
                {
                  field: 'specifications.seal_or_suffix',
                  value: '2RS1',
                  source: 'CLARIFICATION_ANSWER',
                  confidence: 0.98,
                  rationale: 'Confirmed by maintenance technician.',
                },
              ],
              alternative_candidates: [],
              clarification_questions: [],
            })
          );
          return;
        }

        res.writeHead(404);
        res.end();
      });
    });

    await new Promise((resolve) => {
      mockAiServer.listen(0, '127.0.0.1', () => {
        mockAiPort = mockAiServer.address().port;
        process.env.AI_SERVICE_URL = `http://127.0.0.1:${mockAiPort}`;
        resolve();
      });
    });

    // Register & create Org A (Factory)
    const regA = await request(app).post('/api/auth/register').send({
      name: 'Factory A Engineer',
      email: 'factorya@tether.test',
      password: 'Password123',
    });
    orgAToken = regA.body.data.token;

    const orgARes = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        name: 'Factory A CNC',
        type: 'factory',
        address: 'Plot F-1, Hingna MIDC, Nagpur',
        location: { type: 'Point', coordinates: [78.9902, 21.0955] },
        contact: { phone: '+91-712-1000001', email: 'factorya@tether.test' },
      });
    orgAId = orgARes.body.data.organization._id;

    // Register & create Org B (Dealer)
    const regB = await request(app).post('/api/auth/register').send({
      name: 'Factory B Engineer',
      email: 'factoryb@tether.test',
      password: 'Password123',
    });
    orgBToken = regB.body.data.token;

    await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${orgBToken}`)
      .send({
        name: 'Factory B Works',
        type: 'factory',
        address: 'Plot F-2, Hingna MIDC, Nagpur',
        location: { type: 'Point', coordinates: [78.9975, 21.0992] },
        contact: { phone: '+91-712-2000002', email: 'factoryb@tether.test' },
      });
  });

  after(async () => {
    await new Promise((resolve) => mockAiServer.close(resolve));
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
    await fs.rm(TEST_UPLOAD_DIR, { recursive: true, force: true });
  });

  it('requires authentication for all emergency request endpoints', async () => {
    const listRes = await request(app).get('/api/emergency-requests');
    assert.equal(listRes.status, 401);

    const createRes = await request(app).post('/api/emergency-requests').send({
      breakdownDescription: 'Bearing failed on CNC spindle.',
    });
    assert.equal(createRes.status, 401);
  });

  it('rejects invalid requests: negative downtime cost, future timestamp, short description, and spoofed image uploads', async () => {
    const negCost = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        breakdownDescription: 'Our CNC spindle bearing has failed urgently.',
        hourlyDowntimeCost: -500,
      });
    assert.equal(negCost.status, 400);
    assert.equal(negCost.body.error.code, 'VALIDATION_ERROR');

    const futureDate = new Date(Date.now() + 3_600_000).toISOString();
    const futureRes = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        breakdownDescription: 'Our CNC spindle bearing has failed urgently.',
        breakdownTimestamp: futureDate,
      });
    assert.equal(futureRes.status, 400);

    // Upload fake executable disguised as .png -> magic-byte validation must reject with 400
    const badFileRes = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${orgAToken}`)
      .field('breakdownDescription', 'Our CNC spindle bearing has failed urgently.')
      .attach('images', Buffer.from('MZ\x90\x00not-an-image'), 'fake-bearing.png');
    assert.equal(badFileRes.status, 400);
    assert.equal(badFileRes.body.error.code, 'UNSUPPORTED_IMAGE_TYPE');
  });

  it('creates an emergency request with multipart images, computes downtime exposure, and enforces private image access', async () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000).toISOString();

    const res = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${orgAToken}`)
      .field('machineName', 'Mazak CNC Mill')
      .field('machineModel', 'VCN-530C')
      .field(
        'breakdownDescription',
        'Our CNC machine spindle bearing has failed. The marking appears to be SKF 6205. We urgently need two replacement bearings.'
      )
      .field('quantity', '2')
      .field('urgency', 'critical')
      .field('breakdownTimestamp', twoHoursAgo)
      .field('hourlyDowntimeCost', '12000')
      .field('imagePurposes', JSON.stringify(['component', 'marking', 'nameplate']))
      .attach('images', VALID_PNG, 'bearing.png')
      .attach('images', VALID_JPEG, 'marking.jpg')
      .attach('images', VALID_WEBP, 'nameplate.webp');

    assert.equal(res.status, 201);
    const reqObj = res.body.data.request;
    assert.ok(reqObj.requestId.startsWith('ER-'));
    assert.equal(reqObj.requesterOrganizationId, orgAId);
    assert.equal(reqObj.status, 'submitted');
    assert.equal(reqObj.images.length, 3);
    assert.equal(reqObj.images[0].purpose, 'component');
    assert.equal(reqObj.images[1].purpose, 'marking');
    assert.equal(reqObj.images[2].purpose, 'nameplate');
    assert.ok(reqObj.elapsedDowntimeHours >= 1.99);
    assert.ok(reqObj.estimatedDowntimeExposure >= 23800);
    assert.equal(reqObj.confirmedRequirements, null);

    // Authorized org user can fetch private image
    const imgId = reqObj.images[0].imageId;
    const imgOk = await request(app)
      .get(`/api/emergency-requests/${reqObj._id}/images/${imgId}`)
      .set('Authorization', `Bearer ${orgAToken}`);
    assert.equal(imgOk.status, 200);
    assert.equal(imgOk.headers['content-type'], 'image/png');
    assert.equal(imgOk.headers['cache-control'], 'private, no-store, max-age=0');

    // Unauthenticated image fetch -> 401
    const imgNoAuth = await request(app).get(
      `/api/emergency-requests/${reqObj._id}/images/${imgId}`
    );
    assert.equal(imgNoAuth.status, 401);

    // Other organization image fetch -> 403
    const imgOtherOrg = await request(app)
      .get(`/api/emergency-requests/${reqObj._id}/images/${imgId}`)
      .set('Authorization', `Bearer ${orgBToken}`);
    assert.equal(imgOtherOrg.status, 403);
  });

  it('keeps missing hourlyDowntimeCost as null instead of zero', async () => {
    const res = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        breakdownDescription: 'Conveyor belt snapped on packaging line #2, need replacement.',
        urgency: 'medium',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.request.hourlyDowntimeCost, null);
    assert.equal(res.body.data.request.estimatedDowntimeExposure, null);
    assert.ok(res.body.data.request.elapsedDowntimeHours >= 0);
  });

  it('runs AI identification, detects missing info, clarifies, preserves history, edits, and requires explicit human confirmation', async () => {
    mockAiMode = 'ai_incomplete';

    const created = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        machineName: 'CNC Turning Center',
        breakdownDescription:
          'Our CNC machine spindle bearing has failed. The marking appears to be SKF 6205. We urgently need two replacement bearings.',
        urgency: 'critical',
        hourlyDowntimeCost: 15000,
      });
    const reqId = created.body.data.request._id;

    // 1. Identify -> AI returns incomplete bearing suffix -> needs_clarification, NOT confirmed
    const idRes = await request(app)
      .post(`/api/emergency-requests/${reqId}/identify`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({});
    assert.equal(idRes.status, 200);
    const afterId = idRes.body.data.request;
    assert.equal(afterId.status, 'needs_clarification');
    assert.equal(afterId.identificationSource, 'AI_PROVIDER');
    assert.equal(afterId.extractedRequirements.partNumber, '6205');
    assert.equal(afterId.confirmedRequirements, null);
    assert.equal(afterId.clarificationQuestions.length, 1);
    assert.equal(afterId.clarificationQuestions[0].status, 'pending');

    // 2. Org B cannot view, edit, identify, clarify, confirm, or cancel Org A's request
    for (const [method, urlPath, body] of [
      ['get', `/api/emergency-requests/${reqId}`, null],
      ['patch', `/api/emergency-requests/${reqId}`, { urgency: 'low' }],
      ['post', `/api/emergency-requests/${reqId}/identify`, {}],
      ['post', `/api/emergency-requests/${reqId}/clarify`, { answers: [{ field: 'part_number', answer: '6205-2RS1' }] }],
      ['post', `/api/emergency-requests/${reqId}/confirm`, { componentName: 'Bearing', category: 'Bearing', quantity: 2 }],
      ['post', `/api/emergency-requests/${reqId}/cancel`, { reason: 'Hijack' }],
    ]) {
      const r = await request(app)[method](urlPath).set('Authorization', `Bearer ${orgBToken}`).send(body || undefined);
      assert.equal(r.status, 403, `Expected 403 for cross-org ${method.toUpperCase()} ${urlPath}`);
    }

    // 3. Submit clarification answer -> updates specs, preserves history, transitions to identified
    const clarRes = await request(app)
      .post(`/api/emergency-requests/${reqId}/clarify`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        answers: [
          {
            questionId: 'q_seal_or_suffix',
            field: 'specifications.seal_or_suffix',
            answer: '2RS1',
          },
        ],
      });
    assert.equal(clarRes.status, 200);
    const afterClar = clarRes.body.data.request;
    assert.equal(afterClar.status, 'identified');
    assert.equal(afterClar.specifications.seal_or_suffix, '2RS1');
    assert.equal(afterClar.clarificationQuestions[0].status, 'answered');
    assert.equal(afterClar.clarificationQuestions[0].answer, '2RS1');
    assert.equal(afterClar.confirmedRequirements, null);

    // 4. User edits/corrects part number before confirming (keeps originalSubmission & extractedRequirements separate)
    const editRes = await request(app)
      .patch(`/api/emergency-requests/${reqId}`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        partNumber: '6205-2RS1',
        specifications: { inner_diameter: '25mm', seal_or_suffix: '2RS1', width: '15mm' },
      });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.request.partNumber, '6205-2RS1');
    assert.equal(editRes.body.data.request.extractedRequirements.partNumber, '6205');
    assert.equal(editRes.body.data.request.userCorrectedRequirements.partNumber, '6205-2RS1');
    assert.equal(editRes.body.data.request.confirmedRequirements, null);

    // 5. Explicit human confirmation locks confirmedRequirements + confirmedAt + confirmedBy
    const confRes = await request(app)
      .post(`/api/emergency-requests/${reqId}/confirm`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({ notes: 'Verified on spindle drawing' });
    assert.equal(confRes.status, 200);
    const afterConf = confRes.body.data.request;
    assert.equal(afterConf.status, 'confirmed');
    assert.ok(afterConf.confirmedAt);
    assert.ok(afterConf.confirmedBy);
    assert.equal(afterConf.confirmedRequirements.partNumber, '6205-2RS1');
    assert.equal(afterConf.confirmedRequirements.eligibleForCompatibilityMatching, true);

    // 6. Invalid status transitions after confirmation: cannot edit, re-identify, clarify, or re-confirm
    const editConfirmed = await request(app)
      .patch(`/api/emergency-requests/${reqId}`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({ urgency: 'low' });
    assert.equal(editConfirmed.status, 409);
    assert.equal(editConfirmed.body.error.code, 'INVALID_STATUS_TRANSITION');

    const reConfirm = await request(app)
      .post(`/api/emergency-requests/${reqId}/confirm`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({});
    assert.equal(reConfirm.status, 409);

    // Confirm persistence in MongoDB
    const persisted = await EmergencyRequest.findById(reqId);
    assert.equal(persisted.status, 'confirmed');
    assert.equal(persisted.confirmedRequirements.partNumber, '6205-2RS1');
  });

  it('falls back to deterministic rule-based extraction on missing API key, malformed AI response, and 503 service failure', async () => {
    const reqCreate = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        breakdownDescription:
          'Siemens 1LE1001-1CB23-4AA4 5.5 kW 1440 RPM induction motor failed on coolant pump. Need 1 motor.',
      });
    const id = reqCreate.body.data.request._id;

    // 1. Missing API key response from FastAPI -> RULE_BASED
    mockAiMode = 'missing_key_rule_based';
    const r1 = await request(app)
      .post(`/api/emergency-requests/${id}/identify`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({});
    assert.equal(r1.status, 200);
    assert.equal(r1.body.data.request.identificationSource, 'RULE_BASED');
    assert.equal(r1.body.data.request.extractedRequirements.providerStatus, 'missing_api_key');

    // 2. Malformed JSON from AI service -> Node deterministic fallback (RULE_BASED)
    mockAiMode = 'malformed_json';
    const r2 = await request(app)
      .post(`/api/emergency-requests/${id}/identify`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({});
    assert.equal(r2.status, 200);
    assert.equal(r2.body.data.request.identificationSource, 'RULE_BASED');
    assert.equal(r2.body.data.request.extractedRequirements.providerStatus, 'malformed_response');
    assert.equal(r2.body.data.request.category, 'Motor');
    assert.equal(r2.body.data.request.manufacturer, 'Siemens');

    // 3. Invalid schema from AI service -> Node deterministic fallback (RULE_BASED)
    mockAiMode = 'malformed_schema';
    const r3 = await request(app)
      .post(`/api/emergency-requests/${id}/identify`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({});
    assert.equal(r3.status, 200);
    assert.equal(r3.body.data.request.identificationSource, 'RULE_BASED');
    assert.equal(r3.body.data.request.extractedRequirements.providerStatus, 'malformed_response');

    // 4. 503 service unavailable -> retries & Node deterministic fallback (RULE_BASED)
    mockAiMode = 'unavailable_503';
    const r4 = await request(app)
      .post(`/api/emergency-requests/${id}/identify`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({});
    assert.equal(r4.status, 200);
    assert.equal(r4.body.data.request.identificationSource, 'RULE_BASED');
    assert.equal(r4.body.data.request.extractedRequirements.providerStatus, 'service_unavailable');
  });

  it('prevents duplicate concurrent identification requests and rejects incomplete confirmation', async () => {
    const incomplete = await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        breakdownDescription: 'Unknown noisy assembly stopped on press machine.',
      });
    const incId = incomplete.body.data.request._id;

    // Confirming without componentName/category fails with 400
    const badConfirm = await request(app)
      .post(`/api/emergency-requests/${incId}/confirm`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({});
    assert.equal(badConfirm.status, 400);
    assert.equal(badConfirm.body.error.code, 'INCOMPLETE_CONFIRMATION_REQUIREMENTS');

    // Simulate active in-flight lock -> duplicate identify call must return 409
    await EmergencyRequest.findByIdAndUpdate(incId, {
      identificationInProgress: true,
      identificationLockAt: new Date(),
    });
    const dupIdentify = await request(app)
      .post(`/api/emergency-requests/${incId}/identify`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({});
    assert.equal(dupIdentify.status, 409);
    assert.equal(dupIdentify.body.error.code, 'IDENTIFICATION_IN_PROGRESS');

    await EmergencyRequest.findByIdAndUpdate(incId, {
      identificationInProgress: false,
      identificationLockAt: null,
    });
  });

  it('supports pagination, search, urgency/status/category/date filters, sorting, cancellation, and soft deletion', async () => {
    // Org B creates one request to verify organization isolation on listing
    await request(app)
      .post('/api/emergency-requests')
      .set('Authorization', `Bearer ${orgBToken}`)
      .send({
        breakdownDescription: 'Org B valve failure on hydraulic press.',
        category: 'Valve',
        urgency: 'low',
      });

    const listA = await request(app)
      .get('/api/emergency-requests?page=1&limit=2&urgency=critical&sortBy=urgency&sortOrder=desc')
      .set('Authorization', `Bearer ${orgAToken}`);
    assert.equal(listA.status, 200);
    assert.ok(listA.body.data.items.length >= 1);
    assert.ok(listA.body.data.items.every((item) => item.requesterOrganizationId === orgAId));
    assert.ok(listA.body.data.items.every((item) => item.urgency === 'critical'));

    const fromDate = new Date(Date.now() - 86_400_000).toISOString();
    const toDate = new Date(Date.now() + 60_000).toISOString();
    const dateFiltered = await request(app)
      .get(`/api/emergency-requests?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`)
      .set('Authorization', `Bearer ${orgAToken}`);
    assert.equal(dateFiltered.status, 200);
    assert.ok(dateFiltered.body.data.items.length >= 1);

    const searchRes = await request(app)
      .get('/api/emergency-requests?search=1LE1001&category=Motor')
      .set('Authorization', `Bearer ${orgAToken}`);
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.data.items.length, 1);

    const targetId = searchRes.body.data.items[0]._id;

    // Cancel request -> status becomes cancelled; double cancel rejected with 409
    const cancelRes = await request(app)
      .post(`/api/emergency-requests/${targetId}/cancel`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({ reason: 'Found spare in internal store' });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.request.status, 'cancelled');

    const doubleCancel = await request(app)
      .post(`/api/emergency-requests/${targetId}/cancel`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({ reason: 'Duplicate cancel' });
    assert.equal(doubleCancel.status, 409);

    // Soft delete preserves document in MongoDB with isDeleted: true while hiding from GET
    const delRes = await request(app)
      .delete(`/api/emergency-requests/${targetId}`)
      .set('Authorization', `Bearer ${orgAToken}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.softDeleted, true);

    const getAfterDel = await request(app)
      .get(`/api/emergency-requests/${targetId}`)
      .set('Authorization', `Bearer ${orgAToken}`);
    assert.equal(getAfterDel.status, 404);

    const dbDoc = await EmergencyRequest.findById(targetId);
    assert.equal(dbDoc.isDeleted, true);
  });
});

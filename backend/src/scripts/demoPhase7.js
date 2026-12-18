import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';
import { disconnectDatabase } from '../config/db.js';
import { InventoryItem } from '../models/InventoryItem.js';
import {
  PHASE7_DEMO_PASSWORD,
  seedPhase7Database,
} from './seedPhase7.js';

async function apiRequest(baseUrl, method, path, { token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function runPhase7Demo() {
  console.log('=== TETHER PHASE 7 — PRIMARY HACKATHON END-TO-END DEMO ===');
  const seedSummary = await seedPhase7Database({ disconnect: false });
  console.log(
    `[Setup] Seeded isolated demo DB (${seedSummary.organizations.total} orgs, ${seedSummary.inventoryRecords} inventory items)`
  );

  // Start ephemeral Express server on random available port so demo runs reliably via real HTTP calls
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 0. Check system readiness
    const readyRes = await apiRequest(baseUrl, 'GET', '/health/readiness');
    assert.equal(readyRes.status, 200);
    console.log(
      `[0] System Readiness: ${readyRes.json.status} | MongoDB=${readyRes.json.dependencies.mongodb.status} | AI=${readyRes.json.dependencies.aiService.status} (fallbackActive=${readyRes.json.dependencies.aiService.fallbackActive})`
    );

    // 1. Factory A authenticates (and Factory B authenticates)
    const loginA = await apiRequest(baseUrl, 'POST', '/api/auth/login', {
      body: { email: seedSummary.factoryAEmail, password: PHASE7_DEMO_PASSWORD },
    });
    assert.equal(loginA.status, 200, 'Factory A login failed');
    const tokenA = loginA.json.data.token;
    const orgAId = loginA.json.data.user.organizationId?._id || loginA.json.data.user.organizationId;

    const loginB = await apiRequest(baseUrl, 'POST', '/api/auth/login', {
      body: { email: seedSummary.factoryBEmail, password: PHASE7_DEMO_PASSWORD },
    });
    assert.equal(loginB.status, 200, 'Factory B login failed');
    const tokenB = loginB.json.data.token;
    const orgBId = loginB.json.data.user.organizationId?._id || loginB.json.data.user.organizationId;
    console.log('[1] Factory A & Factory B authenticated via JWT');

    // Verify Factory B initial inventory (Total=5, Reserved=0, Available=5)
    const factoryBItem = await InventoryItem.findOne({
      organizationId: orgBId,
      manufacturer: 'SKF',
      partNumber: '6205-2RS1',
    });
    assert.ok(factoryBItem, 'Factory B SKF 6205-2RS1 item not found');
    assert.equal(factoryBItem.quantity, 5);
    assert.equal(factoryBItem.reservedQuantity, 0);
    assert.equal(factoryBItem.availableQuantity, 5);
    console.log(
      `[Inventory Check - Initial] Total=${factoryBItem.quantity}, Reserved=${factoryBItem.reservedQuantity}, Available=${factoryBItem.availableQuantity}`
    );

    // 2. Factory A submits an emergency request (breakdown started 2 hours ago, hourly downtime cost ₹18,000 INR)
    const breakdownStart = new Date(Date.now() - 2 * 3_600_000).toISOString();
    const createReqRes = await apiRequest(baseUrl, 'POST', '/api/emergency-requests', {
      token: tokenA,
      body: {
        machineName: 'VMC-850 CNC Machining Center',
        machineModel: 'BFW Gaurav VMC-850',
        breakdownDescription:
          'Main CNC spindle bearing seized during high-speed cutting. We urgently need 2 replacement SKF 6205-2RS1 bearings.',
        quantity: 2,
        urgency: 'critical',
        maximumDistanceKm: 35,
        breakdownTimestamp: breakdownStart,
        hourlyDowntimeCost: 18000,
      },
    });
    assert.equal(createReqRes.status, 201, `Create request failed: ${JSON.stringify(createReqRes.json)}`);
    const emergencyReq = createReqRes.json.data.request;
    const reqId = emergencyReq._id;
    console.log(`[2] Emergency request created: ${emergencyReq.requestId}`);

    // 3. AI extracts component information
    const identifyRes = await apiRequest(baseUrl, 'POST', `/api/emergency-requests/${reqId}/identify`, {
      token: tokenA,
      body: {},
    });
    assert.equal(identifyRes.status, 200, 'Identification failed');
    const identifiedReq = identifyRes.json.data.request;
    const aiSource = identifiedReq.identificationSource;
    const providerStatus = identifiedReq.extractedRequirements?.providerStatus;
    console.log(
      `[3] Component identified via ${aiSource} (providerStatus=${providerStatus}, category=${identifiedReq.category}, partNumber=${identifiedReq.partNumber})`
    );
    if (aiSource !== 'AI_PROVIDER') {
      console.log('    -> Notice: Gemini live provider unavailable/unconfigured; deterministic RULE_BASED fallback active.');
    }

    // 4. Missing specifications trigger clarification -> Factory A submits clarification answers
    const pendingQuestions = (identifiedReq.clarificationQuestions || []).filter(
      (q) => q.status === 'pending'
    );
    const clarifyAnswers =
      pendingQuestions.length > 0
        ? pendingQuestions.slice(0, 2).map((q) => ({
            questionId: q.questionId,
            field: q.field,
            answer:
              q.field === 'part_number'
                ? '6205-2RS1'
                : q.field === 'manufacturer'
                  ? 'SKF'
                  : '25 mm inner diameter, 52 mm outer diameter, 15 mm width, 2RS1 rubber seals',
          }))
        : [
            {
              field: 'specifications.sealType',
              answer: '2RS1 rubber contact seals (25x52x15 mm)',
            },
          ];

    const clarifyRes = await apiRequest(baseUrl, 'POST', `/api/emergency-requests/${reqId}/clarify`, {
      token: tokenA,
      body: { answers: clarifyAnswers },
    });
    assert.equal(clarifyRes.status, 200, 'Clarification failed');
    console.log(`[4] Clarification processed (${clarifyAnswers.length} answer(s) submitted)`);

    // 5. Human confirmation of component details
    const confirmRes = await apiRequest(baseUrl, 'POST', `/api/emergency-requests/${reqId}/confirm`, {
      token: tokenA,
      body: {
        componentName: 'Deep Groove Ball Bearing 6205-2RS1',
        category: 'Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        quantity: 2,
        specifications: {
          innerDiameter: '25 mm',
          outerDiameter: '52 mm',
          width: '15 mm',
          sealType: '2RS1',
        },
        notes: 'Verified from maintenance manual and failed spindle bearing race',
      },
    });
    assert.equal(confirmRes.status, 200, 'Human confirmation failed');
    assert.equal(confirmRes.json.data.request.status, 'confirmed');
    console.log('[5] Human confirmation recorded (status=confirmed)');

    // 6 & 7. Tether searches eligible nearby inventories and ranks exact & alternative matches
    const matchRes = await apiRequest(baseUrl, 'POST', `/api/emergency-requests/${reqId}/matches`, {
      token: tokenA,
      body: { radiusKm: 35 },
    });
    assert.equal(matchRes.status, 201, 'Matching failed');
    const suppliersRes = await apiRequest(
      baseUrl,
      'GET',
      `/api/emergency-requests/${reqId}/suppliers?radiusKm=35`,
      { token: tokenA }
    );
    assert.equal(suppliersRes.status, 200, 'Supplier discovery failed');
    const suppliers = suppliersRes.json.data.suppliers || [];
    const factoryBCandidate = suppliers.find(
      (s) => s.supplierOrganizationId === orgBId && s.component?.partNumber === '6205-2RS1'
    );
    assert.ok(factoryBCandidate, 'Factory B exact match not found in supplier discovery');
    assert.equal(factoryBCandidate.compatibilityClassification, 'exact');
    console.log(
      `[6-7] Matching & Supplier Discovery completed: ${suppliers.length} eligible supplier(s); Factory B ranked as '${factoryBCandidate.compatibilityClassification}' (score=${factoryBCandidate.matchScore}, distance=${factoryBCandidate.distanceKm} km)`
    );

    // 8. Factory B is selected -> pending reservation created
    const resvCreateRes = await apiRequest(baseUrl, 'POST', '/api/reservations', {
      token: tokenA,
      body: {
        emergencyRequestId: reqId,
        matchResultId: factoryBCandidate.matchResultId,
        requestedQuantity: 2,
        reservationType: 'lending_candidate',
        requesterNotes: 'Urgent CNC spindle stoppage in Hingna MIDC; requesting 2 pcs via lending.',
      },
    });
    assert.equal(resvCreateRes.status, 201, `Reservation creation failed: ${JSON.stringify(resvCreateRes.json)}`);
    const reservationId = resvCreateRes.json.data.reservation._id;
    console.log(`[8] Reservation created for Factory B: ${resvCreateRes.json.data.reservation.reservationCode}`);

    // 9. Factory B confirms physical availability
    const physConfirmRes = await apiRequest(
      baseUrl,
      'POST',
      `/api/reservations/${reservationId}/confirm-stock`,
      {
        token: tokenB,
        body: {
          isAvailable: true,
          confirmedAvailableQuantity: 5,
          notes: 'Physically counted 5 sealed SKF 6205-2RS1 boxes in MRO rack B-04',
        },
      }
    );
    assert.equal(physConfirmRes.status, 200, 'Physical stock confirmation failed');
    console.log('[9] Factory B confirmed physical stock availability (5 units verified)');

    // 10. Two bearings are reserved
    const acceptResvRes = await apiRequest(
      baseUrl,
      'POST',
      `/api/reservations/${reservationId}/accept`,
      {
        token: tokenB,
        body: {
          message: 'Holding 2 units of SKF 6205-2RS1 for Factory A replacement-backed lending',
        },
      }
    );
    assert.equal(acceptResvRes.status, 200, 'Reservation acceptance failed');
    const afterResvItem = await InventoryItem.findById(factoryBItem._id);
    assert.equal(afterResvItem.quantity, 5);
    assert.equal(afterResvItem.reservedQuantity, 2);
    assert.equal(afterResvItem.availableQuantity, 3);
    console.log(
      `[10] Reservation accepted | [Inventory Check - After Reservation] Total=${afterResvItem.quantity}, Reserved=${afterResvItem.reservedQuantity}, Available=${afterResvItem.availableQuantity}`
    );

    // 11 & 12. Create Lending Agreement -> evaluates borrower risk & lender inventory safety
    const replacementDeadline = new Date(Date.now() + 7 * 24 * 3_600_000).toISOString();
    const createAgRes = await apiRequest(baseUrl, 'POST', '/api/lending-agreements', {
      token: tokenA,
      body: {
        reservationId,
        replacementDeadline,
        replacementTerms: {
          method: 'identical_new',
          allowApprovedEquivalent: false,
          requireOriginalPackaging: true,
          notes: 'Factory A will procure and deliver 2 brand-new SKF 6205-2RS1 bearings within 7 days.',
        },
      },
    });
    assert.equal(createAgRes.status, 201, `Lending creation failed: ${JSON.stringify(createAgRes.json)}`);
    const agreement = createAgRes.json.data.agreement;
    const agreementId = agreement._id;

    const riskRes = await apiRequest(baseUrl, 'GET', `/api/lending-agreements/${agreementId}/risk-assessment`, {
      token: tokenB,
    });
    assert.equal(riskRes.status, 200);
    const safetyRes = await apiRequest(baseUrl, 'GET', `/api/lending-agreements/${agreementId}/inventory-safety`, {
      token: tokenB,
    });
    assert.equal(safetyRes.status, 200);
    console.log(
      `[11-12] Lending Agreement ${agreement.agreementCode} created | Borrower Risk=${riskRes.json.data.riskAssessment.riskClassification} (score=${riskRes.json.data.riskAssessment.riskScore}) | Lender Safety=${safetyRes.json.data.inventorySafety.safetyClassification}`
    );

    // 13. Both organizations accept lending terms
    const accA = await apiRequest(baseUrl, 'POST', `/api/lending-agreements/${agreementId}/accept`, {
      token: tokenA,
      body: {
        agreementVersion: agreement.agreementVersion,
        acknowledgementNote: 'Factory A accepts replacement-backed lending terms.',
      },
    });
    assert.equal(accA.status, 200);
    const accB = await apiRequest(baseUrl, 'POST', `/api/lending-agreements/${agreementId}/accept`, {
      token: tokenB,
      body: {
        agreementVersion: agreement.agreementVersion,
        acknowledgementNote: 'Factory B accepts and activates lending agreement.',
      },
    });
    assert.equal(accB.status, 200);
    assert.equal(accB.json.data.agreement.status, 'active');
    console.log('[13] Both organizations accepted lending terms (status=active)');

    // 14. Two components are dispatched
    const dispatchRes = await apiRequest(baseUrl, 'POST', `/api/lending-agreements/${agreementId}/dispatch`, {
      token: tokenB,
      body: {
        dispatchReference: 'GATEPASS-MIDC-701',
        carrierOrCourier: 'Hingna Intra-MIDC Utility Van',
        notes: 'Handed over 2 sealed SKF 6205-2RS1 bearings at Gate 2',
      },
    });
    assert.equal(dispatchRes.status, 200, `Dispatch failed: ${JSON.stringify(dispatchRes.json)}`);
    const afterDispatchItem = await InventoryItem.findById(factoryBItem._id);
    assert.equal(afterDispatchItem.quantity, 3);
    assert.equal(afterDispatchItem.reservedQuantity, 0);
    assert.equal(afterDispatchItem.availableQuantity, 3);
    console.log(
      `[14] Dispatched 2 bearings | [Inventory Check - After Dispatch] Total=${afterDispatchItem.quantity}, Reserved=${afterDispatchItem.reservedQuantity}, Available=${afterDispatchItem.availableQuantity}`
    );

    // 15. Factory A confirms physical receipt
    const receiptRes = await apiRequest(
      baseUrl,
      'POST',
      `/api/lending-agreements/${agreementId}/confirm-receipt`,
      {
        token: tokenA,
        body: {
          receivedQuantity: 2,
          receiptCondition: 'new_sealed',
          receiptNotes: 'Both SKF 6205-2RS1 bearings inspected and sent to CNC bay.',
        },
      }
    );
    assert.equal(receiptRes.status, 200);
    console.log('[15] Factory A confirmed physical receipt of 2 bearings');

    // 16 & 17. Factory A confirms production restoration & recovery metrics are calculated
    //          (Notice: production is restored BEFORE replacement obligation is fulfilled!)
    const restoreRes = await apiRequest(
      baseUrl,
      'POST',
      `/api/emergency-requests/${reqId}/restore-production`,
      {
        token: tokenA,
        body: {
          humanConfirmation: true,
          outcome: 'restored',
          restorationNotes: 'Spindle reassembled, runout verified <0.005mm, VMC-850 back in production.',
          baselineRecoveryHours: 24,
          baselineSource: 'synthetic_demo_baseline',
          baselineNotes: 'Typical 24-hour conventional distributor procurement baseline (synthetic demo value).',
        },
      }
    );
    assert.equal(restoreRes.status, 200, `Restore failed: ${JSON.stringify(restoreRes.json)}`);
    const metrics = restoreRes.json.data.recoveryMetrics;
    console.log(
      `[16-17] Production restored! Measured Actual Downtime=${metrics.measuredOperationalMetrics.actualDowntimeHours}h | Est. Downtime Avoided=${metrics.estimatedEconomicImpact.estimatedDowntimeAvoidedHours}h | Est. Gross Cost Avoided=INR ${metrics.estimatedEconomicImpact.estimatedGrossDowntimeCostAvoidedInr}`
    );

    // 18. Replacement commitment is registered
    const commitRes = await apiRequest(
      baseUrl,
      'POST',
      `/api/lending-agreements/${agreementId}/replacement`,
      {
        token: tokenA,
        body: {
          method: 'identical_new',
          isDealerBackedOrder: true,
          expectedManufacturer: 'SKF',
          expectedPartNumber: '6205-2RS1',
          requiredQuantity: 2,
          expectedDeliveryDate: new Date(Date.now() + 2 * 24 * 3_600_000).toISOString(),
          supplierOrDealerReference: 'Central India Bearings & Spares (Demo)',
          purchaseReference: 'PO-VPCW-2026-0891',
        },
      }
    );
    assert.equal(commitRes.status, 200);
    console.log('[18] Replacement commitment registered (PO-VPCW-2026-0891)');

    // 19. Replacement components are dispatched & received
    const repDispatchRes = await apiRequest(
      baseUrl,
      'POST',
      `/api/lending-agreements/${agreementId}/replacement-dispatch`,
      {
        token: tokenA,
        body: {
          quantity: 2,
          componentName: 'Deep Groove Ball Bearing 6205-2RS1',
          manufacturer: 'SKF',
          partNumber: '6205-2RS1',
          category: 'Bearing',
          condition: 'new',
          specifications: {
            innerDiameter: '25 mm',
            outerDiameter: '52 mm',
            width: '15 mm',
            sealType: '2RS1',
          },
          dispatchReference: 'CHALLAN-REP-701',
        },
      }
    );
    assert.equal(repDispatchRes.status, 200);
    const deliveryId =
      repDispatchRes.json.data.agreement.replacementDeliveries[0].deliveryId;

    const repRecvRes = await apiRequest(
      baseUrl,
      'POST',
      `/api/lending-agreements/${agreementId}/replacement-receipt`,
      {
        token: tokenB,
        body: {
          deliveryId,
          receivedQuantity: 2,
          receiptNotes: 'Received 2 sealed SKF 6205-2RS1 boxes from Factory A.',
        },
      }
    );
    assert.equal(repRecvRes.status, 200);
    console.log(`[19] Replacement delivery dispatched & received (deliveryId=${deliveryId})`);

    // 20, 21 & 22. Factory B verifies replacements -> Inventory restored -> Agreement completed
    const verifyRes = await apiRequest(
      baseUrl,
      'POST',
      `/api/lending-agreements/${agreementId}/verify-replacement`,
      {
        token: tokenB,
        body: {
          deliveryId,
          decision: 'accept',
          verificationNotes: 'Serial seals & part numbers verified as genuine SKF 6205-2RS1.',
        },
      }
    );
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.json.data.agreement.status, 'completed');

    const afterReplacementItem = await InventoryItem.findById(factoryBItem._id);
    assert.equal(afterReplacementItem.quantity, 5);
    assert.equal(afterReplacementItem.reservedQuantity, 0);
    assert.equal(afterReplacementItem.availableQuantity, 5);
    console.log(
      `[20-22] Replacement verified & agreement completed | [Inventory Check - After Replacement] Total=${afterReplacementItem.quantity}, Reserved=${afterReplacementItem.reservedQuantity}, Available=${afterReplacementItem.availableQuantity}`
    );

    // 23. Borrower reliability history updated
    const relRes = await apiRequest(baseUrl, 'GET', `/api/organizations/${orgAId}/reliability`, {
      token: tokenB,
    });
    assert.equal(relRes.status, 200);
    const rel = relRes.json.data.reliability;
    assert.equal(rel.completedAgreements, 4); // 3 historical + 1 just completed
    assert.equal(rel.onTimeReplacementPercentage, 100);
    console.log(
      `[23] Borrower reliability updated: completed=${rel.completedAgreements}, onTime=${rel.onTimeReplacementPercentage}%, hasSufficientHistory=${rel.hasSufficientHistory}`
    );

    // 24. Retrieve complete emergency timeline & dashboard summary
    const timelineRes = await apiRequest(baseUrl, 'GET', `/api/emergency-requests/${reqId}/timeline`, {
      token: tokenA,
    });
    assert.equal(timelineRes.status, 200);
    const tl = timelineRes.json.data.timeline;
    assert.equal(tl.stages.productionRecovery.status, 'restored');
    assert.equal(tl.stages.lendingObligation.status, 'completed');

    const dashRes = await apiRequest(baseUrl, 'GET', '/api/dashboard/summary', { token: tokenA });
    assert.equal(dashRes.status, 200);
    console.log(
      `[24] Complete timeline retrieved (${tl.events.length} audit events) & dashboard summary verified (restoredRequests=${dashRes.json.data.summary.emergencyRequests.restoredEmergencyRequests})`
    );

    console.log('=== PHASE 7 END-TO-END DEMO PASSED ALL 24 STEPS & INVENTORY INVARIANTS ===');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await disconnectDatabase();
  }
}

runPhase7Demo().catch((err) => {
  console.error('Phase 7 E2E Demo FAILED:', err);
  process.exit(1);
});

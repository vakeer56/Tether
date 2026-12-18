import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tether_matching_test';
process.env.JWT_SECRET = 'tether-phase4-test-secret';

const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { Organization } = await import('../src/models/Organization.js');
const { InventoryItem } = await import('../src/models/InventoryItem.js');
const { EmergencyRequest } = await import('../src/models/EmergencyRequest.js');
const {
  normalizeManufacturer,
  normalizePartNumber,
  compareSpecificationValues,
} = await import('../src/services/matching/componentNormalizer.js');
const { calculateHaversineDistanceKm } = await import('../src/services/matching/geoUtils.js');
const { evaluateTechnicalCompatibility } = await import(
  '../src/services/matching/compatibilityEngine.js'
);
const { rankCompatibleCandidates } = await import('../src/services/matching/rankingEngine.js');

const app = createApp();

describe('Phase 4 — Normalization, Compatibility & Ranking Unit Tests', () => {
  it('normalizes manufacturers, preserves bearing suffixes, and converts units accurately', () => {
    assert.equal(normalizeManufacturer('  schaeffler   fag '), 'FAG');
    assert.equal(normalizeManufacturer('Siemens AG'), 'Siemens');
    assert.equal(normalizeManufacturer('Schneider Electric Pvt. Ltd.'), 'Schneider Electric');

    // Preserve suffixes — 6205, 6205-2RS, and 6205-ZZ must stay distinct!
    assert.equal(normalizePartNumber('6205 2rs'), '6205-2RS');
    assert.notEqual(normalizePartNumber('6205'), normalizePartNumber('6205-2RS'));
    assert.notEqual(normalizePartNumber('6205-2RS'), normalizePartNumber('6205-ZZ'));

    // Unit conversion: 3.5 cm == 35 mm; 5500 W == 5.5 kW; 315 bar >= 4500 psi (~310 bar)
    assert.equal(compareSpecificationValues('inner_diameter', '3.5 cm', '35mm').matches, true);
    assert.equal(compareSpecificationValues('inner_diameter', '3.5 cm', '30mm').matches, false);
    assert.equal(compareSpecificationValues('power_kw', '5.5kW', '5500 W').matches, true);
    assert.equal(compareSpecificationValues('pressure', '4500 psi', '315 bar').matches, true);
    assert.equal(compareSpecificationValues('voltage', '24VDC', '10-30VDC').matches, true);
    assert.equal(compareSpecificationValues('voltage', '24VDC', '24VAC').matches, false);
  });

  it('enforces category-specific Stage A rules and prevents false compatibility', () => {
    const reqBearing = {
      category: 'Bearing',
      manufacturer: 'SKF',
      partNumber: '6205-2RS1',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
    };

    // Exact match
    const exactRes = evaluateTechnicalCompatibility(reqBearing, {
      category: 'Bearing',
      manufacturer: 'SKF',
      partNumber: '6205-2RS1',
      specifications: { inner_diameter: '2.5 cm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
    });
    assert.equal(exactRes.compatibilityClassification, 'exact');

    // Incompatible suffix (2RS1 vs ZZ) -> incompatible regardless of matching dimensions
    const badSuffix = evaluateTechnicalCompatibility(reqBearing, {
      category: 'Bearing',
      manufacturer: 'SKF',
      partNumber: '6205-ZZ',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: 'ZZ' },
    });
    assert.equal(badSuffix.compatibilityClassification, 'incompatible');
    assert.ok(badSuffix.conflictingSpecifications.length > 0);

    // Documented alternative from another OEM
    const altRes = evaluateTechnicalCompatibility(reqBearing, {
      category: 'Bearing',
      manufacturer: 'FAG',
      partNumber: '6205-2RSR',
      specifications: {
        inner_diameter: '25mm',
        outer_diameter: '52mm',
        width: '15mm',
        seal_type: '2RSR',
        compatible_part_numbers: ['6205-2RS1'],
      },
    });
    assert.equal(altRes.compatibilityClassification, 'compatible_alternative');

    // Missing critical info -> must be unverified_alternative, never exact or compatible_alternative
    const unverifiedRes = evaluateTechnicalCompatibility(reqBearing, {
      category: 'Bearing',
      manufacturer: 'NSK',
      partNumber: '6205',
      specifications: {},
    });
    assert.equal(unverifiedRes.compatibilityClassification, 'unverified_alternative');
    assert.equal(unverifiedRes.requiresEngineeringApproval, true);
    assert.ok(unverifiedRes.missingSpecifications.length > 0);

    // Motor voltage conflict -> incompatible
    const motorConflict = evaluateTechnicalCompatibility(
      {
        category: 'Motor',
        manufacturer: 'Siemens',
        partNumber: '1LE1001',
        specifications: { power_kw: 5.5, voltage: '415VAC', rpm: 1440, phase: '3-phase', mounting: 'B3' },
      },
      {
        category: 'Motor',
        manufacturer: 'Siemens',
        partNumber: '1LE1001',
        specifications: { power_kw: 5.5, voltage: '230VAC', rpm: 1440, phase: '3-phase', mounting: 'B3' },
      }
    );
    assert.equal(motorConflict.compatibilityClassification, 'incompatible');

    // Sensor, Belt, Valve, Switch category checks
    assert.equal(
      evaluateTechnicalCompatibility(
        {
          category: 'Sensor',
          specifications: { sensor_type: 'inductive', voltage: '24VDC', output: 'PNP NO', sensing_distance: '16mm' },
        },
        {
          category: 'Sensor',
          manufacturer: 'Omron',
          partNumber: 'E2B-M18KN16-WP-B1',
          specifications: { sensor_type: 'inductive', voltage: '10-30VDC', output: 'PNP NO', sensing_distance: '1.6cm' },
        }
      ).compatibilityClassification,
      'compatible_alternative'
    );

    assert.equal(
      evaluateTechnicalCompatibility(
        {
          category: 'Valve',
          specifications: { media_type: 'hydraulic', function: '4/3', port_size: 'NG6', coil_voltage: '24VDC' },
        },
        {
          category: 'Valve',
          specifications: { media_type: 'pneumatic', function: '4/3', port_size: 'NG6', coil_voltage: '24VDC' },
        }
      ).compatibilityClassification,
      'incompatible'
    );
  });

  it('calculates straight-line Haversine distance and performs deterministic Stage B ranking without inflating missing data', () => {
    const hingnaA = [78.9902, 21.0955];
    const hingnaB = [78.9854, 21.0918];
    const distKm = calculateHaversineDistanceKm(hingnaA, hingnaB);
    assert.ok(distKm > 0.4 && distKm < 1.0);

    const ranked = rankCompatibleCandidates(
      [
        {
          inventoryItemId: 'item-missing-price',
          compatibilityClassification: 'exact',
          technicalFitScore: 1.0,
          distanceKm: 5,
          availableQuantity: 4,
          price: null,
          supplierVerificationStatus: 'verified',
        },
        {
          inventoryItemId: 'item-priced-cheap',
          compatibilityClassification: 'exact',
          technicalFitScore: 1.0,
          distanceKm: 5,
          availableQuantity: 4,
          price: 1100,
          supplierVerificationStatus: 'verified',
        },
        {
          inventoryItemId: 'item-tie-a',
          compatibilityClassification: 'compatible_alternative',
          technicalFitScore: 0.85,
          distanceKm: 5,
          availableQuantity: 4,
          price: 1100,
          supplierVerificationStatus: 'verified',
        },
        {
          inventoryItemId: 'item-tie-b',
          compatibilityClassification: 'compatible_alternative',
          technicalFitScore: 0.85,
          distanceKm: 5,
          availableQuantity: 4,
          price: 1100,
          supplierVerificationStatus: 'verified',
        },
      ],
      { radiusKm: 50, requiredQuantity: 2 }
    );

    // Priced supplier must outrank missing-price supplier (missing price is penalized, never treated as free)
    assert.equal(ranked[0].inventoryItemId, 'item-priced-cheap');
    assert.equal(ranked[1].inventoryItemId, 'item-missing-price');
    assert.ok(ranked[1].factorCoverage.missingFactors.includes('price'));
    // Deterministic tie-breaking by inventoryItemId ascending
    assert.equal(ranked[2].inventoryItemId, 'item-tie-a');
    assert.equal(ranked[3].inventoryItemId, 'item-tie-b');
  });
});

describe('Phase 4 — Matching REST APIs & End-to-End Integration Tests', () => {
  let requesterToken;
  let otherOrgToken;
  let requesterOrg;
  let confirmedRequestId;
  let unconfirmedRequestId;
  let emptyResultRequestId;
  let cheapExactItemId;
  let unavailableItemId;
  let incompatibleItemId;
  let insufficientStockItemId;

  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();

    // Requester Factory (Hingna MIDC)
    requesterOrg = await Organization.create({
      name: 'Vidarbha Test CNC',
      type: 'factory',
      address: 'Plot F-14, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [78.9902, 21.0955] },
      contact: { phone: '+91-712-1000001', email: 'cnc@vidarbha.test' },
      verificationStatus: 'verified',
    });

    // Nearby Verified Dealer (~0.65 km)
    const nearbyDealer = await Organization.create({
      name: 'Central Test Bearings',
      type: 'dealer',
      address: 'Shop 7, MIDC Main Road, Hingna, Nagpur',
      location: { type: 'Point', coordinates: [78.9854, 21.0918] },
      contact: { phone: '+91-712-1000002', email: 'sales@central.test' },
      verificationStatus: 'verified',
    });

    // Mid-range Verified Warehouse (~19.9 km in Butibori)
    const midWarehouse = await Organization.create({
      name: 'Butibori Test Warehouse',
      type: 'warehouse',
      address: 'Plot D-19, Butibori MIDC, Nagpur',
      location: { type: 'Point', coordinates: [78.9408, 20.9225] },
      contact: { phone: '+91-712-1000003', email: 'stock@butibori.test' },
      verificationStatus: 'verified',
    });

    // Distant Verified Supplier (~56 km in Wardha)
    const distantOrg = await Organization.create({
      name: 'Wardha Test Spares',
      type: 'dealer',
      address: 'Plot B-4, MIDC, Wardha',
      location: { type: 'Point', coordinates: [78.6022, 20.7453] },
      contact: { phone: '+91-7152-1000004', email: 'dispatch@wardha.test' },
      verificationStatus: 'verified',
    });

    // Pending (Ineligible) Repair Shop (~1.1 km)
    const pendingOrg = await Organization.create({
      name: 'Unverified Repair Shop',
      type: 'repair_shop',
      address: 'Gala 12, Hingna MIDC, Nagpur',
      location: { type: 'Point', coordinates: [78.994, 21.086] },
      contact: { phone: '+91-712-1000005', email: 'service@unverified.test' },
      verificationStatus: 'pending',
    });

    const hash = await bcrypt.hash('Password123!', 10);
    const requesterUser = await User.create({
      name: 'Ananya Test',
      email: 'ananya@vidarbha.test',
      passwordHash: hash,
      role: 'org_admin',
      organizationId: requesterOrg._id,
    });
    await User.create({
      name: 'Other Org User',
      email: 'other@central.test',
      passwordHash: hash,
      role: 'org_admin',
      organizationId: nearbyDealer._id,
    });

    const loginA = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ananya@vidarbha.test', password: 'Password123!' });
    requesterToken = loginA.body.data.token;

    const loginB = await request(app)
      .post('/api/auth/login')
      .send({ email: 'other@central.test', password: 'Password123!' });
    otherOrgToken = loginB.body.data.token;

    // Seed inventory across organizations
    // 1. Requester's own matching item (must be excluded by default)
    await InventoryItem.create({
      organizationId: requesterOrg._id,
      partName: 'Own Internal SKF 6205-2RS1',
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      quantity: 10,
      price: 1000,
      availability: true,
    });

    // 2. Exact match at nearbyDealer (higher price ₹1,600)
    await InventoryItem.create({
      organizationId: nearbyDealer._id,
      partName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      condition: 'new',
      quantity: 6,
      reservedQuantity: 1, // available = 5 >= 2
      price: 1600,
      availability: true,
    });

    // 3. Exact match at midWarehouse (lower price ₹1,100)
    const cheapItem = await InventoryItem.create({
      organizationId: midWarehouse._id,
      partName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { inner_diameter: '2.5 cm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      condition: 'new',
      quantity: 12,
      reservedQuantity: 0,
      price: 1100,
      availability: true,
    });
    cheapExactItemId = cheapItem._id.toString();

    // 4. Documented alternative (FAG 6205-2RSR at nearbyDealer)
    await InventoryItem.create({
      organizationId: nearbyDealer._id,
      partName: 'FAG 6205-2RSR Sealed Ball Bearing',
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
      quantity: 4,
      price: 1350,
      availability: true,
    });

    // 5. Missing specs -> unverified_alternative
    await InventoryItem.create({
      organizationId: midWarehouse._id,
      partName: 'NSK 6205 Unverified Bearing',
      partNumber: '6205',
      manufacturer: 'NSK',
      category: 'Bearing',
      specifications: {},
      quantity: 5,
      price: 950,
      availability: true,
    });

    // 6. Incompatible suffix (6205-ZZ) -> must NEVER appear in recommendations
    const incItem = await InventoryItem.create({
      organizationId: nearbyDealer._id,
      partName: 'SKF 6205-ZZ Metal Shield Bearing',
      partNumber: '6205-ZZ',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: 'ZZ' },
      quantity: 10,
      price: 1200,
      availability: true,
    });
    incompatibleItemId = incItem._id.toString();

    // 7. Insufficient stock (qty 3, reserved 2 -> available 1 < 2)
    const insuffItem = await InventoryItem.create({
      organizationId: nearbyDealer._id,
      partName: 'SKF 6205-2RS1 Low Stock Lot',
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      quantity: 3,
      reservedQuantity: 2,
      price: 900,
      availability: true,
    });
    insufficientStockItemId = insuffItem._id.toString();

    // 8. Unavailable item (availability: false)
    const unavailItem = await InventoryItem.create({
      organizationId: nearbyDealer._id,
      partName: 'SKF 6205-2RS1 Quarantined',
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      quantity: 10,
      price: 800,
      availability: false,
    });
    unavailableItemId = unavailItem._id.toString();

    // 9. Item at pending (unverified) organization -> excluded
    await InventoryItem.create({
      organizationId: pendingOrg._id,
      partName: 'Unverified Org SKF 6205-2RS1',
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      quantity: 10,
      price: 700,
      availability: true,
    });

    // 10. Distant supplier (~56 km) -> excluded at 25km, included at 75km
    await InventoryItem.create({
      organizationId: distantOrg._id,
      partName: 'SKF 6205-2RS1 Distant Stock',
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      category: 'Bearing',
      specifications: { inner_diameter: '25mm', outer_diameter: '52mm', width: '15mm', seal_type: '2RS1' },
      quantity: 20,
      price: 1050,
      availability: true,
    });

    // Create confirmed, unconfirmed, and empty-match emergency requests
    const confirmedReq = await EmergencyRequest.create({
      requesterOrganizationId: requesterOrg._id,
      createdBy: requesterUser._id,
      breakdownDescription: 'Need 2 SKF 6205-2RS1 bearings urgently.',
      category: 'Bearing',
      componentName: 'Spindle Bearing',
      manufacturer: 'SKF',
      partNumber: '6205-2RS1',
      quantity: 2,
      maximumDistanceKm: 25,
      location: requesterOrg.location,
      status: 'confirmed',
      confirmedBy: requesterUser._id,
      confirmedAt: new Date(),
      confirmedRequirements: {
        componentName: 'Spindle Bearing',
        category: 'Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        quantity: 2,
        specifications: {
          inner_diameter: '25mm',
          outer_diameter: '52mm',
          width: '15mm',
          seal_type: '2RS1',
        },
        eligibleForCompatibilityMatching: true,
      },
    });
    confirmedRequestId = confirmedReq._id.toString();

    const unconfirmedReq = await EmergencyRequest.create({
      requesterOrganizationId: requesterOrg._id,
      createdBy: requesterUser._id,
      breakdownDescription: 'Unconfirmed bearing request.',
      category: 'Bearing',
      quantity: 1,
      location: requesterOrg.location,
      status: 'identified',
    });
    unconfirmedRequestId = unconfirmedReq._id.toString();

    const emptyReq = await EmergencyRequest.create({
      requesterOrganizationId: requesterOrg._id,
      createdBy: requesterUser._id,
      breakdownDescription: 'Need 1 rare Omron safety switch.',
      category: 'Switch',
      componentName: 'Safety Switch',
      quantity: 1,
      location: requesterOrg.location,
      status: 'confirmed',
      confirmedBy: requesterUser._id,
      confirmedAt: new Date(),
      confirmedRequirements: {
        componentName: 'Safety Switch',
        category: 'Switch',
        manufacturer: 'Pilz',
        partNumber: 'PSEN-999',
        quantity: 1,
        specifications: { switch_type: 'magnetic', voltage: '24VDC', contacts: '2NC' },
        eligibleForCompatibilityMatching: true,
      },
    });
    emptyResultRequestId = emptyReq._id.toString();
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it('rejects unconfirmed emergency requests and unauthorized cross-organization access', async () => {
    const unconfRes = await request(app)
      .post(`/api/emergency-requests/${unconfirmedRequestId}/matches`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .send({});
    assert.equal(unconfRes.status, 409);
    assert.equal(unconfRes.body.error.code, 'REQUEST_NOT_CONFIRMED');

    const crossPost = await request(app)
      .post(`/api/emergency-requests/${confirmedRequestId}/matches`)
      .set('Authorization', `Bearer ${otherOrgToken}`)
      .send({});
    assert.equal(crossPost.status, 403);

    const crossGet = await request(app)
      .get(`/api/emergency-requests/${confirmedRequestId}/matches`)
      .set('Authorization', `Bearer ${otherOrgToken}`);
    assert.equal(crossGet.status, 403);
  });

  it('generates ranked explainable matches while excluding ineligible/private/incompatible inventory', async () => {
    const res = await request(app)
      .post(`/api/emergency-requests/${confirmedRequestId}/matches`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .send({ radiusKm: 25 });

    assert.equal(res.status, 201);
    const data = res.body.data;
    assert.equal(data.snapshotVersion, 1);
    assert.equal(data.isStale, false);

    // Within 25km: 2 exact (nearbyDealer + midWarehouse), 1 compatible_alternative (FAG 6205-2RSR)
    assert.equal(data.matches.length, 3);
    assert.equal(data.unverifiedAlternatives.length, 1);
    assert.equal(data.unverifiedAlternatives[0].compatibilityClassification, 'unverified_alternative');

    // Incompatible, unavailable, insufficient-stock, own-org, pending-org, and >25km items must NEVER appear
    const returnedItemIds = new Set([
      ...data.matches.map((m) => m.inventoryItemId),
      ...data.unverifiedAlternatives.map((m) => m.inventoryItemId),
    ]);
    assert.equal(returnedItemIds.has(incompatibleItemId), false);
    assert.equal(returnedItemIds.has(unavailableItemId), false);
    assert.equal(returnedItemIds.has(insufficientStockItemId), false);
    assert.equal(data.summary.excludedUnavailableCount, 1);
    assert.equal(data.summary.excludedInsufficientStockCount, 1);
    assert.equal(data.summary.incompatibleCount, 1);

    // Verify explainability and non-fabricated metadata
    const topMatch = data.matches[0];
    assert.ok(topMatch.matchId.startsWith('MR-'));
    assert.equal(topMatch.distanceType, 'straight_line_haversine');
    assert.equal(topMatch.deliveryEta, null);
    assert.equal(topMatch.deliveryEtaStatus, 'unavailable');
    assert.equal(topMatch.stockConfirmationStatus, 'not_requested');
    assert.equal(topMatch.scoringFactors.length, 6);
    assert.ok(topMatch.explanation.length > 20);
  });

  it('supports pagination, radius/manufacturer/condition/classification/price filters, and distance/score sorting', async () => {
    // Filter by manufacturer SKF & sort by distance asc
    const skfDist = await request(app)
      .get(`/api/emergency-requests/${confirmedRequestId}/matches?manufacturer=skf&sortBy=distanceKm&sortOrder=asc`)
      .set('Authorization', `Bearer ${requesterToken}`);
    assert.equal(skfDist.status, 200);
    assert.equal(skfDist.body.data.matches.length, 2);
    assert.ok(skfDist.body.data.matches[0].distanceKm <= skfDist.body.data.matches[1].distanceKm);

    // Filter by price <= 1200 -> only cheapExactItemId (1100)
    const priceRes = await request(app)
      .get(`/api/emergency-requests/${confirmedRequestId}/matches?maxPrice=1200`)
      .set('Authorization', `Bearer ${requesterToken}`);
    assert.equal(priceRes.status, 200);
    assert.equal(priceRes.body.data.matches.length, 1);
    assert.equal(priceRes.body.data.matches[0].inventoryItemId, cheapExactItemId);

    // Classification filter for unverified_alternative
    const unverRes = await request(app)
      .get(`/api/emergency-requests/${confirmedRequestId}/matches?classification=unverified_alternative`)
      .set('Authorization', `Bearer ${requesterToken}`);
    assert.equal(unverRes.status, 200);
    assert.equal(unverRes.body.data.matches.length, 1);

    // Pagination
    const page1 = await request(app)
      .get(`/api/emergency-requests/${confirmedRequestId}/matches?page=1&limit=2`)
      .set('Authorization', `Bearer ${requesterToken}`);
    assert.equal(page1.body.data.matches.length, 2);
    assert.equal(page1.body.data.pagination.total, 3);
    assert.equal(page1.body.data.pagination.totalPages, 2);

    // Single match detail endpoint
    const matchCode = page1.body.data.matches[0].matchId;
    const singleRes = await request(app)
      .get(`/api/emergency-requests/${confirmedRequestId}/matches/${matchCode}`)
      .set('Authorization', `Bearer ${requesterToken}`);
    assert.equal(singleRes.status, 200);
    assert.equal(singleRes.body.data.match.matchId, matchCode);
  });

  it('includes distant supplier when radiusKm increases, detects stale inventory changes, and refreshes snapshot', async () => {
    // Refresh with 75 km radius -> picks up Wardha supplier (~56 km away)
    const wideRefresh = await request(app)
      .post(`/api/emergency-requests/${confirmedRequestId}/matches/refresh`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .send({ radiusKm: 75 });
    assert.equal(wideRefresh.status, 200);
    assert.equal(wideRefresh.body.data.snapshotVersion, 2);
    assert.equal(wideRefresh.body.data.matches.length, 4); // +1 distant SKF exact match

    // Mutate supplier inventory -> GET /matches must report isStale: true
    await InventoryItem.findByIdAndUpdate(cheapExactItemId, { price: 1250 });

    const staleCheck = await request(app)
      .get(`/api/emergency-requests/${confirmedRequestId}/matches`)
      .set('Authorization', `Bearer ${requesterToken}`);
    assert.equal(staleCheck.status, 200);
    assert.equal(staleCheck.body.data.isStale, true);
    assert.ok(staleCheck.body.data.staleReasons.length > 0);

    // Refresh again -> isStale becomes false and snapshotVersion increments to 3
    const afterRefresh = await request(app)
      .post(`/api/emergency-requests/${confirmedRequestId}/matches/refresh`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .send({ radiusKm: 50 });
    assert.equal(afterRefresh.status, 200);
    assert.equal(afterRefresh.body.data.snapshotVersion, 3);
    assert.equal(afterRefresh.body.data.isStale, false);
    // 50 km excludes Wardha (~56 km) -> back to 3 recommended matches
    assert.equal(afterRefresh.body.data.matches.length, 3);
  });

  it('handles empty matching results gracefully without fabricating candidates', async () => {
    const emptyPost = await request(app)
      .post(`/api/emergency-requests/${emptyResultRequestId}/matches`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .send({ radiusKm: 25 });
    assert.equal(emptyPost.status, 201);
    assert.equal(emptyPost.body.data.matches.length, 0);
    assert.equal(emptyPost.body.data.unverifiedAlternatives.length, 0);

    const emptyGet = await request(app)
      .get(`/api/emergency-requests/${emptyResultRequestId}/matches`)
      .set('Authorization', `Bearer ${requesterToken}`);
    assert.equal(emptyGet.status, 200);
    assert.equal(emptyGet.body.data.matches.length, 0);
    assert.equal(emptyGet.body.data.pagination.total, 0);
    assert.equal(emptyGet.body.data.isStale, false);
  });
});

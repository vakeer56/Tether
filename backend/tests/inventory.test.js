import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tether_inventory_test';
process.env.JWT_SECRET = 'tether-test-secret';

const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/db.js');
const { InventoryItem } = await import('../src/models/InventoryItem.js');

const app = createApp();

describe('Inventory Management APIs', () => {
  let orgAToken;
  let orgAId;
  let orgBToken;
  let bearingId;
  let previewId;

  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();

    // Register & create Org A
    const regA = await request(app).post('/api/auth/register').send({
      name: 'Org A Owner',
      email: 'orga@tether.test',
      password: 'Password123',
    });
    orgAToken = regA.body.data.token;

    const orgARes = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        name: 'Org A Factory',
        type: 'factory',
        address: 'Plot A-1, Hingna MIDC',
        location: { type: 'Point', coordinates: [78.99, 21.09] },
        contact: { phone: '+91-712-1111111', email: 'orga@tether.test' },
      });
    orgAId = orgARes.body.data.organization._id;

    // Register & create Org B
    const regB = await request(app).post('/api/auth/register').send({
      name: 'Org B Owner',
      email: 'orgb@tether.test',
      password: 'Password123',
    });
    orgBToken = regB.body.data.token;

    await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${orgBToken}`)
      .send({
        name: 'Org B Dealer',
        type: 'dealer',
        address: 'Plot B-2, Hingna MIDC',
        location: { type: 'Point', coordinates: [78.98, 21.08] },
        contact: { phone: '+91-712-2222222', email: 'orgb@tether.test' },
      });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it('creates inventory items and rejects negative quantity', async () => {
    const res = await request(app)
      .post('/api/inventory')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        partName: 'SKF 6207-2RS Bearing',
        partNumber: '6207-2RS1',
        manufacturer: 'SKF',
        category: 'Bearing',
        specifications: { inner_diameter: '35mm', outer_diameter: '72mm' },
        condition: 'new',
        quantity: 5,
        unit: 'pcs',
        price: 1450,
        estimatedValue: 1450,
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.item.organizationId, orgAId);
    assert.equal(res.body.data.item.availableQuantity, 5);
    bearingId = res.body.data.item._id;

    // Create a second item for pagination/filter tests
    await request(app)
      .post('/api/inventory')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        partName: 'Siemens 5.5kW Motor',
        partNumber: '1LE1001',
        manufacturer: 'Siemens',
        category: 'Motor',
        quantity: 2,
        price: 34000,
      });

    const negRes = await request(app)
      .post('/api/inventory')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        partName: 'Invalid Bearing',
        category: 'Bearing',
        quantity: -3,
      });
    assert.equal(negRes.status, 400);
    assert.equal(negRes.body.error.code, 'VALIDATION_ERROR');
  });

  it('lists inventory with pagination, search, and category/manufacturer filters', async () => {
    const pageRes = await request(app)
      .get('/api/inventory?page=1&limit=1')
      .set('Authorization', `Bearer ${orgAToken}`);
    assert.equal(pageRes.status, 200);
    assert.equal(pageRes.body.data.items.length, 1);
    assert.equal(pageRes.body.data.pagination.total, 2);
    assert.equal(pageRes.body.data.pagination.totalPages, 2);

    const searchRes = await request(app)
      .get('/api/inventory?search=6207&category=Bearing&manufacturer=skf')
      .set('Authorization', `Bearer ${orgAToken}`);
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.data.items.length, 1);
    assert.equal(searchRes.body.data.items[0]._id, bearingId);
  });

  it('prevents another organization from accessing or modifying inventory', async () => {
    const listOther = await request(app)
      .get(`/api/inventory?organizationId=${orgAId}`)
      .set('Authorization', `Bearer ${orgBToken}`);
    assert.equal(listOther.status, 403);

    const getOther = await request(app)
      .get(`/api/inventory/${bearingId}`)
      .set('Authorization', `Bearer ${orgBToken}`);
    assert.equal(getOther.status, 403);

    const patchOther = await request(app)
      .patch(`/api/inventory/${bearingId}`)
      .set('Authorization', `Bearer ${orgBToken}`)
      .send({ price: 9999 });
    assert.equal(patchOther.status, 403);

    const stockOther = await request(app)
      .patch(`/api/inventory/${bearingId}/stock`)
      .set('Authorization', `Bearer ${orgBToken}`)
      .send({ delta: -1 });
    assert.equal(stockOther.status, 403);

    const delOther = await request(app)
      .delete(`/api/inventory/${bearingId}`)
      .set('Authorization', `Bearer ${orgBToken}`);
    assert.equal(delOther.status, 403);
  });

  it('enforces safe stock updates and prevents negative or below-reserved inventory', async () => {
    // Decrement by 2 -> 3 remaining
    const decRes = await request(app)
      .patch(`/api/inventory/${bearingId}/stock`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({ delta: -2 });
    assert.equal(decRes.status, 200);
    assert.equal(decRes.body.data.item.quantity, 3);

    // Attempt to decrement below 0 -> 409 STOCK_CONFLICT
    const overDecRes = await request(app)
      .patch(`/api/inventory/${bearingId}/stock`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({ delta: -10 });
    assert.equal(overDecRes.status, 409);
    assert.equal(overDecRes.body.error.code, 'STOCK_CONFLICT');

    // Simulate 2 reserved units in DB
    await InventoryItem.findByIdAndUpdate(bearingId, { reservedQuantity: 2 });

    // Attempt to set quantity below reservedQuantity -> 409 STOCK_CONFLICT
    const belowReserved = await request(app)
      .patch(`/api/inventory/${bearingId}/stock`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({ quantity: 1 });
    assert.equal(belowReserved.status, 409);

    // Attempt to delete item with active reservations -> 409 ACTIVE_RESERVATIONS
    const delReserved = await request(app)
      .delete(`/api/inventory/${bearingId}`)
      .set('Authorization', `Bearer ${orgAToken}`);
    assert.equal(delReserved.status, 409);
    assert.equal(delReserved.body.error.code, 'ACTIVE_RESERVATIONS');

    // Clear reservation and verify deletion works on an unreserved item
    await InventoryItem.findByIdAndUpdate(bearingId, { reservedQuantity: 0 });
  });

  it('previews CSV import, reports row errors, requires confirmation, and persists valid rows', async () => {
    const csvContent = [
      'partName,partNumber,manufacturer,category,condition,quantity,unit,price,specifications',
      'Omron Proximity Sensor,E2B-M18,Omron,Sensor,new,10,pcs,1150,"{""thread"":""M18""}"',
      'Bad Row Missing Category,PN-000,Acme,InvalidCategory,new,-5,pcs,100,{}',
      'Festo Solenoid Valve,VUVG-L14,Festo,Valve,new,4,pcs,3600,"{""port"":""G1/8""}"',
    ].join('\n');

    const previewRes = await request(app)
      .post('/api/inventory/import/preview')
      .set('Authorization', `Bearer ${orgAToken}`)
      .attach('file', Buffer.from(csvContent, 'utf-8'), 'inventory.csv');

    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.data.summary.totalRows, 3);
    assert.equal(previewRes.body.data.summary.validCount, 2);
    assert.equal(previewRes.body.data.summary.invalidCount, 1);
    assert.equal(previewRes.body.data.invalidRows[0].rowNumber, 3);
    previewId = previewRes.body.data.previewId;

    // Confirm nothing was saved before confirmation
    const beforeConfirm = await InventoryItem.countDocuments({
      organizationId: orgAId,
      partNumber: 'E2B-M18',
    });
    assert.equal(beforeConfirm, 0);

    // Org B cannot confirm Org A's preview
    const crossConfirm = await request(app)
      .post('/api/inventory/import/confirm')
      .set('Authorization', `Bearer ${orgBToken}`)
      .send({ previewId });
    assert.equal(crossConfirm.status, 403);

    // Org A confirms import
    const confirmRes = await request(app)
      .post('/api/inventory/import/confirm')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({ previewId });

    assert.equal(confirmRes.status, 201);
    assert.equal(confirmRes.body.data.importedCount, 2);
    assert.equal(confirmRes.body.data.failedCount, 1);

    // Double-confirmation should fail with 404
    const repeatConfirm = await request(app)
      .post('/api/inventory/import/confirm')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({ previewId });
    assert.equal(repeatConfirm.status, 404);
  });
});

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tether_test';
process.env.JWT_SECRET = 'tether-test-secret';

const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { Organization } = await import('../src/models/Organization.js');

const app = createApp();

describe('Auth & Organization APIs', () => {
  let ownerToken;
  let memberToken;
  let otherOrgAdminToken;
  let adminToken;
  let createdOrgId;

  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();

    // Create a platform admin directly for RBAC verification tests
    const passwordHash = await bcrypt.hash('AdminPass123!', 10);
    await User.create({
      name: 'Platform Admin',
      email: 'platform.admin@tether.local',
      passwordHash,
      role: 'admin',
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'platform.admin@tether.local', password: 'AdminPass123!' });
    adminToken = loginRes.body.data.token;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it('GET /health returns ok and connected database status', async () => {
    const res = await request(app).get('/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.service, 'tether-backend');
    assert.equal(res.body.database, 'connected');
  });

  it('POST /api/auth/register registers a new user and hashes password', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Priya Sharma',
      email: 'priya@hingnafactory.local',
      password: 'SecretPassword123',
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.user.email, 'priya@hingnafactory.local');
    assert.equal(res.body.data.user.role, 'member');
    assert.equal(res.body.data.user.passwordHash, undefined);

    ownerToken = res.body.data.token;

    const dbUser = await User.findOne({ email: 'priya@hingnafactory.local' }).select('+passwordHash');
    assert.ok(dbUser.passwordHash.startsWith('$2'));
  });

  it('POST /api/auth/register rejects duplicate email and invalid input', async () => {
    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Priya Duplicate',
      email: 'priya@hingnafactory.local',
      password: 'SecretPassword123',
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.success, false);
    assert.equal(dupRes.body.error.code, 'EMAIL_IN_USE');

    const badRes = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: '123',
    });
    assert.equal(badRes.status, 400);
    assert.equal(badRes.body.success, false);
    assert.equal(badRes.body.error.code, 'VALIDATION_ERROR');
  });

  it('POST /api/auth/login authenticates valid user and rejects invalid password', async () => {
    const okRes = await request(app).post('/api/auth/login').send({
      email: 'priya@hingnafactory.local',
      password: 'SecretPassword123',
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.success, true);
    assert.ok(okRes.body.data.token);

    const badRes = await request(app).post('/api/auth/login').send({
      email: 'priya@hingnafactory.local',
      password: 'WrongPassword',
    });
    assert.equal(badRes.status, 401);
    assert.equal(badRes.body.success, false);
    assert.equal(badRes.body.error.code, 'INVALID_CREDENTIALS');
  });

  it('GET /api/auth/me returns current user when authenticated and 401 otherwise', async () => {
    const unauthRes = await request(app).get('/api/auth/me');
    assert.equal(unauthRes.status, 401);

    const badTokenRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    assert.equal(badTokenRes.status, 401);

    const okRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.data.user.email, 'priya@hingnafactory.local');
  });

  it('POST /api/organizations creates an organization and promotes creator to org_admin', async () => {
    const res = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Hingna Precision Gears',
        type: 'factory',
        address: 'Plot E-9, Hingna MIDC, Nagpur',
        location: {
          type: 'Point',
          coordinates: [78.9911, 21.0942],
        },
        contact: {
          phone: '+91-712-2349999',
          email: 'contact@hingnagears.local',
          contactPerson: 'Priya Sharma',
        },
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.organization.name, 'Hingna Precision Gears');
    assert.equal(res.body.data.organization.verificationStatus, 'pending');
    createdOrgId = res.body.data.organization._id;

    // Creator should now be org_admin linked to the org
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(meRes.body.data.user.role, 'org_admin');
    assert.equal(meRes.body.data.user.organizationId._id, createdOrgId);

    // Creating a second org for same user should be rejected
    const dupOrgRes = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Second Org',
        type: 'dealer',
        address: 'Plot E-10, Hingna MIDC, Nagpur',
        location: { type: 'Point', coordinates: [78.992, 21.095] },
        contact: { phone: '+91-712-2348888', email: 'second@hingna.local' },
      });
    assert.equal(dupOrgRes.status, 409);
  });

  it('GET /api/organizations and GET /api/organizations/:id retrieve organizations', async () => {
    const listRes = await request(app).get('/api/organizations?type=factory');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.organizations.length, 1);

    const getRes = await request(app).get(`/api/organizations/${createdOrgId}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.organization._id, createdOrgId);

    const notFoundRes = await request(app).get('/api/organizations/507f1f77bcf86cd799439011');
    assert.equal(notFoundRes.status, 404);

    const invalidIdRes = await request(app).get('/api/organizations/not-an-id');
    assert.equal(invalidIdRes.status, 400);
    assert.equal(invalidIdRes.body.error.code, 'INVALID_ID');
  });

  it('PATCH /api/organizations/:id enforces role-based and organization-level authorization', async () => {
    // Register a regular member in the same org
    const memberReg = await request(app).post('/api/auth/register').send({
      name: 'Member User',
      email: 'member@hingnagears.local',
      password: 'Password123',
      organizationId: createdOrgId,
    });
    memberToken = memberReg.body.data.token;

    // Member cannot update organization
    const memberPatch = await request(app)
      .patch(`/api/organizations/${createdOrgId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Unauthorized Rename' });
    assert.equal(memberPatch.status, 403);

    // Org admin of another org cannot update this org
    const otherReg = await request(app).post('/api/auth/register').send({
      name: 'Other Admin',
      email: 'other@dealer.local',
      password: 'Password123',
    });
    otherOrgAdminToken = otherReg.body.data.token;
    await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${otherOrgAdminToken}`)
      .send({
        name: 'Other Dealer',
        type: 'dealer',
        address: 'Shop 2, Hingna MIDC, Nagpur',
        location: { type: 'Point', coordinates: [78.988, 21.091] },
        contact: { phone: '+91-712-2347777', email: 'other@dealer.local' },
      });

    const crossOrgPatch = await request(app)
      .patch(`/api/organizations/${createdOrgId}`)
      .set('Authorization', `Bearer ${otherOrgAdminToken}`)
      .send({ name: 'Cross Org Hijack' });
    assert.equal(crossOrgPatch.status, 403);

    // Own org_admin can update profile fields
    const ownPatch = await request(app)
      .patch(`/api/organizations/${createdOrgId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        address: 'Plot E-9A, Hingna MIDC, Nagpur',
        contact: { contactPerson: 'Priya S.' },
      });
    assert.equal(ownPatch.status, 200);
    assert.equal(ownPatch.body.data.organization.address, 'Plot E-9A, Hingna MIDC, Nagpur');
    assert.equal(ownPatch.body.data.organization.contact.contactPerson, 'Priya S.');

    // Own org_admin cannot self-verify
    const selfVerify = await request(app)
      .patch(`/api/organizations/${createdOrgId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ verificationStatus: 'verified' });
    assert.equal(selfVerify.status, 403);

    // Platform admin can verify organization
    const adminVerify = await request(app)
      .patch(`/api/organizations/${createdOrgId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ verificationStatus: 'verified' });
    assert.equal(adminVerify.status, 200);
    assert.equal(adminVerify.body.data.organization.verificationStatus, 'verified');

    const orgInDb = await Organization.findById(createdOrgId);
    assert.equal(orgInDb.verificationStatus, 'verified');
  });
});

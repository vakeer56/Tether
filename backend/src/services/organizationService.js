import { Organization } from '../models/Organization.js';
import { AppError } from '../utils/AppError.js';

export async function createOrganization(user, payload) {
  if (user.organizationId && user.role !== 'admin') {
    throw new AppError(
      'User already belongs to an organization',
      409,
      'ALREADY_HAS_ORGANIZATION'
    );
  }

  const organization = await Organization.create({
    ...payload,
    verificationStatus: 'pending',
  });

  if (user.role !== 'admin') {
    user.organizationId = organization._id;
    user.role = 'org_admin';
    await user.save();
  }

  return organization;
}

export async function listOrganizations(filters = {}) {
  const query = {};
  if (filters.type) {
    query.type = filters.type;
  }
  if (filters.verificationStatus) {
    query.verificationStatus = filters.verificationStatus;
  }

  return Organization.find(query).sort({ createdAt: -1 });
}

export async function getOrganizationById(organizationId) {
  const organization = await Organization.findById(organizationId);
  if (!organization) {
    throw new AppError('Organization not found', 404, 'ORGANIZATION_NOT_FOUND');
  }
  return organization;
}

export async function updateOrganization(user, organizationId, payload) {
  const organization = await Organization.findById(organizationId);
  if (!organization) {
    throw new AppError('Organization not found', 404, 'ORGANIZATION_NOT_FOUND');
  }

  const isPlatformAdmin = user.role === 'admin';
  const isOwnOrgAdmin =
    user.role === 'org_admin' &&
    user.organizationId &&
    user.organizationId.toString() === organizationId;

  if (!isPlatformAdmin && !isOwnOrgAdmin) {
    throw new AppError(
      'You are not authorized to update this organization',
      403,
      'FORBIDDEN'
    );
  }

  if (payload.verificationStatus !== undefined && !isPlatformAdmin) {
    throw new AppError(
      'Only platform administrators can update verification status',
      403,
      'FORBIDDEN'
    );
  }

  if (payload.contact) {
    organization.contact = {
      ...organization.contact.toObject(),
      ...payload.contact,
    };
  }

  const updatableFields = ['name', 'type', 'address', 'location', 'verificationStatus'];
  for (const field of updatableFields) {
    if (payload[field] !== undefined) {
      organization[field] = payload[field];
    }
  }

  await organization.save();
  return organization;
}

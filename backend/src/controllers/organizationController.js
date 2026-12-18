import {
  createOrganization as createOrganizationService,
  getOrganizationById as getOrganizationByIdService,
  listOrganizations as listOrganizationsService,
  updateOrganization as updateOrganizationService,
} from '../services/organizationService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function createOrganization(req, res) {
  const organization = await createOrganizationService(req.user, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Organization created successfully',
    data: { organization },
  });
}

export async function listOrganizations(req, res) {
  const organizations = await listOrganizationsService(req.validatedQuery || req.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Organizations fetched successfully',
    data: { organizations },
  });
}

export async function getOrganizationById(req, res) {
  const organization = await getOrganizationByIdService(req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Organization fetched successfully',
    data: { organization },
  });
}

export async function updateOrganization(req, res) {
  const organization = await updateOrganizationService(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Organization updated successfully',
    data: { organization },
  });
}

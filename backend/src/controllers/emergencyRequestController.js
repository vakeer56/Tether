import {
  cancelEmergencyRequest,
  clarifyEmergencyRequest,
  confirmEmergencyRequest,
  createEmergencyRequest,
  getEmergencyRequestById,
  getEmergencyRequestImage,
  listEmergencyRequests,
  softDeleteEmergencyRequest,
  triggerEmergencyRequestIdentification,
  updateEmergencyRequest,
} from '../services/emergencyRequestService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function createRequest(req, res) {
  const requestDoc = await createEmergencyRequest(req.user, req.body, req.files || []);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Emergency request created successfully',
    data: { request: requestDoc },
  });
}

export async function listRequests(req, res) {
  const result = await listEmergencyRequests(req.user, req.validatedQuery || req.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Emergency requests fetched successfully',
    data: result,
  });
}

export async function getRequest(req, res) {
  const requestDoc = await getEmergencyRequestById(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Emergency request fetched successfully',
    data: { request: requestDoc },
  });
}

export async function updateRequest(req, res) {
  const requestDoc = await updateEmergencyRequest(
    req.user,
    req.params.id,
    req.body,
    req.files || []
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Emergency request updated successfully',
    data: { request: requestDoc },
  });
}

export async function deleteRequest(req, res) {
  const result = await softDeleteEmergencyRequest(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Emergency request deleted successfully',
    data: result,
  });
}

export async function identifyRequest(req, res) {
  const requestDoc = await triggerEmergencyRequestIdentification(
    req.user,
    req.params.id,
    req.body || {},
    req.files || []
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Component identification completed',
    data: { request: requestDoc },
  });
}

export async function clarifyRequest(req, res) {
  const requestDoc = await clarifyEmergencyRequest(
    req.user,
    req.params.id,
    req.body,
    req.files || []
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Clarification answers processed successfully',
    data: { request: requestDoc },
  });
}

export async function confirmRequest(req, res) {
  const requestDoc = await confirmEmergencyRequest(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Emergency request requirements confirmed successfully',
    data: { request: requestDoc },
  });
}

export async function cancelRequest(req, res) {
  const requestDoc = await cancelEmergencyRequest(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Emergency request cancelled successfully',
    data: { request: requestDoc },
  });
}

export async function serveRequestImage(req, res) {
  const { buffer, mimeType, sizeBytes } = await getEmergencyRequestImage(
    req.user,
    req.params.id,
    req.params.imageId
  );
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Length', sizeBytes);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  return res.status(200).send(buffer);
}

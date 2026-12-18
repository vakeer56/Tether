import {
  generateEmergencyRequestMatches,
  getEmergencyRequestMatchById,
  listEmergencyRequestMatches,
  refreshEmergencyRequestMatches,
} from '../services/matching/matchingService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function generateMatches(req, res) {
  const result = await generateEmergencyRequestMatches(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Spare-part matches generated successfully',
    data: result,
  });
}

export async function listMatches(req, res) {
  const result = await listEmergencyRequestMatches(
    req.user,
    req.params.id,
    req.validatedQuery || req.query
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Spare-part matches fetched successfully',
    data: result,
  });
}

export async function getMatch(req, res) {
  const result = await getEmergencyRequestMatchById(req.user, req.params.id, req.params.matchId);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Match result fetched successfully',
    data: result,
  });
}

export async function refreshMatches(req, res) {
  const result = await refreshEmergencyRequestMatches(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Spare-part matches refreshed successfully',
    data: result,
  });
}

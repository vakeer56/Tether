import {
  getEmergencyRequestTimeline,
  recordProductionRestoration,
} from '../services/recoveryTrackingService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function restoreProduction(req, res) {
  const result = await recordProductionRestoration(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message:
      result.productionRestoration.status === 'restored'
        ? 'Production restoration confirmed and recovery metrics calculated'
        : 'Production restoration failure recorded; emergency request remains open for further sourcing',
    data: result,
  });
}

export async function getTimeline(req, res) {
  const timeline = await getEmergencyRequestTimeline(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Emergency request timeline fetched successfully',
    data: { timeline },
  });
}

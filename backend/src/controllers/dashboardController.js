import {
  getDashboardRecentActivity,
  getDashboardRecoveryMetrics,
  getDashboardSummary,
} from '../services/dashboardService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function dashboardSummary(req, res) {
  const summary = await getDashboardSummary(req.user, req.validatedQuery || req.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Dashboard summary fetched successfully',
    data: { summary },
  });
}

export async function dashboardRecentActivity(req, res) {
  const result = await getDashboardRecentActivity(req.user, req.validatedQuery || req.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Recent activity fetched successfully',
    data: result,
  });
}

export async function dashboardRecoveryMetrics(req, res) {
  const metrics = await getDashboardRecoveryMetrics(req.user, req.validatedQuery || req.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Recovery metrics fetched successfully',
    data: { recoveryMetrics: metrics },
  });
}

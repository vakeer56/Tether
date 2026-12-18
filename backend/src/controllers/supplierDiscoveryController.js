import { discoverEligibleSuppliers } from '../services/supplierDiscoveryService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function listEligibleSuppliers(req, res) {
  const result = await discoverEligibleSuppliers(
    req.user,
    req.params.id,
    req.validatedQuery || req.query
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Eligible suppliers fetched successfully',
    data: result,
  });
}

import { getBorrowerReliabilitySummary } from '../services/lending/borrowerReliabilityService.js';
import {
  acceptLendingAgreement,
  cancelLendingAgreement,
  confirmBorrowerReceipt,
  confirmReplacementReceipt,
  createLendingAgreement,
  dispatchLentComponent,
  dispatchReplacement,
  getLendingAgreementById,
  getLendingAgreementHistory,
  getLendingAgreementInventorySafety,
  getLendingAgreementRiskAssessment,
  listLendingAgreements,
  listLendingAlerts,
  openLendingDispute,
  recordReplacementCommitment,
  rejectLendingAgreement,
  resolveLendingDispute,
  reviseLendingAgreementTerms,
  verifyReplacementDelivery,
} from '../services/lending/lendingAgreementService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function createAgreement(req, res) {
  const agreement = await createLendingAgreement(req.user, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Lending agreement created successfully',
    data: { agreement },
  });
}

export async function reviseAgreement(req, res) {
  const agreement = await reviseLendingAgreementTerms(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lending agreement terms revised; fresh mutual acceptance required',
    data: { agreement },
  });
}

export async function listAgreements(req, res) {
  const result = await listLendingAgreements(req.user, req.validatedQuery || req.query, 'all');
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lending agreements fetched successfully',
    data: result,
  });
}

export async function listIncomingAgreements(req, res) {
  const result = await listLendingAgreements(
    req.user,
    req.validatedQuery || req.query,
    'incoming'
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Incoming lending agreements fetched successfully',
    data: result,
  });
}

export async function listOutgoingAgreements(req, res) {
  const result = await listLendingAgreements(
    req.user,
    req.validatedQuery || req.query,
    'outgoing'
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Outgoing lending agreements fetched successfully',
    data: result,
  });
}

export async function listOverdueAgreements(req, res) {
  const result = await listLendingAgreements(
    req.user,
    req.validatedQuery || req.query,
    'overdue'
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Overdue lending agreements fetched successfully',
    data: result,
  });
}

export async function listAlerts(req, res) {
  const result = await listLendingAlerts(req.user, req.validatedQuery || req.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lending alerts fetched successfully',
    data: result,
  });
}

export async function getAgreement(req, res) {
  const agreement = await getLendingAgreementById(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lending agreement fetched successfully',
    data: { agreement },
  });
}

export async function acceptAgreement(req, res) {
  const agreement = await acceptLendingAgreement(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message:
      agreement.status === 'active'
        ? 'Agreement accepted by both parties and activated'
        : 'Agreement acceptance recorded; awaiting counterparty acceptance',
    data: { agreement },
  });
}

export async function rejectAgreement(req, res) {
  const agreement = await rejectLendingAgreement(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lending agreement rejected successfully',
    data: { agreement },
  });
}

export async function cancelAgreement(req, res) {
  const agreement = await cancelLendingAgreement(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lending agreement cancelled successfully',
    data: { agreement },
  });
}

export async function dispatchAgreement(req, res) {
  const agreement = await dispatchLentComponent(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lent component dispatched and inventory hold consumed',
    data: { agreement },
  });
}

export async function confirmReceipt(req, res) {
  const agreement = await confirmBorrowerReceipt(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Borrower receipt confirmed successfully',
    data: { agreement },
  });
}

export async function recordReplacement(req, res) {
  const agreement = await recordReplacementCommitment(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Replacement commitment recorded successfully',
    data: { agreement },
  });
}

export async function dispatchReplacementDelivery(req, res) {
  const agreement = await dispatchReplacement(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Replacement delivery dispatched successfully',
    data: { agreement },
  });
}

export async function receiveReplacementDelivery(req, res) {
  const agreement = await confirmReplacementReceipt(req.user, req.params.id, req.body || {});
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Replacement delivery receipt confirmed',
    data: { agreement },
  });
}

export async function verifyReplacement(req, res) {
  const agreement = await verifyReplacementDelivery(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message:
      agreement.status === 'completed'
        ? 'Replacement verified, inventory credited, and lending agreement completed'
        : 'Replacement verification recorded',
    data: { agreement },
  });
}

export async function openDispute(req, res) {
  const agreement = await openLendingDispute(req.user, req.params.id, req.body, req.files || []);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Lending dispute opened successfully',
    data: { agreement },
  });
}

export async function resolveDispute(req, res) {
  const agreement = await resolveLendingDispute(req.user, req.params.id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lending dispute resolved successfully',
    data: { agreement },
  });
}

export async function getAgreementHistory(req, res) {
  const result = await getLendingAgreementHistory(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lending agreement audit history fetched successfully',
    data: result,
  });
}

export async function getRiskAssessment(req, res) {
  const refresh = req.query.refresh === 'true';
  const result = await getLendingAgreementRiskAssessment(req.user, req.params.id, { refresh });
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Borrower risk assessment fetched successfully',
    data: result,
  });
}

export async function getInventorySafety(req, res) {
  const result = await getLendingAgreementInventorySafety(req.user, req.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Lender inventory safety assessment fetched successfully',
    data: result,
  });
}

export async function getOrganizationReliability(req, res) {
  const orgId = req.params.organizationId || req.params.id;
  const summary = await getBorrowerReliabilitySummary(orgId);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Borrower reliability summary fetched successfully',
    data: { reliability: summary },
  });
}

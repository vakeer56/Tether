import {
  ACTIVE_LENDING_STATUSES,
  LendingAgreement,
} from '../../models/LendingAgreement.js';
import { Organization } from '../../models/Organization.js';
import { AppError } from '../../utils/AppError.js';

/**
 * Derives a factual borrower reliability summary strictly from persisted
 * LendingAgreement records. Never fabricates history and never penalizes
 * the borrower for lender-caused delays or unresolved third-party claims.
 */
export async function getBorrowerReliabilitySummary(organizationId, { excludeAgreementId = null } = {}) {
  const org = await Organization.findById(organizationId)
    .select('_id name type verificationStatus createdAt')
    .lean();

  if (!org) {
    throw new AppError('Organization not found', 404, 'ORGANIZATION_NOT_FOUND');
  }

  const query = { borrowerOrganizationId: org._id };
  if (excludeAgreementId) {
    query._id = { $ne: excludeAgreementId };
  }

  const agreements = await LendingAgreement.find(query)
    .select(
      'status isOverdue hasActiveDispute completedAt completedOnTime delayHours lenderCausedDelay replacementDeadline disputes cancelledBy cancellationReason'
    )
    .lean();

  const now = new Date();
  let completedAgreements = 0;
  let activeAgreements = 0;
  let cancelledAgreements = 0;
  let onTimeReplacementCount = 0;
  let lateReplacementCount = 0;
  let currentOverdueCount = 0;
  let totalDelayHours = 0;
  let delayedSamples = 0;
  let totalDisputeCount = 0;
  let unresolvedDisputeCount = 0;
  let borrowerFaultDisputeCount = 0;
  let historicalReplacementFailures = 0;

  for (const ag of agreements) {
    if (ag.status === 'completed') {
      completedAgreements += 1;
      if (ag.lenderCausedDelay === true) {
        // Do not penalize borrower for lender-caused delays
        onTimeReplacementCount += 1;
      } else if (ag.completedOnTime === true) {
        onTimeReplacementCount += 1;
      } else if (ag.completedOnTime === false) {
        lateReplacementCount += 1;
        if (typeof ag.delayHours === 'number' && ag.delayHours > 0) {
          totalDelayHours += ag.delayHours;
          delayedSamples += 1;
        }
      }
    } else if (ag.status === 'cancelled') {
      cancelledAgreements += 1;
    } else if (ACTIVE_LENDING_STATUSES.includes(ag.status)) {
      activeAgreements += 1;
      const pastDeadline =
        ag.replacementDeadline &&
        new Date(ag.replacementDeadline).getTime() < now.getTime() &&
        !['draft', 'pending_acceptance'].includes(ag.status);
      if ((ag.isOverdue || ag.status === 'overdue' || pastDeadline) && !ag.lenderCausedDelay) {
        currentOverdueCount += 1;
      }
    }

    if (Array.isArray(ag.disputes) && ag.disputes.length > 0) {
      for (const d of ag.disputes) {
        totalDisputeCount += 1;
        if (d.status !== 'resolved') {
          unresolvedDisputeCount += 1;
        }
        if (d.resolutionOutcome === 'borrower_fault') {
          borrowerFaultDisputeCount += 1;
          if (
            ['replacement_not_received', 'missed_deadline', 'unauthorized_substitution'].includes(
              d.reason
            )
          ) {
            historicalReplacementFailures += 1;
          }
        }
      }
    }
  }

  const totalAgreements = agreements.length;
  const terminalNonCancelled = completedAgreements + historicalReplacementFailures;
  const completionPercentage =
    totalAgreements > 0
      ? Number(((completedAgreements / totalAgreements) * 100).toFixed(2))
      : null;

  const totalEvaluatedReplacements = onTimeReplacementCount + lateReplacementCount;
  const onTimeReplacementPercentage =
    totalEvaluatedReplacements > 0
      ? Number(((onTimeReplacementCount / totalEvaluatedReplacements) * 100).toFixed(2))
      : null;

  const averageDelayHours =
    delayedSamples > 0 ? Number((totalDelayHours / delayedSamples).toFixed(2)) : 0;

  return {
    organizationId: org._id,
    organizationName: org.name,
    organizationType: org.type,
    verificationStatus: org.verificationStatus,
    totalAgreements,
    completedAgreements,
    activeAgreements,
    cancelledAgreements,
    onTimeReplacementCount,
    lateReplacementCount,
    currentOverdueCount,
    averageDelayHours,
    disputeCount: totalDisputeCount,
    unresolvedDisputeCount,
    borrowerFaultDisputeCount,
    historicalReplacementFailures,
    completionPercentage,
    onTimeReplacementPercentage,
    hasSufficientHistory: terminalNonCancelled >= 2,
    evaluatedAt: now,
  };
}

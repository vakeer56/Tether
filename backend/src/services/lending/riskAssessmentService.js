import { getBorrowerReliabilitySummary } from './borrowerReliabilityService.js';

export const RISK_MODEL_VERSION = 'heuristic-v1.0';

/**
 * Configurable heuristic risk weights (sum to 100 max risk points before positive credits).
 * Higher score (0–100) indicates higher borrowing risk.
 */
export const DEFAULT_RISK_WEIGHTS = {
  baselineScore: 25,
  unverifiedOrgPenalty: 20,
  currentOverduePerAgreement: 25,
  currentOverdueCap: 45,
  lateRateMaxPenalty: 20,
  avgDelayPenaltyPer24h: 4,
  avgDelayCap: 12,
  borrowerFaultDisputePenalty: 15,
  borrowerFaultDisputeCap: 30,
  replacementFailurePenalty: 20,
  replacementFailureCap: 35,
  activeCommitmentThreshold: 3,
  activeCommitmentStepPenalty: 5,
  activeCommitmentCap: 15,
  highCancellationRatePenalty: 10,
  onTimeHistoryCreditMax: 20,
  verifiedOrgCredit: 5,
};

function clamp(val, min = 0, max = 100) {
  return Math.max(min, Math.min(max, val));
}

function classifyScore(score) {
  if (score <= 25) return 'LOW';
  if (score <= 50) return 'MODERATE';
  if (score <= 75) return 'HIGH';
  return 'CRITICAL';
}

/**
 * Deterministic, explainable borrower risk assessment engine.
 * Never uses randomness, Gemini/LLM invention, or hardcoded organization scores.
 * Supports human lender decision-making.
 */
export async function assessBorrowerRisk(
  borrowerOrganizationId,
  {
    excludeAgreementId = null,
    estimatedReplacementValue = null,
    weights = {},
  } = {}
) {
  const w = { ...DEFAULT_RISK_WEIGHTS, ...weights };
  const summary = await getBorrowerReliabilitySummary(borrowerOrganizationId, {
    excludeAgreementId,
  });

  const positiveFactors = [];
  const negativeFactors = [];
  const reasonCodes = [];
  const recommendedSafeguards = [];
  const unavailableData = [];

  let score = w.baselineScore;

  // 1. Organization Verification Status
  if (summary.verificationStatus === 'verified') {
    score -= w.verifiedOrgCredit;
    positiveFactors.push({
      code: 'ORG_VERIFIED',
      impact: -w.verifiedOrgCredit,
      description: 'Borrowing organization is platform-verified.',
    });
  } else {
    score += w.unverifiedOrgPenalty;
    reasonCodes.push('ORG_NOT_VERIFIED');
    negativeFactors.push({
      code: 'ORG_NOT_VERIFIED',
      impact: +w.unverifiedOrgPenalty,
      description: `Borrowing organization verification status is '${summary.verificationStatus}'.`,
    });
    recommendedSafeguards.push('Require platform verification or manual management sign-off before dispatch.');
  }

  // 2. Current Overdue Agreements (heaviest live risk indicator)
  if (summary.currentOverdueCount > 0) {
    const overdueImpact = Math.min(
      w.currentOverdueCap,
      summary.currentOverdueCount * w.currentOverduePerAgreement
    );
    score += overdueImpact;
    reasonCodes.push('ACTIVE_OVERDUE_OBLIGATIONS');
    negativeFactors.push({
      code: 'ACTIVE_OVERDUE_OBLIGATIONS',
      impact: +overdueImpact,
      description: `Borrower currently has ${summary.currentOverdueCount} overdue replacement obligation(s).`,
    });
    recommendedSafeguards.push(
      'Resolve existing overdue replacements before approving additional lending.'
    );
  }

  // 3. Historical Replacement Failures & Borrower-Fault Disputes
  // Note: Merely having an open dispute opened by another party does NOT penalize borrower automatically!
  if (summary.unresolvedDisputeCount > 0) {
    reasonCodes.push('UNRESOLVED_DISPUTE_UNDER_REVIEW');
    recommendedSafeguards.push(
      `Review ${summary.unresolvedDisputeCount} open dispute(s) manually (not auto-penalized prior to resolution).`
    );
  }

  if (summary.borrowerFaultDisputeCount > 0) {
    const faultImpact = Math.min(
      w.borrowerFaultDisputeCap,
      summary.borrowerFaultDisputeCount * w.borrowerFaultDisputePenalty
    );
    score += faultImpact;
    reasonCodes.push('PRIOR_BORROWER_FAULT_DISPUTES');
    negativeFactors.push({
      code: 'PRIOR_BORROWER_FAULT_DISPUTES',
      impact: +faultImpact,
      description: `${summary.borrowerFaultDisputeCount} resolved dispute(s) attributed to borrower fault.`,
    });
    recommendedSafeguards.push('Require purchase order proof prior to dispatch.');
  }

  if (summary.historicalReplacementFailures > 0) {
    const failImpact = Math.min(
      w.replacementFailureCap,
      summary.historicalReplacementFailures * w.replacementFailurePenalty
    );
    score += failImpact;
    reasonCodes.push('HISTORICAL_REPLACEMENT_FAILURES');
    negativeFactors.push({
      code: 'HISTORICAL_REPLACEMENT_FAILURES',
      impact: +failImpact,
      description: `${summary.historicalReplacementFailures} historical replacement failure(s) recorded.`,
    });
    recommendedSafeguards.push('Require senior plant manager approval before lending.');
  }

  // 4. On-time vs Late Replacement History
  const evaluatedCompleted = summary.onTimeReplacementCount + summary.lateReplacementCount;
  if (evaluatedCompleted > 0) {
    const onTimeRatio = summary.onTimeReplacementCount / evaluatedCompleted;
    const lateRatio = summary.lateReplacementCount / evaluatedCompleted;

    if (onTimeRatio >= 0.8 && summary.completedAgreements >= 2) {
      const credit = Math.round(w.onTimeHistoryCreditMax * onTimeRatio);
      score -= credit;
      positiveFactors.push({
        code: 'STRONG_ON_TIME_RECORD',
        impact: -credit,
        description: `${summary.onTimeReplacementCount}/${evaluatedCompleted} (${summary.onTimeReplacementPercentage}%) replacements completed on time.`,
      });
    } else if (summary.onTimeReplacementCount > 0) {
      const credit = Math.round(w.onTimeHistoryCreditMax * 0.4 * onTimeRatio);
      score -= credit;
      positiveFactors.push({
        code: 'PARTIAL_ON_TIME_RECORD',
        impact: -credit,
        description: `${summary.onTimeReplacementCount} on-time replacement(s) completed.`,
      });
    }

    if (lateRatio > 0) {
      const lateImpact = Math.round(w.lateRateMaxPenalty * lateRatio);
      score += lateImpact;
      reasonCodes.push('LATE_REPLACEMENT_HISTORY');
      negativeFactors.push({
        code: 'LATE_REPLACEMENT_HISTORY',
        impact: +lateImpact,
        description: `${summary.lateReplacementCount} of ${evaluatedCompleted} completed replacements were late.`,
      });
    }

    if (summary.averageDelayHours > 0) {
      const delayImpact = Math.min(
        w.avgDelayCap,
        Math.round((summary.averageDelayHours / 24) * w.avgDelayPenaltyPer24h)
      );
      if (delayImpact > 0) {
        score += delayImpact;
        reasonCodes.push('AVERAGE_REPLACEMENT_DELAY');
        negativeFactors.push({
          code: 'AVERAGE_REPLACEMENT_DELAY',
          impact: +delayImpact,
          description: `Average late replacement delay is ${summary.averageDelayHours} hours.`,
        });
      }
    }
  } else {
    unavailableData.push('completed_replacement_history', 'average_replacement_delay');
  }

  // 5. Concurrent Active Borrowing Commitments
  if (summary.activeAgreements >= w.activeCommitmentThreshold) {
    const extra = summary.activeAgreements - w.activeCommitmentThreshold + 1;
    const activeImpact = Math.min(w.activeCommitmentCap, extra * w.activeCommitmentStepPenalty);
    score += activeImpact;
    reasonCodes.push('HIGH_ACTIVE_COMMITMENTS');
    negativeFactors.push({
      code: 'HIGH_ACTIVE_COMMITMENTS',
      impact: +activeImpact,
      description: `Borrower currently holds ${summary.activeAgreements} active borrowing commitment(s).`,
    });
    recommendedSafeguards.push('Confirm borrower procurement bandwidth for concurrent replacements.');
  }

  // 6. Cancellation Rate
  if (summary.totalAgreements >= 3 && summary.cancelledAgreements / summary.totalAgreements > 0.4) {
    score += w.highCancellationRatePenalty;
    reasonCodes.push('HIGH_CANCELLATION_RATE');
    negativeFactors.push({
      code: 'HIGH_CANCELLATION_RATE',
      impact: +w.highCancellationRatePenalty,
      description: `${summary.cancelledAgreements} of ${summary.totalAgreements} agreements were cancelled.`,
    });
  }

  // 7. Value-aware safeguard recommendation (informational, not arbitrary penalty)
  if (typeof estimatedReplacementValue === 'number' && estimatedReplacementValue >= 25000) {
    recommendedSafeguards.push(
      'High-value spare component: verify written replacement commitment and dealer purchase reference.'
    );
  }

  const finalScore = clamp(Math.round(score), 0, 100);

  // Determine insufficient history vs standard heuristic band
  const hasSeriousLiveRisk =
    summary.currentOverdueCount > 0 ||
    summary.borrowerFaultDisputeCount > 0 ||
    summary.historicalReplacementFailures > 0 ||
    summary.verificationStatus !== 'verified';

  let riskClassification;
  let dataConfidence;

  if (!summary.hasSufficientHistory && !hasSeriousLiveRisk) {
    riskClassification = 'INSUFFICIENT_HISTORY';
    dataConfidence = summary.totalAgreements === 0 ? 'low' : 'limited';
    reasonCodes.push('INSUFFICIENT_BORROWING_HISTORY');
    // Keep neutral moderate-baseline score (~35) so new orgs are neither rated 0 nor flagged fraudulent
    recommendedSafeguards.push(
      'New or limited lending history: perform manual lender review and confirm replacement lead time before dispatch.'
    );
  } else {
    riskClassification = classifyScore(finalScore);
    dataConfidence =
      summary.completedAgreements >= 5
        ? 'high'
        : summary.completedAgreements >= 2
          ? 'medium'
          : 'limited';
  }

  const normalizedScore =
    riskClassification === 'INSUFFICIENT_HISTORY' ? Math.max(30, Math.min(45, finalScore)) : finalScore;

  return {
    riskScore: normalizedScore,
    riskClassification,
    dataConfidence,
    positiveFactors,
    negativeFactors,
    reasonCodes,
    recommendedSafeguards: [...new Set(recommendedSafeguards)],
    unavailableData,
    historicalAgreementsCount: summary.totalAgreements,
    completedAgreementsCount: summary.completedAgreements,
    reliabilitySnapshot: {
      onTimeReplacementCount: summary.onTimeReplacementCount,
      lateReplacementCount: summary.lateReplacementCount,
      currentOverdueCount: summary.currentOverdueCount,
      averageDelayHours: summary.averageDelayHours,
      unresolvedDisputeCount: summary.unresolvedDisputeCount,
    },
    assessedAt: new Date(),
    riskModelVersion: RISK_MODEL_VERSION,
    heuristicNotice:
      'Deterministic operational heuristic (0–100) for human decision support; not a statistically validated default probability.',
  };
}

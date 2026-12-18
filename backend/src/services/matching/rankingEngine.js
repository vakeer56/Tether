/**
 * Default configurable Stage B ranking weights (must sum to 1.00).
 * Formula: rankingScore = 100 * sum(weight_i * normalized_factor_i)
 */
export const DEFAULT_RANKING_WEIGHTS = {
  technicalCompatibility: 0.40,
  geographicProximity: 0.20,
  stockAvailability: 0.15,
  supplierConfirmation: 0.10,
  price: 0.10,
  supplierReliability: 0.05,
};

export const CLASSIFICATION_RANK_PRIORITY = {
  exact: 3,
  compatible_alternative: 2,
  unverified_alternative: 1,
  incompatible: 0,
};

function clamp(val, min = 0, max = 1) {
  return Math.max(min, Math.min(max, val));
}

function resolveWeights(customWeights = {}) {
  const merged = { ...DEFAULT_RANKING_WEIGHTS, ...customWeights };
  const total = Object.values(merged).reduce((acc, w) => acc + Number(w || 0), 0);
  if (total <= 0) return { ...DEFAULT_RANKING_WEIGHTS };
  // Normalize weights so they always sum cleanly to 1.0
  const normalized = {};
  for (const [k, v] of Object.entries(merged)) {
    normalized[k] = Number(v || 0) / total;
  }
  return normalized;
}

/**
 * Stage B: Intelligent Heuristic Supplier Ranking
 * Scores technically eligible candidates transparently without fabricating missing price,
 * confirmation, reliability, or delivery ETA.
 */
export function rankCompatibleCandidates(candidates, { radiusKm = 50, requiredQuantity = 1, weights } = {}) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return [];
  }

  const w = resolveWeights(weights);
  const pricedValues = candidates
    .map((c) => c.price)
    .filter((p) => typeof p === 'number' && Number.isFinite(p) && p > 0);

  const minPrice = pricedValues.length > 0 ? Math.min(...pricedValues) : null;
  const maxPrice = pricedValues.length > 0 ? Math.max(...pricedValues) : null;

  const scored = candidates.map((cand) => {
    const missingFactors = [];

    // 1. Technical Compatibility (40%)
    const techRaw = clamp(cand.technicalFitScore ?? 0);

    // 2. Geographic Proximity (20%) — straight-line Haversine distance within search radius
    const effectiveRadius = Math.max(1, Number(radiusKm) || 50);
    const proxRaw = clamp(1 - cand.distanceKm / effectiveRadius);

    // 3. Stock Availability (15%) — 0.75 at exact 1:1 fulfilment, scaling up to 1.0 at >= 2x stock
    const surplusRatio = clamp((cand.availableQuantity - requiredQuantity) / Math.max(1, requiredQuantity));
    const stockRaw = cand.availableQuantity >= requiredQuantity ? 0.75 + 0.25 * surplusRatio : 0;

    // 4. Supplier Confirmation (10%) — never fabricated; defaults to unconfirmed (0.0) before Phase 5
    const confirmStatus = cand.stockConfirmationStatus || 'not_requested';
    let confirmRaw = 0;
    let confirmAvailable = false;
    let confirmNote = 'Supplier stock confirmation not yet requested (Phase 5)';
    if (confirmStatus === 'confirmed') {
      confirmRaw = 1.0;
      confirmAvailable = true;
      confirmNote = 'Supplier confirmed stock availability';
    } else if (confirmStatus === 'pending') {
      confirmRaw = 0.4;
      confirmAvailable = true;
      confirmNote = 'Supplier confirmation pending';
    } else {
      missingFactors.push('supplierConfirmation');
    }

    // 5. Price (10%) — missing price is NOT treated as free; penalized conservatively
    let priceRaw = 0.3;
    let priceAvailable = false;
    let priceNote = 'Price unavailable from supplier listing (conservatively scored)';
    if (typeof cand.price === 'number' && Number.isFinite(cand.price) && cand.price > 0) {
      priceAvailable = true;
      if (minPrice !== null && maxPrice !== null && maxPrice > minPrice) {
        priceRaw = clamp(1 - 0.7 * ((cand.price - minPrice) / (maxPrice - minPrice)));
        priceNote = `Normalized against peer prices (${minPrice}–${maxPrice})`;
      } else {
        priceRaw = 0.85;
        priceNote = 'Unit price provided';
      }
    } else {
      missingFactors.push('price');
    }

    // 6. Supplier Reliability (5%) — derived from actual org verification/history, never fabricated
    let reliabilityRaw = 0.2;
    let reliabilityAvailable = false;
    let reliabilityNote = 'No historical fulfilment score; verified organization baseline only';
    if (typeof cand.supplierReliabilityScore === 'number' && Number.isFinite(cand.supplierReliabilityScore)) {
      reliabilityRaw = clamp(cand.supplierReliabilityScore);
      reliabilityAvailable = true;
      reliabilityNote = 'Based on recorded organization fulfilment reliability';
    } else if (cand.supplierVerificationStatus === 'verified') {
      reliabilityRaw = 0.5;
      missingFactors.push('supplierReliabilityHistory');
    } else {
      missingFactors.push('supplierReliabilityHistory');
    }

    const scoringFactors = [
      {
        key: 'technicalCompatibility',
        label: 'Technical Compatibility',
        weight: Number(w.technicalCompatibility.toFixed(4)),
        rawScore: Number(techRaw.toFixed(4)),
        weightedContribution: Number((100 * w.technicalCompatibility * techRaw).toFixed(2)),
        available: true,
        note: `Classification: ${cand.compatibilityClassification}`,
      },
      {
        key: 'geographicProximity',
        label: 'Geographic Proximity',
        weight: Number(w.geographicProximity.toFixed(4)),
        rawScore: Number(proxRaw.toFixed(4)),
        weightedContribution: Number((100 * w.geographicProximity * proxRaw).toFixed(2)),
        available: true,
        note: `${cand.distanceKm} km straight-line distance within ${effectiveRadius} km radius`,
      },
      {
        key: 'stockAvailability',
        label: 'Stock Availability',
        weight: Number(w.stockAvailability.toFixed(4)),
        rawScore: Number(stockRaw.toFixed(4)),
        weightedContribution: Number((100 * w.stockAvailability * stockRaw).toFixed(2)),
        available: true,
        note: `${cand.availableQuantity} ${cand.unit || 'pcs'} available for ${requiredQuantity} required`,
      },
      {
        key: 'supplierConfirmation',
        label: 'Supplier Confirmation',
        weight: Number(w.supplierConfirmation.toFixed(4)),
        rawScore: Number(confirmRaw.toFixed(4)),
        weightedContribution: Number((100 * w.supplierConfirmation * confirmRaw).toFixed(2)),
        available: confirmAvailable,
        note: confirmNote,
      },
      {
        key: 'price',
        label: 'Estimated Price',
        weight: Number(w.price.toFixed(4)),
        rawScore: Number(priceRaw.toFixed(4)),
        weightedContribution: Number((100 * w.price * priceRaw).toFixed(2)),
        available: priceAvailable,
        note: priceNote,
      },
      {
        key: 'supplierReliability',
        label: 'Supplier Reliability',
        weight: Number(w.supplierReliability.toFixed(4)),
        rawScore: Number(reliabilityRaw.toFixed(4)),
        weightedContribution: Number((100 * w.supplierReliability * reliabilityRaw).toFixed(2)),
        available: reliabilityAvailable,
        note: reliabilityNote,
      },
    ];

    const rankingScore = Number(
      scoringFactors.reduce((sum, f) => sum + f.weightedContribution, 0).toFixed(2)
    );
    const availableFactors = scoringFactors.filter((f) => f.available).length;

    return {
      ...cand,
      priceAvailable,
      rankingScore,
      scoringFactors,
      factorCoverage: {
        availableFactors,
        totalFactors: scoringFactors.length,
        coverageRatio: Number((availableFactors / scoringFactors.length).toFixed(2)),
        missingFactors,
      },
    };
  });

  // Deterministic sort with stable tie-breaking
  scored.sort((a, b) => {
    if (b.rankingScore !== a.rankingScore) return b.rankingScore - a.rankingScore;
    const prioDiff =
      (CLASSIFICATION_RANK_PRIORITY[b.compatibilityClassification] || 0) -
      (CLASSIFICATION_RANK_PRIORITY[a.compatibilityClassification] || 0);
    if (prioDiff !== 0) return prioDiff;
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    if (b.availableQuantity !== a.availableQuantity) return b.availableQuantity - a.availableQuantity;
    const priceA = a.priceAvailable ? a.price : Number.MAX_SAFE_INTEGER;
    const priceB = b.priceAvailable ? b.price : Number.MAX_SAFE_INTEGER;
    if (priceA !== priceB) return priceA - priceB;
    return String(a.inventoryItemId).localeCompare(String(b.inventoryItemId));
  });

  return scored;
}

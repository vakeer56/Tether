import {
  compareSpecificationValues,
  normalizeCategory,
  normalizeManufacturer,
  normalizePartNumber,
  normalizeSpecifications,
  normalizeText,
  parseBearingDesignation,
} from './componentNormalizer.js';

/**
 * Category-specific critical technical attributes.
 * `requiredForFullMatch`: fields expected to verify drop-in compatibility when OEM part numbers differ.
 * `alwaysCheck`: all specification keys compared when present on both sides.
 */
export const CATEGORY_COMPATIBILITY_RULES = {
  Bearing: {
    requiredForFullMatch: ['inner_diameter', 'outer_diameter', 'width', 'seal_type'],
    alwaysCheck: ['inner_diameter', 'outer_diameter', 'width', 'seal_type', 'clearance', 'contact_angle'],
  },
  Motor: {
    requiredForFullMatch: ['power_kw', 'voltage', 'rpm', 'phase', 'mounting'],
    alwaysCheck: ['power_kw', 'power_hp', 'voltage', 'rpm', 'phase', 'frame', 'mounting'],
  },
  Sensor: {
    requiredForFullMatch: ['sensor_type', 'voltage', 'output', 'sensing_distance'],
    alwaysCheck: ['sensor_type', 'voltage', 'output', 'sensing_distance', 'thread'],
  },
  Belt: {
    requiredForFullMatch: ['belt_type', 'profile', 'length', 'width'],
    alwaysCheck: ['belt_type', 'profile', 'pitch', 'length', 'width', 'teeth'],
  },
  Valve: {
    requiredForFullMatch: ['media_type', 'function', 'port_size', 'coil_voltage'],
    alwaysCheck: ['media_type', 'function', 'port_size', 'pressure', 'coil_voltage'],
  },
  Switch: {
    requiredForFullMatch: ['switch_type', 'voltage', 'contacts'],
    alwaysCheck: ['switch_type', 'voltage', 'current_rating', 'contacts', 'mounting', 'protection'],
  },
  Other: {
    requiredForFullMatch: [],
    alwaysCheck: [],
  },
};

// Documented standard industrial cross-reference groups (normalized part numbers)
const DOCUMENTED_EQUIVALENCE_GROUPS = [
  ['6205-2RS', '6205-2RS1', '6205-2RSR', '6205-DDU', '6205-LLU'],
  ['6207-2RS', '6207-2RS1', '6207-2RSR', '6207-DDU', '6207-LLU'],
  ['7206-B-TVP', '7206B-TVP', '7206-B-2RS-TVP'],
  ['HTD-1120-8M-30', '1120-8M-30'],
];

const EQUIVALENCE_LOOKUP = new Map();
for (const group of DOCUMENTED_EQUIVALENCE_GROUPS) {
  const normSet = new Set(group.map((pn) => normalizePartNumber(pn)));
  for (const pn of normSet) {
    EQUIVALENCE_LOOKUP.set(pn, normSet);
  }
}

function isDocumentedCrossReference(reqPartNorm, itemPartNorm, itemSpecs) {
  if (!reqPartNorm || !itemPartNorm) return false;

  // 1. Explicit cross-reference / approved alternative list on item specifications
  const declared = Array.isArray(itemSpecs.compatible_part_numbers)
    ? itemSpecs.compatible_part_numbers
    : [];
  if (declared.includes(reqPartNorm)) {
    return true;
  }

  // 2. Documented standard industrial equivalence group
  const eqGroup = EQUIVALENCE_LOOKUP.get(reqPartNorm);
  if (eqGroup && eqGroup.has(itemPartNorm)) {
    return true;
  }

  return false;
}

function formatSpecLabel(specKey) {
  return specKey.replace(/_/g, ' ');
}

/**
 * Stage A: Deterministic Technical Compatibility Filtering
 * Evaluates a single candidate InventoryItem against confirmed EmergencyRequest requirements.
 */
export function evaluateTechnicalCompatibility(confirmedReq, item) {
  const reqCategory = normalizeCategory(confirmedReq.category);
  const itemCategory = normalizeCategory(item.category);

  const reqManufacturer = normalizeManufacturer(confirmedReq.manufacturer);
  const itemManufacturer = normalizeManufacturer(item.manufacturer);

  const reqPartNorm = normalizePartNumber(confirmedReq.partNumber);
  const itemPartNorm = normalizePartNumber(item.partNumber);

  const reqSpecs = normalizeSpecifications(confirmedReq.specifications || {});
  const itemSpecs = normalizeSpecifications(item.specifications || {});

  const matchedSpecifications = [];
  const missingSpecifications = [];
  const conflictingSpecifications = [];

  // 1. Category check
  if (!reqCategory || !itemCategory || reqCategory !== itemCategory) {
    conflictingSpecifications.push({
      field: 'category',
      requested: reqCategory || null,
      candidate: itemCategory || null,
      reason: `Category mismatch (${reqCategory || 'unknown'} vs ${itemCategory || 'unknown'})`,
    });
    return {
      compatibilityClassification: 'incompatible',
      matchedSpecifications,
      missingSpecifications,
      conflictingSpecifications,
      explanation: `Incompatible: component category '${itemCategory || 'unknown'}' does not match required '${reqCategory || 'unknown'}'.`,
      requiresEngineeringApproval: false,
      technicalFitScore: 0,
    };
  }

  matchedSpecifications.push({
    field: 'category',
    value: itemCategory,
    reason: `Category matches (${itemCategory})`,
  });

  // Optional strict condition requirement check
  if (reqSpecs.required_condition) {
    const reqCond = normalizeText(reqSpecs.required_condition).toLowerCase();
    if (reqCond && item.condition && reqCond !== item.condition.toLowerCase()) {
      conflictingSpecifications.push({
        field: 'condition',
        requested: reqCond,
        candidate: item.condition,
        reason: `Condition mismatch (requires '${reqCond}', candidate is '${item.condition}')`,
      });
    }
  }

  // 2. Compare category-specific and request-supplied technical specifications
  const rules = CATEGORY_COMPATIBILITY_RULES[reqCategory] || CATEGORY_COMPATIBILITY_RULES.Other;
  const specKeysToCheck = new Set([
    ...rules.alwaysCheck,
    ...Object.keys(reqSpecs).filter(
      (k) =>
        ![
          'machine_name',
          'machine_model',
          'required_condition',
          'compatible_part_numbers',
          'application',
          'country_of_origin',
        ].includes(k)
    ),
  ]);

  for (const specKey of specKeysToCheck) {
    const rVal = reqSpecs[specKey];
    const iVal = itemSpecs[specKey];

    // If request specified this attribute, candidate MUST NOT conflict
    if (rVal !== undefined) {
      if (iVal === undefined) {
        missingSpecifications.push(`Candidate missing '${formatSpecLabel(specKey)}' (requested: ${rVal})`);
      } else {
        const cmp = compareSpecificationValues(specKey, rVal, iVal);
        if (cmp.comparable && cmp.matches === false) {
          conflictingSpecifications.push({
            field: `specifications.${specKey}`,
            requested: rVal,
            candidate: iVal,
            reason: cmp.reason,
          });
        } else if (cmp.matches === true) {
          matchedSpecifications.push({
            field: `specifications.${specKey}`,
            value: iVal,
            reason: cmp.reason,
          });
        }
      }
    } else if (rules.requiredForFullMatch.includes(specKey)) {
      // Request omitted a critical category specification
      missingSpecifications.push(`Request missing '${formatSpecLabel(specKey)}'`);
    }
  }

  // 3. Bearing-specific designation & suffix comparison (6205 vs 6205-2RS vs 6205-ZZ)
  let bearingExactDesignationMatch = false;
  let bearingCompatibleEquivalence = false;

  if (reqCategory === 'Bearing' && reqPartNorm && itemPartNorm) {
    const pReq = parseBearingDesignation(reqPartNorm);
    const pItem = parseBearingDesignation(itemPartNorm);

    if (pReq.base && pItem.base && pReq.base !== pItem.base) {
      // Different bearing base series unless explicitly cross-referenced
      if (!isDocumentedCrossReference(reqPartNorm, itemPartNorm, itemSpecs)) {
        conflictingSpecifications.push({
          field: 'partNumber',
          requested: reqPartNorm,
          candidate: itemPartNorm,
          reason: `Bearing base designation conflict (${pReq.base} vs ${pItem.base})`,
        });
      }
    } else if (pReq.base && pItem.base && pReq.base === pItem.base) {
      // Same base series (e.g. 6205): inspect sealing and clearance suffixes carefully
      const reqSeal = pReq.sealFamily || (reqSpecs.seal_type ? parseBearingDesignation(`6200-${reqSpecs.seal_type}`).sealFamily : null);
      const itemSeal = pItem.sealFamily || (itemSpecs.seal_type ? parseBearingDesignation(`6200-${itemSpecs.seal_type}`).sealFamily : null);

      if (reqSeal && itemSeal && reqSeal !== itemSeal) {
        conflictingSpecifications.push({
          field: 'partNumber.suffix',
          requested: pReq.suffix || reqSpecs.seal_type,
          candidate: pItem.suffix || itemSpecs.seal_type,
          reason: `Incompatible bearing sealing/shield suffix (${reqSeal} vs ${itemSeal})`,
        });
      } else if (pReq.clearance && pItem.clearance && pReq.clearance !== pItem.clearance) {
        conflictingSpecifications.push({
          field: 'partNumber.clearance',
          requested: pReq.clearance,
          candidate: pItem.clearance,
          reason: `Bearing internal clearance conflict (${pReq.clearance} vs ${pItem.clearance})`,
        });
      } else if (!pReq.suffix && !reqSeal) {
        // Request only gave base code like "6205" without seal suffix -> missing critical identification
        if (!missingSpecifications.some((m) => m.includes('seal'))) {
          missingSpecifications.push('Request missing bearing seal/shield suffix (e.g. 2RS, ZZ)');
        }
      } else if (!pItem.suffix && !itemSeal) {
        missingSpecifications.push('Candidate missing bearing seal/shield suffix');
      } else if (reqPartNorm === itemPartNorm) {
        bearingExactDesignationMatch = true;
      } else if (reqSeal && itemSeal && reqSeal === itemSeal) {
        bearingCompatibleEquivalence = true;
      }
    }
  }

  // 4. Explicit critical conflict check -> ALWAYS incompatible regardless of any score
  if (conflictingSpecifications.length > 0) {
    const conflictSummary = conflictingSpecifications.map((c) => c.reason).join('; ');
    return {
      compatibilityClassification: 'incompatible',
      matchedSpecifications,
      missingSpecifications,
      conflictingSpecifications,
      explanation: `Incompatible: ${conflictSummary}.`,
      requiresEngineeringApproval: false,
      technicalFitScore: 0,
    };
  }

  // 5. Evaluate Part Number, Manufacturer & Equivalence
  const exactPartMatch = Boolean(reqPartNorm && itemPartNorm && reqPartNorm === itemPartNorm);
  const exactManufacturerMatch = Boolean(
    reqManufacturer && itemManufacturer && reqManufacturer === itemManufacturer
  );
  const documentedAlt =
    isDocumentedCrossReference(reqPartNorm, itemPartNorm, itemSpecs) || bearingCompatibleEquivalence;

  if (exactManufacturerMatch) {
    matchedSpecifications.push({
      field: 'manufacturer',
      value: itemManufacturer,
      reason: `Exact manufacturer match (${itemManufacturer})`,
    });
  }
  if (exactPartMatch) {
    matchedSpecifications.push({
      field: 'partNumber',
      value: itemPartNorm,
      reason: `Exact part number match (${itemPartNorm})`,
    });
  } else if (documentedAlt) {
    matchedSpecifications.push({
      field: 'partNumber',
      value: itemPartNorm,
      reason: `Documented compatible part cross-reference (${reqPartNorm} ↔ ${itemPartNorm})`,
    });
  }

  // Determine classification cleanly without inventing compatibility
  let classification = 'unverified_alternative';
  let explanation = '';
  let requiresEngineeringApproval = true;

  // Check if Bearing is missing its suffix (must remain unverified even if manufacturer+base match)
  const bearingMissingSuffix =
    reqCategory === 'Bearing' &&
    (!reqPartNorm ||
      !itemPartNorm ||
      (!bearingExactDesignationMatch && !bearingCompatibleEquivalence && !documentedAlt));

  // Count how many critical category specs were verified cleanly
  const criticalVerifiedCount = matchedSpecifications.filter((m) =>
    rules.requiredForFullMatch.some((rk) => m.field === `specifications.${rk}`)
  ).length;
  const requiredThreshold = Math.min(3, rules.requiredForFullMatch.length);
  const allCriticalVerified =
    rules.requiredForFullMatch.length > 0 &&
    criticalVerifiedCount >= requiredThreshold &&
    missingSpecifications.length === 0;

  if (
    exactPartMatch &&
    exactManufacturerMatch &&
    !bearingMissingSuffix &&
    (reqCategory !== 'Bearing' || bearingExactDesignationMatch) &&
    missingSpecifications.length === 0
  ) {
    classification = 'exact';
    requiresEngineeringApproval = false;
    explanation = `Exact technical match: matching manufacturer (${itemManufacturer}), part number (${itemPartNorm}), and verified ${reqCategory.toLowerCase()} specifications with no conflicts.`;
  } else if (
    exactPartMatch &&
    exactManufacturerMatch &&
    !bearingMissingSuffix &&
    // Allow exact OEM part match when item carries the full OEM part number and zero conflicts,
    // provided request did not leave critical bearing suffix unresolved.
    missingSpecifications.every((m) => m.startsWith('Request missing') || m.startsWith('Candidate missing')) &&
    (reqCategory !== 'Bearing' || bearingExactDesignationMatch) &&
    missingSpecifications.length <= 1
  ) {
    classification = 'exact';
    requiresEngineeringApproval = false;
    explanation = `Exact OEM match: matching manufacturer (${itemManufacturer}) and full part number (${itemPartNorm}) with no conflicting specifications.`;
  } else if (
    (documentedAlt || (exactPartMatch && !exactManufacturerMatch && !bearingMissingSuffix)) &&
    conflictingSpecifications.length === 0 &&
    missingSpecifications.filter((m) => !m.includes('clearance')).length === 0
  ) {
    classification = 'compatible_alternative';
    requiresEngineeringApproval = true;
    explanation = exactPartMatch
      ? `Compatible alternative: identical designation (${itemPartNorm}) from equivalent manufacturer (${itemManufacturer || 'unspecified'}) with compatible specifications.`
      : `Compatible alternative: documented cross-reference for ${reqPartNorm || reqCategory} (${itemManufacturer} ${itemPartNorm}) with no conflicting specifications.`;
  } else if (allCriticalVerified) {
    classification = 'compatible_alternative';
    requiresEngineeringApproval = true;
    explanation = `Compatible alternative: all critical ${reqCategory.toLowerCase()} specifications match (${criticalVerifiedCount} verified attributes) with no conflicts.`;
  } else {
    classification = 'unverified_alternative';
    requiresEngineeringApproval = true;
    const missingSummary =
      missingSpecifications.length > 0
        ? missingSpecifications.slice(0, 3).join('; ')
        : 'Exact part number or complete critical specifications could not be verified';
    explanation = `Unverified alternative (engineering review required): same category (${itemCategory}) with no detected conflicts, but missing critical verification (${missingSummary}).`;
  }

  // Compute deterministic 0..1 technicalFitScore used as the 40% factor in Stage B
  const totalChecks = Math.max(1, rules.requiredForFullMatch.length);
  const specCoverage = Math.min(1, criticalVerifiedCount / totalChecks);
  let technicalFitScore = 0.4;
  if (classification === 'exact') {
    technicalFitScore = Number((0.92 + 0.08 * specCoverage).toFixed(4));
  } else if (classification === 'compatible_alternative') {
    technicalFitScore = Number((0.76 + 0.14 * specCoverage).toFixed(4));
  } else {
    // Missing specifications lower the score so unverified items cannot outrank verified matches
    technicalFitScore = Number((0.3 + 0.25 * specCoverage).toFixed(4));
  }

  return {
    compatibilityClassification: classification,
    matchedSpecifications,
    missingSpecifications,
    conflictingSpecifications,
    explanation,
    requiresEngineeringApproval,
    technicalFitScore,
  };
}

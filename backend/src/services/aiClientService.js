import { z } from 'zod';
import { env } from '../config/env.js';
import { REQUEST_CATEGORIES } from '../models/EmergencyRequest.js';

const fieldEvidenceSchema = z.object({
  field: z.string(),
  value: z.any().optional(),
  source: z.enum([
    'USER_PROVIDED',
    'VISUAL_EXTRACTION',
    'AI_INFERENCE',
    'CLARIFICATION_ANSWER',
    'RULE_BASED',
  ]),
  confidence: z.number().min(0).max(1),
  rationale: z.string(),
});

const alternativeCandidateSchema = z.object({
  component_name: z.string(),
  category: z.enum(REQUEST_CATEGORIES).nullable().optional(),
  manufacturer: z.string().nullable().optional(),
  part_number: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1),
  rationale: z.string(),
});

const clarificationQuestionSchema = z.object({
  question_id: z.string().min(1),
  field: z.string().min(1),
  question: z.string().min(3),
  reason: z.string().optional().default(''),
  priority: z.enum(['high', 'medium', 'low']).optional().default('medium'),
});

export const aiIdentificationResponseSchema = z.object({
  identification_source: z.enum(['AI_PROVIDER', 'RULE_BASED']),
  provider_status: z
    .enum(['ok', 'missing_api_key', 'provider_error', 'malformed_response', 'disabled', 'service_unavailable'])
    .optional()
    .default('ok'),
  provider_name: z.string().nullable().optional().default(null),
  model_name: z.string().nullable().optional().default(null),
  fallback_reason: z.string().nullable().optional().default(null),
  component_name: z.string().nullable().optional().default(null),
  category: z.enum(REQUEST_CATEGORIES).nullable().optional().default(null),
  manufacturer: z.string().nullable().optional().default(null),
  part_number: z.string().nullable().optional().default(null),
  quantity: z.number().int().min(1).nullable().optional().default(null),
  extracted_specifications: z.record(z.any()).optional().default({}),
  missing_specifications: z.array(z.string()).optional().default([]),
  confidence: z.number().min(0).max(1),
  evidence: z.array(fieldEvidenceSchema).optional().default([]),
  alternative_candidates: z.array(alternativeCandidateSchema).optional().default([]),
  clarification_questions: z.array(clarificationQuestionSchema).optional().default([]),
  safety_notice: z.string().optional().default(
    'Extracted requirements require human confirmation before compatibility matching.'
  ),
});

export function sanitizeSecretLeak(rawMessage = '') {
  return String(rawMessage)
    .replace(/(key|api_key|apikey|token|secret|password|authorization)\s*[:=]\s*[^\s&"',;]+/gi, '$1=[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .slice(0, 300);
}

const LOCAL_CATEGORY_KEYWORDS = [
  { regex: /\b(spindle\s+bearing|ball\s+bearing|roller\s+bearing|bearing)s?\b/i, category: 'Bearing', name: 'Industrial Bearing' },
  { regex: /\b(induction\s+motor|servo\s+motor|motor)s?\b/i, category: 'Motor', name: 'Industrial Electric Motor' },
  { regex: /\b(proximity\s+sensor|photoelectric\s+sensor|sensor)s?\b/i, category: 'Sensor', name: 'Industrial Sensor' },
  { regex: /\b(timing\s+belt|v-belt|conveyor\s+belt|belt)s?\b/i, category: 'Belt', name: 'Industrial Belt' },
  { regex: /\b(solenoid\s+valve|hydraulic\s+valve|directional\s+control\s+valve|valve)s?\b/i, category: 'Valve', name: 'Industrial Valve' },
  { regex: /\b(limit\s+switch|emergency\s+stop|e-stop|switch)(?:es)?\b/i, category: 'Switch', name: 'Industrial Switch' },
];

const LOCAL_BRANDS = [
  'Schneider Electric', 'SKF', 'FAG', 'NSK', 'NTN', 'Timken', 'Siemens', 'ABB', 'Omron',
  'Sick', 'IFM', 'Gates', 'Fenner', 'Festo', 'SMC', 'Yuken', 'Bosch Rexroth', 'Eaton', 'Parker',
];

const WORD_QTY = {
  one: 1, two: 2, pair: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

/**
 * Safety-net deterministic extractor inside Express when the FastAPI service itself
 * is unreachable, times out, or returns a malformed schema.
 */
export function buildEmergencyNodeFallback({
  description,
  knownContext = {},
  currentExtraction = null,
  answers = [],
  providerStatus = 'service_unavailable',
  fallbackReason = 'FastAPI AI service unavailable; used local deterministic rule-based extraction.',
}) {
  const answerText = answers.map((a) => a.answer).join(' ');
  const fullText = `${description || ''}\n${answerText}`.trim();

  let category = currentExtraction?.category || knownContext.category || null;
  let componentName = currentExtraction?.component_name || knownContext.component_name || null;
  let manufacturer = currentExtraction?.manufacturer || knownContext.manufacturer || null;
  let partNumber = currentExtraction?.part_number || knownContext.part_number || null;
  let quantity = currentExtraction?.quantity || knownContext.quantity || null;
  const specs = {
    ...(knownContext.specifications || {}),
    ...(currentExtraction?.extracted_specifications || {}),
  };
  const evidence = [...(currentExtraction?.evidence || [])];

  for (const ans of answers) {
    const val = (ans.answer || '').trim();
    if (!val) continue;
    if (ans.field === 'category' && REQUEST_CATEGORIES.includes(val)) category = val;
    else if (ans.field === 'component_name') componentName = val;
    else if (ans.field === 'manufacturer') manufacturer = val;
    else if (ans.field === 'part_number') partNumber = val;
    else if (ans.field === 'quantity' && Number.isInteger(Number(val)) && Number(val) >= 1) {
      quantity = Number(val);
    } else if (ans.field?.startsWith('specifications.')) {
      specs[ans.field.slice('specifications.'.length)] = val;
    }
  }

  if (!category) {
    const hit = LOCAL_CATEGORY_KEYWORDS.find((entry) => entry.regex.test(fullText));
    if (hit) {
      category = hit.category;
      componentName = componentName || hit.name;
      evidence.push({
        field: 'category',
        value: category,
        source: 'RULE_BASED',
        confidence: 0.82,
        rationale: 'Matched explicit component category keyword in breakdown text.',
      });
    }
  }

  if (!manufacturer) {
    const foundBrand = LOCAL_BRANDS.find((b) =>
      new RegExp(`\\b${b.replace(/\s+/g, '\\s+')}\\b`, 'i').test(fullText)
    );
    if (foundBrand) {
      manufacturer = foundBrand;
      evidence.push({
        field: 'manufacturer',
        value: manufacturer,
        source: 'USER_PROVIDED',
        confidence: 0.9,
        rationale: `Explicitly mentioned manufacturer '${manufacturer}'.`,
      });
    }
  }

  if (!partNumber) {
    if (manufacturer) {
      const brandPn = fullText.match(
        new RegExp(`\\b${manufacturer.replace(/\s+/g, '\\s+')}\\s+([A-Z0-9][A-Z0-9.\\-/]{2,35})\\b`, 'i')
      );
      if (brandPn && /\d/.test(brandPn[1])) {
        partNumber = brandPn[1];
      }
    }
    if (!partNumber) {
      const genericPn = fullText.match(/\b([A-Z0-9]{2,}(?:[-/][A-Z0-9]{1,}){1,5})\b/i);
      if (genericPn && /[A-Za-z]/.test(genericPn[1]) && /\d/.test(genericPn[1])) {
        partNumber = genericPn[1];
      }
    }
    if (partNumber) {
      evidence.push({
        field: 'part_number',
        value: partNumber,
        source: 'USER_PROVIDED',
        confidence: 0.84,
        rationale: `Extracted explicit part code '${partNumber}' from text.`,
      });
    }
  }

  if (!quantity) {
    const numQty = fullText.match(/\b(?:need|require|qty|quantity)\s*[:=]?\s*(\d{1,4})\b/i);
    if (numQty && Number(numQty[1]) >= 1) {
      quantity = Number(numQty[1]);
    } else {
      const wordQty = fullText.match(
        /\b(?:need|require)\s+(one|two|pair|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i
      );
      if (wordQty) {
        quantity = WORD_QTY[wordQty[1].toLowerCase()] || null;
      }
    }
  }

  const missing = [];
  const questions = [];
  if (!category) {
    missing.push('Component category');
    questions.push({
      question_id: 'q_category',
      field: 'category',
      question: 'Which category best describes the failed component (Bearing, Motor, Sensor, Belt, Valve, Switch, or Other)?',
      reason: 'Required to select technical compatibility checks.',
      priority: 'high',
    });
  }
  if (!partNumber) {
    missing.push('Part number / engraved marking');
    questions.push({
      question_id: 'q_part_number',
      field: 'part_number',
      question: 'Can you provide the engraved part number or nameplate model code (including suffixes)?',
      reason: 'Enables exact OEM cross-reference matching.',
      priority: 'high',
    });
  }
  if (Object.keys(specs).length === 0) {
    missing.push('Key dimensions or electrical/pressure ratings');
    questions.push({
      question_id: 'q_specifications',
      field: 'specifications.dimensions_or_ratings',
      question: 'What are the critical physical dimensions or electrical/pressure ratings of the failed part?',
      reason: 'Required when full catalog part number is unavailable.',
      priority: 'medium',
    });
  }

  return normalizeAiResponse({
    identification_source: 'RULE_BASED',
    provider_status: providerStatus,
    provider_name: null,
    model_name: null,
    fallback_reason: fallbackReason,
    component_name: componentName,
    category,
    manufacturer,
    part_number: partNumber,
    quantity,
    extracted_specifications: specs,
    missing_specifications: missing,
    confidence: category ? (partNumber ? 0.72 : 0.5) : 0.2,
    evidence,
    alternative_candidates: [],
    clarification_questions: questions,
    safety_notice:
      'Extracted requirements must be reviewed and confirmed by an authorized user before compatibility matching.',
  });
}

function normalizeAiResponse(validated) {
  return {
    identificationSource: validated.identification_source,
    providerStatus: validated.provider_status,
    providerName: validated.provider_name,
    modelName: validated.model_name,
    fallbackReason: validated.fallback_reason,
    componentName: validated.component_name,
    category: validated.category,
    manufacturer: validated.manufacturer,
    partNumber: validated.part_number,
    quantity: validated.quantity,
    specifications: validated.extracted_specifications || {},
    missingSpecifications: validated.missing_specifications || [],
    confidence: validated.confidence,
    evidence: validated.evidence || [],
    alternativeCandidates: (validated.alternative_candidates || []).map((cand) => ({
      componentName: cand.component_name,
      category: cand.category ?? null,
      manufacturer: cand.manufacturer ?? null,
      partNumber: cand.part_number ?? null,
      confidence: cand.confidence,
      rationale: cand.rationale,
    })),
    clarificationQuestions: (validated.clarification_questions || []).map((q) => ({
      questionId: q.question_id,
      field: q.field,
      question: q.question,
      reason: q.reason || '',
      priority: q.priority || 'medium',
    })),
    safetyNotice: validated.safety_notice,
    extractedAt: new Date(),
  };
}

function isTransientStatus(status) {
  return status === 502 || status === 503 || status === 504 || status === 429;
}

async function postToAiService(endpointPath, body) {
  const baseUrl = (process.env.AI_SERVICE_URL || env.aiServiceUrl).replace(/\/+$/, '');
  const timeoutMs = Number(process.env.AI_SERVICE_TIMEOUT_MS || env.aiServiceTimeoutMs || 15000);
  const maxRetries = Number(process.env.AI_SERVICE_MAX_RETRIES ?? env.aiServiceMaxRetries ?? 1);
  const url = `${baseUrl}${endpointPath}`;

  let lastError = null;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (isTransientStatus(response.status) && attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
        continue;
      }

      if (!response.ok) {
        return {
          ok: false,
          reasonType: 'service_unavailable',
          reasonMessage: `AI service returned HTTP ${response.status}`,
        };
      }

      let rawJson;
      try {
        rawJson = await response.json();
      } catch {
        return {
          ok: false,
          reasonType: 'malformed_response',
          reasonMessage: 'AI service response was not valid JSON',
        };
      }

      const parsed = aiIdentificationResponseSchema.safeParse(rawJson);
      if (!parsed.success) {
        return {
          ok: false,
          reasonType: 'malformed_response',
          reasonMessage: 'AI service response failed strict schema validation',
        };
      }

      return {
        ok: true,
        data: normalizeAiResponse(parsed.data),
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
        continue;
      }
    }
  }

  const safeErr = sanitizeSecretLeak(lastError?.message || 'connection failed');
  return {
    ok: false,
    reasonType: 'service_unavailable',
    reasonMessage: `AI service unreachable (${safeErr})`,
  };
}

export async function callAiIdentify({ description, knownContext = {}, images = [] }) {
  const result = await postToAiService('/identify', {
    description,
    known_context: knownContext,
    images,
  });

  if (result.ok) {
    return result.data;
  }

  return buildEmergencyNodeFallback({
    description,
    knownContext,
    providerStatus: result.reasonType,
    fallbackReason: `${result.reasonMessage}; used deterministic rule-based extraction.`,
  });
}

export async function callAiClarify({
  description,
  knownContext = {},
  currentExtraction,
  answers = [],
  previouslyAskedFields = [],
  images = [],
}) {
  const result = await postToAiService('/clarify', {
    description,
    known_context: knownContext,
    current_extraction: currentExtraction,
    answers,
    previously_asked_fields: previouslyAskedFields,
    images,
  });

  if (result.ok) {
    return result.data;
  }

  return buildEmergencyNodeFallback({
    description,
    knownContext,
    currentExtraction,
    answers,
    providerStatus: result.reasonType,
    fallbackReason: `${result.reasonMessage}; refined extraction deterministically.`,
  });
}

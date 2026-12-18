import mongoose from 'mongoose';
import {
  EmergencyRequest,
  REQUEST_CATEGORIES,
} from '../models/EmergencyRequest.js';
import { ACTIVE_LENDING_STATUSES, LendingAgreement } from '../models/LendingAgreement.js';
import { Organization } from '../models/Organization.js';
import { ACTIVE_RESERVATION_STATUSES, Reservation } from '../models/Reservation.js';
import { AppError } from '../utils/AppError.js';
import { callAiClarify, callAiIdentify } from './aiClientService.js';
import {
  cleanupStoredImages,
  imageStorage,
  storeUploadedImages,
} from './imageStorageService.js';

const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;
const REQUEST_CODE_RE = /^ER-\d{8}-[A-F0-9]{6}$/i;
const STALE_LOCK_MS = 60 * 1000;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getUserOrgIdString(user) {
  if (!user?.organizationId) return null;
  if (typeof user.organizationId === 'object' && user.organizationId._id) {
    return user.organizationId._id.toString();
  }
  return user.organizationId.toString();
}

function resolveRequesterOrgScope(user, requestedOrgId, { required = true } = {}) {
  const userOrgId = getUserOrgIdString(user);

  if (user.role === 'admin') {
    if (requestedOrgId) return requestedOrgId;
    if (userOrgId) return userOrgId;
    if (required) {
      throw new AppError(
        'requesterOrganizationId is required for platform admin when no organization is linked',
        400,
        'ORGANIZATION_REQUIRED'
      );
    }
    return null;
  }

  if (!userOrgId) {
    throw new AppError(
      'User must belong to an organization to manage emergency requests',
      403,
      'FORBIDDEN'
    );
  }

  if (requestedOrgId && requestedOrgId !== userOrgId) {
    throw new AppError(
      "You are not authorized to access or create emergency requests for another organization",
      403,
      'FORBIDDEN'
    );
  }

  return userOrgId;
}

function assertRequestAccess(user, requestDoc) {
  if (user.role === 'admin') return;

  const userOrgId = getUserOrgIdString(user);
  const reqOrgId =
    typeof requestDoc.requesterOrganizationId === 'object' && requestDoc.requesterOrganizationId?._id
      ? requestDoc.requesterOrganizationId._id.toString()
      : requestDoc.requesterOrganizationId.toString();

  if (!userOrgId || userOrgId !== reqOrgId) {
    throw new AppError(
      "You are not authorized to access or modify another organization's emergency request",
      403,
      'FORBIDDEN'
    );
  }
}

function buildLookupFilter(idOrCode, { includeDeleted = false } = {}) {
  const filter = includeDeleted ? {} : { isDeleted: false };
  if (OBJECT_ID_RE.test(idOrCode)) {
    filter._id = idOrCode;
    return filter;
  }
  if (REQUEST_CODE_RE.test(idOrCode)) {
    filter.requestId = idOrCode.toUpperCase();
    return filter;
  }
  throw new AppError(`Invalid emergency request identifier: ${idOrCode}`, 400, 'INVALID_ID');
}

async function findAuthorizedRequest(user, idOrCode, { includeDeleted = false } = {}) {
  const filter = buildLookupFilter(idOrCode, {
    includeDeleted: includeDeleted && user.role === 'admin',
  });
  const doc = await EmergencyRequest.findOne(filter);
  if (!doc) {
    throw new AppError('Emergency request not found', 404, 'REQUEST_NOT_FOUND');
  }
  assertRequestAccess(user, doc);
  return doc;
}

function appendStatusTransition(doc, toStatus, userId, note = '') {
  const fromStatus = doc.status;
  doc.status = toStatus;
  if (fromStatus !== toStatus || doc.statusHistory.length === 0) {
    doc.statusHistory.push({
      fromStatus,
      toStatus,
      changedBy: userId,
      changedAt: new Date(),
      note,
    });
  }
}

function determinePostIdentificationStatus(aiResult, pendingClarifications) {
  const hasHighPriorityPending = pendingClarifications.some(
    (q) => q.status === 'pending' && q.priority === 'high'
  );
  if (!aiResult.category || !aiResult.componentName || hasHighPriorityPending) {
    return 'needs_clarification';
  }
  return 'identified';
}

async function loadImagesForAi(imageDocs = []) {
  const payloads = [];
  for (const img of imageDocs) {
    try {
      const buf = await imageStorage.readImage(img.storageKey);
      payloads.push({
        filename: img.originalName,
        mime_type: img.mimeType,
        data_base64: buf.toString('base64'),
        purpose: img.purpose || 'component',
      });
    } catch (err) {
      console.warn(`Skipping unreadable image ${img.imageId} during AI payload build:`, err?.message);
    }
  }
  return payloads;
}

function buildKnownContext(doc) {
  const orig = doc.originalSubmission || {};
  const corr = doc.userCorrectedRequirements || {};
  const ctx = {};

  if (doc.machineName) ctx.machine_name = doc.machineName;
  if (doc.machineModel) ctx.machine_model = doc.machineModel;

  const compName = corr.componentName ?? orig.componentName ?? null;
  if (compName) ctx.component_name = compName;

  const cat = corr.category ?? orig.category ?? null;
  if (cat) ctx.category = cat;

  const mfr = corr.manufacturer ?? orig.manufacturer ?? null;
  if (mfr) ctx.manufacturer = mfr;

  const pn = corr.partNumber ?? orig.partNumber ?? null;
  if (pn) ctx.part_number = pn;

  const qty = corr.quantity ?? orig.quantity ?? null;
  if (qty) ctx.quantity = qty;

  const specs = {
    ...(orig.specifications || {}),
    ...(corr.specifications || {}),
  };
  if (Object.keys(specs).length > 0) {
    ctx.specifications = specs;
  }

  return ctx;
}

export async function createEmergencyRequest(user, payload, files = []) {
  const organizationId = resolveRequesterOrgScope(user, payload.requesterOrganizationId, {
    required: true,
  });

  const org = await Organization.findById(organizationId);
  if (!org) {
    throw new AppError('Requesting organization not found', 404, 'ORGANIZATION_NOT_FOUND');
  }

  const storedImages = await storeUploadedImages({
    files,
    organizationId,
    uploadedBy: user._id,
    purposes: payload.imagePurposes || [],
  });

  const initialStatus = payload.status || 'submitted';
  const breakdownTimestamp = payload.breakdownTimestamp || new Date();
  const location = payload.location || {
    type: 'Point',
    coordinates: [...org.location.coordinates],
  };

  const originalSubmission = {
    machineName: payload.machineName || '',
    machineModel: payload.machineModel || '',
    breakdownDescription: payload.breakdownDescription,
    componentName: payload.componentName ?? null,
    manufacturer: payload.manufacturer ?? null,
    partNumber: payload.partNumber ?? null,
    category: payload.category ?? null,
    specifications: payload.specifications || {},
    quantity: payload.quantity ?? null,
    submittedAt: new Date(),
  };

  try {
    const created = await EmergencyRequest.create({
      requesterOrganizationId: organizationId,
      createdBy: user._id,
      machineName: payload.machineName || '',
      machineModel: payload.machineModel || '',
      breakdownDescription: payload.breakdownDescription,
      originalSubmission,
      componentName: payload.componentName ?? null,
      manufacturer: payload.manufacturer ?? null,
      partNumber: payload.partNumber ?? null,
      category: payload.category ?? null,
      specifications: payload.specifications || {},
      quantity: payload.quantity ?? 1,
      urgency: payload.urgency || 'high',
      maximumDistanceKm: payload.maximumDistanceKm ?? 50,
      location,
      breakdownTimestamp,
      hourlyDowntimeCost:
        payload.hourlyDowntimeCost !== undefined ? payload.hourlyDowntimeCost : null,
      images: storedImages,
      status: initialStatus,
      statusHistory: [
        {
          fromStatus: null,
          toStatus: initialStatus,
          changedBy: user._id,
          changedAt: new Date(),
          note: 'Emergency breakdown request created',
        },
      ],
    });

    return created;
  } catch (error) {
    await cleanupStoredImages(storedImages.map((img) => img.storageKey));
    throw error;
  }
}

export async function listEmergencyRequests(user, query) {
  const organizationId = resolveRequesterOrgScope(user, query.organizationId, {
    required: false,
  });

  const filter = {};
  if (!(user.role === 'admin' && query.includeDeleted)) {
    filter.isDeleted = false;
  }
  if (organizationId) {
    filter.requesterOrganizationId = new mongoose.Types.ObjectId(organizationId);
  }
  if (query.urgency) {
    filter.urgency = query.urgency;
  }
  if (query.status) {
    filter.status = query.status;
  }
  if (query.category) {
    filter.category = query.category;
  }
  if (query.fromDate || query.toDate) {
    filter.breakdownTimestamp = {};
    if (query.fromDate) filter.breakdownTimestamp.$gte = query.fromDate;
    if (query.toDate) filter.breakdownTimestamp.$lte = query.toDate;
  }
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [
      { requestId: regex },
      { machineName: regex },
      { machineModel: regex },
      { breakdownDescription: regex },
      { componentName: regex },
      { manufacturer: regex },
      { partNumber: regex },
    ];
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;
  const sortDir = query.sortOrder === 'asc' ? 1 : -1;
  const sortField = query.sortBy || 'createdAt';

  let items;
  const total = await EmergencyRequest.countDocuments(filter);

  if (sortField === 'urgency') {
    const rawDocs = await EmergencyRequest.aggregate([
      { $match: filter },
      {
        $addFields: {
          _urgencyRank: {
            $switch: {
              branches: [
                { case: { $eq: ['$urgency', 'critical'] }, then: 4 },
                { case: { $eq: ['$urgency', 'high'] }, then: 3 },
                { case: { $eq: ['$urgency', 'medium'] }, then: 2 },
                { case: { $eq: ['$urgency', 'low'] }, then: 1 },
              ],
              default: 0,
            },
          },
        },
      },
      { $sort: { _urgencyRank: sortDir, createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
    ]);
    items = rawDocs.map((raw) => EmergencyRequest.hydrate(raw));
  } else {
    items = await EmergencyRequest.find(filter)
      .sort({ [sortField]: sortDir, _id: -1 })
      .skip(skip)
      .limit(limit);
  }

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getEmergencyRequestById(user, idOrCode) {
  return findAuthorizedRequest(user, idOrCode);
}

export async function updateEmergencyRequest(user, idOrCode, payload, files = []) {
  const { imagePurposes, ...fields } = payload;
  if (Object.keys(fields).length === 0 && files.length === 0) {
    throw new AppError(
      'At least one field or image must be provided for update',
      400,
      'VALIDATION_ERROR'
    );
  }

  const doc = await findAuthorizedRequest(user, idOrCode);

  if (doc.identificationInProgress || doc.status === 'identifying') {
    throw new AppError(
      'Cannot modify emergency request while AI identification is in progress',
      409,
      'IDENTIFICATION_IN_PROGRESS'
    );
  }

  if (doc.status === 'cancelled' || doc.status === 'confirmed') {
    throw new AppError(
      `Cannot edit an emergency request in '${doc.status}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  if (files.length + doc.images.length > 10) {
    throw new AppError(
      'An emergency request cannot exceed 10 attached images in total',
      400,
      'TOO_MANY_IMAGES'
    );
  }

  const newImages = await storeUploadedImages({
    files,
    organizationId: doc.requesterOrganizationId,
    uploadedBy: user._id,
    purposes: imagePurposes || [],
  });

  try {
    const directFields = [
      'machineName',
      'machineModel',
      'breakdownDescription',
      'urgency',
      'maximumDistanceKm',
      'location',
      'breakdownTimestamp',
      'hourlyDowntimeCost',
    ];
    for (const f of directFields) {
      if (fields[f] !== undefined) {
        doc[f] = fields[f];
      }
    }

    // Track user technical edits in userCorrectedRequirements without touching extractedRequirements or confirmedRequirements
    const techFields = [
      'componentName',
      'category',
      'manufacturer',
      'partNumber',
      'quantity',
      'specifications',
    ];
    const corrected = { ...(doc.userCorrectedRequirements || {}) };
    let touchedCorrections = false;

    for (const tf of techFields) {
      if (fields[tf] !== undefined) {
        doc[tf] = fields[tf];
        corrected[tf] = fields[tf];
        touchedCorrections = true;
      }
    }

    if (fields.userCorrectedRequirements) {
      Object.assign(corrected, fields.userCorrectedRequirements);
      for (const tf of techFields) {
        if (fields.userCorrectedRequirements[tf] !== undefined) {
          doc[tf] = fields.userCorrectedRequirements[tf];
        }
      }
      touchedCorrections = true;
    }

    if (touchedCorrections) {
      corrected.updatedBy = user._id;
      corrected.updatedAt = new Date();
      doc.userCorrectedRequirements = corrected;
      doc.markModified('userCorrectedRequirements');
    }

    if (fields.status && fields.status !== doc.status) {
      if (doc.status === 'draft' && fields.status === 'submitted') {
        appendStatusTransition(doc, 'submitted', user._id, 'Draft submitted by user');
      } else {
        throw new AppError(
          `Invalid status transition from '${doc.status}' to '${fields.status}' via PATCH`,
          409,
          'INVALID_STATUS_TRANSITION'
        );
      }
    }

    if (newImages.length > 0) {
      doc.images.push(...newImages);
    }

    await doc.save();
    return doc;
  } catch (error) {
    await cleanupStoredImages(newImages.map((img) => img.storageKey));
    throw error;
  }
}

export async function triggerEmergencyRequestIdentification(
  user,
  idOrCode,
  payload = {},
  files = []
) {
  const existing = await findAuthorizedRequest(user, idOrCode);

  if (existing.status === 'cancelled' || existing.status === 'confirmed') {
    throw new AppError(
      `Cannot run AI identification on a '${existing.status}' request`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const staleCutoff = new Date(Date.now() - STALE_LOCK_MS);
  const previousStatus = existing.status;

  // Atomic duplicate-request guard
  const locked = await EmergencyRequest.findOneAndUpdate(
    {
      _id: existing._id,
      isDeleted: false,
      status: { $nin: ['cancelled', 'confirmed'] },
      $or: [
        { identificationInProgress: false },
        { identificationLockAt: { $lt: staleCutoff } },
      ],
    },
    {
      $set: {
        identificationInProgress: true,
        identificationLockAt: new Date(),
      },
    },
    { new: true }
  );

  if (!locked) {
    throw new AppError(
      'An identification request is already in progress for this emergency request',
      409,
      'IDENTIFICATION_IN_PROGRESS'
    );
  }

  let newlyStoredImages = [];
  try {
    if (files.length > 0) {
      if (files.length + locked.images.length > 10) {
        throw new AppError(
          'An emergency request cannot exceed 10 attached images in total',
          400,
          'TOO_MANY_IMAGES'
        );
      }
      newlyStoredImages = await storeUploadedImages({
        files,
        organizationId: locked.requesterOrganizationId,
        uploadedBy: user._id,
        purposes: payload.imagePurposes || [],
      });
      locked.images.push(...newlyStoredImages);
    }

    const aiImages = await loadImagesForAi(locked.images);
    const knownContext = buildKnownContext(locked);

    const aiResult = await callAiIdentify({
      description: locked.breakdownDescription,
      knownContext,
      images: aiImages,
    });

    locked.extractedRequirements = aiResult;
    locked.markModified('extractedRequirements');
    locked.identificationConfidence = aiResult.confidence;
    locked.identificationSource = aiResult.identificationSource;
    locked.missingInformation = aiResult.missingSpecifications;

    // Update top-level summary fields without clobbering explicit userCorrectedRequirements
    const userCorr = locked.userCorrectedRequirements || {};
    if (userCorr.componentName === undefined && aiResult.componentName) {
      locked.componentName = aiResult.componentName;
    }
    if (userCorr.category === undefined && aiResult.category) {
      locked.category = aiResult.category;
    }
    if (userCorr.manufacturer === undefined && aiResult.manufacturer) {
      locked.manufacturer = aiResult.manufacturer;
    }
    if (userCorr.partNumber === undefined && aiResult.partNumber) {
      locked.partNumber = aiResult.partNumber;
    }
    if (userCorr.quantity === undefined && aiResult.quantity) {
      locked.quantity = aiResult.quantity;
    }
    if (
      aiResult.specifications &&
      Object.keys(aiResult.specifications).length > 0
    ) {
      locked.specifications = {
        ...aiResult.specifications,
        ...(locked.specifications || {}),
        ...(userCorr.specifications || {}),
      };
      locked.markModified('specifications');
    }

    // Merge clarification questions while preserving any previously answered history
    const answeredHistory = locked.clarificationQuestions.filter(
      (q) => q.status === 'answered'
    );
    const answeredFields = new Set(answeredHistory.map((q) => q.field.toLowerCase()));
    const maxPrevRound = locked.clarificationQuestions.reduce(
      (maxR, q) => Math.max(maxR, q.round || 1),
      0
    );
    const nextRound = maxPrevRound + 1;

    const freshPending = aiResult.clarificationQuestions
      .filter((q) => !answeredFields.has(q.field.toLowerCase()))
      .map((q) => ({
        questionId: q.questionId,
        field: q.field,
        question: q.question,
        reason: q.reason,
        priority: q.priority,
        status: 'pending',
        answer: null,
        answeredBy: null,
        answeredAt: null,
        round: nextRound,
        askedAt: new Date(),
      }));

    locked.clarificationQuestions = [...answeredHistory, ...freshPending];

    const nextStatus = determinePostIdentificationStatus(aiResult, freshPending);
    locked.status = previousStatus;
    appendStatusTransition(
      locked,
      nextStatus,
      user._id,
      `Component identification completed via ${aiResult.identificationSource} (confidence: ${aiResult.confidence})`
    );

    locked.identificationInProgress = false;
    locked.identificationLockAt = null;
    await locked.save();
    return locked;
  } catch (error) {
    if (newlyStoredImages.length > 0) {
      await cleanupStoredImages(newlyStoredImages.map((img) => img.storageKey));
    }
    await EmergencyRequest.updateOne(
      { _id: locked._id },
      { $set: { identificationInProgress: false, identificationLockAt: null } }
    );
    throw error;
  }
}

export async function clarifyEmergencyRequest(user, idOrCode, payload, files = []) {
  const doc = await findAuthorizedRequest(user, idOrCode);

  if (doc.identificationInProgress || doc.status === 'identifying') {
    throw new AppError(
      'Cannot submit clarifications while AI identification is in progress',
      409,
      'IDENTIFICATION_IN_PROGRESS'
    );
  }

  if (doc.status === 'cancelled' || doc.status === 'confirmed' || doc.status === 'draft') {
    throw new AppError(
      `Cannot clarify an emergency request in '${doc.status}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const newImages = await storeUploadedImages({
    files,
    organizationId: doc.requesterOrganizationId,
    uploadedBy: user._id,
    purposes: payload.imagePurposes || [],
  });

  try {
    if (newImages.length > 0) {
      if (newImages.length + doc.images.length > 10) {
        throw new AppError(
          'An emergency request cannot exceed 10 attached images in total',
          400,
          'TOO_MANY_IMAGES'
        );
      }
      doc.images.push(...newImages);
    }

    const now = new Date();
    const currentMaxRound = doc.clarificationQuestions.reduce(
      (maxR, q) => Math.max(maxR, q.round || 1),
      1
    );

    const normalizedAnswersForAi = [];

    for (const ans of payload.answers) {
      let matchedQuestion = null;
      if (ans.questionId) {
        matchedQuestion = doc.clarificationQuestions.find(
          (q) => q.questionId === ans.questionId && q.status === 'pending'
        );
      }
      if (!matchedQuestion && ans.field) {
        matchedQuestion = doc.clarificationQuestions.find(
          (q) => q.field.toLowerCase() === ans.field.toLowerCase() && q.status === 'pending'
        );
      }

      const resolvedField = matchedQuestion?.field || ans.field || 'general';
      const resolvedQuestionText =
        matchedQuestion?.question || `Additional user clarification (${resolvedField})`;

      if (matchedQuestion) {
        matchedQuestion.status = 'answered';
        matchedQuestion.answer = ans.answer;
        matchedQuestion.answeredBy = user._id;
        matchedQuestion.answeredAt = now;
      } else {
        doc.clarificationQuestions.push({
          questionId: ans.questionId || `q_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          field: resolvedField,
          question: resolvedQuestionText,
          reason: 'User-provided clarification',
          priority: 'medium',
          status: 'answered',
          answer: ans.answer,
          answeredBy: user._id,
          answeredAt: now,
          round: currentMaxRound,
          askedAt: now,
        });
      }

      normalizedAnswersForAi.push({
        question_id: matchedQuestion?.questionId || ans.questionId,
        field: resolvedField,
        question: resolvedQuestionText,
        answer: ans.answer,
      });
    }

    const previouslyAskedFields = [
      ...new Set(
        doc.clarificationQuestions
          .filter((q) => q.status === 'answered')
          .map((q) => q.field)
      ),
    ];

    const currentExtSource = doc.extractedRequirements || {};
    const userCorr = doc.userCorrectedRequirements || {};
    const currentExtraction = {
      component_name:
        userCorr.componentName ?? currentExtSource.componentName ?? doc.componentName ?? null,
      category: userCorr.category ?? currentExtSource.category ?? doc.category ?? null,
      manufacturer:
        userCorr.manufacturer ?? currentExtSource.manufacturer ?? doc.manufacturer ?? null,
      part_number:
        userCorr.partNumber ?? currentExtSource.partNumber ?? doc.partNumber ?? null,
      quantity: userCorr.quantity ?? currentExtSource.quantity ?? doc.quantity ?? null,
      extracted_specifications: {
        ...(currentExtSource.specifications || {}),
        ...(doc.specifications || {}),
        ...(userCorr.specifications || {}),
      },
      evidence: currentExtSource.evidence || [],
    };

    const aiImages = await loadImagesForAi(doc.images);
    const aiResult = await callAiClarify({
      description: doc.breakdownDescription,
      knownContext: buildKnownContext(doc),
      currentExtraction,
      answers: normalizedAnswersForAi,
      previouslyAskedFields,
      images: aiImages,
    });

    doc.extractedRequirements = aiResult;
    doc.markModified('extractedRequirements');
    doc.identificationConfidence = aiResult.confidence;
    doc.identificationSource = aiResult.identificationSource;
    doc.missingInformation = aiResult.missingSpecifications;

    // Merge refined answers into userCorrectedRequirements without losing prior user edits
    const mergedUserCorrections = {
      ...userCorr,
      componentName: aiResult.componentName ?? userCorr.componentName ?? doc.componentName,
      category: aiResult.category ?? userCorr.category ?? doc.category,
      manufacturer: aiResult.manufacturer ?? userCorr.manufacturer ?? doc.manufacturer,
      partNumber: aiResult.partNumber ?? userCorr.partNumber ?? doc.partNumber,
      quantity: aiResult.quantity ?? userCorr.quantity ?? doc.quantity,
      specifications: {
        ...(doc.specifications || {}),
        ...(userCorr.specifications || {}),
        ...(aiResult.specifications || {}),
      },
      updatedBy: user._id,
      updatedAt: now,
    };
    doc.userCorrectedRequirements = mergedUserCorrections;
    doc.markModified('userCorrectedRequirements');

    doc.componentName = mergedUserCorrections.componentName;
    doc.category = mergedUserCorrections.category;
    doc.manufacturer = mergedUserCorrections.manufacturer;
    doc.partNumber = mergedUserCorrections.partNumber;
    if (mergedUserCorrections.quantity) {
      doc.quantity = mergedUserCorrections.quantity;
    }
    doc.specifications = mergedUserCorrections.specifications;
    doc.markModified('specifications');

    // Keep all answered questions + append only new unanswered follow-up questions
    const answeredList = doc.clarificationQuestions.filter((q) => q.status === 'answered');
    const answeredFieldSet = new Set(answeredList.map((q) => q.field.toLowerCase()));
    const nextRound = currentMaxRound + 1;

    const remainingPending = aiResult.clarificationQuestions
      .filter((q) => !answeredFieldSet.has(q.field.toLowerCase()))
      .map((q) => ({
        questionId: q.questionId,
        field: q.field,
        question: q.question,
        reason: q.reason,
        priority: q.priority,
        status: 'pending',
        answer: null,
        answeredBy: null,
        answeredAt: null,
        round: nextRound,
        askedAt: now,
      }));

    doc.clarificationQuestions = [...answeredList, ...remainingPending];

    const nextStatus = determinePostIdentificationStatus(aiResult, remainingPending);
    appendStatusTransition(
      doc,
      nextStatus,
      user._id,
      `Processed ${payload.answers.length} clarification answer(s)`
    );

    await doc.save();
    return doc;
  } catch (error) {
    await cleanupStoredImages(newImages.map((img) => img.storageKey));
    throw error;
  }
}

export async function confirmEmergencyRequest(user, idOrCode, payload = {}) {
  const doc = await findAuthorizedRequest(user, idOrCode);

  if (doc.identificationInProgress || doc.status === 'identifying') {
    throw new AppError(
      'Cannot confirm emergency request while AI identification is in progress',
      409,
      'IDENTIFICATION_IN_PROGRESS'
    );
  }

  if (doc.status === 'cancelled' || doc.status === 'confirmed' || doc.status === 'draft') {
    throw new AppError(
      `Cannot confirm an emergency request in '${doc.status}' status`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const ext = doc.extractedRequirements || {};
  const corr = doc.userCorrectedRequirements || {};

  const finalComponentName = (
    payload.componentName ??
    corr.componentName ??
    doc.componentName ??
    ext.componentName ??
    ''
  ).trim();

  const finalCategory =
    payload.category ?? corr.category ?? doc.category ?? ext.category ?? null;

  const finalManufacturer =
    payload.manufacturer !== undefined
      ? payload.manufacturer
      : corr.manufacturer ?? doc.manufacturer ?? ext.manufacturer ?? null;

  const finalPartNumber =
    payload.partNumber !== undefined
      ? payload.partNumber
      : corr.partNumber ?? doc.partNumber ?? ext.partNumber ?? null;

  const finalQuantity =
    payload.quantity ?? corr.quantity ?? doc.quantity ?? ext.quantity ?? 1;

  const finalSpecifications =
    payload.specifications !== undefined
      ? payload.specifications
      : {
          ...(ext.specifications || {}),
          ...(doc.specifications || {}),
          ...(corr.specifications || {}),
        };

  const missingConfirmFields = [];
  if (!finalComponentName || finalComponentName.length < 2) {
    missingConfirmFields.push({
      field: 'componentName',
      message: 'A confirmed componentName (at least 2 characters) is required before confirmation',
    });
  }
  if (!finalCategory || !REQUEST_CATEGORIES.includes(finalCategory)) {
    missingConfirmFields.push({
      field: 'category',
      message: `A valid category (${REQUEST_CATEGORIES.join(', ')}) is required before confirmation`,
    });
  }
  if (!Number.isInteger(finalQuantity) || finalQuantity < 1) {
    missingConfirmFields.push({
      field: 'quantity',
      message: 'A positive integer quantity is required before confirmation',
    });
  }

  if (missingConfirmFields.length > 0) {
    throw new AppError(
      'Confirmed technical requirements are incomplete',
      400,
      'INCOMPLETE_CONFIRMATION_REQUIREMENTS',
      missingConfirmFields
    );
  }

  const now = new Date();

  // Record user edits if confirmation payload modified fields
  const hasExplicitOverrides =
    payload.componentName !== undefined ||
    payload.category !== undefined ||
    payload.manufacturer !== undefined ||
    payload.partNumber !== undefined ||
    payload.quantity !== undefined ||
    payload.specifications !== undefined;

  if (hasExplicitOverrides) {
    doc.userCorrectedRequirements = {
      ...corr,
      componentName: finalComponentName,
      category: finalCategory,
      manufacturer: finalManufacturer,
      partNumber: finalPartNumber,
      quantity: finalQuantity,
      specifications: finalSpecifications,
      notes: payload.notes || corr.notes || '',
      updatedBy: user._id,
      updatedAt: now,
    };
    doc.markModified('userCorrectedRequirements');
  }

  if (!doc.identificationSource) {
    doc.identificationSource = 'MANUAL';
  }

  doc.confirmedRequirements = {
    componentName: finalComponentName,
    category: finalCategory,
    manufacturer: finalManufacturer,
    partNumber: finalPartNumber,
    quantity: finalQuantity,
    specifications: finalSpecifications,
    notes: payload.notes || '',
    eligibleForCompatibilityMatching: true,
    confirmedBy: user._id,
    confirmedAt: now,
  };
  doc.markModified('confirmedRequirements');

  doc.confirmedBy = user._id;
  doc.confirmedAt = now;

  // Sync top-level summary fields to confirmed values
  doc.componentName = finalComponentName;
  doc.category = finalCategory;
  doc.manufacturer = finalManufacturer;
  doc.partNumber = finalPartNumber;
  doc.quantity = finalQuantity;
  doc.specifications = finalSpecifications;
  doc.markModified('specifications');

  appendStatusTransition(
    doc,
    'confirmed',
    user._id,
    payload.notes
      ? `Requirements reviewed and confirmed by user (${payload.notes})`
      : 'Requirements reviewed and confirmed by user'
  );

  await doc.save();
  return doc;
}

export async function cancelEmergencyRequest(user, idOrCode, { reason } = {}) {
  const doc = await findAuthorizedRequest(user, idOrCode);

  if (doc.identificationInProgress || doc.status === 'identifying') {
    throw new AppError(
      'Cannot cancel emergency request while AI identification is in progress',
      409,
      'IDENTIFICATION_IN_PROGRESS'
    );
  }

  if (doc.status === 'cancelled') {
    throw new AppError(
      'Emergency request is already cancelled',
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const [hasActiveReservation, hasActiveAgreement] = await Promise.all([
    Reservation.exists({
      emergencyRequestId: doc._id,
      status: { $in: ACTIVE_RESERVATION_STATUSES },
    }),
    LendingAgreement.exists({
      emergencyRequestId: doc._id,
      status: { $in: ACTIVE_LENDING_STATUSES },
    }),
  ]);

  if (hasActiveReservation || hasActiveAgreement) {
    throw new AppError(
      'Cannot cancel emergency request while active reservations or lending agreements exist; cancel or complete them first',
      409,
      'ACTIVE_FULFILLMENT_EXISTS'
    );
  }

  const now = new Date();
  doc.cancellationReason = reason || 'Cancelled by organization user';
  doc.cancelledBy = user._id;
  doc.cancelledAt = now;

  appendStatusTransition(doc, 'cancelled', user._id, doc.cancellationReason);
  await doc.save();
  return doc;
}

export async function softDeleteEmergencyRequest(user, idOrCode) {
  const doc = await findAuthorizedRequest(user, idOrCode);

  if (doc.identificationInProgress || doc.status === 'identifying') {
    throw new AppError(
      'Cannot delete emergency request while AI identification is in progress',
      409,
      'IDENTIFICATION_IN_PROGRESS'
    );
  }

  const [hasActiveReservation, hasActiveAgreement] = await Promise.all([
    Reservation.exists({
      emergencyRequestId: doc._id,
      status: { $in: ACTIVE_RESERVATION_STATUSES },
    }),
    LendingAgreement.exists({
      emergencyRequestId: doc._id,
      status: { $in: ACTIVE_LENDING_STATUSES },
    }),
  ]);

  if (hasActiveReservation || hasActiveAgreement) {
    throw new AppError(
      'Cannot delete emergency request while active reservations or lending agreements exist',
      409,
      'ACTIVE_FULFILLMENT_EXISTS'
    );
  }

  const now = new Date();
  doc.isDeleted = true;
  doc.deletedAt = now;
  doc.deletedBy = user._id;

  if (doc.status !== 'cancelled') {
    doc.cancellationReason = doc.cancellationReason || 'Soft-deleted by organization user';
    doc.cancelledBy = user._id;
    doc.cancelledAt = now;
    appendStatusTransition(doc, 'cancelled', user._id, 'Request soft-deleted');
  }

  await doc.save();
  return {
    deletedId: doc._id,
    requestId: doc.requestId,
    softDeleted: true,
    deletedAt: now,
  };
}

export async function getEmergencyRequestImage(user, idOrCode, imageId) {
  const doc = await findAuthorizedRequest(user, idOrCode);
  const imgMeta = doc.images.find((img) => img.imageId === imageId);
  if (!imgMeta) {
    throw new AppError('Requested image not found on this emergency request', 404, 'IMAGE_NOT_FOUND');
  }

  const buffer = await imageStorage.readImage(imgMeta.storageKey);
  return {
    buffer,
    mimeType: imgMeta.mimeType,
    originalName: imgMeta.originalName,
    sizeBytes: imgMeta.sizeBytes,
  };
}

# Tether — Phase 3 API Reference
## Emergency Breakdown Requests & AI-Powered Spare-Part Identification

**Base URL (Express Backend):** `http://localhost:4000`  
**AI Service URL (Internal, Backend-to-AI only):** `http://localhost:8000`

> **Architecture rule:** Frontend clients communicate **exclusively** with the Express backend (`/api/emergency-requests/*`). Clients must never call FastAPI (`:8000`) or an AI provider directly.

---

## 1. Authentication & Authorization

All `/api/emergency-requests` endpoints require a valid JWT Bearer token:

```http
Authorization: Bearer <token>
```

- **Organization Isolation:** Non-admin users (`org_admin`, `member`) can only create, list, view, edit, identify, clarify, confirm, cancel, delete, and download images belonging to **their own** `organizationId`. Cross-organization access returns `403 FORBIDDEN`.
- **Platform Admin (`admin`):** Can access all organizations' requests or filter by `?organizationId=<id>`. Must pass `requesterOrganizationId` when creating a request if the admin user has no linked organization.
- **Unauthenticated requests:** Return `401 UNAUTHORIZED`.

---

## 2. Standard Response & Error Envelopes

### Success Envelope
```json
{
  "success": true,
  "message": "Human-readable status message",
  "data": { }
}
```

### Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error description",
    "details": [
      { "field": "fieldName", "message": "Validation detail" }
    ]
  }
}
```

Common Phase 3 Error Codes:
| HTTP | Code | Meaning |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Zod schema validation failure |
| `400` | `INVALID_ID` | Invalid Mongo ObjectId or `ER-YYYYMMDD-XXXXXX` request code |
| `400` | `UNSUPPORTED_IMAGE_TYPE` | Binary magic bytes do not match JPEG, PNG, or WebP |
| `400` | `EMPTY_IMAGE_FILE` / `TOO_MANY_IMAGES` | Empty file or >5 files in upload (>10 total on request) |
| `400` | `INCOMPLETE_CONFIRMATION_REQUIREMENTS` | Missing `componentName`, `category`, or valid `quantity` on `/confirm` |
| `401` | `UNAUTHORIZED` / `INVALID_TOKEN` | Missing, expired, or invalid JWT |
| `403` | `FORBIDDEN` | User has no org or attempted cross-organization access |
| `404` | `REQUEST_NOT_FOUND` / `IMAGE_NOT_FOUND` | Emergency request (or soft-deleted) or image not found |
| `409` | `INVALID_STATUS_TRANSITION` | Operation not allowed in current request status |
| `409` | `IDENTIFICATION_IN_PROGRESS` | Duplicate `/identify` call or edit while identification lock is active |
| `413` | `FILE_TOO_LARGE` | Image exceeds `UPLOAD_MAX_FILE_SIZE_MB` (default `5 MB`) |

---

## 3. Enums & Lifecycle Transitions

### Supported Enums
- **Category (`category`):** `Bearing`, `Motor`, `Sensor`, `Belt`, `Valve`, `Switch`, `Other`
- **Urgency (`urgency`):** `critical`, `high` *(default)*, `medium`, `low`
- **Request Status (`status`):** `draft`, `submitted`, `identifying`, `needs_clarification`, `identified`, `confirmed`, `cancelled`
- **Identification Source (`identificationSource`):** `AI_PROVIDER`, `RULE_BASED`, `MANUAL`
- **Image Purpose (`imagePurposes[]`):** `component` *(default)*, `marking`, `nameplate`, `context`
- **Supported Image Formats:** `image/jpeg`, `image/png`, `image/webp` (validated via binary file signature, max `5 MB` per file, max `5` files per request upload)

### Status Lifecycle Transitions
- `draft` → `submitted` (via `PATCH` with `{ "status": "submitted" }`)
- `draft` | `submitted` | `needs_clarification` | `identified` → `needs_clarification` | `identified` (via `POST /:id/identify` or `POST /:id/clarify`)
- `submitted` | `needs_clarification` | `identified` → `confirmed` (via `POST /:id/confirm`)
- Any non-cancelled status (including `confirmed`, when not locked by `identifying`) → `cancelled` (via `POST /:id/cancel` or `DELETE /:id` soft-delete)
- **Blocked transitions (`409`):**
  - Editing (`PATCH`), identifying (`/identify`), clarifying (`/clarify`), or confirming (`/confirm`) when `status` is `confirmed` or `cancelled`.
  - Clarifying or confirming when `status` is `draft`.
  - Cancelling an already `cancelled` request.

---

## 4. Human-in-the-Loop Data Separation

Every `EmergencyRequest` keeps four distinct requirement layers so AI suggestions are never confused with verified technical specifications:
1. **`originalSubmission`**: Immutable snapshot of the user's initial description & fields at creation.
2. **`extractedRequirements`**: Latest structured output from FastAPI/AI or deterministic fallback (`identificationSource`: `AI_PROVIDER` | `RULE_BASED`, confidence, evidence provenance `USER_PROVIDED` | `VISUAL_EXTRACTION` | `AI_INFERENCE` | `CLARIFICATION_ANSWER` | `RULE_BASED`, alternative candidates, and missing specs).
3. **`userCorrectedRequirements`**: Explicit edits made by the user via `PATCH`, `/clarify`, or `/confirm` overrides.
4. **`confirmedRequirements`**: Populated **only** by `POST /api/emergency-requests/:id/confirm`, setting `eligibleForCompatibilityMatching: true`, `confirmedBy`, and `confirmedAt` (ready for Phase 4 matching).

---

## 5. Downtime Exposure Calculation

- `elapsedDowntimeHours` and `estimatedDowntimeExposure` are computed dynamically on serialization from `breakdownTimestamp` (stopped at `cancelledAt` if cancelled).
- If `hourlyDowntimeCost` is omitted (`null`), `estimatedDowntimeExposure` remains **`null`** (never assumed `0`).
- If `hourlyDowntimeCost >= 0`, `estimatedDowntimeExposure = round(hourlyDowntimeCost * elapsedDowntimeHours, 2)`.
- Negative `hourlyDowntimeCost` and future `breakdownTimestamp` values are rejected with `400 VALIDATION_ERROR`.

---

## 6. Endpoint Specifications

### 6.1 Create Emergency Request
`POST /api/emergency-requests`  
**Auth:** Required (`Bearer <token>`)  
**Content-Type:** `application/json` **or** `multipart/form-data`

| Field | Type | Required | Rules / Notes |
| :--- | :--- | :--- | :--- |
| `breakdownDescription` | string | Yes *(or `description`)* | 10–5000 chars |
| `machineName` | string | No | Max 150 chars |
| `machineModel` | string | No | Max 150 chars |
| `componentName` | string \| null | No | 2–200 chars |
| `manufacturer` | string \| null | No | Max 150 chars |
| `partNumber` | string \| null | No | Max 150 chars |
| `category` | enum \| null | No | See category enum |
| `specifications` | object \| JSON string | No | Key-value technical specs (JSON string in multipart) |
| `quantity` | integer | No | >= 1, defaults to `1` on document |
| `urgency` | enum | No | Default `high` |
| `maximumDistanceKm` | number | No | 1–500, default `50` |
| `location` | GeoJSON Point \| JSON string | No | `{ "type": "Point", "coordinates": [lng, lat] }`; defaults to requester org's coordinates |
| `breakdownTimestamp` | ISO-8601 date | No | Cannot be in the future; defaults to now |
| `hourlyDowntimeCost` | number \| null | No | >= 0; defaults to `null` |
| `status` | `'draft'` \| `'submitted'` | No | Default `'submitted'` |
| `images` | File[] *(multipart only)* | No | Field name **`images`**, max 5 files, max 5 MB each, JPEG/PNG/WebP |
| `imagePurposes` | string[] \| JSON string | No | Positional purposes matching `images`: `component`, `marking`, `nameplate`, `context` |

**Response (`201 Created`):** `{ success: true, message: "...", data: { request: { ... } } }`

**Multipart PowerShell Example:**
```powershell
curl.exe -X POST "http://localhost:4000/api/emergency-requests" `
  -H "Authorization: Bearer $TOKEN" `
  -F "machineName=Mazak CNC Mill" `
  -F "breakdownDescription=Our CNC machine spindle bearing has failed. Marking appears to be SKF 6205. We urgently need two replacement bearings." `
  -F "urgency=critical" `
  -F "hourlyDowntimeCost=18500" `
  -F 'imagePurposes=["marking"]' `
  -F "images=@spindle-marking.jpg"
```

---

### 6.2 List Emergency Requests
`GET /api/emergency-requests`  
**Auth:** Required

**Query Parameters:**
- `page` (int >= 1, default `1`), `limit` (int 1–100, default `20`)
- `search` (matches `requestId`, `machineName`, `machineModel`, `breakdownDescription`, `componentName`, `manufacturer`, `partNumber`)
- `urgency` (`critical` | `high` | `medium` | `low`)
- `status` (`draft` | `submitted` | `identifying` | `needs_clarification` | `identified` | `confirmed` | `cancelled`)
- `category` (`Bearing` | `Motor` | `Sensor` | `Belt` | `Valve` | `Switch` | `Other`)
- `fromDate`, `toDate` (ISO dates filtering `breakdownTimestamp`)
- `sortBy` (`createdAt` | `updatedAt` | `breakdownTimestamp` | `urgency` | `hourlyDowntimeCost`, default `createdAt`)
- `sortOrder` (`asc` | `desc`, default `desc`)
- `organizationId` (admin only; non-admins are locked to their own org and receive `403` if passing another org's ID)

**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Emergency requests fetched successfully",
  "data": {
    "items": [ ],
    "pagination": { "page": 1, "limit": 20, "total": 3, "totalPages": 1 }
  }
}
```

---

### 6.3 Get Single Emergency Request
`GET /api/emergency-requests/:id`  
**Auth:** Required (own org or `admin`)  
`:id` accepts either Mongo `_id` (24-hex) or unique `requestId` code (`ER-YYYYMMDD-XXXXXX`).

---

### 6.4 Update / Correct Emergency Request
`PATCH /api/emergency-requests/:id`  
**Auth:** Required (own org or `admin`)  
**Content-Type:** `application/json` **or** `multipart/form-data`

Supports updating metadata (`machineName`, `machineModel`, `breakdownDescription`, `urgency`, `maximumDistanceKm`, `location`, `breakdownTimestamp`, `hourlyDowntimeCost`, `status: 'submitted'` from `draft`), appending `images`, or supplying technical corrections (`componentName`, `category`, `manufacturer`, `partNumber`, `quantity`, `specifications`, or `userCorrectedRequirements`), which are recorded separately in `userCorrectedRequirements`.

---

### 6.5 Soft Delete Emergency Request
`DELETE /api/emergency-requests/:id`  
**Auth:** Required (own org or `admin`)  
Soft-deletes the record (`isDeleted: true`, `deletedAt`, `deletedBy`, and transitions status to `cancelled` if not already cancelled) to preserve audit history.

**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Emergency request deleted successfully",
  "data": {
    "deletedId": "6763...",
    "requestId": "ER-20261218-6E47E2",
    "softDeleted": true,
    "deletedAt": "2026-12-18T19:15:57.000Z"
  }
}
```

---

### 6.6 Trigger AI Component Identification
`POST /api/emergency-requests/:id/identify`  
**Auth:** Required (own org or `admin`)  
**Content-Type:** `application/json` (optional `{ "imagePurposes": [...] }`) **or** `multipart/form-data` (optional additional `images`)

Orchestrates Express → FastAPI `/identify` (with atomic duplicate-request lock, timeout, transient retry, schema validation, and automatic deterministic `RULE_BASED` fallback if AI API key is missing or provider fails).

- Sets `extractedRequirements`, `identificationSource` (`AI_PROVIDER` | `RULE_BASED`), `identificationConfidence`, `missingInformation`, and `clarificationQuestions`.
- Transitions status to `needs_clarification` if category/component name is unknown or high-priority clarification questions remain, otherwise `identified`.
- **Never** populates `confirmedRequirements`.

---

### 6.7 Submit Clarification Answers
`POST /api/emergency-requests/:id/clarify`  
**Auth:** Required (own org or `admin`)  
**Content-Type:** `application/json` **or** `multipart/form-data`

**Request Body:**
```json
{
  "answers": [
    {
      "questionId": "q_seal_or_suffix",
      "field": "specifications.seal_or_suffix",
      "answer": "2RS1"
    },
    {
      "questionId": "q_inner_diameter",
      "field": "specifications.inner_diameter",
      "answer": "25mm"
    }
  ]
}
```
- Marks matching `clarificationQuestions` as `answered` (preserving full history and timestamps).
- Calls FastAPI `/clarify` with previous extraction + user answers + optional newly uploaded `images`.
- Updates `extractedRequirements` & `userCorrectedRequirements` without overwriting previously confirmed/corrected fields or re-asking answered questions.

---

### 6.8 Confirm Technical Requirements (Human-in-the-Loop Gate)
`POST /api/emergency-requests/:id/confirm`  
**Auth:** Required (own org or `admin`)  
**Content-Type:** `application/json`

**Request Body (all fields optional if already populated on the request):**
```json
{
  "componentName": "SKF Deep Groove Ball Bearing",
  "category": "Bearing",
  "manufacturer": "SKF",
  "partNumber": "6205-2RS1",
  "quantity": 2,
  "specifications": {
    "inner_diameter": "25mm",
    "seal_or_suffix": "2RS1"
  },
  "notes": "Verified against spindle maintenance manual"
}
```
- Validates `componentName` (>= 2 chars), valid `category`, and integer `quantity >= 1`.
- Locks `confirmedRequirements` (`eligibleForCompatibilityMatching: true`), sets `confirmedBy` & `confirmedAt`, and transitions `status` to `confirmed`.

---

### 6.9 Cancel Emergency Request
`POST /api/emergency-requests/:id/cancel`  
**Auth:** Required (own org or `admin`)

**Request Body:**
```json
{
  "reason": "Found spare bearing in internal maintenance store"
}
```
Transitions `status` to `cancelled`, records `cancellationReason`, `cancelledBy`, `cancelledAt`, and freezes `estimatedDowntimeExposure` at cancellation time.

---

### 6.10 Fetch Private Uploaded Image
`GET /api/emergency-requests/:id/images/:imageId`  
**Auth:** Required (own org or `admin`)

Streams binary image (`image/jpeg`, `image/png`, or `image/webp`) with `Cache-Control: private, no-store, max-age=0` and `X-Content-Type-Options: nosniff`. Cross-org or unauthenticated access is rejected.

---

## 7. Internal FastAPI AI Service Contracts (`http://localhost:8000`)

- `GET /health` → `{ status, service, provider, model, api_key_configured, timestamp }`
- `POST /identify` → accepts `{ description, known_context?, images? }` (`images` validated via base64 + magic bytes), returns `IdentificationResponse` (`identification_source`, `provider_status`, `provider_name`, `model_name`, `fallback_reason`, `component_name`, `category`, `manufacturer`, `part_number`, `quantity`, `extracted_specifications`, `missing_specifications`, `confidence`, `evidence[]`, `alternative_candidates[]`, `clarification_questions[]`, `safety_notice`).
- `POST /clarify` → accepts `{ description, known_context?, current_extraction, answers[], previously_asked_fields?, images? }`, returns updated `IdentificationResponse`.

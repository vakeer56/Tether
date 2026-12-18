# Tether Frontend API Integration Guide (Phases 1–7)

This guide documents the **exact implemented backend REST API** for integrating the future React frontend with Tether's Express backend (`backend/`) and MongoDB persistence layer.

---

## 1. Base URL & Headers

- **Backend Base URL:** `http://localhost:4000`
- **Health Check:** `GET /health`
- **System Readiness (Sanitized):** `GET /health/readiness`

### Required Request Headers

| Header | Usage |
| :--- | :--- |
| `Content-Type: application/json` | All JSON `POST` / `PATCH` endpoints |
| `Content-Type: multipart/form-data` | CSV upload (`file`), emergency request images (`images`), dispute evidence (`evidence`) |
| `Authorization: Bearer <JWT_TOKEN>` | Required on all protected endpoints (`/api/auth/me`, `/api/inventory/*`, `/api/emergency-requests/*`, `/api/reservations/*`, `/api/lending-agreements/*`, `/api/notifications/*`, `/api/dashboard/*`, `POST/PATCH /api/organizations`) |
| `Idempotency-Key: <unique-key>` | Optional on `POST /api/reservations` to prevent duplicate submissions |

---

## 2. Standard Response, Error & Pagination Formats

### Success Envelope

```json
{
  "success": true,
  "message": "Success message",
  "data": {}
}
```

### Error Envelope

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable actionable error message",
    "details": [{ "field": "quantity", "message": "Required" }]
  }
}
```

Common HTTP status codes: `200`, `201`, `400` (`VALIDATION_ERROR`, `INVALID_ID`, `INVALID_CHRONOLOGY`, `INCOMPATIBLE_REPLACEMENT`), `401` (`UNAUTHORIZED`, `INVALID_TOKEN`), `403` (`FORBIDDEN`), `404` (`NOT_FOUND`, `REQUEST_NOT_FOUND`), `409` (`CONFLICT`, `STOCK_CONFLICT`, `ALREADY_RESTORED`, `ACTIVE_FULFILLMENT_EXISTS`, `SAFETY_STOCK_HARD_LIMIT_EXCEEDED`), `413` (`FILE_TOO_LARGE`), `503` (`unavailable`).

### Pagination Format

```json
"pagination": {
  "page": 1,
  "limit": 20,
  "total": 42,
  "totalPages": 3
}
```

---

## 3. Enums & Statuses

- **User Roles:** `admin`, `org_admin`, `member`
- **Organization Types:** `factory`, `dealer`, `warehouse`, `repair_shop`
- **Verification Status:** `pending`, `verified`, `rejected`
- **Inventory Categories:** `Bearing`, `Motor`, `Sensor`, `Belt`, `Valve`, `Switch`, `Other`
- **Inventory Conditions:** `new`, `refurbished`, `used_good`
- **Urgency Levels:** `critical`, `high`, `medium`, `low`
- **Emergency Request Statuses:** `draft`, `submitted`, `identifying`, `needs_clarification`, `identified`, `confirmed`, `cancelled`
- **Production Restoration Statuses:** `not_restored`, `restored`, `failed_to_restore`
- **Baseline Sources:** `user_provided`, `historical_average`, `synthetic_demo_baseline`
- **Compatibility Classifications:** `exact`, `compatible_alternative`, `unverified_alternative`, `incompatible`
- **Reservation Types:** `purchase`, `emergency_hold`, `lending_candidate`
- **Reservation Statuses:** `pending`, `accepted`, `rejected`, `cancelled`, `expired`, `fulfilled`
- **Lending Agreement Statuses:** `draft`, `pending_acceptance`, `active`, `dispatched`, `received`, `replacement_pending`, `replacement_dispatched`, `replacement_received`, `completed`, `overdue`, `disputed`, `cancelled`
- **Replacement Methods:** `identical_new`, `approved_equivalent`, `original_return`

---

## 4. Authentication (`/api/auth`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register user (`{ name, email, password }`) → returns `{ user, token }` |
| `POST` | `/api/auth/login` | Public | Authenticate (`{ email, password }`) → returns `{ user, token }` (`user.organizationId` is populated) |
| `GET` | `/api/auth/me` | JWT | Current authenticated user & populated organization |

Example `POST /api/auth/login` response:
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "token": "<jwt>",
    "user": {
      "_id": "6600...",
      "name": "Ananya Deshmukh (Factory A)",
      "email": "factorya@vidarbhacnc.demo.local",
      "role": "org_admin",
      "organizationId": { "_id": "6601...", "name": "Vidarbha Precision CNC Works (Demo)", "type": "factory" }
    }
  }
}
```

---

## 5. Organizations (`/api/organizations`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/organizations` | Public | List organizations (`?type=&verificationStatus=`) |
| `GET` | `/api/organizations/:id` | Public | Get organization by ID |
| `GET` | `/api/organizations/:id/reliability` | JWT | Factual borrower reliability summary derived from lending history |
| `POST` | `/api/organizations` | JWT | Register organization (promotes creator to `org_admin`) |
| `PATCH` | `/api/organizations/:id` | JWT (`org_admin`/`admin`) | Update profile (`verificationStatus` restricted to `admin`) |

---

## 6. Inventory Management & CSV Import (`/api/inventory`)

All endpoints require JWT and are strictly organization-scoped.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/inventory` | Paginated list (`?page=&limit=&search=&category=&manufacturer=&condition=&availability=`) |
| `POST` | `/api/inventory` | Create inventory item |
| `GET` | `/api/inventory/:id` | Get single item |
| `PATCH` | `/api/inventory/:id` | Update metadata (`partName`, `specifications`, `minimumSafetyStock`, `criticality`, etc.) |
| `PATCH` | `/api/inventory/:id/stock` | Atomic stock update (`{ quantity }` or `{ delta }`, optional `availability`) |
| `DELETE` | `/api/inventory/:id` | Delete item (blocked with `409` if active reservations or active lending agreements exist) |
| `POST` | `/api/inventory/import/preview` | Upload CSV (`multipart/form-data`, field `file`), returns row validation + `previewId` |
| `POST` | `/api/inventory/import/confirm` | Confirm preview (`{ previewId }`) and persist valid rows |

---

## 7. Emergency Requests, Images, AI Identification & Recovery (`/api/emergency-requests`)

All endpoints require JWT. `:id` accepts either MongoDB ObjectId or `requestId` code (`ER-YYYYMMDD-XXXXXX`).

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/emergency-requests` | Paginated org-scoped list (`?page=&limit=&status=&urgency=&category=&search=`) |
| `POST` | `/api/emergency-requests` | Create request (JSON or `multipart/form-data` with `images` files) |
| `GET` | `/api/emergency-requests/:id` | Request details + computed `elapsedDowntimeHours` and `estimatedDowntimeExposure` |
| `GET` | `/api/emergency-requests/:id/images/:imageId` | Private authorized binary image stream |
| `PATCH` | `/api/emergency-requests/:id` | Update request details or upload additional images |
| `DELETE` | `/api/emergency-requests/:id` | Soft-delete request (blocked if active reservations/agreements exist) |
| `POST` | `/api/emergency-requests/:id/identify` | Trigger AI extraction (FastAPI/Gemini with automatic `RULE_BASED` fallback) |
| `POST` | `/api/emergency-requests/:id/clarify` | Submit clarification answers (`{ answers: [{ questionId, field, answer }] }`) |
| `POST` | `/api/emergency-requests/:id/confirm` | Explicit human confirmation of component requirements before matching |
| `POST` | `/api/emergency-requests/:id/cancel` | Cancel request (`{ reason }`; blocked if active reservations/agreements exist) |
| `GET` | `/api/emergency-requests/:id/timeline` | Unified end-to-end tracking timeline (redacted for participating suppliers) |
| `POST` | `/api/emergency-requests/:id/restore-production` | Explicit human confirmation of production restoration & recovery metrics |

Example `POST /api/emergency-requests/:id/restore-production` request:
```json
{
  "humanConfirmation": true,
  "outcome": "restored",
  "restorationNotes": "CNC spindle reassembled and verified under load.",
  "baselineRecoveryHours": 24,
  "baselineSource": "synthetic_demo_baseline",
  "baselineNotes": "Typical 24h distributor procurement baseline (synthetic demo value)."
}
```

---

## 8. Matching & Supplier Discovery

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/emergency-requests/:id/matches` | Run two-stage compatibility filtering & heuristic ranking (`{ radiusKm }`) → `201` |
| `GET` | `/api/emergency-requests/:id/matches` | List latest ranked matches (`matches`, `unverifiedAlternatives`, `isStale`) |
| `POST` | `/api/emergency-requests/:id/matches/refresh` | Recompute match snapshot |
| `GET` | `/api/emergency-requests/:id/matches/:matchId` | Single match scoring breakdown |
| `GET` | `/api/emergency-requests/:id/suppliers` | Live nearby supplier discovery (`?radiusKm=&sortBy=matchScore\|distance\|availableQuantity\|compatibility`) |

---

## 9. Reservations (`/api/reservations`)

`:id` accepts ObjectId or `reservationCode` (`RES-YYYYMMDD-XXXXXX`).

| Method | Endpoint | Actor | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/reservations` | Requester | Create pending reservation (`{ emergencyRequestId, matchResultId, requestedQuantity, reservationType }`) |
| `GET` | `/api/reservations` | Participant | List all org reservations (`?status=&emergencyRequestId=&page=&limit=`) |
| `GET` | `/api/reservations/incoming` | Supplier | Incoming reservation requests |
| `GET` | `/api/reservations/outgoing` | Requester | Outgoing reservation requests |
| `GET` | `/api/reservations/:id` | Participant | Reservation details |
| `GET` | `/api/reservations/:id/history` | Participant | Reservation audit trail |
| `POST` | `/api/reservations/:id/confirm-stock` | Supplier | Physical stock verification (`{ isAvailable, confirmedAvailableQuantity, discrepancyReported?, notes? }`) |
| `POST` | `/api/reservations/:id/accept` | Supplier | Atomically lock `reservedQuantity` (requires physical confirmation without unresolved discrepancy) |
| `POST` | `/api/reservations/:id/reject` | Supplier | Reject pending reservation (`{ reason }`) |
| `POST` | `/api/reservations/:id/cancel` | Participant | Cancel reservation and release held stock (`{ reason }`) |
| `POST` | `/api/reservations/:id/suggest-alternative` | Supplier | Suggest an alternative part (does not auto-approve) |
| `POST` | `/api/reservations/:id/fulfill` | Supplier | Fulfill direct purchase reservation and deduct stock |

---

## 10. Lending Agreements & Replacement Verification (`/api/lending-agreements`)

`:id` accepts ObjectId or `agreementCode` (`LA-YYYYMMDD-XXXXXX`).

| Method | Endpoint | Actor | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/lending-agreements` | Participant | Create lending agreement from accepted reservation (`{ reservationId, replacementDeadline, replacementTerms }`) |
| `GET` | `/api/lending-agreements` | Participant | List org agreements (`?status=&page=&limit=`) |
| `GET` | `/api/lending-agreements/incoming` | Lender | Agreements where org is lender |
| `GET` | `/api/lending-agreements/outgoing` | Borrower | Agreements where org is borrower |
| `GET` | `/api/lending-agreements/overdue` | Participant | Overdue agreements |
| `GET` | `/api/lending-agreements/alerts` | Participant | Legacy lending notifications feed |
| `GET` | `/api/lending-agreements/reliability/:organizationId` | JWT | Borrower reliability summary |
| `GET` | `/api/lending-agreements/:id` | Participant | Agreement details |
| `PATCH` | `/api/lending-agreements/:id` | Participant | Revise terms before activation (increments `agreementVersion`) |
| `POST` | `/api/lending-agreements/:id/accept` | Borrower & Lender | Mutual acceptance (`{ agreementVersion, acknowledgementNote }`) — enforces lender safety stock hard limit |
| `POST` | `/api/lending-agreements/:id/reject` | Participant | Reject proposed agreement (`{ reason }`) |
| `POST` | `/api/lending-agreements/:id/cancel` | Participant | Cancel pre-dispatch agreement and release inventory hold |
| `POST` | `/api/lending-agreements/:id/dispatch` | Lender | Atomically consume reserved hold & decrement `quantity` |
| `POST` | `/api/lending-agreements/:id/confirm-receipt` | Borrower | Confirm physical receipt (`{ receivedQuantity, receiptCondition, receiptNotes }`) |
| `POST` | `/api/lending-agreements/:id/replacement` | Borrower | Register replacement commitment / PO details |
| `POST` | `/api/lending-agreements/:id/replacement-dispatch` | Borrower | Dispatch replacement delivery (supports partial deliveries) |
| `POST` | `/api/lending-agreements/:id/replacement-receipt` | Lender | Confirm physical receipt of replacement delivery (`{ deliveryId, receivedQuantity }`) |
| `POST` | `/api/lending-agreements/:id/verify-replacement` | Lender | Verify compatibility & accept/reject (`{ deliveryId, decision: "accept" \| "reject" }`); credits inventory & completes agreement when full quantity verified |
| `POST` | `/api/lending-agreements/:id/disputes` | Participant | Open dispute (JSON or multipart `evidence` files) |
| `POST` | `/api/lending-agreements/:id/resolve-dispute` | Participant | Resolve open dispute (`{ disputeId, resolutionOutcome, resolutionNotes }`) |
| `GET` | `/api/lending-agreements/:id/history` | Participant | Audit trail |
| `GET` | `/api/lending-agreements/:id/risk-assessment` | Participant | Explainable deterministic borrower risk assessment (`?refresh=true`) |
| `GET` | `/api/lending-agreements/:id/inventory-safety` | Participant | Lender inventory safety assessment |

---

## 11. Notifications (`/api/notifications`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/notifications` | Organization-scoped notifications (`?unreadOnly=true&page=1&limit=20`) + `unreadCount` |
| `PATCH` | `/api/notifications/:id/read` | Mark single notification as read |
| `POST` | `/api/notifications/mark-all-read` | Mark all unread org notifications as read |

---

## 12. Dashboard & Recovery Metrics (`/api/dashboard`)

All endpoints require JWT and are strictly organization-scoped (platform `admin` may pass `?organizationId=`).

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/dashboard/summary` | Inventory totals, active/restored requests, pending confirmations, incoming/outgoing reservations, active/pending/overdue/completed lending, unread notifications, and recovery metrics |
| `GET` | `/api/dashboard/recent-activity` | Chronological feed of recent requests, reservations, lending agreements, and notifications (`?limit=20`, max 50) |
| `GET` | `/api/dashboard/recovery-metrics` | Aggregate and per-request measured operational recovery metrics separated from clearly labelled estimated INR savings |

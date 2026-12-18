# Tether — Phase 5 API Reference
## Supplier Discovery, Physical Stock Confirmation & Smart Reservation Management

**Base URL:** `http://localhost:4000`  
**Auth Required:** All endpoints require `Authorization: Bearer <token>`.

---

## 1. Overview & Architecture Guarantees

1. **Supplier Discovery (`GET /api/emergency-requests/:id/suppliers`):** Hydrates Phase 4 `MatchResult` records with **live** `InventoryItem` stock (`quantity - reservedQuantity`) and live `Reservation` physical confirmation status. Never exposes non-matching private inventory, never fabricates road ETAs (`deliveryEtaStatus: "unavailable"`), and returns Leaflet-ready GeoJSON `[longitude, latitude]` coordinates.
2. **Physical Stock Confirmation Gate:** Suppliers must explicitly confirm physical shelf availability (`POST /api/reservations/:id/confirm-stock`) before `POST /api/reservations/:id/accept` can lock inventory. Discrepancy reports are logged in audit history and **never** automatically overwrite `InventoryItem.quantity`.
3. **Standalone MongoDB Concurrency-Safe Inventory Locking:**
   - Pending reservations **do not** lock stock (`inventoryHoldState: "none"`).
   - Acceptance atomically claims the reservation (`inventoryHoldState: "none" -> "holding"`), executes a single-document conditional `InventoryItem.findOneAndUpdate` checking `quantity - reservedQuantity >= qtyToReserve` via `$expr` + `$inc: { reservedQuantity: qtyToReserve }`, and finalizes `status: "accepted", inventoryHoldState: "held"`. If finalization fails, compensation immediately releases `reservedQuantity`.
   - Cancellation, expiration, and fulfillment claim an atomic transition lock (`"held" -> "releasing"` or `"fulfilling"`) on the `Reservation` document first, guaranteeing **exactly-once** stock release or deduction under concurrent requests or background workers.
4. **Automatic Expiration Worker:** Background timer (`RESERVATION_CLEANUP_INTERVAL_SECONDS`) + startup recovery (`recoverExpiredReservations`) + inline on-demand expiry checks expire overdue `pending` (`RESERVATION_PENDING_TIMEOUT_MINUTES`, default `15`) and `accepted` (`RESERVATION_HOLD_MINUTES`, default `30`) reservations, releasing held stock and appending immutable `statusHistory` audit records.

---

## 2. Reservation Lifecycle & Valid Transitions

```
pending ──(confirm-stock)──▶ pending (physically confirmed)
   │
   ├──(accept)────────────▶ accepted (stock atomically held)
   │                           ├──(fulfill)───────▶ fulfilled (total & reserved deducted)
   │                           ├──(cancel)────────▶ cancelled (reserved stock released)
   │                           └──(hold expires)──▶ expired (reserved stock released)
   ├──(reject)────────────▶ rejected (no stock deducted)
   ├──(cancel)────────────▶ cancelled (no stock deducted)
   ├──(suggest-alt)───────▶ pending (alternative logged; never auto-approved)
   └──(timeout)───────────▶ expired (no stock deducted)
```

---

## 3. Role-Based Authorization

| Action | Requester Org | Supplier Org | Admin |
| :--- | :---: | :---: | :---: |
| Discover eligible suppliers | Yes | No (`403`) | Yes |
| Create reservation (`POST /api/reservations`) | Yes | No (`403`) | Yes |
| View outgoing (`GET /outgoing`) | Yes | — | Yes |
| View incoming (`GET /incoming`) | — | Yes | Yes |
| View reservation & audit history | Yes | Yes | Yes |
| Cancel (`pending` or `accepted`) | Yes | No (`403`) | Yes |
| Confirm physical stock (`confirm-stock`) | No (`403`) | Yes | Yes |
| Accept / Reject / Suggest Alternative / Fulfill | No (`403`) | Yes | Yes |

Third-party organizations receive `403 FORBIDDEN`.

---

## 4. Endpoints

### 4.1 Discover Eligible Suppliers for Confirmed Request
`GET /api/emergency-requests/:id/suppliers`

**Query Params:** `page`, `limit`, `maxDistanceKm` / `radiusKm`, `compatibility` (`exact` | `compatible_alternative` | `unverified_alternative`), `supplierType` (`factory` | `dealer` | `warehouse` | `repair_shop`), `minAvailableQuantity`, `manufacturer`, `sortBy` (`matchScore` | `distance` | `availableQuantity` | `compatibility`), `sortOrder` (`asc` | `desc`).

### 4.2 Create Reservation (Pending)
`POST /api/reservations`  
Supports optional `Idempotency-Key` HTTP header or `idempotencyKey` body field.

**Request Body:**
```json
{
  "emergencyRequestId": "ER-20261218-A79EDD",
  "matchResultId": "MR-B74C343A",
  "requestedQuantity": 2,
  "reservationType": "emergency_hold",
  "engineeringApprovalConfirmed": false,
  "requesterNotes": "Urgent CNC spindle failure — need pickup today.",
  "idempotencyKey": "req-001-match-b74c"
}
```
- **Unverified alternatives:** Rejected (`400 ENGINEERING_APPROVAL_REQUIRED`) unless `engineeringApprovalConfirmed: true`.
- **Incompatible matches:** Rejected (`400 INCOMPATIBLE_COMPONENT`).
- **Self-reservation:** Rejected (`400 SELF_RESERVATION_NOT_ALLOWED`).
- **Duplicate active reservation:** Rejected (`409 DUPLICATE_ACTIVE_RESERVATION`).

### 4.3 List Reservations (`all` / `incoming` / `outgoing`)
- `GET /api/reservations?page=1&limit=20&status=&emergencyRequestId=`
- `GET /api/reservations/incoming` (reservations where caller's org is supplier)
- `GET /api/reservations/outgoing` (reservations where caller's org is requester)

### 4.4 Get Reservation Details & Audit History
- `GET /api/reservations/:id` (`_id` or `RES-YYYYMMDD-XXXXXX`)
- `GET /api/reservations/:id/history` — Returns immutable `statusHistory[]` (`RESERVATION_CREATED`, `STOCK_PHYSICALLY_CONFIRMED`, `INVENTORY_RESERVED`, `RESERVATION_ACCEPTED`, `RESERVATION_REJECTED`, `ALTERNATIVE_SUGGESTED`, `RESERVATION_CANCELLED`, `RESERVATION_EXPIRED`, `INVENTORY_RELEASED`, `INVENTORY_DEDUCTED`, `RESERVATION_FULFILLED`, `HOLD_RECONCILED`).

### 4.5 Physical Stock Confirmation (Supplier Only)
`POST /api/reservations/:id/confirm-stock`
```json
{
  "isAvailable": true,
  "confirmedAvailableQuantity": 5,
  "discrepancyReported": false,
  "notes": "Verified 5 pcs physically on shelf B-2"
}
```
If `discrepancyReported: true`, `discrepancyNotes` is required. Inventory quantities are **not** auto-mutated.

### 4.6 Accept Reservation & Lock Stock (Supplier Only)
`POST /api/reservations/:id/accept`
```json
{
  "reservedQuantity": 2,
  "message": "Stock locked at dispatch bay"
}
```
Requires prior physical confirmation (`409 PHYSICAL_CONFIRMATION_REQUIRED` otherwise) and sufficient live unreserved stock (`409 INSUFFICIENT_STOCK` otherwise).

### 4.7 Reject Reservation (Supplier Only)
`POST /api/reservations/:id/reject`
```json
{
  "reason": "Damaged packaging found during shelf inspection",
  "message": "Cannot supply this lot"
}
```

### 4.8 Suggest Alternative Component (Supplier Only)
`POST /api/reservations/:id/suggest-alternative`
```json
{
  "suggestedInventoryItemId": "6763...",
  "notes": "FAG 6205-2RSR available immediately on rack B-4"
}
```
Or manual `partName`, `partNumber`, `manufacturer`, `availableQuantity`, `price`, `notes`. Never auto-approves or locks stock.

### 4.9 Cancel Reservation (Requester Only)
`POST /api/reservations/:id/cancel`
```json
{
  "reason": "Sourced closer unit internally"
}
```
If `accepted`, releases `reservedQuantity` atomically back to available stock exactly once.

### 4.10 Fulfill Reservation (Supplier Only)
`POST /api/reservations/:id/fulfill`
```json
{
  "notes": "Handed over to factory maintenance courier"
}
```
Atomically deducts `reservedQuantity` from both `InventoryItem.quantity` and `InventoryItem.reservedQuantity`.

---

## 5. Environment Variables (`backend/.env`)
- `RESERVATION_PENDING_TIMEOUT_MINUTES=15`
- `RESERVATION_HOLD_MINUTES=30`
- `RESERVATION_CLEANUP_INTERVAL_SECONDS=60`

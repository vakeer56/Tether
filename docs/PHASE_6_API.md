# Tether — Phase 6 API Reference
## Replacement-Backed Industrial Lending & Explainable Borrower Risk Assessment

**Base URL:** `http://localhost:4000`  
**Auth Required:** All `/api/lending-agreements/*` and `/api/organizations/:id/reliability` endpoints require `Authorization: Bearer <token>`.

---

## 1. Agreement Lifecycle & Inventory Consistency

```
draft / pending_acceptance ──(mutual accept vN)──▶ active (Phase 5 hold -> agreement_controlled)
       │                                              │
       ├──(revise terms -> vN+1, resets acceptances)  ├──(lender dispatch: consumes hold once)──▶ dispatched
       └──(reject / cancel)──▶ cancelled              └──(cancel: releases hold once)──▶ cancelled
                                                      
dispatched ──(borrower confirm-receipt)──▶ received
       ──(borrower replacement commitment)──▶ replacement_pending
       ──(borrower replacement-dispatch)──▶ replacement_dispatched
       ──(lender replacement-receipt)──▶ replacement_received
       ──(lender verify-replacement: accept + credit SKU once)──▶ completed (or replacement_pending if partial)

Parallel flags/states: isOverdue (status: overdue via deadline worker), hasActiveDispute (status: disputed)
```

- **Phase 5 Hold Handoff:** On mutual acceptance, the accepted Phase 5 `Reservation` atomically transitions from `inventoryHoldState: "held"` → `"agreement_controlled"`, preventing the Phase 5 expiry worker from releasing stock while the agreement is active.
- **Standalone MongoDB Concurrency:** Dispatch uses an atomic `dispatchState: "none" -> "dispatching" -> "dispatched"` lock + single-document `$inc: { quantity: -qty, reservedQuantity: -qty }`. Replacement crediting uses an atomic `creditState: "none" -> "crediting" -> "credited"` lock per delivery. Interrupted locks are recovered on restart by `reconcileInterruptedLendingOperations()`.
- **Approved Alternative SKU Crediting:** Exact replacements credit the original lender `InventoryItem`; approved equivalent replacements credit `targetInventoryItemId` or a dedicated matching SKU record under the lender organization (never corrupting the original SKU).

---

## 2. Explainable Borrower Risk Formula (`heuristic-v1.0`)

Deterministic `0–100` heuristic score (higher = higher risk) computed strictly from persisted `LendingAgreement` records and `Organization.verificationStatus` (never random, never LLM-invented):
- Baseline: `25` (`-5` if `verified`, `+20` if not verified)
- Active overdue obligations: `+25` per overdue agreement (cap `+45`)
- Borrower-fault resolved disputes: `+15` each (cap `+30`); open unresolved disputes are flagged for review without auto-penalizing
- Historical replacement failures: `+20` each (cap `+35`)
- Late replacement ratio: up to `+20`, plus `+4` per `24h` average delay (cap `+12`)
- High active commitments (`>= 3`): `+5` per extra active agreement (cap `+15`)
- High cancellation rate (`> 40%` across `>= 3` agreements): `+10`
- On-time completion credit: up to `-20` when `>= 2` completed agreements with `>= 80%` on-time rate (lender-caused delays never penalize borrower)

**Classifications:** `0–25 LOW`, `26–50 MODERATE`, `51–75 HIGH`, `76–100 CRITICAL`, or `INSUFFICIENT_HISTORY` (new organizations with `< 2` completed/terminal agreements and no serious live risk signals).

---

## 3. Lender Inventory Safety Assessment

Avoids double-counting units already reserved by the current Phase 5 reservation:
- `availableUnreservedStock = max(0, totalStock - reservedStock)`
- `additionalUnitsNeeded = max(0, lendingQuantity - alreadyReservedForThisAgreement)`
- `projectedUnreservedAfterDispatch = max(0, availableUnreservedStock - additionalUnitsNeeded)`
- `safetyMargin = projectedUnreservedAfterDispatch - minimumSafetyStock`

**Classifications:** `SAFE` (`margin > 0`), `CAUTION` (`margin === 0` or critical SKU with `margin <= 1`), `UNSAFE` (`margin < 0`; blocks activation with `409 UNSAFE_INVENTORY_BUFFER` when `enforceSafetyStockHardLimit !== false`), or `INSUFFICIENT_DATA` (no `minimumSafetyStock` configured).

---

## 4. Endpoints

### Static & Query Endpoints
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/lending-agreements` | Create agreement from an accepted, physically confirmed Phase 5 reservation (`201`) |
| `GET` | `/api/lending-agreements` | List participating agreements (`?page=&limit=&status=&overdueOnly=`) |
| `GET` | `/api/lending-agreements/incoming` | List agreements where caller's org is the **lender** |
| `GET` | `/api/lending-agreements/outgoing` | List agreements where caller's org is the **borrower** |
| `GET` | `/api/lending-agreements/overdue` | List active overdue agreements |
| `GET` | `/api/lending-agreements/alerts` | List persisted in-app deadline/overdue/dispute notifications (`?unreadOnly=true`) |
| `GET` | `/api/lending-agreements/reliability/:organizationId` | Borrower reliability summary (also available at `GET /api/organizations/:id/reliability`) |

### Agreement Lifecycle & Assessment Endpoints (`:id` = ObjectId or `LA-YYYYMMDD-XXXXXX`)
| Method | Endpoint | Actor | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/lending-agreements/:id` | Participant / Admin | Get full agreement details |
| `PATCH` | `/api/lending-agreements/:id` | Participant / Admin | Revise terms before activation (increments `agreementVersion`, invalidates prior acceptances) |
| `POST` | `/api/lending-agreements/:id/accept` | Borrower & Lender | Mutual digital acknowledgement; activates & transfers Phase 5 hold when both accept same version |
| `POST` | `/api/lending-agreements/:id/reject` | Participant / Admin | Reject draft/pending agreement (`{ reason }`) |
| `POST` | `/api/lending-agreements/:id/cancel` | Participant / Admin | Cancel before dispatch (releases `agreement_controlled` hold if `active`) |
| `POST` | `/api/lending-agreements/:id/dispatch` | Lender | Consume Phase 5 hold exactly once (`quantity -= qty`, `reservedQuantity -= qty`) |
| `POST` | `/api/lending-agreements/:id/confirm-receipt` | Borrower | Confirm physical receipt of lent component |
| `POST` | `/api/lending-agreements/:id/replacement` | Borrower | Record replacement commitment (distinct from confirmed dealer PO) |
| `POST` | `/api/lending-agreements/:id/replacement-dispatch` | Borrower | Dispatch full or partial replacement delivery (runs Phase 4 compatibility pre-check) |
| `POST` | `/api/lending-agreements/:id/replacement-receipt` | Lender | Confirm arrival of replacement delivery |
| `POST` | `/api/lending-agreements/:id/verify-replacement` | Lender | Accept (credits stock once; completes when full qty met) or reject replacement |
| `POST` | `/api/lending-agreements/:id/disputes` | Participant | Open dispute (`application/json` or `multipart/form-data` with `evidence` files) |
| `POST` | `/api/lending-agreements/:id/resolve-dispute` | `admin` / `org_admin` | Resolve open dispute with outcome (`borrower_fault`, `lender_fault`, `mutual_settlement`, `no_fault`) |
| `GET` | `/api/lending-agreements/:id/history` | Participant / Admin | Immutable audit history |
| `GET` | `/api/lending-agreements/:id/risk-assessment` | Participant / Admin | Borrower risk snapshot (`?refresh=true` for live recomputation) |
| `GET` | `/api/lending-agreements/:id/inventory-safety` | Participant / Admin | Live lender inventory safety + creation snapshot |

---

## 5. Configuration (`backend/.env`)
- `LENDING_REMINDER_HOURS=24`
- `LENDING_OVERDUE_CHECK_INTERVAL_SECONDS=60`
- `LENDING_DISPATCH_WINDOW_HOURS=12`

# Tether — Phase 4 API Reference
## Intelligent Spare-Part Discovery, Compatibility Filtering & Supplier Ranking

**Base URL:** `http://localhost:4000`  
**Auth Required:** All `/api/emergency-requests/:id/matches*` endpoints require `Authorization: Bearer <token>`.

---

## 1. Access & Safety Guardrails

1. **Human Confirmation Required:** Matching is blocked (`409 REQUEST_NOT_CONFIRMED`) unless the `EmergencyRequest` is in `confirmed` status with `confirmedRequirements.eligibleForCompatibilityMatching === true`.
2. **Organization-Scoped Access:** Only users belonging to the requesting organization (or platform `admin`) can generate, view, or refresh matches for an emergency request (`403 FORBIDDEN` otherwise).
3. **Private Inventory Protection:** Excluded, unavailable (`availability: false`), insufficient-stock (`quantity - reservedQuantity < requiredQuantity`), unverified-organization, requester-own-organization, and `incompatible` items are never returned in recommendations.
4. **Match ≠ Reservation:** Generating or viewing matches does **not** reserve stock or modify `InventoryItem.reservedQuantity`.

---

## 2. Two-Stage Matching Engine

### Stage A — Technical Compatibility Filtering (`compatibilityEngine.js`)
Evaluates normalized manufacturer names, preserved part-number suffixes (`6205`, `6205-2RS`, and `6205-ZZ` are never treated as identical), category rules, and unit-converted technical specs (`mm`/`cm`/`m`/`in`, `kW`/`W`/`HP`, `bar`/`psi`/`MPa`, `V`/`VAC`/`VDC`, `RPM`, `A`/`mA`):

| Classification | Meaning | Returned in `matches`? | Engineering Approval? |
| :--- | :--- | :--- | :--- |
| `exact` | Exact normalized manufacturer + full part number (with suffix) + zero conflicting critical specs | Yes (recommended) | Physical condition check only |
| `compatible_alternative` | Documented cross-reference (`compatible_part_numbers` or standard equivalence), identical designation across OEMs, or full category critical specs verified with zero conflicts | Yes (recommended) | `requiresEngineeringApproval: true` |
| `unverified_alternative` | Same category, zero conflicts, but missing critical identification/spec evidence | Listed separately in `unverifiedAlternatives` (or via `?classification=unverified_alternative`) | `requiresEngineeringApproval: true` |
| `incompatible` | Category mismatch or any explicit critical specification/suffix conflict | **Excluded** from recommendations | Not eligible |

### Stage B — Heuristic Weighted Ranking (`rankingEngine.js`)
$$\text{rankingScore} = \text{round}\left(100 \times \sum_{i} w_i \cdot s_i,\ 2\right)$$

Default weights (`DEFAULT_RANKING_WEIGHTS`):
- **Technical Compatibility (`0.40`):** `exact` (`0.92–1.00`), `compatible_alternative` (`0.76–0.90`), `unverified_alternative` (`0.30–0.55`) scaled by verified spec coverage.
- **Geographic Proximity (`0.20`):** $\max(0, 1 - \text{distanceKm} / \text{radiusKm})$ using straight-line Haversine distance on GeoJSON `[longitude, latitude]` (`deliveryEta: null`, `deliveryEtaStatus: "unavailable"`).
- **Stock Availability (`0.15`):** $0.75$ at exact $1:1$ fulfilment (`availableQuantity === requiredQuantity`), scaling smoothly up to $1.00$ at $\ge 2\times$ required stock.
- **Supplier Confirmation (`0.10`):** Honest `0.0` (`not_requested`) in Phase 4 prior to Phase 5 supplier confirmation workflows.
- **Estimated Price (`0.10`):** Min-max normalized (`0.30–1.00`) across priced peers; missing price (`<= 0` or `null`) receives a conservative `0.30` and is flagged in `factorCoverage.missingFactors`.
- **Supplier Reliability (`0.05`):** Verified organization baseline (`0.50`) without historical fulfilment data (never fabricated).

**Tie-breaking order:** `rankingScore` desc → `classification` priority (`exact > compatible_alternative > unverified_alternative`) → `distanceKm` asc → `availableQuantity` desc → `price` asc → `inventoryItemId` asc.

> **Disclaimer:** `rankingScore` is a deterministic heuristic score, not a statistically validated probability of compatibility.

---

## 3. Endpoints

### 3.1 Generate Matches
`POST /api/emergency-requests/:id/matches`  
`:id` accepts Mongo `_id` or `ER-YYYYMMDD-XXXXXX`.

**Optional Request Body:**
```json
{
  "radiusKm": 25,
  "weights": {
    "technicalCompatibility": 0.4,
    "geographicProximity": 0.2,
    "stockAvailability": 0.15,
    "supplierConfirmation": 0.1,
    "price": 0.1,
    "supplierReliability": 0.05
  }
}
```

**Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Spare-part matches generated successfully",
  "data": {
    "emergencyRequestId": "6763...",
    "requestCode": "ER-20261218-...",
    "snapshotVersion": 1,
    "generatedAt": "2026-12-18T20:10:00.000Z",
    "isStale": false,
    "staleReasons": [],
    "summary": {
      "snapshotVersion": 1,
      "radiusKm": 25,
      "requiredQuantity": 2,
      "totalNearbyVerifiedOrgs": 3,
      "totalInventoryEvaluated": 12,
      "excludedUnavailableCount": 1,
      "excludedInsufficientStockCount": 1,
      "incompatibleCount": 1,
      "exactCount": 2,
      "compatibleAlternativeCount": 1,
      "unverifiedAlternativeCount": 1,
      "recommendedCount": 3
    },
    "matches": [ ],
    "unverifiedAlternatives": [ ]
  }
}
```

---

### 3.2 List Matches (Filtered, Sorted, Paginated + Stale Detection)
`GET /api/emergency-requests/:id/matches`

Automatically generates an initial snapshot if none exists yet, or returns the latest stored snapshot with live `isStale` / `staleReasons` checks against `confirmedRequirements` and participating supplier `InventoryItem`s.

**Query Parameters:**
- `page` (int >= 1, default `1`), `limit` (int 1–100, default `20`)
- `maxDistanceKm` or `radiusKm` (`1–500`, e.g., `5`, `10`, `25`, `50`)
- `manufacturer` (case-insensitive normalized manufacturer name)
- `condition` (`new` | `refurbished` | `used_good`)
- `classification` (`exact` | `compatible_alternative` | `unverified_alternative`)
- `minPrice`, `maxPrice` (number >= 0)
- `sortBy` (`rankingScore` | `distanceKm` | `price` | `availableQuantity`, default `rankingScore`)
- `sortOrder` (`asc` | `desc`; defaults to `asc` for `distanceKm`/`price`, `desc` otherwise)

---

### 3.3 Get Single Match Details
`GET /api/emergency-requests/:id/matches/:matchId`  
`:matchId` accepts Mongo `_id` or `MR-XXXXXXXX`. Returns `{ match, isStale, staleReasons }`.

---

### 3.4 Refresh Match Snapshot
`POST /api/emergency-requests/:id/matches/refresh`  
Re-evaluates inventory and confirmed requirements, marks prior snapshot `isLatest: false`, increments `snapshotVersion`, and returns `200 OK` with fresh results.

---

## 4. Error Responses
- `400 VALIDATION_ERROR` / `INVALID_ID`
- `401 UNAUTHORIZED`
- `403 FORBIDDEN` (cross-organization request access)
- `404 REQUEST_NOT_FOUND` / `MATCH_NOT_FOUND`
- `409 REQUEST_NOT_CONFIRMED` (attempting to match a request that is not yet `confirmed`)

---

## 5. Frontend Integration Notes
1. Only show the "Find Matches" action once `request.status === 'confirmed'`.
2. Render `data.matches` (`exact` + `compatible_alternative`) as primary recommendations, and render `data.unverifiedAlternatives` in a distinct "Engineering Review Required" section.
3. Display a non-blocking banner with a "Refresh Matches" button calling `POST /matches/refresh` whenever `data.isStale === true`.
4. Always label `distanceKm` as straight-line distance (`distanceType: "straight_line_haversine"`) and show `deliveryEtaStatus: "unavailable"` instead of inventing travel ETAs.
5. Map markers can use `match.supplierLocation.coordinates` (`[longitude, latitude]` — invert to `[lat, lng]` for Leaflet) alongside `supplierName`, `supplierType`, `compatibilityClassification`, and `availableQuantity`.

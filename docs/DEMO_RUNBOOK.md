# Tether Phase 7 — Hackathon Demo Runbook & Startup Guide

> **Synthetic Demonstration Data Notice:** All organizations, users, coordinates, inventory records, and baseline recovery durations in the Phase 7 dataset are **fictional demonstration data** representing Nagpur industrial clusters (Hingna MIDC, Butibori MIDC, MIHAN, Kalmeshwar, Wadi). They do not represent real businesses.

---

## 1. Windows PowerShell Startup Commands

All commands below are designed for **Windows PowerShell 5.1** and respect the OneDrive workspace environment (using `npm start` instead of `node --watch` to prevent unwanted file-watcher restarts).

### 1.1 Install Dependencies

```powershell
npm.cmd install --prefix backend
cd ai-service
uv venv .venv
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
cd ..
```

### 1.2 Start MongoDB (Existing Docker Setup)

```powershell
docker start tether-mongodb
# Or if creating for the first time:
# docker run -d --name tether-mongodb -p 27017:27017 mongo:7
```

### 1.3 Start FastAPI AI Service (Terminal 1)

```powershell
ai-service\.venv\Scripts\uvicorn.exe app.main:app --app-dir ai-service --host 127.0.0.1 --port 8000
```

Verify: `Invoke-RestMethod http://127.0.0.1:8000/health`

### 1.4 Start Express Backend (Terminal 2)

```powershell
npm.cmd start --prefix backend
```

Verify system readiness (MongoDB + FastAPI/Gemini + background workers):

```powershell
Invoke-RestMethod http://127.0.0.1:4000/health/readiness | ConvertTo-Json -Depth 5
```

### 1.5 Seed Isolated Phase 7 Demo Database

Seeds `mongodb://127.0.0.1:27017/tether_phase7_demo` (strictly isolated from the default `tether` dev database; safe & idempotent reset of `isDemo: true` records only):

```powershell
npm.cmd run seed:phase7 --prefix backend
```

### 1.6 Run Repeatable End-to-End Hackathon Demo

```powershell
npm.cmd run demo:phase7 --prefix backend
```

### 1.7 Run Tests & Performance Benchmarks

```powershell
# All backend regression tests (Phases 1–7)
npm.cmd test --prefix backend

# Phase 7 integration & 20 failure/recovery scenarios
npm.cmd run test:integration --prefix backend

# Python FastAPI AI service regression tests
ai-service\.venv\Scripts\python.exe -m pytest -v ai-service/tests

# Controlled local backend performance benchmarks
npm.cmd run benchmark:phase7 --prefix backend
```

---

## 2. Demo Credentials (Isolated Phase 7 Dataset)

Password for all synthetic Phase 7 demo accounts: `DemoPass2026!`

| Role | Organization | Cluster | Email |
| :--- | :--- | :--- | :--- |
| Borrower (Factory A) | Vidarbha Precision CNC Works (Demo) | Hingna MIDC | `factorya@vidarbhacnc.demo.local` |
| Lender (Factory B) | Nagpur Industrial Automation Pvt Ltd (Demo) | Hingna MIDC | `factoryb@nagpurauto.demo.local` |
| New Borrower (0 history) | Kalmeshwar Precision Foundry (Demo) | Kalmeshwar MIDC | `ops@kalmeshwarfoundry.demo.local` |
| Spare-Part Dealer | Central India Bearings & Spares (Demo) | Hingna MIDC | `sales@centralbearings.demo.local` |
| Platform Admin | Platform Admin | — | `admin@tether.demo.local` |

---

## 3. Concise 3-Minute Hackathon Demonstration Script

### 0:00 – 0:30 | The Industrial Breakdown Problem
- **Context:** A CNC machining center (`VMC-850`) at **Vidarbha Precision CNC Works (Demo)** in Hingna MIDC halts due to two seized spindle bearings (`SKF 6205-2RS1`). Conventional distributor procurement takes ~24 hours (synthetic demo baseline) at ₹18,000/hour downtime exposure.
- **Action:** Factory A logs in (`POST /api/auth/login`) and submits an emergency request (`POST /api/emergency-requests`) describing the breakdown in plain language.

### 0:30 – 1:00 | AI Identification, Clarification & Human Confirmation
- **Action:** Trigger `POST /api/emergency-requests/:id/identify`. Tether extracts `Bearing`, `SKF`, `6205-2RS1`, and flags missing specifications (dimensions/seals). If Gemini is unavailable, Tether transparently logs `RULE_BASED` deterministic fallback.
- **Action:** Factory A answers clarification (`POST /api/emergency-requests/:id/clarify`: `25 mm ID, 52 mm OD, 15 mm width, 2RS1 seals`) and explicitly confirms requirements (`POST /api/emergency-requests/:id/confirm`).

### 1:00 – 1:35 | Nearby Discovery, Physical Confirmation & Smart Reservation
- **Action:** Run matching (`POST /api/emergency-requests/:id/matches`) and nearby supplier discovery (`GET /api/emergency-requests/:id/suppliers`).
- **Highlight:** **Nagpur Industrial Automation Pvt Ltd (Demo)** (Factory B, 0.86 km away in Hingna MIDC) ranks #1 as an **Exact Match** with **5 available units** (`Total=5, Reserved=0, Available=5`), alongside a documented `FAG 6205-2RSR` compatible alternative and excluded incompatible/insufficient stock.
- **Action:** Factory A creates a lending reservation (`POST /api/reservations`). Factory B physically verifies rack stock (`POST /api/reservations/:id/confirm-stock`) and accepts (`POST /api/reservations/:id/accept`).
- **Inventory Check:** `Total=5, Reserved=2, Available=3`.

### 1:35 – 2:20 | Replacement-Backed Lending & Production Restoration
- **Action:** Create lending agreement (`POST /api/lending-agreements`). Show **Explainable Borrower Risk** (`LOW`, 3 prior on-time completions) and **Lender Inventory Safety** (`SAFE`, 3 remaining ≥ 2 safety stock).
- **Action:** Both factories accept (`POST /api/lending-agreements/:id/accept`), Factory B dispatches (`POST /api/lending-agreements/:id/dispatch` → `Total=3, Reserved=0, Available=3`), and Factory A confirms physical receipt (`POST /api/lending-agreements/:id/confirm-receipt`).
- **Action:** Factory A explicitly confirms production restoration (`POST /api/emergency-requests/:id/restore-production`) **before** replacement is due — separating machine recovery from replacement settlement.

### 2:20 – 3:00 | Replacement Verification, Inventory Restoration & Measured Impact
- **Action:** Factory A registers its dealer PO (`POST /api/lending-agreements/:id/replacement`), dispatches 2 new `SKF 6205-2RS1` bearings (`POST /api/lending-agreements/:id/replacement-dispatch`), Factory B confirms receipt (`POST /api/lending-agreements/:id/replacement-receipt`), and verifies compatibility (`POST /api/lending-agreements/:id/verify-replacement`).
- **Inventory Check:** `Total=5, Reserved=0, Available=5` — Factory B's stock is 100% restored and borrower reliability updates to 4/4 (100% on-time).
- **Closing Proof:** Retrieve `GET /api/emergency-requests/:id/timeline` (27 chronological audit events) and `GET /api/dashboard/recovery-metrics`, clearly distinguishing **measured operational downtime** (~2.0h) from **estimated gross downtime cost avoided** (~₹3.96 lakh INR against the labelled 24h synthetic demo baseline).

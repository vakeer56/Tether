# Tether

AI-Powered Industrial Spare-Part Discovery and Emergency Recovery Network.

## Architecture Overview

Tether is structured as three independent services:

- `frontend/` — React + Vite + JavaScript + Tailwind CSS + React Router (port `5173`)
- `backend/` — Node.js + Express + JavaScript + Mongoose / MongoDB (port `4000`)
- `ai-service/` — Python + FastAPI + Pydantic (port `8000`)

Communication flow:
- `Frontend → Express REST API → MongoDB`
- `Express Backend → FastAPI AI Service → AI Provider`

## Prerequisites

- Node.js (v20+ recommended) & npm
- Python 3.11+ & `uv` (or `pip`)
- MongoDB running locally on `mongodb://127.0.0.1:27017` (or a configured `MONGODB_URI`)

## Environment Setup

Copy the example environment files for each service if you need custom values:

```bash
cp frontend/.env.example frontend/.env
cp backend/.env.example backend/.env
cp ai-service/.env.example ai-service/.env
```

## Installation

### 1. Frontend
```bash
cd frontend
npm install
```

### 2. Backend
```bash
cd backend
npm install
```

### 3. AI Service
```bash
cd ai-service
uv venv .venv
uv pip install --python .venv/bin/python -r requirements.txt
```

## Seeding Demo Data

Populate Hingna MIDC, Nagpur demo organizations and users (safe to re-run; resets only `isDemo: true` records):

```bash
cd backend
npm run seed
```

### Sample Demo Credentials

All demo accounts use password: `Password123!`

| Role | Email | Organization |
| :--- | :--- | :--- |
| `admin` | `admin@tether.local` | Platform Admin (no org) |
| `org_admin` | `ananya@vidarbhacnc.local` | Vidarbha Precision CNC Works (Factory) |
| `org_admin` | `rohan@nagpurauto.local` | Nagpur Industrial Automation Pvt Ltd (Factory) |
| `org_admin` | `vikram@centralbearings.local` | Central India Bearings & Spares (Dealer) |
| `member` | `meera@hingnadepot.local` | Hingna Logistics & MRO Depot (Warehouse) |

## Running Services Independently

Each service can be started in its own terminal, either directly or via the helper scripts in `scripts/`:

- **Frontend:** `./scripts/dev-frontend.sh` (or `cd frontend && npm run dev`) → `http://localhost:5173`
- **Backend:** `./scripts/dev-backend.sh` (or `cd backend && npm run dev`) → `http://localhost:4000/health`
- **AI Service:** `./scripts/dev-ai.sh` (or `cd ai-service && .venv/bin/uvicorn app.main:app --reload --port 8000`) → `http://localhost:8000/health`

## Backend APIs (Phase 1)

### Health
- `GET /health`

### Authentication (`/api/auth`)
- `POST /api/auth/register` — Register a new user
- `POST /api/auth/login` — Authenticate and receive a JWT
- `GET /api/auth/me` — Get current authenticated user (Bearer token required)

### Organizations (`/api/organizations`)
- `GET /api/organizations` — List organizations (optional `?type=` and `?verificationStatus=`)
- `GET /api/organizations/:id` — Get organization by ID
- `POST /api/organizations` — Create an organization (authenticated; assigns creator as `org_admin`)
- `PATCH /api/organizations/:id` — Update organization profile (`org_admin` of org or `admin`; only `admin` can change `verificationStatus`)

### Inventory (`/api/inventory` — Authenticated & Organization-Scoped)
- `GET /api/inventory` — List own organization's inventory with pagination (`?page=&limit=`), search (`?search=`), and filters (`?category=&manufacturer=&condition=&availability=`)
- `GET /api/inventory/:id` — Get single inventory item (own organization only)
- `POST /api/inventory` — Create inventory item
- `PATCH /api/inventory/:id` — Update inventory item metadata
- `PATCH /api/inventory/:id/stock` — Atomic stock update (`{ quantity }` or `{ delta }`, plus optional `availability`), preventing negative or below-reserved stock
- `DELETE /api/inventory/:id` — Delete inventory item (blocked if `reservedQuantity > 0`)
- `POST /api/inventory/import/preview` — Upload CSV (`multipart/form-data`, field `file`), validate rows, and return preview + `previewId`
- `POST /api/inventory/import/confirm` — Confirm preview (`{ previewId }`) and persist valid rows to inventory

## Running Backend Tests

```bash
cd backend
npm test
```

## Phase 3 — Emergency Breakdown Requests & AI Spare-Part Identification

### AI Service Environment Configuration

Configure `ai-service/.env` (copy from `ai-service/.env.example`):

- `AI_PROVIDER=gemini` (or `disabled` to force deterministic rule-based mode)
- `AI_MODEL=gemini-3.5-flash-lite`
- `AI_PROVIDER_API_KEY=` (optional; if empty or unreachable, Tether automatically falls back to deterministic `RULE_BASED` extraction)
- `AI_REQUEST_TIMEOUT_SECONDS=20`

### Seeding Phase 3 Demo Requests

Ensure base Hingna MIDC organizations/users are seeded (`npm run seed`), then seed 5 isolated Phase 3 demo breakdown requests (`isDemo: true`):

```bash
cd backend
npm run seed:phase3
```

### Phase 3 APIs & Documentation

Full endpoint documentation, schemas, enums, status transitions, and curl/PowerShell examples are available in [docs/PHASE_3_API.md](docs/PHASE_3_API.md), with an importable Postman collection at [docs/Tether_Phase_3.postman_collection.json](docs/Tether_Phase_3.postman_collection.json).

### Running Phase 3 Tests (Backend + Python AI Service)

```bash
# Backend integration & API tests (includes Phase 1 & Phase 3)
cd backend
npm test

# Python FastAPI AI service tests
cd ai-service
.venv/Scripts/python.exe -m pytest -v tests
```

## Phase 4 — Intelligent Spare-Part Matching Engine

### Seeding Phase 4 Matching Scenarios

Ensure Phase 1 (`npm run seed`) and Phase 3 (`npm run seed:phase3`) demo data exist, then run the non-destructive Phase 4 demo seeder:

```bash
cd backend
npm run seed:phase4
```

### Phase 4 Matching APIs

Full matching engine documentation, Stage A compatibility rules, Stage B weighted ranking formula, filters, stale snapshot detection, and frontend integration notes are available in [docs/PHASE_4_API.md](docs/PHASE_4_API.md), with an importable Postman collection at [docs/Tether_Phase_4.postman_collection.json](docs/Tether_Phase_4.postman_collection.json).

- `POST /api/emergency-requests/:id/matches` — Run two-stage compatibility filtering & heuristic ranking for a confirmed emergency request
- `GET /api/emergency-requests/:id/matches` — List paginated, filtered, sorted recommendations + separate `unverifiedAlternatives` + `isStale` indicator
- `GET /api/emergency-requests/:id/matches/:matchId` — Retrieve single match breakdown
- `POST /api/emergency-requests/:id/matches/refresh` — Recompute and increment match snapshot version

## Phase 5 — Supplier Discovery, Physical Stock Confirmation & Smart Reservations

### Reservation Expiration Configuration (`backend/.env`)

- `RESERVATION_PENDING_TIMEOUT_MINUTES=15`
- `RESERVATION_HOLD_MINUTES=30`
- `RESERVATION_CLEANUP_INTERVAL_SECONDS=60`

### Seeding Phase 5 Demo Reservations

Ensure Phase 1, Phase 3, and Phase 4 demo datasets are seeded, then run:

```bash
cd backend
npm run seed:phase5
```

### Phase 5 APIs & Documentation

Full endpoint documentation, lifecycle transitions, atomic standalone MongoDB inventory locking rules, RBAC matrix, and curl/Postman examples are in [docs/PHASE_5_API.md](docs/PHASE_5_API.md) and [docs/Tether_Phase_5.postman_collection.json](docs/Tether_Phase_5.postman_collection.json).

## Phase 6 — Replacement-Backed Industrial Lending & Explainable Borrower Risk Assessment

### Deadline & Overdue Monitoring Configuration (`backend/.env`)

- `LENDING_REMINDER_HOURS=24`
- `LENDING_OVERDUE_CHECK_INTERVAL_SECONDS=60`
- `LENDING_DISPATCH_WINDOW_HOURS=12`

### Seeding Phase 6 Demo Lending Scenarios

Ensure Phase 1–5 demo data exist, then run the idempotent Phase 6 seeder:

```bash
cd backend
npm run seed:phase6
```

### Phase 6 APIs & Documentation

Full endpoint reference, agreement lifecycle, deterministic borrower risk formula, lender inventory safety assessment, replacement compatibility verification, and dispute workflow are in [docs/PHASE_6_API.md](docs/PHASE_6_API.md) and [docs/Tether_Phase_6.postman_collection.json](docs/Tether_Phase_6.postman_collection.json).

## Phase 7 — End-to-End Integration, System Validation & Hackathon Demo Readiness

Phase 7 integrates Phases 1–6 into a validated end-to-end backend with unified request timelines (`GET /api/emergency-requests/:id/timeline`), explicit human production restoration tracking (`POST /api/emergency-requests/:id/restore-production`), measured vs. estimated INR recovery metrics, organization-scoped dashboard APIs (`/api/dashboard/*`), notification APIs (`/api/notifications/*`), sanitized system readiness (`GET /health/readiness`), and an isolated Nagpur industrial cluster demo dataset (`tether_phase7_demo`).

### Phase 7 Commands (Windows PowerShell)

```powershell
# Start Express backend (recommended over watch mode in OneDrive workspaces)
npm.cmd start --prefix backend

# Seed isolated Phase 7 demo dataset (18 fictional Nagpur orgs, 212 inventory items)
npm.cmd run seed:phase7 --prefix backend

# Run the complete 24-step primary hackathon end-to-end demo
npm.cmd run demo:phase7 --prefix backend

# Run Phase 7 integration & 20 failure/recovery scenario tests
npm.cmd run test:integration --prefix backend

# Run all backend regression tests (Phases 1-7)
npm.cmd test --prefix backend

# Run Python FastAPI AI service regression tests
ai-service\.venv\Scripts\python.exe -m pytest -v ai-service/tests

# Run controlled local backend performance benchmarks
npm.cmd run benchmark:phase7 --prefix backend
```

### Phase 7 Documentation & Postman Collection

- [docs/PHASE_7_INTEGRATION.md](docs/PHASE_7_INTEGRATION.md) — Integration audit, fixes, and new APIs
- [docs/DEMO_RUNBOOK.md](docs/DEMO_RUNBOOK.md) — Startup guide & 3-minute hackathon demo script
- [docs/FRONTEND_API_GUIDE.md](docs/FRONTEND_API_GUIDE.md) — Complete REST API integration guide for the future React frontend
- [docs/Tether_Complete_API.postman_collection.json](docs/Tether_Complete_API.postman_collection.json) — Consolidated Postman collection covering Phases 1–7

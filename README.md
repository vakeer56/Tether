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

## Running Services Independently

Each service can be started in its own terminal, either directly or via the helper scripts in `scripts/`:

- **Frontend:** `./scripts/dev-frontend.sh` (or `cd frontend && npm run dev`) → `http://localhost:5173`
- **Backend:** `./scripts/dev-backend.sh` (or `cd backend && npm run dev`) → `http://localhost:4000/health`
- **AI Service:** `./scripts/dev-ai.sh` (or `cd ai-service && .venv/bin/uvicorn app.main:app --reload --port 8000`) → `http://localhost:8000/health`

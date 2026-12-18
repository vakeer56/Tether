#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../ai-service"
.venv/bin/uvicorn app.main:app --reload --host "${AI_SERVICE_HOST:-0.0.0.0}" --port "${AI_SERVICE_PORT:-8000}"

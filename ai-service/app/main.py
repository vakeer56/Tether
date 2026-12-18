from datetime import datetime, timezone
from fastapi import FastAPI
from app.config import get_settings
from app.schemas import (
    ClarifyRequest,
    HealthResponse,
    IdentificationResponse,
    IdentifyRequest,
)
from app.service import clarify_component, identify_component

app = FastAPI(
    title="Tether AI Service",
    description="AI-assisted industrial spare-part identification, structured requirement extraction, and intelligent clarification service.",
    version="0.3.0",
)


@app.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    cfg = get_settings()
    return HealthResponse(
        status="ok",
        service="tether-ai-service",
        provider=cfg.ai_provider,
        model=cfg.ai_model,
        api_key_configured=bool(cfg.ai_provider_api_key),
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@app.post("/identify", response_model=IdentificationResponse)
async def identify_endpoint(payload: IdentifyRequest) -> IdentificationResponse:
    return await identify_component(payload)


@app.post("/clarify", response_model=IdentificationResponse)
async def clarify_endpoint(payload: ClarifyRequest) -> IdentificationResponse:
    return await clarify_component(payload)

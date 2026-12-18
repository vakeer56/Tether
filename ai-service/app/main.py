from datetime import datetime, timezone
from fastapi import FastAPI
from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    service: str
    timestamp: str


app = FastAPI(
    title="Tether AI Service",
    description="AI-assisted spare-part identification and structured requirement extraction service.",
    version="0.1.0",
)


@app.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="tether-ai-service",
        timestamp=datetime.now(timezone.utc).isoformat(),
    )

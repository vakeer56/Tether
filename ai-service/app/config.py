import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH, override=False)


@dataclass(frozen=True)
class Settings:
    host: str
    port: int
    environment: str
    ai_provider: str
    ai_model: str
    ai_provider_api_key: str
    request_timeout_seconds: float
    max_image_bytes: int


def get_settings() -> Settings:
    api_key = (
        os.getenv("AI_PROVIDER_API_KEY", "").strip()
        or os.getenv("GEMINI_API_KEY", "").strip()
    )
    return Settings(
        host=os.getenv("AI_SERVICE_HOST", "0.0.0.0"),
        port=int(os.getenv("AI_SERVICE_PORT", "8000")),
        environment=os.getenv("ENVIRONMENT", "development"),
        ai_provider=os.getenv("AI_PROVIDER", "gemini").strip().lower(),
        ai_model=os.getenv("AI_MODEL", "gemini-3.5-flash-lite").strip(),
        ai_provider_api_key=api_key,
        request_timeout_seconds=float(os.getenv("AI_REQUEST_TIMEOUT_SECONDS", "20")),
        max_image_bytes=int(os.getenv("AI_MAX_IMAGE_BYTES", str(5 * 1024 * 1024))),
    )


settings = get_settings()

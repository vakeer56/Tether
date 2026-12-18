import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    host: str = os.getenv("AI_SERVICE_HOST", "0.0.0.0")
    port: int = int(os.getenv("AI_SERVICE_PORT", "8000"))
    environment: str = os.getenv("ENVIRONMENT", "development")


settings = Settings()

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Platform database. SQLite for local dev; use postgresql+psycopg://... in production.
    platform_database_url: str = "sqlite:///./nexora_platform.db"

    # Security
    jwt_secret: str = "dev-only-secret-change-me-in-production-0000"
    jwt_expiry_minutes: int = 60 * 24
    fernet_key: str = ""  # generate: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

    # Gemini. Model names change often: check the current list in Google AI Studio.
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_live_model: str = "gemini-live-2.5-flash-preview"
    gemini_voice: str = "Puck"

    # Twilio
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    public_base_url: str = "http://localhost:8000"  # must be public HTTPS for Twilio

    # Behaviour
    cors_origins: str = "http://localhost:3000"
    query_timeout_seconds: int = 3
    drift_check_interval_seconds: int = 900
    # Allows connecting to unauthenticated local databases (no read-only user). Never enable in production.
    allow_unsafe_demo: bool = False

    @property
    def gemini_enabled(self) -> bool:
        return bool(self.gemini_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()

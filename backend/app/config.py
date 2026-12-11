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

    # LLM Backend: vertex (primary billed project) or gemini (API key)
    llm_backend: str = "gemini"
    vertex_project: str = ""
    vertex_location: str = "global"
    google_application_credentials: str = ""
    vertex_api_key: str = ""

    # Gemini. Model names change often: check the current list in Google AI Studio.
    gemini_api_key: str = ""
    gemini_api_keys: str = ""  # comma-separated fallback keys rotated on quota/error
    gemini_model: str = "gemini-2.5-flash"
    gemini_live_model: str = "gemini-live-2.5-flash-preview"
    gemini_voice: str = "Puck"
    llm_min_interval_s: float = 0.0

    # Pricing (USD per 1M tokens) and default per-tenant credit limit
    price_input_per_m: float = 1.50
    price_output_per_m: float = 9.00
    default_tenant_credit_limit_usd: float = 10.00

    # Twilio
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_from_number: str = ""
    twilio_default_to_number: str = ""
    public_base_url: str = "http://localhost:8000"  # must be public HTTPS for Twilio

    # Google OAuth: lets the agent write its log to a Sheet in the owner's Drive (scope drive.file only)
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = ""  # default: {public_base_url}/google/oauth/callback
    frontend_base_url: str = "http://localhost:3000"

    # Behaviour
    cors_origins: str = "http://localhost:3000"
    query_timeout_seconds: int = 3
    drift_check_interval_seconds: int = 900
    # Allows connecting to unauthenticated local databases (no read-only user). Never enable in production.
    allow_unsafe_demo: bool = False

    @property
    def gemini_enabled(self) -> bool:
        if self.llm_backend == "vertex" and (self.vertex_project or self.vertex_api_key):
            return True
        return bool(self.gemini_api_key or self.gemini_api_keys)

    @property
    def google_oauth_enabled(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

    @property
    def google_redirect(self) -> str:
        return self.google_redirect_uri or f"{self.public_base_url.rstrip('/')}/google/oauth/callback"

    @property
    def fallback_api_keys(self) -> list[str]:
        keys: list[str] = []
        for raw in [self.gemini_api_key, *self.gemini_api_keys.split(",")]:
            k = raw.strip()
            if k and k not in keys:
                keys.append(k)
        return keys


@lru_cache
def get_settings() -> Settings:
    return Settings()

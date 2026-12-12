from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # "production" turns on the startup safety checks in production_problems()
    app_env: str = "development"

    # Platform database. SQLite for local dev; use postgresql+psycopg://... in production.
    platform_database_url: str = "sqlite:///./nexora_platform.db"

    # Security
    jwt_secret: str = "dev-only-secret-change-me-in-production-0000"
    jwt_expiry_minutes: int = 8 * 60  # local-account sessions; Supabase sessions refresh themselves
    enable_docs: bool = True  # /docs and /openapi.json; forced off when APP_ENV=production unless set true explicitly
    # Supabase Auth (optional). When SUPABASE_URL is set, the API also accepts Supabase access tokens.
    # New projects sign with asymmetric keys (verified via JWKS); legacy projects use SUPABASE_JWT_SECRET (HS256).
    supabase_url: str = ""
    supabase_jwt_secret: str = ""
    # Local email/password accounts (/auth/register, /auth/login). Default: on only when Supabase is NOT configured,
    # so the hosted service can't be used to create unverified accounts. Set true explicitly for local demos.
    local_auth_enabled: bool | None = None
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
    gemini_live_model: str = "gemini-live-2.5-flash"  # verified on Vertex AI (Live API)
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

    # Numbers /twilio/test-call may ring (comma-separated E.164). Empty = only TWILIO_DEFAULT_TO_NUMBER.
    test_call_allowed_numbers: str = ""
    # Base64/JSON of a Google service-account key, for hosts without files (Render). Written to a temp file at startup.
    google_application_credentials_json: str = ""

    rate_limit_enabled: bool = True

    # Behaviour
    cors_origins: str = "http://localhost:3000"
    # Optional regex for extra allowed origins, e.g. every Vercel URL of ONE project:
    # ^https://nexora-[a-z0-9-]+-<your-vercel-team>\.vercel\.app$
    cors_origin_regex: str = ""
    query_timeout_seconds: int = 3
    drift_check_interval_seconds: int = 900
    # Allows connecting to unauthenticated local databases (no read-only user). Never enable in production.
    allow_unsafe_demo: bool = False

    def production_problems(self) -> list[str]:
        """Settings that must never reach a public deployment."""
        out = []
        if len(self.jwt_secret) < 32 or any(w in self.jwt_secret.lower() for w in ("dev-only", "replace", "change-me", "secret")):
            out.append("JWT_SECRET must be a random string of 32+ characters")
        if not self.fernet_key:
            out.append("FERNET_KEY must be set (connection strings are encrypted with it)")
        if self.allow_unsafe_demo:
            out.append("ALLOW_UNSAFE_DEMO must be false")
        if self.platform_database_url.startswith("sqlite"):
            out.append("PLATFORM_DATABASE_URL should be Postgres (e.g. Supabase) in production")
        if "*" in self.cors_origins or "localhost" in self.cors_origins:
            out.append("CORS_ORIGINS must list only your real frontend URL(s)")
        if not self.public_base_url.startswith("https://"):
            out.append("PUBLIC_BASE_URL must be the public https:// URL of this API")
        if self.supabase_enabled and self.local_auth_enabled:
            out.append("LOCAL_AUTH_ENABLED must be off when Supabase handles accounts (unverified sign-ups)")
        return out

    @property
    def local_auth(self) -> bool:
        return self.local_auth_enabled if self.local_auth_enabled is not None else not self.supabase_enabled

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def allowed_test_numbers(self) -> set[str]:
        nums = {n.strip() for n in self.test_call_allowed_numbers.split(",") if n.strip()}
        return nums or ({self.twilio_default_to_number} if self.twilio_default_to_number else set())

    @property
    def supabase_enabled(self) -> bool:
        return bool(self.supabase_url or self.supabase_jwt_secret)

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

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All secrets and URLs come from the environment (.env at repo root or backend/)."""

    model_config = SettingsConfigDict(env_file=(".env", "../.env"), env_file_encoding="utf-8", extra="ignore")

    database_url: str
    # Pytest only. Must name a database other than DATABASE_URL's, so tests never write into demo data.
    test_database_url: str | None = None
    jwt_secret: str
    jwt_expiry_minutes: int = 60 * 12
    cookie_secure: bool = False  # set true behind HTTPS
    cors_origins: str = "http://localhost:3000"

    llm_provider: str | None = None
    llm_api_key: str | None = None
    llm_model: str | None = None
    llm_timeout_seconds: float = 120.0

    upload_dir: str = "uploads"  # relative to backend/; gitignored
    max_upload_mb: int = 15

    osrm_url: str
    jitsi_domain: str

    # Assumptions — shown in the UI labelled "Assumption".
    freight_rate_per_tonne_km: float
    platform_fee_percent: float


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]

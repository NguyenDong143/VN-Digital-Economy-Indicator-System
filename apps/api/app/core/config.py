import json
from pathlib import Path
from typing import Annotated, Any
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]
DEFAULT_INSECURE_JWT_SECRETS = {
    "vn-kts-dev-secret-change-in-production-2026",
    "change-me-in-production-secret",
}


class Settings(BaseSettings):
    APP_NAME: str = "VN-Digital-Output System (VN-KTS)"
    API_V1_PREFIX: str = "/api/v1"
    ENVIRONMENT: str = "development"
    AUTO_CREATE_TABLES: bool = True
    DATABASE_URL: str = f"sqlite+aiosqlite:///{(BASE_DIR / 'vn_kts.db').as_posix()}"
    JWT_SECRET_KEY: str = "vn-kts-dev-secret-change-in-production-2026"
    JWT_ALGORITHM: str = "HS256"
    JWT_ISSUER: str = "vn-kts-api"
    JWT_AUDIENCE: str = "vn-kts-web"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 120
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    AUTH_REFRESH_COOKIE_NAME: str = "vn_kts_refresh"
    AUTH_COOKIE_SAMESITE: str = "lax"
    AUTH_RATE_LIMIT_ENABLED: bool = True
    AUTH_RATE_LIMIT_WINDOW_SECONDS: int = 60
    AUTH_LOGIN_RATE_LIMIT: int = 10
    AUTH_REGISTER_RATE_LIMIT: int = 5
    AUTH_REFRESH_RATE_LIMIT: int = 30
    AUTH_CHANGE_PASSWORD_RATE_LIMIT: int = 5
    TRUSTED_PROXY_HOPS: int = 1
    BCRYPT_ROUNDS: int = 12
    DB_SSL_MODE: str = ""
    FORECAST_START_YEAR: int = 2026
    FORECAST_START_QUARTER: int = 4
    CORS_ORIGINS: Annotated[list[str], NoDecode] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, value: Any) -> Any:
        if not isinstance(value, str):
            return value
        url = value.strip()
        if url.startswith("postgres://"):
            return "postgresql+asyncpg://" + url[len("postgres://"):]
        if url.startswith("postgresql://"):
            return "postgresql+asyncpg://" + url[len("postgresql://"):]
        return url

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: Any) -> Any:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                return json.loads(stripped)
            return [item.strip().rstrip("/") for item in stripped.split(",") if item.strip()]
        return value

    @model_validator(mode="after")
    def validate_production_secret(self) -> "Settings":
        if self.ENVIRONMENT.strip().lower() == "production":
            secret = (self.JWT_SECRET_KEY or "").strip()
            if not secret or secret in DEFAULT_INSECURE_JWT_SECRETS:
                raise ValueError("JWT_SECRET_KEY phải được cấu hình bảo mật khi ENVIRONMENT=production.")
            if len(secret) < 32:
                raise ValueError("JWT_SECRET_KEY phải có độ dài tối thiểu 32 ký tự khi ENVIRONMENT=production.")
        return self


settings = Settings()

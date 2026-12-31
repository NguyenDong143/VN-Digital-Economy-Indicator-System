from collections.abc import AsyncGenerator
import ssl
from typing import Any
from urllib.parse import parse_qs, urlsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings

EXTERNAL_POSTGRES_HOST_SUFFIXES = (
    ".render.com",
    ".neon.tech",
    ".supabase.co",
    ".amazonaws.com",
    ".azure.com",
    ".rlwy.net",
    ".elephantsql.com",
    ".timescale.com",
)


def build_connect_args(database_url: str, db_ssl_mode: str = "") -> dict[str, Any]:
    """Build SQLAlchemy async connect_args with safe PostgreSQL TLS/SSL defaults."""
    url_lower = (database_url or "").strip().lower()
    if url_lower.startswith("sqlite"):
        return {"check_same_thread": False}

    if not url_lower.startswith("postgresql"):
        return {}

    parsed = urlsplit(database_url)
    query_keys = {k.lower() for k in parse_qs(parsed.query).keys()}
    if "ssl" in query_keys or "sslmode" in query_keys:
        return {}

    mode = (db_ssl_mode or "").strip().lower()
    if mode == "require":
        return {"ssl": ssl.create_default_context()}
    if mode == "disable":
        return {"ssl": False}
    if mode == "prefer":
        return {"ssl": "prefer"}

    hostname = (parsed.hostname or "").lower()
    if any(hostname.endswith(suffix) for suffix in EXTERNAL_POSTGRES_HOST_SUFFIXES):
        return {"ssl": ssl.create_default_context()}

    return {}


connect_args = build_connect_args(settings.DATABASE_URL, settings.DB_SSL_MODE)
engine = create_async_engine(
    settings.DATABASE_URL,
    echo=False,
    future=True,
    pool_pre_ping=True,
    connect_args=connect_args,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session

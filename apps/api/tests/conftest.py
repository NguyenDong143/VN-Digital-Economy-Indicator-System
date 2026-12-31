from collections.abc import AsyncGenerator
from pathlib import Path
import sys

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

API_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[3]
KTS_CORE_SRC = REPO_ROOT / "packages" / "kts-core" / "src"
for p in (str(API_DIR), str(KTS_CORE_SRC)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.core.rate_limit import reset_rate_limiter
from app.db.models import Base
from app.db.session import get_db
from app.main import app
from scripts.seed_from_excel import seed_database


@pytest.fixture
async def seeded_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AsyncGenerator[AsyncClient, None]:
    reset_rate_limiter()
    db_file = tmp_path / "test_vn_kts.db"
    test_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    test_engine = create_async_engine(test_url, connect_args={"check_same_thread": False})
    TestSession = async_sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False)

    import scripts.seed_from_excel as seed_mod
    monkeypatch.setattr(seed_mod, "engine", test_engine)
    monkeypatch.setattr(seed_mod, "AsyncSessionLocal", TestSession)

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    excel_path = REPO_ROOT / "data" / "raw" / "2012.KTS Vietnam.xlsx"
    await seed_database(excel_path)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with TestSession() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
    app.dependency_overrides.clear()
    reset_rate_limiter()
    await test_engine.dispose()

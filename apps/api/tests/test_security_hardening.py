import os
from pathlib import Path
import sqlite3
import subprocess
import sys

from httpx import AsyncClient
import pytest

from app.core.config import settings
from app.core.rate_limit import reset_rate_limiter
from scripts.seed_from_excel import resolve_seed_password

API_DIR = Path(__file__).resolve().parents[1]


async def test_auth_login_rate_limiting_returns_429_and_resets(seeded_client: AsyncClient) -> None:
    reset_rate_limiter()
    headers = {"X-Forwarded-For": "203.0.113.10, 10.0.0.1"}

    for _ in range(settings.AUTH_LOGIN_RATE_LIMIT):
        resp = await seeded_client.post(
            "/api/v1/auth/login",
            json={"email": "vietnam@thongke.vn", "password": "wrong-password"},
            headers=headers,
        )
        assert resp.status_code == 401

    blocked = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "wrong-password"},
        headers=headers,
    )
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers
    assert int(blocked.headers["Retry-After"]) >= 1

    # Different client IP is not blocked by the first IP's bucket
    other_ip = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
        headers={"X-Forwarded-For": "198.51.100.77"},
    )
    assert other_ip.status_code == 200

    # After resetting limiter, original IP can log in again
    reset_rate_limiter()
    after_reset = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
        headers=headers,
    )
    assert after_reset.status_code == 200


async def test_logout_revokes_access_and_refresh_tokens(seeded_client: AsyncClient) -> None:
    login_resp = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    assert login_resp.status_code == 200
    tokens = login_resp.json()
    access_headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    # Valid before logout
    me_before = await seeded_client.get("/api/v1/auth/me", headers=access_headers)
    assert me_before.status_code == 200

    # Logout increments token_version
    logout_resp = await seeded_client.post("/api/v1/auth/logout", headers=access_headers)
    assert logout_resp.status_code == 200

    # Both access and refresh tokens are immediately revoked
    me_after = await seeded_client.get("/api/v1/auth/me", headers=access_headers)
    assert me_after.status_code == 401

    refresh_after = await seeded_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert refresh_after.status_code == 401


async def test_change_password_revokes_old_tokens_and_issues_fresh_tokens(seeded_client: AsyncClient) -> None:
    login_resp = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    assert login_resp.status_code == 200
    old_tokens = login_resp.json()
    old_headers = {"Authorization": f"Bearer {old_tokens['access_token']}"}

    change_resp = await seeded_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "Vietnam@123", "new_password": "StrongNewPassword@2026"},
        headers=old_headers,
    )
    assert change_resp.status_code == 200
    body = change_resp.json()
    assert body["access_token"]
    assert body["refresh_token"]

    # Old access & refresh tokens are revoked immediately
    assert (await seeded_client.get("/api/v1/auth/me", headers=old_headers)).status_code == 401
    assert (
        await seeded_client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": old_tokens["refresh_token"]},
        )
    ).status_code == 401

    # Newly issued tokens work immediately
    new_headers = {"Authorization": f"Bearer {body['access_token']}"}
    assert (await seeded_client.get("/api/v1/auth/me", headers=new_headers)).status_code == 200
    new_refresh = await seeded_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": body["refresh_token"]},
    )
    assert new_refresh.status_code == 200


async def test_admin_update_revokes_target_user_tokens(seeded_client: AsyncClient) -> None:
    admin_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "Admin@123"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    user_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    user_id = user_login.json()["user"]["id"]
    user_headers = {"Authorization": f"Bearer {user_login.json()['access_token']}"}
    user_refresh = user_login.json()["refresh_token"]

    # Changing province revokes old tokens
    prov_upd = await seeded_client.patch(
        f"/api/v1/admin/users/{user_id}",
        json={"province_code": "HCM"},
        headers=admin_headers,
    )
    assert prov_upd.status_code == 200
    assert (await seeded_client.get("/api/v1/auth/me", headers=user_headers)).status_code == 401
    assert (
        await seeded_client.post("/api/v1/auth/refresh", json={"refresh_token": user_refresh})
    ).status_code == 401

    # Re-login, then changing role revokes old tokens
    user_login_2 = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    headers_2 = {"Authorization": f"Bearer {user_login_2.json()['access_token']}"}
    role_upd = await seeded_client.patch(
        f"/api/v1/admin/users/{user_id}",
        json={"role": "LAB_ADMIN"},
        headers=admin_headers,
    )
    assert role_upd.status_code == 200
    assert (await seeded_client.get("/api/v1/auth/me", headers=headers_2)).status_code == 401

    # Re-login, then deactivating account revokes old tokens
    user_login_3 = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    headers_3 = {"Authorization": f"Bearer {user_login_3.json()['access_token']}"}
    lock_upd = await seeded_client.patch(
        f"/api/v1/admin/users/{user_id}",
        json={"is_active": False},
        headers=admin_headers,
    )
    assert lock_upd.status_code == 200
    assert (await seeded_client.get("/api/v1/auth/me", headers=headers_3)).status_code == 401


def test_production_seed_password_guard(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")

    for bad_value in ("", "   ", "Admin@123", "Vietnam@123", "short1"):
        monkeypatch.setenv("SEED_ADMIN_PASSWORD", bad_value)
        with pytest.raises((RuntimeError, ValueError)):
            resolve_seed_password("SEED_ADMIN_PASSWORD", "Admin@123")

    monkeypatch.delenv("SEED_ADMIN_PASSWORD", raising=False)
    with pytest.raises((RuntimeError, ValueError)):
        resolve_seed_password("SEED_ADMIN_PASSWORD", "Admin@123")

    monkeypatch.setenv("SEED_ADMIN_PASSWORD", "SuperStrongProd!2026")
    assert resolve_seed_password("SEED_ADMIN_PASSWORD", "Admin@123") == "SuperStrongProd!2026"


async def test_seed_if_empty_production_skips_when_populated_and_blocks_when_empty(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
    import scripts.seed_from_excel as seed_mod
    from app.db.models import Base

    db_file = tmp_path / "seed_if_empty_prod.db"
    test_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"
    test_engine = create_async_engine(test_url, connect_args={"check_same_thread": False})
    TestSession = async_sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False)

    monkeypatch.setattr(seed_mod, "engine", test_engine)
    monkeypatch.setattr(seed_mod, "AsyncSessionLocal", TestSession)
    excel_path = API_DIR.parents[1] / "data" / "raw" / "2012.KTS Vietnam.xlsx"

    try:
        async with test_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        # 1. Empty DB in production without SEED_*_PASSWORD MUST hard-fail
        monkeypatch.setenv("ENVIRONMENT", "production")
        monkeypatch.delenv("SEED_ADMIN_PASSWORD", raising=False)
        monkeypatch.delenv("SEED_USER_PASSWORD", raising=False)
        with pytest.raises((RuntimeError, ValueError)):
            await seed_mod.seed_database(excel_path, if_empty=True)

        # 2. Seed initially using strong production passwords
        monkeypatch.setenv("SEED_ADMIN_PASSWORD", "ProdAdminStrong!2026")
        monkeypatch.setenv("SEED_USER_PASSWORD", "ProdUserStrong!2026")
        seeded_first = await seed_mod.seed_database(excel_path, if_empty=True)
        assert seeded_first is True

        # 3. Already-populated DB in production without SEED_*_PASSWORD MUST skip cleanly
        monkeypatch.delenv("SEED_ADMIN_PASSWORD", raising=False)
        monkeypatch.delenv("SEED_USER_PASSWORD", raising=False)
        seeded_second = await seed_mod.seed_database(excel_path, if_empty=True)
        assert seeded_second is False
    finally:
        await test_engine.dispose()


async def test_security_headers_and_cors_preflight(
    seeded_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # /health headers in dev
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    health = await seeded_client.get("/health")
    assert health.status_code == 200
    assert health.headers.get("x-content-type-options") == "nosniff"
    assert health.headers.get("x-frame-options") == "DENY"
    assert health.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert health.headers.get("permissions-policy") == "camera=(), microphone=(), geolocation=()"
    assert health.headers.get("content-security-policy") == "default-src 'none'; frame-ancestors 'none'"
    assert "strict-transport-security" not in health.headers

    # /api/v1/auth/* includes Cache-Control: no-store
    auth_resp = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "wrong"},
    )
    assert auth_resp.headers.get("cache-control") == "no-store"
    assert auth_resp.headers.get("x-content-type-options") == "nosniff"
    assert auth_resp.headers.get("x-frame-options") == "DENY"

    # HSTS enabled in production
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    prod_health = await seeded_client.get("/health")
    assert prod_health.headers.get("strict-transport-security") == "max-age=31536000; includeSubDomains"

    # CORS preflight only allows tightened methods and headers
    origin = settings.CORS_ORIGINS[0]
    preflight_ok = await seeded_client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
    )
    assert preflight_ok.status_code == 200
    allowed_methods = {m.strip() for m in preflight_ok.headers.get("access-control-allow-methods", "").split(",")}
    assert "*" not in allowed_methods
    assert {"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}.issubset(allowed_methods)
    allowed_headers = {
        h.strip().lower() for h in preflight_ok.headers.get("access-control-allow-headers", "").split(",")
    }
    assert "*" not in allowed_headers
    assert {"authorization", "content-type", "accept", "origin", "x-requested-with"}.issubset(allowed_headers)

    preflight_bad_header = await seeded_client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "X-Disallowed-Header",
        },
    )
    assert preflight_bad_header.status_code == 400


def test_alembic_upgrade_head_adds_token_version_column(tmp_path: Path) -> None:
    db_file = tmp_path / "alembic_check.db"
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_file.as_posix()}"
    env["ENVIRONMENT"] = "development"

    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=str(API_DIR),
        env=env,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, f"alembic failed:\n{result.stdout}\n{result.stderr}"

    conn = sqlite3.connect(str(db_file))
    try:
        cols = {row[1]: row for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        assert "token_version" in cols
        # PRAGMA table_info: (cid, name, type, notnull, dflt_value, pk)
        assert cols["token_version"][3] == 1  # NOT NULL
        assert str(cols["token_version"][4]).strip("'\"") == "1"
    finally:
        conn.close()

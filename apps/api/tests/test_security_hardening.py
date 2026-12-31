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


# ---------------------------------------------------------------------------
# Phase 1 ISO 27001 / 25010 Security Hardening Tests
# ---------------------------------------------------------------------------


async def test_seed_if_empty_never_deletes_legacy_data_and_blocks_force_reset_in_prod(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from decimal import Decimal
    from sqlalchemy import select
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
    import scripts.seed_from_excel as seed_mod
    from app.db.models import Base, EntryType, MacroInput, PeriodType, Province, Sector, User

    db_file = tmp_path / "seed_no_delete.db"
    test_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"
    test_engine = create_async_engine(test_url, connect_args={"check_same_thread": False})
    TestSession = async_sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False)

    monkeypatch.setattr(seed_mod, "engine", test_engine)
    monkeypatch.setattr(seed_mod, "AsyncSessionLocal", TestSession)
    excel_path = API_DIR.parents[1] / "data" / "raw" / "2012.KTS Vietnam.xlsx"

    try:
        async with test_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        monkeypatch.setenv("ENVIRONMENT", "development")
        await seed_mod.seed_database(excel_path, if_empty=True)

        # Simulate legacy 0210.KTS GO value on VN N1 Q2/2026 + a custom user record
        async with TestSession() as session:
            vn = (await session.execute(select(Province).where(Province.code == "VN"))).scalar_one()
            n1 = (await session.execute(select(Sector).where(Sector.code == "N1"))).scalar_one()
            row = (
                await session.execute(
                    select(MacroInput).where(
                        MacroInput.province_id == vn.id,
                        MacroInput.sector_id == n1.id,
                        MacroInput.entry_type == EntryType.SECTOR,
                        MacroInput.period_type == PeriodType.QUARTER,
                        MacroInput.year == 2026,
                        MacroInput.quarter == 2,
                    )
                )
            ).scalar_one()
            row.go_value = Decimal("1379694043.0249")
            session.add(
                User(
                    email="keepme@example.com",
                    hashed_password="hashed-value",
                    full_name="Keep Me",
                    is_active=True,
                )
            )
            await session.commit()

        # Re-running with if_empty=True MUST NOT wipe or overwrite legacy data
        seeded_again = await seed_mod.seed_database(excel_path, if_empty=True)
        assert seeded_again is False

        async with TestSession() as session:
            kept_user = (
                await session.execute(select(User).where(User.email == "keepme@example.com"))
            ).scalar_one_or_none()
            assert kept_user is not None

            vn = (await session.execute(select(Province).where(Province.code == "VN"))).scalar_one()
            n1 = (await session.execute(select(Sector).where(Sector.code == "N1"))).scalar_one()
            row_after = (
                await session.execute(
                    select(MacroInput).where(
                        MacroInput.province_id == vn.id,
                        MacroInput.sector_id == n1.id,
                        MacroInput.entry_type == EntryType.SECTOR,
                        MacroInput.period_type == PeriodType.QUARTER,
                        MacroInput.year == 2026,
                        MacroInput.quarter == 2,
                    )
                )
            ).scalar_one()
            assert abs(Decimal(row_after.go_value) - Decimal("1379694043.0249")) < Decimal("0.001")

        # force_reset=True in production MUST hard-fail with RuntimeError
        monkeypatch.setenv("ENVIRONMENT", "production")
        with pytest.raises(RuntimeError):
            await seed_mod.seed_database(excel_path, force_reset=True)
    finally:
        await test_engine.dispose()


async def test_excel_upload_security_checks_and_sanitized_errors(
    seeded_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from io import BytesIO
    import zipfile
    import pandas as pd
    import app.services.excel_io as excel_io

    login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    url = "/api/v1/inputs/VN/import?period_type=QUARTER&year=2026&quarter=2&commit=false"
    xlsx_mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    # 1. Disallowed extension -> 400
    bad_ext = await seeded_client.post(
        url,
        headers=headers,
        files={"file": ("data.xls", b"PK\x03\x04dummy", xlsx_mime)},
    )
    assert bad_ext.status_code == 400

    # 2. File > 5 MB -> 413
    oversized = b"PK\x03\x04" + b"0" * (5 * 1024 * 1024 + 1)
    too_big = await seeded_client.post(
        url,
        headers=headers,
        files={"file": ("big.xlsx", oversized, xlsx_mime)},
    )
    assert too_big.status_code == 413

    # 3. Invalid magic bytes -> 400
    bad_magic = await seeded_client.post(
        url,
        headers=headers,
        files={"file": ("fake.xlsx", b"NOT_A_ZIP_FILE_CONTENT", xlsx_mime)},
    )
    assert bad_magic.status_code == 400

    # 4. Zip-bomb (> 25 MB uncompressed) -> 400
    bomb_buf = BytesIO()
    with zipfile.ZipFile(bomb_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("xl/worksheets/sheet1.xml", b"A" * (26 * 1024 * 1024))
    bomb_bytes = bomb_buf.getvalue()
    assert len(bomb_bytes) < 5 * 1024 * 1024
    bomb_resp = await seeded_client.post(
        url,
        headers=headers,
        files={"file": ("bomb.xlsx", bomb_bytes, xlsx_mime)},
    )
    assert bomb_resp.status_code == 400

    # 5. XXE payload (<!ENTITY) -> 400
    xxe_buf = BytesIO()
    with zipfile.ZipFile(xxe_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "xl/workbook.xml",
            b'<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><workbook/>',
        )
    xxe_resp = await seeded_client.post(
        url,
        headers=headers,
        files={"file": ("xxe.xlsx", xxe_buf.getvalue(), xlsx_mime)},
    )
    assert xxe_resp.status_code == 400

    # 6. Internal parse exception must NOT leak raw error string
    def _boom(*args, **kwargs):
        raise ValueError("SECRET_INTERNAL_TRACE_12345")

    monkeypatch.setattr(pd, "read_excel", _boom)
    _, _, _, errors, _ = excel_io.parse_input_excel(b"PK\x03\x04dummy", [{"code": "N1", "name": "N1"}])
    assert errors
    assert "SECRET_INTERNAL_TRACE_12345" not in " ".join(errors)
    assert "Không thể đọc tệp Excel" in errors[0]


async def test_xff_spoofing_cannot_bypass_rate_limit(
    seeded_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from starlette.requests import Request
    from app.core.rate_limit import get_client_ip

    monkeypatch.setattr(settings, "TRUSTED_PROXY_HOPS", 1)
    reset_rate_limiter()

    for i in range(settings.AUTH_LOGIN_RATE_LIMIT):
        spoofed_xff = f"1.1.1.{i + 1}, 203.0.113.5"
        resp = await seeded_client.post(
            "/api/v1/auth/login",
            json={"email": "vietnam@thongke.vn", "password": "wrong-password"},
            headers={"X-Forwarded-For": spoofed_xff},
        )
        assert resp.status_code == 401

    # Different spoofed left-most IP, SAME real client IP appended by trusted proxy -> 429
    blocked = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "wrong-password"},
        headers={"X-Forwarded-For": "2.2.2.2, 203.0.113.5"},
    )
    assert blocked.status_code == 429

    # Direct mode (TRUSTED_PROXY_HOPS=0) ignores X-Forwarded-For completely
    monkeypatch.setattr(settings, "TRUSTED_PROXY_HOPS", 0)
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": [(b"x-forwarded-for", b"1.2.3.4, 5.6.7.8")],
        "client": ("10.20.30.40", 12345),
    }
    assert get_client_ip(Request(scope)) == "10.20.30.40"


async def test_production_hides_docs_and_global_exception_handler_masks_errors() -> None:
    from httpx import ASGITransport
    from app.main import create_app

    prod_app = create_app(environment="production")

    @prod_app.get("/_test_boom")
    async def _test_boom() -> None:
        raise RuntimeError("DB_PASSWORD=supersecret_leak")

    transport = ASGITransport(app=prod_app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        for doc_path in ("/docs", "/redoc", "/openapi.json"):
            resp = await client.get(doc_path)
            assert resp.status_code == 404, f"{doc_path} should be 404 in production"

        err_resp = await client.get("/_test_boom")
        assert err_resp.status_code == 500
        assert err_resp.json() == {"detail": "Đã xảy ra lỗi hệ thống nội bộ. Vui lòng thử lại sau."}
        assert "supersecret_leak" not in err_resp.text
        assert "Traceback" not in err_resp.text


async def test_password_policy_bcrypt_rounds_and_jwt_secret_min_length(
    seeded_client: AsyncClient,
) -> None:
    from app.core.config import Settings
    from app.core.security import hash_password, verify_password

    # 1. bcrypt uses rounds=12 ($2b$12$)
    hashed = hash_password("Strong@Pass2026!")
    assert hashed.startswith("$2b$12$")
    assert verify_password("Strong@Pass2026!", hashed) is True

    # 2. JWT_SECRET_KEY < 32 chars rejected in production
    with pytest.raises(ValueError):
        Settings(ENVIRONMENT="production", JWT_SECRET_KEY="short-secret-key-under-32")

    ok_settings = Settings(ENVIRONMENT="production", JWT_SECRET_KEY="a" * 32)
    assert len(ok_settings.JWT_SECRET_KEY) == 32

    # 3. Legacy account with short password (< 12 chars) can still log in
    legacy_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "Admin@123"},
    )
    assert legacy_login.status_code == 200

    # 4. Register rejects weak passwords
    for weak_pw in (
        "Short@1",              # < 12 chars
        "alllowercase@2026",    # missing uppercase
        "ALLUPPERCASE@2026",    # missing lowercase
        "NoDigitsHere@Abcd",    # missing digit
        "NoSpecialChars2026",   # missing special char
    ):
        resp = await seeded_client.post(
            "/api/v1/auth/register",
            json={"full_name": "Test User", "email": "weak@example.com", "password": weak_pw},
        )
        assert resp.status_code == 422, f"Should reject weak password: {weak_pw}"

    # 5. Change password rejects weak password
    headers = {"Authorization": f"Bearer {legacy_login.json()['access_token']}"}
    weak_chg = await seeded_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "Admin@123", "new_password": "weakpassword1"},
        headers=headers,
    )
    assert weak_chg.status_code == 422

    # 6. Register accepts strong password
    reset_rate_limiter()
    strong_reg = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Strong User",
            "email": "strong@example.com",
            "password": "Strong@User2026!",
        },
    )
    assert strong_reg.status_code == 201


def test_postgres_ssl_connect_args() -> None:
    import ssl
    from app.db.session import build_connect_args

    # Explicit DB_SSL_MODE=require enables SSLContext for asyncpg
    req_args = build_connect_args("postgresql+asyncpg://user:pass@dpg-internal-a/vn_kts", "require")
    assert isinstance(req_args.get("ssl"), ssl.SSLContext)

    # External managed Postgres auto-enables SSL when DB_SSL_MODE is empty
    ext_args = build_connect_args(
        "postgresql+asyncpg://user:pass@dpg-abc.singapore-postgres.render.com/vn_kts",
        "",
    )
    assert isinstance(ext_args.get("ssl"), ssl.SSLContext)

    # Internal Render Postgres URL does not break when DB_SSL_MODE is empty
    internal_args = build_connect_args("postgresql+asyncpg://user:pass@dpg-abc-a/vn_kts", "")
    assert internal_args == {}

    # Respects existing ssl/sslmode query parameter in URL
    url_param_args = build_connect_args(
        "postgresql+asyncpg://user:pass@host.render.com/vn_kts?sslmode=disable",
        "require",
    )
    assert url_param_args == {}

    # SQLite keeps check_same_thread=False
    sqlite_args = build_connect_args("sqlite+aiosqlite:///test.db", "require")
    assert sqlite_args == {"check_same_thread": False}

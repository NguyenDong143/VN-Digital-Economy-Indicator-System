from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sqlite3
import subprocess
import sys

from httpx import AsyncClient
import jwt
import pytest

from app.core.config import settings
from app.core.security import decode_token
from app.db.models import DtiBetaParam, IctSpendingParam, Sector, User
from fastapi import HTTPException

API_DIR = Path(__file__).resolve().parents[1]


def test_alembic_upgrade_head_creates_audit_logs_and_tracking_columns(tmp_path: Path) -> None:
    db_file = tmp_path / "alembic_stage2.db"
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
        version_row = conn.execute("SELECT version_num FROM alembic_version").fetchone()
        assert version_row is not None
        assert version_row[0] == "0006_add_audit_logs_and_token_jti"

        audit_cols = {row[1] for row in conn.execute("PRAGMA table_info(security_audit_logs)").fetchall()}
        assert {
            "id",
            "created_at",
            "request_id",
            "event_type",
            "status",
            "actor_user_id",
            "actor_email",
            "target_type",
            "target_id",
            "ip_address",
            "user_agent",
            "details_json",
        }.issubset(audit_cols)

        user_cols = {row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        assert {"refresh_jti", "updated_by", "updated_at"}.issubset(user_cols)

        for tbl in ("dti_beta_params", "ict_spending_params", "sectors"):
            cols = {row[1] for row in conn.execute(f"PRAGMA table_info({tbl})").fetchall()}
            assert {"updated_by", "updated_at"}.issubset(cols), f"Missing tracking cols on {tbl}"
    finally:
        conn.close()


async def test_x_request_id_header_echo_and_generation(seeded_client: AsyncClient) -> None:
    # Auto-generated request ID when absent
    resp_auto = await seeded_client.get("/health")
    assert resp_auto.status_code == 200
    auto_id = resp_auto.headers.get("x-request-id")
    assert auto_id and len(auto_id) >= 16

    # Valid caller-provided request ID is echoed back
    custom_id = "req-trace_1234.abc"
    resp_custom = await seeded_client.get("/health", headers={"X-Request-ID": custom_id})
    assert resp_custom.status_code == 200
    assert resp_custom.headers.get("x-request-id") == custom_id

    # Unsafe caller-provided request ID is replaced with a fresh safe ID
    unsafe_id = "bad id\r\nInjected: true"
    resp_unsafe = await seeded_client.get("/health", headers={"X-Request-ID": unsafe_id})
    assert resp_unsafe.status_code == 200
    returned_id = resp_unsafe.headers.get("x-request-id")
    assert returned_id and returned_id != unsafe_id
    assert "\r" not in returned_id and "\n" not in returned_id


async def test_jwt_claims_iss_aud_jti_tv_and_validation(seeded_client: AsyncClient) -> None:
    login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "Admin@123"},
    )
    assert login.status_code == 200
    tokens = login.json()

    access_payload = decode_token(tokens["access_token"])
    refresh_payload = decode_token(tokens["refresh_token"])

    for payload in (access_payload, refresh_payload):
        assert payload["iss"] == settings.JWT_ISSUER
        assert payload["aud"] == settings.JWT_AUDIENCE
        assert isinstance(payload["jti"], str) and len(payload["jti"]) >= 16
        assert isinstance(payload["tv"], int)

    now = datetime.now(timezone.utc)
    bad_iss = jwt.encode(
        {
            "sub": "admin@labkts.vn",
            "type": "access",
            "tv": 1,
            "iss": "wrong-issuer",
            "aud": settings.JWT_AUDIENCE,
            "jti": "test-bad-iss",
            "iat": now,
            "exp": now + timedelta(minutes=10),
        },
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    with pytest.raises(HTTPException) as exc_iss:
        decode_token(bad_iss)
    assert exc_iss.value.status_code == 401

    bad_aud = jwt.encode(
        {
            "sub": "admin@labkts.vn",
            "type": "access",
            "tv": 1,
            "iss": settings.JWT_ISSUER,
            "aud": "wrong-audience",
            "jti": "test-bad-aud",
            "iat": now,
            "exp": now + timedelta(minutes=10),
        },
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    with pytest.raises(HTTPException) as exc_aud:
        decode_token(bad_aud)
    assert exc_aud.value.status_code == 401


async def test_refresh_token_rotation_and_replay_detection(seeded_client: AsyncClient) -> None:
    # Admin login for inspecting audit logs later
    admin_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "Admin@123"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    # Target user login
    login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    assert login.status_code == 200
    old_refresh = login.json()["refresh_token"]

    # First rotation succeeds and returns a new refresh token with a different jti
    rotated = await seeded_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
    )
    assert rotated.status_code == 200
    new_access = rotated.json()["access_token"]
    new_refresh = rotated.json()["refresh_token"]
    assert new_refresh != old_refresh
    assert decode_token(new_refresh)["jti"] != decode_token(old_refresh)["jti"]

    # Replaying the old refresh token MUST fail with 401 and revoke ALL sessions
    replay = await seeded_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
    )
    assert replay.status_code == 401

    # Even the newly rotated access & refresh tokens are now revoked
    assert (
        await seeded_client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {new_access}"})
    ).status_code == 401
    assert (
        await seeded_client.post("/api/v1/auth/refresh", json={"refresh_token": new_refresh})
    ).status_code == 401

    # REFRESH_REPLAY_DETECTED event must be recorded in security_audit_logs
    logs_resp = await seeded_client.get(
        "/api/v1/admin/audit-logs?event_type=REFRESH_REPLAY_DETECTED",
        headers=admin_headers,
    )
    assert logs_resp.status_code == 200
    data = logs_resp.json()
    assert data["total"] >= 1
    assert data["items"][0]["event_type"] == "REFRESH_REPLAY_DETECTED"
    assert data["items"][0]["status"] == "WARNING"
    assert data["items"][0]["actor_email"] == "vietnam@thongke.vn"


async def test_refresh_httponly_cookie_flow(seeded_client: AsyncClient) -> None:
    login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    assert login.status_code == 200
    set_cookie_header = login.headers.get("set-cookie", "")
    assert f"{settings.AUTH_REFRESH_COOKIE_NAME}=" in set_cookie_header
    assert "httponly" in set_cookie_header.lower()
    assert f"path={settings.API_V1_PREFIX}/auth" in set_cookie_header.lower()

    # Refresh WITHOUT JSON body uses the HttpOnly cookie automatically
    refresh_resp = await seeded_client.post("/api/v1/auth/refresh")
    assert refresh_resp.status_code == 200
    new_access = refresh_resp.json()["access_token"]
    assert new_access

    # Logout clears the cookie
    logout_resp = await seeded_client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {new_access}"},
    )
    assert logout_resp.status_code == 200
    logout_cookie = logout_resp.headers.get("set-cookie", "").lower()
    assert f"{settings.AUTH_REFRESH_COOKIE_NAME}=" in logout_cookie
    assert "max-age=0" in logout_cookie


async def test_admin_audit_logs_rbac_and_filtering(seeded_client: AsyncClient) -> None:
    # Failed login generates LOGIN_FAILED
    bad_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "wrong-password"},
        headers={"X-Request-ID": "trace-login-fail-01"},
    )
    assert bad_login.status_code == 401

    # Province user login
    user_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    user_id = user_login.json()["user"]["id"]
    user_headers = {"Authorization": f"Bearer {user_login.json()['access_token']}"}

    # PROVINCE_USER MUST get 403 on /admin/audit-logs
    forbidden = await seeded_client.get("/api/v1/admin/audit-logs", headers=user_headers)
    assert forbidden.status_code == 403

    # LAB_ADMIN login & perform ADMIN_USER_UPDATED
    admin_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "Admin@123"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    upd = await seeded_client.patch(
        f"/api/v1/admin/users/{user_id}",
        json={"province_code": "HCM"},
        headers=admin_headers,
    )
    assert upd.status_code == 200

    # Verify unfiltered response schema
    all_logs = await seeded_client.get("/api/v1/admin/audit-logs?limit=50&offset=0", headers=admin_headers)
    assert all_logs.status_code == 200
    body = all_logs.json()
    assert {"total", "limit", "offset", "items"}.issubset(body.keys())
    assert body["limit"] == 50
    assert body["offset"] == 0
    assert body["total"] >= 4
    event_types = {item["event_type"] for item in body["items"]}
    assert {"LOGIN_FAILED", "LOGIN_SUCCESS", "ADMIN_USER_UPDATED"}.issubset(event_types)

    # Verify filtering by event_type & correlation request_id
    failed_logs = await seeded_client.get(
        "/api/v1/admin/audit-logs?event_type=LOGIN_FAILED&status=FAILURE",
        headers=admin_headers,
    )
    assert failed_logs.status_code == 200
    failed_items = failed_logs.json()["items"]
    assert len(failed_items) == 1
    assert failed_items[0]["request_id"] == "trace-login-fail-01"
    assert failed_items[0]["actor_email"] == "vietnam@thongke.vn"
    assert "wrong-password" not in str(failed_items[0]["details"]).lower()
    assert "password" not in {k.lower() for k in failed_items[0]["details"].keys()}
    assert failed_items[0]["details"].get("reason") == "invalid_password"

    # Verify Excel upload rejection audit event
    xlsx_mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    bad_upload = await seeded_client.post(
        "/api/v1/inputs/VN/import?period_type=YEAR&year=2025&commit=false",
        headers=admin_headers,
        files={"file": ("malware.exe", b"NOT_AN_EXCEL", xlsx_mime)},
    )
    assert bad_upload.status_code == 400
    rej_logs = await seeded_client.get(
        "/api/v1/admin/audit-logs?event_type=EXCEL_UPLOAD_REJECTED",
        headers=admin_headers,
    )
    assert rej_logs.status_code == 200
    assert rej_logs.json()["total"] >= 1


async def test_updated_by_and_updated_at_tracking_on_admin_mutations(
    seeded_client: AsyncClient,
) -> None:
    from sqlalchemy import select
    from app.db.session import get_db
    from app.main import app

    admin_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "Admin@123"},
    )
    admin_id = admin_login.json()["user"]["id"]
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    # 1. Update user
    users_resp = await seeded_client.get("/api/v1/admin/users", headers=admin_headers)
    target_user = next(u for u in users_resp.json()["users"] if u["email"] == "vietnam@thongke.vn")
    assert (
        await seeded_client.patch(
            f"/api/v1/admin/users/{target_user['id']}",
            json={"province_code": "HN"},
            headers=admin_headers,
        )
    ).status_code == 200

    # 2. Create sector
    sec_resp = await seeded_client.post(
        "/api/v1/admin/sectors",
        json={"code": "N99", "name": "Nganh thu nghiem Audit", "is_core_ict": False, "display_order": 99},
        headers=admin_headers,
    )
    assert sec_resp.status_code == 201
    sec_id = sec_resp.json()["id"]

    # 3. Update DTI/Beta param
    dti_resp = await seeded_client.put(
        "/api/v1/admin/dti-beta/2025",
        json={
            "beta_vn_input": "0.15",
            "provinces": [{"province_code": "HCM", "dti_value": "0.85"}],
        },
        headers=admin_headers,
    )
    assert dti_resp.status_code == 200

    # 4. Update ICT spending param
    ict_resp = await seeded_client.put(
        "/api/v1/admin/ict-spending/2025",
        json={
            "province_code": "HCM",
            "rows": [{"sector_code": "N1", "ict_national_rate": "0.05", "conversion_factor": "1.1"}],
        },
        headers=admin_headers,
    )
    assert ict_resp.status_code == 200

    # Verify updated_by & updated_at directly in DB
    db_gen = app.dependency_overrides[get_db]()
    session = await anext(db_gen)
    try:
        u = (await session.execute(select(User).where(User.id == target_user["id"]))).scalar_one()
        assert u.updated_by == admin_id
        assert u.updated_at is not None

        sec = (await session.execute(select(Sector).where(Sector.id == sec_id))).scalar_one()
        assert sec.updated_by == admin_id
        assert sec.updated_at is not None

        dti = (await session.execute(select(DtiBetaParam).where(DtiBetaParam.year == 2025))).scalars().first()
        assert dti is not None and dti.updated_by == admin_id and dti.updated_at is not None

        ict = (await session.execute(select(IctSpendingParam).where(IctSpendingParam.year == 2025))).scalars().first()
        assert ict is not None and ict.updated_by == admin_id and ict.updated_at is not None
    finally:
        await db_gen.aclose()

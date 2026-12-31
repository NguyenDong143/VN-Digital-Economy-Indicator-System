from httpx import AsyncClient


async def _login(client: AsyncClient, email: str, password: str) -> str:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return resp.json()["access_token"]


async def test_national_quarterly_dashboard_and_zero_param_leakage(seeded_client: AsyncClient) -> None:
    token = await _login(seeded_client, "vietnam@thongke.vn", "Vietnam@123")
    resp = await seeded_client.get(
        "/api/v1/dashboard/national?period_type=QUARTER&year=2026&quarter=2",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    raw_text = resp.text.lower()
    for forbidden_key in [
        "beta_calculated",
        "beta_vn_input",
        "dti_value",
        "ict_national_rate",
        "conversion_factor",
        "ict_province_rate",
        '"go_prev"',
    ]:
        assert forbidden_key not in raw_text

    body = resp.json()
    assert all("go_prev" not in s for s in body["selected"]["sectors"])
    assert body["selected"]["province_code"] == "VN"
    assert body["quarter"] == 2
    assert body["is_forecast"] is False
    assert len(body["quarters"]) == 4
    assert body["annual"] is not None
    assert abs(float(body["selected"]["kts"]["go_kts_total"]) - 2096115044.11) < 1.0
    assert abs(float(body["selected"]["kts"]["scale_to_grdp_total"]) - 0.5915437) < 1e-4


async def test_rbac_blocks_national_user_from_admin_and_allows_vn_input(seeded_client: AsyncClient) -> None:
    vn_token = await _login(seeded_client, "vietnam@thongke.vn", "Vietnam@123")
    headers = {"Authorization": f"Bearer {vn_token}"}

    # Cannot access Lab Admin endpoints
    assert (await seeded_client.get("/api/v1/admin/dti-beta/2026", headers=headers)).status_code == 403
    assert (await seeded_client.get("/api/v1/admin/ict-spending/2026?province_code=VN", headers=headers)).status_code == 403
    assert (await seeded_client.get("/api/v1/admin/sectors", headers=headers)).status_code == 403

    # Cannot read or write other province input form
    assert (await seeded_client.get("/api/v1/inputs/HCM?period_type=QUARTER&year=2026&quarter=1", headers=headers)).status_code == 403

    # Can read own VN quarterly input form
    own_resp = await seeded_client.get("/api/v1/inputs/VN?period_type=QUARTER&year=2026&quarter=1", headers=headers)
    assert own_resp.status_code == 200
    assert len(own_resp.json()["sectors"]) == 22


async def test_dual_tax_grdp_input_and_excel_roundtrip_quarterly(seeded_client: AsyncClient) -> None:
    vn_token = await _login(seeded_client, "vietnam@thongke.vn", "Vietnam@123")
    headers = {"Authorization": f"Bearer {vn_token}"}

    tpl_resp = await seeded_client.get(
        "/api/v1/inputs/template.xlsx?province_code=VN&period_type=QUARTER&year=2026&quarter=2",
        headers=headers,
    )
    assert tpl_resp.status_code == 200

    imp_resp = await seeded_client.post(
        "/api/v1/inputs/VN/import?period_type=QUARTER&year=2026&quarter=2&commit=false",
        headers=headers,
        files={"file": ("template.xlsx", tpl_resp.content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert imp_resp.status_code == 200
    assert imp_resp.json()["errors"] == []

    put_resp = await seeded_client.put(
        "/api/v1/inputs/VN",
        headers=headers,
        json={
            "period_type": "QUARTER",
            "year": 2027,
            "quarter": 1,
            "tax_input_mode": "TARGET_GRDP",
            "grdp_target": "2500.0",
            "sectors": [
                {"sector_code": "N1", "go_value": "3000.0", "va_value": "1500.0"},
                {"sector_code": "N2", "go_value": "800.0", "va_value": "400.0"},
            ],
        },
    )
    assert put_resp.status_code == 200
    data = put_resp.json()
    assert float(data["product_tax"]) == 600.0
    assert float(data["grdp_total"]) == 2500.0


async def test_lab_admin_dti_beta_and_ict_national(seeded_client: AsyncClient) -> None:
    admin_token = await _login(seeded_client, "admin@labkts.vn", "Admin@123")
    headers = {"Authorization": f"Bearer {admin_token}"}

    dti_resp = await seeded_client.get("/api/v1/admin/dti-beta/2026", headers=headers)
    assert dti_resp.status_code == 200
    assert len(dti_resp.json()["provinces"]) == 34

    ict_resp = await seeded_client.get("/api/v1/admin/ict-spending/2026?province_code=VN", headers=headers)
    assert ict_resp.status_code == 200
    assert ict_resp.json()["province_code"] == "VN"


async def test_register_requires_approval_and_auto_forecast_protects_actuals(seeded_client: AsyncClient) -> None:
    # Even if client tries to send role=LAB_ADMIN, backend must force PROVINCE_USER and province_code=None
    reg_resp = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Chuyên viên mới",
            "email": "newanalyst@gso.gov.vn",
            "password": "Analyst@2026#Strong",
            "role": "LAB_ADMIN",
        },
    )
    assert reg_resp.status_code == 201
    reg_body = reg_resp.json()
    assert reg_body["user"]["role"] == "PROVINCE_USER"
    assert reg_body["user"]["province_code"] is None

    user_id = reg_body["user"]["id"]
    token = reg_body["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Newly self-registered user cannot access admin OR read/write VN national inputs
    assert (await seeded_client.get("/api/v1/admin/dti-beta/2026", headers=headers)).status_code == 403
    assert (await seeded_client.get("/api/v1/inputs/VN?period_type=QUARTER&year=2026&quarter=3", headers=headers)).status_code == 403
    assert (await seeded_client.post("/api/v1/inputs/VN/auto-forecast?year=2026", headers=headers)).status_code == 403

    # LAB_ADMIN approves and assigns VN write access explicitly
    admin_token = await _login(seeded_client, "admin@labkts.vn", "Admin@123")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    approve_resp = await seeded_client.patch(
        f"/api/v1/admin/users/{user_id}",
        headers=admin_headers,
        json={"province_code": "VN"},
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["province_code"] == "VN"

    # Old pre-approval token is revoked immediately after province assignment
    assert (
        await seeded_client.get("/api/v1/inputs/VN?period_type=QUARTER&year=2026&quarter=3", headers=headers)
    ).status_code == 401

    # Re-login to get a fresh token with updated token_version and VN access
    token = await _login(seeded_client, "newanalyst@gso.gov.vn", "Analyst@2026#Strong")
    headers = {"Authorization": f"Bearer {token}"}

    # Now user can read/write VN inputs
    curr_q3 = (await seeded_client.get("/api/v1/inputs/VN?period_type=QUARTER&year=2026&quarter=3", headers=headers)).json()
    sectors_payload = []
    for s in curr_q3["sectors"]:
        if s["sector_code"] == "N1":
            sectors_payload.append({"sector_code": "N1", "go_value": "999999.00", "va_value": "555555.00"})
        elif s["sector_code"] == "N2":
            sectors_payload.append({"sector_code": "N2", "go_value": None, "va_value": None})
        else:
            sectors_payload.append({"sector_code": s["sector_code"], "go_value": s["go_value"], "va_value": s["va_value"]})

    put_q3 = await seeded_client.put(
        "/api/v1/inputs/VN",
        headers=headers,
        json={
            "period_type": "QUARTER",
            "year": 2026,
            "quarter": 3,
            "tax_input_mode": "DIRECT_TAX",
            "product_tax": "123456.78",
            "sectors": sectors_payload,
        },
    )
    assert put_q3.status_code == 200

    # Preview mode (commit=false) must NOT modify DB
    preview_resp = await seeded_client.post(
        "/api/v1/inputs/VN/auto-forecast?year=2026&commit=false&overwrite_existing=false",
        headers=headers,
    )
    assert preview_resp.status_code == 200
    preview_body = preview_resp.json()
    assert preview_body["committed"] is False
    assert preview_body["q3"]["cells_to_fill"] == 2
    assert preview_body["q3"]["preserved_cells"] > 0

    still_empty_q3 = (await seeded_client.get("/api/v1/inputs/VN?period_type=QUARTER&year=2026&quarter=3", headers=headers)).json()
    n2_before = next(s for s in still_empty_q3["sectors"] if s["sector_code"] == "N2")
    assert n2_before["go_value"] is None

    # Safe commit (overwrite_existing=false): fills empty N2 while preserving actual N1 and product_tax
    fc_resp = await seeded_client.post(
        "/api/v1/inputs/VN/auto-forecast?year=2026&commit=true&overwrite_existing=false",
        headers=headers,
    )
    assert fc_resp.status_code == 200
    assert fc_resp.json()["committed"] is True

    after_q3 = (await seeded_client.get("/api/v1/inputs/VN?period_type=QUARTER&year=2026&quarter=3", headers=headers)).json()
    n1_after = next(s for s in after_q3["sectors"] if s["sector_code"] == "N1")
    n2_after = next(s for s in after_q3["sectors"] if s["sector_code"] == "N2")
    assert float(n1_after["go_value"]) == 999999.0
    assert float(n1_after["va_value"]) == 555555.0
    assert n2_after["go_value"] is not None
    assert float(after_q3["product_tax"]) == 123456.78


async def test_target_grdp_validates_sectors_and_uses_persisted_va_set(seeded_client: AsyncClient) -> None:
    vn_token = await _login(seeded_client, "vietnam@thongke.vn", "Vietnam@123")
    headers = {"Authorization": f"Bearer {vn_token}"}

    # Unknown sector code must be rejected (400)
    bad_resp = await seeded_client.put(
        "/api/v1/inputs/VN",
        headers=headers,
        json={
            "period_type": "QUARTER",
            "year": 2027,
            "quarter": 2,
            "tax_input_mode": "TARGET_GRDP",
            "grdp_target": "3000.0",
            "sectors": [
                {"sector_code": "N1", "go_value": "1000.0", "va_value": "500.0"},
                {"sector_code": "INVALID_XYZ", "go_value": "500.0", "va_value": "400.0"},
            ],
        },
    )
    assert bad_resp.status_code == 400

    # First save N1 and N2
    first_resp = await seeded_client.put(
        "/api/v1/inputs/VN",
        headers=headers,
        json={
            "period_type": "QUARTER",
            "year": 2027,
            "quarter": 2,
            "tax_input_mode": "DIRECT_TAX",
            "product_tax": "100.0",
            "sectors": [
                {"sector_code": "N1", "go_value": "2000.0", "va_value": "1000.0"},
                {"sector_code": "N2", "go_value": "1000.0", "va_value": "500.0"},
            ],
        },
    )
    assert first_resp.status_code == 200

    # Partial update updating ONLY N1 with TARGET_GRDP=2500 must include preserved N2 VA (500)
    partial_resp = await seeded_client.put(
        "/api/v1/inputs/VN",
        headers=headers,
        json={
            "period_type": "QUARTER",
            "year": 2027,
            "quarter": 2,
            "tax_input_mode": "TARGET_GRDP",
            "grdp_target": "2500.0",
            "sectors": [
                {"sector_code": "N1", "go_value": "2400.0", "va_value": "1200.0"},
            ],
        },
    )
    assert partial_resp.status_code == 200
    data = partial_resp.json()
    # Effective VA = 1200 (N1) + 500 (preserved N2) = 1700 => tax = 2500 - 1700 = 800
    assert float(data["total_sector_va"]) == 1700.0
    assert float(data["product_tax"]) == 800.0
    assert float(data["grdp_total"]) == 2500.0


async def test_national_param_updates_recalculate_all_dependent_provinces(seeded_client: AsyncClient) -> None:
    admin_token = await _login(seeded_client, "admin@labkts.vn", "Admin@123")
    headers = {"Authorization": f"Bearer {admin_token}"}

    # 1. Partial DTI/Beta update changing beta_vn_input must recalculate ALL provinces, not just those in payload
    before_dti = (await seeded_client.get("/api/v1/admin/dti-beta/2026", headers=headers)).json()
    first_prov = before_dti["provinces"][0]
    other_prov = before_dti["provinces"][1]
    old_other_beta = float(other_prov["beta_calculated"])
    new_beta_vn = float(before_dti["beta_vn_input"]) * 2.0

    upd_dti = await seeded_client.put(
        "/api/v1/admin/dti-beta/2026",
        headers=headers,
        json={
            "beta_vn_input": str(new_beta_vn),
            "provinces": [
                {"province_code": first_prov["province_code"], "dti_value": first_prov["dti_value"]},
            ],
        },
    )
    assert upd_dti.status_code == 200
    after_other = next(p for p in upd_dti.json()["provinces"] if p["province_code"] == other_prov["province_code"])
    assert abs(float(after_other["beta_calculated"]) - old_other_beta * 2.0) < 1e-6

    # 2. Updating national ICT rate for VN must recalculate dependent province ICT rates in DB
    # First ensure HCM has an explicit conversion factor for N2
    set_hcm = await seeded_client.put(
        "/api/v1/admin/ict-spending/2026",
        headers=headers,
        json={
            "province_code": "HCM",
            "rows": [{"sector_code": "N2", "conversion_factor": "1.5"}],
        },
    )
    assert set_hcm.status_code == 200

    # Now update national ICT rate for N2 under VN
    upd_vn_ict = await seeded_client.put(
        "/api/v1/admin/ict-spending/2026",
        headers=headers,
        json={
            "province_code": "VN",
            "rows": [{"sector_code": "N2", "ict_national_rate": "0.4", "conversion_factor": "1"}],
        },
    )
    assert upd_vn_ict.status_code == 200

    hcm_after = (await seeded_client.get("/api/v1/admin/ict-spending/2026?province_code=HCM", headers=headers)).json()
    hcm_n2 = next(r for r in hcm_after["rows"] if r["sector_code"] == "N2")
    assert abs(float(hcm_n2["ict_province_rate"]) - 0.6) < 1e-6


async def test_product_tax_atomic_upsert_prevents_duplicates(seeded_client: AsyncClient) -> None:
    import asyncio
    from sqlalchemy import select
    from app.db.models import EntryType, MacroInput, PeriodType
    from app.db.session import get_db
    from app.main import app

    vn_token = await _login(seeded_client, "vietnam@thongke.vn", "Vietnam@123")
    headers = {"Authorization": f"Bearer {vn_token}"}

    async def write_tax(val: str) -> int:
        resp = await seeded_client.put(
            "/api/v1/inputs/VN",
            headers=headers,
            json={
                "period_type": "QUARTER",
                "year": 2028,
                "quarter": 1,
                "tax_input_mode": "DIRECT_TAX",
                "product_tax": val,
                "sectors": [{"sector_code": "N1", "go_value": "1000.0", "va_value": "500.0"}],
            },
        )
        return resp.status_code

    statuses = await asyncio.gather(write_tax("111.0"), write_tax("222.0"), write_tax("333.0"))
    assert all(code == 200 for code in statuses)

    override_fn = app.dependency_overrides[get_db]
    async for db in override_fn():
        tax_rows = (
            await db.execute(
                select(MacroInput).where(
                    MacroInput.entry_type == EntryType.PRODUCT_TAX,
                    MacroInput.period_type == PeriodType.QUARTER,
                    MacroInput.year == 2028,
                    MacroInput.quarter == 1,
                )
            )
        ).scalars().all()
        assert len(tax_rows) == 1
        break


async def test_national_dashboard_available_years_and_2025_slice(seeded_client: AsyncClient) -> None:
    token = await _login(seeded_client, "vietnam@thongke.vn", "Vietnam@123")
    headers = {"Authorization": f"Bearer {token}"}

    resp_2026 = await seeded_client.get("/api/v1/dashboard/national?period_type=QUARTER&year=2026&quarter=2", headers=headers)
    assert resp_2026.status_code == 200
    assert resp_2026.json()["available_years"] == [2025, 2026]

    resp_2025 = await seeded_client.get("/api/v1/dashboard/national?period_type=QUARTER&year=2025&quarter=3", headers=headers)
    assert resp_2025.status_code == 200
    body_2025 = resp_2025.json()
    assert body_2025["year"] == 2025
    assert body_2025["is_forecast"] is False
    assert len(body_2025["quarters"]) == 4


def test_production_rejects_default_jwt_secret() -> None:
    import pytest
    from app.core.config import Settings

    with pytest.raises(ValueError):
        Settings(ENVIRONMENT="production", JWT_SECRET_KEY="vn-kts-dev-secret-change-in-production-2026")


async def test_login_email_case_insensitive_and_seed_password_sync(
    seeded_client: AsyncClient,
    monkeypatch,
) -> None:
    from pathlib import Path
    from scripts.seed_from_excel import seed_database

    # Uppercase email must still log in cleanly
    resp = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "Admin@LabKTS.vn", "password": "Admin@123"},
    )
    assert resp.status_code == 200
    assert resp.json()["user"]["email"] == "admin@labkts.vn"

    # Whitespace-padded SEED_ADMIN_PASSWORD in env must be stripped before hashing
    monkeypatch.setenv("SEED_ADMIN_PASSWORD", "  NewAdmin@456  \n")
    excel_path = Path(__file__).resolve().parents[3] / "data" / "raw" / "2012.KTS Vietnam.xlsx"
    await seed_database(excel_path, if_empty=True)

    old_pw_resp = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "Admin@123"},
    )
    assert old_pw_resp.status_code == 401

    new_pw_resp = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "NewAdmin@456"},
    )
    assert new_pw_resp.status_code == 200


async def test_p0_dashboard_read_access_by_role(seeded_client: AsyncClient) -> None:
    # 1. Self-registered unapproved user is blocked from all dashboard endpoints
    reg = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Chưa duyệt",
            "email": "unapproved_dash@example.com",
            "password": "Password123!",
        },
    )
    assert reg.status_code == 201
    unapproved_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    for path in (
        "/api/v1/dashboard/provinces",
        "/api/v1/dashboard/national?period_type=QUARTER&year=2026&quarter=2",
        "/api/v1/dashboard/compare?base=VN&targets=HCM",
        "/api/v1/dashboard/timeseries?codes=VN",
    ):
        r = await seeded_client.get(path, headers=unapproved_headers)
        assert r.status_code == 403

    # 2. Admin approves user for HCM
    admin_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "Admin@123"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
    user_id = reg.json()["user"]["id"]
    assign = await seeded_client.patch(
        f"/api/v1/admin/users/{user_id}",
        json={"province_code": "HCM"},
        headers=admin_headers,
    )
    assert assign.status_code == 200

    # Old pre-approval token is revoked immediately after province assignment
    assert (await seeded_client.get("/api/v1/dashboard/provinces", headers=unapproved_headers)).status_code == 401

    # 3. Re-login; HCM user can read VN & HCM, but is blocked from HN
    hcm_token = await _login(seeded_client, "unapproved_dash@example.com", "Password123!")
    hcm_headers = {"Authorization": f"Bearer {hcm_token}"}
    prov_list = await seeded_client.get("/api/v1/dashboard/provinces", headers=hcm_headers)
    assert prov_list.status_code == 200
    assert {p["code"] for p in prov_list.json()} == {"VN", "HCM"}

    ok_cmp = await seeded_client.get("/api/v1/dashboard/compare?base=VN&targets=HCM", headers=hcm_headers)
    assert ok_cmp.status_code == 200

    denied_cmp = await seeded_client.get("/api/v1/dashboard/compare?base=VN&targets=HN", headers=hcm_headers)
    assert denied_cmp.status_code == 403

    denied_ts = await seeded_client.get("/api/v1/dashboard/timeseries?codes=HN", headers=hcm_headers)
    assert denied_ts.status_code == 403


def test_p0_seed_password_uses_env_or_warns_without_crashing(monkeypatch) -> None:
    import pytest
    from scripts.seed_from_excel import resolve_seed_password

    # In production, missing or default weak passwords must hard-fail
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("SEED_ADMIN_PASSWORD", raising=False)
    with pytest.raises(RuntimeError):
        resolve_seed_password("SEED_ADMIN_PASSWORD", "Admin@123")

    monkeypatch.setenv("SEED_ADMIN_PASSWORD", "Admin@123")
    with pytest.raises(RuntimeError):
        resolve_seed_password("SEED_ADMIN_PASSWORD", "Admin@123")

    monkeypatch.setenv("SEED_ADMIN_PASSWORD", "CustomPass123!")
    assert resolve_seed_password("SEED_ADMIN_PASSWORD", "Admin@123") == "CustomPass123!"

    # In development, missing password warns and falls back to default
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.delenv("SEED_ADMIN_PASSWORD", raising=False)
    assert resolve_seed_password("SEED_ADMIN_PASSWORD", "Admin@123") == "Admin@123"


async def test_p0_product_tax_preserved_and_excel_vi_vn_parsing(seeded_client: AsyncClient) -> None:
    from decimal import Decimal
    from io import BytesIO
    import openpyxl

    login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@labkts.vn", "password": "Admin@123"},
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    # Seed initial tax for HCM 2025
    init_put = await seeded_client.put(
        "/api/v1/inputs/HCM",
        json={
            "period_type": "YEAR",
            "year": 2025,
            "quarter": 0,
            "tax_input_mode": "DIRECT_TAX",
            "product_tax": "5000",
            "sectors": [{"sector_code": "N1", "go_value": "1000", "va_value": "400"}],
        },
        headers=headers,
    )
    assert init_put.status_code == 200
    assert Decimal(init_put.json()["product_tax"]) == Decimal("5000")

    # PUT without product_tax field must preserve 5000
    partial_put = await seeded_client.put(
        "/api/v1/inputs/HCM",
        json={
            "period_type": "YEAR",
            "year": 2025,
            "quarter": 0,
            "tax_input_mode": "DIRECT_TAX",
            "sectors": [{"sector_code": "N1", "go_value": "2000", "va_value": "800"}],
        },
        headers=headers,
    )
    assert partial_put.status_code == 200
    assert Decimal(partial_put.json()["product_tax"]) == Decimal("5000")

    # Import Excel without THUE_SP row and with vi-VN formatted string "1.234,5"
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.cell(row=4, column=1, value="Mã ngành")
    ws.cell(row=4, column=2, value="Tên ngành")
    ws.cell(row=4, column=3, value="GO")
    ws.cell(row=4, column=4, value="VA")
    ws.cell(row=5, column=1, value="n1")
    ws.cell(row=5, column=2, value="Ngành 1")
    ws.cell(row=5, column=3, value="1.234,5")
    ws.cell(row=5, column=4, value="500,25")
    buf = BytesIO()
    wb.save(buf)

    imp = await seeded_client.post(
        "/api/v1/inputs/HCM/import?period_type=YEAR&year=2025&quarter=0&commit=true",
        files={"file": ("no_tax.xlsx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=headers,
    )
    assert imp.status_code == 200
    body = imp.json()
    assert body["committed"] is True
    assert Decimal(body["product_tax"]) == Decimal("5000")
    assert any("THUE_SP" in w for w in body["warnings"])
    n1 = next(s for s in body["sectors"] if s["sector_code"] == "N1")
    assert Decimal(n1["go_value"]) == Decimal("1234.5")
    assert Decimal(n1["va_value"]) == Decimal("500.25")


async def test_change_password_success_and_validation(seeded_client: AsyncClient) -> None:
    login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    # Wrong current password
    wrong_curr = await seeded_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "WrongPassword", "new_password": "NewPassword@2026"},
        headers=headers,
    )
    assert wrong_curr.status_code == 400

    # Legacy weak password (< 12 chars) rejected by strong password policy
    weak_same_pw = await seeded_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "Vietnam@123", "new_password": "Vietnam@123"},
        headers=headers,
    )
    assert weak_same_pw.status_code == 422

    # Valid change
    ok = await seeded_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "Vietnam@123", "new_password": "NewPassword@2026"},
        headers=headers,
    )
    assert ok.status_code == 200
    assert ok.json()["status"] == "ok"

    # Same strong password as current is rejected with 400
    new_headers = {"Authorization": f"Bearer {ok.json()['access_token']}"}
    same_pw = await seeded_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "NewPassword@2026", "new_password": "NewPassword@2026"},
        headers=new_headers,
    )
    assert same_pw.status_code == 400

    # Old password no longer works, new password works
    old_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "Vietnam@123"},
    )
    assert old_login.status_code == 401

    new_login = await seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "vietnam@thongke.vn", "password": "NewPassword@2026"},
    )
    assert new_login.status_code == 200


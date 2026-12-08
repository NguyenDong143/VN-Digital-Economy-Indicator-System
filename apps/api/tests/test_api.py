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
    assert abs(float(body["selected"]["kts"]["go_kts_total"]) - 2103708826.67) < 1.0
    assert abs(float(body["selected"]["kts"]["scale_to_grdp_total"]) - 0.5972544) < 1e-4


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


async def test_register_and_auto_forecast_endpoints(seeded_client: AsyncClient) -> None:
    # Even if client tries to send role=LAB_ADMIN, backend must force PROVINCE_USER
    reg_resp = await seeded_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Chuyên viên mới",
            "email": "newanalyst@gso.gov.vn",
            "password": "password123",
            "role": "LAB_ADMIN",
        },
    )
    assert reg_resp.status_code == 201
    reg_body = reg_resp.json()
    assert reg_body["user"]["role"] == "PROVINCE_USER"

    token = reg_body["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert (await seeded_client.get("/api/v1/admin/dti-beta/2026", headers=headers)).status_code == 403

    # Set an explicit product_tax for Q3/2026 and verify auto-forecast preserves it
    curr_q3 = (await seeded_client.get("/api/v1/inputs/VN?period_type=QUARTER&year=2026&quarter=3", headers=headers)).json()
    put_q3 = await seeded_client.put(
        "/api/v1/inputs/VN",
        headers=headers,
        json={
            "period_type": "QUARTER",
            "year": 2026,
            "quarter": 3,
            "tax_input_mode": "DIRECT_TAX",
            "product_tax": "123456.78",
            "sectors": [
                {"sector_code": s["sector_code"], "go_value": s["go_value"], "va_value": s["va_value"]}
                for s in curr_q3["sectors"]
            ],
        },
    )
    assert put_q3.status_code == 200

    fc_resp = await seeded_client.post("/api/v1/inputs/VN/auto-forecast?year=2026", headers=headers)
    assert fc_resp.status_code == 200
    assert fc_resp.json()["status"] == "ok"

    after_q3 = (await seeded_client.get("/api/v1/inputs/VN?period_type=QUARTER&year=2026&quarter=3", headers=headers)).json()
    assert float(after_q3["product_tax"]) == 123456.78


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

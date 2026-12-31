import argparse
import asyncio
from decimal import Decimal
import os
from pathlib import Path
import sys

from sqlalchemy import delete, select

API_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[3]
KTS_CORE_SRC = REPO_ROOT / "packages" / "kts-core" / "src"
for p in (str(API_DIR), str(KTS_CORE_SRC)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.core.security import hash_password, verify_password
from app.db.models import (
    Base,
    DtiBetaParam,
    EntryType,
    IctSpendingParam,
    MacroInput,
    PeriodType as DbPeriodType,
    Province,
    Sector,
    User,
    UserRole,
)
from app.db.session import AsyncSessionLocal, engine


DEFAULT_SEED_PASSWORDS = {"Admin@123", "Vietnam@123", ""}


def resolve_seed_password(env_var: str, default: str) -> str:
    env_pw = (os.getenv(env_var) or "").strip()
    is_prod = os.getenv("ENVIRONMENT", "development").strip().lower() == "production"
    if is_prod:
        if not env_pw or env_pw in DEFAULT_SEED_PASSWORDS or len(env_pw) < 8:
            raise RuntimeError(
                f"[seed] LỖI BẢO MẬT PRODUCTION: '{env_var}' bắt buộc phải được cấu hình, "
                "tối thiểu 8 ký tự và không được trùng mật khẩu mặc định yếu khi ENVIRONMENT=production."
            )
        return env_pw
    if env_pw:
        return env_pw
    print(f"[seed] CẢNH BÁO: Đang dùng mật khẩu mặc định cho '{env_var}' (chỉ dùng cho dev).")
    return default


async def seed_database(excel_path: Path, if_empty: bool = False) -> bool:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    if if_empty:
        async with AsyncSessionLocal() as check_db:
            existing_prov = (await check_db.execute(select(Province.id).limit(1))).scalar_one_or_none()
            if existing_prov is not None:
                vn_prov = (await check_db.execute(select(Province).where(Province.code == "VN"))).scalar_one_or_none()
                updated = False
                seeded_accounts = (
                    (
                        "admin@labkts.vn",
                        "SEED_ADMIN_PASSWORD",
                        "Admin@123",
                        "Quản trị viên Lab KTS (Cả nước)",
                        UserRole.LAB_ADMIN,
                    ),
                    (
                        "vietnam@thongke.vn",
                        "SEED_USER_PASSWORD",
                        "Vietnam@123",
                        "Chuyên viên Thống kê Quốc gia",
                        UserRole.PROVINCE_USER,
                    ),
                )
                for email, env_var, default_pw, full_name, role in seeded_accounts:
                    env_pw = (os.getenv(env_var) or "").strip()
                    usr = (await check_db.execute(select(User).where(User.email == email))).scalar_one_or_none()
                    if usr is None:
                        effective_pw = resolve_seed_password(env_var, default_pw)
                        check_db.add(
                            User(
                                email=email,
                                hashed_password=hash_password(effective_pw),
                                full_name=full_name,
                                role=role,
                                province_id=vn_prov.id if vn_prov else None,
                                is_active=True,
                            )
                        )
                        print(f"[seed] Created missing seeded user '{email}' (source: {env_var if env_pw else 'default'}).")
                        updated = True
                    else:
                        if not usr.is_active:
                            usr.is_active = True
                            updated = True
                        if env_pw and not verify_password(env_pw, usr.hashed_password):
                            validated_pw = resolve_seed_password(env_var, default_pw)
                            usr.hashed_password = hash_password(validated_pw)
                            print(f"[seed] Synced password for '{email}' from env var '{env_var}'.")
                            updated = True
                if updated:
                    await check_db.commit()

                # Auto-upgrade legacy 0210.KTS dataset to 2012.KTS if VN N1 Q2/2026 still matches 0210 exact value
                n1_sec = (await check_db.execute(select(Sector).where(Sector.code == "N1"))).scalar_one_or_none()
                legacy_0210_row = None
                if vn_prov is not None and n1_sec is not None:
                    legacy_0210_row = (
                        await check_db.execute(
                            select(MacroInput).where(
                                MacroInput.province_id == vn_prov.id,
                                MacroInput.sector_id == n1_sec.id,
                                MacroInput.entry_type == EntryType.SECTOR,
                                MacroInput.period_type == DbPeriodType.QUARTER,
                                MacroInput.year == 2026,
                                MacroInput.quarter == 2,
                            )
                        )
                    ).scalar_one_or_none()
                n2_sec = (await check_db.execute(select(Sector).where(Sector.code == "N2"))).scalar_one_or_none()
                n2_ict_row = None
                if vn_prov is not None and n2_sec is not None:
                    n2_ict_row = (
                        await check_db.execute(
                            select(IctSpendingParam).where(
                                IctSpendingParam.province_id == vn_prov.id,
                                IctSpendingParam.sector_id == n2_sec.id,
                                IctSpendingParam.year == 2026,
                            )
                        )
                    ).scalar_one_or_none()
                existing_ict_dec = (
                    Decimal(n2_ict_row.ict_national_rate)
                    if n2_ict_row and n2_ict_row.ict_national_rate is not None
                    else None
                )
                needs_param_precision_upgrade = existing_ict_dec is not None and (
                    abs(existing_ict_dec - Decimal("1.1397023376434736")) > Decimal("1e-12")
                    and abs(existing_ict_dec - Decimal("1.1397023376")) < Decimal("1e-8")
                )

                existing_go_dec = Decimal(legacy_0210_row.go_value) if legacy_0210_row and legacy_0210_row.go_value is not None else None
                needs_2012_upgrade = needs_param_precision_upgrade or (
                    existing_go_dec is not None and (
                        abs(existing_go_dec - Decimal("1379694043.0249")) < Decimal("0.01")
                        or (
                            abs(existing_go_dec - Decimal("1373690643.22756")) > Decimal("1e-7")
                            and abs(existing_go_dec - Decimal("1373690643.2276")) < Decimal("1e-3")
                        )
                    )
                )
                if needs_2012_upgrade:
                    print("[seed] Detected legacy or lower-precision dataset; upgrading DB to full-precision 2012.KTS...")
                else:
                    return False

    from kts_core import load_kts_excel_dataset
    dataset = load_kts_excel_dataset(excel_path)

    async with AsyncSessionLocal() as db:
        await db.execute(delete(MacroInput))
        await db.execute(delete(IctSpendingParam))
        await db.execute(delete(DtiBetaParam))
        await db.execute(delete(User))

        # 1. Provinces (VN + 34 provinces for DTI/Beta reference)
        provinces_by_code = {p.code: p for p in (await db.execute(select(Province))).scalars().all()}
        if "VN" not in provinces_by_code:
            vn = Province(code="VN", name="Việt Nam", is_national=True, is_active=True)
            db.add(vn)
            await db.flush()
            provinces_by_code["VN"] = vn

        for code, raw_name in dataset.province_names.items():
            if code not in provinces_by_code:
                prov = Province(code=code, name=raw_name, is_national=False, is_active=True)
                db.add(prov)
                await db.flush()
                provinces_by_code[code] = prov

        # 2. Sectors (N1..N22)
        sectors_by_code = {s.code: s for s in (await db.execute(select(Sector))).scalars().all()}
        for sec_data in dataset.sectors:
            code = sec_data["code"]
            if code not in sectors_by_code:
                sec = Sector(
                    code=code,
                    name=sec_data["name"],
                    is_core_ict=sec_data["is_core_ict"],
                    display_order=sec_data["display_order"],
                    is_active=True,
                )
                db.add(sec)
                await db.flush()
                sectors_by_code[code] = sec
            else:
                sectors_by_code[code].name = sec_data["name"]
                sectors_by_code[code].is_core_ict = sec_data["is_core_ict"]
                sectors_by_code[code].display_order = sec_data["display_order"]
                sectors_by_code[code].is_active = True

        # 3. Users (National Admin & National Statistician)
        vn_prov = provinces_by_code["VN"]
        admin_password = resolve_seed_password("SEED_ADMIN_PASSWORD", "Admin@123")
        user_password = resolve_seed_password("SEED_USER_PASSWORD", "Vietnam@123")
        admin_user = User(
            email="admin@labkts.vn",
            hashed_password=hash_password(admin_password),
            full_name="Quản trị viên Lab KTS (Cả nước)",
            role=UserRole.LAB_ADMIN,
            province_id=vn_prov.id,
            is_active=True,
        )
        vn_user = User(
            email="vietnam@thongke.vn",
            hashed_password=hash_password(user_password),
            full_name="Chuyên viên Thống kê Quốc gia",
            role=UserRole.PROVINCE_USER,
            province_id=vn_prov.id,
            is_active=True,
        )
        db.add_all([admin_user, vn_user])
        await db.flush()

        # 4. DTI & Beta for 2025 & 2026
        for yr in (2025, 2026):
            db.add(
                DtiBetaParam(
                    province_id=vn_prov.id,
                    year=yr,
                    dti_value=dataset.dti_vn,
                    beta_vn_input=dataset.beta_vn,
                    beta_calculated=dataset.beta_vn,
                )
            )
            for code, dti_val in dataset.dti_by_code.items():
                db.add(
                    DtiBetaParam(
                        province_id=provinces_by_code[code].id,
                        year=yr,
                        dti_value=dti_val,
                        beta_vn_input=None,
                        beta_calculated=dataset.provincial_betas[code],
                    )
                )

        # 5. ICT Spending for VN (2025 & 2026)
        for yr in (2025, 2026):
            for code, sec in sectors_by_code.items():
                rate = dataset.ict_vn_rates.get(code)
                db.add(
                    IctSpendingParam(
                        province_id=vn_prov.id,
                        sector_id=sec.id,
                        year=yr,
                        ict_national_rate=rate,
                        conversion_factor=Decimal("1"),
                        ict_province_rate=rate,
                    )
                )

        # 6. Macro Inputs for VN (2025 & 2026, Quarterly + Annual)
        for (core_p_type, yr, qtr), go_map in dataset.go_by_period.items():
            db_p_type = DbPeriodType(core_p_type.value)
            va_map = dataset.va_by_period.get((core_p_type, yr, qtr), {})
            for sec_data in dataset.sectors:
                code = sec_data["code"]
                sec = sectors_by_code[code]
                db.add(
                    MacroInput(
                        province_id=vn_prov.id,
                        sector_id=sec.id,
                        entry_type=EntryType.SECTOR,
                        period_type=db_p_type,
                        year=yr,
                        quarter=qtr,
                        go_value=go_map.get(code),
                        va_value=va_map.get(code),
                        updated_by=admin_user.id,
                    )
                )

            db.add(
                MacroInput(
                    province_id=vn_prov.id,
                    sector_id=None,
                    entry_type=EntryType.PRODUCT_TAX,
                    period_type=db_p_type,
                    year=yr,
                    quarter=qtr,
                    go_value=None,
                    va_value=dataset.tax_by_period.get((core_p_type, yr, qtr), Decimal("0")),
                    updated_by=admin_user.id,
                )
            )

        await db.commit()
        return True


def resolve_excel_path(cli_path: str | None = None) -> Path:
    if cli_path:
        return Path(cli_path)
    env_path = os.getenv("SEED_EXCEL_PATH")
    if env_path:
        return Path(env_path)
    container_default = Path("/app/seed_data.xlsx")
    if container_default.exists():
        return container_default
    app_data_raw = Path("/app/data/raw/2012.KTS Vietnam.xlsx")
    if app_data_raw.exists():
        return app_data_raw
    return REPO_ROOT / "data" / "raw" / "2012.KTS Vietnam.xlsx"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed VN-KTS database from Excel.")
    parser.add_argument("--excel", default=None, help="Path to source Excel file.")
    parser.add_argument(
        "--if-empty",
        action="store_true",
        help="Only seed when the provinces table is empty (safe for cloud restarts).",
    )
    args = parser.parse_args()
    default_excel = resolve_excel_path(args.excel)
    seeded = asyncio.run(seed_database(default_excel, if_empty=args.if_empty))
    if seeded:
        print("Seed completed successfully from:", default_excel)
    else:
        print("Database already seeded; skipped.")

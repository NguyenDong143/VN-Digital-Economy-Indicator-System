from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.security import get_current_user, require_role
from app.db.models import DtiBetaParam, IctSpendingParam, Province, Sector, User, UserRole
from app.db.session import get_db
from app.schemas.admin import (
    AdminProvinceOption,
    AdminUserOut,
    AdminUsersListResponse,
    AdminUserUpdateRequest,
    DtiBetaYearResponse,
    DtiBetaYearUpdateRequest,
    DtiProvinceRow,
    IctProvinceSectorRow,
    IctSpendingYearResponse,
    IctSpendingYearUpdateRequest,
    SectorCreateRequest,
    SectorOut,
    SectorUpdateRequest,
)
from kts_core import KtsCalculationEngine

router = APIRouter(
    prefix="/admin",
    tags=["Lab KTS Admin"],
    dependencies=[Depends(require_role(UserRole.LAB_ADMIN))],
)


@router.get("/dti-beta/{year}", response_model=DtiBetaYearResponse)
async def get_dti_beta_year(year: int, db: AsyncSession = Depends(get_db)) -> DtiBetaYearResponse:
    provinces = (
        await db.execute(select(Province).where(Province.is_active.is_(True)).order_by(Province.is_national.desc(), Province.name))
    ).scalars().all()
    params = (
        await db.execute(select(DtiBetaParam).where(DtiBetaParam.year == year))
    ).scalars().all()
    param_by_pid = {p.province_id: p for p in params}

    vn_prov = next((p for p in provinces if p.is_national), None)
    vn_param = param_by_pid.get(vn_prov.id) if vn_prov else None

    rows: list[DtiProvinceRow] = []
    for prov in provinces:
        if prov.is_national:
            continue
        p_row = param_by_pid.get(prov.id)
        rows.append(
            DtiProvinceRow(
                province_code=prov.code,
                province_name=prov.name,
                dti_value=Decimal(p_row.dti_value) if p_row and p_row.dti_value is not None else None,
                beta_calculated=Decimal(p_row.beta_calculated) if p_row and p_row.beta_calculated is not None else None,
            )
        )

    return DtiBetaYearResponse(
        year=year,
        dti_vn_average=Decimal(vn_param.dti_value) if vn_param and vn_param.dti_value is not None else None,
        beta_vn_input=Decimal(vn_param.beta_vn_input) if vn_param and vn_param.beta_vn_input is not None else None,
        provinces=rows,
    )


@router.put("/dti-beta/{year}", response_model=DtiBetaYearResponse)
async def update_dti_beta_year(
    year: int,
    payload: DtiBetaYearUpdateRequest,
    db: AsyncSession = Depends(get_db),
) -> DtiBetaYearResponse:
    provinces = (
        await db.execute(select(Province).where(Province.is_active.is_(True)))
    ).scalars().all()
    by_code = {p.code: p for p in provinces}
    vn_prov = next((p for p in provinces if p.is_national), None)
    if vn_prov is None:
        raise HTTPException(status_code=500, detail="Thiếu bản ghi Việt Nam (VN) trong bảng provinces.")

    existing_rows = (
        await db.execute(select(DtiBetaParam).where(DtiBetaParam.year == year))
    ).scalars().all()
    existing_by_pid = {r.province_id: r for r in existing_rows}

    dti_map: dict[str, Decimal] = {}
    for prov in provinces:
        if prov.is_national:
            continue
        existing_row = existing_by_pid.get(prov.id)
        if existing_row is not None and existing_row.dti_value is not None:
            dti_map[prov.code] = Decimal(existing_row.dti_value)

    updated_codes: set[str] = set()
    invalid_codes: list[str] = []
    for item in payload.provinces:
        code = item.province_code.upper()
        prov = by_code.get(code)
        if prov is None or prov.is_national:
            invalid_codes.append(item.province_code)
            continue
        updated_codes.add(code)
        if item.dti_value is None:
            dti_map.pop(code, None)
        else:
            dti_map[code] = item.dti_value

    if invalid_codes:
        raise HTTPException(
            status_code=400,
            detail=f"Mã tỉnh/thành phố không hợp lệ: {', '.join(sorted(set(invalid_codes)))}.",
        )

    if not dti_map:
        raise HTTPException(status_code=400, detail="Cần nhập DTI cho ít nhất 1 tỉnh/thành phố.")

    dti_vn, betas = KtsCalculationEngine.calculate_provincial_betas(dti_map, payload.beta_vn_input)

    vn_row = existing_by_pid.get(vn_prov.id)
    if vn_row is None:
        vn_row = DtiBetaParam(province_id=vn_prov.id, year=year)
        db.add(vn_row)
    vn_row.dti_value = dti_vn
    vn_row.beta_vn_input = payload.beta_vn_input
    vn_row.beta_calculated = payload.beta_vn_input

    for prov in provinces:
        if prov.is_national:
            continue
        if prov.code not in updated_codes and prov.id not in existing_by_pid:
            continue
        p_row = existing_by_pid.get(prov.id)
        if p_row is None:
            p_row = DtiBetaParam(province_id=prov.id, year=year)
            db.add(p_row)
        p_row.dti_value = dti_map.get(prov.code)
        p_row.beta_vn_input = None
        p_row.beta_calculated = betas.get(prov.code)

    await db.commit()
    return await get_dti_beta_year(year, db)


@router.get("/ict-spending/{year}", response_model=IctSpendingYearResponse)
async def get_ict_spending_year(
    year: int,
    province_code: str = Query(default="HCM"),
    db: AsyncSession = Depends(get_db),
) -> IctSpendingYearResponse:
    provinces = (await db.execute(select(Province).where(Province.is_active.is_(True)))).scalars().all()
    by_code = {p.code: p for p in provinces}
    prov = by_code.get(province_code.upper())
    vn_prov = next((p for p in provinces if p.is_national), None)
    if prov is None or vn_prov is None:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy tỉnh/thành phố '{province_code}'.")

    sectors = (
        await db.execute(select(Sector).where(Sector.is_active.is_(True)).order_by(Sector.display_order, Sector.id))
    ).scalars().all()

    vn_rows = (
        await db.execute(select(IctSpendingParam).where(IctSpendingParam.province_id == vn_prov.id, IctSpendingParam.year == year))
    ).scalars().all()
    vn_by_sid = {r.sector_id: r for r in vn_rows}

    prov_rows = (
        await db.execute(select(IctSpendingParam).where(IctSpendingParam.province_id == prov.id, IctSpendingParam.year == year))
    ).scalars().all()
    prov_by_sid = {r.sector_id: r for r in prov_rows}

    result_rows: list[IctProvinceSectorRow] = []
    for sec in sectors:
        vn_r = vn_by_sid.get(sec.id)
        p_r = prov_by_sid.get(sec.id)
        ict_vn = Decimal("100") if sec.is_core_ict else (Decimal(vn_r.ict_national_rate) if vn_r and vn_r.ict_national_rate is not None else None)
        conv = Decimal("1") if sec.is_core_ict else (Decimal(p_r.conversion_factor) if p_r and p_r.conversion_factor is not None else None)
        ict_prov = (
            Decimal("100")
            if sec.is_core_ict
            else (
                ict_vn
                if prov.is_national
                else (Decimal(p_r.ict_province_rate) if p_r and p_r.ict_province_rate is not None else None)
            )
        )
        result_rows.append(
            IctProvinceSectorRow(
                sector_code=sec.code,
                sector_name=sec.name,
                is_core_ict=sec.is_core_ict,
                ict_national_rate=ict_vn,
                conversion_factor=conv,
                ict_province_rate=ict_prov,
            )
        )

    return IctSpendingYearResponse(
        year=year,
        province_code=prov.code,
        province_name=prov.name,
        rows=result_rows,
    )


@router.put("/ict-spending/{year}", response_model=IctSpendingYearResponse)
async def update_ict_spending_year(
    year: int,
    payload: IctSpendingYearUpdateRequest,
    db: AsyncSession = Depends(get_db),
) -> IctSpendingYearResponse:
    provinces = (await db.execute(select(Province).where(Province.is_active.is_(True)))).scalars().all()
    by_code = {p.code: p for p in provinces}
    prov = by_code.get(payload.province_code.upper())
    vn_prov = next((p for p in provinces if p.is_national), None)
    if prov is None or vn_prov is None:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy tỉnh/thành phố '{payload.province_code}'.")

    sectors = (await db.execute(select(Sector).where(Sector.is_active.is_(True)))).scalars().all()
    sec_by_code = {s.code: s for s in sectors}
    sec_by_id = {s.id: s for s in sectors}

    invalid_sectors = [item.sector_code for item in payload.rows if item.sector_code.upper() not in sec_by_code]
    if invalid_sectors:
        raise HTTPException(
            status_code=400,
            detail=f"Mã ngành không hợp lệ: {', '.join(sorted(set(invalid_sectors)))}.",
        )

    vn_rows = (
        await db.execute(select(IctSpendingParam).where(IctSpendingParam.province_id == vn_prov.id, IctSpendingParam.year == year))
    ).scalars().all()
    vn_by_sid = {r.sector_id: r for r in vn_rows}

    prov_rows = (
        await db.execute(select(IctSpendingParam).where(IctSpendingParam.province_id == prov.id, IctSpendingParam.year == year))
    ).scalars().all()
    prov_by_sid = {r.sector_id: r for r in prov_rows}

    updated_national_rates: dict[int, Decimal | None] = {}

    for item in payload.rows:
        sec = sec_by_code[item.sector_code.upper()]

        # Cập nhật tỷ lệ cả nước nếu có gửi lên hoặc đang chỉnh VN
        vn_row = vn_by_sid.get(sec.id)
        if item.ict_national_rate is not None or sec.is_core_ict or prov.is_national:
            if vn_row is None:
                vn_row = IctSpendingParam(province_id=vn_prov.id, sector_id=sec.id, year=year)
                db.add(vn_row)
                vn_by_sid[sec.id] = vn_row
            vn_rate = Decimal("100") if sec.is_core_ict else item.ict_national_rate
            vn_row.ict_national_rate = vn_rate
            vn_row.conversion_factor = Decimal("1")
            vn_row.ict_province_rate = vn_rate
            updated_national_rates[sec.id] = vn_rate

        effective_vn_rate = (
            Decimal("100")
            if sec.is_core_ict
            else (
                item.ict_national_rate
                if item.ict_national_rate is not None or prov.is_national
                else (Decimal(vn_row.ict_national_rate) if vn_row and vn_row.ict_national_rate is not None else None)
            )
        )

        if not prov.is_national:
            p_row = prov_by_sid.get(sec.id)
            if p_row is None:
                p_row = IctSpendingParam(province_id=prov.id, sector_id=sec.id, year=year)
                db.add(p_row)
                prov_by_sid[sec.id] = p_row
            conv = Decimal("1") if sec.is_core_ict else item.conversion_factor
            p_row.conversion_factor = conv
            p_row.ict_national_rate = effective_vn_rate
            p_row.ict_province_rate = KtsCalculationEngine.calculate_ict_rate(
                effective_vn_rate, conv, sec.is_core_ict
            )

    if updated_national_rates:
        dep_stmt = select(IctSpendingParam).where(
            IctSpendingParam.year == year,
            IctSpendingParam.sector_id.in_(list(updated_national_rates.keys())),
            IctSpendingParam.province_id != vn_prov.id,
        )
        if not prov.is_national:
            dep_stmt = dep_stmt.where(IctSpendingParam.province_id != prov.id)
        dependent_rows = (await db.execute(dep_stmt)).scalars().all()
        for dep_row in dependent_rows:
            sec = sec_by_id.get(dep_row.sector_id)
            if sec is None:
                continue
            new_vn_rate = updated_national_rates[dep_row.sector_id]
            dep_conv = Decimal("1") if sec.is_core_ict else (
                Decimal(dep_row.conversion_factor) if dep_row.conversion_factor is not None else None
            )
            dep_row.ict_national_rate = new_vn_rate
            dep_row.ict_province_rate = KtsCalculationEngine.calculate_ict_rate(
                new_vn_rate, dep_conv, sec.is_core_ict
            )

    await db.commit()
    return await get_ict_spending_year(year=year, province_code=prov.code, db=db)


@router.get("/sectors", response_model=list[SectorOut])
async def list_sectors(db: AsyncSession = Depends(get_db)) -> list[SectorOut]:
    sectors = (await db.execute(select(Sector).order_by(Sector.display_order, Sector.id))).scalars().all()
    return [
        SectorOut(
            id=s.id,
            code=s.code,
            name=s.name,
            is_core_ict=s.is_core_ict,
            display_order=s.display_order,
            is_active=s.is_active,
        )
        for s in sectors
    ]


@router.post("/sectors", response_model=SectorOut, status_code=status.HTTP_201_CREATED)
async def create_sector(payload: SectorCreateRequest, db: AsyncSession = Depends(get_db)) -> SectorOut:
    code = payload.code.strip().upper()
    existing = (await db.execute(select(Sector).where(Sector.code == code))).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail=f"Mã ngành '{code}' đã tồn tại.")
    sector = Sector(
        code=code,
        name=payload.name.strip(),
        is_core_ict=payload.is_core_ict,
        display_order=payload.display_order,
        is_active=payload.is_active,
    )
    db.add(sector)
    await db.commit()
    await db.refresh(sector)
    return SectorOut(
        id=sector.id,
        code=sector.code,
        name=sector.name,
        is_core_ict=sector.is_core_ict,
        display_order=sector.display_order,
        is_active=sector.is_active,
    )


@router.put("/sectors/{sector_id}", response_model=SectorOut)
async def update_sector(sector_id: int, payload: SectorUpdateRequest, db: AsyncSession = Depends(get_db)) -> SectorOut:
    sector = (await db.execute(select(Sector).where(Sector.id == sector_id))).scalar_one_or_none()
    if sector is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy ngành.")
    if payload.name is not None:
        sector.name = payload.name.strip()
    if payload.is_core_ict is not None:
        sector.is_core_ict = payload.is_core_ict
    if payload.display_order is not None:
        sector.display_order = payload.display_order
    if payload.is_active is not None:
        sector.is_active = payload.is_active
    await db.commit()
    await db.refresh(sector)
    return SectorOut(
        id=sector.id,
        code=sector.code,
        name=sector.name,
        is_core_ict=sector.is_core_ict,
        display_order=sector.display_order,
        is_active=sector.is_active,
    )


@router.delete("/sectors/{sector_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_sector(sector_id: int, db: AsyncSession = Depends(get_db)) -> None:
    sector = (await db.execute(select(Sector).where(Sector.id == sector_id))).scalar_one_or_none()
    if sector is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy ngành.")
    sector.is_active = False
    await db.commit()


def _to_admin_user_out(user: User) -> AdminUserOut:
    return AdminUserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        province_code=user.province.code if user.province else None,
        province_name=user.province.name if user.province else None,
        is_active=user.is_active,
    )


@router.get("/users", response_model=AdminUsersListResponse)
async def list_users(db: AsyncSession = Depends(get_db)) -> AdminUsersListResponse:
    users = (
        await db.execute(
            select(User).options(selectinload(User.province)).order_by(User.province_id.is_not(None), User.id.asc())
        )
    ).scalars().all()
    provinces = (
        await db.execute(
            select(Province).where(Province.is_active.is_(True)).order_by(Province.is_national.desc(), Province.name.asc())
        )
    ).scalars().all()
    return AdminUsersListResponse(
        users=[_to_admin_user_out(u) for u in users],
        provinces=[
            AdminProvinceOption(code=p.code, name=p.name, is_national=p.is_national)
            for p in provinces
        ],
    )


@router.patch("/users/{user_id}", response_model=AdminUserOut)
async def update_user_access(
    user_id: int,
    payload: AdminUserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AdminUserOut:
    user = (
        await db.execute(select(User).options(selectinload(User.province)).where(User.id == user_id))
    ).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")

    if user.id == current_user.id:
        if payload.is_active is False:
            raise HTTPException(status_code=400, detail="Không thể tự khóa tài khoản quản trị của chính bạn.")
        if payload.role is not None and payload.role != UserRole.LAB_ADMIN:
            raise HTTPException(status_code=400, detail="Không thể tự hạ quyền quản trị của chính bạn.")

    old_is_active = user.is_active
    old_role = user.role
    old_province_id = user.province_id

    if payload.clear_province:
        user.province_id = None
        user.province = None
    elif payload.province_code is not None:
        code = payload.province_code.strip().upper()
        if not code:
            user.province_id = None
            user.province = None
        else:
            prov = (
                await db.execute(select(Province).where(Province.code == code, Province.is_active.is_(True)))
            ).scalar_one_or_none()
            if prov is None:
                raise HTTPException(status_code=404, detail=f"Không tìm thấy đơn vị '{payload.province_code}'.")
            user.province_id = prov.id
            user.province = prov

    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active

    if (
        (old_is_active and not user.is_active)
        or (user.role != old_role)
        or (user.province_id != old_province_id)
    ):
        user.token_version = (user.token_version or 1) + 1

    await db.commit()
    refreshed = (
        await db.execute(
            select(User)
            .options(selectinload(User.province))
            .where(User.id == user_id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one()
    return _to_admin_user_out(refreshed)

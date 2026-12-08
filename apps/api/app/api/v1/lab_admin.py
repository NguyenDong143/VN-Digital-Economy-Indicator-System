from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import require_role
from app.db.models import DtiBetaParam, IctSpendingParam, Province, Sector, User, UserRole
from app.db.session import get_db
from app.schemas.admin import (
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

    dti_map: dict[str, Decimal] = {}
    for item in payload.provinces:
        code = item.province_code.upper()
        if code in by_code and not by_code[code].is_national and item.dti_value is not None:
            dti_map[code] = item.dti_value

    if not dti_map:
        raise HTTPException(status_code=400, detail="Cần nhập DTI cho ít nhất 1 tỉnh/thành phố.")

    dti_vn, betas = KtsCalculationEngine.calculate_provincial_betas(dti_map, payload.beta_vn_input)

    existing_rows = (
        await db.execute(select(DtiBetaParam).where(DtiBetaParam.year == year))
    ).scalars().all()
    existing_by_pid = {r.province_id: r for r in existing_rows}

    vn_row = existing_by_pid.get(vn_prov.id)
    if vn_row is None:
        vn_row = DtiBetaParam(province_id=vn_prov.id, year=year)
        db.add(vn_row)
    vn_row.dti_value = dti_vn
    vn_row.beta_vn_input = payload.beta_vn_input
    vn_row.beta_calculated = payload.beta_vn_input

    for item in payload.provinces:
        code = item.province_code.upper()
        prov = by_code.get(code)
        if prov is None or prov.is_national:
            continue
        p_row = existing_by_pid.get(prov.id)
        if p_row is None:
            p_row = DtiBetaParam(province_id=prov.id, year=year)
            db.add(p_row)
        p_row.dti_value = item.dti_value
        p_row.beta_vn_input = None
        p_row.beta_calculated = betas.get(code)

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

    vn_rows = (
        await db.execute(select(IctSpendingParam).where(IctSpendingParam.province_id == vn_prov.id, IctSpendingParam.year == year))
    ).scalars().all()
    vn_by_sid = {r.sector_id: r for r in vn_rows}

    prov_rows = (
        await db.execute(select(IctSpendingParam).where(IctSpendingParam.province_id == prov.id, IctSpendingParam.year == year))
    ).scalars().all()
    prov_by_sid = {r.sector_id: r for r in prov_rows}

    for item in payload.rows:
        sec = sec_by_code.get(item.sector_code.upper())
        if sec is None:
            continue

        # Cập nhật tỷ lệ cả nước nếu có gửi lên hoặc đang chỉnh VN
        vn_row = vn_by_sid.get(sec.id)
        if item.ict_national_rate is not None or sec.is_core_ict:
            if vn_row is None:
                vn_row = IctSpendingParam(province_id=vn_prov.id, sector_id=sec.id, year=year)
                db.add(vn_row)
                vn_by_sid[sec.id] = vn_row
            vn_rate = Decimal("100") if sec.is_core_ict else item.ict_national_rate
            vn_row.ict_national_rate = vn_rate
            vn_row.conversion_factor = Decimal("1")
            vn_row.ict_province_rate = vn_rate

        effective_vn_rate = (
            Decimal("100")
            if sec.is_core_ict
            else (
                item.ict_national_rate
                if item.ict_national_rate is not None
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

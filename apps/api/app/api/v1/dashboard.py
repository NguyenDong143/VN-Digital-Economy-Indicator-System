from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import assert_province_read_access, require_approved_user
from app.db.models import MacroInput, PeriodType, Province, Sector, User, UserRole
from app.db.session import get_db
from app.schemas.dashboard import (
    DashboardCompareResponse,
    DashboardTimeseriesResponse,
    NationalDashboardResponse,
    NationalQuarterSlice,
    ProvinceOption,
    ProvinceTimeseries,
    TimeseriesPoint,
)
from app.services.dashboard_service import (
    compute_period_from_bundle,
    compute_province_dashboard,
    load_province_data_bundle,
)

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def _is_forecast_period(year: int, period_type: PeriodType, quarter: int) -> bool:
    if year > settings.FORECAST_START_YEAR:
        return True
    if year == settings.FORECAST_START_YEAR and (
        period_type == PeriodType.YEAR or quarter >= settings.FORECAST_START_QUARTER
    ):
        return True
    return False


@router.get("/provinces", response_model=list[ProvinceOption])
async def list_provinces(
    current_user: User = Depends(require_approved_user),
    db: AsyncSession = Depends(get_db),
) -> list[ProvinceOption]:
    stmt = select(Province).where(Province.is_active.is_(True)).order_by(Province.is_national.desc(), Province.name)
    if current_user.role != UserRole.LAB_ADMIN:
        allowed_codes = {"VN"}
        if current_user.province is not None:
            allowed_codes.add(current_user.province.code)
        stmt = stmt.where(Province.code.in_(allowed_codes))
    provinces = (await db.execute(stmt)).scalars().all()
    has_data_ids = set(
        (await db.execute(select(MacroInput.province_id).distinct())).scalars().all()
    )
    return [
        ProvinceOption(
            code=p.code,
            name=p.name,
            is_national=p.is_national,
            has_data=p.id in has_data_ids,
        )
        for p in provinces
    ]


@router.get("/national", response_model=NationalDashboardResponse)
async def get_national_dashboard(
    province_code: str = Query(default="VN"),
    period_type: PeriodType = Query(default=PeriodType.QUARTER),
    year: int = Query(default=2026, ge=2000, le=2100),
    quarter: int = Query(default=2, ge=0, le=4),
    current_user: User = Depends(require_approved_user),
    db: AsyncSession = Depends(get_db),
) -> NationalDashboardResponse:
    if period_type == PeriodType.QUARTER and quarter not in (1, 2, 3, 4):
        raise HTTPException(status_code=400, detail="Khi chọn kỳ Quý, quarter phải từ 1 đến 4.")
    effective_quarter = 0 if period_type == PeriodType.YEAR else quarter

    norm_code = province_code.strip().upper() or "VN"
    assert_province_read_access(current_user, norm_code)

    vn_prov = (
        await db.execute(select(Province).where(Province.code == norm_code, Province.is_active.is_(True)))
    ).scalar_one_or_none()
    if vn_prov is None:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy đơn vị '{norm_code}'.")

    sectors = (
        await db.execute(select(Sector).where(Sector.is_active.is_(True)).order_by(Sector.display_order, Sector.id))
    ).scalars().all()

    bundle = await load_province_data_bundle(db, vn_prov, sectors)
    selected = compute_period_from_bundle(bundle, vn_prov, sectors, period_type, year, effective_quarter)

    # All quarters Q1..Q4 for the selected year and previous year
    quarters: list[NationalQuarterSlice] = []
    quarters_prev: list[NationalQuarterSlice] = []
    for target_year, dest in ((year, quarters), (year - 1, quarters_prev)):
        for q in (1, 2, 3, 4):
            q_item = compute_period_from_bundle(bundle, vn_prov, sectors, PeriodType.QUARTER, target_year, q)
            if q_item["macro"]["total_go"] > 0:
                is_fc = _is_forecast_period(target_year, PeriodType.QUARTER, q)
                dest.append(
                    NationalQuarterSlice(
                        label=f"Q{q}/{target_year}" + ("*" if is_fc else ""),
                        period_type=PeriodType.QUARTER,
                        year=target_year,
                        quarter=q,
                        is_forecast=is_fc,
                        macro=q_item["macro"],
                        kts=q_item["kts"],
                    )
                )

    annual_item = compute_period_from_bundle(bundle, vn_prov, sectors, PeriodType.YEAR, year, 0)
    annual_slice = (
        NationalQuarterSlice(
            label=f"Cả năm {year}" + ("*" if _is_forecast_period(year, PeriodType.YEAR, 0) else ""),
            period_type=PeriodType.YEAR,
            year=year,
            quarter=0,
            is_forecast=_is_forecast_period(year, PeriodType.YEAR, 0),
            macro=annual_item["macro"],
            kts=annual_item["kts"],
        )
        if annual_item["macro"]["total_go"] > 0
        else None
    )

    quarterly_series: list[NationalQuarterSlice] = []
    for yr, qtr in bundle.quarterly_periods:
        item = compute_period_from_bundle(bundle, vn_prov, sectors, PeriodType.QUARTER, yr, qtr)
        is_fc = _is_forecast_period(yr, PeriodType.QUARTER, qtr)
        quarterly_series.append(
            NationalQuarterSlice(
                label=f"Q{qtr}/{yr}" + ("*" if is_fc else ""),
                period_type=PeriodType.QUARTER,
                year=yr,
                quarter=qtr,
                is_forecast=is_fc,
                macro=item["macro"],
                kts=item["kts"],
            )
        )

    return NationalDashboardResponse(
        period_type=period_type,
        year=year,
        quarter=effective_quarter,
        is_forecast=_is_forecast_period(year, period_type, effective_quarter),
        available_years=bundle.available_years,
        selected=selected,
        quarters=quarters,
        quarters_prev=quarters_prev,
        annual=annual_slice,
        quarterly_series=quarterly_series,
    )


@router.get("/compare", response_model=DashboardCompareResponse)
async def compare_dashboard(
    base: str = Query(default="VN"),
    targets: str = Query(default=""),
    period_type: PeriodType = Query(default=PeriodType.QUARTER),
    year: int = Query(default=2026, ge=2000, le=2100),
    quarter: int = Query(default=2, ge=0, le=4),
    current_user: User = Depends(require_approved_user),
    db: AsyncSession = Depends(get_db),
) -> DashboardCompareResponse:
    if period_type == PeriodType.QUARTER and quarter not in (1, 2, 3, 4):
        raise HTTPException(status_code=400, detail="Khi chọn kỳ Quý, quarter phải từ 1 đến 4.")
    effective_quarter = 0 if period_type == PeriodType.YEAR else quarter

    target_codes = [c.strip().upper() for c in targets.split(",") if c.strip()]
    all_codes = [base.strip().upper(), *target_codes]
    if len(all_codes) > 10:
        raise HTTPException(status_code=400, detail="Chỉ cho phép so sánh tối đa 10 đơn vị trong một lần truy vấn.")
    for code in all_codes:
        assert_province_read_access(current_user, code)

    provinces = (
        await db.execute(select(Province).where(Province.code.in_(all_codes), Province.is_active.is_(True)))
    ).scalars().all()
    by_code = {p.code: p for p in provinces}

    base_prov = by_code.get(base.strip().upper())
    if base_prov is None:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy đơn vị gốc '{base}'.")

    sectors = (
        await db.execute(select(Sector).where(Sector.is_active.is_(True)).order_by(Sector.display_order, Sector.id))
    ).scalars().all()

    base_item = await compute_province_dashboard(db, base_prov, sectors, period_type, year, effective_quarter)
    target_items = []
    for code in target_codes:
        prov = by_code.get(code)
        if prov is None:
            raise HTTPException(status_code=404, detail=f"Không tìm thấy tỉnh/thành phố '{code}'.")
        target_items.append(
            await compute_province_dashboard(db, prov, sectors, period_type, year, effective_quarter)
        )

    return DashboardCompareResponse(
        period_type=period_type,
        year=year,
        quarter=effective_quarter,
        base=base_item,
        targets=target_items,
    )


@router.get("/timeseries", response_model=DashboardTimeseriesResponse)
async def get_timeseries(
    codes: str = Query(default="VN"),
    period_type: PeriodType = Query(default=PeriodType.QUARTER),
    current_user: User = Depends(require_approved_user),
    db: AsyncSession = Depends(get_db),
) -> DashboardTimeseriesResponse:
    req_codes = [c.strip().upper() for c in codes.split(",") if c.strip()]
    if len(req_codes) > 10:
        raise HTTPException(status_code=400, detail="Chỉ cho phép truy vấn chuỗi thời gian tối đa 10 đơn vị mỗi lần.")
    for code in req_codes:
        assert_province_read_access(current_user, code)
    provinces = (
        await db.execute(select(Province).where(Province.code.in_(req_codes), Province.is_active.is_(True)))
    ).scalars().all()
    by_code = {p.code: p for p in provinces}

    sectors = (
        await db.execute(select(Sector).where(Sector.is_active.is_(True)).order_by(Sector.display_order, Sector.id))
    ).scalars().all()

    series: list[ProvinceTimeseries] = []
    for code in req_codes:
        prov = by_code.get(code)
        if prov is None:
            continue

        bundle = await load_province_data_bundle(db, prov, sectors)
        periods = (
            [(yr, 0) for yr in bundle.available_years if (PeriodType.YEAR, yr, 0) in bundle.macro_by_period]
            if period_type == PeriodType.YEAR
            else bundle.quarterly_periods
        )

        points: list[TimeseriesPoint] = []
        for yr, qtr in periods:
            item = compute_period_from_bundle(bundle, prov, sectors, period_type, yr, qtr)
            label = str(yr) if period_type == PeriodType.YEAR else f"Q{qtr}/{yr}"
            points.append(
                TimeseriesPoint(
                    label=label,
                    year=yr,
                    quarter=qtr,
                    total_go=item["macro"]["total_go"],
                    grdp=item["macro"]["grdp"],
                    go_growth_yoy=item["macro"]["go_growth_yoy"],
                    grdp_growth_yoy=item["macro"]["grdp_growth_yoy"],
                    va_to_go_ratio=item["macro"]["va_to_go_ratio"],
                    go_kts_total=item["kts"]["go_kts_total"],
                    share_in_go_total=item["kts"]["share_in_go_total"],
                    scale_to_grdp_total=item["kts"]["scale_to_grdp_total"],
                )
            )
        series.append(
            ProvinceTimeseries(
                province_code=prov.code,
                province_name=prov.name,
                is_national=prov.is_national,
                points=points,
            )
        )

    return DashboardTimeseriesResponse(period_type=period_type, series=series)

from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    DtiBetaParam,
    EntryType,
    IctSpendingParam,
    MacroInput,
    PeriodType,
    Province,
    Sector,
)
from kts_core import KtsCalculationEngine

PeriodKey = tuple[PeriodType, int, int]
MacroPeriodMaps = tuple[dict[str, Decimal], dict[str, Decimal], Decimal]


@dataclass
class ProvinceDataBundle:
    macro_by_period: dict[PeriodKey, MacroPeriodMaps]
    beta_by_year: dict[int, Decimal]
    ict_rates_by_year: dict[int, dict[str, Decimal]]
    available_years: list[int]
    quarterly_periods: list[tuple[int, int]]


def _extract_macro_maps(
    rows: list[MacroInput],
    sector_id_to_code: dict[int, str],
) -> MacroPeriodMaps:
    go_map: dict[str, Decimal] = {}
    va_map: dict[str, Decimal] = {}
    tax = Decimal("0")

    for row in rows:
        if row.entry_type == EntryType.PRODUCT_TAX:
            tax = Decimal(row.va_value) if row.va_value is not None else Decimal("0")
        elif row.sector_id and row.sector_id in sector_id_to_code:
            code = sector_id_to_code[row.sector_id]
            if row.go_value is not None:
                go_map[code] = Decimal(row.go_value)
            if row.va_value is not None:
                va_map[code] = Decimal(row.va_value)

    return go_map, va_map, tax


def _extract_beta_value(province: Province, row: DtiBetaParam | None) -> Decimal | None:
    if row is None:
        return None
    if province.is_national:
        val = row.beta_vn_input if row.beta_vn_input is not None else row.beta_calculated
        return Decimal(val) if val is not None else None
    return Decimal(row.beta_calculated) if row.beta_calculated is not None else None


def _extract_ict_rates(
    province: Province,
    sectors: list[Sector],
    rows: list[IctSpendingParam],
) -> dict[str, Decimal]:
    sector_id_to_code = {s.id: s.code for s in sectors}
    rates: dict[str, Decimal] = {}
    for row in rows:
        code = sector_id_to_code.get(row.sector_id)
        if not code:
            continue
        if province.is_national:
            val = row.ict_national_rate if row.ict_national_rate is not None else row.ict_province_rate
        else:
            val = row.ict_province_rate
        if val is not None:
            rates[code] = Decimal(val)

    for sec in sectors:
        if sec.is_core_ict:
            rates[sec.code] = Decimal("100")
    return rates


def _assemble_province_item(
    province: Province,
    sectors: list[Sector],
    period_type: PeriodType,
    year: int,
    quarter: int,
    go_t: dict[str, Decimal],
    va_t: dict[str, Decimal],
    tax_t: Decimal,
    go_prev: dict[str, Decimal],
    va_prev: dict[str, Decimal],
    tax_prev: Decimal,
    beta_t: Decimal | None,
    ict_rates_t: dict[str, Decimal],
) -> dict[str, Any]:
    sector_dicts = [
        {"code": s.code, "name": s.name, "is_core_ict": s.is_core_ict}
        for s in sectors
    ]
    prev_year, prev_quarter = KtsCalculationEngine.resolve_previous_period(period_type, year, quarter)

    computed = KtsCalculationEngine.compute_period_metrics(
        sectors=sector_dicts,
        go_t=go_t,
        go_t_minus_1=go_prev,
        va_t=va_t,
        va_t_minus_1=va_prev,
        tax_t=tax_t,
        tax_t_minus_1=tax_prev,
        beta_t=beta_t,
        ict_rates_t=ict_rates_t,
    )

    warnings: list[str] = []
    if not go_t:
        warnings.append(f"Chưa có dữ liệu GO/VA của {province.name} cho kỳ {year}.")
    if not go_prev:
        prev_label = f"Năm {prev_year}" if period_type == PeriodType.YEAR else f"Quý {prev_quarter}/{prev_year}"
        warnings.append(f"Thiếu dữ liệu kỳ gốc ({prev_label}) nên chưa thể tính tăng trưởng và KTS lan tỏa.")
    if beta_t is None:
        warnings.append(f"Lab KTS chưa cấu hình hệ số Beta/DTI năm {year} cho {province.name}.")
    if not any(not s.is_core_ict and ict_rates_t.get(s.code, Decimal("0")) > 0 for s in sectors):
        warnings.append(f"Lab KTS chưa cấu hình tỷ lệ Chi tiêu ICT năm {year} cho {province.name}.")

    return {
        "province_code": province.code,
        "province_name": province.name,
        "is_national": province.is_national,
        "macro": computed["macro"],
        "kts": computed["kts"],
        "rankings": computed["rankings"],
        "sectors": computed["sectors"],
        "warnings": warnings,
    }


async def load_province_data_bundle(
    db: AsyncSession,
    province: Province,
    sectors: list[Sector],
) -> ProvinceDataBundle:
    """Tải toàn bộ dữ liệu Macro, DTI/Beta và ICT của một đơn vị trong 3 truy vấn."""
    sector_id_to_code = {s.id: s.code for s in sectors}

    macro_rows = (
        await db.execute(select(MacroInput).where(MacroInput.province_id == province.id))
    ).scalars().all()
    dti_rows = (
        await db.execute(select(DtiBetaParam).where(DtiBetaParam.province_id == province.id))
    ).scalars().all()
    ict_rows = (
        await db.execute(select(IctSpendingParam).where(IctSpendingParam.province_id == province.id))
    ).scalars().all()

    grouped_macro: dict[PeriodKey, list[MacroInput]] = defaultdict(list)
    years_set: set[int] = set()
    q_periods_set: set[tuple[int, int]] = set()
    for r in macro_rows:
        grouped_macro[(r.period_type, r.year, r.quarter)].append(r)
        years_set.add(r.year)
        if r.period_type == PeriodType.QUARTER:
            q_periods_set.add((r.year, r.quarter))

    macro_by_period = {
        key: _extract_macro_maps(rows, sector_id_to_code)
        for key, rows in grouped_macro.items()
    }

    beta_by_year: dict[int, Decimal] = {}
    for d_row in dti_rows:
        beta_val = _extract_beta_value(province, d_row)
        if beta_val is not None:
            beta_by_year[d_row.year] = beta_val

    grouped_ict: dict[int, list[IctSpendingParam]] = defaultdict(list)
    for i_row in ict_rows:
        grouped_ict[i_row.year].append(i_row)
    ict_rates_by_year = {
        yr: _extract_ict_rates(province, sectors, rows)
        for yr, rows in grouped_ict.items()
    }

    return ProvinceDataBundle(
        macro_by_period=macro_by_period,
        beta_by_year=beta_by_year,
        ict_rates_by_year=ict_rates_by_year,
        available_years=sorted(years_set),
        quarterly_periods=sorted(q_periods_set),
    )


def compute_period_from_bundle(
    bundle: ProvinceDataBundle,
    province: Province,
    sectors: list[Sector],
    period_type: PeriodType,
    year: int,
    quarter: int,
) -> dict[str, Any]:
    prev_year, prev_quarter = KtsCalculationEngine.resolve_previous_period(period_type, year, quarter)
    empty_maps: MacroPeriodMaps = ({}, {}, Decimal("0"))
    go_t, va_t, tax_t = bundle.macro_by_period.get((period_type, year, quarter), empty_maps)
    go_prev, va_prev, tax_prev = bundle.macro_by_period.get((period_type, prev_year, prev_quarter), empty_maps)
    beta_t = bundle.beta_by_year.get(year)
    ict_rates_t = bundle.ict_rates_by_year.get(year) or {
        sec.code: Decimal("100") for sec in sectors if sec.is_core_ict
    }

    return _assemble_province_item(
        province=province,
        sectors=sectors,
        period_type=period_type,
        year=year,
        quarter=quarter,
        go_t=go_t,
        va_t=va_t,
        tax_t=tax_t,
        go_prev=go_prev,
        va_prev=va_prev,
        tax_prev=tax_prev,
        beta_t=beta_t,
        ict_rates_t=ict_rates_t,
    )


async def compute_province_dashboard(
    db: AsyncSession,
    province: Province,
    sectors: list[Sector],
    period_type: PeriodType,
    year: int,
    quarter: int,
) -> dict[str, Any]:
    bundle = await load_province_data_bundle(db, province, sectors)
    return compute_period_from_bundle(bundle, province, sectors, period_type, year, quarter)

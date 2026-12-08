from decimal import Decimal

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import assert_province_write_access, get_current_user
from app.db.models import EntryType, MacroInput, PeriodType, Province, Sector, User
from app.db.session import get_db
from app.schemas.inputs import (
    ExcelImportPreviewResponse,
    ProvinceInputResponse,
    ProvinceInputUpdateRequest,
    SectorInputRow,
    TaxInputMode,
)
from app.services.excel_io import build_input_template_xlsx, parse_input_excel
from kts_core import KtsCalculationEngine

router = APIRouter(prefix="/inputs", tags=["Province Inputs & Excel IO"])


async def _get_province_or_404(db: AsyncSession, province_code: str) -> Province:
    prov = (
        await db.execute(select(Province).where(Province.code == province_code.upper(), Province.is_active.is_(True)))
    ).scalar_one_or_none()
    if prov is None:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy tỉnh/thành phố '{province_code}'.")
    return prov


async def _get_active_sectors(db: AsyncSession) -> list[Sector]:
    return list(
        (
            await db.execute(
                select(Sector).where(Sector.is_active.is_(True)).order_by(Sector.display_order, Sector.id)
            )
        )
        .scalars()
        .all()
    )


async def _build_input_response(
    db: AsyncSession,
    province: Province,
    sectors: list[Sector],
    period_type: PeriodType,
    year: int,
    quarter: int,
) -> ProvinceInputResponse:
    effective_quarter = 0 if period_type == PeriodType.YEAR else quarter
    rows = (
        await db.execute(
            select(MacroInput).where(
                MacroInput.province_id == province.id,
                MacroInput.period_type == period_type,
                MacroInput.year == year,
                MacroInput.quarter == effective_quarter,
            )
        )
    ).scalars().all()

    by_sector_id = {r.sector_id: r for r in rows if r.entry_type == EntryType.SECTOR and r.sector_id}
    tax_row = next((r for r in rows if r.entry_type == EntryType.PRODUCT_TAX), None)
    product_tax = Decimal(tax_row.va_value) if tax_row and tax_row.va_value is not None else None

    sector_rows: list[SectorInputRow] = []
    total_go = Decimal("0")
    total_sector_va = Decimal("0")
    for sec in sectors:
        entry = by_sector_id.get(sec.id)
        go_val = Decimal(entry.go_value) if entry and entry.go_value is not None else None
        va_val = Decimal(entry.va_value) if entry and entry.va_value is not None else None
        if go_val is not None:
            total_go += go_val
        if va_val is not None:
            total_sector_va += va_val
        sector_rows.append(
            SectorInputRow(
                sector_code=sec.code,
                sector_name=sec.name,
                is_core_ict=sec.is_core_ict,
                go_value=go_val,
                va_value=va_val,
            )
        )

    prev_year, prev_quarter = KtsCalculationEngine.resolve_previous_period(period_type, year, effective_quarter)
    prev_rows = (
        await db.execute(
            select(MacroInput.id).where(
                MacroInput.province_id == province.id,
                MacroInput.period_type == period_type,
                MacroInput.year == prev_year,
                MacroInput.quarter == prev_quarter,
                MacroInput.entry_type == EntryType.SECTOR,
                MacroInput.go_value.is_not(None),
            )
        )
    ).first()
    has_prev = prev_rows is not None
    prev_label = f"Năm {prev_year}" if period_type == PeriodType.YEAR else f"Quý {prev_quarter}/{prev_year}"
    warnings: list[str] = []
    if not has_prev:
        warnings.append(
            f"Chưa có dữ liệu kỳ gốc ({prev_label}). Cần nhập {prev_label} để tính KTS lan tỏa và tốc độ tăng trưởng."
        )

    grdp_total = total_sector_va + (product_tax or Decimal("0"))
    return ProvinceInputResponse(
        province_code=province.code,
        province_name=province.name,
        period_type=period_type,
        year=year,
        quarter=effective_quarter,
        sectors=sector_rows,
        product_tax=product_tax,
        total_go=total_go,
        total_sector_va=total_sector_va,
        grdp_total=grdp_total,
        has_prev_period_data=has_prev,
        prev_period_label=prev_label,
        warnings=warnings,
    )


async def _upsert_macro_inputs(
    db: AsyncSession,
    province: Province,
    sectors: list[Sector],
    period_type: PeriodType,
    year: int,
    quarter: int,
    sector_values: dict[str, tuple[Decimal | None, Decimal | None]],
    product_tax: Decimal | None,
    user_id: int,
) -> None:
    effective_quarter = 0 if period_type == PeriodType.YEAR else quarter
    sector_by_code = {s.code: s for s in sectors}

    existing_rows = (
        await db.execute(
            select(MacroInput).where(
                MacroInput.province_id == province.id,
                MacroInput.period_type == period_type,
                MacroInput.year == year,
                MacroInput.quarter == effective_quarter,
            )
        )
    ).scalars().all()
    existing_by_sector_id = {r.sector_id: r for r in existing_rows if r.entry_type == EntryType.SECTOR}
    existing_tax = next((r for r in existing_rows if r.entry_type == EntryType.PRODUCT_TAX), None)

    for code, (go_val, va_val) in sector_values.items():
        sec = sector_by_code.get(code)
        if sec is None:
            continue
        row = existing_by_sector_id.get(sec.id)
        if row is None:
            row = MacroInput(
                province_id=province.id,
                sector_id=sec.id,
                entry_type=EntryType.SECTOR,
                period_type=period_type,
                year=year,
                quarter=effective_quarter,
            )
            db.add(row)
        row.go_value = go_val
        row.va_value = va_val
        row.updated_by = user_id

    if existing_tax is None:
        existing_tax = MacroInput(
            province_id=province.id,
            sector_id=None,
            entry_type=EntryType.PRODUCT_TAX,
            period_type=period_type,
            year=year,
            quarter=effective_quarter,
        )
        db.add(existing_tax)
    existing_tax.go_value = None
    existing_tax.va_value = product_tax
    existing_tax.updated_by = user_id

    await db.commit()


@router.post("/{province_code}/auto-forecast")
async def auto_forecast_q3_q4(
    province_code: str,
    year: int = Query(default=2026, ge=2001, le=2100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Dự phóng Q3 & Q4 dựa trên hệ số tăng trưởng 6 tháng đầu năm (Q1+Q2) so với năm trước."""
    prov = await _get_province_or_404(db, province_code)
    assert_province_write_access(current_user, prov.code)
    sectors = await _get_active_sectors(db)

    q_curr_1 = await _build_input_response(db, prov, sectors, PeriodType.QUARTER, year, 1)
    q_curr_2 = await _build_input_response(db, prov, sectors, PeriodType.QUARTER, year, 2)
    q_curr_3 = await _build_input_response(db, prov, sectors, PeriodType.QUARTER, year, 3)
    q_curr_4 = await _build_input_response(db, prov, sectors, PeriodType.QUARTER, year, 4)
    q_prev_1 = await _build_input_response(db, prov, sectors, PeriodType.QUARTER, year - 1, 1)
    q_prev_2 = await _build_input_response(db, prov, sectors, PeriodType.QUARTER, year - 1, 2)
    q_prev_3 = await _build_input_response(db, prov, sectors, PeriodType.QUARTER, year - 1, 3)
    q_prev_4 = await _build_input_response(db, prov, sectors, PeriodType.QUARTER, year - 1, 4)

    def to_map(resp: ProvinceInputResponse) -> dict[str, tuple[Decimal | None, Decimal | None]]:
        return {r.sector_code: (r.go_value, r.va_value) for r in resp.sectors}

    m_c1, m_c2 = to_map(q_curr_1), to_map(q_curr_2)
    m_p1, m_p2, m_p3, m_p4 = to_map(q_prev_1), to_map(q_prev_2), to_map(q_prev_3), to_map(q_prev_4)

    q3_values: dict[str, tuple[Decimal | None, Decimal | None]] = {}
    q4_values: dict[str, tuple[Decimal | None, Decimal | None]] = {}
    curr_va_h1 = Decimal("0")
    prev_va_h1 = Decimal("0")
    for sec in sectors:
        c = sec.code
        curr_va_h1 += (m_c1[c][1] or Decimal("0")) + (m_c2[c][1] or Decimal("0"))
        prev_va_h1 += (m_p1[c][1] or Decimal("0")) + (m_p2[c][1] or Decimal("0"))
        go_base = (m_p1[c][0] or Decimal("0")) + (m_p2[c][0] or Decimal("0"))
        va_base = (m_p1[c][1] or Decimal("0")) + (m_p2[c][1] or Decimal("0"))
        f_go = ((m_c1[c][0] or Decimal("0")) + (m_c2[c][0] or Decimal("0"))) / go_base if go_base > 0 else Decimal("1")
        f_va = ((m_c1[c][1] or Decimal("0")) + (m_c2[c][1] or Decimal("0"))) / va_base if va_base > 0 else Decimal("1")

        p3_go, p3_va = m_p3[c]
        p4_go, p4_va = m_p4[c]
        q3_values[c] = (
            (p3_go * f_go).quantize(Decimal("0.01")) if p3_go is not None else None,
            (p3_va * f_va).quantize(Decimal("0.01")) if p3_va is not None else None,
        )
        q4_values[c] = (
            (p4_go * f_go).quantize(Decimal("0.01")) if p4_go is not None else None,
            (p4_va * f_va).quantize(Decimal("0.01")) if p4_va is not None else None,
        )

    f_va_total = (curr_va_h1 / prev_va_h1) if prev_va_h1 > 0 else Decimal("1")

    def resolve_forecast_tax(curr_tax: Decimal | None, prev_tax: Decimal | None) -> Decimal:
        if curr_tax is not None:
            return curr_tax
        if prev_tax is not None:
            return (prev_tax * f_va_total).quantize(Decimal("0.01"))
        return Decimal("0")

    q3_tax = resolve_forecast_tax(q_curr_3.product_tax, q_prev_3.product_tax)
    q4_tax = resolve_forecast_tax(q_curr_4.product_tax, q_prev_4.product_tax)

    await _upsert_macro_inputs(db, prov, sectors, PeriodType.QUARTER, year, 3, q3_values, q3_tax, current_user.id)
    await _upsert_macro_inputs(db, prov, sectors, PeriodType.QUARTER, year, 4, q4_values, q4_tax, current_user.id)
    return {"status": "ok", "message": f"Đã tự động tính dự phóng Q3 & Q4/{year}."}


@router.get("/template.xlsx")
async def download_template(
    province_code: str = Query(default="HCM"),
    period_type: PeriodType = Query(default=PeriodType.YEAR),
    year: int = Query(default=2025, ge=2000, le=2100),
    quarter: int = Query(default=0, ge=0, le=4),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    prov = await _get_province_or_404(db, province_code)
    assert_province_write_access(current_user, prov.code)
    effective_quarter = 0 if period_type == PeriodType.YEAR else quarter
    if period_type == PeriodType.QUARTER and effective_quarter not in (1, 2, 3, 4):
        raise HTTPException(status_code=400, detail="quarter phải từ 1 đến 4.")

    sectors = await _get_active_sectors(db)
    current = await _build_input_response(db, prov, sectors, period_type, year, effective_quarter)

    xlsx_bytes = build_input_template_xlsx(
        sectors=[{"code": s.code, "name": s.name} for s in sectors],
        province_name=prov.name,
        period_type=period_type,
        year=year,
        quarter=effective_quarter,
        existing_go={r.sector_code: r.go_value for r in current.sectors},
        existing_va={r.sector_code: r.va_value for r in current.sectors},
        product_tax=current.product_tax,
    )
    filename = f"VN_KTS_Template_{prov.code}_{year}" + (f"_Q{effective_quarter}" if effective_quarter else "") + ".xlsx"
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{province_code}", response_model=ProvinceInputResponse)
async def get_province_inputs(
    province_code: str,
    period_type: PeriodType = Query(default=PeriodType.YEAR),
    year: int = Query(default=2025, ge=2000, le=2100),
    quarter: int = Query(default=0, ge=0, le=4),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProvinceInputResponse:
    prov = await _get_province_or_404(db, province_code)
    assert_province_write_access(current_user, prov.code)
    if period_type == PeriodType.QUARTER and quarter not in (1, 2, 3, 4):
        raise HTTPException(status_code=400, detail="quarter phải từ 1 đến 4.")
    sectors = await _get_active_sectors(db)
    return await _build_input_response(db, prov, sectors, period_type, year, quarter)


@router.put("/{province_code}", response_model=ProvinceInputResponse)
async def update_province_inputs(
    province_code: str,
    payload: ProvinceInputUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProvinceInputResponse:
    prov = await _get_province_or_404(db, province_code)
    assert_province_write_access(current_user, prov.code)
    if payload.period_type == PeriodType.QUARTER and payload.quarter not in (1, 2, 3, 4):
        raise HTTPException(status_code=400, detail="quarter phải từ 1 đến 4.")

    sectors = await _get_active_sectors(db)
    sector_values = {item.sector_code.upper(): (item.go_value, item.va_value) for item in payload.sectors}
    total_sector_va = sum((va or Decimal("0")) for _, va in sector_values.values())

    if payload.tax_input_mode == TaxInputMode.TARGET_GRDP:
        if payload.grdp_target is None:
            raise HTTPException(status_code=400, detail="Vui lòng nhập Tổng GRDP khi chọn chế độ tính ngược Thuế sản phẩm.")
        computed_tax = payload.grdp_target - total_sector_va
        if computed_tax < 0:
            raise HTTPException(
                status_code=400,
                detail="Tổng GRDP mục tiêu nhỏ hơn tổng VA 22 ngành (Thuế sản phẩm bị âm). Vui lòng kiểm tra lại.",
            )
        product_tax = computed_tax
    else:
        product_tax = payload.product_tax

    await _upsert_macro_inputs(
        db=db,
        province=prov,
        sectors=sectors,
        period_type=payload.period_type,
        year=payload.year,
        quarter=payload.quarter,
        sector_values=sector_values,
        product_tax=product_tax,
        user_id=current_user.id,
    )
    return await _build_input_response(db, prov, sectors, payload.period_type, payload.year, payload.quarter)


@router.post("/{province_code}/import", response_model=ExcelImportPreviewResponse)
async def import_province_excel(
    province_code: str,
    period_type: PeriodType = Query(default=PeriodType.YEAR),
    year: int = Query(default=2025, ge=2000, le=2100),
    quarter: int = Query(default=0, ge=0, le=4),
    commit: bool = Query(default=False),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExcelImportPreviewResponse:
    prov = await _get_province_or_404(db, province_code)
    assert_province_write_access(current_user, prov.code)
    effective_quarter = 0 if period_type == PeriodType.YEAR else quarter
    if period_type == PeriodType.QUARTER and effective_quarter not in (1, 2, 3, 4):
        raise HTTPException(status_code=400, detail="quarter phải từ 1 đến 4.")

    file_bytes = await file.read()
    sectors = await _get_active_sectors(db)
    sector_dicts = [{"code": s.code, "name": s.name, "is_core_ict": s.is_core_ict} for s in sectors]
    parsed, product_tax, errors, warnings = parse_input_excel(file_bytes, sector_dicts)

    preview_rows: list[SectorInputRow] = []
    total_go = Decimal("0")
    total_sector_va = Decimal("0")
    for sec in sectors:
        go_val, va_val = parsed.get(sec.code, (None, None))
        if go_val is not None:
            total_go += go_val
        if va_val is not None:
            total_sector_va += va_val
        preview_rows.append(
            SectorInputRow(
                sector_code=sec.code,
                sector_name=sec.name,
                is_core_ict=sec.is_core_ict,
                go_value=go_val,
                va_value=va_val,
            )
        )

    committed = False
    if commit and not errors:
        await _upsert_macro_inputs(
            db=db,
            province=prov,
            sectors=sectors,
            period_type=period_type,
            year=year,
            quarter=effective_quarter,
            sector_values=parsed,
            product_tax=product_tax,
            user_id=current_user.id,
        )
        committed = True

    return ExcelImportPreviewResponse(
        province_code=prov.code,
        period_type=period_type,
        year=year,
        quarter=effective_quarter,
        committed=committed,
        sectors=preview_rows,
        product_tax=product_tax,
        total_go=total_go,
        total_sector_va=total_sector_va,
        grdp_total=total_sector_va + (product_tax or Decimal("0")),
        errors=errors,
        warnings=warnings,
    )

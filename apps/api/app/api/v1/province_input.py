from decimal import Decimal

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.security import assert_province_write_access, get_current_user
from app.db.models import EntryType, MacroInput, PeriodType, Province, Sector, User, utcnow
from app.db.session import get_db
from app.schemas.inputs import (
    AutoForecastResponse,
    ExcelImportPreviewResponse,
    ForecastQuarterPreview,
    ProvinceInputResponse,
    ProvinceInputUpdateRequest,
    SectorInputRow,
    TaxInputMode,
)
from app.services.excel_io import (
    PRODUCT_TAX_CODE,
    build_input_template_xlsx,
    parse_input_excel,
    read_and_validate_excel_upload,
)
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
            select(MacroInput)
            .where(
                MacroInput.province_id == province.id,
                MacroInput.period_type == period_type,
                MacroInput.year == year,
                MacroInput.quarter == effective_quarter,
            )
            .execution_options(populate_existing=True)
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
    commit: bool = True,
    update_tax: bool = True,
) -> None:
    effective_quarter = 0 if period_type == PeriodType.YEAR else quarter
    sector_by_code = {s.code: s for s in sectors}
    now_ts = utcnow()

    conn = await db.connection()
    dialect_name = conn.dialect.name
    insert_fn = pg_insert if dialect_name == "postgresql" else sqlite_insert if dialect_name == "sqlite" else None

    if insert_fn is not None:
        for code, (go_val, va_val) in sector_values.items():
            sec = sector_by_code.get(code)
            if sec is None:
                continue
            stmt = (
                insert_fn(MacroInput)
                .values(
                    province_id=province.id,
                    sector_id=sec.id,
                    entry_type=EntryType.SECTOR,
                    period_type=period_type,
                    year=year,
                    quarter=effective_quarter,
                    go_value=go_val,
                    va_value=va_val,
                    updated_by=user_id,
                    updated_at=now_ts,
                )
                .on_conflict_do_update(
                    index_elements=["province_id", "sector_id", "entry_type", "period_type", "year", "quarter"],
                    set_={
                        "go_value": go_val,
                        "va_value": va_val,
                        "updated_by": user_id,
                        "updated_at": now_ts,
                    },
                )
            )
            await db.execute(stmt)

        if update_tax:
            tax_stmt = (
                insert_fn(MacroInput)
                .values(
                    province_id=province.id,
                    sector_id=None,
                    entry_type=EntryType.PRODUCT_TAX,
                    period_type=period_type,
                    year=year,
                    quarter=effective_quarter,
                    go_value=None,
                    va_value=product_tax,
                    updated_by=user_id,
                    updated_at=now_ts,
                )
                .on_conflict_do_update(
                    index_elements=["province_id", "period_type", "year", "quarter"],
                    index_where=text("entry_type = 'PRODUCT_TAX' AND sector_id IS NULL"),
                    set_={
                        "go_value": None,
                        "va_value": product_tax,
                        "updated_by": user_id,
                        "updated_at": now_ts,
                    },
                )
            )
            await db.execute(tax_stmt)
    else:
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

        if update_tax:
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

    if commit:
        await db.commit()
    else:
        await db.flush()


def _merge_forecast_quarter(
    quarter: int,
    sectors: list[Sector],
    existing_map: dict[str, tuple[Decimal | None, Decimal | None]],
    forecast_map: dict[str, tuple[Decimal | None, Decimal | None]],
    existing_tax: Decimal | None,
    forecast_tax: Decimal | None,
    overwrite_existing: bool,
) -> tuple[dict[str, tuple[Decimal | None, Decimal | None]], Decimal | None, ForecastQuarterPreview]:
    merged_values: dict[str, tuple[Decimal | None, Decimal | None]] = {}
    preview_rows: list[SectorInputRow] = []
    total_go = Decimal("0")
    total_sector_va = Decimal("0")
    existing_filled_cells = 0
    cells_to_fill = 0
    cells_to_overwrite = 0
    preserved_cells = 0

    def resolve_cell(curr_val: Decimal | None, fc_val: Decimal | None) -> Decimal | None:
        nonlocal existing_filled_cells, cells_to_fill, cells_to_overwrite, preserved_cells
        if curr_val is not None:
            existing_filled_cells += 1
            if overwrite_existing and fc_val is not None:
                cells_to_overwrite += 1
                return fc_val
            preserved_cells += 1
            return curr_val
        if fc_val is not None:
            cells_to_fill += 1
        return fc_val

    for sec in sectors:
        c = sec.code
        curr_go, curr_va = existing_map.get(c, (None, None))
        fc_go, fc_va = forecast_map.get(c, (None, None))
        final_go = resolve_cell(curr_go, fc_go)
        final_va = resolve_cell(curr_va, fc_va)
        merged_values[c] = (final_go, final_va)
        if final_go is not None:
            total_go += final_go
        if final_va is not None:
            total_sector_va += final_va
        preview_rows.append(
            SectorInputRow(
                sector_code=sec.code,
                sector_name=sec.name,
                is_core_ict=sec.is_core_ict,
                go_value=final_go,
                va_value=final_va,
            )
        )

    final_tax = resolve_cell(existing_tax, forecast_tax)
    grdp_total = total_sector_va + (final_tax or Decimal("0"))
    preview = ForecastQuarterPreview(
        quarter=quarter,
        sectors=preview_rows,
        product_tax=final_tax,
        total_go=total_go,
        total_sector_va=total_sector_va,
        grdp_total=grdp_total,
        existing_filled_cells=existing_filled_cells,
        cells_to_fill=cells_to_fill,
        cells_to_overwrite=cells_to_overwrite,
        preserved_cells=preserved_cells,
    )
    return merged_values, final_tax, preview


@router.post("/{province_code}/auto-forecast", response_model=AutoForecastResponse)
async def auto_forecast_q3_q4(
    province_code: str,
    year: int = Query(default=2026, ge=2001, le=2100),
    commit: bool = Query(default=True),
    overwrite_existing: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AutoForecastResponse:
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

    m_c1, m_c2, m_c3, m_c4 = to_map(q_curr_1), to_map(q_curr_2), to_map(q_curr_3), to_map(q_curr_4)
    m_p1, m_p2, m_p3, m_p4 = to_map(q_prev_1), to_map(q_prev_2), to_map(q_prev_3), to_map(q_prev_4)

    q3_forecast: dict[str, tuple[Decimal | None, Decimal | None]] = {}
    q4_forecast: dict[str, tuple[Decimal | None, Decimal | None]] = {}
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
        q3_forecast[c] = (
            (p3_go * f_go).quantize(Decimal("0.01")) if p3_go is not None else None,
            (p3_va * f_va).quantize(Decimal("0.01")) if p3_va is not None else None,
        )
        q4_forecast[c] = (
            (p4_go * f_go).quantize(Decimal("0.01")) if p4_go is not None else None,
            (p4_va * f_va).quantize(Decimal("0.01")) if p4_va is not None else None,
        )

    f_va_total = (curr_va_h1 / prev_va_h1) if prev_va_h1 > 0 else Decimal("1")
    fc_q3_tax = (q_prev_3.product_tax * f_va_total).quantize(Decimal("0.01")) if q_prev_3.product_tax is not None else Decimal("0")
    fc_q4_tax = (q_prev_4.product_tax * f_va_total).quantize(Decimal("0.01")) if q_prev_4.product_tax is not None else Decimal("0")

    q3_values, q3_tax, q3_preview = _merge_forecast_quarter(
        quarter=3,
        sectors=sectors,
        existing_map=m_c3,
        forecast_map=q3_forecast,
        existing_tax=q_curr_3.product_tax,
        forecast_tax=fc_q3_tax,
        overwrite_existing=overwrite_existing,
    )
    q4_values, q4_tax, q4_preview = _merge_forecast_quarter(
        quarter=4,
        sectors=sectors,
        existing_map=m_c4,
        forecast_map=q4_forecast,
        existing_tax=q_curr_4.product_tax,
        forecast_tax=fc_q4_tax,
        overwrite_existing=overwrite_existing,
    )

    if commit:
        await _upsert_macro_inputs(
            db, prov, sectors, PeriodType.QUARTER, year, 3, q3_values, q3_tax, current_user.id, commit=False
        )
        await _upsert_macro_inputs(
            db, prov, sectors, PeriodType.QUARTER, year, 4, q4_values, q4_tax, current_user.id, commit=False
        )
        await db.commit()
        message = f"Đã lưu dự phóng Q3 & Q4/{year} trong cùng một giao dịch."
    else:
        message = f"Bản xem trước dự phóng Q3 & Q4/{year} (chưa lưu vào hệ thống)."

    return AutoForecastResponse(
        status="ok",
        message=message,
        year=year,
        committed=commit,
        overwrite_existing=overwrite_existing,
        q3=q3_preview,
        q4=q4_preview,
    )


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
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProvinceInputResponse:
    prov = await _get_province_or_404(db, province_code)
    assert_province_write_access(current_user, prov.code)
    if payload.period_type == PeriodType.QUARTER and payload.quarter not in (1, 2, 3, 4):
        raise HTTPException(status_code=400, detail="quarter phải từ 1 đến 4.")

    sectors = await _get_active_sectors(db)
    sector_by_code = {s.code: s for s in sectors}
    effective_quarter = 0 if payload.period_type == PeriodType.YEAR else payload.quarter

    sector_values: dict[str, tuple[Decimal | None, Decimal | None]] = {}
    invalid_codes: list[str] = []
    duplicate_codes: list[str] = []
    for item in payload.sectors:
        code = item.sector_code.strip().upper()
        if code not in sector_by_code:
            invalid_codes.append(item.sector_code)
            continue
        if code in sector_values:
            duplicate_codes.append(code)
            continue
        sector_values[code] = (item.go_value, item.va_value)

    if invalid_codes:
        raise HTTPException(
            status_code=400,
            detail=f"Mã ngành không hợp lệ hoặc không hoạt động: {', '.join(sorted(set(invalid_codes)))}.",
        )
    if duplicate_codes:
        raise HTTPException(
            status_code=400,
            detail=f"Trùng lặp mã ngành trong yêu cầu: {', '.join(sorted(set(duplicate_codes)))}.",
        )

    if payload.tax_input_mode == TaxInputMode.TARGET_GRDP:
        if payload.grdp_target is None:
            raise HTTPException(status_code=400, detail="Vui lòng nhập Tổng GRDP khi chọn chế độ tính ngược Thuế sản phẩm.")

        existing_sector_rows = (
            await db.execute(
                select(MacroInput).where(
                    MacroInput.province_id == prov.id,
                    MacroInput.period_type == payload.period_type,
                    MacroInput.year == payload.year,
                    MacroInput.quarter == effective_quarter,
                    MacroInput.entry_type == EntryType.SECTOR,
                )
            )
        ).scalars().all()
        existing_va_by_sid = {
            r.sector_id: Decimal(r.va_value) if r.va_value is not None else Decimal("0")
            for r in existing_sector_rows
            if r.sector_id is not None
        }

        total_sector_va = Decimal("0")
        for sec in sectors:
            if sec.code in sector_values:
                va_val = sector_values[sec.code][1]
                total_sector_va += va_val if va_val is not None else Decimal("0")
            else:
                total_sector_va += existing_va_by_sid.get(sec.id, Decimal("0"))

        computed_tax = payload.grdp_target - total_sector_va
        if computed_tax < 0:
            raise HTTPException(
                status_code=400,
                detail="Tổng GRDP mục tiêu nhỏ hơn tổng VA 22 ngành (Thuế sản phẩm bị âm). Vui lòng kiểm tra lại.",
            )
        product_tax = computed_tax
    else:
        product_tax = payload.product_tax
    # DIRECT_TAX: only touch product tax when the client explicitly sent the field
    update_tax = payload.tax_input_mode == TaxInputMode.TARGET_GRDP or "product_tax" in payload.model_fields_set

    await _upsert_macro_inputs(
        db=db,
        province=prov,
        sectors=sectors,
        period_type=payload.period_type,
        year=payload.year,
        quarter=effective_quarter,
        sector_values=sector_values,
        product_tax=product_tax,
        user_id=current_user.id,
        commit=False,
        update_tax=update_tax,
    )
    await record_audit_event(
        db,
        event_type="MACRO_INPUT_UPDATED",
        status="SUCCESS",
        request=request,
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        target_type="macro_input",
        target_id=f"{prov.code}:{payload.period_type.value}:{payload.year}:{effective_quarter}",
        details={
            "province_code": prov.code,
            "period_type": payload.period_type.value,
            "year": payload.year,
            "quarter": effective_quarter,
            "sector_count": len(sector_values),
            "tax_input_mode": payload.tax_input_mode.value,
        },
    )
    await db.commit()
    return await _build_input_response(db, prov, sectors, payload.period_type, payload.year, effective_quarter)


@router.post("/{province_code}/import", response_model=ExcelImportPreviewResponse)
async def import_province_excel(
    province_code: str,
    request: Request,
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

    try:
        file_bytes = await read_and_validate_excel_upload(file)
    except HTTPException as exc:
        await record_audit_event(
            db,
            event_type="EXCEL_UPLOAD_REJECTED",
            status="DENIED",
            request=request,
            actor_user_id=current_user.id,
            actor_email=current_user.email,
            target_type="macro_input",
            target_id=f"{prov.code}:{period_type.value}:{year}:{effective_quarter}",
            details={
                "filename": file.filename,
                "status_code": exc.status_code,
                "reason": exc.detail,
            },
            commit=True,
        )
        raise
    sectors = await _get_active_sectors(db)
    sector_dicts = [{"code": s.code, "name": s.name, "is_core_ict": s.is_core_ict} for s in sectors]
    parsed, product_tax, has_tax_row, errors, warnings = parse_input_excel(file_bytes, sector_dicts)
    if not has_tax_row:
        existing = await _build_input_response(db, prov, sectors, period_type, year, effective_quarter)
        product_tax = existing.product_tax
        warnings.append(
            f"File không có dòng {PRODUCT_TAX_CODE} — giữ nguyên Thuế sản phẩm hiện tại."
        )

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
            commit=False,
            update_tax=has_tax_row,
        )
        await record_audit_event(
            db,
            event_type="EXCEL_IMPORTED",
            status="SUCCESS",
            request=request,
            actor_user_id=current_user.id,
            actor_email=current_user.email,
            target_type="macro_input",
            target_id=f"{prov.code}:{period_type.value}:{year}:{effective_quarter}",
            details={
                "filename": file.filename,
                "province_code": prov.code,
                "period_type": period_type.value,
                "year": year,
                "quarter": effective_quarter,
                "sector_count": len(parsed),
            },
        )
        await db.commit()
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

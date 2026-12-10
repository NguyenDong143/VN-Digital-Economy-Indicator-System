from decimal import Decimal, InvalidOperation
from io import BytesIO
from typing import Any

import openpyxl
import pandas as pd
from openpyxl.styles import Alignment, Font, PatternFill

from app.db.models import PeriodType

PRODUCT_TAX_CODE = "THUE_SP"


def _to_decimal(val: Any) -> Decimal | None:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    if isinstance(val, (int, float, Decimal)):
        return Decimal(str(val))
    text = str(val).strip().replace(" ", "").replace("\u00a0", "")
    if not text or text.lower() in {"nan", "none", "null", "-"}:
        return None
    # Quy ước vi-VN cố định: '.' là phân cách nghìn, ',' là phần thập phân
    normalized = text.replace(".", "").replace(",", ".")
    try:
        return Decimal(normalized)
    except InvalidOperation:
        raise ValueError(f"Giá trị số không hợp lệ: '{val}'")


def build_input_template_xlsx(
    sectors: list[dict[str, Any]],
    province_name: str,
    period_type: PeriodType,
    year: int,
    quarter: int,
    existing_go: dict[str, Decimal | None] | None = None,
    existing_va: dict[str, Decimal | None] | None = None,
    product_tax: Decimal | None = None,
) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Input_GO_VA"

    period_label = f"Năm {year}" if period_type == PeriodType.YEAR else f"Quý {quarter}/{year}"
    ws["A1"] = f"BIỂU MẪU NHẬP LIỆU GO & VA - {province_name.upper()} ({period_label})"
    ws["A1"].font = Font(bold=True, size=12, color="0F2942")
    ws["A2"] = "Đơn vị tính: Triệu đồng. Không thay đổi cột Mã ngành."
    ws["A2"].font = Font(italic=True, size=10, color="4B5563")

    headers = ["Mã ngành", "Tên ngành kinh tế", "GO (triệu đồng)", "VA (triệu đồng)"]
    header_fill = PatternFill(start_color="0F2942", end_color="0F2942", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF")

    for col_idx, header in enumerate(headers, start=1):
        cell = ws.cell(row=4, column=col_idx, value=header)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center" if col_idx != 2 else "left", vertical="center")

    go_map = existing_go or {}
    va_map = existing_va or {}

    row_idx = 5
    for sec in sectors:
        code = sec["code"]
        ws.cell(row=row_idx, column=1, value=code)
        ws.cell(row=row_idx, column=2, value=sec["name"])
        g_val = go_map.get(code)
        v_val = va_map.get(code)
        c_go = ws.cell(row=row_idx, column=3, value=float(g_val) if g_val is not None else None)
        c_va = ws.cell(row=row_idx, column=4, value=float(v_val) if v_val is not None else None)
        c_go.number_format = "#,##0.00"
        c_va.number_format = "#,##0.00"
        row_idx += 1

    ws.cell(row=row_idx, column=1, value=PRODUCT_TAX_CODE)
    ws.cell(row=row_idx, column=2, value="Thuế sản phẩm (cộng vào GRDP, không cộng vào GO)")
    ws.cell(row=row_idx, column=3, value=None)
    tax_cell = ws.cell(row=row_idx, column=4, value=float(product_tax) if product_tax is not None else None)
    tax_cell.number_format = "#,##0.00"
    ws.cell(row=row_idx, column=1).font = Font(bold=True)
    ws.cell(row=row_idx, column=2).font = Font(bold=True)

    ws.column_dimensions["A"].width = 14
    ws.column_dimensions["B"].width = 58
    ws.column_dimensions["C"].width = 22
    ws.column_dimensions["D"].width = 22

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def parse_input_excel(
    file_bytes: bytes,
    sectors: list[dict[str, Any]],
) -> tuple[dict[str, tuple[Decimal | None, Decimal | None]], Decimal | None, bool, list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    try:
        df = pd.read_excel(BytesIO(file_bytes), header=3)
    except Exception as exc:
        return {}, None, False, [f"Không thể đọc file Excel: {exc}"], []

    if df.shape[1] < 4:
        return {}, None, False, ["File Excel phải có ít nhất 4 cột: Mã ngành, Tên ngành, GO, VA."], []

    df = df.iloc[:, :4].copy()
    df.columns = ["code", "name", "go", "va"]

    valid_codes = {s["code"].upper(): s["code"] for s in sectors}
    parsed: dict[str, tuple[Decimal | None, Decimal | None]] = {}
    product_tax: Decimal | None = None
    has_tax_row = False

    for idx, row in df.iterrows():
        raw_code = row["code"]
        if pd.isna(raw_code):
            continue
        code = str(raw_code).strip()
        if not code:
            continue

        row_num = int(idx) + 5
        try:
            go_val = _to_decimal(row["go"])
            va_val = _to_decimal(row["va"])
        except ValueError as err:
            errors.append(f"Dòng {row_num} ({code}): {err}")
            continue

        if go_val is not None and go_val < 0:
            errors.append(f"Dòng {row_num} ({code}): GO không được âm.")
            continue
        if va_val is not None and va_val < 0:
            errors.append(f"Dòng {row_num} ({code}): VA không được âm.")
            continue

        if code.upper() == PRODUCT_TAX_CODE or code.lower().startswith("thuế"):
            has_tax_row = True
            product_tax = va_val if va_val is not None else go_val
            continue

        canonical_code = valid_codes.get(code.upper())
        if not canonical_code:
            warnings.append(f"Dòng {row_num}: Mã ngành '{code}' không có trong danh mục hiện hành, đã bỏ qua.")
            continue

        if canonical_code in parsed:
            warnings.append(f"Dòng {row_num}: Mã ngành '{canonical_code}' bị trùng lặp, đã lấy giá trị dòng sau.")
        parsed[canonical_code] = (go_val, va_val)

    if not parsed and not errors:
        errors.append("Không tìm thấy dòng dữ liệu ngành hợp lệ nào trong file Excel.")

    return parsed, product_tax, has_tax_row, errors, warnings

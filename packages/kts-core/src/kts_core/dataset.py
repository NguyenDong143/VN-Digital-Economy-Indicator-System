from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

import openpyxl

from .engine import KtsCalculationEngine, PeriodType

PROVINCE_CODE_MAP: dict[str, str] = {
    "TP. Hà Nội": "HN",
    "TP. Huế": "HUE",
    "TP. Hải Phòng": "HP",
    "TP. Hồ Chí Minh": "HCM",
    "Thanh Hóa": "TH",
    "Điện Biên": "DB",
    "Hà Tĩnh": "HT",
    "Thái Nguyên": "TNG",
    "Quảng Ninh": "QN",
    "Lạng Sơn": "LS",
    "Bắc Ninh": "BN",
    "Ninh Bình": "NB",
    "Nghệ An": "NA",
    "Lào Cai": "LC",
    "Đồng Nai": "DNA",
    "Khánh Hòa": "KH",
    "TP. Đà Nẵng": "DN",
    "Lai Châu": "LCH",
    "TP. Cần Thơ": "CT",
    "Phú Thọ": "PT",
    "Tây Ninh": "TN",
    "Tuyên Quang": "TQ",
    "Quảng Ngãi": "QNG",
    "Lâm Đồng": "LD",
    "Vĩnh Long": "VL",
    "Sơn La": "SL",
    "Đồng Tháp": "DT",
    "Cà Mau": "CM",
    "Đắk Lắk": "DL",
    "An Giang": "AG",
    "Gia Lai": "GL",
    "Hưng Yên": "HY",
    "Quảng Trị": "QT",
    "Cao Bằng": "CB",
}

PERIOD_COLUMNS: list[tuple[int, PeriodType, int, int]] = [
    (3, PeriodType.QUARTER, 2025, 1),
    (4, PeriodType.QUARTER, 2025, 2),
    (6, PeriodType.QUARTER, 2025, 3),
    (8, PeriodType.QUARTER, 2025, 4),
    (9, PeriodType.YEAR, 2025, 0),
    (10, PeriodType.QUARTER, 2026, 1),
    (11, PeriodType.QUARTER, 2026, 2),
    (13, PeriodType.QUARTER, 2026, 3),
    (15, PeriodType.QUARTER, 2026, 4),
    (16, PeriodType.YEAR, 2026, 0),
]


def _extract_period_columns(ws_go: Any) -> list[tuple[int, PeriodType, int, int]]:
    """Detect quarterly and annual columns dynamically from GO HH rows 1-2 (skipping cumulative 6/9-month cols)."""
    cols: list[tuple[int, PeriodType, int, int]] = []
    current_year: int | None = None
    for col_idx in range(3, ws_go.max_column + 1):
        r1 = ws_go.cell(1, col_idx).value
        if isinstance(r1, (int, float)) and 2000 <= int(r1) <= 2100:
            current_year = int(r1)
        elif isinstance(r1, str):
            for token in r1.split():
                if token.isdigit() and 2000 <= int(token) <= 2100:
                    current_year = int(token)
                    break

        r2 = ws_go.cell(2, col_idx).value
        if current_year is None or r2 is None:
            continue
        label = str(r2).strip().upper()
        if label == "Q1":
            cols.append((col_idx, PeriodType.QUARTER, current_year, 1))
        elif label == "Q2":
            cols.append((col_idx, PeriodType.QUARTER, current_year, 2))
        elif label == "Q3":
            cols.append((col_idx, PeriodType.QUARTER, current_year, 3))
        elif label == "Q4":
            cols.append((col_idx, PeriodType.QUARTER, current_year, 4))
        elif label in {"CẢ NĂM", "CA NAM"}:
            cols.append((col_idx, PeriodType.YEAR, current_year, 0))
    return cols


def _to_dec(value: object) -> Decimal | None:
    if value is None:
        return None
    return Decimal(str(value))


@dataclass
class ExcelDataset:
    beta_vn: Decimal
    dti_vn: Decimal
    dti_by_code: dict[str, Decimal]
    province_names: dict[str, str]
    provincial_betas: dict[str, Decimal]
    sectors: list[dict[str, Any]]
    ict_vn_rates: dict[str, Decimal]
    go_by_period: dict[tuple[PeriodType, int, int], dict[str, Decimal]]
    va_by_period: dict[tuple[PeriodType, int, int], dict[str, Decimal]]
    tax_by_period: dict[tuple[PeriodType, int, int], Decimal]


def load_kts_excel_dataset(excel_path: Path) -> ExcelDataset:
    """Parse 2012.KTS Vietnam.xlsx into structured Decimal dicts reusable by ETL, API tests, and notebooks."""
    if not excel_path.exists():
        raise FileNotFoundError(f"Không tìm thấy file Excel chuẩn tại: {excel_path}")

    wb = openpyxl.load_workbook(excel_path, data_only=True)

    ws_dti = wb["DTI và Beta"]
    dti_by_code: dict[str, Decimal] = {}
    province_names: dict[str, str] = {}
    for r in range(2, 36):
        dti_val = _to_dec(ws_dti.cell(r, 1).value)
        raw_name = str(ws_dti.cell(r, 2).value).strip()
        code = PROVINCE_CODE_MAP[raw_name]
        province_names[code] = raw_name
        if dti_val is not None:
            dti_by_code[code] = dti_val

    beta_vn = _to_dec(ws_dti.cell(36, 3).value) or Decimal("0.0205004")
    dti_vn, provincial_betas = KtsCalculationEngine.calculate_provincial_betas(dti_by_code, beta_vn)

    ws_go = wb["GO HH"]
    ws_va = wb["VA HH"]
    ws_kts = wb["GO KTS"]

    ict_vn_rates: dict[str, Decimal] = {}
    for r in range(2, 24):
        c_code = ws_kts.cell(r, 2).value
        if c_code:
            code = str(c_code).strip().upper()
            rate = Decimal("100") if code in {"N1", "N11"} else (_to_dec(ws_kts.cell(r, 3).value) or Decimal("0"))
            ict_vn_rates[code] = rate

    sectors: list[dict[str, Any]] = []
    sector_row_map: dict[str, int] = {}
    for idx, r in enumerate(range(3, 25), start=1):
        name = ws_go.cell(r, 1).value
        code = ws_go.cell(r, 2).value
        if not code or not name:
            continue
        code_str = str(code).strip().upper()
        name_str = str(name).strip()
        is_core = code_str in {"N1", "N11"}
        sector_row_map[code_str] = r
        sectors.append(
            {
                "code": code_str,
                "name": name_str,
                "is_core_ict": is_core,
                "display_order": idx,
            }
        )

    go_by_period: dict[tuple[PeriodType, int, int], dict[str, Decimal]] = {}
    va_by_period: dict[tuple[PeriodType, int, int], dict[str, Decimal]] = {}
    tax_by_period: dict[tuple[PeriodType, int, int], Decimal] = {}

    for col_idx, p_type, yr, qtr in _extract_period_columns(ws_go):
        key = (p_type, yr, qtr)
        go_map: dict[str, Decimal] = {}
        va_map: dict[str, Decimal] = {}
        for code, row_idx in sector_row_map.items():
            go_val = _to_dec(ws_go.cell(row_idx, col_idx).value)
            va_val = _to_dec(ws_va.cell(row_idx, col_idx).value)
            if go_val is not None:
                go_map[code] = go_val
            if va_val is not None:
                va_map[code] = va_val
        go_by_period[key] = go_map
        va_by_period[key] = va_map
        tax_by_period[key] = _to_dec(ws_va.cell(25, col_idx).value) or Decimal("0")

    return ExcelDataset(
        beta_vn=beta_vn,
        dti_vn=dti_vn,
        dti_by_code=dti_by_code,
        province_names=province_names,
        provincial_betas=provincial_betas,
        sectors=sectors,
        ict_vn_rates=ict_vn_rates,
        go_by_period=go_by_period,
        va_by_period=va_by_period,
        tax_by_period=tax_by_period,
    )

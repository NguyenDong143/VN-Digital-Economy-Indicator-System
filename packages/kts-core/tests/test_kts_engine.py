from decimal import Decimal
from pathlib import Path

import openpyxl
import pytest

from kts_core import KtsCalculationEngine, PeriodType, load_kts_excel_dataset

REPO_ROOT = Path(__file__).resolve().parents[3]
EXCEL_PATH = REPO_ROOT / "data" / "raw" / "0210.KTS Vietnam.xlsx"


def test_resolve_previous_period_lag_rules() -> None:
    assert KtsCalculationEngine.resolve_previous_period(PeriodType.YEAR, 2026, 0) == (2025, 0)
    assert KtsCalculationEngine.resolve_previous_period(PeriodType.QUARTER, 2026, 1) == (2025, 1)
    assert KtsCalculationEngine.resolve_previous_period(PeriodType.QUARTER, 2026, 2) == (2025, 2)
    with pytest.raises(ValueError):
        KtsCalculationEngine.resolve_previous_period(PeriodType.QUARTER, 2026, 0)


def test_excel_parity_vietnam_2026_quarters_and_annual() -> None:
    dataset = load_kts_excel_dataset(EXCEL_PATH)
    wb = openpyxl.load_workbook(EXCEL_PATH, data_only=True)
    ws_dti = wb["DTI và Beta"]
    ws_kts = wb["GO KTS"]

    assert abs(dataset.dti_vn - Decimal(str(ws_dti.cell(36, 1).value))) < Decimal("1e-9")

    summary_targets = [
        (PeriodType.QUARTER, 1, 11),
        (PeriodType.QUARTER, 2, 12),
        (PeriodType.QUARTER, 3, 13),
        (PeriodType.QUARTER, 4, 14),
        (PeriodType.YEAR, 0, 15),
    ]

    for p_type, qtr, summary_col in summary_targets:
        prev_year, prev_qtr = KtsCalculationEngine.resolve_previous_period(p_type, 2026, qtr)
        go_curr = dataset.go_by_period[(p_type, 2026, qtr)]
        go_prev = dataset.go_by_period[(p_type, prev_year, prev_qtr)]
        va_curr = dataset.va_by_period[(p_type, 2026, qtr)]
        va_prev = dataset.va_by_period[(p_type, prev_year, prev_qtr)]
        tax_curr = dataset.tax_by_period[(p_type, 2026, qtr)]
        tax_prev = dataset.tax_by_period[(p_type, prev_year, prev_qtr)]

        res = KtsCalculationEngine.compute_period_metrics(
            dataset.sectors,
            go_curr,
            go_prev,
            va_curr,
            va_prev,
            tax_curr,
            tax_prev,
            dataset.beta_vn,
            dataset.ict_vn_rates,
        )

        assert abs(res["kts"]["go_kts_core"] - Decimal(str(ws_kts.cell(3, summary_col).value))) < Decimal("0.01")
        assert abs(res["kts"]["go_kts_spillover"] - Decimal(str(ws_kts.cell(4, summary_col).value))) < Decimal("0.01")
        assert abs(res["kts"]["go_kts_total"] - Decimal(str(ws_kts.cell(5, summary_col).value))) < Decimal("0.01")
        assert abs(res["kts"]["share_in_go_total"] - Decimal(str(ws_kts.cell(9, summary_col).value))) < Decimal("1e-6")
        assert abs(res["macro"]["total_go"] - Decimal(str(ws_kts.cell(10, summary_col).value))) < Decimal("0.01")
        assert abs(res["kts"]["scale_to_grdp_total"] - Decimal(str(ws_kts.cell(14, summary_col).value))) < Decimal("1e-6")
        assert abs(res["macro"]["grdp"] - Decimal(str(ws_kts.cell(15, summary_col).value))) < Decimal("0.01")

        non_ict_codes = [s["code"] for s in res["rankings"]["top5_digitalization_non_ict"]]
        assert "N1" not in non_ict_codes and "N11" not in non_ict_codes

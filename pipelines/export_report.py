"""Generate executive quarterly summary and sector reports into reports/."""

import argparse
from pathlib import Path
import sys

import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[1]
KTS_CORE_SRC = REPO_ROOT / "packages" / "kts-core" / "src"
if str(KTS_CORE_SRC) not in sys.path:
    sys.path.insert(0, str(KTS_CORE_SRC))

from kts_core import KtsCalculationEngine, PeriodType, load_kts_excel_dataset
from pipelines.etl_seed import resolve_excel_path


def export_national_reports(excel_path: Path, report_dir: Path | None = None) -> dict[str, Path]:
    dataset = load_kts_excel_dataset(excel_path)
    out_dir = report_dir or (REPO_ROOT / "reports")
    out_dir.mkdir(parents=True, exist_ok=True)

    summary_rows: list[dict[str, object]] = []
    q2_sector_rows: list[dict[str, object]] = []

    periods = [
        ("Q1 2026", PeriodType.QUARTER, 1),
        ("Q2 2026", PeriodType.QUARTER, 2),
        ("Q3 2026*", PeriodType.QUARTER, 3),
        ("Q4 2026*", PeriodType.QUARTER, 4),
        ("Ca nam 2026*", PeriodType.YEAR, 0),
    ]

    for label, p_type, qtr in periods:
        prev_yr, prev_qtr = KtsCalculationEngine.resolve_previous_period(p_type, 2026, qtr)
        res = KtsCalculationEngine.compute_period_metrics(
            dataset.sectors,
            dataset.go_by_period[(p_type, 2026, qtr)],
            dataset.go_by_period[(p_type, prev_yr, prev_qtr)],
            dataset.va_by_period[(p_type, 2026, qtr)],
            dataset.va_by_period[(p_type, prev_yr, prev_qtr)],
            dataset.tax_by_period[(p_type, 2026, qtr)],
            dataset.tax_by_period[(p_type, prev_yr, prev_qtr)],
            dataset.beta_vn,
            dataset.ict_vn_rates,
        )
        kts = res["kts"]
        macro = res["macro"]
        summary_rows.append(
            {
                "period": label,
                "go_kts_core_trieu_vnd": float(kts["go_kts_core"]),
                "go_kts_spillover_trieu_vnd": float(kts["go_kts_spillover"]),
                "go_kts_total_trieu_vnd": float(kts["go_kts_total"]),
                "share_in_go_total_pct": round(float(kts["share_in_go_total"] or 0) * 100, 2),
                "scale_to_gdp_total_pct": round(float(kts["scale_to_grdp_total"] or 0) * 100, 2),
                "total_go_trieu_vnd": float(macro["total_go"]),
                "total_gdp_trieu_vnd": float(macro["grdp"]),
            }
        )

        if label == "Q2 2026":
            for s in sorted(res["sectors"], key=lambda x: x["go_kts"], reverse=True):
                q2_sector_rows.append(
                    {
                        "code": s["code"],
                        "name": s["name"],
                        "type": "Loi ICT" if s["is_core_ict"] else "Lan toa",
                        "go_prev_trieu_vnd": float(s["go_prev"]),
                        "go_t_trieu_vnd": float(s["go_t"]),
                        "go_kts_trieu_vnd": float(s["go_kts"]),
                        "kts_structure_share_pct": round(float(s["kts_structure_share"]) * 100, 2),
                        "kts_in_sector_go_pct": round(float(s["kts_in_sector_go"]) * 100, 2),
                    }
                )

    summary_path = out_dir / "vn_kts_quarterly_summary_2026.csv"
    sectors_q2_path = out_dir / "vn_kts_sectors_2026_q2.csv"
    pd.DataFrame(summary_rows).to_csv(summary_path, index=False, encoding="utf-8-sig")
    pd.DataFrame(q2_sector_rows).to_csv(sectors_q2_path, index=False, encoding="utf-8-sig")

    return {"quarterly_summary": summary_path, "q2_sectors": sectors_q2_path}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Export VN-KTS analytical CSV reports.")
    parser.add_argument("--excel", default=None, help="Path to source Excel file.")
    args = parser.parse_args()
    outputs = export_national_reports(resolve_excel_path(args.excel))
    for name, path in outputs.items():
        print(f"Exported {name}: {path}")

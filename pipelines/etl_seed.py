"""Standardized ETL pipeline: Raw Excel -> data/processed/*.csv (+ optional DB seeding)."""

import argparse
from decimal import Decimal
import os
from pathlib import Path
import sys

import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[1]
KTS_CORE_SRC = REPO_ROOT / "packages" / "kts-core" / "src"
if str(KTS_CORE_SRC) not in sys.path:
    sys.path.insert(0, str(KTS_CORE_SRC))

from kts_core import KtsCalculationEngine, PeriodType, load_kts_excel_dataset


def resolve_excel_path(cli_path: str | None = None) -> Path:
    if cli_path:
        return Path(cli_path)
    env_path = os.getenv("SEED_EXCEL_PATH")
    if env_path:
        return Path(env_path)
    container_default = Path("/app/seed_data.xlsx")
    if container_default.exists():
        return container_default
    return REPO_ROOT / "data" / "raw" / "0210.KTS Vietnam.xlsx"


def run_etl_to_processed(excel_path: Path, output_dir: Path | None = None) -> dict[str, Path]:
    dataset = load_kts_excel_dataset(excel_path)
    out_dir = output_dir or (REPO_ROOT / "data" / "processed")
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Macro inputs long-form table
    macro_rows: list[dict[str, object]] = []
    for (p_type, yr, qtr), go_map in sorted(dataset.go_by_period.items(), key=lambda x: (x[0][1], x[0][2], x[0][0].value)):
        va_map = dataset.va_by_period.get((p_type, yr, qtr), {})
        for sec in dataset.sectors:
            code = sec["code"]
            macro_rows.append(
                {
                    "period_type": p_type.value,
                    "year": yr,
                    "quarter": qtr,
                    "sector_code": code,
                    "sector_name": sec["name"],
                    "is_core_ict": sec["is_core_ict"],
                    "ict_rate_pct": float(dataset.ict_vn_rates.get(code, Decimal("0"))),
                    "go_million_vnd": float(go_map.get(code, Decimal("0"))),
                    "va_million_vnd": float(va_map.get(code, Decimal("0"))),
                }
            )
    macro_path = out_dir / "vn_kts_macro_inputs.csv"
    pd.DataFrame(macro_rows).to_csv(macro_path, index=False, encoding="utf-8-sig")

    # 2. DTI & Beta table (34 provinces + VN reference)
    dti_rows: list[dict[str, object]] = [
        {
            "province_code": "VN",
            "province_name": "Việt Nam (Cả nước)",
            "dti_value": float(dataset.dti_vn),
            "beta_value": float(dataset.beta_vn),
        }
    ]
    for code, dti_val in dataset.dti_by_code.items():
        dti_rows.append(
            {
                "province_code": code,
                "province_name": dataset.province_names.get(code, code),
                "dti_value": float(dti_val),
                "beta_value": float(dataset.provincial_betas[code]),
            }
        )
    dti_path = out_dir / "vn_kts_dti_beta.csv"
    pd.DataFrame(dti_rows).to_csv(dti_path, index=False, encoding="utf-8-sig")

    # 3. Computed 2026 quarterly & annual sector metrics
    sector_metric_rows: list[dict[str, object]] = []
    for p_type, yr, qtr in (
        (PeriodType.QUARTER, 2026, 1),
        (PeriodType.QUARTER, 2026, 2),
        (PeriodType.QUARTER, 2026, 3),
        (PeriodType.QUARTER, 2026, 4),
        (PeriodType.YEAR, 2026, 0),
    ):
        prev_yr, prev_qtr = KtsCalculationEngine.resolve_previous_period(p_type, yr, qtr)
        metrics = KtsCalculationEngine.compute_period_metrics(
            dataset.sectors,
            dataset.go_by_period[(p_type, yr, qtr)],
            dataset.go_by_period[(p_type, prev_yr, prev_qtr)],
            dataset.va_by_period[(p_type, yr, qtr)],
            dataset.va_by_period[(p_type, prev_yr, prev_qtr)],
            dataset.tax_by_period[(p_type, yr, qtr)],
            dataset.tax_by_period[(p_type, prev_yr, prev_qtr)],
            dataset.beta_vn,
            dataset.ict_vn_rates,
        )
        label = f"Q{qtr}_{yr}" if p_type == PeriodType.QUARTER else f"FY_{yr}"
        for s in metrics["sectors"]:
            sector_metric_rows.append(
                {
                    "period_label": label,
                    "sector_code": s["code"],
                    "sector_name": s["name"],
                    "is_core_ict": s["is_core_ict"],
                    "go_prev_million_vnd": float(s["go_prev"]),
                    "go_t_million_vnd": float(s["go_t"]),
                    "va_t_million_vnd": float(s["va_t"]),
                    "go_kts_million_vnd": float(s["go_kts"]),
                    "kts_structure_share_pct": round(float(s["kts_structure_share"]) * 100, 4),
                    "kts_in_sector_go_pct": round(float(s["kts_in_sector_go"]) * 100, 4),
                }
            )
    sectors_path = out_dir / "vn_kts_sector_metrics_2026.csv"
    pd.DataFrame(sector_metric_rows).to_csv(sectors_path, index=False, encoding="utf-8-sig")

    return {
        "macro_inputs": macro_path,
        "dti_beta": dti_path,
        "sector_metrics_2026": sectors_path,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run VN-KTS ETL to data/processed/.")
    parser.add_argument("--excel", default=None, help="Path to source Excel file.")
    args = parser.parse_args()
    excel_file = resolve_excel_path(args.excel)
    outputs = run_etl_to_processed(excel_file)
    for name, path in outputs.items():
        print(f"Generated {name}: {path}")

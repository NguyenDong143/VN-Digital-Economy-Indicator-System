from decimal import Decimal
import enum
from typing import Any


class PeriodType(str, enum.Enum):
    YEAR = "YEAR"
    QUARTER = "QUARTER"


def _normalize_period_type(period_type: PeriodType | str | Any) -> str:
    raw = period_type.value if hasattr(period_type, "value") else str(period_type)
    return str(raw).upper()


class KtsCalculationEngine:
    """
    Engine tính toán sản lượng Kinh tế số (GO KTS) theo phương pháp Gross Output.
    Đơn vị tiền tệ: Triệu đồng.
    """

    @staticmethod
    def resolve_previous_period(period_type: PeriodType | str | Any, year: int, quarter: int) -> tuple[int, int]:
        """
        Quy tắc kỳ trễ (t-1):
        - YEAR: năm trước (year - 1, quarter = 0)
        - QUARTER: cùng quý năm trước (year - 1, quarter = current_quarter)
        """
        if _normalize_period_type(period_type) == "YEAR":
            return year - 1, 0
        if quarter not in (1, 2, 3, 4):
            raise ValueError("Kỳ dữ liệu theo Quý bắt buộc phải có quarter trong khoảng 1..4.")
        return year - 1, quarter

    @staticmethod
    def calculate_provincial_betas(
        dti_by_province: dict[str, Decimal],
        beta_vn: Decimal,
    ) -> tuple[Decimal, dict[str, Decimal]]:
        """
        DTI_VN = trung bình cộng DTI của 34 tỉnh/TP.
        Beta_tỉnh = (DTI_tỉnh / DTI_VN) * Beta_VN
        """
        valid_dtis = [v for v in dti_by_province.values() if v is not None]
        if not valid_dtis:
            raise ValueError("Thiếu dữ liệu DTI của các tỉnh để tính DTI Việt Nam.")
        dti_vn = sum(valid_dtis, Decimal("0")) / Decimal(len(valid_dtis))
        if dti_vn == 0:
            raise ValueError("DTI Việt Nam không thể bằng 0.")
        betas = {
            code: (dti / dti_vn) * beta_vn
            for code, dti in dti_by_province.items()
            if dti is not None
        }
        return dti_vn, betas

    @staticmethod
    def calculate_ict_rate(
        ict_vn_rate: Decimal | None,
        conversion_factor: Decimal | None,
        is_core_ict: bool,
    ) -> Decimal:
        """Ngành lõi ICT (N1, N11) mặc định 100. Ngành ngoài ICT = ICT_VN * Hệ số chuyển đổi."""
        if is_core_ict:
            return Decimal("100")
        if ict_vn_rate is None or conversion_factor is None:
            return Decimal("0")
        return ict_vn_rate * conversion_factor

    @staticmethod
    def compute_period_metrics(
        sectors: list[dict[str, Any]],
        go_t: dict[str, Decimal],
        go_t_minus_1: dict[str, Decimal],
        va_t: dict[str, Decimal],
        va_t_minus_1: dict[str, Decimal],
        tax_t: Decimal,
        tax_t_minus_1: Decimal,
        beta_t: Decimal | None,
        ict_rates_t: dict[str, Decimal],
    ) -> dict[str, Any]:
        total_go_t = sum((v for v in go_t.values() if v is not None), Decimal("0"))
        total_go_prev = sum((v for v in go_t_minus_1.values() if v is not None), Decimal("0"))

        grdp_t = sum((v for v in va_t.values() if v is not None), Decimal("0")) + (tax_t or Decimal("0"))
        grdp_prev = sum((v for v in va_t_minus_1.values() if v is not None), Decimal("0")) + (
            tax_t_minus_1 or Decimal("0")
        )

        effective_beta = beta_t if beta_t is not None else Decimal("0")
        has_kts_params = beta_t is not None and any(
            not s["is_core_ict"] and ict_rates_t.get(s["code"], Decimal("0")) > 0 for s in sectors
        )
        has_prev_go = total_go_prev > 0

        sector_results: list[dict[str, Any]] = []
        go_kts_core = Decimal("0")
        go_kts_spillover = Decimal("0")

        for sec in sectors:
            code = sec["code"]
            g_t = go_t.get(code) or Decimal("0")
            g_prev = go_t_minus_1.get(code) or Decimal("0")
            v_t = va_t.get(code) or Decimal("0")
            ict_rate = ict_rates_t.get(code) or Decimal("0")

            if sec["is_core_ict"]:
                go_kts = g_t
                go_kts_core += go_kts
            else:
                # Công thức chuẩn từ Excel: Beta * GO(i, t-1) * Chi_tieu_ICT (không chia 100)
                go_kts = effective_beta * g_prev * ict_rate
                go_kts_spillover += go_kts

            sector_results.append(
                {
                    "code": code,
                    "name": sec["name"],
                    "is_core_ict": sec["is_core_ict"],
                    "go_prev": g_prev,
                    "go_t": g_t,
                    "va_t": v_t,
                    "go_kts": go_kts,
                    "kts_in_sector_go": (go_kts / g_t) if g_t > 0 else Decimal("0"),
                }
            )

        go_kts_total = go_kts_core + go_kts_spillover

        for item in sector_results:
            item["kts_structure_share"] = (
                item["go_kts"] / go_kts_total if go_kts_total > 0 else Decimal("0")
            )

        top5_go = sorted(sector_results, key=lambda x: x["go_t"], reverse=True)[:5]
        top5_kts_structure = sorted(sector_results, key=lambda x: x["kts_structure_share"], reverse=True)[:5]
        non_ict_sectors = [s for s in sector_results if not s["is_core_ict"] and s["go_t"] > 0]
        top5_digitalization = sorted(non_ict_sectors, key=lambda x: x["kts_in_sector_go"], reverse=True)[:5]

        return {
            "macro": {
                "total_go": total_go_t,
                "total_go_prev": total_go_prev if total_go_prev > 0 else None,
                "go_growth_yoy": (total_go_t / total_go_prev - Decimal("1")) if total_go_prev > 0 else None,
                "grdp": grdp_t,
                "grdp_prev": grdp_prev if grdp_prev > 0 else None,
                "grdp_growth_yoy": (grdp_t / grdp_prev - Decimal("1")) if grdp_prev > 0 else None,
                "va_to_go_ratio": (grdp_t / total_go_t) if total_go_t > 0 else None,
                "va_to_go_ratio_prev": (grdp_prev / total_go_prev) if total_go_prev > 0 else None,
                "product_tax": tax_t or Decimal("0"),
            },
            "kts": {
                "computable": has_kts_params and has_prev_go,
                "go_kts_core": go_kts_core,
                "go_kts_spillover": go_kts_spillover,
                "go_kts_total": go_kts_total,
                "share_in_go_core": (go_kts_core / total_go_t) if total_go_t > 0 else None,
                "share_in_go_spillover": (go_kts_spillover / total_go_t) if total_go_t > 0 else None,
                "share_in_go_total": (go_kts_total / total_go_t) if total_go_t > 0 else None,
                "scale_to_grdp_core": (go_kts_core / grdp_t) if grdp_t > 0 else None,
                "scale_to_grdp_spillover": (go_kts_spillover / grdp_t) if grdp_t > 0 else None,
                "scale_to_grdp_total": (go_kts_total / grdp_t) if grdp_t > 0 else None,
            },
            "rankings": {
                "top5_go": top5_go,
                "top5_kts_structure": top5_kts_structure,
                "top5_digitalization_non_ict": top5_digitalization,
            },
            "sectors": sector_results,
        }

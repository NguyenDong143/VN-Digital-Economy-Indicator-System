from decimal import Decimal
from pydantic import BaseModel

from app.db.models import PeriodType


class ProvinceOption(BaseModel):
    code: str
    name: str
    is_national: bool
    has_data: bool = False


class SectorMetricOut(BaseModel):
    code: str
    name: str
    is_core_ict: bool
    go_t: Decimal
    va_t: Decimal
    go_kts: Decimal
    kts_in_sector_go: Decimal
    kts_structure_share: Decimal


class MacroSummaryOut(BaseModel):
    total_go: Decimal
    total_go_prev: Decimal | None = None
    go_growth_yoy: Decimal | None = None
    grdp: Decimal
    grdp_prev: Decimal | None = None
    grdp_growth_yoy: Decimal | None = None
    va_to_go_ratio: Decimal | None = None
    va_to_go_ratio_prev: Decimal | None = None
    product_tax: Decimal


class KtsSummaryOut(BaseModel):
    computable: bool
    go_kts_core: Decimal
    go_kts_spillover: Decimal
    go_kts_total: Decimal
    share_in_go_core: Decimal | None = None
    share_in_go_spillover: Decimal | None = None
    share_in_go_total: Decimal | None = None
    scale_to_grdp_core: Decimal | None = None
    scale_to_grdp_spillover: Decimal | None = None
    scale_to_grdp_total: Decimal | None = None


class RankingsOut(BaseModel):
    top5_go: list[SectorMetricOut]
    top5_kts_structure: list[SectorMetricOut]
    top5_digitalization_non_ict: list[SectorMetricOut]


class ProvinceDashboardItem(BaseModel):
    province_code: str
    province_name: str
    is_national: bool
    macro: MacroSummaryOut
    kts: KtsSummaryOut
    rankings: RankingsOut
    sectors: list[SectorMetricOut]
    warnings: list[str] = []


class DashboardCompareResponse(BaseModel):
    period_type: PeriodType
    year: int
    quarter: int
    base: ProvinceDashboardItem
    targets: list[ProvinceDashboardItem]


class TimeseriesPoint(BaseModel):
    label: str
    year: int
    quarter: int
    total_go: Decimal
    grdp: Decimal
    go_growth_yoy: Decimal | None = None
    grdp_growth_yoy: Decimal | None = None
    va_to_go_ratio: Decimal | None = None
    go_kts_total: Decimal
    share_in_go_total: Decimal | None = None
    scale_to_grdp_total: Decimal | None = None


class ProvinceTimeseries(BaseModel):
    province_code: str
    province_name: str
    is_national: bool
    points: list[TimeseriesPoint]


class DashboardTimeseriesResponse(BaseModel):
    period_type: PeriodType
    series: list[ProvinceTimeseries]


class NationalQuarterSlice(BaseModel):
    label: str
    period_type: PeriodType
    year: int
    quarter: int
    is_forecast: bool
    macro: MacroSummaryOut
    kts: KtsSummaryOut


class NationalDashboardResponse(BaseModel):
    period_type: PeriodType
    year: int
    quarter: int
    is_forecast: bool
    available_years: list[int] = []
    selected: ProvinceDashboardItem
    quarters: list[NationalQuarterSlice]
    quarters_prev: list[NationalQuarterSlice] = []
    annual: NationalQuarterSlice | None = None
    quarterly_series: list[NationalQuarterSlice]

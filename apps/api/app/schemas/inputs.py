import enum
from decimal import Decimal
from pydantic import BaseModel, Field

from app.db.models import PeriodType


class TaxInputMode(str, enum.Enum):
    DIRECT_TAX = "DIRECT_TAX"
    TARGET_GRDP = "TARGET_GRDP"


class SectorInputRow(BaseModel):
    sector_code: str
    sector_name: str
    is_core_ict: bool
    go_value: Decimal | None = Field(default=None, ge=0)
    va_value: Decimal | None = Field(default=None, ge=0)


class ProvinceInputResponse(BaseModel):
    province_code: str
    province_name: str
    period_type: PeriodType
    year: int
    quarter: int
    sectors: list[SectorInputRow]
    product_tax: Decimal | None = None
    total_go: Decimal
    total_sector_va: Decimal
    grdp_total: Decimal
    has_prev_period_data: bool
    prev_period_label: str
    warnings: list[str] = []


class SectorInputUpsert(BaseModel):
    sector_code: str
    go_value: Decimal | None = Field(default=None, ge=0)
    va_value: Decimal | None = Field(default=None, ge=0)


class ProvinceInputUpdateRequest(BaseModel):
    period_type: PeriodType = PeriodType.YEAR
    year: int = Field(ge=2000, le=2100)
    quarter: int = Field(default=0, ge=0, le=4)
    tax_input_mode: TaxInputMode = TaxInputMode.DIRECT_TAX
    product_tax: Decimal | None = None
    grdp_target: Decimal | None = None
    sectors: list[SectorInputUpsert]


class ExcelImportPreviewResponse(BaseModel):
    province_code: str
    period_type: PeriodType
    year: int
    quarter: int
    committed: bool
    sectors: list[SectorInputRow]
    product_tax: Decimal | None = None
    total_go: Decimal
    total_sector_va: Decimal
    grdp_total: Decimal
    errors: list[str] = []
    warnings: list[str] = []


class ForecastQuarterPreview(BaseModel):
    quarter: int
    sectors: list[SectorInputRow]
    product_tax: Decimal | None = None
    total_go: Decimal
    total_sector_va: Decimal
    grdp_total: Decimal
    existing_filled_cells: int
    cells_to_fill: int
    cells_to_overwrite: int
    preserved_cells: int


class AutoForecastResponse(BaseModel):
    status: str
    message: str
    year: int
    committed: bool
    overwrite_existing: bool
    q3: ForecastQuarterPreview
    q4: ForecastQuarterPreview

from decimal import Decimal
from typing import Any
from pydantic import BaseModel, EmailStr, Field

from app.db.models import UserRole


class DtiProvinceRow(BaseModel):
    province_code: str
    province_name: str
    dti_value: Decimal | None = Field(default=None, ge=0, le=10)
    beta_calculated: Decimal | None = None


class DtiBetaYearResponse(BaseModel):
    year: int
    dti_vn_average: Decimal | None = None
    beta_vn_input: Decimal | None = None
    provinces: list[DtiProvinceRow]


class DtiProvinceUpdate(BaseModel):
    province_code: str
    dti_value: Decimal | None = Field(default=None, ge=0, le=10)


class DtiBetaYearUpdateRequest(BaseModel):
    beta_vn_input: Decimal = Field(gt=0)
    provinces: list[DtiProvinceUpdate]


class IctProvinceSectorRow(BaseModel):
    sector_code: str
    sector_name: str
    is_core_ict: bool
    ict_national_rate: Decimal | None = None
    conversion_factor: Decimal | None = None
    ict_province_rate: Decimal | None = None


class IctSpendingYearResponse(BaseModel):
    year: int
    province_code: str
    province_name: str
    rows: list[IctProvinceSectorRow]


class IctRowUpdate(BaseModel):
    sector_code: str
    ict_national_rate: Decimal | None = Field(default=None, ge=0)
    conversion_factor: Decimal | None = Field(default=None, ge=0)


class IctSpendingYearUpdateRequest(BaseModel):
    province_code: str
    rows: list[IctRowUpdate]


class SectorOut(BaseModel):
    id: int
    code: str
    name: str
    is_core_ict: bool
    display_order: int
    is_active: bool


class SectorCreateRequest(BaseModel):
    code: str = Field(min_length=1, max_length=16)
    name: str = Field(min_length=2, max_length=255)
    is_core_ict: bool = False
    display_order: int = 0
    is_active: bool = True


class SectorUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=255)
    is_core_ict: bool | None = None
    display_order: int | None = None
    is_active: bool | None = None


class AdminProvinceOption(BaseModel):
    code: str
    name: str
    is_national: bool


class AdminUserOut(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    role: UserRole
    province_code: str | None = None
    province_name: str | None = None
    is_active: bool


class AdminUsersListResponse(BaseModel):
    users: list[AdminUserOut]
    provinces: list[AdminProvinceOption]


class AdminUserUpdateRequest(BaseModel):
    role: UserRole | None = None
    province_code: str | None = None
    clear_province: bool = False
    is_active: bool | None = None


class AuditLogItem(BaseModel):
    id: int
    created_at: str
    request_id: str | None = None
    event_type: str
    status: str
    actor_user_id: int | None = None
    actor_email: str | None = None
    target_type: str | None = None
    target_id: str | None = None
    ip_address: str | None = None
    user_agent: str | None = None
    details: dict[str, Any] = Field(default_factory=dict)


class AuditLogListResponse(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[AuditLogItem]

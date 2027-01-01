import enum
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class UserRole(str, enum.Enum):
    LAB_ADMIN = "LAB_ADMIN"
    PROVINCE_USER = "PROVINCE_USER"


class PeriodType(str, enum.Enum):
    YEAR = "YEAR"
    QUARTER = "QUARTER"


class EntryType(str, enum.Enum):
    SECTOR = "SECTOR"
    PRODUCT_TAX = "PRODUCT_TAX"


class Province(Base):
    __tablename__ = "provinces"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    is_national: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(150), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(120))
    role: Mapped[UserRole] = mapped_column(Enum(UserRole), default=UserRole.PROVINCE_USER)
    province_id: Mapped[int | None] = mapped_column(ForeignKey("provinces.id"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    refresh_jti: Mapped[str | None] = mapped_column(String(64), nullable=True)
    updated_by: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, onupdate=utcnow)

    province: Mapped[Province | None] = relationship("Province")


class Sector(Base):
    __tablename__ = "sectors"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(255))
    is_core_ict: Mapped[bool] = mapped_column(Boolean, default=False)
    display_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_by: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, onupdate=utcnow)


class MacroInput(Base):
    """Nhóm 1: Dữ liệu GO & VA (triệu đồng) do Tỉnh hoặc Lab KTS (với VN) nhập."""

    __tablename__ = "macro_inputs"

    id: Mapped[int] = mapped_column(primary_key=True)
    province_id: Mapped[int] = mapped_column(ForeignKey("provinces.id"), index=True)
    sector_id: Mapped[int | None] = mapped_column(ForeignKey("sectors.id"), nullable=True)
    entry_type: Mapped[EntryType] = mapped_column(Enum(EntryType), default=EntryType.SECTOR)
    period_type: Mapped[PeriodType] = mapped_column(Enum(PeriodType), default=PeriodType.YEAR)
    year: Mapped[int] = mapped_column(Integer, index=True)
    quarter: Mapped[int] = mapped_column(Integer, default=0)
    go_value: Mapped[Decimal | None] = mapped_column(Numeric(28, 10), nullable=True)
    va_value: Mapped[Decimal | None] = mapped_column(Numeric(28, 10), nullable=True)
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    province: Mapped[Province] = relationship("Province")
    sector: Mapped[Sector | None] = relationship("Sector")

    __table_args__ = (
        UniqueConstraint(
            "province_id",
            "sector_id",
            "entry_type",
            "period_type",
            "year",
            "quarter",
            name="uq_macro_input",
        ),
        Index(
            "uq_macro_input_product_tax",
            "province_id",
            "period_type",
            "year",
            "quarter",
            unique=True,
            sqlite_where=text("entry_type = 'PRODUCT_TAX' AND sector_id IS NULL"),
            postgresql_where=text("entry_type = 'PRODUCT_TAX' AND sector_id IS NULL"),
        ),
    )


class DtiBetaParam(Base):
    """Nhóm 2A (Chỉ Lab KTS): DTI 34 tỉnh & Beta Việt Nam theo năm."""

    __tablename__ = "dti_beta_params"

    id: Mapped[int] = mapped_column(primary_key=True)
    province_id: Mapped[int] = mapped_column(ForeignKey("provinces.id"), index=True)
    year: Mapped[int] = mapped_column(Integer, index=True)
    dti_value: Mapped[Decimal | None] = mapped_column(Numeric(28, 16), nullable=True)
    beta_vn_input: Mapped[Decimal | None] = mapped_column(Numeric(28, 16), nullable=True)
    beta_calculated: Mapped[Decimal | None] = mapped_column(Numeric(28, 16), nullable=True)
    updated_by: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, onupdate=utcnow)

    province: Mapped[Province] = relationship("Province")

    __table_args__ = (UniqueConstraint("province_id", "year", name="uq_dti_beta_year"),)


class IctSpendingParam(Base):
    """Nhóm 2B (Chỉ Lab KTS): Chi tiêu ICT cả nước & Hệ số chuyển đổi theo tỉnh/ngành/năm."""

    __tablename__ = "ict_spending_params"

    id: Mapped[int] = mapped_column(primary_key=True)
    province_id: Mapped[int] = mapped_column(ForeignKey("provinces.id"), index=True)
    sector_id: Mapped[int] = mapped_column(ForeignKey("sectors.id"), index=True)
    year: Mapped[int] = mapped_column(Integer, index=True)
    ict_national_rate: Mapped[Decimal | None] = mapped_column(Numeric(28, 16), nullable=True)
    conversion_factor: Mapped[Decimal | None] = mapped_column(Numeric(28, 16), nullable=True)
    ict_province_rate: Mapped[Decimal | None] = mapped_column(Numeric(28, 16), nullable=True)
    updated_by: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, onupdate=utcnow)

    province: Mapped[Province] = relationship("Province")
    sector: Mapped[Sector] = relationship("Sector")

    __table_args__ = (UniqueConstraint("province_id", "sector_id", "year", name="uq_ict_param"),)


class SecurityAuditLog(Base):
    """Nhật ký kiểm toán bảo mật (append-only, không cung cấp API sửa/xóa)."""

    __tablename__ = "security_audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        server_default=func.now(),
        index=True,
    )
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    actor_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    actor_email: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    target_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    target_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(255), nullable=True)
    details_json: Mapped[str | None] = mapped_column(Text, nullable=True)

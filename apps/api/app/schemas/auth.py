import re

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.db.models import UserRole


def validate_strong_password(value: str) -> str:
    errors: list[str] = []
    if len(value) < 12:
        errors.append("tối thiểu 12 ký tự")
    if not re.search(r"[A-Z]", value):
        errors.append("ít nhất 1 chữ hoa (A-Z)")
    if not re.search(r"[a-z]", value):
        errors.append("ít nhất 1 chữ thường (a-z)")
    if not re.search(r"\d", value):
        errors.append("ít nhất 1 chữ số (0-9)")
    if not re.search(r"[^A-Za-z0-9]", value):
        errors.append("ít nhất 1 ký tự đặc biệt")
    if errors:
        raise ValueError(f"Mật khẩu phải có {', '.join(errors)}.")
    return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_strong_password(value)


class RefreshRequest(BaseModel):
    refresh_token: str | None = None


class UserOut(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    role: UserRole
    province_code: str | None = None
    province_name: str | None = None


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password_strength(cls, value: str) -> str:
        return validate_strong_password(value)


class ChangePasswordResponse(BaseModel):
    status: str = "ok"
    message: str
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: str | None = None
    user: UserOut | None = None


class LogoutResponse(BaseModel):
    status: str = "ok"
    message: str

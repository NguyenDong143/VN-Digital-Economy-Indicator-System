import asyncio
from datetime import datetime, timedelta, timezone
from typing import Callable
from uuid import uuid4

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.db.models import User, UserRole
from app.db.session import get_db

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_PREFIX}/auth/login")


def hash_password(password: str) -> str:
    return bcrypt.hashpw(
        password.encode("utf-8"),
        bcrypt.gensalt(rounds=settings.BCRYPT_ROUNDS),
    ).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not plain_password or not hashed_password:
        return False
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except ValueError:
        return False


async def hash_password_async(password: str) -> str:
    return await asyncio.to_thread(hash_password, password)


async def verify_password_async(plain_password: str, hashed_password: str) -> bool:
    return await asyncio.to_thread(verify_password, plain_password, hashed_password)


def create_token(
    subject: str,
    role: str,
    province_code: str | None,
    token_type: str,
    expires_delta: timedelta,
    token_version: int = 1,
    jti: str | None = None,
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": subject,
        "role": role,
        "province_code": province_code,
        "type": token_type,
        "tv": token_version,
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "jti": jti or uuid4().hex,
        "iat": now,
        "exp": now + expires_delta,
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_access_token(
    email: str,
    role: UserRole,
    province_code: str | None,
    token_version: int = 1,
    jti: str | None = None,
) -> str:
    return create_token(
        subject=email,
        role=role.value,
        province_code=province_code,
        token_type="access",
        expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        token_version=token_version,
        jti=jti,
    )


def create_refresh_token_with_jti(
    email: str,
    role: UserRole,
    province_code: str | None,
    token_version: int = 1,
    jti: str | None = None,
) -> tuple[str, str]:
    token_jti = jti or uuid4().hex
    token = create_token(
        subject=email,
        role=role.value,
        province_code=province_code,
        token_type="refresh",
        expires_delta=timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        token_version=token_version,
        jti=token_jti,
    )
    return token, token_jti


def create_refresh_token(
    email: str,
    role: UserRole,
    province_code: str | None,
    token_version: int = 1,
    jti: str | None = None,
) -> str:
    token, _ = create_refresh_token_with_jti(
        email=email,
        role=role,
        province_code=province_code,
        token_version=token_version,
        jti=jti,
    )
    return token


def decode_token(token: str) -> dict:
    try:
        return jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            issuer=settings.JWT_ISSUER,
            audience=settings.JWT_AUDIENCE,
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token không hợp lệ hoặc đã hết hạn.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    payload = decode_token(token)
    if payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token type.")
    email = str(payload.get("sub") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing subject in token.")

    stmt = (
        select(User)
        .options(selectinload(User.province))
        .where(func.lower(User.email) == email, User.is_active.is_(True))
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tài khoản không tồn tại hoặc bị khóa.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token_tv = payload.get("tv")
    if not isinstance(token_tv, int) or isinstance(token_tv, bool) or token_tv != user.token_version:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập đã hết hiệu lực hoặc bị thu hồi. Vui lòng đăng nhập lại.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_role(*allowed_roles: UserRole) -> Callable:
    async def dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không có quyền truy cập chức năng quản trị Lab KTS.",
            )
        return current_user

    return dependency


async def require_approved_user(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role == UserRole.LAB_ADMIN:
        return current_user
    if current_user.province is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tài khoản đang chờ Lab KTS phê duyệt gán đơn vị trước khi xem số liệu.",
        )
    return current_user


def assert_province_read_access(user: User, province_code: str) -> None:
    if user.role == UserRole.LAB_ADMIN:
        return
    user_province_code = user.province.code if user.province else None
    if user_province_code is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tài khoản chưa được Lab KTS phê duyệt gán đơn vị.",
        )
    normalized = province_code.strip().upper()
    if normalized != "VN" and normalized != user_province_code:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tài khoản địa phương chỉ được xem số liệu của tỉnh/thành phố mình và cả nước (VN).",
        )


def assert_province_write_access(user: User, province_code: str) -> None:
    if user.role == UserRole.LAB_ADMIN:
        return
    user_province_code = user.province.code if user.province else None
    if user_province_code is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tài khoản chưa được Lab KTS phê duyệt gán đơn vị nhập liệu.",
        )
    if user_province_code != province_code:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tài khoản địa phương chỉ được phép nhập và xem biểu mẫu của tỉnh/thành phố mình.",
        )

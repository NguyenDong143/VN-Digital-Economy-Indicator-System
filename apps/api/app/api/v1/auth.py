from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    hash_password_async,
    verify_password_async,
)
from app.db.models import User, UserRole
from app.db.session import get_db
from app.schemas.auth import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["Auth"])


def _to_user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        province_code=user.province.code if user.province else None,
        province_name=user.province.name if user.province else None,
    )


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    normalized_email = str(payload.email).strip().lower()
    stmt = (
        select(User)
        .options(selectinload(User.province))
        .where(func.lower(User.email) == normalized_email)
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None or not user.is_active or not await verify_password_async(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoặc mật khẩu không chính xác.",
        )

    province_code = user.province.code if user.province else None
    return TokenResponse(
        access_token=create_access_token(user.email, user.role, province_code),
        refresh_token=create_refresh_token(user.email, user.role, province_code),
        user=_to_user_out(user),
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    normalized_email = str(payload.email).strip().lower()
    existing = (
        await db.execute(select(User).where(func.lower(User.email) == normalized_email))
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email này đã tồn tại trong hệ thống.",
        )

    user = User(
        email=normalized_email,
        hashed_password=await hash_password_async(payload.password),
        full_name=payload.full_name.strip(),
        role=UserRole.PROVINCE_USER,
        province_id=None,
        is_active=True,
    )
    db.add(user)
    await db.commit()

    stmt = select(User).options(selectinload(User.province)).where(User.id == user.id)
    created = (await db.execute(stmt)).scalar_one()
    province_code = created.province.code if created.province else None
    return TokenResponse(
        access_token=create_access_token(created.email, created.role, province_code),
        refresh_token=create_refresh_token(created.email, created.role, province_code),
        user=_to_user_out(created),
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(payload: RefreshRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    decoded = decode_token(payload.refresh_token)
    if decoded.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token không hợp lệ.")
    email = str(decoded.get("sub") or "").strip().lower()
    stmt = (
        select(User)
        .options(selectinload(User.province))
        .where(func.lower(User.email) == email, User.is_active.is_(True))
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Tài khoản không tồn tại.")

    province_code = user.province.code if user.province else None
    return TokenResponse(
        access_token=create_access_token(user.email, user.role, province_code),
        refresh_token=create_refresh_token(user.email, user.role, province_code),
        user=_to_user_out(user),
    )


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    return _to_user_out(current_user)


@router.post("/change-password", response_model=ChangePasswordResponse)
async def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChangePasswordResponse:
    if not await verify_password_async(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mật khẩu hiện tại không chính xác.",
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mật khẩu mới phải khác mật khẩu hiện tại.",
        )

    current_user.hashed_password = await hash_password_async(payload.new_password)
    await db.commit()
    return ChangePasswordResponse(status="ok", message="Đã đổi mật khẩu thành công.")

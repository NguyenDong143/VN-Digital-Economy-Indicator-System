from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.rate_limit import rate_limit_dependency
from app.core.security import (
    create_access_token,
    create_refresh_token_with_jti,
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
    LogoutResponse,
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


def _cookie_params() -> dict:
    samesite = (settings.AUTH_COOKIE_SAMESITE or "lax").strip().lower()
    if samesite not in {"lax", "strict", "none"}:
        samesite = "lax"
    secure = settings.ENVIRONMENT.strip().lower() == "production" or samesite == "none"
    return {
        "httponly": True,
        "secure": secure,
        "samesite": samesite,
        "path": f"{settings.API_V1_PREFIX}/auth",
    }


def _set_refresh_cookie(response: Response, refresh_token_value: str) -> None:
    response.set_cookie(
        key=settings.AUTH_REFRESH_COOKIE_NAME,
        value=refresh_token_value,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        **_cookie_params(),
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.AUTH_REFRESH_COOKIE_NAME,
        **_cookie_params(),
    )


@router.post(
    "/login",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit_dependency("auth:login", settings.AUTH_LOGIN_RATE_LIMIT))],
)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    normalized_email = str(payload.email).strip().lower()
    stmt = (
        select(User)
        .options(selectinload(User.province))
        .where(func.lower(User.email) == normalized_email)
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None or not user.is_active or not await verify_password_async(payload.password, user.hashed_password):
        reason = "user_not_found" if user is None else ("user_inactive" if not user.is_active else "invalid_password")
        await record_audit_event(
            db,
            event_type="LOGIN_FAILED",
            status="FAILURE",
            request=request,
            actor_user_id=user.id if user is not None else None,
            actor_email=normalized_email,
            target_type="user",
            target_id=str(user.id) if user is not None else None,
            details={"reason": reason},
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoặc mật khẩu không chính xác.",
        )

    province_code = user.province.code if user.province else None
    access_tok = create_access_token(user.email, user.role, province_code, token_version=user.token_version)
    refresh_tok, refresh_jti = create_refresh_token_with_jti(
        user.email, user.role, province_code, token_version=user.token_version
    )
    user.refresh_jti = refresh_jti
    await record_audit_event(
        db,
        event_type="LOGIN_SUCCESS",
        status="SUCCESS",
        request=request,
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="user",
        target_id=str(user.id),
        details={"role": user.role.value, "province_code": province_code},
    )
    await db.commit()
    _set_refresh_cookie(response, refresh_tok)
    return TokenResponse(
        access_token=access_tok,
        refresh_token=refresh_tok,
        user=_to_user_out(user),
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("auth:register", settings.AUTH_REGISTER_RATE_LIMIT))],
)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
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
        token_version=1,
    )
    db.add(user)
    await db.flush()

    access_tok = create_access_token(user.email, user.role, None, token_version=user.token_version)
    refresh_tok, refresh_jti = create_refresh_token_with_jti(
        user.email, user.role, None, token_version=user.token_version
    )
    user.refresh_jti = refresh_jti
    await record_audit_event(
        db,
        event_type="REGISTER",
        status="SUCCESS",
        request=request,
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="user",
        target_id=str(user.id),
        details={"role": user.role.value},
    )
    await db.commit()

    stmt = select(User).options(selectinload(User.province)).where(User.id == user.id)
    created = (await db.execute(stmt)).scalar_one()
    _set_refresh_cookie(response, refresh_tok)
    return TokenResponse(
        access_token=access_tok,
        refresh_token=refresh_tok,
        user=_to_user_out(created),
    )


@router.post(
    "/refresh",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit_dependency("auth:refresh", settings.AUTH_REFRESH_RATE_LIMIT))],
)
async def refresh_token(
    request: Request,
    response: Response,
    payload: RefreshRequest | None = Body(default=None),
    db: AsyncSession = Depends(get_db),
) -> TokenResponse | JSONResponse:
    raw_refresh = (
        payload.refresh_token.strip()
        if payload is not None and payload.refresh_token
        else request.cookies.get(settings.AUTH_REFRESH_COOKIE_NAME)
    )
    if not raw_refresh:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Thiếu refresh token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    decoded = decode_token(raw_refresh)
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
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Tài khoản không tồn tại hoặc bị khóa.")
    token_tv = decoded.get("tv")
    if not isinstance(token_tv, int) or isinstance(token_tv, bool) or token_tv != user.token_version:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập đã hết hiệu lực hoặc bị thu hồi. Vui lòng đăng nhập lại.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token_jti = decoded.get("jti")
    if not isinstance(token_jti, str) or not token_jti or not user.refresh_jti or token_jti != user.refresh_jti:
        # Refresh token replay attack detected -> revoke ALL active sessions immediately
        user.token_version = (user.token_version or 1) + 1
        user.refresh_jti = None
        await record_audit_event(
            db,
            event_type="REFRESH_REPLAY_DETECTED",
            status="WARNING",
            request=request,
            actor_user_id=user.id,
            actor_email=user.email,
            target_type="user",
            target_id=str(user.id),
            details={"reason": "refresh_jti_mismatch"},
        )
        await db.commit()
        err_resp = JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": "Phát hiện tái sử dụng refresh token. Toàn bộ phiên đăng nhập đã bị thu hồi."},
            headers={"WWW-Authenticate": "Bearer"},
        )
        _clear_refresh_cookie(err_resp)
        return err_resp

    province_code = user.province.code if user.province else None
    new_access_tok = create_access_token(user.email, user.role, province_code, token_version=user.token_version)
    new_refresh_tok, new_refresh_jti = create_refresh_token_with_jti(
        user.email, user.role, province_code, token_version=user.token_version
    )
    user.refresh_jti = new_refresh_jti
    await record_audit_event(
        db,
        event_type="REFRESH_ROTATED",
        status="SUCCESS",
        request=request,
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="user",
        target_id=str(user.id),
    )
    await db.commit()
    _set_refresh_cookie(response, new_refresh_tok)
    return TokenResponse(
        access_token=new_access_tok,
        refresh_token=new_refresh_tok,
        user=_to_user_out(user),
    )


@router.post("/logout", response_model=LogoutResponse)
async def logout(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LogoutResponse:
    current_user.token_version = (current_user.token_version or 1) + 1
    current_user.refresh_jti = None
    await record_audit_event(
        db,
        event_type="LOGOUT",
        status="SUCCESS",
        request=request,
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        target_type="user",
        target_id=str(current_user.id),
    )
    await db.commit()
    _clear_refresh_cookie(response)
    return LogoutResponse(status="ok", message="Đã đăng xuất thành công")


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    return _to_user_out(current_user)


@router.post(
    "/change-password",
    response_model=ChangePasswordResponse,
    dependencies=[Depends(rate_limit_dependency("auth:change-password", settings.AUTH_CHANGE_PASSWORD_RATE_LIMIT))],
)
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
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
    current_user.token_version = (current_user.token_version or 1) + 1
    province_code = current_user.province.code if current_user.province else None
    new_access_token = create_access_token(
        current_user.email,
        current_user.role,
        province_code,
        token_version=current_user.token_version,
    )
    new_refresh_token, new_refresh_jti = create_refresh_token_with_jti(
        current_user.email,
        current_user.role,
        province_code,
        token_version=current_user.token_version,
    )
    current_user.refresh_jti = new_refresh_jti
    await record_audit_event(
        db,
        event_type="PASSWORD_CHANGED",
        status="SUCCESS",
        request=request,
        actor_user_id=current_user.id,
        actor_email=current_user.email,
        target_type="user",
        target_id=str(current_user.id),
    )
    await db.commit()
    _set_refresh_cookie(response, new_refresh_token)
    return ChangePasswordResponse(
        status="ok",
        message="Đã đổi mật khẩu thành công.",
        access_token=new_access_token,
        refresh_token=new_refresh_token,
        token_type="bearer",
        user=_to_user_out(current_user),
    )

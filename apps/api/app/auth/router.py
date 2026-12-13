from uuid import uuid4

from fastapi import APIRouter, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency, SettingsDependency
from app.auth.schemas import (
    AuthResponse,
    AvatarUploadRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RefreshRequest,
    RegisterRequest,
    UserResponse,
)
from app.auth.service import AuthService
from app.errors import APIError
from app.media.schemas import MediaUploadResponse
from app.rate_limit import client_ip, enforce_rate_limit, login_identity
from app.storage.object_keys import is_avatar_key

router = APIRouter(prefix="/auth", tags=["auth"])

_MAX_AVATAR_BYTES = 10 * 1024 * 1024
_AVATAR_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def _user_response(user, media_storage=None) -> UserResponse:
    avatar_url = (
        media_storage.create_download_url(object_key=user.avatar_object_key)
        if is_avatar_key(getattr(user, "avatar_object_key", None), user.id)
        and media_storage is not None
        else None
    )
    return UserResponse(
        id=user.id,
        email=user.email,
        nickname=user.nickname,
        avatar_key=user.avatar_key,
        avatar_url=avatar_url,
        gender=user.gender,
        created_at=user.created_at,
    )


def _auth_response(user, tokens, media_storage=None) -> AuthResponse:
    return AuthResponse(
        access_token=tokens.access_token,
        refresh_token=tokens.refresh_token,
        user=_user_response(user, media_storage),
    )


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> AuthResponse:
    enforce_rate_limit(
        request,
        bucket="register-ip",
        identity=client_ip(request),
        limit=settings.rate_limit_register_max,
        window_seconds=settings.rate_limit_register_window_seconds,
    )
    enforce_rate_limit(
        request,
        bucket="register-email",
        identity=login_identity(request, payload.email),
        limit=settings.rate_limit_register_email_max,
        window_seconds=settings.rate_limit_register_window_seconds,
    )
    user, tokens = AuthService(session, settings).register(
        payload.email,
        payload.password,
        payload.nickname,
    )
    return _auth_response(user, tokens, request.app.state.media_storage)


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> AuthResponse:
    enforce_rate_limit(
        request,
        bucket="login",
        identity=login_identity(request, payload.email),
        limit=settings.rate_limit_login_max,
        window_seconds=settings.rate_limit_login_window_seconds,
    )
    enforce_rate_limit(
        request,
        bucket="login-ip",
        identity=client_ip(request),
        limit=settings.rate_limit_login_max * 3,
        window_seconds=settings.rate_limit_login_window_seconds,
    )
    user, tokens = AuthService(session, settings).login(payload.email, payload.password)
    return _auth_response(user, tokens, request.app.state.media_storage)


@router.post("/refresh", response_model=AuthResponse)
def refresh(
    payload: RefreshRequest,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> AuthResponse:
    user, tokens = AuthService(session, settings).refresh(payload.refresh_token)
    return _auth_response(user, tokens, request.app.state.media_storage)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    payload: RefreshRequest,
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
) -> Response:
    AuthService(session, settings).logout(user, payload.refresh_token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=UserResponse)
def current_user(user: CurrentUser, request: Request) -> UserResponse:
    return _user_response(user, request.app.state.media_storage)


@router.patch("/me", response_model=UserResponse)
def update_current_user(
    payload: ProfileUpdateRequest,
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> UserResponse:
    updated = AuthService(session, settings).update_profile(
        user,
        payload.model_dump(exclude_unset=True),
    )
    return _user_response(updated, request.app.state.media_storage)


@router.post("/me/avatar-upload", response_model=MediaUploadResponse)
def create_avatar_upload(
    payload: AvatarUploadRequest,
    user: CurrentUser,
    request: Request,
) -> MediaUploadResponse:
    if payload.size_bytes > _MAX_AVATAR_BYTES:
        raise APIError(413, "media_too_large", "Avatar exceeds the 10 MB limit")
    normalized_type = payload.content_type.split(";")[0].strip().lower()
    extension = _AVATAR_TYPES.get(normalized_type)
    if extension is None:
        raise APIError(422, "unsupported_media_type", "Avatar must be jpeg, png, or webp")
    object_key = f"avatars/{user.id}/{uuid4()}{extension}"
    target = request.app.state.media_storage.create_upload_target(
        object_key=object_key,
        content_type=normalized_type,
        size_bytes=payload.size_bytes,
    )
    return MediaUploadResponse(
        object_key=object_key,
        upload_url=target.url,
        method=target.method,
        headers=target.headers,
    )

from uuid import uuid4

from fastapi import APIRouter, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency, SettingsDependency
from app.auth.schemas import (
    AuthResponse,
    AvatarUploadRequest,
    ChangePasswordRequest,
    DeleteAccountRequest,
    EmailOnlyRequest,
    LoginRequest,
    MessageResponse,
    PasswordResetRequest,
    ProfileUpdateRequest,
    RefreshRequest,
    RegisterRequest,
    UserResponse,
    VerifyEmailRequest,
)
from app.auth.service import AuthService
from app.errors import APIError
from app.media.schemas import MediaUploadResponse
from app.rate_limit import client_ip, enforce_rate_limit, login_identity
from app.storage.object_keys import is_avatar_key

router = APIRouter(prefix="/auth", tags=["auth"])


def _service(session, settings, request):
    return AuthService(
        session, settings, email_sender=getattr(request.app.state, "email_sender", None)
    )


def _account_rate_limit(request, settings, bucket, email):
    enforce_rate_limit(
        request,
        bucket=bucket,
        identity=login_identity(request, email),
        limit=settings.rate_limit_account_code_max,
        window_seconds=settings.rate_limit_account_code_window_seconds,
    )
    enforce_rate_limit(
        request,
        bucket=f"{bucket}-ip",
        identity=client_ip(request),
        limit=settings.rate_limit_account_code_max * 3,
        window_seconds=settings.rate_limit_account_code_window_seconds,
    )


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
        email_verified=getattr(user, "email_verified_at", None) is not None,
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
    user, tokens = _service(session, settings, request).register(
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
    user, tokens = _service(session, settings, request).login(payload.email, payload.password)
    return _auth_response(user, tokens, request.app.state.media_storage)


@router.post("/refresh", response_model=AuthResponse)
def refresh(
    payload: RefreshRequest,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> AuthResponse:
    user, tokens = _service(session, settings, request).refresh(payload.refresh_token)
    return _auth_response(user, tokens, request.app.state.media_storage)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    payload: RefreshRequest,
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> Response:
    _service(session, settings, request).logout(user, payload.refresh_token)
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
    updated = _service(session, settings, request).update_profile(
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


_UNIFORM_CODE_MESSAGE = "If this email is registered, a code has been sent."


@router.post("/email-verification/request", response_model=MessageResponse)
def request_email_verification(
    payload: EmailOnlyRequest,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> MessageResponse:
    _account_rate_limit(request, settings, "verify-request", payload.email)
    _service(session, settings, request).request_email_verification(payload.email)
    return MessageResponse(message=_UNIFORM_CODE_MESSAGE)


@router.post("/email-verification/confirm", response_model=MessageResponse)
def confirm_email_verification(
    payload: VerifyEmailRequest,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> MessageResponse:
    _account_rate_limit(request, settings, "verify-confirm", payload.email)
    _service(session, settings, request).confirm_email_verification(payload.email, payload.code)
    return MessageResponse(message="Email verified.")


@router.post("/password/forgot", response_model=MessageResponse)
def forgot_password(
    payload: EmailOnlyRequest,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> MessageResponse:
    _account_rate_limit(request, settings, "password-forgot", payload.email)
    _service(session, settings, request).request_password_reset(payload.email)
    return MessageResponse(message=_UNIFORM_CODE_MESSAGE)


@router.post("/password/reset", response_model=MessageResponse)
def reset_password(
    payload: PasswordResetRequest,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> MessageResponse:
    _account_rate_limit(request, settings, "password-reset", payload.email)
    _service(session, settings, request).reset_password(
        payload.email, payload.token, payload.new_password
    )
    return MessageResponse(message="Password has been reset.")


@router.post("/me/password", response_model=AuthResponse)
def change_password(
    payload: ChangePasswordRequest,
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> AuthResponse:
    tokens = _service(session, settings, request).change_password(
        user, payload.current_password, payload.new_password
    )
    return _auth_response(user, tokens, request.app.state.media_storage)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    payload: DeleteAccountRequest,
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> Response:
    _service(session, settings, request).delete_account(user, payload.password)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

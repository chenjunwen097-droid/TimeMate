from fastapi import APIRouter, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency, SettingsDependency
from app.auth.schemas import (
    AuthResponse,
    LoginRequest,
    ProfileUpdateRequest,
    RefreshRequest,
    RegisterRequest,
    UserResponse,
)
from app.auth.service import AuthService

router = APIRouter(prefix="/auth", tags=["auth"])


def _auth_response(user, tokens) -> AuthResponse:
    return AuthResponse(
        access_token=tokens.access_token,
        refresh_token=tokens.refresh_token,
        user=UserResponse.model_validate(user),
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
) -> AuthResponse:
    user, tokens = AuthService(session, settings).register(
        payload.email,
        payload.password,
        payload.nickname,
    )
    return _auth_response(user, tokens)


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    session: SessionDependency,
    settings: SettingsDependency,
) -> AuthResponse:
    user, tokens = AuthService(session, settings).login(payload.email, payload.password)
    return _auth_response(user, tokens)


@router.post("/refresh", response_model=AuthResponse)
def refresh(
    payload: RefreshRequest,
    session: SessionDependency,
    settings: SettingsDependency,
) -> AuthResponse:
    user, tokens = AuthService(session, settings).refresh(payload.refresh_token)
    return _auth_response(user, tokens)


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
def current_user(user: CurrentUser) -> UserResponse:
    return UserResponse.model_validate(user)


@router.patch("/me", response_model=UserResponse)
def update_current_user(
    payload: ProfileUpdateRequest,
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
) -> UserResponse:
    updated = AuthService(session, settings).update_profile(
        user,
        payload.model_dump(exclude_unset=True),
    )
    return UserResponse.model_validate(updated)

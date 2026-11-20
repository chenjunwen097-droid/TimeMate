from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Request

from app.auth.dependencies import CurrentUser, SessionDependency
from app.errors import APIError
from app.media.schemas import MediaUploadRequest, MediaUploadResponse
from app.models import CoupleMember

router = APIRouter(prefix="/media", tags=["media"])

MAX_MEDIA_BYTES = 50 * 1024 * 1024
ALLOWED_TYPES = {
    "image": {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
    },
    "video": {
        "video/mp4": ".mp4",
        "video/quicktime": ".mov",
        "video/webm": ".webm",
    },
    "voice": {
        "audio/aac": ".aac",
        "audio/m4a": ".m4a",
        "audio/mp4": ".m4a",
        "audio/mpeg": ".mp3",
        "audio/wav": ".wav",
        "audio/webm": ".webm",
    },
    "file": {
        "application/pdf": ".pdf",
        "application/zip": ".zip",
        "application/msword": ".doc",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
        "text/plain": ".txt",
    },
}


@router.post("/uploads", response_model=MediaUploadResponse)
def create_media_upload(
    payload: MediaUploadRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MediaUploadResponse:
    membership = session.get(CoupleMember, user.id)
    if membership is None:
        raise APIError(403, "not_couple_member", "Couple membership is required")
    if payload.size_bytes > MAX_MEDIA_BYTES:
        raise APIError(413, "media_too_large", "Media exceeds the 50 MB limit")
    extension = ALLOWED_TYPES[payload.kind].get(payload.content_type.lower())
    if extension is None:
        raise APIError(422, "unsupported_media_type", "Media type is not supported")
    safe_stem = Path(payload.file_name).stem[:80] or "attachment"
    object_key = f"shared-media/{membership.couple_id}/{uuid4()}-{safe_stem}{extension}"
    target = request.app.state.media_storage.create_upload_target(
        object_key=object_key,
        content_type=payload.content_type.lower(),
        size_bytes=payload.size_bytes,
    )
    return MediaUploadResponse(
        object_key=object_key,
        upload_url=target.url,
        method=target.method,
        headers=target.headers,
    )

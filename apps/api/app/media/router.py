import re
from uuid import uuid4

from fastapi import APIRouter, Request

from app.auth.dependencies import CurrentUser, SessionDependency
from app.errors import APIError
from app.media.schemas import MediaUploadRequest, MediaUploadResponse
from app.models import CoupleMember

router = APIRouter(prefix="/media", tags=["media"])

MAX_MEDIA_BYTES = 50 * 1024 * 1024
MAX_MEDIA_BYTES_BY_KIND = {
    "image": 20 * 1024 * 1024,
    "voice": 20 * 1024 * 1024,
    "video": 50 * 1024 * 1024,
    "file": 50 * 1024 * 1024,
}


def split_stem_ext(base: str) -> tuple[str, str]:
    """Deterministic (stem, ext) split for a basename.

    Path.stem/suffix changed in Python 3.14 for leading-dot names
    (``...hidden`` stem ``..`` on 3.12, ``...hidden`` on 3.14), which
    made CI (uv picks newest Python) disagree with prod (3.12).
    A name whose pre-dot part is only dots has no usable stem.
    """
    if "." not in base:
        return base, ""
    head, _, tail = base.rpartition(".")
    if not head.strip("."):
        return "", f".{tail.lower()}" if tail else ""
    return head, f".{tail.lower()}" if tail else ""


def sanitize_file_stem(file_name: str) -> str:
    """Safe object-key stem: basename only, no traversal/separators/dots."""
    base = re.split(r"[/\\]", file_name or "")[-1]
    stem, _ext = split_stem_ext(base)
    stem = re.sub(r"[^0-9A-Za-z\u4e00-\u9fff_-]+", "-", stem)
    stem = re.sub(r"-+", "-", stem).strip("-._")
    return stem[:80] or "attachment"


def normalize_content_type(value: str) -> str:
    return value.split(";")[0].strip().lower()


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
    kind_limit = MAX_MEDIA_BYTES_BY_KIND[payload.kind]
    if payload.size_bytes > kind_limit:
        raise APIError(
            413, "media_too_large", f"Media exceeds the {kind_limit // (1024 * 1024)} MB limit"
        )
    content_type = normalize_content_type(payload.content_type)
    extension = ALLOWED_TYPES[payload.kind].get(content_type)
    if extension is None:
        raise APIError(422, "unsupported_media_type", "Media type is not supported")
    _stem, file_ext = split_stem_ext(re.split(r"[/\\]", payload.file_name)[-1])
    if file_ext and file_ext not in set(ALLOWED_TYPES[payload.kind].values()):
        raise APIError(422, "media_type_mismatch", "File extension does not match media kind")
    safe_stem = sanitize_file_stem(payload.file_name)
    object_key = f"shared-media/{membership.couple_id}/{uuid4()}-{safe_stem}{extension}"
    target = request.app.state.media_storage.create_upload_target(
        object_key=object_key,
        content_type=content_type,
        size_bytes=payload.size_bytes,
    )
    return MediaUploadResponse(
        object_key=object_key,
        upload_url=target.url,
        method=target.method,
        headers=target.headers,
    )

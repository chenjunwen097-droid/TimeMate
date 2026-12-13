"""Object-key authorization helpers (B1).

Every object in the shared bucket lives under a server-generated prefix that
encodes its owner scope:

- ``shared-media/{couple_id}/...``  couple-shared chat/status media
- ``room-prints/{couple_id}/...``   darkroom uploads for that couple
- ``room-negatives/{digest}.webp``  derived film-negative cache (hash of source)
- ``avatars/{user_id}/...``         a user's avatar
- ``private-vent-audio/{user_id}/...`` / ``speech-to-text/{user_id}/...``
  private audio, only ever reached through the owning attempt row

A client-supplied or stored key may only be referenced, read, or signed when
it sits under the prefix of the scope it is being used for. Anything else
(another couple, a private-vent object, traversal) is rejected/not signed.
"""

from __future__ import annotations

import re
from typing import Any

from app.errors import APIError

_NEGATIVE_KEY = re.compile(r"^room-negatives/[0-9a-f]{24}\.webp$")


def _is_safe_key(object_key: Any) -> bool:
    return (
        isinstance(object_key, str)
        and bool(object_key)
        and not object_key.startswith("/")
        and "\\" not in object_key
        and ".." not in object_key.split("/")
    )


def _under(object_key: Any, prefix: str) -> bool:
    return (
        _is_safe_key(object_key)
        and object_key.startswith(prefix)
        and len(object_key) > len(prefix)
    )


def is_couple_shared_media_key(object_key: Any, couple_id: str) -> bool:
    return _under(object_key, f"shared-media/{couple_id}/")


def is_room_print_key(object_key: Any, couple_id: str) -> bool:
    return _under(object_key, f"room-prints/{couple_id}/")


def is_room_photo_key(object_key: Any, couple_id: str) -> bool:
    """Keys a couple may hang on its darkroom wall / sign in the room."""
    return (
        is_couple_shared_media_key(object_key, couple_id)
        or is_room_print_key(object_key, couple_id)
        or (isinstance(object_key, str) and bool(_NEGATIVE_KEY.match(object_key)))
    )


def is_avatar_key(object_key: Any, user_id: str) -> bool:
    return _under(object_key, f"avatars/{user_id}/")


def require_couple_shared_media_key(object_key: Any, couple_id: str) -> str:
    if not is_couple_shared_media_key(object_key, couple_id):
        raise APIError(422, "invalid_object_key", "Object key is not valid for this couple")
    return object_key


def require_room_photo_key(object_key: Any, couple_id: str) -> str:
    # Negatives are server-derived; clients may only reference their own
    # shared-media / room-prints uploads when creating a print.
    if not (
        is_couple_shared_media_key(object_key, couple_id)
        or is_room_print_key(object_key, couple_id)
    ):
        raise APIError(422, "invalid_object_key", "Object key is not valid for this couple")
    return object_key


# Client-writable message metadata. Everything else — notably the
# server-reserved transcript/caption/memory_body/vocal_emotion/url fields —
# is dropped so a client cannot forge monitoring or memory content (B1).
_CLIENT_METADATA_STR = {
    "content_type": 100,
    "file_name": 255,
    "source": 32,
    "emotion": 32,
    "bilateral_kind": 32,
    "bilateral_session_id": 64,
    "relay_mode": 32,
}
_CLIENT_METADATA_NUMBER = {"size_bytes", "duration_ms"}


def sanitize_client_message_metadata(
    metadata: dict[str, Any] | None,
    *,
    couple_id: str,
) -> dict[str, Any]:
    raw = metadata or {}
    cleaned: dict[str, Any] = {}
    if "object_key" in raw:
        cleaned["object_key"] = require_couple_shared_media_key(
            raw.get("object_key"), couple_id
        )
    for key, max_length in _CLIENT_METADATA_STR.items():
        value = raw.get(key)
        if isinstance(value, str) and value and len(value) <= max_length:
            cleaned[key] = value
    for key in _CLIENT_METADATA_NUMBER:
        value = raw.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0:
            cleaned[key] = value
    if isinstance(raw.get("sealed"), bool):
        cleaned["sealed"] = raw["sealed"]
    return cleaned

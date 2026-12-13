from __future__ import annotations

import hashlib
import io
import logging
import threading
from typing import Any

try:
    from PIL import Image, ImageEnhance, ImageOps
except Exception:  # pragma: no cover - optional fallback if Pillow unavailable
    Image = None  # type: ignore[assignment]
    ImageEnhance = None  # type: ignore[assignment]
    ImageOps = None  # type: ignore[assignment]


logger = logging.getLogger(__name__)
MAX_NEGATIVE_PIXELS = 40_000_000  # 40MP decompression-bomb guard
_key_locks: dict[str, threading.Lock] = {}
_key_locks_guard = threading.Lock()


def _key_lock(key: str) -> threading.Lock:
    with _key_locks_guard:
        return _key_locks.setdefault(key, threading.Lock())


def negative_cache_key(source_object_key: str) -> str:
    digest = hashlib.sha256(source_object_key.encode("utf-8")).hexdigest()[:24]
    return f"room-negatives/{digest}.webp"


def render_film_negative_webp(image_bytes: bytes, *, max_width: int = 640) -> bytes:
    """Render a realistic warm-orange C-41 35mm color film negative WebP thumbnail."""
    if Image is None or ImageOps is None or ImageEnhance is None:
        raise RuntimeError("Pillow is not installed")

    with Image.open(io.BytesIO(image_bytes)) as raw:
        if raw.width * raw.height > MAX_NEGATIVE_PIXELS:
            raise ValueError(
                f"Image {raw.width}x{raw.height} exceeds {MAX_NEGATIVE_PIXELS} pixel limit"
            )
        img = ImageOps.exif_transpose(raw).convert("RGB")
        if img.width > max_width:
            new_height = max(1, round(img.height * (max_width / img.width)))
            img = img.resize((max_width, new_height), Image.Resampling.LANCZOS)

        inverted = ImageOps.invert(img)
        inverted = ImageEnhance.Contrast(inverted).enhance(0.92)
        r_band, g_band, b_band = inverted.split()
        # Apply classic warm amber-orange C-41 color negative base mask
        r_masked = r_band.point(lambda v: min(255, int(v * 0.92 + 42)))
        g_masked = g_band.point(lambda v: min(255, int(v * 0.72 + 16)))
        b_masked = b_band.point(lambda v: min(255, int(v * 0.52)))
        negative = Image.merge("RGB", (r_masked, g_masked, b_masked))

        output = io.BytesIO()
        negative.save(output, format="WEBP", quality=82, method=4)
        return output.getvalue()


def ensure_negative_object_key(media_storage: Any, source_object_key: str) -> str | None:
    """Lazily generate and cache a film negative thumbnail in object storage."""
    if media_storage is None or not source_object_key:
        return None
    if not (
        hasattr(media_storage, "object_exists")
        and hasattr(media_storage, "get_bytes")
        and hasattr(media_storage, "put_bytes")
    ):
        return None

    target_key = negative_cache_key(source_object_key)
    with _key_lock(target_key):
        try:
            if media_storage.object_exists(object_key=target_key):
                return target_key
            source_bytes = media_storage.get_bytes(object_key=source_object_key)
            if not source_bytes:
                return None
            negative_bytes = render_film_negative_webp(source_bytes)
            if media_storage.put_bytes(
                object_key=target_key,
                data=negative_bytes,
                content_type="image/webp",
            ):
                return target_key
        except Exception:
            logger.warning("film negative generation failed for %s", source_object_key)
            return None
    return None

import mimetypes
import os
import re
from pathlib import Path

from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse
from django.utils._os import safe_join
from rest_framework.exceptions import ValidationError

MAX_ATTACHMENT_SIZE_BYTES = 25 * 1024 * 1024  # 25 MB
MAX_ATTACHMENTS_PER_MESSAGE = 10

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".avif"}
VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".m4v", ".ogv", ".avi", ".mkv"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".ogg", ".oga", ".m4a", ".aac", ".flac", ".weba", ".opus"}
DOCUMENT_EXTENSIONS = {
    ".pdf",
    ".txt",
    ".csv",
    ".md",
    ".json",
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
    ".ppt",
    ".pptx",
    ".zip",
}
ALLOWED_EXTENSIONS = (
    IMAGE_EXTENSIONS | VIDEO_EXTENSIONS | AUDIO_EXTENSIONS | DOCUMENT_EXTENSIONS
)

BLOCKED_CONTENT_TYPES = {
    "image/svg+xml",
    "text/html",
    "application/xhtml+xml",
    "application/javascript",
    "text/javascript",
}

INLINE_SAFE_PREFIXES = ("image/", "video/", "audio/")
INLINE_SAFE_TYPES = {"application/pdf", "text/plain"}

_RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")


def classify_media_type(filename: str, content_type: str = "") -> str:
    ext = Path(filename or "").suffix.lower()
    ctype = (content_type or "").split(";")[0].strip().lower()

    if ctype.startswith("image/") and ctype != "image/svg+xml" and ext in IMAGE_EXTENSIONS:
        return "image"
    if ctype.startswith("audio/") and ext in AUDIO_EXTENSIONS | {".webm", ".ogg"}:
        return "audio"
    if ctype.startswith("video/") and ext in VIDEO_EXTENSIONS:
        return "video"

    if ext in IMAGE_EXTENSIONS:
        return "image"
    if ext in AUDIO_EXTENSIONS:
        return "audio"
    if ext in VIDEO_EXTENSIONS:
        return "video"
    return "file"


def validate_uploaded_files(files):
    if len(files) > MAX_ATTACHMENTS_PER_MESSAGE:
        raise ValidationError(
            {"files": f"You can attach at most {MAX_ATTACHMENTS_PER_MESSAGE} files per message."}
        )

    validated = []
    for uploaded in files:
        name = os.path.basename(getattr(uploaded, "name", "") or "file")
        ext = Path(name).suffix.lower()
        content_type = (
            getattr(uploaded, "content_type", "") or mimetypes.guess_type(name)[0] or "application/octet-stream"
        ).split(";")[0].strip().lower()

        if ext not in ALLOWED_EXTENSIONS or content_type in BLOCKED_CONTENT_TYPES:
            raise ValidationError(
                {
                    "files": (
                        f"Unsupported file type for '{name}'. Supported formats: images, "
                        "videos, audio, PDFs, Office documents, text, and ZIP archives."
                    )
                }
            )

        size = getattr(uploaded, "size", 0) or 0
        if size > MAX_ATTACHMENT_SIZE_BYTES:
            max_mb = MAX_ATTACHMENT_SIZE_BYTES // (1024 * 1024)
            raise ValidationError(
                {"files": f"'{name}' exceeds the {max_mb} MB file size limit."}
            )

        validated.append(
            {
                "file": uploaded,
                "file_name": name[:255],
                "file_size": size,
                "content_type": content_type[:127],
                "media_type": classify_media_type(name, content_type),
            }
        )

    return validated


def _iter_file_range(file_obj, start: int, length: int, chunk_size: int = 8192):
    with file_obj:
        file_obj.seek(start)
        remaining = length
        while remaining > 0:
            data = file_obj.read(min(chunk_size, remaining))
            if not data:
                break
            remaining -= len(data)
            yield data


def serve_media(request, path):
    """Serve media files safely with HTTP Range support for audio/video streaming."""
    try:
        full_path = safe_join(str(settings.MEDIA_ROOT), path)
    except ValueError as exc:
        raise Http404("Invalid media path.") from exc

    if not os.path.isfile(full_path):
        raise Http404("Media file not found.")

    content_type, _ = mimetypes.guess_type(full_path)
    content_type = content_type or "application/octet-stream"
    if content_type in BLOCKED_CONTENT_TYPES:
        content_type = "application/octet-stream"

    file_size = os.path.getsize(full_path)
    filename = os.path.basename(full_path)
    is_inline_safe = (
        content_type.startswith(INLINE_SAFE_PREFIXES) or content_type in INLINE_SAFE_TYPES
    )
    disposition = "inline" if is_inline_safe else f'attachment; filename="{filename}"'

    range_header = request.META.get("HTTP_RANGE", "").strip()
    match = _RANGE_RE.fullmatch(range_header) if range_header else None

    if match and file_size > 0:
        start_str, end_str = match.groups()
        if start_str == "" and end_str == "":
            match = None
        else:
            if start_str == "":
                suffix_len = int(end_str)
                start = max(0, file_size - suffix_len)
                end = file_size - 1
            else:
                start = int(start_str)
                end = int(end_str) if end_str else file_size - 1
                end = min(end, file_size - 1)

            if start >= file_size or start > end:
                resp = HttpResponse(status=416)
                resp["Content-Range"] = f"bytes */{file_size}"
                return resp

            length = end - start + 1
            resp = FileResponse(
                _iter_file_range(open(full_path, "rb"), start, length),
                status=206,
                content_type=content_type,
            )
            resp["Content-Length"] = str(length)
            resp["Content-Range"] = f"bytes {start}-{end}/{file_size}"
            resp["Accept-Ranges"] = "bytes"
            resp["Content-Disposition"] = disposition
            resp["X-Content-Type-Options"] = "nosniff"
            return resp

    resp = FileResponse(open(full_path, "rb"), content_type=content_type)
    resp["Content-Length"] = str(file_size)
    resp["Accept-Ranges"] = "bytes"
    resp["Content-Disposition"] = disposition
    resp["X-Content-Type-Options"] = "nosniff"
    return resp

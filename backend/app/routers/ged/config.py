from pathlib import Path

STORAGE_ROOT = Path(__file__).resolve().parents[3] / "storage" / "ged"
MEDIA_ROOT = Path(__file__).resolve().parents[3] / "storage" / "media"
TEMP_MEDIA_ROOT = MEDIA_ROOT.parent / "media-temp"

MAX_FILE_SIZE = 20 * 1024 * 1024
MAX_MEDIA_SIZE = 10 * 1024 * 1024

ALLOWED_EXTENSIONS = {
    ".aac", ".avif", ".csv", ".doc", ".docx", ".gif", ".jpeg", ".jpg",
    ".m4a", ".m4v", ".mov", ".mp3", ".mp4", ".odp", ".ods", ".odt",
    ".ogg", ".ogv", ".pdf", ".png", ".ppt", ".pptx", ".svg", ".txt",
    ".wav", ".webm", ".webp", ".xls", ".xlsx",
}
GED_DOCUMENT_EXTENSIONS = {".docx", ".pdf", ".xlsx"}

MEDIA_CONTENT_TYPES = {
    ".aac": "audio/aac",
    ".avif": "image/avif",
    ".gif": "image/gif",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".m4a": "audio/mp4",
    ".m4v": "video/x-m4v",
    ".mov": "video/quicktime",
    ".mp3": "audio/mpeg",
    ".mp4": "video/mp4",
    ".ogg": "audio/ogg",
    ".ogv": "video/ogg",
    ".png": "image/png",
    ".wav": "audio/wav",
    ".webm": "video/webm",
    ".webp": "image/webp",
}

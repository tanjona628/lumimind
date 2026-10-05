from pathlib import Path

STORAGE_ROOT = Path(__file__).resolve().parents[3] / "storage" / "ged"
MEDIA_ROOT = Path(__file__).resolve().parents[3] / "storage" / "media"

MAX_FILE_SIZE = 20 * 1024 * 1024
MAX_MEDIA_SIZE = 10 * 1024 * 1024

ALLOWED_EXTENSIONS = {
    ".avif", ".csv", ".doc", ".docx", ".gif", ".jpeg", ".jpg", ".odp",
    ".ods", ".odt", ".pdf", ".png", ".ppt", ".pptx", ".svg", ".txt",
    ".webp", ".xls", ".xlsx",
}

IMAGE_CONTENT_TYPES = {
    ".avif": "image/avif",
    ".gif": "image/gif",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}

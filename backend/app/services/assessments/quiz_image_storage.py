from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.services.storage.object_storage import (
    get_object,
    object_exists,
    put_file,
)

MAX_QUIZ_OPTION_IMAGE_SIZE = 5 * 1024 * 1024
IMAGE_FORMATS = {
    "image/jpeg": (".jpg", lambda signature: signature.startswith(b"\xff\xd8\xff")),
    "image/png": (".png", lambda signature: signature.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (".webp", lambda signature: signature[:4] == b"RIFF" and signature[8:12] == b"WEBP"),
    "image/gif": (".gif", lambda signature: signature.startswith((b"GIF87a", b"GIF89a"))),
    "image/bmp": (".bmp", lambda signature: signature.startswith(b"BM")),
    "image/avif": (".avif", lambda signature: signature[4:8] == b"ftyp" and signature[8:12] in {b"avif", b"avis"}),
}


def quiz_option_image_key(image_id: str) -> str:
    try:
        safe_id = str(UUID(image_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Image de réponse introuvable.") from error
    return f"quizzes/option-images/{safe_id}"


async def save_quiz_option_image(upload: UploadFile) -> str:
    image_format = IMAGE_FORMATS.get(upload.content_type or "")
    if image_format is None:
        raise HTTPException(status_code=400, detail="Formats acceptés : JPEG, PNG et WebP.")

    extension, signature_check = image_format
    image_id = uuid4()
    with TemporaryDirectory(prefix="quiz-option-image-") as directory:
        temporary = Path(directory) / f"{image_id}{extension}"
        size = 0
        signature = bytearray()

        with temporary.open("wb") as output:
            while chunk := await upload.read(256 * 1024):
                size += len(chunk)
                if size > MAX_QUIZ_OPTION_IMAGE_SIZE:
                    raise HTTPException(status_code=413, detail="Une image ne peut pas dépasser 5 Mio.")
                if len(signature) < 256:
                    signature.extend(chunk[: 256 - len(signature)])
                output.write(chunk)

        if size == 0 or not signature_check(bytes(signature)):
            raise HTTPException(status_code=400, detail="Le contenu transmis n’est pas une image valide.")
        await run_in_threadpool(
            put_file,
            quiz_option_image_key(str(image_id)),
            temporary,
            upload.content_type or "application/octet-stream",
        )

    return str(image_id)


def quiz_option_image_exists(image_id: str) -> bool:
    return object_exists(quiz_option_image_key(image_id))


def get_quiz_option_image(image_id: str) -> tuple[bytes, str] | None:
    return get_object(quiz_option_image_key(image_id))

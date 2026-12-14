from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from fastapi.responses import Response

from app.services.assessments.quiz.image_storage import get_quiz_option_image as load_quiz_option_image, save_quiz_option_image

from .dependencies import allow_manager, allow_user



router = APIRouter()

@router.post("/options/images", dependencies=[Depends(allow_manager)])
async def upload_quiz_option_image(file: UploadFile = File(...)) -> dict[str, str]:
    image_id = await save_quiz_option_image(file)
    return {"url": f"/quizzes/options/images/{image_id}"}

@router.get("/options/images/{image_id}", dependencies=[Depends(allow_user)])
def get_quiz_option_image(image_id: str):
    stored = load_quiz_option_image(image_id)
    if stored is None:
        raise HTTPException(status_code=404, detail="Image de réponse introuvable.")
    content, media_type = stored
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        },
    )

from pydantic import BaseModel, Field

from app.schemas.question import QuestionReponse


class EvaluationBase(BaseModel):
    titre: str = Field(min_length=1, max_length=255)


class EvaluationCree(EvaluationBase):
    cours_id: int


class EvaluationReponse(EvaluationBase):
    id: int
    cours_id: int
    questions: list[QuestionReponse] = []

    model_config = {"from_attributes": True}
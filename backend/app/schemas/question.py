from pydantic import BaseModel, Field


class QuestionBase(BaseModel):
    enonce: str = Field(min_length=1)
    propositions: list[str] = Field(default_factory=list)
    bonne_reponse: int = Field(default=0, ge=0)


class QuestionCree(QuestionBase):
    evaluation_id: int


class QuestionReponse(QuestionBase):
    id: int
    evaluation_id: int

    model_config = {"from_attributes": True}
from pydantic import BaseModel, Field


class SondageBase(BaseModel):
    titre: str = Field(min_length=1, max_length=255)
    description: str = Field(default="")
    questions: list[str] = Field(default_factory=list)


class SondageCree(SondageBase):
    pass


class SondageReponse(SondageBase):
    id: int

    model_config = {"from_attributes": True}
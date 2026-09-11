from pydantic import BaseModel, Field


class CoursBase(BaseModel):
    titre: str = Field(min_length=1, max_length=255)
    description: str = Field(default="")


class CoursCree(CoursBase):
    pass


class CoursReponse(CoursBase):
    id: int
    statut: str

    model_config = {"from_attributes": True}
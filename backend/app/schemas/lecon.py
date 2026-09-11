from pydantic import BaseModel, Field


class LeconBase(BaseModel):
    titre: str = Field(min_length=1, max_length=255)
    contenu: str = Field(default="")
    duree_minutes: int = Field(default=0, ge=0)


class LeconCree(LeconBase):
    module_id: int


class LeconReponse(LeconBase):
    id: int
    module_id: int

    model_config = {"from_attributes": True}
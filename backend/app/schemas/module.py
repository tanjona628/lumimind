from pydantic import BaseModel, Field

from app.schemas.lecon import LeconReponse


class ModuleBase(BaseModel):
    titre: str = Field(min_length=1, max_length=255)
    ordre: int = Field(default=0)


class ModuleCree(ModuleBase):
    cours_id: int


class ModuleReponse(ModuleBase):
    id: int
    cours_id: int
    lecons: list[LeconReponse] = []

    model_config = {"from_attributes": True}
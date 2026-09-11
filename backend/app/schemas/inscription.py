from datetime import datetime

from pydantic import BaseModel


class InscriptionBase(BaseModel):
    cours_id: int
    apprenant_id: int


class InscriptionCree(InscriptionBase):
    pass


class InscriptionReponse(InscriptionBase):
    id: int
    date_inscription: datetime
    progression: float

    model_config = {"from_attributes": True}
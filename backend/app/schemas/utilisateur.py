from pydantic import BaseModel, EmailStr, Field


class UtilisateurBase(BaseModel):
    nom: str = Field(min_length=1, max_length=100)
    prenom: str = Field(min_length=1, max_length=100)
    email: EmailStr


class UtilisateurReponse(UtilisateurBase):
    id: int
    role: str

    model_config = {"from_attributes": True}
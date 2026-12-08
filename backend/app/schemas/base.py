from pydantic import BaseModel, ConfigDict


class ApiModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PlpfIds(ApiModel):
    """Identifiants de classification PLPF associés à une ressource."""

    processus_id: str
    ligne_id: str
    plan_id: str
    fonction_id: str | None = None

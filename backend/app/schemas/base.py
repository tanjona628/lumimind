from pydantic import BaseModel, ConfigDict


class ApiModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PlpfIds(ApiModel):
    """Classification PLPF obligatoire sur les ressources rattachées à un processus."""

    processus_id: str
    ligne_id: str
    plan_id: str
    fonction_id: str

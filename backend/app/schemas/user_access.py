from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ManagerPlpfScope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    processus_id: str = Field(min_length=1)
    ligne_id: str | None = None


class ReclamationProcessResponsibility(BaseModel):
    model_config = ConfigDict(extra="forbid")

    processus_id: str = Field(min_length=1)


class UserRoleAssignmentUpdate(BaseModel):
    roles: list[Literal["admin", "manager", "reclamation_responsable"]] = Field(
        default_factory=list
    )
    manager_scopes: list[ManagerPlpfScope] = Field(default_factory=list)
    reclamation_processes: list[ReclamationProcessResponsibility] = Field(
        default_factory=list
    )

from __future__ import annotations

from sqlalchemy import Boolean, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base
from app.models.base_model import TimestampMixin, uuid_value


class User(Base, TimestampMixin):
    __tablename__ = "utilisateurs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    keycloak_subject: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    nom: Mapped[str] = mapped_column(String(150), nullable=False)
    prenom: Mapped[str | None] = mapped_column(String(150))
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    matricule: Mapped[str | None] = mapped_column(String(100))
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    roles: Mapped[list[UserRole]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    users: Mapped[list[UserRole]] = relationship(back_populates="role")


class UserRole(Base):
    __tablename__ = "utilisateur_roles"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), primary_key=True
    )
    role_id: Mapped[int] = mapped_column(
        ForeignKey("roles.id", ondelete="RESTRICT"), primary_key=True
    )
    user: Mapped[User] = relationship(back_populates="roles")
    role: Mapped[Role] = relationship(back_populates="users")


class ManagerProfile(Base):
    __tablename__ = "profils_manager"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), primary_key=True
    )
    departement_interne: Mapped[str | None] = mapped_column(String(150))


class LearnerProfile(Base):
    __tablename__ = "profils_apprenant"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), primary_key=True
    )
    service: Mapped[str | None] = mapped_column(String(150))
    poste: Mapped[str | None] = mapped_column(String(150))

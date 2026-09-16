from pydantic_settings import BaseSettings, SettingsConfigDict


class Parametres(BaseSettings):
    """Configuration de l'application chargee depuis .env"""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    debug: bool = True
    database_url: str = "sqlite:///./lumimind.db"
    origines_cors: list[str] = ["http://localhost:4200"]
    keycloak_url: str = "http://192.168.12.170/keycloak"
    keycloak_realm: str = "luminess"
    keycloak_client_id: str = "lumimind"
    keycloak_group_apprenant: str = "/apprenant"
    keycloak_group_manager: str = "/manager"
    keycloak_group_superadmin: str = "/superadmin"
    keycloak_client_secret: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return self.origines_cors

    @property
    def keycloak_base_url(self) -> str:
        return self.keycloak_url.rstrip("/")

    @property
    def keycloak_admin_client_id(self) -> str:
        return self.keycloak_client_id

    @property
    def keycloak_admin_client_secret(self) -> str:
        return ""


parametres = Parametres()
settings = parametres

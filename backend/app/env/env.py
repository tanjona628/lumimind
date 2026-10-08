from pydantic_settings import BaseSettings, SettingsConfigDict


class Parametres(BaseSettings):
    """Parametres applicatifs charges depuis l'environnement Infisical."""

    model_config = SettingsConfigDict(extra="ignore")

    debug: bool = True
    database_url: str = "sqlite:///./lumimind.db"
    gpao_database_url: str = ""
    origines_cors: list[str] = ["http://localhost:4200"]
    keycloak_url: str = "http://192.168.12.170/keycloak"
    keycloak_realm: str = "luminess"
    keycloak_client_id: str = "lumimind"
    keycloak_client_secret: str = ""
    keycloak_group_apprenant: str = "/apprenant"
    keycloak_group_manager: str = "/manager"
    keycloak_group_admin: str = "/admin"
    keycloak_group_superadmin: str = "/superadmin"
    onlyoffice_url: str = "http://localhost:8082"
    onlyoffice_backend_url: str = "http://host.docker.internal:8000"
    onlyoffice_jwt_secret: str = ""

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
        return self.keycloak_client_secret

    @property
    def keycloak_issuer(self) -> str:
        return f"{self.keycloak_base_url}/realms/{self.keycloak_realm}"

    @property
    def keycloak_jwks_url(self) -> str:
        return f"{self.keycloak_issuer}/protocol/openid-connect/certs"


parametres = Parametres()
settings = parametres

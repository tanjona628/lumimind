from pydantic_settings import BaseSettings, SettingsConfigDict


class Parametres(BaseSettings):
    """Parametres applicatifs charges depuis l'environnement Infisical."""

    model_config = SettingsConfigDict(extra="ignore")

    debug: bool = True
    database_url: str = "sqlite:///./lumimind.db"
    gpao_database_url: str = ""
    reference_database_url: str = ""
    origines_cors: list[str] = ["http://localhost:4200"]
    ged_base_url: str = "http://192.168.12.172:3000"
    keycloak_url: str = "http://192.168.12.170/keycloak"
    keycloak_realm: str = "luminess"
    keycloak_client_id: str = "lumimind"
    keycloak_admin_client_id: str = ""
    keycloak_admin_client_secret: str = ""
    keycloak_group_apprenant: str = "/apprenant"
    keycloak_group_manager: str = "/manager"
    keycloak_group_admin: str = "/admin"
    keycloak_group_superadmin: str = "/superadmin"
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    groq_timeout_seconds: float = 60
    mail_api_url: str = "http://192.168.12.170/luminess-emailing/api"
    mail_timeout_seconds: float = 5.0
    mail_from_name: str = "Réclamations LumiMind"
    mail_test_destinataire: str | None = None
    object_storage_endpoint_url: str = ""
    object_storage_bucket: str = ""
    object_storage_access_key: str = ""
    object_storage_secret_key: str = ""
    object_storage_region: str = "us-east-1"

    @property
    def cors_origins(self) -> list[str]:
        return self.origines_cors

    @property
    def keycloak_base_url(self) -> str:
        return self.keycloak_url.rstrip("/")

    @property
    def keycloak_issuer(self) -> str:
        return f"{self.keycloak_base_url}/realms/{self.keycloak_realm}"

    @property
    def keycloak_jwks_url(self) -> str:
        return f"{self.keycloak_issuer}/protocol/openid-connect/certs"


parametres = Parametres()
settings = parametres

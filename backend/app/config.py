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


parametres = Parametres()

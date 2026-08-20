from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    service_name: str = "ai-karaoke-control-plane"
    environment: str = "development"
    temporal_address: str = "temporal:7233"
    temporal_namespace: str = "default"
    model_manifest_dir: str = "/app/models/manifests"

    model_config = SettingsConfigDict(env_prefix="AI_KARAOKE_", extra="ignore")

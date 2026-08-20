from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_name: str = "htdemucs"
    device: str = "cuda"
    window_seconds: float = 4.0
    hop_seconds: float = 2.0
    context_seconds: float = 1.0
    max_concurrent_inference: int = 1
    max_session_seconds: int = 7_200
    max_frame_bytes: int = 512 * 1024
    allowed_origins: str = "https://ai-karaoke-studio.teem0.chatgpt.site"
    signing_secret: str = ""

    model_config = SettingsConfigDict(env_prefix="AI_KARAOKE_REALTIME_", extra="ignore")

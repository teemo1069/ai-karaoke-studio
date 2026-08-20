from pydantic import BaseModel, Field


class StartMessage(BaseModel):
    type: str = "start"
    sampleRate: int = Field(ge=8_000, le=96_000)
    channels: int = Field(ge=1, le=2)
    format: str = "f32le"
    modelId: str = "realtime-default"
    token: str = Field(min_length=40, max_length=2048)

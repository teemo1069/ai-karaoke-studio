from __future__ import annotations

import json
from pathlib import Path

from fastapi import FastAPI

from .settings import Settings

settings = Settings()
app = FastAPI(title="AI Karaoke Control Plane", version="0.1.0")


@app.get("/healthz")
def health() -> dict[str, str]:
    return {"status": "ok", "service": settings.service_name, "environment": settings.environment}


@app.get("/v1/models")
def list_models() -> dict[str, list[dict[str, object]]]:
    directory = Path(settings.model_manifest_dir)
    models = [json.loads(path.read_text(encoding="utf-8")) for path in sorted(directory.glob("*.json"))]
    return {"models": models}

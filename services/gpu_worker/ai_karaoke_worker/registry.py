from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from .contracts import QualityTier, SeparationMode


@dataclass(frozen=True, slots=True)
class ModelManifest:
    model_id: str
    architecture: str
    adapter: str
    checkpoint: str | None
    code_license: str
    weight_license: str
    commercial_use: bool
    modes: tuple[SeparationMode, ...]
    tiers: tuple[QualityTier, ...]
    enabled: bool

    @classmethod
    def from_dict(cls, raw: dict[str, object]) -> "ModelManifest":
        return cls(
            model_id=str(raw["model_id"]),
            architecture=str(raw["architecture"]),
            adapter=str(raw["adapter"]),
            checkpoint=str(raw["checkpoint"]) if raw.get("checkpoint") else None,
            code_license=str(raw["code_license"]),
            weight_license=str(raw["weight_license"]),
            commercial_use=bool(raw["commercial_use"]),
            modes=tuple(SeparationMode(item) for item in raw["modes"]),
            tiers=tuple(QualityTier(item) for item in raw["tiers"]),
            enabled=bool(raw.get("enabled", False)),
        )


class ModelRegistry:
    def __init__(self, manifest_dir: Path):
        self.manifest_dir = manifest_dir

    def all(self) -> tuple[ModelManifest, ...]:
        manifests = []
        for path in sorted(self.manifest_dir.glob("*.json")):
            manifests.append(ModelManifest.from_dict(json.loads(path.read_text(encoding="utf-8"))))
        return tuple(manifests)

    def resolve(self, tier: QualityTier, mode: SeparationMode, requested: str | None = None) -> ModelManifest:
        eligible = [m for m in self.all() if m.enabled and m.commercial_use and tier in m.tiers and mode in m.modes]
        if requested:
            eligible = [m for m in eligible if m.model_id == requested]
        if not eligible:
            raise LookupError(f"No approved model for tier={tier} mode={mode} requested={requested}")
        return eligible[0]

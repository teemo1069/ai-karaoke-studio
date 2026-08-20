from pathlib import Path

from ai_karaoke_worker.contracts import QualityTier, SeparationMode
from ai_karaoke_worker.registry import ModelRegistry


def test_registry_never_routes_unapproved_candidate():
    manifests = Path(__file__).parents[3] / "models" / "manifests"
    model = ModelRegistry(manifests).resolve(QualityTier.STUDIO, SeparationMode.TWO_STEM)
    assert model.model_id == "demucs-htdemucs-v4"
    assert model.commercial_use is True

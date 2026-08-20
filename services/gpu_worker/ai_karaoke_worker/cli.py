from __future__ import annotations

import argparse
import json
from pathlib import Path

from .contracts import QualityTier, SeparationMode, SeparationRequest
from .pipeline import AudioPipeline
from .registry import ModelRegistry


def main() -> None:
    parser = argparse.ArgumentParser(description="Run one AI Karaoke separation job")
    parser.add_argument("source", type=Path)
    parser.add_argument("--job-id", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--manifests", type=Path, required=True)
    parser.add_argument("--tier", choices=[item.value for item in QualityTier], default=QualityTier.FAST.value)
    parser.add_argument("--mode", choices=[item.value for item in SeparationMode], default=SeparationMode.TWO_STEM.value)
    parser.add_argument("--model")
    args = parser.parse_args()
    pipeline = AudioPipeline(ModelRegistry(args.manifests))
    request = SeparationRequest(args.job_id, args.source, args.output, SeparationMode(args.mode), QualityTier(args.tier), args.model)
    result = pipeline.run(request, lambda stage, progress, payload: print(json.dumps({"stage": stage, "progress": progress, **payload}, ensure_ascii=False), flush=True))
    print(json.dumps({"job_id": result.job_id, "model_id": result.model_id, "stems": [{"kind": s.kind.value, "path": str(s.path)} for s in result.stems]}, ensure_ascii=False))


if __name__ == "__main__":
    main()

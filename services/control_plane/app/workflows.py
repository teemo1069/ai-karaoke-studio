from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

from temporalio import workflow


@dataclass(frozen=True)
class SeparationWorkflowInput:
    job_id: str
    upload_object_key: str
    tier: str
    mode: str


@workflow.defn(name="separation-workflow")
class SeparationWorkflow:
    @workflow.run
    async def run(self, request: SeparationWorkflowInput) -> dict[str, object]:
        retryable_timeout = timedelta(minutes=45)
        await workflow.execute_activity("mark_job_started", request.job_id, start_to_close_timeout=timedelta(seconds=30))
        media = await workflow.execute_activity("probe_media", request, start_to_close_timeout=timedelta(minutes=2))
        route = await workflow.execute_activity("resolve_model", {"request": request, "media": media}, start_to_close_timeout=timedelta(seconds=30))
        stems = await workflow.execute_activity("run_separation", {"request": request, "route": route}, start_to_close_timeout=retryable_timeout)
        checked = await workflow.execute_activity("quality_check", stems, start_to_close_timeout=timedelta(minutes=5))
        outputs = await workflow.execute_activity("encode_and_publish", checked, start_to_close_timeout=timedelta(minutes=10))
        await workflow.execute_activity("mark_job_ready", {"job_id": request.job_id, "outputs": outputs}, start_to_close_timeout=timedelta(seconds=30))
        return {"job_id": request.job_id, "outputs": outputs}

import { ensureSchema, requireDb } from "@/db/runtime";
import { enforceRateLimit, getOwnerKey, jsonError } from "@/app/lib/http";

export const runtime = "edge";

type JobRow = {
  id: string;
  upload_id: string;
  workflow_id: string;
  requested_tier: "fast" | "studio";
  requested_mode: "two_stem" | "four_stem";
  resolved_model: string | null;
  status: string;
  stage: string;
  progress: number;
  error_code: string | null;
  error_message: string | null;
  created_at: number;
  updated_at: number;
  completed_at: number | null;
  expires_at: number;
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const db = requireDb();
  await ensureSchema(db);
  const ownerKey = getOwnerKey(request);
  if (!ownerKey) return jsonError("SESSION_REQUIRED", "缺少有效的匿名工作階段。", 401);
  const rate = await enforceRateLimit(db, request, ownerKey, "job-status", 180, 60);
  if (!rate.allowed) return jsonError("RATE_LIMITED", "狀態查詢過於頻繁，請稍後再試。", 429, { "Retry-After": String(rate.retryAfter) });
  const job = await db.prepare(`SELECT * FROM separation_jobs WHERE id = ? AND owner_key = ?`).bind(id, ownerKey).first<JobRow>();
  if (!job) return jsonError("JOB_NOT_FOUND", "找不到這筆分離任務。", 404);

  return Response.json({
    id: job.id,
    uploadId: job.upload_id,
    workflowId: job.workflow_id,
    requestedTier: job.requested_tier,
    requestedMode: job.requested_mode,
    resolvedModel: job.resolved_model,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    errorCode: job.error_code,
    errorMessage: job.error_message,
    createdAt: job.created_at,
    updatedAt: job.updated_at,
    completedAt: job.completed_at,
    expiresAt: job.expires_at,
  });
}

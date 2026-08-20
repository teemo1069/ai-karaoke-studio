import { ensureSchema, requireDb } from "@/db/runtime";
import { enforceRateLimit, getOwnerKey, isSameOriginMutation, jsonError } from "@/app/lib/http";
import type { SeparationMode, SeparationTier } from "@/app/lib/contracts";

export const runtime = "edge";

type UploadRow = { id: string; status: string; expires_at: number };

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("ORIGIN_REJECTED", "拒絕跨網站分離請求。", 403);
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 16 * 1024) {
    return jsonError("REQUEST_TOO_LARGE", "分離設定過大。", 413);
  }
  const db = requireDb();
  await ensureSchema(db);
  const ownerKey = getOwnerKey(request);
  if (!ownerKey) return jsonError("SESSION_REQUIRED", "缺少有效的匿名工作階段。", 401);
  const rate = await enforceRateLimit(db, request, ownerKey, "separation-create", 12, 60 * 60);
  if (!rate.allowed) return jsonError("RATE_LIMITED", "建立分離任務過於頻繁，請稍後再試。", 429, { "Retry-After": String(rate.retryAfter) });

  let input: { uploadId?: unknown; tier?: unknown; mode?: unknown };
  try {
    input = await request.json();
  } catch {
    return jsonError("INVALID_JSON", "請提供正確的分離設定。", 400);
  }

  const uploadId = String(input.uploadId ?? "");
  const tier = String(input.tier ?? "fast") as SeparationTier;
  const mode = String(input.mode ?? "two_stem") as SeparationMode;
  if (!uploadId) return jsonError("UPLOAD_REQUIRED", "缺少上傳檔案。", 400);
  if (!(["fast", "studio"] as string[]).includes(tier)) return jsonError("INVALID_TIER", "不支援的品質模式。", 400);
  if (!(["two_stem", "four_stem"] as string[]).includes(mode)) return jsonError("INVALID_MODE", "不支援的分軌模式。", 400);

  const upload = await db.prepare(`SELECT id, status, expires_at FROM uploads WHERE id = ? AND owner_key = ?`).bind(uploadId, ownerKey).first<UploadRow>();
  if (!upload) return jsonError("UPLOAD_NOT_FOUND", "找不到這筆上傳。", 404);
  if (upload.status !== "uploaded") return jsonError("UPLOAD_INCOMPLETE", "檔案尚未完成上傳。", 409);
  if (upload.expires_at <= Date.now()) return jsonError("UPLOAD_EXPIRED", "上傳檔案已過期。", 410);

  const jobId = crypto.randomUUID();
  const workflowId = `separation-${jobId}`;
  const now = Date.now();
  const expiresAt = now + 24 * 60 * 60 * 1000;
  await db.batch([
    db.prepare(
      `INSERT INTO separation_jobs (id, owner_key, upload_id, workflow_id, requested_tier, requested_mode, status, stage, progress, created_at, updated_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 'queued', 'queued', 0, ?, ?, ?)`,
    ).bind(jobId, ownerKey, uploadId, workflowId, tier, mode, now, now, expiresAt),
    db.prepare(
      `INSERT INTO job_events (job_id, type, stage, progress, payload, created_at) VALUES (?, 'state_changed', 'queued', 0, ?, ?)`,
    ).bind(jobId, JSON.stringify({ tier, mode }), now),
  ]);

  return Response.json({
    id: jobId,
    uploadId,
    workflowId,
    requestedTier: tier,
    requestedMode: mode,
    resolvedModel: null,
    status: "queued",
    stage: "queued",
    progress: 0,
    errorCode: null,
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    expiresAt,
  }, { status: 201 });
}

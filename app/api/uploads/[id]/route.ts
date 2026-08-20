import { ensureSchema, requireBucket, requireDb } from "@/db/runtime";
import { enforceRateLimit, getOwnerKey, isSameOriginMutation, jsonError } from "@/app/lib/http";

export const runtime = "edge";

type UploadRow = {
  id: string;
  object_key: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  expires_at: number;
};

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOriginMutation(request)) return jsonError("ORIGIN_REJECTED", "拒絕跨網站上傳請求。", 403);
  const { id } = await context.params;
  const db = requireDb();
  await ensureSchema(db);
  const ownerKey = getOwnerKey(request);
  if (!ownerKey) return jsonError("SESSION_REQUIRED", "缺少有效的匿名工作階段。", 401);
  const rate = await enforceRateLimit(db, request, ownerKey, "upload-bytes", 12, 60 * 60);
  if (!rate.allowed) return jsonError("RATE_LIMITED", "檔案上傳過於頻繁，請稍後再試。", 429, { "Retry-After": String(rate.retryAfter) });
  const upload = await db.prepare(
    `SELECT id, object_key, mime_type, size_bytes, status, expires_at FROM uploads WHERE id = ? AND owner_key = ?`,
  ).bind(id, ownerKey).first<UploadRow>();

  if (!upload) return jsonError("UPLOAD_NOT_FOUND", "找不到這筆上傳。", 404);
  if (upload.expires_at <= Date.now()) return jsonError("UPLOAD_EXPIRED", "上傳憑證已過期。", 410);
  if (upload.status === "uploaded") return Response.json({ uploadId: id, status: "uploaded" });
  if (!request.body) return jsonError("EMPTY_FILE", "檔案內容不可為空。", 400);

  const contentLengthHeader = request.headers.get("content-length");
  if (!contentLengthHeader) return jsonError("LENGTH_REQUIRED", "上傳必須提供檔案長度。", 411);
  const contentLength = Number(contentLengthHeader);
  if (!Number.isSafeInteger(contentLength) || contentLength !== upload.size_bytes) {
    return jsonError("SIZE_MISMATCH", "實際檔案大小與上傳資訊不符。", 400);
  }

  const bucket = requireBucket();
  await bucket.put(upload.object_key, request.body, {
    httpMetadata: { contentType: upload.mime_type },
    customMetadata: { uploadId: id },
  });
  const now = Date.now();
  await db.prepare(`UPDATE uploads SET status = 'uploaded', uploaded_at = ? WHERE id = ?`).bind(now, id).run();

  return Response.json({ uploadId: id, status: "uploaded", uploadedAt: now });
}

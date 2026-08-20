import { ensureSchema, requireDb } from "@/db/runtime";
import { enforceRateLimit, getOwnerKey, isSameOriginMutation, jsonError, safeFilename } from "@/app/lib/http";

export const runtime = "edge";

const MAX_FILE_BYTES = 250 * 1024 * 1024;
const ACCEPTED_PREFIXES = ["audio/", "video/"];

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("ORIGIN_REJECTED", "拒絕跨網站上傳請求。", 403);
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 16 * 1024) {
    return jsonError("REQUEST_TOO_LARGE", "上傳資訊過大。", 413);
  }
  const db = requireDb();
  await ensureSchema(db);
  const ownerKey = getOwnerKey(request);
  if (!ownerKey) return jsonError("SESSION_REQUIRED", "缺少有效的匿名工作階段。", 401);
  const rate = await enforceRateLimit(db, request, ownerKey, "upload-init", 12, 60 * 60);
  if (!rate.allowed) return jsonError("RATE_LIMITED", "建立上傳過於頻繁，請稍後再試。", 429, { "Retry-After": String(rate.retryAfter) });

  let input: { filename?: unknown; mimeType?: unknown; sizeBytes?: unknown; sha256?: unknown };
  try {
    input = await request.json();
  } catch {
    return jsonError("INVALID_JSON", "請提供正確的上傳資訊。", 400);
  }

  const filename = safeFilename(String(input.filename ?? ""));
  const mimeType = String(input.mimeType ?? "application/octet-stream").toLowerCase();
  const sizeBytes = Number(input.sizeBytes);
  const sha256 = typeof input.sha256 === "string" && /^[a-f0-9]{64}$/i.test(input.sha256) ? input.sha256.toLowerCase() : null;

  if (!filename) return jsonError("INVALID_FILENAME", "檔案名稱不可為空。", 400);
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_FILE_BYTES) {
    return jsonError("INVALID_FILE_SIZE", "檔案必須小於 250MB。", 400);
  }
  if (!ACCEPTED_PREFIXES.some((prefix) => mimeType.startsWith(prefix))) {
    return jsonError("UNSUPPORTED_MEDIA_TYPE", "目前只接受音訊或影片檔。", 415);
  }

  const uploadId = crypto.randomUUID();
  const now = Date.now();
  const expiresAt = now + 24 * 60 * 60 * 1000;
  const objectKey = `uploads/${uploadId}/source`;

  await db.prepare(
    `INSERT INTO uploads (id, owner_key, original_name, mime_type, size_bytes, sha256, object_key, status, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'uploading', ?, ?)`,
  ).bind(uploadId, ownerKey, filename, mimeType, sizeBytes, sha256, objectKey, now, expiresAt).run();

  return Response.json({ uploadId, uploadUrl: `/api/uploads/${uploadId}`, expiresAt }, { status: 201 });
}

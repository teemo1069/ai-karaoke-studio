import { getRuntimeEnv, ensureSchema, requireDb } from "@/db/runtime";
import { enforceRateLimit, getOwnerKey, isSameOriginMutation, jsonError } from "@/app/lib/http";

export const runtime = "edge";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("ORIGIN_REJECTED", "拒絕跨網站即時連線請求。", 403);

  const ownerKey = getOwnerKey(request);
  if (!ownerKey) return jsonError("SESSION_REQUIRED", "缺少有效的匿名工作階段。", 401);
  const db = requireDb();
  await ensureSchema(db);
  const rate = await enforceRateLimit(db, request, ownerKey, "realtime-session", 12, 60 * 60);
  if (!rate.allowed) return jsonError("RATE_LIMITED", "建立即時工作階段過於頻繁，請稍後再試。", 429, { "Retry-After": String(rate.retryAfter) });

  const gatewayUrl = getRuntimeEnv().REALTIME_GATEWAY_URL?.trim() ?? "";
  const secret = getRuntimeEnv().REALTIME_SIGNING_SECRET?.trim() ?? "";
  if (!/^wss:\/\//i.test(gatewayUrl) || secret.length < 32) {
    return jsonError("REALTIME_UNAVAILABLE", "即時 AI 安全服務尚未啟用。", 503);
  }

  const sessionId = crypto.randomUUID();
  const expiresAt = Math.floor(Date.now() / 1000) + 120;
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify({
    sid: sessionId,
    exp: expiresAt,
    origin: new URL(request.url).origin,
  })));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));

  return Response.json({
    gatewayUrl,
    sessionId,
    token: `${payload}.${toBase64Url(new Uint8Array(signature))}`,
    expiresAt,
  }, { headers: { "Cache-Control": "no-store" } });
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

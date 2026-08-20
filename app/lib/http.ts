export function jsonError(code: string, message: string, status: number, headers?: HeadersInit) {
  return Response.json({ error: { code, message } }, { status, headers });
}

export function getOwnerKey(request: Request): string | null {
  const authenticated = request.headers.get("oai-authenticated-user-email");
  const anonymous = request.headers.get("x-ai-karaoke-session");
  if (authenticated) return `user:${authenticated.toLowerCase()}`;
  if (anonymous && /^[0-9a-f-]{36}$/i.test(anonymous)) return `anon:${anonymous.toLowerCase()}`;
  return null;
}

export function safeFilename(name: string): string {
  return name.normalize("NFKC").replace(/[\\/\u0000-\u001f\u007f]/g, "_").replace(/\s+/g, " ").trim().slice(0, 180);
}

export function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (!origin || origin !== new URL(request.url).origin) return false;
  return !fetchSite || fetchSite === "same-origin";
}

export async function enforceRateLimit(
  db: D1Database,
  request: Request,
  ownerKey: string,
  scope: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; retryAfter: number }> {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const bucket = Math.floor(now / windowMs);
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  const fingerprint = await sha256Hex(`${ownerKey}|${ip}`);
  const key = `${scope}:${bucket}:${fingerprint.slice(0, 32)}`;
  const expiresAt = (bucket + 1) * windowMs;

  await db.batch([
    db.prepare(
      `INSERT INTO rate_limits (key, count, expires_at) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET count = count + 1`,
    ).bind(key, expiresAt),
    db.prepare(`DELETE FROM rate_limits WHERE expires_at < ?`).bind(now - windowMs),
  ]);
  const row = await db.prepare(`SELECT count FROM rate_limits WHERE key = ?`).bind(key).first<{ count: number }>();
  return {
    allowed: (row?.count ?? limit + 1) <= limit,
    retryAfter: Math.max(1, Math.ceil((expiresAt - now) / 1000)),
  };
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

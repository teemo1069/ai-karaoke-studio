import { env } from "cloudflare:workers";

export type RuntimeEnv = {
  DB?: D1Database;
  BUCKET?: R2Bucket;
  REALTIME_GATEWAY_URL?: string;
  REALTIME_SIGNING_SECRET?: string;
};

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, owner_key TEXT NOT NULL, original_name TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL, sha256 TEXT, object_key TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, uploaded_at INTEGER, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS uploads_owner_created_idx ON uploads(owner_key, created_at)`,
  `CREATE INDEX IF NOT EXISTS uploads_expires_idx ON uploads(expires_at)`,
  `CREATE TABLE IF NOT EXISTS separation_jobs (id TEXT PRIMARY KEY, owner_key TEXT NOT NULL, upload_id TEXT NOT NULL REFERENCES uploads(id), workflow_id TEXT NOT NULL UNIQUE, requested_tier TEXT NOT NULL, requested_mode TEXT NOT NULL, resolved_model TEXT, status TEXT NOT NULL, stage TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0, retry_count INTEGER NOT NULL DEFAULT 0, error_code TEXT, error_message TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, completed_at INTEGER, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS jobs_owner_created_idx ON separation_jobs(owner_key, created_at)`,
  `CREATE INDEX IF NOT EXISTS jobs_status_created_idx ON separation_jobs(status, created_at)`,
  `CREATE TABLE IF NOT EXISTS job_events (id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL REFERENCES separation_jobs(id), type TEXT NOT NULL, stage TEXT NOT NULL, progress INTEGER NOT NULL, payload TEXT, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS events_job_id_idx ON job_events(job_id, id)`,
  `CREATE TABLE IF NOT EXISTS stems (id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES separation_jobs(id), kind TEXT NOT NULL, format TEXT NOT NULL, object_key TEXT NOT NULL, size_bytes INTEGER, duration_ms INTEGER, checksum TEXT, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS stems_job_kind_idx ON stems(job_id, kind)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 1, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS rate_limits_expires_idx ON rate_limits(expires_at)`,
] as const;

export function getRuntimeEnv(): RuntimeEnv {
  return env as RuntimeEnv;
}

export function requireDb(): D1Database {
  const db = getRuntimeEnv().DB;
  if (!db) throw new Error("D1 binding DB is unavailable");
  return db;
}

export function requireBucket(): R2Bucket {
  const bucket = getRuntimeEnv().BUCKET;
  if (!bucket) throw new Error("R2 binding BUCKET is unavailable");
  return bucket;
}

let schemaReady: Promise<void> | undefined;

export async function ensureSchema(db = requireDb()): Promise<void> {
  schemaReady ??= (async () => {
    for (const sql of schemaStatements) await db.prepare(sql).run();
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

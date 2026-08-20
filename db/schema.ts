import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const uploads = sqliteTable(
  "uploads",
  {
    id: text("id").primaryKey(),
    ownerKey: text("owner_key").notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256"),
    objectKey: text("object_key").notNull(),
    status: text("status").notNull(),
    createdAt: integer("created_at").notNull(),
    uploadedAt: integer("uploaded_at"),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [
    index("uploads_owner_created_idx").on(table.ownerKey, table.createdAt),
    index("uploads_expires_idx").on(table.expiresAt),
  ],
);

export const separationJobs = sqliteTable(
  "separation_jobs",
  {
    id: text("id").primaryKey(),
    ownerKey: text("owner_key").notNull(),
    uploadId: text("upload_id").notNull().references(() => uploads.id),
    workflowId: text("workflow_id").notNull().unique(),
    requestedTier: text("requested_tier").notNull(),
    requestedMode: text("requested_mode").notNull(),
    resolvedModel: text("resolved_model"),
    status: text("status").notNull(),
    stage: text("stage").notNull(),
    progress: integer("progress").notNull().default(0),
    retryCount: integer("retry_count").notNull().default(0),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    completedAt: integer("completed_at"),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [
    index("jobs_owner_created_idx").on(table.ownerKey, table.createdAt),
    index("jobs_status_created_idx").on(table.status, table.createdAt),
  ],
);

export const jobEvents = sqliteTable(
  "job_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    jobId: text("job_id").notNull().references(() => separationJobs.id),
    type: text("type").notNull(),
    stage: text("stage").notNull(),
    progress: integer("progress").notNull(),
    payload: text("payload"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("events_job_id_idx").on(table.jobId, table.id)],
);

export const stems = sqliteTable(
  "stems",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id").notNull().references(() => separationJobs.id),
    kind: text("kind").notNull(),
    format: text("format").notNull(),
    objectKey: text("object_key").notNull(),
    sizeBytes: integer("size_bytes"),
    durationMs: integer("duration_ms"),
    checksum: text("checksum"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("stems_job_kind_idx").on(table.jobId, table.kind)],
);

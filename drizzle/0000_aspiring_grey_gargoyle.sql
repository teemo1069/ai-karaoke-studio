CREATE TABLE `job_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`job_id` text NOT NULL,
	`type` text NOT NULL,
	`stage` text NOT NULL,
	`progress` integer NOT NULL,
	`payload` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `separation_jobs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `events_job_id_idx` ON `job_events` (`job_id`,`id`);--> statement-breakpoint
CREATE TABLE `separation_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_key` text NOT NULL,
	`upload_id` text NOT NULL,
	`workflow_id` text NOT NULL,
	`requested_tier` text NOT NULL,
	`requested_mode` text NOT NULL,
	`resolved_model` text,
	`status` text NOT NULL,
	`stage` text NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`error_code` text,
	`error_message` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`upload_id`) REFERENCES `uploads`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `separation_jobs_workflow_id_unique` ON `separation_jobs` (`workflow_id`);--> statement-breakpoint
CREATE INDEX `jobs_owner_created_idx` ON `separation_jobs` (`owner_key`,`created_at`);--> statement-breakpoint
CREATE INDEX `jobs_status_created_idx` ON `separation_jobs` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `stems` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`kind` text NOT NULL,
	`format` text NOT NULL,
	`object_key` text NOT NULL,
	`size_bytes` integer,
	`duration_ms` integer,
	`checksum` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `separation_jobs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `stems_job_kind_idx` ON `stems` (`job_id`,`kind`);--> statement-breakpoint
CREATE TABLE `uploads` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_key` text NOT NULL,
	`original_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`sha256` text,
	`object_key` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`uploaded_at` integer,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `uploads_owner_created_idx` ON `uploads` (`owner_key`,`created_at`);--> statement-breakpoint
CREATE INDEX `uploads_expires_idx` ON `uploads` (`expires_at`);
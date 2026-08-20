export const JOB_STATES = ["draft", "uploading", "uploaded", "verifying", "probing", "queued", "preprocessing", "separating", "postprocessing", "quality_check", "encoding", "publishing", "ready", "cancel_requested", "cancelled", "failed_retryable", "failed_permanent", "expired", "deleted"] as const;

export type JobState = (typeof JOB_STATES)[number];
export type SeparationTier = "fast" | "studio";
export type SeparationMode = "two_stem" | "four_stem";

export type UploadTicket = { uploadId: string; uploadUrl: string; expiresAt: number };

export type SeparationJob = {
  id: string;
  uploadId: string;
  workflowId: string;
  requestedTier: SeparationTier;
  requestedMode: SeparationMode;
  resolvedModel: string | null;
  status: JobState;
  stage: string;
  progress: number;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  expiresAt: number;
};

export type ApiError = { error: { code: string; message: string } };

export function isTerminalJob(state: JobState): boolean {
  return ["ready", "cancelled", "failed_permanent", "expired", "deleted"].includes(state);
}

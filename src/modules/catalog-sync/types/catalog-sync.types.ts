export type SyncJobType = 'applist' | 'details';
export type SyncJobStatus = 'running' | 'completed' | 'failed';

export type SyncJobRow = {
  job_id: string;
  job_type: SyncJobType;
  status: SyncJobStatus;
  started_at: Date | null;
  ended_at: Date | null;
  updated_at: Date | null;
  total_count: number | null;
  success_count: number | null;
  failed_count: number | null;
  metadata: unknown;
};

export type QueueStatus = 'pending' | 'processing' | 'done' | 'failed';

export type QueueRow = {
  id: number;
  app_id: number;
  lang: string;
  status: QueueStatus;
  attempt_count: number;
};

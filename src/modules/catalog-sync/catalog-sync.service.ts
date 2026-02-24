import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DbService } from '../../infra/db/db.service';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppListSyncService } from './applist-sync.service';
import { AppDetailsSyncService } from './appdetails-sync.service';
import {
  SyncJobRow,
  SyncJobStatus,
  SyncJobType,
} from './types/catalog-sync.types';
import { CatalogSchemaService } from '../../infra/db/catalog-schema.service';

@Injectable()
export class CatalogSyncService {
  private readonly logger = new Logger(CatalogSyncService.name);

  constructor(
    private readonly db: DbService,
    private readonly schema: CatalogSchemaService,
    private readonly config: AppConfigService,
    private readonly appListSyncService: AppListSyncService,
    private readonly appDetailsSyncService: AppDetailsSyncService,
  ) {}

  async runAppListSync(): Promise<{ jobId: string }> {
    await this.schema.ensureSchema();
    await this.assertNoRunningJob('applist');
    const jobId = await this.createJob('applist');
    this.logger.log(`AppList sync started (jobId=${jobId})`);

    try {
      const result = await this.appListSyncService.syncAppList(
        async (progress) => {
          await this.db.query(
            `
            UPDATE steam_sync_jobs
            SET total_count = $2,
                success_count = $2,
                failed_count = 0,
                updated_at = NOW(),
                metadata = jsonb_build_object('queuedCount', $3::int)
            WHERE job_id = $1
          `,
            [jobId, progress.total, progress.queued],
          );
        },
      );
      await this.completeJob(jobId, 'completed', {
        totalCount: result.totalCount,
        successCount: result.totalCount,
        failedCount: 0,
        metadata: { queuedCount: result.queuedCount },
      });
      this.logger.log(
        `AppList sync completed (jobId=${jobId}, total=${result.totalCount}, queued=${result.queuedCount})`,
      );
    } catch (error) {
      await this.completeJob(jobId, 'failed', {
        totalCount: 0,
        successCount: 0,
        failedCount: 1,
        metadata: {
          error: error instanceof Error ? error.message : 'unknown error',
        },
      });
      this.logger.error(
        `AppList sync failed (jobId=${jobId})`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }

    return { jobId };
  }

  async runDetailSync(): Promise<{ jobId: string }> {
    await this.schema.ensureSchema();
    await this.assertNoRunningJob('details');
    const jobId = await this.createJob('details');
    this.logger.log(`Detail sync started (jobId=${jobId})`);
    let lastProgressLogAt = 0;

    try {
      const summary = await this.appDetailsSyncService.syncQueuedDetails(
        this.config.catalogDefaultLang,
        async (progress) => {
          await this.db.query(
            `
            UPDATE steam_sync_jobs
            SET total_count = $2,
                success_count = $3,
                failed_count = $4,
                updated_at = NOW(),
                metadata = jsonb_build_object('lang', $5::text)
            WHERE job_id = $1
          `,
            [
              jobId,
              progress.total,
              progress.success,
              progress.failed,
              this.config.catalogDefaultLang,
            ],
          );

          const now = Date.now();
          if (now - lastProgressLogAt >= 5000) {
            this.logger.log(
              `Detail sync progress (jobId=${jobId}, total=${progress.total}, success=${progress.success}, failed=${progress.failed})`,
            );
            lastProgressLogAt = now;
          }
        },
      );

      await this.completeJob(jobId, 'completed', {
        totalCount: summary.total,
        successCount: summary.success,
        failedCount: summary.failed,
        metadata: { lang: this.config.catalogDefaultLang },
      });
      this.logger.log(
        `Detail sync completed (jobId=${jobId}, total=${summary.total}, success=${summary.success}, failed=${summary.failed})`,
      );
    } catch (error) {
      await this.completeJob(jobId, 'failed', {
        totalCount: 0,
        successCount: 0,
        failedCount: 1,
        metadata: {
          error: error instanceof Error ? error.message : 'unknown error',
        },
      });
      this.logger.error(
        `Detail sync failed (jobId=${jobId})`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }

    return { jobId };
  }

  async getJob(jobId: string): Promise<SyncJobRow | null> {
    await this.schema.ensureSchema();

    const result = await this.db.query<SyncJobRow>(
      `
      SELECT
        job_id,
        job_type,
        status,
        started_at,
        ended_at,
        updated_at,
        total_count,
        success_count,
        failed_count,
        metadata
      FROM steam_sync_jobs
      WHERE job_id = $1
    `,
      [jobId],
    );

    return result.rows[0] ?? null;
  }

  async claimStaleRunningJobs(): Promise<number> {
    await this.schema.ensureSchema();

    const result = await this.db.query(
      `
      UPDATE steam_sync_jobs
      SET status = 'failed',
          ended_at = NOW(),
          updated_at = NOW(),
          metadata = jsonb_set(
            COALESCE(metadata, '{}'::jsonb),
            '{recoveredByWorker}',
            'true'::jsonb,
            true
          )
      WHERE status = 'running'
        AND started_at < NOW() - ($1::text)::interval
    `,
      [`${this.config.workerRunningJobStaleMinutes} minutes`],
    );

    return result.rowCount ?? 0;
  }

  private async createJob(jobType: SyncJobType): Promise<string> {
    const jobId = randomUUID();

    await this.db.query(
      `
      INSERT INTO steam_sync_jobs (
        job_id,
        job_type,
        status,
        started_at,
        updated_at,
        total_count,
        success_count,
        failed_count,
        metadata
      )
      VALUES ($1, $2, 'running', NOW(), NOW(), 0, 0, 0, '{}'::jsonb)
    `,
      [jobId, jobType],
    );

    return jobId;
  }

  private async completeJob(
    jobId: string,
    status: SyncJobStatus,
    payload: {
      totalCount: number;
      successCount: number;
      failedCount: number;
      metadata: unknown;
    },
  ): Promise<void> {
    await this.db.query(
      `
      UPDATE steam_sync_jobs
      SET status = $2,
          ended_at = NOW(),
          updated_at = NOW(),
          total_count = $3,
          success_count = $4,
          failed_count = $5,
          metadata = $6::jsonb
      WHERE job_id = $1
    `,
      [
        jobId,
        status,
        payload.totalCount,
        payload.successCount,
        payload.failedCount,
        JSON.stringify(payload.metadata ?? {}),
      ],
    );
  }

  private async assertNoRunningJob(jobType: SyncJobType): Promise<void> {
    const running = await this.db.query<{ job_id: string }>(
      `
      SELECT job_id
      FROM steam_sync_jobs
      WHERE job_type = $1
        AND status = 'running'
      ORDER BY started_at DESC
      LIMIT 1
    `,
      [jobType],
    );

    if (running.rows.length > 0) {
      throw new ConflictException({
        message: `${jobType} sync is already running`,
        runningJobId: running.rows[0].job_id,
      });
    }
  }
}

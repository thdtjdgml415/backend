import { Injectable, Logger } from '@nestjs/common';
import { DbService } from '../../infra/db/db.service';
import { SteamCatalogClient } from '../../integrations/steam/steam-catalog.client';
import { AppConfigService } from '../../common/config/app-config.service';
import { RateLimiterService } from './rate-limiter.service';
import { CatalogSchemaService } from '../../infra/db/catalog-schema.service';
import { QueueRow } from './types/catalog-sync.types';

@Injectable()
export class AppDetailsSyncService {
  private readonly backoffsSeconds = [60, 300, 900];
  private readonly logger = new Logger(AppDetailsSyncService.name);

  constructor(
    private readonly db: DbService,
    private readonly schema: CatalogSchemaService,
    private readonly steamCatalogClient: SteamCatalogClient,
    private readonly config: AppConfigService,
    private readonly rateLimiter: RateLimiterService,
  ) {}

  async syncQueuedDetails(
    lang: string,
    onProgress?: (summary: {
      success: number;
      failed: number;
      total: number;
    }) => Promise<void>,
  ): Promise<{ total: number; success: number; failed: number }> {
    await this.schema.ensureSchema();
    await this.releaseStaleProcessingRows();

    let total = 0;
    let success = 0;
    let failed = 0;

    while (true) {
      const rows = await this.lockNextBatch(
        lang,
        this.config.detailWorkerConcurrency,
      );
      if (rows.length === 0) {
        break;
      }

      total += rows.length;

      const requestsPerSecond =
        1 / Math.max(1, this.config.detailRequestIntervalSeconds);
      for (const row of rows) {
        await this.rateLimiter.waitTurn(requestsPerSecond);
        const ok = await this.processOne(row);
        if (ok) {
          success += 1;
        } else {
          failed += 1;
        }
      }

      if (onProgress) {
        await onProgress({ success, failed, total });
      }
    }

    return { total, success, failed };
  }

  private async releaseStaleProcessingRows(): Promise<void> {
    await this.db.query(
      `
      UPDATE steam_app_detail_queue
      SET status = 'pending',
          locked_at = NULL,
          updated_at = NOW()
      WHERE status = 'processing'
      AND locked_at < NOW() - ($1::text)::interval
      `,
      [`${this.config.processingStaleMinutes} minutes`],
    );
  }

  private async lockNextBatch(
    lang: string,
    limit: number,
  ): Promise<QueueRow[]> {
    return this.db.transaction(async (client) => {
      const result = await client.query<QueueRow>(
        `
        WITH picked AS (
          SELECT id
          FROM steam_app_detail_queue
          WHERE status = 'pending'
            AND lang = $1
            AND (next_retry_at IS NULL OR next_retry_at <= NOW())
          ORDER BY id
          LIMIT $2
          FOR UPDATE SKIP LOCKED
        )
        UPDATE steam_app_detail_queue q
        SET status = 'processing',
            locked_at = NOW(),
            updated_at = NOW()
        FROM picked
        WHERE q.id = picked.id
        RETURNING q.id, q.app_id, q.lang, q.status, q.attempt_count
      `,
        [lang, limit],
      );

      return result.rows;
    });
  }

  private async processOne(row: QueueRow): Promise<boolean> {
    try {
      const detail = await this.steamCatalogClient.getAppDetails(
        row.app_id,
        row.lang,
      );

      if (!detail.success || !detail.data) {
        throw new Error('appdetails returned success=false');
      }

      await this.db.query(
        `
        INSERT INTO steam_app_details (
          app_id,
          name,
          type,
          short_description,
          detailed_description,
          about_the_game,
          screenshots,
          header_image,
          is_free,
          price_currency,
          price_initial,
          price_final,
          price_discount_percent,
          release_date_text,
          release_date_coming_soon,
          developers,
          publishers,
          genres,
          categories,
          platform_windows,
          platform_mac,
          platform_linux,
          detail_lang,
          raw_updated_at,
          created_at,
          updated_at
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          $7,
          $8,
          $9,
          $10,
          $11,
          $12,
          $13,
          $14,
          $15,
          $16,
          $17,
          $18::jsonb,
          $19::jsonb,
          $20,
          $21,
          $22,
          $23,
          $24,
          NOW(),
          NOW()
        )
        ON CONFLICT (app_id)
        DO UPDATE SET
          name = EXCLUDED.name,
          type = EXCLUDED.type,
          short_description = EXCLUDED.short_description,
          detailed_description = EXCLUDED.detailed_description,
          about_the_game = EXCLUDED.about_the_game,
          screenshots = EXCLUDED.screenshots,
          header_image = EXCLUDED.header_image,
          is_free = EXCLUDED.is_free,
          price_currency = EXCLUDED.price_currency,
          price_initial = EXCLUDED.price_initial,
          price_final = EXCLUDED.price_final,
          price_discount_percent = EXCLUDED.price_discount_percent,
          release_date_text = EXCLUDED.release_date_text,
          release_date_coming_soon = EXCLUDED.release_date_coming_soon,
          developers = EXCLUDED.developers,
          publishers = EXCLUDED.publishers,
          genres = EXCLUDED.genres,
          categories = EXCLUDED.categories,
          platform_windows = EXCLUDED.platform_windows,
          platform_mac = EXCLUDED.platform_mac,
          platform_linux = EXCLUDED.platform_linux,
          detail_lang = EXCLUDED.detail_lang,
          raw_updated_at = EXCLUDED.raw_updated_at,
          updated_at = NOW()
      `,
        [
          row.app_id,
          detail.data.name ?? null,
          detail.data.type ?? null,
          detail.data.short_description ?? null,
          detail.data.detailed_description ?? null,
          detail.data.about_the_game ?? null,
          JSON.stringify(detail.data.screenshots ?? []),
          detail.data.header_image ?? null,
          detail.data.is_free ?? null,
          detail.data.price_overview?.currency ?? null,
          detail.data.price_overview?.initial ?? null,
          detail.data.price_overview?.final ?? null,
          detail.data.price_overview?.discount_percent ?? null,
          detail.data.release_date?.date ?? null,
          detail.data.release_date?.coming_soon ?? null,
          detail.data.developers ?? null,
          detail.data.publishers ?? null,
          JSON.stringify(detail.data.genres ?? []),
          JSON.stringify(detail.data.categories ?? []),
          detail.data.platforms?.windows ?? null,
          detail.data.platforms?.mac ?? null,
          detail.data.platforms?.linux ?? null,
          row.lang,
          new Date(),
        ],
      );

      await this.db.query(
        `
        UPDATE steam_app_detail_queue
        SET status = 'done',
            locked_at = NULL,
            updated_at = NOW(),
            next_retry_at = NULL,
            last_error = NULL
        WHERE id = $1
      `,
        [row.id],
      );

      this.logger.log(
        `Detail processed app_id=${row.app_id} lang=${row.lang} status=done attempt=${row.attempt_count + 1}`,
      );
      return true;
    } catch (error) {
      const nextAttempt = row.attempt_count + 1;
      const nextRetry = this.getRetryAt(nextAttempt);
      const finalFailed = nextAttempt >= this.config.detailMaxRetryCount;

      await this.db.query(
        `
        UPDATE steam_app_detail_queue
        SET status = $2,
            attempt_count = $3,
            next_retry_at = $4,
            locked_at = NULL,
            last_error = $5,
            updated_at = NOW()
        WHERE id = $1
      `,
        [
          row.id,
          finalFailed ? 'failed' : 'pending',
          nextAttempt,
          finalFailed ? null : nextRetry,
          error instanceof Error ? error.message : 'unknown error',
        ],
      );

      const message = error instanceof Error ? error.message : 'unknown error';
      if (finalFailed) {
        this.logger.error(
          `Detail processed app_id=${row.app_id} lang=${row.lang} status=failed_final attempt=${nextAttempt} error=${message}`,
        );
      } else {
        this.logger.warn(
          `Detail processed app_id=${row.app_id} lang=${row.lang} status=retry attempt=${nextAttempt} next_retry_at=${nextRetry.toISOString()} error=${message}`,
        );
      }
      return false;
    }
  }
  private getRetryAt(attempt: number): Date {
    const index = Math.min(
      this.backoffsSeconds.length - 1,
      Math.max(0, attempt - 1),
    );
    const seconds = this.backoffsSeconds[index];
    return new Date(Date.now() + seconds * 1000);
  }
}

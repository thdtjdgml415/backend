import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../common/config/app-config.service';
import { CatalogSchemaService } from '../../infra/db/catalog-schema.service';
import { DbService } from '../../infra/db/db.service';
import {
  SteamAppListItem,
  SteamCatalogClient,
} from '../../integrations/steam/steam-catalog.client';

@Injectable()
export class AppListSyncService {
  constructor(
    private readonly db: DbService,
    private readonly schema: CatalogSchemaService,
    private readonly steamCatalogClient: SteamCatalogClient,
    private readonly config: AppConfigService,
  ) {}

  async syncAppList(
    onProgress?: (summary: { total: number; queued: number }) => Promise<void>,
  ): Promise<{ totalCount: number; queuedCount: number }> {
    await this.schema.ensureSchema();

    const apps = await this.steamCatalogClient.getAppList();
    const chunkSize = 2000;
    let queuedCount = 0;

    for (let i = 0; i < apps.length; i += chunkSize) {
      const chunk = apps.slice(i, i + chunkSize);
      const changedAppIds = await this.processChunk(chunk);
      if (changedAppIds.length > 0) {
        queuedCount += await this.enqueueForDetails(
          changedAppIds,
          this.config.catalogDefaultLang,
        );
      }
      if (onProgress) {
        await onProgress({
          total: Math.min(i + chunk.length, apps.length),
          queued: queuedCount,
        });
      }
    }

    return {
      totalCount: apps.length,
      queuedCount,
    };
  }

  private async processChunk(apps: SteamAppListItem[]): Promise<number[]> {
    const appIds = apps.map((app) => app.appid);
    const existing = await this.db.query<{
      app_id: string;
      name: string;
      has_detail: boolean;
    }>(
      `
        SELECT
          a.app_id,
          a.name,
          (d.app_id IS NOT NULL) AS has_detail
        FROM steam_apps a
        LEFT JOIN steam_app_details d ON d.app_id = a.app_id
        WHERE a.app_id = ANY($1::bigint[])
      `,
      [appIds],
    );

    const existingMap = new Map<number, { name: string; hasDetail: boolean }>();
    for (const row of existing.rows) {
      existingMap.set(Number(row.app_id), {
        name: row.name,
        hasDetail: row.has_detail,
      });
    }

    const now = new Date();
    const changedIds: number[] = [];

    const normalized = apps.map((app) => normalizeName(app.name));
    const names = apps.map((app) => app.name || '');
    const lastSeen = apps.map(() => now);
    const createdAt = apps.map(() => now);
    const updatedAt = apps.map(() => now);

    await this.db.query(
      `
        INSERT INTO steam_apps (
          app_id,
          name,
          name_normalized,
          last_seen_at,
          created_at,
          updated_at
        )
        SELECT *
        FROM UNNEST(
          $1::bigint[],
          $2::text[],
          $3::text[],
          $4::timestamptz[],
          $5::timestamptz[],
          $6::timestamptz[]
        )
        ON CONFLICT (app_id)
        DO UPDATE SET
          name = EXCLUDED.name,
          name_normalized = EXCLUDED.name_normalized,
          last_seen_at = EXCLUDED.last_seen_at,
          updated_at = NOW()
      `,
      [appIds, names, normalized, lastSeen, createdAt, updatedAt],
    );

    for (const app of apps) {
      const existingApp = existingMap.get(app.appid);
      if (
        !existingApp ||
        existingApp.name !== app.name ||
        !existingApp.hasDetail
      ) {
        changedIds.push(app.appid);
      }
    }

    return changedIds;
  }

  private async enqueueForDetails(
    appIds: number[],
    lang: string,
  ): Promise<number> {
    if (appIds.length === 0) {
      return 0;
    }

    const now = new Date();

    const result = await this.db.query(
      `
        INSERT INTO steam_app_detail_queue (
          app_id,
          lang,
          status,
          attempt_count,
          created_at,
          updated_at
        )
        SELECT *
        FROM UNNEST(
          $1::bigint[],
          $2::text[],
          $3::text[],
          $4::int[],
          $5::timestamptz[],
          $6::timestamptz[]
        )
        ON CONFLICT (app_id, lang)
        DO UPDATE SET
          status = 'pending',
          next_retry_at = NULL,
          locked_at = NULL,
          updated_at = EXCLUDED.updated_at,
          last_error = NULL
        RETURNING app_id
      `,
      [
        appIds,
        appIds.map(() => lang),
        appIds.map(() => 'pending'),
        appIds.map(() => 0),
        appIds.map(() => now),
        appIds.map(() => now),
      ],
    );

    return result.rowCount ?? 0;
  }
}

function normalizeName(name: string): string {
  return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

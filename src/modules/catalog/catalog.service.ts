import { Injectable, NotFoundException } from '@nestjs/common';
import { CatalogSchemaService } from '../../infra/db/catalog-schema.service';
import { DbService } from '../../infra/db/db.service';
import { VoiceSchemaService } from '../voice/voice-schema.service';

type CatalogListFilters = {
  query?: string;
  page: number;
  pageSize: number;
  type?: string;
  isFree?: boolean;
  released?: boolean;
};

@Injectable()
export class CatalogService {
  constructor(
    private readonly schema: CatalogSchemaService,
    private readonly voiceSchema: VoiceSchemaService,
    private readonly db: DbService,
  ) {}

  async listApps(filters: CatalogListFilters) {
    await this.schema.ensureSchema();
    await this.voiceSchema.ensureSchema();

    const where: string[] = [];
    const params: unknown[] = [];

    if (filters.query) {
      params.push(`%${normalize(filters.query)}%`);
      where.push(`a.name_normalized LIKE $${params.length}`);
    }

    if (filters.type) {
      params.push(filters.type);
      where.push(`d.type = $${params.length}`);
    }

    if (typeof filters.isFree === 'boolean') {
      params.push(filters.isFree);
      where.push(`d.is_free = $${params.length}`);
    }

    if (typeof filters.released === 'boolean') {
      params.push(!filters.released);
      where.push(`d.release_date_coming_soon = $${params.length}`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    params.push(filters.pageSize);
    const limitParam = params.length;
    params.push((filters.page - 1) * filters.pageSize);
    const offsetParam = params.length;

    const countResult = await this.db.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM steam_apps a
      LEFT JOIN steam_app_details d ON d.app_id = a.app_id
      ${whereSql}
    `,
      params.slice(0, params.length - 2),
    );

    const rowsResult = await this.db.query<{
      app_id: string;
      name: string;
      type: string | null;
      is_free: boolean | null;
      release_date_coming_soon: boolean | null;
      release_date_text: string | null;
      header_image: string | null;
      price_currency: string | null;
      price_initial: number | null;
      price_final: number | null;
      price_discount_percent: number | null;
      active_room_count: string;
      genres: unknown;
      categories: unknown;
    }>(
      `
      SELECT
        a.app_id,
        a.name,
        d.type,
        d.is_free,
        d.release_date_coming_soon,
        d.release_date_text,
        d.header_image,
        d.price_currency,
        d.price_initial,
        d.price_final,
        d.price_discount_percent,
        COALESCE(vr.active_room_count, 0)::text AS active_room_count,
        COALESCE(d.genres, '[]'::jsonb) AS genres,
        COALESCE(d.categories, '[]'::jsonb) AS categories
      FROM steam_apps a
      LEFT JOIN steam_app_details d ON d.app_id = a.app_id
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS active_room_count
        FROM voice_rooms vr
        WHERE vr.app_id = a.app_id
          AND vr.status IN ('open', 'active')
          AND vr.closed_at IS NULL
      ) vr ON TRUE
      ${whereSql}
      ORDER BY a.app_id ASC
      LIMIT $${limitParam}
      OFFSET $${offsetParam}
    `,
      params,
    );

    return {
      page: filters.page,
      pageSize: filters.pageSize,
      total: Number(countResult.rows[0]?.count ?? 0),
      items: rowsResult.rows.map((row) => {
        const genres = toGenreItems(row.genres);
        const categories = toCategoryItems(row.categories);

        return {
          appId: Number(row.app_id),
          name: row.name,
          type: row.type,
          isFree: row.is_free,
          headerImage: row.header_image,
          price: {
            currency: row.price_currency,
            initial: row.price_initial,
            final: row.price_final,
            discountPercent: row.price_discount_percent,
          },
          releaseDate: {
            text: row.release_date_text,
            comingSoon: row.release_date_coming_soon,
          },
          activeRoomCount: Number(row.active_room_count ?? 0),
          genres,
          categories,
        };
      }),
    };
  }

  async getApp(appId: number) {
    await this.schema.ensureSchema();

    const result = await this.db.query<{
      app_id: string;
      name: string;
      type: string | null;
      short_description: string | null;
      detailed_description: string | null;
      about_the_game: string | null;
      screenshots: unknown;
      header_image: string | null;
      is_free: boolean | null;
      price_currency: string | null;
      price_initial: number | null;
      price_final: number | null;
      price_discount_percent: number | null;
      release_date_text: string | null;
      release_date_coming_soon: boolean | null;
      developers: string[] | null;
      publishers: string[] | null;
      genres: unknown;
      categories: unknown;
      platform_windows: boolean | null;
      platform_mac: boolean | null;
      platform_linux: boolean | null;
      detail_lang: string | null;
      raw_updated_at: Date | null;
      created_at: Date | null;
      updated_at: Date | null;
      app_last_seen_at: Date | null;
      queue_status: string | null;
      queue_attempt_count: number | null;
      queue_next_retry_at: Date | null;
      queue_last_error: string | null;
      queue_updated_at: Date | null;
    }>(
      `
      SELECT
        d.app_id,
        d.name,
        d.type,
        d.short_description,
        d.detailed_description,
        d.about_the_game,
        d.screenshots,
        d.header_image,
        d.is_free,
        d.price_currency,
        d.price_initial,
        d.price_final,
        d.price_discount_percent,
        d.release_date_text,
        d.release_date_coming_soon,
        d.developers,
        d.publishers,
        d.genres,
        d.categories,
        d.platform_windows,
        d.platform_mac,
        d.platform_linux,
        d.detail_lang,
        d.raw_updated_at,
        d.created_at,
        d.updated_at,
        a.last_seen_at AS app_last_seen_at,
        q.status AS queue_status,
        q.attempt_count AS queue_attempt_count,
        q.next_retry_at AS queue_next_retry_at,
        q.last_error AS queue_last_error,
        q.updated_at AS queue_updated_at
      FROM steam_app_details d
      INNER JOIN steam_apps a ON a.app_id = d.app_id
      LEFT JOIN LATERAL (
        SELECT
          status,
          attempt_count,
          next_retry_at,
          last_error,
          updated_at
        FROM steam_app_detail_queue
        WHERE app_id = d.app_id
          AND lang = d.detail_lang
        ORDER BY id DESC
        LIMIT 1
      ) q ON TRUE
      WHERE d.app_id = $1
    `,
      [appId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException('App details not found');
    }

    return {
      appId: Number(row.app_id),
      name: row.name,
      type: row.type,
      descriptions: {
        short: row.short_description,
        detailed: row.detailed_description,
        about: row.about_the_game,
      },
      screenshots: row.screenshots ?? [],
      headerImage: row.header_image,
      isFree: row.is_free,
      price: {
        currency: row.price_currency,
        initial: row.price_initial,
        final: row.price_final,
        discountPercent: row.price_discount_percent,
      },
      releaseDate: {
        text: row.release_date_text,
        comingSoon: row.release_date_coming_soon,
      },
      developers: row.developers ?? [],
      publishers: row.publishers ?? [],
      genres: row.genres ?? [],
      categories: row.categories ?? [],
      platforms: {
        windows: row.platform_windows,
        mac: row.platform_mac,
        linux: row.platform_linux,
      },
      meta: {
        detailLang: row.detail_lang,
        rawUpdatedAt: row.raw_updated_at,
        detailCreatedAt: row.created_at,
        detailUpdatedAt: row.updated_at,
        appLastSeenAt: row.app_last_seen_at,
        queue: {
          status: row.queue_status,
          attemptCount: row.queue_attempt_count,
          nextRetryAt: row.queue_next_retry_at,
          lastError: row.queue_last_error,
          updatedAt: row.queue_updated_at,
        },
      },
    };
  }

  async inspectApp(appId: number) {
    await this.schema.ensureSchema();

    const result = await this.db.query<{
      app: Record<string, unknown>;
      detail: Record<string, unknown> | null;
      queue_latest: Record<string, unknown> | null;
    }>(
      `
      SELECT
        row_to_json(a) AS app,
        row_to_json(d) AS detail,
        (
          SELECT row_to_json(q)
          FROM steam_app_detail_queue q
          WHERE q.app_id = a.app_id
          ORDER BY q.id DESC
          LIMIT 1
        ) AS queue_latest
      FROM steam_apps a
      LEFT JOIN steam_app_details d ON d.app_id = a.app_id
      WHERE a.app_id = $1
      LIMIT 1
    `,
      [appId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException('App not found');
    }

    return {
      appId,
      app: row.app,
      detail: row.detail,
      queueLatest: row.queue_latest,
    };
  }
}

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toGenreItems(value: unknown): Array<{ id: string; description: string }> {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => isRecord(item) && typeof item.description === 'string')
    .map((item) => ({
      id: String(item.id ?? ''),
      description: item.description as string,
    }));
}

function toCategoryItems(value: unknown): Array<{ id: number; description: string }> {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => isRecord(item) && typeof item.description === 'string')
    .map((item) => {
      const resolvedId = typeof item.id === 'number' ? item.id : Number(item.id ?? 0);
      return {
        id: Number.isFinite(resolvedId) ? resolvedId : 0,
        description: item.description as string,
      };
    });
}

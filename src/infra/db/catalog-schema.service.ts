import { Injectable } from '@nestjs/common';
import { DbService } from './db.service';

@Injectable()
export class CatalogSchemaService {
  private initialized = false;

  constructor(private readonly db: DbService) {}

  async ensureSchema(): Promise<void> {
    if (this.initialized) {
      return;
    }

    await this.db.query(`
      CREATE TABLE IF NOT EXISTS steam_apps (
        app_id BIGINT PRIMARY KEY,
        name TEXT NOT NULL,
        name_normalized TEXT NOT NULL,
        last_seen_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_steam_apps_name_normalized ON steam_apps(name_normalized);
      CREATE INDEX IF NOT EXISTS idx_steam_apps_last_seen_at ON steam_apps(last_seen_at);

      CREATE TABLE IF NOT EXISTS steam_app_details (
        app_id BIGINT PRIMARY KEY REFERENCES steam_apps(app_id),
        name TEXT,
        type TEXT,
        short_description TEXT,
        detailed_description TEXT,
        about_the_game TEXT,
        screenshots JSONB,
        header_image TEXT,
        is_free BOOLEAN,
        price_currency TEXT,
        price_initial INT,
        price_final INT,
        price_discount_percent INT,
        release_date_text TEXT,
        release_date_coming_soon BOOLEAN,
        developers TEXT[],
        publishers TEXT[],
        genres JSONB,
        categories JSONB,
        platform_windows BOOLEAN,
        platform_mac BOOLEAN,
        platform_linux BOOLEAN,
        detail_lang TEXT NOT NULL DEFAULT 'korean',
        raw_updated_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );

      ALTER TABLE steam_app_details
        ADD COLUMN IF NOT EXISTS short_description TEXT,
        ADD COLUMN IF NOT EXISTS detailed_description TEXT,
        ADD COLUMN IF NOT EXISTS about_the_game TEXT,
        ADD COLUMN IF NOT EXISTS screenshots JSONB;

      CREATE INDEX IF NOT EXISTS idx_steam_app_details_type ON steam_app_details(type);
      CREATE INDEX IF NOT EXISTS idx_steam_app_details_is_free ON steam_app_details(is_free);
      CREATE INDEX IF NOT EXISTS idx_steam_app_details_release_date_coming_soon ON steam_app_details(release_date_coming_soon);

      CREATE TABLE IF NOT EXISTS steam_app_detail_queue (
        id BIGSERIAL PRIMARY KEY,
        app_id BIGINT NOT NULL,
        lang TEXT NOT NULL,
        status TEXT NOT NULL,
        attempt_count INT NOT NULL DEFAULT 0,
        next_retry_at TIMESTAMPTZ,
        last_error TEXT,
        locked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        UNIQUE (app_id, lang)
      );

      CREATE INDEX IF NOT EXISTS idx_steam_app_detail_queue_status_next_retry ON steam_app_detail_queue(status, next_retry_at);

      CREATE TABLE IF NOT EXISTS steam_sync_jobs (
        job_id UUID PRIMARY KEY,
        job_type TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TIMESTAMPTZ,
        ended_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ,
        total_count INT,
        success_count INT,
        failed_count INT,
        metadata JSONB
      );

      ALTER TABLE steam_sync_jobs
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
    `);

    this.initialized = true;
  }
}

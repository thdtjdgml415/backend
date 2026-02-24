import { Injectable } from '@nestjs/common';
import { DbService } from '../../infra/db/db.service';

@Injectable()
export class VoiceSchemaService {
  private initialized = false;

  constructor(private readonly db: DbService) {}

  async ensureSchema(): Promise<void> {
    if (this.initialized) {
      return;
    }

    await this.db.query(`
      CREATE TABLE IF NOT EXISTS voice_rooms (
        room_id TEXT PRIMARY KEY,
        app_id BIGINT NOT NULL,
        status TEXT NOT NULL,
        capacity INT NOT NULL DEFAULT 4,
        created_by TEXT NOT NULL,
        empty_at TIMESTAMPTZ,
        closed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_voice_rooms_lookup
        ON voice_rooms(app_id, status, created_at);

      CREATE TABLE IF NOT EXISTS room_participants (
        id BIGSERIAL PRIMARY KEY,
        room_id TEXT NOT NULL REFERENCES voice_rooms(room_id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        joined_at TIMESTAMPTZ NOT NULL,
        left_at TIMESTAMPTZ
      );

      CREATE INDEX IF NOT EXISTS idx_room_participants_room_active
        ON room_participants(room_id, is_active);

      CREATE INDEX IF NOT EXISTS idx_room_participants_user_active
        ON room_participants(user_id, is_active);

      CREATE UNIQUE INDEX IF NOT EXISTS uq_room_participants_user_active
        ON room_participants(user_id)
        WHERE is_active = TRUE;

      CREATE TABLE IF NOT EXISTS peer_audio_settings (
        owner_user_id TEXT NOT NULL,
        room_id TEXT NOT NULL REFERENCES voice_rooms(room_id) ON DELETE CASCADE,
        target_user_id TEXT NOT NULL,
        volume_level INT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (owner_user_id, room_id, target_user_id)
      );

      CREATE TABLE IF NOT EXISTS room_mute_states (
        room_id TEXT NOT NULL REFERENCES voice_rooms(room_id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        muted BOOLEAN NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (room_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS user_blocks (
        blocker_user_id TEXT NOT NULL,
        blocked_user_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (blocker_user_id, blocked_user_id)
      );

      CREATE TABLE IF NOT EXISTS moderation_reports (
        id BIGSERIAL PRIMARY KEY,
        room_id TEXT,
        session_id TEXT,
        reporter_user_id TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        detail TEXT,
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS voice_events (
        id BIGSERIAL PRIMARY KEY,
        event_name TEXT NOT NULL,
        user_id TEXT,
        app_id BIGINT,
        room_id TEXT,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_voice_events_event_name_created_at
        ON voice_events(event_name, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_voice_events_app_id_created_at
        ON voice_events(app_id, created_at DESC);
    `);

    this.initialized = true;
  }
}

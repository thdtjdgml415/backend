import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PoolClient } from 'pg';
import { AppConfigService } from '../../common/config/app-config.service';
import { DbService } from '../../infra/db/db.service';
import {
  ActiveVoiceRoomResponse,
  CreateModerationReportRequest,
  CreateModerationReportResponse,
  CreateUserBlockResponse,
  JoinOrCreateVoiceRoomResponse,
  NextVoiceRoomResponse,
  UpdatePeerVolumeResponse,
  VoiceRoomDetailResponse,
} from './voice.types';
import { VoiceSchemaService } from './voice-schema.service';

const MAX_ROOM_CAPACITY = 4;
const EMPTY_ROOM_TTL_MS = 60_000;

@Injectable()
export class VoiceService implements OnModuleDestroy {
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly schema: VoiceSchemaService,
    private readonly db: DbService,
    private readonly config: AppConfigService,
  ) {
    if (this.config.databaseUrl) {
      this.cleanupTimer = setInterval(() => {
        void this.closeExpiredEmptyRooms();
      }, 10_000);
      this.cleanupTimer.unref();
    }
  }

  onModuleDestroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  async joinOrCreate(
    userId: string,
    appId: number,
  ): Promise<JoinOrCreateVoiceRoomResponse> {
    await this.schema.ensureSchema();

    return this.db.transaction(async (client) => {
      const now = new Date();

      const activeRoom = await this.findActiveRoomForUser(client, userId);
      if (activeRoom) {
        await this.leaveRoomInsideTransaction(
          client,
          userId,
          activeRoom.roomId,
          'auto_switch_on_join',
        );
      }

      const selectedRoom = await this.findJoinableRoom(client, userId, appId);
      if (selectedRoom) {
        await this.insertActiveParticipant(
          client,
          selectedRoom.roomId,
          userId,
          now,
        );
        const participantCount = selectedRoom.participantCount + 1;
        await this.updateRoomStatus(
          client,
          selectedRoom.roomId,
          participantCount,
          now,
        );

        await this.logEvent(
          client,
          'room_joined',
          userId,
          appId,
          selectedRoom.roomId,
          {
            joinMode: 'joined',
            participantCount,
          },
        );

        return {
          roomId: selectedRoom.roomId,
          appId,
          capacity: MAX_ROOM_CAPACITY,
          participantCount,
          joinMode: 'joined',
        };
      }

      const roomId = randomUUID();
      await client.query(
        `
          INSERT INTO voice_rooms (
            room_id,
            app_id,
            status,
            capacity,
            created_by,
            created_at,
            updated_at
          )
          VALUES ($1, $2, 'open', $3, $4, $5, $5)
        `,
        [roomId, appId, MAX_ROOM_CAPACITY, userId, now],
      );
      await this.insertActiveParticipant(client, roomId, userId, now);
      await this.updateRoomStatus(client, roomId, 1, now);

      await this.logEvent(client, 'room_auto_created', userId, appId, roomId, {
        reason: 'no_joinable_room',
      });
      await this.logEvent(client, 'room_joined', userId, appId, roomId, {
        joinMode: 'auto_created',
        participantCount: 1,
      });

      return {
        roomId,
        appId,
        capacity: MAX_ROOM_CAPACITY,
        participantCount: 1,
        joinMode: 'auto_created',
      };
    });
  }

  async createRoom(
    userId: string,
    appId: number,
  ): Promise<JoinOrCreateVoiceRoomResponse> {
    await this.schema.ensureSchema();

    return this.db.transaction(async (client) => {
      const now = new Date();

      const activeRoom = await this.findActiveRoomForUser(client, userId);
      if (activeRoom) {
        await this.leaveRoomInsideTransaction(
          client,
          userId,
          activeRoom.roomId,
          'auto_switch_on_create',
        );
      }

      const roomId = randomUUID();
      await client.query(
        `
          INSERT INTO voice_rooms (
            room_id,
            app_id,
            status,
            capacity,
            created_by,
            created_at,
            updated_at
          )
          VALUES ($1, $2, 'open', $3, $4, $5, $5)
        `,
        [roomId, appId, MAX_ROOM_CAPACITY, userId, now],
      );
      await this.insertActiveParticipant(client, roomId, userId, now);
      await this.updateRoomStatus(client, roomId, 1, now);

      await this.logEvent(client, 'room_created', userId, appId, roomId, {
        reason: 'manual_create',
      });
      await this.logEvent(client, 'room_joined', userId, appId, roomId, {
        joinMode: 'auto_created',
        participantCount: 1,
      });

      return {
        roomId,
        appId,
        capacity: MAX_ROOM_CAPACITY,
        participantCount: 1,
        joinMode: 'auto_created',
      };
    });
  }

  async getActiveRoom(userId: string): Promise<ActiveVoiceRoomResponse> {
    await this.schema.ensureSchema();

    const result = await this.db.query<{
      room_id: string;
      app_id: string;
      app_name: string | null;
    }>(
      `
        SELECT
          vr.room_id,
          vr.app_id,
          sa.name AS app_name
        FROM room_participants rp
        INNER JOIN voice_rooms vr ON vr.room_id = rp.room_id
        LEFT JOIN steam_apps sa ON sa.app_id = vr.app_id
        WHERE rp.user_id = $1
          AND rp.is_active = TRUE
          AND vr.status IN ('open', 'active')
          AND vr.closed_at IS NULL
        ORDER BY rp.joined_at DESC
        LIMIT 1
      `,
      [userId],
    );

    if ((result.rowCount ?? 0) === 0) {
      return null;
    }

    const row = result.rows[0];
    return {
      roomId: row.room_id,
      appId: Number(row.app_id),
      appName: row.app_name,
    };
  }

  async leaveRoom(userId: string, roomId: string) {
    await this.schema.ensureSchema();

    return this.db.transaction(async (client) => {
      const room = await this.getRoomByIdForUpdate(client, roomId);
      if (!room || room.status === 'closed') {
        throw new NotFoundException('Room not found');
      }

      const participantCount = await this.leaveRoomInsideTransaction(
        client,
        userId,
        roomId,
        'manual_leave',
      );

      return {
        roomId,
        appId: room.appId,
        remainingParticipantCount: participantCount,
      };
    });
  }

  async leaveAllActiveRoomsForUser(userId: string): Promise<number> {
    await this.schema.ensureSchema();

    return this.db.transaction(async (client) => {
      const activeRoomsResult = await client.query<{ room_id: string }>(
        `
          SELECT rp.room_id
          FROM room_participants rp
          INNER JOIN voice_rooms vr ON vr.room_id = rp.room_id
          WHERE rp.user_id = $1
            AND rp.is_active = TRUE
            AND vr.status IN ('open', 'active')
            AND vr.closed_at IS NULL
          FOR UPDATE
        `,
        [userId],
      );

      let leftCount = 0;
      for (const row of activeRoomsResult.rows) {
        await this.leaveRoomInsideTransaction(
          client,
          userId,
          row.room_id,
          'logout',
        );
        leftCount += 1;
      }

      return leftCount;
    });
  }

  async nextRoom(
    userId: string,
    roomId: string,
  ): Promise<NextVoiceRoomResponse> {
    await this.schema.ensureSchema();

    return this.db.transaction(async (client) => {
      const room = await this.getRoomByIdForUpdate(client, roomId);
      if (!room || room.status === 'closed') {
        throw new NotFoundException('Room not found');
      }

      const leaveResult = await client.query(
        `
          UPDATE room_participants
          SET is_active = FALSE,
              left_at = NOW()
          WHERE room_id = $1
            AND user_id = $2
            AND is_active = TRUE
          RETURNING room_id
        `,
        [roomId, userId],
      );

      if (leaveResult.rowCount === 0) {
        throw new NotFoundException('Active participant not found in room');
      }

      const remaining = await this.getActiveParticipantCount(client, roomId);
      await this.updateRoomStatus(client, roomId, remaining, new Date());

      await this.logEvent(
        client,
        'next_room_clicked',
        userId,
        room.appId,
        roomId,
        {
          previousRoomId: roomId,
        },
      );

      const next = await this.joinOrCreateInsideTransaction(
        client,
        userId,
        room.appId,
      );
      return next;
    });
  }

  async getRoom(
    userId: string,
    roomId: string,
  ): Promise<VoiceRoomDetailResponse> {
    await this.schema.ensureSchema();

    const roomResult = await this.db.query<{
      room_id: string;
      app_id: string;
      status: 'open' | 'active' | 'closed';
      capacity: number;
    }>(
      `
        SELECT room_id, app_id, status, capacity
        FROM voice_rooms
        WHERE room_id = $1
      `,
      [roomId],
    );

    const room = roomResult.rows[0];
    if (!room) {
      throw new NotFoundException('Room not found');
    }

    const membership = await this.db.query(
      `
        SELECT 1
        FROM room_participants
        WHERE room_id = $1
          AND user_id = $2
          AND is_active = TRUE
        LIMIT 1
      `,
      [roomId, userId],
    );

    if (membership.rowCount === 0) {
      throw new ForbiddenException({
        code: 'NOT_A_ROOM_PARTICIPANT',
        message: 'Only active participants can view room details',
      });
    }

    const participantsResult = await this.db.query<{
      user_id: string;
      joined_at: Date;
    }>(
      `
        SELECT user_id, joined_at
        FROM room_participants
        WHERE room_id = $1
          AND is_active = TRUE
        ORDER BY joined_at ASC
      `,
      [roomId],
    );

    const volumeResult = await this.db.query<{
      target_user_id: string;
      volume_level: number;
      updated_at: Date;
    }>(
      `
        SELECT target_user_id, volume_level, updated_at
        FROM peer_audio_settings
        WHERE owner_user_id = $1
          AND room_id = $2
        ORDER BY target_user_id ASC
      `,
      [userId, roomId],
    );

    return {
      roomId: room.room_id,
      appId: Number(room.app_id),
      status: room.status,
      capacity: room.capacity,
      participants: participantsResult.rows.map((row) => ({
        userId: row.user_id,
        joinedAt: row.joined_at,
      })),
      peerVolumes: volumeResult.rows.map((row) => ({
        targetUserId: row.target_user_id,
        volumeLevel: row.volume_level,
        updatedAt: row.updated_at,
      })),
    };
  }

  async toggleMute(
    userId: string,
    roomId: string,
  ): Promise<{ roomId: string; muted: boolean }> {
    await this.schema.ensureSchema();

    const membership = await this.db.query(
      `
        SELECT 1
        FROM room_participants
        WHERE room_id = $1
          AND user_id = $2
          AND is_active = TRUE
      `,
      [roomId, userId],
    );

    if (membership.rowCount === 0) {
      throw new NotFoundException('Active participant not found in room');
    }

    const toggle = await this.db.query<{ muted: boolean }>(
      `
        INSERT INTO room_mute_states (room_id, user_id, muted, updated_at)
        VALUES ($1, $2, TRUE, NOW())
        ON CONFLICT (room_id, user_id)
        DO UPDATE SET muted = NOT room_mute_states.muted, updated_at = NOW()
        RETURNING muted
      `,
      [roomId, userId],
    );

    const muted = toggle.rows[0]?.muted ?? false;

    await this.db.query(
      `
        INSERT INTO voice_events(event_name, user_id, room_id, payload, created_at)
        VALUES ($1, $2, $3, $4::jsonb, NOW())
      `,
      ['self_mute_toggled', userId, roomId, JSON.stringify({ muted })],
    );

    return { roomId, muted };
  }

  async updatePeerVolume(
    ownerUserId: string,
    roomId: string,
    targetUserId: string,
    volumeLevel: number,
  ): Promise<UpdatePeerVolumeResponse> {
    if (
      !Number.isInteger(volumeLevel) ||
      volumeLevel < 0 ||
      volumeLevel > 200
    ) {
      throw new ConflictException({
        code: 'INVALID_VOLUME_LEVEL',
        message: 'volumeLevel must be an integer between 0 and 200',
      });
    }

    await this.schema.ensureSchema();

    return this.db.transaction(async (client) => {
      const roomMembership = await client.query(
        `
          SELECT 1
          FROM room_participants
          WHERE room_id = $1
            AND user_id = $2
            AND is_active = TRUE
        `,
        [roomId, ownerUserId],
      );

      if (roomMembership.rowCount === 0) {
        throw new ForbiddenException({
          code: 'NOT_A_ROOM_PARTICIPANT',
          message: 'Owner is not an active participant',
        });
      }

      const targetMembership = await client.query(
        `
          SELECT 1
          FROM room_participants
          WHERE room_id = $1
            AND user_id = $2
            AND is_active = TRUE
        `,
        [roomId, targetUserId],
      );

      if (targetMembership.rowCount === 0) {
        throw new NotFoundException('Target participant not found in room');
      }

      const blocked = await client.query(
        `
          SELECT 1
          FROM user_blocks
          WHERE (blocker_user_id = $1 AND blocked_user_id = $2)
             OR (blocker_user_id = $2 AND blocked_user_id = $1)
          LIMIT 1
        `,
        [ownerUserId, targetUserId],
      );
      if ((blocked.rowCount ?? 0) > 0) {
        throw new ForbiddenException({
          code: 'BLOCKED_RELATION',
          message: 'Blocked relation prevents peer volume control',
        });
      }

      const previous = await client.query<{ volume_level: number }>(
        `
          SELECT volume_level
          FROM peer_audio_settings
          WHERE owner_user_id = $1
            AND room_id = $2
            AND target_user_id = $3
        `,
        [ownerUserId, roomId, targetUserId],
      );

      await client.query(
        `
          INSERT INTO peer_audio_settings(
            owner_user_id,
            room_id,
            target_user_id,
            volume_level,
            updated_at
          )
          VALUES ($1, $2, $3, $4, NOW())
          ON CONFLICT (owner_user_id, room_id, target_user_id)
          DO UPDATE SET volume_level = EXCLUDED.volume_level, updated_at = NOW()
        `,
        [ownerUserId, roomId, targetUserId, volumeLevel],
      );

      const room = await this.getRoomById(client, roomId);
      await this.logEvent(
        client,
        'peer_volume_changed',
        ownerUserId,
        room?.appId ?? null,
        roomId,
        {
          targetUserId,
          previousLevel: previous.rows[0]?.volume_level ?? null,
          newLevel: volumeLevel,
        },
      );

      return {
        roomId,
        ownerUserId,
        targetUserId,
        volumeLevel,
      };
    });
  }

  async createReport(
    reporterUserId: string,
    request: CreateModerationReportRequest,
  ): Promise<CreateModerationReportResponse> {
    await this.schema.ensureSchema();

    if (!request.reason?.trim()) {
      throw new ConflictException({
        code: 'INVALID_REPORT_REASON',
        message: 'reason is required',
      });
    }

    const result = await this.db.query<{ id: string }>(
      `
        INSERT INTO moderation_reports(
          room_id,
          session_id,
          reporter_user_id,
          target_user_id,
          reason,
          detail,
          created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, NOW())
        RETURNING id::text
      `,
      [
        request.roomId ?? null,
        request.sessionId ?? null,
        reporterUserId,
        request.targetUserId,
        request.reason,
        request.detail ?? null,
      ],
    );

    await this.db.query(
      `
        INSERT INTO voice_events(event_name, user_id, room_id, payload, created_at)
        VALUES ($1, $2, $3, $4::jsonb, NOW())
      `,
      [
        'report_submitted',
        reporterUserId,
        request.roomId ?? null,
        JSON.stringify({
          targetUserId: request.targetUserId,
          reason: request.reason,
        }),
      ],
    );

    return {
      reportId: Number(result.rows[0]?.id ?? 0),
    };
  }

  async blockUser(
    blockerUserId: string,
    blockedUserId: string,
  ): Promise<CreateUserBlockResponse> {
    await this.schema.ensureSchema();

    if (blockerUserId === blockedUserId) {
      throw new ConflictException({
        code: 'INVALID_BLOCK_TARGET',
        message: 'Cannot block self',
      });
    }

    const result = await this.db.query(
      `
        INSERT INTO user_blocks(blocker_user_id, blocked_user_id, created_at)
        VALUES ($1, $2, NOW())
        ON CONFLICT (blocker_user_id, blocked_user_id) DO NOTHING
      `,
      [blockerUserId, blockedUserId],
    );

    await this.db.query(
      `
        INSERT INTO voice_events(event_name, user_id, payload, created_at)
        VALUES ($1, $2, $3::jsonb, NOW())
      `,
      ['user_blocked', blockerUserId, JSON.stringify({ blockedUserId })],
    );

    return {
      blockerUserId,
      blockedUserId,
      created: (result.rowCount ?? 0) > 0,
    };
  }

  async closeExpiredEmptyRooms(): Promise<number> {
    if (!this.config.databaseUrl) {
      return 0;
    }

    await this.schema.ensureSchema();

    const cutoff = new Date(Date.now() - EMPTY_ROOM_TTL_MS);
    const result = await this.db.query(
      `
        UPDATE voice_rooms vr
        SET status = 'closed',
            closed_at = NOW(),
            updated_at = NOW()
        WHERE vr.status IN ('open', 'active')
          AND vr.empty_at IS NOT NULL
          AND vr.empty_at <= $1
          AND NOT EXISTS (
            SELECT 1
            FROM room_participants rp
            WHERE rp.room_id = vr.room_id
              AND rp.is_active = TRUE
          )
      `,
      [cutoff],
    );

    return result.rowCount ?? 0;
  }

  private async joinOrCreateInsideTransaction(
    client: PoolClient,
    userId: string,
    appId: number,
  ): Promise<JoinOrCreateVoiceRoomResponse> {
    const now = new Date();
    const selectedRoom = await this.findJoinableRoom(client, userId, appId);

    if (selectedRoom) {
      await this.insertActiveParticipant(
        client,
        selectedRoom.roomId,
        userId,
        now,
      );
      const participantCount = selectedRoom.participantCount + 1;
      await this.updateRoomStatus(
        client,
        selectedRoom.roomId,
        participantCount,
        now,
      );
      await this.logEvent(
        client,
        'room_joined',
        userId,
        appId,
        selectedRoom.roomId,
        {
          joinMode: 'joined',
          participantCount,
        },
      );

      return {
        roomId: selectedRoom.roomId,
        appId,
        capacity: MAX_ROOM_CAPACITY,
        participantCount,
        joinMode: 'joined',
      };
    }

    const roomId = randomUUID();
    await client.query(
      `
        INSERT INTO voice_rooms (
          room_id,
          app_id,
          status,
          capacity,
          created_by,
          created_at,
          updated_at
        )
        VALUES ($1, $2, 'open', $3, $4, $5, $5)
      `,
      [roomId, appId, MAX_ROOM_CAPACITY, userId, now],
    );

    await this.insertActiveParticipant(client, roomId, userId, now);
    await this.updateRoomStatus(client, roomId, 1, now);

    await this.logEvent(client, 'room_auto_created', userId, appId, roomId, {
      reason: 'no_joinable_room',
    });
    await this.logEvent(client, 'room_joined', userId, appId, roomId, {
      joinMode: 'auto_created',
      participantCount: 1,
    });

    return {
      roomId,
      appId,
      capacity: MAX_ROOM_CAPACITY,
      participantCount: 1,
      joinMode: 'auto_created',
    };
  }

  private async findJoinableRoom(
    client: PoolClient,
    userId: string,
    appId: number,
  ): Promise<{ roomId: string; participantCount: number } | null> {
    const candidates = await client.query<{
      room_id: string;
      participant_count: string;
    }>(
      `
        SELECT
          vr.room_id,
          COUNT(rp.user_id)::text AS participant_count
        FROM voice_rooms vr
        LEFT JOIN room_participants rp
          ON rp.room_id = vr.room_id
         AND rp.is_active = TRUE
        WHERE vr.app_id = $1
          AND vr.status IN ('open', 'active')
          AND vr.closed_at IS NULL
        GROUP BY vr.room_id, vr.created_at, vr.capacity
        HAVING COUNT(rp.user_id) < vr.capacity
        ORDER BY COUNT(rp.user_id) DESC, vr.created_at ASC
      `,
      [appId],
    );

    for (const candidate of candidates.rows) {
      const lockResult = await client.query<{
        room_id: string;
        capacity: number;
      }>(
        `
          SELECT room_id, capacity
          FROM voice_rooms
          WHERE room_id = $1
            AND status IN ('open', 'active')
          FOR UPDATE
        `,
        [candidate.room_id],
      );

      if (lockResult.rowCount === 0) {
        continue;
      }

      const blocked = await this.hasBlockedRelationInRoom(
        client,
        userId,
        candidate.room_id,
      );
      if (blocked) {
        await this.logEvent(
          client,
          'blocked_relation_rejected',
          userId,
          appId,
          candidate.room_id,
          {
            code: 'BLOCKED_RELATION',
          },
        );
        continue;
      }

      const participantCount = await this.getActiveParticipantCount(
        client,
        candidate.room_id,
      );
      if (participantCount >= MAX_ROOM_CAPACITY) {
        await this.logEvent(
          client,
          'room_full_rejected',
          userId,
          appId,
          candidate.room_id,
          {
            capacity: MAX_ROOM_CAPACITY,
            currentCount: participantCount,
            code: 'ROOM_FULL',
          },
        );
        continue;
      }

      return {
        roomId: candidate.room_id,
        participantCount,
      };
    }

    return null;
  }

  private async hasBlockedRelationInRoom(
    client: PoolClient,
    userId: string,
    roomId: string,
  ): Promise<boolean> {
    const result = await client.query(
      `
        SELECT 1
        FROM room_participants rp
        INNER JOIN user_blocks ub
          ON (
            (ub.blocker_user_id = $1 AND ub.blocked_user_id = rp.user_id)
            OR
            (ub.blocker_user_id = rp.user_id AND ub.blocked_user_id = $1)
          )
        WHERE rp.room_id = $2
          AND rp.is_active = TRUE
        LIMIT 1
      `,
      [userId, roomId],
    );

    return (result.rowCount ?? 0) > 0;
  }

  private async insertActiveParticipant(
    client: PoolClient,
    roomId: string,
    userId: string,
    now: Date,
  ): Promise<void> {
    try {
      await client.query(
        `
          INSERT INTO room_participants(
            room_id,
            user_id,
            is_active,
            joined_at
          )
          VALUES ($1, $2, TRUE, $3)
        `,
        [roomId, userId, now],
      );
    } catch (error) {
      if (
        isPgError(error) &&
        error.code === '23505' &&
        error.constraint === 'uq_room_participants_user_active'
      ) {
        throw new ConflictException({
          code: 'ACTIVE_ROOM_EXISTS',
          message: 'User already has an active room',
        });
      }

      throw error;
    }
  }

  private async updateRoomStatus(
    client: PoolClient,
    roomId: string,
    participantCount: number,
    now: Date,
  ): Promise<void> {
    const status = participantCount > 0 ? 'active' : 'open';
    const emptyAt = participantCount > 0 ? null : now;

    await client.query(
      `
        UPDATE voice_rooms
        SET status = $2,
            empty_at = $3,
            updated_at = $4
        WHERE room_id = $1
      `,
      [roomId, status, emptyAt, now],
    );
  }

  private async getActiveParticipantCount(
    client: PoolClient,
    roomId: string,
  ): Promise<number> {
    const result = await client.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM room_participants
        WHERE room_id = $1
          AND is_active = TRUE
      `,
      [roomId],
    );

    return Number(result.rows[0]?.count ?? 0);
  }

  private async findActiveRoomForUser(
    client: PoolClient,
    userId: string,
  ): Promise<{ roomId: string; appId: number } | null> {
    const result = await client.query<{ room_id: string; app_id: string }>(
      `
        SELECT vr.room_id, vr.app_id
        FROM room_participants rp
        INNER JOIN voice_rooms vr
          ON vr.room_id = rp.room_id
        WHERE rp.user_id = $1
          AND rp.is_active = TRUE
          AND vr.status IN ('open', 'active')
          AND vr.closed_at IS NULL
        LIMIT 1
      `,
      [userId],
    );

    if (result.rowCount === 0) {
      return null;
    }

    const row = result.rows[0];
    return {
      roomId: row.room_id,
      appId: Number(row.app_id),
    };
  }

  private async getRoomById(
    client: PoolClient,
    roomId: string,
  ): Promise<{ roomId: string; appId: number; status: string } | null> {
    const result = await client.query<{
      room_id: string;
      app_id: string;
      status: string;
    }>(
      `
        SELECT room_id, app_id, status
        FROM voice_rooms
        WHERE room_id = $1
      `,
      [roomId],
    );

    if (result.rowCount === 0) {
      return null;
    }

    return {
      roomId: result.rows[0].room_id,
      appId: Number(result.rows[0].app_id),
      status: result.rows[0].status,
    };
  }

  private async getRoomByIdForUpdate(
    client: PoolClient,
    roomId: string,
  ): Promise<{ roomId: string; appId: number; status: string } | null> {
    const result = await client.query<{
      room_id: string;
      app_id: string;
      status: string;
    }>(
      `
        SELECT room_id, app_id, status
        FROM voice_rooms
        WHERE room_id = $1
        FOR UPDATE
      `,
      [roomId],
    );

    if (result.rowCount === 0) {
      return null;
    }

    return {
      roomId: result.rows[0].room_id,
      appId: Number(result.rows[0].app_id),
      status: result.rows[0].status,
    };
  }

  private async logEvent(
    client: PoolClient,
    eventName: string,
    userId: string | null,
    appId: number | null,
    roomId: string | null,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await client.query(
      `
        INSERT INTO voice_events(event_name, user_id, app_id, room_id, payload, created_at)
        VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
      `,
      [eventName, userId, appId, roomId, JSON.stringify(payload)],
    );
  }

  private async leaveRoomInsideTransaction(
    client: PoolClient,
    userId: string,
    roomId: string,
    reason: 'manual_leave' | 'auto_switch_on_join' | 'auto_switch_on_create' | 'logout',
  ): Promise<number> {
    const room = await this.getRoomByIdForUpdate(client, roomId);
    if (!room || room.status === 'closed') {
      return 0;
    }

    const leaveResult = await client.query(
      `
        UPDATE room_participants
        SET is_active = FALSE,
            left_at = NOW()
        WHERE room_id = $1
          AND user_id = $2
          AND is_active = TRUE
        RETURNING room_id
      `,
      [roomId, userId],
    );

    if ((leaveResult.rowCount ?? 0) === 0) {
      return 0;
    }

    const participantCount = await this.getActiveParticipantCount(client, roomId);
    await this.updateRoomStatus(client, roomId, participantCount, new Date());

    await this.logEvent(client, 'room_left', userId, room.appId, roomId, {
      participantCount,
      reason,
    });

    return participantCount;
  }
}

function isPgError(
  error: unknown,
): error is { code?: string; constraint?: string } {
  if (!error || typeof error !== 'object') {
    return false;
  }

  return 'code' in error;
}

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
COMMENT ON TABLE voice_rooms IS 'Steam appid 기반 보이스 랜덤 채팅방 메타 정보';
COMMENT ON COLUMN voice_rooms.room_id IS '보이스 채팅방 식별자(UUID 문자열)';
COMMENT ON COLUMN voice_rooms.app_id IS 'Steam 게임 appid';
COMMENT ON COLUMN voice_rooms.status IS '방 상태(open|active|closed)';
COMMENT ON COLUMN voice_rooms.capacity IS '방 최대 인원(MVP=4)';
COMMENT ON COLUMN voice_rooms.empty_at IS '마지막 참여자 이탈 시각(TTL 종료 기준)';
COMMENT ON COLUMN voice_rooms.closed_at IS '방 종료 시각';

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
COMMENT ON TABLE room_participants IS '보이스 채팅방 참여 이력 및 활성 상태';
COMMENT ON COLUMN room_participants.is_active IS '현재 방 활성 참여 여부(1유저 1활성방 제약에 사용)';
COMMENT ON COLUMN room_participants.joined_at IS '입장 시각';
COMMENT ON COLUMN room_participants.left_at IS '이탈 시각';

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
COMMENT ON TABLE peer_audio_settings IS '방 단위 상대별 볼륨 설정';
COMMENT ON COLUMN peer_audio_settings.owner_user_id IS '볼륨을 조절한 사용자';
COMMENT ON COLUMN peer_audio_settings.target_user_id IS '볼륨 조절 대상 사용자';
COMMENT ON COLUMN peer_audio_settings.volume_level IS '볼륨 값(0~200)';

CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_user_id TEXT NOT NULL,
  blocked_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (blocker_user_id, blocked_user_id)
);
COMMENT ON TABLE user_blocks IS '사용자 차단 관계(재배치 금지 판단 기준)';
COMMENT ON COLUMN user_blocks.blocker_user_id IS '차단을 수행한 사용자';
COMMENT ON COLUMN user_blocks.blocked_user_id IS '차단된 사용자';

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
COMMENT ON TABLE moderation_reports IS '신고 접수 데이터';
COMMENT ON COLUMN moderation_reports.reporter_user_id IS '신고자 사용자 ID';
COMMENT ON COLUMN moderation_reports.target_user_id IS '신고 대상 사용자 ID';
COMMENT ON COLUMN moderation_reports.reason IS '신고 사유 코드/텍스트';

CREATE TABLE IF NOT EXISTS voice_events (
  id BIGSERIAL PRIMARY KEY,
  event_name TEXT NOT NULL,
  user_id TEXT,
  app_id BIGINT,
  room_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL
);
COMMENT ON TABLE voice_events IS '보이스 랜덤채팅 도메인 이벤트 로그';
COMMENT ON COLUMN voice_events.event_name IS '이벤트 이름(room_joined, peer_volume_changed 등)';
COMMENT ON COLUMN voice_events.payload IS '이벤트 부가 데이터(JSON)';

CREATE INDEX IF NOT EXISTS idx_voice_events_event_name_created_at
  ON voice_events(event_name, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_voice_events_app_id_created_at
  ON voice_events(app_id, created_at DESC);

CREATE TABLE IF NOT EXISTS room_mute_states (
  room_id TEXT NOT NULL REFERENCES voice_rooms(room_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  muted BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (room_id, user_id)
);
COMMENT ON TABLE room_mute_states IS '방 단위 사용자 음소거 상태';
COMMENT ON COLUMN room_mute_states.muted IS '현재 음소거 상태(true/false)';

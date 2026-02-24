export type JoinOrCreateVoiceRoomRequest = {
  appId: number;
};

export type CreateVoiceRoomRequest = {
  appId: number;
};

export type JoinOrCreateVoiceRoomResponse = {
  roomId: string;
  appId: number;
  capacity: number;
  participantCount: number;
  joinMode: 'joined' | 'auto_created';
};

export type LeaveVoiceRoomResponse = {
  roomId: string;
  appId: number;
  remainingParticipantCount: number;
};

export type NextVoiceRoomResponse = JoinOrCreateVoiceRoomResponse;

export type VoiceRoomDetailResponse = {
  roomId: string;
  appId: number;
  status: 'open' | 'active' | 'closed';
  capacity: number;
  participants: Array<{
    userId: string;
    joinedAt: Date;
  }>;
  peerVolumes: Array<{
    targetUserId: string;
    volumeLevel: number;
    updatedAt: Date;
  }>;
};

export type UpdatePeerVolumeRequest = {
  volumeLevel: number;
};

export type UpdatePeerVolumeResponse = {
  roomId: string;
  ownerUserId: string;
  targetUserId: string;
  volumeLevel: number;
};

export type ToggleMuteResponse = {
  roomId: string;
  muted: boolean;
};

export type CreateModerationReportRequest = {
  roomId?: string;
  sessionId?: string;
  targetUserId: string;
  reason: string;
  detail?: string;
};

export type CreateModerationReportResponse = {
  reportId: number;
};

export type CreateUserBlockResponse = {
  blockerUserId: string;
  blockedUserId: string;
  created: boolean;
};

export type ActiveVoiceRoomResponse = {
  roomId: string;
  appId: number;
  appName: string | null;
} | null;

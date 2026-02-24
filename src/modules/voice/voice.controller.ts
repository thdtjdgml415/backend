import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import type {
  CreateVoiceRoomRequest,
  CreateModerationReportRequest,
  JoinOrCreateVoiceRoomRequest,
  UpdatePeerVolumeRequest,
} from './voice.types';
import { VoiceService } from './voice.service';

@Controller('v1')
@UseGuards(JwtAuthGuard)
export class VoiceController {
  constructor(private readonly voiceService: VoiceService) {}

  @Get('voice/rooms/active')
  async getActiveRoom(@CurrentUser() user: AuthenticatedUser) {
    return this.voiceService.getActiveRoom(user.steamId);
  }

  @Post('voice/rooms')
  async createRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateVoiceRoomRequest,
  ) {
    const appId = Number(body?.appId);
    if (!Number.isInteger(appId) || appId <= 0) {
      throw new BadRequestException('appId must be a positive integer');
    }

    return this.voiceService.createRoom(user.steamId, appId);
  }

  @Post('voice/rooms/join-or-create')
  async joinOrCreate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: JoinOrCreateVoiceRoomRequest,
  ) {
    const appId = Number(body?.appId);
    if (!Number.isInteger(appId) || appId <= 0) {
      throw new BadRequestException('appId must be a positive integer');
    }

    return this.voiceService.joinOrCreate(user.steamId, appId);
  }

  @Post('voice/rooms/:roomId/leave')
  async leaveRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId') roomId: string,
  ) {
    return this.voiceService.leaveRoom(user.steamId, roomId);
  }

  @Post('voice/rooms/:roomId/next')
  async nextRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId') roomId: string,
  ) {
    return this.voiceService.nextRoom(user.steamId, roomId);
  }

  @Get('voice/rooms/:roomId')
  async getRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId') roomId: string,
  ) {
    return this.voiceService.getRoom(user.steamId, roomId);
  }

  @Post('voice/rooms/:roomId/mute')
  async toggleMute(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId') roomId: string,
  ) {
    return this.voiceService.toggleMute(user.steamId, roomId);
  }

  @Put('voice/rooms/:roomId/peers/:targetUserId/volume')
  async updatePeerVolume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId') roomId: string,
    @Param('targetUserId') targetUserId: string,
    @Body() body: UpdatePeerVolumeRequest,
  ) {
    return this.voiceService.updatePeerVolume(
      user.steamId,
      roomId,
      targetUserId,
      Number(body?.volumeLevel),
    );
  }

  @Post('moderation/reports')
  async createReport(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateModerationReportRequest,
  ) {
    if (!body?.targetUserId) {
      throw new BadRequestException('targetUserId is required');
    }

    return this.voiceService.createReport(user.steamId, body);
  }

  @Post('users/:userId/blocks')
  async createUserBlock(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId') userId: string,
    @Body('blockedUserId') blockedUserId: string,
  ) {
    if (userId !== user.steamId) {
      throw new BadRequestException('userId must match authenticated user');
    }

    if (!blockedUserId) {
      throw new BadRequestException('blockedUserId is required');
    }

    return this.voiceService.blockUser(user.steamId, blockedUserId);
  }
}

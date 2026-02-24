import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { GamesService } from './games.service';
import type { GameDetailResponse, GameListResponse } from './games.types';

@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  async getOwnedGames(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GameListResponse> {
    return this.gamesService.getOwnedGames(user.steamId);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':appId')
  async getOwnedGameDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('appId', ParseIntPipe) appId: number,
  ): Promise<GameDetailResponse> {
    return this.gamesService.getOwnedGameDetail(user.steamId, appId);
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InMemoryTtlCacheService } from '../../common/cache/in-memory-ttl-cache.service';
import { AppConfigService } from '../../common/config/app-config.service';
import { SteamApiClient } from '../../integrations/steam/steam-api.client';
import { mapSteamGameToGameItem } from './game.mapper';
import { GameDetailResponse, GameListResponse } from './games.types';

@Injectable()
export class GamesService {
  constructor(
    private readonly steamApiClient: SteamApiClient,
    private readonly cache: InMemoryTtlCacheService,
    private readonly config: AppConfigService,
  ) {}

  async getOwnedGames(steamId: string): Promise<GameListResponse> {
    const cacheKey = `owned-games:${steamId}`;
    const cachedResponse = this.cache.get<GameListResponse>(cacheKey);

    if (cachedResponse) {
      return {
        ...cachedResponse,
        cached: true,
      };
    }

    const steamGames = await this.steamApiClient.getOwnedGames(steamId);
    const mappedGames = steamGames.map(mapSteamGameToGameItem);

    const response: GameListResponse = {
      steamId,
      count: mappedGames.length,
      games: mappedGames,
      cached: false,
      fetchedAt: new Date().toISOString(),
    };

    this.cache.set(cacheKey, response, this.config.cacheTtlSeconds);
    return response;
  }

  async getOwnedGameDetail(
    steamId: string,
    appId: number,
  ): Promise<GameDetailResponse> {
    const ownedGames = await this.getOwnedGames(steamId);
    const target = ownedGames.games.find((game) => game.appId === appId);

    if (!target) {
      throw new NotFoundException('Game not found in owned games');
    }

    return {
      steamId,
      game: target,
      storeUrl: `https://store.steampowered.com/app/${appId}`,
      cached: ownedGames.cached,
      fetchedAt: ownedGames.fetchedAt,
    };
  }
}

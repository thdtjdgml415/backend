import { BadGatewayException, Injectable } from '@nestjs/common';
import { AppConfigService } from '../../common/config/app-config.service';

type SteamOwnedGame = {
  appid: number;
  name?: string;
  playtime_forever: number;
  img_icon_url?: string;
};

type SteamOwnedGamesResponse = {
  response: {
    game_count: number;
    games?: SteamOwnedGame[];
  };
};

@Injectable()
export class SteamApiClient {
  constructor(private readonly config: AppConfigService) {}

  async getOwnedGames(steamId: string): Promise<SteamOwnedGame[]> {
    const params = new URLSearchParams({
      key: this.config.steamApiKey,
      steamid: steamId,
      include_appinfo: '1',
      include_played_free_games: '1',
    });

    const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?${params.toString()}`;
    const response = await fetch(url);

    if (!response.ok) {
      throw new BadGatewayException('Steam API request failed');
    }

    let payload: SteamOwnedGamesResponse;
    try {
      payload = (await response.json()) as SteamOwnedGamesResponse;
    } catch {
      throw new BadGatewayException('Steam API returned invalid JSON');
    }

    return payload.response.games ?? [];
  }

  async verifyOpenIdAssertion(params: URLSearchParams): Promise<boolean> {
    const verifyParams = new URLSearchParams(params);
    verifyParams.set('openid.mode', 'check_authentication');

    const response = await fetch('https://steamcommunity.com/openid/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: verifyParams.toString(),
    });

    if (!response.ok) {
      throw new BadGatewayException('Steam OpenID verification failed');
    }

    const body = await response.text();
    return body.includes('is_valid:true');
  }
}

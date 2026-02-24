import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AppConfigService } from '../../common/config/app-config.service';
import { TokenService } from '../../common/auth/token.service';
import { SteamApiClient } from '../../integrations/steam/steam-api.client';

@Injectable()
export class AuthService {
  constructor(
    private readonly config: AppConfigService,
    private readonly tokenService: TokenService,
    private readonly steamApiClient: SteamApiClient,
  ) {}

  buildSteamLoginUrl(): string {
    const params = new URLSearchParams({
      'openid.ns': 'http://specs.openid.net/auth/2.0',
      'openid.mode': 'checkid_setup',
      'openid.return_to': this.config.steamOpenIdReturnUrl,
      'openid.realm': this.resolveRealm(this.config.steamOpenIdReturnUrl),
      'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
      'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
    });

    return `https://steamcommunity.com/openid/login?${params.toString()}`;
  }

  async handleSteamCallback(query: Record<string, string | string[] | undefined>): Promise<{
    steamId: string;
    token: string;
  }> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === 'string') {
        params.set(key, value);
      }
    }

    const isValid = await this.steamApiClient.verifyOpenIdAssertion(params);
    if (!isValid) {
      throw new UnauthorizedException('Steam OpenID assertion is invalid');
    }

    const claimedId = params.get('openid.claimed_id');
    const steamId = this.extractSteamId(claimedId);
    const token = this.tokenService.sign(steamId);

    return { steamId, token };
  }

  private extractSteamId(claimedId: string | null): string {
    if (!claimedId) {
      throw new UnauthorizedException('Missing claimed_id');
    }

    const match = claimedId.match(/\/(\d+)$/);
    if (!match) {
      throw new UnauthorizedException('Invalid claimed_id format');
    }

    return match[1];
  }

  private resolveRealm(returnUrl: string): string {
    const url = new URL(returnUrl);
    return `${url.protocol}//${url.host}`;
  }
}

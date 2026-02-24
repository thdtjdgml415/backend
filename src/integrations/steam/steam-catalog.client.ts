import { BadGatewayException, Injectable } from '@nestjs/common';
import { AppConfigService } from '../../common/config/app-config.service';

export type SteamAppListItem = {
  appid: number;
  name: string;
};

type SteamAppListResponse = {
  response: {
    apps: SteamAppListItem[];
    have_more_results?: boolean;
    last_appid?: number;
  };
};

type SteamAppDetailsEnvelope = {
  success: boolean;
  data?: {
    name?: string;
    type?: string;
    short_description?: string;
    detailed_description?: string;
    about_the_game?: string;
    screenshots?: Array<{
      id?: number;
      path_thumbnail?: string;
      path_full?: string;
    }>;
    header_image?: string;
    is_free?: boolean;
    price_overview?: {
      currency?: string;
      initial?: number;
      final?: number;
      discount_percent?: number;
    };
    release_date?: {
      coming_soon?: boolean;
      date?: string;
    };
    developers?: string[];
    publishers?: string[];
    genres?: Array<{ id: string; description: string }>;
    categories?: Array<{ id: number; description: string }>;
    platforms?: {
      windows?: boolean;
      mac?: boolean;
      linux?: boolean;
    };
  };
};

@Injectable()
export class SteamCatalogClient {
  constructor(private readonly config: AppConfigService) {}

  async getAppList(): Promise<SteamAppListItem[]> {
    const apps: SteamAppListItem[] = [];
    let lastAppId: number | null = null;
    const maxResults = 50000;

    while (true) {
      const params = new URLSearchParams({
        key: this.config.steamApiKey,
        max_results: String(maxResults),
      });

      if (lastAppId !== null) {
        params.set('last_appid', String(lastAppId));
      }

      const response = await fetch(
        `https://api.steampowered.com/IStoreService/GetAppList/v1/?${params.toString()}`,
      );

      if (!response.ok) {
        throw new BadGatewayException('Failed to fetch Steam applist');
      }

      const payload = (await response.json()) as SteamAppListResponse;
      const chunk = payload.response?.apps ?? [];
      apps.push(...chunk);

      const haveMore = payload.response?.have_more_results === true;
      const nextLastAppId = payload.response?.last_appid;

      if (!haveMore || typeof nextLastAppId !== 'number') {
        break;
      }

      if (lastAppId === nextLastAppId) {
        break;
      }

      lastAppId = nextLastAppId;
    }

    return apps;
  }

  async getAppDetails(
    appId: number,
    lang = 'korean',
  ): Promise<SteamAppDetailsEnvelope> {
    const params = new URLSearchParams({
      appids: String(appId),
      l: lang,
    });

    const response = await fetch(
      `https://store.steampowered.com/api/appdetails?${params.toString()}`,
    );
    if (!response.ok) {
      throw new BadGatewayException('Failed to fetch Steam appdetails');
    }

    const payload = (await response.json()) as Record<
      string,
      SteamAppDetailsEnvelope
    >;
    return payload[String(appId)] ?? { success: false };
  }
}

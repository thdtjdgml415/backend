import { GameItem } from './games.types';

type SteamOwnedGame = {
  appid: number;
  name?: string;
  playtime_forever: number;
  img_icon_url?: string;
};

export function mapSteamGameToGameItem(game: SteamOwnedGame): GameItem {
  return {
    appId: game.appid,
    name: game.name ?? '',
    playtimeForever: game.playtime_forever,
    iconUrl: buildIconUrl(game.appid, game.img_icon_url),
  };
}

function buildIconUrl(appId: number, iconHash?: string): string | null {
  if (!iconHash) {
    return null;
  }

  return `https://media.steampowered.com/steamcommunity/public/images/apps/${appId}/${iconHash}.jpg`;
}

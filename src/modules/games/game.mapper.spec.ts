import { mapSteamGameToGameItem } from './game.mapper';

describe('mapSteamGameToGameItem', () => {
  it('maps steam payload to api payload', () => {
    const result = mapSteamGameToGameItem({
      appid: 730,
      name: 'Counter-Strike 2',
      playtime_forever: 1234,
      img_icon_url: 'abc123',
    });

    expect(result).toEqual({
      appId: 730,
      name: 'Counter-Strike 2',
      playtimeForever: 1234,
      iconUrl:
        'https://media.steampowered.com/steamcommunity/public/images/apps/730/abc123.jpg',
    });
  });

  it('returns null iconUrl when icon hash is missing', () => {
    const result = mapSteamGameToGameItem({
      appid: 440,
      name: 'Team Fortress 2',
      playtime_forever: 1,
    });

    expect(result.iconUrl).toBeNull();
  });
});

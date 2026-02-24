export type GameItem = {
  appId: number;
  name: string;
  playtimeForever: number;
  iconUrl: string | null;
};

export type GameListResponse = {
  steamId: string;
  count: number;
  games: GameItem[];
  cached: boolean;
  fetchedAt: string;
};

export type GameDetailResponse = {
  steamId: string;
  game: GameItem;
  storeUrl: string;
  cached: boolean;
  fetchedAt: string;
};

export enum PokerRoom {
  GGPoker = "GGPoker",
  ACR = "ACR",
  WPT = "WPT",
  PokerStars = "PokerStars",
  PartyPoker = "PartyPoker",
  CoinPoker = "CoinPoker",
  Eight88poker = "888poker",
  RedStar = "RedStar",
  PPPoker = "PPPoker",
  Suprema = "Suprema",
  SevenKPoker = "7K Poker",
  ChampionPoker = "ChampionPoker",
  KKPoker = "KKPoker",
  PokerKing = "PokerKing",
  Ignition = "Ignition",
  YaPoker = "YaPoker",
  BetOnline = "BetOnline",
  TigerGaming = "TigerGaming",
  JackPoker = "JackPoker",
}

export const POKER_ROOM_ALIASES: Record<string, PokerRoom> = {
  "gg poker": PokerRoom.GGPoker,
  "ggpoker": PokerRoom.GGPoker,
  "gg": PokerRoom.GGPoker,
  "acr poker": PokerRoom.ACR,
  "acrpoker": PokerRoom.ACR,
  "acr": PokerRoom.ACR,
  "americas cardroom": PokerRoom.ACR,
  "americascardroom": PokerRoom.ACR,
  "wpt global": PokerRoom.WPT,
  "wptglobal": PokerRoom.WPT,
  "wpt": PokerRoom.WPT,
  "poker stars": PokerRoom.PokerStars,
  "pokerstars": PokerRoom.PokerStars,
  "ps": PokerRoom.PokerStars,
  "party poker": PokerRoom.PartyPoker,
  "partypoker": PokerRoom.PartyPoker,
  "pp": PokerRoom.PartyPoker,
  "coin poker": PokerRoom.CoinPoker,
  "coinpoker": PokerRoom.CoinPoker,
  "888 poker": PokerRoom.Eight88poker,
  "888poker": PokerRoom.Eight88poker,
  "888": PokerRoom.Eight88poker,
  "red star": PokerRoom.RedStar,
  "red star poker": PokerRoom.RedStar,
  "redstar": PokerRoom.RedStar,
  "pppoker": PokerRoom.PPPoker,
  "pp poker": PokerRoom.PPPoker,
  "suprema poker": PokerRoom.Suprema,
  "suprema": PokerRoom.Suprema,
  "7k poker": PokerRoom.SevenKPoker,
  "7kpoker": PokerRoom.SevenKPoker,
  "champion poker": PokerRoom.ChampionPoker,
  "championpoker": PokerRoom.ChampionPoker,
  "kk poker": PokerRoom.KKPoker,
  "kkpoker": PokerRoom.KKPoker,
  "poker king": PokerRoom.PokerKing,
  "pokerking": PokerRoom.PokerKing,
  "ignition poker": PokerRoom.Ignition,
  "ignition": PokerRoom.Ignition,
  "ya poker": PokerRoom.YaPoker,
  "yapoker": PokerRoom.YaPoker,
  "bet online": PokerRoom.BetOnline,
  "betonline": PokerRoom.BetOnline,
  "betonline poker": PokerRoom.BetOnline,
  "tiger gaming": PokerRoom.TigerGaming,
  "tigergaming": PokerRoom.TigerGaming,
  "tiger poker": PokerRoom.TigerGaming,
  "jack poker": PokerRoom.JackPoker,
  "jackpoker": PokerRoom.JackPoker,
};

export function normalizeRoomName(name: string): PokerRoom | null {
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  return POKER_ROOM_ALIASES[normalized] ?? null;
}

export function getRoomAliases(room: PokerRoom): string[] {
  return Object.entries(POKER_ROOM_ALIASES)
    .filter(([, v]) => v === room)
    .map(([k]) => k);
}
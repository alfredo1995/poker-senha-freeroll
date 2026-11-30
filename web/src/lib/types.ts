export const POKER_ROOMS = [
  "GGPoker",
  "ACR",
  "WPT",
  "PokerStars",
  "888poker",
  "PartyPoker",
  "CoinPoker",
  "RedStar",
  "Suprema",
  "7K Poker",
  "ChampionPoker",
  "KKPoker",
  "PokerKing",
  "Ignition",
  "YaPoker",
  "BetOnline",
  "TigerGaming",
  "Natural8",
  "Unibet",
  "JackPoker",
  "1WIN Poker",
  "BC Poker",
  "QQPK",
  "Stake Poker",
  "HighStakes",
  "Ozoon Poker",
  "MPL Poker",
  "Bet365",
  "William Hill",
  "Betfair",
  "Paddy Power",
  "Sky Poker",
  "BetMGM",
  "Borgata",
  "WSOP.com",
] as const;

// PPPoker stays parseable for historical database rows, but is intentionally
// hidden from the public tournament grid.
export type PokerRoom = (typeof POKER_ROOMS)[number] | "PPPoker";
export type PasswordStatus = "available" | "pending" | "none" | "unknown";

export type FreerollTournament = {
  id: string;
  room: PokerRoom;
  name: string;
  startAt: string;
  guaranteedUsd: number | null;
  password: string | null;
  passwordStatus: PasswordStatus;
  passwordAvailableAt?: string | null;
  sourceName: string;
  sourceUrl: string;
  updatedAt: string;
};

export type TournamentRow = {
  id: string;
  room: PokerRoom;
  name: string;
  start_at: string;
  guaranteed_usd: number | null;
  password: string | null;
  password_status: PasswordStatus;
  password_available_at: string | null;
  source_name: string;
  source_url: string;
  updated_at: string;
};

export function toTournament(row: TournamentRow): FreerollTournament {
  return {
    id: row.id,
    room: row.room,
    name: row.name,
    startAt: row.start_at,
    guaranteedUsd: row.guaranteed_usd,
    password: row.password,
    passwordStatus: row.password_status,
    passwordAvailableAt: row.password_available_at,
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    updatedAt: row.updated_at,
  };
}

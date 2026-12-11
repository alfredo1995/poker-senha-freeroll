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
  "JackPoker",
] as const;

// PPPoker stays parseable for historical database rows, but is intentionally
// hidden from the public tournament grid.
export type PokerRoom = (typeof POKER_ROOMS)[number] | "PPPoker";
export type PasswordStatus = "available" | "pending" | "none" | "unknown";

export type EntryType = "password" | "ticket" | "invite" | "none";

export type FreerollTournament = {
  id: string;
  room: PokerRoom;
  name: string;
  startAt: string | null;
  scheduleDate?: string | null;
  openEntryConfirmed?: boolean | null;
  guaranteedUsd: number | null;
  buyInUsd: number | null;
  password: string | null;
  passwordStatus: PasswordStatus;
  passwordAvailableAt?: string | null;
  entryType: EntryType;
  sourceName: string;
  sourceUrl: string;
  updatedAt: string;
};

export type TournamentRow = {
  id: string;
  room: PokerRoom;
  name: string;
  start_at: string | null;
  schedule_date?: string | null;
  open_entry_confirmed?: boolean | null;
  guaranteed_usd: number | null;
  buy_in_usd: number | null;
  password: string | null;
  password_status: PasswordStatus;
  password_available_at: string | null;
  entry_type: EntryType;
  source_name: string;
  source_url: string;
  updated_at: string;
};

export function validateTournamentPassword(
  password: string | null | undefined,
): string | null {
  if (!password) return null;
  const trimmed = password.trim();
  if (
    trimmed.length < 4 ||
    trimmed.length > 20 ||
    !/^[A-Za-z0-9]+$/.test(trimmed) ||
    /^(none|no|open|nopass(?:word)?|password|senha|sem|aberto|ticket|bilhete|invite|convite|pending|unknown|tbd|soon|coming|comingsoon|will|posted|published|shared|later|available|telegram|discord)$/i.test(
      trimmed,
    )
  ) {
    return null;
  }
  return trimmed;
}

export function isScheduleDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function toTournament(row: TournamentRow): FreerollTournament {
  const password = validateTournamentPassword(row.password);
  return {
    id: row.id,
    room: row.room,
    name: row.name,
    startAt: row.start_at,
    scheduleDate: row.schedule_date ?? null,
    openEntryConfirmed: row.open_entry_confirmed ?? null,
    guaranteedUsd: row.guaranteed_usd,
    buyInUsd: row.buy_in_usd ?? null,
    password,
    passwordStatus: password ? "available" : row.password_status === "available" ? "unknown" : row.password_status,
    passwordAvailableAt: row.password_available_at,
    entryType: row.entry_type,
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    updatedAt: row.updated_at,
  };
}

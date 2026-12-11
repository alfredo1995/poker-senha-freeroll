import {
  POKER_ROOMS,
  isScheduleDate,
  type EntryType,
  type FreerollTournament,
  type PasswordStatus,
  type PokerRoom,
} from "./types";

export const TOURNAMENTS_CACHE_KEY = "freeroll:tournaments-cache";

export type CachedTournamentList = {
  tournaments: FreerollTournament[];
  updatedAt: string;
  persistenceEnabled: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getPokerRoom(value: unknown): PokerRoom | null {
  if (value === "PPPoker") return value;
  if (typeof value !== "string") return null;
  return POKER_ROOMS.find((room) => room === value) ?? null;
}

function isPasswordStatus(value: unknown): value is PasswordStatus {
  return value === "available" || value === "pending" || value === "none" || value === "unknown";
}

function isEntryType(value: unknown): value is EntryType {
  return value === "password" || value === "ticket" || value === "invite" || value === "none";
}

function validTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function normalizeTournament(value: unknown, fallbackUpdatedAt: string): FreerollTournament | null {
  if (!isRecord(value)) return null;

  const room = getPokerRoom(value.room);
  const passwordStatus = value.passwordStatus;
  const password = value.password;
  const passwordAvailableAt = value.passwordAvailableAt;
  const guaranteedUsd = value.guaranteedUsd;
  const buyInUsd = value.buyInUsd;

  const startAt = value.startAt;
  const scheduleDate = isScheduleDate(value.scheduleDate) ? value.scheduleDate : null;
  if (
    typeof value.id !== "string" ||
    !value.id ||
    !room ||
    typeof value.name !== "string" ||
    !value.name ||
    (!validTimestamp(startAt) && !(startAt === null && scheduleDate)) ||
    !isPasswordStatus(passwordStatus) ||
    (password !== null && typeof password !== "string") ||
    (passwordAvailableAt != null && !validTimestamp(passwordAvailableAt)) ||
    (guaranteedUsd != null && typeof guaranteedUsd !== "number") ||
    (buyInUsd != null && typeof buyInUsd !== "number")
  ) {
    return null;
  }

  return {
    id: value.id,
    room,
    name: value.name,
    startAt: validTimestamp(startAt) ? startAt : null,
    scheduleDate,
    openEntryConfirmed: typeof value.openEntryConfirmed === "boolean" ? value.openEntryConfirmed : null,
    guaranteedUsd: guaranteedUsd ?? null,
    buyInUsd: buyInUsd ?? null,
    password: password ?? null,
    passwordStatus,
    passwordAvailableAt: passwordAvailableAt ?? null,
    entryType: isEntryType(value.entryType)
      ? value.entryType
      : passwordStatus === "none"
        ? "none"
        : "password",
    sourceName: typeof value.sourceName === "string" ? value.sourceName : "Unknown source",
    sourceUrl: typeof value.sourceUrl === "string" ? value.sourceUrl : "",
    updatedAt: validTimestamp(value.updatedAt) ? value.updatedAt : fallbackUpdatedAt,
  };
}

export function parseTournamentList(value: unknown): FreerollTournament[] | null {
  if (!Array.isArray(value)) return null;
  const updatedAt = new Date().toISOString();
  const tournaments: FreerollTournament[] = [];

  for (const item of value) {
    const tournament = normalizeTournament(item, updatedAt);
    if (!tournament) return null;
    tournaments.push(tournament);
  }

  return tournaments;
}

export function parseTournamentCache(serialized: string | null): CachedTournamentList | null {
  if (!serialized) return null;

  try {
    const parsed: unknown = JSON.parse(serialized);
    if (!isRecord(parsed) || !Array.isArray(parsed.tournaments) || parsed.tournaments.length === 0) {
      return null;
    }

    const updatedAt = validTimestamp(parsed.updatedAt)
      ? parsed.updatedAt
      : typeof parsed.fetchedAt === "number" && Number.isFinite(parsed.fetchedAt)
        ? new Date(parsed.fetchedAt).toISOString()
        : null;
    if (!updatedAt) return null;

    const tournaments: FreerollTournament[] = [];
    for (const item of parsed.tournaments) {
      const tournament = normalizeTournament(item, updatedAt);
      if (!tournament) return null;
      tournaments.push(tournament);
    }

    return {
      tournaments,
      updatedAt,
      persistenceEnabled: parsed.persistenceEnabled !== false,
    };
  } catch {
    return null;
  }
}

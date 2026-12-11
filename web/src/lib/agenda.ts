import {
  brazilDay,
  getTournamentStatus,
  isNoPasswordRequired,
  isRegionRestricted,
  isTournamentActiveOrUpcoming,
} from "./tournament-status";
import { POKER_ROOMS, validateTournamentPassword, type FreerollTournament } from "./types";

export const DATE_FILTERS = ["all", "today", "late_registration", "upcoming"] as const;
export const ENTRY_FILTERS = ["available", "open", "waiting"] as const;
export type DateFilter = (typeof DATE_FILTERS)[number];
export type EntryFilter = (typeof ENTRY_FILTERS)[number];
export type AgendaCounts = Record<DateFilter | EntryFilter, number>;

export function isPublicTournament(tournament: FreerollTournament, now: Date): boolean {
  return POKER_ROOMS.some((room) => room === tournament.room)
    && !isRegionRestricted(tournament)
    && !(tournament.room === "PartyPoker" && tournament.entryType === "ticket")
    && !(tournament.buyInUsd !== null && tournament.buyInUsd > 0)
    && (tournament.startAt
      ? isTournamentActiveOrUpcoming(tournament.startAt, now)
      : Boolean(tournament.scheduleDate && tournament.scheduleDate >= brazilDay(now)));
}

export function tournamentDay(tournament: FreerollTournament): string {
  return tournament.startAt ? brazilDay(new Date(tournament.startAt)) : tournament.scheduleDate ?? "";
}

export function sortAgenda<T extends FreerollTournament>(tournaments: readonly T[]): T[] {
  return [...tournaments].sort((a, b) => {
    if (a.startAt && b.startAt) return Date.parse(a.startAt) - Date.parse(b.startAt);
    if (a.startAt) return -1;
    if (b.startAt) return 1;
    return (a.scheduleDate ?? "").localeCompare(b.scheduleDate ?? "");
  });
}

export function selectAgenda<T extends FreerollTournament>(
  tournaments: readonly T[],
  now: Date,
  dateFilter: DateFilter,
  entryFilter: EntryFilter | null,
): { visible: T[]; counts: AgendaCounts } {
  const counts: AgendaCounts = { all: 0, today: 0, late_registration: 0, upcoming: 0, available: 0, open: 0, waiting: 0 };
  const today = brazilDay(now);
  const visible: T[] = [];

  for (const tournament of tournaments) {
    if (!isPublicTournament(tournament, now)) continue;
    const day = tournamentDay(tournament);
    const status = getTournamentStatus(tournament.startAt, now);
    const dates = {
      all: true,
      today: day === today,
      late_registration: status.status === "late_registration",
      upcoming: tournament.startAt ? Date.parse(tournament.startAt) > now.getTime() : day > today,
    };
    const entry = validateTournamentPassword(tournament.password) ? "available"
      : isNoPasswordRequired(tournament) ? "open"
      : tournament.entryType === "password" ? "waiting" : null;
    const matchesEntry = !entryFilter || entry === entryFilter;

    let visibleForThis: T[] = [];
    if (dateFilter === "all") {
      if (matchesEntry) visibleForThis = [tournament];
    } else if (dates[dateFilter] && matchesEntry) {
      visibleForThis = [tournament];
    }

    if (visibleForThis.length > 0) {
      visible.push(tournament);
      counts.all++;

      for (const date of DATE_FILTERS) {
        if (date !== "all" && dates[date]) counts[date]++;
      }

      if (entry) counts[entry]++;
    }
  }

  return { visible: sortAgenda(visible), counts };
}

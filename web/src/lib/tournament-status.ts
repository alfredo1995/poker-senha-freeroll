import type { FreerollTournament, EntryType } from "./types";

export const LATE_REG_WINDOW_MINUTES = 60;
export const LATE_REG_WINDOW_MS = LATE_REG_WINDOW_MINUTES * 60_000;
export const STARTING_SOON_WINDOW_MS = 30 * 60_000;

export type TournamentStatus =
  | "late_registration"
  | "starting_soon"
  | "ended"
  | "upcoming";

export type TournamentStatusInfo = {
  status: TournamentStatus;
  label: string;
  detail?: string;
  remainingMinutes?: number;
};

export type PasswordAvailabilityInfo = {
  primary: string;
  detail: string;
};

export function isFreebuy(tournament: Pick<FreerollTournament, "name">): boolean {
  return /\bfree[\s-]*buy\b/i.test(tournament.name);
}

export function isNoPasswordRequired(
  tournament: {
    room?: string | null;
    name?: string | null;
    buyInUsd?: number | null;
    password?: string | null;
    entryType?: EntryType | null;
    openEntryConfirmed?: boolean | null;
  },
): boolean {
  if (tournament.password || tournament.entryType === "ticket" || tournament.entryType === "invite") return false;
  if (tournament.openEntryConfirmed) return true;
  // partypoker: free and €0.01 buy-in tournaments are open freerolls (no password).
  // Paid PartyPoker tournaments (buy-in above €0.01) still require a password.
  const room = tournament.room?.toLowerCase();
  if (room === "partypoker") {
    const buyIn = tournament.buyInUsd ?? null;
    if (buyIn === null || buyIn === 0 || buyIn === 0.01) return true;
    return false;
  }
  // CoinPoker Level Up freerolls are always open — no password is required.
  if (room === "coinpoker") return /\blevel\s+up\b/i.test(tournament.name ?? "");
  // GGPoker "Super Segundas": freeroll aberto, sem senha.
  if (room === "ggpoker" && /super\s*segundas/i.test(tournament.name ?? "")) return true;
  return false;
}

export function hasPasswordOrOpenEntry(
  tournament: Pick<FreerollTournament, "room" | "name" | "buyInUsd" | "password">,
): boolean {
  return Boolean(tournament.password?.trim()) || isNoPasswordRequired(tournament);
}

/**
 * Region-locked freerolls that are irrelevant for the Brazilian audience
 * (e.g. GGPoker "Japan school" freerolls, Japanese-only). Hidden from the
 * public grid and never pushed to Telegram.
 */
export function isRegionRestricted(
  tournament: { room?: string | null; name?: string | null },
): boolean {
  const room = (tournament.room ?? "").toLowerCase();
  const name = (tournament.name ?? "").toLowerCase();
  if (room === "ggpoker" && name.includes("japan school")) return true;
  return false;
}

export function hasPasswordBeforeStart(
  tournament: Pick<FreerollTournament, "startAt" | "password" | "passwordStatus" | "passwordAvailableAt"> & {
    room?: string | null;
    name?: string | null;
  },
) {
  if (isNoPasswordRequired(tournament)) return true;
  if (tournament.passwordStatus === "available") return Boolean(tournament.password?.trim());
  if (tournament.passwordStatus === "none" || tournament.passwordStatus === "unknown") return true;
  if (tournament.passwordStatus !== "pending" || !tournament.passwordAvailableAt || !tournament.startAt) return false;
  const availableAt = Date.parse(tournament.passwordAvailableAt);
  const startsAt = Date.parse(tournament.startAt);
  return Number.isFinite(availableAt) && Number.isFinite(startsAt) && availableAt < startsAt;
}

const brTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const brDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
});

const brDayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function formatBrTime(date: Date): string {
  return brTimeFormatter.format(date);
}

function formatBrDate(date: Date): string {
  return brDateFormatter.format(date);
}

export function brazilDay(date: Date): string {
  return brDayKeyFormatter.format(date);
}

function isSameBrazilDay(a: Date, b: Date): boolean {
  return brazilDay(a) === brazilDay(b);
}

export function isTournamentActiveOrUpcoming(
  startAt: string | Date,
  now = new Date(),
): boolean {
  const startMs = startAt instanceof Date ? startAt.getTime() : Date.parse(startAt);
  if (!Number.isFinite(startMs)) return false;
  return startMs > now.getTime() - LATE_REG_WINDOW_MS;
}

export function getTournamentStatus(
  startAt: string | Date | null,
  now = new Date(),
): TournamentStatusInfo {
  if (!startAt) return { status: "upcoming", label: "Horário a confirmar" };
  const startMs = startAt instanceof Date ? startAt.getTime() : Date.parse(startAt);
  const nowMs = now.getTime();
  const diffMs = startMs - nowMs;

  if (diffMs <= 0 && diffMs > -LATE_REG_WINDOW_MS) {
    const elapsedMinutes = Math.floor(Math.abs(diffMs) / 60_000);
    const remainingMinutes = Math.max(1, LATE_REG_WINDOW_MINUTES - elapsedMinutes);
    return {
      status: "late_registration",
      label: "Possível registro tardio",
      detail: `~${remainingMinutes} min restantes`,
      remainingMinutes,
    };
  }

  if (!Number.isFinite(diffMs) || diffMs <= -LATE_REG_WINDOW_MS) {
    return { status: "ended", label: "Fora da janela da agenda" };
  }

  if (diffMs > 0 && diffMs <= STARTING_SOON_WINDOW_MS) {
    const startsInMinutes = Math.ceil(diffMs / 60_000);
    return {
      status: "starting_soon",
      label: startsInMinutes <= 1 ? "Começa agora" : `Começa em ${startsInMinutes} min`,
    };
  }

  return {
    status: "upcoming",
    label: "Agendado",
  };
}

export function getPasswordAvailabilityInfo(
  tournament: Pick<
    FreerollTournament,
    "startAt" | "passwordStatus" | "passwordAvailableAt" | "entryType"
  > & { password?: string | null; room?: string | null; name?: string | null },
  now = new Date(),
): PasswordAvailabilityInfo {
  const startMs = tournament.startAt ? Date.parse(tournament.startAt) : NaN;
  const nowMs = now.getTime();
  const hasPassword = Boolean(tournament.password?.trim());

  // A real password always wins: the card renders it with a Copy button.
  if (hasPassword) {
    return { primary: "Senha dispon\u00edvel", detail: "" };
  }

  // Ticket/Invite tournaments: show "Entrada via Bilhete/Convite"
  if (tournament.entryType === "ticket" || tournament.entryType === "invite") {
    const label = tournament.entryType === "ticket" ? "Bilhete" : "Convite";
    return { primary: `Entrada via ${label}`, detail: "" };
  }

  // Open freerolls (CoinPoker, JackPoker, partypoker free) never require a password.
  if (isNoPasswordRequired(tournament)) {
    return { primary: "Freeroll aberto", detail: "" };
  }

  if (startMs <= nowMs) {
    return {
      primary: "Senha não divulgada",
      detail: "O torneio já começou",
    };
  }

  // Explicit release time provided by the source.
  if (tournament.passwordAvailableAt) {
    const availableAt = new Date(tournament.passwordAvailableAt);
    if (availableAt.getTime() > nowMs) {
      const datePrefix = isSameBrazilDay(availableAt, now)
        ? ""
        : `${formatBrDate(availableAt)} `;
      return {
        primary: `Senha prevista para ${datePrefix}às ${formatBrTime(availableAt)} BRT`,
        detail: "Horário informado pela fonte",
      };
    }
  }

  return { primary: "Aguardando divulgação", detail: "" };
}

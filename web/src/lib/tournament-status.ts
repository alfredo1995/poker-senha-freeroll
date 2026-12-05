import type { FreerollTournament, EntryType } from "./types";

export const LATE_REG_WINDOW_MINUTES = 60;
export const LATE_REG_WINDOW_MS = LATE_REG_WINDOW_MINUTES * 60_000;
export const STARTING_SOON_WINDOW_MS = 30 * 60_000;

export type TournamentStatus =
  | "late_registration"
  | "starting_soon"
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

export function isNoPasswordRequired(
  tournament: { room?: string | null; name?: string | null; buyInUsd?: number | null },
): boolean {
  const room = (tournament.room ?? "").toLowerCase();
  // CoinPoker freerolls (incl. "Level Up") are open — no password is required.
  if (room === "coinpoker") return true;
  // JackPoker freerolls are open (no password).
  if (room === "jackpoker") return true;
  // partypoker: free and €0.01 buy-in tournaments are open freerolls (no password).
  // Paid PartyPoker tournaments (buy-in above €0.01) still require a password.
  if (room === "partypoker") {
    const buyIn = tournament.buyInUsd ?? null;
    if (buyIn === null || buyIn === 0 || buyIn === 0.01) return true;
    return false;
  }
  // GGPoker "Super Segundas": freeroll com recompra/add-on, marcado como
  // "Freeroll aberto" (sem senha) mesmo tendo buy-in de recompra.
  if (room === "ggpoker" && /super\s*segundas/i.test(tournament.name ?? "")) return true;
  return false;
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
  if (tournament.passwordStatus !== "pending" || !tournament.passwordAvailableAt) return false;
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

function isSameBrazilDay(a: Date, b: Date): boolean {
  return brDayKeyFormatter.format(a) === brDayKeyFormatter.format(b);
}

export function isTournamentActiveOrUpcoming(
  startAt: string | Date,
  now = new Date(),
): boolean {
  const startMs = startAt instanceof Date ? startAt.getTime() : Date.parse(startAt);
  if (!Number.isFinite(startMs)) return false;
  return startMs >= now.getTime() - LATE_REG_WINDOW_MS;
}

export function getTournamentStatus(
  startAt: string | Date,
  now = new Date(),
): TournamentStatusInfo {
  const startMs = startAt instanceof Date ? startAt.getTime() : Date.parse(startAt);
  const nowMs = now.getTime();
  const diffMs = startMs - nowMs;

  if (diffMs <= 0 && diffMs >= -LATE_REG_WINDOW_MS) {
    const elapsedMinutes = Math.floor(Math.abs(diffMs) / 60_000);
    const remainingMinutes = Math.max(1, LATE_REG_WINDOW_MINUTES - elapsedMinutes);
    return {
      status: "late_registration",
      label: "Registro tardio",
      detail: `~${remainingMinutes} min restantes`,
      remainingMinutes,
    };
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
  const startMs = Date.parse(tournament.startAt);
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

  // Effective release time: explicit from the source, else 30 min before start.
  const releaseAt = tournament.passwordAvailableAt
    ? new Date(tournament.passwordAvailableAt)
    : Number.isFinite(startMs)
      ? new Date(startMs - 30 * 60_000)
      : null;
  const releaseMs = releaseAt ? releaseAt.getTime() : NaN;
  const started = Number.isFinite(startMs) && nowMs >= startMs;
  const lateReg = started && nowMs <= startMs + LATE_REG_WINDOW_MS;

  // Release time already passed: never surface a stale past time.
  if (Number.isFinite(releaseMs) && releaseMs <= nowMs) {
    if (lateReg) {
      return {
        primary: "Senha n\u00e3o divulgada",
        detail: "Registro tardio aberto \u2014 sem senha at\u00e9 o momento",
      };
    }
    if (started) {
      return {
        primary: "Senha n\u00e3o divulgada",
        detail: "Torneio iniciado \u2014 sem senha dispon\u00edvel",
      };
    }
    return {
      primary: "Aguardando divulga\u00e7\u00e3o",
      detail: "A senha ainda n\u00e3o foi publicada",
    };
  }

  // Open freeroll / no password published yet: show when it will be released.
  if (tournament.passwordStatus === "none") {
    const releaseAt = tournament.passwordAvailableAt
      ? new Date(tournament.passwordAvailableAt)
      : Number.isFinite(startMs)
        ? new Date(startMs - 30 * 60_000)
        : null;
    if (releaseAt && Number.isFinite(releaseAt.getTime())) {
      return {
        primary: `Senha dispon\u00edvel \u00e0s ${formatBrTime(releaseAt)} BRT`,
        detail: "",
      };
    }
    return { primary: "Aguardando senha", detail: "Ser\u00e1 divulgada em breve" };
  }

  // Explicit release time provided by the source.
  if (tournament.passwordAvailableAt) {
    const availableAt = new Date(tournament.passwordAvailableAt);
    if (Number.isFinite(availableAt.getTime())) {
      const datePrefix = isSameBrazilDay(availableAt, now)
        ? ""
        : `${formatBrDate(availableAt)} `;
      if (availableAt.getTime() > nowMs) {
        return {
          primary: `Senha: estar\u00e1 dispon\u00edvel ${datePrefix}\u00e0s ${formatBrTime(availableAt)}`,
          detail: "Hor\u00e1rio informado pela fonte (BRT)",
        };
      }
      return {
        primary: `Senha: previs\u00e3o de libera\u00e7\u00e3o ${datePrefix}\u00e0s ${formatBrTime(availableAt)} BRT`,
        detail: "Aguardando atualiza\u00e7\u00e3o da fonte",
      };
    }
  }

  if (!Number.isFinite(startMs)) {
    return { primary: "Aguardando senha", detail: "Ser\u00e1 divulgada em breve" };
  }

  const diffMs = startMs - nowMs;

  // Late registration: already started, still within the 60-minute window.
  if (diffMs <= 0 && diffMs >= -LATE_REG_WINDOW_MS) {
    return {
      primary: "Aguardando divulga\u00e7\u00e3o",
      detail: `Registro tardio aberto at\u00e9 ~${formatBrTime(new Date(startMs + LATE_REG_WINDOW_MS))} BRT`,
    };
  }

  // Within the final 60 minutes before start.
  if (diffMs > 0 && diffMs <= LATE_REG_WINDOW_MS) {
    return {
      primary: `Dispon\u00edvel em breve (at\u00e9 ${formatBrTime(new Date(startMs))} BRT)`,
      detail: "",
    };
  }

  // Ahead of start: estimate a 30\u201360 minute pre-start release window.
  const from = new Date(startMs - LATE_REG_WINDOW_MS);
  const to = new Date(startMs - 30 * 60_000);
  return {
    primary: `Prevista \u00e0s ${formatBrTime(from)}\u2013${formatBrTime(to)} BRT`,
    detail: "",
  };
}

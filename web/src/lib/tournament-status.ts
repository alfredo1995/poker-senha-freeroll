import type { FreerollTournament } from "./types";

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
    "startAt" | "passwordStatus" | "passwordAvailableAt"
  >,
  now = new Date(),
): PasswordAvailabilityInfo {
  if (tournament.passwordStatus === "none") {
    return {
      primary: "Sem senha",
      detail: "Entrada livre no torneio",
    };
  }

  const start = new Date(tournament.startAt);
  const startMs = start.getTime();
  const nowMs = now.getTime();

  if (tournament.passwordAvailableAt) {
    const avail = new Date(tournament.passwordAvailableAt);
    if (Number.isFinite(avail.getTime())) {
      if (avail.getTime() > nowMs) {
        const when = isSameBrazilDay(avail, now)
          ? `hoje às ${formatBrTime(avail)} BRT`
          : `${formatBrDate(avail)} às ${formatBrTime(avail)} BRT`;
        return {
          primary: `Disponível ${when}`,
          detail: "Divulgação programada pela fonte",
        };
      }
      return {
        primary: "Liberação prevista para agora",
        detail: "Clique em Atualizar para verificar",
      };
    }
  }

  const releaseWindowStart = new Date(startMs - 60 * 60_000);
  const releaseTypical = new Date(startMs - 30 * 60_000);

  if (nowMs < releaseWindowStart.getTime()) {
    if (isSameBrazilDay(releaseWindowStart, now)) {
      return {
        primary: `Prevista às ${formatBrTime(releaseWindowStart)}–${formatBrTime(releaseTypical)} BRT`,
        detail: "Liberada de 30 a 60 min antes do início",
      };
    }
    return {
      primary: `Prevista em ${formatBrDate(releaseWindowStart)} às ${formatBrTime(releaseWindowStart)} BRT`,
      detail: "Liberada de 30 a 60 min antes do início",
    };
  }

  if (nowMs < startMs) {
    return {
      primary: `Disponível em breve (até ${formatBrTime(start)} BRT)`,
      detail: "Janela de liberação aberta antes do início",
    };
  }

  const lateRegEnd = new Date(startMs + LATE_REG_WINDOW_MS);
  return {
    primary: "Aguardando divulgação",
    detail: `Registro tardio aberto até ~${formatBrTime(lateRegEnd)} BRT`,
  };
}

import type { FreerollTournament } from "./types";
import { hasPasswordBeforeStart } from "./tournament-status";

const formatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});

function clock(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function passwordDescription(tournament: FreerollTournament) {
  if (tournament.passwordStatus === "available") return `Senha: ${tournament.password}`;
  if (tournament.passwordStatus === "none") return "Sem senha";
  if (tournament.passwordAvailableAt) {
    return `Senha liberada às ${clock(tournament.passwordAvailableAt)}`;
  }
  return "Aguardando senha";
}

export function shouldNotifyTournament(tournament: FreerollTournament) {
  return hasPasswordBeforeStart(tournament);
}

export function buildDailyTournamentDigest(tournaments: FreerollTournament[]) {
  return tournaments
    .filter(shouldNotifyTournament)
    .map((tournament) => {
      const passwordLine = tournament.passwordStatus === "available"
        ? `\u{1F511} Senha: ${tournament.password}`
        : `\u{1F511} Senha liberada \u00e0s ${clock(tournament.passwordAvailableAt!)} (Bras\u00edlia)`;
      const prizeLine = tournament.guaranteedUsd === null
        ? undefined
        : `\u{1F4B0} Pr\u00eamio: US$ ${tournament.guaranteedUsd.toLocaleString("pt-BR")}`;
      const text = [
        `\u2660\uFE0F ${tournament.room} | ${tournament.name.replace(/\s+/g, " ").trim()}`,
        `\u{1F552} In\u00edcio: ${clock(tournament.startAt)} (Bras\u00edlia)`,
        prizeLine,
        passwordLine,
      ].filter((line): line is string => Boolean(line)).join("\n");
      return { text, tournamentIds: [tournament.id] };
    });
}

export async function sendTelegramMessage(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    throw new Error("Configure TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID nas variáveis de ambiente.");
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json()) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number };
  };
  if (!response.ok || !body.ok || !body.result?.message_id) {
    throw new Error(`Telegram recusou a mensagem: ${body.description ?? `HTTP ${response.status}`}`);
  }
  return body.result.message_id;
}

export async function sendTournamentAlert(
  tournament: FreerollTournament,
  leadMinutes: number,
) {
  const localStart = formatter.format(new Date(tournament.startAt));
  const text = [
    `♠ Freeroll começa em aproximadamente ${leadMinutes} minutos`,
    `${tournament.room} — ${tournament.name}`,
    `Horário de Brasília: ${localStart}`,
    tournament.guaranteedUsd === null
      ? undefined
      : `Premiação: US$ ${tournament.guaranteedUsd.toLocaleString("pt-BR")}`,
    passwordDescription(tournament),
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");

  return sendTelegramMessage(text);
}

export async function sendPasswordReleaseAlert(tournament: FreerollTournament) {
  const localStart = formatter.format(new Date(tournament.startAt));
  const passwordTime = clock(tournament.passwordAvailableAt!);
  const text = [
    `🔓 Senha liberada!`,
    `${tournament.room} — ${tournament.name}`,
    `Início: ${localStart} (Brasília)`,
    tournament.guaranteedUsd === null
      ? undefined
      : `Premiação: US$ ${tournament.guaranteedUsd.toLocaleString("pt-BR")}`,
    `Senha: ${tournament.password ?? "sem senha"}`,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");

  return sendTelegramMessage(text);
}

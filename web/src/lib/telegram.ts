import type { FreerollTournament } from "./types";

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

function tournamentLine(tournament: FreerollTournament) {
  const prize = tournament.guaranteedUsd === null
    ? ""
    : ` | US$ ${tournament.guaranteedUsd.toLocaleString("pt-BR")}`;
  return `${clock(tournament.startAt)} | ${tournament.room} | ${tournament.name}${prize}\n${passwordDescription(tournament)}\n${tournament.sourceUrl}`;
}

export function buildDailyTournamentDigest(tournaments: FreerollTournament[]) {
  const date = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "full",
  }).format(new Date());
  const chunks: { text: string; tournamentIds: string[] }[] = [];
  let text = `♠ Freerolls de hoje — ${date}\n`;
  let tournamentIds: string[] = [];

  for (const tournament of tournaments) {
    const line = tournamentLine(tournament);
    if (text.length + line.length + 2 > 3500 && tournamentIds.length > 0) {
      chunks.push({ text, tournamentIds });
      text = `♠ Freerolls de hoje — continuação\n`;
      tournamentIds = [];
    }
    text += `\n${line}\n`;
    tournamentIds.push(tournament.id);
  }

  if (tournamentIds.length > 0) chunks.push({ text, tournamentIds });
  return chunks;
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
    `Fonte: ${tournament.sourceName}`,
    tournament.sourceUrl,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");

  return sendTelegramMessage(text);
}

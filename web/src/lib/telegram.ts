import type { FreerollTournament } from "./types";

export async function sendTournamentAlert(
  tournament: FreerollTournament,
  leadMinutes: number,
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    throw new Error(
      "Configure TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID nas variáveis de ambiente.",
    );
  }

  const localStart = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(tournament.startAt));
  const passwordLine =
    tournament.passwordStatus === "available"
      ? `Senha: ${tournament.password}`
      : tournament.passwordStatus === "none"
        ? "Senha: torneio sem senha"
        : "Senha: ainda não publicada";
  const text = [
    `♠ Freeroll começa em aproximadamente ${leadMinutes} minutos`,
    `${tournament.room} — ${tournament.name}`,
    `Horário de Brasília: ${localStart}`,
    tournament.guaranteedUsd === null
      ? undefined
      : `Premiação: US$ ${tournament.guaranteedUsd.toLocaleString("pt-BR")}`,
    passwordLine,
    `Fonte: ${tournament.sourceName}`,
    tournament.sourceUrl,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");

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
    throw new Error(
      `Telegram recusou a mensagem: ${body.description ?? `HTTP ${response.status}`}`,
    );
  }
  return body.result.message_id;
}

import type { FreerollTournament } from "./types";
import { hasPasswordBeforeStart, isNoPasswordRequired, isRegionRestricted } from "./tournament-status";

const TZ = "America/Sao_Paulo";
const TZ_LABEL = "BRT";
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://senha-freeroll-poker.vercel.app";
// Deep link that auto-opens the PIX donation generator on the site.
const DONATION_URL = `${SITE_URL}/#apoiar`;

// Only .webp banners can be sent by Telegram (sendPhoto). SVG rooms are skipped.
const ROOM_BANNERS: Record<string, string> = {
  GGPoker: "ggpoker.webp",
  ACR: "acr.webp",
  WPT: "wpt.webp",
  PokerStars: "pokerstars.webp",
  "888poker": "888poker.webp",
  PartyPoker: "partypoker.webp",
};

const timeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const dayKeyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function time(value: string | Date) {
  return timeFmt.format(value instanceof Date ? value : new Date(value));
}

function date(value: string | Date) {
  const key = dayKeyFmt.format(value instanceof Date ? value : new Date(value));
  const [year, month, day] = key.split("-");
  return `${day}.${month}.${year}`;
}

function roomHashtag(room: string) {
  return `#${room.replace(/\s+/g, "")}`;
}

function prizeLine(tournament: FreerollTournament) {
  if (tournament.guaranteedUsd === null) return "Freeroll";
  return `$${tournament.guaranteedUsd.toLocaleString("pt-BR")}`;
}

function passwordLine(tournament: FreerollTournament) {
  if (tournament.passwordStatus === "available" && tournament.password) {
    return `Password: ${tournament.password}`;
  }
  if (isNoPasswordRequired(tournament)) return "Password: sem senha (freeroll aberto)";
  if (tournament.passwordStatus === "none") return "Password: sem senha";
  if (tournament.passwordAvailableAt) {
    return `Password: liberada às ${time(tournament.passwordAvailableAt)} ${TZ_LABEL}`;
  }
  return "Password: aguardando";
}

export function buildAlertText(tournament: FreerollTournament) {
  const start = new Date(tournament.startAt);
  const name = tournament.name.replace(/\s+/g, " ").trim();
  return [
    `${time(start)} ${TZ_LABEL}`,
    date(start),
    prizeLine(tournament),
    roomHashtag(tournament.room),
    name,
    passwordLine(tournament),
    SITE_URL,
    `💚 Apoie o projeto via PIX: ${DONATION_URL}`,
  ].join("\n");
}

export function shouldNotifyTournament(tournament: FreerollTournament) {
  if (isRegionRestricted(tournament)) return false;
  return hasPasswordBeforeStart(tournament);
}

export function buildDailyTournamentDigest(tournaments: FreerollTournament[]) {
  return tournaments
    .filter(shouldNotifyTournament)
    .map((tournament) => ({
      text: buildAlertText(tournament),
      tournamentIds: [tournament.id],
    }));
}

export async function sendTelegramMessage(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    throw new Error("Configure TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID nas variáveis de ambiente.");
  }
  return sendTelegramMessageTo(chatId, text);
}

export async function sendTelegramMessageTo(chatId: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error("Configure TELEGRAM_BOT_TOKEN nas variáveis de ambiente.");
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

async function sendTelegramPhoto(photo: string, caption: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    throw new Error("Configure TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID nas variáveis de ambiente.");
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, photo, caption }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json()) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number };
  };
  if (!response.ok || !body.ok || !body.result?.message_id) {
    throw new Error(`Telegram recusou a foto: ${body.description ?? `HTTP ${response.status}`}`);
  }
  return body.result.message_id;
}

async function sendAlert(tournament: FreerollTournament, text: string) {
  const banner = ROOM_BANNERS[tournament.room];
  if (banner) {
    try {
      return await sendTelegramPhoto(`${SITE_URL}/rooms/banners/${banner}`, text);
    } catch (error) {
      console.error("Falha ao enviar banner, enviando só texto:", error);
    }
  }
  return sendTelegramMessage(text);
}

export async function sendTournamentAlert(
  tournament: FreerollTournament,
  _leadMinutes: number,
) {
  return sendAlert(tournament, buildAlertText(tournament));
}

export async function sendPasswordReleaseAlert(tournament: FreerollTournament) {
  return sendAlert(tournament, buildAlertText(tournament));
}

export function buildDonationRequestText() {
  return [
    "💚 Ajude a manter o SENHA FREEROLL POKER no ar!",
    "O projeto é gratuito e independente. Sua doação via PIX paga a hospedagem e mantém os alertas funcionando 24/7.",
    `👉 Gerar PIX: ${DONATION_URL}`,
  ].join("\n");
}

export async function sendDonationRequest() {
  return sendTelegramMessage(buildDonationRequestText());
}
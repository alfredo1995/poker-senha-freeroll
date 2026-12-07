import type { FreerollTournament } from "./types";
import { hasPasswordBeforeStart, isNoPasswordRequired, isRegionRestricted } from "./tournament-status";
import { SITE_URL } from "./site";

const TZ = "America/Sao_Paulo";
const TZ_LABEL = "BRT";
// Deep link that auto-opens the PIX donation generator on the site.
const DONATION_URL = `${SITE_URL}/#apoiar`;

// Room banners (must be .webp/.jpg/.png for Telegram sendPhoto)
const ROOM_BANNERS: Record<string, string> = {
  GGPoker: "ggpoker.webp",
  ACR: "acr.webp",
  WPT: "wpt.webp",
  PokerStars: "pokerstars.webp",
  "888poker": "888poker.webp",
  PartyPoker: "partypoker.webp",
  CoinPoker: "coinpoker.webp",
  RedStar: "redstar.webp",
  Suprema: "suprema.webp",
  "7K Poker": "7kpoker.webp",
  ChampionPoker: "championpoker.webp",
  KKPoker: "kkpoker.webp",
  PokerKing: "pokerking.webp",
  Ignition: "ignition.webp",
  YaPoker: "yapoker.webp",
  BetOnline: "betonline.webp",
  JackPoker: "jackpoker.webp",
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

function prizeLine(tournament: FreerollTournament) {
  if (tournament.guaranteedUsd === null) return "Freeroll";
  return `$${tournament.guaranteedUsd.toLocaleString("pt-BR")}`;
}

/**
 * Build a clean, icon-based caption for Telegram sendPhoto.
 * Uses HTML parse_mode for inline code blocks (<code>).
 * Keeps under 1024 characters.
 */
function buildTelegramCaption(tournament: FreerollTournament): string {
  const start = new Date(tournament.startAt);
  const name = tournament.name.replace(/\s+/g, " ").trim();
  const prize = prizeLine(tournament);

  // Password handling with inline code block for easy copy
  let passwordLine: string;
  if (tournament.passwordStatus === "available" && tournament.password) {
    passwordLine = `<b>🔑 Senha:</b> <code>${tournament.password.trim()}</code>`;
  } else if (isNoPasswordRequired(tournament)) {
    passwordLine = "<b>🔑 Senha:</b> <i>Freeroll aberto</i>";
  } else if (tournament.passwordStatus === "none") {
    passwordLine = "<b>🔑 Senha:</b> <i>Sem senha</i>";
  } else if (tournament.passwordAvailableAt) {
    passwordLine = `<b>🔑 Senha:</b> <i>Liberada às ${time(tournament.passwordAvailableAt)} ${TZ_LABEL}</i>`;
  } else {
    passwordLine = "<b>🔑 Senha:</b> <i>Aguardando</i>";
  }

  // Build caption with icons
  const lines = [
    `<b>🏷 ${tournament.room}</b> | ${time(start)} ${TZ_LABEL}`,
    `<b>📅</b> ${date(start)}`,
    `<b>🏆</b> ${name}`,
    `<b>💰 Premiação:</b> ${prize}`,
    passwordLine,
    "", // separator
    `<b>🌐</b> <a href="${tournament.sourceUrl || SITE_URL}">Ver no site</a> | <b>💚</b> <a href="${DONATION_URL}">Apoie via PIX</a>`,
  ];

  const caption = lines.join("\n");

  // Telegram caption limit is 1024 chars; truncate if needed (keep footer)
  if (caption.length <= 1024) return caption;

  // Truncate tournament name if too long
  const footer = "\n\n<b>🌐</b> <a href=\"${SITE_URL}\">Ver no site</a> | <b>💚</b> <a href=\"${DONATION_URL}\">Apoie via PIX</a>";
  const maxNameLen = 1024 - (caption.length - name.length) - footer.length;
  if (maxNameLen > 20) {
    const shortName = name.slice(0, maxNameLen) + "…";
    const shortLines = [
      `<b>🏷 ${tournament.room}</b> | ${time(start)} ${TZ_LABEL}`,
      `<b>📅</b> ${date(start)}`,
      `<b>🏆</b> ${shortName}`,
      `<b>💰 Premiação:</b> ${prize}`,
      passwordLine,
      "",
      `<b>🌐</b> <a href="${tournament.sourceUrl || SITE_URL}">Ver no site</a> | <b>💚</b> <a href="${DONATION_URL}">Apoie via PIX</a>`,
    ];
    return shortLines.join("\n");
  }

  // Fallback: minimal caption
  return [
    `<b>${tournament.room}</b> | ${time(start)} ${TZ_LABEL}`,
    name,
    prize,
    passwordLine,
    `<a href="${DONATION_URL}">💚 PIX</a>`,
  ].join("\n");
}

/**
 * Legacy plain-text alert (used as fallback when sendPhoto fails).
 */
export function buildAlertText(tournament: FreerollTournament) {
  const start = new Date(tournament.startAt);
  const name = tournament.name.replace(/\s+/g, " ").trim();
  return [
    `${time(start)} ${TZ_LABEL}`,
    date(start),
    prizeLine(tournament),
    name,
    passwordLineLegacy(tournament),
    SITE_URL,
    `💚 Apoie o projeto via PIX: ${DONATION_URL}`,
  ].join("\n");
}

function passwordLineLegacy(tournament: FreerollTournament) {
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
    const missing: string[] = [];
    if (!token) missing.push("TELEGRAM_BOT_TOKEN");
    if (!chatId) missing.push("TELEGRAM_CHAT_ID");
    throw new Error(`Variáveis de ambiente ausentes: ${missing.join(", ")}. Configure na Vercel (Produção).`);
  }
  return sendTelegramMessageTo(chatId, text);
}

export async function sendTelegramMessageTo(chatId: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN ausente nas variáveis de ambiente.");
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
    error_code?: number;
  };
  if (!response.ok || !body.ok || !body.result?.message_id) {
    throw new Error(
      `Telegram recusou a mensagem (HTTP ${response.status}, error_code ${body.error_code ?? "n/a"}): ${body.description ?? "sem descrição"}`,
    );
  }
  return body.result.message_id;
}

async function sendTelegramPhoto(photo: string, caption: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    const missing: string[] = [];
    if (!token) missing.push("TELEGRAM_BOT_TOKEN");
    if (!chatId) missing.push("TELEGRAM_CHAT_ID");
    throw new Error(`Variáveis de ambiente ausentes: ${missing.join(", ")}. Configure na Vercel (Produção).`);
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      photo,
      caption,
      parse_mode: "HTML",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json()) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number };
    error_code?: number;
  };
  if (!response.ok || !body.ok || !body.result?.message_id) {
    throw new Error(
      `Telegram recusou a foto (HTTP ${response.status}, error_code ${body.error_code ?? "n/a"}): ${body.description ?? "sem descrição"}`,
    );
  }
  return body.result.message_id;
}

async function sendAlert(tournament: FreerollTournament, _legacyText: string) {
  const banner = ROOM_BANNERS[tournament.room];
  if (banner) {
    try {
      const caption = buildTelegramCaption(tournament);
      return await sendTelegramPhoto(`${SITE_URL}/rooms/banners/${banner}`, caption);
    } catch (error) {
      console.error("Falha ao enviar banner, enviando só texto:", error);
    }
  }
  // Fallback to plain text message
  return sendTelegramMessage(buildAlertText(tournament));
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
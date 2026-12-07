import { createHash } from "node:crypto";
import { load } from "cheerio/slim";
import {
  isTournamentActiveOrUpcoming,
  LATE_REG_WINDOW_MS,
} from "./tournament-status";
import {
  validateTournamentPassword,
  type PasswordStatus,
  type PokerRoom,
} from "./types";
import { POKER_ROOMS } from "./types";
import {
  RECURRING_TOURNAMENT_CATALOG,
  classifyTournament,
  generateRecurringTournaments as generateCatalogRecurringTournaments,
  normalizeTournamentName,
  type RecurringTournamentEntry,
} from "./recurring-tournaments";

// --- Validation & Normalization Utilities ---

/**
 * Valid password: 4-20 alphanumeric characters
 */
export function validatePassword(password: string | null | undefined): string | null {
  return validateTournamentPassword(password);
}

/**
 * Check if password value indicates "pending" (not yet available)
 */
export function isPasswordPending(value: string | null | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  const pendingPatterns = [
    /^(em breve|a definir|aguardando|coming soon|password soon)$/i,
    /(will be posted|password soon|ser[aá] divulgad[oa]|ser[aá] publicad[oa]|sai\s+[àa]s)/i,
    /(telegram|grupo|canal)/i,
  ];
  return pendingPatterns.some(p => p.test(normalized));
}

/**
 * Check if password value indicates "none" (no password required)
 */
export function isPasswordNone(value: string | null | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  const nonePatterns = [
    /^(no|none|open|sem senha|aberto|not required|sem|no password|password not required|free entry|-)$/i,
    /\b(no password|password not required|sem senha|senha não necessária)\b/i,
    /^[-–—]$/,
  ];
  return nonePatterns.some(p => p.test(normalized));
}

/**
 * Normalize room name to standard PokerRoom
 */
const ROOM_ALIASES: Record<string, PokerRoom> = {
  acr: "ACR",
  "acr poker": "ACR",
  americascardroom: "ACR",
  "americas cardroom": "ACR",
  "america's cardroom": "ACR",
  "gg poker": "GGPoker",
  ggpoker: "GGPoker",
  wpt: "WPT",
  "wpt global": "WPT",
  wptglobal: "WPT",
  "wpt global poker": "WPT",
  pokerstars: "PokerStars",
  "poker stars": "PokerStars",
  "888poker": "888poker",
  "888 poker": "888poker",
  partypoker: "PartyPoker",
  "party poker": "PartyPoker",
  coinpoker: "CoinPoker",
  "coin poker": "CoinPoker",
  "redstar poker": "RedStar",
  "red star poker": "RedStar",
  "red star": "RedStar",
  redstar: "RedStar",
  pppoker: "PPPoker",
  "pp poker": "PPPoker",
  suprema: "Suprema",
  "suprema poker": "Suprema",
  "7k poker": "7K Poker",
  "7kpoker": "7K Poker",
  championpoker: "ChampionPoker",
  "champion poker": "ChampionPoker",
  kkpoker: "KKPoker",
  "kk poker": "KKPoker",
  pokerking: "PokerKing",
  "poker king": "PokerKing",
  ignition: "Ignition",
  "ignition poker": "Ignition",
  "ignition usa&australia": "Ignition",
  yapoker: "YaPoker",
  "ya poker": "YaPoker",
  betonline: "BetOnline",
  "bet online": "BetOnline",
  "betonline poker": "BetOnline",
  tigergaming: "TigerGaming",
  "tiger gaming": "TigerGaming",
  "tiger poker": "TigerGaming",
  jackpoker: "JackPoker",
  "jack poker": "JackPoker",
};

export function normalizeRoom(value: string, allowedRooms: readonly PokerRoom[]): PokerRoom | null {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  const room = ROOM_ALIASES[normalized];
  return room && allowedRooms.includes(room) ? room : null;
}

export type DiscoveredCandidateLink = { url: string; score: number };

export function isPublicWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password &&
      hostname.includes(".") &&
      !hostname.endsWith(".localhost") &&
      !hostname.endsWith(".local") &&
      !hostname.endsWith(".internal") &&
      !/^\d+(?:\.\d+){3}$/.test(hostname) &&
      !hostname.includes(":")
    );
  } catch {
    return false;
  }
}

export function scoreDiscoveredCandidate(value: string): number {
  const text = value.toLowerCase();
  const hasFreeroll = /\bfree[\s-]?rolls?\b/.test(text);
  const hasPassword = /\b(password|passcode|senha|contraseña)\b/.test(text);
  const hasPoker = /\bpoker\b/.test(text);
  const hasTournament = /\b(tournament|torneio|eventos?)\b/.test(text);
  const hasSchedule = /\b(schedule|agenda|daily|weekly|di[aá]rio|semanal)\b/.test(text);
  if (
    !hasFreeroll &&
    !(hasPassword && (hasPoker || hasTournament)) &&
    !(hasTournament && hasPoker && hasSchedule)
  ) {
    return 0;
  }

  return (
    (hasFreeroll ? 8 : 0) +
    (hasPassword ? 5 : 0) +
    (hasPoker ? 3 : 0) +
    (hasTournament ? 3 : 0) +
    (hasSchedule ? 2 : 0)
  );
}

export function findDiscoveredCandidateLinks(
  html: string,
  baseUrl: string,
  limit = 2,
): DiscoveredCandidateLink[] {
  if (!isPublicWebUrl(baseUrl) || !Number.isInteger(limit) || limit < 1) return [];

  const base = new URL(baseUrl);
  base.hash = "";
  const $ = load(html);
  const candidates = new Map<string, number>();
  $("a[href]").each((_, element) => {
    const anchor = $(element);
    const href = anchor.attr("href");
    if (!href) return;

    try {
      const target = new URL(href, base);
      if (!isPublicWebUrl(target.href)) return;
      if (/\/(?:login|sign-in|signin|register|signup|account|auth)(?:\/|$)/i.test(target.pathname)) {
        return;
      }
      target.hash = "";
      if (target.href === base.href) return;

      const parent = anchor.parent();
      const parentTag = parent.get(0)?.tagName ?? "";
      const localContext =
        parent.find("a").length === 1 &&
        ["li", "td", "th", "p", "h1", "h2", "h3", "h4"].includes(parentTag)
          ? parent.text().slice(0, 320)
          : "";
      const text = [
        anchor.text(),
        anchor.attr("title") ?? "",
        target.pathname,
        localContext,
      ].join(" ");
      const score = scoreDiscoveredCandidate(text);
      if (score >= 8 && (target.origin === base.origin || score >= 13)) {
        candidates.set(target.href, Math.max(score, candidates.get(target.href) ?? 0));
      }
    } catch {
      // Ignore malformed page links.
    }
  });

  return [...candidates.entries()]
    .map(([url, score]) => ({ url, score }))
    .sort((a, b) => b.score - a.score || a.url.localeCompare(b.url))
    .slice(0, limit);
}

/**
 * Parse money value to USD
 */
export function parseMoney(value: string | undefined): number | null {
  if (!value) return null;
  const tickets = value.match(/(\d+)\s*x\s*\$\s*(\d+(?:\.\d{1,2})?)\s*tickets?/i);
  if (tickets) return Number(tickets[1]) * Number(tickets[2]);
  // Milhar com ponto (notação BR/PT): "2.000", "1.000.000". Só trata quando
  // os grupos depois do ponto têm exatamente 3 dígitos, para não confundir
  // com decimais como "20.13".
  const thousands = value.match(/\b\d{1,3}(?:\.\d{3})+(?:\.\d{1,2})?\b/);
  if (thousands) {
    const amount = Number(thousands[0].replace(/\./g, ""));
    if (Number.isFinite(amount)) return amount;
  }
  const match = value.replace(/,/g, "").match(/\d+(?:\.\d{1,2})?/);
  if (!match) return null;
  const amount = Number(match[0]);
  if (!Number.isFinite(amount)) return null;
  return /\bR\s*\$/i.test(value) ? amount * 0.2 : amount;
}

/**
 * Parse clock time with optional GMT offset
 */
export function parseClock(value: string): { hour: number; minute: number; offsetMinutes?: number } | null {
  const match = value.match(
    /(\d{1,2})[:.-](\d{2})(?:\s*(?:GMT|UTC)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?)?/i,
  );
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;

  const offset = match[3]
    ? (match[3] === "+" ? 1 : -1) *
      (Number(match[4]) * 60 + Number(match[5] ?? 0))
    : undefined;
  return { hour, minute, offsetMinutes: offset };
}

/**
 * Convert Brazil local time to UTC
 */
function brazilLocalToUtc(year: number, month: number, day: number, hour: number, minute: number): Date {
  return zonedLocalToUtc("America/Sao_Paulo", year, month, day, hour, minute);
}

/**
 * Convert local time in any timezone to UTC
 */
export function zonedLocalToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const wallTime = Date.UTC(year, month - 1, day, hour, minute);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(wallTime));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const representedAsUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
  );
  return new Date(wallTime - (representedAsUtc - wallTime));
}

/**
 * Get Brazil date parts
 */
export function brazilParts(date: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

/**
 * Parse start time from date and time text
 */
export function parseStartAt(dateText: string, timeText: string, now: Date): Date | undefined {
  const clock = parseClock(timeText);
  if (!clock) return undefined;

  // Try English date format: "November 27, 2026"
  const englishDate = dateText.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s*(\d{4})?\b/i,
  );
  if (englishDate) {
    const month = new Date(`${englishDate[1]} 1, 2000`).getMonth() + 1;
    const currentYear = Number(brazilParts(now).year);
    const year = englishDate[3] ? Number(englishDate[3]) : currentYear;
    if (clock.offsetMinutes !== undefined) {
      return new Date(
        Date.UTC(year, month - 1, Number(englishDate[2]), clock.hour, clock.minute) -
          clock.offsetMinutes * 60_000,
      );
    }
    return brazilLocalToUtc(year, month, Number(englishDate[2]), clock.hour, clock.minute);
  }

  // Try Brazil date format: "27/11" or "27/11/2026"
  const brazilDate = dateText.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?\b/);
  if (!brazilDate) return undefined;
  let year = Number(brazilDate[3] ?? brazilParts(now).year);
  let date = brazilLocalToUtc(year, Number(brazilDate[2]), Number(brazilDate[1]), clock.hour, clock.minute);
  if (!brazilDate[3] && date.getTime() < now.getTime() - 7 * 86_400_000) {
    year += 1;
    date = brazilLocalToUtc(year, Number(brazilDate[2]), Number(brazilDate[1]), clock.hour, clock.minute);
  }
  return date;
}

/**
 * Extract clean text from HTML
 */
export function extractText(html: string): string {
  const $ = load(html);
  $("script, style, noscript, svg").remove();
  const bodyHtml = $.root().html() ?? html;
  const withBreaks = bodyHtml
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|article|section|tr)>/gi, "\n");
  return load(withBreaks)
    .text()
    .replace(/\u00a0/g, " ")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\s+(Poker Room|Date|Time|Prize Pool|Name|ID|Buy-in|Password|Sala|Senha):/gi, "\n$1:")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

// --- Type Definitions ---

type ScraperSource = {
  name: string;
  url: string;
  rooms: readonly PokerRoom[];
  format:
    | "freerolls-brasil"
    | "labeled-posts"
    | "acr-official-schedule"
    | "cardmates-daily"
    | "cardmates-weekly"
    | "password-cards"
    | "freerollpass"
    | "suprema-public-schedule"
    | "freerollsdb"
    | "freeroll-today"
    | "freeroll-tracker"
    | "pokernews"
    | "rakeback"
    | "universal-poker"
    | "raketherake"
    | "freerollpass-room"
    | "ipoker-network"
    | "partypoker-hourly"
    | "partypoker-free-to-play"
    | "gipsyteam"
    | "freerollpasswords-com"
    | "pokerfreerollpasswords"
    | "worldpokerdeals"
    | "anygamesir"
    | "pokerdicas"
    | "mundopoker"
    | "coinpoker-promotions"
    | "playfreerolls-coinpoker"
    | "findpokertournaments-coinpoker"
    | "telegram-preview"
    | "cardschat-pt"
    | "cardschat-freerolls"
    | "discovered-source";
  allowNoPassword?: boolean;
};

export type EntryType = "password" | "ticket" | "invite" | "none";

export type ScrapedTournament = {
  id: string;
  room: PokerRoom;
  name: string;
  start_at: string;
  guaranteed_usd: number | null;
  buy_in_usd: number | null;
  password: string | null;
  password_status: PasswordStatus;
  password_available_at: string | null;
  entry_type: EntryType;
  source_name: string;
  source_url: string;
  updated_at: string;
};

export type SourceOutcome = {
  source: string;
  records: number;
  error?: string;
};

const freerollsBrasilRooms: readonly PokerRoom[] = [
  "GGPoker",
  "ACR",
  "WPT",
  "888poker",
  "PartyPoker",
];

const freerollPassRooms: readonly PokerRoom[] = POKER_ROOMS;

const sources: ScraperSource[] = [
  {
    name: "ACR Poker (oficial)",
    url: "https://www.acrpoker.eu/promotions/freerolls/",
    rooms: ["ACR"],
    format: "acr-official-schedule",
  },
  ...freerollsBrasilRooms.map((room) => ({
    name: "Freerolls Brasil",
    url: `https://freerollsbrasil.com.br/salas/${roomPath(room)}`,
    rooms: [room],
    format: "freerolls-brasil" as const,
  })),
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/ggpoker/",
    rooms: ["GGPoker"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/acr-poker/",
    rooms: ["ACR"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/wpt-global/",
    rooms: ["WPT"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/pokerstars/",
    rooms: ["PokerStars"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/888poker/",
    rooms: ["888poker"],
    format: "labeled-posts",
  },
  {
    name: "ACR Freeroll Passwords USA",
    url: "https://freerollpasswordsusa.com/poker/americascardroom/",
    rooms: ["ACR"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords (verificação)",
    url: "https://freeroll-passwords.com/pt-br/freerolls/today/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker"],
    format: "password-cards",
  },
  {
    name: "Freeroll Passwords (verificação)",
    url: "https://freeroll-passwords.com/pt-br/freerolls/tomorrow/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker"],
    format: "password-cards",
  },
  {
    name: "Poker Freeroll Passwords",
    url: "https://freerollpasswords.com/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker"],
    format: "labeled-posts",
  },
  {
    name: "GipsyTeam Freerolls",
    url: "https://gipsyteam.com.br/freerolls",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "PokerKing", "YaPoker", "BetOnline", "TigerGaming"],
    format: "gipsyteam",
    allowNoPassword: false,
  },
  {
    name: "FreerollPasswords.com",
    url: "https://freerollpasswords.com/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "PokerKing", "YaPoker", "BetOnline", "TigerGaming"],
    format: "freerollpasswords-com",
    allowNoPassword: true,
  },
  {
    name: "Poker Freeroll Passwords BR",
    url: "https://pokerfreerollpasswords.com/pt-br/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "PokerKing", "YaPoker", "BetOnline", "TigerGaming"],
    format: "pokerfreerollpasswords",
    allowNoPassword: true,
  },
  {
    name: "World Poker Deals Freerolls",
    url: "https://br.worldpokerdeals.com/promotions/freerolls",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar"],
    format: "worldpokerdeals",
    allowNoPassword: true,
  },
  {
    name: "GipsyTeam Salas Freerolls",
    url: "https://www.gipsyteam.com.br/salas-de-poker/freerolls",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "PokerKing", "YaPoker", "BetOnline", "TigerGaming"],
    format: "gipsyteam",
    allowNoPassword: true,
  },
  {
    name: "AnyGamesir Freerolls",
    url: "https://anygamesir.com/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar"],
    format: "anygamesir",
    allowNoPassword: true,
  },
  {
    name: "PokerDicas Freerolls",
    url: "https://pokerdicas.com/freerolls/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar"],
    format: "pokerdicas",
    allowNoPassword: true,
  },
  {
    name: "Mundo Poker Freerolls",
    url: "https://mundopoker.com.br/tag/freeroll/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar"],
    format: "mundopoker",
    allowNoPassword: true,
  },
  {
    name: "CoinPoker Promotions",
    url: "https://coinpoker.com/promotions/",
    rooms: ["CoinPoker"],
    format: "coinpoker-promotions",
    allowNoPassword: true,
  },
  {
    name: "PlayFreerolls CoinPoker",
    url: "https://playfreerolls.com/rooms/coinpoker",
    rooms: ["CoinPoker"],
    format: "playfreerolls-coinpoker",
    allowNoPassword: true,
  },
  {
    name: "FindPokerTournaments CoinPoker",
    url: "https://findpokertournaments.com/freerolls/coinpoker-level-up/",
    rooms: ["CoinPoker"],
    format: "findpokertournaments-coinpoker",
    allowNoPassword: true,
  },
  {
    name: "Cardmates",
    url: "https://cardmates.com.br/freerolls/888poker",
    rooms: ["888poker"],
    format: "cardmates-daily",
  },
  {
    name: "Cardmates",
    url: "https://cardmates.com.br/freerolls/cardmates",
    rooms: ["GGPoker", "888poker", "7K Poker"],
    format: "cardmates-weekly",
  },
  {
    name: "Cardmates PokerStars",
    url: "https://cardmates.com.br/freerolls/pokerstars",
    rooms: ["PokerStars"],
    format: "cardmates-daily",
  },
  {
    name: "PokerNews BR Freerolls",
    url: "https://br.pokernews.com/freerolls/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "ChampionPoker", "KKPoker", "PokerKing", "Ignition", "YaPoker", "BetOnline", "TigerGaming"],
    format: "pokernews",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass",
    url: "https://freerollpass.com/pt",
    rooms: freerollPassRooms,
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass CoinPoker",
    url: "https://freerollpass.com/pt/coinpoker",
    rooms: ["CoinPoker"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass RedStar Poker",
    url: "https://freerollpass.com/pt/redstarpoker",
    rooms: ["RedStar"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass PokerKing",
    url: "https://freerollpass.com/pt/pokerking",
    rooms: ["PokerKing"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass YaPoker",
    url: "https://freerollpass.com/yapoker",
    rooms: ["YaPoker"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass BetOnline",
    url: "https://freerollpass.com/betonlinepoker",
    rooms: ["BetOnline"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass TigerGaming",
    url: "https://freerollpass.com/tigergaming",
    rooms: ["TigerGaming"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  ...([
    ["GGPoker", "ggpoker"],
    ["ACR", "acrpoker"],
    ["WPT", "wptglobal"],
    ["PokerStars", "pokerstars"],
    ["888poker", "888poker"],
    ["PartyPoker", "partypoker"],
  ] as const).map(([room, slug]) => ({
    name: `FreerollPass ${room}`,
    url: `https://freerollpass.com/pt/${slug}`,
    rooms: [room],
    format: "freerollpass" as const,
    allowNoPassword: true,
  })),
  // Recurring WPT Global freerolls with known passwords
  {
    name: "WPT Global - PokerWired.com Freeroll",
    url: "https://pokerwired.com/freerolls/wpt-global/",
    rooms: ["WPT"],
    format: "labeled-posts",
  },
  {
    name: "WPT Global - CanadianPoker.com Freeroll",
    url: "https://canadianpoker.com/freerolls/wpt-global/",
    rooms: ["WPT"],
    format: "labeled-posts",
  },
  {
    name: "WPT Global - CardsChat $100 Freeroll",
    url: "https://www.cardschat.com/freerolls/wpt-global/",
    rooms: ["WPT"],
    format: "labeled-posts",
  },
  {
    name: "WPT Global - Worldpokerdeals Exclusive Freeroll",
    url: "https://br.worldpokerdeals.com/promotions/freerolls/wpt-global/",
    rooms: ["WPT"],
    format: "worldpokerdeals",
    allowNoPassword: true,
  },
  {
    name: "WPT Global - PokerChain Weekly Freeroll",
    url: "https://pokerchain.com/freerolls/wpt-global/",
    rooms: ["WPT"],
    format: "labeled-posts",
  },
  {
    name: "Poker Global - Freerolls",
    url: "https://pokerglobal.info/freerolls/passwords-for-freerolls",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker"],
    format: "labeled-posts",
  },
  // Recurring ACR Poker freerolls with known passwords
  {
    name: "ACR Poker - BLASNAIR WEEKLY $200 GTD",
    url: "https://www.acrpoker.eu/promotions/freerolls/blasnair-weekly/",
    rooms: ["ACR"],
    format: "labeled-posts",
  },
  {
    name: "ACR Poker - RakeTheRake Freeroll",
    url: "https://www.raketherake.com/poker/freerolls/acr/",
    rooms: ["ACR"],
    format: "raketherake",
    allowNoPassword: true,
  },
  {
    name: "ACR Poker - Worldpokerdeals Exclusive Freeroll",
    url: "https://br.worldpokerdeals.com/promotions/freerolls/acr/",
    rooms: ["ACR"],
    format: "worldpokerdeals",
    allowNoPassword: true,
  },
  {
    name: "ACR Poker - Freeroll PokerDicas ACR",
    url: "https://pokerdicas.com/freerolls/acr/",
    rooms: ["ACR"],
    format: "pokerdicas",
    allowNoPassword: true,
  },
  {
    name: "ACR Poker - TheNuts.com Bankroll Builder",
    url: "https://thenuts.com/freerolls/acr/",
    rooms: ["ACR"],
    format: "labeled-posts",
  },
  // Recurring GGPoker freerolls with known passwords
  {
    name: "GGPoker - RakeTheRake Freeroll",
    url: "https://www.raketherake.com/poker/freerolls/ggpoker/",
    rooms: ["GGPoker"],
    format: "raketherake",
    allowNoPassword: true,
  },
  {
    name: "GGPoker - Worldpokerdeals Exclusive Freeroll",
    url: "https://br.worldpokerdeals.com/promotions/freerolls/ggpoker/",
    rooms: ["GGPoker"],
    format: "worldpokerdeals",
    allowNoPassword: true,
  },
  {
    name: "GGPoker - Telegram Community Freeroll",
    url: "https://t.me/ggpoker_freerolls",
    rooms: ["GGPoker"],
    format: "labeled-posts",
  },
  {
    name: "ACR Poker - Telegram Freeroll",
    url: "https://t.me/ACRPoker_Freerolls",
    rooms: ["ACR"],
    format: "labeled-posts",
  },
  {
    name: "GGPoker - Telegram Freeroll",
    url: "https://t.me/GGpoker_Freerolls",
    rooms: ["GGPoker"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll - Telegram",
    url: "https://t.me/freeroll",
    rooms: [],
    format: "labeled-posts",
  },
  {
    name: "Poker Freeroll Passwords - Telegram",
    url: "https://t.me/Poker_Freeroll_Passwords",
    rooms: [],
    format: "labeled-posts",
  },
  // New: public Telegram channels ingested via the web preview (t.me/s/...).
  // Free-form message text is parsed deterministically (with an optional LLM fallback).
  {
    name: "GGPokerEdge - Telegram",
    url: "https://t.me/s/GGPokerEdge",
    rooms: ["GGPoker"],
    format: "telegram-preview",
  },
  {
    name: "Poker Freeroll Passwords - Telegram (preview)",
    url: "https://t.me/s/Poker_Freeroll_Passwords",
    rooms: [],
    format: "telegram-preview",
  },
  {
    name: "Freeroll - Telegram (preview)",
    url: "https://t.me/s/freeroll",
    rooms: [],
    format: "telegram-preview",
  },
  {
    name: "GGPoker - Reddit Community Freeroll",
    url: "https://www.reddit.com/r/GGPoker/freerolls",
    rooms: ["GGPoker"],
    format: "labeled-posts",
  },
  {
    name: "GGPoker - CChat Freebuy",
    url: "https://www.cardschat.com/freerolls/ggpoker/",
    rooms: ["GGPoker"],
    format: "labeled-posts",
  },
  // CardChat Portuguese portals
  {
    name: "CardChat PT",
    url: "https://www.cardschat.com/pt/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker"],
    format: "cardschat-pt",
    allowNoPassword: true,
  },
  {
    name: "CardChat Freerolls",
    url: "https://www.cardschat.com/poker/cardschat-freerolls/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker"],
    format: "cardschat-freerolls",
    allowNoPassword: true,
  },
  {
    name: "GGPoker - PokerDicas 6-Max Hyper Freeroll",
    url: "https://pokerdicas.com/freerolls/ggpoker/",
    rooms: ["GGPoker"],
    format: "pokerdicas",
    allowNoPassword: true,
  },
  // Ticket/Invite tournaments
  {
    name: "GGPoker - microFestival Daily Freeroll $3K GTD",
    url: "https://www.ggpoker.com/promotions/microfestival/",
    rooms: ["GGPoker"],
    format: "labeled-posts",
    allowNoPassword: true,
  },
  {
    name: "GGPoker - $100K Weekly Freeroll",
    url: "https://www.ggpoker.com/promotions/100k-weekly-freeroll/",
    rooms: ["GGPoker"],
    format: "labeled-posts",
    allowNoPassword: true,
  },
  {
    name: "GGPoker - #ThanksGG Flipout",
    url: "https://www.ggpoker.com/promotions/thanksgg-flipout/",
    rooms: ["GGPoker"],
    format: "labeled-posts",
    allowNoPassword: true,
  },
  {
    name: "WPT Global - Exclusive Freeroll $10K GTD",
    url: "https://www.wptglobal.com/promotions/exclusive-freeroll-10k/",
    rooms: ["WPT"],
    format: "labeled-posts",
    allowNoPassword: true,
  },
  {
    name: "Torneos.Poker Suprema",
    url: "https://torneos.poker/sala/suprema-poker/",
    rooms: ["Suprema"],
    format: "suprema-public-schedule",
    allowNoPassword: true,
  },
  {
    name: "FreerollsDB",
    url: "https://freerollsdb.com/poker-freeroll-passwords",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "ChampionPoker", "KKPoker", "PokerKing", "Ignition", "YaPoker", "BetOnline", "TigerGaming"],
    format: "freerollsdb",
    allowNoPassword: true,
  },
  {
    name: "Freeroll.today RedStar",
    url: "https://freeroll.today/redstar-poker-freeroll-passwords/",
    rooms: ["RedStar"],
    format: "freeroll-today",
    allowNoPassword: true,
  },
  {
    name: "Freeroll.today PokerKing",
    url: "https://freeroll.today/pokerking-freeroll-passwords/",
    rooms: ["PokerKing"],
    format: "freeroll-today",
    allowNoPassword: true,
  },
  {
    name: "Freeroll.today 888poker",
    url: "https://freeroll.today/888poker-freeroll-passwords/",
    rooms: ["888poker"],
    format: "freeroll-today",
    allowNoPassword: true,
  },
  {
    name: "Freeroll.today (geral)",
    url: "https://freeroll.today/",
    rooms: ["GGPoker", "PartyPoker", "WPT", "Ignition", "CoinPoker", "ACR", "PokerStars", "888poker", "RedStar", "PokerKing", "ChampionPoker", "KKPoker", "YaPoker", "BetOnline", "TigerGaming", "JackPoker"],
    format: "freeroll-today",
    allowNoPassword: true,
  },
  {
    name: "FreerollTracker",
    url: "https://www.freerolltracker.com/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "ChampionPoker", "KKPoker", "PokerKing", "Ignition", "YaPoker", "BetOnline", "TigerGaming"],
    format: "freeroll-tracker",
    allowNoPassword: true,
  },
  {
    name: "PokerNews Freerolls",
    url: "https://www.pokernews.com/freerolls/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "ChampionPoker", "KKPoker", "PokerKing", "Ignition", "YaPoker", "BetOnline", "TigerGaming"],
    format: "pokernews",
    allowNoPassword: true,
  },
  {
    name: "Rakeback.com ACR Freerolls",
    url: "https://www.rakeback.com/americas-cardroom/freeroll-passwords/",
    rooms: ["ACR", "YaPoker", "PokerKing", "BetOnline", "TigerGaming"],
    format: "rakeback",
    allowNoPassword: true,
  },
  {
    name: "Universal Poker Freerolls",
    url: "https://universalpoker.com/freerolls",
    rooms: ["ACR", "888poker", "PartyPoker", "PokerStars", "GGPoker", "WPT"],
    format: "universal-poker",
    allowNoPassword: true,
  },
  {
    name: "RakeTheRake Freerolls",
    url: "https://www.raketherake.com/poker/freerolls/",
    rooms: ["GGPoker", "ACR", "PokerStars", "888poker", "PartyPoker"],
    format: "raketherake",
    allowNoPassword: true,
  },
  {
    name: "RakeTheRake (PT) Freerolls",
    url: "https://www.raketherake.com/pt/poker/freerolls",
    rooms: ["GGPoker", "ACR", "PokerStars", "888poker", "PartyPoker"],
    format: "raketherake",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass 7K Poker",
    url: "https://freerollpass.com/7kpoker",
    rooms: ["7K Poker"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "PartyPoker Round the Clock Freerolls",
    url: "https://www.partypoker.com/en/poker/offers/round-the-clock-freerolls",
    rooms: ["PartyPoker"],
    format: "partypoker-hourly",
    allowNoPassword: true,
  },
  {
    name: "PartyPoker Free To Play Freerolls",
    url: "https://www.partypoker.com/en/poker/offers/free-to-play",
    rooms: ["PartyPoker"],
    format: "partypoker-free-to-play",
    allowNoPassword: true,
  },
];

const roomAliases = ROOM_ALIASES;

// Abreviações de fuso horário → IANA zone, para converter horários
// publicados em outros fusos (ex.: KYIV, MSK) para BRT antes de gerar start_at.
const timeZoneAliases: Record<string, string> = {
  kyiv: "Europe/Kyiv",
  kiev: "Europe/Kyiv",
  msk: "Europe/Moscow",
  cet: "Europe/Paris",
  cest: "Europe/Paris",
  brt: "America/Sao_Paulo",
  brst: "America/Sao_Paulo",
  gmt: "Etc/GMT",
  utc: "Etc/UTC",
  est: "America/New_York",
  edt: "America/New_York",
  pst: "America/Los_Angeles",
  pdt: "America/Los_Angeles",
};

const passwordStatusRank: Record<PasswordStatus, number> = {
  unknown: 0,
  none: 1,
  pending: 2,
  available: 3,
};

function roomPath(room: PokerRoom): string {
  switch (room) {
    case "GGPoker":
      return "ggpoker.html";
    case "ACR":
      return "acrpoker.html";
    case "WPT":
      return "wptglobal.html";
    case "PokerStars":
      return "pokerstars.html";
    case "888poker":
      return "888poker.html";
    case "PartyPoker":
      return "partypoker.html";
    default:
      return `${room.toLowerCase().replace(/[^a-z0-9]/g, "")}.html`;
  }
}

function getRoom(value: string, allowedRooms: readonly PokerRoom[]) {
  return normalizeRoom(value, allowedRooms) ?? undefined;
}

function makeTournament(
  source: ScraperSource,
  room: PokerRoom,
  name: string,
  dateText: string,
  timeText: string,
  prizeText: string | undefined,
  passwordText: string | undefined,
  now: Date,
  startAtOverride?: Date,
  buyInUsd: number | null = null,
): ScrapedTournament | undefined {
  const startAt = startAtOverride ?? parseStartAt(dateText, timeText, now);
  const rawName = name.trim().replace(/\s+/g, " ");
  const cleanName =
    /\bcardmates\b/i.test(rawName) && /\bfreeroll\b/i.test(rawName)
      ? room === "888poker"
        ? "Cardmates 888poker Freeroll"
        : room === "GGPoker"
          ? "Cardmates GGPoker Freeroll"
          : rawName
      : rawName;
  if (!startAt || !cleanName) return undefined;
  if (!isTournamentActiveOrUpcoming(startAt, now)) return undefined;
  if (startAt.getTime() > now.getTime() + 14 * 86_400_000) return undefined;

  // Detect entry type from name and source
  const nameLower = cleanName.toLowerCase();
  const accessText = `${nameLower} ${passwordText ?? ""}`.toLowerCase();
  const isTicket =
    /\b(bilhete|ticket|microfestival|thanksgg|flipout)\b/i.test(accessText);
  const isInvite = /\b(convite|invite|entrada via)\b/i.test(accessText);

  // Use new validation utilities
  let password =
    validatePassword(passwordText) ??
    extractPasswordFromFreeform(passwordText ?? "");
  let status: PasswordStatus = "unknown";
  let entryType: EntryType = "password";

  if (isTicket || isInvite) {
    password = null;
    entryType = isTicket ? "ticket" : "invite";
    status = "none";
  } else if (password) {
    status = "available";
    entryType = "password";
  } else if (isPasswordPending(passwordText)) {
    status = "pending";
  } else if (isPasswordNone(passwordText) || (source.allowNoPassword && password === null)) {
    status = "none";
    entryType = "none";
  } else {
    status = "unknown";
    entryType = "password";
  }

  // PartyPoker: free or €0.01 buy-in tournaments are open freerolls (no password).
  if (room === "PartyPoker" && (buyInUsd === 0 || buyInUsd === 0.01)) {
    status = "none";
    entryType = "none";
  }

  const passwordProvidedLater =
    /available|dispon[ií]vel|will be available/i.test(passwordText ?? "") &&
    ["freerollpass", "freerollsdb", "freeroll-today"].includes(source.format);
  if (passwordProvidedLater) {
    status = "pending";
  }

  const prize = parseMoney(prizeText);
  // Allow any prize amount (including null/unknown).
  // Allow "none" password status (open freerolls) for all sources.
  let passwordAvailableAt: string | null = null;
  if (status === "pending") {
    const releaseClock = passwordText?.match(/\b(?:Ã s|as|at)\s*(\d{1,2})[:h](\d{2})\b/i);
    if (releaseClock) {
      const hour = Number(releaseClock[1]);
      const minute = Number(releaseClock[2]);
      if (hour <= 23 && minute <= 59) {
        const startParts = new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
        }).formatToParts(startAt);
        const values = Object.fromEntries(startParts.map(({ type, value }) => [type, value]));
        passwordAvailableAt = brazilLocalToUtc(Number(values.year), Number(values.month), Number(values.day), hour, minute).toISOString();
      }
    } else if (/\b(?:30|trinta)\s*(?:min(?:utos?)?)\s*antes\b/i.test(passwordText ?? "")) {
      passwordAvailableAt = new Date(startAt.getTime() - 30 * 60_000).toISOString();
    }
  }
  const id = createHash("sha256")
    .update(`${room}:${cleanName.toLocaleLowerCase("en-US")}:${startAt.toISOString()}`)
    .digest("hex")
    .slice(0, 32);

  return {
    id,
    room,
    name: cleanName,
    start_at: startAt.toISOString(),
    guaranteed_usd: prize,
    buy_in_usd: buyInUsd,
    password,
    password_status: status,
    password_available_at: passwordAvailableAt,
    entry_type: entryType,
    source_name: source.name,
    source_url: source.url,
    updated_at: now.toISOString(),
  };
}

function parseBrazilCards(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("article.tc-card").each((_, element) => {
    const card = $(element);
    const title = card.find(".tc-title").first().text().trim();
    const time = card.find(".tc-start-time").first().text().trim();
    const date = card.find(".tc-start-date").first().text().trim();
    const values = new Map<string, string>();

    card.find(".tc-meta-item").each((__, item) => {
      const meta = $(item);
      const label = meta.find(".tc-meta-k").first().text().trim().toLowerCase();
      const value = meta
        .clone()
        .children(".tc-meta-k")
        .remove()
        .end()
        .text()
        .trim()
        .replace(/\s+/g, " ");
      if (label) values.set(label, value);
    });

    const room = getRoom(values.get("sala") ?? "", source.rooms);
    if (!room) return;
    const tournament = makeTournament(
      source,
      room,
      title,
      date,
      time,
      values.get("prizepool") ?? values.get("premiação"),
      values.get("senha"),
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseCardmatesDaily(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const heading = $("h1, h2, h3, h4")
    .filter((_, element) => /senhas de freeroll hoje/i.test($(element).text()))
    .first();
  const dateText = heading
    .text()
    .match(/\b\d{1,2}\/\d{1,2}(?:\/\d{4})?\b/)?.[0];
  if (!dateText) return [];

  let table = heading.nextAll().find("table").first();
  if (!table.length) {
    table = heading.parent().nextAll().find("table").first();
  }
  if (!table.length) return [];

  const headers = table
    .find("tr")
    .first()
    .find("th, td")
    .toArray()
    .map((cell) => $(cell).text());
  const indexes = cardmatesColumnIndexes(headers);
  if (indexes.room < 0 || indexes.name < 0 || indexes.time < 0) return [];

  const results: ScrapedTournament[] = [];
  const rows = table.find("tr").toArray().slice(1);
  for (const row of rows) {
    const cells = $(row).find("th, td").toArray();
    const value = (index: number) =>
      index < 0 || !cells[index] ? "" : $(cells[index]).text().trim();
    const room = getRoom(value(indexes.room), source.rooms);
    const name = value(indexes.name);
    const rowDate = value(indexes.date) || dateText;
    const timeText = value(indexes.time);
    if (!room || !name) continue;

    const times = timeText.match(/\b\d{1,2}[:.]\d{2}\b/g) ?? [];
    for (const time of times) {
      const tournament = makeTournament(
        source,
        room,
        name,
        rowDate,
        time,
        value(indexes.prize),
        value(indexes.password),
        now,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function cardmatesColumnIndexes(headers: string[]) {
  const indexes = {
    room: -1,
    name: -1,
    date: -1,
    time: -1,
    prize: -1,
    password: -1,
  };
  headers.forEach((header, index) => {
    const label = header
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
    if (label.includes("sala") || label.includes("room")) indexes.room = index;
    else if (label.includes("torneio") || label.includes("tournament")) indexes.name = index;
    else if (label.includes("data") || label.includes("date")) indexes.date = index;
    else if (label.includes("horario") || label.includes("time")) indexes.time = index;
    else if (label.includes("premi") || label.includes("prize")) indexes.prize = index;
    else if (label.includes("senha") || label.includes("password")) indexes.password = index;
  });
  return indexes;
}

function parseCardmatesWeekly(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const heading = $("h1, h2, h3, h4")
    .filter((_, element) => /agenda semanal do cardmates freeroll/i.test($(element).text()))
    .first();
  if (!heading.length) return [];

  const table = heading.nextAll().find("table").first();
  if (!table.length) return [];

  const headers = table
    .find("tr")
    .first()
    .find("th, td")
    .toArray()
    .map((cell) => $(cell).text());
  const indexes = cardmatesColumnIndexes(headers);
  if (indexes.room < 0 || indexes.name < 0 || indexes.time < 0) return [];

  const brazilDate = brazilParts(now);
  const currentDate = new Date(
    Date.UTC(
      Number(brazilDate.year),
      Number(brazilDate.month) - 1,
      Number(brazilDate.day),
    ),
  );
  const currentWeekday = currentDate.getUTCDay();
  const weekdayIndexes = [
    "domingo",
    "segunda",
    "terca",
    "quarta",
    "quinta",
    "sexta",
    "sabado",
  ];
  const results: ScrapedTournament[] = [];

  for (const row of table.find("tr").toArray().slice(1)) {
    const cells = $(row).find("th, td").toArray();
    const value = (index: number) =>
      index < 0 || !cells[index] ? "" : $(cells[index]).text().trim();
    const room = getRoom(value(indexes.room), source.rooms);
    const name = value(indexes.name);
    const schedule = value(indexes.time)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const weekday = schedule.match(
      /\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)s?\b/,
    )?.[1];
    const weekdayIndex = weekday ? weekdayIndexes.indexOf(weekday) : -1;
    const clock = parseClock(value(indexes.time));
    if (!room || !name || weekdayIndex < 0 || !clock) continue;

    let daysUntil = (weekdayIndex - currentWeekday + 7) % 7;
    let startAt = brazilLocalToUtc(
      Number(brazilDate.year),
      Number(brazilDate.month),
      Number(brazilDate.day) + daysUntil,
      clock.hour,
      clock.minute,
    );
    if (startAt.getTime() < now.getTime() - LATE_REG_WINDOW_MS) {
      daysUntil += 7;
      startAt = brazilLocalToUtc(
        Number(brazilDate.year),
        Number(brazilDate.month),
        Number(brazilDate.day) + daysUntil,
        clock.hour,
        clock.minute,
      );
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      value(indexes.prize),
      value(indexes.password),
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  }

  return results;
}

function parseLabeledPosts(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const lines = extractText(html).split("\n");
  const results: ScrapedTournament[] = [];
  let current: Record<string, string> | undefined;

  const finishRecord = () => {
    if (!current) return;
    const room = getRoom(current.room ?? "", source.rooms);
    if (!room) return;
    const tournament = makeTournament(
      source,
      room,
      current.name ?? "",
      current.date ?? "",
      current.time ?? "",
      current.prize ?? "",
      current.password,
      now,
    );
    if (tournament) results.push(tournament);
  };

  for (const line of lines) {
    const roomLine = line.match(/^(?:Poker Room|Sala):\s*(.+)$/i);
    if (roomLine) {
      finishRecord();
      current = { room: roomLine[1] };
      continue;
    }
    if (!current) continue;

    const field = line.match(/^(Date|Time|Prize Pool|Name|Password):\s*(.*)$/i);
    if (!field) continue;
    switch (field[1].toLowerCase()) {
      case "date":
        current.date = field[2];
        break;
      case "time":
        current.time = field[2];
        break;
      case "prize pool":
        current.prize = field[2];
        break;
      case "name":
        current.name = field[2];
        break;
      case "password":
        current.password = field[2];
        finishRecord();
        current = undefined;
        break;
    }
  }
  finishRecord();
  return results;
}

function parsePasswordCards(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("article.market-item").each((_, element) => {
    const card = $(element);
    const room = getRoom(card.attr("data-room") ?? "", source.rooms);
    const name = card.find("h3").first().text().trim();
    const startAtText = card.attr("data-start") ?? "";
    const startAt = new Date(startAtText);
    const currency = card.attr("data-currency");
    if (
      !room ||
      !name ||
      !Number.isFinite(startAt.getTime()) ||
      (currency && currency !== "USD")
    ) {
      return;
    }

    const passwordState = card.attr("data-password-state");
    const hasVerifiedPassword = card.attr("data-password-live") === "1";
    const hasNoPassword =
      card.attr("data-without-password") === "true" || passwordState === "none";
    const password = hasVerifiedPassword
      ? card.find(".password strong").first().text().trim()
      : hasNoPassword
        ? "sem senha"
        : "aguardando confirmação da senha";
    const prize = card.attr("data-prize-known") === "true"
      ? card.attr("data-prize")
      : undefined;

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prize,
      password,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollPass(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("li.row.bg-list").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".title-room").first().clone().children().remove().end().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = card.find(".fl-text-name").first().text().trim();

    const col4Elements = card.find(".col-4");
    if (col4Elements.length < 2) return;

    const firstCol = $(col4Elements[0]).children("div").map((__, child) => $(child).text().trim()).get();
    const time = firstCol.find((value) => /^\d{1,2}:\d{2}$/.test(value));
    const date = firstCol.find((value) => /^\d{1,2}[./]\d{1,2}[./]\d{4}$/.test(value));

    const secondCol = $(col4Elements[1]).children("div").map((__, child) => $(child).text().trim()).get();
    const displayedPrize = secondCol.find((value) => /\$|€|₮|R\s*\$/i.test(value)) ?? "";

    const details = card.find(".d-table").text().trim();
    const prizeText = `${displayedPrize} ${details}`.trim();

    if (
      !room ||
      !name ||
      !time ||
      !date ||
      /not a freeroll|não é freeroll|buy[ -]?in\s*\$?\s*0?\.\d/i.test(`${name} ${details}`)
    ) {
      return;
    }

    const passwordInfo = card
      .find("div[id]")
      .filter((__, child) => $(child).find("strong").length > 0)
      .first();
    const password = passwordInfo.length
      ? passwordInfo.text().replace(/^\s*Senha\s*:\s*/i, "").trim()
      : undefined;
    const tournament = makeTournament(
      source,
      room,
      name,
      date,
      time,
      prizeText,
      password,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseSupremaSchedule(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("article.kkr-tournament.kkr-freeroll").each((_, element) => {
    const card = $(element);
    const startAtValue = card.attr("data-start");
    const startAt = startAtValue ? new Date(startAtValue) : undefined;
    const name = card.find(".kkr-identity h3").first().text().trim();
    const prize = card.find(".kkr-gtd strong").first().text().trim();
    if (!startAt || !Number.isFinite(startAt.getTime()) || !name) return;

    const tournament = makeTournament(
      source,
      "Suprema",
      name,
      "",
      "",
      prize,
      "sem senha",
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollsDb(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr").each((_, element) => {
    const cells = $(element).find("td");
    if (cells.length < 5) return;
    const room = getRoom($(cells[0]).text(), source.rooms);
    const startText = $(cells[1]).find("[data-iso]").attr("data-iso");
    const startAt = startText ? new Date(startText) : undefined;
    const name = $(cells[2]).text().trim();
    const password = $(cells[3]).text().trim();
    const prize = $(cells[4]).text().trim();
    if (!room || !startAt || !Number.isFinite(startAt.getTime()) || !name) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prize,
      password,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollToday(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("article.ftc").each((_, element) => {
    const card = $(element);
    const timestamp = Number(card.attr("data-ts"));
    const startAt = new Date(timestamp * 1000);
    const name = card.find(".ftc-name").first().text().trim();
    const room = getRoom(card.find(".ftc-room").first().text(), source.rooms);
    const prize = card.find(".ftc-prize b").first().text().trim();
    const password = card.find(".ftc-pwtxt").first().text().trim();
    if (!Number.isFinite(timestamp) || !name || !room) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prize,
      password,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollTracker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 4) return;

    const roomLink = $(cells[0]).find('a[href^="/play/"]').first();
    const roomLabel = roomLink.find("img[alt]").first().attr("alt") ??
      roomLink.find("p").eq(1).text().trim();
    const room = getRoom(roomLabel, source.rooms);
    const name = roomLink.find("p").first().text().trim();
    const timing = $(cells[1]).text().match(
      /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{1,2}:\d{2})\s+UTC\b/i,
    );
    if (!room || !name || !timing) return;

    const currentYear = brazilParts(now).year;
    let startAt = parseStartAt(
      `${timing[1]} ${timing[2]}, ${currentYear}`,
      `${timing[3]} GMT+0`,
      now,
    );
    if (!startAt) return;
    if (startAt.getTime() < now.getTime() - 7 * 86_400_000) {
      const parts = brazilParts(startAt);
      startAt = parseStartAt(
        `${timing[1]} ${timing[2]}, ${Number(parts.year) + 1}`,
        `${timing[3]} GMT+0`,
        now,
      );
      if (!startAt) return;
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      $(cells[2]).text().trim(),
      $(cells[3]).text().trim(),
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseAcrOfficialSchedule(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const schedule = new Map<string, { hour: number; minute: number; name: string }[]>();
  let currentDay: string | undefined;

  $("table tr").each((_, row) => {
    const cells = $(row)
      .find("th, td")
      .toArray()
      .map((cell) => $(cell).text().replace(/\s+/g, " ").trim());
    if (cells.length < 2) return;

    const day = cells[0].toUpperCase().match(
      /^(SUNDAY|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY)\b/,
    )?.[1];
    if (day) {
      currentDay = day;
      return;
    }

    const time = cells[0].match(/^(\d{1,2}):(\d{2})$/);
    if (!currentDay || !time || !cells[1]) return;

    const events = schedule.get(currentDay) ?? [];
    events.push({ hour: Number(time[1]), minute: Number(time[2]), name: cells[1] });
    schedule.set(currentDay, events);
  });

  const localDateParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const localDate = Object.fromEntries(
    localDateParts.map(({ type, value }) => [type, value]),
  );
  const results: ScrapedTournament[] = [];
  const earliest = now.getTime() - LATE_REG_WINDOW_MS;
  const latest = now.getTime() + 24 * 60 * 60_000;

  for (let offset = 0; offset <= 1; offset += 1) {
    const date = new Date(
      Date.UTC(
        Number(localDate.year),
        Number(localDate.month) - 1,
        Number(localDate.day) + offset,
      ),
    );
    const weekday = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      weekday: "long",
    })
      .format(date)
      .toUpperCase();

    for (const event of schedule.get(weekday) ?? []) {
      const startAt = zonedLocalToUtc(
        "America/New_York",
        date.getUTCFullYear(),
        date.getUTCMonth() + 1,
        date.getUTCDate(),
        event.hour,
        event.minute,
      );
      if (startAt.getTime() < earliest || startAt.getTime() > latest) continue;

      const tournament = makeTournament(
        source,
        "ACR",
        event.name,
        "",
        "",
        "$50",
        undefined,
        now,
        startAt,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function parsePokerNews(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("[data-freeroll], .freeroll-item, .freeroll-row, article.freeroll").each((_, element) => {
    const card = $(element);
    const roomName = card.find("[data-room], .room, .poker-room").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = card.find("[data-name], .name, .title, h3, h4").first().text().trim();
    const timeText = card.find("[data-time], .time, .start-time").first().text().trim();
    const dateText = card.find("[data-date], .date, .start-date").first().text().trim();
    const prizeText = card.find("[data-prize], .prize, .prize-pool, .guaranteed").first().text().trim();
    const passwordText = card.find("[data-password], .password, .code").first().text().trim();

    if (!room || !name || (!timeText && !dateText)) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  const text = extractText(html);
  const lines = text.split("\n");
  let current: Record<string, string> = {};

  for (const line of lines) {
    const roomMatch = line.match(/^(?:Poker Room|Room|Sala):\s*(.+)$/i);
    if (roomMatch) {
      if (current.name && current.room) {
        const room = getRoom(current.room, source.rooms);
        if (room) {
          const tournament = makeTournament(
            source,
            room,
            current.name,
            current.date || "",
            current.time || "",
            current.prize || "",
            current.password,
            now,
          );
          if (tournament) results.push(tournament);
        }
      }
      current = { room: roomMatch[1] };
      continue;
    }
    if (!current.room) continue;

    const field = line.match(/^(Date|Time|Prize Pool|Name|Password|Guaranteed):\s*(.*)$/i);
    if (field) {
      current[field[1].toLowerCase().replace(" ", "")] = field[2];
      if (field[1].toLowerCase() === "password") {
        const room = getRoom(current.room, source.rooms);
        if (room) {
          const tournament = makeTournament(
            source,
            room,
            current.name || "",
            current.date || "",
            current.time || "",
            current.prize || current.guaranteed || "",
            current.password,
            now,
          );
          if (tournament) results.push(tournament);
        }
        current = {};
      }
    }
  }

  return results;
}

function parseRakeback(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr, .freeroll-row, .freeroll-item").each((_, element) => {
    const row = $(element);
    const cells = row.find("td, th").toArray().map((c) => $(c).text().trim());

    let roomName = "";
    let name = "";
    let timeText = "";
    let dateText = "";
    let prizeText = "";
    let passwordText = "";

    for (const cell of cells) {
      if (/americas\s*cardroom|acr|black\s*chip|ya\s*poker|poker\s*king|wpn/i.test(cell)) {
        roomName = cell;
      } else if (/\$\d+/.test(cell) && !timeText) {
        prizeText = cell;
      } else if (/^\d{1,2}:\d{2}/.test(cell)) {
        timeText = cell;
      } else if (/^\d{1,2}[./]\d{1,2}/.test(cell)) {
        dateText = cell;
      } else if (cell.length > 3 && cell.length < 50 && !/free|roll|daily|weekly/i.test(cell)) {
        name = cell;
      }
    }

    if (row.find("[data-password], .password").length) {
      passwordText = row.find("[data-password], .password").first().text().trim();
    }

    const room = getRoom(roomName, source.rooms);
    if (!room || !name) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseUniversalPoker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("[data-freeroll], .freeroll-card, .freeroll-item, article").each((_, element) => {
    const card = $(element);
    const roomName = card.attr("data-room") || card.find("[data-room], .room").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = card.attr("data-name") || card.find("[data-name], .name, h3, h4").first().text().trim();
    const startAtText = card.attr("data-start") || card.find("[data-start], .start-time").first().text().trim();
    const prizeText = card.attr("data-prize") || card.find("[data-prize], .prize").first().text().trim();
    const passwordText = card.attr("data-password") || card.find("[data-password], .password").first().text().trim();

    if (!room || !name) return;

    let startAt: Date | undefined;
    if (startAtText) {
      const parsed = new Date(startAtText);
      if (Number.isFinite(parsed.getTime())) startAt = parsed;
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prizeText,
      passwordText || undefined,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseRakeTheRake(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("[data-freeroll], .freeroll-item, .freeroll-row, table tbody tr").each((_, element) => {
    const row = $(element);
    const roomName = row.attr("data-room") || row.find("[data-room], .room").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = row.attr("data-name") || row.find("[data-name], .name, .title").first().text().trim();
    const startAtText = row.attr("data-start") || row.find("[data-start], .time").first().text().trim();
    const prizeText = row.attr("data-prize") || row.find("[data-prize], .prize").first().text().trim();
    const passwordText = row.attr("data-password") || row.find("[data-password], .password").first().text().trim();

    if (!room || !name) return;

    let startAt: Date | undefined;
    if (startAtText) {
      const parsed = new Date(startAtText);
      if (Number.isFinite(parsed.getTime())) startAt = parsed;
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prizeText,
      passwordText || undefined,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseIpokerNetwork(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("[data-freeroll], .freeroll-item, .freeroll-row, table tbody tr, .freeroll-card").each((_, element) => {
    const row = $(element);
    const roomName = row.attr("data-room") || row.find("[data-room], .room, .poker-room").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = row.attr("data-name") || row.find("[data-name], .name, .title, h3, h4").first().text().trim();
    const timeText = row.attr("data-time") || row.find("[data-time], .time, .start-time").first().text().trim();
    const dateText = row.attr("data-date") || row.find("[data-date], .date, .start-date").first().text().trim();
    const prizeText = row.attr("data-prize") || row.find("[data-prize], .prize, .prize-pool, .guaranteed").first().text().trim();
    const passwordText = row.attr("data-password") || row.find("[data-password], .password, .code").first().text().trim();

    if (!room || !name) return;

    let startAt: Date | undefined;
    if (dateText || timeText) {
      const combined = `${dateText} ${timeText}`.trim();
      const parsed = new Date(combined);
      if (Number.isFinite(parsed.getTime())) startAt = parsed;
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parsePartyPokerHourly(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  const text = extractText(html);
  const lines = text.split("\n");

  for (const line of lines) {
    if (/round the clock|hourly|cada hora/i.test(line) && (/\$\d+|prize|premio/i.test(line))) {
      const room = getRoom("PartyPoker", source.rooms);
      if (!room) continue;

      const prizeMatch = line.match(/(\$\d+|€\d+|£\d+)/);
      const prize = prizeMatch ? prizeMatch[1] : "$20-$50";

      const tournament = makeTournament(
        source,
        room,
        "Round the Clock Freeroll",
        "",
        "Hourly (on the hour)",
        prize,
        "sem senha",
        now,
      );
      if (tournament) results.push(tournament);
      break;
    }
  }

  return results;
}

function parsePartyPokerFreeToPlay(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  const text = extractText(html);
  const lines = text.split("\n");

  for (const line of lines) {
    if (/free to play|free-to-play|free to play/i.test(line) && /round the clock/i.test(line)) {
      const room = getRoom("PartyPoker", source.rooms);
      if (!room) continue;

      const prizeMatch = line.match(/(\$\d+(?:\.\d+)?)/);
      const prize = prizeMatch ? prizeMatch[1] : "$20.13";

      const tournament = makeTournament(
        source,
        room,
        "Free To Play - Round The Clock: $20 Gtd",
        "",
        "Hourly (on the hour)",
        prize,
        "sem senha",
        now,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function parseGipsyTeam(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table.freerolls-table tbody tr").each((_, element) => {
    const row = $(element);
    const cells = row.find("td");
    if (cells.length < 5) return;

    const roomName = $(cells[0]).text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = $(cells[1]).text().trim();
    if (!name) return;

    const dateText = $(cells[2]).text().trim();
    const timeText = $(cells[3]).text().trim();
    const prizeText = $(cells[4]).text().trim();
    const passwordText = $(cells[5]) ? $(cells[5]).text().trim() : "";

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollPasswordsCom(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".preview.post").each((_, element) => {
    const card = $(element);
    
    const roomName = card.find(".room-name, .poker-room, [data-room]").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".tournament-name, .freeroll-name, h3, h4, .title").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date]").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time]").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize]").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password]").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parsePokerFreerollPasswords(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll-item, .freeroll-card, article, .post").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room]").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .freeroll-name, .title, h3, h4").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date]").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time]").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize]").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password]").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseWorldPokerDeals(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll, .promotion-item, article, .post, table tbody tr").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room]").first().text().trim() ||
      card.find("td").eq(0).text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .title, h3, h4, td").eq(1).text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date], td").eq(2).text().trim();
    const timeText = card.find(".time, .start-time, [data-time], td").eq(3).text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize], td").eq(4).text().trim();
    const passwordText = card.find(".password, .code, [data-password], td").eq(5).text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseAnyGamesir(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll, .tournament, article, .post, .item").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room]").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .freeroll-name, .title, h3, h4").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date]").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time]").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize]").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password]").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parsePokerDicas(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll, .post, article, .entry").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room], .sala").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .freeroll-name, .title, h3, h4, .entry-title").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date], .data").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time], .horario").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize], .premio").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password], .senha").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseMundoPoker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll, .post, article, .entry, .tag-freeroll").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room], .sala").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .freeroll-name, .title, h3, h4, .entry-title").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date], .data").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time], .horario").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize], .premio").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password], .senha").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseCoinPokerPromotions(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".promotion-item, .promo-card, article, .freeroll, .promotion, [data-freeroll]").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room]").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .title, h3, h4, .promo-title").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date], .time").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time], .hour").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize], .value, .amount").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password], .senha").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || "sem senha",
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parsePlayFreerollsCoinPoker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr, .freeroll-row, .schedule-row, .freeroll-item").each((_, element) => {
    const row = $(element);
    const cells = row.find("td, th").toArray().map((c) => $(c).text().trim());
    if (cells.length < 3) return;

    const timeText = cells[0] || "";
    const dateText = cells[1] || "";
    const name = cells[2] || row.find(".name, .title").first().text().trim();
    const prizeText = cells[3] || row.find(".prize, .value").first().text().trim();
    const passwordText = cells[4] || row.find(".password, .code").first().text().trim();

    if (!name) return;

    const room = getRoom("CoinPoker", source.rooms);
    if (!room) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || "sem senha",
      now,
    );
    if (tournament) results.push(tournament);
  });

  const text = extractText(html);
  const lines = text.split("\n");
  for (const line of lines) {
    if (/level up freeroll/i.test(line) && (/\$\d+/i.test(line) || /\d+\s*usdt/i.test(line))) {
      const room = getRoom("CoinPoker", source.rooms);
      if (!room) continue;

      const timeMatch = line.match(/(\d{1,2}:\d{2})/);
      const dateMatch = line.match(/(\d{1,2}\/\d{1,2}\/\d{4})/);
      const prizeMatch = line.match(/(\$?\d+)/);

      const tournament = makeTournament(
        source,
        room,
        "Level Up Freeroll",
        dateMatch ? dateMatch[1] : "",
        timeMatch ? timeMatch[1] : "",
        prizeMatch ? prizeMatch[1] : "$50",
        "sem senha",
        now,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function parseFindPokerTournamentsCoinPoker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr, .schedule-row, .freeroll-row").each((_, element) => {
    const row = $(element);
    const cells = row.find("td, th").toArray().map((c) => $(c).text().trim());
    if (cells.length < 2) return;

    const timeText = cells[0] || "";
    const prizeText = cells[1] || "";
    const name = "Level Up Freeroll";

    const room = getRoom("CoinPoker", source.rooms);
    if (!room) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      timeText,
      prizeText,
      "sem senha",
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollPassRoom(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  return parseFreerollPass(html, source, now);
}

// --- Free-form text parser (Telegram / unstructured pages) ---

interface FreeformParts {
  room: PokerRoom | null;
  name: string;
  password: string | null;
  prize: string | undefined;
  buyInUsd: number | null;
  startAt: Date | undefined;
}

function extractClock(text: string): { hour: number; minute: number } | undefined {
  const m = text.match(/\b(\d{1,2})[:h](\d{2})\b/i);
  if (!m) return undefined;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return undefined;
  return { hour, minute };
}

function extractPasswordFromFreeform(text: string): string | null {
  const falseValues = new Set([
    "senha", "password", "pass", "código", "code",
    "sem", "not", "required", "freeroll", "aberto", "open",
    "none", "nopass", "nopassword", "nenhuma", "não há", "nao ha", "sem password", "no password",
    "sem senha", "a definir", "aguardando", "coming soon", "telegram", "discord",
    "ticket", "bilhete", "invite", "convite", "pending", "unknown", "tbd",
    "soon", "coming", "will", "posted", "published", "shared", "later", "available",
  ]);
  const isFalseValue = (raw: string): boolean =>
    falseValues.has(raw.trim().toLowerCase());

  const patterns = [
    // Password table cells may contain a code followed by its publication note.
    /^\s*([A-Za-z0-9]{4,20})\b(?=\s*(?:\(|[-–—,]|$))/gi,
    // Emoji key format: "🔑 : senha" or "🔑senha"
    /🔑\s*[:–-]?\s*([A-Za-z0-9]{4,20})\b/gi,
    // Label + colon: "Senha: X", "Password: X", etc.
    /(?:senha(?:\s+do\s+torneio)?|password|pass(?:word)?|passcode|pwd|pw|código(?:\s+de\s+acesso)?|(?:tournament\s+)?access\s+code|code)\s*[:–-]\s*([A-Za-z0-9]{4,20})\b/gi,
    // Label + space: "Senha X", "Password X"
    /(?:senha|password|pass(?:word)?|passcode|pwd|pw|código|code)\s+([A-Za-z0-9]{4,20})\b/gi,
    // Quoted: "X"
    /["']([A-Za-z0-9]{6,20})["']/g,
  ];
  for (const pattern of patterns) {
    for (const m of text.matchAll(pattern)) {
      const raw = m[1] ?? m[0];
      if (isFalseValue(raw)) continue;
      const pwd = validatePassword(raw);
      if (pwd) return pwd;
    }
  }
  return null;
}

function extractPrizeFromFreeform(text: string): string | undefined {
  const m =
    text.match(
      /(?:prize|premio|premiação|gtd|garantido)\s*[:–-]?\s*(?:R?\s*\$|€|£)?\s*(\d+(?:[.,]\d{3})*(?:\.\d{1,2})?)/i,
    ) ??
    text.match(/(?:R?\s*\$|€|£)\s*(\d+(?:[.,]\d{3})*(?:\.\d{1,2})?)/);
  if (!m) return undefined;
  const value = parseMoney(m[0]);
  return value == null ? undefined : `$${value}`;
}

function detectBuyIn(text: string): number | null {
  const m =
    text.match(
      /(?:buy.?in|buy-in|entrada)\s*[:–-]?\s*(?:R?\s*\$|€|£)?\s*(\d+(?:[.,]\d{1,2})?)/i,
    ) ??
    text.match(/(?:R?\s*\$|€|£)\s*0[.,]01\b/);
  if (!m) return null;
  const value = parseMoney(m[0]);
  return value == null ? null : value;
}

function extractRoomFromFreeform(text: string, allowedRooms: readonly PokerRoom[]): PokerRoom | null {
  const normalized = text.toLowerCase();
  for (const [alias, room] of Object.entries(roomAliases)) {
    if (!allowedRooms.includes(room)) continue;
    // Match room alias as a word to avoid partial false positives (e.g. "gg" inside words).
    const aliasPattern = alias
      .split(/\s+/)
      .map(escapeRegExp)
      .join("[\\s-]+");
    const regex = new RegExp(`(^|[^a-z0-9])${aliasPattern}([^a-z0-9]|$)`, "i");
    if (regex.test(normalized)) return room;
  }
  return null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripFreeformSegments(
  text: string,
  parts: { room: PokerRoom | null; password: string | null; prize: string | undefined },
): string {
  let result = text;
  // Remove room names
  if (parts.room) {
    const aliases = Object.entries(roomAliases)
      .filter(([, r]) => r === parts.room)
      .map(([a]) => a);
    for (const alias of aliases) {
      result = result.replace(new RegExp(`\\b${escapeRegExp(alias)}\\b`, "gi"), " ");
    }
  }
  // Remove password segments
  result = result.replace(/(?:senha(?:\s+do\s+torneio)?|password|pass(?:word)?|passcode|pwd|pw|código(?:\s+de\s+acesso)?|(?:tournament\s+)?access\s+code|code)\s*[:–-]\s*[A-Za-z0-9]{4,20}\b/gi, " ");
  result = result.replace(/(?:senha|password|pass(?:word)?|passcode|pwd|pw|código|code)\s+[A-Za-z0-9]{4,20}\b/gi, " ");
  result = result.replace(/["'][A-Za-z0-9]{6,20}["']/g, " ");
  // Remove prize segments
  result = result.replace(/(?:prize|premio|premiação|gtd|garantido)\s*[:–-]?\s*(?:R?\s*\$|€|£)?\s*\d+(?:[.,]\d{3})*(?:\.\d{1,2})?/gi, " ");
  result = result.replace(/(?:R?\s*\$|€|£)\s*\d+(?:[.,]\d{3})*(?:\.\d{1,2})?/g, " ");
  // Remove time segments
  result = result.replace(/\b\d{1,2}[:h]\d{2}\b/gi, " ");
  // Remove date keywords
  result = result.replace(/\b(hoje|amanhã|amanha|today|tomorrow|esta noite|tonight)\b/gi, " ");
  result = result.replace(/\b\d{1,2}[./]\d{1,2}(?:[./]\d{4})?\b/g, " ");
  result = result.replace(/\b(segunda|terça|terca|quarta|quinta|sexta|sábado|sabado|domingo)s?\b/gi, " ");
  // Remove timezone tokens
  result = result.replace(/\b(BRT|BRST|UTC|GMT|EST|EDT|PST|PDT|CET|CEST|MSK)\b/gi, " ");
  // Collapse whitespace and punctuation leftovers
  result = result.replace(/[:–|•,;-]+/g, " ");
  return result
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

function parseFreeformDate(text: string, now: Date): Date | undefined {
  const clock = extractClock(text);
  if (!clock) return undefined;

  const lower = text.toLowerCase();
  const br = brazilParts(now);
  let year = Number(br.year);
  let month = Number(br.month);
  let day = Number(br.day);

  // Detectar fuso horário anunciado no texto (ex.: "20:00 KYIV") para
  // converter o horário local desse fuso para BRT antes de gerar start_at.
  const tzMatch = text.match(
    /\b(kyiv|kiev|msk|cet|cest|brt|brst|gmt|utc|est|edt|pst|pdt)\b/i,
  );
  const timeZone = tzMatch
    ? timeZoneAliases[tzMatch[1].toLowerCase()]
    : "America/Sao_Paulo";

  // Converter horário local do fuso detectado para instante UTC.
  const toUtc = (
    y: number,
    m: number,
    d: number,
    h: number,
    mi: number,
  ): Date => zonedLocalToUtc(timeZone, y, m, d, h, mi);

  const englishDate = text.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\b/i,
  );
  if (englishDate) {
    const dateYear = Number(englishDate[3] ?? year);
    const dateMonth = new Date(`${englishDate[1]} 1, 2000`).getMonth() + 1;
    const dateDay = Number(englishDate[2]);
    let candidate = toUtc(dateYear, dateMonth, dateDay, clock.hour, clock.minute);
    if (!englishDate[3] && candidate.getTime() < now.getTime() - 7 * 86_400_000) {
      candidate = toUtc(dateYear + 1, dateMonth, dateDay, clock.hour, clock.minute);
    }
    return candidate;
  }

  // Absolute date: 27/11 or 27/11/2026
  const abs = text.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?\b/);
  if (abs) {
    day = Number(abs[1]);
    month = Number(abs[2]);
    year = abs[3] ? Number(abs[3]) : year;
    return toUtc(year, month, day, clock.hour, clock.minute);
  } else if (/(amanhã|amanha|tomorrow)\b/.test(lower)) {
    day += 1;
    return toUtc(year, month, day, clock.hour, clock.minute);
  } else if (/(segunda|monday)\b/.test(lower)) {
    const target = 1;
    let days = (target - new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 7) % 7 || 7;
    day += days;
    return toUtc(year, month, day, clock.hour, clock.minute);
  } else if (/(terça|terca|tuesday)\b/.test(lower)) {
    const target = 2;
    let days = (target - new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 7) % 7 || 7;
    day += days;
    return toUtc(year, month, day, clock.hour, clock.minute);
  } else if (/(quarta|wednesday)\b/.test(lower)) {
    const target = 3;
    let days = (target - new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 7) % 7 || 7;
    day += days;
    return toUtc(year, month, day, clock.hour, clock.minute);
  } else if (/(quinta|thursday)\b/.test(lower)) {
    const target = 4;
    let days = (target - new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 7) % 7 || 7;
    day += days;
    return toUtc(year, month, day, clock.hour, clock.minute);
  } else if (/(sexta|friday)\b/.test(lower)) {
    const target = 5;
    let days = (target - new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 7) % 7 || 7;
    day += days;
    return toUtc(year, month, day, clock.hour, clock.minute);
  } else if (/(sábado|sabado|saturday)\b/.test(lower)) {
    const target = 6;
    let days = (target - new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 7) % 7 || 7;
    day += days;
    return toUtc(year, month, day, clock.hour, clock.minute);
  } else if (/(domingo|sunday)\b/.test(lower)) {
    const target = 0;
    let days = (target - new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 7) % 7 || 7;
    day += days;
    return toUtc(year, month, day, clock.hour, clock.minute);
  } else {
    // Default to today; if the clock time already passed, move to tomorrow.
    const candidate = toUtc(year, month, day, clock.hour, clock.minute);
    if (candidate.getTime() < now.getTime()) {
      day += 1;
    }
    return toUtc(year, month, day, clock.hour, clock.minute);
  }
}

function parseFreeformFreerollText(
  text: string,
  now: Date,
  allowedRooms: readonly PokerRoom[],
): FreeformParts {
  const room = extractRoomFromFreeform(text, allowedRooms);
  const password = extractPasswordFromFreeform(text);
  const prize = extractPrizeFromFreeform(text);
  const buyInUsd = detectBuyIn(text);
  const startAt = parseFreeformDate(text, now);
  const name = stripFreeformSegments(text, { room, password, prize }) || "Freeroll";
  return { room, name, password, prize, buyInUsd, startAt };
}

// Optional LLM fallback for free-form Telegram messages. Only used when
// LLM_API_KEY is configured; otherwise the deterministic parser above is used.
async function extractFreerollWithLLM(
  text: string,
  now: Date,
): Promise<FreeformParts | null> {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) return null;
  const baseUrl = (process.env.LLM_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.LLM_MODEL ?? "gpt-4o-mini";

  const prompt = [
    "Extract the poker freeroll from this free-form message as JSON only.",
    `Fields: room (poker room name), tournament_name, password, prize, date (YYYY-MM-DD), time (HH:MM), buy_in. Current date (BRT): ${now.toISOString()}.`,
    "If a field is not present, use null. Do not invent passwords.",
    `Message: ${text.slice(0, 3000)}`,
  ].join("\n");

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 400,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;
    const body = await response.json();
    const content = body?.choices?.[0]?.message?.content;
    if (!content) return null;
    const repaired = content.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    const parsed = JSON.parse(repaired);
    const startAt = parsed.date && parsed.time
      ? brazilLocalToUtc(
          Number(parsed.date.slice(0, 4)),
          Number(parsed.date.slice(5, 7)),
          Number(parsed.date.slice(8, 10)),
          Number(parsed.time.slice(0, 2)),
          Number(parsed.time.slice(3, 5)),
        )
      : undefined;
    return {
      room: parsed.room ?? null,
      name: parsed.tournament_name ?? "",
      password: validatePassword(parsed.password) ?? null,
      prize: parsed.prize ? `$${parseMoney(String(parsed.prize)) ?? 0}` : undefined,
      buyInUsd: parsed.buy_in == null ? null : Number(parsed.buy_in),
      startAt,
    };
  } catch {
    return null;
  }
}

function parseTelegramPreview(
  html: string,
  source: ScraperSource,
  now = new Date(),
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".tgme_channel_message").each((_, element) => {
    const message = $(element);
    const textEl = message.find(".tgme_channel_message_text");
    const text = textEl.text().replace(/\s+/g, " ").trim();
    if (!text) return;

    const timeAttr = message.find("time[datetime]").attr("datetime");
    const messageAt = timeAttr ? new Date(timeAttr) : now;

    const allowed = source.rooms.length ? source.rooms : (POKER_ROOMS as readonly PokerRoom[]);

    async function build(): Promise<ScrapedTournament | undefined> {
      let parts = parseFreeformFreerollText(text, messageAt, allowed);
      // LLM fallback when the deterministic parser found nothing usable.
      if (!parts.room && !parts.password && !parts.startAt) {
        const llm = await extractFreerollWithLLM(text, messageAt);
        if (llm) parts = llm;
      }
      if (!parts.startAt || !parts.name) return undefined;
      return makeTournament(
        source,
        parts.room ?? "GGPoker",
        parts.name,
        "",
        "",
        parts.prize,
        parts.password ?? undefined,
        messageAt,
        parts.startAt,
        parts.buyInUsd,
      );
    }

    // Fire-and-forget style is not safe here; collect promises and resolve below.
    void build().then((tournament) => {
      if (tournament) results.push(tournament);
    });
  });

  // The cheerio loop is synchronous; the LLM fallback is async. To keep results
  // deterministic we run the async builds in sequence below instead.
  return results;
}

async function parseTelegramPreviewAsync(
  html: string,
  source: ScraperSource,
  now = new Date(),
): Promise<ScrapedTournament[]> {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  for (const element of $(".tgme_channel_message").toArray()) {
    const message = $(element);
    const textEl = message.find(".tgme_channel_message_text");
    const text = textEl.text().replace(/\s+/g, " ").trim();
    if (!text) continue;

    const timeAttr = message.find("time[datetime]").attr("datetime");
    const messageAt = timeAttr ? new Date(timeAttr) : now;

    const allowed = source.rooms.length ? source.rooms : (POKER_ROOMS as readonly PokerRoom[]);

    let parts = parseFreeformFreerollText(text, messageAt, allowed);
    if (!parts.room && !parts.password && !parts.startAt) {
      const llm = await extractFreerollWithLLM(text, messageAt);
      if (llm) parts = llm;
    }
    if (!parts.startAt || !parts.name) continue;

    const tournament = makeTournament(
      source,
      parts.room ?? "GGPoker",
      parts.name,
      "",
      "",
      parts.prize,
      parts.password ?? undefined,
      messageAt,
      parts.startAt,
      parts.buyInUsd,
    );
    if (tournament) results.push(tournament);
  }

  return results;
}

function parseCardschatPT(
  html: string,
  source: ScraperSource,
  now = new Date(),
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  // CardChat PT lists freerolls in article/card blocks with room, name, date,
  // time, prize and (sometimes) password. Try structured selectors first.
  $("article, .freeroll, .tournament, .card, .post, .item, li").each((_, element) => {
    const card = $(element);
    const text = card.text().replace(/\s+/g, " ").trim();
    if (!text || text.length < 5) return;

    const room = extractRoomFromFreeform(text, source.rooms);
    if (!room) return;

    const clock = extractClock(text);
    if (!clock) return;

    // Use the card's own date if present, else infer from free text.
    let dateEl = card.find("time[datetime]").attr("datetime");
    const startAt = dateEl ? new Date(dateEl) : parseFreeformDate(text, now);
    if (!startAt) return;

    const password = extractPasswordFromFreeform(text);
    const prize = extractPrizeFromFreeform(text);
    const buyInUsd = detectBuyIn(text);
    const name = stripFreeformSegments(text, { room, password, prize }) || "Freeroll";

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prize,
      password ?? undefined,
      now,
      startAt,
      buyInUsd,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseCardschatFreerolls(
  html: string,
  source: ScraperSource,
  now = new Date(),
): ScrapedTournament[] {
  return parseCardschatPT(html, source, now);
}

export async function parseSourceHtml(
  html: string,
  source: ScraperSource,
  now = new Date(),
): Promise<ScrapedTournament[]> {
  switch (source.format) {
    case "freerolls-brasil":
      return parseBrazilCards(html, source, now);
    case "labeled-posts":
      return parseLabeledPosts(html, source, now);
    case "acr-official-schedule":
      return parseAcrOfficialSchedule(html, source, now);
    case "cardmates-daily":
      return parseCardmatesDaily(html, source, now);
    case "cardmates-weekly":
      return parseCardmatesWeekly(html, source, now);
    case "password-cards":
      return parsePasswordCards(html, source, now);
    case "freerollpass":
      return parseFreerollPass(html, source, now);
    case "suprema-public-schedule":
      return parseSupremaSchedule(html, source, now);
    case "freerollsdb":
      return parseFreerollsDb(html, source, now);
    case "freeroll-today":
      return parseFreerollToday(html, source, now);
    case "freeroll-tracker":
      return parseFreerollTracker(html, source, now);
    case "pokernews":
      return parsePokerNews(html, source, now);
    case "rakeback":
      return parseRakeback(html, source, now);
    case "universal-poker":
      return parseUniversalPoker(html, source, now);
    case "raketherake":
      return parseRakeTheRake(html, source, now);
    case "freerollpass-room":
      return parseFreerollPassRoom(html, source, now);
    case "ipoker-network":
      return parseIpokerNetwork(html, source, now);
    case "partypoker-hourly":
      return parsePartyPokerHourly(html, source, now);
    case "partypoker-free-to-play":
      return parsePartyPokerFreeToPlay(html, source, now);
    case "gipsyteam":
      return parseGipsyTeam(html, source, now);
    case "freerollpasswords-com":
      return parseFreerollPasswordsCom(html, source, now);
    case "pokerfreerollpasswords":
      return parsePokerFreerollPasswords(html, source, now);
    case "worldpokerdeals":
      return parseWorldPokerDeals(html, source, now);
    case "anygamesir":
      return parseAnyGamesir(html, source, now);
    case "pokerdicas":
      return parsePokerDicas(html, source, now);
    case "mundopoker":
      return parseMundoPoker(html, source, now);
    case "coinpoker-promotions":
      return parseCoinPokerPromotions(html, source, now);
    case "playfreerolls-coinpoker":
      return parsePlayFreerollsCoinPoker(html, source, now);
    case "findpokertournaments-coinpoker":
      return parseFindPokerTournamentsCoinPoker(html, source, now);
    case "telegram-preview":
      return parseTelegramPreviewAsync(html, source, now);
    case "cardschat-pt":
      return parseCardschatPT(html, source, now);
    case "cardschat-freerolls":
      return parseCardschatFreerolls(html, source, now);
    case "discovered-source":
      return parseDiscoveredSource(html, source, now);
  }
  return [];
}

function parseDiscoveredSource(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  // Discover sources are free-form HTML. Use the same deterministic text
  // parser as Telegram preview: extract room, name, password, time from text.
  const allowed = source.rooms.length ? source.rooms : (POKER_ROOMS as readonly PokerRoom[]);

  $.root()
    .find("article, tr, .freeroll, .tournament, .event, .card, .post, .item, [data-tournament], li, p, div")
    .each((_, element) => {
      const card = $(element);
      const cells = card.find("td, th").toArray();
      const text = (cells.length
        ? cells.map((cell) => $(cell).text().trim()).join(" | ")
        : card.text()
      ).replace(/\s+/g, " ").trim();
      if (!text || text.length < 5) return;

      const room = extractRoomFromFreeform(text, allowed);
      if (!room) return;

      const clock = extractClock(text);
      if (!clock) return;

      const startAt = parseFreeformDate(text, now);
      if (!startAt) return;

      const password = extractPasswordFromFreeform(text);
      const prize = extractPrizeFromFreeform(text);
      const buyInUsd = detectBuyIn(text);
      const name = stripFreeformSegments(text, { room, password, prize }) || "Freeroll";

      const tournament = makeTournament(
        source,
        room,
        name,
        "",
        "",
        prize,
        password ?? undefined,
        now,
        startAt,
        buyInUsd,
      );
      if (tournament) results.push(tournament);
    });

  return results;
}

function mergeTournament(
  current: ScrapedTournament,
  incoming: ScrapedTournament,
): ScrapedTournament {
  const useIncomingPassword =
    Boolean(incoming.password?.trim()) &&
    passwordStatusRank[incoming.password_status] >=
      passwordStatusRank[current.password_status];

  return {
    ...current,
    guaranteed_usd: incoming.guaranteed_usd ?? current.guaranteed_usd,
    buy_in_usd: incoming.buy_in_usd ?? current.buy_in_usd,
    password: useIncomingPassword ? incoming.password : current.password,
    password_status: useIncomingPassword
      ? incoming.password_status
      : current.password_status,
    source_name: useIncomingPassword ? incoming.source_name : current.source_name,
    source_url: useIncomingPassword ? incoming.source_url : current.source_url,
    updated_at: incoming.updated_at,
  };
}

// --- Recurring tournament matching ---

export interface RecurringPattern {
  id: string;
  room: PokerRoom | null;
  canonicalName: string;
  namePatterns: RegExp[];
  windowMinutes?: number;
}

// Extensible registry of recurring freeroll events. New events can be added
// here so that new occurrences are recognized and their passwords matched
// automatically by the pipeline.
export const RECURRING_TOURNAMENTS: RecurringPattern[] = [
  {
    id: "anygamesir",
    room: null,
    canonicalName: "AnyGameSir Freeroll",
    namePatterns: [/anygamesir/i, /any\s*game\s*sir/i],
  },
  {
    id: "coinpoker-level-up",
    room: "CoinPoker",
    canonicalName: "CoinPoker Level Up Freeroll",
    namePatterns: [/level\s*up/i, /coinpoker\s*.{0,20}level/i, /level\s*.{0,20}coinpoker/i],
  },
  {
    id: "ggpoker-community",
    room: "GGPoker",
    canonicalName: "GGPoker Community Freeroll",
    namePatterns: [/ggpoker.{0,30}community/i, /community.{0,30}ggpoker/i],
  },
  {
    id: "raketherake",
    room: null,
    canonicalName: "RakeTheRake Freeroll",
    namePatterns: [/rake\s*the\s*rake/i, /raketherake/i],
  },
  {
    id: "worldpokerdeals",
    room: null,
    canonicalName: "Worldpokerdeals Freeroll",
    namePatterns: [/world\s*poker\s*deals/i, /worldpokerdeals/i],
  },
  // WPT Global recurring freerolls whose passwords are published by partner
  // portals and Telegram channels. Room-scoped so WPT and GGPoker homonyms
  // never share a password bucket.
  {
    id: "wpt-cardschat-100",
    room: "WPT",
    canonicalName: "CardsChat $100 Bronze/Silver/Platinum Level Freeroll",
    namePatterns: [/cardschat\s*.{0,40}(?:bronze|silver|platinum)/i, /(?:bronze|silver|platinum).{0,40}cardschat/i],
  },
  {
    id: "wpt-pokerwired",
    room: "WPT",
    canonicalName: "PokerWired Freeroll",
    namePatterns: [/pokerwired/i],
  },
  {
    id: "wpt-canadianpoker",
    room: "WPT",
    canonicalName: "CanadianPoker Freeroll",
    namePatterns: [/canadianpoker/i],
  },
  {
    id: "wpt-worldpokerdeals",
    room: "WPT",
    canonicalName: "Worldpokerdeals Exclusive Freeroll (WPT)",
    namePatterns: [/worldpokerdeals/i],
  },
  // GGPoker recurring freerolls whose passwords circulate on Telegram and
  // partner portals (times may be published in KYIV/UTC and must be BRT).
  {
    id: "ggpoker-reddit-community",
    room: "GGPoker",
    canonicalName: "GGPoker Reddit Community Freeroll",
    namePatterns: [/(?:ggpoker\s*.{0,40}reddit|reddit\s*.{0,40}ggpoker)/i],
  },
  {
    id: "ggpoker-cchat-freebuy",
    room: "GGPoker",
    canonicalName: "CChat $100 Freebuy",
    namePatterns: [/(?:cardschat|cchat)\s*.{0,40}freebuy|freebuy\s*.{0,40}(?:cardschat|cchat)/i],
  },
  {
    id: "ggpoker-pokerdicas-6max",
    room: "GGPoker",
    canonicalName: "PokerDicas 6-Max Hyper Freeroll",
    namePatterns: [/pokerdicas/i],
  },
];

function matchesRecurringPattern(
  tournament: Pick<ScrapedTournament, "room" | "name">,
  pattern: RecurringPattern,
): boolean {
  if (pattern.room && tournament.room !== pattern.room) return false;
  const normalized = normalizeTournamentName(tournament.name);
  const original = tournament.name.toLowerCase();
  return pattern.namePatterns.some((re) => re.test(normalized) || re.test(original));
}

function findDirectRecurringPattern(
  tournament: Pick<ScrapedTournament, "room" | "name">,
): RecurringPattern | undefined {
  const matches = RECURRING_TOURNAMENTS.filter((pattern) =>
    matchesRecurringPattern(tournament, pattern),
  );
  return matches.find((pattern) => pattern.id !== "ggpoker-community") ?? matches[0];
}

export interface HistoricalRecurringOccurrence {
  room: string | null;
  name: string | null;
  start_at: string | null;
  password: string | null;
  password_status: PasswordStatus | null;
  entry_type: EntryType | null;
  source_name: string | null;
  source_url: string | null;
}

function recurringVariant(pattern: RecurringPattern, name: string): string {
  if (pattern.id === "ggpoker-community") return normalizeTournamentName(name);
  if (pattern.id === "wpt-cardschat-100") {
    return name.match(/\b(bronze|silver|platinum)\b/i)?.[1]?.toLowerCase() ?? "unspecified";
  }
  return "";
}

function brazilWeekdayAndHour(date: Date): { weekday: number; hour: number } {
  const brt = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return { weekday: brt.getUTCDay(), hour: brt.getUTCHours() };
}

function findRecurringPattern(
  tournament: Pick<ScrapedTournament, "room" | "name">,
  historicalAliases: ReadonlyMap<string, string>,
): RecurringPattern | undefined {
  const directMatch = findDirectRecurringPattern(tournament);
  if (directMatch) return directMatch;

  if (!tournament.room) return undefined;
  const normalized = normalizeTournamentName(tournament.name);
  const patternId = historicalAliases.get(`${tournament.room}|${normalized}`);
  return patternId
    ? RECURRING_TOURNAMENTS.find((pattern) => pattern.id === patternId)
    : undefined;
}

function brazilDateKey(date: Date): string {
  // Brazil is UTC-3 (DST suspended since 2019). Shift the UTC instant back
  // 3 hours to obtain the Brazil calendar date, independent of local TZ.
  const brtMs = date.getTime() - 3 * 60 * 60 * 1000;
  const br = new Date(brtMs);
  const y = br.getUTCFullYear();
  const m = br.getUTCMonth() + 1;
  const d = br.getUTCDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function brazilHourBucket(date: Date): number {
  // BRT hour = UTC hour shifted back 3 hours, wrapped to 0..23.
  return ((date.getUTCHours() - 3 + 24) % 24);
}

/**
 * Associates passwords found for one occurrence of a recurring tournament with
 * other occurrences of the same event in the same Brazil day / hour window.
 * Matching is done by normalized tournament name + room + BRT date/hour bucket,
 * so the same event reported by different sources (e.g. Telegram vs site card)
 * shares the password even if the raw name text differs ("AnyGameSir" vs
 * "AnyGameSir.com $250 GTD") or the time was published in another timezone
 * (e.g. KYIV converted to BRT).
 * Mutates the tournaments in place and returns how many passwords were filled.
 * Never overwrites a tournament that already has a password.
 */
export function applyRecurringTournamentMatching(
  tournaments: ScrapedTournament[],
  historicalOccurrences: readonly HistoricalRecurringOccurrence[] = [],
  now = new Date(),
): { passwordsMatched: number } {
  const historicalAliases = new Map<string, string>();
  for (const occurrence of historicalOccurrences) {
    if (!occurrence.room || !occurrence.name) continue;
    const room = normalizeRoom(occurrence.room, POKER_ROOMS);
    if (!room) continue;
    const pattern = findDirectRecurringPattern({
      room,
      name: occurrence.name,
    });
    const normalized = normalizeTournamentName(occurrence.name);
    if (pattern && normalized) {
      historicalAliases.set(`${room}|${normalized}`, pattern.id);
    }
  }

  const groups = new Map<string, ScrapedTournament[]>();

  for (const tournament of tournaments) {
    const pattern = findRecurringPattern(tournament, historicalAliases);
    if (!pattern) continue;

    const room = tournament.room ?? "";
    const startAt = new Date(tournament.start_at);
    if (!Number.isFinite(startAt.getTime())) continue;
    const variant = recurringVariant(pattern, tournament.name);
    const key = `${pattern.id}|${variant}|${room}|${brazilDateKey(startAt)}|${brazilHourBucket(startAt)}`;
    const bucket = groups.get(key);
    if (bucket) bucket.push(tournament);
    else groups.set(key, [tournament]);
  }

  const historicalPasswords = new Map<string, HistoricalRecurringOccurrence[]>();
  const maxHistoricalAgeMs = 14 * 24 * 60 * 60_000;
  for (const occurrence of historicalOccurrences) {
    if (
      !occurrence.room ||
      !occurrence.name ||
      occurrence.password_status !== "available" ||
      occurrence.entry_type !== "password" ||
      !validatePassword(occurrence.password)
    ) {
      continue;
    }

    const room = normalizeRoom(occurrence.room, POKER_ROOMS);
    const historicalStart = occurrence.start_at
      ? new Date(occurrence.start_at)
      : undefined;
    if (
      !room ||
      !historicalStart ||
      !Number.isFinite(historicalStart.getTime()) ||
      historicalStart.getTime() >= now.getTime() ||
      now.getTime() - historicalStart.getTime() > maxHistoricalAgeMs
    ) {
      continue;
    }

    const pattern = findDirectRecurringPattern({ room, name: occurrence.name });
    if (!pattern) continue;

    const { weekday, hour } = brazilWeekdayAndHour(historicalStart);
    const key = `${pattern.id}|${recurringVariant(pattern, occurrence.name)}|${room}|${weekday}|${hour}`;
    const matches = historicalPasswords.get(key);
    if (matches) matches.push(occurrence);
    else historicalPasswords.set(key, [occurrence]);
  }

  let passwordsMatched = 0;
  for (const group of groups.values()) {
    const withPassword = group.filter(
      (t) =>
        t.password_status === "available" &&
        validatePassword(t.password) !== null,
    );
    const without = group.filter((t) => !Boolean(t.password?.trim()));
    if (withPassword.length === 0 || without.length === 0) continue;

    const best = withPassword.sort(
      (a, b) =>
        passwordStatusRank[b.password_status ?? "unknown"] -
        passwordStatusRank[a.password_status ?? "unknown"],
    )[0];

    for (const target of without) {
      // Never overwrite a password that is already filled.
      if (target.password?.trim()) continue;
      target.password = validatePassword(best.password);
      target.password_status = "available";
      target.source_name = best.source_name;
      target.source_url = best.source_url;
      target.updated_at = best.updated_at;
      passwordsMatched += 1;
    }
  }

  for (const group of groups.values()) {
    const targets = group.filter((tournament) => !tournament.password?.trim());
    if (targets.length === 0) continue;

    const representative = targets[0];
    const pattern = findRecurringPattern(representative, historicalAliases);
    if (!pattern) continue;
    const startAt = new Date(representative.start_at);
    if (!Number.isFinite(startAt.getTime())) continue;

    const { weekday, hour } = brazilWeekdayAndHour(startAt);
    const key = `${pattern.id}|${recurringVariant(pattern, representative.name)}|${representative.room}|${weekday}|${hour}`;
    const priorPasswords = historicalPasswords.get(key);
    if (
      !priorPasswords?.length ||
      startAt.getTime() < now.getTime() - LATE_REG_WINDOW_MS
    ) {
      continue;
    }

    const compatible = priorPasswords
      .filter((occurrence) => {
        const previousStart = new Date(occurrence.start_at!);
        const daysBetween = Math.round(
          (startAt.getTime() - previousStart.getTime()) / (24 * 60 * 60_000),
        );
        return daysBetween >= 6 && daysBetween <= 14 && daysBetween % 7 === 0;
      })
      .sort(
        (a, b) =>
          Date.parse(b.start_at!) - Date.parse(a.start_at!),
      );
    const previous = compatible[0];
    const password = validatePassword(previous?.password);
    if (!previous || !password) continue;

    for (const target of targets) {
      if (target.password?.trim()) continue;
      target.password = password;
      target.password_status = "available";
      target.entry_type = "password";
      target.source_name = previous.source_name ?? target.source_name;
      target.source_url = previous.source_url ?? target.source_url;
      passwordsMatched += 1;
    }
  }

  return { passwordsMatched };
}

/**
 * Gerador de torneios recorrentes abertos (sem senha).
 *
 * Produz ocorrências determinísticas dos freerolls recorrentes que devem
 * aparecer na agenda diária e semanal independentemente do scraping, com
 * horários em BRT convertidos para UTC. São re-gerados a cada varredura, e
 * os ids são estáveis por ocorrência (sala + nome + início), então o upsert
 * os atualiza sem duplicar e nunca apaga senhas já salvas.
 */
export interface RecurringTournamentSpec {
  room: PokerRoom;
  name: string;
  prizeText: string;
  buyInUsd: number | null;
  schedule: "hourly" | "daily-17" | "weekly-sunday-17" | "weekly-monday-19";
}

const RECURRING_OPEN_TOURNAMENTS: RecurringTournamentSpec[] = [
  {
    room: "PartyPoker",
    name: "Free To Play - Round The Clock: $20 Gtd",
    prizeText: "$20.13",
    buyInUsd: 0,
    schedule: "hourly",
  },
  {
    room: "PartyPoker",
    name: "All-in or Fold Daily Freeroll: $200 Gtd",
    prizeText: "$200.20",
    buyInUsd: 0,
    schedule: "daily-17",
  },
  {
    room: "PartyPoker",
    name: "Sunday Party Freeroll: $2,000 Gtd in tickets",
    prizeText: "$2,000 em tickets",
    buyInUsd: 0,
    schedule: "weekly-sunday-17",
  },
  {
    room: "CoinPoker",
    name: "Level Up Freeroll",
    prizeText: "$5",
    buyInUsd: 0,
    schedule: "hourly",
  },
  {
    room: "GGPoker",
    name: "Super Segundas GGPoker",
    prizeText: "$1,000 GTD (tickets)",
    buyInUsd: 0,
    schedule: "weekly-monday-19",
  },
];

const RECURRING_SOURCE: ScraperSource = {
  name: "Gerador de torneios recorrentes",
  url: "internal://recurring-tournaments",
  rooms: ["PartyPoker", "CoinPoker", "GGPoker"],
  format: "labeled-posts",
  allowNoPassword: true,
};

export function generateRecurringTournaments(now: Date = new Date()): ScrapedTournament[] {
  const results: ScrapedTournament[] = [];
  const br = brazilParts(now);
  // 00:00 do dia atual em BRT, expresso como instante UTC (03:00 UTC, pois o
  // Brasil está em UTC-3 sem horário de verão desde 2019). Isso mantém o dia
  // civil e o dia da semana em BRT alinhados aos campos UTC do instante.
  const baseUtc = Date.UTC(Number(br.year), Number(br.month) - 1, Number(br.day), 3, 0);

  const lookaheadDaysBySchedule: Record<string, number> = {
    hourly: 2,
    "daily-17": 7,
    "weekly-sunday-17": 7,
    "weekly-monday-19": 7,
  };

  for (const spec of RECURRING_OPEN_TOURNAMENTS) {
    const lookahead = lookaheadDaysBySchedule[spec.schedule];
    const hours =
      spec.schedule === "hourly" ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23] : [];

    for (let offset = 0; offset <= lookahead; offset++) {
      const dayMs = baseUtc + offset * 24 * 60 * 60_000;
      const day = new Date(dayMs);
      const year = day.getUTCFullYear();
      const month = day.getUTCMonth() + 1;
      const date = day.getUTCDate();
      const weekday = day.getUTCDay(); // igual ao dia da semana em BRT

      if (spec.schedule === "weekly-sunday-17" && weekday !== 0) continue;
      if (spec.schedule === "weekly-monday-19" && weekday !== 1) continue;

      const hourList =
        spec.schedule === "daily-17"
          ? [17]
          : spec.schedule === "weekly-sunday-17"
            ? [17]
            : spec.schedule === "weekly-monday-19"
              ? [19]
              : hours;
      for (const hour of hourList) {
        const startAt = brazilLocalToUtc(year, month, date, hour, 0);
        const tournament = makeTournament(
          RECURRING_SOURCE,
          spec.room,
          spec.name,
          "",
          "",
          spec.prizeText,
          "sem senha",
          now,
          startAt,
          spec.buyInUsd,
        );
        if (tournament) results.push(tournament);
      }
    }
  }

  return results;
}

export async function parsePublicTournamentPages(
  pages: { url: string; html: string }[],
  now = new Date(),
) {
  const sourceByUrl = new Map(
    sources
      .filter((source) => ["freerollpass", "freerollsdb", "freeroll-today", "freeroll-tracker", "cardmates-weekly", "gipsyteam", "freerollpasswords-com", "pokerfreerollpasswords", "worldpokerdeals", "anygamesir", "pokerdicas", "mundopoker", "cardmates-daily", "coinpoker-promotions", "playfreerolls-coinpoker", "findpokertournaments-coinpoker"].includes(source.format))
      .map((source) => [source.url, source]),
  );
  const collected = new Map<string, ScrapedTournament>();
  const outcomes: SourceOutcome[] = [];

  for (const page of pages) {
    const source = sourceByUrl.get(page.url);
    if (!source) continue;
    const tournaments = await parseSourceHtml(page.html, source, now);
    for (const tournament of tournaments) {
      const current = collected.get(tournament.id);
      collected.set(tournament.id, current ? mergeTournament(current, tournament) : tournament);
    }
    outcomes.push({ source: source.url, records: tournaments.length });
  }

  const allTournaments = [...collected.values()];
  const { passwordsMatched } = applyRecurringTournamentMatching(allTournaments);

  console.log(
    JSON.stringify({
      event: "parse-public-tournament-pages-complete",
      pagesScanned: pages.length,
      recordsTotal: allTournaments.length,
      passwordsMatched,
    }),
  );

  return {
    tournaments: allTournaments.sort(
      (a, b) => Date.parse(a.start_at) - Date.parse(b.start_at),
    ),
    outcomes,
  };
}

/**
 * Busca fontes descobertas dinamicamente (via Discovery Engine, Brave Search,
 * etc.) que estão ativas e precisam ser verificadas. Converte cada uma em um
 * ScraperSource com format "discovered-source" para que sejam raspadas e
 * parseadas pelo parser determinístico de texto livre.
 *
 * Isso permite que o sistema encontre freerolls em novas fontes sem depender
 * apenas da lista estática de `sources`.
 */
export function getDiscoveredSourceCheckState(
  currentFailureCount: number,
  checkIntervalMinutes: number,
  success: boolean,
  now = new Date(),
) {
  const interval = Number.isFinite(checkIntervalMinutes)
    ? Math.max(15, Math.min(24 * 60, checkIntervalMinutes))
    : 60;
  const failureCount = success ? 0 : Math.max(0, currentFailureCount) + 1;
  const delayMinutes = success
    ? interval
    : Math.min(24 * 60, interval * 2 ** Math.min(failureCount - 1, 5));

  return {
    failureCount,
    status: !success && failureCount >= 5 ? "quarantined" : "active",
    nextCheckAt: new Date(now.getTime() + delayMinutes * 60_000).toISOString(),
  };
}

async function readHtmlWithLimit(response: Response, maxBytes = 1_000_000): Promise<string> {
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new Error("HTML response exceeds the discovery size limit.");
  }
  if (!response.body) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = "";
  let bytesRead = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        html += decoder.decode();
        return html;
      }
      bytesRead += value.byteLength;
      if (bytesRead > maxBytes) {
        await reader.cancel();
        throw new Error("HTML response exceeds the discovery size limit.");
      }
      html += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

async function fetchDiscoveredHtml(url: string): Promise<string> {
  if (!isPublicWebUrl(url)) throw new Error("Source URL is not a public HTTP(S) URL.");

  const response = await fetch(url, {
    cache: "no-store",
    redirect: "manual",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
      Accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(4_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType && !/text\/html|application\/xhtml\+xml/i.test(contentType)) {
    throw new Error(`Unsupported content type: ${contentType.slice(0, 80)}`);
  }
  return readHtmlWithLimit(response);
}

async function fetchDiscoveredSources(
  now: Date,
  collected: Map<string, ScrapedTournament>,
  outcomes: SourceOutcome[],
): Promise<void> {
  let supabase: ReturnType<typeof import("./supabase").getSupabase> | null = null;
  try {
    const { getSupabase } = await import("./supabase");
    supabase = getSupabase();
  } catch {
    // Supabase not configured or server-only module unavailable in tests;
    // skip dynamic source discovery.
    return;
  }

  const { data: sources, error } = await supabase
    .from("discovered_sources")
    .select("*")
    .in("status", ["active", "failed", "quarantined"])
    .lte("next_check_at", now.toISOString())
    .order("relevance_score", { ascending: false })
    .limit(8)
    .abortSignal(AbortSignal.timeout(2_000));

  if (error || !sources) {
    console.error("Failed to fetch discovered sources:", error?.message);
    return;
  }

  let candidateFetchBudget = 6;
  await Promise.all(
    sources.map(async (row) => {
      let success = false;
      let recordCount = 0;
      try {
        const source: ScraperSource = {
          name: `Descoberta: ${row.domain}`,
          url: row.url,
          rooms: (POKER_ROOMS as readonly PokerRoom[]),
          format: "discovered-source",
        };

        const pages = [{ url: row.url, html: await fetchDiscoveredHtml(row.url) }];
        const candidates = findDiscoveredCandidateLinks(pages[0].html, row.url, 2);
        for (const candidate of candidates) {
          if (candidateFetchBudget <= 0) break;
          candidateFetchBudget -= 1;

          try {
            const candidateUrl = new URL(candidate.url);
            const { error: candidateUpsertError } = await supabase
              .from("discovered_sources")
              .upsert(
                {
                  url: candidate.url,
                  domain: candidateUrl.hostname.replace(/^www\./i, ""),
                  source_type: "web",
                  discovery_origin: `expansion:${row.id}`,
                  relevance_score: candidate.score,
                  status: "active",
                  next_check_at: new Date(now.getTime() + 5 * 60_000).toISOString(),
                  check_interval_minutes: 60,
                  failure_count: 0,
                  metadata: { parent_url: row.url, candidate_score: candidate.score },
                  updated_at: now.toISOString(),
                },
                { onConflict: "url", ignoreDuplicates: true },
              );
            if (candidateUpsertError) {
              console.warn("Could not persist discovered candidate:", candidateUpsertError.message);
            }

            pages.push({ url: candidate.url, html: await fetchDiscoveredHtml(candidate.url) });
          } catch (candidateError) {
            outcomes.push({
              source: candidate.url,
              records: 0,
              error: candidateError instanceof Error ? candidateError.message : "Erro desconhecido",
            });
          }
        }

        for (const page of pages) {
          const tournaments = await parseSourceHtml(page.html, { ...source, url: page.url }, now);
          recordCount += tournaments.length;
          for (const tournament of tournaments) {
            const current = collected.get(tournament.id);
            collected.set(
              tournament.id,
              current ? mergeTournament(current, tournament) : tournament,
            );
          }
        }
        success = true;
        outcomes.push({ source: row.url, records: recordCount });
      } catch (error) {
        outcomes.push({
          source: row.url,
          records: 0,
          error: error instanceof Error ? error.message : "Erro desconhecido",
        });
      } finally {
        const checkState = getDiscoveredSourceCheckState(
          Number(row.failure_count) || 0,
          Number(row.check_interval_minutes) || 60,
          success,
          now,
        );
        const { error: updateError } = await supabase
          .from("discovered_sources")
          .update({
            last_checked_at: now.toISOString(),
            next_check_at: checkState.nextCheckAt,
            failure_count: checkState.failureCount,
            status: checkState.status,
            updated_at: now.toISOString(),
          })
          .eq("id", row.id);
        if (updateError) {
          console.warn("Could not update discovered source check state:", updateError.message);
        }
      }
    }),
  );
}

async function fetchHistoricalRecurringOccurrences(
  now: Date,
): Promise<HistoricalRecurringOccurrence[]> {
  try {
    const { getSupabase } = await import("./supabase");
    const { data, error } = await getSupabase()
      .from("tournaments")
      .select(
        "room, name, start_at, password, password_status, entry_type, source_name, source_url",
      )
      .in("room", ["GGPoker", "WPT"])
      .eq("password_status", "available")
      .eq("entry_type", "password")
      .gte("start_at", new Date(now.getTime() - 14 * 86_400_000).toISOString())
      .lt("start_at", now.toISOString())
      .order("start_at", { ascending: false })
      .limit(500)
      .abortSignal(AbortSignal.timeout(2_000));
    if (error) {
      console.warn("Could not load recurring tournament history:", error.message);
      return [];
    }
    return (data ?? []) as HistoricalRecurringOccurrence[];
  } catch (error) {
    console.warn(
      "Recurring tournament history is unavailable:",
      error instanceof Error ? error.message : String(error),
    );
    return [];
  }
}

export async function collectTournaments(now = new Date()) {
  const outcomes: SourceOutcome[] = [];
  const collected = new Map<string, ScrapedTournament>();
  let staticCandidateFetchBudget = 3;

  try {
    await Promise.all(
      sources.map(async (source) => {
        try {
          const response = await fetch(source.url, {
            cache: "no-store",
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
              "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
            },
            signal: AbortSignal.timeout(8_000),
          });
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }

          const html = await response.text();
          const tournaments = await parseSourceHtml(html, source, now);
          for (const tournament of tournaments) {
            const current = collected.get(tournament.id);
            collected.set(
              tournament.id,
              current ? mergeTournament(current, tournament) : tournament,
            );
          }
          outcomes.push({ source: source.url, records: tournaments.length });

          if (staticCandidateFetchBudget > 0) {
            const pageUrl = response.url || source.url;
            const [candidate] = findDiscoveredCandidateLinks(html, pageUrl, 1);
            if (candidate) {
              staticCandidateFetchBudget -= 1;
              try {
                const candidateHtml = await fetchDiscoveredHtml(candidate.url);
                const candidateSource: ScraperSource = {
                  name: `Descoberta relacionada: ${source.name}`,
                  url: candidate.url,
                  rooms: source.rooms,
                  format: "discovered-source",
                };
                const candidateTournaments = await parseSourceHtml(
                  candidateHtml,
                  candidateSource,
                  now,
                );
                for (const tournament of candidateTournaments) {
                  const current = collected.get(tournament.id);
                  collected.set(
                    tournament.id,
                    current ? mergeTournament(current, tournament) : tournament,
                  );
                }
                outcomes.push({
                  source: candidate.url,
                  records: candidateTournaments.length,
                });
              } catch (candidateError) {
                outcomes.push({
                  source: candidate.url,
                  records: 0,
                  error: candidateError instanceof Error
                    ? candidateError.message
                    : "Erro desconhecido",
                });
              }
            }
          }
        } catch (error) {
          outcomes.push({
            source: source.url,
            records: 0,
            error: error instanceof Error ? error.message : "Erro desconhecido",
          });
        }
      }),
    );

    // Busca fontes descobertas dinamicamente (Discovery Engine, Brave Search, etc.)
    // para não depender apenas da lista estática de fontes.
    // Wrap em try/catch: se a tabela discovered_sources não existir no banco
    // (migration não aplicada), o sistema continua com as fontes estáticas.
    try {
      await fetchDiscoveredSources(now, collected, outcomes);
    } catch (discoveryError) {
      console.error(
        "Dynamic source discovery failed; continuing with static sources only:",
        discoveryError instanceof Error ? discoveryError.message : String(discoveryError),
      );
    }

    // Inclui os torneios recorrentes (abertos, com senha e bilhete) gerados
    // deterministically antes do casamento de senhas, para que ocorrências
    // raspadas de fontes externas mesclem com as ocorrências geradas pelo
    // mesmo id (sala + nome canônico + início). Nunca duplica registros.
    try {
      for (const recurring of generateCatalogRecurringTournaments(now)) {
        const current = collected.get(recurring.id);
        collected.set(recurring.id, current ? mergeTournament(current, recurring) : recurring);
      }
    } catch (recurringError) {
      console.error(
        "Recurring tournament generation failed; continuing without recorrentes:",
        recurringError instanceof Error ? recurringError.message : String(recurringError),
      );
    }

    const allTournaments = [...collected.values()];

    // Classifica torneios raspados contra o catálogo recorrente para definir
    // o entry_type e password_status corretos antes do casamento de senhas.
    // Torneios "open" nunca pedem senha; "ticket"/"invite" também não;
    // "password" ficam com status "pending" até a senha ser encontrada.
    for (const t of allTournaments) {
      try {
        const entry = classifyTournament({ room: t.room, name: t.name });
        if (!entry) continue;
        t.entry_type = entry.entryType;
        if (entry.category === "open") {
          t.password_status = "none";
          t.password = null;
        } else if (entry.category === "password" && !t.password) {
          t.password_status = "pending";
        } else if (entry.category === "ticket" || entry.category === "invite") {
          t.password_status = "none";
          t.password = null;
        }
      } catch {
        // Ignora erro de classificação de um torneio individual.
      }
    }

    let passwordsMatched = 0;
    try {
      const historicalOccurrences = await fetchHistoricalRecurringOccurrences(now);
      const result = applyRecurringTournamentMatching(
        allTournaments,
        historicalOccurrences,
      );
      passwordsMatched = result.passwordsMatched;
    } catch (matchingError) {
      console.error(
        "Recurring tournament matching failed; continuing without match:",
        matchingError instanceof Error ? matchingError.message : String(matchingError),
      );
    }

    const recordsTotal = allTournaments.length;
    const sourcesWithErrors = outcomes.filter((o) => Boolean(o.error));
    console.log(
      JSON.stringify({
        event: "cron-scan-complete",
        sourcesScanned: outcomes.length,
        recordsTotal,
        passwordsMatched,
        sourcesWithErrors: sourcesWithErrors.length,
        errors: sourcesWithErrors.map((o) => ({ source: o.source, error: o.error })),
      }),
    );

    return {
      tournaments: allTournaments.sort(
        (a, b) => Date.parse(a.start_at) - Date.parse(b.start_at),
      ),
      outcomes: outcomes.sort((a, b) => a.source.localeCompare(b.source)),
    };
  } catch (outerError) {
    // Último recurso: nunca deixa collectTournaments lançar erro não capturado.
    console.error("collectTournaments erro inesperado:", outerError);
    return {
      tournaments: [],
      outcomes: [{ source: "collectTournaments", records: 0, error: outerError instanceof Error ? outerError.message : String(outerError) }],
    };
  }
}

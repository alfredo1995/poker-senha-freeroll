import { createHash } from "node:crypto";
import { load } from "cheerio";
import type { PasswordStatus, PokerRoom } from "./types";

type ScraperSource = {
  name: string;
  url: string;
  rooms: readonly PokerRoom[];
  format: "freerolls-brasil" | "labeled-posts";
};

export type ScrapedTournament = {
  id: string;
  room: PokerRoom;
  name: string;
  start_at: string;
  guaranteed_usd: number | null;
  password: string | null;
  password_status: PasswordStatus;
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

const sources: ScraperSource[] = [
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
];

const roomAliases: Record<string, PokerRoom> = {
  acr: "ACR",
  "acr poker": "ACR",
  americascardroom: "ACR",
  "americas cardroom": "ACR",
  ggpoker: "GGPoker",
  wpt: "WPT",
  "wpt global": "WPT",
  pokerstars: "PokerStars",
  "888poker": "888poker",
  "888 poker": "888poker",
  partypoker: "PartyPoker",
  "party poker": "PartyPoker",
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
  }
}

function getRoom(value: string, allowedRooms: readonly PokerRoom[]) {
  const room = roomAliases[value.trim().toLowerCase()];
  return room && allowedRooms.includes(room) ? room : undefined;
}

function extractText(html: string): string {
  const $ = load(html);
  $("script, style, noscript, svg").remove();
  const bodyHtml = $("body").html() ?? html;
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

function parsePassword(value: string | undefined): {
  password: string | null;
  status: PasswordStatus;
} {
  if (!value) return { password: null, status: "unknown" };
  const normalized = value.trim();
  if (/^(em breve|a definir|aguardando|coming soon)$/i.test(normalized)) {
    return { password: null, status: "pending" };
  }
  if (/^(?:no|none|sem senha|aberto|[-–—])$/i.test(normalized)) {
    return { password: null, status: "none" };
  }
  return { password: normalized, status: "available" };
}

function parseClock(value: string) {
  const match = value.match(
    /(\d{1,2})[:.-](\d{2})(?:\s*(?:GMT|UTC)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?)?/i,
  );
  if (!match) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return undefined;

  const offset = match[3]
    ? (match[3] === "+" ? 1 : -1) *
      (Number(match[4]) * 60 + Number(match[5] ?? 0))
    : undefined;
  return { hour, minute, offsetMinutes: offset };
}

function brazilParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function brazilLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
) {
  const wallTime = Date.UTC(year, month - 1, day, hour, minute);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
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

function parseEnglishDate(value: string) {
  const match = value.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s*(\d{4})?\b/i,
  );
  if (!match) return undefined;
  const month = new Date(`${match[1]} 1, 2000`).getMonth() + 1;
  return { month, day: Number(match[2]), year: Number(match[3]) || undefined };
}

function parseStartAt(dateText: string, timeText: string, now: Date) {
  const clock = parseClock(timeText);
  if (!clock) return undefined;

  const englishDate = parseEnglishDate(dateText);
  if (englishDate) {
    const currentYear = brazilParts(now).year;
    const year = englishDate.year ?? Number(currentYear);
    if (clock.offsetMinutes !== undefined) {
      return new Date(
        Date.UTC(year, englishDate.month - 1, englishDate.day, clock.hour, clock.minute) -
          clock.offsetMinutes * 60_000,
      );
    }
    return brazilLocalToUtc(year, englishDate.month, englishDate.day, clock.hour, clock.minute);
  }

  const brazilDate = dateText.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?\b/);
  if (!brazilDate) return undefined;
  let year = Number(brazilDate[3] ?? brazilParts(now).year);
  let date = brazilLocalToUtc(
    year,
    Number(brazilDate[2]),
    Number(brazilDate[1]),
    clock.hour,
    clock.minute,
  );
  if (!brazilDate[3] && date.getTime() < now.getTime() - 7 * 86_400_000) {
    year += 1;
    date = brazilLocalToUtc(
      year,
      Number(brazilDate[2]),
      Number(brazilDate[1]),
      clock.hour,
      clock.minute,
    );
  }
  return date;
}

function parseMoney(value: string | undefined) {
  if (!value) return null;
  const match = value.replace(/,/g, "").match(/\d+(?:\.\d{1,2})?/);
  if (!match) return null;
  const amount = Number(match[0]);
  return Number.isFinite(amount) ? amount : null;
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
): ScrapedTournament | undefined {
  const startAt = parseStartAt(dateText, timeText, now);
  const cleanName = name.trim().replace(/\s+/g, " ");
  if (!startAt || !cleanName) return undefined;
  if (startAt.getTime() < now.getTime() - 10 * 60_000) return undefined;
  if (startAt.getTime() > now.getTime() + 14 * 86_400_000) return undefined;

  const { password, status } = parsePassword(passwordText);
  const id = createHash("sha256")
    .update(`${room}:${cleanName.toLocaleLowerCase("en-US")}:${startAt.toISOString()}`)
    .digest("hex")
    .slice(0, 32);

  return {
    id,
    room,
    name: cleanName,
    start_at: startAt.toISOString(),
    guaranteed_usd: parseMoney(prizeText),
    password,
    password_status: status,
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

export function parseSourceHtml(
  html: string,
  source: ScraperSource,
  now = new Date(),
): ScrapedTournament[] {
  return source.format === "freerolls-brasil"
    ? parseBrazilCards(html, source, now)
    : parseLabeledPosts(html, source, now);
}

function mergeTournament(
  current: ScrapedTournament,
  incoming: ScrapedTournament,
): ScrapedTournament {
  const useIncomingPassword =
    passwordStatusRank[incoming.password_status] >=
    passwordStatusRank[current.password_status];

  return {
    ...current,
    guaranteed_usd: incoming.guaranteed_usd ?? current.guaranteed_usd,
    password: useIncomingPassword ? incoming.password : current.password,
    password_status: useIncomingPassword
      ? incoming.password_status
      : current.password_status,
    source_name: useIncomingPassword ? incoming.source_name : current.source_name,
    source_url: useIncomingPassword ? incoming.source_url : current.source_url,
    updated_at: incoming.updated_at,
  };
}

export async function collectTournaments(now = new Date()) {
  const outcomes: SourceOutcome[] = [];
  const collected = new Map<string, ScrapedTournament>();

  await Promise.all(
    sources.map(async (source) => {
      try {
        const response = await fetch(source.url, {
          cache: "no-store",
          headers: { "User-Agent": "FreerollRadar/1.0 (public tournament listings)" },
          signal: AbortSignal.timeout(12_000),
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const tournaments = parseSourceHtml(await response.text(), source, now);
        for (const tournament of tournaments) {
          const current = collected.get(tournament.id);
          collected.set(
            tournament.id,
            current ? mergeTournament(current, tournament) : tournament,
          );
        }
        outcomes.push({ source: source.url, records: tournaments.length });
      } catch (error) {
        outcomes.push({
          source: source.url,
          records: 0,
          error: error instanceof Error ? error.message : "Erro desconhecido",
        });
      }
    }),
  );

  return {
    tournaments: [...collected.values()],
    outcomes: outcomes.sort((a, b) => a.source.localeCompare(b.source)),
  };
}

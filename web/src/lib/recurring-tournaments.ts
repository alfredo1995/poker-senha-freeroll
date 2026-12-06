import { createHash } from "node:crypto";
import type { PokerRoom, PasswordStatus, EntryType } from "./types";

export type RecurringCategory = "open" | "password" | "ticket" | "invite";

export type RecurringSchedule =
  | { type: "hourly" }
  | { type: "daily"; hour: number; minute: number }
  | { type: "weekly"; weekday: number; hour: number; minute: number };

export interface RecurringTournamentEntry {
  id: string;
  room: PokerRoom;
  canonicalName: string;
  category: RecurringCategory;
  namePatterns: RegExp[];
  schedule: RecurringSchedule;
  buyInUsd: number | null;
  guaranteedUsd: number | null;
  entryType: EntryType;
  passwordStatus: PasswordStatus;
  sourceName: string;
  sourceUrl: string;
}

/**
 * Catálogo de torneios recorrentes. Define os torneios que o sistema deve
 * identificar automaticamente por sala, com categoria (aberto / com senha /
 * bilhete / convite), padrões de nome para match flexível, horários em BRT
 * e tipo de entrada.
 */
export const RECURRING_TOURNAMENT_CATALOG: RecurringTournamentEntry[] = [
  // =====================================================================
  // 1. Torneios "Freeroll aberto" (sem senha, buy-in gratuito)
  // =====================================================================
  {
    id: "partypoker-free-to-play-20",
    room: "PartyPoker",
    canonicalName: "Free To Play - Round The Clock: $20 Gtd",
    category: "open",
    namePatterns: [/free\s*to\s*play/i, /round\s*the\s*clock/i, /\$20\s*gtd/i],
    schedule: { type: "hourly" },
    buyInUsd: 0,
    guaranteedUsd: 20,
    entryType: "none",
    passwordStatus: "none",
    sourceName: "PartyPoker (oficial)",
    sourceUrl: "https://www.partypoker.com/en/poker/offers/free-to-play",
  },
  {
    id: "partypoker-free-to-play-50",
    room: "PartyPoker",
    canonicalName: "Free To Play - Round The Clock: $50 Gtd",
    category: "open",
    namePatterns: [/free\s*to\s*play/i, /round\s*the\s*clock/i, /\$50\s*gtd/i],
    schedule: { type: "daily", hour: 18, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: 50,
    entryType: "none",
    passwordStatus: "none",
    sourceName: "PartyPoker (oficial)",
    sourceUrl: "https://www.partypoker.com/en/poker/offers/free-to-play",
  },
  {
    id: "partypoker-all-in-or-fold-200",
    room: "PartyPoker",
    canonicalName: "All-in or Fold Daily Freeroll: $200 Gtd",
    category: "open",
    namePatterns: [/all[- ]in\s*or\s*fold/i, /daily\s*freeroll/i, /\$200\s*gtd/i],
    schedule: { type: "daily", hour: 17, minute: 1 },
    buyInUsd: 0,
    guaranteedUsd: 200,
    entryType: "none",
    passwordStatus: "none",
    sourceName: "PartyPoker (oficial)",
    sourceUrl: "https://www.partypoker.com/en/poker/offers/round-the-clock-freerolls",
  },
  {
    id: "partypoker-sunday-party-2000",
    room: "PartyPoker",
    canonicalName: "Sunday Party Freeroll: $2,000 Gtd in tickets",
    category: "open",
    namePatterns: [/sunday\s*party/i, /freeroll/i, /\$2,?000\s*gtd/i],
    schedule: { type: "weekly", weekday: 0, hour: 17, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: 2000,
    entryType: "ticket",
    passwordStatus: "none",
    sourceName: "PartyPoker (oficial)",
    sourceUrl: "https://www.partypoker.com/en/poker/offers/round-the-clock-freerolls",
  },
  {
    id: "partypoker-new-player-freeroll",
    room: "PartyPoker",
    canonicalName: "New Player Freeroll",
    category: "open",
    namePatterns: [/new\s*player/i, /freeroll/i],
    schedule: { type: "weekly", weekday: 0, hour: 16, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "none",
    passwordStatus: "none",
    sourceName: "PartyPoker (oficial)",
    sourceUrl: "https://www.partypoker.com/en/poker/offers/free-to-play",
  },
  {
    id: "partypoker-euro-0-01",
    room: "PartyPoker",
    canonicalName: "PartyPoker €0,01 Freeroll",
    category: "open",
    namePatterns: [/€0\s*,\s*01/i, /0\s*,\s*01\s*€/i],
    schedule: { type: "hourly" },
    buyInUsd: 0.01,
    guaranteedUsd: null,
    entryType: "none",
    passwordStatus: "none",
    sourceName: "PartyPoker (oficial)",
    sourceUrl: "https://www.partypoker.com/en/poker/offers/round-the-clock-freerolls",
  },
  {
    id: "coinpoker-level-up",
    room: "CoinPoker",
    canonicalName: "Level Up Freeroll",
    category: "open",
    namePatterns: [/level\s*up/i, /coinpoker\s*.{0,20}level/i, /level\s*.{0,20}coinpoker/i],
    schedule: { type: "hourly" },
    buyInUsd: 0,
    guaranteedUsd: 5,
    entryType: "none",
    passwordStatus: "none",
    sourceName: "CoinPoker Promotions",
    sourceUrl: "https://coinpoker.com/promotions/",
  },
  {
    id: "ggpoker-super-segundas",
    room: "GGPoker",
    canonicalName: "Super Segundas GGPoker",
    category: "open",
    namePatterns: [/super\s*segundas/i, /segundas\s*ggpoker/i, /ggpoker\s*.{0,30}segunda/i],
    schedule: { type: "weekly", weekday: 1, hour: 19, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: 1000,
    entryType: "none",
    passwordStatus: "none",
    sourceName: "GGPoker (oficial)",
    sourceUrl: "https://www.ggpoker.com/",
  },

  // =====================================================================
  // 2. Torneios "Com senha" (scraper busca senha nas fontes)
  // =====================================================================
  {
    id: "ggpoker-expertpicks",
    room: "GGPoker",
    canonicalName: "Expertpicks.com Freeroll",
    category: "password",
    namePatterns: [/expertpicks/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "Expertpicks.com",
    sourceUrl: "https://t.me/s/GGPokerEdge",
  },
  {
    id: "ggpoker-raketherake",
    room: "GGPoker",
    canonicalName: "RakeTheRake Freeroll",
    category: "password",
    namePatterns: [/rake\s*the\s*rake/i, /raketherake/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "RakeTheRake",
    sourceUrl: "https://www.raketherake.com/poker/freerolls/ggpoker/",
  },
  {
    id: "ggpoker-anygamesir",
    room: "GGPoker",
    canonicalName: "AnyGameSir Freeroll",
    category: "password",
    namePatterns: [/anygamesir/i, /any\s*game\s*sir/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "AnyGameSir",
    sourceUrl: "https://anygamesir.com/",
  },
  {
    id: "ggpoker-pokerwired",
    room: "GGPoker",
    canonicalName: "PokerWired.com Freeroll",
    category: "password",
    namePatterns: [/pokerwired/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "PokerWired.com",
    sourceUrl: "https://pokerwired.com/freerolls/ggpoker/",
  },
  {
    id: "ggpoker-canadianpoker",
    room: "GGPoker",
    canonicalName: "CanadianPoker.com Freeroll",
    category: "password",
    namePatterns: [/canadianpoker/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "CanadianPoker.com",
    sourceUrl: "https://canadianpoker.com/freerolls/ggpoker/",
  },
  {
    id: "ggpoker-cchat",
    room: "GGPoker",
    canonicalName: "CChat Freeroll",
    category: "password",
    namePatterns: [/\bcchat\b/i, /cardschat\s*.{0,40}freebuy|freebuy\s*.{0,40}cardschat/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "CChat / CardChat",
    sourceUrl: "https://www.cardschat.com/freerolls/ggpoker/",
  },
  {
    id: "ggpoker-cardmates-br",
    room: "GGPoker",
    canonicalName: "Cardmates BR Freeroll",
    category: "password",
    namePatterns: [/cardmates/i, /cardmates\s*br/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "Cardmates",
    sourceUrl: "https://cardmates.com.br/freerolls/cardmates",
  },
  {
    id: "ggpoker-telegram-community",
    room: "GGPoker",
    canonicalName: "GGPoker Telegram Community Freeroll",
    category: "password",
    namePatterns: [/ggpoker.{0,30}telegram|telegram.{0,30}ggpoker/i, /comunidade\s*ggpoker/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "GGPoker Telegram Community",
    sourceUrl: "https://t.me/s/GGPokerEdge",
  },
  {
    id: "ggpoker-reddit-community",
    room: "GGPoker",
    canonicalName: "GGPoker Reddit Community Freeroll",
    category: "password",
    namePatterns: [/(?:ggpoker\s*.{0,40}reddit|reddit\s*.{0,40}ggpoker)/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "GGPoker Reddit Community",
    sourceUrl: "https://www.reddit.com/r/GGPoker/freerolls",
  },
  {
    id: "ggpoker-worldpokerdeals",
    room: "GGPoker",
    canonicalName: "Worldpokerdeals Exclusive Freeroll (GGPoker)",
    category: "password",
    namePatterns: [/worldpokerdeals/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "Worldpokerdeals",
    sourceUrl: "https://br.worldpokerdeals.com/promotions/freerolls/ggpoker/",
  },
  {
    id: "partypoker-cardchat-sunday-bronze",
    room: "PartyPoker",
    canonicalName: "CardsChat Sunday Bronze Freeroll",
    category: "password",
    namePatterns: [/cardschat/i, /sunday/i, /bronze/i],
    schedule: { type: "weekly", weekday: 0, hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "CardChat",
    sourceUrl: "https://www.cardschat.com/poker/cardschat-freerolls/",
  },
  {
    id: "partypoker-cardchat-monday-platinum",
    room: "PartyPoker",
    canonicalName: "CardsChat Monday Platinum Freeroll",
    category: "password",
    namePatterns: [/cardschat/i, /monday/i, /platinum/i],
    schedule: { type: "weekly", weekday: 1, hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "CardChat",
    sourceUrl: "https://www.cardschat.com/poker/cardschat-freerolls/",
  },
  {
    id: "partypoker-redtooth",
    room: "PartyPoker",
    canonicalName: "Redtooth Freeroll",
    category: "password",
    namePatterns: [/redtooth/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "Redtooth",
    sourceUrl: "https://www.cardschat.com/poker/cardschat-freerolls/",
  },
  {
    id: "wpt-cardchat-100",
    room: "WPT",
    canonicalName: "CardsChat $100 Freeroll",
    category: "password",
    namePatterns: [/cardschat\s*.{0,40}(?:bronze|silver|platinum)/i, /(?:bronze|silver|platinum).{0,40}cardschat/i, /\$100\s*gtd/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: 100,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "CardChat",
    sourceUrl: "https://www.cardschat.com/freerolls/wpt-global/",
  },
  {
    id: "wpt-anygamesir-free-challenge",
    room: "WPT",
    canonicalName: "AnyGameSir Free Challenge",
    category: "password",
    namePatterns: [/anygamesir/i, /free\s*challenge/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "AnyGameSir",
    sourceUrl: "https://anygamesir.com/",
  },
  {
    id: "wpt-worldpokerdeals-exclusive",
    room: "WPT",
    canonicalName: "Worldpokerdeals Exclusive Freeroll (WPT)",
    category: "password",
    namePatterns: [/worldpokerdeals/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "Worldpokerdeals",
    sourceUrl: "https://br.worldpokerdeals.com/promotions/freerolls/wpt-global/",
  },
  {
    id: "wpt-thai-news-freeroll",
    room: "WPT",
    canonicalName: "WPT Thai News Freeroll",
    category: "password",
    namePatterns: [/wpt\s*thai/i, /thai\s*news/i, /thai\s*freeroll/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "WPT Thai News",
    sourceUrl: "https://www.wptglobal.com/",
  },
  {
    id: "ignition-midweek-social-500",
    room: "Ignition",
    canonicalName: "Midweek Social $500 GTD",
    category: "password",
    namePatterns: [/midweek\s*social/i, /\$500\s*gtd/i],
    schedule: { type: "weekly", weekday: 3, hour: 21, minute: 5 },
    buyInUsd: 0,
    guaranteedUsd: 500,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "Ignition (oficial)",
    sourceUrl: "https://www.ignitioncasino.eu/poker/tournaments/",
  },
  {
    id: "ignition-on-the-house-1",
    room: "Ignition",
    canonicalName: "On the House 1",
    category: "password",
    namePatterns: [/on\s*the\s*house\s*1/i, /onthehouse\s*1/i],
    schedule: { type: "daily", hour: 9, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "Ignition (oficial)",
    sourceUrl: "https://www.ignitioncasino.eu/poker/tournaments/",
  },
  {
    id: "ignition-on-the-house-2",
    room: "Ignition",
    canonicalName: "On the House 2",
    category: "password",
    namePatterns: [/on\s*the\s*house\s*2/i, /onthehouse\s*2/i],
    schedule: { type: "daily", hour: 13, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "password",
    passwordStatus: "pending",
    sourceName: "Ignition (oficial)",
    sourceUrl: "https://www.ignitioncasino.eu/poker/tournaments/",
  },

  // =====================================================================
  // 3. Torneios por Ticket/Convite (NÃO pedir senha, marcar como bilhete)
  // =====================================================================
  {
    id: "ggpoker-microfestival-daily",
    room: "GGPoker",
    canonicalName: "microFestival: Daily Freeroll",
    category: "ticket",
    namePatterns: [/microfestival/i, /daily\s*freeroll/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: 3000,
    entryType: "ticket",
    passwordStatus: "none",
    sourceName: "GGPoker (oficial)",
    sourceUrl: "https://www.ggpoker.com/promotions/microfestival/",
  },
  {
    id: "ggpoker-thanksgg-flipout",
    room: "GGPoker",
    canonicalName: "Daily $100,000 #ThanksGG Flipout",
    category: "ticket",
    namePatterns: [/thanksgg/i, /flipout/i, /\$100,?000/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: 100000,
    entryType: "ticket",
    passwordStatus: "none",
    sourceName: "GGPoker (oficial)",
    sourceUrl: "https://www.ggpoker.com/promotions/thanksgg-flipout/",
  },
  {
    id: "ggpoker-100k-weekly-freeroll",
    room: "GGPoker",
    canonicalName: "$100K Weekly Freeroll",
    category: "ticket",
    namePatterns: [/\$100k\s*weekly/i, /100k\s*weekly\s*freeroll/i],
    schedule: { type: "weekly", weekday: 0, hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: 100000,
    entryType: "ticket",
    passwordStatus: "none",
    sourceName: "GGPoker (oficial)",
    sourceUrl: "https://www.ggpoker.com/promotions/100k-weekly-freeroll/",
  },
  {
    id: "wpt-exclusive-freeroll-10k",
    room: "WPT",
    canonicalName: "Exclusive Freeroll | $10,000 GTD",
    category: "ticket",
    namePatterns: [/exclusive\s*freeroll/i, /\$10,?000\s*gtd/i],
    schedule: { type: "weekly", weekday: 0, hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: 10000,
    entryType: "ticket",
    passwordStatus: "none",
    sourceName: "WPT Global (oficial)",
    sourceUrl: "https://www.wptglobal.com/promotions/exclusive-freeroll-10k/",
  },
  {
    id: "wpt-pokertalkasia",
    room: "WPT",
    canonicalName: "Pokertalkasia Freeroll",
    category: "ticket",
    namePatterns: [/pokertalkasia/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "ticket",
    passwordStatus: "none",
    sourceName: "Pokertalkasia",
    sourceUrl: "https://www.wptglobal.com/",
  },
  {
    id: "wpt-pokerchain",
    room: "WPT",
    canonicalName: "PokerChain Freeroll",
    category: "ticket",
    namePatterns: [/pokerchain/i],
    schedule: { type: "weekly", weekday: 0, hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "ticket",
    passwordStatus: "none",
    sourceName: "PokerChain",
    sourceUrl: "https://pokerchain.com/freerolls/wpt-global/",
  },
  {
    id: "wpt-hazel-team",
    room: "WPT",
    canonicalName: "Hazel Team Freeroll",
    category: "ticket",
    namePatterns: [/hazel\s*team/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "ticket",
    passwordStatus: "none",
    sourceName: "Hazel Team",
    sourceUrl: "https://www.wptglobal.com/",
  },
  {
    id: "wpt-dinter-fans",
    room: "WPT",
    canonicalName: "Dinter Fans Freeroll",
    category: "ticket",
    namePatterns: [/dinter\s*fans/i],
    schedule: { type: "daily", hour: 20, minute: 0 },
    buyInUsd: 0,
    guaranteedUsd: null,
    entryType: "ticket",
    passwordStatus: "none",
    sourceName: "Dinter Fans",
    sourceUrl: "https://www.wptglobal.com/",
  },
];

/**
 * Normaliza o nome de um torneio para comparação flexível (remove acentos,
 * símbolos, valores monetários, nomes de sala e palavras genéricas).
 */
export function normalizeTournamentName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(gtd|garantido|guaranteed)\b/g, " ")
    .replace(/\b(freeroll|freerolls|torneio|torneios|com|br|poker)\b/g, " ")
    .replace(/\b\d+(?:[.,]\d{3})*(?:\.\d{1,2})?\s*(usd|eur|brl|gbp)?\b/g, " ")
    .replace(
      /\b(gg\s*poker|ggpoker|americas\s*cardroom|acr|poker\s*stars|pokerstars|party\s*poker|partypoker|wpt\s*global|wpt|coin\s*poker|coinpoker|888\s*poker|888poker|red\s*star(?:\s*poker)?|redstar|pp\s*poker|pppoker|suprema(?:\s*poker)?|7k(?:\s*poker)?|champion\s*poker|championpoker|kk\s*poker|kkpoker|poker\s*king|pokerking|ignition(?:\s*poker)?|ya\s*poker|yapoker|bet\s*online|betonline(?:\s*poker)?|tiger\s*(?:gaming|poker)|tigergaming|jack\s*poker|jackpoker)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Classifica um torneio raspado contra o catálogo recorrente. Retorna a
 * entrada do catálogo que corresponde, ou null se não houver match.
 * O match considera: sala (quando a entrada tem sala definida) + pelo menos
 * um padrão de nome testado contra o nome normalizado e o nome original.
 */
export function classifyTournament(
  tournament: { room: string | null; name: string },
): RecurringTournamentEntry | null {
  const normalized = normalizeTournamentName(tournament.name);
  const original = tournament.name.toLowerCase();

  for (const entry of RECURRING_TOURNAMENT_CATALOG) {
    // Quando a entrada tem sala definida, só casa se a sala coincidir.
    if (entry.room && entry.room !== tournament.room) {
      continue;
    }
    const matchesName = entry.namePatterns.some(
      (re) => re.test(normalized) || re.test(original),
    );
    if (matchesName) return entry;
  }
  return null;
}

/**
 * Retorna todas as entradas do catálogo para uma sala específica.
 */
export function getCatalogEntriesByRoom(room: PokerRoom): RecurringTournamentEntry[] {
  return RECURRING_TOURNAMENT_CATALOG.filter((e) => e.room === room);
}

/**
 * Retorna todas as entradas do catálogo por categoria.
 */
export function getCatalogEntriesByCategory(
  category: RecurringCategory,
): RecurringTournamentEntry[] {
  return RECURRING_TOURNAMENT_CATALOG.filter((e) => e.category === category);
}

/**
 * Convert local time in any timezone to UTC
 */
function zonedLocalToUtc(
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
function brazilParts(date: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

/**
 * Converte um horário BRT para instante UTC. O Brasil está em UTC-3 sem
 * horário de verão desde 2019.
 */
function brtToUtc(year: number, month: number, day: number, hour: number, minute: number): Date {
  return zonedLocalToUtc("America/Sao_Paulo", year, month, day, hour, minute);
}

/**
 * Gera ocorrências dos torneios recorrentes para as próximas 48 horas
 * (a partir de `now`), convertendo horários BRT para UTC.
 *
 * Cada ocorrência recebe um id estável baseado em sala + nome canônico +
 * data/hora de início, de modo que re-executar o gerador produz upserts
 * idempotentes (sem duplicar registros).
 *
 * Nunca sobrescreve senha já salva: as ocorrências geradas aqui não trazem
 * senha (password null), então o upsert preserva senhas existentes.
 */
export interface RecurringTournamentSpec {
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
}

export function generateRecurringTournaments(
  now: Date = new Date(),
  lookaheadHours: number = 48,
): RecurringTournamentSpec[] {
  const results: RecurringTournamentSpec[] = [];
  const br = brazilParts(now);
  const nowMs = now.getTime();
  const horizonMs = nowMs + lookaheadHours * 60 * 60 * 1000;

  // Dia civil em BRT como instante UTC (03:00 UTC = 00:00 BRT).
  const baseUtc = Date.UTC(Number(br.year), Number(br.month) - 1, Number(br.day), 3, 0);

  for (let offset = 0; offset <= 2; offset++) {
    const dayMs = baseUtc + offset * 24 * 60 * 60 * 1000;
    const day = new Date(dayMs);
    const year = day.getUTCFullYear();
    const month = day.getUTCMonth() + 1;
    const date = day.getUTCDate();
    const weekday = day.getUTCDay(); // igual ao dia da semana em BRT

    for (const entry of RECURRING_TOURNAMENT_CATALOG) {
      let hours: number[];

      switch (entry.schedule.type) {
        case "hourly":
          hours = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
          break;
        case "daily":
          hours = [entry.schedule.hour];
          break;
        case "weekly":
          if (weekday !== entry.schedule.weekday) continue;
          hours = [entry.schedule.hour];
          break;
        default:
          continue;
      }

      for (const hour of hours) {
        const startAt = brtToUtc(year, month, date, hour, entry.schedule.type === "hourly" ? 0 : entry.schedule.minute);
        const startMs = startAt.getTime();

        // Ignora ocorrências passadas (com margem de 1 hora) e além do horizonte.
        if (startMs < nowMs - 60 * 60 * 1000) continue;
        if (startMs > horizonMs) continue;

        const id = createStableId(entry.room, entry.canonicalName, startAt);

        results.push({
          id,
          room: entry.room,
          name: entry.canonicalName,
          start_at: startAt.toISOString(),
          guaranteed_usd: entry.guaranteedUsd,
          buy_in_usd: entry.buyInUsd,
          password: null,
          password_status: entry.passwordStatus,
          password_available_at: null,
          entry_type: entry.entryType,
          source_name: entry.sourceName,
          source_url: entry.sourceUrl,
          updated_at: now.toISOString(),
        });
      }
    }
  }

  return results;
}

/**
 * Gera um id estável para uma ocorrência recorrente, baseado em sala +
 * nome canônico normalizado + início. Usado para upsert idempotente.
 */
function createStableId(
  room: PokerRoom,
  canonicalName: string,
  startAt: Date,
): string {
  const brtMs = startAt.getTime() - 3 * 60 * 60 * 1000;
  const br = new Date(brtMs);
  const y = br.getUTCFullYear();
  const m = String(br.getUTCMonth() + 1).padStart(2, "0");
  const d = String(br.getUTCDate()).padStart(2, "0");
  const h = String(br.getUTCHours()).padStart(2, "0");
  const mi = String(br.getUTCMinutes()).padStart(2, "0");
  const raw = `${room}:${normalizeTournamentName(canonicalName)}:${y}-${m}-${d}T${h}:${mi}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

/**
 * Conta quantas entradas do catálogo existem por categoria (para logging).
 */
export function catalogSummary(): Record<RecurringCategory, number> {
  const summary: Record<RecurringCategory, number> = { open: 0, password: 0, ticket: 0, invite: 0 };
  for (const entry of RECURRING_TOURNAMENT_CATALOG) {
    summary[entry.category] += 1;
  }
  return summary;
}
